/* AURAi in English and Myanmar (the owner 2026-11-09: "make everything on our app both language available, myanmar and english").
 * One language per account, kept in localStorage "aurai-lang" ("en" | "my"); the main app and the Preview player read it
 * (same origin). Modelled on AURAi's web/src/i18n.ts: the English text IS the key, a line with no Myanmar yet stays English.
 *
 * The Studio's front-end logic is left as written. Instead of editing ~1,000 strings in place, this file translates what the
 * page shows: every text node and every title / placeholder / aria-label whose whole text is a known English line.
 * Lines with numbers or names in them are keys with {gaps}: "Send {n} edits" matches "Send 2 edits".
 * The creator's own words (captions, transcript, titles, anything typed) are never touched: see SKIP.
 * Code that builds a sentence out of pieces calls t("…") itself. */
(function () {
  const KEY = "aurai-lang";
  let lang = "en";
  try { lang = localStorage.getItem(KEY) === "my" ? "my" : "en"; } catch {}
  const MY = window.__AURAI_MY || {};
  const root = document.documentElement;
  root.lang = lang === "my" ? "my" : "en"; root.dataset.lang = lang;

  // keys with {gaps} become patterns; longest first so "Send {n} edits now" wins over "Send {n} edits"
  const esc = s => s.replace(/[.*+?^$()|[\]\\]/g, "\\$&");
  const NOPAT = new Set(window.__AURAI_NOPAT || []);
  const PAT = Object.keys(MY).filter(k => /\{\w+\}/.test(k) && !NOPAT.has(k)).sort((a, b) => b.length - a.length).map(k => {
    // a gap glued to a word ("edit{2}") is an English plural or ending and may be empty ("Send 1 edit")
    const names = []; const src = k.split(/(\{\w+\})/).map((p, i, all) => { const m = /^\{(\w+)\}$/.exec(p); if (m) { names.push(m[1]); return /[A-Za-z]$/.test(all[i - 1] || "") ? "(.*?)" : "(.+?)"; } return esc(p); }).join("");
    return { re: new RegExp("^" + src + "$", "s"), names, to: MY[k] };
  });
  const fill = (s, v) => v ? s.replace(/\{(\w+)\}/g, (m, k) => (k in v ? String(v[k]) : m)) : s;
  function look(s) {
    if (MY[s] != null) return MY[s];
    for (const p of PAT) { const m = p.re.exec(s); if (m) { const v = {}; p.names.forEach((n, i) => { v[n] = m[i + 1]; }); return fill(p.to, v); } }
    return null;
  }
  /** t("Version {n}", {n: 3}): the Myanmar line when the account is Myanmar, else the English */
  function t(s, v) { return fill(lang === "my" ? (MY[s] != null ? MY[s] : s) : s, v); }
  // one language per account (the owner 2026-11-09): the app's words AND the videos. The Studio's own "language" setting (its
  // normal /api/config field: transcription, captions, hook and on-screen words) follows the app language.
  async function setLang(l) {
    l = l === "my" ? "my" : "en"; if (l === lang) return;
    try { await fetch("/api/config", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ language: l }) }); } catch {}
    try { localStorage.setItem(KEY, l); } catch {}
    (window.top || window).location.reload();
  }
  window.t = t; window.auraiLang = () => lang; window.setAuraiLang = setLang;
  // Myanmar dates (Chrome has no Myanmar month or weekday names); English keeps en-GB
  const MON = ["ဇန်နဝါရီ", "ဖေဖော်ဝါရီ", "မတ်", "ဧပြီ", "မေ", "ဇွန်", "ဇူလိုင်", "ဩဂုတ်", "စက်တင်ဘာ", "အောက်တိုဘာ", "နိုဝင်ဘာ", "ဒီဇင်ဘာ"];
  const DAY = ["တနင်္ဂနွေ", "တနင်္လာ", "အင်္ဂါ", "ဗုဒ္ဓဟူး", "ကြာသပတေး", "သောကြာ", "စနေ"];
  const part = h => (h < 12 ? "နံနက်" : h < 16 ? "နေ့လယ်" : h < 19 ? "ညနေ" : "ည");
  window.auraiDate = (d, o = { day: "numeric", month: "short" }) => {
    if (lang !== "my") return d.toLocaleString("en-GB", o);
    const ps = new Intl.DateTimeFormat("en-US", { ...o, hour12: true }).formatToParts(d), time = ps.some(p => p.type === "dayPeriod");
    const s = ps.map(p => p.type === "month" && !/numeric|2-digit/.test(String(o.month)) ? MON[d.getMonth()] : p.type === "weekday" ? DAY[d.getDay()] : p.type === "dayPeriod" ? "" : p.type === "literal" ? p.value.replace(/,/g, "၊") : p.value).join("").replace(/\s+/g, " ").trim();
    return time ? part(d.getHours()) + " " + s : s;
  };
  if (lang !== "my") return;

  // the creator's own words, and anything they type, stay as they are
  const SKIP = "script,style,textarea,input,select option[data-v],[contenteditable],[data-notr],.ev,.capW,#tList,.dChip,.tlLab,.sgRow .sgText,.pickBtn #pickTitle,#railProj span,.pTi,.pt > div,.ws,.htxt,.hword > .small.muted,.hvL,.hk,.cw,.capv,.opt,.slot > div > .small.dim,.notr";
  const ATTR = ["title", "placeholder", "aria-label"];
  const skipped = el => { try { return !!(el && el.closest && el.closest(SKIP)); } catch { return false; } };
  // what this file wrote last into each node: writing it again would only start another mutation (a line whose
  // Myanmar keeps English words, "Edit" → "Edit", would loop forever)
  const wrote = new WeakMap();
  function doText(n) {
    const raw = n.nodeValue; if (!raw || !/[A-Za-z]/.test(raw) || wrote.get(n) === raw) return;
    const s = raw.trim(); const to = look(s); if (to == null || to === s) return;
    const lead = raw.slice(0, raw.indexOf(s)), tail = raw.slice(raw.indexOf(s) + s.length), next = lead + to + tail;
    wrote.set(n, next); n.nodeValue = next;
  }
  function doAttrs(el) {
    for (const a of ATTR) {
      const v = el.getAttribute && el.getAttribute(a); if (!v || !/[A-Za-z]/.test(v)) continue;
      const w = wrote.get(el) || {}; if (w[a] === v) continue;
      const to = look(v.trim()); if (to == null || to === v.trim()) continue;
      w[a] = to; wrote.set(el, w); el.setAttribute(a, to);
    }
  }
  // a heading with an accent word ("Your <em>videos</em>") is one line split over two text nodes: its key is the HTML
  const INLINE = /^(EM|B|STRONG|I|KBD|BR)$/, htmlDone = new WeakSet();
  function doHtml(el) {
    if (!el.firstElementChild || htmlDone.has(el) || ![...el.children].every(c => INLINE.test(c.tagName) && !c.firstElementChild)) return false;
    const k = el.innerHTML.trim(); const to = MY[k]; if (to == null || to === k) return false;
    htmlDone.add(el); el.innerHTML = to; return true;
  }
  const inHtml = n => { const p = n.parentElement; return !!p && (htmlDone.has(p) || (p.parentElement && htmlDone.has(p.parentElement))); };
  // labels the app puts on the creator's own words (a pause's tooltip in the transcript, an input's placeholder) are app
  // text: only a whole known English line is swapped, so a creator's own title never matches. [data-notr] stays as it is.
  const NOATTR = "[data-notr],.notr";
  const attrsOk = el => { try { return !(el.closest && el.closest(NOATTR)); } catch { return false; } };
  function attrsAll(node) {
    if (node.nodeType !== 1) return;
    if (attrsOk(node)) doAttrs(node);
    if (node.querySelectorAll) node.querySelectorAll("[title],[placeholder],[aria-label]").forEach(el => { if (attrsOk(el)) doAttrs(el); });
  }
  function walk(node) {
    if (node.nodeType === 3) { if (!skipped(node.parentElement) && !inHtml(node)) doText(node); return; }
    if (node.nodeType === 1 && skipped(node)) { attrsAll(node); return; }
    if (node.nodeType !== 1) return;
    attrsAll(node);
    doAttrs(node); if (doHtml(node)) return;
    const tw = document.createTreeWalker(node, NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT, { acceptNode: x => x.nodeType === 1 && x.matches(SKIP) ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT });
    let x; while ((x = tw.nextNode())) { if (x.nodeType === 3) { if (!inHtml(x)) doText(x); } else { doAttrs(x); doHtml(x); } }
  }
  window.auraiTranslate = walk;
  // the leftover-English scan (verification): every visible text or label on this page still in English, outside the
  // creator's own words. Brand and style names, numbers and file names are expected to stay English.
  window.auraiUntranslated = (rootEl = document.body) => {
    const out = new Map(), vis = el => { const r = el.getClientRects(); return r.length && getComputedStyle(el).visibility !== "hidden"; };
    const tw = document.createTreeWalker(rootEl, NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT, { acceptNode: x => x.nodeType === 1 && x.matches(SKIP) ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT });
    let x; while ((x = tw.nextNode())) {
      if (x.nodeType === 3) { const s = x.nodeValue.trim(); if (/[A-Za-z]{2}/.test(s) && x.parentElement && vis(x.parentElement)) out.set(s, (out.get(s) || 0) + 1); }
      else for (const a of ATTR) { const v = x.getAttribute(a); if (v && /[A-Za-z]{2}/.test(v)) out.set("@" + a + ": " + v, (out.get("@" + a + ": " + v) || 0) + 1); }
    }
    rootEl.querySelectorAll(SKIP).forEach(sk => [sk, ...sk.querySelectorAll("[title],[placeholder],[aria-label]")].forEach(el => {
      if (!attrsOk(el)) return;
      for (const a of ATTR) { const v = el.getAttribute(a); if (v && /[A-Za-z]{2}/.test(v)) out.set("@" + a + ": " + v, (out.get("@" + a + ": " + v) || 0) + 1); }
    }));
    return [...out.keys()];
  };
  const start = () => {
    document.title = look(document.title) || document.title;
    walk(document.body);
    new MutationObserver(ms => {
      for (const m of ms) {
        if (m.type === "childList") m.addedNodes.forEach(walk);
        else if (m.type === "characterData") { if (!skipped(m.target.parentElement) && !inHtml(m.target)) doText(m.target); }
        else if (m.type === "attributes" && attrsOk(m.target)) doAttrs(m.target);
      }
    }).observe(document.body, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ATTR });
  };
  if (document.body) start(); else document.addEventListener("DOMContentLoaded", start);
})();
