/* SoR 臺灣雙語注音 conversion engine.
   Pipeline: word -> ARPAbet (CMUdict) or KK input -> syllables -> SoR glyph tokens + tone pattern. */
(function (root) {
  const CODES = {"A":"B","B":"CH","C":"D","D":"DH","E":"F","F":"G","G":"HH","H":"JH","I":"K","J":"L","K":"M","L":"N","M":"NG","N":"P","O":"R","P":"S","Q":"SH","R":"T","S":"TH","T":"V","U":"W","V":"Y","W":"Z","X":"ZH"};
  const VOW = "AA AE AH AO AW AY EH ER EY IH IY OW OY UH UW".split(" ");
  (function () {
    const alpha = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789!#$%&()*+,-./:;<=>?@[]^_{|}~";
    let i = 24;
    for (const v of VOW) for (const s of "012") CODES[alpha[i++]] = v + s;
  })();
  const isV = p => VOW.includes(p);

  /* ---------- glyph inventory (numbers follow 臺灣雙語注音符號表 in 調音手冊) ---------- */
  // c: w=white(consonant outline) v=white(vowel outline) B=blue fill P=pink fill U=purple
  // m: fake(假子音 //) nasal(~) pucker(嘬嘴 **) tongue(吐舌 ⊖) heart(喉後 ♡) smile(咧嘴) flap(彈舌) sticky(黏舌)
  const G = {
    b:{n:1,b:"ㄅ",c:"w",ipa:"b"}, p:{n:2,b:"ㄆ",c:"w",ipa:"p"}, m:{n:3,b:"ㄇ",c:"w",ipa:"m"}, f:{n:4,b:"ㄈ",c:"w",ipa:"f"},
    bC:{n:5,b:"ㄅ",c:"B",m:"fake",ipa:"b (尾)"}, pC:{n:6,b:"ㄆ",c:"B",m:"fake",ipa:"p (尾)"}, mC:{n:7,b:"ㄇ",c:"B",m:"nasal",ipa:"m (尾)"},
    fC:{n:8,b:"ㄈ",c:"B",s:"f",ipa:"f (尾)"}, v:{n:9,b:"ㄈ",c:"B",s:"v",ipa:"v"},
    d0:{n:10,b:"ㄉ",c:"w",ipa:"(華語ㄉ)"}, t0:{n:11,b:"ㄊ",c:"w",ipa:"(華語ㄊ)"}, n:{n:12,b:"ㄋ",c:"w",ipa:"n"}, l0:{n:13,b:"ㄌ",c:"w",ipa:"(華語ㄌ)"},
    d:{n:14,b:"ㄉ",c:"B",s:"ㄗ",ipa:"d (頭)"}, t:{n:15,b:"ㄊ",c:"B",s:"ㄘ",ipa:"t (頭)"},
    dC:{n:16,b:"ㄉ",c:"B",m:"fake",ipa:"d (尾)"}, tC:{n:17,b:"ㄊ",c:"B",m:"fake",ipa:"t (尾)"}, nC:{n:18,b:"ㄋ",c:"B",m:"nasal",ipa:"n (尾)"},
    l:{n:19,b:"ㄌ",c:"B",m:"sticky",ipa:"l (頭)"}, flap:{n:20,b:"ㄌ",c:"B",m:"flap",ipa:"ɾ 彈舌 (city, daddy)"},
    g:{n:21,b:"ㄍ",c:"w",ipa:"g"}, k:{n:22,b:"ㄎ",c:"w",ipa:"k"}, h:{n:23,b:"ㄏ",c:"w",ipa:"h"},
    gC:{n:24,b:"ㄍ",c:"B",m:"fake",ipa:"g (尾)"}, kC:{n:25,b:"ㄎ",c:"B",m:"fake",ipa:"k (尾)"},
    j:{n:26,b:"ㄐ",c:"w",ipa:"(華語ㄐ)"}, q:{n:27,b:"ㄑ",c:"w",ipa:"(華語ㄑ)"}, x:{n:28,b:"ㄒ",c:"w",ipa:"(華語ㄒ)"},
    jh:{n:29,b:"ㄐ",c:"B",m:"pucker",ipa:"dʒ (頭)"}, ch:{n:30,b:"ㄑ",c:"B",m:"pucker",ipa:"tʃ (頭)"}, sh:{n:31,b:"ㄒ",c:"B",m:"pucker",ipa:"ʃ (頭)"},
    zh:{n:32,b:"ㄓ",c:"w",ipa:"(dr 的 ㄓ)"}, chh:{n:33,b:"ㄔ",c:"w",ipa:"(tr 的 ㄔ)"}, shh:{n:34,b:"ㄕ",c:"w",ipa:"(華語ㄕ)"}, r:{n:35,b:"ㄖ",c:"w",m:"rbox",ipa:"(r 的 ㄖ)"},
    z0:{n:36,b:"ㄗ",c:"w",ipa:"dz (尾)"}, c0:{n:37,b:"ㄘ",c:"w",ipa:"ts (尾)"}, s:{n:38,b:"ㄙ",c:"w",ipa:"s"}, sC:{b:"ㄙ",c:"w",ipa:"s (尾)"}, z:{n:39,b:"Z",c:"B",lat:1,ipa:"z"},
    th:{n:40,b:"ㄙ",c:"B",m:"tongue",ipa:"θ"}, dh:{n:41,b:"Z",c:"B",lat:1,m:"tongue",ipa:"ð"},
    zth:{b:"ㄗ",c:"B",m:"tongue",ipa:"(表中未編號)"}, cth:{b:"ㄘ",c:"B",m:"tongue",ipa:"(表中未編號)"},
    a:{n:42,b:"ㄚ",c:"v",ipa:"(華語ㄚ)"}, o:{n:43,b:"ㄛ",c:"v",ipa:"ɔ (r 前)、l̩"}, e:{n:44,b:"ㄜ",c:"v",ipa:"ə ʌ"}, eh:{n:45,b:"ㄝ",c:"v",ipa:"ɛ"},
    aa:{n:46,b:"ㄚ",c:"P",m:"heart",ipa:"ɑ ɔ"}, er:{n:47,b:"ㄦ",c:"v",ipa:"ɚ ɝ"},
    ey:{n:48,b:"ㄧ",c:"P",s:"ㄝ",ipa:"e"}, ae:{n:49,b:"ㄚ",c:"P",s:"ㄝ",ipa:"æ"}, aw:{n:50,b:"ㄠ",c:"P",s:"ㄝ",ipa:"aʊ"},
    ai:{n:51,b:"ㄞ",c:"v",ipa:"aɪ"}, ei:{n:52,b:"ㄟ",c:"v",ipa:"(華語ㄟ)"}, au:{n:53,b:"ㄠ",c:"v",ipa:"(華語ㄠ)"}, ou:{n:54,b:"ㄡ",c:"v",ipa:"(華語ㄡ)"},
    an:{n:55,b:"ㄢ",c:"v",ipa:"(華語ㄢ)"}, en:{n:56,b:"ㄣ",c:"v",ipa:"(華語ㄣ)"}, ang:{n:57,b:"ㄤ",c:"v",ipa:"(華語ㄤ)"}, ng:{n:58,b:"ㄥ",c:"v",ipa:"ŋ"},
    i:{n:59,b:"ㄧ",c:"v",ipa:"j、輕讀 ɪ/i"}, u:{n:60,b:"ㄨ",c:"v",ipa:"w"}, yu:{n:61,b:"ㄩ",c:"v",ipa:"(尾音 ʃ tʃ dʒ 的下半)"},
    ih:{n:62,b:"ㄜ",c:"P",s:"ㄧ",ipa:"ɪ"}, uh:{n:63,b:"ㄜ",c:"P",s:"ㄨ",ipa:"ʊ"}, ow:{n:64,b:"ㄨ",c:"P",s:"ㄜ",ipa:"o"},
    uw:{n:65,b:"ㄨ",c:"P",s:"帀",ipa:"u"}, iy:{n:66,b:"",c:"P",m:"smile",ipa:"i"},
    zz:{b:"ʒ",c:"U",lat:1,ipa:"ʒ"}
  };

  /* ---------- syllabification ---------- */
  const ON2 = new Set(("P R|P L|B R|B L|T R|D R|K R|K L|G R|G L|F R|F L|TH R|SH R|S P|S T|S K|S M|S N|S L|S W|S F|T W|D W|K W|G W|TH W|SH W|P Y|B Y|K Y|G Y|M Y|F Y|V Y|HH Y|N Y|L Y|S Y|T Y|D Y").split("|"));
  const ON3 = new Set(("S P R|S P L|S T R|S K R|S K W|S K Y|S P Y|S K L").split("|"));
  function legal(on) {
    if (!on.length) return true;
    if (on.length === 1) return on[0] !== "NG";
    const k = on.join(" ");
    return on.length === 2 ? ON2.has(k) : on.length === 3 ? ON3.has(k) : false;
  }
  // 一聽到地 第四章第二節：老外少唸一個音節 (different, opera, factory, counselor, -ically …)
  function dropSchwa(ph) {
    const out = ph.slice();
    const vs = x => /\d$/.test(x), st = x => +x.slice(-1);
    for (let i = 1; i < out.length - 1; i++) {
      const p = out[i];
      if (p !== "AH0" && p !== "ER0" && p !== "ER2") continue;
      let j = i - 1; while (j >= 0 && !vs(out[j])) j--;
      const cally = p === "AH0" && out[i - 1] === "K" && out[i + 1] === "L" && out[i + 2] === "IY0" && i + 3 === out.length;
      if (cally && j >= 0 && j < i - 1) { out.splice(i, 1); i--; continue; }      // physically → -cly
      if (j < 0 || st(out[j]) !== 1 || j === i - 1) continue;          // 前面要有重音母音，中間要有子音
      if (p !== "AH0" && vs(out[i + 1]) && st(out[i + 1]) !== 1) { out[i] = "R"; continue; }
      if (p === "AH0" && ["L", "R", "N"].includes(out[i + 1]) && out[i + 2] && vs(out[i + 2]) && st(out[i + 2]) !== 1 && !vs(out[i - 1])) { out.splice(i, 1); i--; }
    }
    return out;
  }
  // 字典寫法：ɚ 後面接母音時寫成 ə·r（general → ㄐㄝ·ㄋㄜ·ㄖㄨㄛ，《超自然拼讀》）
  function splitER(ph) {
    const o = [];
    ph.forEach((p, i) => {
      const nx = ph[i + 1];
      if (p === "ER0" && i > 0 && nx && isV(nx.slice(0, -1)) && !/^I[HY]/.test(nx)) o.push("AH0", "R"); else o.push(p);
    });
    return o;
  }
  function syllabify(ph) { // ph: ["HH","AE1",...]
    const items = ph.map(x => { const m = x.match(/^([A-Z]+)([012])?$/); return { p: m[1], s: m[2] === undefined ? null : +m[2] }; });
    const nuc = []; items.forEach((it, i) => { if (isV(it.p)) nuc.push(i); });
    if (!nuc.length) return [{ onset: items.map(x => x.p), nuc: null, stress: 0, coda: [] }];
    const syl = nuc.map(i => ({ onset: [], nuc: items[i].p, stress: items[i].s || 0, coda: [] }));
    syl[0].onset = items.slice(0, nuc[0]).map(x => x.p);
    for (let k = 0; k < nuc.length - 1; k++) {
      const C = items.slice(nuc[k] + 1, nuc[k + 1]).map(x => x.p);
      let cut = C.length;
      for (let j = 0; j <= C.length; j++) if (legal(C.slice(j))) { cut = j; break; }
      // 書中 sis·ter、bas·ket、six·teen：s 留在前一音節，後面的 p t k 不送氣
      if (C[cut] === "S" && ["P", "T", "K"].includes(C[cut + 1])) cut += 1;
      syl[k].coda = C.slice(0, cut); syl[k + 1].onset = C.slice(cut);
    }
    syl[syl.length - 1].coda = items.slice(nuc[nuc.length - 1] + 1).map(x => x.p);
    return syl;
  }

  /* ---------- mapping ---------- */
  const ON1 = { B:"b",P:"p",M:"m",F:"f",V:"v",D:"d",T:"t",N:"n",L:"l",G:"g",K:"k",HH:"h",JH:"jh",CH:"ch",SH:"sh",ZH:"zz",TH:"th",DH:"dh",S:"s",Z:"z",Y:"i",W:"u",NG:"ng" };
  const CO1 = { B:"bC",P:"pC",M:"mC",F:"fC",V:"v",D:"dC",T:"tC",N:"nC",L:"o",G:"gC",K:"kC",NG:"ng",TH:"th",DH:"dh",S:"sC",Z:"z",ZH:"zz",
                JH:["j","yu"],CH:["q","yu"],SH:["x","yu"],HH:null,Y:"i",W:"u",R:"er" };
  const NUC = { AA:"aa",AO:"aa",AE:"ae",EH:"eh",EY:"ey",AW:"aw",AY:"ai",OW:"ow",UH:"uh",UW:"uw",ER:"er",OY:["o","i"] };

  function onsetTokens(on, ctx) {
    const out = []; let i = 0;
    if (on[0] === "S" && ["P","T","K"].includes(on[1])) {
      out.push("s");
      if (on[1] === "T" && on[2] === "R") { out.push(["zh","u"]); return out; }
      out.push({P:"b",T:"d",K:"g"}[on[1]]); i = 2;
    }
    if (ctx.deasp && i === 0 && on.length) {           // 不送氣：s 後面、或道地唸法的輕音節 (copy → ㄅ, sister → ㄉ, weaken → ㄍ)
      const c = on[0], nx = on[1];
      if (c === "T" && nx === "R") { out.push(["zh","u"]); i = 2; }
      else if (c === "CH") { out.push("jh"); i = 1; }
      else if (c === "P" || c === "T" || c === "K") { out.push({P:"b",T:"d",K:"g"}[c]); i = 1; }
    }
    for (; i < on.length; i++) {
      const c = on[i], nx = on[i + 1];
      if (c === "T" && nx === "R") { out.push(["chh","u"]); i++; continue; }
      if (c === "D" && nx === "R") { out.push(["zh","u"]); i++; continue; }
      if (c === "R") { out.push(["r","u"]); continue; }
      if ((c === "T" || c === "D") && on.length === 1 && ctx.flap) { out.push("flap"); continue; }
      out.push(ON1[c] || "?");
    }
    return out;
  }
  function codaTokens(co) {
    const out = [];
    for (let i = 0; i < co.length; i++) {
      const c = co[i], nx = co[i + 1];
      if (c === "T" && nx === "S") { out.push("c0"); i++; continue; }
      if (c === "D" && nx === "Z") { out.push("z0"); i++; continue; }
      const g = CO1[c];
      if (g === null) continue;
      out.push(g === undefined ? "?" : g);
    }
    return out;
  }
  // 雙母語字典 PA-PHONICS 的發音分類 (音檔標籤) -> 母音符號
  const BOOKCAT = { "ㄝ":"eh","ㄝ一":"ey","ㄝ一ㄥ":"ey","ㄝㄚ":"ae","ㄝㄠ":"aw","一ㄜ":"ih","一ㄥ":"i","微笑一":"iy","ㄚ喉後":"aa","ㄚ喉後ㄥ":"aa",
    "ㄞ":"ai","ㄜ":"e","ㄜㄥ":"e","ㄜㄨ":"ow","ㄨㄜ":"uh","ㄨ、帀ㄨ":"u","ㄛ":"o","ㄛ一":["o","i"],"ㄛㄦ":"o","ㄦ":"er","ㄝㄦ":"eh","一ㄦ":"i","喉後ㄚㄦ":"aa","一ㄨ":"YU" };
  function nucTokens(syl, isLastSyl, opt) {
    const p = syl.nuc, s = syl.stress, co = syl.coda;
    let rHook = co[0] === "R" && p !== "ER";
    let v;
    if (p === "AH") v = (s && co[0] === "L") ? "aa" : "e";                      // dull bulk gulf -> ㄚ♡ (PA-PHONICS p.133)
    else if (p === "IH") v = s ? "ih" : "i";
    else if (p === "IY") v = s ? "iy" : "i";
    else if (p === "AO" && rHook) v = "o";
    else if (p === "UW") v = opt.uwMark ? "uw" : "u";                             // 書中 /u/ 皆寫 ㄨ (ㄨ帀 ≅ ㄨ)
    else v = NUC[p];
    if (rHook && (p === "IH" || p === "IY")) v = "i";
    if (rHook && (p === "UH" || p === "UW")) v = "u";
    const nx = co[0];
    if (nx === "NG" && (p === "AE" || p === "EH" || p === "EY")) v = "ey";      // æŋ ɛŋ -> ㄧᵉ ㄥ (p.46)
    if (nx === "NG" && (p === "IH" || p === "IY")) v = "i";                      // ɪŋ -> ㄧ ㄥ (p.94)
    if (nx === "L" && p === "OW") v = "o";                                       // gold hold -> ㄛ ㄛ (p.214)
    if (syl.onset[syl.onset.length - 1] === "Y" && (p === "UW" || p === "UH")) v = "YU";   // ju -> ㄧ/ㄨ 疊寫 (p.246-250)
    if (opt.book && s) { const b = BOOKCAT[opt.book]; if (b) v = b; }
    return { v, rHook };
  }

  function toSyllableGlyphs(syls, opt) {
    opt = opt || {};
    const res = [];
    for (let k = 0; k < syls.length; k++) {
      const sy = syls[k], prev = syls[k - 1] || (k === 0 && opt.prevSyl ? opt.prevSyl : undefined), next = syls[k + 1];
      const toks = [];
      if (!sy.nuc) { toks.push(...codaTokens(sy.onset)); res.push({ toks, tone: "" }); continue; }
      const flap = !!(prev && prev.nuc && (prev.coda.length === 0 || (prev.coda.length === 1 && (prev.coda[0] === "R" || (opt.native && prev.coda[0] === "N" && sy.onset[0] === "T")))) &&
        sy.stress === 0 && sy.onset.length === 1 && (sy.onset[0] === "T" || sy.onset[0] === "D") &&
        !(sy.nuc === "AH" && sy.coda[0] === "N"));
      // 鼻化音 (button, mountain): T/D + ə + n  -> ㄋ only (道地模式)
      if (opt.native && prev && sy.stress === 0 && sy.nuc === "AH" && sy.coda[0] === "N" && sy.onset.length === 1 && (sy.onset[0] === "T" || sy.onset[0] === "D")) {
        toks.push("nC", ...codaTokens(sy.coda.slice(1)));
        res.push({ toks, syl: sy }); continue;
      }
      const { v, rHook } = sy.nuc ? nucTokens(sy, !next, opt) : {};
      let on = sy.onset;
      if (v === "YU" && on[on.length - 1] === "Y") on = on.slice(0, -1);
      if (opt.book === "ㄨ、帀ㄨ" && on[on.length - 1] === "Y") on = on.slice(0, -1);   // due dew -> ㄉ ㄨ
      const pc = k > 0 && prev && prev.coda.length ? prev.coda[prev.coda.length - 1] : null;
      const deasp = !flap && on.length > 0 && (
        (pc === "S" && ["P","T","K"].includes(on[0])) ||                                   // sis·ter, bas·ket                                   // sis·ter, bas·ket
        (pc && ["K","P","F"].includes(pc) && on[0] === "T" && sy.stress !== 1) ||          // fac·tor, fif·ty, chap·ter
        (opt.native && k > 0 && sy.stress !== 1 && ["P","T","K","CH"].includes(on[0])));   // 道地：輕音節的 p t k tʃ 不送氣
      if (on[0] === "SH" && pc === "N" && opt.native) on = ["CH", ...on.slice(1)];         // mansion, mention → ㄑ (一聽到地 第四章)
      toks.push(...onsetTokens(on, { flap, deasp: deasp && !(on[0] === "CH" && !opt.native) }));
      // syllabic l : ə + l at coda -> ㄛ
      if (sy.nuc === "AH" && sy.stress === 0 && sy.coda[0] === "L") {
        toks.push("o", ...codaTokens(sy.coda.slice(1)));
        res.push({ toks, syl: sy }); continue;
      }
      toks.push(v === "YU" ? ["i", "u"] : v);
      let co = sy.coda;
      // 書中寫法：all ball call → ㄚ♡ (不寫 ㄛ)；bulk gulf pulse → ㄚ♡ (不寫 ㄛ)；dull doll 仍寫 ㄛ
      if (sy.nuc === "AO" && co[0] === "L" && (co.length === 1 || (co.length === 2 && co[1] === "Z"))) co = co.slice(1);
      if (sy.nuc === "AH" && sy.stress && co[0] === "L" && co.length > 1) co = co.slice(1);
      if (rHook && v !== "er") { toks.push("er"); co = co.slice(1); } else if (v === "er" && co[0] === "R") co = co.slice(1);
      toks.push(...codaTokens(co));
      res.push({ toks, syl: sy });
    }
    // tone pattern
    let pi = syls.findIndex(s => s.stress === 1);
    if (pi < 0) pi = syls.findIndex(s => s.stress === 2);
    if (pi < 0 && syls.length === 1) pi = 0;
    res.forEach((r, i) => { r.tone = i === pi ? (i === res.length - 1 ? "4" : "1") : "•"; });
    if (syls.length === 1) res[0].tone = "4";
    return res;
  }

  /* ---------- KK display ---------- */
  const KKV = { AA:"ɑ",AO:"ɔ",AE:"æ",EH:"ɛ",EY:"e",IH:"ɪ",IY:"i",UH:"ʊ",UW:"u",OW:"o",AW:"aʊ",AY:"aɪ",OY:"ɔɪ" };
  const KKC = { B:"b",CH:"tʃ",D:"d",DH:"ð",F:"f",G:"g",HH:"h",JH:"dʒ",K:"k",L:"l",M:"m",N:"n",NG:"ŋ",P:"p",R:"r",S:"s",SH:"ʃ",T:"t",TH:"θ",V:"v",W:"w",Y:"j",Z:"z",ZH:"ʒ" };
  function kkOf(syls) {
    const multi = syls.length > 1;
    return syls.map(sy => {
      let s = multi ? (sy.stress === 1 ? "ˋ" : sy.stress === 2 ? "ˏ" : "") : "";
      s += sy.onset.map(c => KKC[c]).join("");
      if (sy.nuc) {
        if (sy.nuc === "AH" && sy.stress === 0 && sy.coda[0] === "L") return s + "l̩" + sy.coda.slice(1).map(c => KKC[c]).join("");
        s += sy.nuc === "AH" ? (sy.stress ? "ʌ" : "ə") : sy.nuc === "ER" ? (sy.stress ? "ɝ" : "ɚ") : KKV[sy.nuc];
      }
      return s + sy.coda.map(c => KKC[c]).join("");
    }).join("");
  }

  /* ---------- KK / IPA input parser ---------- */
  const KKIN = [["aɪ","AY"],["aʊ","AW"],["ɔɪ","OY"],["tʃ","CH"],["dʒ","JH"],["eɪ","EY"],["oʊ","OW"],["ɑ","AA"],["ɒ","AA"],["ɔ","AO"],["ə","AH"],["ʌ","AH"],["ɚ","ER"],["ɝ","ER"],["ɜ","ER"],
    ["ɛ","EH"],["e","EY"],["æ","AE"],["ɪ","IH"],["ʊ","UH"],["o","OW"],["i","IY"],["u","UW"],["a","AA"],["!","SYL_L"],["l̩","SYL_L"],["n̩","SYL_N"],["b","B"],["p","P"],["m","M"],["f","F"],["v","V"],["d","D"],["t","T"],["ɾ","T"],
    ["n","N"],["l","L"],["ɡ","G"],["g","G"],["k","K"],["h","HH"],["ʃ","SH"],["ʒ","ZH"],["θ","TH"],["ð","DH"],["s","S"],["z","Z"],["j","Y"],["y","Y"],["w","W"],["r","R"],["ɹ","R"],["ŋ","NG"]];
  function parseKK(str) {
    str = str.replace(/[\[\]\/\s.ːː:]/g, "").normalize("NFC");
    const out = []; let mark = null, any = false; let i = 0;
    while (i < str.length) {
      const ch = str[i];
      if ("ˋ`'ˈ".includes(ch)) { mark = 1; any = true; i++; continue; }
      if ("ˏ,ˌ".includes(ch)) { mark = 2; any = true; i++; continue; }
      let hit = null;
      for (const [k, v] of KKIN) if (str.startsWith(k, i)) { hit = [k, v]; break; }
      if (!hit) return null;
      i += hit[0].length;
      const [k, v] = hit;
      const tag = (p, ipa) => { if (mark !== null) { out.push(p + mark); mark = null; } else out.push(p + "?" + ipa); };
      if (v === "SYL_L") { tag("AH", "ə"); out.push("L"); continue; }
      if (v === "SYL_N") { tag("AH", "ə"); out.push("N"); continue; }
      if (isV(v)) {
        if (v === "ER" && k === "ɝ") tag("ER", "ɝ");
        else if (v === "AH" && k === "ʌ") tag("AH", "ʌ");
        else tag(v, k);
      } else out.push(v);
    }
    // resolve unmarked vowels
    const vowelsIdx = out.map((x, j) => x.includes("?") || /\d$/.test(x) ? j : -1).filter(j => j >= 0);
    let hasPrimary = out.some(x => /1$/.test(x));
    for (const j of vowelsIdx) {
      if (!out[j].includes("?")) continue;
      const [p, ipa] = out[j].split("?");
      let s = 0;
      if (!any && !hasPrimary && (vowelsIdx.length === 1 || ipa === "ʌ" || ipa === "ɝ")) { s = 1; hasPrimary = true; }
      out[j] = p + s;
    }
    if (!out.some(x => /1$/.test(x))) { const j = vowelsIdx[0]; if (j !== undefined) out[j] = out[j].replace(/\d$/, "1"); }
    return out;
  }

  /* ---------- dictionary ---------- */
  const DICT = new Map();
  function loadDict(text) {
    for (const line of text.split("\n")) {
      const sp = line.indexOf(" ");
      if (sp < 0) continue;
      DICT.set(line.slice(0, sp), line.slice(sp + 1));
    }
    return DICT.size;
  }
  function lookup(word) {
    const w = word.toLowerCase().replace(/[’]/g, "'");
    const enc = DICT.get(w);
    if (!enc) return null;
    return [...enc].map(c => CODES[c]);
  }

  function prepSyls(ph, opt) {
    const syls = syllabify(opt && opt.native ? dropSchwa(ph) : splitER(ph));
    // 道地：-cally / -bly 的子音歸前一音節 (basically → ㄅㄧᵉ·ㄙㄜㄎ″·ㄌㄧ)
    const L = syls.length;
    if (opt && opt.native && L > 1) {
      const z = syls[L - 1];
      if (z.onset.length === 2 && z.onset[1] === "L" && z.nuc === "IY" && !z.coda.length) syls[L - 2].coda.push(z.onset.shift());
    }
    return syls;
  }
  function convertPhones(ph, opt) {
    const syls = prepSyls(ph, opt);
    return { syls, kk: kkOf(syls), out: toSyllableGlyphs(syls, opt) };
  }

  /* ---------- 句子模式（依《童謠開星門》：連音、弱讀、句子語調） ---------- */
  const WEAK = { a:"AH0", an:"AH0 N", the:"DH AH0", to:"T AH0", of:"AH0 V", and:"AH0 N D", as:"AH0 Z", at:"AH0 T",
    for:"F ER0", from:"F R AH0 M", can:"K AH0 N", some:"S AH0 M", was:"W AH0 Z", them:"DH AH0 M", but:"B AH0 T", or:"ER0" };
  const FUNC = new Set(("a an the to of and as at for from can some was were is am are be been or but my your his her its our their " +
    "him them us me he she it we they i than that with by do does did has have had will would shall should could may might must").split(" "));
  // items: [{w, ph, opt, end}] ; end = true at sentence end (. ! ? ;)
  function convertSentence(items) {
    const W = items.map((it, i) => {
      const lw = it.w.toLowerCase().replace(/’/g, "'");
      const fn = FUNC.has(lw) && !it.end;
      let ph = it.ph;
      if (fn && WEAK[lw] && !it.own) {
        ph = WEAK[lw].split(" ");
        const nx = items[i + 1];
        if (lw === "the" && nx && nx.ph && isV(nx.ph[0])) ph = ["DH", "IY0"];   // the apple
        if (lw === "a" && nx && nx.ph && isV(nx.ph[0])) ph = ["AH0", "N"];       // 不會發生，保險
      }
      if (fn) ph = ph.map(p => isV(p.slice(0, -1)) ? p.slice(0, -1) + "0" : p);
      const syls = prepSyls(ph, it.opt);
      if (!fn && syls.length === 1 && syls[0].nuc && !syls[0].stress) syls[0].stress = 1;   // in、on 等實詞單音節照重讀寫（in → ㄜ一）
      return { lw, fn, syls, link: false };
    });
    // 連音：尾子音 + 下一個字的母音開頭 → 子音歸下一個字
    for (let i = 0; i + 1 < W.length; i++) {
      if (items[i].end || items[i].brk) continue;
      const a = W[i].syls[W[i].syls.length - 1], b = W[i + 1].syls[0];
      if (!a || !b || !a.nuc || !b.nuc) continue;
      const c = a.coda[a.coda.length - 1];
      if (!c) continue;
      if (!b.onset.length && !["R", "NG", "HH"].includes(c) && !(c === "L" && (a.nuc === "AO" || (a.nuc === "AH" && a.stress === 0)))) {
        b.onset = [a.coda.pop()]; W[i + 1].link = true;
      } else if (b.onset.length === 1 && b.onset[0] === "Y" && (c === "T" || c === "D") && a.coda.length === 1) {
        a.coda.pop(); b.onset = [c === "T" ? "CH" : "JH", "Y"]; W[i + 1].link = true;     // what you → ㄑ
      }
    }
    return W.map((x, i) => {
      const opt = Object.assign({}, items[i].opt, x.link && i > 0 ? { prevSyl: W[i - 1].syls[W[i - 1].syls.length - 1] } : {});
      const out = toSyllableGlyphs(x.syls, opt);
      // 句子語調：虛詞輕讀 •；實詞重音 1，重音後的 ɚ、l̩、i、開音節延續 1；句尾 4
      let pi = x.syls.findIndex(s => s.stress === 1);
      if (pi < 0) pi = x.syls.findIndex(s => s.stress === 2);
      if (pi < 0) pi = 0;
      out.forEach((r, k) => {
        const sy = x.syls[k];
        if (x.fn) r.tone = "•";
        else if (k === pi) r.tone = items[i].end ? "4" : "1";
        else if (k > pi && !items[i].end && sy.nuc && (sy.nuc === "ER" || sy.nuc === "IY" || (sy.nuc === "AH" && sy.coda[0] === "L") || !sy.coda.length)) r.tone = "1";
        else r.tone = "•";
      });
      return { syls: x.syls, kk: kkOf(x.syls), out, link: x.link, weak: x.fn };
    });
  }

  root.SoR = { BOOKCAT, G, CODES, convertSentence, FUNC, syllabify, toSyllableGlyphs, kkOf, parseKK, loadDict, lookup, convertPhones, DICT };
})(typeof window !== "undefined" ? window : globalThis);
