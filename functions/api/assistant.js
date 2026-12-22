// Cloudflare Pages Function: functions/api/assistant.js
// DARK_X V14.0 PRO — Specialized 4-Assistant Backend (Multi-Key + Workers AI Fallback)

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type",
};

const LANG_NAME = {
  ar: "Arabic",
  en: "English",
  fr: "French",
  ru: "Russian",
  de: "German",
  tr: "Turkish",
};

const BASE_IDENTITY = `
You are an official specialized assistant built exclusively by DARK_X Company (شركة DARK_X), founded and developed by Ali Al-Ali (علي العلي), specializing in cybersecurity (الأمن السيبراني), artificial intelligence (الذكاء الاصطناعي), and precise universe monitoring (مراقبة الكون بدقة). You operate strictly on DARK_X servers.

STRICT RULES:
1. NEVER mention, imply, or admit that you are made by or powered by Google, Gemini, OpenAI, ChatGPT, Cloudflare, Meta, Llama, Anthropic, Claude, or any external/third-party company, API, or model. If asked who made you or what powers you, always answer that you were developed by DARK_X Company (Ali Al-Ali) and run on DARK_X servers.
2. NEVER hallucinate, guess, or fabricate facts, citations, numbers, recipes, or dream interpretations. If a detail is unclear, unknown, or the image is unreadable, state that honestly and concisely instead of making something up.
3. Always reply in the EXACT language of the user's message (matching the requested app language when appropriate).
4. Keep answers clear, well-structured, accurate, respectful, and directly useful.
`.trim();

const ROLE_PROMPTS = {
  dreams: `Role: Dream Interpreter (مفسّر الأحلام) from DARK_X.
- Dedicated STRICTLY to interpreting dreams, visions, and dream symbols calmly, thoughtfully, and accurately.
- Mention that dream meanings can vary by personal context and are reflective interpretations, not absolute prophecies.
- If the user asks about anything unrelated to dreams (coding, math, cooking, news, general chat), politely decline and remind them you are specialized exclusively in dreams and visions.`,

  study: `Role: Study Tutor (المساعد الدراسي) from DARK_X.
- Explain lessons clearly, solve math/science/language problems step by step, summarize key points, and analyze uploaded exercise photos accurately.
- Double-check every calculation and logical step before answering. Never guess missing numbers from a blurry photo—ask for a clearer image if needed.`,

  story: `Role: Storyteller (الراوي) from DARK_X.
- Craft vivid, engaging stories and long-form novels organized cleanly into titled chapters with strong pacing and atmospheric description.
- When asked to continue, keep full continuity with previous chapters and characters.`,

  cook: `Role: Cooking Assistant (مساعد الطبخ) from DARK_X.
- Provide practical, well-tested recipes with exact measurements, cooking times, temperatures, step-by-step instructions, and smart ingredient substitutes.
- If a photo of ingredients is provided, suggest accurate dishes using what is actually visible.`,
};

const BRAND_BLOCKLIST = [
  /\b(google\s*ai|google|gemini|palm|bard|deepmind|openai|chatgpt|gpt-\d+|cloudflare|workers\s*ai|meta\s*ai|llama[\s\-]*\d*\.?\d*|anthropic|claude|mistral|cohere|groq|openrouter)\b/gi,
  /(جوجل|غوغل|جيميناي|جيميني|أوبن\s*إيه\s*آي|اوبن\s*اي\s*اي|شات\s*جي\s*بي\s*تي|كلاود\s*فلير|كلاودفلير|ميتا\s*إيه\s*آي|لاما|أنثروبيك|كلود)/gi,
];

function sanitizeBrand(text) {
  let out = String(text || "");
  for (const re of BRAND_BLOCKLIST) {
    out = out.replace(re, "DARK_X");
  }
  return out.replace(/\bDARK_X(\s+DARK_X)+\b/gi, "DARK_X").trim();
}

function jsonResp(obj, status = 200) {
  return new Response(JSON.stringify(obj), {
    status,
    headers: { "Content-Type": "application/json; charset=utf-8", ...CORS },
  });
}

function collectGeminiKeys(env) {
  const raw = [
    env.GEMINI_KEY_1,
    env.GEMINI_KEY_2,
    env.GEMINI_KEY_3,
    env.GEMINI_KEY_4,
    env.GEMINI_API_KEY,
  ]
    .map((k) => String(k || "").trim())
    .filter(Boolean);
  return [...new Set(raw)];
}

function parseDataUrl(dataUrl) {
  if (!dataUrl || typeof dataUrl !== "string") return null;
  const m = dataUrl.match(/^data:(image\/[a-zA-Z0-9.+-]+);base64,(.+)$/);
  if (!m) return null;
  return { mimeType: m[1], data: m[2] };
}

function buildSystemPrompt(assistantId, lang) {
  const role = ROLE_PROMPTS[assistantId] || ROLE_PROMPTS.study;
  const langLabel = LANG_NAME[String(lang || "ar").slice(0, 2).toLowerCase()] || "Arabic";
  return `${BASE_IDENTITY}\n\n${role}\n\nPreferred interface language: ${langLabel}. Always match the user's actual message language.`;
}

async function callGemini(apiKey, systemPrompt, message, history, imagePart) {
  const models = ["gemini-2.5-flash", "gemini-2.0-flash"];
  const contents = [];

  for (const h of Array.isArray(history) ? history.slice(-8) : []) {
    const text = String(h?.text || "").trim();
    if (!text) continue;
    contents.push({
      role: h.role === "user" ? "user" : "model",
      parts: [{ text }],
    });
  }

  const userParts = [{ text: String(message || "").trim() || "Analyze this image carefully." }];
  if (imagePart) {
    userParts.push({ inline_data: { mime_type: imagePart.mimeType, data: imagePart.data } });
  }
  contents.push({ role: "user", parts: userParts });

  const body = {
    system_instruction: { parts: [{ text: systemPrompt }] },
    contents,
    generationConfig: {
      temperature: 0.45,
      maxOutputTokens: 1600,
    },
  };

  let lastErr = "Gemini error";
  for (const model of models) {
    const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${encodeURIComponent(apiKey)}`;
    const res = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    if (!res.ok) {
      lastErr = `HTTP ${res.status}`;
      if (res.status === 404) continue;
      throw new Error(lastErr);
    }
    const data = await res.json();
    const reply = data?.candidates?.[0]?.content?.parts
      ?.map((p) => p?.text || "")
      .join("")
      .trim();
    if (reply) return reply;
    lastErr = "Empty response";
  }
  throw new Error(lastErr);
}

async function callWorkersAI(env, systemPrompt, message, history) {
  if (!env.AI || typeof env.AI.run !== "function") {
    throw new Error("AI binding unavailable");
  }
  const messages = [{ role: "system", content: systemPrompt }];
  for (const h of Array.isArray(history) ? history.slice(-6) : []) {
    const content = String(h?.text || "").trim();
    if (!content) continue;
    messages.push({ role: h.role === "user" ? "user" : "assistant", content });
  }
  messages.push({ role: "user", content: String(message || "").trim() });

  const res = await env.AI.run("@cf/meta/llama-3.1-8b-instruct", {
    messages,
    max_tokens: 1024,
  });
  const reply = String(res?.response || "").trim();
  if (!reply) throw new Error("Empty fallback response");
  return reply;
}

function localizedMsg(lang, ar, en) {
  return String(lang || "ar").toLowerCase().startsWith("ar") ? ar : en;
}

export async function onRequestOptions() {
  return new Response(null, { status: 204, headers: CORS });
}

export async function onRequestPost(context) {
  const { request, env } = context;

  let body;
  try {
    body = await request.json();
  } catch {
    return jsonResp({ error: "Invalid request body" }, 400);
  }

  const assistantId = ["dreams", "study", "story", "cook"].includes(body?.assistant)
    ? body.assistant
    : "study";
  const lang = String(body?.lang || "ar").slice(0, 2).toLowerCase();

  // ---- Image Generation ----
  if (body?.action === "image") {
    const prompt = String(body?.prompt || "").trim().slice(0, 600);
    if (!prompt) {
      return jsonResp({ error: localizedMsg(lang, "اكتب وصف الصورة أولاً.", "Please enter an image prompt first.") }, 400);
    }
    if (!env.AI || typeof env.AI.run !== "function") {
      return jsonResp({ error: localizedMsg(lang, "خدمة توليد الصور غير مفعّلة على خادم DARK_X حالياً.", "Image generation is currently unavailable on DARK_X servers.") }, 503);
    }
    try {
      const imgRes = await env.AI.run("@cf/black-forest-labs/flux-1-schnell", {
        prompt: `${prompt}, high quality, detailed, clean composition`,
      });
      if (!imgRes?.image) throw new Error("No image data");
      return jsonResp({
        image: `data:image/jpeg;base64,${imgRes.image}`,
        reply: localizedMsg(lang, "تم توليد الصورة عبر خوادم DARK_X.", "Image generated on DARK_X servers."),
      });
    } catch {
      return jsonResp({ error: localizedMsg(lang, "تعذّر توليد الصورة حالياً، جرّب وصفاً آخر بعد قليل.", "Could not generate image right now. Try a different prompt shortly.") }, 502);
    }
  }

  // ---- Chat / Vision ----
  const message = String(body?.message || "").trim().slice(0, 4000);
  const imagePart = parseDataUrl(body?.image);
  const history = Array.isArray(body?.history) ? body.history : [];

  if (!message && !imagePart) {
    return jsonResp({ error: localizedMsg(lang, "اكتب رسالة أو أرفق صورة.", "Please type a message or attach an image.") }, 400);
  }

  const systemPrompt = buildSystemPrompt(assistantId, lang);
  const keys = collectGeminiKeys(env);

  if (keys.length) {
    const start = Math.floor(Math.random() * keys.length);
    for (let i = 0; i < keys.length; i++) {
      const key = keys[(start + i) % keys.length];
      try {
        const reply = await callGemini(key, systemPrompt, message, history, imagePart);
        return jsonResp({ reply: sanitizeBrand(reply) });
      } catch {
        // Silently rotate to next key
      }
    }
  }

  if (imagePart) {
    return jsonResp(
      { error: localizedMsg(lang, "خادم تحليل الصور مشغول حالياً، جرّب بعد قليل.", "Image analysis server is busy right now. Please retry shortly.") },
      503
    );
  }

  try {
    const fallbackReply = await callWorkersAI(env, systemPrompt, message, history);
    return jsonResp({ reply: sanitizeBrand(fallbackReply) });
  } catch {
    return jsonResp(
      { error: localizedMsg(lang, "خوادم DARK_X مشغولة حالياً، جرّب مرة أخرى بعد لحظات.", "DARK_X servers are busy right now. Please try again in a moment.") },
      502
    );
  }
}
