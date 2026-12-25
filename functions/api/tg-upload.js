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

export async function onRequestOptions() {
  return new Response(null, { status: 204, headers: CORS_HEADERS });
}

export async function onRequestPost({ request, env }) {
  try {
    const token = env && env.TG_BOT_TOKEN ? String(env.TG_BOT_TOKEN).trim() : "";
    const chatId = env && env.TG_CHAT_ID ? String(env.TG_CHAT_ID).trim() : "";

    if (!token || !chatId) {
      return json({ ok: false, error: "Missing TG_BOT_TOKEN or TG_CHAT_ID" }, 500);
    }

    const formData = await request.formData();
    const file = formData.get("file");
    if (!file) {
      return json({ ok: false, error: "No file provided" }, 400);
    }

    const tgForm = new FormData();
    tgForm.append("chat_id", chatId);
    tgForm.append("document", file, file.name || "file");

    const res = await fetch(`https://api.telegram.org/bot${token}/sendDocument`, {
      method: "POST",
      body: tgForm,
    });

    const data = await res.json();
    if (!data.ok || !data.result) {
      return json({ ok: false, error: data.description || "Telegram upload failed" }, 502);
    }

    const doc = data.result.document || data.result.video || data.result.audio;
    const fileId = doc
      ? doc.file_id
      : Array.isArray(data.result.photo) && data.result.photo.length
      ? data.result.photo[data.result.photo.length - 1].file_id
      : null;

    if (!fileId) {
      return json({ ok: false, error: "No file_id returned" }, 502);
    }

    const origin = new URL(request.url).origin;
    return json({
      ok: true,
      file_id: fileId,
      url: `${origin}/api/tg-file?id=${encodeURIComponent(fileId)}`,
    });
  } catch (err) {
    return json({ ok: false, error: String(err && err.message ? err.message : err) }, 500);
  }
}
