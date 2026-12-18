// Burmese QA for one injected composition, in the same headless Chrome HyperFrames renders with (library/brain/my/qa.py
// runs this; read its doc). Loads index.html, seeks the composition's GSAP timeline to each time and reports, for every
// Burmese run on screen: the face it really draws in, letter-spacing, dotted-circle risks, and stacked marks cut off by a
// box that clips (overflow hidden / clip-path) or by the frame edge. Prints one JSON object.
//   node qa.mjs <puppeteer-core dir> <chrome> <index.html> <times comma list> [--shots outdir]
import { createRequire } from "module";
const [, , PUP, CHROME, PAGE, TIMES, ...rest] = process.argv;
const require = createRequire(import.meta.url);
const puppeteer = require(PUP);
const shots = rest[0] === "--shots" ? rest[1] : null;

const browser = await puppeteer.launch({ executablePath: CHROME, headless: true, args: ["--allow-file-access-from-files", "--autoplay-policy=no-user-gesture-required"] });
const page = await browser.newPage();
await page.evaluateOnNewDocument(() => { window.__timelines = window.__timelines || {}; });   // styles that assume the renderer made it
const errors = [];
page.on("pageerror", (e) => errors.push(String(e.message || e).slice(0, 200)));
const size = await (async () => {
  await page.goto("file://" + PAGE, { waitUntil: "load", timeout: 60000 });
  return page.evaluate(() => {
    const r = document.querySelector("[data-composition-id]") || document.body;
    return { w: +r.getAttribute("data-width") || r.offsetWidth || 1080, h: +r.getAttribute("data-height") || r.offsetHeight || 1920 };
  });
})();
await page.setViewport({ width: size.w, height: size.h });
await page.reload({ waitUntil: "load", timeout: 60000 });
await page.waitForFunction(() => window.__auraiMyReady === true || !document.querySelector("script[data-aurai-my]"), { timeout: 20000 }).catch(() => errors.push("fixer never reported ready"));
await page.evaluate(() => document.fonts && document.fonts.ready);

const out = { size, injected: false, times: [], errors };
for (const t of TIMES.split(",").map(Number)) {
  const r = await page.evaluate(async (t) => {
    const TL = window.__timelines || {};
    const root = document.querySelector("[data-composition-id]");
    const tl = (root && TL[root.getAttribute("data-composition-id")]) || Object.values(TL)[0];
    if (tl && tl.seek) { tl.pause(); tl.seek(t, false); }
    for (const v of document.querySelectorAll("video")) { try { v.currentTime = Math.max(0, t - (+v.getAttribute("data-start") || 0)); } catch (e) {} }
    await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
    const MY = /[က-႟]/, DEP = /^[ါ-ှၖ-ၙၞ-ၠၢ-ၤၧ-ၭၱ-ၴႂ-ႍႏႚ-ႝ]/;
    const W = root ? root.offsetWidth : innerWidth, H = root ? root.offsetHeight : innerHeight;
    // HyperFrames shows a clip only inside its data-start/data-duration (this page runs without the player): honour that,
    // with nested compositions' times relative to their own start.
    const live = (el) => { let off = 0; const chain = []; for (let e = el; e && e.nodeType === 1; e = e.parentElement) chain.unshift(e);
      for (const e of chain) { if (e === root || !e.hasAttribute("data-start")) continue; const s = +e.getAttribute("data-start") || 0, d = +e.getAttribute("data-duration");
        if (t < off + s - 1e-3 || (d > 0 && t >= off + s + d)) return false; if (e.hasAttribute("data-composition-id")) off += s; } return true; };
    const shown = (el) => { if (!live(el)) return false; for (let e = el; e && e.nodeType === 1; e = e.parentElement) { const c = getComputedStyle(e); if (c.display === "none" || c.visibility === "hidden" || +c.opacity < 0.05) return false; } return true; };
    const runs = [], problems = [];
    // text nodes with Burmese that are NOT inside <my-t> (the fixer missed them) and dotted-circle risks
    const tw = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    let n;
    while ((n = tw.nextNode())) {
      if (!MY.test(n.nodeValue) || !n.parentElement || ["SCRIPT", "STYLE", "TITLE"].includes(n.parentElement.nodeName)) continue;
      if (!shown(n.parentElement)) continue;
      if (DEP.test(n.nodeValue)) problems.push({ kind: "dotted", text: n.nodeValue.slice(0, 20) });
      if (!n.parentElement.closest("my-t") && !(n.parentElement.closest("svg"))) problems.push({ kind: "unwrapped", text: n.nodeValue.slice(0, 20) });
    }
    for (const el of document.querySelectorAll("my-t")) {
      if (!shown(el)) continue;
      const rng = document.createRange(); rng.selectNodeContents(el);
      const rects = [...rng.getClientRects()].filter((q) => q.width > 1 && q.height > 1);
      if (!rects.length) continue;
      const cs = getComputedStyle(el), fs = parseFloat(cs.fontSize);
      const fam = cs.fontFamily.split(",")[0].replace(/['"]/g, "").trim();
      const loaded = document.fonts ? document.fonts.check(`${cs.fontWeight} ${fs}px '${fam}'`, "က") : true;
      const box = rects.reduce((a, q) => ({ l: Math.min(a.l, q.left), t: Math.min(a.t, q.top), r: Math.max(a.r, q.right), b: Math.max(a.b, q.bottom) }), { l: 1e9, t: 1e9, r: -1e9, b: -1e9 });
      const text = el.textContent.trim();
      const run = { text: text.slice(0, 40), font: fam, loaded, size: Math.round(fs), ls: cs.letterSpacing, box: [box.l, box.t, box.r, box.b].map(Math.round) };
      if (!fam.startsWith("AURAi MY")) problems.push({ kind: "font", text: run.text, font: fam });
      if (!loaded) problems.push({ kind: "font-not-loaded", text: run.text, font: fam });
      if (cs.letterSpacing !== "normal" && Math.abs(parseFloat(cs.letterSpacing)) > 0.01) problems.push({ kind: "tracking", text: run.text, ls: cs.letterSpacing });
      // stacked marks reach ~0.3 em above and below the content box of a tight font: anything clipping that band cuts them
      const ink = { l: box.l, t: box.t - 0.05 * fs, r: box.r, b: box.b + 0.05 * fs };
      for (let a = el.parentElement; a && a !== document.body; a = a.parentElement) {
        const c = getComputedStyle(a);
        const clips = (c.overflow !== "visible" && c.overflow !== "") || (c.clipPath && c.clipPath !== "none");
        if (!clips) continue;
        const q = a.getBoundingClientRect();
        if (q.width < 2 || q.height < 2) continue;
        const cut = { top: q.top - ink.t, bottom: ink.b - q.bottom, left: q.left - ink.l, right: ink.r - q.right };
        const worst = Object.entries(cut).filter(([, v]) => v > 2);
        if (worst.length && ink.b > q.top && ink.t < q.bottom && ink.r > q.left && ink.l < q.right)
          problems.push({ kind: "clipped", text: run.text, by: (a.id ? "#" + a.id : a.className ? "." + String(a.className).split(" ")[0] : a.nodeName), cut: Object.fromEntries(worst.map(([k, v]) => [k, Math.round(v)])) });
        break;
      }
      if (box.l < -1 || box.r > W + 1) problems.push({ kind: "off-frame", text: run.text, box: run.box });
      runs.push(run);
    }
    // ink overlap (a warning, not a fail): the real ink of two text pieces on screen touching, with Burmese in at least one.
    // Measured from the glyphs (canvas actualBoundingBox), not the line boxes, so a tall Burmese line box doesn't count.
    const cv = document.createElement("canvas").getContext("2d"), pieces = [];
    const tw2 = document.createTreeWalker(root || document.body, NodeFilter.SHOW_TEXT);
    let m2, k = 0;
    while ((m2 = tw2.nextNode())) {
      const el = m2.parentElement, txt = m2.nodeValue;
      if (!el || !txt.trim() || ["SCRIPT", "STYLE", "TITLE"].includes(el.nodeName) || el.closest("svg") || !shown(el)) continue;
      const cs = getComputedStyle(el), fs = parseFloat(cs.fontSize);
      if (!(fs > 4)) continue;
      cv.font = `${cs.fontStyle} ${cs.fontWeight} ${fs}px ${cs.fontFamily}`;
      const mt = cv.measureText(txt.trim());
      const fa = mt.fontBoundingBoxAscent, fd = mt.fontBoundingBoxDescent;
      const rg = document.createRange(); rg.selectNodeContents(m2);
      for (const q of rg.getClientRects()) {
        if (q.width < 1 || q.height < 1 || q.right < 0 || q.left > W || q.bottom < 0 || q.top > H) continue;
        const sc = q.height / ((fa + fd) || q.height), base = q.bottom - fd * sc;
        pieces.push({ k, my: MY.test(txt), fs: fs * sc, text: txt.trim().slice(0, 24), l: q.left, r: q.right,
                      t: base - mt.actualBoundingBoxAscent * sc, b: base + mt.actualBoundingBoxDescent * sc, base });
      }
      k++;
    }
    const warnings = [];
    for (let i = 0; i < pieces.length && warnings.length < 12; i++) for (let j = i + 1; j < pieces.length; j++) {
      const a = pieces[i], b = pieces[j];
      if (a.k === b.k || !(a.my || b.my)) continue;
      const e = 0.04 * Math.min(a.fs, b.fs), ox = Math.min(a.r, b.r) - Math.max(a.l, b.l), oy = Math.min(a.b, b.b) - Math.max(a.t, b.t);
      if (ox > e && oy > e) warnings.push({ kind: Math.abs(a.base - b.base) < 0.3 * Math.min(a.fs, b.fs) ? "ink-overlap-same-line" : "ink-overlap",
                                           text: a.text, other: b.text, overlap: [Math.round(ox), Math.round(oy)] });
    }
    return { t, runs, problems, warnings };
  }, t);
  out.injected = await page.evaluate(() => !!document.querySelector("script[data-aurai-my]"));
  if (shots) await page.screenshot({ path: `${shots}/qa-${String(t).replace(".", "_")}.png` });
  out.times.push(r);
}
await browser.close();
console.log(JSON.stringify(out));
