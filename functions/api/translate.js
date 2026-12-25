const CORS_HEADERS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type",
};

function json(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      ...CORS_HEADERS,
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store",
    },
  });
}

async function freeTextFallback(text, targetCode) {
  const clean = String(text || "").trim();
  if (!clean) return "";
  const tl = String(targetCode || "ar").trim() || "ar";

  // 1) Free Google endpoint with browser User-Agent
  try {
    const url = `https://translate.googleapis.com/translate_a/single?client=gtx&sl=auto&tl=${encodeURIComponent(tl)}&dt=t&q=${encodeURIComponent(clean)}`;
    const res = await fetch(url, {
      method: "GET",
      headers: {
        "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36",
        "Accept": "application/json",
      },
    });
    if (res.ok) {
      const data = await res.json();
      if (Array.isArray(data) && Array.isArray(data[0])) {
        const out = data[0].map((p) => (p && p[0] ? String(p[0]) : "")).join("").trim();
        if (out) return out;
      }
    }
  } catch {}

  // 2) Free backup fallback: MyMemory API
  try {
    const mmUrl = `https://api.mymemory.translated.net/get?q=${encodeURIComponent(clean.slice(0, 500))}&langpair=${encodeURIComponent("autodetect|" + tl)}`;
    const r2 = await fetch(mmUrl, {
      method: "GET",
      headers: { "Accept": "application/json" },
    });
    if (r2.ok) {
      const d2 = await r2.json();
      const t2 = String(d2?.responseData?.translatedText || "").trim();
      if (t2 && !/MYMEMORY WARNING|QUERY LENGTH LIMIT/i.test(t2)) return t2;
    }
  } catch {}

  return "";
}

export async function onRequestOptions() {
  return new Response(null, { status: 204, headers: CORS_HEADERS });
}

export async function onRequestPost(context) {
  const { request, env } = context;

  let body;
  try {
    body = await request.json();
  } catch {
    return json({ error: "Invalid JSON body." }, 400);
  }

  const text = String((body && body.text) || "").trim();
  const targetLang = String((body && body.targetLang) || "Arabic").trim().slice(0, 80);
  const targetCode = String((body && body.targetCode) || "").trim().slice(0, 16);
  const fileBase64 = String((body && (body.fileBase64 || body.imageBase64)) || "").trim();
  const fileMime = String((body && (body.fileMime || body.imageMime)) || "image/jpeg").trim().toLowerCase();
  const mode = String((body && body.mode) || "auto").trim().toLowerCase();

  if (!text && !fileBase64) {
    return json({ error: "Please provide text, an image, or a file to translate." }, 400);
  }

  if (fileBase64 && fileBase64.length > 8_000_000) {
    return json({ error: "File is too large. Please upload a smaller image or PDF." }, 413);
  }

  if (!fileBase64 && mode === "free" && targetCode && targetCode !== "__custom__") {
    try {
      const freeOut = await freeTextFallback(text, targetCode);
      if (freeOut) return json({ text: freeOut, engine: "free-unlimited" });
    } catch {}
  }

  const apiKey = env && env.GEMINI_API_KEY ? String(env.GEMINI_API_KEY).trim() : "";
  if (!apiKey) {
    if (!fileBase64 && targetCode && targetCode !== "__custom__") {
      try {
        const freeOut = await freeTextFallback(text, targetCode);
        if (freeOut) return json({ text: freeOut, engine: "free-fallback" });
      } catch {}
    }
    return json({ error: "Missing GEMINI_API_KEY in Cloudflare Pages environment variables." }, 500);
  }

  const allowedMimes = [
    "image/jpeg",
    "image/png",
    "image/webp",
    "image/gif",
    "application/pdf",
  ];
  const safeMime = allowedMimes.includes(fileMime) ? fileMime : "image/jpeg";
  const isPdf = safeMime === "application/pdf";

  const model = (env && env.GEMINI_MODEL ? String(env.GEMINI_MODEL).trim() : "") || "gemini-3.5-flash-lite";
  const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`;

  let instruction;
  if (fileBase64 && isPdf) {
    instruction = `You are a professional document translator. Read ALL text inside the attached PDF document${text ? " along with the user text below" : ""}, and translate it accurately, faithfully, and naturally into ${targetLang}. Preserve headings, line breaks, lists, numbers, and structure cleanly. Output ONLY the translated text with no extra commentary or markdown fences.`;
  } else if (fileBase64) {
    instruction = `You are a professional translator and OCR engine. Extract ALL visible text from the attached image${text ? " and combine/translate with the user text below" : ""}, then translate it accurately and naturally into ${targetLang}. Preserve line breaks, numbers, codes, and structure cleanly. Output ONLY the translated text with no extra commentary or markdown fences.`;
  } else {
    instruction = `You are a professional translator. Translate the following text accurately, faithfully, and naturally into ${targetLang}. Preserve line breaks, formatting, numbers, and names. Output ONLY the translated text with no extra commentary or quotes.`;
  }

  const parts = [{ text: instruction }];
  if (fileBase64) {
    parts.push({
      inline_data: {
        mime_type: safeMime,
        data: fileBase64,
      },
    });
  }
  if (text) {
    parts.push({ text });
  }

  try {
    const upstream = await fetch(endpoint, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-goog-api-key": apiKey,
      },
      body: JSON.stringify({
        contents: [{ role: "user", parts }],
        generationConfig: {
          temperature: 0.2,
          maxOutputTokens: 8192,
        },
      }),
    });

    const raw = await upstream.text();
    let data = null;
    try {
      data = raw ? JSON.parse(raw) : null;
    } catch {}

    if (!upstream.ok) {
      if (!fileBase64 && targetCode && targetCode !== "__custom__" && (upstream.status === 429 || upstream.status >= 500)) {
        try {
          const freeOut = await freeTextFallback(text, targetCode);
          if (freeOut) return json({ text: freeOut, engine: "free-fallback" });
        } catch {}
      }
      const apiMsg =
        (data && data.error && (data.error.message || data.error.status)) ||
        `HTTP ${upstream.status}`;
      return json({ error: apiMsg, status: upstream.status }, upstream.status);
    }

    const candidates = data && Array.isArray(data.candidates) ? data.candidates : [];
    const outParts =
      candidates[0] &&
      candidates[0].content &&
      Array.isArray(candidates[0].content.parts)
        ? candidates[0].content.parts
        : [];
    const translated = outParts
      .map((p) => (p && typeof p.text === "string" ? p.text : ""))
      .join("")
      .trim();

    if (!translated) {
      if (!fileBase64 && targetCode && targetCode !== "__custom__") {
        try {
          const freeOut = await freeTextFallback(text, targetCode);
          if (freeOut) return json({ text: freeOut, engine: "free-fallback" });
        } catch {}
      }
      return json({ error: "No translation returned by model." }, 502);
    }

    return json({ text: translated, engine: "gemini", model });
  } catch (err) {
    if (!fileBase64 && targetCode && targetCode !== "__custom__") {
      try {
        const freeOut = await freeTextFallback(text, targetCode);
        if (freeOut) return json({ text: freeOut, engine: "free-fallback" });
      } catch {}
    }
    return json({ error: String((err && err.message) || err || "Proxy error") }, 502);
  }
}
