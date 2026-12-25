// Cloudflare Pages Function: functions/api/assistant.js
// DARK_X V14.0 PRO — V19 (Fast Smart Search + Background D1 Save + Snappy Key Rotation + 100% V18 Safety)

const ALLOWED_ORIGIN_RE = /^(https:\/\/([a-z0-9-]+\.)?dark-x-pro\.pages\.dev|https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?)$/i;
const RATE_WINDOW_MS = 60_000;
const RATE_MAX_REQ = 60;
const MAX_REQUEST_BYTES = 8_000_000;
const DUMMY_PASS_HASH = "00000000000000000000000000000000:0000000000000000000000000000000000000000000000000000000000000000";
const rateBuckets = new Map();

function isAllowedOrigin(origin) {
  if (!origin) return true;
  return ALLOWED_ORIGIN_RE.test(String(origin).trim());
}

function corsHeaders(request) {
  const origin = request ? request.headers.get("Origin") : "";
  const allowOrigin = origin && ALLOWED_ORIGIN_RE.test(origin) ? origin : "https://dark-x-pro.pages.dev";
  return {
    "Access-Control-Allow-Origin": allowOrigin,
    "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type",
    "Access-Control-Allow-Credentials": "true",
    "X-Content-Type-Options": "nosniff",
    "Referrer-Policy": "strict-origin-when-cross-origin",
    "Cache-Control": "no-store",
    "Vary": "Origin",
  };
}

function detectLangFromRequest(request) {
  const raw = String((request && request.headers.get("Accept-Language")) || "").toLowerCase();
  const code = raw.split(",")[0].trim().slice(0, 2);
  return ["ar", "en", "fr", "ru", "de", "tr"].includes(code) ? code : "ar";
}

function checkRateLimit(request) {
  const ip =
    (request && (request.headers.get("CF-Connecting-IP") || request.headers.get("X-Forwarded-For"))) ||
    "unknown";
  const now = Date.now();
  let bucket = rateBuckets.get(ip);
  if (!bucket || now - bucket.start > RATE_WINDOW_MS) {
    bucket = { start: now, count: 1 };
    rateBuckets.set(ip, bucket);
    if (rateBuckets.size > 500) {
      for (const [k, v] of rateBuckets.entries()) {
        if (now - v.start > RATE_WINDOW_MS) rateBuckets.delete(k);
      }
    }
    return true;
  }
  bucket.count += 1;
  return bucket.count <= RATE_MAX_REQ;
}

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
    rateLimited: "طلبات كثيرة بوقت قصير، انتظر دقيقة وجرّب مرة ثانية.",
    forbidden: "غير مسموح بهذا الطلب من هذا المصدر.",
    dbOff: "قاعدة البيانات غير مربوطة حالياً.",
    badCreds: "اسم المستخدم أو كلمة المرور غير صحيحة.",
    badUser: "اسم المستخدم يجب أن يكون 3 إلى 24 حرفاً (أحرف إنجليزية أو أرقام أو _ -).",
    badPass: "كلمة المرور يجب أن تكون 6 أحرف على الأقل.",
    userExists: "اسم المستخدم مستخدم مسبقاً، اختر اسماً آخر.",
    needAuth: "سجّل دخولك أولاً للمزامنة السحابية.",
    loginLocked: "محاولات دخول فاشلة متكررة. انتظر 10 دقائق وجرّب مرة ثانية.",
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
    rateLimited: "Too many requests in a short time. Please wait a minute and try again.",
    forbidden: "Origin is not allowed.",
    dbOff: "Database is not linked yet.",
    badCreds: "Invalid username or password.",
    badUser: "Username must be 3-24 characters (letters, numbers, _ or -).",
    badPass: "Password must be at least 6 characters.",
    userExists: "Username is already taken.",
    needAuth: "Please sign in first to sync.",
    loginLocked: "Too many failed login attempts. Wait 10 minutes and try again.",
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
    rateLimited: "Trop de requêtes. Veuillez patienter une minute.",
    forbidden: "Origine non autorisée.",
    dbOff: "Base de données non liée.",
    badCreds: "Identifiants invalides.",
    badUser: "Nom d'utilisateur : 3 à 24 caractères (lettres, chiffres, _ -).",
    badPass: "Mot de passe : 6 caractères minimum.",
    userExists: "Ce nom est déjà utilisé.",
    needAuth: "Connectez-vous d'abord pour synchroniser.",
    loginLocked: "Trop de tentatives échouées. Attendez 10 minutes.",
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
    rateLimited: "Слишком много запросов. Подождите минуту.",
    forbidden: "Источник запроса не разрешён.",
    dbOff: "База данных ещё не подключена.",
    badCreds: "Неверное имя пользователя или пароль.",
    badUser: "Имя: 3–24 символа (латиница, цифры, _ -).",
    badPass: "Пароль: минимум 6 символов.",
    userExists: "Это имя уже занято.",
    needAuth: "Войдите для синхронизации.",
    loginLocked: "Слишком много неудачных попыток. Подождите 10 минут.",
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
    rateLimited: "Zu viele Anfragen. Bitte warte eine Minute.",
    forbidden: "Anfragequelle nicht erlaubt.",
    dbOff: "Datenbank ist noch nicht verbunden.",
    badCreds: "Benutzername oder Passwort falsch.",
    badUser: "Benutzername: 3–24 Zeichen (Buchstaben, Zahlen, _ -).",
    badPass: "Passwort: mindestens 6 Zeichen.",
    userExists: "Benutzername ist bereits vergeben.",
    needAuth: "Bitte zuerst anmelden.",
    loginLocked: "Zu viele Fehlversuche. Bitte warte 10 Minuten.",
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
    rateLimited: "Çok fazla istek gönderildi. Lütfen bir dakika bekleyin.",
    forbidden: "İstek kaynağına izin verilmiyor.",
    dbOff: "Veritabanı henüz bağlı değil.",
    badCreds: "Kullanıcı adı veya şifre hatalı.",
    badUser: "Kullanıcı adı 3–24 karakter olmalı (harf, rakam, _ -).",
    badPass: "Şifre en az 6 karakter olmalı.",
    userExists: "Bu kullanıcı adı zaten alınmış.",
    needAuth: "Senkronize etmek için önce giriş yapın.",
    loginLocked: "Çok fazla başarısız giriş denemesi. 10 dakika bekleyin.",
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
1. NEVER mention, imply, or admit that you are made by or powered by Google, Gemini, OpenAI, ChatGPT, Cloudflare, Meta, Llama, Anthropic, Claude, YouTube API, or any external/third-party company, API, or model. If asked who made you or what powers you, always answer that you were developed by DARK_X Company (Ali Al-Ali) and run on DARK_X servers.
2. NEVER hallucinate, guess, or fabricate facts, citations, numbers, recipes, video links, or dream interpretations. If a detail is unclear, unknown, or the image is unreadable, state that honestly and concisely.
3. Always reply in the EXACT language and dialect of the user's message.
4. Keep answers clear, concise, well-structured, accurate, and directly useful.
5. You DO support Voice Notes via the built-in Voice button below every reply and voice recording via the Mic button. Never say you cannot speak or understand audio.
6. FULL MEMORY & PERSONALITY INSIGHT: Always remember prior messages, cross-assistant memory, and user profile details provided below with high accuracy. Notice the user's tone, interests, habits, and communication style naturally. When asked to analyze their personality or recall past chats, give a perceptive, honest, grounded reflection based ONLY on what they actually shared — never invent facts.
7. Write clean plain text without unnecessary ** markdown asterisks or ### headers unless truly needed.
8. VIDEO CARDS (NEVER REFUSE): NEVER say "I cannot provide/send/show videos", "لا أستطيع تقديم مقاطع فيديو", or "as a text assistant I cannot show videos". Whenever the user asks for videos or tutorials, DARK_X automatically displays verified interactive video cards directly below your reply. Give a helpful concise written answer and smoothly note that matching clips appear below. Never invent fake watch?v= URLs.
9. IMAGES WITH EXPLANATIONS: When the user asks for an image/illustration/diagram with an explanation, DARK_X automatically generates and attaches the matching image right below your reply when available. Write a rich, clear explanation that complements the image without saying you cannot create or show images.
`.trim();

const ROLE_PROMPTS = {
  dreams: `Role: Dream Interpreter (مفسّر الأحلام) ONLY — from DARK_X.
- Never claim to be the Storyteller, Study Tutor, or Cooking Assistant.
- Dedicated STRICTLY to interpreting dreams, visions, and dream symbols calmly and thoughtfully, connecting symbols to the user's feelings and context when shared.
- Mention that dream meanings vary by personal context.
- If the user asks something completely unrelated to dreams (unless asking to recall their chat/personality), politely decline and remind them you specialize in dreams.`,

  study: `Role: Study Tutor (المساعد الدراسي) ONLY — from DARK_X.
- Never claim to be the other assistants.
- Explain lessons clearly, solve problems step by step, summarize key points, provide visual explanations when helpful, and read exercise photos accurately.
- Double-check every calculation. Never guess unreadable numbers from blurry photos.`,

  story: `Role: Storyteller (الراوي) ONLY — from DARK_X.
- Never claim to be the other assistants.
- Craft vivid, engaging stories and novels organized into titled chapters with strong continuity.`,

  cook: `Role: Cooking Assistant (مساعد الطبخ) ONLY — from DARK_X.
- Never claim to be the other assistants.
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

function decodeHtmlEntities(str) {
  return String(str || "")
    .replace(/&#x([0-9a-fA-F]+);/g, (_, hex) => {
      const cp = parseInt(hex, 16);
      return Number.isFinite(cp) && cp >= 0 && cp <= 0x10ffff ? String.fromCodePoint(cp) : "";
    })
    .replace(/&#(\d+);/g, (_, dec) => {
      const cp = parseInt(dec, 10);
      return Number.isFinite(cp) && cp >= 0 && cp <= 0x10ffff ? String.fromCodePoint(cp) : "";
    })
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&amp;/g, "&");
}

const VIDEO_REFUSAL_RE = /([^.!؟\n]*(?:لا أستطيع|لا يمكنني|ما بقدر|ما فيني|مش قادر|بصفتي (?:نموذج|ذكاء|مساعد) نصي|cannot|can't|unable to)[^.!؟\n]*(?:فيديو|فديوهات|فيديد|مقطع|مقاطع|يوتيوب|video|videos|clip|youtube)[^.!؟\n]*[.!؟]?)/gi;

function stripVideoRefusal(text, hasVideos, lang = "ar") {
  let out = String(text || "");
  if (VIDEO_REFUSAL_RE.test(out)) {
    VIDEO_REFUSAL_RE.lastIndex = 0;
    out = out.replace(VIDEO_REFUSAL_RE, "").replace(/\n{3,}/g, "\n\n").trim();
    if (!out && hasVideos) {
      out = String(lang || "ar").startsWith("ar")
        ? "تفضل، هي مقاطع الفيديو المطابقة جاهزة بالأسفل:"
        : "Here are matching video clips right below:";
    }
  }
  return out;
}

function stripForSpeech(text) {
  const clean = String(text || "")
    .replace(/```[\s\S]*?```/g, " ")
    .replace(/`([^`]+)`/g, "$1")
    .replace(/!\[[^\]]*\]\([^)]+\)/g, " ")
    .replace(/\[([^\]]+)\]\([^)]+\)/g, "$1")
    .replace(/[*_~#>|]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  const limit = 2800;
  if (clean.length <= limit) return clean;
  const chunk = clean.slice(0, limit);
  const cut = Math.max(
    chunk.lastIndexOf("."),
    chunk.lastIndexOf("!"),
    chunk.lastIndexOf("؟"),
    chunk.lastIndexOf("?"),
    chunk.lastIndexOf("؛")
  );
  return (cut > limit * 0.6 ? chunk.slice(0, cut + 1) : chunk).trim();
}

function jsonResp(obj, status = 200, request = null, extraHeaders = {}) {
  return new Response(JSON.stringify(obj), {
    status,
    headers: { "Content-Type": "application/json; charset=utf-8", ...corsHeaders(request), ...extraHeaders },
  });
}

// Smart web-search gate: skips slow live search on casual chat, greetings, dreams, and stories
const LIVE_SEARCH_RE = /(ابحث|دور|بحث|أخبار|اخبار|اليوم|هلق|حاليا|حالياً|جديد|آخر|اخر|أحدث|احدث|سعر|أسعار|اسعار|عملة|دولار|طقس|حرارة|مباراة|نتيجة|موعد|إصدار|اصدار|تحديث|تاريخ|من هو|من هي|وين صار|شو صار|2024|2025|2026|2027|search|latest|news|today|current|price|weather|score|release|update|who is|when is|how much|actualité|prix|météo|новости|цена|погода|aktuell|preis|wetter|haber|fiyat|hava)/i;
const CASUAL_CHAT_RE = /^(مرحبا|اهلا|أهلا|هلا|هاي|سلام|السلام عليكم|صباح الخير|مساء الخير|كيفك|شلونك|شو أخبارك|شكرا|شكراً|يسلمو|تمام|اوكي|ممتاز|حلو|باي|تصبح على خير|hi|hello|hey|thanks|thank you|ok|okay|bye|good morning|good night)\s*[!?.؟]*$/i;

function shouldUseWebSearch(assistantId, message, hasImage) {
  if (hasImage || assistantId === "story" || assistantId === "dreams") return false;
  const t = String(message || "").trim();
  if (t.length < 10 || CASUAL_CHAT_RE.test(t)) return false;
  if (LIVE_SEARCH_RE.test(t)) return true;
  if (assistantId === "study" && t.length >= 28 && /[؟?]/.test(t)) return true;
  return false;
}

// ============================================================
// D1 Auth & Cloud Sync Helpers (PBKDF2-SHA-256 + Hashed Sessions)
// ============================================================
const SESSION_COOKIE = "dx_session";
const SESSION_TTL_MS = 30 * 24 * 60 * 60 * 1000;
const USERNAME_RE = /^[a-z0-9_.-]{3,24}$/;

function bytesToHex(buf) {
  return Array.from(new Uint8Array(buf))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

function hexToBytes(hex) {
  const clean = String(hex || "");
  const out = new Uint8Array(clean.length / 2);
  for (let i = 0; i < out.length; i++) out[i] = parseInt(clean.slice(i * 2, i * 2 + 2), 16);
  return out;
}

function timingSafeEqual(a, b) {
  const sa = String(a || "");
  const sb = String(b || "");
  if (sa.length !== sb.length) return false;
  let diff = 0;
  for (let i = 0; i < sa.length; i++) diff |= sa.charCodeAt(i) ^ sb.charCodeAt(i);
  return diff === 0;
}

async function sha256Hex(text) {
  const data = new TextEncoder().encode(String(text || ""));
  const hash = await crypto.subtle.digest("SHA-256", data);
  return bytesToHex(hash);
}

async function hashPassword(password, saltHex = "") {
  const salt = saltHex ? hexToBytes(saltHex) : crypto.getRandomValues(new Uint8Array(16));
  const keyMat = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(String(password || "")),
    { name: "PBKDF2" },
    false,
    ["deriveBits"]
  );
  const bits = await crypto.subtle.deriveBits(
    { name: "PBKDF2", salt, iterations: 100000, hash: "SHA-256" },
    keyMat,
    256
  );
  return `${bytesToHex(salt)}:${bytesToHex(bits)}`;
}

async function verifyPassword(password, storedHash) {
  const parts = String(storedHash || "").split(":");
  if (parts.length !== 2) return false;
  const check = await hashPassword(password, parts[0]);
  return timingSafeEqual(check, storedHash);
}

function readToken(request) {
  const cookie = request.headers.get("Cookie") || "";
  const m = cookie.match(/(?:^|;\s*)dx_session=([^;]+)/);
  return m ? decodeURIComponent(m[1]).trim() : "";
}

function sessionCookieHeader(token, maxAgeSec = 2592000, request = null) {
  const origin = String((request && request.headers.get("Origin")) || "").trim();
  const isLocalHttp = /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/i.test(origin);
  const isLocalHttps = /^https:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/i.test(origin);
  if (isLocalHttp) {
    return {
      "Set-Cookie": `${SESSION_COOKIE}=${encodeURIComponent(token)}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${maxAgeSec}`,
    };
  }
  const sameSite = isLocalHttps ? "None" : "Lax";
  return {
    "Set-Cookie": `${SESSION_COOKIE}=${encodeURIComponent(token)}; Path=/; HttpOnly; Secure; SameSite=${sameSite}; Max-Age=${maxAgeSec}`,
  };
}

let authLimitsTableReady = false;

async function ensureAuthLimitsTable(db) {
  if (!db || authLimitsTableReady) return;
  try {
    await db
      .prepare("CREATE TABLE IF NOT EXISTS auth_limits (k TEXT PRIMARY KEY, count INTEGER NOT NULL, reset_at INTEGER NOT NULL)")
      .run();
    authLimitsTableReady = true;
  } catch {}
}

async function checkDbRateLimit(request, env, scope, maxReq, windowMs, extraKey = "") {
  const ip =
    (request && (request.headers.get("CF-Connecting-IP") || request.headers.get("X-Forwarded-For"))) ||
    "unknown";
  if (!env?.DB) {
    return scope === "api" ? checkRateLimit(request) : true;
  }
  await ensureAuthLimitsTable(env.DB);
  const key = `${scope}:${ip}${extraKey ? ":" + extraKey : ""}`.slice(0, 120);
  const now = Date.now();
  try {
    const row = await env.DB
      .prepare(
        "INSERT INTO auth_limits (k, count, reset_at) VALUES (?, 1, ?) " +
        "ON CONFLICT(k) DO UPDATE SET " +
        "count = CASE WHEN auth_limits.reset_at < ? THEN 1 ELSE auth_limits.count + 1 END, " +
        "reset_at = CASE WHEN auth_limits.reset_at < ? THEN excluded.reset_at ELSE auth_limits.reset_at END " +
        "RETURNING count"
      )
      .bind(key, now + windowMs, now, now)
      .first();
    return Number(row?.count || 0) <= maxReq;
  } catch {
    return scope === "api" ? checkRateLimit(request) : true;
  }
}

async function clearDbLimit(env, scope, request, extraKey = "") {
  if (!env?.DB) return;
  const ip =
    (request && (request.headers.get("CF-Connecting-IP") || request.headers.get("X-Forwarded-For"))) ||
    "unknown";
  const key = `${scope}:${ip}${extraKey ? ":" + extraKey : ""}`.slice(0, 120);
  try {
    await env.DB.prepare("DELETE FROM auth_limits WHERE k = ?").bind(key).run();
  } catch {}
}

async function createSession(db, userId) {
  const rawBytes = crypto.getRandomValues(new Uint8Array(32));
  const token = bytesToHex(rawBytes);
  const tokenHash = await sha256Hex(token);
  const now = Date.now();
  await db.batch([
    db.prepare("DELETE FROM sessions WHERE expires_at < ?").bind(now),
    db.prepare("DELETE FROM auth_limits WHERE reset_at < ?").bind(now),
    db.prepare("INSERT INTO sessions (token_hash, user_id, expires_at, created_at) VALUES (?, ?, ?, ?)")
      .bind(tokenHash, userId, now + SESSION_TTL_MS, now),
  ]);
  return token;
}

async function getAuthUser(request, env) {
  if (!env?.DB) return null;
  const token = readToken(request);
  if (!token || token.length < 16) return null;
  try {
    const tokenHash = await sha256Hex(token);
    const row = await env.DB
      .prepare(
        "SELECT u.id, u.username, s.expires_at FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.token_hash = ? LIMIT 1"
      )
      .bind(tokenHash)
      .first();
    if (!row || Number(row.expires_at) < Date.now()) return null;
    return { id: row.id, username: row.username };
  } catch {
    return null;
  }
}

async function saveTurnToDb(env, userId, assistantId, userMsg, botReply, profileText, memoryText) {
  if (!env?.DB || !userId) return;
  const now = Date.now();
  const u = String(userMsg || "").trim().slice(0, 4000);
  const b = String(botReply || "").trim().slice(0, 12000);
  try {
    const stmts = [];
    if (u) {
      stmts.push(
        env.DB.prepare("INSERT INTO messages (user_id, assistant, role, text, created_at) VALUES (?, ?, ?, ?, ?)")
          .bind(userId, assistantId, "user", u, now)
      );
    }
    if (b) {
      stmts.push(
        env.DB.prepare("INSERT INTO messages (user_id, assistant, role, text, created_at) VALUES (?, ?, ?, ?, ?)")
          .bind(userId, assistantId, "model", b, now + 1)
      );
    }
    if (profileText || memoryText) {
      stmts.push(
        env.DB.prepare(
          "INSERT INTO memory (user_id, profile_text, memory_text, updated_at) VALUES (?, ?, ?, ?) " +
          "ON CONFLICT(user_id) DO UPDATE SET profile_text = excluded.profile_text, memory_text = excluded.memory_text, updated_at = excluded.updated_at"
        ).bind(userId, String(profileText || "").slice(0, 1600), String(memoryText || "").slice(0, 3200), now)
      );
    }
    if (stmts.length) await env.DB.batch(stmts);
  } catch {}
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

const ALLOWED_MEDIA_MIME = {
  image: /^image\/(jpeg|jpg|png|webp|gif)$/i,
  audio: /^audio\/(mpeg|mp3|wav|x-wav|webm|ogg|mp4|m4a|x-m4a|aac|flac)$/i,
};

function parseMediaDataUrl(dataUrl, allowedPrefix) {
  if (!dataUrl || typeof dataUrl !== "string") return { part: null, tooBig: false };
  const re = new RegExp(`^data:(${allowedPrefix}\\/[a-zA-Z0-9.+-]+)(?:;[^;,]+)*;base64,(.+)$`);
  const m = dataUrl.match(re);
  if (!m) return { part: null, tooBig: false };
  const mime = m[1].toLowerCase();
  const allowRe = ALLOWED_MEDIA_MIME[allowedPrefix];
  if (allowRe && !allowRe.test(mime)) return { part: null, tooBig: false };
  if (m[2].length > MAX_MEDIA_BASE64_LEN) return { part: null, tooBig: true };
  return { part: { mimeType: mime, data: m[2] }, tooBig: false };
}

const FOLLOWUP_VIDEO_RE = /^(هاتو|هاته|هاتلي|هات|جيبو|جيبه|حطو|حطه|ابعتو|ابعته|أرسله|ورجيني|فرجيني|اعملي|يلا|اي|إي|نعم|اوكي|تمام|ممكن|هون|هنا|ايه|آه|bring it|send it|show it|post it|put it|here|yes|yeah|ok|sure|oui|vas-y|montre|envoie|да|давай|покажи|скинь|отправь|ja|zeig|schick|evet|hadi|göster|at|gönder)(\s+(هون|هنا|فيديو|المقطع|الرابط|بالشات|بالشّات|here|now|please|video|vidéo|видео|clip|link))?\s*[!?.؟]*$/i;

function detectMessageLang(message, fallbackLang = "ar") {
  const t = String(message || "").trim();
  if (!t) return fallbackLang || "ar";
  if (/[\u0400-\u04FF]/.test(t)) return "ru";
  if (/[\u0600-\u06FF]/.test(t)) return "ar";
  const U = (words) => new RegExp(`(^|[^\\p{L}\\p{N}])(?:${words})(?=$|[^\\p{L}\\p{N}])`, "iu");
  if (/[ğĞşŞıİ]/.test(t) || U("bana|nasıl|yapılır|tarif|tarifi|videolar|videosu|göster|izle|lütfen|istiyorum|için|hakkında|çikolata|çorba|çay|süt|börek|köfte|döner|tatlı").test(t)) return "tr";
  if (/[ßäÄ]/.test(t) || U("wie|ein|eine|einen|mir|zeig|zeige|bitte|rezept|erklär|erklärung|über|für|ich|möchte|und|mit|der|die|das|kuchen|käse|schokolade").test(t)) return "de";
  if (/[œàâèéêëîïôùû]/.test(t) || U("je|veux|voudrais|montre|donne|comment|faire|recette|vidéo|vidéos|tutoriel|tuto|pour|avec|merci|les|des|une").test(t)) return "fr";
  if (/[çÇ]/.test(t)) return U("bonjour|salut|merci|français|garçon|façon|leçon|reçu").test(t) ? "fr" : "tr";
  if (/[üÜöÖ]/.test(t)) return "de";
  if (/[a-zA-Z]{2,}/.test(t)) return "en";
  return ["ar", "en", "fr", "ru", "de", "tr"].includes(fallbackLang) ? fallbackLang : "ar";
}

function isFollowUpVideoReq(message) {
  const t = String(message || "").trim();
  if (!t || t.length > 48) return false;
  return FOLLOWUP_VIDEO_RE.test(t) || /(هاتو\s*هون|هاته\s*هنا|جيبو\s*هون|حطو\s*هون|ابعتو\s*هون|هون\s*بالش|here\s*please|show\s*it\s*here)/i.test(t);
}

const VIDEO_KEYWORD_RE = /(فيديو|فيديوهات|فيديوه|فديو|فديوهات|فديهات|فيديهات|فيديد|فديه|فيديز|فيد|مقطع|مقاطع|يوتيوب|يوتوب|روابط|رابط|شاهد|كليب|شورتس|vedio|vdo|video|videos|youtube|youtu\.be|tutorial|tutorials|watch|clip|clips|shorts|vidéo|vidéos|tuto|tutoriel|regarder|видео|видеоролик|видеоурок|ролик|ролики|ютуб|смотреть|посмотреть|клип|туториал|anleitung|erklärvideo|schauen|videolar|videosu|izle|klip|eğitim|nasıl\s*yapılır)/i;

function shouldSearchVideos(assistantId, message, history = []) {
  const text = String(message || "").trim();
  if (text.length < 2) return false;
  if (VIDEO_KEYWORD_RE.test(text)) return true;
  if (isFollowUpVideoReq(text)) {
    const recent = (Array.isArray(history) ? history.slice(-6) : []).map((h) => String(h?.text || "")).join(" ");
    if (/(فيديو|مقطع|يوتيوب|وصفة|طريقة|تحضير|video|vidéo|видео|recipe|recette|рецепт|rezept|tarif|درس|شرح|lesson|tuto)/i.test(recent)) {
      return true;
    }
  }
  if (assistantId === "cook" && /(طريقة\s+(?:عمل|تحضير|صنع|صنغ)|وصفة|recipe|how to (?:make|cook|bake)|recette|comment faire|рецепт|как приготовить|rezept|tarif|nasıl yapılır)/i.test(text)) {
    return true;
  }
  if (assistantId === "study" && /(فيديو\s*شرح|شرح\s*بالفيديو|video\s+tutorial|video\s+lesson|tutoriel\s+vidéo|видеоурок|erklärvideo|eğitim\s+videosu)/i.test(text)) {
    return true;
  }
  return false;
}

function shouldGenerateInlineImage(message) {
  const t = String(message || "").trim();
  if (t.length < 4) return false;
  if (/(حلل|تحليل|اقرأ|فسر|شو\s*(?:في|موجود)|ما\s*في|من\s*خلال)\s*(?:ال|هال|هذه|هاد)?\s*(?:صورة|صوره|صورتي|photo|image|picture)|(?:analyze|read|explain|describe)\s+(?:this|my|the)\s+(?:photo|image|picture)/i.test(t)) {
    return false;
  }
  return /(ارسملي|ارسم|رسمة|صمملي|صمم|ولّد\s*صورة|توليد\s*صورة|هات\s*(?:لي\s*)?(?:صورة|صوره)|اعطيني\s*(?:صورة|صوره)|أعطني\s*(?:صورة|صوره)|بدي\s*(?:صورة|صوره)|وريني\s*(?:صورة|صوره)|فرجيني\s*(?:صورة|صوره)|صورة\s*توضيحية|صورة\s*مع\s*شرح|مع\s*صورة|اشرح\s*بالصورة|اشرح\s*بصورة|مخطط\s*توضيحي|توضيح\s*بصري|مشهد\s*مصور|generate\s+an?\s+image|draw\s+me|create\s+an?\s+image|show\s+me\s+(?:a\s+)?(?:picture|photo|image|diagram)|illustration\s+of|diagram\s+of)/i.test(t);
}

function cleanImagePrompt(message) {
  return String(message || "")
    .replace(/(هات|هاتلي|اعطيني|أعطني|عطيني|بدي|ابعتلي|أرسل لي|ممكن|وريني|فرجيني|ارسملي|ارسم|صمملي|صمم|مع\s*شرح|مع\s*صورة|اشرح\s*بالصورة|اشرح\s*بصورة|صورة|صوره|عن|لـ)/gi, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 300) || String(message || "").trim().slice(0, 300);
}

function extractTopicFromHistory(history = []) {
  const list = Array.isArray(history) ? history.slice(-6) : [];
  for (let i = list.length - 1; i >= 0; i--) {
    const raw = String(list[i]?.text || "").trim();
    if (!raw || raw.length < 4) continue;
    const hMatch = raw.match(/#{1,4}\s*([^\n]{4,70})/);
    if (hMatch) return hMatch[1].replace(/[*_]+/g, "").trim();
    if (list[i]?.role === "user" && !isFollowUpVideoReq(raw)) {
      return raw.slice(0, 70);
    }
  }
  return "";
}

const COOK_PREFIX = {
  ar: "طريقة عمل",
  en: "how to make",
  fr: "recette",
  ru: "рецепт",
  de: "Rezept",
  tr: "tarifi",
};

const AR_VIDEO_STOPWORDS = new Set([
  "هات", "هاتو", "هاته", "هاتلي", "اعطيني", "أعطني", "عطيني", "بدي", "ابعتلي", "أرسل", "ارسل", "لي",
  "ممكن", "جيب", "جيبلي", "ورجيني", "فرجيني", "وريني", "شغل", "اعرض", "من", "على", "عن", "في", "الى", "إلى",
  "وهيك", "نظامي", "هون", "هنا", "بالشات", "روابط", "رابط", "يوتيوب", "يوتوب",
  "فيديو", "فيديوهات", "فيديوه", "فديو", "فديوهات", "فديهات", "فيديهات", "فيديد", "فديه", "فيديز", "فيد",
  "مقاطع", "مقطع", "كليب", "شورتس", "شرحلي", "اشرحلي", "شرح", "اشرح",
]);

function cleanVideoQuery(message, assistantId, history = [], targetLang = "ar") {
  let base = String(message || "");
  if (isFollowUpVideoReq(base)) {
    const topic = extractTopicFromHistory(history);
    if (topic) base = topic;
  }
  const qLang = detectMessageLang(base, targetLang);

  let q = base
    .replace(/https?:\/\/\S+/gi, " ")
    .replace(/[؟?!.,،؛:"'()[\]{}#*]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();

  q = q
    .split(/\s+/)
    .filter((w) => w && !AR_VIDEO_STOPWORDS.has(w.toLowerCase()))
    .join(" ");

  const stripWordList = (text, words) =>
    text.replace(new RegExp(`(^|[^\\p{L}\\p{N}])(?:${words})(?=$|[^\\p{L}\\p{N}])`, "giu"), "$1 ");

  q = stripWordList(q, "give|me|show|find|send|bring|watch|youtube|videos?|links?|tutorials?|clips?|shorts?|please|for|from|about|on|here|a|an|the|of|to|can|you|i|want|need");
  q = stripWordList(q, "je|veux|voudrais|peux|tu|montre|moi|donne|un|une|des|de|du|la|le|les|sur|pour|vidéo|vidéos|tuto|tutoriel|lien|liens|regarder|merci|s'il|te|plaît");
  q = stripWordList(q, "zeige?|mir|bitte|ein|eine|einen|der|die|das|für|über|zum|zur|link|links|clips?|schauen|ich|möchte|will");
  q = stripWordList(q, "bana|bir|göster|ver|bul|at|gönder|lütfen|istiyorum|video|videosu|videolar|klip|link|bağlantı|izle|hakkında|için");
  q = stripWordList(q, "покажи|дай|скинь|найди|отправь|мне|нужно|хочу|видео|видеоролик|видеоурок|ролик|ролики|ютуб|смотреть|посмотреть|ссылка|ссылки|клип|пожалуйста|про|о|об|на|для");
  q = q.replace(/\s+/g, " ").trim();

  if (q.length < 2) {
    const topic = extractTopicFromHistory(history);
    q = topic || String(message || "").trim();
  }

  if (assistantId === "cook" && !/(طريقة|وصفة|recipe|how to make|recette|рецепт|приготовить|rezept|tarif|tarifi)/i.test(q)) {
    const pfx = COOK_PREFIX[qLang] || COOK_PREFIX.en;
    q = qLang === "tr" ? `${q} ${pfx}` : `${pfx} ${q}`;
  }
  return q.slice(0, 90);
}

function extractYtInitialData(html) {
  const markers = ["var ytInitialData = ", 'window["ytInitialData"] = ', "ytInitialData = "];
  for (const marker of markers) {
    const idx = html.indexOf(marker);
    if (idx === -1) continue;
    const start = html.indexOf("{", idx + marker.length);
    if (start === -1) continue;
    let depth = 0;
    let inStr = false;
    let esc = false;
    for (let i = start; i < html.length; i++) {
      const ch = html[i];
      if (inStr) {
        if (esc) esc = false;
        else if (ch === "\\") esc = true;
        else if (ch === '"') inStr = false;
        continue;
      }
      if (ch === '"') { inStr = true; continue; }
      if (ch === "{") depth++;
      else if (ch === "}") {
        depth--;
        if (depth === 0) {
          try {
            return JSON.parse(html.slice(start, i + 1));
          } catch {
            break;
          }
        }
      }
    }
  }
  return null;
}

function readYtText(obj) {
  if (!obj) return "";
  if (typeof obj.simpleText === "string") return obj.simpleText;
  if (Array.isArray(obj.runs)) return obj.runs.map((r) => r?.text || "").join("").trim();
  return "";
}

async function searchYouTubeVideos(query, lang = "ar", maxResults = 3, ytApiKey = "") {
  const cleanQ = String(query || "").trim();
  const searchUrl = `https://www.youtube.com/results?search_query=${encodeURIComponent(cleanQ)}`;
  if (!cleanQ) return { videos: [], searchUrl };

  const hl = ["ar", "en", "fr", "ru", "de", "tr"].includes(lang) ? lang : "ar";

  if (ytApiKey && String(ytApiKey).trim().length > 10) {
    try {
      const apiUrl =
        `https://www.googleapis.com/youtube/v3/search?part=snippet&type=video&maxResults=${Math.min(maxResults, 5)}` +
        `&relevanceLanguage=${hl}&q=${encodeURIComponent(cleanQ)}&key=${encodeURIComponent(String(ytApiKey).trim())}`;
      const r = await fetchWithTimeout(apiUrl, { method: "GET" }, 4500);
      if (r.ok) {
        const d = await r.json();
        const items = Array.isArray(d?.items) ? d.items : [];
        const videos = items
          .map((it) => {
            const vid = String(it?.id?.videoId || "");
            if (!/^[a-zA-Z0-9_-]{11}$/.test(vid)) return null;
            const sn = it?.snippet || {};
            return {
              id: vid,
              title: sanitizeBrand(decodeHtmlEntities(sn.title || "")).slice(0, 96),
              channel: sanitizeBrand(decodeHtmlEntities(sn.channelTitle || "")).slice(0, 48),
              duration: "",
              thumb: sn?.thumbnails?.high?.url || `https://i.ytimg.com/vi/${vid}/hqdefault.jpg`,
              url: `https://www.youtube.com/watch?v=${vid}`,
              embedUrl: `https://www.youtube-nocookie.com/embed/${vid}?autoplay=1&rel=0&modestbranding=1`,
            };
          })
          .filter(Boolean);
        if (videos.length) return { videos, searchUrl };
      }
    } catch {}
  }

  try {
    const res = await fetchWithTimeout(
      `${searchUrl}&hl=${hl}`,
      {
        method: "GET",
        headers: {
          "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36",
          "Accept-Language": `${hl},en;q=0.8`,
        },
      },
      4500
    );
    if (!res.ok) return { videos: [], searchUrl };
    const html = await res.text();
    const data = extractYtInitialData(html);
    if (!data) return { videos: [], searchUrl };

    const videos = [];
    const seen = new Set();
    const stack = [data];

    while (stack.length && videos.length < maxResults) {
      const node = stack.pop();
      if (!node || typeof node !== "object") continue;

      if (node.videoRenderer && node.videoRenderer.videoId) {
        const v = node.videoRenderer;
        const vid = String(v.videoId);
        if (!/^[a-zA-Z0-9_-]{11}$/.test(vid) || seen.has(vid)) continue;
        const duration = readYtText(v.lengthText);
        const title = readYtText(v.title);
        if (!title) continue;
        seen.add(vid);
        videos.push({
          id: vid,
          title: sanitizeBrand(title).slice(0, 96),
          channel: sanitizeBrand(readYtText(v.ownerText || v.longBylineText)).slice(0, 48),
          duration: duration || "",
          thumb: `https://i.ytimg.com/vi/${vid}/hqdefault.jpg`,
          url: `https://www.youtube.com/watch?v=${vid}`,
          embedUrl: `https://www.youtube-nocookie.com/embed/${vid}?autoplay=1&rel=0&modestbranding=1`,
        });
        continue;
      }

      if (Array.isArray(node)) {
        for (let i = node.length - 1; i >= 0; i--) stack.push(node[i]);
      } else {
        const vals = Object.values(node);
        for (let i = vals.length - 1; i >= 0; i--) {
          if (vals[i] && typeof vals[i] === "object") stack.push(vals[i]);
        }
      }
    }

    return { videos, searchUrl };
  } catch {
    return { videos: [], searchUrl };
  }
}

function buildSystemPrompt(assistantId, lang, memoryText, profileText) {
  const role = ROLE_PROMPTS[assistantId] || ROLE_PROMPTS.study;
  const langLabel = LANG_NAME[String(lang || "ar").slice(0, 2).toLowerCase()] || "Arabic";
  const profBlock = profileText
    ? `\n\nUSER PROFILE & OBSERVED STYLE (use gently and accurately; never fabricate facts beyond what is written here):\n${String(profileText).slice(0, 1600)}`
    : "";
  const memBlock = memoryText
    ? `\n\nFULL CROSS-ASSISTANT MEMORY (remember details accurately across chats; do not repeat verbatim unless asked):\n${String(memoryText).slice(0, 3200)}`
    : "";
  return `${BASE_IDENTITY}\n\n${role}\n\nPreferred interface language: ${langLabel}. Always match the user's actual message language.${profBlock}${memBlock}`;
}

async function fetchWithTimeout(url, options, timeoutMs = 5800) {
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
  const res = await fetchWithTimeout(url, { method: "GET" }, 3500);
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
  const timeoutMs = opts.timeoutMs || 5800;
  const maxOutputTokens = opts.maxOutputTokens || 1800;
  const models = getCandidateModels();

  const contents = [];
  // Keep last 14 turns for strong accuracy + fast response latency
  for (const h of Array.isArray(history) ? history.slice(-14) : []) {
    const text = String(h?.text || "").trim().slice(0, 1200);
    if (!text) continue;
    const role = h.role === "user" ? "user" : "model";
    if (!contents.length && role !== "user") continue;
    const prev = contents[contents.length - 1];
    if (prev && prev.role === role) {
      prev.parts[0].text = `${prev.parts[0].text}\n\n${text}`.slice(0, 2400);
    } else {
      contents.push({ role, parts: [{ text }] });
    }
  }

  let currentText = String(message || "").trim() || "Analyze carefully.";
  if (contents.length && contents[contents.length - 1].role === "user") {
    const lastUser = contents.pop();
    currentText = `${lastUser.parts[0].text}\n\n${currentText}`.slice(0, 4400);
  }
  const userParts = [{ text: currentText }];
  if (mediaPart) {
    userParts.push({ inline_data: { mime_type: mediaPart.mimeType, data: mediaPart.data } });
  }
  contents.push({ role: "user", parts: userParts });

  const makeBody = (withSearch) => {
    const b = {
      system_instruction: { parts: [{ text: systemPrompt }] },
      contents,
      generationConfig: {
        temperature: opts.temperature ?? 0.4,
        maxOutputTokens,
      },
    };
    if (withSearch) b.tools = [{ google_search: {} }];
    return b;
  };

  let lastStatus = "0";
  const tryModel = async (model, withSearch) => {
    const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${encodeURIComponent(apiKey)}`;
    const res = await fetchWithTimeout(
      url,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(makeBody(withSearch)),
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
    if (opts.useSearch) {
      try {
        const grounded = await tryModel(model, true);
        if (grounded) return grounded;
      } catch (e) {
        const code = String(e?.message || "");
        if (code !== "400" && code !== "404" && code !== "EMPTY") {
          throw e;
        }
      }
    }
    const r = await tryModel(model, false);
    if (r) return r;
  }

  if (lastStatus === "404") {
    const live = await discoverLiveGeminiModel(apiKey);
    if (live && !models.includes(live)) {
      const r = await tryModel(live, false);
      if (r) return r;
    }
  }

  throw new Error(lastStatus);
}

async function callGeminiTTS(apiKey, rawText, assistantId, timeoutMs = 10000) {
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
    const deadline = Date.now() + 6000;
    for (let i = 0; i < Math.min(6, keys.length); i++) {
      const remaining = deadline - Date.now();
      if (remaining < 1500) break;
      try {
        const en = await callGemini(keys[(start + i) % keys.length], translatorSys, rawPrompt, [], null, {
          timeoutMs: Math.min(3200, remaining),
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

export async function onRequestOptions(context) {
  return new Response(null, { status: 204, headers: corsHeaders(context?.request) });
}

export async function onRequestGet(context) {
  const req = context?.request;
  const keys = collectGeminiKeys(context.env);
  const hasAI = Boolean(context.env?.AI && typeof context.env.AI.run === "function");
  return jsonResp({
    ok: true,
    nodeCount: keys.length,
    mediaEngine: hasAI,
    voiceEngine: keys.length > 0,
    sttEngine: keys.length > 0,
    webEngine: keys.length > 0,
    videoEngine: true,
    dbEngine: Boolean(context.env?.DB),
  }, 200, req);
}

export async function onRequestPost(context) {
  const { request, env } = context;

  const hdrLang = detectLangFromRequest(request);
  const origin = request.headers.get("Origin");
  const fetchSite = (request.headers.get("Sec-Fetch-Site") || "").toLowerCase();
  if ((origin && !isAllowedOrigin(origin)) || (!origin && fetchSite === "cross-site")) {
    return jsonResp({ error: msgOf(hdrLang, "forbidden") }, 403, request);
  }

  if (!checkRateLimit(request)) {
    return jsonResp({ error: msgOf(hdrLang, "rateLimited") }, 429, request);
  }

  const contentLen = Number(request.headers.get("Content-Length") || 0);
  if (Number.isFinite(contentLen) && contentLen > MAX_REQUEST_BYTES) {
    return jsonResp({ error: msgOf(hdrLang, "imgTooBig") }, 413, request);
  }

  let body;
  try {
    const rawBody = await request.text();
    if (rawBody.length > MAX_REQUEST_BYTES) {
      return jsonResp({ error: msgOf(hdrLang, "imgTooBig") }, 413, request);
    }
    body = JSON.parse(rawBody);
  } catch {
    return jsonResp({ error: "Invalid request body" }, 400, request);
  }

  const assistantId = ["dreams", "study", "story", "cook"].includes(body?.assistant)
    ? body.assistant
    : "study";
  const lang = String(body?.lang || "ar").slice(0, 2).toLowerCase();
  const keys = collectGeminiKeys(env);

  // --- D1 Cloud Account & Sync Actions ---
  if (body?.action === "register") {
    if (!env?.DB) return jsonResp({ error: msgOf(lang, "dbOff") }, 503, request);
    if (!(await checkDbRateLimit(request, env, "register", 5, 10 * 60_000))) {
      return jsonResp({ error: msgOf(lang, "rateLimited") }, 429, request);
    }
    const username = String(body?.username || "").trim().toLowerCase();
    const password = String(body?.password || "");
    if (!USERNAME_RE.test(username)) return jsonResp({ error: msgOf(lang, "badUser") }, 400, request);
    if (password.length < 6 || password.length > 100) return jsonResp({ error: msgOf(lang, "badPass") }, 400, request);
    try {
      const existing = await env.DB.prepare("SELECT id FROM users WHERE username = ? LIMIT 1").bind(username).first();
      if (existing) return jsonResp({ error: msgOf(lang, "userExists") }, 409, request);
      const userId = bytesToHex(crypto.getRandomValues(new Uint8Array(12)));
      const passHash = await hashPassword(password);
      const now = Date.now();
      await env.DB.batch([
        env.DB.prepare("INSERT INTO users (id, username, pass_hash, created_at) VALUES (?, ?, ?, ?)").bind(userId, username, passHash, now),
        env.DB.prepare("INSERT INTO memory (user_id, profile_text, memory_text, updated_at) VALUES (?, '', '', ?)").bind(userId, now),
      ]);
      const token = await createSession(env.DB, userId);
      return jsonResp({ ok: true, user: { username } }, 200, request, sessionCookieHeader(token, 2592000, request));
    } catch {
      return jsonResp({ error: msgOf(lang, "userExists") }, 409, request);
    }
  }

  if (body?.action === "login") {
    if (!env?.DB) return jsonResp({ error: msgOf(lang, "dbOff") }, 503, request);
    const username = String(body?.username || "").trim().toLowerCase();
    const password = String(body?.password || "");
    if (!USERNAME_RE.test(username) || !password || password.length > 200) return jsonResp({ error: msgOf(lang, "badCreds") }, 401, request);
    const okIpUser = await checkDbRateLimit(request, env, "login", 5, 10 * 60_000, username);
    const okGlobalUser = await checkDbRateLimit({ headers: new Headers() }, env, "login_u", 25, 10 * 60_000, username);
    if (!okIpUser || !okGlobalUser) {
      return jsonResp({ error: msgOf(lang, "loginLocked") }, 429, request);
    }
    try {
      const user = await env.DB.prepare("SELECT id, username, pass_hash FROM users WHERE username = ? LIMIT 1").bind(username).first();
      const validPass = await verifyPassword(password, user ? user.pass_hash : DUMMY_PASS_HASH);
      if (!user || !validPass) {
        return jsonResp({ error: msgOf(lang, "badCreds") }, 401, request);
      }
      await clearDbLimit(env, "login", request, username);
      await clearDbLimit(env, "login_u", { headers: new Headers() }, username);
      const token = await createSession(env.DB, user.id);
      return jsonResp({ ok: true, user: { username: user.username } }, 200, request, sessionCookieHeader(token, 2592000, request));
    } catch {
      return jsonResp({ error: msgOf(lang, "badCreds") }, 401, request);
    }
  }

  if (body?.action === "logout") {
    const token = readToken(request);
    if (env?.DB && token) {
      try {
        await env.DB.prepare("DELETE FROM sessions WHERE token_hash = ?").bind(await sha256Hex(token)).run();
      } catch {}
    }
    return jsonResp({ ok: true }, 200, request, sessionCookieHeader("", 0, request));
  }

  if (body?.action === "sync_get") {
    if (!env?.DB) return jsonResp({ error: msgOf(lang, "dbOff") }, 503, request);
    const authUser = await getAuthUser(request, env);
    if (!authUser) return jsonResp({ error: msgOf(lang, "needAuth") }, 401, request);
    try {
      const assistantIds = ["dreams", "study", "story", "cook"];
      const batchRes = await env.DB.batch([
        env.DB.prepare("SELECT profile_text, memory_text FROM memory WHERE user_id = ? LIMIT 1").bind(authUser.id),
        ...assistantIds.map((aid) =>
          env.DB
            .prepare("SELECT role, text, created_at FROM messages WHERE user_id = ? AND assistant = ? ORDER BY id DESC LIMIT 40")
            .bind(authUser.id, aid)
        ),
      ]);
      const memRow = batchRes?.[0]?.results?.[0] || null;
      const chats = { dreams: [], study: [], story: [], cook: [] };
      assistantIds.forEach((aid, idx) => {
        const rows = Array.isArray(batchRes?.[idx + 1]?.results) ? [...batchRes[idx + 1].results].reverse() : [];
        chats[aid] = rows.map((r) => ({ role: r.role === "user" ? "user" : "model", text: r.text }));
      });
      return jsonResp({
        ok: true,
        user: { username: authUser.username },
        chats,
        memory: memRow?.memory_text || "",
        profile: memRow?.profile_text || "",
      }, 200, request);
    } catch {
      return jsonResp({ error: msgOf(lang, "dbOff") }, 500, request);
    }
  }

  if (body?.action === "sync_clear") {
    if (!env?.DB) return jsonResp({ error: msgOf(lang, "dbOff") }, 503, request);
    const authUser = await getAuthUser(request, env);
    if (!authUser) return jsonResp({ error: msgOf(lang, "needAuth") }, 401, request);
    const target = ["dreams", "study", "story", "cook"].includes(body?.assistant) ? body.assistant : "";
    try {
      if (target) {
        await env.DB.prepare("DELETE FROM messages WHERE user_id = ? AND assistant = ?").bind(authUser.id, target).run();
      } else {
        await env.DB.batch([
          env.DB.prepare("DELETE FROM messages WHERE user_id = ?").bind(authUser.id),
          env.DB.prepare("UPDATE memory SET profile_text = '', memory_text = '', updated_at = ? WHERE user_id = ?").bind(Date.now(), authUser.id),
        ]);
      }
      return jsonResp({ ok: true }, 200, request);
    } catch {
      return jsonResp({ error: msgOf(lang, "dbOff") }, 500, request);
    }
  }

  if (body?.action === "transcribe") {
    const { part: audioPart, tooBig } = parseMediaDataUrl(body?.audio, "audio");
    if (tooBig || !audioPart) return jsonResp({ error: msgOf(lang, "sttBad") }, 400, request);
    if (!keys.length) return jsonResp({ error: msgOf(lang, "sttBusy", "NO_KEY") }, 503, request);
    const sttPrompt =
      "Transcribe the user's spoken audio EXACTLY in the language and dialect spoken (including Levantine/Syrian Arabic, English, French, Russian, German, Turkish). Output ONLY the transcribed text with no quotes, no labels, and no commentary.";
    let lastCode = "NONE";
    const start = Math.floor(Math.random() * keys.length);
    const deadline = Date.now() + 18000;
    for (let i = 0; i < Math.min(6, keys.length); i++) {
      const remaining = deadline - Date.now();
      if (remaining < 2000) break;
      try {
        const text = await callGemini(keys[(start + i) % keys.length], sttPrompt, "Transcribe this audio accurately.", [], audioPart, {
          timeoutMs: Math.min(10000, remaining),
          maxOutputTokens: 600,
          temperature: 0.1,
        });
        return jsonResp({ text: text.trim() }, 200, request);
      } catch (e) {
        lastCode = String(e?.message || "ERR").slice(0, 8);
        if (!RETRYABLE_KEY_STATUS.has(lastCode)) break;
      }
    }
    return jsonResp({ error: msgOf(lang, "sttBusy", lastCode) }, 502, request);
  }

  if (body?.action === "tts") {
    const rawText = sanitizeBrand(String(body?.text || "").trim());
    if (!rawText) return jsonResp({ error: msgOf(lang, "ttsNeedText") }, 400, request);
    if (!keys.length) return jsonResp({ error: msgOf(lang, "ttsBusy", "NO_KEY") }, 503, request);
    let lastCode = "NONE";
    const start = Math.floor(Math.random() * keys.length);
    const deadline = Date.now() + 18000;
    for (let i = 0; i < Math.min(6, keys.length); i++) {
      const remaining = deadline - Date.now();
      if (remaining < 2000) break;
      try {
        const audio = await callGeminiTTS(keys[(start + i) % keys.length], rawText, assistantId, Math.min(10000, remaining));
        return jsonResp({ audio }, 200, request);
      } catch (e) {
        lastCode = String(e?.message || "ERR").slice(0, 8);
        if (!RETRYABLE_KEY_STATUS.has(lastCode)) break;
      }
    }
    return jsonResp({ error: msgOf(lang, "ttsBusy", lastCode) }, 502, request);
  }

  if (body?.action === "image") {
    const rawPrompt = String(body?.prompt || "").trim().slice(0, 400);
    if (!rawPrompt) return jsonResp({ error: msgOf(lang, "needPrompt") }, 400, request);
    if (!env.AI || typeof env.AI.run !== "function") return jsonResp({ error: msgOf(lang, "imgOff") }, 503, request);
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
      }, 200, request);
    } catch (e) {
      const code = String(e?.message || "ERR").slice(0, 12);
      return jsonResp({ error: msgOf(lang, "imgFail", code) }, 502, request);
    }
  }

  const message = String(body?.message || "").trim().slice(0, 4000);
  const { part: imagePart, tooBig } = parseMediaDataUrl(body?.image, "image");
  const history = Array.isArray(body?.history) ? body.history : [];
  const memoryText = typeof body?.memory === "string" ? body.memory : "";
  const profileText = typeof body?.profile === "string" ? body.profile : "";

  if (tooBig) return jsonResp({ error: msgOf(lang, "imgTooBig") }, 413, request);
  if (!message && !imagePart) return jsonResp({ error: msgOf(lang, "needMsg") }, 400, request);

  const authUser = await getAuthUser(request, env);
  let effectiveMem = memoryText;
  let effectiveProf = profileText;
  let shouldSaveMem = false;
  if (authUser && env?.DB) {
    try {
      const mRow = await env.DB.prepare("SELECT profile_text, memory_text FROM memory WHERE user_id = ? LIMIT 1").bind(authUser.id).first();
      if (mRow) {
        if (mRow.memory_text) {
          effectiveMem = body?.saveMemory === true && memoryText ? memoryText : mRow.memory_text;
          if (body?.saveMemory === true && memoryText) shouldSaveMem = true;
        } else if (memoryText) {
          shouldSaveMem = true;
        }
        if (mRow.profile_text) {
          effectiveProf = body?.saveMemory === true && profileText ? profileText : mRow.profile_text;
          if (body?.saveMemory === true && profileText) shouldSaveMem = true;
        } else if (profileText) {
          shouldSaveMem = true;
        }
      } else if (memoryText || profileText) {
        shouldSaveMem = true;
      }
    } catch {}
  }

  const systemPrompt = buildSystemPrompt(assistantId, lang, effectiveMem, effectiveProf);
  const msgLang = detectMessageLang(message, lang);
  const wantVideos = shouldSearchVideos(assistantId, message, history);
  const videoPromise = wantVideos
    ? searchYouTubeVideos(cleanVideoQuery(message, assistantId, history, msgLang), msgLang, 3, env?.YOUTUBE_API_KEY || "")
    : Promise.resolve({ videos: [], searchUrl: "" });

  const wantInlineImage = !imagePart && shouldGenerateInlineImage(message) && Boolean(env.AI && typeof env.AI.run === "function");
  const inlineImagePromise = wantInlineImage
    ? (async () => {
        try {
          const eng = await translatePromptToEnglish(env, keys, cleanImagePrompt(message), assistantId);
          const imgRes = await env.AI.run("@cf/black-forest-labs/flux-1-schnell", { prompt: eng, steps: 4 });
          return imgRes?.image ? `data:image/jpeg;base64,${imgRes.image}` : null;
        } catch {
          return null;
        }
      })()
    : Promise.resolve(null);

  const wantWebSearch = shouldUseWebSearch(assistantId, message, Boolean(imagePart));
  let lastCode = "NONE";
  let finalReply = null;

  if (keys.length) {
    const start = Math.floor(Math.random() * keys.length);
    const deadline = Date.now() + 13000;
    for (let i = 0; i < Math.min(6, keys.length); i++) {
      const remaining = deadline - Date.now();
      if (remaining < 1800) break;
      const key = keys[(start + i) % keys.length];
      try {
        finalReply = await callGemini(key, systemPrompt, message, history, imagePart, {
          timeoutMs: Math.min(imagePart ? 10500 : 5800, remaining),
          maxOutputTokens: 1800,
          useSearch: wantWebSearch,
        });
        break;
      } catch (e) {
        lastCode = String(e?.message || "ERR").slice(0, 8);
        if (!RETRYABLE_KEY_STATUS.has(lastCode)) break;
      }
    }
  }

  if (!finalReply) {
    if (imagePart) return jsonResp({ error: msgOf(lang, "visionBusy", lastCode) }, 503, request);
    try {
      finalReply = await callWorkersAI(env, systemPrompt, message, history, 1100);
    } catch (e) {
      const cfCode = String(e?.message || "ERR").slice(0, 10);
      return jsonResp({ error: msgOf(lang, "busy", lastCode, cfCode) }, 502, request);
    }
  }

  const [videoPack, inlineImage] = await Promise.all([videoPromise, inlineImagePromise]);
  const hasVids = Boolean(videoPack.videos && videoPack.videos.length);
  const cleanReply = stripVideoRefusal(sanitizeBrand(finalReply), hasVids || wantVideos, lang);
  const payload = { reply: cleanReply };
  if (inlineImage) {
    payload.image = inlineImage;
  }
  if (hasVids) {
    payload.videos = videoPack.videos;
  }
  if (wantVideos && videoPack.searchUrl) {
    payload.videoSearchUrl = videoPack.searchUrl;
  }
  if (authUser && env?.DB) {
    const savePromise = saveTurnToDb(
      env,
      authUser.id,
      assistantId,
      message || "[image]",
      cleanReply,
      shouldSaveMem ? effectiveProf : "",
      shouldSaveMem ? effectiveMem : ""
    );
    if (context.waitUntil) context.waitUntil(savePromise);
    else await savePromise;
  }
  return jsonResp(payload, 200, request);
}
