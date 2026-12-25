// Cloudflare Pages Function: functions/api/turn.js
// DARK_X V14.0 PRO — ExpressTURN (1,000 GB) + Metered SSL/443 Backup + Optional Cloudflare TURN

const CORS_HEADERS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type",
};

const FALLBACK_ICE_SERVERS = [
  // 1) Free STUN servers (0 MB TURN usage for normal direct calls)
  { urls: "stun:stun.l.google.com:19302" },
  { urls: "stun:stun1.l.google.com:19302" },
  { urls: "stun:stun.cloudflare.com:3478" },
  { urls: "stun:free.expressturn.com:3478" },
  { urls: "stun:stun.relay.metered.ca:80" },

  // 2) Primary TURN: ExpressTURN (1,000 GB/month free, port 3478)
  {
    urls: [
      "turn:free.expressturn.com:3478?transport=udp",
      "turn:free.expressturn.com:3478?transport=tcp",
    ],
    username: "000000002113052868",
    credential: "3N+1yJF67TG98MNxKxjnqmdU8OI=",
  },

  // 3) Automatic Backup TURN: Metered (ports 80/443 + TURNS/SSL for blocked networks)
  {
    urls: [
      "turn:global.relay.metered.ca:80",
      "turn:global.relay.metered.ca:80?transport=tcp",
      "turn:global.relay.metered.ca:443",
      "turns:global.relay.metered.ca:443?transport=tcp",
    ],
    username: "a100abd623171855d01a46a3",
    credential: "rfCkvzEho/RBBuS6",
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
    return json({ iceServers: FALLBACK_ICE_SERVERS, source: "expressturn+metered" });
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
      return json({ iceServers: FALLBACK_ICE_SERVERS, source: "expressturn+metered" });
    }

    const data = await res.json();
    const cfServers = Array.isArray(data && data.iceServers)
      ? data.iceServers
      : data && data.iceServers
      ? [data.iceServers]
      : [];

    if (!cfServers.length) {
      return json({ iceServers: FALLBACK_ICE_SERVERS, source: "expressturn+metered" });
    }

    return json({
      iceServers: [...FALLBACK_ICE_SERVERS, ...cfServers],
      source: "expressturn+metered+cloudflare",
    });
  } catch {
    return json({ iceServers: FALLBACK_ICE_SERVERS, source: "expressturn+metered" });
  }
}
