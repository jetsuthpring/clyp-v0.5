// The AI animation tab (2026-12-03). the owner: "i want explainer studio, keyframe studio, and the wanted file, a different tab in
// clyp, so that i have a specific place for ai animation for both lf and sf. make those 4 their own card preview and process".
// Explainer Studio (a Clyp style) and Full Visual (Keyframes) keep their own steps; this file runs the other two:
//   wanted  The Wanted Engine reel skill (~/.claude/skills/ai-video). 9:16 only. The reel folder is <project>/anim/reel.
//           LICENCE: a bought skill. Clyp only sends Claude a press that says "run that skill here"; none of its code,
//           pictures or library is copied into Clyp, and it is never part of CLYP 1.0 (make-clyp-1.sh) or anything sold.
//   motion  Motion Studio (~/Motion Studio, its engine + figure-studio / motion-director skills). 9:16, 4:5 and 16:9.
//           The video folder is ~/Motion Studio/videos/<slug>.
//   product-demo  Keyframes' Product Demo pack (2026-12-05, the owner: "install this product demo pack to our clyp editing app ai
//           animation tab with separate card"). A product film from a link, a repo or a recording, any shape. It runs in the
//           Keyframes folder Full Visual uses; Clyp makes the project with the pack's own project.mjs, so the work folder is
//           <Keyframes>/workspace/projects/<date>-product-demo-<slug>. Bought pack: Clyp only presses, nothing is copied in.
// Every press goes on Clyp's own queue (STUDIO_HOME/handoff.jsonl, stage "animation") with the whole brief in it, so Claude
// knows what to do from the line alone (docs/ai-animation.md has the long version).
//   GET  /aurai/anim                 the two tools (installed, card picture, hover clip) and which Clyp videos use one
//   GET  /aurai/anim/art/<tool>.jpg  the card picture          GET /aurai/anim/clip/<tool>.mp4  the hover clip
//   GET  /aurai/anim/style/<classic|explainer3d|voxel>.mp4  a Wanted Reel style sample (.data/anim-art/wanted-<style>.mp4)
//   POST /aurai/anim/new             {tool, format?, style?, title?, text, isScript?}: a new Clyp video with no footage
//   GET  /aurai/anim/v/<id>          one video's tool, steps, docs, video, progress
//   POST /aurai/anim/v/<id>          {action: use|next|note|leave, tool?, format?, step?, note?}
//   GET  /aurai/anim/f/<id>/<a|w>/<file>   a file from the video's anim folder (a) or work folder (w)
// Progress: <project>/anim/progress.json {pct, note, notes}, written by Claude with aura-ui/tools/anim_progress.py.
// Mapping: aura-ui/.data/anim.json {videos: {<clyp id>: {tool, format, style, work, mode, at, sent, figure, character}}}.
// Characters (2026-12-04, the owner: "build out my own version of stick men character, and then on the process before creating the
// video, i can go and pick the character i want. or talk back and forth in that app and build there"): one library for every
// brand, ~/Motion Studio/characters/<slug>/ {FIGURE.md, meta.json {name, brands, about, created, building}, rig/, pose-sheet.png}.
// A Motion Studio figure reel (figure: true) gets a first step, Character: nothing is pressed until one is picked. A new one is
// designed in the Character Studio chat (anim-agents.js "character"); saving it presses one job that builds its rig and pose
// sheet once (figure-studio stage 2), then writes the reel's brief. Every later reel reuses that rig.
//   GET  /aurai/anim/chars?client=<id>        the library, the open client's characters first
//   GET  /aurai/anim/char/<slug>/<file>       a character's pose sheet / FIGURE.md
//   POST /aurai/anim/chars                    {video?, name, brands[], about, figure}: save one (and build it for that video)
//   POST /aurai/anim/v/<id> {action: "pick", character}: the reel's character; presses the brief (building the rig first if needed)
// Free style (2026-12-04, the owner: "put an option where it just generates the entire video based on the script... not limited to pip
// style, or 2 comparison, 2 person only, 2 car... it has the free will and it can edit anything based on the script"): a Motion Studio
// video with free: true. No Character step; every line of the script picks its own picture from the free-style playbook
// (~/.claude/skills/parable-reel/references/free-style.md). People in it reuse a library character when the brand has one.
"use strict";
const fs = require("fs"), path = require("path"), os = require("os"), { execFileSync } = require("child_process");
const { kitClean, kitLine } = require("./brand-kit-note.js");   // the creator's brand kit, in every press (2026-12-03)

// the real user's home first: Clyp's servers can run with a private $HOME (~/Clyp/.home), which has no ai-video skill or Motion Studio
const HOME = (() => { const c = [(() => { try { return os.userInfo().homedir; } catch { return ""; } })(), process.env.HOME].filter(Boolean); return c.find(h => fs.existsSync(path.join(h, ".claude", "skills", "ai-video")) || fs.existsSync(path.join(h, "Motion Studio"))) || c[0] || ""; })();
const WANTED = process.env.WANTED_SKILL || path.join(HOME, ".claude", "skills", "ai-video");
const MOTION = process.env.MOTION_STUDIO || path.join(HOME, "Motion Studio");
const VOICE_TOOL = path.join(HOME, "software", "Clyp", "library", "brain", "tools", "voice_build.py");   // shared voice + word timing (2026-12-04)
const MAP = path.join(__dirname, ".data", "anim.json"), ART = path.join(__dirname, ".data", "anim-art");
const CHARS = path.join(MOTION, "characters");
// the Keyframes folder (found the same way keyframes-api.js finds it: an editor copy may run with a private $HOME)
const KF_REL = "Documents/keyframes-bundle-v2-0.2.11/keyframes-bundle-v2-0.2.11";
const KF = process.env.KEYFRAMES_HOME || [process.env.HOME || "", HOME].filter(Boolean).map(h => path.join(h, KF_REL))
  .find(d => { try { return fs.statSync(path.join(d, "workspace")).isDirectory(); } catch { return false; } }) || path.join(HOME, KF_REL);
const SHAPE_NAMES = { "9x16": "9:16 vertical (1080x1920)", "4x5": "4:5 feed (1080x1350)", "16x9": "16:9 landscape (1920x1080)" };
const PROGRESS_TOOL = path.join(__dirname, "tools", "anim_progress.py"), DOC = path.join(__dirname, "..", "docs", "ai-animation.md");
// Product Demo, directed (2026-12-05, the owner: "how can i achieve the best quality and get the style i want"): the creator's inspo
// (links + what they like in each, and video/picture files) and an optional stop after the plan. Files wait in .data/anim-inspo
// until the video exists, then move into anim/inspo/.
const INSPO_TMP = path.join(__dirname, ".data", "anim-inspo"), INSPO_EXT = /\.(mp4|mov|m4v|webm|jpe?g|png|gif|webp)$/i, INSPO_MAX = 600e6;
function inspoSave(a, b) {
  const notes = String(b.inspo || "").replace(/\r\n?/g, "\n").trim().slice(0, 4000), files = [];
  if (notes) fs.writeFileSync(path.join(a, "inspo.txt"), notes + "\n");
  for (const f of (Array.isArray(b.inspoFiles) ? b.inspoFiles : []).slice(0, 12)) {
    const n = path.basename(String(f || "")), src = path.join(INSPO_TMP, n), dst = path.join(a, "inspo", n);
    if (!/^[\w.-]+$/.test(n) || !INSPO_EXT.test(n) || !isFile(src)) continue;
    fs.mkdirSync(path.join(a, "inspo"), { recursive: true });
    try { fs.renameSync(src, dst); } catch { fs.copyFileSync(src, dst); fs.rmSync(src, { force: true }); }   // the studio can sit on another disk
    files.push(n);
  }
  return { directed: !!b.directed, inspo: notes ? "inspo.txt" : null, inspoFiles: files };
}

const TOOLS = {
  wanted: { name: "Wanted Reel", what: "A faceless animated reel from one idea: Claude writes the script, voices it, invents the scenes and reviews every frame.",
    tags: ["Animated scenes", "AI voice", "Idea or script"], formats: ["9x16"],
    steps: [["script", "Script"], ["voice", "Voice"], ["storyboard", "Storyboard"], ["video", "Video"]],
    // which steps a press puts Claude on (start stops after the script so the creator reads it first)
    covers: { start: ["script", "voice", "storyboard", "video"], use: ["script", "voice", "storyboard", "video"], voice: ["voice", "storyboard", "video"] } },   // no stops (the owner 2026-12-04)
  motion: { name: "Motion Studio", what: "Code-made motion graphics: kinetic type, figures, explainers and logo stings, drawn frame by frame. Vertical, feed or YouTube.",
    tags: ["Motion graphics", "9:16 · 4:5", "Idea or script"], formats: ["9x16", "4x5", "16x9"],
    steps: [["brief", "Brief"], ["storyboard", "Storyboard"], ["draft", "Draft"], ["final", "Final"]],
    covers: { start: ["brief", "storyboard", "draft", "final"], use: ["brief", "storyboard", "draft", "final"], draft: ["draft", "final"], final: ["final"] } },   // no stops
  // one card (single), every shape picked in its chat: a reel, a feed post or a 16:9 launch film
  "product-demo": { name: "Product Demo", what: "A product film from a link, a repo or a screen recording: Claude studies the product, plans the story, builds and narrates the scenes, then reviews the export.",
    tags: ["Product film", "Link, repo or recording", "9:16 · 4:5 · 16:9"], formats: ["9x16", "16x9", "4x5"], single: true,
    steps: [["study", "Study"], ["plan", "Plan"], ["film", "Film"], ["final", "Final"]],
    covers: { start: ["study", "plan", "film", "final"], use: ["study", "plan", "film", "final"], film: ["film", "final"], final: ["final"] } },   // no stops
};

const isFile = f => { try { return fs.statSync(f).isFile(); } catch { return false; } };
const filled = f => { try { return fs.statSync(f).size > 0; } catch { return false; } };
const readJSON = (f, d) => { try { return JSON.parse(fs.readFileSync(f, "utf8")); } catch { return d; } };
const ls = d => { try { return fs.readdirSync(d).filter(n => !n.startsWith(".")); } catch { return []; } };
const out = (res, st, b) => { res.writeHead(st, { "Content-Type": "application/json", "Cache-Control": "no-store" }); res.end(JSON.stringify(b)); };
const mapRead = () => { const m = readJSON(MAP, {}); m.videos = m.videos && typeof m.videos === "object" ? m.videos : {}; return m; };
const mapWrite = m => { fs.mkdirSync(path.dirname(MAP), { recursive: true }); fs.writeFileSync(MAP + ".tmp", JSON.stringify(m, null, 1)); fs.renameSync(MAP + ".tmp", MAP); };
const slugOf = s => String(s || "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 40);
const langOf = t => /[က-႟]/.test(t) ? "my" : "en";
const installed = tool => tool === "wanted" ? isFile(path.join(WANTED, "SKILL.md"))
  : tool === "product-demo" ? (readJSON(path.join(KF, "runtime.json"), {}).packs || []).some(p => p && p.name === "product-demo") && isFile(path.join(KF, "scripts", "product-demo", "project.mjs"))
  : isFile(path.join(MOTION, "engine", "render")) || fs.existsSync(path.join(MOTION, "engine"));
const animDir = (studio, id) => path.join(studio, "projects", id, "anim");
const workDir = (studio, id, e) => e.tool === "wanted" ? path.join(animDir(studio, id), "reel") : e.tool === "product-demo" ? path.join(KF, "workspace", "projects", e.work || "_none") : path.join(MOTION, "videos", e.work);
// Product Demo: the Keyframes project, made by the pack's own project.mjs (it never overwrites one) from the creator's words
function demoProject(studio, id, title, b) {
  const urls = String(b.text || "").match(/https?:\/\/[^\s)>\]"']+/g) || [];
  const repo = urls.find(u => /\/\/(www\.)?(github|gitlab)\.com\//.test(u)), site = urls.find(u => u !== repo);
  const brief = { name: title, brief: b.text ? (b.isScript ? "The creator's narration script, to be voiced word for word:\n\n" : "") + b.text : "A product film from the creator's recording.",
    placement: SHAPE_NAMES[b.format] || SHAPE_NAMES["9x16"], recordings: b.recordings || [] };
  if (site || repo) brief.source = site || repo;
  if (site && repo) brief.repository = repo;
  const f = path.join(animDir(studio, id), "product-brief.json");
  fs.writeFileSync(f, JSON.stringify(brief, null, 1));
  let j; try { j = JSON.parse(execFileSync(process.execPath, [path.join(KF, "scripts", "product-demo", "project.mjs"), "--brief", f], { cwd: KF, timeout: 30000, stdio: ["ignore", "pipe", "pipe"] }).toString().trim().split("\n").pop()); }
  catch (er) { let m = ""; try { m = JSON.parse(String(er.stderr || "").trim().split("\n").pop()).error; } catch {} throw new Error("Couldn't make the Product Demo project" + (m ? ": " + m : ".")); }
  if (!j || !j.ok || !j.project) throw new Error("Couldn't make the Product Demo project.");
  const pj = path.join(j.project, "project.json"), cur = readJSON(pj, {});
  fs.writeFileSync(pj, JSON.stringify({ ...cur, clyp: id, shape: b.format || "9x16" }, null, 2) + "\n");
  return path.basename(j.project);
}
const mp4s = d => ls(d).filter(n => /\.mp4$/i.test(n));
const newest = (d, list) => list.map(n => ({ n, t: (() => { try { return fs.statSync(path.join(d, n)).mtimeMs; } catch { return 0; } })() })).sort((a, b) => b.t - a.t).map(x => x.n);

// ---------- characters
const charOk = s => /^[a-z0-9][a-z0-9-]{0,40}$/.test(String(s || ""));
const charDir = s => path.join(CHARS, s);
const charSheet = s => ["pose-sheet.png", "pose-sheet.jpg", "preview.png"].find(n => isFile(path.join(charDir(s), n))) || null;
const charReady = s => charOk(s) && isFile(path.join(charDir(s), "FIGURE.md")) && !!charSheet(s);
function charInfo(s) {
  const d = charDir(s), m = readJSON(path.join(d, "meta.json"), {}), sheet = charSheet(s);
  if (!isFile(path.join(d, "FIGURE.md"))) return null;
  let created = m.created || ""; if (!created) try { created = fs.statSync(path.join(d, "FIGURE.md")).mtime.toISOString(); } catch {}
  return { slug: s, name: m.name || s, brands: Array.isArray(m.brands) ? m.brands : [], about: m.about || "", created, ready: !!sheet,
    building: !sheet, image: sheet ? `/aurai/anim/char/${s}/${sheet}?v=${Math.round(fs.statSync(path.join(d, sheet)).mtimeMs)}` : null };
}
function charList(client) {
  const all = ls(CHARS).filter(charOk).map(charInfo).filter(Boolean);
  const mine = c => client && client !== "_all" && c.brands.includes(client) ? 0 : 1;
  return all.sort((a, b) => mine(a) - mine(b) || String(b.created).localeCompare(String(a.created)));
}
function charSlug(name) { const base = slugOf(name) || "character"; let n = base, k = 1; while (fs.existsSync(charDir(n))) n = base + "-" + (++k); return n; }
// the line every press of a figure reel carries
function charLine(e) {
  if (!e.figure) return "";
  if (!e.character) return " FIGURE REEL: no character picked yet; don't start until one is.";
  const d = charDir(e.character), m = readJSON(path.join(d, "meta.json"), {});
  const build = charReady(e.character) ? `Its rig is in ${d}/rig/ and its pose sheet is ${d}/${charSheet(e.character)}: reuse them, never rebuild or restyle the figure.`
    : `It has no rig yet: FIRST build it once with figure-studio stage 2 (read ${MOTION}/.claude/skills/figure-studio/SKILL.md and references/rig-and-motion.md): the rig in ${d}/rig/ (rig.js, poses.js, draw.js for this figure), the QA table in ${d}/QA.md, and a pose sheet (standing, walking, pushing, celebrating, slumped, pointing, on one row, 1080 px wide, the FIGURE.md background) saved as ${d}/pose-sheet.png. Then set "building": false in ${d}/meta.json and carry on with the brief.`;
  return ` FIGURE REEL. CHARACTER: "${m.name || e.character}" from the creator's library, ${d}/FIGURE.md. Copy it into the video folder as FIGURE.md and use that copy instead of ${MOTION}/FIGURE.md; never edit the library copy unless the creator asks. ${build}` +
    ` IDEA AND SCRIPT: a parable reel (~/.claude/skills/parable-reel/SKILL.md): when the brief or script has its BRIEF and BEATS, keep the lines, beats, payoff time and closing beat LOCKED; wordless, no voiceover.`;
}

// the line every press of a free-style reel carries
function freeLine(e) {
  if (!e.free) return "";
  const play = path.join(HOME, ".claude", "skills", "parable-reel", "references", "free-style.md");
  return ` FREE STYLE REEL (the owner 2026-12-04: not limited to one figure style, two people, two cars or a comparison; the video is free to show whatever each line needs): read ${play} first and follow it. Plan STORYBOARD.md as a table, one row per line of the script: the line, what it means, the picture (any cast, objects, vehicles, places, maps, diagrams, numbers, type), the move into it and the sound; pick each picture from the line's meaning, never a fixed two-lane comparison or one fixed scene. ` +
    `People who appear are one consistent house figure for the whole video: a character from ${CHARS} whose meta.json brands include this client, reusing its rig/ (rig.js, poses.js, draw.js) unchanged; with none, a simple figure-studio rig drawn in the kit's colours. Everything else is drawn fresh for this script in the same flat look. ` +
    `Pin the figure: at the start copy its FIGURE.md and rig/ into the video folder (src/rig/) and load them from there, so a later change to the character can't change this video between draft and final. Show the figure's own signature the way its FIGURE.md says, in every view. ` +
    `If the pasted script already carries a storyboard, keep its words and plan and only adjust timing. Pacing follows free-style.md section 5, not the habit-contrast reel formula: the payoff may come late as long as it gets its own hold. Keep the map and the side view telling the same directions. Mix with --target -17 unless the figure's FIGURE.md gives another number.`;
}

// ---------- the finished video of each tool
function wantedVideo(w) { const o = path.join(w, "out"), f = newest(o, mp4s(o))[0]; return f ? "out/" + f : null; }
const finalRe = /^v\d+(-(16x9|4x5|9x16))?\.mp4$/i, draftRe = /^v\d+(-(16x9|4x5|9x16))?-draft\.mp4$/i;
const DEMO_STAGES = ["understand", "conceive", "prove", "produce", "refine"];
// Product Demo's plan as cards (2026-12-05, the owner: "these look so complex make it very simple, minimalistic and clean, give me like
// visual suggestion on the idea its planning, and the music variation selection for me to pick"): PLAN.json, written by the
// directed press, with a rough picture per beat, the inspo frame it borrows from, and three music options.
function demoPlan(w, fileUrl, e) {
  const j = readJSON(path.join(w, "PLAN.json"), null); if (!j || !Array.isArray(j.beats) || !j.beats.length) return null;
  const str = (v, n) => String(v == null ? "" : v).replace(/\s+/g, " ").trim().slice(0, n);
  const file = (rel, re) => { rel = String(rel || "").replace(/^\.?\//, ""); if (!rel || rel.split("/").some(x => x === ".." || x.startsWith(".")) || !re.test(rel) || !isFile(path.join(w, rel))) return null; return fileUrl("w", rel) + "?v=" + Math.round(fs.statSync(path.join(w, rel)).mtimeMs); };
  const img = /\.(png|jpe?g|webp)$/i;
  return { moment: str(j.moment, 200), look: str(j.look, 300), sound: str(j.sound, 300),
    beats: j.beats.slice(0, 16).map((b, i) => ({ n: i + 1, t: str(b.t, 16), picture: str(b.picture, 140), words: str(b.words, 120), vo: str(b.vo, 300),
      still: file(b.still, img), ref: file(b.ref, img), from: str(b.from, 80) })),
    music: (Array.isArray(j.music) ? j.music : []).slice(0, 4).map((m, i) => ({ id: str(m.id, 60) || "m" + i, name: str(m.name, 60), why: str(m.why, 100), url: file(m.file, /\.(m4a|mp4)$/i) })) };
}
function demoFilm(w) { const r = path.join(w, "renders"), l = mp4s(r); const f = l.includes("film.mp4") ? "film.mp4" : newest(r, l)[0]; return f ? "renders/" + f : null; }
function motionVideo(w, kind) { const re = kind === "draft" ? draftRe : finalRe, d = [w, path.join(w, "final")]; for (const dir of d) { const f = newest(dir, mp4s(dir).filter(n => re.test(n)))[0]; if (f) return path.relative(w, path.join(dir, f)); } return null; }

// ---------- the card picture and hover clip: the newest finished video of that tool, else a sample in .data/anim-art
// lf: the long-form (16:9) card of Motion Studio; every other card shows a vertical video
function allFinished(tool, studio, lf) {
  const found = [];
  if (tool === "wanted") { const V = mapRead().videos; for (const id of Object.keys(V)) { const e = V[id]; if (e.tool !== "wanted") continue; const w = workDir(studio, id, e), v = wantedVideo(w); if (v) found.push(path.join(w, v)); } }
  else if (tool === "product-demo") { if (!lf) for (const n of ls(path.join(KF, "workspace", "projects"))) { if (!/-product-demo-/.test(n)) continue; const w = path.join(KF, "workspace", "projects", n), v = demoFilm(w); if (v && readJSON(path.join(w, "project.json"), {}).state === "exported") found.push(path.join(w, v)); } }
  else for (const n of ls(path.join(MOTION, "videos"))) {
    if (n === "engine-test") continue;
    const w = path.join(MOTION, "videos", n);
    for (const dir of [w, path.join(w, "final")]) for (const f of mp4s(dir)) if (finalRe.test(f) && /-16x9\.mp4$/i.test(f) === !!lf) found.push(path.join(dir, f));
  }
  return found.map(f => ({ f, t: fs.statSync(f).mtimeMs })).sort((a, b) => b.t - a.t).map(x => x.f);
}
// up to three finished videos of a card, newest first, played under "Best at" when its chat opens (the owner 2026-12-17: "for all
// the ai animation card. show preview like image 2"). Wanted Reel keeps its three style samples.
function samplesOf(agent, studio) {
  const newest = fs2 => fs2.map(f => { try { return { f, t: fs.statSync(f).mtimeMs }; } catch { return null; } }).filter(Boolean).sort((a, b) => b.t - a.t).map(x => x.f);
  let found = [];
  if (agent === "wanted") found = ["classic", "explainer3d", "voxel"].map(s => path.join(ART, "wanted-" + s + ".mp4")).filter(isFile);
  else if (agent === "motion" || agent === "product-demo") found = allFinished(agent, studio).concat(allFinished(agent, studio, true));
  else if (agent === "full-visual") {
    // only videos made after the key-word box left the template (2026-11-26), then the shipped sample
    const outDir = path.join(KF, "workspace", "output"), since = Date.parse("2026-11-27");
    for (const n of ls(outDir)) {
      const pj = readJSON(path.join(KF, "workspace", "projects", n, "project.json"), {});
      if ((pj.format || (/-full-visual-/.test(n) ? "full-visual" : "")) !== "full-visual") continue;
      const v = mp4s(path.join(outDir, n)).filter(x => !/(^hook-|-h\d+\.|-sfx\.)/i.test(x));
      const pick = v.find(x => x !== "final.mp4") || v[0]; if (!pick) continue;
      const f = path.join(outDir, n, pick); try { if (fs.statSync(f).mtimeMs >= since) found.push(f); } catch {}
    }
    found = newest(found); const shipped = path.join(__dirname, "kf-samples", "full-visual.mp4"); if (found.length < 3 && isFile(shipped)) found.push(shipped);
    return found.slice(0, 3);
  } else if (agent === "explainer-studio" && studio) {
    for (const id of ls(path.join(studio, "projects"))) {
      const pdir = path.join(studio, "projects", id);
      if ((readJSON(path.join(pdir, "choices.json"), {}).style || "") !== "explainer-studio") continue;
      const pv = readJSON(path.join(pdir, "preview.json"), {}); if (pv.video && isFile(path.join(pdir, pv.video))) found.push(path.join(pdir, pv.video));
    }
  }
  return newest(found).slice(0, 3);
}
function clip(tool, studio, lf) {
  const sample = path.join(ART, tool + (lf ? "-lf" : "") + ".mp4");
  if (isFile(path.join(ART, tool + ".use-sample")) && isFile(sample)) return sample;
  return allFinished(tool, studio, lf)[0] || (isFile(sample) ? sample : null);
}
// the still is cut from the clip once and kept; it is made again when the clip changes (a newer finished video)
function art(tool, studio, lf) {
  const v = clip(tool, studio, lf); if (!v) return isFile(path.join(ART, tool + (lf ? "-lf" : "") + ".jpg")) ? path.join(ART, tool + (lf ? "-lf" : "") + ".jpg") : null;
  const jpg = path.join(ART, tool + (lf ? "-lf" : "") + ".jpg");
  try { if (isFile(jpg) && fs.statSync(jpg).mtimeMs >= fs.statSync(v).mtimeMs) return jpg; } catch {}
  try { fs.mkdirSync(ART, { recursive: true }); execFileSync("ffmpeg", ["-v", "error", "-y", "-ss", "1.4", "-i", v, "-frames:v", "1", "-vf", "scale=" + (lf ? "640" : "480") + ":-2", jpg], { timeout: 20000 }); return jpg; } catch { return isFile(jpg) ? jpg : null; }
}

// ---------- one video's steps
function videoState(studio, id, e) {
  const t = TOOLS[e.tool]; if (!t) return null;
  const a = animDir(studio, id), w = workDir(studio, id, e), brief = readJSON(path.join(a, "brief.json"), {});
  const fileUrl = (root, rel) => `/aurai/anim/f/${id}/${root}/${rel.split("/").map(encodeURIComponent).join("/")}`;
  let done, docs = [], video = null, draft = null, planView = null;
  if (e.tool === "wanted") {
    const v = wantedVideo(w);
    done = [filled(path.join(w, "script.txt")), isFile(path.join(w, "audio", "vo.mp3")), filled(path.join(w, "STORYBOARD.md")), !!v];
    if (filled(path.join(w, "script.txt"))) docs.push({ step: "script", name: "Script", url: fileUrl("w", "script.txt"), open: true });
    else if (filled(path.join(a, "script.txt"))) docs.push({ step: "script", name: "Your script", url: fileUrl("a", "script.txt"), open: true });
    if (filled(path.join(w, "STORYBOARD.md"))) docs.push({ step: "storyboard", name: "Storyboard", url: fileUrl("w", "STORYBOARD.md") });
    if (v) video = { url: fileUrl("w", v), name: path.basename(v) };
    if (!v && isFile(path.join(w, "build", "draft.mp4"))) draft = { url: fileUrl("w", "build/draft.mp4"), name: "draft.mp4" };
    const cap = ["caption.txt", "out/caption.txt"].find(f => filled(path.join(w, f)));
    if (cap) docs.push({ step: "video", name: "Caption", url: fileUrl("w", cap) });
  } else if (e.tool === "product-demo") {
    const pj = readJSON(path.join(w, "project.json"), {}), si = Math.max(0, DEMO_STAGES.indexOf(pj.stage)), film = demoFilm(w);
    const proof = isFile(path.join(w, "stills", "proof.png")), out = pj.state === "exported", plan = filled(path.join(w, "PLAN.md")) || isFile(path.join(w, "PLAN.json"));
    // directed: Plan is done once PLAN.md and the proof still are both there (the press stops there for the creator's OK)
    done = e.directed ? [si >= 1 || plan || proof || !!film || out, (plan && proof) || !!film || out, !!film || out, out]
      : [si >= 1 || proof || !!film || out, si >= 2 || proof || !!film || out, !!film || out, out];
    if (filled(path.join(a, "inspo.txt")) || ls(path.join(a, "inspo")).length) docs.push({ step: "study", name: "Your inspo", url: filled(path.join(a, "inspo.txt")) ? fileUrl("a", "inspo.txt") : fileUrl("a", "inspo/" + ls(path.join(a, "inspo"))[0]) });
    planView = demoPlan(w, fileUrl, e);
    if (plan && !planView && filled(path.join(w, "PLAN.md"))) docs.push({ step: "plan", name: "The plan", url: fileUrl("w", "PLAN.md"), open: true });
    if (filled(path.join(w, "record.md"))) { docs.push({ step: "study", name: "Working record", url: fileUrl("w", "record.md"), open: true }); docs.push({ step: "plan", name: "Working record", url: fileUrl("w", "record.md"), open: true }); }
    if (proof) docs.push({ step: "plan", name: "Proof still", url: fileUrl("w", "stills/proof.png"), image: true });
    if (filled(path.join(w, "review.json"))) docs.push({ step: "final", name: "Claude's review", url: fileUrl("w", "review.json") });
    if (film) { if (out) video = { url: fileUrl("w", film), name: path.basename(film) }; else draft = { url: fileUrl("w", film), name: path.basename(film) }; }
  } else {
    const fin = motionVideo(w, "final"), dr = motionVideo(w, "draft");
    done = [filled(path.join(w, "BRIEF.md")), filled(path.join(w, "STORYBOARD.md")), !!(dr || fin), !!fin];
    if (filled(path.join(w, "BRIEF.md"))) docs.push({ step: "brief", name: "Brief", url: fileUrl("w", "BRIEF.md"), open: true });
    if (filled(path.join(w, "STORYBOARD.md"))) docs.push({ step: "storyboard", name: "Storyboard", url: fileUrl("w", "STORYBOARD.md"), open: true });
    if (filled(path.join(w, "CUES.md"))) docs.push({ step: "storyboard", name: "Cues", url: fileUrl("w", "CUES.md") });
    if (filled(path.join(w, "DECISIONS.md"))) docs.push({ step: "final", name: "Decisions", url: fileUrl("w", "DECISIONS.md") });
    const sheet = newest(path.join(w, "stills"), ls(path.join(w, "stills")).filter(n => /sheet\.png$/i.test(n)))[0];
    if (sheet) docs.push({ step: "draft", name: "Contact sheet", url: fileUrl("w", "stills/" + sheet), image: true });
    if (dr) draft = { url: fileUrl("w", dr), name: path.basename(dr) };
    if (fin) video = { url: fileUrl("w", fin), name: path.basename(fin) };
  }
  // a figure reel: Character comes first, done once the picked character has its rig and pose sheet
  const tsteps = e.tool === "motion" && e.figure ? [["character", "Character"]].concat(t.steps) : t.steps;
  if (tsteps !== t.steps) done.unshift(!!e.character && charReady(e.character));
  if (filled(path.join(a, "brief.txt"))) docs.unshift({ step: tsteps[0][0], name: "What you asked for", url: fileUrl("a", "brief.txt") });
  // a pasted script shows once (the owner 2026-12-04: "why there's 2 script"): Wanted Reel already lists it, or Claude's copy of it, on Script
  else if (filled(path.join(a, "script.txt")) && !docs.some(d => d.step === "script")) docs.unshift({ step: tsteps[0][0], name: "Your script", url: fileUrl("a", "script.txt") });
  const covers = { ...t.covers, ...(e.tool === "product-demo" && e.directed && !e.approved ? { start: ["study", "plan"], use: ["study", "plan"] } : {}), character: ["character", "brief", "storyboard", "draft", "final"], pick: ["brief", "storyboard", "draft", "final"] };
  const covered = new Set(e.sent ? (e.sent.action === "note" ? [e.sent.step] : covers[e.sent.action === "next" ? e.sent.step : e.sent.action] || []) : []);
  const current = done.indexOf(false);
  const steps = tsteps.map(([sid, label], i) => ({ id: sid, label, status: done[i] ? "done" : covered.has(sid) ? "working" : i === current ? "ready" : "waiting" }));
  // a note sent on a finished step: working again until a newer file lands
  if (e.sent && e.sent.action === "note") { const s = steps.find(x => x.id === e.sent.step); if (s && s.status === "done" && !newerThan(w, e.sent.at)) s.status = "working"; }
  const p = readJSON(path.join(a, "progress.json"), null), byStep = Math.round(100 * done.filter(Boolean).length / done.length);
  const progress = p ? { pct: Math.max(byStep === 100 ? 100 : 0, Math.min(100, +p.pct || 0)), note: p.note || "", notes: (p.notes || []).slice(-6).reverse() } : { pct: byStep, note: "", notes: [] };
  return { id, tool: e.tool, name: t.name, format: e.format, style: e.style || null, mode: e.mode || "idea", language: brief.language || null,
    steps, current: current < 0 ? null : tsteps[current][0], complete: current < 0, docs, video, draft, progress, sent: e.sent || null, clypEdit: !!e.clypEdit,
    directed: !!e.directed, approved: !!e.approved, plan: planView, music: e.music || null,
    folder: e.tool === "motion" ? "Motion Studio/videos/" + e.work : e.tool === "product-demo" ? "Keyframes/workspace/projects/" + e.work : null, figure: !!e.figure, free: !!e.free, character: e.character ? charInfo(e.character) || { slug: e.character, name: e.character } : null };
}
// any file in the work folder written after a time (so a note's change shows once it lands)
function newerThan(w, at) {
  const t = Date.parse(at || 0) || 0; let hit = false;
  const walk = (d, depth) => { if (hit || depth > 2) return; for (const n of ls(d)) { const f = path.join(d, n); let s; try { s = fs.statSync(f); } catch { continue; } if (s.isDirectory()) { if (!/node_modules|frames/.test(n)) walk(f, depth + 1); } else if (s.mtimeMs > t + 1000 && /\.(mp4|md|txt|html)$/i.test(n)) { hit = true; return; } } };
  walk(w, 0); return hit;
}

// ---------- what Claude needs on every press (the line carries the whole brief)
function brief(studio, id, e) {
  const a = animDir(studio, id), w = workDir(studio, id, e), b = readJSON(path.join(a, "brief.json"), {});
  const kit = b.kit ? " " + kitLine(b.kit) : "";
  const prog = `python3 "${PROGRESS_TOOL}" "${a}" <pct> "<plain words>"`;
  const lang = b.language === "my" ? " BURMESE: write or check every Burmese word with the burmese skill (re-read SKILL.md + references/voice.md) and pass its check.py gate before voicing." : "";
  const input = e.mode === "footage" ? `The creator's own recording is the voice: ${b.source || "(see Clyp project.json source)"}; keep their words, transcribe with ElevenLabs Scribe.`
    : b.isScript ? `${a}/script.txt is the creator's pasted script: use it word for word.` : `${a}/brief.txt is what the creator wants a video about: ${e.tool === "motion" ? "plan it with Motion Studio's own skills below (never faceless-script, never Script Studio)" : "write the script from it with Wanted Reel's own guides/scripting.md (including the owner's additions: vault facts, a library hook, every line drawable), never faceless-script or Script Studio's flow"}.`;
  if (e.tool === "product-demo") {
    const ev = e.mode === "footage" ? `The creator's recording is the product evidence: ${b.source || "(see Clyp project.json source)"} (already in the project's brief.json recordings). If they talk in it, their own voice can be the narration (transcribe with ElevenLabs Scribe); otherwise narrate over it.`
      : b.isScript ? `${a}/script.txt is the creator's narration script: voice it word for word. Any product link in it is the product to study.`
      : `${a}/brief.txt is what the creator asked for (the product link, repo or app and the goal): study that product yourself.`;
    // the creator's own sound library on top of the pack's 260 (2026-12-05, the owner: "update this skill by sharing our sound effect library so it has more variety")
    const SFX = path.join(__dirname, "..", "library", "sfx"), sfxLine = isFile(path.join(SFX, "sfx-roles.json")) ? `SOUND EFFECTS: use the pack's 260 AND the creator's own library, ${SFX} (about 870 files; pools by kind in sfx-roles.json: tap, card-land, list-tick, ui-toggle, typing, counter, money, notify, popup, text-reveal, thump, stamp, paper, shutter, correct, negative, riser, drop, transform; the Drive pack files start "ds-"). ` +
      `Pick each sound for what moves at that moment, rotate files within a kind, never the same file twice within 0.8 s, peak about 3 dB under the voice, no whooshes, never the meme-* pools in a product film. Copy what you use into the project's source/public/audio/sfx and list them in record.md. ` : "";
    const inspoFiles = ls(path.join(a, "inspo")), inspoTxt = filled(path.join(a, "inspo.txt"));
    const inspo = inspoTxt || inspoFiles.length ? `INSPO from the creator: ${[inspoTxt ? `${a}/inspo.txt (links and what they like in each)` : "", inspoFiles.length ? `files in ${a}/inspo/ (${inspoFiles.join(", ")})` : ""].filter(Boolean).join("; ")}. ` +
      `Study each one for the decisions behind it (pace, type, colour, camera moves, how the product UI is shown, sound) and write in record.md which idea you take where. Learn the decision, never copy a layout, frames or anyone's assets. ` +
      `Look at a local video through a contact sheet (ffmpeg -i <file> -vf "fps=1,scale=360:-1,tile=6x4" -frames:v 1 <sheet>.png); read a link's page with WebFetch. A video link (TikTok, Instagram, YouTube, X, Vimeo): download it with yt-dlp into ${a}/inspo/ to watch AND listen (the owner 2026-12-05: "those sound effect are fire"; where downloads are blocked, work from the notes and sheets). ` +
      `Sound: note which sound lands on which kind of moment, how loud under the voice, the music bed and its drops, then rebuild that feel with the creator's own sound library (never the inspo's own audio, music or footage: not licensed). ` : "";
    return `AI ANIMATION · Product Demo (Clyp's AI animation tab; docs/ai-animation.md). A Keyframes pack: run every command from ${KF}. ` +
      `Read ${KF}/.agents/skills/product-demo/SKILL.md and follow it, with its references/keyframes.md for the project, render, review, check and export contracts. ` +
      `The project already exists, made by scripts/product-demo/project.mjs: ${w} (never make another one). ${ev} Shape: ${SHAPE_NAMES[e.format] || e.format}: build the composition at exactly that size. Language: ${b.language || "en"}.${lang} ` +
      (e.directed && !e.approved
        ? `DIRECTED (the creator asked to see the plan first: the skill's "explicit review request" case): THIS press stops after the plan. Do understand, conceive and prove only, then write the plan the creator reads as cards in the app (keep every text short and plain): ` +
          `${w}/PLAN.json = {"moment": one sentence, "beats": [{"t": "0-4", "picture": what the viewer sees, 8 words at most, "words": the words on screen, "vo": the exact narration line, "still": "plan/beat-01.png", "ref": "plan/ref-01.jpg" or null, "from": which inspo idea and why, 6 words at most, or ""}], "music": [three options], "look": one line, "sound": one line}. ` +
          `A picture for EVERY beat: plan/beat-NN.png, a rough key frame at half the film's size with the real layout, type and colours (a still, no motion; a quick composition render or an HTML screenshot; rough is fine). ` +
          `ref: when a beat borrows from an inspo video, save that moment from it: ffmpeg -ss <seconds> -i <inspo video> -frames:v 1 -vf scale=360:-2 plan/ref-NN.jpg. ` +
          `Music: three options that fit from the pack's licensed audio collection (references/audio.md, scripts/audio.py), your pick first, each {"id", "name", "why" (6 words), "file": "plan/music-N.m4a"} with the first 30 s saved by ffmpeg -t 30 -i <track> -c:a aac -b:a 160k plan/music-N.m4a. Never a commercial song. ` +
          `Also render stills/proof.png (one beat at full size), keep a short PLAN.md mirror for the record, move the phase to prove with progress.mjs, set progress 35 "Plan ready: read it and approve", then STOP. Never render renders/film.mp4 on this press. A note before approval changes the plan, its pictures and the still only, then stops again. `
        : e.directed ? `DIRECTED, PLAN APPROVED: the creator approved ${w}/PLAN.json (PLAN.md mirrors it).${e.music ? ` Music: the creator picked ${e.music.name} (${e.music.id}); use that track.` : " Music: your first option."} Build exactly that plan (plus any note sent with this press) with no more stops: produce and refine through renders/film.mp4, review.json, node scripts/check.mjs ${w} and node scripts/export.mjs ${w}. A later press (note) changes only what it asks, then renders, reviews and exports again. `
        : `NO STOPS (the owner 2026-12-04: AI templates run to the finished video without approvals): one press runs understand, conceive, prove, produce and refine through stills/proof.png, renders/film.mp4, review.json, node scripts/check.mjs ${w} and node scripts/export.mjs ${w}, without waiting for the creator; the phases are never approval gates. A later press (note / next) changes only what it asks, then renders, reviews and exports again. `) +
      inspo + sfxLine +
      `Keep record.md current and move the phase with node scripts/product-demo/progress.mjs ${w} <phase> "<next action>". Narration: the saved voice (references/setup.md); if none is saved, save ElevenLabs (its key is already in ${KF}/.env.local) without asking. Listen back: nothing said twice, no line cut short. Engine commands need the Bash sandbox off. ` +
      `Progress at every step: ${prog}.` + (kit ? `${kit} Use the kit's colours, fonts and logo for everything that is not the product's own UI.` : "");
  }
  if (e.tool === "wanted") return `AI ANIMATION · Wanted Reel (Clyp's AI animation tab; docs/ai-animation.md). Follow ~/.claude/skills/ai-video/SKILL.md exactly. ` +
    `Reel folder: ${w} (make it with reel.mjs new ${w} --style ${e.style || "<your pick>"}). ${input} Language: ${b.language || "en"}.${lang} ` +
    // AI templates run straight to the finished video (the owner 2026-12-04: "all the process go automatically until ready, and don't
    // wait for approval like talking head template. those ai template aren't"); the creator can still send notes after
    `NO STOPS: one press runs the whole reel in one go: script (${w}/script.txt), voice, storyboard, scenes, self-review and export, without waiting for the creator at any step; the reel lands in ${w}/out/. A later press (next / note) changes what is already made. ` +
    // the voice and its word timings come from OUR tool, not the skill's one-call tts.py (the owner 2026-12-04: eleven_v4 in one
    // call repeated whole lines and its own timestamps ran captions and scenes up to 16 s late; "update ours, not this skill")
    (e.mode === "footage" ? `Voice step: tts.py ${w} --provider file --audio <the recording>, then re-time the words on it: python3 "${VOICE_TOOL}" align ${w}/audio/vo.mp3 <a text file with the transcript> --words ${w}/build/words.json --index ${w}/build/word_index.txt --lang ${b.language || "en"}. `
      : `VOICE STEP (instead of tools/tts.py): python3 "${VOICE_TOOL}" make ${w} --script ${w}/script.txt --lang ${b.language || "en"} (Bash sandbox off). It voices in short chunks, redoes any chunk said twice or cut short, times every word on the final audio and must print PASS (every sentence end on a real pause, nothing said twice) before any scene is built. Run it ONCE in the background with no time limit (run_in_background, log to a file) and wait for it to exit: it reads 4 chunks at a time and takes a few minutes. Never restart it while it runs (a second copy refuses to start); if it really stopped, run it again and it keeps every finished chunk (the owner 2026-12-06: no stucking). `) +
    `If you change the voice later, run it again and then export --remix. ` +
    `Progress at every step: ${prog}.${kit} Licence: the reel stays in that folder; never copy the engine's code or library into Clyp.`;
  return `AI ANIMATION · Motion Studio (Clyp's AI animation tab; docs/ai-animation.md). Work in ${MOTION}: read its CLAUDE.md and STYLE.md first, then ` +
    `${MOTION}/.claude/skills/figure-studio/SKILL.md for figure reels or ${MOTION}/.claude/skills/motion-director/SKILL.md for anything else. ` +
    `Video folder: ${w}. Shape: ${e.format} (engine/render --format ${e.format}). ${input} Language: ${b.language || "en"}.${lang} ` +
    (b.isScript || e.mode === "footage" ? (e.free && e.mode !== "footage" ? "If the script has a voiceover, cue the motion on its words; if it is wordless or text only, time each text chunk and picture change to the storyboard. " : "Cue the motion on the voice's words. ") : "Only a topic: write the on-screen words yourself; no voiceover unless the creator asks. ") +
    `NO STOPS (the owner 2026-12-04: AI templates run to the finished video without approvals): one press does BRIEF.md + STORYBOARD.md (+ CUES.md), src/scene-v01.html, the stills contact sheet, a draft render, your own review and fixes, then the --final render, without waiting for the creator; the skills' own approval gates (figure-studio, motion-director) are skipped. A later press (note / next) changes what is already made. Never overwrite a version the creator has seen (copy to the next v). Engine commands need the Bash sandbox off. Any voiceover made from a script comes from python3 "${VOICE_TOOL}" make ${w} --script <the script file> --lang ${b.language || "en"} (never one long TTS call; it must PASS: sentence ends on real pauses, nothing said twice), and a recording gets its words timed with "${VOICE_TOOL}" align; cue on its build/words.json. Progress at every step: ${prog}.` + charLine(e) + freeLine(e) +
    (kit ? `${kit} The kit replaces STYLE.md's default palette and fonts for this video.` : "");
}

// one press on Clyp's own queue, the same line shape the Studio and the Keyframes templates write
function press(studio, id, action, extra) {
  const pdir = path.join(studio, "projects", id), st = readJSON(path.join(pdir, "state.json"), {});
  let last = 0; try { const L = fs.readFileSync(path.join(pdir, "handoff.jsonl"), "utf8").trim().split("\n"); last = +JSON.parse(L[L.length - 1]).seq || 0; } catch {}
  const line = { seq: Math.max(+st.seq || 0, last) + 1, project: id, stage: "animation", action, at: new Date().toISOString(), ...extra };
  const text = JSON.stringify(line).replace(/[\u2028\u2029\u0085]/g, c => "\\u" + c.charCodeAt(0).toString(16).padStart(4, "0"));
  fs.appendFileSync(path.join(pdir, "handoff.jsonl"), text + "\n");
  fs.appendFileSync(path.join(studio, "handoff.jsonl"), text + "\n");
  return line;
}
function note(studio, id, pct, text) { try { execFileSync("python3", [PROGRESS_TOOL, animDir(studio, id), String(pct), text], { timeout: 5000 }); } catch {} }
function motionFolder(title) { const base = slugOf(title) || "clyp-video"; let n = base, k = 1; while (fs.existsSync(path.join(MOTION, "videos", n))) n = base + "-" + (++k); return n; }
function body(req, max, cb) { let s = ""; req.on("data", d => { s += d; if (s.length > max) req.destroy(); }); req.on("end", () => { try { cb(JSON.parse(s || "{}")); } catch (err) { cb(null, err); } }); }

module.exports = function animRoute(req, res, p, isOwnPage, sendFile, studio) {
  if (!p.startsWith("/aurai/anim")) return false;
  const read = req.method === "GET" || req.method === "HEAD", own = () => { const o = req.headers.origin || req.headers.referer; return req.method === "POST" && o && isOwnPage(o); };
  let mm;
  if (p === "/aurai/anim" && read) {
    const m = mapRead();
    out(res, 200, { tools: Object.entries(TOOLS).map(([id, t]) => ({ id, name: t.name, what: t.what, tags: t.tags, formats: t.formats, installed: installed(id),
      steps: t.steps.map(([s, l]) => ({ id: s, label: l })), single: !!t.single, art: art(id, studio) ? `/aurai/anim/art/${id}.jpg` : null, video: clip(id, studio) ? `/aurai/anim/clip/${id}.mp4` : null,
      ...(t.formats.includes("16x9") && !t.single ? { artLf: art(id, studio, true) ? `/aurai/anim/art/${id}-lf.jpg` : null, videoLf: clip(id, studio, true) ? `/aurai/anim/clip/${id}-lf.mp4` : null } : {}) })),
      videos: Object.fromEntries(Object.entries(m.videos).map(([id, e]) => [id, { tool: e.tool }])) });
    return true;
  }
  if ((mm = p.match(/^\/aurai\/anim\/samples\/([\w-]+)$/)) && read) {
    out(res, 200, { items: samplesOf(mm[1], studio).map((f, i) => ({ src: `/aurai/anim/sample/${mm[1]}/${i}.mp4?t=${Math.round(fs.statSync(f).mtimeMs)}` })) }); return true;
  }
  if ((mm = p.match(/^\/aurai\/anim\/sample\/([\w-]+)\/(\d)\.mp4$/)) && read) {
    const f = samplesOf(mm[1], studio)[+mm[2]]; if (!f) { res.writeHead(404); res.end(); } else sendFile(req, res, f); return true;
  }
  // the Wanted Reel style samples the panel plays under "Best at" (the owner 2026-12-07: "i want to see the style")
  if ((mm = p.match(/^\/aurai\/anim\/style\/(classic|explainer3d|voxel)\.mp4$/)) && read) {
    const f = path.join(ART, "wanted-" + mm[1] + ".mp4");
    if (!isFile(f)) { res.writeHead(404); res.end(); } else sendFile(req, res, f); return true;
  }
  if ((mm = p.match(/^\/aurai\/anim\/(art|clip)\/(wanted|motion|product-demo)(-lf)?\.(jpg|mp4)$/)) && read) {
    const f = mm[1] === "art" ? art(mm[2], studio, !!mm[3]) : clip(mm[2], studio, !!mm[3]);
    if (!f) { res.writeHead(404); res.end(); } else sendFile(req, res, f); return true;
  }
  if ((mm = p.match(/^\/aurai\/anim\/f\/([\w-]+)\/(a|w)\/(.+)$/)) && read) {
    const e = mapRead().videos[mm[1]]; if (!e) { res.writeHead(404); res.end(); return true; }
    const base = mm[2] === "a" ? animDir(studio, mm[1]) : workDir(studio, mm[1], e), rel = decodeURIComponent(mm[3]), f = path.resolve(base, rel);
    const ok = /\.(mp4|m4a|jpe?g|png|webp|md|txt|json)$/i.test(f) && f.startsWith(base + path.sep) && !rel.split("/").some(s => s.startsWith(".")) && isFile(f);
    if (!ok) { res.writeHead(404); res.end(); return true; }
    if (/\.(md|txt)$/i.test(f)) { res.writeHead(200, { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-cache" }); res.end(fs.readFileSync(f)); return true; }
    sendFile(req, res, f); return true;
  }
  // ---------- the character library
  if (p === "/aurai/anim/chars" && read) {
    const client = String((new URL(req.url, "http://x")).searchParams.get("client") || "_all").replace(/[^\w-]/g, "").slice(0, 80);
    out(res, 200, { chars: charList(client), folder: CHARS }); return true;
  }
  if ((mm = p.match(/^\/aurai\/anim\/char\/([a-z0-9-]+)\/([\w.-]+)$/)) && read) {
    const f = path.join(charDir(mm[1]), mm[2]);
    if (!charOk(mm[1]) || !/\.(png|jpe?g|md)$/i.test(mm[2]) || !isFile(f)) { res.writeHead(404); res.end(); return true; }
    if (/\.md$/i.test(f)) { res.writeHead(200, { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-cache" }); res.end(fs.readFileSync(f)); return true; }
    sendFile(req, res, f); return true;
  }
  if (p === "/aurai/anim/chars") {
    if (!own()) { out(res, 403, { error: "no" }); return true; }
    body(req, 2e5, (b, err) => {
      try {
        if (!b) throw err || new Error("Bad request.");
        const name = String(b.name || "").replace(/\s+/g, " ").trim().slice(0, 40), fig = String(b.figure || "").replace(/\r\n?/g, "\n").trim();
        if (!name) return out(res, 400, { error: "Give the character a name first." });
        if (fig.length < 200 || !/^#/m.test(fig)) return out(res, 400, { error: "The character's FIGURE.md is missing or too short. Ask Character Studio to finish it." });
        if (fig.length > 60000) return out(res, 400, { error: "That FIGURE.md is too long." });
        const brands = (Array.isArray(b.brands) ? b.brands : [b.brands]).map(x => String(x || "").replace(/[^\w-]/g, "").slice(0, 80)).filter(x => x && x !== "_all").slice(0, 8);
        const slug = charSlug(name), d = charDir(slug);
        fs.mkdirSync(d, { recursive: true });
        fs.writeFileSync(path.join(d, "FIGURE.md"), fig + "\n");
        fs.writeFileSync(path.join(d, "meta.json"), JSON.stringify({ name, brands, about: String(b.about || "").trim().slice(0, 200), created: new Date().toISOString(), building: true, from: "Clyp Character Studio" }, null, 1));
        const vid = String(b.video || "").replace(/[^\w-]/g, ""), m = mapRead(), e = vid && m.videos[vid];
        if (e && e.figure && fs.existsSync(path.join(studio, "projects", vid))) {
          e.character = slug;
          note(studio, vid, 3, `${name} saved. Claude builds the rig and pose sheet, then writes the brief`);
          const line = press(studio, vid, "character", { tool: e.tool, folder: workDir(studio, vid, e), format: e.format, step: "character", note: brief(studio, vid, e) });
          e.sent = { action: "character", step: "character", at: line.at };
          mapWrite(m);
        }
        out(res, 200, { slug, character: charInfo(slug) });
      } catch (er) { out(res, 400, { error: String(er.message || er) }); }
    });
    return true;
  }
  if (p === "/aurai/anim/inspo") {
    // one inspo file (raw body), saved until the video starts; ?name= keeps its extension
    if (!own()) { out(res, 403, { error: "no" }); return true; }
    const raw = path.basename(String(new URL(req.url, "http://x").searchParams.get("name") || "")), ext = ((raw.match(INSPO_EXT) || [""])[0]).toLowerCase();
    if (!ext) { out(res, 400, { error: "Videos or pictures only (mp4, mov, webm, jpg, png, gif)." }); return true; }
    if ((+req.headers["content-length"] || 0) > INSPO_MAX) { out(res, 413, { error: "That file is too big (600 MB at most)." }); return true; }
    fs.mkdirSync(INSPO_TMP, { recursive: true });
    for (const n of ls(INSPO_TMP)) { try { const f = path.join(INSPO_TMP, n); if (Date.now() - fs.statSync(f).mtimeMs > 2 * 86400e3) fs.rmSync(f, { force: true }); } catch {} }   // never used: gone after 2 days
    const n = Date.now().toString(36) + "-" + Math.random().toString(36).slice(2, 7) + "-" + (raw.slice(0, -ext.length).replace(/[^\w-]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 40) || "inspo") + ext;
    const f = path.join(INSPO_TMP, n), ws = fs.createWriteStream(f); let got = 0, done = false;
    const fail = (code, msg) => { if (done) return; done = true; ws.destroy(); fs.rm(f, { force: true }, () => {}); out(res, code, { error: msg }); };
    req.on("data", d => { got += d.length; if (got > INSPO_MAX) { fail(413, "That file is too big (600 MB at most)."); req.destroy(); } });
    req.on("aborted", () => fail(400, "The upload stopped."));
    ws.on("error", () => fail(500, "Couldn't save that file."));
    ws.on("finish", () => { if (!done) { done = true; out(res, 200, { id: n, name: raw }); } });
    req.pipe(ws);
    return true;
  }
  if (p === "/aurai/anim/new") {
    if (!own()) { out(res, 403, { error: "no" }); return true; }
    body(req, 2e5, (b, err) => {
      try {
        if (!b) throw err || new Error("Bad request.");
        const t = TOOLS[b.tool]; if (!t) return out(res, 400, { error: "Unknown tool." });
        if (!installed(b.tool)) return out(res, 400, { error: t.name + " isn't installed on this Mac." });
        const text = String(b.text || "").replace(/\r\n?/g, "\n").trim();
        if (text.length < 12) return out(res, 400, { error: b.isScript ? "Paste the whole script first." : "Say what the video is about first." });
        if (text.length > 60000) return out(res, 400, { error: "That's too long for one video." });
        const format = t.formats.includes(b.format) ? b.format : t.formats[0], lang = langOf(text), d = new Date();
        const first = text.split("\n").find(l => l.trim()) || "";
        const title = String(b.title || "").trim().slice(0, 80) || first.split(/\s+/).slice(0, lang === "my" ? 4 : 6).join(" ").replace(/[.,!?;:၊။]+$/, "").slice(0, 60) || t.name + " " + d.toISOString().slice(0, 10);
        const base = slugOf(title) || b.tool + "-video"; let id = base, n = 1;
        while (fs.existsSync(path.join(studio, "projects", id))) id = base + "-" + (++n);
        const sdir = path.join(studio, "projects", id), a = path.join(sdir, "anim");
        fs.mkdirSync(a, { recursive: true });
        fs.writeFileSync(path.join(a, b.isScript ? "script.txt" : "brief.txt"), text + "\n");
        const style = b.tool === "wanted" && ["classic", "explainer3d", "voxel"].includes(b.style) ? b.style : null;
        const ins = b.tool === "product-demo" ? inspoSave(a, b) : {};
        fs.writeFileSync(path.join(a, "brief.json"), JSON.stringify({ tool: b.tool, title, format, style, isScript: !!b.isScript, language: lang, kit: kitClean(b.kit), ...ins, created: d.toISOString() }, null, 1));
        fs.writeFileSync(path.join(sdir, "project.json"), JSON.stringify({ id, title, source: null, batch: /^[\w-]{1,60}$/.test(String(b.batch || "")) ? String(b.batch) : null, created: d.toISOString(), script: true, anim: b.tool }, null, 1));
        fs.writeFileSync(path.join(sdir, "state.json"), JSON.stringify({ stages: { style: "done" }, seq: 0, turn: "claude", message: "Claude is starting your " + t.name + "…" }, null, 1));
        const figure = b.tool === "motion" && !!b.figure, free = b.tool === "motion" && !figure && !!b.free;
        const work = b.tool === "motion" ? motionFolder(title) : b.tool === "product-demo" ? (() => { try { return demoProject(studio, id, title, { text, isScript: !!b.isScript, format }); } catch (er) { fs.rmSync(sdir, { recursive: true, force: true }); throw er; } })() : null;
        const m = mapRead(), e = m.videos[id] = { tool: b.tool, format, style, mode: b.isScript ? "script" : "idea", at: Date.now(), work, ...(figure ? { figure: true } : {}), ...(free ? { free: true } : {}), ...(ins.directed ? { directed: true } : {}) };
        // a figure reel waits for its character: nothing goes to Claude until one is picked (or built)
        if (figure) { note(studio, id, 1, "Pick the character for this reel"); e.sent = null; mapWrite(m); return out(res, 200, { id, figure: true }); }
        note(studio, id, 2, b.tool === "product-demo" ? (b.isScript ? "Script saved. Claude studies the product next" : "Brief saved. Claude studies the product next") + (ins.directed ? ", then stops at the plan for you" : "") : b.tool === "motion" ? free ? "Script saved. Claude plans a picture for every line next" : (b.isScript ? "Script saved. Claude writes the brief and storyboard next" : "Idea saved. Claude writes the brief and storyboard next") : b.isScript ? "Script saved. Claude reads it next" : "Idea saved. Claude writes the script next");
        const line = press(studio, id, "start", { tool: b.tool, folder: workDir(studio, id, e), format, language: lang, note: brief(studio, id, e) });
        e.sent = { action: "start", step: null, at: line.at };
        mapWrite(m);
        out(res, 200, { id });
      } catch (er) { out(res, 400, { error: String(er.message || er) }); }
    });
    return true;
  }
  if (!(mm = p.match(/^\/aurai\/anim\/v\/([\w-]+)$/))) { out(res, 404, { error: "no" }); return true; }
  const id = mm[1];
  if (read) { const e = mapRead().videos[id]; out(res, 200, e ? videoState(studio, id, e) : { id, tool: null }); return true; }
  if (!own()) { out(res, 403, { error: "no" }); return true; }
  if (!fs.existsSync(path.join(studio, "projects", id))) { out(res, 404, { error: "That video isn't in Clyp." }); return true; }
  body(req, 2e4, (b, err) => {
    try {
      if (!b) throw err || new Error("Bad request.");
      const m = mapRead(); let e = m.videos[id];
      if (b.action === "leave") { delete m.videos[id]; mapWrite(m); return out(res, 200, { id, tool: null }); }
      if (b.action === "use") {
        // a video with footage picks Wanted Reel or Motion Studio on Style: its own recording becomes the voice
        const t = TOOLS[b.tool]; if (!t) return out(res, 400, { error: "Unknown tool." });
        if (!installed(b.tool)) return out(res, 400, { error: t.name + " isn't installed on this Mac." });
        const clyp = readJSON(path.join(studio, "projects", id, "project.json"), {});
        const src = [clyp.source, path.join(studio, "projects", id, "media", "cam_full.mp4"), path.join(studio, "projects", id, "proxy.mp4")].find(f => f && isFile(f)) || null;
        if (!src) return out(res, 400, { error: "This video has no recording yet. Use the AI animation tab on Templates to start from an idea or a script." });
        const stg = (readJSON(path.join(studio, "projects", id, "state.json"), {}).stages) || {};
        const a = animDir(studio, id); fs.mkdirSync(a, { recursive: true });
        const format = t.formats.includes(b.format) ? b.format : t.formats[0];
        const ins = b.tool === "product-demo" ? inspoSave(a, b) : {};
        fs.writeFileSync(path.join(a, "brief.json"), JSON.stringify({ tool: b.tool, title: clyp.title || id, format, source: src, isScript: false, language: null, kit: kitClean(b.kit), ...ins, created: new Date().toISOString() }, null, 1));
        const fstyle = b.tool === "wanted" && ["classic", "explainer3d", "voxel"].includes(b.style) ? b.style : null;   // the style picked on the panel (the owner 2026-12-04: "make sure all the select get send")
        const work = b.tool === "motion" ? motionFolder(clyp.title || id) : b.tool === "product-demo" ? demoProject(studio, id, clyp.title || id, { recordings: [src], format }) : null;
        e = m.videos[id] = { tool: b.tool, format, style: fstyle, mode: "footage", at: Date.now(), work, ...(ins.directed ? { directed: true } : {}),
          ...(Object.keys(stg).some(k => k !== "style" && stg[k] === "done") ? { clypEdit: true } : {}) };
        note(studio, id, 2, b.tool === "product-demo" ? "Claude watches your recording first" : "Claude listens to your recording first");
      } else if (!e) return out(res, 400, { error: "Pick Wanted Reel or Motion Studio first." });
      if (b.action === "pick") {
        // the reel's character: the brief goes to Claude now (after one rig build if the character has none yet)
        if (!e.figure) return out(res, 400, { error: "This video isn't a figure reel." });
        const slug = String(b.character || "");
        if (!charOk(slug) || !isFile(path.join(charDir(slug), "FIGURE.md"))) return out(res, 400, { error: "That character isn't in the library any more." });
        if (e.character && e.character !== slug && filled(path.join(workDir(studio, id, e), "BRIEF.md"))) return out(res, 400, { error: "The brief is already written with another character. Start a new video to use this one." });
        e.character = slug;
        const act = charReady(slug) ? "pick" : "character", nm = (charInfo(slug) || {}).name || slug;
        note(studio, id, 3, act === "pick" ? `${nm} picked. Claude writes the brief and storyboard next` : `${nm} picked. Claude builds the rig and pose sheet first, then the brief`);
        const line = press(studio, id, act, { tool: e.tool, folder: workDir(studio, id, e), format: e.format, step: "character", note: brief(studio, id, e) });
        e.sent = { action: act, step: "character", at: line.at };
        mapWrite(m);
        return out(res, 200, videoState(studio, id, e));
      }
      if (e.figure && !e.character && b.action !== "note") return out(res, 400, { error: "Pick the character first." });
      if (!["use", "next", "note"].includes(b.action)) return out(res, 400, { error: "Unknown press." });
      if (e.directed && !e.approved && b.action === "next" && ["film", "final"].includes(String(b.step || ""))) e.approved = true;   // "Looks good, make the film"
      if (e.tool === "product-demo" && b.music) { const pl = readJSON(path.join(workDir(studio, id, e), "PLAN.json"), {}); const mu = (pl.music || []).find(x => x && String(x.id) === String(b.music)); if (mu) e.music = { id: String(mu.id).slice(0, 60), name: String(mu.name || mu.id).slice(0, 60) }; }
      const extra = { tool: e.tool, folder: workDir(studio, id, e), format: e.format, note: brief(studio, id, e) };
      if (b.step) extra.step = String(b.step).slice(0, 40);
      if (b.action === "note") { const n = String(b.note || "").trim().slice(0, 4000); if (!n) return out(res, 400, { error: "Write the change first." }); extra.change = n;
        // one note, one fix (the owner 2026-12-17: "when I give one piece of feedback, it's just changing the entire video ... do not waste tokens")
        extra.scope = "ONE NOTE, ONE FIX: change only what the note names; keep every other scene, the script, voice, captions, timing and sound as made. Re-render only the touched scenes and join them into the made video at the same cut points; render it all again only when the note changes every scene. Short progress notes and reply."; }
      const line = press(studio, id, b.action, extra);
      e.sent = { action: b.action, step: extra.step || null, at: line.at };
      mapWrite(m);
      out(res, 200, videoState(studio, id, e));
    } catch (er) { out(res, 400, { error: String(er.message || er) }); }
  });
  return true;
};
module.exports.TOOLS = TOOLS;
// what job-status.js needs to know about one AI animation video (null: not one of ours). owed = a step Claude is on now.
// job-status.js retry: a press sent again gets today's brief (the old one may still say "stop after the script")
module.exports.refresh = function refresh(studio, line) {
  if (!line || line.stage !== "animation" || !line.note) return line;
  const e = mapRead().videos[line.project]; if (!e || !TOOLS[e.tool]) return line;
  try { return { ...line, note: brief(studio, line.project, e) }; } catch { return line; }
};
module.exports.describe = function describe(studio, id) {
  const e = mapRead().videos[id]; if (!e || !TOOLS[e.tool]) return null;
  const v = videoState(studio, id, e); if (!v) return null;
  const p = readJSON(path.join(animDir(studio, id), "progress.json"), null), at = p && p.at ? Date.parse(p.at) : NaN;
  let act = 0; const w = workDir(studio, id, e);
  for (const d of [w, path.join(w, "out"), path.join(w, "build"), path.join(w, "renders"), animDir(studio, id)]) for (const n of ls(d)) { try { act = Math.max(act, fs.statSync(path.join(d, n)).mtimeMs); } catch {} }
  return { kind: "anim:" + e.tool, pct: v.progress.pct, progressAt: isNaN(at) ? null : at, activityAt: act || null,
    owed: !v.complete && v.steps.some(s => s.status === "working"), done: v.complete, appRunning: null, failed: null };
};
