/* SoR 書櫃：管理頁（學生名單、上架、下架、全部匯入匯出）
   所有變更都直接推到 GitHub repo（用管理員自己的 GitHub 權杖），GitHub Pages 約 1 分鐘後生效。 */
(() => {
const $ = id => document.getElementById(id);
const esc = escH;
const CH = 8, PAGE_W = 800, JPG_Q = 0.72;
const te = new TextEncoder(), td = new TextDecoder();
const APP_VER_ADMIN = "1.0.5";
const fmt = t => { const d = new Date(t); return `${d.getFullYear()}/${d.getMonth() + 1}/${d.getDate()}`; };

/* ---------- 管理員資料（只存在這台裝置） ---------- */
let AD = null, KEYC = null;
async function adm() {
  if (!AD) { AD = await SEC.get("admin"); KEYC = await SEC.importRaw(SEC.unb64(AD.raw)); }
  return AD;
}
const saveAdm = () => SEC.set("admin", AD);
const repo = () => (AD && AD.repo) || CFG.REPO, branch = () => (AD && AD.branch) || CFG.BRANCH || "main";
const enc = data => SEC.encWith(KEYC, data instanceof Uint8Array ? data : new Uint8Array(data));
const dec = async buf => new Uint8Array(await SEC.decWith(KEYC, buf));

/* ---------- GitHub ---------- */
async function gh(path, opt = {}) {
  if (!AD.gh) throw new Error("還沒填 GitHub 權杖");
  const r = await fetch("https://api.github.com/repos/" + repo() + path, Object.assign({}, opt, {
    headers: Object.assign({ Authorization: "Bearer " + AD.gh, Accept: "application/vnd.github+json", "X-GitHub-Api-Version": "2022-11-28" }, opt.headers || {}),
  }));
  if (r.status === 401) throw new Error("GitHub 權杖無效或過期");
  if (r.status === 403 || r.status === 429) { const t = await r.text(); if (/rate limit|secondary/i.test(t)) throw Object.assign(new Error("RATE"), { rate: true }); throw new Error("GitHub 拒絕（權杖要有這個 repo 的 Contents 讀寫權限）"); }
  if (!r.ok && r.status !== 404) throw new Error("GitHub 錯誤 " + r.status);
  return r;
}
async function ghRaw(path) {
  // 用 git blob（base64）拿原始位元組：contents API 會把小的二進位檔當成文字轉碼，解密就會失敗
  const dir = path.includes("/") ? path.slice(0, path.lastIndexOf("/")) : "", name = path.slice(path.lastIndexOf("/") + 1);
  const r = await gh("/contents/" + dir + "?ref=" + branch());
  if (r.status === 404) return null;
  const e = (await r.json()).find(x => x.name === name); if (!e) return null;
  const j = await (await gh("/git/blobs/" + e.sha)).json();
  return SEC.unb64(j.content.replace(/\s/g, ""));
}
const sleep = ms => new Promise(r => setTimeout(r, ms));
/* 一次提交很多檔案：files = [{path, data: Uint8Array}|{path, del: true}]
   GitHub 限制每分鐘約 80 個新增請求，所以每個檔案間隔 0.8 秒 */
async function commit(files, message, log) {
  const ref = await (await gh(`/git/ref/heads/${branch()}`)).json();
  const base = await (await gh(`/git/commits/${ref.object.sha}`)).json();
  const tree = []; let n = 0, last = 0;
  for (const f of files) {
    if (f.del) { tree.push({ path: f.path, mode: "100644", type: "blob", sha: null }); continue; }
    for (let tryN = 0; ; tryN++) {
      const wait = last + 800 - Date.now(); if (wait > 0) await sleep(wait); last = Date.now();
      try {
        const j = await (await gh("/git/blobs", { method: "POST", body: JSON.stringify({ content: SEC.b64(f.data), encoding: "base64" }) })).json();
        tree.push({ path: f.path, mode: "100644", type: "blob", sha: j.sha }); break;
      } catch (e) {
        if (e.rate && tryN < 6) { log && log(`GitHub 要求放慢速度，等 60 秒…`); await sleep(60000); continue; }
        throw e;
      }
    }
    log && log(`上傳 ${++n}/${files.filter(x => !x.del).length}`, n / files.length);
  }
  const t = await (await gh("/git/trees", { method: "POST", body: JSON.stringify({ base_tree: base.tree.sha, tree }) })).json();
  const c = await (await gh("/git/commits", { method: "POST", body: JSON.stringify({ message, tree: t.sha, parents: [ref.object.sha] }) })).json();
  await gh(`/git/refs/heads/${branch()}`, { method: "PATCH", body: JSON.stringify({ sha: c.sha }) });
}
async function listTree(prefix) {
  const ref = await (await gh(`/git/ref/heads/${branch()}`)).json();
  const base = await (await gh(`/git/commits/${ref.object.sha}`)).json();
  const t = await (await gh(`/git/trees/${base.tree.sha}?recursive=1`)).json();
  return t.tree.filter(x => x.type === "blob" && x.path.startsWith(prefix)).map(x => x.path);
}

/* ---------- 書目、名單 ---------- */
async function getCatalog() { const b = await ghRaw("d/catalog.json.enc"); if (!b) throw new Error("repo 裡找不到書目（d/catalog.json.enc），請確認 repo 名稱"); try { return JSON.parse(td.decode(await dec(b))); } catch (e) { throw new Error("書目解不開：管理員金鑰和這個 repo 的書對不上"); } }
async function catFile(cat) { return { path: "d/catalog.json.enc", data: await enc(te.encode(JSON.stringify(cat))) }; }
async function getRoster() { const b = await ghRaw("d/roster.json.enc"); if (!b) return { users: [] }; try { return JSON.parse(td.decode(await dec(b))); } catch (e) { throw new Error(`學生名單（d/roster.json.enc，${b.length} bytes）解不開：${e.name}`); } }
async function getAccess() { const b = await ghRaw("d/access.json"); return b ? JSON.parse(td.decode(b)) : { v: 1, users: {} }; }

/* ---------- 書本打包：.flbx（FlipBuilder）或 .sorbook（書櫃匯出檔） ---------- */
async function loadZipLib() { if (!window.zip) await new Promise((res, rej) => { const s = document.createElement("script"); s.src = "zip.min.js"; s.onload = res; s.onerror = () => rej(new Error("無法載入 zip 元件")); document.head.append(s); }); zip.configure({ useWebWorkers: false }); }
async function resizeJpg(blob, w) {
  const bm = await createImageBitmap(blob);
  const W = Math.min(w, bm.width), H = Math.round(bm.height * W / bm.width);
  const c = document.createElement("canvas"); c.width = W; c.height = H; c.getContext("2d").drawImage(bm, 0, 0, W, H); bm.close && bm.close();
  return { blob: await new Promise(r => c.toBlob(r, "image/jpeg", JPG_Q)), w: W, h: H };
}
/* 回傳 { meta, pages: Map(p → Uint8Array), cover, audio: [Uint8Array] } */
async function readBookFile(file, opts, log) {
  await loadZipLib();
  const zr = new zip.ZipReader(new zip.BlobReader(file));
  const entries = await zr.getEntries(), by = new Map(entries.map(e => [e.filename, e]));
  const bytes = async name => new Uint8Array(await by.get(name).getData(new zip.Uint8ArrayWriter()));
  const out = { pages: new Map(), audio: [] };
  if (by.has("meta.json")) { // .sorbook
    out.meta = JSON.parse(td.decode(await bytes("meta.json")));
    out.cover = await bytes("cover.jpg");
    for (const p of out.meta.have) out.pages.set(p, await bytes(`p/${p}.jpg`));
    if (out.meta.aud) for (const f of out.meta.aud.files) out.audio.push(await bytes(f));
    log("讀到書櫃匯出檔：" + out.meta.title);
  } else { // .flbx
    const pageNames = entries.map(e => /^files\/page\/(\d+)\.jpg$/.exec(e.filename)).filter(Boolean).map(m => +m[1]).sort((a, b) => a - b);
    if (!pageNames.length) throw new Error("這個檔案裡找不到書頁（files/page/*.jpg）");
    let size = null;
    for (const p of pageNames) {
      const r = await resizeJpg(new Blob([await bytes(`files/page/${p}.jpg`)]), PAGE_W);
      if (!size) size = [r.w, r.h];
      out.pages.set(p, new Uint8Array(await r.blob.arrayBuffer()));
      if (p % 10 === 0) log(`處理書頁 ${p}/${pageNames.length}`, p / pageNames.length * 0.5);
    }
    out.cover = new Uint8Array(await (await resizeJpg(new Blob([out.pages.get(pageNames[0])]), 240)).blob.arrayBuffer());
    const meta = { id: opts.id, title: opts.title, series: opts.series, pages: pageNames[pageNames.length - 1], have: pageNames, labels: { [pageNames[0]]: "封面" }, size, text: {} };
    // 音檔位置（FlipBuilder 的 pluginMusic）
    const cfgName = ["files/editor/files/config.js", "files/editor/config.js"].find(n => by.has(n));
    if (cfgName) {
      try {
        const src = td.decode(await bytes(cfgName)); const j = JSON.parse(src.slice(src.indexOf("{"), src.lastIndexOf("}") + 1));
        const PW = j.pageConfig.pageWidth, PH = j.pageConfig.pageHeight, fileIdx = new Map(), firstPage = [], pos = {};
        for (let i = 0; i < j.pages.length; i++) for (const it of (j.pages[i].items || [])) {
          if (it.type !== "pluginMusic" || !it.musicList || !it.musicList[0]) continue;
          const fn = it.musicList[0].fileName; if (!fn || !by.has("files/editor/files/extfile/" + fn)) continue;
          if (!fileIdx.has(fn)) { fileIdx.set(fn, firstPage.length); firstPage.push([fn, i + 1]); }
          const st = it.style || {}, px = v => parseFloat(v) || 0;
          (pos[i + 1] = pos[i + 1] || []).push([+(px(st.left) / PW * 100).toFixed(2), +(px(st.top) / PH * 100).toFixed(2), +(px(st.width) / PW * 100).toFixed(2), +(px(st.height) / PH * 100).toFixed(2), fileIdx.get(fn)]);
        }
        // 每 8 頁的音檔合成一小包（翻到那頁時先載入，點了馬上播）
        const groups = new Map(); firstPage.forEach(([fn, pg], i) => { const g = Math.floor((pg - 1) / CH); (groups.get(g) || groups.set(g, []).get(g)).push(i); });
        const idx = new Array(firstPage.length), packs = [];
        for (const [, L] of [...groups].sort((x, y) => x[0] - y[0])) {
          const parts = []; let len = 0;
          for (const i of L) { const b = await bytes("files/editor/files/extfile/" + firstPage[i][0]); idx[i] = [packs.length, len, b.length]; parts.push(b); len += b.length; }
          const u = new Uint8Array(len); let o = 0; for (const p of parts) { u.set(p, o); o += p.length; } packs.push(u);
          log(`整理音檔 ${packs.length}/${groups.size} 包`);
        }
        if (idx.length) { meta.aud = { mode: "bytes", files: packs.map((_, k) => `a/${k}.mp3`), idx, pos }; out.audio = packs; log(`找到 ${idx.length} 個音檔`); }
      } catch (e) { log("讀不到音檔設定，這本先不含音檔"); }
    }
    out.meta = meta;
  }
  await zr.close();
  if (opts.ocr) await ocrBook(out, log);
  return out;
}
/* 文字辨識（中英文），結果放進 meta.text，給「搜尋」用 */
async function ocrBook(book, log) {
  if (!window.Tesseract) await new Promise((res, rej) => { const s = document.createElement("script"); s.src = "https://cdn.jsdelivr.net/npm/tesseract.js@7/dist/tesseract.min.js"; s.onload = res; s.onerror = () => rej(new Error("無法載入文字辨識元件")); document.head.append(s); });
  const w = await Tesseract.createWorker(["chi_tra", "eng"]);
  const CJK = /[\u4e00-\u9fff\u3100-\u312f]/g; let k = 0;
  for (const [p, data] of book.pages) {
    const { data: d } = await w.recognize(new Blob([data], { type: "image/jpeg" }), {}, { blocks: true });
    const [W, H] = book.meta.size, res = [], en = new Set();
    for (const b of (d.blocks || [])) for (const pa of b.paragraphs) for (const l of pa.lines) {
      let t = l.text.trim().replace(/(?<=[\u4e00-\u9fff\u3000-\u303f\uff00-\uffef])\s+(?=[\u4e00-\u9fff\u3000-\u303f\uff00-\uffef])/g, "");
      const words = (t.match(/[A-Za-z][A-Za-z']+/g) || []).map(x => x.toLowerCase());
      if (!(((t.match(CJK) || []).length >= 2 && l.confidence > 45) || (words.length && l.confidence > 60))) continue;
      const bb = l.bbox; res.push([t, +(bb.x0 / W * 100).toFixed(1), +(bb.y0 / H * 100).toFixed(1), +((bb.x1 - bb.x0) / W * 100).toFixed(1), +((bb.y1 - bb.y0) / H * 100).toFixed(1)]);
      words.forEach(x => en.add(x));
    }
    if (res.length) book.meta.text[p] = { l: res, en: [...en].sort() };
    log(`文字辨識 ${++k}/${book.pages.size}`, 0.5 + k / book.pages.size * 0.3);
  }
  await w.terminate();
}
/* 加密成要推上 GitHub 的檔案 */
async function encryptBook(book, log) {
  const id = book.meta.id, files = [];
  files.push({ path: `d/${id}/meta.json.enc`, data: await enc(te.encode(JSON.stringify(book.meta))) });
  files.push({ path: `d/${id}/cover.jpg.enc`, data: await enc(book.cover) });
  const chunks = new Map();
  for (const [p, data] of book.pages) { const k = Math.floor((p - 1) / CH); (chunks.get(k) || chunks.set(k, []).get(k)).push([p, data]); }
  for (const [k, L] of chunks) {
    const head = { f: {} }; let off = 0; for (const [p, d] of L) { head.f[p] = [off, d.length]; off += d.length; }
    const h = te.encode(JSON.stringify(head)), u = new Uint8Array(4 + h.length + off);
    new DataView(u.buffer).setUint32(0, h.length, true); u.set(h, 4); let o = 4 + h.length; for (const [, d] of L) { u.set(d, o); o += d.length; }
    files.push({ path: `d/${id}/c/${k}.enc`, data: await enc(u) });
  }
  if (book.meta.aud) for (let k = 0; k < book.meta.aud.files.length; k++) files.push({ path: `d/${id}/${book.meta.aud.files[k]}.enc`, data: await enc(book.audio[k]) });
  log(`加密完成：${files.length} 個檔案`);
  return files;
}
/* 匯出一本書成 .sorbook（解密後的 zip，可以再匯入） */
async function exportBook(b, log) {
  await loadZipLib();
  const get = async rel => { const r = await fetch(`b/${rel}`); if (!r.ok) throw new Error(`讀不到 ${rel}（需要網路）`); return new Uint8Array(await r.arrayBuffer()); };
  const meta = JSON.parse(td.decode(await get(`${b.id}/meta.json`)));
  const zw = new zip.ZipWriter(new zip.BlobWriter("application/zip"), { level: 0 });
  await zw.add("meta.json", new zip.Uint8ArrayReader(te.encode(JSON.stringify(meta))));
  await zw.add("cover.jpg", new zip.Uint8ArrayReader(await get(`${b.id}/cover.jpg`)));
  let k = 0; for (const p of meta.have) { await zw.add(`p/${p}.jpg`, new zip.Uint8ArrayReader(await get(`${b.id}/p/${p}.jpg`))); if (++k % 20 === 0) log(`${b.title}：${k}/${meta.have.length} 頁`); }
  if (meta.aud) for (const f of meta.aud.files) await zw.add(f, new zip.Uint8ArrayReader(await get(`${b.id}/${f}`)));
  const blob = await zw.close();
  const a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = `${b.title}.sorbook`; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 60000);
}

/* ---------- 畫面 ---------- */
const SITE = () => location.origin + location.pathname.replace(/index\.html$/, "");
function logger(el, bar) { return (t, f) => { el.textContent = t; if (bar && f != null) { bar.hidden = false; bar.firstChild.style.width = Math.min(100, f * 100) + "%"; } }; }
async function render(root) {
  await adm();
  root.innerHTML = `<h2>管理 <span class="mut sm">v${typeof APP_VER_ADMIN !== "undefined" ? APP_VER_ADMIN : ""}</span></h2><p class="mut">只有這台裝置（有管理員金鑰）看得到。這裡的變更會推到 GitHub（${esc(repo())}），大約 1 分鐘後所有人生效。</p>
    <h3>GitHub 權杖</h3>
    <form class="row" id="ghf"><input id="ghtok" type="password" placeholder="${AD.gh ? "已設定（要換才重新貼上）" : "貼上 GitHub 權杖（github_pat_…）"}" autocomplete="off"><input id="ghrepo" value="${esc(repo())}" aria-label="repo" style="flex:0 1 220px"><button>儲存</button></form>
    <details class="sm"><summary>怎麼拿到權杖</summary><ol>
      <li>GitHub 右上角頭像 → Settings → Developer settings → Personal access tokens → <b>Fine-grained tokens</b> → Generate new token。</li>
      <li>Repository access 選 Only select repositories → 選 ${esc(repo().split("/")[1] || "")}。</li>
      <li>Permissions → Repository permissions → <b>Contents：Read and write</b>，其他不用。到期日可以選一年。</li>
      <li>產生後複製貼到上面。權杖只存在這台裝置。</li></ol></details>
    <p id="ghmsg" class="sm"></p>
    <div id="adm-body"></div>`;
  $("ghf").onsubmit = async e => { e.preventDefault(); const t = $("ghtok").value.trim(); if (t) AD.gh = t; AD.repo = $("ghrepo").value.trim() || CFG.REPO; await saveAdm(); render(root); };
  if (!AD.gh) { $("adm-body").innerHTML = '<p class="mut">先設定 GitHub 權杖，才能管理學生和書。</p>'; return; }
  $("adm-body").innerHTML = '<p class="mut" id="admload">從 GitHub 讀取名單和書目…</p>';
  const slow = setTimeout(() => { const e = $("admload"); if (e) e.innerHTML = 'GitHub 還沒回應。請確認網路，或 <button class="ghost" id="admre">重新讀取</button>'; const b = $("admre"); if (b) b.onclick = () => render(root); }, 15000);
  let cat, roster;
  try { [cat, roster] = await Promise.all([getCatalog(), getRoster()]); }
  catch (er) { clearTimeout(slow); $("adm-body").innerHTML = `<p class="err">讀取失敗：${esc(er.message || er)}</p><p class="row"><button class="ghost" id="admre">重新讀取</button><button class="ghost" id="admtok">重新貼 GitHub 權杖</button></p>`; $("admre").onclick = () => render(root); $("admtok").onclick = () => $("ghtok").focus(); return; }
  clearTimeout(slow);
  try { drawBody(root, cat, roster); } catch (er) { $("adm-body").innerHTML = `<p class="err">管理頁顯示錯誤：${esc(er.message || er)}</p>`; }
}
function drawBody(root, cat, roster) {
  const series = cat.series || [];
  $("adm-body").innerHTML = `
    <h3>學生名單（${roster.users.length} 人）</h3>
    <form class="row" id="uaf"><input id="uem" type="email" required placeholder="學生的 Google 帳號 email"><input id="unm" placeholder="名字（只有你看得到）" style="flex:0 1 180px"><button>加入並產生開通碼</button></form>
    <div id="ucode"></div>
    <table class="tbl"><tr><th>email</th><th>名字</th><th>加入</th><th></th></tr>${roster.users.map(u => `<tr><td>${esc(u.email)}</td><td>${esc(u.name || "")}</td><td>${u.t ? fmt(u.t) : ""}</td><td class="row"><button class="ghost" data-re="${esc(u.email)}">重發開通碼</button><button class="ghost" data-rm="${esc(u.email)}">移除</button></td></tr>`).join("")}</table>
    <p class="sm mut">移除後，那個帳號下次連上網路就會被鎖住，裝置上的離線書頁也會清掉。</p>
    <p class="sm" id="umsg"></p>

    <h3>書籍（${cat.books.length} 本）</h3>
    <table class="tbl"><tr><th>書名</th><th>系列</th><th>頁數</th><th>狀態</th><th></th></tr>${cat.books.map(b => `<tr><td>${esc(b.title)}</td><td>${esc(b.series)}</td><td>${b.pages}</td><td>${b.hidden ? '<span class="tag o">已下架</span>' : '<span class="tag">上架中</span>'}</td>
      <td class="row"><button class="ghost" data-ed="${b.id}">改名</button><button class="ghost" data-hide="${b.id}">${b.hidden ? "重新上架" : "下架（隱藏）"}</button><button class="ghost" data-ex="${b.id}">匯出</button><button class="ghost" data-del="${b.id}">永久刪除</button></td></tr>`).join("")}</table>
    <p class="sm mut">「下架」只是讓學生看不到，檔案還在，可以隨時重新上架。「永久刪除」會從 GitHub 刪掉這本書的檔案。</p>
    <p class="sm" id="bmsg"></p>

    <h3>上架新書／匯入</h3>
    <form id="upf" style="display:grid;gap:10px">
      <input type="file" id="upfile" accept=".flbx,.sorbook,.zip" multiple required>
      <p class="sm mut" style="margin:0">可以選 FlipBuilder 的 .flbx（會自動拆書頁和音檔），或從這裡匯出的 .sorbook（可一次選很多本，書名用檔案裡的）。</p>
      <div class="row"><input id="uptitle" placeholder="書名（.flbx 才需要；不填用檔名）"><select id="upser">${series.map(s => `<option>${esc(s)}</option>`).join("")}<option value="__new">＋新系列…</option></select></div>
      <label class="row" style="gap:6px"><input type="checkbox" id="upocr" style="width:20px;height:20px;min-height:0"> 同時做文字辨識（讓書頁文字可以搜尋；每頁約 3～8 秒）</label>
      <div><button id="upgo">開始上架</button></div>
    </form>
    <div class="bar" id="upbar" hidden><i></i></div><p class="sm" id="upmsg"></p>

    <h3>全部匯出</h3>
    <p class="row"><button class="ghost" id="exall">把所有書匯出成 .sorbook（一本一個檔）</button></p>
    <p class="sm mut">要搬到別的地方、或備份時用。匯出的檔案沒有加密，請自己保管好。要匯入，用上面的「上架新書／匯入」選這些 .sorbook。</p>
    <p class="sm" id="exmsg"></p>`;

  const um = logger($("umsg"));
  const inviteText = (em, code) => `SoR 書櫃\n網址：${SITE()}\n用 Google 帳號 ${em} 登入，第一次會要你輸入開通碼：\n${code}\n（iPhone/iPad 用 Safari 開 → 分享 → 加入主畫面；Android 用 Chrome → 安裝應用程式）`;
  const showCode = (em, code) => { $("ucode").innerHTML = `<div class="card"><b>${esc(em)} 的開通碼</b><div class="codebox">${esc(code)}</div><p class="sm mut" style="margin:0">開通碼只顯示這一次，請現在複製給學生。</p><div class="row"><button id="cpinv">複製邀請訊息</button></div></div>`;
    $("cpinv").onclick = () => navigator.clipboard.writeText(inviteText(em, code)).then(() => $("cpinv").textContent = "已複製"); };
  const putUser = async (em, name, removeOnly) => {
    const access = await getAccess(), id = await SEC.userId(em), R = await getRoster();
    R.users = R.users.filter(u => u.email !== em); delete access.users[id];
    let code = null;
    if (!removeOnly) { code = SEC.newCode(); access.users[id] = await SEC.wrapFor(SEC.unb64(AD.raw), em, code); R.users.push({ email: em, name, t: Date.now() }); }
    um("推到 GitHub…");
    await commit([{ path: "d/access.json", data: te.encode(JSON.stringify(access)) }, { path: "d/roster.json.enc", data: await enc(te.encode(JSON.stringify(R))) }], removeOnly ? `移除學生` : `加入學生`);
    return code;
  };
  $("uaf").onsubmit = async e => { e.preventDefault(); const em = SEC.norm($("uem").value), nm = $("unm").value.trim();
    try { const code = await putUser(em, nm); await render(root); showCode(em, code); } catch (er) { um(er.message); } };
  root.querySelector(".tbl").onclick = async e => {
    const re = e.target.closest("[data-re]"), rm = e.target.closest("[data-rm]");
    try {
      if (re) { const em = re.dataset.re, u = roster.users.find(x => x.email === em); if (!confirm(`重發 ${em} 的開通碼？舊的開通碼會失效（已經開通的裝置不受影響）。`)) return; const code = await putUser(em, u && u.name || ""); await render(root); showCode(em, code); }
      if (rm) { const em = rm.dataset.rm; if (!confirm(`把 ${em} 從名單移除？`)) return; await putUser(em, "", true); await render(root); }
    } catch (er) { um(er.message); }
  };

  const bm = logger($("bmsg"));
  root.querySelectorAll(".tbl")[1].onclick = async e => {
    const t = e.target.closest("button"); if (!t) return;
    const id = t.dataset.ed || t.dataset.hide || t.dataset.ex || t.dataset.del, b = cat.books.find(x => x.id === id); if (!b) return;
    try {
      if (t.dataset.ex) { bm("匯出中…"); await exportBook(b, bm); bm("已匯出 " + b.title); return; }
      if (t.dataset.ed) {
        const nt = prompt("書名", b.title); if (nt == null) return; const ns = prompt("系列（" + series.join("、") + "，或新的系列名稱）", b.series); if (ns == null) return;
        b.title = nt.trim() || b.title; b.series = ns.trim() || b.series; if (!series.includes(b.series)) series.push(b.series); cat.series = series; b.v = (b.v || 1) + 1;
        const meta = JSON.parse(td.decode(await dec(await ghRaw(`d/${id}/meta.json.enc`)))); meta.title = b.title; meta.series = b.series;
        bm("推到 GitHub…"); await commit([await catFile(cat), { path: `d/${id}/meta.json.enc`, data: await enc(te.encode(JSON.stringify(meta))) }], `修改書名：${b.title}`);
      }
      if (t.dataset.hide) { b.hidden = !b.hidden; bm("推到 GitHub…"); await commit([await catFile(cat)], `${b.hidden ? "下架" : "重新上架"}：${b.title}`); }
      if (t.dataset.del) {
        if (prompt(`永久刪除「${b.title}」？這會從 GitHub 刪掉它的所有檔案。要刪除請輸入書名：`) !== b.title) return;
        bm("讀取檔案清單…"); const paths = await listTree(`d/${id}/`);
        cat.books = cat.books.filter(x => x.id !== id);
        await commit([await catFile(cat), ...paths.map(path => ({ path, del: true }))], `刪除書：${b.title}`);
        const L = Off.list(); if (L[id]) { delete L[id]; Off.saveList(L); }
      }
      bm("完成，約 1 分鐘後生效。"); await render(root); $("bmsg").textContent = "完成，約 1 分鐘後所有人生效。";
      setTimeout(() => SOR_APP.reloadCatalog(), 70000);
    } catch (er) { bm(er.message); }
  };

  $("upser").onchange = e => { if (e.target.value === "__new") { const n = prompt("新系列名稱"); if (n && n.trim()) { const o = new Option(n.trim(), n.trim(), true, true); e.target.add(o, 0); } else e.target.selectedIndex = 0; } };
  $("upf").onsubmit = async e => {
    e.preventDefault(); const L = logger($("upmsg"), $("upbar")); $("upgo").disabled = true;
    try {
      for (const f of $("upfile").files) {
        const isSor = /\.(sorbook|zip)$/i.test(f.name);
        const id = "b" + Date.now().toString(36);
        const title = isSor ? null : ($("uptitle").value.trim() || f.name.replace(/\.flbx$/i, ""));
        L(`讀取 ${f.name}…`, 0);
        const book = await readBookFile(f, { id, title, series: $("upser").value, ocr: $("upocr").checked }, L);
        if (isSor) { book.meta.id = cat.books.some(x => x.id === book.meta.id) ? id : (book.meta.id || id); }
        const files = await encryptBook(book, L);
        const c2 = await getCatalog();
        if (!c2.series.includes(book.meta.series)) c2.series.push(book.meta.series);
        c2.books = c2.books.filter(x => x.id !== book.meta.id);
        c2.books.push({ id: book.meta.id, title: book.meta.title, series: book.meta.series, pages: book.meta.pages, hidden: false, v: 1 });
        files.push(await catFile(c2));
        await commit(files, `上架：${book.meta.title}`, L);
        L(`「${book.meta.title}」上架完成，約 1 分鐘後生效。`, 1);
      }
      await render(root); setTimeout(() => SOR_APP.reloadCatalog(), 70000);
    } catch (er) { L("上架失敗：" + er.message); $("upgo").disabled = false; }
  };
  $("exall").onclick = async () => { const L = logger($("exmsg")); $("exall").disabled = true;
    try { for (const b of cat.books) { L("匯出 " + b.title + "…"); await exportBook(b, L); } L(`已匯出 ${cat.books.length} 本。`); } catch (er) { L(er.message); } $("exall").disabled = false; };
}
window.Admin = { render, _t: { readBookFile, encryptBook, exportBook } };
})();
