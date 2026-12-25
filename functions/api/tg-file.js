export async function onRequestGet({ request, env }) {
  try {
    const url = new URL(request.url);
    const fileId = url.searchParams.get("id");
    if (!fileId) {
      return new Response("Missing id", { status: 400 });
    }

    const token = env && env.TG_BOT_TOKEN ? String(env.TG_BOT_TOKEN).trim() : "";
    if (!token) {
      return new Response("Missing TG_BOT_TOKEN", { status: 500 });
    }

    const metaRes = await fetch(
      `https://api.telegram.org/bot${token}/getFile?file_id=${encodeURIComponent(fileId)}`
    );
    const meta = await metaRes.json();

    if (!meta.ok || !meta.result || !meta.result.file_path) {
      return new Response("File not found", { status: 404 });
    }

    const fileRes = await fetch(
      `https://api.telegram.org/file/bot${token}/${meta.result.file_path}`
    );
    if (!fileRes.ok) {
      return new Response("Failed to fetch file", { status: 502 });
    }

    const headers = new Headers();
    headers.set("Content-Type", fileRes.headers.get("Content-Type") || "application/octet-stream");
    headers.set("Cache-Control", "public, max-age=31536000, immutable");
    headers.set("Access-Control-Allow-Origin", "*");

    return new Response(fileRes.body, { status: 200, headers });
  } catch {
    return new Response("Error loading file", { status: 500 });
  }
}
