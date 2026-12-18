// Clyp's own edit worker (the owner 2026-12-07: "make sure our clyp system can run batch edit, without ruining the skill output
// and quality" ... "Yes, build it"). Clyp's copy of Clip Finder's engine/edit-worker.js, pointed at Clyp only: its presses,
// its .studio-data, its servers (Studio :4191, UI :4192, Review :4190). It never reads or writes Clip Finder (:4185-4189).
// No dependencies. Started by launchd (com.clyp.worker, bin/clyp-run.sh worker) or `node bin/clyp-worker.mjs`.
//
// What it does
//  1. Waits for presses on .studio-data/handoff.jsonl with the engine's own wait_for.py, so each press is claimed once
//     (the queue cursor) and Clyp shows "Claude is connected". A chat Claude listening at the same time just shares the queue.
//  2. For each video with new presses, runs `claude -p` in ~/Clyp (the owner's own login, no API key, Opus) against the same
//     edit-studio SKILL.md a chat uses, to do just those presses. Up to CLYP_WORKER_MAX videos at once (default 3); one
//     video's presses never overlap. Each video gets its own full run of its skill, so a batch is N single edits, never a
//     cut-down batch mode.
//  3. Hands-off (a batch after "Use for every video in this batch": choices.json has style + export; or choices.auto): walks
//     every stage itself, pressing Next for each stage Claude marks ready, and stops at the preview for the creator's review
//     (only autoExport: true exports by itself).
//  4. Never stops a run that is still working: a run is looked at after 90 min and then every minute, stopped only when it
//     has gone quiet (nothing written for QUIET_MIN min and no command running under it) or ran past 8 h, then RESUMED
//     (claude --resume), never started over. A worker restart with kill -9 leaves runs going and the new worker takes them back.
//  5. Says what it is doing in .studio-data/worker-status.json (what every Clyp progress bar reads, job-status.js).
//  Logs: .studio-data/worker.log and .studio-data/worker-runs/<run>.jsonl (Claude's stream).
//
// Env: CLYP_WORKER_URL (default http://127.0.0.1:4191), CLYP_WORKER_MODEL (default opus), CLYP_WORKER_MAX (default 3),
//      CLYP_WORKER_TIMEOUT_MIN (first look, default 90), CLYP_WORKER_HARD_MIN (default 480), CLYP_WORKER_QUIET_MIN (10),
//      CLYP_WORKER_RESUMES (2), CLYP_WORKER_NICE (0), CLYP_WORKER_LOAD_MAX, CLAUDE_BIN.
import { spawn, execFileSync } from "node:child_process";
import fs from "node:fs";
import dns from "node:dns";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ED = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");   // ~/Clyp
const STUDIO = path.join(ED, ".studio-data");
const SKILL = path.join(ED, ".claude", "skills", "edit-studio");
const S = path.join(SKILL, "scripts");
const ENVSH = path.join(ED, "studio-env.sh");
const LOG = path.join(STUDIO, "worker.log");
const RUNS = path.join(STUDIO, "worker-runs");
const PIDF = path.join(STUDIO, "worker.pid");
const STATUSF = path.join(STUDIO, "worker-status.json");
const API = process.env.CLYP_WORKER_URL || "http://127.0.0.1:4191";
// the model each run uses: the one picked in Settings (aura-ui/.data/account.json prefs.model), read when a run starts, so a change
// applies from the next press with no restart. CLYP_WORKER_MODEL still wins when it is set
// The AI that edits, its model and effort, from Settings > AI and model (the owner 2026-12-13: "they can set model ... if they want
// better quality they gonna swtih to better"; "just do aniti gravity for now ... im using that free usage to edit free").
// Read at the start of every run, so a change applies from the next step with no restart. Env vars still win.
const MODELS = new Set(["opus", "fable", "sonnet", "haiku"]), EFFORTS = new Set(["low", "medium", "high", "xhigh", "max"]);
const prefsNow = () => { try { return JSON.parse(fs.readFileSync(path.join(ED, "aura-ui", ".data", "account.json"), "utf8")).prefs || {}; } catch { return {}; } };
const aiNow = () => {
  const p = prefsNow(), ai = process.env.CLYP_WORKER_AI === "antigravity" ? "antigravity" : "claude";   // Claude only (the owner 2026-12-13: "just put claude connect then"); an old ai pick in the prefs is ignored
  const model = ai === "antigravity" ? (process.env.CLYP_WORKER_MODEL || (/^[\w.-]+$/.test(p.agModel || "") ? p.agModel : "gemini-4-hydrogen-high"))
    : (process.env.CLYP_WORKER_MODEL || (MODELS.has(p.model) ? p.model : "opus"));
  return { ai, model, effort: EFFORTS.has(p.effort) ? p.effort : null };
};
const modelNow = () => aiNow().model;
// Antigravity's own command (installed by the Antigravity app at ~/.gemini/bin/agy)
function findAgy() {
  if (process.env.AGY_BIN) return process.env.AGY_BIN;
  for (const d of [path.join(os.userInfo().homedir, ".gemini", "bin"), ...String(process.env.PATH || "").split(path.delimiter), "/opt/homebrew/bin", "/usr/local/bin"]) {
    const f = path.join(d || ".", "agy"); try { fs.accessSync(f, fs.constants.X_OK); return f; } catch {}
  }
  return "agy";
}
// which AI a run file came from: Antigravity's stream starts with {"event":"init"...}, Claude's with {"type":"system"...}
function aiOfRun(run) {
  try { const fd = fs.openSync(path.join(RUNS, run + ".jsonl"), "r"), b = Buffer.alloc(4096), n = fs.readSync(fd, b, 0, b.length, 0); fs.closeSync(fd);
    return /"event":"init"/.test(b.toString("utf8", 0, n)) ? "antigravity" : "claude"; } catch { return null; }
}
const MAX = Math.max(1, +process.env.CLYP_WORKER_MAX || 3);
// the Mac's load brake (2026-11-21: two montage builds + a render + 6 Claude runs pushed the load average to 321-435, swap
// full, Clip Finder 90-180 s to answer): a new build run waits in the queue while the 1-minute load is above LOAD_MAX, and
// every run (and so every ffmpeg/node/python it starts) runs at a lower priority than the UI servers. ffmpeg itself is also
// capped machine-wide by bin/throttle/ffmpeg (studio-env.sh puts it first on PATH).
const CORES = Math.max(1, os.cpus().length);
const LOAD_MAX = +process.env.CLYP_WORKER_LOAD_MAX || CORES * 2;          // build runs wait above this
const INTAKE_LOAD_MAX = LOAD_MAX * 2;                                  // a new clip's quick first look waits only above this
// full speed by default (the owner 2026-12-04: "Yes, full speed"; at nice 10 a Keyframes render crawled while the Mac was busy).
// CLYP_WORKER_NICE=10 brings back the low priority.
const NICE = String(process.env.CLYP_WORKER_NICE ?? "0");
// RUN_TIMEOUT is when a run is first looked at, not a cut-off (the owner 2026-12-07: "make sure it finish the same time as we do in
// claude"): a full Full Visual build runs past 90 min, and the old hard stop killed its 12 builder agents mid-scene, so the
// resume drew every scene again. Now a run still at work (its log written in the last QUIET_MIN minutes, or a command running
// under it) gets another 15 minutes, again and again, up to HARD_TIMEOUT. A run that really stalls is still caught by the
// watchdog below (QUIET_MIN quiet with nothing running: stop and resume).
const RUN_TIMEOUT = (+process.env.CLYP_WORKER_TIMEOUT_MIN || 90) * 60_000;
const HARD_TIMEOUT = (+process.env.CLYP_WORKER_HARD_MIN || 480) * 60_000;
// the watchdog (the owner 2026-12-03: a keyframes run sat 45 min doing nothing after its builder agents were killed, then the
// timeout re-ran the whole press from scratch): a run that writes nothing for QUIET_MIN minutes while no command runs under
// it is stopped and RESUMED (claude --resume <session>), never started over. At most MAX_RESUME resumes per press.
const QUIET_MIN = +process.env.CLYP_WORKER_QUIET_MIN || 10;
const MAX_RESUME = +(process.env.CLYP_WORKER_RESUMES ?? 2);
const STAGES = ["style", "cut", "look", "visuals", "faces"];   // before the preview, in the app's order. No "hook": the look's Next carries it (2026-12-13)
const CF_PORTS = /:(418[5-9])\b/;                                       // Clip Finder's servers: never ours

// ---------- state
const W = {
  on: false, startedAt: null, waiter: null, timer: null,
  syncing: false,          // always false here (Clip Finder's copy syncs from Clyp; Clyp is the source)
  queue: new Map(),        // project -> [press, ...] not yet given to Claude
  running: new Map(),      // project -> {run, presses, since, child}
  auto: new Map(),         // project -> {phase, lastPress, retries: {stage: n}, rerun: n, done, note}
  failed: new Map(),       // project -> {at, why, message}: its last press stopped for good (cleared by its next press)
  waiting: new Map(),      // project -> {why, since}: a run held outside the queue (no internet: resumes when it's back)
  recent: [],              // last 50 log lines
};

// ---------- 5. worker-status.json: what every Clyp progress bar reads (job-status.js)
let statusT = null;
function statusSoon() { if (!statusT) statusT = setTimeout(() => { statusT = null; writeStatus(); }, 200); }
function runActivity(j) { try { return Math.round(fs.statSync(path.join(RUNS, j.run + ".jsonl")).mtimeMs); } catch { return j.since; } }
function writeStatus() {
  try {
    const load = os.loadavg()[0], ms = s => Date.parse(s) || null;
    const why = id => W.syncing ? "sync" : W.running.has(id) ? "same" : W.running.size >= MAX ? "slots"
      : (W.auto.has(id) && !W.auto.get(id).done && load > LOAD_MAX) ? "load" : "starting";
    const o = {
      at: Date.now(), pid: process.pid, on: W.on, load: +load.toFixed(1), max: MAX, syncing: W.syncing,
      running: [...W.running].map(([id, j]) => ({ id, since: j.since, lastActivityAt: runActivity(j), busy: !!j.busy,
        presses: j.presses.map(p => `${p.stage}/${p.action}`), resumes: j.resumes || 0, why: j.why || null })),
      queued: Object.fromEntries([...W.queue].filter(([, v]) => v.length).map(([id, v]) => [id, { presses: v.map(p => `${p.stage}/${p.action}`), since: ms(v[0].at), why: why(id) }])),
      waiting: Object.fromEntries(W.waiting),
      paused: (() => { const P = pausedMap(), H = heldRead(); return Object.fromEntries(Object.keys(P).map(id => [id, { since: (P[id] && P[id].at) || null, held: !!H[id], stopping: W.running.has(id) }])); })(),
      failed: Object.fromEntries([...W.failed].filter(([, f]) => Date.now() - f.at < 24 * 3600_000)),
    };
    const t = `${STATUSF}.${process.pid}.tmp`; fs.writeFileSync(t, JSON.stringify(o)); fs.renameSync(t, STATUSF);
  } catch {}
}
// a restart keeps the failures the last worker saw (younger than a day), so a stopped video still says so
function loadFailed() {
  const o = readJSON(STATUSF, null);
  for (const [id, f] of Object.entries((o && o.failed) || {})) if (f && Date.now() - f.at < 24 * 3600_000) W.failed.set(id, f);
}
function fail(id, why, message) { W.failed.set(id, { at: Date.now(), why, message: String(message || "").slice(0, 300) }); statusSoon(); }

function log(msg, extra) {
  const line = `${new Date().toISOString()} ${msg}${extra ? " " + JSON.stringify(extra) : ""}`;
  W.recent.push(line); if (W.recent.length > 50) W.recent.shift();
  try { fs.mkdirSync(STUDIO, { recursive: true }); fs.appendFileSync(LOG, line + "\n"); } catch {}
}
const readJSON = (f, d) => { try { return JSON.parse(fs.readFileSync(f, "utf8")); } catch { return d; } };
const alive = pid => { try { process.kill(pid, 0); return true; } catch (e) { return e.code === "EPERM"; } };
const sleep = ms => new Promise(r => setTimeout(r, ms));

// the engine's own environment (studio-env.sh): private HOME, STUDIO_HOME, REVIEW_HOME... Used for the engine's scripts only.
let ENGINE_ENV = null;
function engineEnv() {
  if (ENGINE_ENV) return ENGINE_ENV;
  const out = execFileSync("bash", ["-c", 'source "$1" >/dev/null 2>&1; env -0', "x", ENVSH], { env: process.env, encoding: "utf8" });
  ENGINE_ENV = Object.fromEntries(out.split("\0").filter(Boolean).map(l => [l.slice(0, l.indexOf("=")), l.slice(l.indexOf("=") + 1)]));
  return ENGINE_ENV;
}
const PY = () => { const v = path.join(STUDIO, ".venv", "bin", "python3"); return fs.existsSync(v) ? v : "python3"; };

function findClaude() {
  if (process.env.CLAUDE_BIN) return process.env.CLAUDE_BIN;
  for (const d of [...String(process.env.PATH || "").split(path.delimiter), path.join(os.homedir(), ".local", "bin"), "/opt/homebrew/bin", "/usr/local/bin"]) {
    const f = path.join(d || ".", "claude"); try { fs.accessSync(f, fs.constants.X_OK); return f; } catch {}
  }
  return "claude";
}

async function api(p, opts = {}) {
  if (CF_PORTS.test(API)) throw new Error(`refusing to call Clip Finder's server ${API}`);
  const r = await fetch(API + p, { ...opts, headers: { "content-type": "application/json", ...(opts.headers || {}) }, signal: AbortSignal.timeout(opts.timeout || 15000) });
  const t = await r.text(); let j = null; try { j = JSON.parse(t); } catch {}
  if (!r.ok) throw new Error((j && j.error) || t.slice(0, 200) || `HTTP ${r.status}`);
  return j ?? t;
}

// A worker stopped with kill -9 (a restart that keeps builds going) leaves its wait_for.py behind for up to an hour. That
// orphan takes the next press and prints it to nobody, so the press is lost (the owner 2026-12-07: a change note on the Final page
// "didn't work"). Before listening, stop any wait_for.py of this editor whose worker is gone (its parent is launchd).
function clearStaleListeners() {
  const me = path.join(S, "wait_for.py");
  let rows = ""; try { rows = execFileSync(process.platform === "win32" ? "ps" : "/bin/ps", ["-axo", "pid=,ppid=,command="], { encoding: "utf8" }); } catch { return; }
  for (const r of rows.split("\n")) {
    const m = r.trim().match(/^(\d+)\s+(\d+)\s+(.*)$/);
    if (m && m[2] === "1" && m[3].includes(me)) { try { process.kill(+m[1]); log("stopped a leftover press listener", { pid: +m[1] }); } catch {} }
  }
}

// ---------- 1. claiming presses: wait_for.py, again and again
function waitLoop() {
  if (!W.on) return;
  const env = engineEnv();
  const child = spawn(PY(), [path.join(S, "wait_for.py"), "--timeout", "1"], { cwd: ED, env, stdio: ["ignore", "pipe", "pipe"] });
  W.waiter = child; let out = "", err = "";
  child.stdout.on("data", d => out += d); child.stderr.on("data", d => err += d);
  child.on("close", code => {
    W.waiter = null;
    if (code === 0) {
      const presses = [];
      for (const l of out.split("\n")) {        // the presses come first, one JSON object per line, then each project's brief
        if (!l.startsWith("{")) { if (presses.length && l.trim() === "") break; continue; }
        try { const h = JSON.parse(l); if (h && typeof h.project === "string") presses.push(h); } catch {}
      }
      for (const h of presses) take(h);
      pump();
    } else if (code !== 3 && W.on) log("wait_for.py stopped", { code, err: err.slice(-300) });
    if (W.on) setTimeout(waitLoop, code === 0 || code === 3 ? 50 : 5000);
  });
}

// a press older than STALE_H hours is left for the creator (the first start found presses from weeks ago that no chat ever
// took: running them now would start old, forgotten videos)
const STALE_H = +process.env.CLYP_WORKER_STALE_H || 12;
// ---------- pause (the owner 2026-12-15: "put pause icon. update the entire clyp so like when i want something to run it first and
// pause some edit. i can click and the ai pause"). STUDIO/paused.json {id: {at}} belongs to the app (job-status.js writes it from
// the pause button). A paused video's run is stopped (Claude and every command under it) and its presses wait; where it was is
// kept in worker-held.json, and once the video leaves paused.json the same Claude session carries on (claude --resume), so
// nothing done is redone. A pause never counts as one of the run's resumes.
const PAUSEF = path.join(STUDIO, "paused.json"), HELDF = path.join(STUDIO, "worker-held.json");
const pausedMap = () => { const o = readJSON(PAUSEF, {}); return o && typeof o === "object" ? o : {}; };
const heldRead = () => { const o = readJSON(HELDF, {}); return o && typeof o === "object" ? o : {}; };
const heldWrite = o => { try { const t = `${HELDF}.${process.pid}.tmp`; fs.writeFileSync(t, JSON.stringify(o)); fs.renameSync(t, HELDF); } catch {} };
function treeOf(pid) {
  const out = [], walk = p => { let kids = []; try { kids = execFileSync("pgrep", ["-P", String(p)], { encoding: "utf8" }).trim().split("\n").filter(Boolean).map(Number); } catch {} for (const k of kids) { walk(k); out.push(k); } };
  walk(pid); return out;
}
function checkPauses() {
  if (!W.on) return;
  const P = pausedMap();
  for (const [id, j] of W.running) if (P[id] && j.why !== "paused" && j.child) {
    j.why = "paused"; log("paused, stopping the run", { id, run: j.run });
    for (const k of treeOf(j.child.pid)) { try { process.kill(k, "SIGTERM"); } catch {} }
    try { j.child.kill("SIGTERM"); } catch {}
  }
  const H = heldRead(); let changed = false;
  for (const [id, h] of Object.entries(H)) {
    if (P[id] || W.running.has(id)) continue;
    delete H[id]; changed = true; log("resumed", { id, session: h.session || null });
    if (h.session) runClaude(id, h.presses || [], h.attempt || 0, { session: h.session, why: "paused", n: h.resumes || 0, from: h.run })
      .catch(e => { log("run error", { id, error: String(e.message || e) }); W.running.delete(id); fail(id, "error", String(e.message || e)); });
    else if ((h.presses || []).length) { if (!W.queue.has(id)) W.queue.set(id, []); W.queue.get(id).unshift(...h.presses); }
  }
  if (changed) heldWrite(H);
  statusSoon(); if (changed) pump();
}

function take(h) {
  const id = h.project;
  const at = Date.parse(h.at || "");
  if (at && Date.now() - at > STALE_H * 3600_000) { log("old press left alone", { id, stage: h.stage, action: h.action, at: h.at }); return; }
  if (h.action === "removed" || (h.action === "gate" && h.choice === "remove")) { W.queue.delete(id); W.auto.delete(id); log("project removed", { id }); return; }
  if (!W.queue.has(id)) W.queue.set(id, []);
  W.queue.get(id).push(h);
  W.failed.delete(id);
  log("press", { id, stage: h.stage, action: h.action, ...(h.retry ? { retry: true } : {}) });
  // the bar's retry button on a stalled run: stop that run now (its afterRun sees this press waiting and doesn't resume it)
  const j = W.running.get(id);
  if (h.retry && j && !j.why) { j.why = "retry"; log("retry pressed, stopping the stalled run", { id, run: j.run }); try { j.child.kill("SIGTERM"); } catch {} }
  statusSoon();
  if (h.stage === "style" && h.action === "next") retireVisuals(id, h.at);
}

// A new style never shows the old style's pictures (the owner 2026-11-19: after switching a philosophy edit to Ear to Ear
// Captions, Visuals still offered the philosophy clip bank's night drives and riders). On a Style press, visuals.json
// built under another style is set aside (kept as visuals.<style>-<time>.json, never deleted), the old slot picks leave
// choices.json with it, and Visuals waits until the new style plans its own.
function retireVisuals(id, at) {
  try {
    const P = path.join(STUDIO, "projects", id), V = path.join(P, "visuals.json"), M = path.join(P, ".worker-visuals-style"), CJ = path.join(P, "choices.json");
    const rj = (f, d) => { try { return JSON.parse(fs.readFileSync(f, "utf8")); } catch { return d; } };
    const C = rj(CJ, {}), now = C.style || "";
    const built = fs.existsSync(M) ? fs.readFileSync(M, "utf8").trim() : null;
    fs.writeFileSync(M, now);                                    // the style the next visuals are planned for
    if (!fs.existsSync(V)) return;
    const stale = built !== null ? built !== now : fs.statSync(V).mtimeMs < (Date.parse(at) || Date.now());
    if (!stale) return;
    const tag = `${(built || "earlier").replace(/[^\w-]/g, "")}-${new Date().toISOString().replace(/[:.]/g, "-")}`;
    const old = rj(V, {}); old.retired = { by: now, at: new Date().toISOString(), picks: C.visuals || null, notes: C.visualNotes || null };
    fs.writeFileSync(path.join(P, `visuals.${tag}.json`), JSON.stringify(old, null, 1));
    fs.rmSync(V);
    delete C.visuals; delete C.visualNotes; fs.writeFileSync(CJ, JSON.stringify(C, null, 1));
    const st = rj(path.join(P, "state.json"), {});
    if (st.stages && st.stages.visuals !== "working") setStage(id, "visuals", "working", st.message || "Picking visuals for the new style…");
    (W.replan ||= new Set()).add(id);                            // the run for this press plans the new style's visuals
    log("old visuals set aside", { id, from: built || "earlier style", to: now, kept: `visuals.${tag}.json` });
  } catch (e) { log("couldn't set old visuals aside", { id, error: String(e.message).slice(0, 200) }); }
}

// ---------- 2. one Claude run per project's presses, MAX at a time
function pump() {
  if (W.syncing) return;                  // a sync is changing the copy: start no run until it's done
  const PZ = pausedMap(), HZ = heldRead();
  for (const [id, presses] of W.queue) {
    if (!presses.length || W.running.has(id)) continue;
    if (PZ[id] || HZ[id]) continue;                                // paused: its presses wait for resume
    if (W.waiting.get(id)?.why === "voice-limit") continue;     // carries on by itself after the reset (afterRun)
    // a newly approved clip's first look ("videos/added": transcribe, suggest templates) gets one slot of its own, so it never
    // waits behind long preview builds before the owner can pick its template (the owner 2026-11-21: "after i approve it has to go to edit
    // tab ... cuz i gotta chose the template myself first"; it had waited 19 min behind 3 builds)
    const intake = presses.every(p => p.stage === "videos");
    if (W.running.size >= MAX && !(intake && [...W.running.values()].filter(j => j.intake).length < 1)) continue;
    const load = os.loadavg()[0];
    // what the creator pressed in the app never waits on the Mac's load: other apps (Magnify, crawlers) must not hold a Clyp
    // job (the owner 2026-12-04: "this Clyp is standalone software ... it should not interrupt because we are using this software").
    // Only hands-off batch runs (choices preset, nobody watching) still wait for a quieter Mac.
    const yours = !(W.auto.has(id) && !W.auto.get(id).done) || readJSON(path.join(STUDIO, "projects", id, "choices.json"), {}).from === "clyp-ai";   // an AI template the creator started runs hands-off but is still theirs
    if (!yours && load > (intake ? INTAKE_LOAD_MAX : LOAD_MAX)) {   // held, not dropped: the next tick tries again
      if (!W.loadHeld) { W.loadHeld = true; log("load high, new runs wait", { load: +load.toFixed(1), max: LOAD_MAX, waiting: [...W.queue.values()].filter(p => p.length).length }); }
      continue;
    }
    if (W.loadHeld) { W.loadHeld = false; log("load ok, runs start again", { load: +load.toFixed(1) }); }
    W.queue.set(id, []);
    runClaude(id, presses).catch(e => { log("run error", { id, error: String(e.message || e) }); W.running.delete(id); fail(id, "error", String(e.message || e)); });
  }
}

async function brief(id) {
  try { return String(await api(`/api/projects/${id}/brief`, { timeout: 60000 })); }
  catch (e) { return `(brief unavailable: ${e.message})`; }
}

// the stage files a press needs (the owner 2026-12-13: a friend's Claude plan ran out before his first edit finished): the run reads
// the short SKILL.md and only these, never the whole skill and protocol (that was ~60k tokens on every turn of every press)
function stageFiles(presses) {
  const f = new Set();
  for (const p of presses) {
    const st = p.stage, a = p.action || "next";
    if (st === "videos") f.add("prepare");
    else if (st === "preview" && a !== "retry") f.add("preview");
    else if (st === "more") f.add("more");
    else if (["keyframes", "montage", "answer"].includes(st) || a === "answer") f.add("templates");
    else if (p.build || st === "faces" || st === "all" || (st === "preview" && a === "retry")) { f.add("build"); f.add("rules"); }
    else { f.add("plan"); if (["cut", "look", "hook", "visuals", "style"].includes(st)) { f.add("pictures"); f.add("rules"); } }
  }
  return [...f].map(x => `stages/${x}.md`);
}
// the ports this copy of Clyp runs on (a test copy or another edition uses others): the Studio's from CLYP_WORKER_URL
const PORTS = (() => { let st = 4191; try { st = +new URL(API).port || 4191; } catch {} return { studio: st, ui: +process.env.CLYP_UI_PORT || st + 1, review: +process.env.CLYP_REVIEW_PORT || st - 1 }; })();
// the tools a run gets: everything the skill uses (agents and workflows for template builders), nothing else; each unused tool's
// description cost ~12k tokens on every turn (measured 2026-12-13: 50.3k -> 37.9k before the prompt)
const TOOLS = "Bash,Read,Write,Edit,Glob,Grep,WebFetch,WebSearch,Task,TaskStop,Workflow,ScheduleWakeup,Monitor,SendMessage";

function prompt(id, presses, br, hands) {
  const ch = readJSON(path.join(STUDIO, "projects", id, "choices.json"), {});
  const hook = (ch.look && ch.look.hookText) || (ch.hook && (ch.hook.text || ch.hook)) || "";
  return [
    `You are the Claude side of Clyp's Clyp, the editing engine in ${ED}.`,
    `Your skill is ${SKILL}/SKILL.md: read it first (it is short), then ONLY ${stageFiles(presses).join(", ")} in that folder for`,
    `this press, and only the references/protocol/ files those name. Never read the other stage files or every protocol file:`,
    `each file read stays in every later turn of this run. Style and helper skills are folders under .claude/skills: read a`,
    `skill's SKILL.md by its path (there is no Skill tool here), and its references only where it points. Everywhere it says`,
    `~/.claude/skills it means ${ED}/.home/.claude/skills (the same files as ${ED}/.claude/skills). Every Bash command you run`,
    `already has HOME=${ED}/.home and STUDIO_HOME=${STUDIO} (studio-env.sh is sourced before each command). If a command shows`,
    `a different HOME, start it with: source "${ENVSH}";`,
    `Clyp's servers: Studio http://localhost:${PORTS.studio}, UI ${PORTS.ui}, Edit Review ${PORTS.review} (where the skill says 4191, 4192 or 4190,`,
    `use these). NEVER call ports 4185-4189 and never touch`,
    `~/Clip Finder (its projects, renders or servers) or ~/CLYP 1.0: Clyp and Clip Finder videos never mix.`,
    `Do the work exactly as the skill says, to the same standard as when the creator watches you in a chat: every check, every`,
    `gate, every review step the skill names. Running headless or as one video of a batch never means fewer steps or lower quality.`,
    `INSPO: yt-dlp may download a reference video the creator gave as inspo (a link in anim/inspo.txt, the brief or a note) into`,
    `that project's anim/inspo/ folder, to study only (watch and listen). Rebuild that feel with the creator's own library`,
    `(library/sfx, library/music); never put the inspo's own audio, music or footage in the film: it isn't licensed.`,
    `WEB READING: WebFetch and WebSearch may read public pages a job needs (the product site or repo a Product Demo starts from,`,
    `docs, facts to check). Reading only: never sign in, submit a form, post anything or open a browser.`,
    `LASTING RULES: when the creator's notes teach a lasting rule about how a template or Clyp edits, write it where SKILL.md`,
    `says (the skill, its references/feedback.md, a catalog, the shared rules) under ${ED}/.claude/skills. One-off fixes for`,
    `this video stay in the project.`,
    ``,
    `Do exactly these press(es) from the app's handoff queue for project ${id}, following each one's row in its stage file, then stop:`,
    ...presses.map(p => JSON.stringify(p)),
    ``,
    `The project's brief right now:`,
    br.slice(0, 20000),
    ``,
    `How this run works (you run headless, started by a worker, not in a chat):`,
    `- Nobody reads this chat. Never ask a question, never open a browser or the Studio page, never start wait_for.py:`,
    `  the worker delivers the next press after you finish.`,
    `- Do not leave anything running when you finish. Where SKILL.md says to run something in the background (studio_prep.py`,
    `  --rest, studio_media.py, a render), run it in the foreground instead and wait for it, then carry on.`,
    `- Finish every press with the studio_state.py "set" that hands the turn back, exactly as SKILL.md says. If something`,
    `  breaks and you can't fix it, set that stage failed with a plain --message and --fix.`,
    ...RUN_RULES(),
    ...(presses.some(p => p.retry) ? [
      `- THIS IS A RETRY: the creator pressed retry because this press stalled or stopped before it finished. First check on`,
      `  disk what is already finished and never redo it; carry on from there and finish the press.`,
    ] : []),
    ...(W.replan?.has(id) ? [
      `- THE STYLE CHANGED: the worker set the old style's visuals.json aside (kept as visuals.<old style>-<time>.json) and`,
      `  Visuals is working. After the Style press, plan THIS style's own visuals.json now (the cut is already done), as its`,
      `  skill says, with every picture through edit-studio stages/pictures.md: the meaning brief first, and every option on a slot`,
      `  (pick and alternatives) must show what its line SAYS (the sound-off test), never only its mood. Then set visuals`,
      `  ready. If this style uses no pictures at all, set visuals done.`,
    ] : []),
    ...(hands ? [
      `- HANDS-OFF: this video's choices were pre-set (one video of a batch the creator set up with "Use for every video in this`,
      `  batch", or an AI template) and nobody will click through the stages before the preview. The worker presses Next`,
      `  for each stage you mark ready. Treat choices.json as final: the style is "${ch.style || "(Claude's pick)"}"` +
        (hook ? `, the text hook is ${JSON.stringify(String(hook).slice(0, 300))} (write it as the first hookOptions entry and hookText;`
          + ` for a style with no text hook use it to pick the opening line)` : "") + ".",
      `  look.note is the creative brief: follow it. Never set a stage to "chat"; if the style isn't filled in yet, fill it from`,
      `  the creator profile (§1b) with no questions. Keep the work moving: mark each stage ready as soon as its work is done.`,
    ] : []),
  ].join("\n");
}

// rules every run (and every resumed run) gets, so a stalled builder never costs a 30-minute wait or a full re-run
function RUN_RULES() {
  return [
    `- Background agents (Agent with run_in_background, workflow builders): stay in this run until every one has finished, and`,
    `  check on them at least every 5 minutes (any wait or ScheduleWakeup is 300 s or less, never 30 minutes). A notification`,
    `  that an agent "stopped", was "killed" or failed means it is gone: relaunch it at once, one time, telling it which of`,
    `  its files are already written so it only does what's missing. If it fails again, do its part yourself.`,
    `- Before you Write over a file that already exists (a scaffold stub, a file from an earlier run), Read it first: Write`,
    `  refuses a file you haven't read, and the retry wastes a turn. Put this same line in every agent's brief you start.`,
    `- The worker stops a run that writes nothing for ${QUIET_MIN} minutes while no command is running under it, and resumes it.`,
  ];
}

function resumePrompt(why, presses) {
  const what = why === "quiet" ? `stopped this run: it had written nothing for ${QUIET_MIN} minutes and no command was running under it`
    : why === "timeout" ? `stopped this run after it went quiet past its ${RUN_TIMEOUT / 60000}-minute limit`
    : why === "restart" ? `was restarted while this run was going, so the run was stopped`
    : why === "paused" ? `was paused by the creator (the pause button), and the creator has now pressed resume`
    : why === "voice-limit" ? `waited for the Gemini voice's daily limit (it has reset, or a new paid key was added and the voice moves to it by itself), so carry on the voice with the same model and voice`
    : `saw this run end with the press not finished`;
  return [
    `The Clyp edit worker ${what}. Any background agents you started are gone now.`,
    `Carry on the same press(es) from where you are: ${presses.map(p => `${p.stage}/${p.action}`).join(", ")}.`,
    `First check on disk what is already finished and never redo it. Relaunch only what's missing, then finish the press and`,
    `hand the turn back with studio_state.py exactly as SKILL.md says. Same rules as before: headless, no questions, nothing`,
    `left running when you finish.`,
    ...RUN_RULES(),
  ].join("\n");
}

// the session id Claude prints on every stream-json line (the first line is the init event)
function sessionOf(file) {
  try {
    const fd = fs.openSync(file, "r"), b = Buffer.alloc(65536), n = fs.readSync(fd, b, 0, b.length, 0); fs.closeSync(fd);
    const m = /"(?:session_id|conversation_id)":"([0-9a-f-]{36})"/.exec(b.toString("utf8", 0, n)); return m ? m[1] : null;   // Claude | Antigravity
  } catch { return null; }
}
// did the run end with Claude's own result line (a clean end), or was it cut off?
function endedClean(file) {
  try {
    const sz = fs.statSync(file).size, fd = fs.openSync(file, "r"), len = Math.min(sz, 65536), b = Buffer.alloc(len);
    fs.readSync(fd, b, 0, len, sz - len); fs.closeSync(fd); return /"type":"result"|"event":"result"/.test(b.toString("utf8"));
  } catch { return false; }
}
// is any command (a render, a python script) running under Claude right now?
function hasKids(pid) { try { execFileSync("pgrep", ["-P", String(pid)], { stdio: "ignore" }); return true; } catch { return false; } }
// the press still owes work: a stage "working", or a keyframes-style project whose turn is still Claude's
const isKfRun = presses => !!presses?.length && presses.every(p => p.stage === "keyframes");
// the Gemini voice's day of requests ran out (the owner 2026-12-07: "make sure those error dont happen"): the run can't voice until
// the reset, midnight Pacific; every retry before then only says the limit again
const voiceLimit = r => /daily limit|per ?day|quota|RESOURCE_EXHAUSTED|requests a day/i.test(String(r || "")) && /voice|tts|gemini/i.test(String(r || ""));
function nextPacificMidnight(now = Date.now()) {
  const [h, m, s] = new Intl.DateTimeFormat("en-US", { timeZone: "America/Los_Angeles", hourCycle: "h23", hour: "2-digit", minute: "2-digit", second: "2-digit" }).format(now).split(":").map(Number);
  return now + ((24 - h) * 3600 - m * 60 - s) * 1000;
}

// The voice's daily-limit wait (the owner 2026-12-07). Kept in voice-waits.json so a worker restart carries it on, and it ends
// early when a new paid Gemini key is saved (~/.config/ai-video/gemini.key.N newer than the wait): each paid project has its
// own 100 a day, and the voice moves to the next key by itself (voice_build.gemini_key_for).
const VOICE_WAITS = path.join(STUDIO, "voice-waits.json");
const writeWaits = (o) => { try { fs.writeFileSync(VOICE_WAITS + ".tmp", JSON.stringify(o, null, 1)); fs.renameSync(VOICE_WAITS + ".tmp", VOICE_WAITS); } catch {} };
function newVoiceKeySince(t) {
  const dir = path.join(os.userInfo().homedir, ".config", "ai-video");
  try { return fs.readdirSync(dir).some(f => /^gemini\.key\.\d+$/.test(f) && fs.statSync(path.join(dir, f)).mtimeMs > t); } catch { return false; }
}
async function voiceWait(id, w) {
  writeWaits({ ...readJSON(VOICE_WAITS, {}), [id]: w });
  W.waiting.set(id, { why: "voice-limit", since: w.since, until: w.until }); statusSoon();
  while (W.on && Date.now() < w.until && !newVoiceKeySince(w.since)) await sleep(60_000);
  W.waiting.delete(id); statusSoon();
  if (!W.on) return;                                   // the worker is stopping: the next one carries the wait on
  const left = readJSON(VOICE_WAITS, {}); delete left[id]; writeWaits(left);
  if (W.running.has(id)) return;
  if (Date.now() < w.until) log("a new paid voice key was saved, carrying on before the reset", { id });
  const held = (W.queue.get(id) || []).filter(p => p.stage !== "keyframes"); W.queue.set(id, held);
  return runClaude(id, w.presses, w.attempt, { session: w.session, why: "voice-limit", n: w.resumes, from: w.run, limitWaits: (w.limitWaits || 0) + 1 });
}
function resumeVoiceWaits() {
  for (const [id, w] of Object.entries(readJSON(VOICE_WAITS, {}))) {
    if (W.running.has(id) || W.waiting.has(id) || !w?.session || !w.presses?.length) continue;
    log("carrying on a voice-limit wait the last worker held", { id, until: new Date(w.until).toISOString() });
    voiceWait(id, w).catch(e => log("run error", { id, error: String(e.message || e) }));
  }
}
const offlineResult = r => /can't reach the api|request blocked|HTTP 403|ENOTFOUND|EAI_AGAIN|ECONNREFUSED|ECONNRESET|ETIMEDOUT|network/i.test(String(r || ""));
// true when the API itself answers this network: any reply but 403 (403 = the network is refused, e.g. a VPN still
// connecting after a restart, the owner 2026-12-04 11:25; DNS alone said fine then)
async function apiAnswers() {
  try { await dns.promises.lookup("api.anthropic.com"); } catch { return false; }
  try { const r = await fetch("https://api.anthropic.com/v1/messages", { signal: AbortSignal.timeout(15_000) }); return r.status !== 403; } catch { return false; }
}
// resolves once the API answers again (checked every minute, gives up after 12 h)
async function waitOnline() {
  for (let i = 0; i < 720 && W.on; i++) { if (await apiAnswers()) return true; await new Promise(r => setTimeout(r, 60_000)); }
  return false;
}
function unfinished(st) { return Object.values((st && st.stages) || {}).includes("working") || (st && st.turn === "claude"); }

// Clyp: hands-off only for what was set up for it: auto (an AI template the creator started) or one video of a batch after
// "Use for every video in this batch" (fromBatch + style + export). A video the creator is clicking through stays theirs.
function handsOff(ch) { return !!(ch && (ch.auto === true || (ch.fromBatch && ch.style && Array.isArray(ch.export) && ch.export.length))); }
// old videos are never walked again: only choices changed in the last 3 days (Clyp has weeks-old half-finished tests)
const recent = id => { try { return Date.now() - fs.statSync(path.join(STUDIO, "projects", id, "choices.json")).mtimeMs < 3 * 86400_000; } catch { return false; } };

async function runClaude(id, presses, attempt = 0, resume = null) {
  const run = `${new Date().toISOString().replace(/[:.]/g, "-")}-${id}`;
  const ch = readJSON(path.join(STUDIO, "projects", id, "choices.json"), {});
  const hands = handsOff(ch);
  const br = resume ? "" : await brief(id);
  fs.mkdirSync(RUNS, { recursive: true });
  // CLAUDE_ENV_FILE: sourced before every Bash command Claude runs, so the engine's scripts see the private HOME while
  // Claude Code itself keeps the owner's real HOME (his login). A file of our own, so nothing else writes into studio-env.sh.
  const envFile = path.join(STUDIO, "claude-env.sh");
  fs.writeFileSync(envFile, `source "${ENVSH}"\n`);
  const env = { ...process.env, CLAUDE_ENV_FILE: envFile, STUDIO_HOME: STUDIO, CLYP_HOME: ED };
  delete env.ANTHROPIC_API_KEY;                                      // the owner's login, never an API key
  const text = resume ? resumePrompt(resume.why, presses) : prompt(id, presses, br, hands);
  if (!resume) W.replan?.delete(id);
  // a resume goes back to the AI the run started on (a session id only means something to its own tool)
  const pick = aiNow(), ai = (resume && resume.from && aiOfRun(resume.from)) || pick.ai;
  const model = ai === pick.ai ? pick.model : ai === "claude" ? "opus" : "gemini-4-hydrogen-high";
  let args, bin;
  if (ai === "antigravity") {
    // Antigravity runs shell commands through zsh: a ZDOTDIR of our own whose .zshenv sources studio-env.sh gives every
    // command the engine's private HOME (the job CLAUDE_ENV_FILE does for Claude) while agy keeps the real HOME and login.
    const zd = path.join(STUDIO, "agy-zsh"); fs.mkdirSync(zd, { recursive: true }); fs.writeFileSync(path.join(zd, ".zshenv"), `source "${ENVSH}"\n`);
    env.ZDOTDIR = zd;
    // the same tools the Claude run gets (shell, read, write, web reading), never a blanket skip of every check
    const perms = JSON.stringify({ permissions: { allow: ["command(*)", "read_file(*)", "write_file(*)", "read_url(*)"] } });
    args = ["-p", text, ...(resume ? ["--conversation", resume.session] : []), "--model", model, ...(pick.effort ? ["--effort", pick.effort] : []),
      "--output-format", "stream-json", "--mode", "accept-edits", "--settings", perms, "--print-timeout", "0s"];
    bin = findAgy();
  } else {
    args = ["-p", text, ...(resume ? ["--resume", resume.session] : []), "--model", model, ...(pick.effort ? ["--effort", pick.effort] : []), "--output-format", "stream-json", "--verbose",
      "--permission-mode", "acceptEdits", "--tools", TOOLS, "--allowedTools", "Bash", "Read", "Write", "Edit", "Glob", "Grep", "WebFetch", "WebSearch",   // web reading (the owner 2026-12-05)
      "--strict-mcp-config", "--setting-sources", "project,local"];
    bin = findClaude();
  }
  const out = fs.openSync(path.join(RUNS, run + ".jsonl"), "a");
  // under nice (nice execs claude, so child.pid is still Claude's own and the timeout's kill reaches it)
  const nice = NICE !== "0" && fs.existsSync("/usr/bin/nice");
  const child = nice ? spawn("/usr/bin/nice", ["-n", NICE, bin, ...args], { cwd: ED, env, stdio: ["ignore", out, out] })
                     : spawn(bin, args, { cwd: ED, env, stdio: ["ignore", out, out] });
  const resumes = resume ? resume.n : 0;
  const job = { run, presses, since: Date.now(), child, attempt, resumes, offline: (resume && resume.offline) || 0, limitWaits: (resume && resume.limitWaits) || 0, why: null, intake: presses.every(p => p.stage === "videos") };
  W.running.set(id, job); W.failed.delete(id); statusSoon();
  try { fs.writeFileSync(path.join(RUNS, run + ".meta.json"), JSON.stringify({ id, presses, attempt, resumes, from: resume ? resume.from || null : null, ai, model, effort: pick.effort })); } catch {}
  log("claude start", { id, run, ai, model, effort: pick.effort, presses: presses.map(p => `${p.stage}/${p.action}`), handsOff: hands, attempt, ...(resume ? { resume: resume.session, why: resume.why, n: resume.n } : {}) });
  let killer;
  const look = () => {
    let last = job.since; try { last = Math.max(last, fs.statSync(path.join(RUNS, run + ".jsonl")).mtimeMs); } catch {}
    const busy = (Date.now() - last) / 60000 < QUIET_MIN || hasKids(child.pid);
    if (busy && Date.now() - job.since < HARD_TIMEOUT) {
      // the owner 2026-12-07: past the first limit, look again every minute; log only every 15 minutes.
      const mins = Math.round((Date.now() - job.since) / 60000);
      if (!job.lastBusyLog || Date.now() - job.lastBusyLog >= 15 * 60_000) {
        job.lastBusyLog = Date.now();
        log("run still at work past its first limit, checking it every minute", { id, run, mins });
      }
      killer = setTimeout(look, 60_000); return;
    }
    job.why = "timeout"; log("claude timeout, stopping", { id, run, mins: Math.round((Date.now() - job.since) / 60000) }); try { child.kill("SIGTERM"); } catch {}
  };
  killer = setTimeout(look, RUN_TIMEOUT);
  const code = await new Promise(r => child.on("close", r));
  clearTimeout(killer); fs.closeSync(out);
  W.running.delete(id); statusSoon();
  let result = ""; try {
    const lines = fs.readFileSync(path.join(RUNS, run + ".jsonl"), "utf8").trim().split("\n");
    for (let i = lines.length - 1; i >= 0; i--) { try { const j = JSON.parse(lines[i]); if (j.type === "result") { result = String(j.result || j.subtype || "").slice(0, 400); break; }
      if (j.event === "result" && j.result) { result = String(j.result.error || j.result.response || j.result.status || "").slice(0, 400); break; } } catch {} }
  } catch {}
  job.result = result;
  log("claude done", { id, run, code, mins: +((Date.now() - job.since) / 60000).toFixed(1), result });
  await afterRun(id, job, code);
  pump();
}

// A run that ended with the press unfinished and nothing running: RESUME the same Claude session (it keeps everything it
// already did: plan, voice, finished scenes), at most MAX_RESUME times; only with no session, run the press once more.
// After that, mark it failed so Clyp shows it.
async function afterRun(id, job, code) {
  if (job.why === "paused") {                                      // the pause button: keep where it was, carry on at resume
    const H = heldRead(); H[id] = { run: job.run, session: sessionOf(path.join(RUNS, job.run + ".jsonl")), presses: job.presses, attempt: job.attempt || 0, resumes: job.resumes || 0, at: Date.now() };
    heldWrite(H); log("held while paused", { id, session: H[id].session }); statusSoon();
    if (!pausedMap()[id]) checkPauses();                           // resumed before the run had even stopped
    return;
  }
  let p; try { p = await api(`/api/projects/${id}`); } catch { p = { state: readJSON(path.join(STUDIO, "projects", id, "state.json"), {}) }; }
  const st = (p && p.state) || {}, stages = st.stages || {};
  const jobsRunning = Object.values(p.jobs || {}).some(j => j && j.status === "running");
  const stuck = Object.entries(stages).filter(([, v]) => v === "working").map(([k]) => k);
  // a Keyframes run never marks the Studio's stages (its steps live in the Keyframes folder): cut off = it still owes the press
  const kf = isKfRun(job.presses);
  // stopped by the voice's daily limit: wait for the reset and carry on the same session by itself, at most 3 days running.
  // Presses made meanwhile (a retry) wait with it, since a run before the reset can only say the limit again.
  if (kf && voiceLimit(job.result) && W.on && (job.limitWaits || 0) < 3) {
    const session = sessionOf(path.join(RUNS, job.run + ".jsonl"));
    if (session) {
      const until = nextPacificMidnight() + 10 * 60_000;
      log("voice hit its daily limit, carrying on after the reset", { id, until: new Date(until).toISOString() });
      return voiceWait(id, { run: job.run, session, presses: job.presses, attempt: job.attempt || 0, resumes: job.resumes || 0, limitWaits: job.limitWaits || 0, since: Date.now(), until });
    }
  }
  const owes = kf ? !!(job.why || code !== 0) : stuck.length || ((job.why || code !== 0) && unfinished(st));   // cut off (quiet/timeout/killed) mid-press
  if (owes && !jobsRunning && !W.queue.get(id)?.length && W.on) {
    const session = sessionOf(path.join(RUNS, job.run + ".jsonl"));
    // the Mac lost the internet (the owner 2026-12-04: training stopped at 02:15 on "Can't reach the API server"): resuming now
    // would fail at once and use up a resume, so wait until the API answers, then resume without counting it
    if (session && offlineResult(job.result) && (job.offline || 0) < 12) {
      log("run stopped: no internet, resuming when it's back", { id, session, n: (job.offline || 0) + 1 });
      W.waiting.set(id, { why: "offline", since: Date.now() }); statusSoon();
      const back = await waitOnline();
      W.waiting.delete(id); statusSoon();
      if (!back) { fail(id, "offline", "No internet for 12 hours"); return; }
      if (!W.on || W.running.has(id)) return;
      return runClaude(id, job.presses, job.attempt, { session, why: "offline", n: job.resumes, from: job.run, offline: (job.offline || 0) + 1 });
    }
    if (session && job.resumes < MAX_RESUME) {
      log("press not finished, resuming the same session", { id, why: job.why || "ended", stuck, session, n: job.resumes + 1 });
      return runClaude(id, job.presses, job.attempt, { session, why: job.why || "ended", n: job.resumes + 1, from: job.run });
    }
    if (!session && job.attempt < 1) { log("stage still working after the run, running the press again", { id, stuck }); return runClaude(id, job.presses, job.attempt + 1); }
    if (!stuck.length) setStage(id, "-", "-", `The editor stopped ${job.resumes + 1} times before finishing this step. Ask Claude to try again.`);
    for (const s of stuck) setStage(id, s, "failed", `The editor stopped before finishing (${code === 0 ? "no result" : "exit " + code}).`, "Ask Claude to try again");
    fail(id, job.why || (code === 0 ? "ended" : "exit " + code), job.why === "timeout" ? `It went quiet past the ${RUN_TIMEOUT / 60000}-minute mark (or ran past ${HARD_TIMEOUT / 3600000} hours)`
      : job.why === "quiet" ? `It went quiet for ${QUIET_MIN} min, ${job.resumes + 1} times` : offlineResult(job.result) ? "No internet" : `It stopped ${job.resumes + 1} times before finishing`);
  } else if (!owes && code === 0 && job.why !== "retry") W.failed.delete(id);
  if (handsOff(p.choices)) advance(id, p);
}

function setStage(id, stage, status, message, fix) {
  try {
    execFileSync(PY(), [path.join(S, "studio_state.py"), id, "set", stage, status, "--message", message, ...(fix ? ["--fix", fix] : [])], { cwd: ED, env: engineEnv(), stdio: "ignore", timeout: 60000 });
    log("stage set", { id, stage, status, message });
  } catch (e) { log("couldn't set stage", { id, stage, error: String(e.message).slice(0, 200) }); }
}

// ---------- 3. hands-off: press Next for Claude's ready stages, approve the preview, stop when the export exists
const exportsOf = p => (p && p.exports && Array.isArray(p.exports.files) ? p.exports.files : []).filter(f => f && /\.(mp4|mov)$/i.test(f.path || ""));

async function press(id, body, why) {
  const a = W.auto.get(id) || { retries: {} }; W.auto.set(id, a);
  a.lastPress = { ...body, at: Date.now() };
  try { await api(`/api/projects/${id}/next`, { method: "POST", body: JSON.stringify(body) }); log("auto press", { id, ...body, why }); }
  catch (e) { log("auto press refused", { id, ...body, error: e.message }); }
}

async function advance(id, p) {
  if (W.running.has(id) || W.queue.get(id)?.length) return;
  try { p = p || await api(`/api/projects/${id}`); } catch { return; }
  if (!p || !handsOff(p.choices) || p.sample) return;
  const a = W.auto.get(id) || { retries: {} }; W.auto.set(id, a);
  if (a.done) return;
  const st = p.state || {}, s = st.stages || {};
  if (exportsOf(p).length && (s.preview === "done" || st.finished)) { a.done = true; a.phase = "exported"; log("hands-off finished", { id, files: exportsOf(p).map(f => f.path) }); return; }
  if (Object.values(s).includes("working") || Object.values(p.jobs || {}).some(j => j && j.status === "running")) { a.phase = "working"; return; }
  if (a.lastPress && Date.now() - a.lastPress.at < 4000) return;        // the press is still on its way to wait_for.py
  if (p.gate && !p.gate.choice) {                                       // a long recording: edit it whole or clip it is the creator's call
    if (a.phase !== "gate") log("hands-off waiting: a long recording needs the creator's choice", { id });
    a.phase = "gate"; return;
  }
  const failed = Object.keys(s).find(k => s[k] === "failed");
  if (failed) {
    // the owner 2026-11-21 ("fix those failing again and again"): the count lives in the project folder, so a worker restart no
    // longer starts the two retries over; and a failure Claude says a retry can't change (a style that can't edit this
    // footage) is never retried here: it waits for the creator with Claude's message
    const rf = path.join(STUDIO, "projects", id, ".worker-retries.json");
    try { a.retries = { ...JSON.parse(fs.readFileSync(rf, "utf8")), ...a.retries }; } catch {}
    const hopeless = /won.t change|won.t help|same result|can.t edit this video|vertical reel/i.test(`${st.message || ""} ${st.fix || ""}`);
    if (!hopeless) { a.retries[failed] = (a.retries[failed] || 0) + 1; try { fs.writeFileSync(rf, JSON.stringify(a.retries)); } catch {} }
    if (!hopeless && a.retries[failed] <= 2) return press(id, { stage: failed, action: "retry" }, "failed stage");
    if (a.phase !== "stuck") log("hands-off stuck: a stage failed twice", { id, stage: failed, message: st.message, fix: st.fix });
    a.phase = "stuck"; return;
  }
  const chat = Object.keys(s).find(k => s[k] === "chat");
  if (chat) { if (a.phase !== "stuck") log("hands-off stuck: Claude asked a question", { id, stage: chat, message: st.message }); a.phase = "stuck"; return; }
  const ready = STAGES.find(k => s[k] === "ready");
  if (ready) {
    const after = STAGES.slice(STAGES.indexOf(ready) + 1);
    const build = after.every(k => s[k] === "done") && s.preview !== "done" && s.preview !== "ready";
    a.phase = ready;
    return press(id, { stage: ready, ...(build ? { extra: { build: true } } : {}) }, build ? "ready, build the preview" : "ready");
  }
  // the owner 2026-11-20: "waiting for me at the preview for all the ones i plan". Every hands-off edit stops at the preview and
  // waits in Ready for the owner's notes or Approve (editor-client approveEdit presses the approve then). Only a project whose
  // choices say autoExport: true still exports by itself.
  if (s.preview === "ready" && p.choices.autoExport !== true) { if (a.phase !== "preview") log("hands-off at the preview: waiting for the owner", { id }); a.phase = "preview"; return; }
  if (s.preview === "ready") {
    a.phase = "approve";
    const exp = Array.isArray(p.choices.export) && p.choices.export.length ? p.choices.export : ["mp4-1080"];
    return press(id, { stage: "preview", action: "approve", extra: { exports: exp } }, "preview ready");
  }
  // every stage before the preview done, the preview never started (a Next that didn't say build): ask for the build
  if (STAGES.every(k => s[k] === "done") && s.preview === "waiting") { a.phase = "build"; return press(id, { stage: "faces", extra: { build: true } }, "all done, build"); }
  // preview done but no export yet (approve went missing): approve again, at most twice
  if (s.preview === "done" && !exportsOf(p).length) {
    a.retries.export = (a.retries.export || 0) + 1;
    if (a.retries.export <= 2) return press(id, { stage: "preview", action: "approve", extra: { exports: p.choices.export || ["mp4-1080"] } }, "no export yet");
  }
  a.phase = "waiting on Claude";
}

// ---------- 2c. the watchdog: every minute, a run quiet for QUIET_MIN minutes with nothing running under it is stopped;
// afterRun then resumes its session. The project's message says so, so the app never shows a frozen bar with no reason.
function watchdog() {
  for (const [id, j] of W.running) {
    if (j.why) continue;
    let last = j.since; try { last = Math.max(last, fs.statSync(path.join(RUNS, j.run + ".jsonl")).mtimeMs); } catch {}
    const mins = (Date.now() - last) / 60000;
    j.quietMin = +mins.toFixed(1);
    if (mins < QUIET_MIN || hasKids(j.child.pid)) continue;
    j.why = "quiet";
    log("run went quiet, stopping it to resume", { id, run: j.run, quietMin: +mins.toFixed(1) });
    try {
      const st = readJSON(path.join(STUDIO, "projects", id, "state.json"), {});
      const stage = Object.keys(st.stages || {}).find(k => st.stages[k] === "working");
      if (stage) setStage(id, stage, "working", `No progress for ${Math.round(mins)} min: restarting the stuck step and carrying on from where it was.`);
    } catch {}
    try { j.child.kill("SIGTERM"); } catch {}
  }
}

// On start: a run the last worker lost (killed by a restart, no result line) whose press is still unfinished is resumed.
function metaFromLog(run, id) {
  try {
    const l = fs.readFileSync(LOG, "utf8").split("\n").find(x => x.includes(" claude start ") && x.includes(`"run":"${run}"`));
    const j = JSON.parse(l.slice(l.indexOf("{")));
    return { presses: (j.presses || []).map(s => ({ project: id, stage: s.split("/")[0], action: s.split("/")[1] })), attempt: j.attempt || 0, resumes: j.n || 0 };
  } catch { return null; }
}
// the worker logs "claude done" when a run closes; a worker that is stopped exits before that, so no line = the run was lost
// the exit code on a run's "claude done" line (null: no line)
function doneCode(run) { try { const m = new RegExp(` claude done \\{[^\\n]*"run":"${run}","code":(-?\\d+|null)`).exec(fs.readFileSync(LOG, "utf8")); return m ? (m[1] === "null" ? -1 : +m[1]) : null; } catch { return 0; } }
function loggedDone(run) { try { return new RegExp(` claude done \\{[^\\n]*"run":"${run}"`).test(fs.readFileSync(LOG, "utf8")); } catch { return true; } }
// a worker killed hard can leave its Claude running: then something still has the run's log open, and a resume would put a
// second process on the same session
function stillOpen(file) { try { return execFileSync("/usr/sbin/lsof", ["-t", file], { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }).trim().length > 0; } catch { return false; } }
// A worker restarted with kill -9 (start.sh worker-restart) leaves its Claude running. The new worker takes that run back,
// watches it to the end and does the after-run checks as if it had started it, so a restart never loses a build
// (the owner 2026-12-07: "restart the worker now so it doesn't stop again").
function adopt(id, run, file, meta) {
  if (!meta || !meta.presses?.length) return false;
  let pid = 0;
  try {
    for (const p of execFileSync("/usr/sbin/lsof", ["-t", file], { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }).trim().split("\n")) {
      const cmd = execFileSync("ps", ["-o", "command=", "-p", p], { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] });
      if (/claude/.test(cmd) && / -p /.test(cmd)) { pid = +p; break; }
    }
  } catch {}
  if (!pid) return false;
  const alive = () => { try { process.kill(pid, 0); return true; } catch { return false; } };
  const since = Date.parse(run.slice(0, 24).replace(/T(\d\d)-(\d\d)-(\d\d)-(\d{3})Z$/, "T$1:$2:$3.$4Z")) || Date.now();
  const child = { pid, kill: sig => process.kill(pid, sig) };
  const job = { run, presses: meta.presses, since, child, attempt: meta.attempt || 0, resumes: meta.resumes || 0, offline: 0, why: null,
    intake: meta.presses.every(p => p.stage === "videos"), adopted: true };
  W.running.set(id, job); W.failed.delete(id); statusSoon();
  log("took back a run the last worker left going", { id, run, pid, mins: Math.round((Date.now() - since) / 60000) });
  const tick = setInterval(async () => {
    if (alive()) {   // the quiet check is the watchdog's (it sees W.running); only the hard limit is kept here
      if (!job.why && Date.now() - since > HARD_TIMEOUT) { job.why = "timeout"; log("claude timeout, stopping", { id, run, mins: Math.round((Date.now() - since) / 60000) }); try { child.kill("SIGTERM"); } catch {} }
      return;
    }
    clearInterval(tick);
    W.running.delete(id); statusSoon();
    let result = "", ok = false;
    try {
      const lines = fs.readFileSync(file, "utf8").trim().split("\n");
      for (let i = lines.length - 1; i >= 0; i--) { try { const j = JSON.parse(lines[i]); if (j.type === "result") { result = String(j.result || j.subtype || "").slice(0, 400); ok = j.subtype === "success" && !j.is_error; break; } } catch {} }
    } catch {}
    job.result = result;
    const code = ok ? 0 : 1;   // not our child, so no exit code: a success result line counts as 0
    log("claude done", { id, run, code, mins: +((Date.now() - since) / 60000).toFixed(1), result, adopted: true });
    try { await afterRun(id, job, code); } catch (e) { log("run error", { id, error: String(e.message || e) }); }
    pump();
  }, 30_000);
  return true;
}

function resumeOrphans() {
  if (!W.on) return;
  let files = []; try { files = fs.readdirSync(RUNS).filter(f => /^\d{4}-\d\d-\d\dT\d\d-\d\d-\d\d-\d{3}Z-.+\.jsonl$/.test(f)).sort(); } catch { return; }
  const latest = new Map();
  for (const f of files) latest.set(f.slice(25, -6), f);
  for (const [id, f] of latest) {
    if (W.running.has(id) || W.queue.get(id)?.length) continue;
    const file = path.join(RUNS, f), run = f.slice(0, -6);
    const meta = readJSON(path.join(RUNS, run + ".meta.json"), null) || metaFromLog(run, id);
    const kf = isKfRun(meta?.presses);
    // Keyframes renders run for hours, so a lost one counts for 24 h; one cut off by an error (a done line with a non-zero
    // code: no internet, a kill) is picked up too, at most MAX_RESUME + 2 times
    try { if (Date.now() - fs.statSync(file).mtimeMs > (kf ? 24 : 3) * 3600_000) continue; } catch { continue; }
    const dc = doneCode(run);
    if (dc !== null && !(kf && dc !== 0 && (meta?.resumes || 0) < MAX_RESUME + 2)) continue;
    // a Keyframes run never marks the Studio's stages (its steps live in the Keyframes folder), so its state.json always looks
    // finished: judge it by its own "claude done" line alone (the owner 2026-12-04: training sat at 91% after a restart, never resumed)
    if (!kf && !unfinished(readJSON(path.join(STUDIO, "projects", id, "state.json"), {}))) continue;
    if (stillOpen(file)) { if (!adopt(id, run, file, meta)) log("a lost run is still going on its own, not resuming it", { id, run }); continue; }
    const session = sessionOf(file);
    if (!meta || !meta.presses?.length || !session) continue;
    // a restart isn't the run's fault: it doesn't use up one of the press's MAX_RESUME resumes
    log("resuming a run the last worker lost", { id, run, session });
    runClaude(id, meta.presses, meta.attempt || 0, { session, why: dc !== null ? "cut off" : "restart", n: (meta.resumes || 0) + (dc !== null ? 1 : 0), from: run }).catch(e => log("run error", { id, error: String(e.message || e) }));
  }
}

async function tick() {
  if (!W.on) return;
  for (const j of W.running.values()) j.busy = !!(j.child && j.child.pid && hasKids(j.child.pid));   // for worker-status.json
  writeStatus();
  try {
    const list = await api("/api/projects");
    for (const p of Array.isArray(list) ? list : []) {
      if (p.sample || W.running.has(p.id)) continue;
      const ch = readJSON(path.join(STUDIO, "projects", p.id, "choices.json"), {});
      if (handsOff(ch) && recent(p.id) && !(W.auto.get(p.id) || {}).done) await advance(p.id);
    }
  } catch {}
  pump();                                 // runs held by the load brake start here once the Mac has room
  statusSoon();
}

// ---------- 3b. one memory for both apps (the owner 2026-11-19: "remember all the feedback we make here, and also the feedback
// we make using clyp, we both need to get those update. i dont need to go back and tell both twice").
// Skills (SKILL.md, references/feedback.md) already flow Clyp -> here (make-editor.sh), and feedback given here is written
// into ~/Clyp's skills (the run prompt says so), so it flows back. The creator's remembered preferences live in each app's
// STUDIO_HOME, so they are merged both ways here: rules.json (union; the newest rule for a style+setting wins; "seen" merged)
// and my-look.json (the newer file wins). Backups: <file>.before-share-<date> once a day, never deleted.
// ---------- the API the app imports
export function start() {
  if (W.on) return status();
  fs.mkdirSync(STUDIO, { recursive: true });
  const other = +String(readJSON(PIDF, 0) || (fs.existsSync(PIDF) ? fs.readFileSync(PIDF, "utf8") : 0)).trim();
  if (other && other !== process.pid && alive(other)) { log("another worker is running, not starting", { pid: other }); return { ...status(), other }; }
  fs.writeFileSync(PIDF, String(process.pid));
  if (!fs.existsSync(path.join(SKILL, "SKILL.md"))) throw new Error(`No edit-studio skill at ${SKILL}`);
  W.on = true; W.startedAt = Date.now();
  loadFailed(); writeStatus();
  log("worker start", { pid: process.pid, api: API, ai: aiNow().ai, model: modelNow(), effort: aiNow().effort, max: MAX, loadMax: LOAD_MAX, nice: NICE });
  clearStaleListeners();
  waitLoop();
  W.timer = setInterval(tick, 15000); tick();
  W.dogTimer = setInterval(watchdog, 60_000);
  W.pauseTimer = setInterval(checkPauses, 2000); checkPauses();   // the pause button acts within 2 s
  setTimeout(resumeOrphans, 4000);
  setTimeout(resumeVoiceWaits, 6000);
  return status();
}

export function stop() {
  W.on = false; clearInterval(W.timer); clearInterval(W.pauseTimer); clearInterval(W.dogTimer);
  try { W.waiter && W.waiter.kill("SIGTERM"); } catch {}
  for (const j of W.running.values()) try { j.child.kill("SIGTERM"); } catch {}
  try { if (+fs.readFileSync(PIDF, "utf8") === process.pid) fs.unlinkSync(PIDF); } catch {}
  clearTimeout(statusT); statusT = null; writeStatus();   // on: false, so the app says "not connected" at once
  log("worker stop");
}

export function status() {
  return {
    on: W.on, pid: process.pid, since: W.startedAt, api: API, ai: aiNow().ai, model: modelNow(), effort: aiNow().effort, max: MAX,
    running: [...W.running].map(([id, j]) => ({ id, run: j.run, presses: j.presses.map(p => `${p.stage}/${p.action}`), mins: +((Date.now() - j.since) / 60000).toFixed(1), quietMin: j.quietMin || 0, resumes: j.resumes || 0 })),
    queued: Object.fromEntries([...W.queue].filter(([, v]) => v.length).map(([k, v]) => [k, v.map(p => `${p.stage}/${p.action}`)])),
    handsOff: Object.fromEntries([...W.auto].map(([k, v]) => [k, { phase: v.phase || null, done: !!v.done, last: v.lastPress ? `${v.lastPress.stage}/${v.lastPress.action || "next"}` : null }])),
    log: W.recent.slice(-15),
  };
}

// run on its own: node bin/clyp-worker.mjs
// realpath both sides: ~/Clyp is a link into ~/software
const real = (p) => { try { return fs.realpathSync(p); } catch { return path.resolve(p); } };
if (process.argv[1] && real(process.argv[1]) === real(fileURLToPath(import.meta.url))) {
  start();
  const bye = () => { stop(); process.exit(0); };
  process.on("SIGINT", bye); process.on("SIGTERM", bye);
}
