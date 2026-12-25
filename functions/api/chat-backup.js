// Cloudflare Pages Function: functions/api/chat-backup.js
// DARK_X V14.0 PRO — Separate D1 Chat Backup (env.CHAT_DB)

const CORS_HEADERS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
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

function cleanUser(u) {
  return String(u || "").trim().replace(/^@+/, "").toLowerCase().slice(0, 64);
}

export async function onRequestOptions() {
  return new Response(null, { status: 204, headers: CORS_HEADERS });
}

export async function onRequestPost({ request, env }) {
  const db = env && env.CHAT_DB;
  if (!db) {
    return json({ ok: false, error: "CHAT_DB binding missing" }, 500);
  }

  let body;
  try {
    body = await request.json();
  } catch {
    return json({ ok: false, error: "Invalid JSON body" }, 400);
  }

  try {
    const to = cleanUser(body && body.to_username);
    const from = cleanUser(body && body.from_username);
    if (!to || !from) {
      return json({ ok: false, error: "Missing to_username or from_username" }, 400);
    }

    const id = String(
      (body && body.id) || `m_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`
    ).slice(0, 120);

    const payload = typeof (body && body.payload) === "string"
      ? body.payload
      : JSON.stringify((body && body.payload) || {});
    if (payload.length > 50_000) {
      return json({ ok: false, error: "Payload too large for text backup" }, 413);
    }

    const rawTs = Number(body && body.created_at);
    const createdAt = Number.isFinite(rawTs) && rawTs > 0 ? Math.floor(rawTs) : Date.now();

    await db
      .prepare(
        "INSERT OR IGNORE INTO chat_backup_messages (id, to_username, from_username, payload, created_at) VALUES (?, ?, ?, ?, ?)"
      )
      .bind(id, to, from, payload, createdAt)
      .run();

    return json({ ok: true, id, created_at: createdAt });
  } catch (err) {
    return json({ ok: false, error: String(err && err.message ? err.message : err) }, 500);
  }
}

export async function onRequestGet({ request, env }) {
  const db = env && env.CHAT_DB;
  if (!db) {
    return json({ ok: false, error: "CHAT_DB binding missing" }, 500);
  }

  try {
    const url = new URL(request.url);
    const user = cleanUser(url.searchParams.get("user"));
    const rawSince = Number(url.searchParams.get("since") || 0);
    const since = Number.isFinite(rawSince) && rawSince > 0 ? Math.floor(rawSince) : 0;

    if (!user) {
      return json({ ok: false, error: "Missing user parameter" }, 400);
    }

    const { results } = await db
      .prepare(
        "SELECT id, to_username, from_username, payload, created_at FROM chat_backup_messages WHERE (to_username = ? OR from_username = ?) AND created_at > ? ORDER BY created_at ASC LIMIT 100"
      )
      .bind(user, user, since)
      .all();

    const rows = (results || []).map((r) => {
      let parsed = {};
      try {
        parsed = JSON.parse(r.payload);
      } catch {
        parsed = { text: r.payload };
      }
      return {
        id: r.id,
        to_username: r.to_username,
        from_username: r.from_username,
        payload: parsed,
        created_at: r.created_at,
      };
    });

    return json({ ok: true, messages: rows });
  } catch (err) {
    return json({ ok: false, error: String(err && err.message ? err.message : err) }, 500);
  }
}
