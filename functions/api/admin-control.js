// DARK_X — Admin Control Endpoint (Cloudflare D1)
// Handles IP/account ban checks and admin notices with zero Supabase Egress.

const CORS_HEADERS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type"
};

function json(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store",
      ...CORS_HEADERS
    }
  });
}

export async function onRequestOptions() {
  return new Response(null, { status: 204, headers: CORS_HEADERS });
}

export async function onRequestGet(context) {
  const { request, env } = context;
  const D1 = env.DB || env.PROFILES_DB || env.CHAT_DB || null;

  if (!D1) {
    return json({ ok: true, banned: false, notices: [] }, 200);
  }

  const url = new URL(request.url);
  const accId = String(url.searchParams.get("id") || "").trim().toLowerCase();
  const username = String(url.searchParams.get("u") || "").trim().replace(/^@+/, "").toLowerCase();
  const ip = String(request.headers.get("CF-Connecting-IP") || "").trim().toLowerCase();

  let banned = false;
  let notices = [];

  try {
    await D1.prepare(
      "CREATE TABLE IF NOT EXISTS dx_banned_ips (target_id TEXT PRIMARY KEY, banned_at INTEGER)"
    ).run();

    const banKeys = [];
    if (ip) banKeys.push(ip);
    if (accId) banKeys.push(accId);
    if (username) banKeys.push(username);

    if (banKeys.length > 0) {
      const placeholders = banKeys.map(() => "?").join(",");
      const banRes = await D1.prepare(
        `SELECT target_id FROM dx_banned_ips WHERE lower(ltrim(target_id, '@')) IN (${placeholders}) LIMIT 1`
      ).bind(...banKeys).all();
      if (banRes && Array.isArray(banRes.results) && banRes.results.length > 0) {
        banned = true;
      }
    }
  } catch {}

  try {
    await D1.prepare(
      "CREATE TABLE IF NOT EXISTS dx_admin_notices (id TEXT PRIMARY KEY, target_id TEXT, message TEXT, created_at INTEGER)"
    ).run();

    const keys = ["all"];
    if (accId) keys.push(accId);
    if (username) keys.push(username);

    const placeholders = keys.map(() => "?").join(",");
    const nRes = await D1.prepare(
      `SELECT id, target_id, message, created_at FROM dx_admin_notices WHERE lower(ltrim(target_id, '@')) IN (${placeholders}) ORDER BY created_at DESC LIMIT 8`
    ).bind(...keys).all();

    if (nRes && Array.isArray(nRes.results)) {
      notices = nRes.results;
    }
  } catch {}

  return json({ ok: true, banned, notices }, 200);
}
