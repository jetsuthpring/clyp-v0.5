// sort-api.js — "Sort my footage" for AURAi (aura-ui). Ported from old AURAi's sort.ts (the owner 2026-11-01, after Yanny Studio's
// sorting reel: "the user gonna has lots of random footage that are not organize so we organize them"), brought into this
// package 2026-11-09: "go to our old aurai broll organization skill how it works and put to ours. make a button for that so
// we plan out their footage well if they upload it".
//
// One Sort button on a messy folder on this Mac. Two steps:
//   1. SCAN     every file is looked at (3 frames a clip: start, middle, end) and gets a plan: a folder, a new name, a
//               one-line description and 2-4 tags. Nothing is written yet. The live view shows the plan filling up; then
//               the plan table: every row editable (name + folder), possible duplicates flagged.
//   2. SORT IT  only when the creator presses it: the plan is written as a NEW folder next to the old one
//               ("<folder> – sorted"), with rename-log.csv (every file traceable back) and index.md. The originals are
//               never moved, renamed or deleted: every sorted file is an APFS clone (cp -c: instant, no extra space),
//               else a hard link, else a copy. The sorted B-roll then goes into the creator's B-roll library
//               (library/broll-sorted) with its descriptions, so Visuals can offer it in their edits.
//
// the owner's B-roll method: B-roll names are place_action (lower case, words in a part joined by hyphens,
// "kitchen_pouring-coffee.mov", "_2" when taken, the original extension); B-roll sub-folders by PLACE, read from the
// frames; talking-head clips kept out of B-roll in their own folder; the creator's own folder names win.
//
// Cheap and local first: ffprobe; tools/sort_look.swift (Apple Vision + SoundAnalysis: faces, scene labels, text on
// screen, a perceptual hash, speech vs music); a quick hash for exact duplicates. Then Claude (the creator's own plan,
// `claude -p`, Sonnet, read-only) looks at up to 8 files on one numbered sheet to write place, action, description, tags.
//
// Routes (all under /aurai/sort): GET / · POST /start · GET /count?folder= · POST /pick · GET /find?name= ·
// GET /<id> · GET /<id>/events (server-sent events) · GET /<id>/th/<n> · POST /<id>/stop · POST /<id>/apply · POST /<id>/reveal ·
// GET|POST /<id>/grade · POST /<id>/grade/stop (colour grade the sorted folder's log clips)
// POST /<id>/remove {ns, off} (a clip the creator doesn't want used) · POST /<id>/recheck · POST /<id>/recheck/stop (look again at
// the clips the scan couldn't see)
"use strict";
const { spawn } = require("child_process");
const fs = require("fs"), path = require("path"), os = require("os"), crypto = require("crypto");

const ROOT = __dirname, PKG = path.join(ROOT, "..");
const DIR = path.join(ROOT, ".data", "sort");
const BIN = path.join(DIR, "bin", "sort_look");
const SWIFT = path.join(ROOT, "tools", "sort_look.swift");
const SHEET = path.join(ROOT, "tools", "sort_sheet.py");
const FEED = path.join(ROOT, "tools", "sorted_broll.py");
const LIB = path.join(PKG, "library", "broll-sorted");
const LINKED = path.join(PKG, "library", "broll-linked");     // Sort footage from a Drive link: remembered, never copied
const H = os.homedir();
const pick = (...xs) => xs.find(x => { try { return fs.existsSync(x); } catch { return false; } });
const FFMPEG = pick(path.join(H, ".local/bin/ffmpeg"), "/opt/homebrew/bin/ffmpeg", "/usr/local/bin/ffmpeg") || "ffmpeg";
const FFPROBE = pick(path.join(H, ".local/bin/ffprobe"), "/opt/homebrew/bin/ffprobe", "/usr/local/bin/ffprobe") || "ffprobe";
const CLAUDE = process.env.CLAUDE_BIN || pick(path.join(H, ".local/bin/claude"), "/opt/homebrew/bin/claude", "/usr/local/bin/claude") || "claude";
const PY = pick(path.join(PKG, ".studio-data/.venv/bin/python3")) || "python3";
const EMPTY_MCP = path.join(DIR, "empty-mcp.json");
// "Colour grade log clips" on a sorted folder (the owner 2026-11-20: "a button where i can let the ai go and color grade the ones that
// arent yet ... in free time i will just click it ... so once we start working everything is set"): the editing engine's
// log_grade.py grades every ungraded log clip (DJI D-Log M / D-Log, S-Log3, other flat log) IN PLACE in the sorted folder, the
// log clip kept in "Log originals/", and writes .colour-grade.json there (the check marks this page shows).
const LOG_GRADE = pick(path.join(PKG, ".claude/skills/edit-studio/scripts/log_grade.py"), path.join(PKG, "skills/edit-studio/scripts/log_grade.py"));

const VIDEO = /\.(mp4|mov|m4v|mkv|webm|avi|mts|m2ts|3gp|mpg|mpeg|wmv|flv|hevc|insv|lrv)$/i;
const PHOTO = /\.(jpe?g|png|heic|heif|webp|gif|tiff?|bmp|avif|dng|arw|cr2|cr3|nef|raf|orf|rw2)$/i;
const AUDIO = /\.(mp3|m4a|wav|aac|aiff?|flac|ogg|opus|caf|wma|amr)$/i;
const SKIP_DIR = /\.(app|photoslibrary|fcpbundle|lrdata|lrcat-data|imovielibrary|tvlibrary|musiclibrary|bundle|framework|drp|dra)$/i;
// An app's own working folders inside the picked folder are never footage (the owner 2026-12-13, a friend sorted CapCut's folder: "its
// showing wrong number such as 50k photo": CapCut's caches, stickers and effect thumbnails counted as 33,234 photos and the scan
// stopped at its 50,000-file limit). Their sub-folders are skipped, and so are pictures under 20 KB (icons and thumbnails).
const SKIP_INNER = /^(caches?|cache ?data|code ?cache|gpu ?cache|thumbnails?|thumbs|tmp|temp|logs?|crash ?reports?|node_modules|user ?data|effects?|stickers?|fonts?|filters?|transitions?|\.?trash|__macosx)$/i;
const TINY_PHOTO = 20 * 1024;
const WALK_MAX = 50000;

// ---------- in use (the owner 2026-12-13: "make the in use icon so that we can tell claude to use this or that folder when editing,
// sometime we might use multiple folder allow, or sometime we might turn just one on"): every sorted folder is in use until
// it's switched off here. library/.sorted-in-use.json {"off": [<the sort's folder in the B-roll library>]}; the picture search
// (library/brain/brain/search.py) leaves out every clip inside a folder on that list. Nothing is re-indexed or deleted.
const USE_FILE = path.join(PKG, "library", ".sorted-in-use.json");
const offList = () => { try { const o = JSON.parse(fs.readFileSync(USE_FILE, "utf8")); return Array.isArray(o.off) ? o.off.filter(x => typeof x === "string") : []; } catch { return []; } };
// real paths on both sides: a sort saved under an older link to the same folder (~/the owner's folders/clip-finder/… is
// ~/software/Clip Finder/…) is still in the library, so its In use switch shows (the owner 2026-12-15). Only the parent is resolved:
// the folder itself may be a link to a drive that isn't plugged in.
const real = p => { try { return fs.realpathSync(p); } catch { return p; } };
const libOf = j => j.link ? (j.out && (j.out.startsWith(LINKED + path.sep) || real(path.dirname(j.out)) === real(LINKED)) ? j.out : "") : (j.libDir || "");
const inUse = j => { const d = libOf(j); return d ? !offList().includes(d) : null; };   // null: nothing of it in the library
// Remove from the list (the owner 2026-12-15): the folder leaves Sort footage and Claude stops using its clips (switched off, as above).
// Nothing is deleted: the footage, the sorted copy and the library stay on disk. A sort still running is stopped first by the creator.
function forget(j) {
  if (j.status === "scanning" || j.status === "writing") return { error: "This folder is still being sorted. Press Stop first." };
  if (libOf(j)) setInUse(j, false);
  j.hidden = true; save(j);
  return { ok: true };
}
function setInUse(j, on) {
  const d = libOf(j); if (!d) return { error: "This sort has no B-roll in your library, so there's nothing to switch." };
  const off = offList().filter(x => x !== d); if (!on) off.push(d);
  fs.mkdirSync(path.dirname(USE_FILE), { recursive: true }); fs.writeFileSync(USE_FILE, JSON.stringify({ off }, null, 1));
  return { ok: true, use: !!on };
}

// ---------- small helpers ----------
const sleep = ms => new Promise(r => setTimeout(r, ms));
const sh = (cmd, args, timeout = 120000, opts = {}) => new Promise(res => {
  let p; try { p = spawn(cmd, args, { env: { ...process.env, CLANG_MODULE_CACHE_PATH: path.join(DIR, "mc"), ...(opts.env || {}) }, cwd: opts.cwd }); }
  catch (e) { return res({ code: 1, out: "", err: String(e) }); }
  let out = "", err = "";
  p.stdout.on("data", d => { out += d; }); p.stderr.on("data", d => { err += d; });
  const t = setTimeout(() => p.kill("SIGKILL"), timeout);
  p.on("close", code => { clearTimeout(t); res({ code: code == null ? 1 : code, out, err }); });
  p.on("error", e => { clearTimeout(t); res({ code: 1, out, err: String(e) }); });
});
const jsonLines = s => s.split("\n").map(l => { try { return JSON.parse(l); } catch { return null; } }).filter(Boolean);
async function pool(xs, n, f) {
  let i = 0; await Promise.all(Array.from({ length: Math.min(n, xs.length) }, async () => { while (i < xs.length) { const k = i++; await f(xs[k], k); } }));
}
const clean = (s, n = 70) => String(s == null ? "" : s).replace(/[\/\\:*?"<>|\n\r\t]+/g, " ").replace(/\s+/g, " ").trim().slice(0, n).replace(/[ ,.–-]+$/, "");
const cap = s => s ? s[0].toUpperCase() + s.slice(1) : s;
/** one part of a B-roll name: lower case, its words joined by hyphens ("pouring coffee" → "pouring-coffee") */
const slug = s => String(s == null ? "" : s).toLowerCase().replace(/&/g, " and ").replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 40);
const ham = (a, b) => { if (!a || !b) return 64; let x = BigInt("0x" + a) ^ BigInt("0x" + b), n = 0; while (x) { n += Number(x & 1n); x >>= 1n; } return n; };
const exists = p => { try { return fs.existsSync(p); } catch { return false; } };
const isDir = p => { try { return fs.statSync(p).isDirectory(); } catch { return false; } };

/** the Vision + SoundAnalysis tool, built once from tools/sort_look.swift (about a minute the very first time) */
let building = null;
function ensureTool() {
  try { if (exists(BIN) && fs.statSync(BIN).mtimeMs >= fs.statSync(SWIFT).mtimeMs) return Promise.resolve(true); } catch {}
  return building = building || (async () => {
    fs.mkdirSync(path.dirname(BIN), { recursive: true });
    const r = await sh("swiftc", ["-O", "-module-cache-path", path.join(DIR, "mc"), SWIFT, "-o", BIN], 600000);
    building = null;
    if (r.code) console.error("sort_look build failed:", r.err.slice(-600));
    return r.code === 0;
  })();
}

/** size + three 1 MB samples: identical files match, and a 20 GB clip is read in milliseconds */
function quickHash(p, size) {
  const h = crypto.createHash("sha1"); h.update(String(size));
  const M = 1 << 20, fd = fs.openSync(p, "r");
  try {
    const at = size <= 3 * M ? [0] : [0, Math.floor(size / 2) - M / 2, size - M];
    for (const a of at) { const n = size <= 3 * M ? size : M, b = Buffer.alloc(n); fs.readSync(fd, b, 0, n, a); h.update(b); }
  } finally { fs.closeSync(fd); }
  return h.digest("hex");
}

// ---------- what Vision's labels mean (no AI) ----------
const GENERIC = new Set(["outdoor", "indoor", "structure", "material", "textile", "wood_processed", "raw_glass", "conveyance", "portal", "container", "people", "adult", "land",
  "cord", "machine", "consumer_electronics", "recreation", "entertainer", "teen", "child", "clothing", "apparel", "sky", "plant", "document", "screenshot", "art", "liquid",
  "water_body", "road_other", "housewares", "equipment", "tool", "furniture", "paper", "cardboard_box", "decoration", "shelf", "blue_sky"]);
/** the place a frame shows, from Vision's scene labels: only a fallback, Claude reads the real place from the frames */
const PLACES = [[/kitchen|stove|oven/, "kitchen"], [/stadium|sports_field|soccer|football|turf|goal|athletic_field/, "pitch"], [/gym|dumbbell|treadmill|barbell|weight/, "gym"],
  [/desk|office|computer|laptop|keyboard|monitor/, "desk"], [/bedroom|bed$/, "bedroom"], [/living_room|sofa|couch/, "living-room"], [/restaurant|cafe|dining|coffee/, "cafe"],
  [/street|road|sidewalk|crosswalk|traffic/, "street"], [/city|skyscraper|building|architecture|bridge/, "city"], [/beach|shore|ocean|sea/, "beach"], [/forest|woods|tree/, "forest"],
  [/mountain|hill|cliff/, "hills"], [/car|vehicle|automobile/, "car"], [/park|garden|grass|lawn|field/, "park"], [/sky|cloud|sunset|sunrise/, "sky"], [/microphone|studio/, "studio"]];
const GROUPS = [
  ["Football", /soccer|football|stadium|sports_field|goal|ball|turf|jersey|athlet|sport/],
  ["Food & drinks", /food|meal|dish|drink|coffee|tea|cup|beverage|dessert|fruit|vegetable|bread|restaurant|cafe|dining|cook|wine|beer|bottle/],
  ["Nature", /tree|forest|mountain|beach|sea|ocean|lake|river|sunset|sunrise|flower|garden|grass|field|hill|cloud|snow|waterfall|landscape|park/],
  ["City & travel", /city|street|building|road|car|vehicle|traffic|architecture|bridge|skyscraper|train|airport|airplane|bus|motorcycle|bicycle|temple|tower/],
  ["Home & work", /room|interior|sofa|couch|bed|desk|office|computer|laptop|monitor|keyboard|phone|book|lamp|window|door|cabinet|kitchen/],
  ["People", /selfie|portrait|face|crowd|group|friend|wedding|party|people|adult|child|baby|microphone|singer|performance/],
];
const pretty = id => id.replace(/_other$/, "").replace(/_/g, " ");
const allLabels = L => {
  const m = new Map();
  for (const v of L.vis) for (const [id, c] of v.labels || []) m.set(id, Math.max(m.get(id) || 0, c));
  return [...m].sort((a, b) => b[1] - a[1]);
};
function localPlace(labels) {
  for (const [id, c] of labels) { if (c < .15) break; for (const [re, p] of PLACES) if (re.test(id)) return p; }
  return "";
}
function localGroup(labels) {
  const score = new Map();
  for (const [id, c] of labels) for (const [g, re] of GROUPS) if (re.test(id)) { score.set(g, (score.get(g) || 0) + c); break; }
  const best = [...score].sort((a, b) => b[1] - a[1])[0];
  return best && best[1] >= .25 ? best[0] : "Other";
}
const localTags = labels => labels.filter(([id, c]) => c >= .2 && !GENERIC.has(id)).map(([id]) => pretty(id)).filter((w, i, a) => a.indexOf(w) === i).slice(0, 4);
/** a name the creator gave the file themselves ("Coach interview final.mov"), not a camera's ("C0210", "IMG_4411", a hash) */
const meaningful = stem => /[a-z]{3,}/i.test(stem) && !/^(img|dsc|mvi|gopr|gp|vid|pxl|dji|c\d{3}|screenshot|screen shot|photo_|video_|\d)/i.test(stem) && !/^[0-9a-f]{10,}$/i.test(stem);

/** "Training, Matches, Behind the scenes" → words to match against what a file is */
const SYN = { song: "music", songs: "music", tunes: "music", beats: "music", track: "music", sfx: "sound", sounds: "sound", effects: "sound",
  voice: "voice", memo: "voice", memos: "voice", selfie: "talking", selfies: "talking", talk: "talking", vlog: "talking", interview: "talking", screens: "screenshot",
  screenshots: "screenshot", pics: "photo", pictures: "photo", photos: "photo", images: "photo", clips: "b-roll", broll: "b-roll", food: "food", cafe: "food",
  cafes: "food", meals: "food", soccer: "football", matches: "football", match: "football", games: "football", pitch: "football" };
const toks = s => s.toLowerCase().replace(/&/g, " ").split(/[^a-z0-9-]+/).filter(w => w.length > 2 && !["and", "the", "with", "for", "my"].includes(w)).map(w => SYN[w] || SYN[w.replace(/s$/, "")] || w.replace(/s$/, ""));
function matchCustom(custom, words) {
  const have = new Set(toks(words)); let best = "", n = 0;
  for (const c of custom) { const k = toks(c).filter(w => have.has(w)).length; if (k > n) { n = k; best = c; } }
  return best;
}

// ---------- a shared Google Drive folder link (old AURAi's drive_sync.py --list, the owner 2026-10-31: "don't download it…
// pull only the relevant one", 2026-11-09: "link dont download them all ... how we make it remember and sort it") ----------
// The folder must be shared "anyone with the link": its public folder view lists every file (no sign-in, no key). Each
// clip is then read straight from Drive with byte-range seeks (3 frames and 15 s of sound: a few MB, not the file), and
// "Sort it" REMEMBERS the plan in the B-roll library (library/broll-linked) instead of copying anything. A clip comes to
// this Mac only when an edit uses it (library/brain/brain/remote.py).
const DRIVE_DL = id => `https://drive.usercontent.google.com/download?id=${id}&export=download&confirm=t`;
// Two ways to sort a Drive folder (the owner 2026-11-09: "make two options available ... both should work well with our editing
// system"). Reading clips straight from Drive counts every read as a download, and a public file that is read too often
// gets "Quota exceeded" for a day, so:
//   download: each file comes down ONCE into library/drive-downloads/<folder name>/, then it is sorted exactly like a folder
//             on this Mac (three frames + sound per clip: the most accurate), and the sorted B-roll joins the library;
//   scan:     nothing is downloaded. Claude looks at Drive's own preview picture of each file (it doesn't use the file's
//             download allowance); "Sort it" remembers the plan, and an edit downloads only the clip it uses.
const DRIVE_TH = id => `https://drive.google.com/thumbnail?id=${id}&sz=w640`;
const DOWNLOADS = path.join(PKG, "library", "drive-downloads");
const isLink = s => /drive\.google\.com\/.*(folders\/|id=)[\w-]{20,}/.test(String(s || ""));
const driveId = s => { const m = /folders\/([\w-]{20,})/.exec(s) || /id=([\w-]{20,})/.exec(s); return m ? m[1] : ""; };
const unesc = t => String(t).replace(/&amp;/g, "&").replace(/&#39;/g, "'").replace(/&quot;/g, '"').replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&#(\d+);/g, (m, n) => String.fromCharCode(+n));
async function driveEntries(fid) {
  const r = await fetch(`https://drive.google.com/embeddedfolderview?id=${fid}`, { headers: { "User-Agent": "Mozilla/5.0 (Macintosh) AURAi-drive" } });
  if (!r.ok) throw new Error("Drive didn't open that folder. Is it shared “anyone with the link”?");
  const html = await r.text(), out = [], title = (/<title>([^<]*)<\/title>/.exec(html) || [])[1] || "";
  for (const m of html.matchAll(/<div class="flip-entry"([\s\S]*?)<\/a>/g)) {
    const href = /href="([^"]+)"/.exec(m[1]), name = /flip-entry-title">([^<]+)</.exec(m[1]); if (!href || !name) continue;
    const h = unesc(href[1]), n = unesc(name[1]).trim();
    if (h.includes("/folders/")) out.push({ kind: "folder", id: h.split("/folders/")[1].split("?")[0], name: n });
    else if (h.includes("/file/d/")) out.push({ kind: "file", id: h.split("/file/d/")[1].split("/")[0], name: n });
  }
  return { title: unesc(title).replace(/\s*[-–]\s*Google Drive\s*$/, "").trim(), out };
}
async function driveList(link, max = 5000, onFound = null) {
  const fid = driveId(link); if (!fid) throw new Error("That isn't a Google Drive folder link.");
  const files = []; let name = "";
  const go = async (id, rel, depth) => {
    if (onFound) onFound(files.length, rel || "");
    const e = await driveEntries(id); if (!depth) name = e.title;
    for (const x of e.out) { if (files.length >= max) return;
      const p = rel ? `${rel}/${x.name.replace(/\//g, "-")}` : x.name.replace(/\//g, "-");
      if (x.kind === "folder") { if (depth < 8) await go(x.id, p, depth + 1); } else files.push({ id: x.id, rel: p }); }
  };
  await go(fid, "", 0);
  if (!files.length) throw new Error("No files found. Share the folder as “anyone with the link” and try again.");
  return { fid, name: name || "Drive folder", files: files.sort((a, b) => a.rel.localeCompare(b.rel)) };
}

// ---------- jobs ----------
const jobs = new Map(), subs = new Map();
let current = null;
const emit = (j, e) => { j.beat = Date.now(); for (const f of subs.get(j.id) || []) try { f(e); } catch {} };
// live progress for the page (the owner 2026-11-21: "show the progess for this as well so i can see it working or not"):
// j.phase = the step it is on, j.phases = when each step began, j.cur = the file being worked on now, j.beat = last activity
const step = (j, phase, cur) => { j.phase = phase; if (cur !== undefined) j.cur = cur; j.beat = Date.now(); j.phases = j.phases || {}; if (!j.phases[phase]) j.phases[phase] = Date.now(); };
const jobFile = id => path.join(DIR, id, "job.json");
const save = j => { try { fs.writeFileSync(jobFile(j.id), JSON.stringify(j)); } catch {} };
function load(id, auto = false) {
  if (!/^s[a-z0-9]+$/.test(id)) return null;
  if (jobs.has(id)) return jobs.get(id);
  try {
    const j = JSON.parse(fs.readFileSync(jobFile(id), "utf8"));
    if (j.status === "scanning" || j.status === "writing") {
      const was = j.status; j.cut = was; j.status = "stopped"; jobs.set(id, j);
      const fresh = Date.now() - (j.runAt || j.started || 0) < 24 * 3600e3;
      if (Date.now() - (j.runAt || 0) > 15 * 60e3) j.autoResumes = 0;   // it ran a good while since the last pick-up: count afresh
      if (auto && was === "scanning" && fresh && (j.autoResumes || 0) < 3 && !(current && ["scanning", "writing"].includes((jobs.get(current) || {}).status))) {
        j.autoResumes = (j.autoResumes || 0) + 1; resume(j, `The app restarted while this folder was being sorted, so it picked it up again by itself (try ${j.autoResumes} of 3).`);
      } else if (was === "writing") { j.status = "review"; j.stopWhy = "The app restarted while it was writing the sorted folder. Press Sort it to write it again (a fresh folder; nothing is lost)."; save(j); }
      else { j.stopWhy = auto && was === "scanning" && fresh ? "The app restarted while this folder was being sorted, 3 times now. Press Try again to carry on (files already downloaded are kept)." : "The app restarted while this folder was being sorted. Press Try again to carry on (files already downloaded are kept)."; save(j); }
    }
    // Clyp moved from ~/Clyp to ~/Clyp (2026-11-21): an older sort still pointed into the old folder
    for (const k of ["out", "libDir"]) if (typeof j[k] === "string" && j[k].includes("/Clyp/")) j[k] = j[k].replace(/^.*\/Clyp\//, PKG + "/");
    if (j.re) { j.re = null; j.status = j.status === "stopped" ? "review" : j.status; }   // the app restarted during "Check them again"
    // a Drive sort from before the 2026-11-09 fix guessed the clips it couldn't see into "Indoors" (desc "B-roll", no picture):
    // they show as not checked, so the creator sees what Clyp really looked at (the owner 2026-11-26: "see if their footage is sort it
    // out well or not yet")
    if (j.status === "review") for (const it of j.items || []) {
      if (!it.drive || it.thumb || !(it.kind === "video" || it.kind === "photo") || !it.folder || ["Couldn't check", "Duplicates"].includes(it.folder)) continue;
      Object.assign(it, { was: it.folder, folder: "Couldn't check", file: path.basename(it.rel), label: "unseen", desc: "Couldn't read this file from Drive", tags: [] });
    }
    jobs.set(id, j); return j;
  } catch { return null; }
}
/** the same sort again from the top (a restart cut it off, the owner pressed Try again, or it failed): files already downloaded stay */
function resume(j, why) {
  if (current && current !== j.id && ["scanning", "writing"].includes((jobs.get(current) || {}).status)) return { error: "Clyp is sorting another folder. Let it finish first." };
  if (j.status === "scanning" || j.status === "writing") return { error: "This folder is being sorted right now." };
  if (j.cut === "writing" || j.status === "review") { j.status = "review"; save(j); return { ok: true }; }
  Object.assign(j, { status: "scanning", runAt: Date.now(), finished: 0, total: 0, looked: 0, items: [], size: 0, named: 0, toName: 0, unnamed: 0, unseen: 0, written: 0, error: "", stopWhy: "", cut: "",
    resumes: (j.resumes || 0) + 1, resumedWhy: why || "", phases: {}, listed: 0, cur: "",
    counts: { videos: 0, photos: 0, audio: 0, other: 0, dups: 0, folders: 0 } });
  delete j.dl; if (j.link) j.folder = j.link;
  current = j.id; save(j);
  scan(j).catch(e => { j.error = String((e && e.message) || e).slice(0, 300); finish(j, "failed"); });
  return { ok: true };
}
// why a sort isn't finished and what's left, for the "Not finished" list on the Videos page and Sort footage (the owner
// 2026-11-26: "if its not being sorted/error/not done, make sure it show on the dashboard and add an icon when i can
// command to keep/continue working on them")
const unseenN = j => (j.items || []).filter(it => it.folder === "Couldn't check" && !it.off).length;
const summary = j => ({ id: j.id, folder: j.link ? j.name : j.folder, link: j.link || "", drive: j.drive || "", out: j.out, status: j.status, total: j.total, counts: j.counts, started: j.started, finished: j.finished, library: j.library, limit: j.limit, all: j.all,
  why: j.status === "failed" || j.status === "stopped" ? j.error || j.stopWhy || "" : "", unseen: unseenN(j), re: j.re ? { done: j.re.done, total: j.re.total } : null, link_name: j.link ? j.name : "", use: inUse(j), capped: !!j.capped });

// ---------- a Drive file that is already downloaded on this Mac (the owner 2026-11-26: "make it watchable but only for the ones
// we download them in file"). A described folder synced from Drive keeps a drive.json ({files: [{id, path}]}), e.g. the owner's
// own the owner Content Folder; a Drive sort of the same folder can then play each clip from that copy without touching Drive.
const MIRRORS = [path.join(os.userInfo().homedir, "the owner's folders", "B-roll Library"), path.join(H, "the owner's folders", "B-roll Library"), DOWNLOADS];   // the real home: the app runs with its own HOME
let mirrorMap = null, mirrorAt = 0;
function mirrors() {
  if (mirrorMap && Date.now() - mirrorAt < 60000) return mirrorMap;
  const m = new Map();
  for (const root of MIRRORS) {
    let subs = []; try { subs = fs.readdirSync(root).map(d => path.join(root, d)).filter(isDir); } catch {}
    for (const f of subs) {
      let d; try { d = JSON.parse(fs.readFileSync(path.join(f, "drive.json"), "utf8")); } catch { continue; }
      for (const x of d.files || []) if (x.id && x.path && !m.has(x.id)) m.set(x.id, path.join(f, x.path));
    }
  }
  mirrorMap = m; mirrorAt = Date.now(); return m;
}
const mirrorOf = it => { if (!it || !it.drive || it.kind !== "video") return ""; const f = mirrors().get(it.drive); return f && exists(f) ? f : ""; };
/** marks the Drive clips that can be played from a copy on this Mac (it.here); the page shows them with a play button */
function markHere(j) { if (!j.link) return j; for (const it of j.items || []) { if (mirrorOf(it)) it.here = true; else delete it.here; } return j; }
// client: a workspace's own sorts only (none tagged = none); no client = every sort (All clients)
function recent(client) {
  if (!exists(DIR)) return [];
  return fs.readdirSync(DIR).filter(d => /^s[a-z0-9]+$/.test(d)).sort().reverse().map(load).filter(j => j && !j.hidden && (!client || j.client === client)).slice(0, 8).map(summary);
}
// keep the frames of the last 12 sorts only (the sorted folders themselves are the creator's and never touched)
function prune() { try { for (const d of fs.readdirSync(DIR).filter(d => /^s[a-z0-9]+$/.test(d)).sort().reverse().slice(12)) fs.rmSync(path.join(DIR, d, "f"), { recursive: true, force: true }); } catch {} }

const BAD = () => ["/", H, "/System", "/Library", "/Applications", "/Users", "/Volumes", "/private", "/usr", "/bin", "/opt", path.join(H, "Library")];
function checkFolder(p) {
  const f = String(p || "").trim().replace(/^~(?=\/|$)/, H).replace(/\/+$/, "");
  if (!f.startsWith("/")) return { error: "Paste the whole path of the folder, starting with / or ~/" };
  if (!isDir(f)) return { error: "That folder is not on this Mac." };
  if (BAD().includes(f)) return { error: "That is a whole system or home folder. Pick the messy folder inside it." };
  if (f === PKG || f.startsWith(PKG + "/")) return { error: "That folder is inside Clyp itself. Pick one of your own folders." };
  return { folder: f };
}
function outFor(folder) {
  let o = `${folder} – sorted`, k = 2;
  while (exists(o)) o = `${folder} – sorted ${k++}`;
  return o;
}
function walk(root, max = WALK_MAX) {
  const out = [];
  const go = (d, depth) => {
    let ents; try { ents = fs.readdirSync(d, { withFileTypes: true }); } catch { return; }
    for (const e of ents) {
      if (out.length >= max) return;
      if (e.name.startsWith(".") || e.name === "Icon\r") continue;
      const p = path.join(d, e.name);
      if (e.isSymbolicLink()) continue;
      if (e.isDirectory()) { if (!SKIP_DIR.test(e.name) && !SKIP_INNER.test(e.name) && !/ – sorted( \d+)?$/.test(e.name) && depth < 14) go(p, depth + 1); }
      else if (e.isFile()) { try { const size = fs.statSync(p).size; if (size < TINY_PHOTO && PHOTO.test(e.name)) continue; out.push({ p, size }); } catch {} }
    }
  };
  go(root, 0);
  return out.sort((a, b) => a.p.localeCompare(b.p));
}
const kindOf = p => VIDEO.test(p) ? "video" : PHOTO.test(p) ? "photo" : AUDIO.test(p) ? "audio" : "other";

// ---------- looking at one file ----------
// Drive links are read over the network (never saved): ffmpeg reconnects on a dropped read and gets longer to answer.
// (the owner 2026-11-09: a Drive sort read 6 clips at once with a 30 s limit; Drive answered too slowly, 197 of 221 clips came back
// unseen and were guessed into "Indoors". Now: 3 at a time, longer limits, a retry, and an unseen clip is never guessed.)
const NET = p => /^https?:/.test(p) ? ["-reconnect", "1", "-reconnect_on_network_error", "1", "-reconnect_delay_max", "4", "-rw_timeout", "30000000"] : [];
const isJpeg = f => { try { const b = Buffer.alloc(3), fd = fs.openSync(f, "r"); fs.readSync(fd, b, 0, 3, 0); fs.closeSync(fd); return b[0] === 0xff && b[1] === 0xd8; } catch { return false; } };
async function probe(p) {
  const r = await sh(FFPROBE, ["-v", "error", ...NET(p), "-print_format", "json", "-show_format", "-show_streams", p], /^https?:/.test(p) ? 90000 : 30000);
  try {
    const j = JSON.parse(r.out), v = (j.streams || []).find(s => s.codec_type === "video" && !(s.disposition && s.disposition.attached_pic === 1));
    const a = (j.streams || []).find(s => s.codec_type === "audio");
    let w = (v && v.width) || 0, h = (v && v.height) || 0;
    const sd = v && v.side_data_list && v.side_data_list.find(s => s.rotation !== undefined);
    const rot = Math.abs(Number((v && v.tags && v.tags.rotate) || (sd && sd.rotation) || 0));
    if (rot === 90 || rot === 270) [w, h] = [h, w];
    return { dur: Number(j.format && j.format.duration) || 0, w, h, audio: !!a };
  } catch { return { dur: 0, w: 0, h: 0, audio: false }; }
}
/** still looking: the scan itself, or "Check them again" on the clips it couldn't see */
const busy = j => j.status === "scanning" || !!(j.re && !j.re.stop);
async function lookFile(j, it, look) {
  const fdir = path.join(DIR, j.id, "f");
  // a Drive clip that is downloaded on this Mac already (a synced folder's drive.json) is looked at from that copy: three
  // real frames instead of Drive's one preview picture, and nothing counts against Drive's download limit
  const here = mirrorOf(it);
  if (it.drive && !it.local && !here) {   // a Drive file that isn't on this Mac: its preview picture is all we read
    const L = { dur: 0, w: 0, h: 0, audio: false, frames: [], wav: "", camera: "", comment: "", qhash: "", vis: [], snd: null, dhash: "" };
    look.set(it.n, L);
    if (it.kind === "video" || it.kind === "photo") {
      const out = path.join(fdir, `${it.n}-0.jpg`);
      for (let tries = 0; tries < 3 && !exists(out) && busy(j); tries++) {
        if (tries) await sleep(1200 * tries);
        await sh("curl", ["-sSL", "--max-time", "40", "-A", "Mozilla/5.0 (Macintosh) AURAi-drive", "-o", out, DRIVE_TH(it.drive)], 45000);
        if (exists(out) && !isJpeg(out)) fs.rmSync(out, { force: true });
      }
      if (exists(out)) L.frames.push(out);
    }
    return;
  }
  let src = here || it.src || path.join(j.folder, it.rel);
  // a linked photo is small: it comes down once so Vision can read it (videos are read straight from Drive)
  if (it.src && it.kind === "photo") { const loc = path.join(fdir, `${it.n}-src${path.extname(it.rel).toLowerCase()}`);
    await sh("curl", ["-sSL", "--retry", "2", "--max-time", "120", "-A", "Mozilla/5.0 (Macintosh) AURAi-drive", "-o", loc, it.src], 130000);
    if (exists(loc)) { it.local = loc; src = loc; } }
  const L = { dur: 0, w: 0, h: 0, audio: false, frames: [], wav: "", camera: "", comment: "", qhash: "", vis: [], snd: null, dhash: "" };
  look.set(it.n, L);
  if (!it.src) { try { L.qhash = quickHash(src, it.size); } catch {} }
  if (it.kind === "video" || it.kind === "audio") {
    Object.assign(L, await probe(src));
    for (let tries = 0; it.src && !here && !L.dur && tries < 2 && busy(j); tries++) { await sleep(1500 * (tries + 1)); Object.assign(L, await probe(src)); }
  }
  it.dur = L.dur ? Math.round(L.dur * 10) / 10 : undefined; if (L.w) { it.w = L.w; it.h = L.h; }
  if (it.kind === "video" && L.w) {
    // three frames: start, middle, end (a clip that changes scene is judged on all of it). Frame 0 = the middle one
    const ts = L.dur >= 1.5 ? [.5, .06, .94].map(f => L.dur * f) : [Math.max(0, L.dur / 2 - .05)];
    for (const [k, t] of ts.entries()) {
      const out = path.join(fdir, `${it.n}-${k}.jpg`);
      const grab = () => sh(FFMPEG, ["-v", "error", "-y", ...NET(src), "-ss", t.toFixed(2), "-i", src, "-frames:v", "1", "-vf", "scale='min(512,iw)':-2:out_range=full,format=yuvj420p", "-q:v", "5", out], it.src ? 90000 : 60000);
      await grab(); if (!exists(out) && it.src && busy(j)) { await sleep(1500); await grab(); }
      if (exists(out)) L.frames.push(out);
    }
  }
  if ((it.kind === "video" && L.audio && L.dur >= 2) || it.kind === "audio") {
    const at = it.kind === "audio" ? (L.dur > 50 ? 15 : 0) : Math.max(0, L.dur / 2 - 7.5);
    const wav = path.join(fdir, `${it.n}.wav`);
    await sh(FFMPEG, ["-v", "error", "-y", ...NET(src), "-ss", at.toFixed(2), "-t", "15", "-i", src, "-vn", "-ac", "1", "-ar", "16000", wav], it.src ? 90000 : 60000);
    try { if (exists(wav) && fs.statSync(wav).size > 2000) L.wav = wav; } catch {}
  }
}

/** talking head / b-roll / photo / screenshot / …: the plan from the local signals alone */
function decide(it, L) {
  const stem = path.basename(it.rel, path.extname(it.rel));
  const v0 = L.vis[0] || {}, labels = allLabels(L);
  const lab = re => Math.max(0, ...labels.filter(([id]) => re.test(id)).map(([, c]) => c));
  const snd = new Map(((L.snd && L.snd.labels) || []).map(([a, b]) => [a, b]));
  const speech = snd.get("speech") || 0, music = snd.get("music") || 0;
  const textArea = Math.max(0, ...L.vis.map(v => v.textArea || 0));
  const tags = localTags(labels), seen = tags.slice(0, 3).join(", ");
  // words read on screen, only the ones that look like real words (the fast OCR mangles some)
  const text = n => String(L.vis.map(v => v.text || "").join(" ")).toLowerCase().replace(/[’']/g, "").split(/[^a-z0-9]+/)
    .filter(w => /^[a-z]{3,12}$/.test(w) && /[aeiou]/.test(w) && !/(.)\1\1/.test(w)).filter((w, i, a) => a.indexOf(w) === i).slice(0, n + 2).join(" ");
  const p = { label: "", folder: "", group: "", place: "", action: "", desc: "", tags };
  if (it.kind === "video") {
    const faceFrames = L.vis.filter(v => (v.faces || []).some(([a, cx]) => a >= .012 && cx > .15 && cx < .85)).length;
    const screenRec = /screen ?recording|bildschirmaufnahme|screenrecord/i.test(stem) || (textArea > .08 && L.vis.filter(v => (v.textArea || 0) > .05).length >= Math.min(2, L.vis.length) && lab(/screenshot|document/) > .25);
    p.place = localPlace(labels) || (lab(/outdoor/) > .5 ? "outdoors" : "indoors");
    if (L.vis.length && (v0.luma == null ? 99 : v0.luma) < 48 && lab(/outdoor/) > .4) p.place += "-night";
    if (screenRec) { p.label = "screen recording"; p.folder = "Screen recordings"; p.action = text(2) || "screen"; p.desc = `Screen recording${text(2) ? `: ${text(2)}` : ""}`; }
    else if (L.vis.length && faceFrames >= Math.max(1, Math.ceil(L.vis.length * .6)) && speech >= .45) { p.label = "talking head"; p.folder = "Talking head"; p.action = "talking-head"; p.desc = `Someone talking to camera${seen ? ` (${seen})` : ""}`; }
    else { p.label = "b-roll"; p.folder = `B-roll/${cap(p.place)}`; p.action = slug(tags.find(t => !p.place.includes(slug(t))) || "") || "shot"; p.desc = seen ? cap(seen) : "B-roll"; }
  } else if (it.kind === "photo") {
    const shot = /screenshot/i.test(L.comment) || /screen ?shot|screenshot|bildschirmfoto|capture d.écran|スクリーンショット/i.test(stem)
      || (!L.camera && /\.png$/i.test(it.rel) && (textArea > .04 || lab(/screenshot/) > .3)) || (!L.camera && lab(/screenshot/) > .45);
    if (shot) { p.label = "screenshot"; p.folder = "Screenshots"; p.action = text(2) || seen; p.desc = `Screenshot${text(3) ? `: ${text(3)}` : ""}`; }
    else { p.label = "photo"; p.group = localGroup(labels); p.folder = `Photos/${p.group}`; p.place = localPlace(labels); p.action = seen; p.desc = seen ? cap(seen) : "Photo"; }
  } else if (it.kind === "audio") {
    if (speech >= .5 && music < .45) { p.label = "voice note"; p.folder = "Voice notes"; }
    else if (L.dur < 25 && !(music >= .5 && L.dur >= 12)) { p.label = "sound"; p.folder = "Sounds"; }
    else { p.label = "music"; p.folder = "Music"; }
    const heard = [...snd.keys()].filter(k => !["silence"].includes(k)).slice(0, 3).map(pretty);
    p.tags = heard.slice(0, 4); p.action = meaningful(stem) ? stem : heard.filter(h => h !== "music" && h !== "speech").slice(0, 2).join(", ");
    p.desc = cap(`${p.label}${L.dur ? `, ${Math.round(L.dur)} s` : ""}${heard.length ? ` (${heard.join(", ")})` : ""}`);
  } else { p.folder = "Other files"; p.desc = "Not a video, photo or sound"; }
  return p;
}
/** the file name a plan gives: videos are place_action (the owner's B-roll method), the rest "photo – what" */
function nameOf(it, p) {
  const ext = path.extname(it.rel).toLowerCase(), stem = path.basename(it.rel, path.extname(it.rel));
  if (it.kind === "other") return path.basename(it.rel);
  if (it.kind === "video" && p.label !== "screen recording") return `${slug(p.place) || "misc"}_${slug(p.action) || "shot"}${ext}`;
  const what = clean([p.place && it.kind === "photo" ? p.place.replace(/-/g, " ") : "", p.action].filter(Boolean).join(", "), 60) || clean(stem, 60);
  return `${p.label} – ${what}${ext}`;
}

// ---------- the Claude pass (up to 8 files to a numbered sheet, one row of frames each) ----------
async function nameBatch(j, batch, places, groups) {
  const dir = path.join(os.tmpdir(), `aurai-sort-${j.id}-${batch[0].it.n}`); fs.mkdirSync(dir, { recursive: true });
  try {
    const sheet = path.join(dir, "sheet.jpg");
    const order = f => f.length === 3 ? [f[1], f[0], f[2]] : f;          // start, middle, end in order on the sheet
    await sh(PY, [SHEET, sheet, ...batch.map(b => order(b.L.frames).join(","))], 60000);
    if (!exists(sheet)) return null;
    const notes = batch.map((b, i) => {
      const s = b.L.snd && b.L.snd.labels && b.L.snd.labels[0] && b.L.snd.labels[0][0], stem = path.basename(b.it.rel, path.extname(b.it.rel));
      return `${i + 1}: ${b.p.label}${b.it.kind === "video" ? ` (start, middle, end frames), ${b.L.dur.toFixed(1)} s${s ? `, sound: ${pretty(s)}` : ", no sound"}` : ""}${meaningful(stem) ? `, the user called it "${path.basename(b.it.rel)}"` : ""}`;
    }).join("\n");
    const prompt = `You sort a video creator's messy footage folder. Read the image ${sheet}: ${batch.length} numbered rows, one row per file (a clip shows its start, middle and end frames, left to right).
What each number is (decided from the file itself, keep it):
${notes}

For EACH number write:
- "place": where it is, 1 or 2 plain words, the kind of place, read from the frames: kitchen, desk, gym, street, pitch, car, bedroom, cafe, park, beach, studio… The same kind of place always gets the same word.${places.size ? ` Places used so far (reuse one when it is the same kind of place): ${[...places].join(", ")}.` : ""}
- "action": what happens or what is shown, 1 to 3 plain words: pouring coffee, typing, dribbling, walking, tying boots, city skyline. For a talking head: "talking". For a screenshot: what the screen is (instagram insights, chat, notes).
- "desc": one plain sentence a person would say about it, under 15 words, with the light or time of day when it shows.
- "tags": 2 to 4 short lower-case search words (things in it, the mood, the light).
- "mood": one or two words for how it feels (calm, busy, cosy, tense, joyful, moody...).
- "shot": wide, medium or close-up.
- "motion": the camera: static, handheld, pan, tracking or drone.
- "energy": 1 (still, quiet) to 5 (fast, intense).
- "group": only for photos: a short folder name, 1 to 3 words, Title Case (like "Football", "Food & drinks", "City", "People", "Home").${groups.size ? ` Reuse: ${[...groups].join(", ")}.` : ""} Empty for the rest.
${j.custom.length ? `- "folder": the one folder from this list the file belongs in, or "" when none fits: ${j.custom.map(c => `"${c}"`).join(", ")}.\n` : ""}Never the words video, clip, photo, image, frame, file, b-roll. Answer with ONLY a JSON array, one item per number: [{"n":1,"place":"...","action":"...","desc":"...","tags":["..."],"mood":"","shot":"","motion":"","energy":3,"group":""${j.custom.length ? `,"folder":""` : ""}}]`;
    const env = { ...process.env }; delete env.ANTHROPIC_API_KEY;               // the creator's own Claude plan, never an API key
    const r = await sh(CLAUDE, ["-p", prompt, "--model", "sonnet", "--output-format", "json", "--tools", "Read", "--allowedTools", "Read",
      "--strict-mcp-config", "--mcp-config", EMPTY_MCP, "--setting-sources", "project,local", "--no-chrome", "--add-dir", dir], 240000, { env, cwd: dir });
    const res = String(JSON.parse(r.out).result || "");
    const arr = JSON.parse(res.slice(res.indexOf("["), res.lastIndexOf("]") + 1));
    return new Map(arr.map(x => [Number(x.n), { place: slug(x.place), action: slug(x.action), desc: clean(x.desc, 120), group: clean(x.group, 24),
      tags: (Array.isArray(x.tags) ? x.tags : []).map(t => clean(t, 24).toLowerCase()).filter(Boolean).slice(0, 4), folder: String(x.folder || ""),
      mood: clean(x.mood, 30).toLowerCase(), shot: clean(x.shot, 20).toLowerCase(), motion: clean(x.motion, 20).toLowerCase(), energy: Math.max(1, Math.min(5, Math.round(Number(x.energy) || 3))) }]));
  } catch { return null; }
  finally { fs.rmSync(dir, { recursive: true, force: true }); }
}

/** the local plan of one file with what Claude wrote about it (g: its row from nameBatch, or null) */
function withNames(b, g, places, groups) {
  const p = { ...b.p };
  if (!g) return p;
  if (g.place && b.it.kind === "video") p.place = g.place;
  if (g.action) p.action = b.p.label === "talking head" ? (g.action === "talking" ? "talking-head" : `talking-head-${g.action}`.slice(0, 40)) : g.action;
  if (g.desc) p.desc = g.desc;
  if (g.tags.length >= 2) p.tags = g.tags;
  p.look = { mood: g.mood, shot: g.shot, motion: g.motion, energy: g.energy };     // for the B-roll library (asset search ranks on these)
  if (p.label === "photo") { if (g.place) p.place = g.place; if (g.group) { p.group = cap(g.group); groups.add(p.group); p.folder = `Photos/${p.group}`; } }
  if (p.label === "b-roll" && p.place) { places.add(p.place); p.folder = `B-roll/${cap(p.place)}`; }
  return p;
}

/** "_2" when a name is already planned in that folder (case does not matter: APFS does not tell them apart) */
function unique(taken, folder, name) {
  if (!taken.has(folder)) taken.set(folder, new Set()); const s = taken.get(folder);
  const ext = path.extname(name), stem = name.slice(0, name.length - ext.length);
  let f = name, k = 2;
  while (s.has(f.toLowerCase())) f = `${stem}_${k++}${ext}`;
  s.add(f.toLowerCase()); return f;
}
const countFolders = j => { j.counts.folders = new Set(j.items.filter(x => x.folder).map(x => x.folder)).size; j.counts.dups = j.items.filter(x => x.dup !== undefined && x.folder === "Duplicates").length; };

// ---------- step 1: scan (nothing is written) ----------
async function scan(j) {
  const fdir = path.join(DIR, j.id, "f"); fs.mkdirSync(fdir, { recursive: true });
  let use;
  if (j.link) {
    step(j, "listing", "");
    let lastSave = 0;
    const d = await driveList(j.link, 5000, (n, where) => { j.listed = n; j.cur = where; j.beat = Date.now(); if (Date.now() - lastSave > 5000) { lastSave = Date.now(); save(j); } });
    j.name = d.name; j.listed = d.files.length; j.out = path.join(LINKED, clean(d.name, 60) || "Drive folder");
    j.all = d.files.length; const f = j.limit ? d.files.slice(0, j.limit) : d.files;
    j.items = f.map((x, n) => ({ n, rel: x.rel, kind: kindOf(x.rel), size: 0, drive: x.id, src: DRIVE_DL(x.id) }));
    use = [];
    if (j.drive === "download") {
      // each file comes down once; then the folder on this Mac is sorted like any other (originals stay in drive-downloads)
      const dl = path.join(DOWNLOADS, clean(d.name, 60) || "Drive folder"); fs.mkdirSync(dl, { recursive: true });
      j.folder = dl; j.out = outFor(dl); j.dl = { done: 0, failed: 0, total: j.items.length, bytes: 0 };
      emit(j, { t: "found", items: j.items, total: j.items.length, all: j.all, counts: j.counts, name: j.name });
      step(j, "downloading", ""); emit(j, { t: "dl", dl: j.dl }); save(j);
      await pool(j.items, 3, async it => {
        if (j.status !== "scanning") return;
        const to = path.join(dl, it.rel);
        j.cur = it.rel;
        if (!to.startsWith(dl + "/")) return;
        fs.mkdirSync(path.dirname(to), { recursive: true });
        if (!(exists(to) && fs.statSync(to).size > 0)) {
          const part = to + ".part";
          for (let tries = 0; tries < 2 && j.status === "scanning"; tries++) {
            // a big file takes minutes: the growing .part file is the sign it's still working
            let grown = 0; const tick = setInterval(() => { try { const z = fs.statSync(part).size; if (z !== grown) { grown = z; j.beat = Date.now(); j.dl.cur = { rel: it.rel, bytes: z }; } } catch {} }, 4000);
            const r = await sh("curl", ["-sSL", "--retry", "2", "--max-time", "1800", "-A", "Mozilla/5.0 (Macintosh) AURAi-drive", "-w", "%{content_type}", "-o", part, it.src], 1810000).finally(() => clearInterval(tick));
            if (r.code === 0 && exists(part) && !/text\/html/.test(r.out)) { fs.renameSync(part, to); break; }
            fs.rmSync(part, { force: true }); if (/text\/html/.test(r.out)) break;   // Drive's limit page: trying again now won't help
            await sleep(2000);
          }
        }
        if (exists(to)) { it.local = to; it.size = fs.statSync(to).size; j.dl.bytes += it.size; delete it.src; j.dl.done++; }
        else j.dl.failed++;
        emit(j, { t: "dl", dl: j.dl }); save(j);
      });
      if (j.status !== "scanning") return finish(j, j.status);
      // what came down is now a folder on this Mac; what Drive held back is still looked at through its preview picture
      for (const it of j.items) if (it.local) { delete it.drive; it.rel = path.relative(dl, it.local); delete it.local; }
      j.size = j.dl.bytes;
      if (j.dl.failed) j.error = `Drive wouldn't let ${j.dl.failed} file${j.dl.failed == 1 ? "" : "s"} download right now (Drive limits how often a shared file can be downloaded). They were sorted from their preview picture and stay on Drive.`;
    }
  } else {
    const files = walk(j.folder);
    j.all = files.length; j.capped = files.length >= WALK_MAX;
    use = j.limit ? files.slice(0, j.limit) : files;
    j.items = use.map((f, n) => ({ n, rel: path.relative(j.folder, f.p), kind: kindOf(f.p), size: f.size }));
  }
  j.total = j.items.length; j.size = use.reduce((t, f) => t + f.size, 0) || j.size || 0;
  for (const it of j.items) { if (it.kind === "video") j.counts.videos++; else if (it.kind === "photo") j.counts.photos++; else if (it.kind === "audio") j.counts.audio++; else j.counts.other++; }
  emit(j, { t: "found", items: j.items, total: j.total, all: j.all, counts: j.counts, name: j.name });
  // never a silent "0 of 0": an empty folder stops with the reason
  if (!j.total) { j.error = j.link ? "Drive showed no files in that folder. Check the link and that it's shared “anyone with the link”, then try again." : "That folder has no files in it. Check you picked the right folder, then try again."; return finish(j, "failed"); }
  const toolOk = await ensureTool();

  const look = new Map(), byHash = new Map(), kept = [], taken = new Map(), places = new Set(), groups = new Set(), naming = [];
  let pending = [], namingNow = 0;
  const plan = (it, folder, file, p) => {
    it.folder = folder; it.file = unique(taken, folder, file); it.label = p.label; it.desc = p.desc; it.tags = p.tags; if (p.look) it.look = p.look;
    countFolders(j);
    emit(j, { t: "plan", n: it.n, folder: it.folder, file: it.file, label: it.label, desc: it.desc, tags: it.tags, dup: it.dup, dur: it.dur, counts: j.counts });
  };
  const own = (p, extra = "") => j.custom.length ? matchCustom(j.custom, `${p.label} ${p.group} ${p.place} ${p.action} ${p.desc} ${p.tags.join(" ")} ${extra}`) : "";
  const flush = (all = false) => {
    while (pending.length >= 8 || (all && pending.length)) {
      const batch = pending.splice(0, 8);
      naming.push((async () => {
        while (namingNow >= 2) await sleep(150);
        namingNow++;
        let got = null;
        try { if (j.status === "scanning") got = await nameBatch(j, batch, places, groups); } finally { namingNow--; }
        for (const [i, b] of batch.entries()) {
          const g = got && got.get(i + 1), p = withNames(b, g, places, groups);
          if (!g) j.unnamed = (j.unnamed || 0) + 1;
          const mine = (g && g.folder && j.custom.find(c => c.toLowerCase() === g.folder.toLowerCase())) || own(p);
          j.named++;
          plan(b.it, mine ? clean(mine, 40) : p.folder, nameOf(b.it, p), p);
        }
        emit(j, { t: "named", named: j.named, toName: j.toName });
      })());
    }
  };

  // look at every file in chunks: frames + probes in parallel, then ONE Vision call and ONE sound call per chunk
  const CH = 16;
  for (let s = 0; s < j.items.length && j.status === "scanning"; s += CH) {
    const chunk = j.items.slice(s, s + CH);
    step(j, "looking", chunk[0].rel);
    await pool(chunk, j.link ? 3 : 6, it => { j.cur = it.rel; j.beat = Date.now(); return lookFile(j, it, look); });
    const photos = chunk.filter(it => it.kind === "photo");
    if (photos.length && toolOk) {
      const pf = it => it.local || path.join(j.folder, it.rel);
      const r = await sh(BIN, ["thumb", ...photos.filter(it => !it.src || it.local).flatMap(it => [pf(it), path.join(fdir, `${it.n}-0.jpg`)])], 120000);
      const by = new Map(jsonLines(r.out).map(o => [o.file, o]));
      for (const it of photos) { const o = by.get(pf(it)), L = look.get(it.n); if (!o) continue;
        L.w = o.w || 0; L.h = o.h || 0; L.camera = o.camera || ""; L.comment = o.comment || ""; if (o.ok) L.frames = [path.join(fdir, `${it.n}-0.jpg`)]; }
    }
    for (const it of chunk) if (look.get(it.n).frames.length) { it.thumb = true; emit(j, { t: "thumb", n: it.n }); }
    if (toolOk) {
      const imgs = chunk.flatMap(it => look.get(it.n).frames.map(f => ({ n: it.n, f })));
      if (imgs.length) { const r = await sh(BIN, ["img", ...imgs.map(x => x.f)], 300000); const by = new Map(jsonLines(r.out).map(o => [o.file, o]));
        for (const x of imgs) { const o = by.get(x.f); if (o && !o.error) look.get(x.n).vis.push(o); } }
      const wavs = chunk.map(it => ({ n: it.n, f: look.get(it.n).wav })).filter(x => x.f);
      if (wavs.length) { const r = await sh(BIN, ["snd", ...wavs.map(x => x.f)], 300000); const by = new Map(jsonLines(r.out).map(o => [o.file, o]));
        for (const x of wavs) { look.get(x.n).snd = by.get(x.f) || null; fs.rmSync(x.f, { force: true }); } }
    }
    for (const it of chunk) {
      if (j.status !== "scanning") break;
      const L = look.get(it.n); L.dhash = (L.vis[0] && L.vis[0].dhash) || "";
      const p = decide(it, L), ext = path.extname(it.rel).toLowerCase();
      j.looked++;
      // possible duplicates: the same bytes, or the same picture saved again (same kind, size on screen and length)
      let dupOf = L.qhash ? byHash.get(L.qhash) : undefined;
      // (not from a Drive preview picture alone: two takes of one scene look the same there, and size and length are unknown)
      if (dupOf === undefined && L.dhash && !it.drive && it.kind !== "audio" && p.label !== "screenshot") for (const k of kept) {
        if (k.it.kind !== it.kind || path.extname(k.it.rel).toLowerCase() !== ext || k.L.w !== L.w || k.L.h !== L.h) continue;
        if (it.kind === "video" && Math.abs(k.L.dur - L.dur) > .25) continue;
        if (ham(k.L.dhash, L.dhash) <= (it.kind === "video" ? 3 : 2)) { dupOf = k.it.n; break; }
      }
      if (L.qhash && !byHash.has(L.qhash)) byHash.set(L.qhash, it.n);
      if (dupOf !== undefined) { it.dup = dupOf; plan(it, "Duplicates", path.basename(it.rel), { ...p, desc: `Same as ${path.basename(j.items[dupOf].rel)}` }); continue; }
      if ((it.kind === "video" || it.kind === "photo") && !L.frames.length) {
        j.unseen = (j.unseen || 0) + 1;
        plan(it, "Couldn't check", path.basename(it.rel), { label: "unseen", desc: it.src ? "Couldn't read this file from Drive" : "Couldn't read this file", tags: [] });
        continue;
      }
      kept.push({ it, L });
      if (j.ai && L.frames.length && (it.kind === "video" || it.kind === "photo")) { j.toName++; pending.push({ it, L, p }); continue; }
      const mine = own(p);
      plan(it, mine ? clean(mine, 40) : p.folder, nameOf(it, p), p);
    }
    emit(j, { t: "looked", looked: j.looked, toName: j.toName });
    flush();
    save(j);
  }
  flush(true);
  step(j, "naming", "");
  await Promise.all(naming);
  if (j.status !== "scanning") return finish(j, j.status);
  review(j);
}
function review(j) {
  j.status = "review"; j.scanned = Date.now(); step(j, "review", ""); countFolders(j);
  if (current === j.id) current = null;
  save(j); emit(j, { t: "review", job: markHere(j) });
}

// ---------- "Check them again": only the clips the scan couldn't see (the owner 2026-11-26) ----------
// The same look as the scan (Drive's preview picture, or 3 frames from a file on this Mac) and the same Claude naming,
// on the "Couldn't check" clips alone; the rest of the plan and the creator's changes stay as they are.
async function recheck(j) {
  const todo = j.items.filter(it => it.folder === "Couldn't check" && !it.off && (it.kind === "video" || it.kind === "photo"));
  j.re = { done: 0, total: todo.length, ok: 0 }; j.reDone = null; save(j); emit(j, { t: "re", re: j.re });
  const fdir = path.join(DIR, j.id, "f"); fs.mkdirSync(fdir, { recursive: true });
  const toolOk = await ensureTool();
  const taken = new Map(), places = new Set(), groups = new Set();
  for (const it of j.items) if (it.folder && it.file && !todo.includes(it)) {
    unique(taken, it.folder, it.file);
    const [top, sub] = it.folder.split("/"); if (sub && top === "B-roll") places.add(slug(sub)); if (sub && top === "Photos") groups.add(sub);
  }
  for (let s = 0; s < todo.length && busy(j); s += 16) {
    const chunk = todo.slice(s, s + 16), look = new Map();
    await pool(chunk, j.link ? 3 : 6, it => lookFile(j, it, look));
    const photos = chunk.filter(it => it.kind === "photo" && (!it.drive || it.local));
    if (photos.length && toolOk) {
      const pf = it => it.local || path.join(j.folder, it.rel);
      const r = await sh(BIN, ["thumb", ...photos.flatMap(it => [pf(it), path.join(fdir, `${it.n}-0.jpg`)])], 120000);
      const by = new Map(jsonLines(r.out).map(o => [o.file, o]));
      for (const it of photos) { const o = by.get(pf(it)), L = look.get(it.n); if (o && o.ok) { L.w = o.w || 0; L.h = o.h || 0; L.camera = o.camera || ""; L.frames = [path.join(fdir, `${it.n}-0.jpg`)]; } }
    }
    if (toolOk) {
      const imgs = chunk.flatMap(it => look.get(it.n).frames.map(f => ({ n: it.n, f })));
      if (imgs.length) { const r = await sh(BIN, ["img", ...imgs.map(x => x.f)], 300000); const by = new Map(jsonLines(r.out).map(o => [o.file, o]));
        for (const x of imgs) { const o = by.get(x.f); if (o && !o.error) look.get(x.n).vis.push(o); } }
    }
    const seen = [];
    for (const it of chunk) {
      const L = look.get(it.n);
      if (!L.frames.length) { j.re.done++; continue; }
      it.thumb = true; emit(j, { t: "thumb", n: it.n });
      seen.push({ it, L, p: decide(it, L) });
    }
    for (let k = 0; k < seen.length && busy(j); k += 8) {
      const batch = seen.slice(k, k + 8), got = j.ai ? await nameBatch(j, batch, places, groups) : null;
      for (const [i, b] of batch.entries()) {
        const g = got && got.get(i + 1), p = withNames(b, g, places, groups), it = b.it;
        const mine = (g && g.folder && j.custom.find(c => c.toLowerCase() === g.folder.toLowerCase())) || (j.custom.length ? matchCustom(j.custom, `${p.label} ${p.group} ${p.place} ${p.action} ${p.desc} ${p.tags.join(" ")}`) : "");
        it.folder = mine ? clean(mine, 40) : p.folder; it.file = unique(taken, it.folder, nameOf(it, p)); it.label = p.label; it.desc = p.desc; it.tags = p.tags; if (p.look) it.look = p.look;
        delete it.was; j.re.done++; j.re.ok++; countFolders(j);
        emit(j, { t: "plan", n: it.n, folder: it.folder, file: it.file, label: it.label, desc: it.desc, tags: it.tags, dur: it.dur, counts: j.counts });
      }
    }
    save(j); emit(j, { t: "re", re: j.re });
  }
  const stopped = !!(j.re && j.re.stop);
  j.reDone = { ok: j.re.ok, left: j.items.filter(it => it.folder === "Couldn't check" && !it.off).length, stopped, at: Date.now() };
  j.re = null; countFolders(j); save(j); emit(j, { t: "review", job: markHere(j) });
}

// ---------- "Don't use this clip" (the owner 2026-11-26: "remove the clips that they dont want to use so the ai dont take those
// when editing video ... a clean library"). Nothing is ever deleted: before "Sort it", a removed clip goes into the sorted
// folder's "Not used" folder and stays out of the B-roll library; after it, its library entry is marked unusable (the asset
// search leaves those out: library/brain/brain/ingest.py broll_items), and Put back clears that again. ----------
const AS = path.join(PKG, ".claude/skills/asset-search/scripts/asset_search.sh");
let reindexT = 0, reindexing = false, reindexAgain = false;
function reindex() {
  clearTimeout(reindexT);
  reindexT = setTimeout(async function go() {
    if (reindexing) { reindexAgain = true; return; }
    reindexing = true;
    const x = await sh("bash", [AS, "index"], 3000000);
    if (x.code) console.error("asset search index:", (x.err || x.out).slice(-600));
    reindexing = false; if (reindexAgain) { reindexAgain = false; go(); }
  }, 4000);
}
/** where a clip sits in a B-roll library: { lib, rel } (rel is the library.json "path"), or null when it isn't in one */
function libClip(j, it) {
  if (j.link && j.drive !== "download") {
    if (it.kind !== "video" || !/^B-roll(\/|$)/.test(it.folder || "") || !it.file) return null;
    return { lib: LINKED, rel: path.relative(LINKED, path.join(j.out, it.folder.replace(/^B-roll\/?/, ""), it.file)) };
  }
  if (!j.libDir || !it.done || !it.done.startsWith("B-roll/")) return null;
  return { lib: LIB, rel: path.relative(LIB, path.join(j.libDir, it.done.slice("B-roll/".length))) };
}
const libKey = rel => "s" + crypto.createHash("sha1").update(rel).digest("hex").slice(0, 11);   // = sorted_broll.py's key
/** marks the clips' library entries unusable (or usable again); true when the library changed */
function libFlag(j, its, off) {
  const by = new Map();
  for (const it of its) { const c = libClip(j, it); if (c) { if (!by.has(c.lib)) by.set(c.lib, []); by.get(c.lib).push(libKey(c.rel)); } }
  let changed = false;
  for (const [lib, keys] of by) {
    const jf = path.join(lib, ".broll", "library.json"); let d; try { d = JSON.parse(fs.readFileSync(jf, "utf8")); } catch { continue; }
    for (const k of keys) { const e = d.clips && d.clips[k]; if (!e || !!e.unusable === off) continue; if (off) e.unusable = true; else delete e.unusable; changed = true; }
    if (changed) fs.writeFileSync(jf, JSON.stringify(d, null, 1));
  }
  return changed;
}
function removeClips(j, ns, off) {
  if (!["review", "done"].includes(j.status)) return { error: "Wait until the plan is ready." };
  const its = [...new Set((Array.isArray(ns) ? ns : []).map(Number))].map(n => j.items[n]).filter(it => it && it.folder);
  // a clip removed before "Sort it" is in the "Not used" folder now, not in the library: it can't be put back from here
  const can = its.filter(it => off || j.status !== "done" || !it.offAtSort);
  for (const it of can) { if (off) it.off = true; else delete it.off; }
  if (j.status === "done" && libFlag(j, can, off)) reindex();
  save(j); emit(j, { t: "off", ns: can.map(it => it.n), off });
  return { ok: true, ns: can.map(it => it.n), off, kept: its.length - can.length };
}

// ---------- step 2: "Sort it" writes the plan (with the creator's changes) ----------
async function place(j, src, dst) {
  fs.mkdirSync(path.dirname(dst), { recursive: true });
  if (j.method !== "link" && j.method !== "copy") {
    const r = await sh("/bin/cp", ["-c", "-p", "-n", src, dst], 600000);
    if (r.code === 0 && exists(dst)) { j.method = "clone"; return; }
    fs.rmSync(dst, { force: true });
  }
  if (j.method !== "copy") { try { fs.linkSync(src, dst); j.method = "link"; return; } catch {} }
  j.method = "copy"; fs.copyFileSync(src, dst, fs.constants.COPYFILE_EXCL);
}
async function write(j, edits) {
  for (const e of edits) {
    const it = j.items[Number(e.n)]; if (!it) continue;
    if (typeof e.folder === "string") it.folder = e.folder.split("/").map(x => clean(x, 60)).filter(x => x && x !== "." && x !== "..").join("/") || it.folder;
    if (typeof e.file === "string") { const f = clean(e.file, 120); if (f) it.file = path.extname(f).toLowerCase() === path.extname(it.rel).toLowerCase() ? f : f + path.extname(it.rel).toLowerCase(); }
  }
  // names stay unique after the creator's changes, and never overwrite anything
  const taken = new Map();
  for (const it of j.items) if (it.folder && it.file) it.file = unique(taken, it.folder, it.file);
  countFolders(j);
  j.status = "writing"; j.written = 0; j.stopWhy = ""; j.cut = ""; step(j, "writing", ""); save(j); emit(j, { t: "writing", items: j.items, counts: j.counts });
  if (j.link && j.drive !== "download") return remember(j);
  fs.mkdirSync(j.out, { recursive: true });
  for (const it of j.items) {
    if (j.status !== "writing") break;
    if (!it.folder || !it.file) continue;
    if (it.drive) continue;   // download mode: a file Drive held back isn't on this Mac to copy
    // a clip the creator removed goes into "Not used" (kept, never in the B-roll library: feedLibrary takes B-roll/ only)
    const into = it.off ? path.join("Not used", it.folder) : it.folder; it.offAtSort = !!it.off || undefined;
    let dst = path.join(j.out, into, it.file);
    if (!dst.startsWith(j.out + "/")) continue;
    for (let k = 2; exists(dst); k++) { const ext = path.extname(it.file); dst = path.join(j.out, into, `${it.file.slice(0, ext.length ? -ext.length : undefined)}_${k}${ext}`); }
    j.cur = it.rel;
    try { await place(j, path.join(j.folder, it.rel), dst); it.done = path.relative(j.out, dst); } catch (e) { j.error = `Could not copy ${it.rel}: ${e.message}`; }
    j.written++;
    emit(j, { t: "wrote", n: it.n, written: j.written });
  }
  if (j.status !== "writing") return finish(j, j.status);
  // the logs: every file traceable back, and the index a person (or Claude) can read
  const q = s => `"${String(s == null ? "" : s).replace(/"/g, '""')}"`;
  try {
    fs.writeFileSync(path.join(j.out, "rename-log.csv"), ["original path,new path,folder", ...j.items.filter(it => it.done).map(it => [path.join(j.folder, it.rel), path.join(j.out, it.done), it.folder].map(q).join(","))].join("\n") + "\n");
    const by = new Map(); for (const it of j.items) if (it.done) { const f = path.dirname(it.done); if (!by.has(f)) by.set(f, []); by.get(f).push(it); }
    const len = d => d ? (d >= 60 ? `${Math.floor(d / 60)}:${String(Math.round(d % 60)).padStart(2, "0")}` : `${d.toFixed(1)} s`) : "";
    const md = [`# ${path.basename(j.out)}`, "", `Sorted by Clyp from \`${j.folder}\` on ${new Date().toLocaleString("en-GB")}. ${j.items.filter(x => x.done).length} files. The originals were not touched; rename-log.csv traces every file back.`, ""];
    for (const [f, its] of [...by].sort((a, b) => a[0].localeCompare(b[0]))) {
      md.push(`## ${f} (${its.length})`, "", "| Name | Description | Tags | Length |", "| --- | --- | --- | --- |");
      for (const it of its) md.push(`| ${path.basename(it.done).replace(/\|/g, "/")} | ${(it.desc || "").replace(/\|/g, "/")} | ${(it.tags || []).join(", ")} | ${len(it.dur)} |`);
      md.push("");
    }
    fs.writeFileSync(path.join(j.out, "index.md"), md.join("\n"));
  } catch (e) { j.error = `The logs could not be written: ${e.message}`; }
  if (j.library !== "off") { emit(j, { t: "library" }); j.library = await feedLibrary(j); }
  finish(j, "done");
}

/** the sorted B-roll into the creator's own B-roll library (library/broll-sorted), with the descriptions and tags the scan
 *  already wrote, so Visuals can offer it without describing it again. Copies are clones again (no extra space). */
async function feedLibrary(j) {
  const broll = path.join(j.out, "B-roll");
  if (!isDir(broll)) return "No B-roll to add.";
  const into = path.join(LIB, clean(`Sorted – ${path.basename(j.folder)}`, 80));
  let dst = into; for (let k = 2; exists(dst); k++) dst = `${into} ${k}`;
  fs.mkdirSync(LIB, { recursive: true }); j.libDir = dst;
  const r = await sh("/bin/cp", ["-c", "-R", "-n", broll + "/", dst], 1800000);
  if (r.code && !exists(dst)) { try { fs.cpSync(broll, dst, { recursive: true, force: false }); } catch (e) { return `Could not add the B-roll: ${e.message}`; } }
  const clips = j.items.filter(it => it.done && it.done.startsWith("B-roll/")).map(it => ({ path: path.relative(LIB, path.join(dst, it.done.slice("B-roll/".length))),
    what: it.desc || "", tags: it.tags || [], duration: it.dur || null, look: it.look || null, frame: path.join(DIR, j.id, "f", `${it.n}-0.jpg`) }));
  const listFile = path.join(DIR, j.id, "broll.json"); fs.writeFileSync(listFile, JSON.stringify({ clips }));
  const x = await sh(PY, [FEED, LIB, listFile], 3600000);
  if (x.code) { console.error("sorted_broll:", x.err.slice(-800)); return `Copied into your B-roll library folder, but it could not be indexed yet: ${(x.err.trim().split("\n").pop() || "").slice(0, 160)}`; }
  const n = (x.out.match(/added (\d+)/) || [])[1];
  return `Added ${n || clips.length} B-roll clip${(n || clips.length) == 1 ? "" : "s"} to your B-roll library: Visuals can offer them in your edits.`;
}

/** a Drive link's "Sort it": nothing is copied. The plan is remembered in library/broll-linked/<folder name>
 *  (index.md + plan.json for a person, .broll/library.json for the asset search), each B-roll clip with its Drive id,
 *  so Visuals can offer it and an edit downloads only the clip it uses. */
async function remember(j) {
  fs.mkdirSync(j.out, { recursive: true });
  const rows = j.items.filter(it => it.folder && it.file);
  try {
    fs.writeFileSync(path.join(j.out, "plan.json"), JSON.stringify({ link: j.link, name: j.name, sorted: new Date().toISOString(),
      files: rows.map(it => ({ drive_id: it.drive, original: it.rel, folder: it.folder, name: it.file, desc: it.desc, tags: it.tags, duration: it.dur, ...(it.off ? { not_used: true } : {}) })) }, null, 1));
    const md = [`# ${j.name}`, "", `Planned by Clyp from ${j.link} on ${new Date().toLocaleString("en-GB")}. ${rows.length} files, remembered, not downloaded.`, ""];
    const by = new Map(); for (const it of rows) { if (!by.has(it.folder)) by.set(it.folder, []); by.get(it.folder).push(it); }
    for (const [f, its] of [...by].sort((a, b) => a[0].localeCompare(b[0]))) { md.push(`## ${f} (${its.length})`, ""); for (const it of its) md.push(`- **${it.file}** · ${it.desc || ""} · was \`${it.rel}\``); md.push(""); }
    fs.writeFileSync(path.join(j.out, "index.md"), md.join("\n"));
  } catch (e) { j.error = `The plan could not be saved: ${e.message}`; }
  j.written = rows.length; emit(j, { t: "wrote", n: 0, written: j.written });
  const clips = rows.filter(it => it.kind === "video" && it.folder.startsWith("B-roll")).map(it => ({ path: path.relative(LINKED, path.join(j.out, it.folder.replace(/^B-roll\/?/, ""), it.file)),
    what: it.desc || "", tags: it.tags || [], duration: it.dur || null, look: it.look || null, drive_id: it.drive, w: it.w || null, h: it.h || null, frame: path.join(DIR, j.id, "f", `${it.n}-0.jpg`),
    unusable: !!it.off }));   // a removed clip is remembered but marked unusable (asset search leaves it out; Put back clears it)
  if (!clips.length) j.library = "Remembered. No B-roll clips in it to add.";
  else if (j.library === "off") j.library = "off";
  else {
    emit(j, { t: "library" });
    const listFile = path.join(DIR, j.id, "broll.json"); fs.writeFileSync(listFile, JSON.stringify({ clips }));
    const x = await sh(PY, [FEED, LINKED, listFile], 3600000);
    j.library = x.code ? `Remembered, but the library could not be updated yet: ${(x.err.trim().split("\n").pop() || "").slice(0, 160)}`
      : `Remembered ${clips.length} B-roll clip${clips.length == 1 ? "" : "s"} from your Drive. Nothing was downloaded: a clip comes to this Mac only when an edit uses it.`;
  }
  finish(j, "done");
}
function finish(j, status) {
  j.status = status; j.finished = Date.now();
  if (current === j.id) current = null;
  countFolders(j); save(j); emit(j, { t: "done", job: markHere(j) });
  prune();
}
function start(b) {
  const link = isLink(b.folder) ? String(b.folder).trim() : "";
  const c = link ? { folder: link } : checkFolder(b.folder);
  if (c.error) return { error: c.error };
  if (current && ["scanning", "writing"].includes((jobs.get(current) || {}).status)) return { error: "Clyp is sorting another folder. Let it finish first." };
  const folder = c.folder, out = link ? "" : outFor(folder);
  if (!link) try { const probeDir = path.join(path.dirname(folder), `.aurai-write-${Date.now()}`); fs.mkdirSync(probeDir); fs.rmSync(probeDir, { recursive: true }); }
  catch { return { error: "Clyp can't write next to that folder. Move it somewhere you can save files (like Desktop) and try again." }; }
  const custom = (Array.isArray(b.folders) ? b.folders : String(b.folders || "").split(/[,\n]/)).map(s => clean(String(s), 40)).filter(Boolean).slice(0, 20);
  const id = "s" + Date.now().toString(36);
  const j = { id, folder, out, link, drive: link ? (b.drive === "download" ? "download" : "scan") : "", name: link ? "Drive folder" : path.basename(folder), custom: [...new Set(custom)], ai: b.ai !== false, limit: Math.max(0, Math.min(1000, Number(b.limit) || 0)), all: 0,
    status: "scanning", started: Date.now(), runAt: Date.now(), scanned: 0, finished: 0, total: 0, looked: 0, items: [], method: "", size: 0,
    counts: { videos: 0, photos: 0, audio: 0, other: 0, dups: 0, folders: 0 }, named: 0, toName: 0, unnamed: 0, written: 0, error: "", library: b.library === false ? "off" : "",
    // the client workspace it was sorted in (the owner 2026-12-15, folders split by workspace): it shows only there and under All clients
    client: /^[a-z0-9-]{1,60}$/.test(String(b.client || "")) ? String(b.client) : "" };
  fs.mkdirSync(path.join(DIR, id), { recursive: true });
  if (!exists(EMPTY_MCP)) fs.writeFileSync(EMPTY_MCP, JSON.stringify({ mcpServers: {} }));
  jobs.set(id, j); current = id; save(j);
  scan(j).catch(e => { j.error = String((e && e.message) || e).slice(0, 300); finish(j, "failed"); });
  return { id };
}

// ---------- colour grade (log_grade.py folder) ----------
const gradeFile = j => path.join(j.out, ".colour-grade.json");
const alive = pid => { try { process.kill(pid, 0); return true; } catch { return false; } };
function gradeState(j) {
  let g = null; try { g = JSON.parse(fs.readFileSync(gradeFile(j), "utf8")); } catch {}
  if (g && g.status === "running" && !alive(g.pid)) g.status = "stopped";       // the Mac restarted or it was killed
  return g || { status: "none", files: {} };
}
function gradeStart(j) {
  if (j.link && j.drive !== "download") return { error: "Colour grading needs the clips on this Mac. This Drive folder was only remembered, not downloaded." };
  if (j.status !== "done" || !isDir(j.out)) return { error: "Sort the folder first: the clips are graded in the sorted folder." };
  if (!LOG_GRADE) return { error: "The colour grade tool (log_grade.py) isn't in this Clyp folder." };
  const g = gradeState(j); if (g.status === "running") return { error: "Colour grading is already running on this folder." };
  // the library copy made from THIS sort only (feedLibrary records it). Never guessed from the folder's name: two clients
  // with a folder called "Footage" would share it (the owner 2026-11-20: "keep each user account seperated")
  const lib = j.libDir && path.dirname(j.libDir) === LIB ? j.libDir : "";
  const log = fs.openSync(path.join(DIR, j.id, "grade.log"), "a");
  const p = spawn(PY, [LOG_GRADE, "folder", j.out, ...(lib && isDir(lib) ? ["--also", lib] : [])], { detached: true, stdio: ["ignore", log, log] });
  p.unref(); fs.closeSync(log);
  return { ok: true, pid: p.pid };
}

// ---------- HTTP ----------
const send = (res, status, body) => { res.writeHead(status, { "Content-Type": "application/json", "Cache-Control": "no-store" }); res.end(JSON.stringify(body)); };
const readBody = req => new Promise(r => { let s = ""; req.on("data", d => { s += d; if (s.length > 2e6) req.destroy(); }); req.on("end", () => { try { r(JSON.parse(s || "{}")); } catch { r({}); } }); req.on("error", () => r({})); });
function events(req, res, j) {
  res.writeHead(200, { "Content-Type": "text/event-stream", "Cache-Control": "no-cache", Connection: "keep-alive", "X-Accel-Buffering": "no" });
  const fn = e => { try { res.write(`data: ${JSON.stringify(e)}\n\n`); } catch {} };
  fn({ t: "snap", job: markHere(j) });
  if (!subs.has(j.id)) subs.set(j.id, new Set()); subs.get(j.id).add(fn);
  const ping = setInterval(() => { try { res.write(": ping\n\n"); } catch {} }, 15000);
  req.on("close", () => { clearInterval(ping); const s = subs.get(j.id); if (s) s.delete(fn); });
}

setTimeout(() => {
  try { if (!exists(DIR)) return; for (const d of fs.readdirSync(DIR).filter(d => /^s[a-z0-9]+$/.test(d)).sort().reverse().slice(0, 8)) {
    try { if (JSON.parse(fs.readFileSync(jobFile(d), "utf8")).status === "scanning") { load(d, true); break; } } catch {} } } catch {}
}, 4000).unref?.();

/** /aurai/sort/... ; true when it answered. isOwnPage guards every write (only this app's own page may start or write a sort) */
module.exports = function sortApi(req, res, p, isOwnPage) {
  if (!p.startsWith("/aurai/sort")) return false;
  const r = p.replace(/^\/aurai\/sort\/?/, "").split("/").filter(Boolean), M = req.method, url = new URL(req.url, "http://x");
  const isWrite = M !== "GET" && M !== "HEAD";
  if (isWrite) { const o = req.headers.origin || req.headers.referer; if (!o || !isOwnPage(o)) { send(res, 403, { error: "Only Clyp's own page can do that." }); return true; } }
  (async () => {
    try {
      if (!r.length) {
        // ?client=<slug>: a client workspace sees only its own folders, and isn't sent to another client's running sort
        const cl = String(url.searchParams.get("client") || ""), mine = /^[a-z0-9-]{1,60}$/.test(cl) ? cl : "";
        const cur = current && (!mine || ((jobs.get(current) || load(current) || {}).client === mine)) ? current : null;
        return send(res, 200, { current: cur, recent: recent(mine) });
      }
      if (r[0] === "start" && M === "POST") { const x = start(await readBody(req)); return x.error ? send(res, 400, x) : send(res, 200, x); }
      // how big the folder is, before anything starts (a big one is offered "Try the first 30")
      if (r[0] === "count" && isLink(url.searchParams.get("folder"))) {
        const d = await driveList(url.searchParams.get("folder"), 20000), k = { folder: d.name, link: true, files: d.files.length, videos: 0, photos: 0, audio: 0 };
        for (const x of d.files) { const t = kindOf(x.rel); if (t === "video") k.videos++; else if (t === "photo") k.photos++; else if (t === "audio") k.audio++; }
        return send(res, 200, k);
      }
      if (r[0] === "count") {
        const c = checkFolder(url.searchParams.get("folder")); if (c.error) return send(res, 400, c);
        const f = walk(c.folder, 20000), k = { files: f.length, videos: 0, photos: 0, audio: 0, more: f.length >= 20000 };
        for (const x of f) { const t = kindOf(x.p); if (t === "video") k.videos++; else if (t === "photo") k.photos++; else if (t === "audio") k.audio++; }
        return send(res, 200, { folder: c.folder, ...k });
      }
      // the Mac's own folder window, only when the creator presses "Choose folder" (the server runs as them, so it opens on their screen)
      if (r[0] === "pick" && M === "POST") {
        const x = await sh("osascript", ["-e", `POSIX path of (choose folder with prompt "Pick the messy folder Clyp should sort")`], 600000);
        return send(res, 200, { folder: x.code === 0 ? x.out.trim().replace(/\/$/, "") : "" });
      }
      // a folder dropped on the page only tells its name: find it in the usual places
      if (r[0] === "find") {
        const name = path.basename(String(url.searchParams.get("name") || "")); if (!name) return send(res, 200, { found: [] });
        const places = [path.join(H, "Desktop"), path.join(H, "Downloads"), path.join(H, "Movies"), path.join(H, "Pictures"), path.join(H, "Documents"), H];
        return send(res, 200, { found: places.map(x => path.join(x, name)).filter(isDir) });
      }
      const j = load(r[0]); if (!j) return send(res, 404, { error: "No such sort" });
      if (r[1] === "events") return events(req, res, j);
      if (r[1] === "th") {
        const f = path.join(DIR, j.id, "f", `${Number(r[2]) | 0}-0.jpg`);
        if (!exists(f)) { res.writeHead(404); return res.end(); }
        res.writeHead(200, { "Content-Type": "image/jpeg", "Cache-Control": "max-age=86400" }); return fs.createReadStream(f).pipe(res);
      }
      // the live preview in the middle of the wheel: the clip itself (a range stream of the creator's own file, or Drive's
      // own link for a Drive folder, which the browser reads in pieces), and the frames the look pass took
      if (r[1] === "fr") {
        const f = path.join(DIR, j.id, "f", `${Number(r[2]) | 0}-${Math.min(3, Number(r[3]) | 0)}.jpg`);
        if (!exists(f)) { res.writeHead(404); return res.end(); }
        res.writeHead(200, { "Content-Type": "image/jpeg", "Cache-Control": "max-age=86400" }); return fs.createReadStream(f).pipe(res);
      }
      if (r[1] === "v") {
        const it = j.items[Number(r[2]) | 0];
        if (!it || it.kind !== "video") { res.writeHead(404); return res.end(); }
        const here = mirrorOf(it);
        if (it.src && !here) { res.writeHead(302, { Location: it.src }); return res.end(); }
        const f = here || path.join(j.folder, it.rel); let st; try { st = fs.statSync(f); } catch { res.writeHead(404); return res.end(); }
        const ext = path.extname(f).toLowerCase(), type = ext === ".mov" ? "video/quicktime" : ext === ".webm" ? "video/webm" : "video/mp4";
        const m = /bytes=(\d*)-(\d*)/.exec(req.headers.range || "");
        if (m) { const a = m[1] ? +m[1] : 0, b = Math.min(st.size - 1, m[2] ? +m[2] : a + 4 * 1024 * 1024);
          res.writeHead(206, { "Content-Type": type, "Accept-Ranges": "bytes", "Content-Range": `bytes ${a}-${b}/${st.size}`, "Content-Length": b - a + 1 });
          return fs.createReadStream(f, { start: a, end: b }).pipe(res); }
        res.writeHead(200, { "Content-Type": type, "Accept-Ranges": "bytes", "Content-Length": st.size }); return fs.createReadStream(f).pipe(res);
      }
      if (r[1] === "grade" && r[2] === "stop" && M === "POST") { if (j.out && isDir(j.out)) fs.writeFileSync(path.join(j.out, ".colour-grade.stop"), "stop"); return send(res, 200, { ok: true }); }
      if (r[1] === "grade" && M === "POST") { const x = gradeStart(j); return x.error ? send(res, 400, x) : send(res, 200, x); }
      if (r[1] === "grade") return send(res, 200, j.out && isDir(j.out) ? gradeState(j) : { status: "none", files: {} });
      if (r[1] === "stop" && M === "POST") { if (j.status === "scanning" || j.status === "writing") { j.status = "stopped"; j.stopWhy = "You pressed Stop. Press Try again to carry on (files already downloaded are kept)."; } return send(res, 200, { ok: true }); }
      if (r[1] === "resume" && M === "POST") { const x = resume(j, "You pressed Try again."); return x.error ? send(res, 400, x) : send(res, 200, x); }
      if (r[1] === "apply" && M === "POST") {
        if (j.status !== "review") return send(res, 400, { error: j.status === "done" ? "This folder is sorted already." : "The scan is not finished yet." });
        if (!j.link && exists(j.out)) j.out = outFor(j.folder);
        const b = await readBody(req); current = j.id; if (b.library === false) j.library = "off"; else if (b.library === true && j.library === "off") j.library = "";
        write(j, Array.isArray(b.edits) ? b.edits : []).catch(e => { j.error = String((e && e.message) || e).slice(0, 300); finish(j, "failed"); });
        return send(res, 200, { ok: true, out: j.out });
      }
      if (r[1] === "forget" && M === "POST") { const x = forget(j); return x.error ? send(res, 400, x) : send(res, 200, x); }
      if (r[1] === "use" && M === "POST") { const b = await readBody(req), x = setInUse(j, b.on !== false); return x.error ? send(res, 400, x) : send(res, 200, x); }
      if (r[1] === "remove" && M === "POST") { const b = await readBody(req), x = removeClips(j, b.ns, b.off !== false); return x.error ? send(res, 400, x) : send(res, 200, x); }
      if (r[1] === "recheck" && r[2] === "stop" && M === "POST") { if (j.re) j.re.stop = true; return send(res, 200, { ok: true }); }
      if (r[1] === "recheck" && M === "POST") {
        if (j.status !== "review") return send(res, 400, { error: j.status === "done" ? "This folder is sorted already." : "Wait until the plan is ready." });
        if (j.re) return send(res, 400, { error: "Clyp is checking them again right now." });
        if (current && current !== j.id && ["scanning", "writing"].includes((jobs.get(current) || {}).status)) return send(res, 400, { error: "Clyp is sorting another folder. Let it finish first." });
        recheck(j).catch(e => { j.error = String((e && e.message) || e).slice(0, 300); j.re = null; save(j); emit(j, { t: "review", job: markHere(j) }); });
        return send(res, 200, { ok: true });
      }
      if (r[1] === "reveal" && M === "POST") {
        const b = await readBody(req), sub = String(b.path || "").replace(/\.\.+/g, "");
        const f = sub ? path.join(j.out, sub) : j.out;
        if (!exists(f) || !(f === j.out || f.startsWith(j.out + "/"))) return send(res, 400, { error: "That folder is gone" });
        const x = await sh("open", b.select ? ["-R", f] : [f], 15000); return x.code === 0 ? send(res, 200, { ok: true }) : send(res, 400, { error: "Finder did not open. The folder is at " + f });
      }
      return send(res, 200, markHere(j));
    } catch (e) { send(res, 500, { error: String((e && e.message) || e).slice(0, 300) }); }
  })();
  return true;
};
