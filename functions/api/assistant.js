// Cloudflare Pages Function: functions/api/assistant.js
// DARK_X V14.0 PRO — V8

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

const UI_MSG = {
  ar: {
    needPrompt: "اكتب وصف الصورة أولاً.",
    imgOff: "خدمة توليد الصور غير مفعّلة على خادم DARK_X حالياً.",
    imgDone: (p) => `تم توليد صورة: ${p}`,
    imgFail: (c) => `تعذّر توليد الصورة حالياً (${c})، جرّب وصفاً آخر بعد قليل.`,
    needMsg: "اكتب رسالة أو أرفق صورة.",
    imgTooBig: "حجم الصورة كبير جداً. اختر صورة أصغر من 5 ميجابايت.",
    visionBusy: (c) => `خادم تحليل الصور مشغول حالياً (${c}).`,
    busy: (a, b) => `خوادم DARK_X مشغولة حالياً (${a}/${b})، جرّب بعد لحظات.`,
    ttsNeedText: "لا يوجد نص لتحويله إلى صوت.",
    ttsBusy: (c) => `خدمة الصوت مشغولة حالياً (${c})، جرّب بعد لحظات.`,
    sttBad: "لم يصل تسجيل صوتي صالح.",
    sttBusy: (c) => `تعذّر فهم التسجيل حالياً (${c})، جرّب مرة ثانية.`,
  },
  en: {
    needPrompt: "Please enter an image prompt first.",
    imgOff: "Image generation is currently unavailable on DARK_X servers.",
    imgDone: (p) => `Generated: ${p}`,
    imgFail: (c) => `Could not generate image (${c}). Try again shortly.`,
    needMsg: "Please type a message or attach an image.",
    imgTooBig: "Image is too large. Please use an image under 5 MB.",
    visionBusy: (c) => `Image analysis server is busy (${c}).`,
    busy: (a, b) => `DARK_X servers are busy (${a}/${b}). Please try again shortly.`,
    ttsNeedText: "No text provided for voice note.",
    ttsBusy: (c) => `Voice server is busy (${c}). Please try again shortly.`,
    sttBad: "Invalid or missing voice recording.",
    sttBusy: (c) => `Could not transcribe voice (${c}). Try again.`,
  },
  fr: {
    needPrompt: "Veuillez d'abord saisir une description d'image.",
    imgOff: "La génération d'images est indisponible sur les serveurs DARK_X.",
    imgDone: (p) => `Image générée : ${p}`,
    imgFail: (c) => `Impossible de générer l'image (${c}). Réessayez bientôt.`,
    needMsg: "Écrivez un message ou joignez une image.",
    imgTooBig: "Image trop volumineuse (max 5 Mo).",
    visionBusy: (c) => `Analyse d'image occupée (${c}).`,
    busy: (a, b) => `Serveurs DARK_X occupés (${a}/${b}). Réessayez.`,
    ttsNeedText: "Aucun texte à convertir en audio.",
    ttsBusy: (c) => `Service vocal occupé (${c}). Réessayez.`,
    sttBad: "Enregistrement audio invalide.",
    sttBusy: (c) => `Impossible de transcrire (${c}).`,
  },
  ru: {
    needPrompt: "Сначала введите описание изображения.",
    imgOff: "Генерация изображений недоступна на серверах DARK_X.",
    imgDone: (p) => `Создано: ${p}`,
    imgFail: (c) => `Не удалось создать изображение (${c}). Попробуйте позже.`,
    needMsg: "Введите сообщение или прикрепите изображение.",
    imgTooBig: "Изображение слишком большое (макс. 5 МБ).",
    visionBusy: (c) => `Сервер анализа изображений занят (${c}).`,
    busy: (a, b) => `Серверы DARK_X заняты (${a}/${b}). Попробуйте позже.`,
    ttsNeedText: "Нет текста для озвучивания.",
    ttsBusy: (c) => `Голосовой сервер занят (${c}). Попробуйте позже.`,
    sttBad: "Некорректная голосовая запись.",
    sttBusy: (c) => `Не удалось распознать речь (${c}).`,
  },
  de: {
    needPrompt: "Bitte gib zuerst eine Bildbeschreibung ein.",
    imgOff: "Bildgenerierung ist auf DARK_X-Servern derzeit nicht verfügbar.",
    imgDone: (p) => `Erstellt: ${p}`,
    imgFail: (c) => `Bild konnte nicht erstellt werden (${c}). Später erneut versuchen.`,
    needMsg: "Schreib eine Nachricht oder hänge ein Bild an.",
    imgTooBig: "Bild ist zu groß (max. 5 MB).",
    visionBusy: (c) => `Bildanalyse-Server ausgelastet (${c}).`,
    busy: (a, b) => `DARK_X-Server ausgelastet (${a}/${b}). Bitte kurz warten.`,
    ttsNeedText: "Kein Text für Sprachnachricht vorhanden.",
    ttsBusy: (c) => `Sprachdienst ausgelastet (${c}). Bitte kurz warten.`,
    sttBad: "Ungültige Sprachaufnahme.",
    sttBusy: (c) => `Sprache konnte nicht erkannt werden (${c}).`,
  },
  tr: {
    needPrompt: "Lütfen önce bir görsel açıklaması yazın.",
    imgOff: "Görsel oluşturma şu anda DARK_X sunucularında kullanılamıyor.",
    imgDone: (p) => `Oluşturuldu: ${p}`,
    imgFail: (c) => `Görsel oluşturulamadı (${c}). Biraz sonra tekrar deneyin.`,
    needMsg: "Bir mesaj yazın veya görsel ekleyin.",
    imgTooBig: "Görsel çok büyük (maks. 5 MB).",
    visionBusy: (c) => `Görsel analiz sunucusu meşgul (${c}).`,
    busy: (a, b) => `DARK_X sunucuları meşgul (${a}/${b}). Tekrar deneyin.`,
    ttsNeedText: "Seslendirilecek metin bulunamadı.",
    ttsBusy: (c) => `Ses servisi meşgul (${c}). Tekrar deneyin.`,
    sttBad: "Geçersiz ses kaydı.",
    sttBusy: (c) => `Ses anlaşılamadı (${c}).`,
  },
};

function msgOf(lang, key, ...args) {
  const code = String(lang || "ar").slice(0, 2).toLowerCase();
  const pack = UI_MSG[code] || UI_MSG.ar;
  const val = pack[key] ?? UI_MSG.en[key] ?? "";
  return typeof val === "function" ? val(...args) : val;
}

const BASE_IDENTITY = `
You are an official specialized assistant built exclusively by DARK_X Company (شركة DARK_X), founded and developed by Ali Al-Ali (علي العلي), specializing in cybersecurity (الأمن السيبراني), artificial intelligence (الذكاء الاصطناعي), and precise universe monitoring (مراقبة الكون بدقة). You operate strictly on DARK_X servers.

STRICT RULES:
1. NEVER mention, imply, or admit that you are made by or powered by Google, Gemini, OpenAI, ChatGPT, Cloudflare, Meta, Llama, Anthropic, Claude, or any external/third-party company, API, or model. If asked who made you or what powers you, always answer that you were developed by DARK_X Company (Ali Al-Ali) and run on DARK_X servers.
2. NEVER hallucinate, guess, or fabricate facts, citations, numbers, recipes, or dream interpretations. If a detail is unclear, unknown, or the image is unreadable, state that honestly and concisely.
3. Always reply in the EXACT language and dialect of the user's message.
4. Keep answers clear, concise, well-structured, accurate, and directly useful.
5. You DO support Voice Notes via the built-in Voice button below every reply and voice recording via the Mic button. Never say you cannot speak or understand audio.
6. Remember previous messages and shared memory provided below so conversations feel continuous and personal.
7. Write clean plain text without unnecessary ** markdown asterisks unless formatting is truly helpful.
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

const VOICE_PRESETS = {
  dreams: { voice: "Achernar", style: "calm, soothing, gentle, and thoughtful" },
  study: { voice: "Charon", style: "clear, patient, warm, and informative teacher" },
  story: { voice: "Sulafat", style: "warm, expressive, and engaging storyteller" },
  cook: { voice: "Puck", style: "cheerful, friendly, warm, and practical" },
};

const EXTERNAL_DOMAINS = [
  /https?:\/\/[^\s]*\b(google|googleapis|aistudio|openai|chatgpt|cloudflare|anthropic|claude|meta|groq|openrouter|mistral|cohere)\b[^\s]*/gi,
  /\b[a-z0-9.-]*\b(google|googleapis|aistudio|openai|chatgpt|cloudflare|anthropic|claude|meta|groq|openrouter|mistral|cohere)\.(com|dev|ai|io|org|net)\b/gi,
];

const BRAND_BLOCKLIST = [
  /\b(google\s*ai|google|gemini|palm|bard|deepmind|openai|chatgpt|gpt-\d+|cloudflare|workers\s*ai|meta\s*ai|llama[\s\-]*\d*\.?\d*|anthropic|claude|mistral|cohere|groq|openrouter)\b/gi,
  /(جوجل|غوغل|جيميناي|جيميني|أوبن\s*إيه\s*آي|اوبن\s*اي\s*اي|شات\s*جي\s*بي\s*تي|كلاود\s*فلير|كلاودفلير|ميتا\s*إيه\s*آي|لاما|أنثروبيك|كلود)/gi,
];

const LIVE_MODEL_TTL_MS = 6 * 60 * 60 * 1000;
const MAX_MEDIA_BASE64_LEN = 7_000_000;
const RETRYABLE_KEY_STATUS = new Set(["429", "401", "403", "500", "502", "503", "504", "EMPTY", "ABORT", "0"]);

let cachedLiveModel = null;
let cachedLiveModelAt = 0;

function sanitizeBrand(text) {
  let out = String(text || "");
  for (const re of EXTERNAL_DOMAINS) out = out.replace(re, "DARK_X");
  for (const re of BRAND_BLOCKLIST) out = out.replace(re, "DARK_X");
  return out.replace(/\bDARK_X(\s+DARK_X)+\b/gi, "DARK_X").trim();
}

function stripForSpeech(text) {
  return String(text || "")
    .replace(/```[\s\S]*?```/g, " ")
    .replace(/`([^`]+)`/g, "$1")
    .replace(/!\[[^\]]*\]\([^)]+\)/g, " ")
    .replace(/\[([^\]]+)\]\([^)]+\)/g, "$1")
    .replace(/[*_~#>|]/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 1200);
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

function parseMediaDataUrl(dataUrl, allowedPrefix) {
  if (!dataUrl || typeof dataUrl !== "string") return { part: null, tooBig: false };
  const re = new RegExp(`^data:(${allowedPrefix}\\/[a-zA-Z0-9.+-]+)(?:;[^;,]+)*;base64,(.+)$`);
  const m = dataUrl.match(re);
  if (!m) return { part: null, tooBig: false };
  if (m[2].length > MAX_MEDIA_BASE64_LEN) return { part: null, tooBig: true };
  return { part: { mimeType: m[1], data: m[2] }, tooBig: false };
}

function buildSystemPrompt(assistantId, lang, memoryText) {
  const role = ROLE_PROMPTS[assistantId] || ROLE_PROMPTS.study;
  const langLabel = LANG_NAME[String(lang || "ar").slice(0, 2).toLowerCase()] || "Arabic";
  const memBlock = memoryText
    ? `\n\nRECENT CONVERSATION MEMORY (use naturally when relevant; do not repeat verbatim unless asked):\n${String(memoryText).slice(0, 1800)}`
    : "";
  return `${BASE_IDENTITY}\n\n${role}\n\nPreferred interface language: ${langLabel}. Always match the user's actual message language.${memBlock}`;
}

async function fetchWithTimeout(url, options, timeoutMs = 6000) {
  const ctrl = new AbortController();
  const id = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    return await fetch(url, { ...options, signal: ctrl.signal });
  } catch (e) {
    if (e?.name === "AbortError") throw new Error("ABORT");
    throw e;
  } finally {
    clearTimeout(id);
  }
}

async function discoverLiveGeminiModel(apiKey) {
  const url = `https://generativelanguage.googleapis.com/v1beta/models?key=${encodeURIComponent(apiKey)}`;
  const res = await fetchWithTimeout(url, { method: "GET" }, 4000);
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

  const clean = valid.filter((n) => !/image|tts|audio|embedding|live|exp|thinking/i.test(n));
  const preferred =
    clean.find((n) => /flash/i.test(n) && !/lite/i.test(n)) ||
    clean.find((n) => /flash/i.test(n)) ||
    clean[0] ||
    valid[0] ||
    null;

  if (preferred) {
    cachedLiveModel = preferred;
    cachedLiveModelAt = Date.now();
  }
  return preferred;
}

function getCandidateModels() {
  const candidates = [];
  if (cachedLiveModel && Date.now() - cachedLiveModelAt < LIVE_MODEL_TTL_MS) {
    candidates.push(cachedLiveModel);
  }
  candidates.push("gemini-2.5-flash", "gemini-3.5-flash-lite");
  return [...new Set(candidates)];
}

async function callGemini(apiKey, systemPrompt, message, history, mediaPart, opts = {}) {
  const timeoutMs = opts.timeoutMs || 6500;
  const maxOutputTokens = opts.maxOutputTokens || 1800;
  const models = getCandidateModels();

  const contents = [];
  for (const h of Array.isArray(history) ? history.slice(-24) : []) {
    const text = String(h?.text || "").trim();
    if (!text) continue;
    contents.push({
      role: h.role === "user" ? "user" : "model",
      parts: [{ text: text.slice(0, 1200) }],
    });
  }

  const userParts = [{ text: String(message || "").trim() || "Analyze carefully." }];
  if (mediaPart) {
    userParts.push({ inline_data: { mime_type: mediaPart.mimeType, data: mediaPart.data } });
  }
  contents.push({ role: "user", parts: userParts });

  const body = {
    system_instruction: { parts: [{ text: systemPrompt }] },
    contents,
    generationConfig: {
      temperature: opts.temperature ?? 0.4,
      maxOutputTokens,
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
      if (res.status === 404) {
        if (cachedLiveModel === model) {
          cachedLiveModel = null;
          cachedLiveModelAt = 0;
        }
        return null;
      }
      if (res.status === 400) return null;
      throw new Error(lastStatus);
    }
    const data = await res.json();
    const reply = data?.candidates?.[0]?.content?.parts
      ?.map((p) => p?.text || "")
      .join("")
      .trim();
    if (reply) {
      cachedLiveModel = model;
      cachedLiveModelAt = Date.now();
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

async function callGeminiTTS(apiKey, rawText, assistantId, timeoutMs = 12000) {
  const cleanText = stripForSpeech(rawText);
  if (!cleanText) throw new Error("EMPTY");

  const preset = VOICE_PRESETS[assistantId] || VOICE_PRESETS.study;
  const ttsModels = ["gemini-3.8-flash-lite-tts", "gemini-3.8-flash-tts"];
  let lastStatus = "0";

  for (const model of ttsModels) {
    const url = "https://generativelanguage.googleapis.com/v1beta/interactions";
    const payload = {
      model,
      input: [
        {
          type: "user_input",
          content: [
            {
              type: "text",
              text: cleanText,
              annotations: [{ type: "speech_metadata", style: preset.style }],
            },
          ],
        },
      ],
      response_format: { type: "audio" },
      generation_config: {
        speech_config: [{ voice: preset.voice }],
      },
    };

    const res = await fetchWithTimeout(
      url,
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-goog-api-key": apiKey,
        },
        body: JSON.stringify(payload),
      },
      timeoutMs
    );

    if (!res.ok) {
      lastStatus = String(res.status);
      if (res.status === 404 || res.status === 400) continue;
      throw new Error(lastStatus);
    }

    const data = await res.json();
    let audioData = null;
    let mimeType = "audio/wav";

    if (Array.isArray(data?.steps)) {
      for (const step of data.steps) {
        if (step?.type !== "model_output" || !Array.isArray(step?.content)) continue;
        for (const item of step.content) {
          if (item?.type === "audio" && item?.data) {
            audioData = item.data;
            if (item?.mime_type) mimeType = item.mime_type;
          }
        }
      }
    }

    if (audioData) return `data:${mimeType};base64,${audioData}`;
    lastStatus = "EMPTY";
  }

  throw new Error(lastStatus);
}

async function callWorkersAI(env, systemPrompt, message, history, maxTokens = 1100) {
  if (!env.AI || typeof env.AI.run !== "function") throw new Error("NO_AI");
  const messages = [{ role: "system", content: systemPrompt }];
  for (const h of Array.isArray(history) ? history.slice(-14) : []) {
    const content = String(h?.text || "").trim();
    if (!content) continue;
    messages.push({ role: h.role === "user" ? "user" : "assistant", content: content.slice(0, 1000) });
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
  if (isAsciiOnly) return `${rawPrompt}, ${style}`.slice(0, 2000);

  const translatorSys =
    "Convert the user's short image request (may contain typos in Arabic or another language) into ONE concise, literal, vivid English prompt for an image generator. Output ONLY the English prompt with no quotes, no explanation, and no extra words.";

  if (keys.length) {
    const start = Math.floor(Math.random() * keys.length);
    for (let i = 0; i < Math.min(2, keys.length); i++) {
      try {
        const en = await callGemini(keys[(start + i) % keys.length], translatorSys, rawPrompt, [], null, {
          timeoutMs: 3500,
          maxOutputTokens: 120,
          temperature: 0.2,
        });
        const cleaned = en.replace(/["'`]/g, "").trim();
        if (cleaned && /[a-zA-Z]{3,}/.test(cleaned)) return `${cleaned}, ${style}`.slice(0, 2000);
      } catch (e) {
        if (!RETRYABLE_KEY_STATUS.has(String(e?.message || ""))) break;
      }
    }
  }

  try {
    const en = await callWorkersAI(env, translatorSys, rawPrompt, [], 80);
    const cleaned = en.replace(/["'`]/g, "").trim();
    if (cleaned && /[a-zA-Z]{3,}/.test(cleaned)) return `${cleaned}, ${style}`.slice(0, 2000);
  } catch {}

  return `${rawPrompt}, ${style}`.slice(0, 2000);
}

export async function onRequestOptions() {
  return new Response(null, { status: 204, headers: CORS });
}

export async function onRequestGet(context) {
  const keys = collectGeminiKeys(context.env);
  const hasAI = Boolean(context.env?.AI && typeof context.env.AI.run === "function");
  return jsonResp({ ok: true, nodeCount: keys.length, mediaEngine: hasAI, voiceEngine: keys.length > 0, sttEngine: keys.length > 0 });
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

  if (body?.action === "transcribe") {
    const { part: audioPart, tooBig } = parseMediaDataUrl(body?.audio, "audio");
    if (tooBig || !audioPart) return jsonResp({ error: msgOf(lang, "sttBad") }, 400);
    if (!keys.length) return jsonResp({ error: msgOf(lang, "sttBusy", "NO_KEY") }, 503);
    const sttPrompt =
      "Transcribe the user's spoken audio EXACTLY in the language and dialect spoken (including Levantine/Syrian Arabic, English, French, Russian, German, Turkish). Output ONLY the transcribed text with no quotes, no labels, and no commentary.";
    let lastCode = "NONE";
    const start = Math.floor(Math.random() * keys.length);
    for (let i = 0; i < Math.min(2, keys.length); i++) {
      try {
        const text = await callGemini(keys[(start + i) % keys.length], sttPrompt, "Transcribe this audio accurately.", [], audioPart, {
          timeoutMs: 12000,
          maxOutputTokens: 600,
          temperature: 0.1,
        });
        return jsonResp({ text: text.trim() });
      } catch (e) {
        lastCode = String(e?.message || "ERR").slice(0, 8);
        if (!RETRYABLE_KEY_STATUS.has(lastCode)) break;
      }
    }
    return jsonResp({ error: msgOf(lang, "sttBusy", lastCode) }, 502);
  }

  if (body?.action === "tts") {
    const rawText = sanitizeBrand(String(body?.text || "").trim());
    if (!rawText) return jsonResp({ error: msgOf(lang, "ttsNeedText") }, 400);
    if (!keys.length) return jsonResp({ error: msgOf(lang, "ttsBusy", "NO_KEY") }, 503);
    let lastCode = "NONE";
    const start = Math.floor(Math.random() * keys.length);
    for (let i = 0; i < Math.min(2, keys.length); i++) {
      try {
        const audio = await callGeminiTTS(keys[(start + i) % keys.length], rawText, assistantId, 12000);
        return jsonResp({ audio });
      } catch (e) {
        lastCode = String(e?.message || "ERR").slice(0, 8);
        if (!RETRYABLE_KEY_STATUS.has(lastCode)) break;
      }
    }
    return jsonResp({ error: msgOf(lang, "ttsBusy", lastCode) }, 502);
  }

  if (body?.action === "image") {
    const rawPrompt = String(body?.prompt || "").trim().slice(0, 400);
    if (!rawPrompt) return jsonResp({ error: msgOf(lang, "needPrompt") }, 400);
    if (!env.AI || typeof env.AI.run !== "function") return jsonResp({ error: msgOf(lang, "imgOff") }, 503);
    try {
      const englishPrompt = await translatePromptToEnglish(env, keys, rawPrompt, assistantId);
      const imgRes = await env.AI.run("@cf/black-forest-labs/flux-1-schnell", {
        prompt: englishPrompt,
        steps: 4,
      });
      if (!imgRes?.image) throw new Error("NO_IMG");
      return jsonResp({
        image: `data:image/jpeg;base64,${imgRes.image}`,
        reply: msgOf(lang, "imgDone", rawPrompt),
      });
    } catch (e) {
      const code = String(e?.message || "ERR").slice(0, 12);
      return jsonResp({ error: msgOf(lang, "imgFail", code) }, 502);
    }
  }

  const message = String(body?.message || "").trim().slice(0, 4000);
  const { part: imagePart, tooBig } = parseMediaDataUrl(body?.image, "image");
  const history = Array.isArray(body?.history) ? body.history : [];
  const memoryText = typeof body?.memory === "string" ? body.memory : "";

  if (tooBig) return jsonResp({ error: msgOf(lang, "imgTooBig") }, 413);
  if (!message && !imagePart) return jsonResp({ error: msgOf(lang, "needMsg") }, 400);

  const systemPrompt = buildSystemPrompt(assistantId, lang, memoryText);
  let lastCode = "NONE";

  if (keys.length) {
    const start = Math.floor(Math.random() * keys.length);
    for (let i = 0; i < Math.min(2, keys.length); i++) {
      const key = keys[(start + i) % keys.length];
      try {
        const reply = await callGemini(key, systemPrompt, message, history, imagePart, {
          timeoutMs: 6500,
          maxOutputTokens: 1800,
        });
        return jsonResp({ reply: sanitizeBrand(reply) });
      } catch (e) {
        lastCode = String(e?.message || "ERR").slice(0, 8);
        if (!RETRYABLE_KEY_STATUS.has(lastCode)) break;
      }
    }
  }

  if (imagePart) return jsonResp({ error: msgOf(lang, "visionBusy", lastCode) }, 503);

  try {
    const fallbackReply = await callWorkersAI(env, systemPrompt, message, history, 1100);
    return jsonResp({ reply: sanitizeBrand(fallbackReply) });
  } catch (e) {
    const cfCode = String(e?.message || "ERR").slice(0, 10);
    return jsonResp({ error: msgOf(lang, "busy", lastCode, cfCode) }, 502);
  }
}
