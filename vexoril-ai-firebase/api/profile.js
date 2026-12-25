import { initializeApp, getApps, cert } from "firebase-admin/app";
import { getAuth } from "firebase-admin/auth";
import { createClient } from "@supabase/supabase-js";

function getFirebaseAdmin() {
  if (!getApps().length) {
    initializeApp({
      credential: cert({
        projectId: process.env.FIREBASE_PROJECT_ID,
        clientEmail: process.env.FIREBASE_CLIENT_EMAIL,
        privateKey: process.env.FIREBASE_PRIVATE_KEY?.replace(/\\n/g, "\n")
      })
    });
  }
  return getAuth();
}

class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

async function findLink(db, firebaseUid) {
  const { data, error } = await db
    .from("identity_links")
    .select("user_id")
    .eq("firebase_uid", firebaseUid)
    .maybeSingle();
  if (error) throw error;
  return data?.user_id ?? null;
}

async function findAuthUser(db, email) {
  const { data, error } = await db.rpc("find_auth_user_by_email", { p_email: email });
  if (error) throw error;
  return data?.[0] ?? null;
}

function assertConfirmed(user) {
  if (!user.confirmed) {
    throw new HttpError(409, "Akun lama dengan email ini belum dikonfirmasi. Hubungi admin.");
  }
}

async function linkAccount(db, decoded) {
  let user = await findAuthUser(db, decoded.email);

  if (!user) {
    const { data, error } = await db.auth.admin.createUser({
      email: decoded.email,
      email_confirm: true
    });
    if (error) {
      // Bisa terjadi jika dua permintaan datang bersamaan.
      user = await findAuthUser(db, decoded.email);
      if (!user) throw error;
    } else {
      user = { id: data.user.id, confirmed: true };
    }
  }

  assertConfirmed(user);

  const { error } = await db
    .from("identity_links")
    .insert({ firebase_uid: decoded.uid, user_id: user.id });

  if (error) {
    if (error.code !== "23505") throw error;
    const linked = await findLink(db, decoded.uid);
    if (!linked) {
      throw new HttpError(409, "Email ini sudah terhubung ke akun Firebase lain.");
    }
    return linked;
  }
  return user.id;
}
async function checkCaptcha(token) {
  if (!token) throw new HttpError(403, "Selesaikan verifikasi CAPTCHA, lalu masuk lagi.");
  const response = await fetch("https://challenges.cloudflare.com/turnstile/v0/siteverify", {
    method: "POST",
    body: new URLSearchParams({ secret: process.env.TURNSTILE_SECRET_KEY, response: token })
  });
  const result = await response.json();
  if (!result.success) throw new HttpError(403, "Verifikasi CAPTCHA gagal. Coba lagi.");
}
export default async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");

  if (req.method !== "POST") {
    return res.status(405).json({ error: "Method not allowed." });
  }

  const token = req.headers.authorization?.startsWith("Bearer ")
    ? req.headers.authorization.slice(7)
    : "";
  if (!token) {
    return res.status(401).json({ error: "Token tidak ditemukan." });
  }

  try {
    const auth = getFirebaseAdmin();

    let decoded;
    try {
      decoded = await auth.verifyIdToken(token, true);
    } catch {
      throw new HttpError(401, "Sesi tidak valid. Silakan login ulang.");
    }

    if (!decoded.email || !decoded.email_verified) {
      throw new HttpError(403, "Verifikasi email terlebih dahulu.");
    }

    const db = createClient(
      process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL,
      process.env.SUPABASE_SERVICE_ROLE_KEY,
      { auth: { persistSession: false, autoRefreshToken: false } }
    );

    let userId = await findLink(db, decoded.uid);
if (!userId) {
  await checkCaptcha(req.body?.captcha);
  userId = await linkAccount(db, decoded);
}

    // Profil baru sudah dibuat oleh trigger on_auth_user_created.
    const { data: profile, error } = await db
      .from("profiles")
      .update({ firebase_uid: decoded.uid })
      .eq("id", userId)
      .select("id,email,role,premium_until,firebase_uid")
      .single();
    if (error) throw error;

    // Klaim yang dibutuhkan Supabase. Klaim lain tetap dipertahankan.
    let refreshToken = false;
    if (decoded.role !== "authenticated") {
      const record = await auth.getUser(decoded.uid);
      await auth.setCustomUserClaims(decoded.uid, {
        ...record.customClaims,
        role: "authenticated"
      });
      refreshToken = true;
    }

    return res.status(200).json({ profile, refreshToken });
  } catch (error) {
    if (error instanceof HttpError) {
      return res.status(error.status).json({ error: error.message });
    }
    console.error("Profile API error:", error);
    return res.status(500).json({ error: "Gagal menghubungkan profil akun." });
  }
}
