// AURAi's own account data for Settings (Jet 2026-11-09: "I want all of our connectors... to appear in settings...
// make our settings more clean and neat... They can see whether they are approaching their weekly limits or daily limits").
// Everything here is aura-ui's, kept in aura-ui/.data/ (hidden, never served). The Studio server is never changed: its
// settings (folders, transcription, notifications) stay in its /api/config, which this only reads.
//
//   GET  /aurai/account                 prefs (edits at once, sound, connections marked done) + billing (plan, renewal)
//   PUT  /aurai/prefs                   {parallel?: 1|2|3, sound?: bool, marked?: {chrome?: bool, pinterest?: bool}, model?: opus|fable|sonnet|haiku, ai?: claude (only), agModel?: id, effort?: ""|low|medium|high|xhigh|max}
//   GET  /aurai/ai                      the AIs that can edit: installed, signed in, models, quota left (Settings > AI and model)
//   POST /aurai/ai/test                 {ai} a tiny run on the picked AI and model: {ok, said, secs}
//   POST /aurai/ai/login                {ai} opens the AI's own sign-in in the browser (Antigravity: agy login)
//   POST /aurai/billing                 {state: "active" | "cancelled"}  (no payments yet: the plan lives here)
//   GET  /aurai/usage                   the creator's own Claude plan (as of the last snapshot), edits this month, storage
//   GET  /aurai/workspace               name, seats, members
//   POST /aurai/workspace               {name}
//   POST /aurai/workspace/invite        {email, role}
//   POST /aurai/workspace/pay/<id>      {ref, method}
//   POST /aurai/workspace/role/<id>     {role}
//   POST /aurai/workspace/remove/<id>
//
// The Claude plan numbers: there is no way to read them without spending the plan (AURAi's rule: "We never send a request
// just to read usage"). Claude writes a snapshot each time it handles a Studio press: tools/save_usage.py turns the plan's
// own windows (Claude Code's usage, or a status line's rate_limits) into .data/claude-usage.json. The page says "as of".
"use strict";
const fs = require("fs"), path = require("path"), crypto = require("crypto"), { execFile, spawn } = require("child_process"), http = require("http");

const ROOT = __dirname, PKG = path.dirname(ROOT), DATA = path.join(ROOT, ".data");
const F = { account: path.join(DATA, "account.json"), workspace: path.join(DATA, "workspace.json"), usage: path.join(DATA, "claude-usage.json") };
const STUDIO = path.join(PKG, ".studio-data");
const LIMIT = 50e9;                                          // Starter's storage (AURAi's Plans page)
const SEAT = 9000;                                           // Ks a month for each person invited (AURAi's Workspace)

const readJSON = (f, d) => { try { return JSON.parse(fs.readFileSync(f, "utf8")); } catch { return d; } };
function writeJSON(f, v) { fs.mkdirSync(DATA, { recursive: true }); const t = f + ".tmp"; fs.writeFileSync(t, JSON.stringify(v, null, 1)); fs.renameSync(t, f); }
const day = d => d.toISOString().slice(0, 10);

// ---------- the AIs that can edit (Settings > AI and model)
const OS = require("os");
function findBin(name) {
  const dirs = name === "agy" ? [path.join(OS.userInfo().homedir, ".gemini", "bin")] : [path.join(OS.userInfo().homedir, ".local", "bin")];
  for (const d of [...dirs, ...String(process.env.PATH || "").split(":"), "/opt/homebrew/bin", "/usr/local/bin"]) {
    const f = path.join(d || ".", name); try { fs.accessSync(f, fs.constants.X_OK); return f; } catch {}
  }
  return null;
}
// the AI's own login lives under the real home (the editor server may run with the engine's private HOME)
const REAL_ENV = () => ({ ...process.env, HOME: OS.userInfo().homedir });
const run = (bin, args, ms) => new Promise(r => execFile(bin, args, { cwd: OS.tmpdir(), timeout: ms, maxBuffer: 4e6, env: REAL_ENV() }, (e, out, err) => r({ e, out: String(out || ""), err: String(err || "") })));
// Claude's models, named as the Claude app names them (Jet 2026-12-13: "show exactly as claude does. so new version come up, it
// sync well as long as they are connected to claude"). Edits pass Claude Code's own aliases (opus, fable, sonnet, haiku), which
// always mean the newest model of each; the names shown ("Opus 5.5") come from Claude Code itself: the first line it prints (the
// "init" event) says which model an alias is right now, and the run is stopped there, before anything is asked. Read again
// once a day (or on Check again); .data/claude-models.json keeps the last answer.
const ALIASES = ["opus", "fable", "sonnet", "haiku"];
const MODELS_FILE = path.join(DATA, "claude-models.json");
const modelName = id => { const m = /^claude-([a-z]+)-(\d+)(?:-(\d{1,2}))?(?:-|$)/.exec(id || ""); return m ? m[1][0].toUpperCase() + m[1].slice(1) + " " + m[2] + (m[3] ? "." + m[3] : "") : ""; };
function aliasModel(bin, alias) {
  return new Promise(done => {
    let buf = "", over = false;
    const ch = spawn(bin, ["-p", ".", "--model", alias, "--output-format", "stream-json", "--verbose", "--max-turns", "1"], { cwd: OS.tmpdir(), env: REAL_ENV(), stdio: ["ignore", "pipe", "ignore"] });
    const end = id => { if (over) return; over = true; clearTimeout(t); try { ch.kill("SIGKILL"); } catch {} done(id || ""); };
    const t = setTimeout(() => end(""), 20_000);
    ch.stdout.on("data", d => { buf += d; let i; while ((i = buf.indexOf("\n")) >= 0) { const l = buf.slice(0, i); buf = buf.slice(i + 1);
      try { const j = JSON.parse(l); if (j.subtype === "init") return end(j.model); if (j.type === "assistant" || j.type === "result") return end(""); } catch {} } });
    ch.on("error", () => end("")); ch.on("close", () => end(""));
  });
}
let MODELS_RUN = null;
function refreshModels() {
  if (MODELS_RUN) return MODELS_RUN;
  const bin = findBin("claude"); if (!bin) return Promise.resolve();
  MODELS_RUN = Promise.all(ALIASES.map(a => aliasModel(bin, a))).then(ids => {
    const names = {}; ALIASES.forEach((a, i) => { const n = modelName(ids[i]); if (n) names[a] = n; });
    if (Object.keys(names).length) writeJSON(MODELS_FILE, { at: Date.now(), names });
  }).finally(() => { MODELS_RUN = null; });
  return MODELS_RUN;
}
async function claudeModels(fresh) {
  let c = readJSON(MODELS_FILE, null);
  if (fresh || !c) { await refreshModels(); c = readJSON(MODELS_FILE, null); }
  else if (Date.now() - (c.at || 0) > 24 * 3600e3) refreshModels();      // a day old: shown as it is, read again behind
  return ALIASES.map(a => ({ id: a, name: (c && c.names && c.names[a]) || a[0].toUpperCase() + a.slice(1) }));
}

let AI_CACHE = null;
async function aiStatus(fresh) {
  if (!fresh && AI_CACHE && Date.now() - AI_CACHE.at < 60_000) return AI_CACHE.v;
  const cl = findBin("claude"), ag = findBin("agy"), v = { claude: { installed: !!cl, models: cl ? await claudeModels(fresh) : [] }, antigravity: { installed: !!ag, signedIn: false, models: [], left: null } };
  if (ag && process.env.CLYP_AI_ANTIGRAVITY === "1") {   // Claude only (2026-12-13): Antigravity is not asked unless switched back on
    const [m, u] = await Promise.all([run(ag, ["models"], 25_000), run(ag, ["usage"], 25_000)]);
    // "gemini-4-hydrogen-high<TAB>Gemini 4 Hydrogen (High)"
    v.antigravity.models = m.out.split("\n").map(l => l.split("\t")).filter(x => x.length >= 2 && /^[\w.-]+$/.test(x[0].trim())).map(([id, name]) => ({ id: id.trim(), name: name.trim() }));
    // "Gemini Models<TAB>Weekly Limit Remaining<TAB>17%<TAB>2026-12-19T16:12:52Z"
    const w = u.out.split("\n").map(l => l.split("\t")).find(x => x.length >= 3 && /%/.test(x[2]));
    if (w) v.antigravity.left = { label: w[1].trim(), pct: parseInt(w[2], 10), resets: (w[3] || "").trim() || null };
    v.antigravity.signedIn = v.antigravity.models.length > 0 || !!w;
    if (!v.antigravity.signedIn) v.antigravity.error = (m.err || m.out || "").split("\n").filter(Boolean).slice(-1)[0]?.slice(0, 200) || "Not signed in";
  }
  AI_CACHE = { at: Date.now(), v }; return v;
}
async function aiTest(ai) {
  const t = Date.now(), pr = account().prefs;
  if (ai === "antigravity") {
    const bin = findBin("agy"); if (!bin) return { ok: false, said: "Antigravity isn't installed" };
    const r = await run(bin, ["-p", "Reply with the single word: ok", "--model", pr.agModel || "gemini-4-hydrogen-high", "--output-format", "stream-json", "--print-timeout", "90s"], 120_000);
    let res = null; for (const l of r.out.split("\n")) { try { const j = JSON.parse(l); if (j.event === "result") res = j.result; } catch {} }
    return { ok: !!res && res.status === "SUCCESS", said: String(res ? (res.response || res.error || res.status) : (r.err || r.e?.message || "No answer")).trim().slice(0, 200), secs: Math.round((Date.now() - t) / 1000) };
  }
  const bin = findBin("claude"); if (!bin) return { ok: false, said: "Claude Code isn't installed" };
  const r = await run(bin, ["-p", "Reply with the single word: ok", "--model", "haiku", "--output-format", "json"], 120_000);
  let j = null; try { j = JSON.parse(r.out); } catch {}
  return { ok: !!j && !j.is_error, said: String(j ? j.result : (r.err || r.e?.message || "No answer")).trim().slice(0, 200), secs: Math.round((Date.now() - t) / 1000) };
}

// ---------- account: prefs + billing
function account() {
  const a = readJSON(F.account, null) || {};
  let dirty = !a.billing;
  a.prefs = { parallel: 1, sound: false, marked: {}, model: "opus", ai: "claude", agModel: "gemini-4-hydrogen-high", effort: "", ...(a.prefs || {}) };   // model: the Claude model edits run on (Settings)
  a.billing = a.billing || { plan: "Starter", started: day(new Date()), state: "active" };
  if (dirty) writeJSON(F.account, a);
  return a;
}
// the next monthly renewal on or after today, from the day the plan started
function renews(started) {
  const s = new Date(started + "T00:00"), now = new Date(); now.setHours(0, 0, 0, 0);
  const d = new Date(s); let n = 0;
  while (d <= now && n < 1200) { n++; d.setTime(s.getTime()); d.setMonth(s.getMonth() + n); }
  return day(new Date(d.getTime() - d.getTimezoneOffset() * 6e4));
}
// Clyp's version, from the package's VERSION file (shown at the foot of Settings)
const version = () => { try { return fs.readFileSync(path.join(PKG, "VERSION"), "utf8").trim(); } catch { return ""; } };

function accountOut() {
  const a = account(), b = a.billing, r = renews(b.started);
  return { prefs: a.prefs, billing: { ...b, renews: r, until: b.state === "cancelled" ? (b.until || r) : null }, version: version() };
}

// ---------- Claude plan usage (the last snapshot)
function claudeUsage() {
  const s = readJSON(F.usage, null);
  if (!s || !s.source) return { source: "none" };
  if (s.source !== "plan") return { source: s.source, seenAt: s.seenAt || null };
  const now = Date.now();
  // a window whose reset has passed is unknown now (its new usage shows after the next snapshot)
  const wins = (s.windows || []).filter(w => typeof w.used === "number" && (!w.resetsAt || w.resetsAt > now))
    .map(w => ({ ...w, used: Math.max(0, Math.min(100, Math.round(w.used))), left: 100 - Math.max(0, Math.min(100, Math.round(w.used))) }));
  if (!wins.length) return { source: "stale", seenAt: s.seenAt, plan: s.plan || null };
  const main = wins.filter(w => w.kind === "week" || w.kind === "session"), pool = main.length ? main : wins;
  const tight = pool.reduce((a, b) => (b.used > a.used ? b : a));
  return { source: "plan", seenAt: s.seenAt, plan: s.plan || null, windows: wins, tight: tight.key, extra: s.extra || null };
}

// ---------- edits this month + storage (du, cached: a big drive takes a moment)
let store = { at: 0, v: null, busy: null };
function du(paths) {
  const real = paths.filter(p => { try { return fs.statSync(p).isDirectory(); } catch { return false; } });
  if (!real.length) return Promise.resolve(0);
  return new Promise(res => execFile("du", ["-sk", ...real], { timeout: 60000, maxBuffer: 1 << 20 }, (e, out) => {
    res(String(out || "").split("\n").reduce((n, l) => n + (parseInt(l, 10) || 0), 0) * 1024);
  }));
}
function studioCfg() {          // the Studio's /api/config (its music folder), read only
  const up = new URL(process.env.STUDIO_URL || "http://localhost:4191");
  return new Promise(res => {
    const r = http.get({ hostname: up.hostname, port: up.port, path: "/api/config", timeout: 4000 }, x => { let b = ""; x.on("data", c => b += c); x.on("end", () => { try { res(JSON.parse(b)); } catch { res({}); } }); });
    r.on("error", () => res({})); r.on("timeout", () => { r.destroy(); res({}); });
  });
}
async function measure() {
  const c = await studioCfg(), music = c.music_dir && path.isAbsolute(c.music_dir) ? c.music_dir : path.join(PKG, "library/music");
  const lib = ["motion", "text", "fonts", "images", "sfx"].map(d => path.join(PKG, "library", d));
  const [edits, mus, tpl] = await Promise.all([du([path.join(STUDIO, "projects"), path.join(STUDIO, "uploads")]), du([music]), du(lib)]);
  return { edits, music: mus, templates: tpl, total: edits + mus + tpl, limit: LIMIT };
}
function storage() {
  if (Date.now() - store.at > 5 * 60e3 && !store.busy) store.busy = measure().then(v => { store = { at: Date.now(), v, busy: null }; return v; }).catch(() => { store.busy = null; return store.v; });
  return store.v ? Promise.resolve(store.v) : store.busy;
}
function editsThisMonth() {
  const now = new Date(), y = now.getFullYear(), m = now.getMonth(); let n = 0;
  try {
    for (const id of fs.readdirSync(path.join(STUDIO, "projects"))) {
      const p = readJSON(path.join(STUDIO, "projects", id, "project.json"), null);
      if (!p || p.sample) continue;
      const d = new Date(p.created || 0); if (d.getFullYear() === y && d.getMonth() === m) n++;
    }
  } catch {}
  return n;
}

// ---------- workspace and members (AURAi's Workspace.tsx semantics: a seat opens on a typed transaction number)
function workspace() {
  const w = readJSON(F.workspace, null) || { name: "My workspace", members: [], next: 1 };
  w.members = w.members || []; w.next = w.next || 1;
  return w;
}
function wsOut(w) {
  const paid = w.members.filter(m => m.status !== "awaiting_payment").length, waiting = w.members.length - paid;
  return { name: w.name, seat_price: SEAT, included: 1, members: w.members, seats: { included: 1, paid, waiting, extra: paid * SEAT } };
}
const bad = (code, msg) => { const e = new Error(msg); e.code = code; throw e; };

// ---------- what the Visuals step has made so far (read-only): the pictures Claude has found, the moments they cover, when it started
function visualsProgress(id) {
  if (!/^[\w-]+$/.test(id)) return {};
  const dir = path.join(STUDIO, "projects", id), vdir = path.join(dir, "visuals");
  let since = 0;
  try { for (const l of fs.readFileSync(path.join(dir, "handoff.jsonl"), "utf8").split("\n")) { try { const o = JSON.parse(l); if (o.at) since = Date.parse(o.at) || since; } catch {} } } catch {}
  const files = [];
  try { for (const f of fs.readdirSync(vdir)) if (/\.(png|jpe?g|webp)$/i.test(f) && !/_(still|fg)\./.test(f)) { try { files.push({ f, t: fs.statSync(path.join(vdir, f)).mtimeMs }); } catch {} } } catch {}
  files.sort((a, b) => b.t - a.t);
  const moments = new Set(files.map(x => (x.f.match(/^(s\d+)_/) || [])[1]).filter(Boolean));
  return { since, now: Date.now(), pictures: files.length, moments: moments.size, lastAt: files[0] ? files[0].t : 0,
    latest: files.slice(0, 8).map(x => "visuals/" + x.f), planned: fs.existsSync(path.join(dir, "visuals.json")) };
}


// Clyp (Jet 2026-11-09, on the bare "Claude is building your edit" spinner: "i want to add this a loading preview so we can see
// how much it left to finish, and see its being work on"). Read straight off the disk, never from Claude, so it works for
// every template: the files the build writes since the press (in the project and its build folder under .home/videos), the
// step that implies, how long this creator's previews usually take (from earlier projects), and the newest pictures made.
const HOMEV = path.join(PKG, ".home", "videos");
let typicalCache = { at: 0, list: null };
function lastPress(dir) {
  let at = 0, build = 0;
  try { for (const l of fs.readFileSync(path.join(dir, "handoff.jsonl"), "utf8").split("\n")) { try { const o = JSON.parse(l); const t = Date.parse(o.at) || 0; if (t) at = t; if (t && (o.build || o.stage === "preview")) build = t; } catch {} } } catch {}
  return { at, build };
}
// How long a preview build takes, honestly (Jet 2026-11-09, on "Taking longer than usual": "why is it taking longer than usal?").
// It used to be the median of every press -> video, which counted a quick edit re-render as a build and ignored size: a 21-moment
// UI Screens build was told "usually 7 min". Now: full builds only (the Build press, never an edits re-render), as minutes per
// moment, the same style's when there is one, times this project's moments.
const slotsOf = dir => { const v = readJSON(path.join(dir, "visuals.json"), null); return v && Array.isArray(v.slots) ? v.slots.length : 0; };
const styleOf = dir => { const c = readJSON(path.join(dir, "choices.json"), {}) || {}; return c.style || (readJSON(path.join(dir, "state.json"), {}) || {}).style || ""; };
function buildHistory() {
  if (Date.now() - typicalCache.at < 10 * 60e3 && typicalCache.list) return typicalCache.list;
  const list = [];
  try { for (const id of fs.readdirSync(path.join(STUDIO, "projects"))) {
    const dir = path.join(STUDIO, "projects", id), pv = readJSON(path.join(dir, "preview.json"), null); if (!pv || !pv.video) continue;
    let vt = 0; try { vt = fs.statSync(path.isAbsolute(pv.video) ? pv.video : path.join(dir, pv.video)).mtimeMs; } catch { continue; }
    let press = 0; try { for (const l of fs.readFileSync(path.join(dir, "handoff.jsonl"), "utf8").split("\n")) { try { const o = JSON.parse(l), t = Date.parse(o.at) || 0; if (t && t < vt && o.action !== "edits" && (o.build || (o.stage === "visuals" && o.action === "next"))) press = t; } catch {} } } catch {}
    const ms = vt - press, n = Math.max(4, slotsOf(dir)); if (press && ms > 60e3 && ms < 3 * 3600e3) list.push({ id, style: styleOf(dir), per: ms / n });
  } } catch {}
  typicalCache = { at: Date.now(), list }; return list;
}
function typicalBuild(dir) {
  const list = buildHistory(), style = dir ? styleOf(dir) : "", n = Math.max(4, dir ? slotsOf(dir) : 10);
  const same = list.filter(x => x.style === style), use = (same.length ? same : list).map(x => x.per).sort((a, b) => a - b);
  const per = use.length ? use[Math.floor(use.length / 2)] : 60e3;
  return { ms: Math.max(3 * 60e3, per * n), n: use.length, moments: n, sameStyle: same.length > 0 };
}
// Is Claude really working on it? Read off Claude Code itself, not guessed from files: the newest Claude Code transcript (the
// Studio's session or the helper it handed the build to) that is working on this project, when it last wrote, and that
// session's own status (busy / idle). Files can go quiet for minutes while Claude reads, thinks or runs a check; Claude can't.
const CC = path.join(require("os").homedir(), ".claude"), CCP = path.join(CC, "projects", PKG.replace(/[^A-Za-z0-9]/g, "-"));
function tailOf(f, n) { try { const fd = fs.openSync(f, "r"), sz = fs.fstatSync(fd).size, len = Math.min(n, sz), b = Buffer.alloc(len); fs.readSync(fd, b, 0, len, sz - len); fs.closeSync(fd); return b.toString("utf8"); } catch { return ""; } }
function claudeActivity(id, since) {
  const files = [];
  const add = f => { try { const t = fs.statSync(f).mtimeMs; if (t >= since) files.push({ f, t }); } catch {} };
  try { for (const e of fs.readdirSync(CCP, { withFileTypes: true })) {
    if (e.isFile() && e.name.endsWith(".jsonl")) add(path.join(CCP, e.name));
    else if (e.isDirectory()) { const sd = path.join(CCP, e.name, "subagents"); try { for (const f of fs.readdirSync(sd)) if (f.endsWith(".jsonl")) add(path.join(sd, f)); } catch {} }
  } } catch { return workerActivity(id, since); }
  files.sort((a, b) => b.t - a.t);
  const sub = f => path.basename(path.dirname(f)) === "subagents";     // a helper handed the build counts before a whole chat
  const order = [...files.slice(0, 12).filter(x => sub(x.f)), ...files.slice(0, 12).filter(x => !sub(x.f))];
  for (const x of order) {
    const tail = tailOf(x.f, 300e3), helper = sub(x.f), sid = helper ? path.basename(path.dirname(path.dirname(x.f))) : path.basename(x.f, ".jsonl");
    // only the session doing the build: a helper handed this project (its task names it; once inside it works with short paths),
    // or the Studio's own session that set this project's stage (a chat that only talks about the project doesn't count)
    if (helper) {
      const meta = readJSON(x.f.replace(/\.jsonl$/, ".meta.json"), {}) || {};
      let head = ""; try { const fd = fs.openSync(x.f, "r"), bb = Buffer.alloc(40e3), k = fs.readSync(fd, bb, 0, 40e3, 0); fs.closeSync(fd); head = bb.slice(0, k).toString("utf8"); } catch {}
      if (!String(meta.description || "").includes(id) && !head.includes("projects/" + id) && !tail.includes("projects/" + id)) continue;
    } else {
      const ran = new RegExp('"command":"(?:[^"\\\\]|\\\\.)*studio_state\\.py(?:[^"\\\\]|\\\\.)*' + id + '(?:[^"\\\\]|\\\\.)*\\bset\\b');
      if (!ran.test(tail)) continue;
    }
    let status = "", upd = 0, doing = "";
    try { for (const f of fs.readdirSync(path.join(CC, "sessions"))) if (f.endsWith(".json")) { const s = readJSON(path.join(CC, "sessions", f), {}); if (s.sessionId === sid && (s.updatedAt || 0) >= upd) { status = s.status || ""; upd = s.updatedAt || 0; } } } catch {}
    const cmds = [...tail.matchAll(/"name":"Bash","input":\{"command":"((?:[^"\\]|\\.){0,400})/g)].map(m => m[1]), last = cmds[cmds.length - 1] || "";
    if (/hyperframes[^ ]* render|render_lock|ffmpeg[^|]*\.mp4/.test(last)) doing = "render";
    else if (/hyperframes[^ ]* (check|lint)|vis_check|build-check|frames\.jpg/.test(last)) doing = "check";
    else if (last) doing = "build";
    // real progress through a check-and-fix loop: the problems the checks found (errors + warnings), most found -> now
    const counts = [...tail.matchAll(/(\d+) error\(s\), (\d+) warning\(s\)/g)].map(m => +m[1] + +m[2]);
    const most = counts.length ? Math.max(...counts) : 0, issues = counts.length >= 2 && most > 0 ? { most, now: counts[counts.length - 1] } : null;
    let bytes = 0; try { bytes = fs.statSync(x.f).size; } catch {}   // grows with every action Claude takes: the bar's work signal
    return { lastAt: x.t, status, helper, doing, issues, bytes };
  }
  return workerActivity(id, since);
}
// The background worker (bin/clyp-worker.mjs) runs Claude with the creator's real home, so its chats are not under this
// app's private ~/.claude: read the worker's own run log for this project instead (.studio-data/worker-runs/<run>.jsonl,
// Claude's stream of actions) and its status file for whether that run is still going.
function workerActivity(id, since) {
  const dir = path.join(STUDIO, "worker-runs"); let best = null;
  try { for (const f of fs.readdirSync(dir)) if (f.endsWith("-" + id + ".jsonl")) { const p = path.join(dir, f), st = fs.statSync(p); if (st.mtimeMs >= since && (!best || st.mtimeMs > best.t)) best = { p, t: st.mtimeMs, size: st.size }; } } catch { return null; }
  if (!best) return null;
  const ws = readJSON(path.join(STUDIO, "worker-status.json"), {}) || {}, on = (ws.running || []).some(r => r && r.id === id);
  const tail = tailOf(best.p, 300e3);
  const cmds = [...tail.matchAll(/"name":"Bash","input":\{"command":"((?:[^"\\]|\\.){0,400})/g)].map(m => m[1]), last = cmds[cmds.length - 1] || "";
  const doing = /hyperframes[^ ]* render|render_lock|ffmpeg[^|]*\.mp4/.test(last) ? "render" : /hyperframes[^ ]* (check|lint)|vis_check|build-check|frames\.jpg/.test(last) ? "check" : last ? "build" : "";
  const counts = [...tail.matchAll(/(\d+) error\(s\), (\d+) warning\(s\)/g)].map(m => +m[1] + +m[2]);
  const most = counts.length ? Math.max(...counts) : 0, issues = counts.length >= 2 && most > 0 ? { most, now: counts[counts.length - 1] } : null;
  return { lastAt: best.t, status: on ? "busy" : "idle", helper: false, doing, issues, bytes: best.size, worker: true };
}
function buildProgress(id) {
  if (!/^[\w-]+$/.test(id)) return {};
  const dir = path.join(STUDIO, "projects", id), st = readJSON(path.join(dir, "state.json"), {}), pr = lastPress(dir), since = pr.build || pr.at;
  const roots = [dir]; try { for (const f of fs.readdirSync(HOMEV)) if (f.startsWith(id) || id.startsWith(f.replace(/-[a-z]+$/, ""))) roots.push(path.join(HOMEV, f)); } catch {}
  let n = 0, seen = 0, lastAt = 0, lastFile = "", mp4 = null, frames = 0; const pics = [];
  const SKIP = new Set(["node_modules", ".git", "proxy", "faces", "jobs"]);
  const walk = (d, depth) => {
    if (depth > 6 || seen > 40000) return; let ents = []; try { ents = fs.readdirSync(d, { withFileTypes: true }); } catch { return; }
    for (const e of ents) {
      if (++seen > 40000) return; const f = path.join(d, e.name);
      if (e.isDirectory()) { if (!SKIP.has(e.name) && !e.name.startsWith(".")) walk(f, depth + 1); continue; }
      let t = 0, size = 0; try { const s = fs.statSync(f); t = s.mtimeMs; size = s.size; } catch { continue; }
      if (t < since) continue;
      n++; if (t > lastAt) { lastAt = t; lastFile = path.relative(dir, f); }
      if (/\.mp4$/i.test(e.name) && (!mp4 || t > mp4.t)) mp4 = { f, t, size, preview: /preview|draft|720/i.test(e.name) };
      if (/\.(png|jpe?g)$/i.test(e.name)) { if (/(^|[_-])\d{3,}\.(png|jpe?g)$/i.test(e.name)) frames++; else pics.push({ f, t }); }
    }
  };
  for (const r of roots) walk(r, 0);
  pics.sort((a, b) => b.t - a.t);
  const now = Date.now(), done = st.stages && st.stages.preview !== "working";
  let step = n ? 1 : 0;
  if (mp4 || frames > 20) step = 2;
  if (mp4 && mp4.preview && now - mp4.t > 20e3) step = 3;

  const typ = typicalBuild(dir), cl = done ? null : claudeActivity(id, since), g = st.progress && st.progress.stage === "preview" ? st.progress : null;
  // real render progress: frames written out of the video's frames (cut length x 30 fps)
  const cut = readJSON(path.join(dir, "cut.json"), {}) || {}, total = Math.round((+cut.duration || 0) * 30), renderFrac = frames && total ? Math.min(1, frames / total) : null;
  return { since, now, done, renderFrac, step: cl && cl.doing === "render" ? Math.max(step, 2) : step, files: n, frames, lastAt, lastFile: lastFile.split(path.sep).slice(-2).join("/"),
    rendering: mp4 ? { size: mp4.size, at: mp4.t } : null, typical: typ.ms, typicalFrom: typ.n, moments: typ.moments, claude: cl,
    pct: g && g.pct != null ? g.pct : null, pctAt: g && g.at ? g.at * 1000 : null, eta_s: g && g.eta_s != null ? g.eta_s : null, label: g && g.label || "",
    latest: pics.slice(0, 6).map(x => { const rel = path.relative(dir, x.f); return rel.startsWith("..") ? null : rel.split(path.sep).join("/"); }).filter(Boolean) };
}

// ---------- the routes
function body(req) {
  return new Promise((res, rej) => { let b = ""; req.on("data", c => { b += c; if (b.length > 64e3) { rej(Object.assign(new Error("Too big"), { code: 413 })); req.destroy(); } }); req.on("end", () => { try { res(b ? JSON.parse(b) : {}); } catch { rej(Object.assign(new Error("Not JSON"), { code: 400 })); } }); req.on("error", rej); });
}
const send = (res, code, v) => { res.writeHead(code, { "Content-Type": "application/json", "Cache-Control": "no-store" }); res.end(JSON.stringify(v)); };

module.exports = function auraiApi(req, res, p, isOwnPage) {
  const M = req.method;
  if (p.startsWith("/aurai/progress/") && M === "GET") { send(res, 200, visualsProgress(p.slice(16))); return true; }
  if (p.startsWith("/aurai/build-progress/") && M === "GET") { send(res, 200, buildProgress(p.slice(22))); return true; }
  const mine = ["/aurai/account", "/aurai/prefs", "/aurai/billing", "/aurai/usage", "/aurai/ai", "/aurai/ai/test", "/aurai/ai/login"].includes(p) || p === "/aurai/workspace" || p.startsWith("/aurai/workspace/");
  if (!mine) return false;
  // writes only from this page (another site can't change the account)
  if (M !== "GET" && M !== "HEAD" && req.headers.origin && !isOwnPage(req.headers.origin)) { send(res, 403, { error: "Not from this page" }); return true; }
  (async () => {
    if (p === "/aurai/account" && M === "GET") return send(res, 200, accountOut());
    if (p === "/aurai/prefs" && M === "PUT") {
      const b = await body(req), a = account();
      if (b.parallel !== undefined) { if (![1, 2, 3].includes(b.parallel)) bad(400, "parallel is 1, 2 or 3"); a.prefs.parallel = b.parallel; }
      if (b.sound !== undefined) { if (typeof b.sound !== "boolean") bad(400, "sound is true or false"); a.prefs.sound = b.sound; }
      // the Claude model edits run on (Jet 2026-12-13: "they can set model so that if they want better quality they gonna swtih to
      // better, if they want lower model they will"): read by bin/clyp-worker.mjs and chief-api.js at the start of each run
      if (b.model !== undefined) { if (!ALIASES.includes(b.model)) bad(400, "model is " + ALIASES.join(", ")); a.prefs.model = b.model; }
      // the AI that edits, Antigravity's model and the effort (Jet 2026-12-13: "just do aniti gravity for now ... im using that free
      // usage to edit free"; "model selection and effot mode swtich ... make sure it use the one we chose"): read by both workers
      if (b.ai !== undefined) a.prefs.ai = "claude";   // Claude only (Jet 2026-12-13)
      if (b.agModel !== undefined) { if (!/^[\w.-]{1,80}$/.test(String(b.agModel))) bad(400, "Pick a model from the list"); a.prefs.agModel = String(b.agModel); }
      if (b.effort !== undefined) { if (!["", "low", "medium", "high", "xhigh", "max"].includes(b.effort)) bad(400, "effort is low, medium, high, xhigh or max"); a.prefs.effort = b.effort; }
      if (b.marked && typeof b.marked === "object") for (const k of ["chrome", "pinterest"]) if (typeof b.marked[k] === "boolean") a.prefs.marked = { ...a.prefs.marked, [k]: b.marked[k] };
      writeJSON(F.account, a); return send(res, 200, accountOut());
    }
    if (p === "/aurai/ai" && M === "GET") return send(res, 200, await aiStatus(/[?&]fresh=1/.test(req.url || "")));
    if (p === "/aurai/ai/test" && M === "POST") { const b = await body(req); return send(res, 200, await aiTest(b.ai === "antigravity" ? "antigravity" : "claude")); }
    if (p === "/aurai/ai/login" && M === "POST") {
      const b = await body(req); if (b.ai !== "antigravity") bad(400, "Claude signs in from the Claude app");
      const bin = findBin("agy"); if (!bin) bad(400, "Install Antigravity first");
      const { spawn } = require("child_process"); spawn(bin, ["login"], { cwd: require("os").tmpdir(), detached: true, stdio: "ignore", env: REAL_ENV() }).unref();
      AI_CACHE = null; return send(res, 200, { started: true });
    }
    if (p === "/aurai/billing" && M === "POST") {
      const b = await body(req), a = account();
      if (b.state === "cancelled") { a.billing.state = "cancelled"; a.billing.until = renews(a.billing.started); }
      else if (b.state === "active") { a.billing.state = "active"; delete a.billing.until; }
      else bad(400, "state is active or cancelled");
      writeJSON(F.account, a); return send(res, 200, accountOut());
    }
    if (p === "/aurai/usage" && M === "GET") {
      const st = await Promise.race([storage(), new Promise(r => setTimeout(() => r(null), 8000))]);
      return send(res, 200, { claude: claudeUsage(), edits: editsThisMonth(), storage: st || null });
    }
    if (p.startsWith("/aurai/workspace")) {
      const w = workspace();
      if (p === "/aurai/workspace" && M === "GET") return send(res, 200, wsOut(w));
      if (M !== "POST") bad(405, "Use POST");
      const b = await body(req), m = /^\/aurai\/workspace\/(pay|role|remove)\/(\d+)$/.exec(p), who = m && w.members.find(x => x.id === +m[2]);
      if (m && !who) bad(404, "No such member");
      if (p === "/aurai/workspace") { const n = String(b.name || "").trim(); if (!n || n.length > 80) bad(400, "Type a name"); w.name = n; }
      else if (p === "/aurai/workspace/invite") {
        const email = String(b.email || "").trim().toLowerCase();
        if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) bad(400, "Type their email address");
        if (w.members.some(x => x.email === email)) bad(400, "They're already invited");
        w.members.push({ id: w.next++, email, name: "", role: b.role === "viewer" ? "viewer" : "editor", status: "awaiting_payment", token: crypto.randomBytes(12).toString("hex"), pay_ref: "", pay_method: "" });
      }
      else if (m[1] === "pay") { const ref = String(b.ref || "").trim(); if (ref.length < 4) bad(400, "Type the transaction number"); who.status = "invited"; who.pay_ref = ref.slice(0, 40); who.pay_method = ["KBZPay", "WavePay", "AYA Pay"].includes(b.method) ? b.method : "KBZPay"; }
      else if (m[1] === "role") { if (!["editor", "viewer"].includes(b.role)) bad(400, "role is editor or viewer"); who.role = b.role; }
      else if (m[1] === "remove") w.members = w.members.filter(x => x !== who);
      else bad(404, "Not found");
      writeJSON(F.workspace, w); return send(res, 200, wsOut(w));
    }
    bad(405, "Not here");
  })().catch(e => send(res, typeof e.code === "number" ? e.code : 500, { error: e.message || String(e) }));
  return true;
};
