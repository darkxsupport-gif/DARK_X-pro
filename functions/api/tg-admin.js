const ALLOWED_METHODS = new Set([
  "sendMessage",
  "sendPhoto",
  "getUpdates",
  "answerCallbackQuery",
  "deleteWebhook"
]);

function corsHeaders(request) {
  const origin = request.headers.get("Origin") || "*";
  return {
    "Access-Control-Allow-Origin": origin,
    "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type",
    "Cache-Control": "no-store"
  };
}

export async function onRequest(context) {
  const { request, env } = context;
  const cors = corsHeaders(request);

  if (request.method === "OPTIONS") {
    return new Response(null, { status: 204, headers: cors });
  }

  const token = String(env.TG_ADMIN_TOKEN || env.TG_BOT_TOKEN || "").trim();
  if (!token) {
    return new Response(JSON.stringify({ ok: false, error: "TG_ADMIN_TOKEN missing" }), {
      status: 500,
      headers: { ...cors, "Content-Type": "application/json; charset=utf-8" }
    });
  }

  const url = new URL(request.url);
  const method = String(url.searchParams.get("method") || "").trim();
  if (!ALLOWED_METHODS.has(method)) {
    return new Response(JSON.stringify({ ok: false, error: "Method not allowed" }), {
      status: 403,
      headers: { ...cors, "Content-Type": "application/json; charset=utf-8" }
    });
  }

  const tgUrl = new URL(`https://api.telegram.org/bot${token}/${method}`);
  for (const [k, v] of url.searchParams.entries()) {
    if (k !== "method") tgUrl.searchParams.append(k, v);
  }

  try {
    const init = { method: request.method };

    if (request.method === "POST") {
      const ct = request.headers.get("Content-Type") || "";
      if (ct.includes("multipart/form-data")) {
        const fd = await request.formData();
        init.body = fd;
      } else {
        init.headers = { "Content-Type": ct || "application/json" };
        init.body = await request.text();
      }
    }

    const tgRes = await fetch(tgUrl.toString(), init);
    const bodyText = await tgRes.text();

    return new Response(bodyText, {
      status: tgRes.status,
      headers: { ...cors, "Content-Type": "application/json; charset=utf-8" }
    });
  } catch (err) {
    return new Response(JSON.stringify({ ok: false, error: String(err && err.message || err) }), {
      status: 502,
      headers: { ...cors, "Content-Type": "application/json; charset=utf-8" }
    });
  }
}
