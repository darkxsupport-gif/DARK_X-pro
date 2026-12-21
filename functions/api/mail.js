const ALLOWED_PREFIXES = [
  "https://api.catchmail.io/",
];

const CORS_HEADERS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, DELETE, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type",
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

    const headers = new Headers();
    headers.set("Accept", "application/json");
    headers.set(
      "User-Agent",
      "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36"
    );

    const upstream = await fetch(target, {
      method: request.method,
      headers,
      redirect: "follow",
    });
    const text = await upstream.text();
    const resHeaders = {
      ...CORS_HEADERS,
      "Content-Type": upstream.headers.get("Content-Type") || "application/json",
      "Cache-Control": "no-store",
    };
    const retryAfter = upstream.headers.get("Retry-After");
    if (retryAfter) resHeaders["Retry-After"] = retryAfter;

    return new Response(
      text || (upstream.status === 204 ? null : JSON.stringify({ error: "Empty upstream response", status: upstream.status })),
      { status: upstream.status, headers: resHeaders }
    );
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
