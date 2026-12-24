export default async function handler(req, res) {
  if (req.method !== "POST") {
    res.setHeader("Allow", "POST");
    return res.status(405).json({ error: "Method not allowed" });
  }

  const apiKey = process.env.OPENROUTER_API_KEY;
  const supabaseUrl = process.env.VITE_SUPABASE_URL;
  const supabaseAnonKey = process.env.VITE_SUPABASE_ANON_KEY;
  if (!apiKey) return res.status(500).json({ error: "OPENROUTER_API_KEY belum diatur di Vercel." });
  if (!supabaseUrl || !supabaseAnonKey) return res.status(500).json({ error: "Konfigurasi Supabase server belum lengkap." });

  const auth = req.headers.authorization || "";
  if (!auth.startsWith("Bearer ")) return res.status(401).json({ error: "Silakan masuk terlebih dahulu." });

  // Validasi token ke Supabase Auth; jangan percaya header Bearer yang hanya ada bentuknya.
  try {
    const authCheck = await fetch(`${supabaseUrl.replace(/\/$/, "")}/auth/v1/user`, {
      headers: { "apikey": supabaseAnonKey, "Authorization": auth }
    });
    if (!authCheck.ok) return res.status(401).json({ error: "Sesi tidak valid. Silakan masuk kembali." });
  } catch {
    return res.status(502).json({ error: "Tidak dapat memvalidasi sesi Supabase." });
  }

  const { messages, model } = req.body || {};
  if (!Array.isArray(messages) || messages.length === 0) {
    return res.status(400).json({ error: "Pesan tidak valid." });
  }
  const allowedModels = [
    "openrouter/auto",
    "openai/gpt-4o-mini",
    "google/gemini-2.0-flash-001",
    "anthropic/claude-3.5-haiku"
  ];
  const selectedModel = allowedModels.includes(model)
    ? model
    : (process.env.OPENROUTER_MODEL || "openrouter/auto");

  const safeMessages = messages
    .filter(m => m && ["user", "assistant"].includes(m.role) && typeof m.content === "string")
    .slice(-30)
    .map(m => ({ role: m.role, content: m.content.slice(0, 12000) }));
  if (!safeMessages.length) return res.status(400).json({ error: "Tidak ada pesan yang dapat diproses." });

  try {
    const upstream = await fetch("https://openrouter.ai/api/v1/chat/completions", {
      method: "POST",
      headers: {
        "Authorization": `Bearer ${apiKey}`,
        "Content-Type": "application/json",
        "HTTP-Referer": process.env.APP_URL || "https://vexoril-ai.vercel.app",
        "X-Title": "Vexoril AI"
      },
      body: JSON.stringify({
        model: selectedModel,
        messages: safeMessages,
        temperature: 0.7
      })
    });
    const data = await upstream.json();
    if (!upstream.ok) return res.status(upstream.status).json({ error: data?.error?.message || "OpenRouter gagal memproses permintaan." });
    return res.status(200).json(data);
  } catch {
    return res.status(502).json({ error: "Tidak dapat terhubung ke layanan AI." });
  }
}
