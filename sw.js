/* SoR 書櫃 Service Worker
   - App 本體：安裝時快取，可離線開啟
   - b/<路徑>：到 d/<路徑>.enc 拿加密檔，用這台裝置的鑰匙解密後回應（支援音檔的 Range）
   - 離線下載的加密檔放在 sor-off；書目與書本資料（json、封面）放在 sor-meta，先上網拿新的，失敗才用快取 */
importScripts("sec.js");
const VER = "1.0.3";
const SHELL_C = "sor-shell-" + VER, OFF_C = "sor-off", META_C = "sor-meta";
const SHELL = ["./", "index.html", "sec.js", "app-cloud.js", "admin.js", "engine.js", "gen.html", "cmu.txt", "config.js", "manifest.webmanifest", "icon-180.png", "icon-192.png", "icon-512.png", "zip.min.js"];
const BASE = new URL("./", self.location).pathname;

self.addEventListener("install", e => { e.waitUntil(caches.open(SHELL_C).then(c => c.addAll(SHELL.map(u => new Request(u, { cache: "reload" })))).then(() => self.skipWaiting())); });
self.addEventListener("activate", e => { e.waitUntil(caches.keys().then(k => Promise.all(k.filter(x => x.startsWith("sor-shell-") && x !== SHELL_C).map(x => caches.delete(x)))).then(() => self.clients.claim())); });
self.addEventListener("message", e => { if (e.data === "skipWaiting") self.skipWaiting(); if (e.data === "dropKey") { KEY = null; plainCache.clear(); } });

let KEY = null;
async function key() {
  if (KEY) return KEY;
  const k = await SEC.get("key"); if (k && k.key) KEY = k.key; return KEY;
}
const TYPES = { jpg: "image/jpeg", png: "image/png", json: "application/json", mp3: "audio/mpeg", mp4: "audio/mp4", m4a: "audio/mp4", txt: "text/plain" };
const plainCache = new Map(); // 最近解密的大檔（音檔），避免每次 Range 都重解
async function encFile(rel, url) {
  const isMeta = /(^catalog\.json|\/meta\.json|\/cover\.jpg|^x\/[^/]+\.json)$/.test(rel);
  const req = new Request(BASE + "d/" + rel + ".enc");
  if (isMeta) {
    try {
      const r = await fetch(req, { cache: "no-cache" });
      if (r.ok) { (await caches.open(META_C)).put(req, r.clone()); return r; }
    } catch (e) {}
    return (await caches.match(req, { cacheName: META_C })) || (await caches.match(req, { cacheName: OFF_C }));
  }
  const hit = await caches.match(req, { cacheName: OFF_C });
  if (hit) return hit;
  return fetch(req);
}
const CH = 8; // 每 8 頁合成一個加密檔
const inflight = new Map();
function plainOf(rel, k) {
  const c = plainCache.get(rel); if (c) return Promise.resolve(c);
  if (inflight.has(rel)) return inflight.get(rel);
  const p = (async () => {
    let r; try { r = await encFile(rel); } catch (err) { r = null; }
    if (!r || !r.ok) throw 504;
    let plain; try { plain = await SEC.decWith(k, await r.arrayBuffer()); } catch (err) { throw 403; }
    if (plain.byteLength > 100000) { plainCache.set(rel, plain); if (plainCache.size > 8) plainCache.delete(plainCache.keys().next().value); }
    return plain;
  })().finally(() => inflight.delete(rel));
  inflight.set(rel, p); return p;
}
async function serveEnc(e, rel) {
  const k = await key();
  if (!k) return new Response("locked", { status: 403 });
  let plain;
  try {
    const m = /^([^/]+)\/p\/(\d+)\.jpg$/.exec(rel);
    if (m) {
      const ch = await plainOf(`${m[1]}/c/${Math.floor((+m[2] - 1) / CH)}`, k);
      const hl = new DataView(ch).getUint32(0, true), head = JSON.parse(new TextDecoder().decode(new Uint8Array(ch, 4, hl)));
      const f = head.f[m[2]]; if (!f) return new Response("no page", { status: 404 });
      plain = ch.slice(4 + hl + f[0], 4 + hl + f[0] + f[1]);
    } else plain = await plainOf(rel, k);
  } catch (err) { return new Response(err === 403 ? "bad key" : "offline", { status: err === 403 ? 403 : 504 }); }
  const type = TYPES[rel.split(".").pop().toLowerCase()] || "application/octet-stream";
  const range = e.request.headers.get("range");
  if (range) {
    const m = /bytes=(\d*)-(\d*)/.exec(range), n = plain.byteLength;
    let a = m && m[1] !== "" ? +m[1] : 0, z = m && m[2] !== "" ? +m[2] : n - 1;
    if (m && m[1] === "" && m[2] !== "") { a = n - +m[2]; z = n - 1; }
    z = Math.min(z, n - 1);
    return new Response(plain.slice(a, z + 1), { status: 206, headers: { "Content-Type": type, "Content-Range": `bytes ${a}-${z}/${n}`, "Content-Length": String(z - a + 1), "Accept-Ranges": "bytes" } });
  }
  return new Response(plain, { headers: { "Content-Type": type, "Content-Length": String(plain.byteLength), "Accept-Ranges": "bytes", "Cache-Control": "no-store" } });
}
self.addEventListener("fetch", e => {
  const u = new URL(e.request.url);
  if (e.request.method !== "GET" || u.origin !== location.origin || !u.pathname.startsWith(BASE)) return;
  const p = decodeURIComponent(u.pathname.slice(BASE.length));
  if (p.startsWith("b/")) { e.respondWith(serveEnc(e, p.slice(2))); return; }
  if (p.startsWith("d/")) return; // 加密檔直接走網路
  // App 本體：有網路就拿最新的（3 秒內），沒網路才用快取
  e.respondWith((async () => {
    const c = await caches.open(SHELL_C);
    const net = fetch(e.request, { cache: "no-cache" }).then(r => { if (r.ok) c.put(e.request, r.clone()); return r; });
    const t = new Promise(res => setTimeout(res, 3000));
    try { const r = await Promise.race([net, t]); if (r) return r; } catch (er) {}
    return (await c.match(e.request, { ignoreSearch: true })) || (e.request.mode === "navigate" ? await c.match("index.html") : null) || net;
  })());
});
