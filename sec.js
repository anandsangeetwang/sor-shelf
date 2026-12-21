/* SoR 書櫃：加密與裝置上的鑰匙保管（頁面和 Service Worker 共用）
   - 書本檔案：AES-GCM 256，檔案格式 = 12 bytes IV + 密文
   - 開通：KEK = PBKDF2(開通碼, "sor-shelf|" + email, 250000, SHA-256)，用 KEK 解開 access.json 裡這個 email 的主鑰匙
   - 主鑰匙以「不可匯出」的 CryptoKey 存在這台裝置的 IndexedDB */
const SEC = (() => {
  const te = new TextEncoder();
  const b64 = u8 => { let s = ""; const a = new Uint8Array(u8); for (let i = 0; i < a.length; i += 32768) s += String.fromCharCode.apply(null, a.subarray(i, i + 32768)); return btoa(s); };
  const unb64 = s => Uint8Array.from(atob(s), c => c.charCodeAt(0));
  const hex = buf => [...new Uint8Array(buf)].map(x => x.toString(16).padStart(2, "0")).join("");
  const norm = e => String(e || "").trim().toLowerCase();

  function idb() {
    return new Promise((res, rej) => {
      const r = indexedDB.open("sor-sec", 1);
      r.onupgradeneeded = () => r.result.createObjectStore("kv");
      r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error);
    });
  }
  async function get(k) { const db = await idb(); return new Promise((res, rej) => { const q = db.transaction("kv").objectStore("kv").get(k); q.onsuccess = () => res(q.result); q.onerror = () => rej(q.error); }); }
  async function set(k, v) { const db = await idb(); return new Promise((res, rej) => { const t = db.transaction("kv", "readwrite"); v === undefined ? t.objectStore("kv").delete(k) : t.objectStore("kv").put(v, k); t.oncomplete = () => res(); t.onerror = () => rej(t.error); }); }

  const userId = async email => hex(await crypto.subtle.digest("SHA-256", te.encode("sor|" + norm(email)))).slice(0, 32);
  async function kek(code, email) {
    const base = await crypto.subtle.importKey("raw", te.encode(String(code).replace(/[\s-]/g, "").toUpperCase()), "PBKDF2", false, ["deriveKey"]);
    return crypto.subtle.deriveKey({ name: "PBKDF2", salt: te.encode("sor-shelf|" + norm(email)), iterations: 250000, hash: "SHA-256" }, base, { name: "AES-GCM", length: 256 }, false, ["encrypt", "decrypt"]);
  }
  async function encWith(key, data) {
    const iv = crypto.getRandomValues(new Uint8Array(12));
    const ct = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv }, key, data));
    const out = new Uint8Array(12 + ct.length); out.set(iv); out.set(ct, 12); return out;
  }
  async function decWith(key, buf) {
    const u = new Uint8Array(buf);
    return crypto.subtle.decrypt({ name: "AES-GCM", iv: u.subarray(0, 12) }, key, u.subarray(12));
  }
  /* 管理員：主鑰匙原始值 → 幫一個 email 產生 access 項目 */
  async function wrapFor(rawKey, email, code) { return b64(await encWith(await kek(code, email), rawKey)); }
  /* 學生：開通碼 + email → 解開主鑰匙（失敗丟出錯誤） */
  async function unwrap(wrapped, email, code) {
    const raw = await decWith(await kek(code, email), unb64(wrapped));
    return crypto.subtle.importKey("raw", raw, "AES-GCM", false, ["decrypt", "encrypt"]);
  }
  const importRaw = (raw, extractable = false) => crypto.subtle.importKey("raw", raw, "AES-GCM", extractable, ["decrypt", "encrypt"]);
  function newCode() {
    const A = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789", r = crypto.getRandomValues(new Uint8Array(16));
    const s = [...r].map(x => A[x % A.length]).join(""); return s.match(/.{4}/g).join("-");
  }
  return { b64, unb64, hex, norm, get, set, userId, kek, encWith, decWith, wrapFor, unwrap, importRaw, newCode };
})();
if (typeof self !== "undefined") self.SEC = SEC;
