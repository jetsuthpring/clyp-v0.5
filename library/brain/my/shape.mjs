// Burmese text shaping for Pillow-drawn styles (my/pilshape.py starts this once per Python process and talks JSON lines
// over stdin/stdout). Pillow on this Mac has no RAQM, so it can't shape Burmese (marks land in the wrong place, stacked
// consonants break). This draws/measures the string in the same headless Chrome HyperFrames renders with (HarfBuzz),
// with the style's own Latin font first and the Myanmar face after it, exactly as a browser would.
//   node shape.mjs <puppeteer-core dir> <chrome>
//   in : {"id":1,"op":"measure"|"draw","text":"..","fonts":["/abs/latin.ttf","/abs/twin.woff2"],"size":72,"weight":700,
//         "fill":[255,255,255,255],"stroke":0,"strokeFill":[0,0,0,255],"pad":8}
//   out: {"id":1,"w":advance,"l":inkLeft,"r":inkRight,"a":inkAscent,"d":inkDescent,"png":"base64"(draw),"ox":..,"oy":..}
import { createRequire } from "module";
import readline from "readline";
import fs from "fs";
const [, , PUP, CHROME] = process.argv;
const require = createRequire(import.meta.url);
const puppeteer = require(PUP);
const browser = await puppeteer.launch({ executablePath: CHROME, headless: true, args: ["--allow-file-access-from-files"] });
const page = await browser.newPage();
await page.goto("about:blank");
await page.evaluate(() => {
  window.__fams = {};
  window.__add = async (f, b64) => {          // font bytes from node (a file:// URL is blocked on this page)
    const name = "pf" + Object.keys(window.__fams).length;
    try { const bin = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0)); const ff = new FontFace(name, bin.buffer); await ff.load(); document.fonts.add(ff); window.__fams[f] = name; }
    catch (e) { window.__fams[f] = "__bad"; }
  };
  window.__load = async (files) => files.map((f) => window.__fams[f]).filter((n) => n && n !== "__bad");
  window.__do = async (q) => {
    const names = await window.__load(q.fonts);
    const c = document.createElement("canvas"), x = c.getContext("2d");
    const font = `${q.weight || 400} ${q.size}px ${names.map((n) => `"${n}"`).join(",")}, sans-serif`;
    x.font = font;
    const m = x.measureText(q.text);
    const res = { w: m.width, l: m.actualBoundingBoxLeft, r: m.actualBoundingBoxRight, a: m.actualBoundingBoxAscent, d: m.actualBoundingBoxDescent };
    if (q.op === "draw") {
      const pad = Math.ceil((q.stroke || 0) + (q.pad || 4));
      const W = Math.max(1, Math.ceil(m.actualBoundingBoxLeft) + Math.ceil(m.actualBoundingBoxRight) + 2 * pad + 1);
      const H = Math.max(1, Math.ceil(m.actualBoundingBoxAscent) + Math.ceil(m.actualBoundingBoxDescent) + 2 * pad + 1);
      c.width = W; c.height = H;
      x.font = font; x.textBaseline = "alphabetic";
      const ox = pad + Math.ceil(m.actualBoundingBoxLeft), oy = pad + Math.ceil(m.actualBoundingBoxAscent);   // the pen origin inside the image
      // coverage masks (white on transparent), stroke and fill apart: my/pilshape.py pastes the style's own colours
      // through them the way Pillow does (stroke first, fill on top)
      if (q.stroke) { x.lineJoin = "round"; x.lineWidth = 2 * q.stroke; x.strokeStyle = "#fff"; x.fillStyle = "#fff"; x.strokeText(q.text, ox, oy); x.fillText(q.text, ox, oy);
        res.stroke = c.toDataURL("image/png").split(",")[1]; x.clearRect(0, 0, W, H); }
      x.fillStyle = "#fff"; x.fillText(q.text, ox, oy);
      res.png = c.toDataURL("image/png").split(",")[1]; res.ox = ox; res.oy = oy;
    }
    return res;
  };
});
const known = new Set();
const rl = readline.createInterface({ input: process.stdin });
for await (const line of rl) {
  if (!line.trim()) continue;
  let q; try { q = JSON.parse(line); } catch (e) { continue; }
  if (q.op === "quit") break;
  for (const f of q.fonts || []) if (!known.has(f)) { known.add(f); let b = ""; try { b = fs.readFileSync(f).toString("base64"); } catch (e) {} await page.evaluate((f, b) => window.__add(f, b), f, b); }
  try { const r = await page.evaluate((q) => window.__do(q), q); process.stdout.write(JSON.stringify({ id: q.id, ...r }) + "\n"); }
  catch (e) { process.stdout.write(JSON.stringify({ id: q.id, error: String(e).slice(0, 300) }) + "\n"); }
}
await browser.close();
process.exit(0);
