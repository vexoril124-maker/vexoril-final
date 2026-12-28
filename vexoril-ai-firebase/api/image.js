import { randomUUID } from "node:crypto";
import { requireUser, fail, HttpError } from "./_lib.js";

export const config = { maxDuration: 60 };

const MODEL = "@cf/black-forest-labs/flux-1-schnell";
const FREE_DAILY = 10;
const PREMIUM_DAILY = 100;

export default async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");
  if (req.method !== "POST") return res.status(405).json({ error: "Method not allowed." });

  let db, userId, claimed = false;
  try {
    const user = await requireUser(req);
    db = user.db;
    userId = user.userId;

    const prompt = typeof req.body?.prompt === "string" ? req.body.prompt.trim().slice(0, 2000) : "";
    if (!prompt) throw new HttpError(400, "Tulis deskripsi gambar.");

    const { CLOUDFLARE_ACCOUNT_ID, CLOUDFLARE_API_TOKEN } = process.env;
    if (!CLOUDFLARE_ACCOUNT_ID || !CLOUDFLARE_API_TOKEN) {
      throw new HttpError(500, "Layanan gambar belum dikonfigurasi.");
    }

    const { data: profile, error: profileError } = await db.from("profiles")
      .select("role,premium_until").eq("id", userId).single();
    if (profileError) throw profileError;
    const premium = profile.premium_until && new Date(profile.premium_until) > new Date();

    // Admin tidak dibatasi (sama seperti sebelumnya).
    if (profile.role !== "admin") {
      const limit = premium ? PREMIUM_DAILY : FREE_DAILY;
      const { data: remaining, error: quotaError } = await db.rpc("vx_consume_image_quota", {
        p_user: userId,
        p_limit: limit
      });
      if (quotaError) throw quotaError;
      if (!(remaining >= 0)) {
        throw new HttpError(403, premium
          ? `Batas ${limit} gambar hari ini tercapai. Coba lagi besok.`
          : `Jatah ${limit} gambar gratis hari ini habis. Coba lagi besok atau upgrade ke Premium.`);
      }
      claimed = true;
    }

    const { image, width, height } = req.body;
    const headers = { Authorization: `Bearer ${CLOUDFLARE_API_TOKEN}` };
    let model = MODEL, body;

    if (image) {
      if (!/^data:image\/jpeg;base64,/.test(image)) throw new HttpError(400, "Gambar tidak valid.");
      const clamp = n => String(Math.min(1024, Math.max(256, Number(n) || 1024)));
      model = "@cf/black-forest-labs/flux-2-klein-4b";
      body = new FormData();
      body.append("prompt", prompt);
      body.append("width", clamp(width));
      body.append("height", clamp(height));
      body.append("input_image_0", new Blob([Buffer.from(image.split(",")[1], "base64")], { type: "image/jpeg" }), "input.jpg");
    } else {
      headers["Content-Type"] = "application/json";
      body = JSON.stringify({ prompt, steps: 4 });
    }

    const response = await fetch(
      `https://api.cloudflare.com/client/v4/accounts/${CLOUDFLARE_ACCOUNT_ID}/ai/run/${model}`,
      { method: "POST", headers, body, signal: AbortSignal.timeout(45000) }
    );
    const result = await response.json().catch(() => null);
    const b64 = result?.result?.image;
    if (!response.ok || !b64) {
      console.error("Image error:", response.status, JSON.stringify(result?.errors || []));
      if (result?.errors?.some(e => e.code === 3036)) {
        throw new HttpError(429, "Kuota gambar Vexoril hari ini sudah habis. Coba lagi besok.");
      }
      throw new HttpError(502, "Gambar gagal dibuat. Coba lagi atau ubah deskripsinya.");
    }

    const path = `${userId}/${randomUUID()}.jpg`;
    const { error } = await db.storage.from("chat-images")
      .upload(path, Buffer.from(b64, "base64"), { contentType: "image/jpeg" });
    if (error) throw error;
    return res.status(200).json({ path });
  } catch (error) {
    // Gagal dibuat: jatah dikembalikan.
    if (claimed) await db.rpc("vx_refund_image_quota", { p_user: userId });
    return fail(res, error);
  }
}
