// The two Keyframes templates inside Clyp (2026-11-12): Full Visual and Split Explainer, shown as Style cards with their own
// step bar (clyp-keyframes.js). The work itself runs in the Keyframes folder with its own skills, engine and checks, exactly as
// there: this file only reads that folder's progress and files, and turns a press in Clyp into a line on Clyp's own press queue
// (STUDIO_HOME/handoff.jsonl, stage "keyframes"), which Claude already listens to (wait_for.py).
//   GET  /aurai/kf                  the templates and which Clyp videos use one
//   GET  /aurai/kf/v/<id>           one video's template, steps, hook clips, finished video
//   POST /aurai/kf/v/<id>           {action: use|next|hook|note|mode|leave, template?, step?, n?, note?, mode?}   (this page only)
//   POST /aurai/kf/new              {template: "full-visual", title?, script}: a new Clyp video with no footage, from a pasted
//                                   script (the owner 2026-11-26: "we paste the script and u start the voiceover and start editing").
//                                   The script is the transcript word for word; Claude voices it and makes the video.
// Picking a template starts the work at once: this server transcribes the footage itself (the Keyframes transcriber,
// ElevenLabs Scribe, language detected) and Claude carries on from the press to the Pick hook step without another one.
// Progress: <project>/clyp-progress.json {pct, note, notes}, written by Claude through scripts/clyp-progress.mjs and by
// the transcription here; with no file the percent is read off the steps done.
//   GET  /aurai/kf/f/<project|output>/<folder>/<file>   a file from a Keyframes project or output folder (Range)
// Mapping lives in aura-ui/.data/keyframes.json {videos: {<clyp id>: {template, project, at}}}.
"use strict";
const fs = require("fs"), path = require("path"), { execFileSync, spawn } = require("child_process");

// Where Keyframes lives: KEYFRAMES_HOME, else Documents under $HOME, else under the real user's home (an editor copy such as
// Clip Finder's runs with a private $HOME, so its cards came up blank and "not installed": the owner 2026-11-20 "this 2 as well").
const KF_REL = "Documents/keyframes-bundle-v2-0.2.11/keyframes-bundle-v2-0.2.11";
const KF = process.env.KEYFRAMES_HOME || [process.env.HOME || "", (() => { try { return require("os").userInfo().homedir; } catch { return ""; } })()]
  .map(h => path.join(h, KF_REL)).find(d => { try { return fs.statSync(path.join(d, "workspace")).isDirectory(); } catch { return false; } }) || path.join(process.env.HOME || "", KF_REL);
// the cards' own sample (kf-samples/<id>.jpg|mp4, shipped with the app): used when no finished video of that template is here yet,
// so a card never shows an empty black box
const SAMPLES = path.join(__dirname, "kf-samples");
const PROJECTS = path.join(KF, "workspace", "projects"), OUTPUT = path.join(KF, "workspace", "output");
const MAP = path.join(__dirname, ".data", "keyframes.json"), ART = path.join(__dirname, ".data", "keyframes-art");

const TEMPLATES = {
  "full-visual": { name: "Full Visual", what: "Animated pictures under the voice, word by word. Start from your footage, or paste a script and Claude voices it.",
    tags: ["Animated visuals", "Word-timed captions", "Footage or script"],
    steps: [["research", "Research"], ["transcript", "Transcript"], ["hooks", "Pick hook"], ["video", "Video"]] },
  "split-explainer": { name: "Split Explainer", what: "You on one half, the idea drawn on the other, with captions under your chin.",
    tags: ["Split screen", "Drawn visuals", "Captions"],
    steps: [["prepare", "Cut"], ["plan", "Visual plan"], ["build", "Visuals and captions"], ["render", "Render"], ["deliver", "Delivery"]] },
};

const isFile = f => { try { return fs.statSync(f).isFile(); } catch { return false; } };
const filled = f => { try { return fs.statSync(f).size > 0; } catch { return false; } };
const readJSON = (f, d) => { try { return JSON.parse(fs.readFileSync(f, "utf8")); } catch { return d; } };
const ls = d => { try { return fs.readdirSync(d).filter(n => !n.startsWith(".")); } catch { return []; } };
const out = (res, st, b) => { res.writeHead(st, { "Content-Type": "application/json", "Cache-Control": "no-store" }); res.end(JSON.stringify(b)); };
const fileUrl = (kind, folder, name) => `/aurai/kf/f/${kind}/${encodeURIComponent(folder)}/${name.split("/").map(encodeURIComponent).join("/")}`;
const mapRead = () => { const m = readJSON(MAP, {}); m.videos = m.videos && typeof m.videos === "object" ? m.videos : {}; return m; };
const mapWrite = m => { fs.mkdirSync(path.dirname(MAP), { recursive: true }); fs.writeFileSync(MAP + ".tmp", JSON.stringify(m, null, 1)); fs.renameSync(MAP + ".tmp", MAP); };
const formatOf = folder => { const p = readJSON(path.join(PROJECTS, folder, "project.json"), {}); return p.format || (/-split-explainer-/.test(folder) ? "split-explainer" : /-full-visual-/.test(folder) ? "full-visual" : ""); };
const videos = dir => ls(dir).filter(n => /\.(mp4|mov|webm)$/i.test(n));

// the card picture: a cover.jpg from a finished video of that template, else one frame of it (made once, kept in .data)
function art(id) {
  const jpg = path.join(ART, id + ".jpg");
  if (isFile(jpg)) return jpg;
  for (const folder of ls(OUTPUT).sort().reverse()) {
    if (formatOf(folder) !== id) continue;
    const dir = path.join(OUTPUT, folder);
    if (isFile(path.join(dir, "cover.jpg"))) return path.join(dir, "cover.jpg");
    const v = videos(dir).find(n => !/hook|-h\d|sfx/i.test(n)) || videos(dir)[0];
    if (!v) continue;
    try { fs.mkdirSync(ART, { recursive: true }); execFileSync("ffmpeg", ["-v", "error", "-y", "-ss", "4", "-i", path.join(dir, v), "-frames:v", "1", "-vf", "scale=480:-2", jpg], { timeout: 20000 }); return jpg; } catch {}
  }
  return isFile(path.join(SAMPLES, id + ".jpg")) ? path.join(SAMPLES, id + ".jpg") : null;
}

// the hover preview on a template's card: the newest finished video of that template
function sample(id) {
  // a card pinned to its shipped sample (.data/keyframes-art/<id>.use-sample): Full Visual since 2026-11-26, because the
  // finished videos made before then still carry the key-word selection box that was removed from the template
  if (isFile(path.join(ART, id + ".use-sample")) && isFile(path.join(SAMPLES, id + ".mp4"))) return `/kf-samples/${id}.mp4`;
  for (const folder of ls(OUTPUT).sort().reverse()) { if (formatOf(folder) !== id) continue; const f = finished(folder); if (f) return f.url; }
  return isFile(path.join(SAMPLES, id + ".mp4")) ? `/kf-samples/${id}.mp4` : null;
}

// the finished video in an output folder: the one without a hook number or sound tag in its name (written last by the skill)
function finished(folder) {
  const dir = path.join(OUTPUT, folder), all = videos(dir);
  const main = all.filter(n => !/(^hook-|-h\d+\.|-sfx\.)/i.test(n));
  const pick = main.find(n => n !== "final.mp4") || main[0];
  return pick ? { name: pick, url: fileUrl("output", folder, pick), sfx: all.includes(pick.replace(/\.mp4$/, "-sfx.mp4")) ? fileUrl("output", folder, pick.replace(/\.mp4$/, "-sfx.mp4")) : null } : null;
}

function fullVisual(folder) {
  const dir = path.join(PROJECTS, folder), fin = finished(folder);
  const done = [filled(path.join(dir, "research.md")), filled(path.join(dir, "transcript.md")), !!fin, !!fin];
  const vars = readJSON(path.join(dir, "variations", "hooks.json"), null);
  const hooks = vars && Array.isArray(vars.hooks) ? vars.hooks.map(h => ({ n: h.n, title: h.title, what: h.what,
    clip: isFile(path.join(dir, "variations", h.clip)) ? fileUrl("project", folder, "variations/" + h.clip) : null,
    still: isFile(path.join(dir, "variations", h.still)) ? fileUrl("project", folder, "variations/" + h.still) : null })) : [];
  const caption = isFile(path.join(OUTPUT, folder, "caption.txt")) ? fs.readFileSync(path.join(OUTPUT, folder, "caption.txt"), "utf8") : "";
  const cut = ["clean-cut.wav", "clean-cut.mp3", "clean-cut.m4a", "clean-cut.mp4"].find(f => isFile(path.join(dir, f)));
  return { done, recommended: vars ? vars.recommended : null, hooks, video: fin, caption, cut: cut ? fileUrl("project", folder, cut) : null,
    docs: [["research", "research.md"], ["transcript", "transcript.md"], ["hooks", "hooks.md"]].filter(([, f]) => filled(path.join(dir, f))).map(([k, f]) => ({ step: k, name: f, url: fileUrl("project", folder, f) })) };
}

function splitExplainer(folder) {
  const dir = path.join(PROJECTS, folder), saved = readJSON(path.join(dir, "steps.json"), {}), fin = finished(folder);
  const rows = Array.isArray(saved.steps) ? saved.steps : [];
  const done = TEMPLATES["split-explainer"].steps.map(([sid]) => rows.some(s => s && s.id === sid && s.state === "done"));
  // its five openings are made with the video: shown as cards to choose the one to post
  const hooks = videos(path.join(OUTPUT, folder)).filter(n => /^hook-v\d+\.mp4$/i.test(n)).map(n => ({ n: +n.match(/\d+/)[0], title: "Opening " + n.match(/\d+/)[0], what: "", clip: fileUrl("output", folder, n), still: null }));
  return { done, recommended: null, hooks, video: fin, caption: "",
    docs: [["plan", "plan.md"], ["plan", "visual-plan.md"], ["build", "builder-brief.md"]].filter(([, f]) => filled(path.join(dir, f))).map(([k, f]) => ({ step: k, name: f, url: fileUrl("project", folder, f) })) };
}

// ---------- Claude's question for the creator (scripts/clyp-ask.mjs): {text, at}, cleared when they answer
const askFile = folder => path.join(PROJECTS, folder, "clyp-ask.json");
function askOf(folder) { const a = readJSON(askFile(folder), null); return a && typeof a.text === "string" && a.text.trim() ? { text: a.text.trim().slice(0, 600), at: a.at || null } : null; }
// a file the creator attaches to an answer: kept in the project's own from-you folder, its path handed to Claude
const FROM_YOU_EXT = /\.(png|jpe?g|webp|gif|svg|heic|pdf|mp4|mov|m4v|webm|mp3|m4a|wav|aac|ttf|otf)$/i;

// ---------- progress: Claude's own notes when it writes them, else the steps done
const progressFile = folder => path.join(PROJECTS, folder, "clyp-progress.json");
function note(folder, pct, text) {   // the same file Claude writes through scripts/clyp-progress.mjs
  try { execFileSync(process.execPath, [path.join(KF, "scripts", "clyp-progress.mjs"), path.join(PROJECTS, folder), String(pct), text], { timeout: 5000 }); } catch {}
}
function progress(folder, done) {
  const p = folder ? readJSON(progressFile(folder), null) : null;
  const byStep = Math.round(100 * done.filter(Boolean).length / done.length);
  const live = folder ? lastChange(folder) : null, idle = live ? Math.max(0, Math.round((Date.now() - live) / 1000)) : null;
  if (!p) return { pct: byStep, note: "", notes: [], idle };
  return { pct: Math.max(byStep === 100 ? 100 : 0, Math.min(100, +p.pct || 0)), note: p.note || "", notes: (p.notes || []).slice(-6).reverse(), at: p.at || null, idle };
}

// ---------- when the work last changed (the owner 2026-12-03: "make sure all the progress show correctly since the user decide on
// that"). Claude's notes can sit still for a long step (35 % for 90 minutes while it drew the scenes), so the page also says
// when anything in the project or its engine folders was last written: "last change 1 min ago", or that nothing has moved.
const REELS = path.join(KF, "engine", "full-visual", "reels");
const reelSeen = new Map(), changeSeen = new Map();
const text = f => { try { return fs.readFileSync(f, "utf8").trim(); } catch { return ""; } };
function reelsOf(folder) {
  const dir = path.join(PROJECTS, folder), pj = readJSON(path.join(dir, "project.json"), {});
  let name = typeof pj.reel === "string" && /^[\w.-]+$/.test(pj.reel) ? pj.reel : null;
  if (!name && pj.format === "full-visual") {
    const c = reelSeen.get(folder);
    if (c && Date.now() - c.t < 60_000) name = c.name;
    else {   // no "reel" in project.json: the reel whose script or facts are this project's own
      const script = text(path.join(dir, "transcript.md")), facts = text(path.join(dir, "facts.md"));
      let all = []; try { all = fs.readdirSync(REELS); } catch {}
      name = all.filter(n => !/^_|-h\d+$/.test(n)).find(n => (script && text(path.join(REELS, n, "script.txt")) === script) || (facts && text(path.join(REELS, n, "facts.md")) === facts)) || null;
      reelSeen.set(folder, { name, t: Date.now() });
    }
  }
  if (!name) return [];
  let all = []; try { all = fs.readdirSync(REELS); } catch {}
  return all.filter(n => n === name || new RegExp("^" + name.replace(/[.]/g, "\\.") + "-h\\d+$").test(n)).map(n => path.join(REELS, n));
}
function lastChange(folder) {
  const c = changeSeen.get(folder); if (c && Date.now() - c.t < 3000) return c.v;
  let v = 0;
  const look = (d, deep) => { let ds = []; try { ds = fs.readdirSync(d, { withFileTypes: true }); } catch { return; }
    for (const e of ds) { if (e.name.startsWith(".") || e.name === "node_modules") continue; const f = path.join(d, e.name);
      if (e.isDirectory()) { if (deep) look(f, false); } else { try { const m = fs.statSync(f).mtimeMs; if (m > v) v = m; } catch {} } } };
  look(path.join(PROJECTS, folder), true); look(path.join(OUTPUT, folder), false);
  for (const r of reelsOf(folder)) look(r, true);
  changeSeen.set(folder, { v: v || null, t: Date.now() });
  return v || null;
}

// ---------- the first job, done here the moment a template is picked: the footage transcribed, its language noted
const running = new Set();
// Own voice: the creator's Rough cut (the Studio's own cut.json + his choices) -> <project>/clean-cut.wav + clean-cut-words.json.
// The Studio's studio_cut.py --final applies his choices (speed, fillers, words put back / taken out); fv_join.py joins the kept
// parts of work/a48.wav, moving a join that lands inside a sound to the quietest 5 ms within 0.06 s, so no word is clipped
// (the owner 2026-12-17: "voice corruption" at 0:59), and re-times the caption words by the same moves. Re-made only when cut.json or choices.json changed since the last one.
let STUDIO_DIR = null;
const cutJobs = new Map(), cutFailed = new Map();   // folder -> the stamp that failed (a look doesn't retry it; a press does)
const studioScripts = studio => [path.join(studio, "..", ".claude/skills/edit-studio/scripts"), path.join(studio, "..", ".home/.claude/skills/edit-studio/scripts"),
  path.join(process.env.HOME || "", ".claude/skills/edit-studio/scripts")].find(d => isFile(path.join(d, "studio_cut.py"))) || null;
function cutStamp(studio, id, folder) {
  const d = path.join(studio, "projects", id), t = f => { try { return fs.statSync(path.join(d, f)).mtimeMs; } catch { return 0; } };
  const tr = folder ? (() => { try { return fs.statSync(path.join(PROJECTS, folder, "transcript.md")).mtimeMs; } catch { return 0; } })() : 0;
  return t("cut.json") ? `${t("cut.json")}|${t("choices.json")}|${tr}` : null;
}
const cutFresh = (studio, id, folder) => { const s = cutStamp(studio, id, folder); return !!s && readJSON(path.join(PROJECTS, folder, "clean-cut.json"), {}).stamp === s && isFile(path.join(PROJECTS, folder, "clean-cut.wav")); };
function makeCut(studio, id, folder) {
  if (cutJobs.has(folder)) return cutJobs.get(folder);
  const sd = path.join(studio, "projects", id), dir = path.join(PROJECTS, folder), scripts = studioScripts(studio);
  if (!cutStamp(studio, id, folder) || !scripts) return Promise.resolve(false);
  let stamp = cutStamp(studio, id, folder);
  if (cutFresh(studio, id, folder)) return Promise.resolve(true);
  const run = (cmd, args) => new Promise((ok, no) => { const c = spawn(cmd, args, { stdio: ["ignore", "ignore", "pipe"] }); let err = ""; c.stderr.on("data", d => { err += d; }); c.on("close", code => code === 0 ? ok() : no(new Error(err.trim().split("\n").pop() || cmd + " failed"))); });
  const job = (async () => {
    // Claude's checked transcript gives the Rough cut its spelling (the transcriber misspells Burmese): copied to the Studio
    // project as transcript-fix.txt, then the Rough cut is worked out again (same cut, corrected words)
    const tr = path.join(dir, "transcript.md"), fixf = path.join(sd, "transcript-fix.txt");
    if (filled(tr) && (!isFile(fixf) || fs.readFileSync(fixf, "utf8") !== fs.readFileSync(tr, "utf8"))) {
      fs.copyFileSync(tr, fixf);
      await run("python3", [path.join(scripts, "studio_cut.py"), sd]);
      stamp = cutStamp(studio, id, folder);
    }
    await run("python3", [path.join(scripts, "studio_cut.py"), sd, "--final"]);
    const keeps = (readJSON(path.join(sd, "work", "edl_seconds.json"), {}).keeps || []).filter(k => k[1] - k[0] > 0.02);
    if (!keeps.length) throw new Error("the Rough cut kept nothing");
    fs.mkdirSync(dir, { recursive: true });
    await run("python3", [path.join(__dirname, "fv_join.py"), sd, dir]);
    // the caption words ARE the transcript he checked (the owner 2026-12-17: "make sure the AI uses the transcript that it shows me
    // down below ... I click Proceed only after I verify it"): every timed word takes transcript.md's letters (fv_respell.py)
    if (filled(tr)) await run("python3", [path.join(__dirname, "fv_respell.py"), path.join(dir, "clean-cut-words.json"), tr]);
    fs.writeFileSync(path.join(dir, "clean-cut.json"), JSON.stringify({ stamp, at: new Date().toISOString(), seconds: +keeps.reduce((s, [a, b]) => s + b - a, 0).toFixed(2), parts: keeps.length }));
    return true;
  })().then(ok => { cutFailed.delete(folder); return ok; }, err => { cutFailed.set(folder, stamp); throw err; }).finally(() => cutJobs.delete(folder));
  cutJobs.set(folder, job); return job;
}
// own voice: the footage switch, or a voiceover recording uploaded on its own (Studio project.json audioOnly); never a pasted script
const ownVoice = (e, studio, id) => !!e && e.template === "full-visual" && e.mode !== "script" && ((e.mode || "footage") === "footage" || !!readJSON(path.join(studio, "projects", id, "project.json"), {}).audioOnly);

function startTranscribe(folder, source) {
  const dir = path.join(PROJECTS, folder), words = path.join(dir, "words.json");
  if (running.has(folder) || filled(words) || !source || !isFile(source)) return;
  running.add(folder);
  note(folder, 3, "Transcribing your footage");
  const child = spawn(process.execPath, [path.join(KF, "scripts", "transcribe.mjs"), source, "--out", words], { cwd: KF, stdio: ["ignore", "pipe", "pipe"] });
  let log = ""; child.stdout.on("data", d => { log += d; }); child.stderr.on("data", d => { log += d; });
  child.on("close", code => {
    running.delete(folder);
    if (code !== 0 || !filled(words)) { note(folder, 3, "Transcription failed: " + (log.match(/error[^\n]*/i) || ["see the Keyframes folder"])[0].slice(0, 120)); return; }
    const ev = readJSON(words + ".events.json", {}), lang = ev.language === "mya" ? "my" : ev.language === "eng" ? "en" : ev.language || null;
    const pj = path.join(dir, "project.json"), doc = readJSON(pj, {});
    if (lang && !doc.language) { doc.language = lang; fs.writeFileSync(pj, JSON.stringify(doc, null, 2)); }
    const n = fs.readFileSync(words, "utf8").trim().split("\n").length;
    note(folder, 10, `Transcript ready: ${n} ${lang === "my" ? "phrases, in Burmese" : "words"}. Claude takes it from here`);
  });
}
function ensureProject(e, clyp, id, studio) {
  const dir = path.join(PROJECTS, e.project), pj = path.join(dir, "project.json");
  fs.mkdirSync(dir, { recursive: true });
  const doc = readJSON(pj, {});
  const src = [clyp.source, path.join(studio, "projects", id, "media", "cam_full.mp4"), path.join(studio, "projects", id, "proxy.mp4")].find(f => f && isFile(f)) || null;
  Object.assign(doc, { format: e.template, title: doc.title || clyp.title || id, source: doc.source || src, clyp: id, ...(e.template === "full-visual" ? { voice: e.mode || "footage" } : {}) });
  const txt = JSON.stringify(doc, null, 2); let was = ""; try { was = fs.readFileSync(pj, "utf8"); } catch {}
  if (txt !== was) fs.writeFileSync(pj, txt);      // only a real change touches the file (its time is the progress line's "last change")
  return doc.source;
}

function videoState(id, entry) {
  const t = TEMPLATES[entry.template]; if (!t) return null;
  const exists = !!entry.project && fs.existsSync(path.join(PROJECTS, entry.project));
  const s = exists ? (entry.template === "full-visual" ? fullVisual(entry.project) : splitExplainer(entry.project)) : { done: t.steps.map(() => false), hooks: [], docs: [], video: null, caption: "", recommended: null };
  const current = s.done.indexOf(false);
  const steps = t.steps.map(([sid, label], i) => ({ id: sid, label, status: s.done[i] ? "done" : i === current ? "ready" : "waiting" }));
  const pdoc = exists ? readJSON(path.join(PROJECTS, entry.project, "project.json"), {}) : {};
  return { id, template: entry.template, name: t.name, project: entry.project, started: exists, at: entry.at, sent: entry.sent || null,
    steps, current: current < 0 ? null : t.steps[current][0], complete: current < 0, hooks: s.hooks, recommended: s.recommended, video: s.video, caption: s.caption, docs: s.docs, cut: s.cut || null, cutOk: !!entry.cutOk,
    roughCut: !!(STUDIO_DIR && ownVoice(entry, STUDIO_DIR, id) && cutStamp(STUDIO_DIR, id)),
    txEdited: exists && isFile(path.join(PROJECTS, entry.project, "transcript-edited.json")),
    mode: entry.template === "full-visual" ? (entry.mode || "footage") : null, language: pdoc.language || null,
    transcribing: running.has(entry.project), progress: progress(exists ? entry.project : null, s.done), clypEdit: !!entry.clypEdit,
    ask: exists ? askOf(entry.project) : null,
    // own voice, transcript written, cut not approved, nothing built: the creator's turn (Looks good, build it), not Claude's
    // a note on the transcript is Claude's turn until transcript.md is newer than the note
    cutCheck: entry.template === "full-visual" && !entry.cutOk && !(entry.sent && entry.sent.action === "note" && exists &&
      (() => { try { return fs.statSync(path.join(PROJECTS, entry.project, "transcript.md")).mtimeMs < Date.parse(entry.sent.at); } catch { return true; } })()) &&
      current >= 0 && t.steps[current][0] === "hooks" && !(s.hooks || []).length && !s.video &&
      !!STUDIO_DIR && ownVoice(entry, STUDIO_DIR, id) };
}

// a Full Visual started from a pasted script: what Claude needs to know on every press of it
// Full Visual runs straight to the finished video (the owner 2026-12-04) and its openings show ONLY in Clyp's Pick hook step,
// never on Keyframes' own page (the owner 2026-12-05: "it has to show inside our clyp hook section, not using keyframe anymore")
const FV_FLOW = "NO STOPS: run every remaining step to the finished video without waiting for the creator. Approve your own transcript (research, facts and hooks as the skill says, then carry on), voice, plan, every scene and the five openings; at Pick hook use your own recommended opening and render the final video with it, and say in a progress note which one you picked. THE CREATOR'S PICK WINS (the owner 2026-12-17: he picked Hook 2 while the build ran, it rendered Hook 4 anyway, twice): Clyp writes creator-hook.json ({\"hook\": n}, 0 = no opening) in the project folder the moment he picks one, even mid-build. Read it right before you start the final render (and again before you deliver): if it is there, render THAT opening, never your own, and say so in the note. Keep all five openings so the creator can switch later from the Pick hook step. CLYP SHOWS THE OPENINGS: write the clips and variations/hooks.json as the skill says, but never open, share or point to variations/index.html (no `open`, no browser, no file path in your notes or reply); Clyp's Pick hook step plays them.";
// The creator's own voice stops at the transcript (the owner 2026-12-15: "make sure the AI animation tab stops at the transcript as well
// if i upload my raw video or audio footage. if its not ai voice generation. rn its procceding to the video so i cant check the cut").
// An AI voice (voiceover, script) still runs straight through; "Looks good, build it" (next:hooks) sets e.cutOk and the rest runs as FV_FLOW.
const FV_STOP = "OWN VOICE, STOP AT THE TRANSCRIPT: the creator checks the cut in Clyp's Rough cut editor (on the Transcript step) before any visual is made. " +
  "Do the research. Then write transcript.md as the FINAL caption text, the exact words the video will caption, because the creator checks it here and " +
  "presses Proceed only after he has verified it (the owner 2026-12-17: \"show the correct version of the transcript that it's going to use in the caption ... don't give me " +
  "the wrong version there\"): the words of clean-cut-words.json in order (only the spoken words, as said: never add, drop or reword one), with every " +
  "spelling already corrected the way the captions need it (misheard words fixed from the meaning and research.md, names and Bible or brand names in their " +
  "standard spelling, numbers as digits, English words in English), one sentence per line ending in its full stop. No raw transcriber spelling: anything you " +
  "would correct later at the build, correct now. Clyp copies these letters onto the timed words, so this file IS the captions. Then STOP: no voice work, no plan, " +
  "no scenes, no openings, no render; end with a progress note that the cut is ready to check. A note on the transcript: do what it says to transcript.md " +
  "(the creator changes the cut himself in the editor) and stop again. The creator presses Looks good, build it to go on.";
// a transcript the creator fixed himself (transcript-edited.json): final, and the captions are its words (the owner 2026-12-15)
const FV_TX = "THE CREATOR FIXED THE TRANSCRIPT HIMSELF (transcript-edited.json in the folder): transcript.md is final. Never rewrite, respell or " +
  "reword it, and every caption word is its word exactly (with his own voice, clean-cut-words.json already carries his spelling: use those words as they are). " +
  "If a fix of his doesn't fit the voice, say so in a progress note and keep his words.";
// every own-voice press (the owner 2026-12-15, "use the process we already have"): the voice IS Clyp's Rough cut, written by this file (makeCut)
const FV_CUT = "YOUR VOICE = CLYP'S ROUGH CUT: the project folder has clean-cut.wav (the creator's own cut, made by Clyp from the Rough cut he edits) and " +
  "clean-cut-words.json (its words, [{w,s,e}] in seconds on that cut, spelled as the creator's transcript.md). They are the voice, the word timing and the caption words: use them as they are and never cut, " +
  "re-time or re-transcribe the recording yourself (no words.json of the raw take, no cut of your own). Clyp re-makes both after every change he makes, " +
  "so read them fresh at each step. Clyp also gives clean-cut-words.json the exact spelling of transcript.md, the transcript the creator checks on the " +
  "Transcript step before he presses Looks good, build it: once he has pressed it, transcript.md is final (never rewrite or respell it), every caption " +
  "word is a clean-cut-words.json word as it is, and before you deliver, read the captions back against transcript.md: any word that differs is a bug to fix. " +
  "If they aren't there yet, Clyp is still preparing the Rough cut: wait for them (look every 30 s, up to 15 min).";
const FV_RECUT = "THE CUT CHANGED since your last step: the creator re-cut it in Clyp's Rough cut, so clean-cut.wav and clean-cut-words.json are new. " +
  "Before the press itself, move everything already made onto the new cut: transcript.md to the new words, every scene's timing, the captions, the openings and the " +
  "final render. Never reuse a timing, a voice chunk or a clip cut from the old cut; check the new render's length matches clean-cut.json seconds.";
// a note on the openings: fix exactly that, re-render only the clips it touches, then wait on Pick hook (the owner 2026-12-05)
const FV_HOOK_NOTE = "NOTE ON THE OPENINGS: the creator is reviewing the openings on Clyp's Pick hook step. Fix exactly what the note says (a wrong word or number in the voice, a picture, the text), wherever it appears (the voice, the captions, every opening clip and the body that uses it). Re-voice only the chunk that is wrong and re-time its words (the voice check must PASS, and the words spoken must match the script, numbers included). Re-render only the opening clips the fix touches (--no-render for the others) and update variations/hooks.json. Then STOP on Pick hook: do not pick an opening or render the full video; the creator picks. Never open or share variations/index.html.";
// every note on a made video: the note wins, and "done" only after the new render is checked against it (the owner 2026-12-16: three
// a client notes "black and white for the text, keep the animation colourful" came back "done, the colour is back" while the
// videos were as grey as before: the run restored an older version that was itself grey, looked at stills and stopped. "Make sure
// our notes pick up and the AI understands it, because if not, it's just wasting a lot of our tokens.")
// Two ways after the cut check, like the talking-head reel (the owner 2026-12-17: "either make it step by step or proceed to the preview
// directly, just like we do on talking head"): "Looks good, build it" stops at Pick hook for his pick (FV_TO_HOOKS); "Build my
// video" (next + all) runs to the finished video on Claude's own pick (FV_FLOW).
const FV_TO_HOOKS = "STEP BY STEP: approve your own steps up to Pick hook (voice, captions, plan, every scene, the five openings with their clips and " +
  "variations/hooks.json, your recommended one marked), then STOP: no final render. Progress note: \"Openings ready: pick one\". The creator's pick renders the video. " +
  "CLYP SHOWS THE OPENINGS: never open, share or point to variations/index.html; Clyp's Pick hook step plays them.";
// One note fixes one thing, one pick swaps one opening (the owner 2026-12-17: "when I give one piece of feedback, it's just changing the
// entire video ... do not waste tokens on unnecessary places"). A note on a made video used to carry FV_FLOW, the build-it-all rule.
const FV_SCOPE = "ONE NOTE, ONE FIX: change only what the note names, and no more than it asks. Read only the skill's 'After the first cut' and the page for what it touches (builder.md for a scene or hook); skip taste, examples, research and voice unless the note is about them. Find the scenes and lines it touches and leave everything else as delivered: " +
  "no new research, plan, voice, captions, openings or sound unless the note is about them. Re-render only the touched scenes and splice them into the delivered " +
  "video at the same cut points (same voice and sound under them); render the whole video only when the note changes every scene (a colour or font across it). " +
  "Keep progress notes and the reply short.";
const FV_HOOK_SWAP = "A HOOK PICK SWAPS ONLY THE OPENING: if the delivered video already uses the picked opening, stop and say so in one line. Otherwise render only " +
  "the picked opening's span (the scenes before the body, as its hook clip shows) and splice it onto the delivered video at the same cut, keeping the voice and " +
  "sound; never re-render the body, plan, voice or other openings. Render the whole video only if a clean splice isn't possible, and say why. Then run the render check.";
const NOTE_RULE = "THE CREATOR'S NOTE WINS, AND IS DONE ONLY WHEN THE NEW RENDER SHOWS IT (the owner 2026-12-16). " +
  "1) Read the note against the earlier notes on this video (the handoff) and the client's memory: the latest note wins over the earlier ones, the brand kit, " +
  "the client memory, the house look and the template's defaults. A note that corrects an earlier one (\"I just said X\", \"not that\", \"keep Y\") means the last run got it wrong: undo that reading, not just its last step. " +
  "2) Before changing anything, look at the delivered video where the note applies (frames across the whole length only when the note is about the whole video) and write in your first progress note what the note asks, as things a viewer can see " +
  "(e.g. \"every word black, white or grey\", \"the animation in real colour: objects in their own colours\"), and what in the current video breaks each one. " +
  "3) Copy the delivered video to workspace/output/<project>/.before-note/<name>.mp4 before you render. Putting back an older version is a fix only if you first checked that the older version shows what the note asks. " +
  "4) After the render: python3 scripts/note-check.py <the .before-note copy> <the new video> --out <project folder>/note-check, then LOOK at note-check.jpg (top = before, bottom = new). " +
  "Exit 3 (NO VISIBLE CHANGE) or any asked-for thing the bottom row doesn't show = not done: fix the scenes, render again, check again. " +
  "5) Report each asked-for thing with what the check showed (e.g. \"coloured pixels 0.1% -> 18%\") and never say done, fixed or back on a guess or on a few stills. " +
  "If the note can't be done as asked, use clyp-ask.mjs instead of delivering a look-alike.";
const SCRIPT_BRIEF = "SCRIPT START, no footage (the owner 2026-11-26). transcript.md in the folder is the creator's pasted script: keep it word for word " +
  "(full-visual references/workspace.md, Step 2) and only point out facts that look wrong. Research checks its facts (research.md, facts.md); " +
  "the hooks are written in front of it as usual. Voice it with an AI voice through scripts/voice.py (references/voice.md): a Burmese script with " +
  "the main voice, Gemini 3.1 Flash TTS, voice Charon (reel.json voice {provider: gemini, id: Charon, geminiModel: gemini-3.1-flash-tts-preview}; " +
  "never another Gemini model when a quota or credit runs out: stop and say what ran out); an English one with the house ElevenLabs voice. voice.py reads it " +
  "in short checked chunks (never one long TTS call, never the provider's timestamps: the owner 2026-12-04), times the words by forced alignment, and " +
  "check.py plan's voice check (Clyp's voice_build.py) must PASS before any render. " +
  "Run voice.py ONCE in the background with no time limit (run_in_background, log to reels/<slug>/voice.log) and wait for it to exit: it reads 5 chunks at a time and takes a few minutes. Never restart it while it runs (it refuses a second copy); if it really stopped, run it again and it keeps every finished chunk (the owner 2026-12-06: no stucking). " +
  "Then build the video as usual, sound effects only (references/sound.md).";
const XS_BRIEF = "SCRIPT START, no footage (the owner 2026-11-26). work/script.txt is the creator's pasted script: keep it word for word. " +
  "First read it aloud: python3 ~/.claude/skills/explainer-studio/scripts/voice_script.py <project dir> (sandbox off; Burmese = Gemini " +
  "Charon, English = the ElevenLabs house voice): short chunks, each heard back and read again if a line is said twice, the words timed by forced " +
  "alignment, then voice_build.py check (exit 3 = FAIL: read it again with --force, never build on it; the owner 2026-12-04). It writes script-voice.mp4 " +
  "and sets project.json source to it. Run it ONCE in the background with no time limit (run_in_background, log to a file) and wait for it to exit: it reads 4 chunks at a time and takes a few minutes. Never restart it while it runs (a second copy refuses to start); if it really stopped, run it again and it keeps every finished chunk (the owner 2026-12-06: no stucking). Then step 1 as for any dropped video, with the style already set to Explainer Studio, except that its media " +
  "step takes the WHOLE take (prep.py on script-voice.wav with work/voice_words.json), never a cut that squeezes the pauses " +
  "(explainer-studio SKILL.md \"Starting from a pasted script\").";
// on every press: the creator decides from the bar, so it moves with the real work (the owner 2026-12-03: "make sure all the progress
// show correctly since the user decide on that"; this video sat at 35 % for 90 minutes while 8 scenes and 5 openings were drawn)
const PROGRESS_RULE = "PROGRESS (the owner 2026-12-03: \"make sure all the progress show correctly since the user decide on that\"): the creator decides " +
  "from the bar, so it must move with the real work. Post a note with scripts/clyp-progress.mjs after EACH scene and EACH opening, and at least every " +
  "10 minutes during any long step. Full Visual build: percent = 35 + 50 x (pieces done / pieces planned), notes like \"Drawing scene 3 of 8\", " +
  "\"Rendering opening 2 of 5\". Say at once in a note when something is skipped, fails, or waits on the creator. Once you create the reel's " +
  "folder, write its name into the project's project.json as \"reel\".";
// on every press: a part that can't be done is asked on the page, never skipped in silence (the owner 2026-12-15: "If it can't find it, it
// has to come back with a text explanation and feedback for me ... so maybe I can redirect him or upload the image in the chat,
// instead of just filling it on the background")
const REAL_HOME = (() => { try { return require("os").userInfo().homedir; } catch { return process.env.HOME || "~"; } })();
const KNOWN_SPOTS = [["client-brand/brand", "for a client"], ["software/the owner's folders/Clients", "client brand sheets"]]
  .map(([p, what]) => [path.join(REAL_HOME, p), what]).filter(([p]) => { try { return fs.statSync(p).isDirectory(); } catch { return false; } }).map(([p, what]) => what + " " + p);
const ASK_RULE = "CAN'T DO A PART? ASK ON THE PAGE (the owner 2026-12-15): do every change the note or step asks for. When a part can't be done as asked " +
  "(a logo, picture or file you can't find, a rule that blocks it, an ask that is unclear), never skip it, never guess and never swap in something else " +
  "quietly: run node scripts/clyp-ask.mjs <project folder> \"<what you couldn't do, why, and exactly what you need back: attach the picture, name the " +
  "folder, or choose>\". That puts a 'Claude needs you' box on the video's page, where the creator answers or attaches the file. Do everything else, " +
  "render only if the rest still makes a whole video, then end your reply with that same line. Their answer comes back as an answer press. " +
  "LOOKING FOR THE CREATOR'S FILES: $HOME here may be a private app folder, so search the real home " + REAL_HOME + " too (brand logos: " + REAL_HOME + "/<brand>/brand" +
  // this Mac's own folders only, worked out when Clyp starts: a customer's copy never names the owner's folders
  KNOWN_SPOTS.map(x => "; " + x).join("") + ") before you say it isn't there.";
const langOf = t => /[\u1000-\u109F]/.test(t) ? "my" : "en";
const { kitClean, kitLine } = require("./brand-kit-note.js");   // the creator's brand kit, in every press (2026-12-03)

// one press on Clyp's own queue: the same line shape the Studio writes, so wait_for.py hands it to Claude with the video's brief
function press(studio, id, action, extra) {
  // the number follows the video's own presses; state.json is the Studio's to write, so it is only read here
  const pdir = path.join(studio, "projects", id), st = readJSON(path.join(pdir, "state.json"), {});
  let last = 0; try { const L = fs.readFileSync(path.join(pdir, "handoff.jsonl"), "utf8").trim().split("\n"); last = +JSON.parse(L[L.length - 1]).seq || 0; } catch {}
  const line = { seq: Math.max(+st.seq || 0, last) + 1, project: id, stage: "keyframes", action, at: new Date().toISOString(), ...extra, progress: PROGRESS_RULE, ask: ASK_RULE };
  const text = JSON.stringify(line).replace(/[\u2028\u2029\u0085]/g, c => "\\u" + c.charCodeAt(0).toString(16).padStart(4, "0"));
  fs.appendFileSync(path.join(pdir, "handoff.jsonl"), text + "\n");
  fs.appendFileSync(path.join(studio, "handoff.jsonl"), text + "\n");
  return line;
}

module.exports = function keyframesRoute(req, res, p, isOwnPage, sendFile, studio) {
  STUDIO_DIR = studio;
  if (!p.startsWith("/aurai/kf")) return false;
  const read = req.method === "GET" || req.method === "HEAD";
  if (p === "/aurai/kf" && read) {
    const m = mapRead();
    out(res, 200, { installed: fs.existsSync(PROJECTS), templates: Object.entries(TEMPLATES).map(([id, t]) => ({ id, name: t.name, what: t.what, tags: t.tags, steps: t.steps.map(([s, l]) => ({ id: s, label: l })), art: art(id) ? `/aurai/kf/art/${id}.jpg` : null, video: sample(id) })),
      videos: Object.fromEntries(Object.entries(m.videos).map(([id, e]) => [id, { template: e.template }])) });
    return true;
  }
  let mm;
  if ((mm = p.match(/^\/aurai\/kf\/art\/([a-z-]+)\.jpg$/)) && read) { const f = TEMPLATES[mm[1]] && art(mm[1]); if (!f) { res.writeHead(404); res.end(); } else sendFile(req, res, f); return true; }
  if ((mm = p.match(/^\/aurai\/kf\/f\/(project|output)\/([A-Za-z0-9._-]+)\/(.+)$/)) && read) {
    const base = mm[1] === "project" ? PROJECTS : OUTPUT, f = path.resolve(base, mm[2], mm[3]);
    const okExt = /\.(mp4|mov|webm|mp3|m4a|wav|jpe?g|png|md|txt|json)$/i.test(f), inside = f.startsWith(path.join(base, mm[2]) + path.sep) && !mm[3].split("/").some(s => s.startsWith("."));
    if (!okExt || !inside || mm[2].startsWith(".") || !isFile(f)) { res.writeHead(404); res.end(); return true; }
    if (/\.md$/i.test(f)) { res.writeHead(200, { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-cache" }); res.end(fs.readFileSync(f)); return true; }
    sendFile(req, res, f); return true;
  }
  // the owner 2026-11-12: answer Claude's question from Clyp itself. When a stage is waiting on a question ("chat"), the stage's
  // page has a box; what is typed goes on the same queue as a press {stage, action: "answer", text}, and wait_for.py hands it
  // to Claude like any other press.
  if ((mm = p.match(/^\/aurai\/kf\/answer\/([\w-]+)$/))) {
    const o = req.headers.origin || req.headers.referer, aid = mm[1];
    if (req.method !== "POST" || !o || !isOwnPage(o)) { out(res, 403, { error: "no" }); return true; }
    if (!fs.existsSync(path.join(studio, "projects", aid))) { out(res, 404, { error: "That video isn't in Clyp." }); return true; }
    let body = ""; req.on("data", d => { body += d; if (body.length > 2e4) req.destroy(); });
    req.on("end", () => {
      try {
        const b = JSON.parse(body || "{}"), stage = String(b.stage || "").replace(/[^a-z]/g, "").slice(0, 20);
        const e = mapRead().videos[aid], pdir = e && e.project ? path.join(PROJECTS, e.project) : null;
        // attached files: only ones saved by /aurai/kf/upload into this project's from-you folder
        const files = (Array.isArray(b.files) ? b.files : []).map(String).filter(f => pdir && f.startsWith(path.join(pdir, "from-you") + path.sep) && isFile(f)).slice(0, 10);
        let text = String(b.text || "").trim().slice(0, 4000);
        if (!text && !files.length) return out(res, 400, { error: "Type your answer or attach a file first." });
        if (files.length) text += (text ? "\n" : "") + "Attached by the creator: " + files.join(" , ");
        const asked = pdir ? askOf(e.project) : null;
        const extra = { stage: stage || "chat", text, ...(asked ? { question: asked.text } : {}), revise: NOTE_RULE };   // an answer that changes the video is checked the same way
        if (e && TEMPLATES[e.template]) Object.assign(extra, { template: e.template, folder: `workspace/projects/${e.project}`, keyframes: KF, ...(e.kit ? { kit: kitLine(e.kit) } : {}), ...(e.template === "full-visual" ? { flow: FV_FLOW, voice: e.mode || "footage" } : {}) });
        const line = press(studio, aid, "answer", extra);
        if (pdir) { try { fs.renameSync(askFile(e.project), path.join(pdir, "clyp-ask.answered.json")); } catch {} }
        if (e) { e.sent = { action: "note", step: "video", at: line.at, note: text.slice(0, 160) }; const m = mapRead(); m.videos[aid] = { ...m.videos[aid], sent: e.sent }; mapWrite(m); }
        out(res, 200, { ok: true, seq: line.seq });
      } catch (err) { out(res, 400, { error: String(err.message || err) }); }
    });
    return true;
  }
  // a file attached to an answer (the owner 2026-12-15: "upload the image in the chat"): raw body, ?name=, kept in <project>/from-you
  if ((mm = p.match(/^\/aurai\/kf\/upload\/([\w-]+)$/))) {
    const o = req.headers.origin || req.headers.referer, e = mapRead().videos[mm[1]];
    if (req.method !== "POST" || !o || !isOwnPage(o)) { req.resume(); out(res, 403, { error: "no" }); return true; }
    if (!e || !e.project) { req.resume(); out(res, 404, { error: "That video has no project yet." }); return true; }
    const q = new URL(req.url, "http://x").searchParams, name = path.basename(String(q.get("name") || "")).normalize("NFC").replace(/[^\w.\- \u1000-\u109F]/g, "_").slice(-120);
    if (!FROM_YOU_EXT.test(name)) { req.resume(); out(res, 400, { error: "Attach a picture, logo, PDF, video, audio or font file." }); return true; }
    const dir = path.join(PROJECTS, e.project, "from-you"); fs.mkdirSync(dir, { recursive: true });
    let f = path.join(dir, name), n = 1; while (fs.existsSync(f)) f = path.join(dir, name.replace(/(\.[^.]+)$/, `-${++n}$1`));
    const ws = fs.createWriteStream(f), MAX = 200 * 1024 * 1024; let size = 0, over = false;
    req.on("data", d => { size += d.length; if (size > MAX && !over) { over = true; ws.destroy(); fs.rmSync(f, { force: true }); out(res, 413, { error: "That file is over 200 MB." }); } });
    req.pipe(ws); ws.on("finish", () => { if (!over) out(res, 200, { path: f, name: path.basename(f) }); });
    ws.on("error", err => { if (!over) out(res, 500, { error: String(err.message) }); });
    return true;
  }
  if (p === "/aurai/kf/new") {
    const o0 = req.headers.origin || req.headers.referer;
    if (req.method !== "POST" || !o0 || !isOwnPage(o0)) { out(res, 403, { error: "no" }); return true; }
    let body = ""; req.on("data", d => { body += d; if (body.length > 2e5) req.destroy(); });
    req.on("end", () => {
      try {
        const b = JSON.parse(body || "{}"), script = String(b.script || "").replace(/\r\n?/g, "\n").trim();
        if (b.template !== "full-visual" && b.template !== "explainer-studio") return out(res, 400, { error: "That template starts from your footage." });
        if (script.split(/\s+/).length < 8 && script.length < 40) return out(res, 400, { error: "Paste the whole script first." });
        if (script.length > 60000) return out(res, 400, { error: "That script is too long for one video." });
        const lang = langOf(script), d = new Date(), kit = kitClean(b.kit), kitNote = kit ? " " + kitLine(kit) : "";
        const first = script.split("\n").find(l => l.trim()) || "";
        const title = String(b.title || "").trim().slice(0, 80) || first.split(/\s+/).slice(0, lang === "my" ? 4 : 6).join(" ").replace(/[.,!?;:\u104a\u104b]+$/, "").slice(0, 60) || "Script " + d.toISOString().slice(0, 10);
        const base = (title.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 40)) || "full-visual-script";
        let id = base, n = 1; while (fs.existsSync(path.join(studio, "projects", id))) id = base + "-" + (++n);
        const sdir = path.join(studio, "projects", id);
        fs.mkdirSync(sdir, { recursive: true });
        if (b.template === "explainer-studio") {
          // auto: true = Clip Finder's hands-off walk through every stage up to the ready preview, no approvals (the owner 2026-12-04);
          // from "clyp-ai" = the creator started it, so it never waits on the Mac's load (edit-worker.js pump)
          // a Clyp style, so the Studio's own steps make it: Claude reads the script aloud first (voice_script.py), that take
          // becomes the video's recording, then "videos added" runs as for any dropped video
          fs.mkdirSync(path.join(sdir, "work"), { recursive: true });
          fs.writeFileSync(path.join(sdir, "work", "script.txt"), script + "\n");
          fs.writeFileSync(path.join(sdir, "project.json"), JSON.stringify({ id, title, source: null, batch: /^[\w-]{1,60}$/.test(String(b.batch || "")) ? String(b.batch) : null, created: d.toISOString(), script: true }, null, 1));
          fs.writeFileSync(path.join(sdir, "choices.json"), JSON.stringify({ style: "explainer-studio", ...(kit ? { brandKit: kit.id } : {}), auto: true, from: "clyp-ai", export: ["mp4-1080"] }, null, 1));
          fs.writeFileSync(path.join(sdir, "state.json"), JSON.stringify({ stages: { style: "done" }, seq: 0, turn: "claude", message: "Claude is voicing your script…" }, null, 1));
          const line = press(studio, id, "added", { stage: "videos", script: "work/script.txt", voice: "script", language: lang, style: "explainer-studio", note: XS_BRIEF + kitNote });
          return out(res, 200, { id, seq: line.seq });
        }
        fs.writeFileSync(path.join(sdir, "project.json"), JSON.stringify({ id, title, source: null, batch: /^[\w-]{1,60}$/.test(String(b.batch || "")) ? String(b.batch) : null, created: d.toISOString(), script: true }, null, 1));
        fs.writeFileSync(path.join(sdir, "state.json"), JSON.stringify({ stages: { style: "done" }, seq: 0, turn: "claude", message: "Claude is voicing your script…" }, null, 1));
        const m = mapRead(), slug = base === "full-visual-script" ? id : base;
        let proj = `${d.toISOString().slice(0, 10)}-full-visual-${slug}`, k = 1; while (fs.existsSync(path.join(PROJECTS, proj))) proj = `${d.toISOString().slice(0, 10)}-full-visual-${slug}-${++k}`;
        const e = m.videos[id] = { template: "full-visual", project: proj, at: Date.now(), mode: "script", fromTemplates: true, ...(kit ? { kit } : {}) };
        const kdir = path.join(PROJECTS, proj); fs.mkdirSync(kdir, { recursive: true });
        fs.writeFileSync(path.join(kdir, "project.json"), JSON.stringify({ format: "full-visual", title, source: null, clyp: id, voice: "script", language: lang }, null, 2));
        fs.writeFileSync(path.join(kdir, "transcript.md"), script + "\n");
        note(proj, 2, "Script saved. Claude checks its facts, then voices it");
        const line = press(studio, id, "use", { template: "full-visual", folder: `workspace/projects/${proj}`, keyframes: KF, source: null, voice: "script", language: lang, note: SCRIPT_BRIEF + kitNote });
        e.sent = { action: "use", step: null, hook: null, at: line.at };
        mapWrite(m);
        out(res, 200, { id, project: proj });
      } catch (err) { out(res, 400, { error: String(err.message || err) }); }
    });
    return true;
  }
  if (!(mm = p.match(/^\/aurai\/kf\/v\/([\w-]+)$/))) { out(res, 404, { error: "no" }); return true; }
  const id = mm[1];
  if (read) {
    const e = mapRead().videos[id];
    // a video picked before the app transcribed on pick (or whose transcription failed): start it now, no press needed
    // (not a video voiced from a pasted script: it never has a recording to transcribe, and trying rewrote project.json on every
    // look, so the progress line said "last change just now" while nothing ran; the owner 2026-12-04)
    // own voice with a Rough cut: Clyp keeps clean-cut.wav in step with it (the raw take is never transcribed twice)
    const rough = e && ownVoice(e, studio, id) && cutStamp(studio, id, e.project);
    if (rough && !cutFresh(studio, id, e.project) && cutFailed.get(e.project) !== rough) makeCut(studio, id, e.project).catch(err => note(e.project, 3, "Couldn't make your cut's voice: " + String(err.message).slice(0, 120)));
    if (e && !rough && TEMPLATES[e.template] && e.mode !== "script" && !filled(path.join(PROJECTS, e.project, "words.json")) && fs.existsSync(path.join(studio, "projects", id))) {
      try { startTranscribe(e.project, ensureProject(e, readJSON(path.join(studio, "projects", id, "project.json"), {}), id, studio)); } catch {}
    }
    out(res, 200, e ? videoState(id, e) : { id, template: null }); return true;
  }
  const o = req.headers.origin || req.headers.referer;
  if (req.method !== "POST" || !o || !isOwnPage(o)) { out(res, 403, { error: "no" }); return true; }
  if (!fs.existsSync(path.join(studio, "projects", id))) { out(res, 404, { error: "That video isn't in Clyp." }); return true; }
  let body = ""; req.on("data", d => { body += d; if (body.length > 2e4) req.destroy(); });
  req.on("end", () => {
    try {
      const b = JSON.parse(body || "{}"), m = mapRead(), clyp = readJSON(path.join(studio, "projects", id, "project.json"), {});
      let e = m.videos[id];
      if (b.action === "use") {
        if (!TEMPLATES[b.template]) return out(res, 400, { error: "Unknown template." });
        if (!e || e.template !== b.template) {
          const slug = String(clyp.title || id).toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 40) || id;
          // the video already had a Clyp edit: remembered so the page offers the way back to it (the Studio's files are never touched)
          const stg = (readJSON(path.join(studio, "projects", id, "state.json"), {}).stages) || {};
          const clypEdit = Object.keys(stg).some(k => k !== "style" && stg[k] === "done");
          e = m.videos[id] = { template: b.template, project: `${new Date().toISOString().slice(0, 10)}-${b.template}-${slug}`, at: Date.now(), ...(clypEdit ? { clypEdit: true } : {}) };
        }
        if (e.template === "full-visual" && e.mode !== "script" && (b.mode === "voiceover" || b.mode === "footage")) e.mode = b.mode;
        { const k = kitClean(b.kit); if (k) e.kit = k; }   // the brand kit picked in the card's chat box
        const src = ensureProject(e, clyp, id, studio);
        if (ownVoice(e, studio, id) && cutStamp(studio, id)) makeCut(studio, id, e.project).catch(() => {});   // the Studio already has the transcript and cut
        else startTranscribe(e.project, src);
      } else if (b.action === "mode") {
        if (!e || e.template !== "full-visual" || !["footage", "voiceover"].includes(b.mode)) return out(res, 400, { error: "Only Full Visual has that switch." });
        if (e.mode === "script") return out(res, 400, { error: "This video starts from your script: there is no footage to switch to." });
        if (finished(e.project)) return out(res, 400, { error: "The video is already made." });
        e.mode = b.mode; ensureProject(e, clyp, id, studio);
        note(e.project, 0, b.mode === "voiceover" ? "Switched to a script and voiceover" : "Switched to your own footage");
      } else if (b.action === "leave") { delete m.videos[id]; mapWrite(m); return out(res, 200, { id, template: null }); }
      else if (b.action === "transcript") {
        // the creator's own fix of the transcript (the owner 2026-12-15): transcript.md is his from now on, the Rough cut and the voice's
        // timed words take its spelling (makeCut), and Claude never rewrites it (FV_TX)
        if (!e || e.template !== "full-visual") return out(res, 400, { error: "Only Full Visual has an editable transcript." });
        const text = String(b.text || "").replace(/\r\n/g, "\n").trim(); if (!text || text.length > 60000) return out(res, 400, { error: "That transcript is empty or too long." });
        const dir = path.join(PROJECTS, e.project), tf = path.join(dir, "transcript.md");
        fs.mkdirSync(dir, { recursive: true });
        if (isFile(tf) && !isFile(path.join(dir, "transcript.claude.md"))) fs.copyFileSync(tf, path.join(dir, "transcript.claude.md"));   // Claude's first version, kept
        fs.writeFileSync(tf, text + "\n");
        fs.writeFileSync(path.join(dir, "transcript-edited.json"), JSON.stringify({ at: new Date().toISOString(), by: "creator" }));
        note(e.project, 0, "You fixed the transcript. The cut's words and the captions follow it");
        mapWrite(m);
        const done = () => out(res, 200, videoState(id, e));
        if (ownVoice(e, studio, id) && cutStamp(studio, id)) return makeCut(studio, id, e.project).then(done, err => out(res, 400, { error: "Saved, but the cut's words didn't update: " + String(err.message).slice(0, 160) }));
        return done();
      }
      else if (!e) return out(res, 400, { error: "Pick a template first." });
      const extra = { template: e.template, folder: `workspace/projects/${e.project}`, keyframes: KF, source: clyp.source || null };
      if (b.step) extra.step = String(b.step).slice(0, 40);
      if (b.n != null) extra.hook = +b.n;
      if (extra.hook === 0) extra.note = "NO HOOK (the creator's pick, the owner 2026-11-26): render the video with no opening variation at all: no hook text, no hook pictures, no opening animation. It starts straight on the first line of the transcript.";
      if (b.note) extra.note = String(b.note).slice(0, 4000);
      if (b.action === "note" && b.step !== "hooks") extra.revise = NOTE_RULE;   // a note on the made video: the note wins, checked on the new render
      if (e.template === "full-visual") extra.voice = e.mode || "footage";   // footage = the creator's own take; voiceover = Claude's script, read by a voice; script = the creator's pasted script, read by a voice
      if (e.mode === "script") extra.brief = SCRIPT_BRIEF;
      if (e.kit) extra.kit = kitLine(e.kit);
      // AI templates run to the finished video with no approval stops (the owner 2026-12-04: "all the process go automatically until
      // ready, and don't wait for approval like talking head template. those ai template aren't")
      if (e.template === "full-visual" && b.action === "next" && b.step === "hooks") e.cutOk = true;   // the cut is approved
      // own voice: the footage switch, or a voiceover recording uploaded on its own (project.json audioOnly: the creator's voice
      // is what the video uses, whatever the switch says); a pasted script (mode script) is always an AI voice
      const own = ownVoice(e, studio, id);
      let stop = own && !e.cutOk;
      if (stop && e.project) { try { const f = fullVisual(e.project); if (f.hooks.length || f.video) stop = false; } catch {} }   // already past the cut
      let made = false; try { const f = fullVisual(e.project); made = !!f.video; } catch {}
      if (e.template === "full-visual") extra.flow = b.action === "hook" ? (made ? FV_HOOK_SWAP : undefined) : b.action === "note" && b.step === "hooks" ? FV_HOOK_NOTE : stop ? FV_STOP : b.action === "note" && made ? FV_SCOPE : b.action === "next" && b.step === "hooks" && !b.all && !made ? FV_TO_HOOKS : FV_FLOW;
      if (extra.flow === undefined) delete extra.flow;
      if (own) extra.cut = FV_CUT;
      if (e.template === "full-visual" && isFile(path.join(PROJECTS, e.project, "transcript-edited.json"))) extra.transcript = FV_TX;
      if (!["use", "next", "hook", "note", "mode"].includes(b.action)) return out(res, 400, { error: "Unknown press." });
      // his hook pick is written where a build already running can see it (FV_FLOW reads it before the final render)
      if (b.action === "hook" && e.project) { try { fs.writeFileSync(path.join(PROJECTS, e.project, "creator-hook.json"), JSON.stringify({ hook: extra.hook, at: new Date().toISOString() })); } catch {} }
      const send = () => {
        // the creator changed the cut after Claude built on it (the owner 2026-12-17: "I'm going to recheck, reverify, sometimes recut ...
        // and click Proceed. Make sure Claude picks it up"): the new cut's words differ from the ones of the last press
        if (own) { let sig = null; try { sig = require("crypto").createHash("md5").update(fs.readFileSync(path.join(PROJECTS, e.project, "clean-cut-words.json"))).digest("hex"); } catch {}
          let built = false; try { const f = fullVisual(e.project); built = !!(f.hooks.length || f.video); } catch {}
          if (sig && e.cutSig && sig !== e.cutSig && built) extra.recut = FV_RECUT;
          if (sig) e.cutSig = sig; }
        const line = press(studio, id, b.action, extra);
        e.sent = { action: b.action, step: extra.step || null, hook: extra.hook ?? null, at: line.at, ...(b.action === "note" ? { note: String(b.note || "").slice(0, 160) } : {}) };
        mapWrite(m);
        out(res, 200, videoState(id, e));
      };
      // the creator's latest cut is written before Claude is woken, so it never builds on an older one
      if (own && cutStamp(studio, id)) makeCut(studio, id, e.project).then(send, err => out(res, 400, { error: "Couldn't make your cut's voice: " + String(err.message).slice(0, 200) }));
      else send();
    } catch (err) { out(res, 400, { error: String(err.message) }); }
  });
  return true;
};
// what job-status.js needs to know about one Keyframes video (null: not one of ours). Claude owes work from a press until the
// video is made, except while it's the creator's turn to pick an opening (Full Visual's Pick hook step).
// job-status.js retry: a press sent again carries today's rules, not the ones from when it was first pressed
module.exports.refresh = function refresh(studio, line) {
  const revise = line && line.action === "note" && line.step !== "hooks" ? { revise: NOTE_RULE } : {};
  if (line && line.stage === "keyframes" && line.template === "full-visual" && line.action === "hook") return line.flow ? { ...line, flow: FV_HOOK_SWAP, ask: ASK_RULE } : { ...line, ask: ASK_RULE };
  if (line && line.stage === "keyframes" && line.template === "full-visual") return { ...line, flow: /^OWN VOICE, STOP/.test(String(line.flow || "")) ? FV_STOP : /^NOTE ON THE OPENINGS/.test(String(line.flow || "")) ? FV_HOOK_NOTE : /^ONE NOTE, ONE FIX/.test(String(line.flow || "")) ? FV_SCOPE : /^STEP BY STEP/.test(String(line.flow || "")) ? FV_TO_HOOKS : FV_FLOW, ...(line.cut ? { cut: FV_CUT } : {}), ...(line.transcript ? { transcript: FV_TX } : {}), ...revise, ask: ASK_RULE };
  if (line && line.stage === "keyframes") return { ...line, ...revise, ask: ASK_RULE };
  return line;
};
module.exports.describe = function describe(studio, id) {
  const e = mapRead().videos[id]; if (!e || !TEMPLATES[e.template]) return null;
  const v = videoState(id, e); if (!v) return null;
  // no stops any more (2026-12-04): Claude picks the opening itself, so the Pick hook step is no longer the creator's turn
  const pickHook = false;
  const g = v.progress || {}, at = g.at ? Date.parse(g.at) : NaN;
  // the creator's own voice stops at the cut check (FV_STOP): transcript written, cut not approved, nothing built yet. That is his
  // turn, not a failed run (the owner 2026-12-17: "why its showing error like this, it has to say pause, waiting for me to proceed")
  let yours = null;
  if (v.cutCheck) yours = "Paused · waiting for you to check the cut";
  // step by step: the openings are made and wait for his pick (FV_TO_HOOKS)
  else if (e.template === "full-visual" && (v.hooks || []).length && !v.video && !(e.sent && e.sent.action === "hook")) yours = "Paused · pick your hook";
  return { kind: "kf:" + e.template, pct: g.pct, progressAt: isNaN(at) ? null : at, activityAt: g.idle != null ? Date.now() - g.idle * 1000 : null,
    owed: !v.complete && !!e.sent && !pickHook && !yours, done: v.complete, yours,
    appRunning: v.transcribing ? { since: e.at, at: isNaN(at) ? null : at } : null, failed: null };
};
// the chief's clyp-at (chief-at.js, the owner 2026-12-05 "at 11 seconds, fix that"): one video's template, project folder and reel folders
module.exports.reelFor = function reelFor(id) {
  const e = mapRead().videos[id]; if (!e || !TEMPLATES[e.template]) return null;
  return { template: e.template, project: e.project ? path.join(PROJECTS, e.project) : null, reels: e.project ? reelsOf(e.project) : [] };
};
