import { randomUUID } from "node:crypto";
import { requireUser, fail, HttpError } from "./_lib.js";

export const config = { maxDuration: 60 };

const FREE_IMAGE_LIMIT = 5;

export default async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");
  if (req.method !== "POST") return res.status(405).json({ error: "Method not allowed." });

  let db, usageId;
  try {
    const user = await requireUser(req);
    db = user.db;
    const userId = user.userId;

    const prompt = typeof req.body?.prompt === "string" ? req.body.prompt.trim().slice(0, 2000) : "";
    if (!prompt) throw new HttpError(400, "Tulis deskripsi gambar.");

    const { data: profile, error: profileError } = await db.from("profiles")
      .select("role,premium_until").eq("id", userId).single();
    if (profileError) throw profileError;
    const premium = profile.premium_until && new Date(profile.premium_until) > new Date();
    const isFree = !premium && profile.role !== "admin";

    // Kosong = Premium tanpa batas. Isi env ini jika nanti ingin dibatasi per 24 jam.
    const premiumDaily = Number(process.env.PREMIUM_DAILY_LIMIT) || null;
    const limit = isFree ? FREE_IMAGE_LIMIT : profile.role === "admin" ? null : premiumDaily;

    const { data: claimed, error: claimError } = await db.rpc("claim_image_quota", {
      p_user: userId,
      p_free: isFree,
      p_limit: limit,
      p_window: isFree ? null : "24 hours"
    });
    if (claimError) throw claimError;
    if (!claimed) {
      throw new HttpError(403, isFree
        ? "Jatah 5 gambar gratis sudah habis. Upgrade ke Premium."
        : "Batas gambar harian tercapai. Coba lagi besok.");
    }
    usageId = claimed;

    const response = await fetch("https://openrouter.ai/api/v1/images", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${process.env.OPENROUTER_API_KEY}`,
        "Content-Type": "application/json"
      },
      body: JSON.stringify({ model: process.env.IMAGE_MODEL || "recraft/recraft-v4.1-flash-v2", prompt })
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
    // Gagal dibuat: jatah dikembalikan.
    if (usageId) await db.from("image_usage").delete().eq("id", usageId);
    return fail(res, error);
  }
}
