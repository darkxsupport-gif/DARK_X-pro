// Standalone Cloudflare Pages Function: functions/api/reels.js
// DARK_X Reels V3 — Hardened Cache (no Vary:Origin bug) + Zero Fake-pageToken Quota Drain + Strict Key Isolation + Modern Shorts Scraper + 12-Topic Endless Diversity

const ALLOWED_ORIGIN_RE = /^(https:\/\/([a-z0-9-]+\.)?dark-x-pro\.pages\.dev|http:\/\/(localhost|127\.0\.0\.1)(:\d+)?)$/i;
const CACHE_TTL_SEC = 21600; // 6 hours edge cache (s-maxage)
const BROWSER_TTL_SEC = 3600; // 1 hour browser cache
const MAX_SERVER_PAGES = 3; // page 0, 1, 2 per topic (resolved server-side only; zero client pageToken input)

const TOPIC_POOLS = {
  ar: [
    "قصص رعب مخيفة shorts",
    "ألغاز وغموض shorts",
    "تقنية وأمن سيبراني shorts",
    "حقائق غريبة ومدهشة shorts",
    "الفضاء والكون shorts",
    "وصفات طبخ سريعة shorts",
    "معلومات نفسية مثيرة shorts",
    "أسرار التاريخ shorts",
    "حيل ذكية ومفيدة shorts",
    "طبيعة ومغامرات shorts",
    "لحظات سينمائية shorts",
    "مقاطع منوعة ترند shorts",
  ],
  en: [
    "scary horror story #shorts",
    "dark mystery facts #shorts",
    "cybersecurity tech tips #shorts",
    "mind blowing facts #shorts",
    "space universe #shorts",
    "quick recipe #shorts",
    "psychology facts #shorts",
    "history secrets #shorts",
    "clever life hacks #shorts",
    "nature adventure #shorts",
    "cinema moments #shorts",
    "viral clips #shorts",
  ],
  fr: [
    "histoire horreur #shorts",
    "mystere faits #shorts",
    "tech astuces #shorts",
    "science espace #shorts",
    "recette rapide #shorts",
    "secrets histoire #shorts",
  ],
  ru: [
    "страшные истории #shorts",
    "мистика и тайны #shorts",
    "технологии лайфхаки #shorts",
    "факты космос #shorts",
    "быстрые рецепты #shorts",
    "интересные факты #shorts",
  ],
  de: [
    "horror geschichte #shorts",
    "mysteriöse fakten #shorts",
    "technik tipps #shorts",
    "weltall wissenschaft #shorts",
    "schnelle rezepte #shorts",
    "unglaubliche fakten #shorts",
  ],
  tr: [
    "korku hikayesi #shorts",
    "gizemli bilgiler #shorts",
    "teknoloji ipuçları #shorts",
    "uzay bilim #shorts",
    "pratik tarifler #shorts",
    "ilginç bilgiler #shorts",
  ],
};

// Always-available verified seed shorts if both API & scrape are unreachable
const SEED_IDS = [
  { id: "b-afPzqPESM", title: "The Whispering Room — Short Horror Story" },
  { id: "ObYY7yF4gT8", title: "Lighthouse Keeper — Scary Short Story" },
  { id: "N3Pd8J0vJJ4", title: "Cyber Security Tips" },
  { id: "aVnjqrUmXZs", title: "Identity Security — Quick Tip" },
  { id: "61kS8X5MOA0", title: "5 Incredible Space Facts" },
];

function corsHeaders(request) {
  const origin = request ? request.headers.get("Origin") : "";
  const allowOrigin = origin && ALLOWED_ORIGIN_RE.test(origin) ? origin : "https://dark-x-pro.pages.dev";
  return {
    "Access-Control-Allow-Origin": allowOrigin,
    "Access-Control-Allow-Methods": "GET, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type",
    "Access-Control-Max-Age": "86400",
    "X-Content-Type-Options": "nosniff",
    "Referrer-Policy": "strict-origin-when-cross-origin",
  };
}

function decodeHtml(str) {
  return String(str || "")
    .replace(/&#x([0-9a-fA-F]+);/g, (_, h) => {
      const cp = parseInt(h, 16);
      return Number.isFinite(cp) && cp >= 0 && cp <= 0x10ffff ? String.fromCodePoint(cp) : "";
    })
    .replace(/&#(\d+);/g, (_, d) => {
      const cp = parseInt(d, 10);
      return Number.isFinite(cp) && cp >= 0 && cp <= 0x10ffff ? String.fromCodePoint(cp) : "";
    })
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&amp;/g, "&");
}

function mapVideo(id, title) {
  return {
    id,
    title: decodeHtml(title || "").slice(0, 100),
    thumb: `https://i.ytimg.com/vi/${id}/hqdefault.jpg`,
    url: `https://www.youtube.com/shorts/${id}`,
    embedUrl: `https://www.youtube-nocookie.com/embed/${id}?autoplay=1&playsinline=1&rel=0&modestbranding=1`,
  };
}

function dedupeReels(list) {
  const seen = new Set();
  const out = [];
  for (const item of list) {
    if (!item || !/^[a-zA-Z0-9_-]{11}$/.test(item.id) || seen.has(item.id)) continue;
    seen.add(item.id);
    out.push(item);
  }
  return out;
}

function jsonResp(data, status, request, extra = {}) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      ...corsHeaders(request),
      ...extra,
    },
  });
}

function extractYtInitialData(html) {
  const markers = ["var ytInitialData = ", 'window["ytInitialData"] = ', "ytInitialData = "];
  for (const marker of markers) {
    const idx = html.indexOf(marker);
    if (idx === -1) continue;
    const start = html.indexOf("{", idx + marker.length);
    if (start === -1) continue;
    let depth = 0, inStr = false, esc = false;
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
          try { return JSON.parse(html.slice(start, i + 1)); } catch { break; }
        }
      }
    }
  }
  return null;
}

function readYtText(obj) {
  if (!obj) return "";
  if (typeof obj.simpleText === "string") return obj.simpleText;
  if (typeof obj.content === "string") return obj.content;
  if (Array.isArray(obj.runs)) return obj.runs.map((r) => r?.text || "").join("").trim();
  return "";
}

function extractShortsFromData(data, limit = 30) {
  const out = [];
  const seen = new Set();
  const stack = [data];
  const pushVid = (vid, title) => {
    const id = String(vid || "");
    if (!/^[a-zA-Z0-9_-]{11}$/.test(id) || seen.has(id)) return;
    seen.add(id);
    out.push(mapVideo(id, title || "Short Video"));
  };

  while (stack.length && out.length < limit) {
    const node = stack.pop();
    if (!node || typeof node !== "object") continue;

    // 1) Modern Shorts shelf / lockup view model
    if (node.shortsLockupViewModel) {
      const s = node.shortsLockupViewModel;
      const vid =
        s?.onTap?.innertubeCommand?.reelWatchEndpoint?.videoId ||
        s?.entityId?.replace(/^shorts-shelf-item-/, "");
      const title = readYtText(s?.overlayMetadata?.primaryText) || s?.accessibilityText || "";
      if (vid && title) {
        pushVid(vid, title);
        continue;
      }
    }

    // 2) Legacy reel item renderer
    if (node.reelItemRenderer?.videoId) {
      const r = node.reelItemRenderer;
      const title = readYtText(r.headline) || readYtText(r.title) || "";
      if (title) {
        pushVid(r.videoId, title);
        continue;
      }
    }

    // 3) Standard video renderer (filtered via sp=EgIYAQ%3D%3D short duration)
    if (node.videoRenderer?.videoId) {
      const v = node.videoRenderer;
      const title = readYtText(v.title);
      if (title) {
        pushVid(v.videoId, title);
        continue;
      }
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
  return out;
}

async function fetchWithTimeout(url, opts, ms = 6500) {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), ms);
  try {
    return await fetch(url, { ...opts, signal: ctrl.signal });
  } finally {
    clearTimeout(t);
  }
}

async function scrapeShortVideos(query, lang, limit = 30) {
  try {
    // Fixed single-encoded sp=EgIYAQ%3D%3D (Short < 4 min filter)
    const url = `https://www.youtube.com/results?search_query=${encodeURIComponent(query)}&sp=EgIYAQ%3D%3D&hl=${lang}`;
    const res = await fetchWithTimeout(url, {
      method: "GET",
      headers: {
        "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36",
        "Accept-Language": `${lang},en;q=0.8`,
      },
    }, 5500);
    if (!res.ok) return [];
    const html = await res.text();
    const data = extractYtInitialData(html);
    if (!data) return [];
    return extractShortsFromData(data, limit);
  } catch {
    return [];
  }
}

function makeCacheKey(reqUrl, lang, topicIdx, page) {
  const u = new URL(reqUrl);
  u.search = `?v=3&lang=${lang}&topic=${topicIdx}&page=${page}`;
  return new Request(u.toString(), { method: "GET" });
}

export async function onRequestOptions(context) {
  return new Response(null, { status: 204, headers: corsHeaders(context?.request) });
}

export async function onRequestGet(context) {
  const { request, env } = context;
  const origin = request.headers.get("Origin");
  if (origin && !ALLOWED_ORIGIN_RE.test(origin)) {
    return jsonResp({ error: "FORBIDDEN", reels: [] }, 403, request, { "Cache-Control": "no-store" });
  }

  const reqUrl = new URL(request.url);
  const rawLang = String(reqUrl.searchParams.get("lang") || "ar").slice(0, 2).toLowerCase();
  const lang = TOPIC_POOLS[rawLang] ? rawLang : "ar";
  const pool = TOPIC_POOLS[lang];

  const rawTopic = parseInt(reqUrl.searchParams.get("topic") || "0", 10);
  const topicIdx = Number.isFinite(rawTopic) && rawTopic >= 0 ? rawTopic % pool.length : 0;

  // Bounded page index ONLY (0..MAX_SERVER_PAGES-1); arbitrary client pageToken is NEVER accepted
  const rawPage = parseInt(reqUrl.searchParams.get("page") || "0", 10);
  const page = Number.isFinite(rawPage) && rawPage >= 0 ? Math.min(rawPage, MAX_SERVER_PAGES - 1) : 0;

  const cache = caches.default;
  const cacheKey = makeCacheKey(request.url, lang, topicIdx, page);

  // Return cached clean entry (CORS added ONLY on outbound response, never stored with Vary: Origin)
  try {
    const cached = await cache.match(cacheKey);
    if (cached) {
      const data = await cached.json();
      // Strip internal server-only token before returning to client
      const { _nextToken, ...publicData } = data || {};
      return jsonResp(publicData, 200, request, {
        "Cache-Control": `public, max-age=${BROWSER_TTL_SEC}, s-maxage=${CACHE_TTL_SEC}, stale-while-revalidate=86400`,
        "X-DX-Cache": "HIT",
      });
    }
  } catch {}

  // For page > 0, look up the server-cached previous page to get its legitimate YouTube pageToken
  let serverPageToken = "";
  if (page > 0) {
    try {
      const prevCached = await cache.match(makeCacheKey(request.url, lang, topicIdx, page - 1));
      if (prevCached) {
        const prevData = await prevCached.json();
        if (typeof prevData?._nextToken === "string" && /^[a-zA-Z0-9_-]{4,80}$/.test(prevData._nextToken)) {
          serverPageToken = prevData._nextToken;
        }
      }
    } catch {}
  }

  const query = pool[topicIdx];
  // Strictly isolated Reels key — NEVER shares or drains the AI assistant key
  const apiKey = String(env?.YOUTUBE_REELS_KEY || "").trim();

  let reels = [];
  let internalNextToken = "";
  let source = "api";

  // 1) Official YouTube Data API v3 (50 results per 100-unit call)
  if (apiKey && apiKey.length > 10 && (page === 0 || serverPageToken)) {
    try {
      const apiUrl =
        `https://www.googleapis.com/youtube/v3/search?part=snippet&type=video&videoDuration=short&videoEmbeddable=true` +
        `&safeSearch=moderate&maxResults=50&relevanceLanguage=${lang}&q=${encodeURIComponent(query)}` +
        (serverPageToken ? `&pageToken=${encodeURIComponent(serverPageToken)}` : "") +
        `&key=${encodeURIComponent(apiKey)}`;
      const res = await fetchWithTimeout(apiUrl, { method: "GET" }, 6500);
      if (res.ok) {
        const data = await res.json();
        const items = Array.isArray(data?.items) ? data.items : [];
        reels = dedupeReels(
          items
            .map((it) => {
              const id = String(it?.id?.videoId || "");
              return /^[a-zA-Z0-9_-]{11}$/.test(id) ? mapVideo(id, it?.snippet?.title || "") : null;
            })
            .filter(Boolean)
        );
        internalNextToken = typeof data?.nextPageToken === "string" ? data.nextPageToken : "";
      }
    } catch {}
  }

  // 2) Automatic fallback to modern Shorts scraper if quota hits or key is unavailable
  if (!reels.length) {
    source = "scrape";
    reels = dedupeReels(await scrapeShortVideos(query, lang, 30));
    internalNextToken = "";
  }

  // 3) Final safety net so the viewer never shows a dead screen
  if (!reels.length) {
    source = "seed";
    reels = SEED_IDS.map((s) => mapVideo(s.id, s.title));
    internalNextToken = "";
  }

  const canAdvancePage = Boolean(internalNextToken && page + 1 < MAX_SERVER_PAGES);
  const nextTopic = canAdvancePage ? topicIdx : (topicIdx + 1) % pool.length;
  const nextPage = canAdvancePage ? page + 1 : 0;

  const publicPayload = {
    ok: true,
    source,
    topic: topicIdx,
    page,
    nextTopic,
    nextPage,
    reels,
  };

  // Store internal _nextToken ONLY inside server edge cache (never sent to client)
  const cachePayload = { ...publicPayload, _nextToken: internalNextToken };
  const ttl = source === "seed" ? 300 : CACHE_TTL_SEC;

  try {
    if (reels.length && context.waitUntil) {
      const cleanCacheResp = new Response(JSON.stringify(cachePayload), {
        status: 200,
        headers: {
          "Content-Type": "application/json; charset=utf-8",
          "Cache-Control": `public, max-age=${ttl}, s-maxage=${ttl}`,
        },
      });
      context.waitUntil(cache.put(cacheKey, cleanCacheResp));
    }
  } catch {}

  return jsonResp(publicPayload, 200, request, {
    "Cache-Control": `public, max-age=${Math.min(BROWSER_TTL_SEC, ttl)}, s-maxage=${ttl}, stale-while-revalidate=86400`,
    "X-DX-Cache": "MISS",
  });
}
