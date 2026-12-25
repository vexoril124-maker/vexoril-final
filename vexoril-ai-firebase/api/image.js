import { randomUUID } from "node:crypto";
import { requireUser, fail, HttpError } from "./_lib.js";

export const config = { maxDuration: 60 };

export default async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");
  if (req.method !== "POST") return res.status(405).json({ error: "Method not allowed." });
  try {
    const { db, userId } = await requireUser(req);
    const { data: profile, error: profileError } = await db.from("profiles")
      .select("role,premium_until").eq("id", userId).single();
    if (profileError) throw profileError;
    const premium = profile.premium_until && new Date(profile.premium_until) > new Date();
    if (!premium && profile.role !== "admin") {
      throw new HttpError(403, "Pembuatan gambar khusus pengguna Premium.");
    }

    const prompt = typeof req.body?.prompt === "string" ? req.body.prompt.trim().slice(0, 2000) : "";
    if (!prompt) throw new HttpError(400, "Tulis deskripsi gambar.");

    const response = await fetch("https://openrouter.ai/api/v1/images", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${process.env.OPENROUTER_API_KEY}`,
        "Content-Type": "application/json"
      },
      body: JSON.stringify({ model: process.env.IMAGE_MODEL || "google/gemini-3.1-flash-image", prompt })
    });
    const result = await response.json();
    const b64 = result?.data?.[0]?.b64_json;
    if (!response.ok || !b64) {
      console.error("Image error:", result?.error);
      throw new HttpError(502, result?.error?.message || "Gambar gagal dibuat.");
    }

    const bytes = Buffer.from(b64, "base64");
    const type = bytes[0] === 0xff ? "image/jpeg" : bytes.toString("ascii", 8, 12) === "WEBP" ? "image/webp" : "image/png";
    const path = `${userId}/${randomUUID()}.${type.split("/")[1]}`;
    const { error } = await db.storage.from("chat-images").upload(path, bytes, { contentType: type });
    if (error) throw error;
    return res.status(200).json({ path });
  } catch (error) {
    return fail(res, error);
  }
}
