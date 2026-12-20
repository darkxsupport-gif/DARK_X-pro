<script id="darkx-tempmail-maildrop-only">
(() => {
  if (window.__DX_MAILDROP_ONLY_V1__) return;
  window.__DX_MAILDROP_ONLY_V1__ = true;

  const MAILDROP_API = "https://api.maildrop.cc/graphql";
  const I18N = {
    ar: {
      creating: "جاري إنشاء بريد Maildrop...",
      ready: "جاهز — فحص تلقائي كل 4 ثوانٍ",
      err: "تعذّر الاتصال بـ Maildrop: ",
      empty: "لا توجد رسائل حالياً",
      openWeb: "فتح صندوق Maildrop الرسمي",
      opened: "تم فتح صندوق البريد الرسمي",
      noSubject: "(بدون عنوان)"
    },
    en: {
      creating: "Creating Maildrop mailbox...",
      ready: "Ready — auto-checking every 4s",
      err: "Maildrop connection error: ",
      empty: "No messages yet",
      openWeb: "Open official Maildrop inbox",
      opened: "Opened official inbox",
      noSubject: "(No subject)"
    },
    fr: {
      creating: "Création de la boîte Maildrop...",
      ready: "Prêt — vérification chaque 4s",
      err: "Erreur Maildrop : ",
      empty: "Aucun message pour le moment",
      openWeb: "Ouvrir la boîte Maildrop officielle",
      opened: "Boîte officielle ouverte",
      noSubject: "(Sans objet)"
    },
    ru: {
      creating: "Создание ящика Maildrop...",
      ready: "Готово — автопроверка каждые 4с",
      err: "Ошибка Maildrop: ",
      empty: "Писем пока нет",
      openWeb: "Открыть официальный Maildrop",
      opened: "Открыт официальный ящик",
      noSubject: "(Без темы)"
    },
    de: {
      creating: "Maildrop-Postfach wird erstellt...",
      ready: "Bereit — Auto-Check alle 4s",
      err: "Maildrop-Fehler: ",
      empty: "Noch keine Nachrichten",
      openWeb: "Offizielles Maildrop öffnen",
      opened: "Offizielles Postfach geöffnet",
      noSubject: "(Kein Betreff)"
    },
    tr: {
      creating: "Maildrop kutusu oluşturuluyor...",
      ready: "Hazır — her 4sn otomatik kontrol",
      err: "Maildrop hatası: ",
      empty: "Henüz mesaj yok",
      openWeb: "Resmi Maildrop kutusunu aç",
      opened: "Resmi gelen kutusu açıldı",
      noSubject: "(Konu yok)"
    }
  };

  function tr(k) {
    const l = (typeof lang === "string" && I18N[lang]) ? lang : "ar";
    return I18N[l][k] || I18N.ar[k] || k;
  }

  function safeEsc(s) {
    if (typeof escapeHtml === "function") return escapeHtml(String(s ?? ""));
    return String(s ?? "").replace(/[&<>"']/g, m => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[m]));
  }

  function safeDecode(s) {
    if (typeof decodeMimeEncodedWords === "function") return decodeMimeEncodedWords(String(s ?? ""));
    return String(s ?? "");
  }

  function setStatus(msg, color = "var(--emerald)") {
    const el = document.getElementById("tmStatusMsg");
    if (!el) return;
    el.textContent = msg;
    el.style.color = color;
  }

  function hideOtherServers() {
    const bar = document.getElementById("tmSrvBar");
    if (!bar) return;
    bar.querySelectorAll("[data-tm-srv]").forEach(btn => {
      const srv = String(btn.getAttribute("data-tm-srv") || "").toLowerCase();
      if (srv !== "maildrop") {
        btn.style.display = "none";
      } else {
        btn.style.display = "";
        btn.classList.add("active");
      }
    });
  }

  function injectOpenInboxLink() {
    const copyBtn = document.getElementById("btnTmCopy");
    if (!copyBtn || document.getElementById("btnTmOpenWeb")) return;
    const btn = document.createElement("button");
    btn.type = "button";
    btn.id = "btnTmOpenWeb";
    btn.className = copyBtn.className || "btn";
    btn.style.cssText = "margin-top:8px;width:100%;display:flex;align-items:center;justify-content:center;gap:6px;background:rgba(56,189,248,0.12);border:1px solid rgba(56,189,248,0.35);color:#7dd3fc;";
    btn.innerHTML = `<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M14 3h7v7"/><path d="M10 14L21 3"/><path d="M21 14v7H3V3h7"/></svg><span>${safeEsc(tr("openWeb"))}</span>`;
    btn.addEventListener("click", () => {
      const mb = getActiveMailbox();
      if (!mb) return;
      window.open(`https://maildrop.cc/inbox/?mailbox=${encodeURIComponent(mb)}`, "_blank", "noopener,noreferrer");
      if (typeof showToast === "function") showToast(tr("opened"));
    });
    copyBtn.insertAdjacentElement("afterend", btn);
  }

  function cleanMailbox(raw) {
    return String(raw || "").trim().toLowerCase().replace(/[^a-z0-9]/g, "");
  }

  function randMailbox() {
    const chars = "abcdefghijklmnopqrstuvwxyz0123456789";
    let out = "dx";
    while (out.length < 10) out += chars[Math.floor(Math.random() * chars.length)];
    return out;
  }

  function getActiveMailbox() {
    if (typeof tmState !== "undefined" && tmState) {
      if (tmState.mailbox) return cleanMailbox(tmState.mailbox);
      if (tmState.address && tmState.address.includes("@")) return cleanMailbox(tmState.address.split("@")[0]);
    }
    const box = document.getElementById("tmAddressBox");
    const txt = box ? box.textContent : "";
    return txt.includes("@") ? cleanMailbox(txt.split("@")[0]) : "";
  }

  let useProxy = true;

  async function graphqlCall(query) {
    const endpoints = useProxy
      ? [`/api/mail?url=${encodeURIComponent(MAILDROP_API)}`, MAILDROP_API]
      : [MAILDROP_API, `/api/mail?url=${encodeURIComponent(MAILDROP_API)}`];

    let lastErr = "NET";
    for (const url of endpoints) {
      const ctrl = typeof AbortController !== "undefined" ? new AbortController() : null;
      const timer = ctrl ? setTimeout(() => ctrl.abort(), 7000) : null;
      try {
        const res = await fetch(url, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ query }),
          cache: "no-store",
          signal: ctrl ? ctrl.signal : undefined
        });
        const text = await res.text();
        let data = null;
        try { data = text ? JSON.parse(text) : null; } catch {}
        if (!res.ok) {
          lastErr = `HTTP ${res.status}`;
          if (url.startsWith("/api/mail") && (res.status === 404 || res.status === 405)) {
            useProxy = false;
          }
          continue;
        }
        if (data && Array.isArray(data.errors) && data.errors.length) {
          lastErr = String(data.errors[0].message || "GraphQL error");
          continue;
        }
        if (data && data.data) {
          return { ok: true, data: data.data, error: "" };
        }
        lastErr = "EMPTY";
      } catch (e) {
        lastErr = (e && e.name === "AbortError") ? "TIMEOUT" : "CORS/NET";
      } finally {
        if (timer) clearTimeout(timer);
      }
    }
    return { ok: false, data: null, error: lastErr };
  }

  function renderInbox(items, mb) {
    const mount = document.getElementById("tmInboxMount");
    const cnt = document.getElementById("tmInboxCount");
    if (cnt) cnt.textContent = String(items.length);
    if (!mount) return;
    if (!items.length) {
      mount.innerHTML = `<div style="text-align:center;opacity:0.75;padding:14px 8px;font-size:13px;">${safeEsc(tr("empty"))}</div>`;
      return;
    }
    mount.innerHTML = items.map((m, i) => `
      <div class="tm-msg-row" data-md-idx="${i}" style="cursor:pointer;padding:10px;border-radius:10px;border:1px solid rgba(255,255,255,0.12);margin-bottom:8px;background:rgba(255,255,255,0.03);">
        <div style="font-weight:700;font-size:13px;margin-bottom:3px;">${safeEsc(safeDecode(m.subject || tr("noSubject")))}</div>
        <div style="font-size:12px;opacity:0.75;">${safeEsc(m.headerfrom || "")}</div>
      </div>
    `).join("");

    mount.querySelectorAll("[data-md-idx]").forEach(row => {
      row.addEventListener("click", async () => {
        const m = items[Number(row.dataset.mdIdx)];
        if (!m || !m.id) return;
        const dq = `query { message(mailbox:"${mb}", id:"${String(m.id).replace(/[^a-zA-Z0-9_-]/g, "")}") { subject headerfrom html data } }`;
        const d = await graphqlCall(dq);
        if (!d.ok || !d.data || !d.data.message) {
          setStatus(`${tr("err")}${d.error}`, "#f87171");
          return;
        }
        const msg = d.data.message;
        if (typeof renderCleanEmailInPane === "function") {
          try {
            renderCleanEmailInPane({
              subject: msg.subject || "",
              from: msg.headerfrom || "",
              html: msg.html || "",
              text: msg.data || ""
            });
            return;
          } catch {}
        }
        const pane = document.getElementById("tmReadPane");
        if (pane) {
          pane.innerHTML = `
            <div style="font-weight:700;margin-bottom:6px;">${safeEsc(safeDecode(msg.subject || tr("noSubject")))}</div>
            <div style="font-size:12px;opacity:0.75;margin-bottom:10px;">${safeEsc(msg.headerfrom || "")}</div>
            <div style="white-space:pre-wrap;font-size:13px;line-height:1.55;">${safeEsc(msg.data || String(msg.html || "").replace(/<[^>]+>/g, " "))}</div>
          `;
        }
      });
    });
  }

  window.createRealTempEmail = async function () {
    hideOtherServers();
    injectOpenInboxLink();
    setStatus(tr("creating"), "var(--gold)");
    const mb = randMailbox();
    const r = await graphqlCall(`query { inbox(mailbox:"${mb}") { id } }`);
    if (!r.ok) {
      setStatus(`${tr("err")}${r.error}`, "#f87171");
      return;
    }
    const address = `${mb}@maildrop.cc`;
    if (typeof tmState !== "undefined" && tmState) {
      Object.assign(tmState, {
        provider: "maildrop",
        preferred: "maildrop",
        base: MAILDROP_API,
        address,
        mailbox: mb,
        login: mb,
        domain: "maildrop.cc",
        token: "",
        password: "",
        sid: "",
        lastMsgCount: 0,
        secLeft: 4
      });
    }
    const box = document.getElementById("tmAddressBox");
    if (box) box.textContent = address;
    const srv = document.getElementById("tmSrvNameTxt");
    if (srv) srv.textContent = "Maildrop Live";
    if (typeof persistTempMailToActiveVault === "function") { try { persistTempMailToActiveVault(); } catch {} }
    if (typeof setTempMailReadyUI === "function") { try { setTempMailReadyUI(); } catch {} }
    setStatus(tr("ready"), "var(--emerald)");
    await window.refreshTempMailInbox();
  };

  window.refreshTempMailInbox = async function () {
    hideOtherServers();
    injectOpenInboxLink();
    const mb = getActiveMailbox();
    if (!mb) return;
    if (typeof tmState !== "undefined" && tmState && tmState.refreshing) return;
    if (typeof tmState !== "undefined" && tmState) tmState.refreshing = true;
    try {
      const r = await graphqlCall(`query { inbox(mailbox:"${mb}") { id headerfrom subject date } }`);
      if (!r.ok) {
        setStatus(`${tr("err")}${r.error}`, "#f87171");
        return;
      }
      const list = Array.isArray(r.data.inbox) ? r.data.inbox : [];
      renderInbox(list, mb);
      setStatus(tr("ready"), "var(--emerald)");
    } finally {
      if (typeof tmState !== "undefined" && tmState) tmState.refreshing = false;
    }
  };

  function boot() {
    hideOtherServers();
    injectOpenInboxLink();
    if (typeof tmState !== "undefined" && tmState) {
      tmState.provider = "maildrop";
      tmState.preferred = "maildrop";
    }
    const srv = document.getElementById("tmSrvNameTxt");
    if (srv) srv.textContent = "Maildrop Live";
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", boot);
  } else {
    boot();
  }
})();
</script>
