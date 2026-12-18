// The Montage template inside Clyp (2026-11-14). the owner: "the user gonna paste the referecne video link so make it availble to
// paste". A Style card (clyp-montage.js) sends a video to its own page (#/mt/<id>): a box to paste the reference montage's
// link, which clips to use, and Make. This server then does the mechanical part itself (download with yt-dlp, read the
// reference to the frame, index the clips, first plan, a draft render: .claude/skills/montage/scripts 01-05) and, when that
// is done, puts a press on Clyp's own queue (STUDIO_HOME/handoff.jsonl, stage "montage"), which Claude already listens to
// (wait_for.py), for the judgment pass and the final (montage/SKILL.md).
//   GET  /aurai/mt                    the card (sample) and which videos are montages
//   GET  /aurai/mt/v/<id>             one video's montage: link, clips to use, progress, draft/final, checks
//   POST /aurai/mt/v/<id>             {action: use|make|note|redo|leave, link?, file?, use?: {video, uploads, library}, note?}
//                                     shot by shot (the owner 2026-11-14: "show me different suggestions ... so that i can scheme
//                                     through and approve it", "double-click it ... adjust ... by dragging the left side or right
//                                     side, like we do on davinchi"): {action: pick, slot, clip, in?} | {action: trim, slot, in}
//                                     | {action: ok, slot, off?} | {action: proxy, clip} | {action: approve} (render the final)
//                                     | {action: cands, slot} the clips that could fill that shot instead (the Clips step's
//                                     swap, 2026-11-21: shots.py cands), each {clip, in, why, by, used, thumb}
//                                     | {action: pool} every clip, the montage's shape first (the More picker) | {action: peek, clip}
//                                     | {action: add, slot, file, what?} a B-roll library clip the Studio already copied into
//                                     this video's uploads (POST /api/projects/<id>/broll-pick): indexed into clips.json
//                                     (02_clips.py --append; another shape is cropped to fill), picked for that shot, preview rebuilt
//   GET  /aurai/mt/f/<id>/<path>      a file from that montage's folder (videos, sheets; Range)
//   GET  /aurai/mt/sample.(mp4|jpg)   the card's sample loop
// The work lives in STUDIO_HOME/montage/<id>/. The map lives in aura-ui/.data/montage.json {library (only a fallback now, see
// library()): "<.broll/library.json>", videos: {<id>: {at, link, use, sent}}}. The Studio server (:4191) is never touched.
"use strict";
const fs = require("fs"), path = require("path"), { spawn } = require("child_process");

const PKG = path.resolve(__dirname, "..");
const SKILL = path.join(PKG, ".claude", "skills", "montage"), SCRIPTS = path.join(SKILL, "scripts");
const MAP = path.join(__dirname, ".data", "montage.json");
const PY = process.env.MONTAGE_PYTHON || ["/usr/local/bin/python3", "/opt/homebrew/bin/python3", "/usr/bin/python3"].find(p => { try { return fs.statSync(p).isFile(); } catch { return false; } }) || "python3";
const VID = /\.(mp4|mov|m4v|webm|mkv|avi|mts)$/i;

const isFile = f => { try { return fs.statSync(f).isFile(); } catch { return false; } };
const readJSON = (f, d) => { try { return JSON.parse(fs.readFileSync(f, "utf8")); } catch { return d; } };
const out = (res, st, b) => { res.writeHead(st, { "Content-Type": "application/json", "Cache-Control": "no-store" }); res.end(JSON.stringify(b)); };
const mapRead = () => { const m = readJSON(MAP, {}); m.videos = m.videos && typeof m.videos === "object" ? m.videos : {}; return m; };
const mapWrite = m => { fs.mkdirSync(path.dirname(MAP), { recursive: true }); fs.writeFileSync(MAP + ".tmp", JSON.stringify(m, null, 1)); fs.renameSync(MAP + ".tmp", MAP); };
const workOf = (studio, id) => path.join(studio, "montage", id);
const fileUrl = (id, rel) => `/aurai/mt/f/${encodeURIComponent(id)}/${rel.split("/").map(encodeURIComponent).join("/")}`;
const mtime = f => { try { return fs.statSync(f).mtimeMs; } catch { return 0; } };

// this video's B-roll library (personal-broll-library's .broll/library.json), found the way the Studio's Visuals find it
// (edit-studio/app/brolllib.js libraryOf): a video made for a client (project.json batch "clip-finder-<client>") uses ONLY that
// client's library (<app>/library/broll-clients/<client>/.broll/library.json), never someone else's footage; every other video
// uses the creator's (the brain's JET_BROLL folder, library/brain/brain/paths.py). The old single setting in montage.json (or
// MONTAGE_BROLL_LIBRARY) is only the fallback for a video that isn't a client's. the owner 2026-11-21: "make sure our ai has all the b
// roll sort out library and has all the variation cuz rn im seeing alot of overlap clips."
// {path, clips: N, local: M (on this Mac now; a clip only on Drive can't be measured until it's here), who}
const LIBDIR = path.join(PKG, "library");
const libCount = new Map();      // path -> {at, n, local}, so a page poll doesn't stat 900 files every time
function creatorLibrary() {
  try { const m = /^JET_BROLL\s*=\s*"([^"]+)"/m.exec(fs.readFileSync(path.join(LIBDIR, "brain", "brain", "paths.py"), "utf8")); if (m) return path.join(m[1], ".broll", "library.json"); } catch {}
  return null;
}
function library(studio, id) {
  let p = null, who = null;
  const pj = studio && id ? readJSON(path.join(studio, "projects", id, "project.json"), {}) : {};
  const cm = /^clip-finder-([\w-]+)$/.exec(String(pj.batch || ""));
  if (cm) { who = cm[1]; p = path.join(LIBDIR, "broll-clients", cm[1], ".broll", "library.json"); }
  else {
    p = creatorLibrary();
    if (!p || !isFile(p)) p = mapRead().library || process.env.MONTAGE_BROLL_LIBRARY || null;
  }
  if (!p || !isFile(p)) return null;
  const at = mtime(p); let c = libCount.get(p);
  if (!c || c.at !== at) {
    const L = readJSON(p, {}), base = L.folder || path.dirname(path.dirname(p)), C = L.clips || {};
    let local = 0;
    for (const k in C) { const f = String(C[k].path || ""); try { if (f && fs.statSync(path.isAbsolute(f) ? f : path.join(base, f)).size > 65536) local++; } catch {} }
    c = { at, n: Object.keys(C).length, local }; libCount.set(p, c);
  }
  return c.n ? { path: p, clips: c.n, local: c.local, who } : null;
}
// this video's own clips: its source (when it's a video) and everything uploaded into it
function ownClips(studio, id) {
  const pj = readJSON(path.join(studio, "projects", id, "project.json"), {});
  const src = pj.source && VID.test(pj.source) && isFile(pj.source) ? pj.source : null;
  const dir = path.join(studio, "projects", id, "uploads");
  let ups = []; try { ups = fs.readdirSync(dir).filter(n => VID.test(n) && !n.startsWith(".")).map(n => path.join(dir, n)); } catch {}
  return { source: src, uploads: ups, title: pj.title || id };
}

// ---------------------------------------------------------------- the mechanical run, done here (no Claude needed)
const running = new Map();   // id -> child
function note(work, pct, text) { try { fs.mkdirSync(work, { recursive: true }); spawn(PY, [path.join(SCRIPTS, "note.py"), work, String(pct), text], { stdio: "ignore" }); } catch {} }
function startRun(studio, id, e, onDone) {
  if (running.has(id)) return false;
  const work = workOf(studio, id); fs.mkdirSync(work, { recursive: true });
  const own = ownClips(studio, id), lib = library(studio, id), use = e.use || {};
  own.uploads = own.uploads.filter(f => f !== e.file && !(e.refs || []).includes(path.basename(f)));   // the uploaded reference is never one of the clips
  const clipArgs = [];
  if (use.video !== false && own.source) clipArgs.push(own.source);
  if (use.uploads !== false) clipArgs.push(...own.uploads);
  if (use.library && lib) clipArgs.push("--library", lib.path, "--with-library");   // ticked = its clips are used too, not only its descriptions (2026-11-16)
  clipArgs.push("--max", String(clipArgs.length + (use.library && lib ? lib.clips : 0) + 20));   // the whole library fits (Miles's has 916), never cut at 600
  const own_n = (use.video !== false && own.source ? 1 : 0) + (use.uploads !== false ? own.uploads.length : 0);
  if (!own_n && !(use.library && lib)) {
    note(work, 0, "No clips to use yet. Upload your clips or turn on your B-roll library"); return false;
  }
  try { fs.rmSync(path.join(work, "progress.json"), { force: true }); } catch {}
  const refArgs = e.file ? ["--file", e.file] : ["--link", e.link];
  const steps = [["01_reference.py", work, ...refArgs], ["02_clips.py", work, ...clipArgs], ["03_plan.py", work], ["04_build.py", work, "--draft"], ["05_check.py", work, "--draft"]];
  const env = { ...process.env, STUDIO_HOME: studio, PATH: [path.join(process.env.HOME || "", ".local/bin"), "/opt/homebrew/bin", "/usr/local/bin", process.env.PATH || ""].join(":") };
  const log = fs.openSync(path.join(work, "job.log"), "a");
  fs.writeSync(log, `\n--- ${new Date().toISOString()} make ${e.link || e.file}\n`);
  let i = 0;
  const next = () => {
    if (i >= steps.length) { running.delete(id); fs.closeSync(log); onDone(null); return; }
    if (i === steps.length - 1 && steps[i][0] === "05_check.py") steps.push(["shots.py", work, "thumbs"]);
    const [script, ...args] = steps[i++];
    const child = spawn(PY, [path.join(SCRIPTS, script), ...args], { cwd: work, env, stdio: ["ignore", log, log] });
    running.set(id, child);
    child.on("close", code => {
      // the draft's checks may warn or fail: Claude's pass fixes them, so only the first four steps must succeed
      if (code !== 0 && script !== "05_check.py") { running.delete(id); fs.closeSync(log); onDone(script); return; }
      next();
    });
  };
  next();
  return true;
}

// a live preview after a pick or trim: shots.py changed plan.json, then 04_build.py --quick (only changed shots, ~1-3 s)
const quick = new Map();      // id -> {child, again}
// the ffmpeg throttle first (bin/throttle/ffmpeg: nice + a machine-wide slot, set by studio-env.sh as CLYP_THROTTLE_BIN): two montage
// builds ran 8+ ffmpeg each and swamped the Mac (2026-11-21, load average 321-435)
function envOf(studio) { return { ...process.env, STUDIO_HOME: studio, PATH: [process.env.CLYP_THROTTLE_BIN || "", path.join(process.env.HOME || "", ".local/bin"), "/opt/homebrew/bin", "/usr/local/bin", process.env.PATH || ""].filter(Boolean).join(":") }; }
function runQuick(studio, id) {
  const q = quick.get(id); if (q) { q.again = true; return; }
  const work = workOf(studio, id), me = { again: false };
  quick.set(id, me);
  const go = () => {
    me.again = false;
    const child = spawn(PY, [path.join(SCRIPTS, "04_build.py"), work, "--quick"], { cwd: work, env: envOf(studio), stdio: "ignore" });
    me.child = child;
    child.on("close", () => { if (me.again) go(); else quick.delete(id); });
  };
  go();
}
function shotsCmd(studio, id, args) {
  const work = workOf(studio, id);
  return new Promise((ok, bad) => {
    let o = "", er = "";
    const c = spawn(PY, [path.join(SCRIPTS, "shots.py"), work, ...args], { cwd: work, env: envOf(studio) });
    c.stdout.on("data", d => { o += d; }); c.stderr.on("data", d => { er += d; });
    c.on("close", code => code === 0 ? ok(o.trim()) : bad(new Error((er.trim().split("\n").pop() || "That didn't work.").replace(/^montage: /, ""))));
  });
}
// the creator approved: render the final at full size and check it (no Claude needed for their own picks)
function runFinal(studio, id, onDone) {
  if (running.has(id)) return false;
  const work = workOf(studio, id);
  // then lay it on Clyp's Edit timeline: each shot its own slidable piece, the text as elements, the song as a stem (06_studio.py)
  const steps = [["04_build.py", work], ["05_check.py", work], ["06_studio.py", work, "--project", id]];
  const log = fs.openSync(path.join(work, "job.log"), "a"); fs.writeSync(log, `\n--- ${new Date().toISOString()} approve\n`);
  let i = 0;
  const next = () => {
    if (i >= steps.length) { running.delete(id); fs.closeSync(log); note(work, 100, "Done: your picks, rendered at full size and checked"); onDone && onDone(); return; }
    const [script, ...args] = steps[i++];
    const child = spawn(PY, [path.join(SCRIPTS, script), ...args], { cwd: work, env: envOf(studio), stdio: ["ignore", log, log] });
    running.set(id, child);
    child.on("close", code => { if (code !== 0 && script === "04_build.py") { running.delete(id); fs.closeSync(log); note(work, 95, "The final didn't render. Send a note to Claude"); return; } next(); });
  };
  next();
  return true;
}
// the montage laid on Clyp's Edit timeline (06_studio.py): the project's preview plays the composition in <project>/mtg
function onTimeline(studio, id) {
  const pv = readJSON(path.join(studio, "projects", id, "preview.json"), null);
  return !!(pv && pv.video && String(pv.video).startsWith("mtg/") && isFile(path.join(studio, "projects", id, pv.video)));
}
function timeline(work, id, plan) {
  if (!plan) return null;
  const C = {}; ((readJSON(path.join(work, "clips", "clips.json"), {}) || {}).clips || []).forEach(c => { C[c.id] = c; });
  const fps = +(plan.canvas && plan.canvas.fps) || 30;
  const th = (cid, t) => { const r = `thumbs/${cid}@${(+t || 0).toFixed(2)}.jpg`; return isFile(path.join(work, r)) ? fileUrl(id, r) : null; };
  const cl = c => c ? { id: c.id, dur: c.dur, what: c.what || path.basename(c.path || ""), wide: c.orient !== "v" } : null;
  return {
    fps, frames: plan.frames, vibe: plan.vibe || null,
    shots: plan.slots.map(s => ({
      i: s.i, a: s.a, b: s.b, len: s.b - s.a, role: s.role || "", why: s.why || "", key: !!s.key, by: s.by || (plan.checked ? "claude" : "plan"), ok: !!s.ok,
      fx: (s.fx || []).map(f => f.type), clip: cl(C[s.clip]), in: +s.in || 0, thumb: th(s.clip, s.in),
      ref: isFile(path.join(work, `thumbs/ref-${String(s.i).padStart(3, "0")}.jpg`)) ? fileUrl(id, `thumbs/ref-${String(s.i).padStart(3, "0")}.jpg`) : null,
      options: (s.options || []).filter(o => C[o.clip]).map(o => ({ clip: cl(C[o.clip]), in: +o.in || 0, why: o.why || C[o.clip].what || "", by: o.by || "", thumb: th(o.clip, o.in) })),
    })),
  };
}

const thumbing = new Set();
function state(studio, id, e) {
  const work = workOf(studio, id), own = ownClips(studio, id), lib = library(studio, id);
  // pictures for the timeline: made after every plan change (Claude's pass, a pick); fill any that are missing
  const pl = readJSON(path.join(work, "plan.json"), null);
  if (pl && !running.has(id) && !thumbing.has(id) && pl.slots.some(s => !isFile(path.join(work, `thumbs/${s.clip}@${(+s.in || 0).toFixed(2)}.jpg`)) || (s.options || []).some(o => !isFile(path.join(work, `thumbs/${o.clip}@${(+o.in || 0).toFixed(2)}.jpg`))))) {
    thumbing.add(id);
    spawn(PY, [path.join(SCRIPTS, "shots.py"), work, "thumbs"], { cwd: work, env: envOf(studio), stdio: "ignore" }).on("close", () => thumbing.delete(id));
  }
  own.uploads = own.uploads.filter(f => !(e && (f === e.file || (e.refs || []).includes(path.basename(f)))));
  const prog = readJSON(path.join(work, "progress.json"), null);
  const ref = readJSON(path.join(work, "ref", "reference.json"), null);
  const plan = readJSON(path.join(work, "plan.json"), null);
  const edit = readJSON(path.join(work, "edit.json"), null);
  const final = isFile(path.join(work, "out", "montage.mp4")), draft = isFile(path.join(work, "out", "montage-draft.mp4"));
  const finalNewer = final && mtime(path.join(work, "out", "montage.mp4")) >= mtime(path.join(work, "out", "montage-draft.mp4"));
  const check = readJSON(path.join(work, "review", "check.json"), null);
  const vid = finalNewer ? "out/montage.mp4" : draft ? "out/montage-draft.mp4" : null;
  const sbs = finalNewer ? "review/side-by-side.mp4" : "review/side-by-side-draft.mp4";
  return {
    id, title: own.title, on: !!e, link: e && e.link || "", file: e && e.file || null, use: (e && e.use) || { video: true, uploads: true, library: false },
    clips: { video: !!own.source, uploads: own.uploads.length, library: lib ? lib.clips : 0, libraryLocal: lib ? lib.local : 0, libraryWho: lib && lib.who || null },
    running: running.has(id), sent: e && e.sent || null, failed: e && e.failed || null,
    progress: prog ? { pct: prog.pct || 0, note: prog.note || "", notes: (prog.notes || []).slice(-6).reverse(), at: prog.at } : null,
    ref: ref ? { dur: ref.dur, fps: ref.fps, w: ref.w, h: ref.h, shots: (ref.shots || []).length, cuts: (ref.cuts || []).length, checked: !!ref.checked } : null,
    canvas: plan ? plan.canvas : null, slots: plan ? plan.slots.length : 0,
    video: vid ? { url: fileUrl(id, vid) + "?t=" + Math.round(mtime(path.join(work, vid))), final: finalNewer, preview: !finalNewer && !!(edit && edit.quick), w: edit && edit.w, h: edit && edit.h } : null,
    refVideo: isFile(path.join(work, "ref", "source.mp4")) ? fileUrl(id, "ref/source.mp4") : null,     // the Plan & spin step plays the montage that was pasted
    sideBySide: vid && isFile(path.join(work, sbs)) ? fileUrl(id, sbs) + "?t=" + Math.round(mtime(path.join(work, sbs))) : null,
    sheets: ["ref/shots.jpg", "clips/sheet.jpg"].filter(f => isFile(path.join(work, f))).map(f => ({ name: f.startsWith("ref") ? "The reference, shot by shot" : "Your clips", url: fileUrl(id, f) + "?t=" + Math.round(mtime(path.join(work, f))) })),
    check: check ? { ok: check.ok, fails: check.fails || [], warns: (check.warns || []).slice(0, 6) } : null,
    timeline: timeline(work, id, plan), updating: quick.has(id),
    // our spin (the owner 2026-11-18): what this edit does differently from the reference, each with its reason at its moment
    spin: plan && Array.isArray(plan.spin) ? plan.spin.map(x => ({ kind: x.kind || "", at: +x.at || 0, what: x.what || "", why: x.why || "" })) : [],
    edit: onTimeline(studio, id) ? "#/p/" + id + "/preview" : null,
  };
}

// one press on Clyp's own queue, the same line shape the Studio and the Keyframes templates write
function press(studio, id, action, extra) {
  const pdir = path.join(studio, "projects", id), st = readJSON(path.join(pdir, "state.json"), {});
  let last = 0; try { const L = fs.readFileSync(path.join(pdir, "handoff.jsonl"), "utf8").trim().split("\n"); last = +JSON.parse(L[L.length - 1]).seq || 0; } catch {}
  const line = { seq: Math.max(+st.seq || 0, last) + 1, project: id, stage: "montage", action, at: new Date().toISOString(), ...extra };
  const text = JSON.stringify(line).replace(/[\u2028\u2029\u0085]/g, c => "\\u" + c.charCodeAt(0).toString(16).padStart(4, "0"));
  fs.appendFileSync(path.join(pdir, "handoff.jsonl"), text + "\n");
  fs.appendFileSync(path.join(studio, "handoff.jsonl"), text + "\n");
  return line;
}
const DO = "Montage: follow the 'judgment pass' in .claude/skills/montage/SKILL.md in this work folder (the app already made the first plan and a draft).";

// what job-status.js needs to know about one montage (null: not one): the app runs steps 1-5 itself, then Claude's pass
function describe(studio, id) {
  const e = mapRead().videos[id]; if (!e) return null;
  const work = workOf(studio, id), prog = readJSON(path.join(work, "progress.json"), null), pct = prog ? +prog.pct || 0 : null;
  const at = prog && prog.at != null ? (typeof prog.at === "number" ? (prog.at < 1e12 ? prog.at * 1000 : prog.at) : Date.parse(prog.at)) : NaN;
  const log = mtime(path.join(work, "job.log")), fin = mtime(path.join(work, "out", "montage.mp4")), dr = mtime(path.join(work, "out", "montage-draft.mp4"));
  const app = running.has(id), byClaude = !!(e.sent && e.sent.by === "claude");
  return { kind: "mt", pct, progressAt: isNaN(at) ? null : at, activityAt: Math.max(log, fin, dr, mtime(path.join(work, "plan.json"))) || null,
    owed: app || (byClaude && !(pct >= 100)), done: !!fin && fin >= dr && !app && !(byClaude && !(pct >= 100)),
    appRunning: app ? { since: Date.parse(e.sent && e.sent.at) || null, at: log || null } : null,
    failed: e.failed && e.failed.download ? { at: Date.parse(e.failed.at) || 0, message: "couldn't download the reference video", noRetry: true } : null };
}

function okLink(s) { try { const u = new URL(String(s).trim()); return (u.protocol === "https:" || u.protocol === "http:") && !/^(localhost|127\.|10\.|192\.168\.|\[)/.test(u.hostname); } catch { return false; } }

module.exports = function montageRoute(req, res, p, isOwnPage, sendFile, studio) {
  if (!p.startsWith("/aurai/mt")) return false;
  const read = req.method === "GET" || req.method === "HEAD";
  let mm;
  if (p === "/aurai/mt" && read) {
    const m = mapRead();
    out(res, 200, { installed: isFile(path.join(SCRIPTS, "04_build.py")), library: library(studio),
      sample: { video: isFile(path.join(SKILL, "sample", "montage.mp4")) ? "/aurai/mt/sample.mp4" : null, art: isFile(path.join(SKILL, "sample", "montage.jpg")) ? "/aurai/mt/sample.jpg" : null },
      videos: Object.fromEntries(Object.keys(m.videos).map(id => [id, { on: true }])) });
    return true;
  }
  if ((mm = p.match(/^\/aurai\/mt\/sample\.(mp4|jpg)$/)) && read) { const f = path.join(SKILL, "sample", "montage." + mm[1]); if (!isFile(f)) { res.writeHead(404); res.end(); } else sendFile(req, res, f); return true; }
  if ((mm = p.match(/^\/aurai\/mt\/f\/([\w-]+)\/(.+)$/)) && read) {
    const base = workOf(studio, mm[1]), f = path.resolve(base, mm[2]);
    const ok = /\.(mp4|jpe?g|png|json)$/i.test(f) && f.startsWith(base + path.sep) && !mm[2].split("/").some(s => s.startsWith(".")) && isFile(f);
    if (!ok) { res.writeHead(404); res.end(); return true; }
    sendFile(req, res, f); return true;
  }
  // a montage started from Templates (the owner 2026-11-18): no footage of the creator's own, only the reference link and the B-roll
  // folder, so it gets an empty video of its own (source null, like montage-proof) that's already on the Montage template
  if (p === "/aurai/mt/new") {
    const o0 = req.headers.origin || req.headers.referer;
    if (req.method !== "POST" || !o0 || !isOwnPage(o0)) { out(res, 403, { error: "no" }); return true; }
    const d = new Date(), stamp = d.toISOString().slice(0, 10), base = "montage-" + stamp;
    let id = base, n = 1; while (fs.existsSync(path.join(studio, "projects", id))) id = base + "-" + (++n);
    const pdir = path.join(studio, "projects", id);
    fs.mkdirSync(pdir, { recursive: true });
    fs.writeFileSync(path.join(pdir, "project.json"), JSON.stringify({ id, title: "Montage " + d.toLocaleDateString("en-GB", { day: "numeric", month: "short" }) + (n > 1 ? " (" + n + ")" : ""), source: null, batch: null, created: d.toISOString() }, null, 1));
    const m = mapRead(); m.videos[id] = { at: Date.now(), fromTemplates: true, use: { video: false, uploads: true, library: !!library(studio, id) } }; mapWrite(m);
    out(res, 200, { id }); return true;
  }
  if (!(mm = p.match(/^\/aurai\/mt\/v\/([\w-]+)$/))) { out(res, 404, { error: "no" }); return true; }
  const id = mm[1];
  if (read) { out(res, 200, state(studio, id, mapRead().videos[id])); return true; }
  const o = req.headers.origin || req.headers.referer;
  if (req.method !== "POST" || !o || !isOwnPage(o)) { out(res, 403, { error: "no" }); return true; }
  if (!fs.existsSync(path.join(studio, "projects", id))) { out(res, 404, { error: "That video isn't in Clyp." }); return true; }
  let body = ""; req.on("data", d => { body += d; if (body.length > 2e4) req.destroy(); });
  req.on("end", () => {
    try {
      const b = JSON.parse(body || "{}"), m = mapRead();
      let e = m.videos[id];
      const work = workOf(studio, id);
      if (b.action === "use") {
        if (!e) e = m.videos[id] = { at: Date.now(), use: { video: true, uploads: true, library: !!library(studio, id) } };
        mapWrite(m); return out(res, 200, state(studio, id, e));
      }
      if (b.action === "leave") { delete m.videos[id]; mapWrite(m); return out(res, 200, { id, on: false }); }
      if (!e) return out(res, 400, { error: "Pick Montage on Style first." });
      if (b.use && typeof b.use === "object") e.use = { video: b.use.video !== false, uploads: b.use.uploads !== false, library: !!b.use.library };
      if (b.action === "clips") { mapWrite(m); return out(res, 200, state(studio, id, e)); }
      if (b.action === "make") {
        if (running.has(id)) return out(res, 409, { error: "It's already working on this one." });
        if (b.file) {
          // the fallback: a video file uploaded into this video (the Studio's own upload), never a path from outside it
          const f = path.join(studio, "projects", id, "uploads", path.basename(String(b.file)));
          if (!isFile(f) || !VID.test(f)) return out(res, 400, { error: "That upload isn't here." });
          e.file = f; e.link = ""; e.refs = Array.from(new Set([...(e.refs || []), path.basename(f)]));
        } else {
          if (!okLink(b.link)) return out(res, 400, { error: "Paste the full link to the reference video (it starts with https://)." });
          e.link = String(b.link).trim().slice(0, 2000); e.file = null;
        }
        e.failed = null; e.sent = { action: "make", at: new Date().toISOString(), by: "app" };
        const started = startRun(studio, id, e, failedAt => {
          const mm2 = mapRead(), cur = mm2.videos[id]; if (!cur) return;
          if (failedAt) {
            cur.failed = { step: failedAt, at: new Date().toISOString(), download: failedAt === "01_reference.py" && !isFile(path.join(work, "ref", "source.mp4")) };
            if (!cur.failed.download) { const line = press(studio, id, "make", { work, link: cur.link || null, file: cur.file || null, failed: failedAt, do: DO }); cur.sent = { action: "make", at: line.at, by: "claude" }; }
          } else {
            const line = press(studio, id, "make", { work, link: cur.link || null, file: cur.file || null, do: DO });
            cur.sent = { action: "make", at: line.at, by: "claude" };
          }
          mapWrite(mm2);
        });
        if (!started) { mapWrite(m); return out(res, 400, { error: "Add your clips first: upload them here, or turn on your B-roll library." }); }
        mapWrite(m); return out(res, 200, state(studio, id, e));
      }
      if (b.action === "note" || b.action === "redo") {
        if (!fs.existsSync(path.join(work, "plan.json"))) return out(res, 400, { error: "Make it first." });
        const text = String(b.note || "").trim().slice(0, 4000);
        if (b.action === "note" && !text) return out(res, 400, { error: "Write the change first." });
        const line = press(studio, id, b.action, { work, link: e.link || null, ...(text ? { note: text } : {}), do: DO });
        e.sent = { action: b.action, at: line.at, by: "claude" };
        note(work, readJSON(path.join(work, "progress.json"), {}).pct || 90, b.action === "note" ? "Your note went to Claude" : "Starting the plan again");
        mapWrite(m); return out(res, 200, state(studio, id, e));
      }
      if (["pick", "trim", "ok", "proxy", "approve", "cands", "pool", "peek", "add"].includes(b.action)) {
        if (!fs.existsSync(path.join(work, "plan.json"))) return out(res, 400, { error: "Make it first." });
        if (running.has(id)) return out(res, 409, { error: "Wait a moment: it's still working on this one." });
        const slot = String(parseInt(b.slot, 10)), clip = String(b.clip || "").replace(/[^\w-]/g, "").slice(0, 40);
        const t = Number(b.in);
        if (b.action === "approve") {
          runFinal(studio, id, () => { const m3 = mapRead(); if (m3.videos[id]) { m3.videos[id].sent = null; mapWrite(m3); } });
          e.sent = { action: "approve", at: new Date().toISOString(), by: "app" }; mapWrite(m);
          note(work, 96, "Rendering your montage at full size");
          return out(res, 200, state(studio, id, e));
        }
        if (b.action === "add") {
          const f = path.join(studio, "projects", id, "uploads", path.basename(String(b.file || "")));
          if (!isFile(f) || !VID.test(f)) return out(res, 400, { error: "That clip didn't arrive. Try it again." });
          const pl0 = readJSON(path.join(work, "plan.json"), {}), cv = pl0.canvas || {}, want = cv.h > cv.w ? "v" : cv.w > cv.h ? "h" : "s";
          const s0 = (pl0.slots || []).find(x => String(x.i) === slot); if (!s0) return out(res, 400, { error: "No shot " + slot + "." });
          const what = String(b.what || "").replace(/[\r\n]+/g, " ").slice(0, 200);
          const c = spawn(PY, [path.join(SCRIPTS, "02_clips.py"), work, f, "--append", "--want", want].concat(what ? ["--what", what] : []), { cwd: work, env: envOf(studio) });
          let o2 = "", e2 = ""; c.stdout.on("data", d => { o2 += d; }); c.stderr.on("data", d => { e2 += d; });
          c.on("close", code => {
            if (code !== 0) return out(res, 400, { error: (e2.trim().split("\n").pop() || "Couldn't add that clip.").replace(/^montage: /, "").replace(/^./, x => x.toUpperCase()) });
            let cid = ""; try { cid = JSON.parse(o2.trim().split("\n").pop()).added[0]; } catch {}
            const C = ((readJSON(path.join(work, "clips", "clips.json"), {}) || {}).clips || []).find(x => x.id === cid);
            if (!C) return out(res, 400, { error: "Couldn't add that clip." });
            const need = (s0.b - s0.a) / (+cv.fps || 30), t0 = Math.max(0, (C.dur - need) / 2);
            shotsCmd(studio, id, ["pick", "--slot", slot, "--clip", cid, "--in", t0.toFixed(3)]).then(() => { runQuick(studio, id); out(res, 200, state(studio, id, mapRead().videos[id])); })
              .catch(err => out(res, 400, { error: err.message }));
          });
          return;
        }
        let args;
        if (b.action === "pick") args = ["pick", "--slot", slot, "--clip", clip].concat(Number.isFinite(t) ? ["--in", String(t)] : []);
        else if (b.action === "trim") { if (!Number.isFinite(t)) return out(res, 400, { error: "Pick the part to use first." }); args = ["trim", "--slot", slot, "--in", String(t)]; }
        else if (b.action === "ok") args = ["ok", "--slot", slot].concat(b.off ? ["--off"] : []);
        else if (b.action === "cands") args = ["cands", "--slot", slot];
        else if (b.action === "pool") args = ["pool"];
        else if (b.action === "peek") args = ["peek", "--clip", clip];
        else args = ["proxy", "--clip", clip];
        shotsCmd(studio, id, args).then(o => {
          if (b.action === "proxy") { const [v, strip, dur] = o.split(" "); return out(res, 200, { video: fileUrl(id, v), strip: fileUrl(id, strip), dur: +dur }); }
          if (b.action === "peek") return out(res, 200, { video: fileUrl(id, o.split("\n").pop()) });
          if (b.action === "pool") { const j = JSON.parse(o.split("\n").pop()); return out(res, 200, { shape: j.shape, clips: j.clips.map(x => ({ ...x, thumb: x.thumb ? fileUrl(id, x.thumb) : null })) }); }
          if (b.action === "cands") {
            const j = JSON.parse(o.split("\n").pop()), C = {}; ((readJSON(path.join(work, "clips", "clips.json"), {}) || {}).clips || []).forEach(c => { C[c.id] = c; });
            return out(res, 200, { slot: j.slot, shape: j.shape, pool: j.pool, cands: j.cands.filter(x => C[x.clip]).map(x => ({ clip: { id: x.clip, dur: C[x.clip].dur, what: C[x.clip].what || path.basename(C[x.clip].path || "") }, src: C[x.clip].path || null, in: +x.in || 0, why: x.why || "", by: x.by || "", was: !!x.was, used: x.used || [], thumb: x.thumb ? fileUrl(id, x.thumb) : null })) });
          }
          if (b.action !== "ok") runQuick(studio, id);
          out(res, 200, state(studio, id, mapRead().videos[id]));
        }).catch(err => out(res, 400, { error: err.message }));
        return;
      }
      out(res, 400, { error: "Unknown press." });
    } catch (err) { out(res, 400, { error: String(err.message || err) }); }
  });
  return true;
};
module.exports.describe = describe;
