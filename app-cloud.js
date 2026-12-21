/* SoR 書櫃：登入、開通、雲端同步、離線下載 */
const CFG = window.SOR_CONFIG || {};
const hasGCID = () => CFG.GOOGLE_CLIENT_ID && CFG.GOOGLE_CLIENT_ID !== "__GCID__";
const OFF_C = "sor-off";
const escH = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

/* ---------- Google 登入（GIS token client；按鈕點下當下開視窗，iPhone 才不會擋） ---------- */
const GIS = {
  loading: null,
  load() {
    if (window.google && google.accounts && google.accounts.oauth2) return Promise.resolve();
    if (!this.loading) this.loading = new Promise((res, rej) => { const s = document.createElement("script"); s.src = "https://accounts.google.com/gsi/client"; s.async = true; s.onload = res; s.onerror = () => { this.loading = null; rej(new Error("無法載入 Google 登入，請確認網路")); }; document.head.append(s); });
    return this.loading;
  },
  /* 一定要在點擊事件裡同步呼叫 */
  token(scope, hint, prompt) {
    return new Promise((res, rej) => {
      if (!(window.google && google.accounts && google.accounts.oauth2)) { this.load().catch(() => {}); rej(new Error("Google 登入元件剛載入，請再按一次")); return; }
      const c = google.accounts.oauth2.initTokenClient({
        client_id: CFG.GOOGLE_CLIENT_ID, scope, hint, prompt: prompt ?? "select_account",
        callback: r => r && r.access_token ? res(r) : rej(new Error("沒有完成登入")),
        error_callback: () => rej(new Error("沒有完成登入")),
      });
      c.requestAccessToken();
    });
  },
};

/* ---------- 帳號與開通 ---------- */
const Acc = {
  email: null,
  async fetchAccess() {
    const r = await fetch("d/access.json", { cache: "no-cache" });
    if (!r.ok) throw new Error("讀不到開通名單（" + r.status + "）");
    return r.json();
  },
  async current() { const k = await SEC.get("key"); return k && k.email ? k : null; },
  async unlock(email, code, access) {
    const id = await SEC.userId(email);
    const w = access.users && access.users[id];
    if (!w) throw new Error("NOT_LISTED");
    let key;
    try { key = await SEC.unwrap(w, email, code); } catch (e) { throw new Error("開通碼不對，請再確認一次"); }
    await SEC.set("key", { key, email: SEC.norm(email), t: Date.now() });
    navigator.serviceWorker?.controller?.postMessage("dropKey");
    this.email = SEC.norm(email);
  },
  async lock(wipeOffline) {
    await SEC.set("key", undefined);
    navigator.serviceWorker?.controller?.postMessage("dropKey");
    if (wipeOffline) { await caches.delete(OFF_C); await caches.delete("sor-meta"); localStorage.removeItem("sor-off"); }
    localStorage.removeItem("sor-gtok:" + this.email);
    this.email = null;
  },
  /* 上線時確認自己還在名單上；被移除就鎖住並清掉離線檔 */
  async recheck() {
    if (!navigator.onLine || !this.email || (await SEC.get("admin"))) return true;
    try { const a = await this.fetchAccess(); if (!a.users[await SEC.userId(this.email)]) { await this.lock(true); return false; } } catch (e) {}
    return true;
  },
};

/* 開通畫面：回傳 Promise，開通完成才 resolve */
function gate(root) {
  return new Promise(resolve => {
    let email = null, access = null;
    const step1 = () => {
      root.innerHTML = `<div class="gate"><h1>SoR 書櫃</h1>
        <p>這個書櫃只開放給老師開通的帳號。第一次使用請先登入，再輸入老師給你的開通碼。</p>
        ${hasGCID() ? `<button id="g-in" class="big">用 Google 帳號登入</button>` :
        `<p class="mut sm">（測試模式：還沒設定 Google 用戶端 ID，直接輸入 email）</p>
         <form id="g-mail" class="row"><input id="g-email" type="email" required placeholder="你的 email" autocomplete="email"><button>下一步</button></form>`}
        <p id="g-msg" class="err" role="alert"></p></div>`;
      const msg = t => root.querySelector("#g-msg").textContent = t;
      if (hasGCID()) {
        GIS.load().catch(e => msg(e.message));
        root.querySelector("#g-in").onclick = () => {
          GIS.token("openid email https://www.googleapis.com/auth/drive.appdata").then(async r => {
            const j = await (await fetch("https://openidconnect.googleapis.com/v1/userinfo", { headers: { Authorization: "Bearer " + r.access_token } })).json();
            if (!j.email) throw new Error("讀不到 Google 帳號的 email");
            email = SEC.norm(j.email);
            localStorage.setItem("sor-gtok:" + email, JSON.stringify({ t: r.access_token, exp: Date.now() + (r.expires_in || 3600) * 1000 }));
            await step2();
          }).catch(e => msg(e.message));
        };
      } else root.querySelector("#g-mail").onsubmit = e => { e.preventDefault(); email = SEC.norm(root.querySelector("#g-email").value); step2().catch(er => msg(er.message)); };
    };
    const step2 = async () => {
      access = await Acc.fetchAccess();
      const listed = !!access.users[await SEC.userId(email)];
      root.innerHTML = `<div class="gate"><h1>SoR 書櫃</h1><p>帳號：<b>${escH(email)}</b></p>
        ${listed ? `<form id="g-code" class="row"><input id="g-c" required placeholder="開通碼，例如 ABCD-EFGH-JKLM-NPQR" autocomplete="off" autocapitalize="characters" spellcheck="false"><button>開通</button></form>
          <p class="mut sm">開通碼只要在每台裝置輸入一次。</p>` :
          `<p>這個帳號還沒開通。請把上面的 email 傳給老師，老師加入名單後再回來登入。</p>`}
        <p id="g-msg" class="err" role="alert"></p>
        <p class="row"><button class="ghost" id="g-back">換一個帳號</button>${listed ? "" : `<button class="ghost" id="g-admin">我是管理員</button>`}</p></div>`;
      root.querySelector("#g-back").onclick = step1;
      const adm = root.querySelector("#g-admin"); if (adm) adm.onclick = () => adminFirst(email);
      const f = root.querySelector("#g-code");
      if (f) f.onsubmit = async e => {
        e.preventDefault(); const b = f.querySelector("button"); b.disabled = true; b.textContent = "開通中…";
        try { await Acc.unlock(email, root.querySelector("#g-c").value, access); resolve(email); }
        catch (er) { root.querySelector("#g-msg").textContent = er.message; b.disabled = false; b.textContent = "開通"; }
      };
    };
    /* 管理員第一次在新裝置：用管理員金鑰把自己加入名單 */
    const adminFirst = em => {
      root.innerHTML = `<div class="gate"><h1>管理員開通</h1><p>帳號：<b>${escH(em)}</b></p>
        <p>貼上「管理員金鑰」（建立書櫃時給你的那串字）。這台裝置會記住它，之後可以在「管理」頁加學生、上架、下架。</p>
        <form id="g-ak"><textarea id="g-k" required placeholder="管理員金鑰" spellcheck="false"></textarea><p class="row"><button>確認</button><button type="button" class="ghost" id="g-back">返回</button></p></form>
        <p id="g-msg" class="err" role="alert"></p></div>`;
      root.querySelector("#g-back").onclick = () => step2();
      root.querySelector("#g-ak").onsubmit = async e => {
        e.preventDefault();
        try {
          const raw = SEC.unb64(root.querySelector("#g-k").value.trim());
          const key = await SEC.importRaw(raw);
          const cat = await fetch("d/catalog.json.enc", { cache: "no-cache" }).then(r => r.arrayBuffer());
          await SEC.decWith(key, cat); // 金鑰對不對
          await SEC.set("admin", { raw: SEC.b64(raw) });
          await SEC.set("key", { key, email: em, t: Date.now() });
          navigator.serviceWorker?.controller?.postMessage("dropKey");
          Acc.email = em; resolve(em);
        } catch (er) { root.querySelector("#g-msg").textContent = "管理員金鑰不對"; }
      };
    };
    step1();
  });
}

/* ---------- 每個人的資料同步到自己的 Google 雲端硬碟（App 專用隱藏資料夾） ---------- */
const GD_FILES = "https://www.googleapis.com/drive/v3/files", GD_UP = "https://www.googleapis.com/upload/drive/v3/files", SYNC_NAME = "sor-shelf.json";
const Sync = {
  state: "", fileId: null,
  tok() { try { const t = JSON.parse(localStorage.getItem("sor-gtok:" + Acc.email) || "null"); return t && Date.now() < t.exp - 60e3 ? t.t : null; } catch (e) { return null; } },
  /* 在點擊當下呼叫 */
  connect() {
    return GIS.token("https://www.googleapis.com/auth/drive.appdata", Acc.email, "").then(r => {
      localStorage.setItem("sor-gtok:" + Acc.email, JSON.stringify({ t: r.access_token, exp: Date.now() + (r.expires_in || 3600) * 1000 }));
      localStorage.setItem("sor-sync-on:" + Acc.email, "1");
    });
  },
  enabled() { return hasGCID() && localStorage.getItem("sor-sync-on:" + Acc.email) !== "0"; },
  async api(url, opt = {}) {
    const t = this.tok(); if (!t) throw Object.assign(new Error("需要重新登入 Google 才能同步"), { code: "perm" });
    const r = await fetch(url, Object.assign({}, opt, { headers: Object.assign({}, opt.headers || {}, { Authorization: "Bearer " + t }) }));
    if (r.status === 401) { localStorage.removeItem("sor-gtok:" + Acc.email); throw Object.assign(new Error("Google 授權過期"), { code: "perm" }); }
    if (!r.ok) throw new Error("Google 雲端硬碟回應錯誤（" + r.status + "）");
    return r;
  },
  async run(getS, apply) {
    if (!this.enabled() || !navigator.onLine) return this.state = navigator.onLine ? "off" : "offline";
    if (!this.tok()) return this.state = "perm";
    try {
      if (!this.fileId) { const j = await (await this.api(`${GD_FILES}?spaces=appDataFolder&q=${encodeURIComponent(`name='${SYNC_NAME}'`)}&fields=files(id)`)).json(); this.fileId = j.files && j.files[0] && j.files[0].id || null; }
      if (this.fileId) { const remote = await (await this.api(`${GD_FILES}/${this.fileId}?alt=media`)).json(); apply(remote); }
      const body = new Blob([JSON.stringify(getS())], { type: "application/json" });
      if (this.fileId) await this.api(`${GD_UP}/${this.fileId}?uploadType=media`, { method: "PATCH", body });
      else {
        const fd = new FormData(); fd.append("metadata", new Blob([JSON.stringify({ name: SYNC_NAME, parents: ["appDataFolder"] })], { type: "application/json" })); fd.append("file", body);
        this.fileId = (await (await this.api(`${GD_UP}?uploadType=multipart&fields=id`, { method: "POST", body: fd })).json()).id;
      }
      localStorage.setItem("sor-sync-at:" + Acc.email, Date.now());
      return this.state = "ok";
    } catch (e) { return this.state = e.code === "perm" ? "perm" : "error"; }
  },
};
/* 合併兩份個人資料（筆記以 id 合併、刪除記號保留；記錄以時間合併） */
function mergeState(a, b) {
  const gone = Object.assign({}, a.gone || {}, b.gone || {});
  const nm = new Map();
  for (const n of [...(a.notes || []), ...(b.notes || [])]) { const o = nm.get(n.id); if (!o || (n.u || n.t) > (o.u || o.t)) nm.set(n.id, n); }
  const notes = [...nm.values()].filter(n => !(gone[n.id] && gone[n.id] >= (n.u || n.t)));
  const lk = new Map(); for (const l of [...(a.log || []), ...(b.log || [])]) lk.set(l.t + l.type + (l.page || "") + (l.w || ""), l);
  const log = [...lk.values()].sort((x, y) => x.t - y.t).slice(-3000);
  const read = {}; for (const s of [a.read || {}, b.read || {}]) for (const k in s) read[k] = [...new Set([...(read[k] || []), ...s[k]])];
  const qk = new Map(); for (const q of [...(a.quiz || []), ...(b.quiz || [])]) qk.set(q.t, q);
  return { notes, log, read, quiz: [...qk.values()].sort((x, y) => x.t - y.t), gone };
}

/* ---------- 離線：指定頁數存在裝置上 ---------- */
const Off = {
  list() { try { return JSON.parse(localStorage.getItem("sor-off") || "{}"); } catch (e) { return {}; } },
  saveList(L) { localStorage.setItem("sor-off", JSON.stringify(L)); },
  relsFor(meta, pages, audio) {
    const id = meta.id, rels = new Set([id + "/meta.json", id + "/cover.jpg"]);
    for (const p of pages) if (meta.have.includes(p)) rels.add(`${id}/c/${Math.floor((p - 1) / 8)}`);
    if (audio && meta.aud) for (const p of pages) for (const a of (meta.aud.pos[p] || [])) { const e = meta.aud.idx[a[4]]; if (e) rels.add(id + "/" + meta.aud.files[e[0]]); }
    return rels;
  },
  async fetchAll(rels, prog) {
    const c = await caches.open(OFF_C), L = [...rels]; let done = 0, fail = 0, i = 0;
    const worker = async () => {
      while (i < L.length) {
        const rel = L[i++], req = new Request("d/" + rel + ".enc");
        try { if (!(await c.match(req))) { const r = await fetch(req); if (!r.ok) throw 0; await c.put(req, r); } } catch (e) { fail++; }
        prog && prog(++done, L.length);
      }
    };
    await Promise.all([1, 2, 3, 4, 5, 6].map(worker));
    if (fail) throw new Error(`${fail} 個檔案下載失敗，請確認網路後再試一次`);
  },
  async add(meta, pages, audio, prog) {
    await navigator.storage?.persist?.().catch(() => {});
    await this.fetchAll(this.relsFor(meta, pages, audio), prog);
    await this.fetchAll(new Set(["catalog.json"]));
    const L = this.list(), o = L[meta.id] || { pages: [], audio: false };
    o.pages = [...new Set([...o.pages, ...pages])].filter(p => meta.have.includes(p)).sort((a, b) => a - b); o.audio = o.audio || audio; o.t = Date.now();
    L[meta.id] = o; this.saveList(L);
  },
  async remove(meta, pages /* 不給 = 整本 */) {
    const L = this.list(), o = L[meta.id]; if (!o) return;
    const keep = pages ? o.pages.filter(p => !pages.includes(p)) : [];
    const keepRels = keep.length ? this.relsFor(meta, keep, o.audio) : new Set();
    const c = await caches.open(OFF_C);
    for (const rel of this.relsFor(meta, o.pages, true)) if (!keepRels.has(rel)) await c.delete(new Request("d/" + rel + ".enc"));
    if (keep.length) { o.pages = keep; L[meta.id] = o; } else delete L[meta.id];
    this.saveList(L);
  },
  async usage() { try { const e = await navigator.storage.estimate(); return e; } catch (er) { return null; } },
};
/* "3, 7-10, 61" → [3,7,8,9,10,61]（離線下載用，不設上限） */
function parseRange(v, max) {
  const out = new Set();
  for (const m of String(v).matchAll(/(\d+)\s*(?:[-~－到至]\s*(\d+))?/g)) {
    let a = +m[1], z = m[2] ? +m[2] : a; if (z < a) [a, z] = [z, a];
    for (let p = Math.max(1, a); p <= Math.min(z, max); p++) out.add(p);
  }
  return [...out].sort((a, b) => a - b);
}
const fmtMB = n => (n / 1048576).toFixed(n > 1e8 ? 0 : 1) + " MB";
