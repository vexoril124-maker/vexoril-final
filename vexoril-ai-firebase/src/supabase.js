import { createClient } from "@supabase/supabase-js";
import { auth } from "./firebase";

const url = import.meta.env.VITE_SUPABASE_URL;
const anonKey = import.meta.env.VITE_SUPABASE_ANON_KEY;

export const isSupabaseConfigured = Boolean(url && anonKey && !url.includes("YOUR_PROJECT"));

export const supabase = isSupabaseConfigured
  ? createClient(url, anonKey, {
      accessToken: async () => (auth.currentUser ? auth.currentUser.getIdToken() : null)
    })
  : null;
