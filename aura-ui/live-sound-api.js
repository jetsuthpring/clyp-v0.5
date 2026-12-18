// Clyp's live sound (the owner 2026-11-10: "can we make the timeline live?"): the sound changes made on the Preview timeline
// (levels, the song, music off, a sound dropped, moved, swapped or added) are heard at once in the player and saved here,
// in the project's live-sound.json, instead of waiting in edits.json for Claude. The engine never reads this file;
// aurai-sound's sound_pairs.py does, in every mix (previews, note rounds, finals), so the export always has them, and
// `sound_pairs.py bake` puts them into the video with no new picture.
//
//   GET  /aurai/live/<id>            the state: {rev, mix, song, musicOff, sfx: {"<t0>": {off | t, gain}}, add: [{t, file, gain, ...}]}
//   PUT  /aurai/live/<id>            this page only: the whole state; answers it with a new rev
//   GET  /aurai/live/<id>/prep       older stems (before 2026-11-10) get each sound's own file and level (sound_pairs.py livecues)
//   GET  /aurai/live/<id>/song?p=    {start}: where a library song starts (library/index.json start_for 60, as the mixer reads it)
//   GET  /aurai/live/<id>/moments    the Visuals step's Sound tab: every sound moment with Claude's pick + 2-3 other sounds
//                                    (sound_pairs.py moments -> work/sound-moments.json, made again when its inputs change)
//   GET  /aurai/live/<id>/audio?p=   a sound or song the live player needs: in library/, or named by this project's stems or state
//   POST /aurai/live/<id>/upload?name=  this page only: a sound or song from the creator's computer into <project>/uploads/ (the Media
//                                    panel, the owner 2026-12-03: "drag and drop the sound ... just like we do on capcut"). Answers {src, name,
//                                    kind: "audio", duration, file}; a drop then puts it in "add" (a sound) or "song" (the music)
"use strict";
const fs = require("fs"), path = require("path"), { execFile } = require("child_process");

const ROOT = __dirname, PKG = path.join(ROOT, ".."), LIB = path.join(PKG, "library");
const STUDIO = process.env.STUDIO_HOME || path.join(PKG, ".studio-data");
const SOUND_PAIRS = path.join(PKG, ".claude", "skills", "aurai-sound", "scripts", "sound_pairs.py");
const AUDIO = /\.(wav|m4a|mp3|aac|aif|aiff|flac|ogg)$/i;
const AMIME = { ".wav": "audio/wav", ".m4a": "audio/mp4", ".aac": "audio/aac", ".mp3": "audio/mpeg", ".aif": "audio/aiff", ".aiff": "audio/aiff", ".flac": "audio/flac", ".ogg": "audio/ogg" };
const pdir = id => path.join(STUDIO, "projects", id);
const readJ = (f, d) => { try { return JSON.parse(fs.readFileSync(f, "utf8")); } catch { return d; } };
const out = (res, st, b) => { res.writeHead(st, { "Content-Type": "application/json", "Cache-Control": "no-store" }); res.end(JSON.stringify(b)); };
const num = (v, a, b) => typeof v === "number" && isFinite(v) && v >= a && v <= b;

// only what the player and the mixer read, in the shapes they read it
// a sound's own fade in / fade out in seconds (fi, fo; the owner 2026-12-04), on a live entry or a sound added live
const fades = x => { const o = {}; for (const q of ["fi", "fo"]) if (num(x[q], 0.01, 2)) o[q] = Math.round(x[q] * 100) / 100; return o; };
const addOf = (x, rev) => ({ id: String(x.id || "").slice(0, 40) || "a" + Date.now().toString(36), t: Math.round(x.t * 1000) / 1000,
  ...(typeof x.file === "string" && AUDIO.test(x.file) ? { file: x.file } : {}), ...(x.name ? { name: String(x.name).slice(0, 200) } : {}), ...(typeof x.kind === "string" ? { kind: x.kind.slice(0, 30) } : {}),
  ...(typeof x.swapOf === "string" ? { swapOf: x.swapOf.slice(0, 80) } : {}), ...(x.vo === true ? { vo: true } : {}), ...(num(x.off, 0, 36000) && x.off ? { off: Math.round(x.off * 1000) / 1000 } : {}), ...(num(x.full, 0.05, 36000) ? { full: Math.round(x.full * 1000) / 1000 } : {}), ...(num(x.dur, 0.05, 3600) ? { dur: Math.round(x.dur * 1000) / 1000 } : {}), ...(num(x.gain, -40, 24) && x.gain ? { gain: Math.round(x.gain * 10) / 10 } : {}), ...fades(x), r: num(x.r, 0, 1e15) ? x.r : rev });
function clean(b, rev) {
  const s = { rev, by: "Clyp live sound (aura-ui/live-sound-api.js)", at: new Date().toISOString() };
  const m = {}; for (const [k, lo, hi] of [["voice", -24, 24], ["music", -40, 24], ["sfx", -40, 24], ["duck", 0, 30]]) if (b.mix && num(b.mix[k], lo, hi)) m[k] = Math.round(b.mix[k] * 10) / 10;
  if (Object.keys(m).length) s.mix = m;
  // a whole track muted from its name on the timeline (the owner 2026-11-21: "like capcut or davinci ... it mutes the entire video,
  // until export if we toggle it off"): the mixer leaves it out of every mix; the stems keep it, so turning it back on is heard at once
  const mu = {}; for (const k of ["voice", "music", "sfx"]) if (b.mute && b.mute[k] === true) mu[k] = true;
  if (Object.keys(mu).length) s.mute = mu;
  if (b.song && typeof b.song.path === "string" && AUDIO.test(b.song.path)) s.song = { path: b.song.path, name: String(b.song.name || path.basename(b.song.path)).slice(0, 200) };
  if (b.musicOff === true) s.musicOff = true;
  // the music trimmed or slid on the timeline (the owner 2026-11-22): it plays from t0 to t1, `shift` s later than designed
  if (b.musicAt && num(b.musicAt.t0, 0, 36000) && num(b.musicAt.t1, 0, 36000) && b.musicAt.t1 > b.musicAt.t0) s.musicAt = { t0: Math.round(b.musicAt.t0 * 100) / 100, t1: Math.round(b.musicAt.t1 * 100) / 100, shift: num(b.musicAt.shift, -36000, 36000) ? Math.round(b.musicAt.shift * 100) / 100 : 0 };
  // the music split on the timeline and a piece of it deleted (2026-11-27): the split times, and the stretches heard as silence
  if (Array.isArray(b.musicSp)) { const v = b.musicSp.filter(x => num(x, 0, 36000)).slice(0, 50).map(x => Math.round(x * 1000) / 1000); if (v.length) s.musicSp = v; }
  if (Array.isArray(b.musicGap)) { const v = b.musicGap.filter(w => Array.isArray(w) && num(w[0], 0, 36000) && num(w[1], 0, 36000) && w[1] > w[0]).slice(0, 50).map(w => [Math.round(w[0] * 1000) / 1000, Math.round(w[1] * 1000) / 1000]); if (v.length) s.musicGap = v; }
  const sx = {}; for (const [k, v] of Object.entries(b.sfx && typeof b.sfx === "object" ? b.sfx : {}).slice(0, 500)) {
    if (!/^\d+(\.\d+)?$/.test(k) || !v || typeof v !== "object") continue;
    const e = {}; if (v.off === true) e.off = true; else if (num(v.t, 0, 36000)) e.t = Math.round(v.t * 1000) / 1000;
    if (num(v.gain, -40, 24) && v.gain) e.gain = Math.round(v.gain * 10) / 10;              // the sound's own volume, dB on top of its level (kept while it is off, for "Bring it back")
    Object.assign(e, fades(v));
    if (!e.off && e.t == null && e.gain == null && e.fi == null && e.fo == null) continue;
    if (typeof v.file === "string" && AUDIO.test(v.file)) e.file = v.file; if (typeof v.id === "string") e.id = v.id.slice(0, 80);
    if (e.off && v.add && num(v.add.t, 0, 36000)) e.add = addOf(v.add, rev);           // a removed sound that had been added live: kept so "Bring it back" can
    sx[k] = e;
  }
  if (Object.keys(sx).length) s.sfx = sx;
  const add = (Array.isArray(b.add) ? b.add : []).slice(0, 300).filter(x => x && num(x.t, 0, 36000)).map(x => addOf(x, rev));
  if (add.length) s.add = add;
  return s;
}
function body(req, max) { return new Promise((ok, no) => { let s = ""; req.on("data", d => { s += d; if (s.length > max) { no(new Error("too big")); req.destroy(); } }); req.on("end", () => ok(s)); req.on("error", no); }); }

// library/index.json start_for 60, read again only when the file changes
let IDX = { m: 0, by: new Map() };
function songStart(p) {
  const f = path.join(LIB, "index.json"); let st; try { st = fs.statSync(f); } catch { return 0; }
  if (st.mtimeMs !== IDX.m) { const by = new Map(); for (const it of (readJ(f, {}).items || [])) for (const x of it.files || []) by.set(x, +((it.start_for || {})["60"]) || 0); IDX = { m: st.mtimeMs, by }; }
  return IDX.by.get(p) || 0;
}
const PREP = new Map();
// a preview whose template mixes its own sound has no stems: tools/make_stems.py separates them from the preview's own sound
// (voice, music, each listed sound), named after that preview, so a song swap or a music trim plays live there too (2026-11-27).
// One try per preview file: a failure is kept in work/stems-src/failed.json and not tried again until the preview changes.
const MAKE_STEMS = path.join(ROOT, "tools", "make_stems.py");
function makeStems(id) {
  const d = pdir(id), pv = readJ(path.join(d, "preview.json"), {}), vf = pv.video ? path.join(d, pv.video) : null; let st;
  try { st = fs.statSync(vf); } catch { return Promise.resolve({ ok: false, why: "no preview" }); }
  const sig = `${pv.video}|${st.size}|${Math.round(st.mtimeMs)}`, ff = path.join(d, "work", "stems-src", "failed.json"), was = readJ(ff, null);
  if (was && was.sig === sig) return Promise.resolve({ ok: false, why: was.why });
  const k = "make:" + id; if (PREP.has(k)) return PREP.get(k);
  const p = new Promise(ok => execFile("python3", [MAKE_STEMS, id, "--force"], { timeout: 900000, env: { ...process.env, STUDIO_HOME: STUDIO } }, (e, so, se) => {
    PREP.delete(k); const m = readJ(path.join(d, "review", "stems", "stems.json"), null);
    if (!e && m && m.files && m.files.voice) return ok({ ok: true, made: true });
    const why = String(se || (e && e.message) || "no stems").trim().slice(-300);
    try { fs.mkdirSync(path.dirname(ff), { recursive: true }); fs.writeFileSync(ff, JSON.stringify({ sig, why })); } catch {}
    ok({ ok: false, why });
  }));
  PREP.set(k, p); return p;
}
function prep(id) {
  const f = path.join(pdir(id), "review", "stems", "stems.json"), m = readJ(f, null);
  const pv = readJ(path.join(pdir(id), "preview.json"), {}), stale = m && m.separated && pv.video && path.basename(pv.video) !== m.render;   // made by make_stems for an older preview
  if (!m || !m.files || !m.files.voice || stale) return makeStems(id);
  if (Array.isArray(m.cues) && ("music" in m)) return Promise.resolve({ ok: true });
  if (PREP.has(id)) return PREP.get(id);
  const p = new Promise(ok => execFile("python3", [SOUND_PAIRS, "livecues", id], { timeout: 120000, env: { ...process.env, STUDIO_HOME: STUDIO } }, (e, so, se) => { PREP.delete(id); ok(e ? { ok: false, why: String(se || e.message).slice(-300) } : { ok: true }); }));
  PREP.set(id, p); return p;
}
function allowed(id, f) {
  const r = path.resolve(f); if (!AUDIO.test(r)) return false;
  if (r.startsWith(LIB + path.sep) || r.startsWith(path.join(pdir(id), "uploads") + path.sep)) return true;      // the library, or this video's own uploads
  const m = readJ(path.join(pdir(id), "review", "stems", "stems.json"), {}), s = readJ(path.join(pdir(id), "live-sound.json"), {});
  const named = [...(m.cues || []).map(c => c.file), ...(m.inMusic || []).map(c => c.file), m.music && m.music.song, ...Object.values(m.kinds || {}).flatMap(k => k.files || []), s.song && s.song.path, ...(s.add || []).map(x => x.file), ...(m.suggest || []).flatMap(x => (x.opts || []).map(o => o.file)),
    ...(readJ(path.join(pdir(id), "work", "sound-moments.json"), {}).moments || []).flatMap(x => [x.file, ...(x.opts || []).map(o => o.file)])];   // + the sounds suggested for each moment (2026-11-27)
  return named.some(x => x && path.resolve(x) === r);
}

// the Sound tab's moments: made again when the build, the plan, the pictures, Claude's draft or the style changed since
const MOM = new Map();
function soundMoments(id) {
  const d = pdir(id), f = path.join(d, "work", "sound-moments.json"), mt = x => { try { return fs.statSync(x).mtimeMs; } catch { return 0; } };
  const inputs = ["review/stems/stems.json", "work/sound-plan.json", "work/sound-draft.json", "visuals.json"].map(x => mt(path.join(d, x)));
  const cur = readJ(f, null), ch = readJ(path.join(d, "choices.json"), {}), style = typeof ch.style === "string" ? ch.style : (ch.style && ch.style.id) || null;
  if (cur && mt(f) >= Math.max(...inputs) && (cur.style || null) === style) return Promise.resolve({ ok: true, ...cur });     // a pick saved in choices.json changes nothing here
  if (MOM.has(id)) return MOM.get(id);
  const p = new Promise(ok => execFile("python3", [SOUND_PAIRS, "moments", d], { timeout: 180000, env: { ...process.env, STUDIO_HOME: STUDIO } }, (e, so, se) => {
    MOM.delete(id); const r = readJ(f, null); ok(r && !e ? { ok: true, ...r } : { ok: false, why: String(se || (e && e.message) || "no moments").slice(-300), ...(r || {}) }); }));
  MOM.set(id, p); return p;
}

// ---------- your own voice, recorded in the Edit tab (the owner 2026-12-05: "add the audio mic so that when they edit they can just click it
// and our editing system record, we can drop it on the time line then use. make sure the audio quality is loud and clear"). The page
// sends the raw mic take (opus, 256 kb/s, no browser processing); ffmpeg makes it a broadcast-style voice ("make sure the audio get the
// best quality"): rumble cut (80 Hz), light noise reduction, the silence trimmed off both ends, a little low-mid mud taken out and some
// presence for clarity, gentle compression, de-ess, then levelled to -16 LUFS (the level the main voice is mixed at) in TWO passes:
// measured first, then applied as one even gain (linear), so a short take never pumps; a limiter keeps every peak under -1.5 dBFS.
// Takes live in the video's uploads/ (rec-*.wav, the player and Export may read them) and are listed in uploads/recordings.json.
// A take dropped on the timeline is a sound added live with vo: true (full length, on the voice, its own volume and fades).
const VOICE_PRE = "highpass=f=80,afftdn=nr=10:nf=-50," +
  "silenceremove=start_periods=1:start_threshold=-48dB:start_silence=0.12,areverse,silenceremove=start_periods=1:start_threshold=-48dB:start_silence=0.25,areverse," +
  "equalizer=f=280:t=q:w=1.2:g=-2,equalizer=f=3500:t=q:w=1.4:g=2.5,equalizer=f=11000:t=q:w=0.8:g=1," +
  "acompressor=threshold=0.125:ratio=2.5:attack=8:release=150:makeup=1.4:knee=4,deesser=i=0.3";
const LOUD = "I=-16:TP=-1.5:LRA=11";
function cleanVoice(raw, wav, done) {                                      // pass 1 measures, pass 2 applies; single pass if the measure fails
  execFile("ffmpeg", ["-hide_banner", "-nostats", "-i", raw, "-af", VOICE_PRE + ",loudnorm=" + LOUD + ":print_format=json", "-f", "null", "-"], { timeout: 180000, maxBuffer: 8e6 }, (e, so, se) => {
    let m = null; try { const j = String(se).slice(String(se).lastIndexOf("{")); m = JSON.parse(j.slice(0, j.indexOf("}") + 1)); } catch {}
    const ok = m && [m.input_i, m.input_tp, m.input_lra, m.input_thresh, m.target_offset].every(v => isFinite(parseFloat(v))) && parseFloat(m.input_i) > -70;
    const ln = ok ? `loudnorm=${LOUD}:measured_I=${m.input_i}:measured_TP=${m.input_tp}:measured_LRA=${m.input_lra}:measured_thresh=${m.input_thresh}:offset=${m.target_offset}:linear=true` : "loudnorm=" + LOUD;
    execFile("ffmpeg", ["-v", "error", "-y", "-i", raw, "-af", VOICE_PRE + "," + ln + ",alimiter=limit=0.84:attack=3:release=60:level=false", "-ar", "48000", "-ac", "2", "-c:a", "pcm_s24le", wav], { timeout: 180000 }, done);
  });
}
// the waveform of a sound the timeline draws (a recording, an added sound): its loudest point every 1/50 s, cached beside the file
function peaksOf(f) {
  const pf = f + ".peaks.json";
  try { if (fs.statSync(pf).mtimeMs >= fs.statSync(f).mtimeMs) { const c = readJ(pf, null); if (c && Array.isArray(c.peaks)) return Promise.resolve(c); } } catch {}
  return new Promise(ok => {
    const RATE = 50, SR = 2000, per = SR / RATE, chunks = [], p = require("child_process").spawn("ffmpeg", ["-v", "error", "-i", f, "-ac", "1", "-ar", String(SR), "-f", "f32le", "-"]);
    p.stdout.on("data", c => chunks.push(c)); p.on("error", () => ok(null));
    p.on("close", code => {
      if (code) return ok(null); const b = Buffer.concat(chunks), n = Math.floor(b.length / 4), pk = []; let mx = 0;
      for (let i = 0; i < n; i++) { const v = Math.abs(b.readFloatLE(i * 4)); if (v > mx) mx = v; if ((i + 1) % per === 0) { pk.push(Math.round(Math.min(1, mx) * 100) / 100); mx = 0; } }
      if (n % per) pk.push(Math.round(Math.min(1, mx) * 100) / 100);
      const r = { rate: RATE, peaks: pk }; try { fs.writeFileSync(pf, JSON.stringify(r)); } catch {} ok(r);
    });
  });
}
const takesOf = dir => { const f = path.join(dir, "uploads", "recordings.json"), L = readJ(f, []); return (Array.isArray(L) ? L : []).filter(x => x && x.file && fs.existsSync(x.file)); };
function record(req, res, dir) {
  const ud = path.join(dir, "uploads"), stamp = Date.now().toString(36), raw = path.join(ud, "rec-" + stamp + ".raw"), wav = path.join(ud, "rec-" + stamp + ".wav");
  try { fs.mkdirSync(ud, { recursive: true }); } catch {}
  let size = 0, bad = false; const ws = fs.createWriteStream(raw);
  req.on("data", c => { size += c.length; if (size > 200e6 && !bad) { bad = true; req.destroy(); ws.destroy(); fs.rm(raw, { force: true }, () => {}); out(res, 413, { error: "That take is too long (200 MB at most)" }); } });
  req.pipe(ws); ws.on("error", e => { if (!bad) out(res, 500, { error: String(e.message) }); });
  ws.on("finish", () => { if (bad) return;
    cleanVoice(raw, wav, e => {
      fs.rm(raw, { force: true }, () => {});
      if (e) { fs.rm(wav, { force: true }, () => {}); out(res, 400, { error: "That take didn't record any sound. Check the mic and try again." }); return; }
      execFile("ffprobe", ["-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", wav], { timeout: 20000 }, (e2, so) => {
        const d = parseFloat(so); if (e2 || !(d > 0.15)) { fs.rm(wav, { force: true }, () => {}); out(res, 400, { error: "That take was silent. Check the mic and try again." }); return; }
        const L = takesOf(dir), n = L.reduce((a, x) => Math.max(a, +x.n || 0), 0) + 1, t = { n, name: "Take " + n, file: wav, dur: Math.round(d * 1000) / 1000, at: new Date().toISOString() };
        const lf = path.join(ud, "recordings.json"); fs.writeFileSync(lf + ".tmp", JSON.stringify([t, ...L], null, 1)); fs.renameSync(lf + ".tmp", lf);
        peaksOf(wav).then(pk => { if (pk) t.peaks = pk.peaks; out(res, 200, t); }); }); }); });
}

module.exports = function liveSound(req, res, p, isOwnPage, sendFile) {
  const m = p.match(/^\/aurai\/live\/([A-Za-z0-9._-]+)(?:\/(prep|song|audio|moments|upload|record|takes|peaks))?$/); if (!m || m[1].startsWith(".")) return false;
  const id = m[1], dir = pdir(id), q = new URL(req.url, "http://x").searchParams;
  if (!fs.existsSync(path.join(dir, "project.json"))) { out(res, 404, { error: "no such project" }); return true; }
  const f = path.join(dir, "live-sound.json");
  if (!m[2] && req.method === "GET") { out(res, 200, readJ(f, { rev: 0 })); return true; }
  if (!m[2] && req.method === "PUT") {
    const o = req.headers.origin || req.headers.referer; if (!o || !isOwnPage(o)) { out(res, 403, { error: "no" }); return true; }
    body(req, 2e5).then(t => {
      const b = JSON.parse(t || "{}"), was = readJ(f, { rev: 0 }), rev = Math.max(Date.now(), (+was.rev || 0) + 1), s = clean(b, rev);
      const tmp = f + ".tmp-" + process.pid; fs.writeFileSync(tmp, JSON.stringify(s, null, 1)); fs.renameSync(tmp, f); out(res, 200, s);
    }).catch(e => out(res, 400, { error: String(e.message) }));
    return true;
  }
  if (m[2] === "record") {
    if (req.method !== "POST") { out(res, 405, { error: "no" }); return true; }
    const o = req.headers.origin || req.headers.referer; if (!o || !isOwnPage(o)) { out(res, 403, { error: "no" }); return true; }
    record(req, res, dir); return true;
  }
  if (m[2] === "takes" && req.method === "DELETE") {                        // off the list only: a take already on the timeline keeps playing
    const o = req.headers.origin || req.headers.referer; if (!o || !isOwnPage(o)) { out(res, 403, { error: "no" }); return true; }
    const L = takesOf(dir), keep = L.filter(x => x.file !== q.get("p")), lf = path.join(dir, "uploads", "recordings.json");
    fs.writeFileSync(lf + ".tmp", JSON.stringify(keep, null, 1)); fs.renameSync(lf + ".tmp", lf); out(res, 200, { takes: keep }); return true;
  }
  if (m[2] === "upload") {
    if (req.method !== "POST") { out(res, 405, { error: "no" }); return true; }
    const o = req.headers.origin || req.headers.referer; if (!o || !isOwnPage(o)) { out(res, 403, { error: "no" }); return true; }
    const nm = path.basename(String(q.get("name") || "sound.wav")).replace(/[^\w.\- ()]+/g, "_").slice(-120);
    if (!AUDIO.test(nm)) { out(res, 400, { error: "Not a sound file (wav, mp3, m4a, aac, aif, flac, ogg)" }); return true; }
    const ud = path.join(dir, "uploads"), name = Math.random().toString(16).slice(2, 8) + "-" + nm, fp = path.join(ud, name);
    try { fs.mkdirSync(ud, { recursive: true }); } catch {}
    let size = 0, bad = false; const ws = fs.createWriteStream(fp + ".part");
    req.on("data", c => { size += c.length; if (size > 300e6 && !bad) { bad = true; req.destroy(); ws.destroy(); fs.rm(fp + ".part", { force: true }, () => {}); out(res, 413, { error: "too big (300 MB at most)" }); } });
    req.pipe(ws); ws.on("finish", () => { if (bad) return; fs.renameSync(fp + ".part", fp);
      execFile("ffprobe", ["-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", fp], { timeout: 20000 }, (e, so) => {
        const d = parseFloat(so); if (e || !(d > 0)) { fs.rm(fp, { force: true }, () => {}); out(res, 400, { error: "That file doesn't play as sound" }); return; }
        out(res, 200, { src: "uploads/" + name, name: nm, kind: "audio", duration: Math.round(d * 1000) / 1000, file: fp }); }); });
    ws.on("error", e => { if (!bad) out(res, 500, { error: String(e.message) }); });
    return true;
  }
  if (req.method !== "GET" && req.method !== "HEAD") { out(res, 405, { error: "no" }); return true; }
  if (m[2] === "prep") { prep(id).then(r => out(res, r.ok ? 200 : 409, r)); return true; }
  if (m[2] === "moments") { soundMoments(id).then(r => out(res, r.ok ? 200 : 409, r)); return true; }
  if (m[2] === "takes") { out(res, 200, { takes: takesOf(dir) }); return true; }
  if (m[2] === "song") { out(res, 200, { start: songStart(q.get("p") || "") }); return true; }
  const a = q.get("p") || ""; let ok = false; try { ok = allowed(id, a) && fs.statSync(a).isFile(); } catch {}
  if (!ok) { res.writeHead(404); res.end(); return true; }
  if (m[2] === "peaks") { peaksOf(path.resolve(a)).then(r => out(res, r ? 200 : 409, r || { error: "no waveform" })); return true; }
  sendFile(req, res, path.resolve(a), AMIME[path.extname(a).toLowerCase()]); return true;
};
