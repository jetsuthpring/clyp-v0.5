// "What plays at 0:11?" for the chief (the owner 2026-12-05, via the Product Demo session: the side chat as his assistant, "at 11
// seconds, fix that"). The chat sends the playhead with every message (chief.js); the chief's clyp-at tool asks this module what
// is on screen and in the ear at a moment, so a note at a time becomes a fix on the right thing.
//   Clyp / Explainer Studio videos: the Preview timeline (review/timeline.json, the final video's clock): captions, B-roll,
//     graphics, sound, music, cuts, with their ids, ready for a direct edit (PUT /api/projects/<id>/edits).
//   Full Visual (Keyframes) videos: the reel's words.json (the voice clock): the words said, the words on screen, the scene.
"use strict";
const fs = require("fs"), path = require("path");
const kf = require("./keyframes-api.js");

const readJSON = (f, d) => { try { return JSON.parse(fs.readFileSync(f, "utf8")); } catch { return d; } };
const mmss = (s) => { s = Math.max(0, +s || 0); const m = Math.floor(s / 60), r = s - m * 60; return `${m}:${r < 10 ? "0" : ""}${r.toFixed(1)}`; };
const num = (x) => Math.round((+x || 0) * 100) / 100;
function parseT(x) {   // 11 · 11.5 · 0:11 · 1:02.5 · "11s"
  const s = String(x ?? "").trim().replace(/s(ec(onds?)?)?$/i, "");
  const m = s.match(/^(\d+):(\d{1,2}(?:\.\d+)?)$/);
  if (m) return +m[1] * 60 + +m[2];
  const n = parseFloat(s);
  return Number.isFinite(n) && n >= 0 ? n : null;
}

// ---------- a Clyp project: its Preview timeline
function studioAt(STUDIO, id, t, win) {
  const dir = path.join(STUDIO, "projects", id);
  if (!fs.existsSync(dir)) return null;
  const tl = readJSON(path.join(dir, "review", "timeline.json"), null);
  if (!tl || !Array.isArray(tl.events)) {
    if (kf.reelFor && kf.reelFor(id)) return null;   // a Keyframes video keeps its clock in its reel (kfAt)
    return `VIDEO ${id}: no Preview timeline yet (review/timeline.json), so nothing is placed on a clock. Before the Preview step a time means the rough cut: read the project with clyp-api GET /api/projects/${id} (cut.words are recording seconds) and say what you found, or hand the step back with a time-stamped note.`;
  }
  const D = +tl.duration || 0, ev = tl.events.filter((e) => e && e.t0 != null && e.t1 != null);
  const lines = [`VIDEO ${id} · Preview timeline (the finished video's clock${D ? `, ${mmss(D)} long` : ""}) · AT ${mmss(t)} (${num(t)} s)`];
  if (D && t > D + 0.05) lines.push(`NOTE: ${mmss(t)} is past the end (${mmss(D)}). Ask the owner which moment he means.`);
  const show = (e) => { const { id: eid, type, t0, t1, text, emphasis, slot } = e; return `- ${type} [${eid}] ${num(t0)}–${num(t1)} s${text ? ` "${String(text).slice(0, 140)}"` : ""}${Array.isArray(emphasis) && emphasis.length ? ` (stands out: ${emphasis.join(", ")})` : ""}${slot ? ` (slot ${slot})` : ""}`; };
  const at = ev.filter((e) => e.t0 <= t + 0.04 && e.t1 >= t - 0.04 && e.type !== "music");
  const music = ev.filter((e) => e.type === "music" && e.t0 <= t && e.t1 >= t);
  const full = (e) => `${show(e)}\n    from: ${JSON.stringify({ type: e.type, t0: e.t0, t1: e.t1, text: e.text, ...(e.emphasis ? { emphasis: e.emphasis } : {}), ...(e.slot ? { slot: e.slot } : {}) })}`;
  lines.push(`ON SCREEN / PLAYING AT ${mmss(t)}:`, ...(at.length ? at.map(full) : ["- nothing but the main footage (no caption, picture, graphic or sound event)"]), ...music.map(show));
  const near = ev.filter((e) => !at.includes(e) && e.type !== "music" && e.t1 >= t - win && e.t0 <= t + win);
  if (near.length) lines.push(`JUST BEFORE / AFTER (±${win} s):`, ...near.map(show));
  const tr = Array.isArray(tl.transcript) ? tl.transcript : [];
  const i = tr.reduce((b, s, k) => (+s.t <= t ? k : b), -1);
  const said = tr.slice(Math.max(0, i - 1), i + 2).map((s, k, a) => `${a[k] === tr[i] ? "▶ " : "  "}${mmss(s.t)} "${String(s.text || "").slice(0, 160)}"`);
  if (said.length) lines.push("SAID AROUND IT:", ...said);
  const sec = (tl.sections || []).find((s) => s.t0 <= t && s.t1 >= t);
  if (sec) lines.push(`LAYOUT: ${sec.label} (${num(sec.t0)}–${num(sec.t1)} s)`);
  lines.push(`TO FIX ONE OF THESE: clyp-api PUT /api/projects/${id}/edits '{"items":[{"id":"<new short id>","kind":"<caption-text|caption-emphasis|move|remove|graphic-text|sfx-mute|slot-media|...>","target":"<event id from above>","from":<its "from" line above>,"to":<the change>,"t":<t0>,"t1":<t1>,"status":"pending"}]}', then send them to Claude: clyp-api POST /api/projects/${id}/next '{"stage":"preview","action":"edits"}'. Anything a direct edit can't say (a different picture, a new animation, a sound that fits better): a note pinned to the moment, clyp-api PUT /api/projects/${id}/notes '{"notes":[{"id":"<new short id>","t":${num(t)},"t1":<end>,"text":"<the fix, in plain words>","eventId":"<event id, if it's about one>","status":"open","updatedAt":"<now, ISO>"}]}', then clyp-api POST /api/projects/${id}/next '{"stage":"preview","action":"notes"}'.`);
  return lines.join("\n");
}

// ---------- a Full Visual (Keyframes) video: the reel's words.json
function kfAt(id, t, win) {
  const info = kf.reelFor ? kf.reelFor(id) : null;
  if (!info) return null;
  const main = (info.reels || []).find((d) => !/-h\d+$/.test(d)) || (info.reels || [])[0];
  const W = main ? readJSON(path.join(main, "words.json"), null) : null;
  if (!W || !Array.isArray(W.words) || !W.words.length) {
    return `VIDEO ${id} (Keyframes · ${info.template}): no word timing yet (the reel has no words.json), so a time can't be matched to a line. Read its steps with clyp-api GET /aurai/kf/v/${id} and send the fix as a note: clyp-api POST /aurai/kf/v/${id} '{"action":"note","step":"<its current step>","note":"at ${mmss(t)}: <the fix>"}'.`;
  }
  const w = W.words, D = +W.duration || w.at(-1).e;
  let wi = w.findIndex((x) => x.t <= t + 0.02 && x.e >= t - 0.02);
  const between = wi < 0;
  if (wi < 0) wi = Math.max(0, w.reduce((b, x, k) => (x.t <= t ? k : b), 0));
  const scenes = Array.isArray(W.scenes) ? W.scenes : [];
  const si = scenes.reduce((b, s, k) => ((+s.firstWord || 0) <= wi ? k : b), -1);
  const sc = scenes[si], next = scenes[si + 1];
  const sStart = sc ? w[+sc.firstWord || 0]?.t : 0, sEnd = next ? w[+next.firstWord]?.t : D;
  const blk = (W.blocks || []).find((b) => Array.isArray(b.words) && b.words[0] <= wi && b.words[1] >= wi);
  const join = (a, b) => w.slice(a, b + 1).map((x) => x.w).join(" ");
  const lo = w.findIndex((x) => x.e >= t - win), hi = w.reduce((b, x, k) => (x.t <= t + win ? k : b), wi);
  const lines = [
    `VIDEO ${id} · Keyframes ${info.template} · reel ${path.basename(main)} · the voice clock (${mmss(D)} long) · AT ${mmss(t)} (${num(t)} s)`,
    ...(t > D + 0.05 ? [`NOTE: ${mmss(t)} is past the end of the voice (${mmss(D)}). Ask the owner which moment he means.`] : []),
    `SAID AT ${mmss(t)}: ${between ? "(a pause; the word just before) " : ""}"${w[wi].w}" (${num(w[wi].t)}–${num(w[wi].e)} s)`,
    `SAID AROUND IT (±${win} s): "${join(Math.max(0, lo), Math.max(lo, hi))}"`,
    ...(blk ? [`WORDS ON SCREEN: "${join(blk.words[0], blk.words[1])}" (slot ${blk.slot || "?"})`] : []),
    ...(sc ? [`SCENE ${si + 1} of ${scenes.length}: "${sc.id}" (${num(sStart)}–${num(sEnd)} s${sc.ground ? `, ${sc.ground} ground` : ""}); its code is in ${path.join(main, "scenes")}, its plan in ${path.join(main, "plan.md")}`] : []),
    `The opening (Pick hook) is a separate clip laid over the first lines; a time in the first seconds may mean the picked opening.`,
    `TO FIX: Full Visual has no direct timeline edits. Send the fix as a note to its current step: clyp-api POST /aurai/kf/v/${id} '{"action":"note","step":"<current step from GET /aurai/kf/v/${id}>","note":"at ${mmss(t)} (scene ${si + 1} \\"${sc ? sc.id : "?"}\\", the line \\"${w[wi].w}…\\"): <the fix, in plain words>"}'`,
  ];
  return lines.join("\n");
}

module.exports = function whatPlaysAt({ STUDIO, video, t, win = 1.5 }) {
  video = String(video || "").trim();
  if (!/^[\w.-]+$/.test(video) || video === "_all") return { ok: false, text: "clyp-at: which video? No video is open. Use clyp-at <video id> <seconds>, the id from the [Clyp · …] line or clyp-api GET /api/projects." };
  const sec = parseT(t);
  if (sec == null) return { ok: false, text: `clyp-at: "${t}" isn't a time. Use seconds (11, 11.5) or m:ss (0:11).` };
  const out = studioAt(STUDIO, video, sec, win) || kfAt(video, sec, win);
  if (!out) return { ok: false, text: `clyp-at: no video "${video}" in this app (not a Clyp project, not a Keyframes video). AI animation videos (#/ai/<id>) have no timeline: read GET /aurai/anim/v/<id> and send the fix as a note to its step.` };
  return { ok: true, text: out };
};
module.exports.parseT = parseT;
module.exports.mmss = mmss;
