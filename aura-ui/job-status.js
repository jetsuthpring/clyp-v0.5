// One honest status line for every progress bar in Clyp (the owner 2026-12-04: "It just stuck in one place for a long time ... if it
// is 10% finished, show 10%, or if it's stuck at 10%, it makes sense, but I don't want this to be an error issue ... if it is
// hitting an error or stuck, show it. If it is, then put a small icon to retry, or if it is working, show it ... and then also
// give us a small dim estimate time").
//   GET  /aurai/job/<id>              {id, state, label, since, updatedAt, pct, etaSec, canRetry, busy, now}
//   GET  /aurai/jobs?ids=a,b,c        {jobs: {<id>: the same}}  (the video cards, one request for every card on screen)
//   POST /aurai/job/<id>/retry        (this page only) sends the last unfinished press again; only when stalled or failed
//   POST /aurai/job/<id>/pause|resume (this page only) pauses the video's AI run / carries it on (state "paused")
// States: queued (pressed, not started: why, if known) · working · stalled (running, but no progress, no stream line from
// Claude and no file change for STALL_MIN) · failed (the worker gave up, a stage failed, or the press was lost) · no-worker
// (nobody will pick it up) · done · idle (nothing owed: the creator's turn). Never "stalled" while anything shows fresh activity.
// Sources, best first: the edit worker's STUDIO_HOME/worker-status.json (Clip Finder's engine/edit-worker.js; trusted while
// it is under 2 min old and its pid is alive); the queue itself (handoff.jsonl + .cursor: claimed or not); the worker's run
// logs (worker-runs/<run>.jsonl: the last stream line, a clean end); a chat Claude's listening.json / claude.json; and what
// each tool's own files say (its describer: anim-api / keyframes-api / montage-api .describe, else the Studio stages here).
// The pct is always the tool's own progress file, never made up. ETA: how long the same kind of press took before
// (aura-ui/.data/job-times.json, learnt as jobs finish, first filled from the worker's past runs) blended with the pct's own
// rate on this run; hidden when there is no basis, or when the job is already past its usual time.
"use strict";
const fs = require("fs"), path = require("path"), http = require("http");

const STALL_MS = 8 * 60e3, STALL_BUSY_MS = 30 * 60e3, FRESH_MS = 2 * 60e3, HB_MS = 15 * 60e3;

const readJSON = (f, d) => { try { return JSON.parse(fs.readFileSync(f, "utf8")); } catch { return d; } };
const mtime = f => { try { return fs.statSync(f).mtimeMs; } catch { return 0; } };
const alive = pid => { try { process.kill(+pid, 0); return true; } catch (e) { return e.code === "EPERM"; } };
// a time in any of the shapes the tools write: seconds, ms, ISO with or without a zone (no zone = this Mac's local time)
const atMs = v => { if (v == null || v === "") return null; if (typeof v === "number") return v < 1e12 ? v * 1000 : v; const t = Date.parse(v); return isNaN(t) ? null : t; };
const median = a => { const s = a.slice().sort((x, y) => x - y), n = s.length; return n ? (n % 2 ? s[(n - 1) / 2] : (s[n / 2 - 1] + s[n / 2]) / 2) : null; };
const mins = ms => Math.max(1, Math.round(ms / 60e3));
const dur = ms => { const m = mins(ms); return m < 60 ? m + " min" : m < 48 * 60 ? Math.floor(m / 60) + " h" + (m % 60 && m < 600 ? " " + (m % 60) + " min" : "") : Math.round(m / 1440) + " days"; };
const out = (res, st, b) => { res.writeHead(st, { "Content-Type": "application/json", "Cache-Control": "no-store" }); res.end(JSON.stringify(b)); };
// a reason in one short line: its first sentence, at most ~110 characters, cut on a word
const short = t => { let s = String(t || "").replace(/\s+/g, " ").trim(); const m = /^(.{12,}?[.!?])\s/.exec(s); if (m) s = m[1];
  if (s.length > 110) s = s.slice(0, 110).replace(/\s+\S*$/, "") + "…"; return s.replace(/[.]$/, ""); };
const esc = t => t.replace(/[\u2028\u2029\u0085]/g, c => "\\u" + c.charCodeAt(0).toString(16).padStart(4, "0"));

module.exports = function jobStatus({ STUDIO, UP, describers = [], refreshers = [], DATA = path.join(__dirname, ".data") }) {
  const HIST = path.join(DATA, "job-times.json");
  const RUNS = path.join(STUDIO, "worker-runs");

  // ---------- pause (the owner 2026-12-15: "put pause icon ... i can click and the ai pause"): STUDIO/paused.json {id: {at}}. The edit
  // worker stops a paused video's run and holds its presses; resume carries on the same Claude session (clyp-worker.mjs)
  const PAUSEF = path.join(STUDIO, "paused.json");
  const pausedMap = () => { const o = readJSON(PAUSEF, {}); return o && typeof o === "object" ? o : {}; };
  function setPaused(id, on) {
    const o = pausedMap(); if (on) o[id] = { at: Date.now() }; else delete o[id];
    const t = `${PAUSEF}.${process.pid}.tmp`; fs.writeFileSync(t, JSON.stringify(o)); fs.renameSync(t, PAUSEF);
  }

  // ---------- the worker, the queue, the runs, a chat Claude
  function worker() {
    const w = readJSON(path.join(STUDIO, "worker-status.json"), null);
    const fresh = !!(w && w.on !== false && Date.now() - (+w.at || 0) < FRESH_MS && alive(w.pid));
    return fresh ? { fresh, ...w, running: w.running || [], queued: w.queued || {}, waiting: w.waiting || {}, failed: w.failed || {} }
      : { fresh: false, at: w && w.at, running: [], queued: {}, waiting: {}, failed: {} };
  }
  function listener() {
    const l = readJSON(path.join(STUDIO, "listening.json"), null), c = readJSON(path.join(STUDIO, "claude.json"), null);
    const pids = l ? [].concat(l.pids || [], l.pid || []) : [];
    const hb = atMs(c && c.at);
    return { on: pids.some(alive), heartbeatAt: hb && Date.now() - hb < HB_MS ? hb : null };
  }
  // the studio queue's lines (cached by size + time) and the cursor: lines before it are claimed
  let qCache = null;
  function queue() {
    const f = path.join(STUDIO, "handoff.jsonl"); let st; try { st = fs.statSync(f); } catch { return { lines: [], cursor: 0 }; }
    const k = st.size + ":" + st.mtimeMs;
    if (!qCache || qCache.k !== k) {
      const data = fs.readFileSync(f, "utf8"), lines = data.slice(0, data.lastIndexOf("\n") + 1).split("\n").filter(Boolean);
      qCache = { k, lines: lines.map(l => { try { const j = JSON.parse(l); return [j.project, +j.seq]; } catch { return [null, 0]; } }) };
    }
    let cursor = 0; try { cursor = parseInt(fs.readFileSync(path.join(STUDIO, ".cursor"), "utf8").trim(), 10) || 0; } catch {}
    return { lines: qCache.lines, cursor };
  }
  function claimed(id, press) {
    const q = queue();
    for (let i = q.lines.length - 1; i >= 0; i--) if (q.lines[i][0] === id && q.lines[i][1] === +press.seq) return i < q.cursor;
    return true;                                 // not in the studio queue any more (emptied, replaced): it was taken
  }
  // the project's own presses, newest last
  function presses(id) {
    try { return fs.readFileSync(path.join(STUDIO, "projects", id, "handoff.jsonl"), "utf8").split("\n").filter(Boolean).map(l => { try { return JSON.parse(l); } catch { return null; } }).filter(Boolean); }
    catch { return []; }
  }
  // the worker's runs of one video: [{run, start, end, clean, meta}], newest last
  let runList = null;
  function runsOf(id) {
    if (!runList || Date.now() - runList.t > 3000) { let n = []; try { n = fs.readdirSync(RUNS).filter(f => /^\d{4}-\d\d-\d\dT\d\d-\d\d-\d\d-\d{3}Z-.+\.jsonl$/.test(f)).sort(); } catch {} runList = { t: Date.now(), n }; }
    return runList.n.filter(f => f.slice(25, -6) === id).map(f => {
      const run = f.slice(0, -6), s = run.slice(0, 24), start = Date.parse(s.slice(0, 10) + "T" + s.slice(11, 13) + ":" + s.slice(14, 16) + ":" + s.slice(17, 19) + "." + s.slice(20, 23) + "Z");
      return { run, start, file: path.join(RUNS, f), get end() { return mtime(this.file); }, get clean() { return endedClean(this.file); }, get meta() { return readJSON(path.join(RUNS, run + ".meta.json"), null); } };
    });
  }
  // the run's own last words when it ended on an error ("You've hit your 5-hour limit"), else null
  function errorOf(file) {
    try { const sz = fs.statSync(file).size, fd = fs.openSync(file, "r"), len = Math.min(sz, 65536), b = Buffer.alloc(len);
      fs.readSync(fd, b, 0, len, sz - len); fs.closeSync(fd);
      const L = b.toString("utf8").trim().split("\n");
      for (let i = L.length - 1; i >= 0; i--) { let j; try { j = JSON.parse(L[i]); } catch { continue; } if (j.type !== "result") continue;
        return j.is_error || (j.subtype && j.subtype !== "success") ? String(j.result || j.subtype || "an error").replace(/\s+/g, " ").slice(0, 120) : null; }
    } catch {} return null;
  }
  function endedClean(file) {
    try { const sz = fs.statSync(file).size, fd = fs.openSync(file, "r"), len = Math.min(sz, 65536), b = Buffer.alloc(len);
      fs.readSync(fd, b, 0, len, sz - len); fs.closeSync(fd); return /"type":"result"/.test(b.toString("utf8")); } catch { return false; }
  }

  // ---------- the Studio's own stages (any video no tool describes)
  function stageDescribe(studio, id) {
    const d = path.join(studio, "projects", id), st = readJSON(path.join(d, "state.json"), null);
    if (!st) return null;
    const S = st.stages || {}, vals = Object.values(S), working = vals.includes("working");
    const done = !working && (!!st.finished || S.preview === "done");
    const failedStage = Object.keys(S).find(k => S[k] === "failed");
    const g = st.progress || null, J = {};
    try { for (const f of fs.readdirSync(path.join(d, "jobs"))) if (f.endsWith(".json")) J[f.slice(0, -5)] = readJSON(path.join(d, "jobs", f), null); } catch {}
    const job = Object.entries(J).find(([, j]) => j && j.status === "running" && j.step !== "Ready");
    let act = mtime(path.join(d, "state.json"));
    for (const sub of ["", "jobs", "review", "work"]) { try { for (const f of fs.readdirSync(path.join(d, sub))) act = Math.max(act, mtime(path.join(d, sub, f))); } catch {} }
    const style = (readJSON(path.join(d, "choices.json"), {}) || {}).style || "";
    const stage = g && g.stage && S[g.stage] === "working" ? g.stage : Object.keys(S).find(k => S[k] === "working") || null;
    return {
      kind: "stage:" + (style || "none"), stage,
      pct: g && g.pct != null ? +g.pct : job && job[1].pct != null ? +job[1].pct : null,
      progressAt: atMs(g && g.at) || (job && atMs(job[1].at)) || null,
      etaHint: g && g.eta_s != null ? { sec: +g.eta_s, at: atMs(g.at) } : job && job[1].eta_s != null ? { sec: +job[1].eta_s, at: atMs(job[1].at) } : null,
      activityAt: act || null,
      owed: working || (!done && (st.turn || "claude") === "claude" && !failedStage && !vals.includes("chat")),
      done,
      appRunning: job ? { since: atMs(job[1].started) || atMs(job[1].at), at: atMs(job[1].at) } : null,
      // a failure Claude says another try can't change (the style can't edit this footage) gets no retry button
      failed: failedStage ? { at: mtime(path.join(d, "state.json")), message: st.message || "This step failed", stage: failedStage,
        noRetry: /won.t change|won.t help|same result|can.t edit this video|vertical reel|horizontal/i.test(`${st.message || ""} ${st.fix || ""}`) } : null,
    };
  }
  function describe(id) {
    for (const fn of describers) { try { const x = fn(STUDIO, id); if (x) return x; } catch {} }
    return stageDescribe(STUDIO, id);
  }

  // ---------- history: how long each kind of press took
  function histRead() { const h = readJSON(HIST, {}); h.kinds = h.kinds || {}; h.open = h.open || {}; return h; }
  function histWrite(h) { try { fs.mkdirSync(DATA, { recursive: true }); const t = HIST + "." + process.pid + ".tmp"; fs.writeFileSync(t, JSON.stringify(h)); fs.renameSync(t, HIST); } catch {} }
  const keyOf = (desc, p) => `${desc.kind}|${p.stage || ""}/${p.action || ""}${p.step ? "/" + p.step : ""}`;
  function addTime(h, key, dur, p0, p1) {
    if (!(dur >= 15e3 && dur <= 12 * 3600e3)) return;
    const a = (h.kinds[key] = h.kinds[key] || []); a.push({ dur: Math.round(dur), p0: p0 ?? null, p1: p1 ?? null, at: Date.now() });
    if (a.length > 12) a.splice(0, a.length - 12);
  }
  // every first-try run the worker logged that ended well (worker.log "claude start" / "claude done"; a resumed run's
  // time is only part of its press, so those are left out). The log names stage/action only, so these go under that key.
  // It reads on from where it stopped last time (h.logPos, in h.logFile), so presses that finish while no page is open are learnt too
  // (2026-12-13: it read the log once, ever, so most installs had no history and never showed a time). A video that was
  // deleted since is filed under "stage:?" and still counts for every style's "usually".
  function backfill(h) {
    const f = path.join(STUDIO, "worker.log"); let size = 0; try { size = fs.statSync(f).size; } catch { return false; }
    if (h.logFile !== f) { h.logFile = f; h.logPos = 0; h.logStarts = {}; }      // a file from before, or another Studio's log: read it from the top
    let pos = h.logPos || 0; if (size < pos) pos = 0;          // the log was cleared or rotated
    if (size === pos && h.backfilled) return false;
    h.backfilled = h.backfilled || Date.now();
    let text = ""; try { const fd = fs.openSync(f, "r"), b = Buffer.alloc(size - pos); fs.readSync(fd, b, 0, b.length, pos); fs.closeSync(fd); text = b.toString("utf8"); } catch { return false; }
    const cut = text.lastIndexOf("\n") + 1; text = text.slice(0, cut); h.logPos = pos + Buffer.byteLength(text);
    const starts = h.logStarts = h.logStarts || {}, kinds = new Map();
    for (const l of text.split("\n")) {
      const i = l.indexOf("{"); if (i < 0) continue;
      const isStart = l.includes(" claude start {"), isDone = l.includes(" claude done {"); if (!isStart && !isDone) continue;
      let j; try { j = JSON.parse(l.slice(i)); } catch { continue; }
      if (isStart) { if (!j.resume && !j.attempt && Array.isArray(j.presses) && j.presses.length) starts[j.run] = { presses: j.presses.slice(-1) }; continue; }
      const st = starts[j.run]; delete starts[j.run]; if (!st || j.code !== 0 || !(j.mins > 0) || typeof j.id !== "string") continue;
      if (!kinds.has(j.id)) kinds.set(j.id, describe(j.id) || { kind: "stage:?" });
      const [stage, action] = String(st.presses[st.presses.length - 1]).split("/");
      addTime(h, keyOf(kinds.get(j.id), { stage, action }), j.mins * 60e3, null, null);
    }
    for (const r of Object.keys(starts).slice(0, -20)) delete starts[r];      // runs that never logged an end
    return true;
  }
  // how long this kind of press usually takes, in seconds (null = no basis): this style's own times, else every style's for
  // the same press, else what these presses took in Clyp's own test runs (worker.log, 2026-12-06), so a new install still
  // says roughly how long a step runs. Shown as "usually about N min" next to the time so far, never as a made-up percent.
  const FIRST_GUESS_MIN = { "cut/next": 4, "look/next": 18, "visuals/next": 14 };
  function typical(h, key) {
    const own = h.kinds[key] && h.kinds[key].length ? h.kinds[key] : h.kinds[key.replace(/^([^|]*\|[^/]*\/[^/]*)\/.*$/, "$1")];
    if (own && own.length) return Math.round(median(own.map(x => x.dur)) / 1000);
    const press = key.slice(key.indexOf("|") + 1).split("/").slice(0, 2).join("/"), all = [];
    for (const [k, a] of Object.entries(h.kinds)) if (k.slice(k.indexOf("|") + 1).split("/").slice(0, 2).join("/") === press) for (const x of a) all.push(x.dur);
    if (all.length) return Math.round(median(all) / 1000);
    return FIRST_GUESS_MIN[press] ? FIRST_GUESS_MIN[press] * 60 : null;
  }
  function eta(h, key, open, pct, desc, now) {
    const H = (h.kinds[key] && h.kinds[key].length ? h.kinds[key] : h.kinds[key.replace(/^([^|]*\|[^/]*\/[^/]*)\/.*$/, "$1")]) || [], elapsed = now - open.start;
    const med = H.length ? median(H.map(x => x.dur)) : null;
    const targets = H.map(x => x.p1).filter(x => x != null), target = targets.length ? Math.max(median(targets), (pct ?? 0) + 1) : 100;
    const histLeft = med != null ? med - elapsed : null;
    let rateLeft = null, f = 0;
    if (pct != null && open.p0 != null) {
      const gained = pct - open.p0, since = now - (open.p0At || open.start);
      if (gained >= 3 && since >= 45e3 && target > pct) rateLeft = (target - pct) / (gained / since);
      f = target > open.p0 ? Math.max(0, Math.min(1, gained / (target - open.p0))) : 0;
    }
    let left = histLeft != null && histLeft > 0 && rateLeft != null ? (1 - f) * histLeft + f * rateLeft : rateLeft != null ? rateLeft : histLeft != null && histLeft > 0 ? histLeft : null;
    const hint = desc.etaHint; if (hint && hint.sec >= 0 && hint.at && now - hint.at < 5 * 60e3) { const hs = hint.sec * 1000 - (now - hint.at); if (hs > 0) left = left == null ? hs : (left + hs) / 2; }
    if (left == null || !(left > 0) || left > 6 * 3600e3) return null;
    return Math.max(30, Math.round(left / 10e3) * 10);
  }

  // ---------- the status of one video
  function status(id, ctx = {}) {
    const now = Date.now(), desc = describe(id);
    const base = { id, now, pct: desc && desc.pct != null ? Math.round(Math.max(0, Math.min(100, desc.pct))) : null, etaSec: null, typicalSec: null, stage: (desc && desc.stage) || null, canRetry: false, busy: false };
    if (!desc) return { ...base, state: "idle", label: "", since: null, updatedAt: null };
    const W = ctx.w || worker(), L = ctx.l || listener();
    const P = presses(id), press = P[P.length - 1] || null, pressAt = press ? atMs(press.at) : null;
    const runs = runsOf(id), lastRun = runs[runs.length - 1] || null;
    const seen = Math.max(desc.progressAt || 0, desc.activityAt || 0);
    let r = { state: "idle", label: "", since: null, updatedAt: seen || null };
    const working = (since, last, busy) => {
      const quiet = now - last;
      if ((quiet > STALL_MS && !busy) || quiet > STALL_BUSY_MS) return { state: "stalled", label: `No progress for ${dur(quiet)}`, since, updatedAt: last, canRetry: !!press, busy };
      return { state: "working", label: busy ? "Working on a long step" : "Working", since, updatedAt: last, busy };
    };
    const wr = W.fresh && W.running.find(x => x.id === id);
    const wf = W.fresh && W.failed[id] && (!pressAt || W.failed[id].at >= pressAt - 1000) ? W.failed[id] : null;
    if (wr) r = working(wr.since, Math.max(wr.lastActivityAt || 0, seen, wr.since || 0), !!wr.busy);
    else if (desc.appRunning) { const a = desc.appRunning; r = working(a.since || pressAt, Math.max(a.at || 0, seen), false); r.canRetry = false; }
    else if (W.fresh && W.waiting[id]) r = { state: "queued", label: W.waiting[id].why === "offline" ? "Waiting for the internet to come back"
      : W.waiting[id].why === "voice-limit" ? "Voice paused: Gemini's daily limit. Carries on by itself at " + new Date(W.waiting[id].until).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })
      : "Waiting to carry on", since: W.waiting[id].since };
    else if (W.fresh && W.queued[id]) {
      const q = W.queued[id], why = { sync: "the editor is updating first", same: "after the step it's on now", slots: `${W.running.length} other edits are running`, load: "the Mac is busy" }[q.why];
      r = { state: "queued", label: "Waiting to start" + (why ? " · " + why : "…"), since: q.since || pressAt };
    }
    else if (wf) r = { state: "failed", label: "Stopped: " + short(wf.message || wf.why || "it didn't finish"), since: wf.at, updatedAt: wf.at, canRetry: !!press };
    else if (desc.failed && (!pressAt || desc.failed.at >= pressAt - 1000)) r = { state: "failed", label: "Stopped: " + short(desc.failed.message), since: desc.failed.at, updatedAt: desc.failed.at, canRetry: (!!press || !!desc.failed.stage) && !desc.failed.noRetry };
    else if (lastRun && !lastRun.clean && now - lastRun.end < FRESH_MS && (!pressAt || lastRun.start >= pressAt - 5000 || desc.owed)) {
      r = working(lastRun.start, Math.max(lastRun.end, seen), false);        // a run still writing (no fresh status file): it's going
    }
    else if (press && desc.owed && !claimed(id, press)) {
      r = !W.fresh && !L.on ? { state: "no-worker", label: "Claude isn't connected", since: pressAt }
        : { state: "queued", label: "Waiting to start…", since: pressAt };
    }
    else if (desc.owed) {
      if (W.fresh) {
        const run = press ? runs.filter(x => x.start >= pressAt - 5000).pop() : lastRun;
        if (press && W.at < pressAt + 3000) r = { state: "queued", label: "Waiting to start…", since: pressAt };       // the worker hasn't looked since the press
        else if (!run && press) r = { state: "failed", label: "Stopped: the press was lost before it started", since: pressAt, canRetry: true };
        else if (run) { const err = errorOf(run.file);
          r = { state: "failed", label: err ? "Stopped: " + short(err) : run.clean ? "Stopped: Claude ended before finishing this step" : "Stopped before finishing", since: run.end, updatedAt: run.end, canRetry: !!press }; }
      } else if (L.on || L.heartbeatAt) {                // a chat Claude took the press: judged by this video's own files
        const last = Math.max(seen, pressAt || 0);
        r = now - last > 6 * 3600e3 ? { state: "failed", label: "Stopped: it never finished", since: last, updatedAt: last, canRetry: !!press } : working(pressAt, last, false);
      }
      else r = { state: "no-worker", label: "Claude isn't connected", since: pressAt };
    }
    else if (desc.yours) r = { state: "yours", label: desc.yours, since: seen || null, updatedAt: seen || null };   // the creator's turn: waits for him, never "Stopped"
    else if (desc.done) r = { state: "done", label: "", since: null, updatedAt: seen || null };

    // ---------- history and ETA (keyed by the press: one record per video and press)
    if (press) {
      const h = histRead(); let dirty = false;
      if (backfill(h)) dirty = true;
      const key = keyOf(desc, press), o = h.open[id];
      if (o && o.seq !== +press.seq) { delete h.open[id]; dirty = true; }       // a newer press: the old one isn't timed (it was cut short)
      if (r.state === "working" && (!h.open[id])) { h.open[id] = { seq: +press.seq, key, start: r.since || pressAt || now, p0: base.pct, p0At: now }; dirty = true; }
      const open = h.open[id];
      if (open && open.seq === +press.seq && (r.state === "idle" || r.state === "done")) {     // it finished: learn how long it took
        const end = Math.max(lastRun && lastRun.start >= open.start - 5000 ? lastRun.end : 0, desc.progressAt || 0) || now;
        addTime(h, open.key, end - open.start, open.p0, base.pct); delete h.open[id]; dirty = true;
      } else if (open && (r.state === "failed" || r.state === "no-worker")) { delete h.open[id]; dirty = true; }
      if (r.state === "working" && h.open[id]) { base.etaSec = eta(h, key, h.open[id], base.pct, desc, now); base.typicalSec = typical(h, key); }
      if (dirty) histWrite(h);
    }
    const res = { ...base, canRetry: false, busy: false, ...r }, pz = pausedMap()[id];
    if (pz) {                                       // paused: nothing runs until resume (the bar shows a play button)
      const stopping = W.fresh && ((W.paused || {})[id] || {}).stopping;
      return { ...res, state: "paused", label: stopping ? "Pausing…" : "Paused", since: pz.at || null, canRetry: false, canPause: false, canResume: true, busy: false, etaSec: null };
    }
    return { ...res, canPause: ["working", "queued", "stalled"].includes(res.state) };
  }

  // ---------- retry: the last unfinished press again (a new seq, on the video's queue and the studio's), or the Studio's own retry
  function studioRetry(id, stage) {
    return new Promise((res, rej) => {
      const b = JSON.stringify({ stage, action: "retry", message: "Trying again…" });
      const q = http.request({ hostname: UP.hostname, port: UP.port, method: "POST", path: `/api/projects/${encodeURIComponent(id)}/next`,
        headers: { "Content-Type": "application/json", "Content-Length": Buffer.byteLength(b), Origin: UP.origin } }, r => { let s = ""; r.on("data", d => s += d); r.on("end", () => r.statusCode < 300 ? res() : rej(new Error(s.slice(0, 200) || "HTTP " + r.statusCode))); });
      q.on("error", rej); q.setTimeout(15000, () => q.destroy(new Error("The Studio didn't answer"))); q.end(b);
    });
  }
  async function retry(id) {
    const s = status(id);
    if (!s.canRetry) { const e = new Error(s.state === "working" ? "It's still working." : "There's nothing to retry right now."); e.code = 409; throw e; }
    const desc = describe(id);
    if (desc && desc.failed && desc.failed.stage && s.state === "failed" && !(worker().failed[id])) { await studioRetry(id, desc.failed.stage); return status(id); }
    const pdir = path.join(STUDIO, "projects", id), P = presses(id), last = P[P.length - 1];
    if (!last) { const e = new Error("No press to send again."); e.code = 400; throw e; }
    const st = readJSON(path.join(pdir, "state.json"), {});
    let line = { ...last, seq: Math.max(+st.seq || 0, ...P.map(p => +p.seq || 0)) + 1, at: new Date().toISOString(), retry: true, retryOf: +last.seq || null };
    for (const f of refreshers || []) { try { line = f(STUDIO, line) || line; } catch {} }   // today's rules, not the old press's (2026-12-05)
    const text = esc(JSON.stringify(line));
    fs.appendFileSync(path.join(pdir, "handoff.jsonl"), text + "\n");
    fs.appendFileSync(path.join(STUDIO, "handoff.jsonl"), text + "\n");
    return status(id);
  }

  // ---------- the routes
  function route(req, res, p, isOwnPage) {
    if (!p.startsWith("/aurai/job")) return false;
    const read = req.method === "GET" || req.method === "HEAD";
    let m;
    if (p === "/aurai/jobs" && read) {
      const ids = String(new URL(req.url, "http://x").searchParams.get("ids") || "").split(",").map(s => s.trim()).filter(s => /^[\w-]{1,120}$/.test(s)).slice(0, 120);
      const ctx = { w: worker(), l: listener() }, jobs = {};
      for (const id of ids) { try { jobs[id] = status(id, ctx); } catch { jobs[id] = null; } }
      out(res, 200, { jobs, now: Date.now() }); return true;
    }
    if ((m = p.match(/^\/aurai\/job\/([\w-]{1,120})$/)) && read) { try { out(res, 200, status(m[1])); } catch (e) { out(res, 500, { error: String(e.message) }); } return true; }
    if ((m = p.match(/^\/aurai\/job\/([\w-]{1,120})\/(pause|resume)$/))) {
      const o = req.headers.origin || req.headers.referer;
      if (req.method !== "POST" || !o || !isOwnPage(o)) { out(res, 403, { error: "no" }); return true; }
      if (!fs.existsSync(path.join(STUDIO, "projects", m[1]))) { out(res, 404, { error: "That video isn't here." }); return true; }
      req.resume();
      try { setPaused(m[1], m[2] === "pause"); out(res, 200, status(m[1])); } catch (e) { out(res, 500, { error: String(e.message || e) }); }
      return true;
    }
    if ((m = p.match(/^\/aurai\/job\/([\w-]{1,120})\/retry$/))) {
      const o = req.headers.origin || req.headers.referer;
      if (req.method !== "POST" || !o || !isOwnPage(o)) { out(res, 403, { error: "no" }); return true; }
      if (!fs.existsSync(path.join(STUDIO, "projects", m[1]))) { out(res, 404, { error: "That video isn't here." }); return true; }
      req.resume();
      retry(m[1]).then(s => out(res, 200, s), e => out(res, e.code === 409 || e.code === 400 ? e.code : 500, { error: String(e.message || e) }));
      return true;
    }
    out(res, 404, { error: "no" }); return true;
  }
  return { route, status, retry, describe };
};
