// Clyp: the guided editing app. No dependencies:  node server.js  ->  http://localhost:4191
// Everything stays on this computer. Projects live in $STUDIO_HOME/projects/<id>/ (default ~/edit-studio).
// The app and Claude hand work back and forth through files in the project folder (see references/protocol.md):
//   Claude writes  suggest.json, cut.json, visuals.json, preview.json, exports.json, more.json  and stage states in state.json
//   the app writes choices.json, notes.json, and appends a line to handoff.jsonl when you press Next
// One bad request never stops the app: every handler is guarded, and errors are logged to studio.log.
process.env.UV_THREADPOOL_SIZE = process.env.UV_THREADPOOL_SIZE || "16";   // file reads share this pool: a drive that is asleep or a macOS permission prompt must not stall every video and frame (the default is 4)
const http = require("http"), fs = require("fs"), path = require("path"), os = require("os"), crypto = require("crypto");
const { execFile } = require("child_process"), { pipeline } = require("stream");

const VERSION = "2.0.0";   // /api/status reports it, so start_studio.sh can tell an older copy (or another app) on the port
const SKILL = path.resolve(__dirname, ".."), PUB = path.join(__dirname, "public"), SCRIPTS = path.join(SKILL, "scripts");
const HOME = process.env.STUDIO_HOME || path.join(os.homedir(), "edit-studio"), PROJ = path.join(HOME, "projects");
const PORT = +process.env.PORT || 4191, UPLOADS = path.join(HOME, "uploads");
const STAGES = ["style", "cut", "hook", "look", "visuals", "faces", "preview", "more"];
const ACTIONS = ["next", "skip", "notes", "edits", "approve", "make", "retry", "rewrite", "images", "tweak", "added"];   // what a press on /next can be (references/protocol.md, Handoffs)
const MIME = { ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".css": "text/css", ".json": "application/json", ".mp4": "video/mp4",
  ".mov": "video/quicktime", ".m4v": "video/mp4", ".webm": "video/webm", ".mkv": "video/x-matroska", ".svg": "image/svg+xml", ".png": "image/png", ".jpg": "image/jpeg", ".jpeg": "image/jpeg",
  ".webp": "image/webp", ".gif": "image/gif", ".ttf": "font/ttf", ".otf": "font/otf", ".ttc": "font/collection", ".woff": "font/woff", ".woff2": "font/woff2",
  ".mp3": "audio/mpeg", ".wav": "audio/wav", ".m4a": "audio/mp4", ".aac": "audio/aac", ".aif": "audio/aiff", ".aiff": "audio/aiff", ".flac": "audio/flac", ".ogg": "audio/ogg" };
const VIDEO_EXT = /\.(mp4|mov|m4v|webm|mkv|avi|mts|m2ts|mxf|3gp|mpg|mpeg|wmv|flv|dv|insv|hevc)$/i, AUDIO_EXT = /\.(mp3|wav|m4a|aac|aif|aiff|flac|ogg|mp4)$/i;
const FONT_EXT = /\.(otf|ttf|ttc|woff2?)$/i;
for (const d of [PROJ, UPLOADS]) fs.mkdirSync(d, { recursive: true });

// ---------- safety: a request the app answers with a plain message (bad input, not found...) vs a bug (logged, answered 500, the app keeps running)
class Bad extends Error { constructor(code, msg, extra) { super(msg); this.code = code; this.extra = extra; } }
const bad = (code, msg, extra) => { throw new Bad(code, msg, extra); };
const log = (...a) => console.error(new Date().toISOString(), ...a);
process.on("uncaughtException", e => log("uncaught:", e && e.stack || e));
process.on("unhandledRejection", e => log("unhandled:", e && e.stack || e));

const readJSON = (f, d) => { try { return JSON.parse(fs.readFileSync(f, "utf8")); } catch { return d; } };
let tmpN = 0;   // a unique temp name per write, so the app and a script writing the same file never share a .tmp
const writeJSON = (f, o) => { const t = `${f}.${process.pid}.${++tmpN}.tmp`; fs.writeFileSync(t, JSON.stringify(o, null, 1)); fs.renameSync(t, f); };
const obj = v => v && typeof v === "object" && !Array.isArray(v) ? v : {}, arr = v => Array.isArray(v) ? v : [], str = v => typeof v === "string" && v ? v : null;
const send = (res, code, body, type = "application/json", headers) => {
  if (res.headersSent || res.destroyed) { if (!res.writableEnded) res.destroy(); return; }   // never answer twice (or to a closed request): end that one response instead
  res.writeHead(code, { "Content-Type": type, "Cache-Control": "no-store", ...headers }); res.end(typeof body === "string" || Buffer.isBuffer(body) ? body : JSON.stringify(body));
};
const MAX_BODY = 8 * 1024 * 1024;
const body = req => new Promise((ok, no) => { const parts = []; let n = 0, over = false;
  req.on("data", c => { if (over) return; n += c.length; if (n > MAX_BODY) { over = true; parts.length = 0; no(new Bad(413, "That's more than the app takes in one request.")); } else parts.push(c); });
  req.on("end", () => { if (over) return; const b = Buffer.concat(parts).toString("utf8"); if (!b.trim()) return ok({}); try { ok(JSON.parse(b)); } catch { no(new Bad(400, "That request wasn't valid JSON.")); } });
  req.on("error", no); });
const bodyObj = async req => { const b = await body(req); if (!b || typeof b !== "object" || Array.isArray(b)) bad(400, "Expected a JSON object."); return b; };
// child processes never block the app (Mac file pickers, ffmpeg, Spotlight, Python): resolves stdout, rejects with stdout/stderr attached
const run = (cmd, args, opt = {}) => new Promise((ok, no) => {
  execFile(cmd, args, { maxBuffer: 64e6, ...opt }, (e, out, err) => e ? no(Object.assign(e, { stdout: out, stderr: err })) : ok(out));
});
const pdir = id => path.join(PROJ, id);
const exists = f => { try { return fs.existsSync(f); } catch { return false; } };
const isFile = f => { try { return fs.statSync(f).isFile(); } catch { return false; } };
const slug = s => String(s).normalize("NFKD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/\.[a-z0-9]+$/, "").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 40) || "video";
const profile = () => obj(readJSON(path.join(os.homedir(), ".claude/creator-profile/profile.json"), {}));
const expand = p => typeof p === "string" && p ? p.replace(/^~(?=\/|$)/, os.homedir()) : "";
const jline = o => JSON.stringify(o).replace(/[\u2028\u2029\u0085]/g, c => "\\u" + c.charCodeAt(0).toString(16).padStart(4, "0"));   // one line, whatever the text holds
// Python for every script: the Studio's own venv when it's there ($STUDIO_HOME/.venv, from scripts/studio_check.py --fix), else python3
const PY = () => process.env.STUDIO_PY || (exists(path.join(HOME, ".venv/bin/python3")) ? path.join(HOME, ".venv/bin/python3") : "python3");

// ---------- settings: $STUDIO_HOME/config.json (the app's own) over the creator profile's answers
const CFG_KEYS = ["transcriber", "language", "music_dir", "sfx_dir", "uploads_dir", "media_dir", "notify", "safe_zones"], ZONES = ["instagram", "tiktok", "shorts"];
const rawConfig = () => obj(readJSON(path.join(HOME, "config.json"), {}));
// no music / sfx folder set anywhere: the Clyp library's own folder (CLYP_HOME, else the folder this app sits in), so music starts
// on and The look lists songs (the owner 2026-11-20: "i still hear no music"). Same fallback as scripts/kit_sound.py library().
const libDir = kind => { for (const r of [process.env.CLYP_HOME, path.join(__dirname, "..", "..", "..", ".."), path.join(os.homedir(), "Clyp")]) {
  const d = r && path.join(r, "library", kind); try { if (d && fs.readdirSync(d).some(n => !n.startsWith("."))) return path.resolve(d); } catch {} } return ""; };
function config() {
  const p = profile(), c = rawConfig(), has = v => v !== undefined && v !== null && v !== "", pick = k => has(c[k]) ? c[k] : p[k];
  const zones = arr(c.safe_zones).filter(z => ZONES.includes(z));
  return { transcriber: ["elevenlabs", "local"].includes(pick("transcriber")) ? pick("transcriber") : "elevenlabs",
    language: typeof pick("language") === "string" && pick("language") ? pick("language").toLowerCase() : "en",
    music_dir: str(pick("music_dir")) || libDir("music"), sfx_dir: str(pick("sfx_dir")) || libDir("sfx"), uploads_dir: str(c.uploads_dir), media_dir: str(c.media_dir),
    notify: c.notify !== false, safe_zones: Array.isArray(c.safe_zones) ? zones : ["instagram"], search_dirs: arr(c.search_dirs).filter(x => typeof x === "string"),
    // fonts and accent belong to creator setup (profile.json); an older config.json that has them still wins, as before
    font_main_bold: has(c.font_main_bold) ? c.font_main_bold : p.font_main_bold, font_accent: has(c.font_accent) ? c.font_accent : p.font_accent,
    accent: str(c.accent) || str(p.accent) || "#d9772b", font_main_name: str(p.font_main_name), font_accent_name: str(p.font_accent_name) };
}
// sound effects start on ("key") only when there's something to use: the sfx_dir folder (config, else creator setup) exists, or creator
// setup saved ~/.claude/creator-profile/assets/sfx_map.json. The same rule as studio_state.py's brief, so the default the app saves agrees with it.
function sfxReady(c) {
  const d = expand(c.sfx_dir); let dir = false; try { dir = !!d && fs.statSync(d).isDirectory(); } catch {}
  return dir || exists(path.join(os.homedir(), ".claude/creator-profile/assets/sfx_map.json"));
}
// the folder settings that point at nothing (a typo, a drive that isn't plugged in): Settings shows a warning under each one.
// The uploads folder is made when it's first used, so only a missing drive counts for it (uploadsError says which).
const isDir = d => { try { return fs.statSync(d).isDirectory(); } catch { return false; } };
function missingDirs(c, up) {
  const out = ["music_dir", "sfx_dir", "media_dir"].filter(k => c[k] && !isDir(expand(c[k])));
  if (c.uploads_dir && up.error) out.push("uploads_dir");
  return out;
}
function cleanConfig(b) {   // PUT /api/config takes exactly CFG_KEYS, with sane values; anything else is ignored
  const out = {}, unset = [], ignored = [];
  for (const [k, v] of Object.entries(b)) {
    if (!CFG_KEYS.includes(k)) { ignored.push(k); continue; }
    if (v === null || v === "") { unset.push(k); continue; }
    if (k === "transcriber") { if (!["elevenlabs", "local"].includes(v)) bad(400, "transcriber is elevenlabs or local"); out[k] = v; }
    else if (k === "language") { const l = String(v).trim().toLowerCase(); if (l !== "auto" && !/^[a-z]{2}$/.test(l)) bad(400, 'language is a two-letter code like "en", or "auto"'); out[k] = l; }
    else if (k === "notify") { if (typeof v !== "boolean") bad(400, "notify is true or false"); out[k] = v; }
    else if (k === "safe_zones") { if (!Array.isArray(v) || v.some(z => !ZONES.includes(z))) bad(400, "safe_zones lists instagram, tiktok and/or shorts"); out[k] = [...new Set(v)]; }
    else { if (typeof v !== "string" || v.length > 1024 || v.includes("\0")) bad(400, k + " is a folder path"); const d = v.trim().replace(/(.)\/+$/, "$1"); if (d) out[k] = d; else unset.push(k); }
  }
  return { out, unset, ignored };
}

// ---------- the creator's brand fonts: creator setup saves {"file": "X.ttf"} (in ~/.claude/creator-profile/assets/fonts/), {"local": ["Full Name", "PostScript-Name"]}
// (a face inside a .ttc or an activated font) or, in older setups, a plain path. Resolved to a real file (+ face index) on this Mac; never throws.
const FONTDIR = () => path.join(os.homedir(), ".claude/creator-profile/assets/fonts");
async function brandFont(spec) {
  try {
    if (typeof spec === "string" && spec) spec = { file: spec };
    if (!spec || typeof spec !== "object" || Array.isArray(spec)) return null;
    const local = (Array.isArray(spec.local) ? spec.local : [spec.local]).filter(x => typeof x === "string" && x);
    if (typeof spec.file === "string" && spec.file) {
      const f = expand(spec.file);
      for (const c of [path.isAbsolute(f) ? f : null, path.join(FONTDIR(), path.basename(f))]) if (c && FONT_EXT.test(c) && isFile(c)) return { file: c, index: 0, ps: "", local };
    }
    if (local.length) {
      const want = local.map(x => x.toLowerCase());
      for (const w of want) for (const fm of await fontList()) for (const fc of arr(fm.faces))
        if ((fc.ps || "").toLowerCase() === w || (fm.family + " " + fc.style).toLowerCase() === w || (fm.family.toLowerCase() === w && /^(regular|book|roman)$/i.test(fc.style))) return { file: fc.file, index: fc.index || 0, ps: fc.ps || "", local };
      return { file: null, index: 0, ps: "", local };       // e.g. Adobe Fonts: no file to serve, the page can still ask for it by name
    }
  } catch (e) { log("brand font:", e.message); }
  return null;
}
async function brand(c = config()) {
  const [m, a] = await Promise.all([brandFont(c.font_main_bold), brandFont(c.font_accent)]), names = x => x ? [...x.local, ...(x.ps && !x.local.includes(x.ps) ? [x.ps] : [])] : [];
  return { accent: c.accent, font_main: m && m.file || null, font_accent: a && a.file || null,
    font_main_url: m && m.file ? "/brandfont/main" : null, font_accent_url: a && a.file ? "/brandfont/accent" : null,
    font_main_local: names(m), font_accent_local: names(a), font_main_name: c.font_main_name, font_accent_name: c.font_accent_name };
}

// ---------- catalog (styles, captions, hooks, filters...) with what is installed on this computer ----------
function catalog() {
  const c = obj(readJSON(path.join(SKILL, "catalog/catalog.json"), { styles: [] })), extra = obj(readJSON(path.join(HOME, "aliases.json"), {}));
  c.styles = arr(c.styles).filter(s => s && typeof s.id === "string");
  for (const s of c.styles) s.aliases = [...arr(s.aliases), ...arr(extra[s.id])].filter(x => typeof x === "string");   // this computer's own skill names for a style (optional)
  const skills = path.join(os.homedir(), ".claude/skills");
  const PF = profile(), brandReady = !!(PF.creator_name && PF.accent && PF.font_main_bold);      // creator setup has run
  for (const s of c.styles) {
    const found = [...s.aliases, s.id].find(n => exists(path.join(skills, n, "SKILL.md")));
    s.installed = !!found; s.skill = found || s.id;
    // this computer's own skill (an alias) wins over the pack copy when both are installed (a pack copy may sit beside it as
    // another skill's engine, e.g. educational-youtube-editor under Soft Teacher)
    // first use of a pack style asks a few questions in the chat (its setup has never run); this computer's own skills (aliases) never do
    const own = s.aliases.some(n => exists(path.join(skills, n, "SKILL.md")));
    // once creator setup has run (the brand is in the profile), a style that isn't filled in yet is filled from it by Claude with no questions (SKILL.md §1b)
    s.needsSetup = !!found && !own && !brandReady && exists(path.join(skills, found, "setup", "apply_profile.py")) && !exists(path.join(skills, found, ".configured"));
    s.thumb = exists(path.join(PUB, "styles", s.id + ".jpg")) ? `/styles/${s.id}.jpg` : null;
    // a 16:9 template is edited horizontally, so its card is shown wide (the clip tools stay tall)
    s.thumbWide = s.aspect === "16:9" && exists(path.join(PUB, "styles", s.id + "-wide.jpg")) ? `/styles/${s.id}-wide.jpg` : null;
    // its moving sample, played on the gallery card on hover: this computer's own first ($STUDIO_HOME/style-samples), else the pack's
    s.video = exists(path.join(HOME, "style-samples", s.id + ".mp4")) ? `/mystyles/${s.id}.mp4` : exists(path.join(PUB, "styles", s.id + ".mp4")) ? `/styles/${s.id}.mp4` : null;
  }
  for (const k of arr(c.carouselStyles)) if (k && typeof k.id === "string") {
    k.installed = exists(path.join(skills, k.id, "SKILL.md"));
    // what a slide looks like, for More from this video: this computer's own sample first ($STUDIO_HOME/style-samples), else the pack's placeholder
    k.thumb = exists(path.join(HOME, "style-samples", k.id + ".jpg")) ? `/mystyles/${k.id}.jpg` : exists(path.join(PUB, "styles", k.id + ".jpg")) ? `/styles/${k.id}.jpg` : null;
  }
  c.storyInstalled = exists(path.join(skills, "instagram-story-sequences", "SKILL.md"));
  c.styles = c.styles.filter(s => !s.extra || s.installed);       // extra styles only show when that skill is installed
  // the creator's own saved styles (scripts/save_style.py): any skill folder with a studio-style.json, shown first
  const mine = [];
  try {
    for (const d of fs.readdirSync(skills)) {
      const st = readJSON(path.join(skills, d, "studio-style.json"), null); if (!st || typeof st !== "object" || Array.isArray(st)) continue;
      const base = c.styles.find(x => x.id === st.base) || {}, look = obj(st.look);
      // a saved style is its base template plus the creator's own settings: the base's shape and parts (aspect, screenInput,
      // lookDefaults, hookBox, clone, exports...) come along, so the app treats it exactly like the template it was made from
      mine.push({ ...base, aliases: [], thumbWide: null, extra: undefined, id: d, kind: "mine", mine: true, installed: exists(path.join(skills, d, "SKILL.md")), needsSetup: false, skill: d, name: st.name || d, base: st.base,
        blurb: st.description || `Your style on ${st.baseName || base.name || st.base}`, layouts: st.layouts || base.layouts || ["full"],
        caption: look.caption || base.caption, hook: look.hook || base.hook, settings: st,
        thumb: exists(path.join(skills, d, "thumb.jpg")) ? `/userstyles/${d}/thumb.jpg` : base.thumb || null,
        video: exists(path.join(skills, d, "preview.mp4")) ? `/userstyles/${d}/preview.mp4` : base.video || null });   // hover: their own render (save_style.py), else the base template's sample
    }
  } catch {}
  c.styles = [...mine.sort((a, b) => String(b.settings.updated || "").localeCompare(String(a.settings.updated || ""))), ...c.styles];
  return c;
}

// ---------- projects ----------
const STAGE0 = () => Object.fromEntries(STAGES.map(s => [s, "waiting"]));
// (hook "done": a project from before the Hook stage has nothing to pick there)
function state(id) { const st = obj(readJSON(path.join(pdir(id), "state.json"), null)); st.stages = { ...STAGE0(), hook: "done", ...obj(st.stages) }; st.seq = +st.seq || 0; return st; }
function saveState(id, st) { writeJSON(path.join(pdir(id), "state.json"), st); }
// state.json and notes.json are shared with Claude's scripts (studio_state.py...): every read-modify-write holds <file>.lock beside it
// (state.json.lock, notes.json.lock), made create-exclusive with "<pid> <unix seconds>". A lock older than 5 s (its own mtime) is stale and
// removed; after 2 s of waiting (every 25 ms) the change goes ahead anyway, so the app never hangs. Only the lock this process made is removed.
const sleep = ms => new Promise(ok => setTimeout(ok, ms));
async function lockFile(f, what) {
  const until = Date.now() + 2000, none = () => {};
  for (let fd; ;) {
    try { fd = fs.openSync(f, "wx"); } catch (e) {
      if (e.code !== "EEXIST") { log(what + ":", e.code || e.message); return none; }   // can't lock here (folder gone, read-only): go ahead
      // lstat, not stat: a symlink (even a dangling one) is judged by itself. Anything but a plain file isn't a lock this rule makes: stale.
      let age = null; try { const ls = fs.lstatSync(f); age = ls.isFile() ? Date.now() - ls.mtimeMs : Infinity; } catch {}   // null: it was just removed
      if (age !== null && age > 5000) { try { fs.unlinkSync(f); } catch (e2) { if (e2.code !== "ENOENT") { log(what + ": stale lock stays:", e2.code); return none; } } continue; }
      if (Date.now() >= until) { log(what + ": still held after 2 s, going ahead"); return none; }
      await sleep(age === null ? 1 : 25);                                                        // always yield: the app keeps answering while it waits
      continue;
    }
    const token = `${process.pid} ${Math.floor(Date.now() / 1000)}`; let wrote = false;
    try { fs.writeSync(fd, token); wrote = true; } catch {} finally { try { fs.closeSync(fd); } catch {} }
    // only our own: if ours was judged stale and cleared meanwhile, the lock there now is someone else's
    return () => { try { if (!wrote || (fs.lstatSync(f).isFile() && fs.readFileSync(f, "utf8") === token)) fs.unlinkSync(f); } catch {} };   // by content: on exFAT the inode changes once closed
  }
}
const lockState = id => lockFile(path.join(pdir(id), "state.json.lock"), "state lock " + id);
// read state.json, let fn change it, write it back (tmp + rename), all inside the lock; fn's result is returned. A throw in fn writes nothing.
async function withState(id, fn) {
  const release = await lockState(id);
  try { const st = state(id), out = fn(st); saveState(id, st); return out; } finally { release(); }
}
const projectOf = id => obj(readJSON(path.join(pdir(id), "project.json"), {}));
// A style change must never keep showing the old style's visuals (the owner 2026-11-19: a switch from Talking Head Philosophy to Ear to Ear
// Captions kept the old clips on Visuals). When choices.style changes and visuals.json was planned for another style (its "style",
// else the style that was chosen when it was planned), the plan is set aside as visuals.<old style>-<time>.json, kept with the
// creator's old picks inside, those picks leave choices.json, and the visuals stage goes back to waiting so the new style plans its own.
const styleOf = (C, d) => (typeof C.style === "string" && C.style) || obj(arr(obj(readJSON(path.join(d, "suggest.json"), {})).recommended)[0]).style || null;
async function restyle(id, was, nx) {
  const d = pdir(id), vf = path.join(d, "visuals.json"), to = styleOf(nx, d), from = styleOf(was, d);
  if (!to || to === from || !isFile(vf)) return null;
  const vis = obj(readJSON(vf, {})), planned = (typeof vis.style === "string" && vis.style) || from;
  if (!planned || planned === to) return null;
  const at = new Date().toISOString(), file = `visuals.${String(planned).replace(/[^\w-]/g, "") || "old"}-${at.replace(/[:.]/g, "-")}.json`;
  const picks = { visuals: nx.visuals, visualNotes: nx.visualNotes };
  fs.renameSync(vf, path.join(d, file));                                   // moved, never deleted
  writeJSON(path.join(d, file), { ...vis, style: planned, setAside: { at, from: planned, to, why: "the style changed", choices: picks } });
  delete nx.visuals; delete nx.visualNotes;
  nx.restyled = { at, from: planned, to, file, dropped: picks };            // so a page still holding the old picks can't send them back
  await withState(id, st => { if (st.stages.visuals !== "waiting") st.stages.visuals = "waiting"; st.restyle = { at, from: planned, to, file }; });
  log(`restyle ${id}: ${planned} -> ${to}, old visuals kept as ${file}`);
  return nx.restyled;
}
// The page keeps its own copy of the choices and sends all of it, so after a restyle it still holds the old picks: drop any
// pick that is exactly one of the set-aside ones. Once the page sends none of them (it loaded the new choices), stop checking.
function dropStalePicks(nx, b) {
  const r = obj(nx.restyled), dr = obj(r.dropped); let stale = false;
  for (const k of ["visuals", "visualNotes"]) {
    if (!b[k] || typeof b[k] !== "object" || !dr[k] || typeof dr[k] !== "object") continue;
    const v = { ...obj(nx[k]) };
    for (const sid of Object.keys(v)) if (sid in dr[k] && JSON.stringify(v[sid]) === JSON.stringify(dr[k][sid])) { delete v[sid]; stale = true; }
    if (Object.keys(v).length) nx[k] = v; else delete nx[k];
  }
  if (!stale) { const { dropped, ...rest } = r; nx.restyled = rest; }
}
const isSample = id => !!projectOf(id).sample;
const need = id => { if (!/^[\w-]+$/.test(id) || !exists(path.join(pdir(id), "project.json"))) bad(404, "no such project"); return id; };
function jobs(id) {
  const d = path.join(pdir(id), "jobs"), out = {};
  try { for (const f of fs.readdirSync(d)) if (f.endsWith(".json")) out[f.slice(0, -5)] = obj(readJSON(path.join(d, f), {})); } catch {}
  return out;
}
// notes.json is an array; an older hand-edit may have left {"notes": [...]} or a dict keyed by id: read those too, never fail
const noteList = n => (Array.isArray(n) ? n : Array.isArray(obj(n).notes) ? n.notes : Object.entries(obj(n)).map(([k, v]) => v && typeof v === "object" && !Array.isArray(v) ? { id: k, ...v } : null))
  .filter(x => x && typeof x === "object" && !Array.isArray(x));
const notesOf = id => noteList(readJSON(path.join(pdir(id), "notes.json"), []));
// notes.json for a merge: [] when there is none yet, null when it is there but isn't valid JSON (half-written by something that doesn't take
// the lock); any other read error (a folder in the way, no permission) is thrown, so nothing is written over it
function notesStrict(f) {
  let t; try { t = fs.readFileSync(f, "utf8"); } catch (e) { if (e.code === "ENOENT") return []; throw new Error("Couldn't read the notes (" + (e.code || e.message) + ")"); }
  try { return noteList(JSON.parse(t)); } catch { return null; }
}
// a page asking for the notes while a writer that doesn't lock is mid-write: look again for up to 200 ms rather than answer "no notes"
async function notesSettled(id) {
  const f = path.join(pdir(id), "notes.json");
  for (let i = 0; ; i++) { let n = null; try { n = notesStrict(f); } catch {} if (n || i >= 8) return n || notesOf(id); await sleep(25); }
}
const gateOf = id => { const g = readJSON(path.join(pdir(id), "gate.json"), null); return g && typeof g === "object" && !Array.isArray(g) ? { ...g, choice: obj(readJSON(path.join(pdir(id), "choices.json"), {})).gate || null } : null; };
// The handoff queue, read once per poll and again only when it changes: how many presses each project has that Claude hasn't read yet
let QI = { key: null, unread: {} };
function queueIndex() {
  const qf = path.join(HOME, "handoff.jsonl"); let key = "", seen = 0;
  try { const s = fs.statSync(qf); key = s.size + ":" + s.mtimeMs; } catch {}
  try { seen = +((/\d+/.exec(fs.readFileSync(path.join(HOME, ".cursor"), "utf8")) || [0])[0]) || 0; } catch {}
  if ((key += "|" + seen) !== QI.key) {
    const unread = {}; let lines = []; try { lines = fs.readFileSync(qf, "utf8").split("\n").filter(Boolean); } catch {}
    for (const l of lines.slice(seen)) {
      try {
        const j = JSON.parse(l), p = j.project; if (typeof p !== "string") continue;
        if (j.action === "removed" || (j.action === "gate" && j.choice === "remove")) unread[p] = 0;   // its presses went with it (a new video may reuse the id)
        else if (!info(j)) unread[p] = (unread[p] || 0) + 1;
      } catch {}
    }
    QI = { key, unread };
  }
  // the video Claude is on (claude.json, from studio_state.py): only while it is still in the Studio and something of it is being worked on
  const c = obj(readJSON(path.join(HOME, "claude.json"), {})), cp = typeof c.project === "string" && /^[\w-]+$/.test(c.project) ? c.project : null;
  let on = null, cur = null;
  if (cp && c.at && Date.now() / 1000 - c.at < 20 * 60 && exists(path.join(pdir(cp), "project.json"))) {
    cur = cp;
    const busy = Object.values(state(cp).stages).includes("working") || Object.values(jobs(cp)).some(j => j.status === "running");
    if (busy) on = { id: cp, title: str(projectOf(cp).title) || cp, message: c.message || "" };
  }
  return { unread: QI.unread, on, cur, listening: listening() };
}
// presses that only tell Claude something (a new version made, a long recording sent to the chat, a video removed): nothing to wait for
const info = j => j.action === "version" || j.action === "removed" || (j.action === "gate" && j.choice !== "long");
// Queue: Claude is on another video (this one is queued behind it), or this one has presses Claude hasn't read yet.
// When Claude is on this very video, "here" is true (and listening, so the page says "Claude has this" rather than "Waiting for Claude").
function queueOf(id, st, q = queueIndex()) {
  const unread = q.unread[id] || 0, here = q.cur === id, on = q.on && q.on.id !== id ? q.on : null;
  const working = Object.values(st.stages || {}).includes("working"), waitingOnClaude = (st.turn || "claude") === "claude" && !working;
  return (unread || waitingOnClaude) && (on || unread) ? { behind: on, unread, here, listening: q.listening.on || here } : null;
}
function summary(id, q) {
  const p = projectOf(id), st = state(id), prog = obj(st.progress);
  return { id, title: str(p.title) || id, batch: p.batch || null, created: p.created || null, sample: !!p.sample, versionOf: p.versionOf || null,
    stages: st.stages, turn: st.turn || "claude", message: st.message || "", fix: st.fix || null,
    progress: prog.stage && !(prog.stage in st.stages && st.stages[prog.stage] !== "working") ? prog : null,
    finished: st.stages.preview === "done", gate: gateOf(id), queue: queueOf(id, st, q),
    thumb: exists(path.join(pdir(id), "thumb.jpg")) ? `/media/${id}/thumb.jpg` : null, duration: obj(readJSON(path.join(pdir(id), "media.json"), {})).duration || null,
    openNotes: notesOf(id).filter(n => n.status !== "done").length, jobs: jobs(id) };
}
const when = s => { const t = Date.parse(s || ""); return isNaN(t) ? 0 : t; };    // created is UTC (…Z) from the app, local time from older scripts: compare as times
function list() {
  let ids = []; try { ids = fs.readdirSync(PROJ).filter(d => /^[\w-]+$/.test(d) && exists(path.join(PROJ, d, "project.json"))); } catch {}
  const q = queueIndex();
  return ids.map(id => { try { return summary(id, q); } catch (e) { log("left", id, "out of the list:", e.message); return null; } }).filter(Boolean).sort((a, b) => when(b.created) - when(a.created));
}

// Fonts on this computer (for the caption font pickers): fontconfig when it's there, else each font file's own name table.
// Every face keeps its file, its index inside a .ttc collection and its PostScript name, so a collection's Bold or Italic is the real one.
// Cached in $STUDIO_HOME/fonts.json until a font folder changes (a newly installed font shows up at once); /api/fonts?refresh=1 rebuilds.
const FONT_DIRS = () => [path.join(os.homedir(), "Library/Fonts"), "/Library/Fonts", "/System/Library/Fonts", "/System/Library/Fonts/Supplemental", FONTDIR()];
let FONTS = null, FONTS_KEY = "", FONTS_JOB = null;
const fontsKey = () => FONT_DIRS().map(d => { try { return Math.round(fs.statSync(d).mtimeMs); } catch { return 0; } }).join(",");
function fontList(refresh) {
  const key = fontsKey(), cache = path.join(HOME, "fonts.json");
  if (!refresh && FONTS && key === FONTS_KEY) return Promise.resolve(FONTS);
  if (!refresh) { const c = readJSON(cache, null); if (c && c.key === key && Array.isArray(c.fonts)) { FONTS = c.fonts; FONTS_KEY = key; return Promise.resolve(FONTS); } }
  if (!FONTS_JOB) FONTS_JOB = buildFonts().then(f => { FONTS = f; FONTS_KEY = key; try { writeJSON(cache, { at: Date.now(), key, fonts: f }); } catch {} return f; })
    .catch(e => { log("fonts:", e.message); return FONTS || []; }).finally(() => { FONTS_JOB = null; });
  return FONTS_JOB;
}
const utf16 = b => { let s = ""; for (let i = 0; i + 1 < b.length; i += 2) s += String.fromCharCode(b.readUInt16BE(i)); return s; };
// the faces in one font file, from its name table: [{family, style, ps, index}] (a .ttc collection holds several)
function fontNames(file) {
  const out = []; let fd;
  try {
    fd = fs.openSync(file, "r"); const rd = (pos, n) => { const b = Buffer.alloc(Math.max(0, n)); return b.subarray(0, fs.readSync(fd, b, 0, b.length, pos)); };
    const head = rd(0, 12); if (head.length < 12) return out;
    let offs = [0];
    if (head.toString("latin1", 0, 4) === "ttcf") { const n = Math.min(head.readUInt32BE(8), 64), b = rd(12, 4 * n); offs = []; for (let i = 0; i + 4 <= b.length; i += 4) offs.push(b.readUInt32BE(i)); }
    offs.forEach((o, index) => {
      const dir = rd(o, 12); if (dir.length < 12) return;
      const nt = Math.min(dir.readUInt16BE(4), 200), recs = rd(o + 12, 16 * nt); let at = -1, len = 0;
      for (let i = 0; i + 16 <= recs.length; i += 16) if (recs.toString("latin1", i, i + 4) === "name") { at = recs.readUInt32BE(i + 8); len = recs.readUInt32BE(i + 12); }
      if (at < 0) return; const t = rd(at, Math.min(len, 1 << 20)); if (t.length < 6) return;
      const count = t.readUInt16BE(2), base = t.readUInt16BE(4), names = {};
      for (let i = 0; i < count && 6 + i * 12 + 12 <= t.length; i++) {
        const r = 6 + i * 12, plat = t.readUInt16BE(r), enc = t.readUInt16BE(r + 2), lang = t.readUInt16BE(r + 4), id = t.readUInt16BE(r + 6), n = t.readUInt16BE(r + 8), s = base + t.readUInt16BE(r + 10);
        if (![1, 2, 6, 16, 17].includes(id) || s + n > t.length) continue;
        let v = null, score = 0;
        if (plat === 3 && (enc === 1 || enc === 10)) { v = utf16(t.subarray(s, s + n)); score = lang === 0x409 ? 4 : 2; }
        else if (plat === 0) { v = utf16(t.subarray(s, s + n)); score = 3; }
        else if (plat === 1 && enc === 0) { v = t.toString("latin1", s, s + n); score = lang === 0 ? 1 : 0; }
        if (v && v.trim() && (!names[id] || score > names[id].score)) names[id] = { v: v.trim(), score };
      }
      const g = k => names[k] && names[k].v, family = g(16) || g(1);
      if (family) out.push({ family, style: g(17) || g(2) || "Regular", ps: g(6) || "", index });
    });
  } catch {} finally { if (fd !== undefined) try { fs.closeSync(fd); } catch {} }
  return out;
}
// last resort when a file's name table can't be read: guess family and style from the file name
const STYLE_RE = /^(.*?)(?:[-_ ]?((?:Extra|Ultra|Semi|Demi)?(?:Bold|Light|Black)(?:[-_ ]?Italic|[-_ ]?Oblique)?|Regular(?:[-_ ]?Italic)?|Italic|Oblique|Medium(?:[-_ ]?Italic)?|Heavy(?:[-_ ]?Italic)?|Thin(?:[-_ ]?Italic)?|Book|Roman|Hairline))?(?:-Trial)?\.(otf|ttf|ttc)$/i;
async function buildFonts() {
  const fam = {}, add = (family, style, file, index, ps) => {
    if (!family || family.startsWith(".") || family.startsWith("#") || !/\.(otf|ttf|ttc)$/i.test(file || "")) return;
    const f = fam[family] = fam[family] || { family, faces: {} }, k = style || "Regular"; if (!f.faces[k]) f.faces[k] = { file, index: +index || 0, ps: ps || "" };
  };
  try { (await run("fc-list", ["--format", "%{family[0]}|%{style[0]}|%{file}|%{index}|%{postscriptname}\n"], { timeout: 20000 })).split("\n").forEach(l => { const [a, b, f, i, ps] = l.split("|"); if (f) add(a.trim(), (b || "").trim(), f.trim(), i, (ps || "").trim()); }); } catch {}
  const dirs = Object.keys(fam).length ? [FONTDIR()] : [...FONT_DIRS(), path.join(process.env.WINDIR || "C:\\Windows", "Fonts"), path.join(process.env.LOCALAPPDATA || "", "Microsoft/Windows/Fonts")];
  for (const d of dirs) {
    let names = []; try { names = fs.readdirSync(d); } catch { continue; }
    for (const f of names) {
      if (!/\.(otf|ttf|ttc)$/i.test(f)) continue; const file = path.join(d, f), faces = fontNames(file);
      if (faces.length) for (const x of faces) add(x.family, x.style, file, x.index, x.ps);
      else { const m = f.match(STYLE_RE); if (m) add(m[1].replace(/[-_]+/g, " ").trim(), (m[2] || "Regular").replace(/[-_]+/g, " "), file, 0, ""); }
    }
  }
  const pick = (faces, want) => { const ks = Object.keys(faces); for (const w of want) { const k = ks.find(k => k.toLowerCase() === w) || ks.find(k => k.toLowerCase().includes(w)); if (k) return faces[k]; } return faces[ks[0]]; };
  return Object.values(fam).sort((a, b) => a.family.localeCompare(b.family)).map(f => {
    const b = pick(f.faces, ["bold", "heavy", "black", "semibold", "medium", "regular", "book"]), it = pick(f.faces, ["italic", "regular", "book", "medium", "bold"]);
    return { family: f.family, bold: b.file, italic: it.file, boldIndex: b.index, italicIndex: it.index, boldPs: b.ps, italicPs: it.ps, faces: Object.entries(f.faces).map(([style, x]) => ({ style, ...x })) };
  });
}
// one face of a .ttc collection as a standalone font (browsers only ever read a collection's first face)
function ttcFace(file, index) {
  let fd;
  try {
    fd = fs.openSync(file, "r"); const rd = (pos, n) => { const b = Buffer.alloc(n); const got = fs.readSync(fd, b, 0, n, pos); if (got < n) throw new Error("short font"); return b; };
    const head = rd(0, 12); if (head.toString("latin1", 0, 4) !== "ttcf") return null;
    if (index >= head.readUInt32BE(8)) return null;
    const off = rd(12 + 4 * index, 4).readUInt32BE(0), dir = rd(off, 12), n = dir.readUInt16BE(4), recs = rd(off + 12, 16 * n), tabs = [];
    let size = 12 + 16 * n;
    for (let i = 0; i < n; i++) { const t = { r: recs.subarray(i * 16, i * 16 + 16), at: recs.readUInt32BE(i * 16 + 8), len: recs.readUInt32BE(i * 16 + 12) }; if (t.len > 64e6) return null; tabs.push(t); size += (t.len + 3) & ~3; }
    const out = Buffer.alloc(size); dir.copy(out, 0); let pos = 12 + 16 * n;
    tabs.forEach((t, i) => { t.r.copy(out, 12 + 16 * i); out.writeUInt32BE(pos, 12 + 16 * i + 8); rd(t.at, t.len).copy(out, pos); pos += (t.len + 3) & ~3; });
    return out;
  } catch (e) { log("font face:", file, e.message); return null; } finally { if (fd !== undefined) try { fs.closeSync(fd); } catch {} }
}
function sendFont(req, res, file, index, maxAge) {
  if (/\.ttc$/i.test(file)) {
    const b = ttcFace(file, index || 0); if (!b) return send(res, 404, { error: "no font" });
    return send(res, 200, b, b.toString("latin1", 0, 4) === "OTTO" ? "font/otf" : "font/ttf", { "Cache-Control": "max-age=" + maxAge });
  }
  return stream(req, res, file, { "Cache-Control": "max-age=" + maxAge });
}

async function createProject(src, title, batch, uploaded) {   // uploaded: src is the app's own copy of a dragged-in video
  src = path.resolve(expand(src));
  if (!isFile(src)) bad(400, "Not found: " + src);
  const base = slug(title || path.basename(src)); let id = base;
  for (let n = 2; ; n++) { try { fs.mkdirSync(pdir(id)); break; } catch (e) { if (e.code !== "EEXIST") throw e; id = base + "-" + n; } }
  writeJSON(path.join(pdir(id), "project.json"), { id, title: title || path.basename(src).replace(/\.[^.]+$/, ""), source: src, batch: batch || null, created: new Date().toISOString(), ...(uploaded ? { uploaded: true } : {}) });
  writeJSON(path.join(pdir(id), "choices.json"), {});
  // The app does no editing itself: Claude picks the new video up from the handoff queue and runs everything (prep, transcript, cut...).
  await withState(id, st => { Object.assign(st, { stages: STAGE0(), seq: 0, turn: "claude", message: "Waiting for Claude to pick this up…" }); handoff(id, "videos", "added", null, st); });
  return id;
}
// a pasted / picked path: a video file that exists, or why not (checked for every path before any project is made)
function checkVideo(s) {
  const f = path.resolve(expand(String(s).trim().replace(/^['"]|['"]$/g, "")));
  let st; try { st = fs.statSync(f); } catch { return { path: f, error: "Not found: " + f }; }
  if (st.isDirectory()) return { path: f, error: "That's a folder, not a video: " + f };
  if (!st.isFile() || !VIDEO_EXT.test(f)) return { path: f, error: "Not a video file: " + path.basename(f) };
  return { path: f };
}
// the paste box splits on commas: put back together a file name that has a comma in it ("Reel 3, final.mp4")
function rejoin(list) {
  const out = [], ok = s => exists(path.resolve(expand(String(s).trim().replace(/^['"]|['"]$/g, ""))));
  for (let i = 0; i < list.length; i++) {
    let took = 0;
    if (!ok(list[i])) for (let k = 1; k <= 4 && i + k < list.length && !took; k++) for (const sep of [", ", ","]) { const j = list.slice(i, i + k + 1).join(sep); if (ok(j)) { out.push(j); took = k; break; } }
    if (took) i += took; else out.push(list[i]);
  }
  return out;
}

// Where dragged-in videos are copied: config "uploads_dir" (e.g. an external drive), else ~/edit-studio/uploads.
// A folder on a drive that isn't plugged in is an error, never a silent fallback to the internal disk.
function uploadsDir() {
  const want = expand(config().uploads_dir || "");
  if (!want) return { path: UPLOADS };
  const m = want.match(/^\/Volumes\/[^/]+/);
  if (m && !exists(m[0])) return { error: `The drive for uploads (${m[0].slice(9)}) isn't plugged in. Plug it in, or paste the video's file path instead of dragging it.` };
  try { fs.mkdirSync(want, { recursive: true }); return { path: want }; } catch (e) { return { error: "Can't use the uploads folder " + want + ": " + e.message }; }
}

// Use dropped videos WHERE THEY ARE instead of copying them. A browser never sees a dropped file's path, so the page sends
// name + size + date and this finds the same file on the Mac: Spotlight first, then the folders earlier videos came from.
// Only an exact match (same size; cloud placeholders last) counts. No match = the page falls back to copying.
async function locate(name, size, mtime) {
  if (!name || !(size >= 0)) return null;
  const ok = f => { try { const st = fs.statSync(f); return st.isFile() && st.size === size; } catch { return false; } };
  const same = f => path.basename(f).toLowerCase() === name.toLowerCase();
  let hits = [];
  try { hits = (await run("mdfind", ["-name", name], { timeout: 4000 })).split("\n").filter(f => f && same(f) && ok(f)); } catch {}
  if (!hits.length) {
    const c = config(), up = expand(c.uploads_dir || "") || UPLOADS, roots = new Set(c.search_dirs.map(expand));
    let ids = []; try { ids = fs.readdirSync(PROJ); } catch {}
    for (const id of ids) { const src = str(projectOf(id).source) || ""; if (src && !src.startsWith(up)) { const d = path.dirname(src); roots.add(d); roots.add(path.dirname(d)); } }
    for (const r of roots) {
      if (!r || !exists(r)) continue;
      try { hits = (await run("find", [r, "-maxdepth", "3", "-iname", name, "-size", `${size}c`], { timeout: 6000 })).split("\n").filter(f => f && same(f) && ok(f)); } catch {}
      if (hits.length) break;
    }
  }
  const score = f => (f.includes("/Library/CloudStorage/") ? 10 : 0) + (mtime && Math.abs(fs.statSync(f).mtimeMs - mtime) < 2000 ? 0 : 1);
  try { return hits.sort((a, b) => score(a) - score(b))[0] || null; } catch { return hits[0] || null; }
}
// The Mac's own file and folder pickers (real paths, nothing copied). One at a time: a second press says the window is already open.
let PICKING = false;
async function macPicker(lines) {
  if (PICKING) bad(409, "A Mac window is already open for this. It may be behind this window.");
  PICKING = true;
  try { return await run("osascript", lines.flatMap(l => ["-e", l]), { timeout: 600000 }); } finally { PICKING = false; }
}
async function choose() {
  const out = await macPicker(["activate", 'set fs to choose file with prompt "Choose videos for Clyp" of type {"public.movie"} with multiple selections allowed',
    'set o to ""', "repeat with f in fs", "set o to o & POSIX path of f & linefeed", "end repeat", "o"]);
  return out.split("\n").map(x => x.trim()).filter(Boolean);
}

// Is a Claude session listening? scripts/wait_for.py writes $STUDIO_HOME/listening.json {pid, since} while it waits.
// "working": Claude's last heartbeat (claude.json) is recent, or a press was just delivered (.cursor moved) and Claude is reading the brief.
function listening() {
  const c = obj(readJSON(path.join(HOME, "claude.json"), {}));
  let working = !!(c.at && Date.now() / 1000 - c.at < 15 * 60);
  if (!working) try { working = Date.now() - fs.statSync(path.join(HOME, ".cursor")).mtimeMs < 5 * 60e3; } catch {}
  const l = obj(readJSON(path.join(HOME, "listening.json"), null)); if (!l.pid) return { on: false, working };
  try { process.kill(+l.pid, 0); return { on: true, since: l.since, working }; } catch { return { on: false, working }; }
}
// ElevenLabs key present? Exactly scripts/stt.py key_source() (so the app and the transcriber always agree):
//   1. a non-empty ELEVENLABS_API_KEY in the environment (its value read like a profile line's);
//   1b. else the key the app's Connect button saved ($CLYP_HOME/.secrets/elevenlabs);
//   2. else, in the order .zshrc .zprofile .zshenv .bash_profile .bashrc .profile, the first file whose LAST `[export] ELEVENLABS_API_KEY=` line
//      (at the start of the line) has a non-empty value: surrounding quotes stripped, or unquoted up to the first space, ';' or '#'
//      (so `ELEVENLABS_API_KEY=sk_abc; export ELEVENLABS_API_KEY` and `...=sk_abc #mine` count, and `...=#none` / `...=;` don't).
// Whitespace is Python's (str.isspace = re's \s), lines split like Python's text files. Only whether it exists: the key is never read out or sent to the page.
const PYWS = "\\t\\n\\x0b\\x0c\\r\\x1c-\\x1f \\x85\\xa0\\u1680\\u2000-\\u200a\\u2028\\u2029\\u202f\\u205f\\u3000";
const PY_EDGES = new RegExp(`^[${PYWS}]+|[${PYWS}]+$`, "g"), PY_CUT = new RegExp(`[${PYWS};#]`), KEY_LINE = new RegExp(`^[${PYWS}]*(?:export[${PYWS}]+)?ELEVENLABS_API_KEY=([\\s\\S]*)`);
const KEY_RC = [".zshrc", ".zprofile", ".zshenv", ".bash_profile", ".bashrc", ".profile"];
function keyValue(raw) {                                   // stt.py _key_value
  let v = String(raw).replace(PY_EDGES, "");
  if (v[0] === "'" || v[0] === '"') { const end = v.indexOf(v[0], 1); v = end > 0 ? v.slice(1, end) : v.slice(1); }
  else v = v.split(PY_CUT)[0] || "";                        // re.split(r"[\s;#]", v, 1)[0]
  return v.replace(PY_EDGES, "");
}
// UTF-8 with Python's errors="ignore": malformed bytes are dropped, a real U+FFFD in the file (bytes EF BF BD) stays. EF only ever starts a
// sequence, so splitting on those three bytes changes nothing else; each piece's own replacement characters are the malformed bytes.
const FFFD = Buffer.from([0xef, 0xbf, 0xbd]);
function utf8Ignore(buf) {
  const parts = []; let at = 0;
  for (let i; (i = buf.indexOf(FFFD, at)) !== -1; at = i + 3) parts.push(buf.subarray(at, i));
  parts.push(buf.subarray(at));
  return parts.map(b => b.toString("utf8").replace(/\uFFFD/g, "")).join("\uFFFD");
}
function hasElevenLabsKey() {
  if (keyValue(process.env.ELEVENLABS_API_KEY || "")) return true;
  try { if (process.env.CLYP_HOME && fs.readFileSync(path.join(process.env.CLYP_HOME, ".secrets", "elevenlabs"), "utf8").replace(/\s/g, "")) return true; } catch {}   // stt.py _clyp_secret: the Connect button's key, read fresh
  for (const rc of KEY_RC) {
    let txt; try { txt = utf8Ignore(fs.readFileSync(path.join(os.homedir(), rc))); } catch { continue; }
    let v = "";
    for (const line of txt.split(/\r\n|\r|\n/)) { const m = KEY_LINE.exec(line); if (m) v = keyValue(m[1]); }
    if (v) return true;
  }
  return false;
}

// files the app may stream: anything inside the project folder, plus files Claude or the user referenced (alternatives, music)
const playRefs = new Map();      // project id -> the files its option pages name (/play): their pictures and fonts, often outside the project
function allowed(id, f, asked) {
  const d = pdir(id), real = path.resolve(f);
  if (real.startsWith(d + path.sep) || (playRefs.get(id) || new Set()).has(real)) return true;
  const refs = JSON.stringify(["visuals.json", "suggest.json", "preview.json", "exports.json", "more.json", "project.json"].map(x => readJSON(path.join(d, x), {})));
  if (refs.includes(JSON.stringify(real)) || (asked && refs.includes(JSON.stringify(asked)))) return true;
  const m = expand(config().music_dir); return !!(m && AUDIO_EXT.test(real) && real.startsWith(path.resolve(m) + path.sep));   // the music folder: songs only
}
// the Hook and Visuals stages show the real video: one frame of the cut (faces.py frame), made once and kept for this cut, a few at a time so a long list never swamps the Mac
const FRAME_MAX = 3, frameJobs = new Map(), frameWait = []; let frameRuns = 0;
const musicScans = new Map();
// AURAi (the owner 2026-11-08): the edit's frame, the same rule as scripts/edit_frame.py: long-form / 16:9 styles stay 16:9; horizontal
// footage on a short-form template that edits wide (catalog "wideFootage") is a 16:9 edit; the rest are 9:16 reels
function editFrame(id) {
  const d = pdir(id), C = obj(readJSON(path.join(d, "choices.json"), {})), M = obj(readJSON(path.join(d, "media.json"), {}));
  const sid = C.style || obj(arr(obj(readJSON(path.join(d, "suggest.json"), {})).recommended)[0]).style, S = arr(catalog().styles);
  let st = S.find(x => x && x.id === sid) || {}; if (st.mine) st = S.find(x => x && x.id === st.base) || st;
  if (st.kind === "long" || st.aspect === "16:9") return "16:9";
  return st.wideFootage && M.aspect === "16:9" && (st.kind === "reel" || !st.kind) ? "16:9" : "9:16";
}
function frameOf(id, t, layer, fg) {
  const d = pdir(id); let stamp = 0; try { stamp = Math.round(fs.statSync(path.join(d, "work/edl_seconds.json")).mtimeMs); } catch {}
  const wk = layer !== "source" && editFrame(id) === "16:9" ? "w" : "";       // a 16:9 edit's frames are kept apart from the reel's
  const dir = path.join(d, "work/frames"), base = path.join(dir, `${layer}${wk}_${Math.round(t * 1000)}_${stamp}`), jpg = base + ".jpg", png = base + ".png", want = fg ? png : jpg;
  if (isFile(want)) return Promise.resolve(want);
  if (frameJobs.has(want)) return frameJobs.get(want);
  const job = new Promise(ok => frameWait.push(ok)).then(async () => {
    try { fs.mkdirSync(dir, { recursive: true }); if (!isFile(jpg) || fg) await run(PY(), [path.join(SKILL, "scripts/faces.py"), "frame", id, String(t), jpg, "--layer", layer, ...(fg ? ["--fg", png] : [])], { timeout: 90000 }); return want; }
    finally { frameJobs.delete(want); frameRuns--; if (frameWait.length) { frameRuns++; frameWait.shift()(); } }
  });
  frameJobs.set(want, job); if (frameRuns < FRAME_MAX) { frameRuns++; frameWait.shift()(); }
  return job;
}
// the locked cut's footage (studio_media.py), for playing a Visuals moment under its picture. Missing until the footage is made: the app falls back to a frame.
function footageOf(id, key) {
  const base = expand(config().media_dir), man = obj(readJSON(path.join(base ? path.join(base, id) : path.join(pdir(id), "media"), "manifest.json"), {})), f = str(man[key]);
  return f && isFile(f) ? f : null;
}
// Send a file, with Range. Never takes the app down: a bad or unsatisfiable range gets 416 (several ranges or other units: the whole file),
// a read error (drive asleep or unplugged, no permission, a render replacing the file) ends only that response, an aborted request closes the file.
const CHUNK = 8 * 1024 * 1024;
function stream(req, res, f, headers) {
  let size; try { const st = fs.statSync(f); if (!st.isFile()) return send(res, 404, { error: "not available" }); size = st.size; } catch { return send(res, 404, { error: "not available" }); }
  const type = MIME[path.extname(f).toLowerCase()] || "application/octet-stream", r = req.headers.range;
  let s = 0, e = size - 1, part = false;
  const m = typeof r === "string" ? /^\s*bytes\s*=\s*(\d*)\s*-\s*(\d*)\s*$/i.exec(r) : null;
  if (m && (m[1] || m[2])) {
    if (m[1]) { s = +m[1]; e = m[2] ? Math.min(+m[2], size - 1) : Math.min(size - 1, s + CHUNK - 1); } else { s = Math.max(0, size - +m[2]); e = size - 1; if (!+m[2]) s = size; }
    if (!size || s >= size || e < s) return send(res, 416, { error: "range not satisfiable" }, "application/json", { "Content-Range": `bytes */${size}`, "Accept-Ranges": "bytes" });
    part = true;
  }
  const h = { "Content-Type": type, "Accept-Ranges": "bytes", "Cache-Control": "no-store", "Content-Length": part ? e - s + 1 : size, ...(part ? { "Content-Range": `bytes ${s}-${e}/${size}` } : {}), ...headers };
  if (req.method === "HEAD" || !size) { res.writeHead(part ? 206 : 200, h); return res.end(); }
  const rs = fs.createReadStream(f, { start: s, end: e }), want = e - s + 1;
  res.on("close", () => rs.destroy());
  rs.once("error", err => { if (!res.headersSent) send(res, err.code === "EACCES" || err.code === "EPERM" ? 403 : 404, { error: "Couldn't read that file (" + (err.code || err.message) + ")" }); else res.destroy(); });
  rs.once("open", () => {
    if (res.headersSent || res.destroyed) return rs.destroy();
    res.writeHead(part ? 206 : 200, h);
    pipeline(rs, res, err => { if (err && err.code !== "ERR_STREAM_PREMATURE_CLOSE") log("stream", f, err.code || err.message); else if (!err && rs.bytesRead < want) res.destroy(); });   // the file shrank mid-send: end it, the player asks again
  });
}

// what the user decided, in words, for Claude (also printed by scripts/wait_for.py)
function brief(id) {
  return run(PY(), [path.join(SCRIPTS, "studio_state.py"), pdir(id), "brief"], { timeout: 60000, env: { ...process.env, STUDIO_HOME: HOME } })
    .catch(e => (e.stdout || "") + "\n(Couldn't finish the brief: " + String(e.stderr || e.message).trim().split("\n").pop() + ")");
}

// One line per press, in the project's own log and the shared queue Claude listens to. The press's extra fields can't replace these five.
function handoff(id, stage, action, extra, st) {
  st = st || state(id); st.seq = (+st.seq || 0) + 1;
  const line = { seq: st.seq, project: id, stage, action, at: new Date().toISOString() };
  for (const [k, v] of Object.entries(obj(extra))) if (!(k in line) && /^[A-Za-z][\w-]{0,40}$/.test(k) && v !== undefined) line[k] = v;
  const text = jline(line); if (text.length > 64 * 1024) bad(413, "That press carried too much text.");
  fs.appendFileSync(path.join(pdir(id), "handoff.jsonl"), text + "\n");
  fs.appendFileSync(path.join(HOME, "handoff.jsonl"), text + "\n");       // one queue for every project (batches)
  return { st, line };
}

// ---------- notes: merged by id, so a save in the app and Claude's replies / done marks never wipe each other (protocol.md, Notes)
const stamp = n => { const t = Date.parse(n && n.updatedAt || ""); return isNaN(t) ? 0 : t; };
function mergeNotes(disk, incoming, deleted) {
  const del = new Set(arr(deleted).map(String)), byId = new Map(disk.filter(n => n.id != null).map(n => [String(n.id), n])), out = [], seen = new Set();
  for (const r of incoming) {
    if (!r || typeof r !== "object" || Array.isArray(r) || r.id == null) continue;
    const id = String(r.id); if (seen.has(id) || del.has(id)) continue; seen.add(id);
    const d = byId.get(id); if (!d) { out.push(r); continue; }
    // a newer edit wins; the same updatedAt is the same edit sent again (a retry), so it changes nothing (and can't undo Claude's done mark).
    // Neither stamped (an old page): the request's, as before
    const n = { ...d }, fresh = stamp(r) > stamp(d) || (!stamp(r) && !stamp(d));
    if (fresh) { for (const k of ["text", "t", "t1", "tag", "eventId", "version", "status"]) if (k in r) n[k] = r[k]; if (r.updatedAt) n.updatedAt = r.updatedAt; }
    if ("reply" in d) n.reply = d.reply; else delete n.reply;               // Claude's reply and its time are Claude's: always from the file
    if ("repliedAt" in d) n.repliedAt = d.repliedAt; else delete n.repliedAt;
    if (d.repliedAt && Date.parse(d.repliedAt) > stamp(r)) n.status = d.status;   // Claude marked it done after this edit was made
    out.push(n);
  }
  for (const d of disk) if (d.id == null || (!seen.has(String(d.id)) && !del.has(String(d.id)))) out.push(d);   // on disk, not in this save, not deleted: stays
  return out;
}
// The read-merge-write holds notes.json.lock (Claude's `studio_state.py <id> reply` takes the same lock), so a reply written meanwhile is
// never lost and a note saved here is never written over. A file that doesn't parse is read again for up to 200 ms; one that still doesn't
// is never merged into: a fresh one (changed in the last 5 s) answers 503 and the page sends again, an old one is kept as notes.json.unreadable-<time>.
async function saveNotes(req, id, ver) {
  const b = await body(req), incoming = Array.isArray(b) ? b : arr(obj(b).notes), deleted = Array.isArray(b) ? [] : arr(obj(b).deleted), now = new Date().toISOString();
  for (const n of incoming) if (n && typeof n === "object") { if (!n.version && ver) n.version = ver; if (!n.at) n.at = n.created || now; }
  const f = path.join(pdir(id), "notes.json"), release = await lockFile(f + ".lock", "notes lock " + id);
  try {
    let disk = notesStrict(f);
    for (let i = 0; disk === null && i < 8; i++) { await sleep(25); disk = notesStrict(f); }
    if (disk === null) {
      let age = 0; try { age = Date.now() - fs.statSync(f).mtimeMs; } catch {}
      if (age < 5000) bad(503, "The notes are being written right now. They'll save in a moment.", { retry: true });
      const aside = `${f}.unreadable-${Date.now()}`; fs.renameSync(f, aside); log("notes.json for", id, "isn't valid JSON: kept as", path.basename(aside)); disk = [];
    }
    const merged = mergeNotes(disk, incoming, deleted); writeJSON(f, merged); return merged;
  } finally { release(); }
}

// ---------- direct edits: edits.json {"items": [...]}, what the creator changed on the Preview timeline (protocol.md, Direct edits). The app only records them; Claude does the work.
// Written by the app under edits.json.lock and by `studio_state.py <id> edit-done` under the same lock, merged by id like notes.json.
const EDIT_KINDS = ["caption-text", "caption-emphasis", "caption-lines", "move", "remove", "layout", "hook-timing", "slot-add", "slot-remove", "slot-media", "graphic-text", "sfx-mute", "sfx-add", "mix", "keep-version"];
const editList = n => arr(Array.isArray(n) ? n : obj(n).items).filter(x => x && typeof x === "object" && !Array.isArray(x) && x.id != null);
const editsOf = id => editList(readJSON(path.join(pdir(id), "edits.json"), {}));
function editsStrict(f) {   // [] when there is none yet, null when it doesn't parse (half-written); any other read error is thrown, so nothing is written over it
  let t; try { t = fs.readFileSync(f, "utf8"); } catch (e) { if (e.code === "ENOENT") return []; throw new Error("Couldn't read the edits (" + (e.code || e.message) + ")"); }
  try { return editList(JSON.parse(t)); } catch { return null; }
}
// read-merge-write under the lock; a file that won't parse is read again for up to 200 ms, then a fresh one answers 503 (the page sends again) and an old one is set aside, as for notes
async function withEdits(id, fn) {
  const f = path.join(pdir(id), "edits.json"), release = await lockFile(f + ".lock", "edits lock " + id);
  try {
    let disk = editsStrict(f);
    for (let i = 0; disk === null && i < 8; i++) { await sleep(25); disk = editsStrict(f); }
    if (disk === null) {
      let age = 0; try { age = Date.now() - fs.statSync(f).mtimeMs; } catch {}
      if (age < 5000) bad(503, "The edits are being written right now. They'll save in a moment.", { retry: true });
      const aside = `${f}.unreadable-${Date.now()}`; fs.renameSync(f, aside); log("edits.json for", id, "isn't valid JSON: kept as", path.basename(aside)); disk = [];
    }
    const out = fn(disk); if (out.items) writeJSON(f, { items: out.items }); return out;
  } finally { release(); }
}
// only "pending" is the creator's to change. Sent, done and failed belong to Claude: status, reply and repliedAt always come from the file. A newer updatedAt wins, as for notes
function mergeEdits(disk, incoming, deleted) {
  const del = new Set(arr(deleted).map(String)), byId = new Map(disk.map(x => [String(x.id), x])), now = new Date().toISOString();
  for (const r of incoming) {
    if (!r || typeof r !== "object" || Array.isArray(r) || r.id == null) bad(400, "An edit needs an id.");
    if (!EDIT_KINDS.includes(r.kind)) bad(400, "Unknown kind of edit: " + String(r.kind).slice(0, 40));
    if (!("to" in r) && !["remove", "slot-remove", "sfx-mute"].includes(r.kind)) bad(400, r.kind + " needs a \"to\".");
    for (const k of ["t", "t1"]) if (r[k] != null && !(typeof r[k] === "number" && isFinite(r[k]) && r[k] >= 0)) bad(400, k + " has to be a time in seconds.");
    const id = String(r.id).slice(0, 80), d = byId.get(id); if (del.has(id)) continue;
    if (d && d.status !== "pending") continue;                                                  // already with Claude: this page's copy can't change it
    if (d && stamp(r) && stamp(r) <= stamp(d)) continue;                                        // the same change sent again (a retry)
    const n = { id, kind: r.kind, status: "pending", at: (d && d.at) || now, updatedAt: r.updatedAt || now };
    for (const k of ["t", "t1", "target", "from", "to", "version"]) if (r[k] !== undefined && r[k] !== null) n[k] = r[k];
    byId.set(id, n);
  }
  for (const i of del) { const d = byId.get(i); if (d && (d.status === "pending" || d.status === "failed")) byId.delete(i); }   // sent or done: stays, Claude has it
  return [...byId.values()];
}
const pressedLast = id => { try { const t = fs.readFileSync(path.join(pdir(id), "handoff.jsonl"), "utf8").trim(); return JSON.parse(t.slice(t.lastIndexOf("\n") + 1)); } catch { return {}; } };
// a finished or approved edit can be looked at, not changed (a new version changes it): the Studio's own rule (finishedOnce), plus "approved and the final is rendering"
function editLocked(id) {
  const st = state(id), p = st.stages.preview;
  return p === "done" || (p === "working" && (!!st.finished || arr(obj(readJSON(path.join(pdir(id), "exports.json"), {})).files).length > 0 || pressedLast(id).action === "approve"));
}
async function saveEdits(req, id, ver) {
  const b = await bodyObj(req), incoming = arr(b.items), deleted = arr(b.deleted);
  if (incoming.length > 2000 || deleted.length > 2000) bad(413, "That's more edits than the app takes in one go.");
  if (editLocked(id)) bad(409, "This edit is finished. Make a new version to change it.");
  if (ver) for (const r of incoming) if (r && typeof r === "object" && !r.version) r.version = ver;
  return (await withEdits(id, disk => ({ items: mergeEdits(disk, incoming, deleted) }))).items;
}
// "Send edits": every waiting edit (on every trial version) goes to Claude in one press; returns how many. Never for a finished edit, and an empty press says so
async function sendEdits(id) {
  if (editLocked(id)) bad(409, "This edit is finished. Make a new version to change it.");
  const out = await withEdits(id, disk => { const sent = disk.filter(x => x.status === "pending"); if (!sent.length) return { n: 0 }; const at = new Date().toISOString(); for (const x of sent) { x.status = "sent"; x.sentAt = at; } return { items: disk, n: sent.length }; });
  if (!out.n) bad(409, "There are no edits waiting to send.");
  return out.n;
}
// what a page needs to draw them. keep-version names the version to keep, so it shows on every version
const editsFor = (items, vers, ver) => { const ids = vers.map(v => String(v.id)); return items.filter(x => x.kind === "keep-version" || !x.version || (ids.includes(String(x.version)) ? String(x.version) : ids[0]) === String(ver.id)); };
function editsPayload(id, vers, ver) {
  const st = state(id), C = obj(readJSON(path.join(pdir(id), "choices.json"), {})), sid = C.style || obj(arr(obj(readJSON(path.join(pdir(id), "suggest.json"), {})).recommended)[0]).style, style = arr(obj(readJSON(path.join(SKILL, "catalog/catalog.json"), {})).styles).find(s => s && s.id === sid) || {};
  return { items: editsFor(editsOf(id), vers, ver), locked: editLocked(id), working: st.stages.preview === "working", sample: isSample(id),
    layouts: style.kind === "caption" || style.clone ? [] : arr(style.editLayouts).length ? style.editLayouts : arr(style.layouts).length > 1 ? style.layouts : [], noMedia: !!style.noMedia, noHook: style.hook === "none", stills: !!style.stillsOnly, cant: { ...obj(style.cantEdit), ...(!["voiceover", undefined].includes(obj(readJSON(path.join(pdir(id), "vlog.json"), {})).mode) ? { "mix-voice": "This vlog has no voice" } : {}) }, sound: style.kind !== "caption",
    slots: style.kind === "caption" || obj(style.cantEdit)["slot-media"] ? [] : custom.slotsFor(id), kinds: !style.id ? ["broll", "image", "graphic"] : [...(arr(style.pace).includes("broll") ? ["broll", "image"] : []), ...(arr(style.pace).includes("graphics") ? ["graphic"] : [])], mix: obj(obj(C.sound).mix), music: obj(C.sound).music !== false, sfxOff: (obj(C.sound).sfx || obj(style.soundDefaults).sfx) === "off" };
}
// the moments a drag snaps to that aren't on the timeline already: every word's start and end on the cut clock. Only the first version's clock is this cut's
function snapOf(id, vers, ver) {
  if (ver !== vers[0]) return { words: [] };
  const w = readJSON(path.join(pdir(id), "work", "cut_words.json"), []), out = [];
  for (const x of arr(w)) { const r = Array.isArray(x) ? { s: x[0], e: x[1], w: x[2] } : obj(x); if (+r.e > +r.s) out.push([+(+r.s).toFixed(3), +(+r.e).toFixed(3), String(r.w ?? "")]); }
  return { words: out };
}
// the sounds a creator can add at the playhead: creator setup's sfx_map.json, then the audio files in their sound-effects folder
function sfxList() {
  const c = config(), m = obj(readJSON(path.join(os.homedir(), ".claude/creator-profile/assets/sfx_map.json"), {})), out = [], seen = new Set();
  const add = (name, file) => { if (typeof file === "string" && file && !seen.has(file) && out.length < 300) { seen.add(file); out.push({ name, file }); } };
  for (const [k, v] of Object.entries(obj(m.sounds))) add(k, obj(v).file);
  const d = expand(c.sfx_dir); let names = []; try { if (d) names = fs.readdirSync(d); } catch {}
  for (const f of names.sort()) if (!f.startsWith(".") && /\.(mp3|wav|m4a|aac|aif|aiff|flac|ogg)$/i.test(f)) add(f.replace(/\.[^.]+$/, ""), path.join(d, f));
  return out;
}
const sfxFile = f => sfxList().some(x => x.file === f) && AUDIO_EXT.test(f) && isFile(f) ? f : null;
// Compare versions: the versions a creator can put side by side, the current one last. Earlier previews (preview.json history) and the other trial versions
function compareOf(id, pv, vers, ver) {
  const out = [], e = encodeURIComponent(id), hist = arr(pv.history).filter(h => h && typeof h.video === "string" && h.video);
  hist.forEach((h, i) => out.push({ key: "h" + i, label: String(h.label || "v" + (i + 1)), url: `/rv/media/${e}/history/${i}`, at: h.at || null, changes: arr(h.changes).filter(x => typeof x === "string") }));
  for (const v of vers) if (v !== ver && v.video) out.push({ key: "v:" + v.id, label: String(v.label || v.id), url: `/rv/media/${e}/edited?v=${encodeURIComponent(v.id)}`, trial: String(v.id) });
  out.push({ key: "current", label: "Current", url: `/rv/media/${e}/edited` + (vers.length > 1 ? `?v=${encodeURIComponent(ver.id)}` : ""), current: true });
  return out;
}

// ---------- Preview stage (Review v2 inside the Studio): versions, their own timelines, the real length and shape of the video
const versionsOf = pv => { const v = arr(pv.versions).filter(x => x && typeof x === "object" && x.id != null); return v.length ? v : [{ id: "main", label: "Main", video: pv.video }]; };
const notesForVersion = (notes, vers, ver) => { const ids = vers.map(v => String(v.id)); return notes.filter(n => (ids.includes(String(n.version)) ? String(n.version) : ids[0]) === String(ver)); };
const fpsOf = m => { if (+m.fpsFloat > 0) return +m.fpsFloat; const [a, b] = String(m.fps || "").split("/").map(Number); return a > 0 ? (b > 0 ? a / b : a) : 0; };
const PROBES = new Map();
async function probe(f) {   // {duration, width, height, fps} of a video (ffprobe, cached per file version); {} when it can't be read
  let st; try { st = fs.statSync(f); } catch { return {}; } const key = `${f}|${st.size}|${st.mtimeMs}`;
  if (PROBES.has(key)) return PROBES.get(key);
  let out = {};
  try {
    const j = JSON.parse(await run("ffprobe", ["-v", "error", "-select_streams", "v:0", "-show_entries", "stream=width,height,r_frame_rate,avg_frame_rate:stream_tags=rotate:stream_side_data=rotation:format=duration", "-of", "json", f], { timeout: 15000 }));
    const s = arr(j.streams)[0] || {}, rot = Math.abs(+((s.tags || {}).rotate || (arr(s.side_data_list).find(x => "rotation" in x) || {}).rotation || 0)) % 180 === 90;
    const rate = r => { const [a, b] = String(r || "").split("/").map(Number); const v = a > 0 ? (b > 0 ? a / b : a) : 0; return v > 0 && v <= 240 ? +v.toFixed(3) : 0; };   // 0/0 or a bogus 90000: none
    out = { duration: +(j.format || {}).duration || 0, width: rot ? s.height : s.width, height: rot ? s.width : s.height, fps: rate(s.avg_frame_rate) || rate(s.r_frame_rate) };   // avg first: a phone's variable-rate file has a 60 or 600 r_frame_rate
  } catch {}
  if (PROBES.size > 200) PROBES.clear(); PROBES.set(key, out); return out;
}
// the preview video's [size, mtimeMs] (several trial versions: their sizes added up, the latest time), so a new render written over the same
// file name still reloads the player (studio.js keys it on preview.json and this); null while there is no video yet
function previewStat(d, pv) {
  let size = 0, t = 0, any = false;
  for (const v of versionsOf(obj(pv))) {
    const f = typeof v.video === "string" && v.video ? (path.isAbsolute(v.video) ? v.video : path.join(d, v.video)) : null; if (!f) continue;
    try { const s = fs.statSync(f); if (s.isFile()) { size += s.size; t = Math.max(t, s.mtimeMs); any = true; } } catch {}
  }
  return any ? [size, t] : null;
}
// which preview version a request means (?v=, else the first), and the files that go with each version
function rvPick(id, vq) {
  const d = pdir(id), pv = obj(readJSON(path.join(d, "preview.json"), {})), vers = versionsOf(pv), ver = vers.find(x => String(x.id) === vq) || vers[0];
  const abs2 = f => typeof f === "string" && f ? (path.isAbsolute(f) ? f : path.join(d, f)) : null;
  const main = () => obj(readJSON(path.join(d, "review", "timeline.json"), {}));
  // a trial version's own timeline when Claude made one (versions[i].timeline), else the main review/timeline.json (which belongs to the first)
  const tlOf = v => { const own = abs2(v.timeline); return own ? obj(readJSON(own, {})) : v === vers[0] ? main() : {}; };
  // the untouched footage is the same for every version: its own timeline's, else the main one's
  const originalOf = v => abs2(tlOf(v).original) || abs2(main().original);
  // what /rv/media serves, and so what the manifest says is there (the two always agree): the version's video (preview.json), and the
  // untouched cut its timeline names, a video file even when it lies outside the project (e.g. a cut master on the media drive)
  const fileOf = which => {
    const f = which === "edited" ? abs2(ver.video) : originalOf(ver);
    return f && isFile(f) && (allowed(id, f) || (which === "original" && VIDEO_EXT.test(f))) ? f : null;
  };
  return { d, pv, vers, ver, abs2, main, tlOf, originalOf, fileOf, multi: vers.length > 1 };
}
async function rvManifest(id, vq) {
  const { d, vers, ver, abs2, main, tlOf, fileOf } = rvPick(id, vq), pr = projectOf(id), media = obj(readJSON(path.join(d, "media.json"), {}));
  const lenOf = async (v, tl) => { if (+tl.duration) return +tl.duration; const f = abs2(v.video); return f && exists(f) ? (await probe(f)).duration || null : null; };   // no timeline yet: the video itself
  const edited = abs2(ver.video), vp = edited && isFile(edited) ? await probe(edited) : {};
  // timeline: "own" (the version's own, or the main one for the first version), "shared" (a trial version Claude made no timeline for that
  // is the same length as the main cut, e.g. the same cut with another hook: the main timeline's edits), "none" (a different cut, not ready yet)
  let tl = tlOf(ver), timeline = isFile(abs2(ver.timeline) || "") || ver === vers[0] ? "own" : "none";
  if (timeline === "none") {
    const m = main(), ml = +m.duration || await lenOf(vers[0], {}) || 0;
    if (arr(m.events).length && (!vp.duration || !ml || Math.abs(vp.duration - ml) <= 0.5)) { tl = { ...m, duration: vp.duration || ml }; timeline = "shared"; }
  }
  let dur = await lenOf(ver, tl) || 0, W = +tl.width || 0, H = +tl.height || 0;
  if (!W || !H) { W = W || vp.width || 0; H = H || vp.height || 0; }
  if (!dur && ver === vers[0]) dur = +media.duration || 0;
  W = W || 720; H = H || 1280;
  const lens = await Promise.all(vers.map(v => v === ver ? dur || null : lenOf(v, tlOf(v))));
  // frames: the version's own timeline's fps, else its own video's (a trial version may be another frame rate), else the main timeline's
  const fps = (timeline === "own" && +tl.fps) || vp.fps || +main().fps || fpsOf(media) || 30;
  return { title: pr.title || id, duration: dur || 1, width: W, height: H, aspect: W / H, fps, version: String(ver.id), timeline,
    versions: vers.map((v, i) => ({ id: String(v.id), label: v.label || String(v.id), duration: lens[i] })),
    events: arr(tl.events), sections: arr(tl.sections), transcript: arr(tl.transcript),
    media: { edited: !!fileOf("edited"), original: !!fileOf("original") } };
}

// ---------- projects: rename, a new version, remove (to the Trash), the sample
// bytes in a file or folder (links not followed), and whether a folder's disk has room for that much plus 1 GB; false when it can't be told
async function sizeOf(f) {
  let s; try { s = await fs.promises.lstat(f); } catch { return 0; }
  if (!s.isDirectory()) return s.isFile() ? s.size : 0;
  let n = 0, names = []; try { names = await fs.promises.readdir(f); } catch {}
  for (const x of names) n += await sizeOf(path.join(f, x));
  return n;
}
async function roomFor(src, dir) {
  if (typeof fs.promises.statfs !== "function") return false;
  try { const v = await fs.promises.statfs(dir); return v.bavail * v.bsize - await sizeOf(src) > 1024 ** 3; } catch { return false; }
}
// A file or folder to the Trash (a unique name). On another drive it goes to that drive's own Trash (.Trashes/<uid>), judged on the REAL
// path, so a $STUDIO_HOME that is a symlink to an external drive never copies a project onto the boot disk. A copy across disks happens only
// when the Trash's disk has room for it, and a copy that fails part-way is removed again. Otherwise it is set aside, in <aside>/.trash-<name>-<time>.
async function toTrash(src, name, aside) {
  let real = src; try { real = fs.realpathSync(src); } catch {}
  const T = path.join(os.homedir(), ".Trash"), free = (dir, n) => { let f = path.join(dir, n); for (let i = 2; exists(f); i++) f = path.join(dir, `${n} ${i}`); return f; };
  let dest = null;
  try { fs.mkdirSync(T, { recursive: true }); dest = free(T, name); fs.renameSync(real, dest); return dest; } catch (e) {
    if (e.code === "EXDEV") {
      const vol = /^\/Volumes\/[^/]+/.exec(real);
      if (vol && process.getuid) try { const vt = path.join(vol[0], ".Trashes", String(process.getuid())); fs.mkdirSync(vt, { recursive: true }); const f = free(vt, name); fs.renameSync(real, f); return f; } catch {}
      if (dest && await roomFor(real, T)) {
        let copied = false;
        try { await fs.promises.cp(real, dest, { recursive: true }); copied = true; }
        catch (e2) { log("trash: copying", name, "failed:", e2.code || e2.message); await fs.promises.rm(dest, { recursive: true, force: true }).catch(() => {}); }
        if (copied) { await fs.promises.rm(real, { recursive: true, force: true }).catch(e3 => log("trash: removing", real, "after the copy:", e3.message)); return dest; }
      }
    } else log("trash:", e.message);
  }
  const f = path.join(aside || path.dirname(real), ".trash-" + name + "-" + Date.now()); fs.renameSync(real, f); return f;    // the Trash can't take it: set it aside
}
const trash = id => toTrash(pdir(id), id, HOME);
// A video dragged into the app is copied into the uploads folder for its project alone (project.json "uploaded": true; older projects:
// a "<time><hex>-name" copy in the uploads folder). Removing the project sends that copy to the Trash too, once no project (a new version
// of it) uses it any more. A video used where it is on the Mac is never touched.
function uploadedCopy(pr) {
  const src = str(pr.source); if (!src || pr.sample || !isFile(src)) return null;
  if (pr.uploaded === true) return src;
  const rp = f => { try { return fs.realpathSync(f); } catch { return path.resolve(f); } }, dir = rp(path.dirname(src));
  const ups = [UPLOADS, expand(config().uploads_dir)].filter(Boolean).map(rp);
  return ups.includes(dir) && /^[0-9a-z]{8,9}[0-9a-f]{4}-/.test(path.basename(src)) ? src : null;
}
async function removeProject(id, told) {   // told: a handoff line already says it's gone (the long-recording "Remove")
  const pr = projectOf(id), st = state(id), up = uploadedCopy(pr);
  const out = { trash: await trash(id) };
  if (up) {
    let ids = []; try { ids = fs.readdirSync(PROJ); } catch {}
    const used = ids.some(o => { const s = str(projectOf(o).source); return !!s && path.resolve(s) === path.resolve(up); });
    if (!used) try { out.upload = await toTrash(up, path.basename(up)); } catch (e) { log("trash: the uploaded copy", up, "stays:", e.message); }
  }
  // one more line in the queue says it was removed: Claude stops work on it and skips any presses it hasn't read yet (never for the sample,
  // which Claude is never asked about)
  if (!told && !pr.sample) fs.appendFileSync(path.join(HOME, "handoff.jsonl"), jline({ seq: (+st.seq || 0) + 1, project: id, stage: "videos", action: "removed", at: new Date().toISOString() }) + "\n");
  return out;
}
async function newVersion(id) {
  const d = pdir(id), pr = projectOf(id), base = id.replace(/-v\d+$/, ""); let nid, n = 2;
  for (; ; n++) { nid = `${base}-v${n}`; if (exists(pdir(nid))) continue; try { fs.mkdirSync(pdir(nid)); break; } catch (e) { if (e.code !== "EEXIST") throw e; } }
  const nd = pdir(nid), cp = f => { if (isFile(path.join(d, f))) fs.copyFileSync(path.join(d, f), path.join(nd, f)); };
  const link = async f => { const a = path.join(d, f), b = path.join(nd, f); if (!isFile(a)) return; fs.mkdirSync(path.dirname(b), { recursive: true }); try { fs.linkSync(a, b); } catch { await fs.promises.copyFile(a, b); } };
  for (const f of ["choices.json", "suggest.json", "cut.json", "mistakes.json", "faces.json", "media.json", "thumb.jpg", "vlog.json", "clone.json", "clone_still.jpg", "screen_thumb.jpg", "person.png"]) cp(f);
  await link("proxy.mp4");
  for (const f of ["a48.wav", "a16.wav", "a16.flac"]) await link(path.join("work", f));     // the audio and transcript, so nothing is transcribed (or paid for) twice
  if (isFile(path.join(d, "work", "el.json"))) fs.mkdirSync(path.join(nd, "work"), { recursive: true }), fs.copyFileSync(path.join(d, "work", "el.json"), path.join(nd, "work", "el.json"));
  if (exists(path.join(d, "faces"))) try { fs.cpSync(path.join(d, "faces"), path.join(nd, "faces"), { recursive: true }); } catch {}
  try { for (const f of fs.readdirSync(path.join(d, "uploads"))) await link(path.join("uploads", f)); } catch {}     // the creator's own pictures and clips: choices.json names them relative to the project
  const was = { edits: arr(obj(readJSON(path.join(d, "edits.json"), {})).items).filter(x => x.status === "done"), notes: arr(readJSON(path.join(d, "notes.json"), [])).filter(x => x.status === "done").map(x => ({ t: x.t, text: x.text, reply: x.reply })) };
  if (was.edits.length || was.notes.length) writeJSON(path.join(nd, "earlier.json"), { from: id, ...was });     // what was changed by hand on that preview: a new version is rebuilt from the choices, so Claude makes these again (the brief's EARLIER CHANGES)
  const vis = readJSON(path.join(d, "visuals.json"), null);
  if (vis && typeof vis === "object") {    // the picks the creator made stay visible: relative files point back at the original project
    for (const sl of arr(vis.slots)) for (const o of arr(obj(sl).options)) for (const k of ["src", "thumb"]) if (typeof o[k] === "string" && o[k] && !path.isAbsolute(o[k]) && !/^[a-z]+:/i.test(o[k])) o[k] = path.join(d, o[k]);
    writeJSON(path.join(nd, "visuals.json"), vis);
  }
  const title = String(pr.title || id).replace(/\s*\(v\d+\)$/, "") + ` (v${n})`;
  writeJSON(path.join(nd, "project.json"), { ...pr, id: nid, title, versionOf: id, batch: null, created: new Date().toISOString() });
  const o = state(id).stages, keep = s => ["ready", "done", "waiting"].includes(o[s]) ? o[s] : "waiting";
  // a vlog (vlog.json) has no rough cut or look of its own: those stay done, like the vlog it came from
  const vlog = isFile(path.join(d, "vlog.json")) || !isFile(path.join(d, "cut.json")), early = s => vlog ? keep(s) : "ready";
  const hook = (obj(readJSON(path.join(nd, "suggest.json"), {})).hookOptions || []).length && !vlog ? "ready" : "done";
  await withState(nid, st => {
    Object.assign(st, { stages: { style: early("style"), cut: early("cut"), hook, look: early("look"), visuals: vlog ? "ready" : keep("visuals"), faces: keep("faces"), preview: "waiting", more: "waiting" }, seq: 0, turn: "you", message: "" });
    if (!pr.sample) handoff(nid, "videos", "version", { from: id }, st);
  });
  return nid;
}
async function addSample() {
  const src = path.join(SKILL, "sample", "project"), id = "sample-video", d = pdir(id);
  if (!isFile(path.join(src, "project.json"))) bad(404, "The sample video isn't included in this copy of Clyp.");
  if (!exists(path.join(d, "project.json"))) {
    await fs.promises.cp(src, d, { recursive: true, force: true });
    const pj = obj(readJSON(path.join(d, "project.json"), {})), s = str(pj.source) || "source.mp4";
    writeJSON(path.join(d, "project.json"), { ...pj, id, sample: true, source: path.isAbsolute(s) ? s : path.join(d, s), created: new Date().toISOString() });
  }
  return id;
}
function revealable(id, want) {   // a file or folder Finder may show: in the project, its source, the project itself, or listed in exports.json / more.json
  const d = pdir(id), real = path.resolve(d, expand(want) || ".");
  if (real === d || real.startsWith(d + path.sep)) return real;
  const pr = projectOf(id); if (str(pr.source) && real === path.resolve(pr.source)) return real;
  const listed = [...arr(obj(readJSON(path.join(d, "exports.json"), {})).files), ...arr(obj(readJSON(path.join(d, "more.json"), {})).items).flatMap(i => arr(obj(i).files))]
    .map(x => typeof x === "string" ? x : str(obj(x).path)).filter(Boolean).map(x => path.resolve(d, expand(x)));
  return listed.some(x => real === x || real.startsWith(x + path.sep)) ? real : null;
}

// ---------- who may talk to the app: only this computer's own page (no other web page, no DNS-rebinding name)
const LOCAL_HOST = /^(localhost|([a-z0-9-]+\.)+localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/i;
function guard(req) {
  const h = req.headers.host; if (h && !LOCAL_HOST.test(h)) return "Clyp only answers on localhost.";
  const site = req.headers["sec-fetch-site"], mode = req.headers["sec-fetch-mode"];
  if ((site === "cross-site" || site === "same-site") && mode !== "navigate") return "Only Clyp page itself can do that.";
  if (!["GET", "HEAD", "OPTIONS"].includes(req.method)) {
    const o = req.headers.origin; if (!o) return null;                     // not a browser (curl, a script on this Mac)
    try { const u = new URL(o); if (u.protocol === "http:" && LOCAL_HOST.test(u.host) && (+u.port || 80) === PORT) return null; } catch {}
    return "Only Clyp page itself can do that.";
  }
  return null;
}

// brand kits and template updates (Settings): brandkits.js, over creator-setup's scripts/brand_kit.py
const kits = require("./brandkits")({ HOME, PROJ, SKILL, SCRIPTS, PY, run, send, bad, Bad, log, readJSON, writeJSON, rawConfig, bodyObj, stream, sendFont, fontList, isFile, obj, arr });
// a creator's own media for a slot, and remembered preferences: custom.js
const custom = require("./custom")({ HOME, SKILL, pdir, need, run, send, bad, readJSON, writeJSON, bodyObj, obj, arr, exists, isFile, projectOf, isSample, editLocked, VIDEO_EXT, log });

async function handle(req, res) {
  const no = guard(req); if (no) return send(res, 403, { error: no });
  // the WHATWG URL API (url.parse is deprecated); the address is always read as a path on this app, never as another host
  let u, p; try { const raw = String(req.url || "/"); u = new URL("http://localhost" + (raw.startsWith("/") ? raw : "/" + raw)); p = decodeURIComponent(u.pathname || "/"); } catch { return send(res, 400, { error: "That address isn't valid." }); }
  if (p.includes("\0")) return send(res, 400, { error: "That address isn't valid." });
  const q = k => u.searchParams.get(k) || "";
  let m;
  if (p === "/api/catalog") return send(res, 200, catalog());
  if (p.startsWith("/api/brand-kits") || p === "/api/templates/updates") { const r = await kits.routes(req, res, p, q); if (r !== false) return r; }
  if (/^\/api\/(rules|projects\/[\w-]+\/(upload|rules))(\/|$)/.test(p)) { const r = await custom.routes(req, res, p, q); if (r !== false) return r; }
  if ((m = p.match(/^\/userstyles\/([\w-]+)\/(thumb\.jpg|preview\.mp4)$/))) {
    const f = path.join(os.homedir(), ".claude/skills", m[1], m[2]);
    return isFile(f) && exists(path.join(os.homedir(), ".claude/skills", m[1], "studio-style.json")) ? stream(req, res, f) : send(res, 404, { error: "no thumbnail" });
  }
  if (p === "/api/config") {
    const payload = async () => { const c = config(), up = uploadsDir(), b = await brand(c);
      return { transcriber: c.transcriber, language: c.language, music_dir: c.music_dir, sfx_dir: c.sfx_dir, uploads_dir: c.uploads_dir, media_dir: c.media_dir,
        notify: c.notify, safe_zones: c.safe_zones, search_dirs: c.search_dirs, sfxReady: sfxReady(c), accent: b.accent, brand: b, font_main_bold: b.font_main, font_accent: b.font_accent,
        fonts: { main: !!b.font_main, accent: !!b.font_accent }, uploads: up.path || null, uploadsError: up.error || null, missing: missingDirs(c, up), elevenlabsKey: hasElevenLabsKey(),
        home: HOME, defaultLook: readJSON(path.join(HOME, "my-look.json"), null), claude: listening() }; };
    if (req.method === "PUT") {
      const { out, unset, ignored } = cleanConfig(await bodyObj(req)), c = { ...rawConfig(), ...out }; for (const k of unset) delete c[k];
      writeJSON(path.join(HOME, "config.json"), c); return send(res, 200, { ...(await payload()), ignored });
    }
    return send(res, 200, await payload());
  }
  if (p === "/api/status") { const cat = obj(readJSON(path.join(SKILL, "catalog/catalog.json"), {})); return send(res, 200, { app: "edit-studio", version: VERSION, catalog: cat.version || null, port: PORT, home: HOME, claude: listening() }); }   // home: so a launcher can tell its own engine from another copy's
  if ((m = p.match(/^\/brandfont\/(main|accent)$/))) {          // the creator's own fonts (setup found them), for true-to-life previews
    const c = config(), f = await brandFont(c[m[1] === "main" ? "font_main_bold" : "font_accent"]);
    if (!f || !f.file || !FONT_EXT.test(f.file) || !isFile(f.file)) return send(res, 404, { error: "no font" });
    return sendFont(req, res, f.file, f.index, 3600);
  }
  if (p === "/api/fonts") return send(res, 200, (await fontList(q("refresh") === "1")).map((f, i) => ({ i, family: f.family, bold: f.bold, italic: f.italic,
    boldIndex: f.boldIndex || 0, italicIndex: f.italicIndex || 0, boldPs: f.boldPs || "", italicPs: f.italicPs || "",
    boldSrc: "/fontfile?p=" + encodeURIComponent(f.bold) + (f.boldIndex ? "&i=" + f.boldIndex : ""), italicSrc: "/fontfile?p=" + encodeURIComponent(f.italic) + (f.italicIndex ? "&i=" + f.italicIndex : "") })));
  if (p === "/fontfile") {                                            // a font on this computer, for the caption previews (font files from the list only); &i= picks a face of a .ttc
    const f = q("p"), i = Math.min(255, Math.max(0, parseInt(q("i"), 10) || 0));
    const ok = /\.(otf|ttf|ttc)$/i.test(f) && (await fontList()).some(x => x.bold === f || x.italic === f || arr(x.faces).some(y => y.file === f));
    if (!ok || !isFile(f)) return send(res, 404, { error: "no font" });
    return sendFont(req, res, f, i, 86400);
  }
  if (p === "/api/my-look" && req.method === "PUT") { writeJSON(path.join(HOME, "my-look.json"), await bodyObj(req)); return send(res, 200, { ok: true }); }
  if (p === "/api/music") {
    const d = expand(config().music_dir); if (!d || !exists(d)) return send(res, 200, { dir: d || null, files: [] });
    if (!musicScans.has(d)) musicScans.set(d, (async () => {          // one scan at a time per folder: every visit to The look asks, and a slow drive must not pile them up
      const files = [], walk = async (x, depth) => {
        let names = []; try { names = await fs.promises.readdir(x); } catch { return; }
        for (const f of names) { if (f.startsWith(".") || files.length >= 5000) continue; const qf = path.join(x, f);
          try { const s = await fs.promises.stat(qf); if (s.isDirectory() && depth < 3) await walk(qf, depth + 1); else if (/\.(mp3|wav|m4a|aac|aif|aiff|mp4)$/i.test(f)) files.push({ name: f.replace(/\.[^.]+$/, ""), path: qf, folder: path.relative(d, x) || "" }); } catch {} }
      };
      await walk(d, 0); return files.sort((a, b) => (a.folder + "/" + a.name).localeCompare(b.folder + "/" + b.name)).slice(0, 2000);
    })().finally(() => musicScans.delete(d)));
    return send(res, 200, { dir: d, files: await musicScans.get(d) });
  }
  if (p === "/api/music/folder" && req.method === "POST") {          // the Mac's own folder picker: where Claude (and the creator) choose music from
    let out = "";
    try { out = (await macPicker(["activate", 'POSIX path of (choose folder with prompt "Choose your music folder for Clyp")'])).trim().replace(/(.)\/$/, "$1"); }
    catch (e) { if (e instanceof Bad) throw e; return send(res, 200, { dir: null }); }
    if (!out) return send(res, 200, { dir: null });
    writeJSON(path.join(HOME, "config.json"), { ...rawConfig(), music_dir: out }); return send(res, 200, { dir: out });
  }
  if (p === "/api/music/wave") {                                    // a song's waveform (peaks) for choosing where it starts; cached
    const f = q("p"), d = expand(config().music_dir) || "";
    if (!f || !isFile(f) || !d || !AUDIO_EXT.test(f) || !path.resolve(f).startsWith(path.resolve(d) + path.sep)) return send(res, 404, { error: "not in your music folder" });
    const key = crypto.createHash("sha1").update(f + fs.statSync(f).size).digest("hex").slice(0, 16), cf = path.join(HOME, "waves", key + ".json");
    if (exists(cf)) return send(res, 200, readJSON(cf, {}));
    let raw; try { raw = await run("ffmpeg", ["-v", "error", "-i", f, "-vn", "-ac", "1", "-ar", "2000", "-f", "s16le", "-"], { encoding: "buffer", maxBuffer: 256e6, timeout: 120000 }); }
    catch { return send(res, 500, { error: "couldn't read that song" }); }
    const n = Math.floor(raw.length / 2), N = 600, step = Math.max(1, Math.floor(n / N)), peaks = [];
    for (let i = 0; i < N && i * step < n; i++) { let mx = 0; for (let j = i * step; j < Math.min(n, (i + 1) * step); j++) { const v = Math.abs(raw.readInt16LE(j * 2)); if (v > mx) mx = v; } peaks.push(+(mx / 32768).toFixed(3)); }
    const out = { duration: +(n / 2000).toFixed(2), peaks }; fs.mkdirSync(path.join(HOME, "waves"), { recursive: true }); writeJSON(cf, out); return send(res, 200, out);
  }
  if (p === "/api/projects" && (req.method === "GET" || req.method === "HEAD")) return send(res, 200, list());
  if (p === "/api/projects" && req.method === "POST") {          // {paths:[...], title?, batch?}: every path is checked first; one bad path = nothing is added
    const b = await bodyObj(req), paths = rejoin(arr(b.paths).filter(s => typeof s === "string").map(s => s.trim()).filter(Boolean));
    if (!paths.length) bad(400, "Paste the file path of a video.");
    const checked = paths.map(checkVideo), errors = checked.filter(x => x.error);
    if (errors.length) return send(res, 400, { error: errors.map(x => x.error).join("\n"), errors: errors.map(x => ({ path: x.path, error: x.error })) });
    const batch = typeof b.batch === "string" && /^[\w-]{1,60}$/.test(b.batch) ? b.batch : paths.length > 1 ? "batch-" + Date.now().toString(36) : null;
    const ids = [], title = paths.length === 1 && typeof b.title === "string" && b.title.trim() ? b.title.trim().slice(0, 200) : null;
    for (const x of checked) ids.push(await createProject(x.path, title, batch));
    return send(res, 200, { ids, batch });
  }
  if (p === "/api/locate" && req.method === "POST") {           // {files:[{name,size,mtime}]} -> {found:[path|null]}
    const b = await bodyObj(req), found = [];
    for (const f of arr(b.files).slice(0, 100)) found.push(await locate(path.basename(String(obj(f).name || "")), +obj(f).size, +obj(f).mtime));
    return send(res, 200, { found });
  }
  if (p === "/api/choose" && req.method === "POST") {           // opens the Mac's file picker; adds what was chosen, in place
    // {add: false}: only say what was picked, {paths}; the page asks "here or in the chat" for several and adds them with POST /api/projects
    const add = obj(await body(req)).add !== false, none = add ? { ids: [], cancelled: true } : { paths: [], cancelled: true };
    let paths = []; try { paths = await choose(); } catch (e) { if (e instanceof Bad) throw e; return send(res, 200, none); }
    paths = paths.map(checkVideo).filter(x => !x.error).map(x => x.path);         // non-video files picked are skipped
    if (!paths.length) return send(res, 200, none);
    if (!add) return send(res, 200, { paths });
    const batch = paths.length > 1 ? "batch-" + Date.now().toString(36) : null, ids = [];
    for (const x of paths) ids.push(await createProject(x, paths.length === 1 ? path.basename(x).replace(/\.[^.]+$/, "") : null, batch));
    return send(res, 200, { ids, batch });
  }
  if (p === "/api/upload" && req.method === "POST") {             // raw file body, ?name=  (drag and drop into the app)
    const dir = uploadsDir();
    if (dir.error) { req.resume(); return send(res, 400, { error: dir.error }); }
    const orig = path.basename(q("name") || "video.mp4").normalize("NFC"), batch = /^[\w-]{1,60}$/.test(q("batch")) ? q("batch") : null;
    if (!VIDEO_EXT.test(orig)) { req.resume(); return send(res, 400, { error: "That isn't a video file: " + orig }); }
    // the title keeps the real name (accents, other alphabets, emoji); only the copy's file name is made safe
    const f = path.join(dir.path, Date.now().toString(36) + crypto.randomBytes(2).toString("hex") + "-" + orig.replace(/[^\p{L}\p{N}.\- ]/gu, "_").slice(-150));
    const out = fs.createWriteStream(f, { flags: "wx" });
    pipeline(req, out, err => {
      if (err) { if (err.code !== "EEXIST") fs.unlink(f, () => {}); return send(res, err.code === "ENOSPC" ? 507 : 500, { error: "Couldn't save the video: " + (err.code === "ENOSPC" ? "the drive is full" : err.message) }); }   // a closed tab or cancelled upload leaves nothing behind
      createProject(f, orig.replace(/\.[^.]+$/, ""), batch, true).then(id => send(res, 200, { id }), e => { fs.unlink(f, () => {}); send(res, 400, { error: String(e.message || e) }); });
    });
    return;
  }
  if (p === "/api/sample" && req.method === "POST") return send(res, 200, { id: await addSample() });
  if (p === "/api/reveal" && req.method === "POST") {             // {id, path}: show a file in Finder (only the project's own files, its source, its exports)
    const b = await bodyObj(req), id = need(String(b.id || "")), f = revealable(id, typeof b.path === "string" ? b.path : "");
    if (!f) return send(res, 403, { error: "The app can only show this video's own files." });
    if (!exists(f)) return send(res, 404, { error: "That file isn't there any more." });
    try { await run("open", ["-R", f], { timeout: 10000 }); } catch (e) { return send(res, 500, { error: "Couldn't open Finder: " + e.message }); }
    return send(res, 200, { ok: true });
  }
  if ((m = p.match(/^\/api\/projects\/([\w-]+)$/))) {
    const id = m[1], d = pdir(id);
    if (req.method === "DELETE") { if (!exists(d)) bad(404, "no such project"); return send(res, 200, { ok: true, ...(await removeProject(id)) }); }
    need(id);
    if (req.method === "PATCH") {                                  // {title}: rename
      const b = await bodyObj(req), t = typeof b.title === "string" ? b.title.replace(/\s+/g, " ").trim().slice(0, 200) : "";
      if (!t) bad(400, "Give the video a name."); writeJSON(path.join(d, "project.json"), { ...projectOf(id), title: t }); return send(res, 200, { ok: true, title: t });
    }
    const rd = f => readJSON(path.join(d, f), null), st = state(id), pvj = rd("preview.json");
    return send(res, 200, { id, project: rd("project.json"), media: rd("media.json"), frame: editFrame(id), state: st, choices: obj(rd("choices.json")), suggest: rd("suggest.json"),
      cut: rd("cut.json"), clone: rd("clone.json"), visuals: rd("visuals.json"), faces: rd("faces.json"), preview: pvj, previewStat: previewStat(d, pvj), notes: await notesSettled(id), exports: rd("exports.json"), more: rd("more.json"),
      jobs: jobs(id), queue: queueOf(id, st), gate: gateOf(id), sample: isSample(id), qa: rd("review/qa.json"), qaVersions: Object.fromEntries(versionsOf(obj(pvj)).map(v => [v.id, rd(`review/qa_${String(v.id).replace(/[^\w-]/g, "")}.json`)]).filter(x => x[1])) });   // studio_qa.py
  }
  if ((m = p.match(/^\/api\/projects\/([\w-]+)\/version$/)) && req.method === "POST") return send(res, 200, { id: await newVersion(need(m[1])) });
  if ((m = p.match(/^\/api\/projects\/([\w-]+)\/choices$/)) && req.method === "PUT") {
    const id = need(m[1]), b = await bodyObj(req), f = path.join(pdir(id), "choices.json"), was = obj(readJSON(f, {})), nx = { ...was, ...b, updated: new Date().toISOString() };
    for (const k of Object.keys(nx)) if (nx[k] === null) delete nx[k];        // the page sends null for a choice it removed (e.g. "Change" on the screen recording)
    if (was.restyled) nx.restyled = was.restyled;                             // the server's own record: the page never sets it
    else delete nx.restyled;
    const restyled = isSample(id) ? null : await restyle(id, was, nx);
    if (!restyled && obj(nx.restyled).dropped) dropStalePicks(nx, b);
    writeJSON(f, nx); custom.track(id, nx); return send(res, 200, { ok: true, ...(restyled ? { restyled } : {}) });
  }
  if ((m = p.match(/^\/api\/projects\/([\w-]+)\/notes$/)) && req.method === "PUT") { const notes = await saveNotes(req, need(m[1]), null); return send(res, 200, { ok: true, notes, saved: notes.length }); }
  if ((m = p.match(/^\/api\/projects\/([\w-]+)\/edits$/))) {              // direct edits: {items, deleted} (protocol.md, Direct edits)
    const id = need(m[1]); if (req.method === "PUT") return send(res, 200, { ok: true, items: await saveEdits(req, id, null) });
    return send(res, 200, { items: editsOf(id), locked: editLocked(id) });
  }
  if ((m = p.match(/^\/api\/projects\/([\w-]+)\/next$/)) && req.method === "POST") {    // {stage, action?, message?, extra?}  hands a stage back to Claude
    const id = need(m[1]), b = await bodyObj(req), stage = b.stage, action = b.action || "next", extra = { ...obj(b.extra) };
    if (![...STAGES, "all", "videos"].includes(stage)) bad(400, "Unknown stage: " + String(stage).slice(0, 40));
    if (!ACTIONS.includes(action)) bad(400, "Unknown action: " + String(action).slice(0, 40));
    if ((stage === "videos") !== (action === "added")) bad(400, 'Stage "videos" goes with action "added" (prepare the video again), and only with it.');
    if (isSample(id)) return send(res, 200, { ok: true, sample: true });     // the sample: the app just moves on, Claude isn't asked
    delete extra.skipped; delete extra.hook;
    if (action === "edits" && stage !== "preview") bad(400, 'Action "edits" goes with stage "preview".');
    if (action === "edits") extra.count = await sendEdits(id);               // waiting edits become sent, before the press Claude reads
    // Export with edits still waiting on the timeline: they go first, so the finished video has them (the owner 2026-11-21: "all our clyp system
    // should be fixable live"; a template that renders a plain video shows them live, and only a render puts them in the file)
    let firstEdits = 0;
    if (action === "approve" && stage === "preview" && !editLocked(id) && editsOf(id).some(x => x.status === "pending")) firstEdits = await sendEdits(id);
    const line = await withState(id, st => {
      // The look's Next carries the hook too (the owner 2026-12-13: the Hook step became a tab of The look): a hook still to pick goes
      // with this press as hook: true (do the hook next work first), never as "skipped"
      if (action === "next" && stage === "look" && st.stages.hook === "ready") { st.stages.hook = "done"; extra.hook = true; }
      if (action === "next" && STAGES.includes(stage)) {                   // Next on a later stage: earlier stages still waiting on the creator count as done
        const skipped = STAGES.slice(0, STAGES.indexOf(stage)).filter(s => st.stages[s] === "ready"); for (const s of skipped) st.stages[s] = "done"; if (skipped.length) extra.skipped = skipped;
      }
      if (stage === "style" && action === "next" && st.restyle) {          // the style changed: tell Claude, and show Visuals as being planned
        extra.restyle = st.restyle; delete st.restyle;
        if (st.stages.cut === "done" && st.stages.visuals === "waiting") st.stages.visuals = "working";
      }
      if (firstEdits) handoff(id, "preview", "edits", { count: firstEdits, beforeExport: true }, st);
      const { line } = handoff(id, stage, action, extra, st);
      if (STAGES.includes(stage) && action === "next") st.stages[stage] = "done";
      // "Build my preview": a Next from whichever stage is the last one before the preview (visuals, faces, or earlier when the rest are done)
      if (action === "next" && extra.build && stage !== "preview" && stage !== "more") st.stages.preview = "working";
      if (action === "skip") for (const s of STAGES) if (st.stages[s] !== "done" && s !== "more") st.stages[s] = s === "preview" ? "working" : "done";
      if (action === "notes" || action === "edits" || action === "approve") st.stages.preview = "working";
      if (action === "make") st.stages.more = "working";
      if (action === "retry" && STAGES.includes(stage)) st.stages[stage] = "working";
      if (["rewrite", "images", "tweak"].includes(action)) st.stages.hook = "working";
      // "added" (stage videos): prepare the video again, e.g. after a failed transcript (extra.retry, extra.transcriber). The stages stay as they are.
      delete st.fix; st.turn = "claude"; st.message = typeof b.message === "string" && b.message ? b.message.slice(0, 300) : "Over to Claude…";
      return line;
    });
    return send(res, 200, { ok: true, handoff: line });
  }
  if ((m = p.match(/^\/api\/projects\/([\w-]+)\/gate$/)) && req.method === "POST") {   // a long recording: {choice: chat | long | remove}
    const id = need(m[1]), choice = (await bodyObj(req)).choice;
    if (!["chat", "long", "remove"].includes(choice)) bad(400, "choice is chat, long or remove");
    if (isSample(id)) return send(res, 200, { ok: true, sample: true });
    const cf = path.join(pdir(id), "choices.json"); writeJSON(cf, { ...obj(readJSON(cf, {})), gate: choice, updated: new Date().toISOString() });
    const line = await withState(id, st => {
      const { line } = handoff(id, "videos", "gate", { choice }, st);
      if (choice === "remove") return line;                                 // the folder goes to the Trash below, once the lock is gone
      if (choice === "long") { st.stages.style = "waiting"; st.turn = "claude"; st.message = "Claude is getting your long recording ready…"; }
      else st.message = "Over to the Claude chat to find the clips";
      delete st.fix; return line;
    });
    if (choice === "remove") return send(res, 200, { ok: true, choice, removed: true, ...(await removeProject(id, true)) });
    return send(res, 200, { ok: true, choice, handoff: line });
  }
  if ((m = p.match(/^\/api\/projects\/([\w-]+)\/apply-to-batch$/)) && req.method === "POST") {   // copy look/sound/style choices to the rest of the batch
    const id = need(m[1]), pr = projectOf(id), ch = obj(readJSON(path.join(pdir(id), "choices.json"), {})), clone = v => v === undefined ? undefined : JSON.parse(JSON.stringify(v));
    const mates = pr.batch ? list().filter(x => x.batch && x.batch === pr.batch && x.id !== id) : [];
    const finished = x => state(x.id).stages.preview === "done", others = mates.filter(x => !finished(x)), skipped = mates.filter(finished);   // a finished edit is read-only: changes come back as a new version
    for (const o of others) {
      const f = path.join(pdir(o.id), "choices.json"), oc = obj(readJSON(f, {})), next = { ...oc, fromBatch: id };
      for (const k of ["style", "mix", "trialReels", "sound", "export", "brandKit"]) if (ch[k] !== undefined) next[k] = clone(ch[k]);
      if (ch.look && typeof ch.look === "object") {        // the look, but each video keeps its own hook text, look note, face-clear positions and hook fit
        const own = obj(oc.look), lk = clone(ch.look); for (const k of ["hookText", "hookBracket", "note", "autoPos", "clone"]) delete lk[k];
        if (lk.hookOpts && typeof lk.hookOpts === "object") delete lk.hookOpts.fit;
        for (const k of ["hookText", "hookBracket", "note", "autoPos", "clone"]) if (own[k] !== undefined) lk[k] = own[k];
        if (obj(own.hookOpts).fit !== undefined) lk.hookOpts = { ...obj(lk.hookOpts), fit: own.hookOpts.fit };
        next.look = lk;
      }
      if (ch.cut && typeof ch.cut === "object") next.cut = { ...obj(oc.cut), ...clone({ speed: ch.cut.speed, fillers: ch.cut.fillers }) };   // speed + fillers only: its put-backs stay
      writeJSON(f, next);
    }
    return send(res, 200, { ok: true, applied: others.map(o => o.id), skipped: skipped.map(o => o.id) });
  }
  if ((m = p.match(/^\/api\/projects\/([\w-]+)\/brief$/))) return send(res, 200, await brief(need(m[1])), "text/plain; charset=utf-8");
  if ((m = p.match(/^\/media\/([\w-]+)\/(.+)$/))) {               // /media/<id>/<file in project>  or  /media/<id>/abs?p=/full/path
    const id = m[1], asked = m[2] === "abs" ? q("p") : null, f = m[2] === "abs" ? expand(asked) : path.join(pdir(id), m[2]);
    if (!f || !exists(f) || !allowed(id, f, asked)) return send(res, 404, { error: "not available" });
    return stream(req, res, f);
  }
  if ((m = p.match(/^\/frame\/([\w-]+)$/))) {                     // /frame/<id>?t=<seconds on the cut clock>&layer=full|split|source&fg=1 (fg: the creator cut out, as a PNG)
    const id = need(m[1]), t = Math.max(0, +q("t") || 0), layer = ["split", "source"].includes(q("layer")) ? q("layer") : "full";
    let f; try { f = await frameOf(id, t, layer, q("fg") === "1"); } catch { return send(res, 404, { error: "not available" }); }
    return stream(req, res, f, { "Cache-Control": "max-age=3600" });
  }
  if ((m = p.match(/^\/footage\/([\w-]+)\/(cam_full|cam_fg|cam_fg_hook|cut_master)$/))) {
    const f = footageOf(need(m[1]), m[2]); return f ? stream(req, res, f) : send(res, 404, { error: "not available" });
  }
  // ---- Visuals: an animated option's own page, played live in the browser by motion.js instead of being rendered (protocol.md, visuals.json)
  if ((m = p.match(/^\/play\/([\w-]+)$/))) {
    const id = need(m[1]), asked = q("f"), f = asked ? (asked.startsWith("/") || asked.startsWith("~") ? expand(asked) : path.join(pdir(id), asked)) : null;
    if (!f || !/\.html?$/i.test(f) || !isFile(f) || !allowed(id, f, asked)) return send(res, 404, { error: "not available" });
    const refs = playRefs.get(id) || new Set(); playRefs.set(id, refs);
    const page = fs.readFileSync(f, "utf8").replace(/file:\/\/(\/[^"'<>)]+)/g, (_, x) => { let r = x; try { r = decodeURI(x); } catch {} r = path.resolve(r); refs.add(r); return `/media/${id}/abs?p=${encodeURIComponent(r)}`; });
    const rel = path.relative(pdir(id), path.dirname(f)), base = rel.startsWith("..") ? "" : `<base href="/media/${id}/${rel ? rel.split(path.sep).map(encodeURIComponent).join("/") + "/" : ""}">`;
    return send(res, 200, (/<head[^>]*>/i.test(page) ? page.replace(/<head[^>]*>/i, t => t + base) : base + page) + '<script src="/motion.js"></script>', MIME[".html"]);
  }
  // ---- the Preview stage = Review v2's player, timeline and notes, embedded (/v2/?embed=1&base=/rv&id=<id>&v=<version>)
  if (p.startsWith("/v2/")) {                                     // this skill's own copy first; edit-review's only if ours is missing
    const rel = p.slice(4) || "index.html", dirs = [path.join(PUB, "v2"), path.join(SKILL, "..", "edit-review", "app", "public", "v2")];
    for (const d of dirs) { const f = path.join(d, rel); if (f.startsWith(d + path.sep) && isFile(f)) return send(res, 200, fs.readFileSync(f), MIME[path.extname(f)] || "application/octet-stream"); }
    return send(res, 404, { error: "not found" });
  }
  if (p === "/rv/api/sfx") return send(res, 200, { files: sfxList() });     // the sounds to add at the playhead (Preview, Edit tab)
  if (p === "/rv/sfx") { const f = sfxFile(q("p")); return f ? stream(req, res, f) : send(res, 404, { error: "not available" }); }
  if ((m = p.match(/^\/rv\/api\/projects\/([\w-]+)(\/notes|\/brief|\/approval|\/edits|\/snap)?$/))) {
    const id = need(m[1]), vq = q("v") || null, { pv, vers, ver, multi } = rvPick(id, vq);
    if (m[2] === "/edits" && req.method === "PUT") { const items = await saveEdits(req, id, vq || multi ? String(ver.id) : null); return send(res, 200, { ok: true, edits: { ...editsPayload(id, vers, ver), items: editsFor(items, vers, ver) } }); }
    if (m[2] === "/edits") return send(res, 200, editsPayload(id, vers, ver));
    if (m[2] === "/snap") return send(res, 200, snapOf(id, vers, ver));
    const scoped = notes => notesForVersion(notes, vers, ver.id);      // always the version the manifest shows (?v=, else the first)
    if (m[2] === "/notes" && req.method === "PUT") { const notes = await saveNotes(req, id, vq || multi ? String(ver.id) : null); return send(res, 200, { ok: true, notes: scoped(notes), saved: notes.length }); }
    if (m[2] === "/brief") return send(res, 200, await brief(id), "text/plain; charset=utf-8");
    if (m[2] === "/approval") { if (req.method !== "GET" && req.method !== "HEAD") req.resume(); return send(res, 200, { status: "preview" }); }          // the Studio's own buttons approve / send notes
    if (m[2]) bad(405, "not allowed");
    return send(res, 200, { manifest: await rvManifest(id, vq), notes: scoped(await notesSettled(id)), approval: { status: "preview" }, edits: editsPayload(id, vers, ver), compare: compareOf(id, pv, vers, ver) });
  }
  if ((m = p.match(/^\/rv\/media\/([\w-]+)\/history\/(\d+)$/))) {         // an earlier preview, for Compare versions
    const id = need(m[1]), { pv, abs2 } = rvPick(id, null), h = arr(pv.history).filter(x => x && typeof x.video === "string" && x.video)[+m[2]], f = h && abs2(h.video);
    return f && isFile(f) ? stream(req, res, f) : send(res, 404, { error: "not available" });
  }
  if ((m = p.match(/^\/rv\/media\/([\w-]+)\/(edited|original)$/))) {
    const f = rvPick(need(m[1]), q("v") || null).fileOf(m[2]);     // exactly the files the manifest reports
    if (!f) return send(res, 404, { error: "not available" });
    return stream(req, res, f);
  }
  if (p.startsWith("/mystyles/")) {                               // this computer's own style samples ($STUDIO_HOME/style-samples), never in the pack
    const f = path.join(HOME, "style-samples", path.basename(p));
    if (!isFile(f)) return send(res, 404, { error: "not found" });
    return /\.(mp4|m4v|webm|mov)$/i.test(f) ? stream(req, res, f) : send(res, 200, fs.readFileSync(f), MIME[path.extname(f).toLowerCase()] || "application/octet-stream");
  }
  if (p === "/styles") {                                          // "show me my editing styles": the editing-styles skill's page, made fresh
    const sc = [path.join(SKILL, "..", "editing-styles", "scripts", "show_styles.py"), path.join(os.homedir(), ".claude/skills/editing-styles/scripts/show_styles.py")].find(exists);
    if (!sc) return send(res, 404, "The editing-styles skill isn't installed.", "text/plain; charset=utf-8");
    try { await run(PY(), [sc, "--web", "--out", path.join(HOME, "styles-web.html")], { timeout: 60000 }); return send(res, 200, fs.readFileSync(path.join(HOME, "styles-web.html")), MIME[".html"]); }
    catch (e) { return send(res, 500, "Couldn't make the styles page: " + String(e.stderr || e.message || e), "text/plain; charset=utf-8"); }
  }
  if (p === "/" || p === "/index.html" || p.startsWith("/p/")) { res.writeHead(302, { Location: "http://localhost:" + (process.env.CLYP_UI_PORT || 4192) + "/" + (p.startsWith("/p/") ? "#" + p : "") }); return res.end(); }   // only Clyp shows
  const file = path.join(PUB, p);
  if (file.startsWith(PUB + path.sep) && isFile(file)) return /\.(mp4|m4v|webm|mov)$/i.test(file) ? stream(req, res, file)   // style loops: range requests for Safari
    : send(res, 200, fs.readFileSync(file), MIME[path.extname(file).toLowerCase()] || "application/octet-stream");
  send(res, 404, { error: "not found" });
}

const server = http.createServer((req, res) => {
  handle(req, res).catch(e => {
    if (e instanceof Bad) return send(res, e.code, { error: e.message, ...(e.extra || {}) });
    log(req.method, req.url, e && e.stack || e); send(res, 500, { error: String(e && e.message || e) });
  });
});
server.requestTimeout = 0;        // a big video dragged in from a slow drive can take longer than Node's default 5 minutes
server.on("error", e => { log("server:", e.message); process.exit(1); });   // e.g. the port is taken: stop, don't linger
server.listen(PORT, "127.0.0.1", () => console.log(`Clyp ${VERSION}: http://localhost:${PORT}  (projects in ${PROJ})`));
