// DARK_X — Permanent Account Deletion Endpoint
// Deletes a user's account from Supabase (dx_profiles, dx_account_state) and Cloudflare D1 (including backup dx_profiles).

const CORS_HEADERS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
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

export async function onRequestPost(context) {
  const { request, env } = context;

  const SB_URL = String(env.SUPABASE_URL || "https://nkrrombonctizqrcfncw.supabase.co").trim().replace(/\/+$/, "");
  const SB_KEY = String(env.SUPABASE_SERVICE_ROLE_KEY || env.SUPABASE_KEY || "").trim();
  const D1 = env.DB || env.PROFILES_DB || env.CHAT_DB || null;

  let body;
  try {
    body = await request.json();
  } catch {
    return json({ ok: false, error: "Invalid JSON" }, 400);
  }

  const accId = String(body.id || "").trim();
  const username = String(body.username || "").trim().replace(/^@+/, "").toLowerCase();

  if (!accId && !username) {
    return json({ ok: false, error: "Missing account id or username" }, 400);
  }

  const results = {
    profilesDeleted: false,
    stateDeleted: false,
    d1Cleaned: false
  };

  // 1) Delete from Supabase dx_profiles (by id AND fallback by username)
  if (SB_KEY) {
    if (accId) {
      try {
        const r = await fetch(`${SB_URL}/rest/v1/dx_profiles?id=eq.${encodeURIComponent(accId)}`, {
          method: "DELETE",
          headers: { apikey: SB_KEY, Authorization: `Bearer ${SB_KEY}` }
        });
        if (r.ok) results.profilesDeleted = true;
      } catch {}
    }
    if (username) {
      try {
        const r = await fetch(`${SB_URL}/rest/v1/dx_profiles?username=ilike.${encodeURIComponent(username)}`, {
          method: "DELETE",
          headers: { apikey: SB_KEY, Authorization: `Bearer ${SB_KEY}` }
        });
        if (r.ok) results.profilesDeleted = true;
      } catch {}
    }
  }

  // 2) Delete from Supabase dx_account_state
  if (SB_KEY && username) {
    try {
      const r = await fetch(`${SB_URL}/rest/v1/dx_account_state?username_key=eq.${encodeURIComponent(username)}`, {
        method: "DELETE",
        headers: { apikey: SB_KEY, Authorization: `Bearer ${SB_KEY}` }
      });
      results.stateDeleted = r.ok;
    } catch {}
  }

  // 3) Clean ALL Cloudflare D1 tables (backup dx_profiles + notices + ip bans)
  if (D1) {
    try {
      const keys = [];
      if (accId) keys.push(accId.toLowerCase());
      if (username) keys.push(username);
      if (keys.length > 0) {
        const ph = keys.map(() => "?").join(",");
        if (accId && username) {
          try {
            await D1.prepare("DELETE FROM dx_profiles WHERE lower(id) = ? OR lower(username) = ?").bind(accId.toLowerCase(), username).run();
          } catch {}
        } else if (accId) {
          try {
            await D1.prepare("DELETE FROM dx_profiles WHERE lower(id) = ?").bind(accId.toLowerCase()).run();
          } catch {}
        } else if (username) {
          try {
            await D1.prepare("DELETE FROM dx_profiles WHERE lower(username) = ?").bind(username).run();
          } catch {}
        }
        try {
          await D1.prepare(`DELETE FROM dx_admin_notices WHERE lower(target_id) IN (${ph})`).bind(...keys).run();
        } catch {}
        try {
          await D1.prepare(`DELETE FROM dx_banned_ips WHERE lower(target_id) IN (${ph})`).bind(...keys).run();
        } catch {}
      }
      results.d1Cleaned = true;
    } catch {}
  }

  return json({ ok: true, results }, 200);
}
