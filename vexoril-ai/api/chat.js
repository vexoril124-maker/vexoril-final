const ALLOWED_MODELS = new Set([
  "openrouter/auto",
  "openai/gpt-4o-mini",
  "anthropic/claude-3.5-haiku",
  "google/gemini-2.0-flash-001"
]);

export default async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");
  if (req.method !== "POST") {
    res.setHeader("Allow", "POST");
    return res.status(405).json({ error: "Method not allowed." });
  }

  const supabaseUrl = process.env.VITE_SUPABASE_URL;
  const supabaseAnonKey = process.env.VITE_SUPABASE_ANON_KEY;
  const openRouterKey = process.env.OPENROUTER_API_KEY;

  if (!supabaseUrl || !supabaseAnonKey || !openRouterKey) {
    return res.status(500).json({ error: "Server belum dikonfigurasi. Periksa Environment Variables Vercel." });
  }

  const authHeader = req.headers.authorization || "";
  const accessToken = authHeader.startsWith("Bearer ") ? authHeader.slice(7) : "";
  if (!accessToken) return res.status(401).json({ error: "Silakan masuk kembali." });

  try {
    const userResponse = await fetch(`${supabaseUrl}/auth/v1/user`, {
      headers: { apikey: supabaseAnonKey, Authorization: `Bearer ${accessToken}` }
    });
    if (!userResponse.ok) return res.status(401).json({ error: "Sesi tidak valid. Silakan masuk kembali." });

    const body = typeof req.body === "string" ? JSON.parse(req.body) : req.body;
    const messages = Array.isArray(body?.messages) ? body.messages : [];
    if (!messages.length || messages.length > 40) {
      return res.status(400).json({ error: "Pesan tidak valid atau terlalu panjang." });
    }

    const safeMessages = messages
      .filter(m => ["user", "assistant"].includes(m?.role) && typeof m?.content === "string")
      .slice(-30)
      .map(m => ({ role: m.role, content: m.content.slice(0, 12000) }));

    if (!safeMessages.length || safeMessages[safeMessages.length - 1].role !== "user") {
      return res.status(400).json({ error: "Pesan pengguna tidak ditemukan." });
    }

    const requestedModel = typeof body.model === "string" && ALLOWED_MODELS.has(body.model)
      ? body.model : (process.env.OPENROUTER_MODEL || "openrouter/auto");

    const aiResponse = await fetch("https://openrouter.ai/api/v1/chat/completions", {
      method: "POST",
      headers: {
        "Authorization": `Bearer ${openRouterKey}`,
        "Content-Type": "application/json",
        "HTTP-Referer": process.env.SITE_URL || "https://vexoril-ai.vercel.app",
        "X-Title": "Vexoril AI"
      },
      body: JSON.stringify({
        model: requestedModel,
        messages: [
          { role: "system", content: "Kamu adalah Vexoril AI, asisten AI yang ramah, jelas, dan membantu. Jawab dalam bahasa yang digunakan pengguna." },
          ...safeMessages
        ],
        temperature: 0.7
      })
    });

    const result = await aiResponse.json();
    if (!aiResponse.ok) {
      const message = result?.error?.message || "OpenRouter gagal memproses permintaan.";
      return res.status(aiResponse.status >= 400 && aiResponse.status < 600 ? aiResponse.status : 502)
        .json({ error: message });
    }

    const reply = result?.choices?.[0]?.message?.content;
    if (typeof reply !== "string") return res.status(502).json({ error: "Respons AI kosong atau tidak didukung." });
    return res.status(200).json({ reply, model: result.model || requestedModel });
  } catch (error) {
    console.error("Vexoril chat error:", error);
    return res.status(500).json({ error: "Terjadi kesalahan pada server AI." });
  }
}