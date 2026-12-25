// Cloudflare Pages Function: functions/api/turn.js
// DARK_X V14.0 PRO — Cloudflare Realtime TURN + Safe Free Fallback

const CORS_HEADERS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type",
};

const FALLBACK_ICE_SERVERS = [
  { urls: "stun:stun.l.google.com:19302" },
  { urls: "stun:stun1.l.google.com:19302" },
  { urls: "stun:stun.cloudflare.com:3478" },
  { urls: "stun:free.expressturn.com:3478" },
  {
    urls: [
      "turn:free.expressturn.com:3478?transport=udp",
      "turn:free.expressturn.com:3478?transport=tcp",
    ],
    username: "000000002113052868",
    credential: "3N+1yJF67TG98MNxKxjnqmdU8OI=",
  },
];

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

export async function onRequestGet({ env }) {
  const keyId = env && env.TURN_KEY_ID ? String(env.TURN_KEY_ID).trim() : "";
  const apiToken = env && env.TURN_KEY_API_TOKEN ? String(env.TURN_KEY_API_TOKEN).trim() : "";

  if (!keyId || !apiToken) {
    return json({ iceServers: FALLBACK_ICE_SERVERS, source: "fallback" });
  }

  try {
    const endpoint = `https://rtc.live.cloudflare.com/v1/turn/keys/${encodeURIComponent(keyId)}/credentials/generate-ice-servers`;
    const res = await fetch(endpoint, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiToken}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ ttl: 86400 }),
    });

    if (!res.ok) {
      return json({ iceServers: FALLBACK_ICE_SERVERS, source: "fallback" });
    }

    const data = await res.json();
    const cfServers = Array.isArray(data && data.iceServers)
      ? data.iceServers
      : data && data.iceServers
      ? [data.iceServers]
      : [];

    if (!cfServers.length) {
      return json({ iceServers: FALLBACK_ICE_SERVERS, source: "fallback" });
    }

    return json({
      iceServers: [...cfServers, ...FALLBACK_ICE_SERVERS],
      source: "cloudflare",
    });
  } catch {
    return json({ iceServers: FALLBACK_ICE_SERVERS, source: "fallback" });
  }
}
