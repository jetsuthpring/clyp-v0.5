// custom_frames.mjs <composition folder | index.html> [--step 2] [--json out.json]
// The words-on-graphics check for animations made for their lines (custom_scenes.py), in ANY template's page.
// Plays the page in a headless browser and, every `step` frames inside each custom scene (.clyp-cs), checks that no word
// the template shows (its captions, labels, any visible text outside the scene) touches what the scene draws, including
// mid-tween. Clear air: closer than 1.2 % of the frame height counts as touching (the owner 2026-11-19: "make sure u avoide
// those motion /animation error"). A scene with a ground that covers part of the frame is a card: words may sit fully
// inside it or fully outside it, never across its edge or under it. And the scene is the line's one picture: anything of
// the template's own drawn over it (a picture or card left in for that line) is a clash too. Prints one line per clash,
// exits 1 when there is any.
// Visibility follows the page's own timeline and its data-start/data-duration and data-in/data-out windows (the
// HyperFrames runtime isn't loaded here), so a word only counts while it is really on screen.
import { createRequire } from "module";
import fs from "fs";
import path from "path";
import os from "os";

const require = createRequire(import.meta.url);
function findPkg(name) {
  const r = path.join(os.homedir(), ".npm/_npx");
  if (!fs.existsSync(r)) return null;
  for (const d of fs.readdirSync(r)) { const p = path.join(r, d, "node_modules", name); if (fs.existsSync(path.join(p, "package.json"))) return p; }
  return null;
}
function findChrome() {
  const base = path.join(os.homedir(), ".cache/hyperframes/chrome"); const out = [];
  const walk = (d) => { for (const f of fs.readdirSync(d, { withFileTypes: true })) { const p = path.join(d, f.name); if (f.isDirectory()) walk(p); else if (f.name === "chrome-headless-shell") out.push(p); } };
  if (fs.existsSync(base)) walk(base);
  return out.sort().pop();
}
const args = process.argv.slice(2);
let page = args[0];
if (!page) { console.error("usage: custom_frames.mjs <composition folder | index.html> [--step 2] [--json out.json]"); process.exit(2); }
if (fs.existsSync(page) && fs.statSync(page).isDirectory()) page = path.join(page, "index.html");
const step = Number(args.includes("--step") ? args[args.indexOf("--step") + 1] : 2);
const jsonOut = args.includes("--json") ? args[args.indexOf("--json") + 1] : null;
const html = fs.readFileSync(page, "utf8");
if (!html.includes("clyp-cs")) { console.log("PASS no custom scenes in this page"); process.exit(0); }
const ppath = findPkg("puppeteer-core");
if (!ppath) { console.error("puppeteer-core not found (run any npx hyperframes command once)"); process.exit(2); }
const puppeteer = require(ppath);
const browser = await puppeteer.launch({ executablePath: findChrome(), headless: true, args: ["--allow-file-access-from-files", "--disable-gpu", "--hide-scrollbars"] });
const pg = await browser.newPage();
const gsapLocal = (() => { const r = path.join(os.homedir(), ".npm/_npx"); if (!fs.existsSync(r)) return null;
  for (const d of fs.readdirSync(r)) { const v = path.join(r, d, "node_modules/hyperframes/dist/vendor/npm");
    if (!fs.existsSync(v)) continue; for (const g of fs.readdirSync(v)) if (g.startsWith("gsap@")) { const f = path.join(v, g, "dist/gsap.min.js"); if (fs.existsSync(f)) return f; } }
  const f = findPkg("gsap"); return f && fs.existsSync(path.join(f, "dist/gsap.min.js")) ? path.join(f, "dist/gsap.min.js") : null; })();
await pg.setRequestInterception(true);
pg.on("request", (rq) => {
  const u = rq.url();
  if (/gsap(@[\d.]+)?\/dist\/gsap(\.min)?\.js/.test(u) && gsapLocal) return rq.respond({ status: 200, contentType: "application/javascript", body: fs.readFileSync(gsapLocal, "utf8") });
  if (/\.(mp4|m4a|mov|webm|wav|mp3)(\?|$)/i.test(u)) return rq.respond({ status: 404, body: "" });
  rq.continue();
});
const w = /data-width="(\d+)"/.exec(html), h = /data-height="(\d+)"/.exec(html);
await pg.setViewport({ width: w ? Number(w[1]) : 1080, height: h ? Number(h[1]) : 1920, deviceScaleFactor: 1 });
pg.on("pageerror", (e) => console.error("pageerror:", e.message));
await pg.goto((await import("node:url")).pathToFileURL(path.resolve(page)).href, { waitUntil: "domcontentloaded", timeout: 120000 });
await pg.waitForFunction(() => !!(window.__timelines && (window.__timelines.main || Object.values(window.__timelines)[0])), { timeout: 60000, polling: 200 });

const res = await pg.evaluate((step) => {
  const tl = window.__timelines.main || Object.values(window.__timelines)[0];
  const root = document.querySelector("[data-composition-id]") || document.body;
  const W = Number(root.dataset.width || innerWidth), H = Number(root.dataset.height || innerHeight);
  const fpsS = String(root.dataset.fps || "30"); const fps = fpsS.includes("/") ? Number(fpsS.split("/")[0]) / Number(fpsS.split("/")[1]) : Number(fpsS);
  const scenes = [...document.querySelectorAll(".clyp-cs")];
  const inWin = (e, t) => {
    const d = e.dataset;
    if (d.start != null && d.duration != null && e !== root && !(t >= Number(d.start) && t < Number(d.start) + Number(d.duration))) return false;
    if (d.in != null && d.out != null && !(t >= Number(d.in) && t < Number(d.out))) return false;
    return true;
  };
  const eff = (el, t) => {
    let o = 1;
    for (let e = el; e && e !== document.documentElement; e = e.parentElement) {
      if (e.dataset && !inWin(e, t)) return 0;
      const s = getComputedStyle(e);
      if (s.display === "none" || s.visibility === "hidden") return 0;
      o *= Number(s.opacity);
    }
    return o;
  };
  // an SVG shape only shows where its stroke or fill does (a faded line keeps its CSS opacity but loses stroke-opacity)
  const seenInk = (g) => {
    if (!(g instanceof SVGElement) || g.tagName.toLowerCase() === "svg" || g.tagName.toLowerCase() === "g") return true;
    const s = getComputedStyle(g);
    const st = s.stroke !== "none" && Number(s.strokeOpacity) * (parseFloat(s.strokeWidth) > 0 ? 1 : 0) > 0.2;
    const fi = s.fill !== "none" && s.fill !== "rgba(0, 0, 0, 0)" && Number(s.fillOpacity) > 0.2;
    return st || fi;
  };
  const inter = (a, b, m) => a.left < b.right - m && b.left < a.right - m && a.top < b.bottom - m && b.top < a.bottom - m;
  const inside = (a, b) => a.left >= b.left && a.right <= b.right && a.top >= b.top && a.bottom <= b.bottom;
  const CLEAR = H * 0.012;
  // every element that shows words of its own, outside the custom scenes
  const texts = [...document.querySelectorAll("body *")].filter((e) => !e.closest(".clyp-cs") && !["SCRIPT", "STYLE", "svg", "SVG"].includes(e.tagName)
    && [...e.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim().length > 0));
  const out = [], seen = new Set(); let samples = 0, pairs = 0;
  const pe = document.createElement("style"); pe.textContent = "*{pointer-events:auto !important}"; document.head.appendChild(pe);   // elementsFromPoint skips pointer-events:none
  for (const sc of scenes) {
    const a = Number(sc.dataset.start), b = a + Number(sc.dataset.duration);
    const lay = sc.getBoundingClientRect();
    const card = getComputedStyle(sc).backgroundColor !== "rgba(0, 0, 0, 0)" && lay.width * lay.height < W * H * 0.55;
    for (let f = Math.ceil(a * fps); f / fps < b; f += step) {
      const t = f / fps; tl.seek(t, false); samples++;
      const words = texts.filter((e) => eff(e, t) > 0.2).map((e) => { const r = e.getBoundingClientRect(); const p = r.height * 0.12;
        return { e, r: { left: r.left, right: r.right, top: r.top + p, bottom: r.bottom - p } }; })
        .filter((x) => x.r.right > 0 && x.r.left < W && x.r.bottom > 0 && x.r.top < H && x.r.right - x.r.left > 2);
      if (!words.length) continue;
      const drawn = [...sc.querySelectorAll("*")].filter((g) => !g.children.length || g.tagName === "IMG").map((g) => {
        const r0 = g.getBoundingClientRect();
        // a flat or upright line has no box height: give it its stroke so a word lying on it still counts
        const sw = Math.max(2, parseFloat(getComputedStyle(g).strokeWidth) || 0) / 2;
        const r = { left: Math.max(r0.left - sw, lay.left), top: Math.max(r0.top - sw, lay.top), right: Math.min(r0.right + sw, lay.right), bottom: Math.min(r0.bottom + sw, lay.bottom) };
        return { g, r };
      }).filter((x) => x.r.right - x.r.left >= 1 && x.r.bottom - x.r.top >= 1 && (x.r.right - x.r.left) * (x.r.bottom - x.r.top) < W * H * 0.55 && eff(x.g, t) > 0.2 && seenInk(x.g));
      // the scene is the line's one picture: nothing of the template's own (a picture, a card, a scene left in for that
      // line) may draw over what it shows. Words are checked above; anything else on top of a drawn shape is a clash.
      for (const { g, r } of drawn) {
        const cx = (r.left + r.right) / 2, cy = (r.top + r.bottom) / 2;
        const top = document.elementsFromPoint(cx, cy).find((x) => eff(x, t) > 0.2 && !texts.some((q) => q === x || x.contains(q) || q.contains(x))
          && x !== document.body && x !== document.documentElement && x !== root && seenInk(x));
        if (top && !sc.contains(top)) {
          const own = top.closest("[id]"); const gid = "covered by " + (own ? own.id : top.tagName.toLowerCase());
          const key = `${sc.id}|cover|${gid}`;
          if (!seen.has(key)) { seen.add(key); out.push({ scene: sc.id, t: Math.round(t * 100) / 100, word: "(the scene itself)", gfx: gid, wbox: [r.left, r.top, r.right, r.bottom].map(Math.round) }); }
        }
      }
      for (const { e, r: wr } of words) {
        const hits = [];
        for (const { g, r } of drawn) { pairs++; if (inter(wr, r, -CLEAR)) hits.push(g.id || g.tagName.toLowerCase()); }
        if (card && inter(wr, lay, 0) && !inside(wr, lay)) hits.push(sc.id + " (its edge)");
        for (const gid of hits) {
          const key = `${sc.id}|${(e.textContent || "").trim()}|${gid}`;
          if (seen.has(key)) continue; seen.add(key);
          out.push({ scene: sc.id, t: Math.round(t * 100) / 100, word: (e.textContent || "").trim().slice(0, 40), gfx: gid,
            wbox: [wr.left, wr.top, wr.right, wr.bottom].map(Math.round) });
        }
      }
    }
  }
  return { scenes: scenes.length, samples, pairs, clashes: out };
}, step);
await browser.close();
if (jsonOut) fs.writeFileSync(jsonOut, JSON.stringify(res, null, 1));
for (const c of res.clashes) console.log(`WORDS ON CUSTOM ${c.scene} ${c.t.toFixed(2)}s "${c.word}" touches ${c.gfx} words [${c.wbox}]`);
console.log(`checked ${res.samples} frames in ${res.scenes} custom scene(s), ${res.pairs} word/shape pairs`);
console.log(res.clashes.length ? `${res.clashes.length} clash(es)` : `PASS no word touches a custom scene (every ${step} frames)`);
process.exit(res.clashes.length ? 1 : 0);
