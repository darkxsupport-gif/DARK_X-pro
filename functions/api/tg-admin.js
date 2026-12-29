// DARK_X — Admin Telegram Proxy (uses TG_ADMIN_BOT_TOKEN for DARK_X MONEY)
// Keeps TG_BOT_TOKEN untouched for Storage DARK_X backup bot.

const ALLOWED = new Set([
  "sendMessage",
  "sendPhoto",
  "getUpdates",
  "answerCallbackQuery",
  "deleteWebhook"
]);

const CORS_HEADERS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type"
};

function json(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      ...CORS_HEADERS
    }
  });
}

export async function onRequestOptions() {
  return new Response(null, { status: 204, headers: CORS_HEADERS });
}

async function handle(context) {
  const { request, env } = context;
  const url = new URL(request.url);
  const method = String(url.searchParams.get("method") || "").trim();

  if (!ALLOWED.has(method)) {
    return json({ ok: false, error: "Method not allowed" }, 403);
  }

  // Always prefer DARK_X MONEY admin token so Storage DARK_X stays separate
  const token = String(env.TG_ADMIN_BOT_TOKEN || env.TG_BOT_TOKEN || "").trim();
  if (!token) {
    return json({ ok: false, error: "Missing TG_ADMIN_BOT_TOKEN" }, 500);
  }

  // Protect the 24/7 webhook from being killed or conflicted by the client app
  if (method === "deleteWebhook") {
    return json({ ok: true, result: true, description: "Webhook protected" }, 200);
  }
  if (method === "getUpdates") {
    return json({ ok: true, result: [] }, 200);
  }

  // Copy query parameters except internal "method"
  const forwardParams = new URLSearchParams(url.searchParams);
  forwardParams.delete("method");
  const qs = forwardParams.toString();
  const tgUrl = `https://api.telegram.org/bot${token}/${method}${qs ? `?${qs}` : ""}`;

  try {
    const reqInit = { method: request.method };
    if (request.method === "POST") {
      const contentType = request.headers.get("content-type") || "";
      if (contentType) {
        reqInit.headers = { "Content-Type": contentType };
      }
      reqInit.body = await request.arrayBuffer();
    }

    const tgRes = await fetch(tgUrl, reqInit);
    const bodyText = await tgRes.text();
    return new Response(bodyText, {
      status: tgRes.status,
      headers: {
        "Content-Type": tgRes.headers.get("content-type") || "application/json; charset=utf-8",
        ...CORS_HEADERS
      }
    });
  } catch {
    return json({ ok: false, error: "Telegram request failed" }, 502);
  }
}

export async function onRequestGet(context) {
  return handle(context);
}

export async function onRequestPost(context) {
  return handle(context);
}
