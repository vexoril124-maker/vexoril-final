// File berawalan "_" tidak menjadi endpoint Vercel.
import { initializeApp, getApps, cert } from "firebase-admin/app";
import { getAuth } from "firebase-admin/auth";
import { createClient } from "@supabase/supabase-js";

export class HttpError extends Error {
  constructor(status, message) { super(message); this.status = status; }
}

function firebaseAuth() {
  if (!getApps().length) {
    initializeApp({ credential: cert({
      projectId: process.env.FIREBASE_PROJECT_ID,
      clientEmail: process.env.FIREBASE_CLIENT_EMAIL,
      privateKey: process.env.FIREBASE_PRIVATE_KEY?.replace(/\\n/g, "\n")
    }) });
  }
  return getAuth();
}

export async function requireUser(req) {
  const header = req.headers.authorization || "";
  if (!header.startsWith("Bearer ")) throw new HttpError(401, "Silakan masuk kembali.");
  const auth = firebaseAuth();
  let decoded;
  try { decoded = await auth.verifyIdToken(header.slice(7)); }
  catch { throw new HttpError(401, "Sesi tidak valid. Silakan masuk kembali."); }
  if (!decoded.email_verified) throw new HttpError(403, "Verifikasi email terlebih dahulu.");

  const db = createClient(
    process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL,
    process.env.SUPABASE_SERVICE_ROLE_KEY,
    { auth: { persistSession: false, autoRefreshToken: false } }
  );
  const { data: link, error } = await db.from("identity_links")
    .select("user_id").eq("firebase_uid", decoded.uid).maybeSingle();
  if (error) throw error;
  if (!link) throw new HttpError(403, "Akun belum terhubung. Silakan masuk ulang.");
  return { db, userId: link.user_id };
}

export function fail(res, error) {
  if (error instanceof HttpError) return res.status(error.status).json({ error: error.message });
  console.error(error);
  return res.status(500).json({ error: "Terjadi kesalahan di server." });
}
