const ALLOWED_PREFIXES = [
  "https://api.mail.tm/",
  "https://api.maildrop.cc/graphql",
];

const CORS_HEADERS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, DELETE, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, Authorization",
};

function isAllowed(target) {
  return ALLOWED_PREFIXES.some((p) => target.startsWith(p));
}

export async function onRequestOptions() {
  return new Response(null, { status: 204, headers: CORS_HEADERS });
}

export async function onRequest(context) {
  const { request } = context;
  if (request.method === "OPTIONS") {
    return onRequestOptions();
  }

  try {
    const reqUrl = new URL(request.url);
    const target = reqUrl.searchParams.get("url") || "";
    if (!target || !isAllowed(target)) {
      return new Response(JSON.stringify({ error: "Target not allowed" }), {
        status: 403,
        headers: { ...CORS_HEADERS, "Content-Type": "application/json" },
      });
    }

    const headers = {
      "Accept": "application/json",
      "User-Agent": "DARKX-Mail-Proxy/2.0",
    };
    const ct = request.headers.get("Content-Type");
    if (ct) headers["Content-Type"] = ct;
    const auth = request.headers.get("Authorization");
    if (auth) headers["Authorization"] = auth;

    const init = { method: request.method, headers };
    if (request.method !== "GET" && request.method !== "HEAD") {
      init.body = await request.text();
    }

    const upstream = await fetch(target, init);
    const text = await upstream.text();
    return new Response(text, {
      status: upstream.status,
      headers: {
        ...CORS_HEADERS,
        "Content-Type": upstream.headers.get("Content-Type") || "application/json",
        "Cache-Control": "no-store",
      },
    });
  } catch (err) {
    return new Response(
      JSON.stringify({ error: String((err && err.message) || err || "Proxy error") }),
      {
        status: 502,
        headers: { ...CORS_HEADERS, "Content-Type": "application/json" },
      }
    );
  }
}
