
import { requireUser, fail } from "./_lib.js";

export const config = { maxDuration: 60 };

const ALLOWED_MODELS = new Set([
  "openrouter/auto",
  "openai/gpt-4o-mini",
  "anthropic/claude-haiku-4.5",
  "google/gemini-3.8-flash"
]);

export default async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");

  if (req.method !== "POST") {
    res.setHeader("Allow", "POST");
    return res.status(405).json({ error: "Method not allowed." });
  }

  const openRouterKey = process.env.OPENROUTER_API_KEY;

  if (!openRouterKey) {
    return res.status(500).json({
      error: "OPENROUTER_API_KEY belum dikonfigurasi."
    });
  }

  try {
    await requireUser(req);

    const body = typeof req.body === "string"
      ? JSON.parse(req.body)
      : req.body;

    const messages = Array.isArray(body?.messages)
      ? body.messages
      : [];

    if (!messages.length || messages.length > 40) {
      return res.status(400).json({
        error: "Pesan tidak valid atau terlalu panjang."
      });
    }

    const safeMessages = messages
      .filter(m =>
        ["user", "assistant"].includes(m?.role) &&
        typeof m?.content === "string"
      )
      .slice(-30)
      .map(m => ({
        role: m.role,
        content: m.content.slice(0, 12000)
      }));

    if (
      !safeMessages.length ||
      safeMessages[safeMessages.length - 1].role !== "user"
    ) {
      return res.status(400).json({
        error: "Pesan pengguna tidak ditemukan."
      });
    }

    // Lampiran hanya ditempelkan ke pesan pengguna terakhir.
    const files = Array.isArray(body.attachments) ? body.attachments.slice(0, 3) : [];
    if (files.length) {
      const last = safeMessages[safeMessages.length - 1];
      const parts = [{ type: "text", text: last.content }];
      for (const f of files) {
        const name = String(f?.name || "file").slice(0, 100);
        const data = typeof f?.data === "string" ? f.data : "";
        if (f?.kind === "image" && /^data:image\/(jpeg|png|webp);base64,/.test(data)) {
          parts.push({ type: "image_url", image_url: { url: data } });
        } else if (f?.kind === "pdf" && data.startsWith("data:application/pdf;base64,")) {
          parts.push({ type: "file", file: { filename: name, file_data: data } });
        } else if (f?.kind === "text") {
          parts.push({ type: "text", text: `Isi file ${name}:\n${data.slice(0, 40000)}` });
        }
      }
      last.content = parts;
    }

    const requestedModel =
      typeof body.model === "string" &&
      ALLOWED_MODELS.has(body.model)
        ? body.model
        : "openrouter/auto";

    const aiResponse = await fetch(
      "https://openrouter.ai/api/v1/chat/completions",
      {
        method: "POST",
        headers: {
          Authorization: `Bearer ${openRouterKey}`,
          "Content-Type": "application/json",
          "HTTP-Referer":
            process.env.SITE_URL ||
            "https://vexoril-ai.vercel.app",
          "X-Title": "Vexoril AI"
        },
        body: JSON.stringify({
          model: requestedModel,
          messages: [
            {
              role: "system",
              content:
                "Kamu adalah Vexoril AI, asisten AI yang ramah, jelas, dan membantu. Jawab dalam bahasa yang digunakan pengguna."
            },
            ...safeMessages
          ],
          temperature: 0.7
        })
      }
    );

    const result = await aiResponse.json();

    if (!aiResponse.ok) {
      return res.status(502).json({
        error:
          result?.error?.message ||
          "OpenRouter gagal memproses permintaan."
      });
    }

    const reply = result?.choices?.[0]?.message?.content;

    if (typeof reply !== "string") {
      return res.status(502).json({
        error: "Respons AI kosong atau tidak didukung."
      });
    }

    return res.status(200).json({
      reply,
      model: result.model || requestedModel
    });
  } catch (error) {
    return fail(res, error);
  }
}
