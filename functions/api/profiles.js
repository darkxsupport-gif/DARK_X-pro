function corsHeaders(request) {
  const origin = request.headers.get("Origin") || "*";
  return {
    "Access-Control-Allow-Origin": origin,
    "Access-Control-Allow-Methods": "GET, POST, PATCH, DELETE, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type, Prefer, apikey, Authorization",
    "Cache-Control": "no-store"
  };
}

function cleanUser(u) {
  return String(u || "").trim().replace(/^@+/, "");
}

function normKey(u) {
  return cleanUser(u).toLowerCase();
}

function toSupaRow(r) {
  return {
    id: r.id,
    username: r.username,
    full_name: r.full_name || "",
    bio: r.bio || "{}",
    avatar_url: r.avatar_url || "",
    verified: !!r.verified,
    followers_count: Number(r.followers_count || 0)
  };
}

function jsonRes(data, status, cors) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { ...cors, "Content-Type": "application/json; charset=utf-8" }
  });
}

export async function onRequest(context) {
  const { request, env } = context;
  const cors = corsHeaders(request);

  if (request.method === "OPTIONS") {
    return new Response(null, { status: 204, headers: cors });
  }

  const db = env.PROFILES_DB;
  if (!db) {
    return jsonRes({ error: "PROFILES_DB binding missing" }, 500, cors);
  }

  const url = new URL(request.url);

  try {
    if (request.method === "GET") {
      const id = String(url.searchParams.get("id") || "").trim();
      const username = cleanUser(url.searchParams.get("username") || "");
      const q = normKey(url.searchParams.get("q") || "");
      const limit = Math.min(Math.max(parseInt(url.searchParams.get("limit") || "20", 10) || 20, 1), 100);

      let res;
      if (id) {
        res = await db.prepare("SELECT * FROM dx_profiles WHERE id = ? LIMIT 1").bind(id).all();
      } else if (username) {
        res = await db.prepare("SELECT * FROM dx_profiles WHERE username_key = ? LIMIT ?").bind(normKey(username), limit).all();
      } else if (q) {
        const like = "%" + q + "%";
        res = await db.prepare(
          "SELECT * FROM dx_profiles WHERE username_key LIKE ? OR LOWER(full_name) LIKE ? ORDER BY verified DESC, followers_count DESC LIMIT ?"
        ).bind(like, like, limit).all();
      } else {
        res = await db.prepare(
          "SELECT * FROM dx_profiles ORDER BY updated_at DESC LIMIT ?"
        ).bind(limit).all();
      }

      const rows = Array.isArray(res?.results) ? res.results.map(toSupaRow) : [];
      return jsonRes(rows, 200, cors);
    }

    if (request.method === "POST") {
      const raw = await request.json();
      const items = Array.isArray(raw) ? raw : [raw];
      const now = Date.now();

      for (const item of items) {
        if (!item || !item.id || !item.username) continue;
        const id = String(item.id).trim();
        const u = cleanUser(item.username);
        const uKey = normKey(u);
        const fullName = String(item.full_name || u);
        const bio = typeof item.bio === "string" ? item.bio : JSON.stringify(item.bio || {});
        const avatar = String(item.avatar_url || "");
        const verified = item.verified ? 1 : 0;
        const followers = Number(item.followers_count || 0) || 0;

        await db.prepare(
          `INSERT INTO dx_profiles (id, username, username_key, full_name, bio, avatar_url, verified, followers_count, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
           ON CONFLICT(id) DO UPDATE SET
             username = excluded.username,
             username_key = excluded.username_key,
             full_name = excluded.full_name,
             bio = excluded.bio,
             avatar_url = CASE WHEN excluded.avatar_url != '' THEN excluded.avatar_url ELSE dx_profiles.avatar_url END,
             verified = excluded.verified,
             followers_count = excluded.followers_count,
             updated_at = excluded.updated_at`
        ).bind(id, u, uKey, fullName, bio, avatar, verified, followers, now).run();
      }

      return jsonRes({ ok: true }, 201, cors);
    }

    if (request.method === "PATCH") {
      const id = String(url.searchParams.get("id") || "").trim();
      const username = normKey(url.searchParams.get("username") || "");
      const body = await request.json();
      if (!id && !username) return jsonRes({ error: "id or username required" }, 400, cors);

      const sets = [];
      const vals = [];
      if (body.username !== undefined) {
        sets.push("username = ?", "username_key = ?");
        vals.push(cleanUser(body.username), normKey(body.username));
      }
      if (body.full_name !== undefined) { sets.push("full_name = ?"); vals.push(String(body.full_name)); }
      if (body.bio !== undefined) { sets.push("bio = ?"); vals.push(typeof body.bio === "string" ? body.bio : JSON.stringify(body.bio || {})); }
      if (body.avatar_url !== undefined) { sets.push("avatar_url = ?"); vals.push(String(body.avatar_url)); }
      if (body.verified !== undefined) { sets.push("verified = ?"); vals.push(body.verified ? 1 : 0); }
      if (body.followers_count !== undefined) { sets.push("followers_count = ?"); vals.push(Number(body.followers_count || 0) || 0); }
      sets.push("updated_at = ?");
      vals.push(Date.now());

      if (id) {
        vals.push(id);
        await db.prepare(`UPDATE dx_profiles SET ${sets.join(", ")} WHERE id = ?`).bind(...vals).run();
      } else {
        vals.push(username);
        await db.prepare(`UPDATE dx_profiles SET ${sets.join(", ")} WHERE username_key = ?`).bind(...vals).run();
      }
      return jsonRes({ ok: true }, 200, cors);
    }

    if (request.method === "DELETE") {
      const id = String(url.searchParams.get("id") || "").trim();
      if (!id) return jsonRes({ error: "id required" }, 400, cors);
      await db.prepare("DELETE FROM dx_profiles WHERE id = ?").bind(id).run();
      return jsonRes({ ok: true }, 200, cors);
    }

    return jsonRes({ error: "Method not allowed" }, 405, cors);
  } catch (err) {
    return jsonRes({ error: String((err && err.message) || err) }, 500, cors);
  }
}
