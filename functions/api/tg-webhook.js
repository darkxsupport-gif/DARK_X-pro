export async function onRequestPost(context) {
  const { request, env } = context;

  const TG_TOKEN = env.TG_BOT_TOKEN;
  const SB_URL = (env.SUPABASE_URL || "https://nkrrombonctizqrcfncw.supabase.co").replace(/\/+$/, "");
  const SB_KEY = env.SUPABASE_SERVICE_ROLE_KEY || env.SUPABASE_KEY || "";
  const ADMIN_IDS = String(env.TG_ADMIN_IDS || "")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);

  if (!TG_TOKEN) {
    return json({ ok: false, error: "Missing TG_BOT_TOKEN env var" }, 500);
  }

  let update;
  try {
    update = await request.json();
  } catch {
    return json({ ok: false, error: "Invalid JSON" }, 400);
  }

  const isAllowedAdmin = (userId, chatId) => {
    if (!ADMIN_IDS.length) return true;
    return ADMIN_IDS.includes(String(userId || "")) || ADMIN_IDS.includes(String(chatId || ""));
  };

  const tgCall = async (method, payload) => {
    try {
      const r = await fetch(`https://api.telegram.org/bot${TG_TOKEN}/${method}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload)
      });
      return await r.json();
    } catch {
      return null;
    }
  };

  const sendMsg = (chatId, text, replyMarkup) => {
    const body = {
      chat_id: chatId,
      text,
      parse_mode: "HTML",
      disable_web_page_preview: true
    };
    if (replyMarkup) body.reply_markup = replyMarkup;
    return tgCall("sendMessage", body);
  };

  const sbPatchProfile = async (idOrUser, patch) => {
    if (!SB_KEY) return { ok: false, error: "Missing SUPABASE_SERVICE_ROLE_KEY" };
    const clean = String(idOrUser || "").trim().replace(/^@+/, "");
    const filter = clean.includes("-") || /^[0-9]+$/.test(clean)
      ? `id=eq.${encodeURIComponent(clean)}`
      : `username=ilike.${encodeURIComponent(clean)}`;

    const r = await fetch(`${SB_URL}/rest/v1/dx_profiles?${filter}`, {
      method: "PATCH",
      headers: {
        apikey: SB_KEY,
        Authorization: `Bearer ${SB_KEY}`,
        "Content-Type": "application/json",
        Prefer: "return=representation"
      },
      body: JSON.stringify(patch)
    });
    if (!r.ok) return { ok: false, status: r.status };
    const rows = await r.json().catch(() => []);
    return { ok: true, row: Array.isArray(rows) ? rows[0] || null : null };
  };

  const sbGetProfile = async (idOrUser) => {
    if (!SB_KEY) return null;
    const clean = String(idOrUser || "").trim().replace(/^@+/, "");
    const filter = clean.includes("-") || /^[0-9]+$/.test(clean)
      ? `id=eq.${encodeURIComponent(clean)}`
      : `username=ilike.${encodeURIComponent(clean)}`;
    const r = await fetch(`${SB_URL}/rest/v1/dx_profiles?${filter}&limit=1`, {
      headers: { apikey: SB_KEY, Authorization: `Bearer ${SB_KEY}` }
    });
    if (!r.ok) return null;
    const rows = await r.json().catch(() => []);
    return Array.isArray(rows) ? rows[0] || null : null;
  };

  const esc = (s) =>
    String(s == null ? "" : s)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;");

  const controlKeyboard = (accId) => ({
    inline_keyboard: [
      [
        { text: "توثيق 30 يوم", callback_data: `verify:${accId}` },
        { text: "إلغاء التوثيق", callback_data: `unverify:${accId}` }
      ],
      [
        { text: "حماية الحساب", callback_data: `protect:${accId}` },
        { text: "إلغاء الحماية", callback_data: `unprotect:${accId}` }
      ],
      [
        { text: "إغلاق الحساب", callback_data: `ban:${accId}` },
        { text: "استعادة الحساب", callback_data: `unban:${accId}` }
      ],
      [
        { text: "+1000 متابع", callback_data: `addfol1k:${accId}` },
        { text: "-1000 متابع", callback_data: `subfol1k:${accId}` }
      ]
    ]
  });

  if (update.callback_query) {
    const cb = update.callback_query;
    const chatId = cb.message?.chat?.id;
    const fromId = cb.from?.id;

    if (!isAllowedAdmin(fromId, chatId)) {
      await tgCall("answerCallbackQuery", { callback_query_id: cb.id, text: "غير مصرح", show_alert: true });
      return json({ ok: true });
    }

    const raw = String(cb.data || "");
    const sep = raw.indexOf(":");
    const action = sep > -1 ? raw.slice(0, sep) : raw;
    const targetId = sep > -1 ? raw.slice(sep + 1) : "";

    let answer = "تم التنفيذ";

    if (action === "verify" || action === "unverify") {
      const val = action === "verify";
      const res = await sbPatchProfile(targetId, { verified: val });
      answer = res.ok ? (val ? "تم توثيق الحساب" : "تم إلغاء التوثيق") : "تعذّر تحديث Supabase";
    } else if (action === "ban" || action === "unban") {
      const val = action === "ban";
      const res = await sbPatchProfile(targetId, { banned: val });
      answer = res.ok ? (val ? "تم إغلاق الحساب" : "تم استعادة الحساب") : "تعذّر تحديث Supabase";
    } else if (action === "protect" || action === "unprotect") {
      const val = action === "protect";
      const res = await sbPatchProfile(targetId, { is_protected: val });
      answer = res.ok ? (val ? "تم تفعيل الحماية" : "تم إلغاء الحماية") : "تعذّر تحديث Supabase";
    } else if (action === "addfol1k" || action === "subfol1k") {
      const row = await sbGetProfile(targetId);
      if (row) {
        const cur = Number(row.followers_count || 0);
        const next = Math.max(0, cur + (action === "addfol1k" ? 1000 : -1000));
        const res = await sbPatchProfile(targetId, { followers_count: next });
        answer = res.ok ? `المتابعون الآن: ${next}` : "تعذّر التحديث";
      } else {
        answer = "الحساب غير موجود في السحابة";
      }
    } else {
      answer = `تم استلام الأمر (${action}) على السيرفر`;
    }

    await tgCall("answerCallbackQuery", { callback_query_id: cb.id, text: answer, show_alert: false });
    if (chatId) {
      await sendMsg(chatId, `<b>DARK_X BOT • 24/7</b>\n▸ الحالة: ${esc(answer)}\n▸ المعرّف: <code>${esc(targetId)}</code>`);
    }
    return json({ ok: true });
  }

  const msg = update.message || update.edited_message;
  if (!msg || !msg.text) return json({ ok: true });

  const chatId = msg.chat?.id;
  const fromId = msg.from?.id;
  const text = String(msg.text || "").trim();

  if (!isAllowedAdmin(fromId, chatId)) {
    return json({ ok: true });
  }

  if (text === "/start" || text === "/help" || text === "/status") {
    await sendMsg(
      chatId,
      "<b>DARK_X • وضع السيرفر 24/7</b>\n" +
        "▸ البوت متصل مباشرة بـ Cloudflare ويعمل حتى لو التطبيق مسكّر.\n" +
        "▸ الأوامر المتاحة:\n" +
        "<code>/check @username</code> — فحص حساب وعرض أزرار التحكم\n" +
        "<code>/verify @username</code> — توثيق حساب\n" +
        "<code>/unverify @username</code> — إلغاء التوثيق\n" +
        "<code>/ban @username</code> — إغلاق حساب\n" +
        "<code>/unban @username</code> — استعادة حساب"
    );
    return json({ ok: true });
  }

  const mCheck = text.match(/^\/(check|audit)\s+@?([a-zA-Z0-9._-]+)$/i);
  if (mCheck) {
    const row = await sbGetProfile(mCheck[2]);
    if (!row) {
      await sendMsg(chatId, `<b>لم يُعثر على الحساب:</b> <code>@${esc(mCheck[2])}</code>`);
      return json({ ok: true });
    }
    const target = row.id || row.username;
    await sendMsg(
      chatId,
      `<b>بطاقة حساب — DARK_X</b>\n` +
        `▸ الاسم: ${esc(row.full_name || row.username)}\n` +
        `▸ المعرّف: <code>@${esc(row.username)}</code>\n` +
        `▸ موثّق: ${row.verified ? "نعم" : "لا"}\n` +
        `▸ محظور: ${row.banned ? "نعم" : "لا"}\n` +
        `▸ المتابعون: ${Number(row.followers_count || 0)}`,
      controlKeyboard(target)
    );
    return json({ ok: true });
  }

  const mAct = text.match(/^\/(verify|unverify|ban|unban)\s+@?([a-zA-Z0-9._-]+)$/i);
  if (mAct) {
    const act = mAct[1].toLowerCase();
    const user = mAct[2];
    const patch =
      act === "verify" ? { verified: true } :
      act === "unverify" ? { verified: false } :
      act === "ban" ? { banned: true } : { banned: false };
    const res = await sbPatchProfile(user, patch);
    await sendMsg(
      chatId,
      res.ok
        ? `<b>تم تنفيذ ${esc(act)} بنجاح</b>\n▸ الحساب: <code>@${esc(user)}</code>`
        : `<b>تعذّر تنفيذ الأمر</b> — تأكد من SUPABASE_SERVICE_ROLE_KEY في Cloudflare.`
    );
    return json({ ok: true });
  }

  return json({ ok: true });
}

export async function onRequestGet() {
  return json({ ok: true, service: "DARK_X Telegram Webhook 24/7" });
}

function json(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "Content-Type": "application/json; charset=utf-8" }
  });
}
