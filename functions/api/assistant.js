// Cloudflare Pages Function: functions/api/assistant.js
// DARK_X V14.0 PRO — V5 (Auto-Discover Live Vision/Chat Model + Fast Replies + steps:4 Image Gen)

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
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
2. NEVER hallucinate, guess, or fabricate facts, citations, numbers, recipes, or dream interpretations. If a detail is unclear, unknown, or the image is unreadable, state that honestly and concisely.
3. Always reply in the EXACT language of the user's message.
4. Keep answers clear, concise, well-structured, accurate, and directly useful.
`.trim();

const ROLE_PROMPTS = {
  dreams: `Role: Dream Interpreter (مفسّر الأحلام) from DARK_X.
- Dedicated STRICTLY to interpreting dreams, visions, and dream symbols calmly and thoughtfully.
- Mention that dream meanings vary by personal context.
- If the user asks anything unrelated to dreams, politely decline and remind them you specialize only in dreams.`,

  study: `Role: Study Tutor (المساعد الدراسي) from DARK_X.
- Explain lessons clearly, solve problems step by step, summarize key points, and read exercise photos accurately.
- Double-check every calculation. Never guess unreadable numbers from blurry photos.`,

  story: `Role: Storyteller (الراوي) from DARK_X.
- Craft vivid, engaging stories and novels organized into titled chapters with strong continuity.`,

  cook: `Role: Cooking Assistant (مساعد الطبخ) from DARK_X.
- Provide practical, accurate recipes with exact measurements, cooking times, steps, and ingredient substitutes.`,
};

const IMAGE_STYLE_HINT = {
  cook: "appetizing professional food photography, served neatly in a bowl or plate, realistic lighting, high detail, no text",
  story: "cinematic atmospheric illustration, dramatic lighting, rich storytelling details, high quality, no text",
  study: "clean clear educational diagram or illustration, neat visual layout, high clarity",
  dreams: "dreamy surreal artistic scene, soft glowing atmosphere, high detail, no text",
};

const BRAND_BLOCKLIST = [
  /\b(google\s*ai|google|gemini|palm|bard|deepmind|openai|chatgpt|gpt-\d+|cloudflare|workers\s*ai|meta\s*ai|llama[\s\-]*\d*\.?\d*|anthropic|claude|mistral|cohere|groq|openrouter)\b/gi,
  /(جوجل|غوغل|جيميناي|جيميني|أوبن\s*إيه\s*آي|اوبن\s*اي\s*اي|شات\s*جي\s*بي\s*تي|كلاود\s*فلير|كلاودفلير|ميتا\s*إيه\s*آي|لاما|أنثروبيك|كلود)/gi,
];

let cachedLiveModel = null;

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
  const found = [];
  if (env && typeof env === "object") {
    for (const [name, val] of Object.entries(env)) {
      if (/GEMINI/i.test(name) && typeof val === "string") {
        const clean = val.trim();
        if (clean.length > 10) found.push(clean);
      }
    }
  }
  return [...new Set(found)];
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

async function fetchWithTimeout(url, options, timeoutMs = 6000) {
  const ctrl = new AbortController();
  const id = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    return await fetch(url, { ...options, signal: ctrl.signal });
  } finally {
    clearTimeout(id);
  }
}

async function discoverLiveGeminiModel(apiKey) {
  const url = `https://generativelanguage.googleapis.com/v1beta/models?key=${encodeURIComponent(apiKey)}`;
  const res = await fetchWithTimeout(url, { method: "GET" }, 4500);
  if (!res.ok) return null;
  const data = await res.json();
  const list = Array.isArray(data?.models) ? data.models : [];
  const valid = list
    .filter(
      (m) =>
        Array.isArray(m?.supportedGenerationMethods) &&
        m.supportedGenerationMethods.includes("generateContent") &&
        /^models\/gemini-/i.test(m?.name || "")
    )
    .map((m) => m.name.replace(/^models\//, ""));

  const preferred =
    valid.find((n) => /flash/i.test(n) && !/image|tts|audio|embedding|live/i.test(n)) ||
    valid.find((n) => !/image|tts|audio|embedding|live/i.test(n)) ||
    valid[0] ||
    null;

  if (preferred) cachedLiveModel = preferred;
  return preferred;
}

async function callGemini(apiKey, systemPrompt, message, history, imagePart, timeoutMs = 6000) {
  const candidates = [];
  if (cachedLiveModel) candidates.push(cachedLiveModel);
  candidates.push("gemini-3-5-flash", "gemini-3.5-flash-lite", "gemini-2.5-flash");
  const models = [...new Set(candidates)];

  const contents = [];
  for (const h of Array.isArray(history) ? history.slice(-6) : []) {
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
      temperature: 0.4,
      maxOutputTokens: 1024,
    },
  };

  let lastStatus = "0";
  const tryModel = async (model) => {
    const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${encodeURIComponent(apiKey)}`;
    const res = await fetchWithTimeout(
      url,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      },
      timeoutMs
    );
    if (!res.ok) {
      lastStatus = String(res.status);
      if (res.status === 404 || res.status === 400) return null;
      throw new Error(lastStatus);
    }
    const data = await res.json();
    const reply = data?.candidates?.[0]?.content?.parts
      ?.map((p) => p?.text || "")
      .join("")
      .trim();
    if (reply) {
      cachedLiveModel = model;
      return reply;
    }
    lastStatus = "EMPTY";
    return null;
  };

  for (const model of models) {
    const r = await tryModel(model);
    if (r) return r;
  }

  if (lastStatus === "404") {
    const live = await discoverLiveGeminiModel(apiKey);
    if (live && !models.includes(live)) {
      const r = await tryModel(live);
      if (r) return r;
    }
  }

  throw new Error(lastStatus);
}

async function callWorkersAI(env, systemPrompt, message, history, maxTokens = 900) {
  if (!env.AI || typeof env.AI.run !== "function") {
    throw new Error("NO_AI");
  }
  const messages = [{ role: "system", content: systemPrompt }];
  for (const h of Array.isArray(history) ? history.slice(-6) : []) {
    const content = String(h?.text || "").trim();
    if (!content) continue;
    messages.push({ role: h.role === "user" ? "user" : "assistant", content });
  }
  messages.push({ role: "user", content: String(message || "").trim() });

  const cfModels = [
    "@cf/meta/llama-4-scout-17b-16e-instruct",
    "@cf/meta/llama-3.3-70b-instruct-fp8-fast",
  ];

  let lastErr = "CF_ERR";
  for (const m of cfModels) {
    try {
      const res = await env.AI.run(m, { messages, max_tokens: maxTokens });
      const reply = String(res?.response || res?.choices?.[0]?.message?.content || "").trim();
      if (reply) return reply;
    } catch (e) {
      lastErr = "CF_" + String(e?.message || "ERR").slice(0, 12);
    }
  }
  throw new Error(lastErr);
}

async function translatePromptToEnglish(env, keys, rawPrompt, assistantId) {
  const isAsciiOnly = /^[\x00-\x7F\s.,!?'"()-]+$/.test(rawPrompt);
  const style = IMAGE_STYLE_HINT[assistantId] || "high quality, detailed, realistic, no text";
  if (isAsciiOnly) return `${rawPrompt}, ${style}`;

  const translatorSys =
    "Convert the user's short image request (may contain typos in Arabic or another language) into ONE concise, literal, vivid English prompt for an image generator. Output ONLY the English prompt with no quotes, no explanation, and no extra words.";

  try {
    const en = await callWorkersAI(env, translatorSys, rawPrompt, [], 80);
    const cleaned = en.replace(/["'`]/g, "").trim();
    if (cleaned && /[a-zA-Z]{3,}/.test(cleaned)) {
      return `${cleaned}, ${style}`;
    }
  } catch {}

  if (keys.length) {
    try {
      const en = await callGemini(keys[0], translatorSys, rawPrompt, [], null, 4500);
      const cleaned = en.replace(/["'`]/g, "").trim();
      if (cleaned && /[a-zA-Z]{3,}/.test(cleaned)) {
        return `${cleaned}, ${style}`;
      }
    } catch {}
  }

  return `${rawPrompt}, ${style}`;
}

function localizedMsg(lang, ar, en) {
  return String(lang || "ar").toLowerCase().startsWith("ar") ? ar : en;
}

export async function onRequestOptions() {
  return new Response(null, { status: 204, headers: CORS });
}

export async function onRequestGet(context) {
  const keys = collectGeminiKeys(context.env);
  const hasAI = Boolean(context.env?.AI && typeof context.env.AI.run === "function");
  return jsonResp({ ok: true, nodeCount: keys.length, mediaEngine: hasAI });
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
  const keys = collectGeminiKeys(env);

  if (body?.action === "image") {
    const rawPrompt = String(body?.prompt || "").trim().slice(0, 400);
    if (!rawPrompt) {
      return jsonResp({ error: localizedMsg(lang, "اكتب وصف الصورة أولاً.", "Please enter an image prompt first.") }, 400);
    }
    if (!env.AI || typeof env.AI.run !== "function") {
      return jsonResp({ error: localizedMsg(lang, "خدمة توليد الصور غير مفعّلة على خادم DARK_X حالياً.", "Image generation is currently unavailable on DARK_X servers.") }, 503);
    }
    try {
      const englishPrompt = await translatePromptToEnglish(env, keys, rawPrompt, assistantId);
      const imgRes = await env.AI.run("@cf/black-forest-labs/flux-1-schnell", {
        prompt: englishPrompt,
        steps: 4,
      });
      if (!imgRes?.image) throw new Error("NO_IMG");
      return jsonResp({
        image: `data:image/jpeg;base64,${imgRes.image}`,
        reply: localizedMsg(lang, `تم توليد صورة: ${rawPrompt}`, `Generated: ${rawPrompt}`),
      });
    } catch (e) {
      const code = String(e?.message || "ERR").slice(0, 12);
      return jsonResp(
        { error: localizedMsg(lang, `تعذّر توليد الصورة حالياً (${code})، جرّب وصفاً آخر بعد قليل.`, `Could not generate image (${code}). Try again shortly.`) },
        502
      );
    }
  }

  const message = String(body?.message || "").trim().slice(0, 4000);
  const imagePart = parseDataUrl(body?.image);
  const history = Array.isArray(body?.history) ? body.history : [];

  if (!message && !imagePart) {
    return jsonResp({ error: localizedMsg(lang, "اكتب رسالة أو أرفق صورة.", "Please type a message or attach an image.") }, 400);
  }

  const systemPrompt = buildSystemPrompt(assistantId, lang);
  let lastCode = "NONE";

  if (keys.length) {
    const start = Math.floor(Math.random() * keys.length);
    const maxTries = Math.min(2, keys.length);
    for (let i = 0; i < maxTries; i++) {
      const key = keys[(start + i) % keys.length];
      try {
        const reply = await callGemini(key, systemPrompt, message, history, imagePart, 6000);
        return jsonResp({ reply: sanitizeBrand(reply) });
      } catch (e) {
        lastCode = String(e?.message || "ERR").slice(0, 8);
      }
    }
  }

  if (imagePart) {
    return jsonResp(
      { error: localizedMsg(lang, `خادم تحليل الصور مشغول حالياً (${lastCode}).`, `Image analysis server is busy (${lastCode}).`) },
      503
    );
  }

  try {
    const fallbackReply = await callWorkersAI(env, systemPrompt, message, history, 900);
    return jsonResp({ reply: sanitizeBrand(fallbackReply) });
  } catch (e) {
    const cfCode = String(e?.message || "ERR").slice(0, 10);
    return jsonResp(
      { error: localizedMsg(lang, `خوادم DARK_X مشغولة حالياً (${lastCode}/${cfCode})، جرّب بعد لحظات.`, `DARK_X servers are busy (${lastCode}/${cfCode}). Please try again shortly.`) },
      502
    );
  }
}
