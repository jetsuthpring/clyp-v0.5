// AURAi library panel for the Visuals tab ("Add yours" → "Choose from our library"). Read only.
//   GET /aurai/library?project=<id>[&q=<words>][&group=motion|text|picture][&lang=my]
//       → {style, allowed, groups, lang, items:[{id, name, group, sub, about, thumb, preview, video, full}]}
//       lang=my (a Myanmar account; the front end passes the account's language): each item's `full` previews are its Burmese
//       twins (<name>-v-my / -w-my, made by tools/make_lib_previews.py --lang my: the piece's Burmese sample words, Myanmar fonts),
//       with full.<f>.lang "my"; an item with no Burmese twin (gfx snippets carry no words) keeps its English preview, lang "en".
//       No q: every library item this project's style allows (assets with role visuals-option in library/brain/global.db).
//       With q: the asset-search engine's own ranking for those words (same style rules), so search matches meaning, not only names.
//       group "effect" = AURAi's edit-page Effects on the owner's own re-renders (id csfx:<key>; see effects() below).
//   GET /aurai/libfile?p=<absolute path inside library/>  → that thumbnail or preview (Range-capable)
// Picking an item is the page's job: it hands the slot to Claude with the Studio's own /next press (stage visuals, action retry,
// extra.library) and Claude adds it as an option with the line's own words (asset-search SKILL.md, "Picked from the library").
"use strict";
const fs = require("fs"), path = require("path"), { execFile } = require("child_process");

const PKG = path.resolve(__dirname, ".."), LIB = path.join(PKG, "library"), DB = path.join(LIB, "brain", "global.db");
const STUDIO = path.join(PKG, ".studio-data"), AS = path.join(PKG, ".claude", "skills", "asset-search", "scripts", "asset_search.sh");
const GROUP = { "aura-kit piece": "motion", "aura-kit vibe": "motion", "hyperframes graphics snippet": "motion", "hyperframes registry block": "motion", "text look": "text", still: "picture" };
const GROUP_NAME = { motion: "Motion graphics", text: "Text looks", picture: "Pictures", effect: "Effects" };
// AURAi's edit-page Effects (Orbit, Couch Wall, Sticky Text...): the Creator Studio plugin's catalog on the owner's own re-renders,
// written by .claude/skills/aura-library/scripts/csfx_import.py (library/effects/creator-studio.json + .libprev/csfx-<key>-v[-my].*).
// Only the ones re-rendered on the owner's footage are listed (the owner 2026-11-10: "use my footage"). 9:16 only, so no wide page.
// Listed in Motion graphics, not a group of their own (the owner 2026-11-10: "make these effect into motion grpahic too? just put them in that list").
const CSFX = path.join(LIB, "effects", "creator-studio.json");
function effects(q, lang, excluded) {
  let rows = []; try { rows = JSON.parse(fs.readFileSync(CSFX, "utf8")).effects || []; } catch { return []; }
  const words = String(q || "").toLowerCase().split(/\s+/).filter(Boolean);
  return rows.filter(r => !excluded.has(r.id) && (!words.length || words.some(w => (r.name + " " + r.line + " " + r.key).toLowerCase().includes(w))))
    .map(r => { const pv = r[lang === "my" && r.my ? "my" : "en"];
      return { id: r.id, name: r.name, group: "motion", sub: "creator-studio effect", about: r.line, thumb: fileUrl(pv.poster), preview: fileUrl(pv.video), video: true, full: fullOf(r.id, lang) }; });
}
// AURAi's talking-head vibes (Real Room Pop-ups, Clean Split Teacher, Blue Grid Studio): the world a take is dressed in,
// written by .claude/skills/aura-library/scripts/vibe_import.py (library/motion/vibes/<id>.json + .libprev/vibe-<id>-v[-my].*).
// GET /aurai/vibes[?lang=my] lists them with their card page (live, on the owner's own take) and still. In /aurai/library they are
// motion graphics (vibe:<id>, the owner 2026-11-10: "make it like motion graphic"): the brain row's full page is that same card.
const VIBES = path.join(LIB, "motion", "vibes");
function vibes(lang) {
  let ids = []; try { ids = fs.readdirSync(VIBES).filter(f => f.endsWith(".json") && f !== "vibes.json").map(f => f.slice(0, -5)); } catch { return []; }
  const order = ["real-room-popups", "clean-split-teacher", "blue-grid-studio"];
  ids.sort((a, b) => (order.indexOf(a) + 1 || 99) - (order.indexOf(b) + 1 || 99));
  return ids.map(id => { let v = {}; try { v = JSON.parse(fs.readFileSync(path.join(VIBES, id + ".json"), "utf8")); } catch { return null; }
    const my = lang === "my" && fs.existsSync(path.join(PREV, `vibe-${id}-v-my.jpg`)), n = `vibe-${id}-v${my ? "-my" : ""}`;
    if (!fs.existsSync(path.join(PREV, n + ".jpg"))) return null;
    return { id, name: v.name, line: v.line, feel: v.feel, for: v.for, poster: `/aurai/libprev/${n}.jpg`, page: `/aurai/libprev/${n}.html`, lang: my ? "my" : "en" };
  }).filter(Boolean);
}
const PREV = path.join(__dirname, ".libprev");      // full-screen previews made by tools/make_lib_previews.py
const prevName = id => String(id).replace(/[^\w-]/g, "-");
// The library database stores paths under the workshop's own library (~/Clyp/library). An editor copy (Clip Finder,
// Content OS) has the same files in its own library/, so a path under any Clyp library root is read from THIS library
// (the owner 2026-12-14: "when i open the library, i can't see none": the copy threw away all 359 pieces as "not ours").
const HOME_ = (() => { try { return require("os").userInfo().homedir; } catch { return require("os").homedir(); } })();   // the real home: the editor copies run with HOME set to their own .home
const LIB_ROOTS = [...new Set([LIB, process.env.CLYP_HOME && path.join(process.env.CLYP_HOME, "library"),
  path.join(HOME_, "Clyp", "library"), path.join(HOME_, "software", "Clyp", "library")].filter(Boolean)
  .flatMap(r => { try { return [r, fs.realpathSync(r)]; } catch { return [r]; } }))];
function libPath(f) {          // the file in this library, or null when it isn't a library file
  if (typeof f !== "string" || !f) return null;
  const a = path.resolve(f);
  for (const r of LIB_ROOTS) if (a.startsWith(r + path.sep)) return path.join(LIB, a.slice(r.length + 1));
  return null;
}
const inLib = f => !!libPath(f);
const fileUrl = f => { const m = libPath(f); return m ? "/aurai/libfile?p=" + encodeURIComponent(m) : null; };

let db = null;
function open() {
  if (db) return db;
  const { DatabaseSync } = require("node:sqlite");
  db = new DatabaseSync(DB, { readOnly: true });
  return db;
}
function styleOf(project) {
  if (!/^[\w-]+$/.test(project || "")) return null;
  const P = path.join(STUDIO, "projects", project), j = f => { try { return JSON.parse(fs.readFileSync(path.join(P, f), "utf8")); } catch { return null; } };
  const own = (j("choices.json") || {}).style || (j("state.json") || {}).style; if (own) return own;
  // a project made straight from a template (no Style step: montage, a copy of a proof) says its style by the folder its preview was built in
  const b = path.basename(String((j("preview.json") || {}).build || "")), BY = { mct: "modern-classic-talking-head", brv: "b-roll-voiceover", mtg: "montage", thp: "talking-head-philosophy", pcl: "philosophy-clips" };
  const skills = path.join(PKG, ".claude", "skills");
  if (BY[b]) return BY[b]; if (b && /^[\w-]+$/.test(b) && fs.existsSync(path.join(skills, b, "SKILL.md"))) return b;
  return null;
}
function run(args) {
  return new Promise(ok => execFile("bash", [AS, ...args], { timeout: 20000, maxBuffer: 8 << 20 }, (e, out) => {
    try { ok(JSON.parse(out)); } catch { ok(null); }
  }));
}
const allowedCache = new Map();           // style → the asset types it allows (the engine's own rule, asked once)
async function allowedFor(style) {
  if (allowedCache.has(style)) return allowedCache.get(style);
  const r = await run(["search", "picture", "--style", style, "--json", "--k", "1"]);
  const a = r && Array.isArray(r.allowed) ? r.allowed : ["graphic"];
  allowedCache.set(style, a); return a;
}
const made = (b) => fs.existsSync(path.join(PREV, `${b}.jpg`)) && fs.existsSync(path.join(PREV, `${b}.html`));
function fullOf(id, lang) {     // {v: {poster, page}, w: {...}}: the item on its own, full screen, in each frame (when made)
  const o = {}, n = prevName(id);
  for (const f of ["v", "w"]) {
    if (lang === "my" && made(`${n}-${f}-my`)) { o[f] = { poster: `/aurai/libprev/${n}-${f}-my.jpg`, page: `/aurai/libprev/${n}-${f}-my.html`, lang: "my" }; continue; }
    if (made(`${n}-${f}`)) o[f] = lang === "my" ? { poster: `/aurai/libprev/${n}-${f}.jpg`, page: `/aurai/libprev/${n}-${f}.html`, lang: "en" } : { poster: `/aurai/libprev/${n}-${f}.jpg`, page: `/aurai/libprev/${n}-${f}.html` };
  }
  return Object.keys(o).length ? o : null;
}
// Myanmar hover descriptions, keyed by asset id (i18n/lib/*.json: written with the /burmese skill, gated by tools/gate_i18n.py)
const ABOUT_DIR = path.join(__dirname, "i18n", "lib"); let aboutMy = null, aboutStamp = "";
function myAbout() {
  let files = []; try { files = fs.readdirSync(ABOUT_DIR).filter(f => f.endsWith(".json")).sort(); } catch {}
  const stamp = files.map(f => { try { return f + fs.statSync(path.join(ABOUT_DIR, f)).mtimeMs; } catch { return f; } }).join("|");
  if (aboutMy && stamp === aboutStamp) return aboutMy;
  aboutMy = {}; aboutStamp = stamp;
  for (const f of files) { try { Object.assign(aboutMy, JSON.parse(fs.readFileSync(path.join(ABOUT_DIR, f), "utf8"))); } catch {} }
  return aboutMy;
}
function shape(r, lang) {
  const sub = r.subtype || "", group = GROUP[sub] || (r.type === "image" ? "picture" : r.type === "text" ? "text" : "motion");
  const thumb = fileUrl(r.thumb), prev = fileUrl(r.preview);
  let about = String(r.text || "").replace(/^[^:]{0,40}:\s*/, "");
  if (r.name && about.toLowerCase().startsWith(String(r.name).toLowerCase())) about = about.slice(String(r.name).length).replace(/^[\s.:,-]+/, "");
  about = about.replace(/\s*Layouts?:.*$/s, "");      // the layout list is Claude's, not the creator's
  if (lang === "my" && myAbout()[r.id]) about = myAbout()[r.id];
  return { id: r.id, name: r.name || r.id, group, sub, about: about.slice(0, 220),
    thumb, preview: prev, video: !!prev && /\.(mp4|webm|mov|m4v)$/i.test(r.preview || ""), full: fullOf(r.id, lang) };
}
// the owner 2026-11-10: "mix them up so i dont need to scroll down alot": each kind (kit pieces, effects, vibes, graphics snippets,
// blocks, text looks, pictures) is spread evenly through the list instead of one block after another. Each kind keeps its own
// order (A-Z, or the search's ranking), so the same list comes back every time.
function mix(items) {
  const by = new Map(); for (const it of items) { const k = it.sub || it.group; if (!by.has(k)) by.set(k, []); by.get(k).push(it); }
  const kinds = [...by.keys()];      // at = n / length: the first of every kind lands in the first row
  return [...by.entries()].flatMap(([k, a]) => a.map((it, n) => ({ it, at: n / a.length, k: kinds.indexOf(k) })))
    .sort((x, y) => x.at - y.at || x.k - y.k).map(x => x.it);
}
async function list(project, q, group, lang, frame) {
  lang = lang === "my" ? "my" : "en";
  const style = styleOf(project); if (!style) return { error: "Unknown project." };
  const allowed = await allowedFor(style), types = allowed.filter(t => ["graphic", "image", "text"].includes(t));
  const excluded = new Set(open().prepare("SELECT id FROM exclusions").all().map(r => r.id));
  let items;
  if (q && q.trim()) {
    const r = await run(["search", q.trim().slice(0, 200), "--style", style, "--types", types.join(",") || "graphic", "--json", "--k", "60"]);
    const ids = (r && r.results || []).map(x => x.id);
    const get = open().prepare("SELECT id, type, subtype, name, thumb, preview, text FROM assets WHERE id = ? AND missing = 0 AND role = 'visuals-option'");
    items = ids.map(id => get.get(id)).filter(Boolean);
  } else {
    const ph = types.map(() => "?").join(",") || "'graphic'";
    items = open().prepare(`SELECT id, type, subtype, name, thumb, preview, text FROM assets WHERE role = 'visuals-option' AND missing = 0 AND type IN (${ph}) ORDER BY subtype, name`).all(...types);
  }
  items = items.filter(r => !excluded.has(r.id) && inLib(r.thumb)).map(r => shape(r, lang));   // only what we can show from this computer
  if (types.includes("graphic")) items = items.concat(effects(q, lang, excluded));      // the Effects: a style that takes graphics takes them
  // a horizontal edit (frame=w, sent by the picker): only motion that has a 16:9 page. The Effects, the vibes and the 9:16-only
  // kit pieces exist vertically only; in a wide tile they were a small still between black bars (the owner 2026-11-10: "some
  // preview not loading well") and the build can't make them 16:9 either. Pictures and text looks fit any frame.
  if (frame === "w") items = items.filter(i => i.group !== "motion" || (i.full && i.full.w));
  items = mix(items);
  const groups = [...new Set(items.map(i => i.group))].map(g => ({ id: g, name: GROUP_NAME[g] || g, count: items.filter(i => i.group === g).length }));
  if (group) items = items.filter(i => i.group === group);
  return lang === "my" ? { style, allowed, groups, lang, items } : { style, allowed, groups, items };
}

module.exports = function libraryRoute(req, res, p, sendFile) {
  if (p === "/aurai/library") {
    const u = new URL(req.url, "http://x");
    list(u.searchParams.get("project"), u.searchParams.get("q"), u.searchParams.get("group"), u.searchParams.get("lang"), u.searchParams.get("frame")).then(body => {
      res.writeHead(body.error ? 404 : 200, { "Content-Type": "application/json", "Cache-Control": "no-store" }); res.end(JSON.stringify(body));
    }).catch(e => { res.writeHead(500, { "Content-Type": "application/json" }); res.end(JSON.stringify({ error: String(e.message || e) })); });
    return true;
  }
  if (p === "/aurai/vibes") {
    const body = { vibes: vibes(new URL(req.url, "http://x").searchParams.get("lang")) };
    res.writeHead(200, { "Content-Type": "application/json", "Cache-Control": "no-store" }); res.end(JSON.stringify(body)); return true;
  }
  if (p.startsWith("/aurai/libprev/")) {                 // a preview page, its still, or the runtime it loads (aura-lib/)
    const f = path.resolve(PREV, p.slice("/aurai/libprev/".length));
    let ok = false; try { ok = f.startsWith(PREV + path.sep) && fs.statSync(f).isFile(); } catch {}
    if (!ok) { res.writeHead(404); res.end(); return true; }
    sendFile(req, res, f); return true;
  }
  if (p === "/aurai/libfile") {
    const f = new URL(req.url, "http://x").searchParams.get("p");
    const m = libPath(f);
    let ok = false; try { ok = !!m && fs.statSync(m).isFile(); } catch {}
    if (!ok) { res.writeHead(404); res.end(); return true; }
    sendFile(req, res, m); return true;
  }
  return false;
};
