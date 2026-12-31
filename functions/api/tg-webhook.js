const OWNER_ID = "8988603165";

export async function onRequestPost(context) {
  const { request, env } = context;

  const TG_TOKEN = String(env.TG_ADMIN_BOT_TOKEN || env.TG_BOT_TOKEN || "").trim();
  const SB_URL = String(env.SUPABASE_URL || "https://nkrrombonctizqrcfncw.supabase.co").trim().replace(/\/+$/, "");
  const SB_KEY = String(env.SUPABASE_SERVICE_ROLE_KEY || env.SUPABASE_KEY || "").trim();
  const ENV_ADMINS = String(env.TG_ADMIN_IDS || "")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
  const D1 = env.DB || env.PROFILES_DB || env.CHAT_DB || null;

  if (!TG_TOKEN) {
    return json({ ok: false, error: "Missing TG_ADMIN_BOT_TOKEN" }, 200);
  }

  let update;
  try {
    update = await request.json();
  } catch {
    return json({ ok: true }, 200);
  }

  const ensureAdminTable = async () => {
    if (!D1) return;
    try {
      await D1.prepare(
        "CREATE TABLE IF NOT EXISTS dx_bot_admins (admin_id TEXT PRIMARY KEY, added_at INTEGER)"
      ).run();
    } catch {}
  };

  const ensureIpTable = async () => {
    if (!D1) return;
    try {
      await D1.prepare(
        "CREATE TABLE IF NOT EXISTS dx_banned_ips (target_id TEXT PRIMARY KEY, banned_at INTEGER)"
      ).run();
    } catch {}
  };

  const ensureNoticesTable = async () => {
    if (!D1) return;
    try {
      await D1.prepare(
        "CREATE TABLE IF NOT EXISTS dx_admin_notices (id TEXT PRIMARY KEY, target_id TEXT, message TEXT, created_at INTEGER)"
      ).run();
    } catch {}
  };

  const saveNotice = async (targetId, message) => {
    if (!D1) return { ok: false, msg: "ربط قاعدة D1 (DB) غير متوفر حالياً في Cloudflare" };
    const cleanTarget = String(targetId || "all").trim().replace(/^@+/, "");
    const cleanMsg = String(message || "").trim();
    if (!cleanMsg) return { ok: false, msg: "نص الرسالة فارغ" };
    await ensureNoticesTable();
    const id = `n_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
    try {
      await D1.prepare(
        "INSERT INTO dx_admin_notices (id, target_id, message, created_at) VALUES (?, ?, ?, ?)"
      ).bind(id, cleanTarget === "all" ? "all" : cleanTarget.toLowerCase(), cleanMsg.slice(0, 800), Date.now()).run();
      return {
        ok: true,
        msg: cleanTarget === "all"
          ? "تم إرسال الرسالة الجماعية وحفظها بنجاح"
          : `تم إرسال الرسالة إلى ${cleanTarget} بنجاح`
      };
    } catch {
      return { ok: false, msg: "تعذّر حفظ الرسالة في القاعدة" };
    }
  };

  const loadAdmins = async () => {
    const set = new Set([OWNER_ID, ...ENV_ADMINS]);
    if (D1) {
      await ensureAdminTable();
      try {
        const res = await D1.prepare("SELECT admin_id FROM dx_bot_admins").all();
        const rows = (res && res.results) || [];
        rows.forEach((r) => {
          if (r && r.admin_id) set.add(String(r.admin_id).trim());
        });
      } catch {}
    }
    return [...set];
  };

  const addAdmin = async (id) => {
    const clean = String(id || "").trim();
    if (!/^[0-9]{5,15}$/.test(clean)) return { ok: false, msg: "المعرّف يجب أن يكون أرقام فقط" };
    if (clean === OWNER_ID) return { ok: false, msg: "هذا معرّف المالك نفسه" };
    if (!D1) return { ok: false, msg: "أضف المعرّف في متغير TG_ADMIN_IDS بـ Cloudflare" };
    await ensureAdminTable();
    try {
      await D1.prepare(
        "INSERT OR REPLACE INTO dx_bot_admins (admin_id, added_at) VALUES (?, ?)"
      ).bind(clean, Date.now()).run();
      return { ok: true, msg: `تمت إضافة الأدمن ${clean} بنجاح` };
    } catch {
      return { ok: false, msg: "تعذّر حفظ الأدمن في القاعدة" };
    }
  };

  const removeAdmin = async (id) => {
    const clean = String(id || "").trim();
    if (clean === OWNER_ID) return { ok: false, msg: "لا يمكن إزالة المالك الأساسي" };
    if (!D1) return { ok: false, msg: "أزل المعرّف من متغير TG_ADMIN_IDS بـ Cloudflare" };
    await ensureAdminTable();
    try {
      await D1.prepare("DELETE FROM dx_bot_admins WHERE admin_id = ?").bind(clean).run();
      return { ok: true, msg: `تمت إزالة الأدمن ${clean} بنجاح` };
    } catch {
      return { ok: false, msg: "تعذّر حذف الأدمن" };
    }
  };

  const isOwner = (userId, chatId) =>
    String(userId || "") === OWNER_ID || String(chatId || "") === OWNER_ID;

  const isAdmin = async (userId, chatId) => {
    if (isOwner(userId, chatId)) return true;
    const list = await loadAdmins();
    return list.includes(String(userId || "")) || list.includes(String(chatId || ""));
  };

  const tgCall = async (method, payload) => {
    try {
      const r = await fetch(`https://api.telegram.org/bot${TG_TOKEN}/${method}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload)
      });
      return await r.json().catch(() => null);
    } catch {
      return null;
    }
  };

  const sendMsg = (chatId, text, replyMarkup) => {
    if (!chatId) return Promise.resolve(null);
    const body = {
      chat_id: chatId,
      text,
      parse_mode: "HTML",
      disable_web_page_preview: true
    };
    if (replyMarkup) body.reply_markup = replyMarkup;
    return tgCall("sendMessage", body);
  };

  const looksLikeId = (raw) => {
    const s = String(raw || "").trim();
    if (!s) return false;
    if (/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(s)) return true;
    if (/^[0-9]{6,}$/.test(s)) return true;
    if (/^(acc|usr|user)_/i.test(s)) return true;
    if (/^u[a-z0-9]{8,}$/i.test(s)) return true;
    return false;
  };

  const buildFilter = (idOrUser, forceUsername) => {
    const clean = String(idOrUser || "").trim().replace(/^@+/, "");
    if (!forceUsername && looksLikeId(clean)) {
      return `id=eq.${encodeURIComponent(clean)}`;
    }
    return `username=ilike.${encodeURIComponent(clean)}`;
  };

  const parseMeta = (rawBio) => {
    const s = String(rawBio || "").trim();
    if (s.startsWith("{")) {
      try {
        const obj = JSON.parse(s);
        if (obj && typeof obj === "object") return obj;
      } catch {}
    }
    return s ? { bioText: s } : {};
  };

  const sbGetProfile = async (idOrUser) => {
    if (!SB_KEY) return null;
    const clean = String(idOrUser || "").trim().replace(/^@+/, "");
    if (!clean) return null;
    const tryQuery = async (filter) => {
      const r = await fetch(`${SB_URL}/rest/v1/dx_profiles?${filter}&limit=1`, {
        headers: { apikey: SB_KEY, Authorization: `Bearer ${SB_KEY}` }
      });
      if (!r.ok) return null;
      const rows = await r.json().catch(() => []);
      return Array.isArray(rows) ? rows[0] || null : null;
    };
    const first = await tryQuery(buildFilter(clean, false));
    if (first) return first;
    return await tryQuery(looksLikeId(clean) ? buildFilter(clean, true) : `id=eq.${encodeURIComponent(clean)}`);
  };

  const sbPatchProfile = async (idOrUser, columnPatch, metaPatch) => {
    if (!SB_KEY) return { ok: false, error: "مفتاح SUPABASE_SERVICE_ROLE_KEY غير مضبوط" };
    const clean = String(idOrUser || "").trim().replace(/^@+/, "");
    if (!clean) return { ok: false, error: "المعرّف فارغ" };

    let finalPatch = { ...(columnPatch || {}) };
    let targetRow = null;

    if (metaPatch && Object.keys(metaPatch).length > 0) {
      targetRow = await sbGetProfile(clean);
      if (!targetRow) {
        return { ok: false, notFound: true, error: "لم يُعثر على الحساب في السحابة" };
      }
      const nextMeta = { ...parseMeta(targetRow.bio), ...metaPatch };
      finalPatch.bio = JSON.stringify(nextMeta);
    }

    const tryPatch = async (filter) => {
      const r = await fetch(`${SB_URL}/rest/v1/dx_profiles?${filter}`, {
        method: "PATCH",
        headers: {
          apikey: SB_KEY,
          Authorization: `Bearer ${SB_KEY}`,
          "Content-Type": "application/json",
          Prefer: "return=representation"
        },
        body: JSON.stringify(finalPatch)
      });
      const data = await r.json().catch(() => null);
      if (!r.ok) {
        const msg = (data && (data.message || data.hint || data.error)) || `HTTP ${r.status}`;
        return { ok: false, status: r.status, error: String(msg).slice(0, 140) };
      }
      if (Array.isArray(data) && data.length > 0) {
        return { ok: true, row: data[0] };
      }
      return { ok: false, notFound: true, error: "لم يُعثر على الحساب في السحابة" };
    };

    if (targetRow && targetRow.id) {
      const primaryRes = await tryPatch(`id=eq.${encodeURIComponent(targetRow.id)}`);
      // مزامنة أي صف مكرر يحمل نفس اليوزر عند الحظر/الإغلاق/الاستعادة لمنع التضارب بين الموقع والتطبيق
      if (primaryRes.ok && targetRow.username && (Object.prototype.hasOwnProperty.call(finalPatch, "banned") || Object.prototype.hasOwnProperty.call(finalPatch, "verified"))) {
        const uClean = String(targetRow.username).trim().replace(/^@+/, "");
        if (uClean) {
          try {
            await tryPatch(`username=ilike.${encodeURIComponent(uClean)}`);
          } catch {}
        }
      }
      return primaryRes;
    }

    const first = await tryPatch(buildFilter(clean, false));
    if (first.ok) return first;
    if (first.notFound) {
      return await tryPatch(looksLikeId(clean) ? buildFilter(clean, true) : `id=eq.${encodeURIComponent(clean)}`);
    }
    return first;
  };

  const hashStr = (str) => {
    const inp = String(str || "");
    let a = 0xdeadbeef ^ inp.length, b = 0x41c6ce57 ^ inp.length;
    for (let i = 0; i < inp.length; i++) {
      const c = inp.charCodeAt(i);
      a = Math.imul(a ^ c, 2654435761);
      b = Math.imul(b ^ c, 1597334677);
    }
    a = Math.imul(a ^ (a >>> 16), 2246822507) ^ Math.imul(b ^ (b >>> 13), 3266489909);
    b = Math.imul(b ^ (b >>> 16), 2246822507) ^ Math.imul(a ^ (a >>> 13), 3266489909);
    return (4294967296 * (2097151 & b) + (a >>> 0)).toString(16);
  };

  const esc = (s) =>
    String(s == null ? "" : s)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;");

  const formatCard = (row) => {
    const meta = parseMeta(row.bio);
    const flags = [];
    if (row.banned || meta.banned) {
      flags.push(meta.banState === "perm_removed" ? "مزال نهائياً" : "مغلق/محظور");
    }
    if (row.verified) flags.push("موثّق");
    if (row.is_protected || meta.isProtected) flags.push("محمي");
    if (row.is_fake || meta.isFake) flags.push("مزيف");
    if (row.is_impersonation || meta.impersonating) flags.push("انتحال");
    if (Number(row.restricted_until || meta.restrictedUntil || 0) > Date.now()) flags.push("مقيّد");
    const statusText = flags.length ? flags.join(" • ") : "عضو";
    return (
      `<b>بطاقة حساب — DARK_X</b>\n` +
      `▸ الاسم: ${esc(row.full_name || row.username)}\n` +
      `▸ المعرّف: <code>@${esc(row.username)}</code>\n` +
      `▸ الحالة: ${esc(statusText)}\n` +
      `▸ المتابعون: ${Number(row.followers_count || 0)}`
    );
  };

  const controlKeyboard = (accId, viewerIsOwner) => {
    const rows = [
      [{ text: "مراجعة الحساب", callback_data: `autoaudit:${accId}` }],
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
        { text: "رفض وإزالة نهائية", callback_data: `permban:${accId}` }
      ],
      [
        { text: "تقييد 24 ساعة", callback_data: `restrict:${accId}` },
        { text: "إلغاء التقييد", callback_data: `unrestrict:${accId}` }
      ],
      [
        { text: "وسم انتحال", callback_data: `impersonate:${accId}` },
        { text: "إلغاء الانتحال", callback_data: `unimpersonate:${accId}` }
      ],
      [
        { text: "وسم مزيف", callback_data: `markfake:${accId}` },
        { text: "إلغاء مزيف", callback_data: `unmarkfake:${accId}` }
      ],
      [
        { text: "+1000 متابع", callback_data: `addfol1k:${accId}` },
        { text: "-1000 متابع", callback_data: `subfol1k:${accId}` }
      ],
      [
        { text: "حظر IP", callback_data: `banip:${accId}` },
        { text: "إلغاء حظر IP", callback_data: `unbanip:${accId}` }
      ],
      [
        { text: "إرسال رسالة للمستخدم", callback_data: `msguser:${accId}` },
        { text: "إرسال رسالة للكل", callback_data: "msgall:all" }
      ]
    ];
    if (viewerIsOwner) {
      rows.push([
        { text: "إضافة أدمن", callback_data: "addadmin_help:all" },
        { text: "إزالة أدمن", callback_data: "remadmin_help:all" }
      ]);
      rows.push([
        { text: "قائمة الأدمن", callback_data: "listadmins:all" }
      ]);
    }
    return { inline_keyboard: rows };
  };

  /* 1) ضغطات الأزرار — محصورة بالمالك (8988603165) والأدمن المضافين فقط */
  if (update.callback_query) {
    const cb = update.callback_query;
    const chatId = cb.message && cb.message.chat ? cb.message.chat.id : null;
    const fromId = cb.from ? cb.from.id : null;

    if (!(await isAdmin(fromId, chatId))) {
      await tgCall("answerCallbackQuery", {
        callback_query_id: cb.id,
        text: "غير مصرح — هذا البوت محصور بالمالك والأدمن فقط",
        show_alert: true
      });
      return json({ ok: true });
    }

    const raw = String(cb.data || "");
    const sep = raw.indexOf(":");
    const action = sep > -1 ? raw.slice(0, sep) : raw;
    let targetId = sep > -1 ? raw.slice(sep + 1) : "";
    const viewerIsOwner = isOwner(fromId, chatId);

    // إذا كان الزر قادم من بلاغ/شكوى بمعرّف محلي مختلف، نطابق الحساب المبلَّغ عنه تلقائياً عبر @username
    const NON_PROFILE_ACTIONS = new Set(["listadmins", "addadmin_help", "remadmin_help", "addadmin", "remadmin", "msgall"]);
    if (targetId && !NON_PROFILE_ACTIONS.has(action)) {
      const checkById = await sbGetProfile(targetId);
      if (!checkById) {
        const msgTxt = String((cb.message && (cb.message.text || cb.message.caption)) || "");
        const candidates = [];
        // أولوية قصوى لليوزر بعد كلمة "المبلَّغ عنه" حتى لا يختار المبلِّغ بالخطأ
        const repMatch = msgTxt.match(/المبل[َّّ]?غ\s*عنه\s*:?[\s\S]{0,80}?@([a-zA-Z0-9._-]{2,40})/);
        if (repMatch && repMatch[1]) candidates.push(repMatch[1]);
        const userField = msgTxt.match(/المستخدم\s*:?[\s\S]{0,40}?@([a-zA-Z0-9._-]{2,40})/);
        if (userField && userField[1]) candidates.push(userField[1]);
        const allMatches = msgTxt.match(/@([a-zA-Z0-9._-]{2,40})/g) || [];
        // إذا كان البلاغ يحتوي اسمين، نتخطى أول اسم (المبلِّغ)
        const startIdx = msgTxt.includes("المبل") && allMatches.length >= 2 ? 1 : 0;
        for (let i = startIdx; i < allMatches.length; i++) {
          const cand = allMatches[i].replace(/^@+/, "");
          if (cand && !candidates.includes(cand)) candidates.push(cand);
        }
        for (const cand of candidates) {
          const hit = await sbGetProfile(cand);
          if (hit && hit.id) {
            targetId = hit.id;
            break;
          }
        }
      }
    }

    let answer = "تم التنفيذ";

    if (action === "listadmins") {
      if (!viewerIsOwner) {
        answer = "محصور بالمالك فقط";
      } else {
        const list = await loadAdmins();
        const lines = list.map((id, i) => `${i + 1}. <code>${esc(id)}</code>${id === OWNER_ID ? " (المالك)" : ""}`).join("\n");
        await sendMsg(
          chatId,
          `<b>قائمة الأدمن المصرح لهم</b>\n${lines}\n\n` +
            `▸ لإضافة أدمن: <code>/addadmin ID</code>\n` +
            `▸ لإزالة أدمن: <code>/remadmin ID</code>`
        );
        answer = `العدد: ${list.length}`;
      }
    } else if (action === "addadmin_help" || action === "remadmin_help") {
      answer = action === "addadmin_help" ? "اكتب /addadmin متبوعاً بالمعرّف الرقمي" : "اكتب /remadmin متبوعاً بالمعرّف الرقمي";
    } else if (action === "autoaudit") {
      const row = await sbGetProfile(targetId);
      if (row) {
        await sendMsg(chatId, formatCard(row), controlKeyboard(row.id || targetId, viewerIsOwner));
        answer = "تم عرض تقرير الحساب";
      } else {
        answer = "الحساب غير موجود في السحابة";
      }
    } else if (action === "verify" || action === "unverify") {
      const val = action === "verify";
      const res = await sbPatchProfile(targetId, { verified: val }, null);
      answer = res.ok ? (val ? "تم توثيق الحساب" : "تم إلغاء التوثيق") : `فشل: ${res.error}`;
    } else if (action === "ban") {
      const res = await sbPatchProfile(targetId, { banned: true }, { banned: true, banState: "closed", appealEndsAt: 0 });
      answer = res.ok ? "تم إغلاق الحساب" : `فشل: ${res.error}`;
    } else if (action === "permban") {
      const res = await sbPatchProfile(targetId, { banned: true }, { banned: true, banState: "perm_removed", appealEndsAt: 0 });
      answer = res.ok ? "تمت الإزالة النهائية للحساب" : `فشل: ${res.error}`;
    } else if (action === "unban") {
      const res = await sbPatchProfile(targetId, { banned: false }, { banned: false, banState: "restored_notice", appealEndsAt: 0 });
      answer = res.ok ? "تم استعادة الحساب" : `فشل: ${res.error}`;
    } else if (action === "protect" || action === "unprotect") {
      const val = action === "protect";
      const res = await sbPatchProfile(targetId, { is_protected: val }, { isProtected: val });
      answer = res.ok ? (val ? "تم تفعيل الحماية" : "تم إلغاء الحماية") : `فشل: ${res.error}`;
    } else if (action === "restrict" || action === "unrestrict") {
      const until = action === "restrict" ? Date.now() + 24 * 3600 * 1000 : 0;
      const res = await sbPatchProfile(targetId, { restricted_until: until }, { restrictedUntil: until });
      answer = res.ok ? (until ? "تم تقييد الحساب 24 ساعة" : "تم فك التقييد") : `فشل: ${res.error}`;
    } else if (action === "impersonate" || action === "unimpersonate") {
      const val = action === "impersonate";
      const res = await sbPatchProfile(targetId, { is_impersonation: val }, { impersonating: val });
      answer = res.ok ? (val ? "تم وسم الحساب كـ انتحال" : "تم إلغاء وسم الانتحال") : `فشل: ${res.error}`;
    } else if (action === "markfake" || action === "unmarkfake") {
      const val = action === "markfake";
      const res = await sbPatchProfile(targetId, { is_fake: val }, { isFake: val });
      answer = res.ok ? (val ? "تم وسم الحساب كمزيف" : "تم إلغاء وسم المزيف") : `فشل: ${res.error}`;
    } else if (action === "addfol1k" || action === "subfol1k") {
      const row = await sbGetProfile(targetId);
      if (row) {
        const cur = Number(row.followers_count || 0);
        const next = Math.max(0, cur + (action === "addfol1k" ? 1000 : -1000));
        const res = await sbPatchProfile(row.id || targetId, { followers_count: next }, null);
        answer = res.ok ? `المتابعون الآن: ${next}` : `فشل: ${res.error}`;
      } else {
        answer = "الحساب غير موجود في السحابة";
      }
    } else if (action === "banip" || action === "unbanip") {
      if (D1) {
        await ensureIpTable();
        try {
          const keys = new Set();
          const rawKey = String(targetId || "").trim().replace(/^@+/, "").toLowerCase();
          if (rawKey) keys.add(rawKey);
          const pRow = await sbGetProfile(targetId);
          if (pRow) {
            if (pRow.id) keys.add(String(pRow.id).trim().toLowerCase());
            if (pRow.username) keys.add(String(pRow.username).trim().replace(/^@+/, "").toLowerCase());
          }
          const keyList = [...keys].filter(Boolean);
          if (action === "banip") {
            for (const k of keyList) {
              await D1.prepare("INSERT OR REPLACE INTO dx_banned_ips (target_id, banned_at) VALUES (?, ?)")
                .bind(k, Date.now()).run();
            }
            answer = `تم تفعيل حظر الجهاز/الحساب بنجاح (${keyList.join(", ")})`;
          } else {
            for (const k of keyList) {
              await D1.prepare("DELETE FROM dx_banned_ips WHERE lower(ltrim(target_id, '@')) = ?")
                .bind(k).run();
            }
            answer = "تم إلغاء الحظر من القاعدة بنجاح";
          }
        } catch {
          answer = "تعذّر تحديث سجل حظر IP";
        }
      } else {
        answer = "حظر IP يتطلب ربط قاعدة D1 (DB) في Cloudflare";
      }
    } else if (action === "msguser" || action === "msgall") {
      if (action === "msguser") {
        const pRow = await sbGetProfile(targetId);
        const handle = pRow && pRow.username ? `@${String(pRow.username).replace(/^@+/, "")}` : targetId;
        answer = `اكتب: /msg ${handle} نص الرسالة`;
      } else {
        answer = "اكتب: /broadcast نص الرسالة للكل";
      }
    } else if (
      ["allowlog", "denylog", "allowreg", "denyreg", "allowemlog", "denyemlog", "allowreset", "denyreset"].includes(action)
    ) {
      answer = "هذا الطلب محلي داخل التطبيق ويحتاج مزامنة سحابية لتنفيذه عن بُعد";
    } else {
      answer = `تم استلام الأمر (${action})`;
    }

    await tgCall("answerCallbackQuery", { callback_query_id: cb.id, text: answer.slice(0, 180), show_alert: false });
    if (chatId && action !== "listadmins") {
      await sendMsg(chatId, `<b>DARK_X BOT • 24/7</b>\n▸ النتيجة: ${esc(answer)}\n▸ المعرّف: <code>${esc(targetId)}</code>`);
    }
    return json({ ok: true });
  }

  /* 2) الأوامر النصية — محصورة بالمالك والأدمن فقط */
  const msg = update.message || update.edited_message;
  if (!msg || !msg.text) return json({ ok: true });

  const chatId = msg.chat ? msg.chat.id : null;
  const fromId = msg.from ? msg.from.id : null;
  const text = String(msg.text || "").trim();

  if (!(await isAdmin(fromId, chatId))) {
    return json({ ok: true });
  }

  const viewerIsOwner = isOwner(fromId, chatId);

  if (text === "/id") {
    await sendMsg(chatId, `<b>معرّفك الرقمي:</b> <code>${esc(fromId || chatId)}</code>`);
    return json({ ok: true });
  }

  if (text === "/admins") {
    if (!viewerIsOwner) {
      await sendMsg(chatId, "<b>هذه الصلاحية محصورة بالمالك فقط.</b>");
      return json({ ok: true });
    }
    const list = await loadAdmins();
    const lines = list.map((id, i) => `${i + 1}. <code>${esc(id)}</code>${id === OWNER_ID ? " (المالك)" : ""}`).join("\n");
    await sendMsg(chatId, `<b>قائمة الأدمن</b>\n${lines}`);
    return json({ ok: true });
  }

  const mAdd = text.match(/^\/addadmin\s+(\d+)$/i);
  if (mAdd) {
    if (!viewerIsOwner) {
      await sendMsg(chatId, "<b>إضافة الأدمن محصورة بالمالك فقط.</b>");
      return json({ ok: true });
    }
    const res = await addAdmin(mAdd[1]);
    await sendMsg(chatId, `<b>${esc(res.msg)}</b>`);
    return json({ ok: true });
  }

  const mRem = text.match(/^\/remadmin\s+(\d+)$/i);
  if (mRem) {
    if (!viewerIsOwner) {
      await sendMsg(chatId, "<b>إزالة الأدمن محصورة بالمالك فقط.</b>");
      return json({ ok: true });
    }
    const res = await removeAdmin(mRem[1]);
    await sendMsg(chatId, `<b>${esc(res.msg)}</b>`);
    return json({ ok: true });
  }

  const mMsg = text.match(/^\/msg\s+@?(\S+)\s+([\s\S]+)$/i);
  if (mMsg) {
    let noticeTarget = mMsg[1];
    const pRow = await sbGetProfile(mMsg[1]);
    if (pRow && pRow.username) {
      noticeTarget = String(pRow.username).trim().replace(/^@+/, "").toLowerCase();
    }
    const res = await saveNotice(noticeTarget, mMsg[2]);
    await sendMsg(chatId, `<b>${esc(res.msg)}</b>`);
    return json({ ok: true });
  }

  // الرد المباشر (Reply) من الأدمن على تذكرة دعم أو بلاغ يوصل الرسالة للمستخدم فوراً
  if (!text.startsWith("/") && msg.reply_to_message) {
    const rMsg = msg.reply_to_message;
    const rTxt = String(rMsg.text || rMsg.caption || "");
    if (rTxt) {
      let replyUser = "";
      const mSup = rTxt.match(/المستخدم\s*:?[\s\S]{0,40}?@([a-zA-Z0-9._-]{2,40})/);
      const mRep = rTxt.match(/المبل[َّّ]?غ\s*عنه\s*:?[\s\S]{0,80}?@([a-zA-Z0-9._-]{2,40})/);
      if (mSup && mSup[1]) replyUser = mSup[1];
      else if (mRep && mRep[1]) replyUser = mRep[1];
      else {
        const allM = rTxt.match(/@([a-zA-Z0-9._-]{2,40})/g) || [];
        if (allM.length > 0) replyUser = allM[0].replace(/^@+/, "");
      }
      if (replyUser) {
        const pRow = await sbGetProfile(replyUser);
        const finalTarget = pRow && pRow.username
          ? String(pRow.username).trim().replace(/^@+/, "").toLowerCase()
          : replyUser.toLowerCase();
        const res = await saveNotice(finalTarget, text);
        await sendMsg(chatId, `<b>${esc(res.msg)}</b>\n▸ المستلم: <code>@${esc(finalTarget)}</code>`);
        return json({ ok: true });
      }
    }
  }

  const mBc = text.match(/^\/broadcast\s+([\s\S]+)$/i);
  if (mBc) {
    const res = await saveNotice("all", mBc[1]);
    await sendMsg(chatId, `<b>${esc(res.msg)}</b>`);
    return json({ ok: true });
  }

  if (text === "/start" || text === "/help" || text === "/status") {
    await sendMsg(
      chatId,
      "<b>DARK_X • وضع السيرفر 24/7</b>\n" +
        `▸ المالك الدائم: <code>${OWNER_ID}</code>\n` +
        "▸ Supabase: " + (SB_KEY ? "جاهز" : "غير مضبوط") + "\n" +
        "▸ قاعدة D1 (أدمن/حظر/رسائل): " + (D1 ? "جاهز" : "غير مربوط") + "\n\n" +
        "<b>الأوامر:</b>\n" +
        "<code>/check @username</code> — فحص حساب وعرض الأزرار\n" +
        "<code>/verify @username</code> — توثيق\n" +
        "<code>/unverify @username</code> — إلغاء التوثيق\n" +
        "<code>/ban @username</code> — إغلاق\n" +
        "<code>/unban @username</code> — استعادة\n" +
        "<code>/msg @username النص</code> — رسالة لمستخدم\n" +
        "<code>/broadcast النص</code> — رسالة للكل\n" +
        (viewerIsOwner
          ? "<code>/addadmin ID</code> — إضافة أدمن\n<code>/remadmin ID</code> — إزالة أدمن\n<code>/admins</code> — عرض الأدمن"
          : "")
    );
    return json({ ok: true });
  }

  const mSetPass = text.match(/^\/setpass\s+@?(\S+)\s+([\s\S]+)$/i);
  if (mSetPass) {
    if (!viewerIsOwner) {
      await sendMsg(chatId, "<b>تغيير كلمة السر محصور بالمالك فقط (غير متاح للأدمن).</b>");
      return json({ ok: true });
    }
    const targetUser = String(mSetPass[1] || "").trim().replace(/^@+/, "");
    const newPass = String(mSetPass[2] || "").trim();
    if (newPass.length < 4) {
      await sendMsg(chatId, "<b>كلمة السر قصيرة جداً (4 أحرف على الأقل).</b>");
      return json({ ok: true });
    }
    const row = await sbGetProfile(targetUser);
    if (!row) {
      await sendMsg(chatId, `<b>لم يُعثر على الحساب:</b> <code>@${esc(targetUser)}</code>`);
      return json({ ok: true });
    }
    const uKey = String(row.username || targetUser).trim().replace(/^@+/, "").toLowerCase();
    const newHash = hashStr(uKey + "::" + newPass);
    const curMeta = parseMeta(row.bio);
    const curAuth = (curMeta.dxAuth && typeof curMeta.dxAuth === "object") ? curMeta.dxAuth : {};
    const nextAuth = { ...curAuth, passHash: newHash, updatedAt: Date.now() };
    const res = await sbPatchProfile(row.id || targetUser, {}, { dxAuth: nextAuth });
    await sendMsg(
      chatId,
      res.ok
        ? `<b>تم تحديث كلمة السر بنجاح</b>\n▸ الحساب: <code>@${esc(row.username || targetUser)}</code>\n▸ يمكنك الآن تسجيل الدخول فوراً.`
        : `<b>فشل تحديث كلمة السر</b>\n▸ السبب: ${esc(res.error)}`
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
    await sendMsg(chatId, formatCard(row), controlKeyboard(row.id || row.username, viewerIsOwner));
    return json({ ok: true });
  }

  const mAct = text.match(/^\/(verify|unverify|ban|unban|permban)\s+@?([a-zA-Z0-9._-]+)$/i);
  if (mAct) {
    const act = mAct[1].toLowerCase();
    const user = mAct[2];
    const colPatch =
      act === "verify" ? { verified: true } :
      act === "unverify" ? { verified: false } :
      (act === "ban" || act === "permban") ? { banned: true } : { banned: false };
    const metaPatch =
      act === "ban" ? { banned: true, banState: "closed", appealEndsAt: 0 } :
      act === "permban" ? { banned: true, banState: "perm_removed", appealEndsAt: 0 } :
      act === "unban" ? { banned: false, banState: "restored_notice", appealEndsAt: 0 } : null;
    const res = await sbPatchProfile(user, colPatch, metaPatch);
    await sendMsg(
      chatId,
      res.ok
        ? `<b>تم تنفيذ ${esc(act)} بنجاح</b>\n▸ الحساب: <code>@${esc(user)}</code>`
        : `<b>فشل تنفيذ ${esc(act)}</b>\n▸ السبب: ${esc(res.error)}`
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
