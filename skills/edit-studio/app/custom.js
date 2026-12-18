// Clyp: the creator's own media and remembered preferences (server side). Thin routes, one line each in server.js.
// POST /api/projects/<id>/upload?name=   a clip, photo or screenshot for a visual slot, kept in <project>/uploads/
// GET, POST /api/rules, DELETE /api/rules/<id>, GET /api/projects/<id>/rules   remembered preferences ($STUDIO_HOME/rules.json, protocol.md "Their rules")
// track(id, choices) runs on every choices save: it notes what this video changed from the template, so the same change on two videos can be offered once as a rule.
const fs = require("fs"), path = require("path"), crypto = require("crypto"), { pipeline } = require("stream");

module.exports = ({ HOME, SKILL, pdir, need, run, send, bad, readJSON, writeJSON, bodyObj, obj, arr, exists, isFile, projectOf, isSample, editLocked, VIDEO_EXT, log }) => {
  const IMAGE_EXT = /\.(png|jpe?g|webp|gif|bmp|tiff?|avif|heic|heif)$/i, RULES = path.join(HOME, "rules.json");
  const catalog = () => obj(readJSON(path.join(SKILL, "catalog/catalog.json"), {}));
  const styleIn = (cat, id) => arr(cat.styles).find(s => s && s.id === id) || null;
  const nameOf = (list, id) => (arr(list).find(x => x && x.id === id) || {}).name || id;

  // ---------- a file for a visual slot. The project keeps its own copy, so nothing depends on where the creator's file sits
  async function describe(f) {     // what the page needs: kind, size, length, a still for a clip
    const kind = VIDEO_EXT.test(f) ? "video" : "image", out = { kind };
    try {
      const r = await run("ffprobe", ["-v", "error", "-select_streams", "v:0", "-show_entries", "stream=width,height:format=duration", "-of", "json", f]), p = JSON.parse(r.stdout || r || "{}"), s = arr(p.streams)[0] || {};
      if (+s.width && +s.height) { out.width = +s.width; out.height = +s.height; }
      if (kind === "video" && +obj(p.format).duration > 0) out.duration = +(+p.format.duration).toFixed(3);
    } catch (e) { log("upload probe:", e.message || e); }
    if (kind === "video") { const th = f + ".thumb.jpg"; try { await run("ffmpeg", ["-nostdin", "-v", "error", "-y", "-ss", "0.1", "-i", f, "-frames:v", "1", "-vf", "scale=480:-2", "-q:v", "3", th]); if (isFile(th)) out.thumb = path.basename(th); } catch {} }
    return out;
  }
  function upload(req, res, id, name) {
    if (editLocked(id)) { req.resume(); return send(res, 409, { error: "This edit is finished. Make a new version to change it." }); }
    const orig = path.basename(name || "").normalize("NFC");
    if (!orig || !(VIDEO_EXT.test(orig) || IMAGE_EXT.test(orig))) { req.resume(); return send(res, 400, { error: `That isn't a video or a picture: ${orig || "no file name"}` }); }
    const dir = path.join(pdir(id), "uploads"); fs.mkdirSync(dir, { recursive: true });
    const clean = orig.replace(/[^\p{L}\p{N}.\- ]/gu, "_").slice(-120), f = path.join(dir, crypto.randomBytes(3).toString("hex") + "-" + clean), out = fs.createWriteStream(f, { flags: "wx" });
    pipeline(req, out, async err => {
      if (err) { fs.unlink(f, () => {}); return send(res, err.code === "ENOSPC" ? 507 : 500, { error: "Couldn't save that file: " + (err.code === "ENOSPC" ? "the drive is full" : err.message) }); }
      let file = f;
      if (/\.hei[cf]$/i.test(f)) {                                                // an iPhone photo: browsers can't show it, so keep a JPEG (macOS's own sips)
        const j = f.replace(/\.[^.]+$/, ".jpg");
        try { await run("sips", ["-s", "format", "jpeg", f, "--out", j]); if (isFile(j)) { fs.unlink(f, () => {}); file = j; } } catch (e) { log("heic:", e.message || e); }
      }
      send(res, 200, { src: path.relative(pdir(id), file), name: orig, ...(await describe(file)) });
    });
  }

  // ---------- remembered preferences. What counts as "the same change": the same setting going the same way (bigger, smaller) or to the same value
  const pct = v => Math.round(v * 100) + "%";
  function changesOf(C, cat) {
    const sid = C.style; if (typeof sid !== "string" || !sid) return { sid: null, out: [] };
    const S = styleIn(cat, sid); if (!S) return { sid: null, out: [] };                // a saved style already is their rule set
    const L = obj(C.look), SD = obj(C.sound), out = [], put = (key, bucket, text) => out.push({ key, bucket: String(bucket), text });
    const size = obj(L.hookOpts).size; if (+size && +size !== 1) put("hook.size", size > 1 ? "bigger" : "smaller", `Hook ${size > 1 ? "bigger" : "smaller"} (${pct(+size)} of the template's size)`);
    if (L.hook && L.hook !== S.hook) put("hook.style", L.hook, `Hook style: ${nameOf(cat.hookStyles, L.hook)}`);
    if (L.caption && L.caption !== S.caption) put("caption.style", L.caption, `Caption style: ${nameOf(cat.captionStyles, L.caption)}`);
    if (L.filter && L.filter !== "none") put("filter", L.filter, `Filter: ${nameOf(cat.filters, L.filter)}`);
    for (const ct of Object.values(obj(L.capType))) {                                  // the first layout that sets it speaks for the video
      const c = obj(ct), seen = k => out.some(x => x.key === k);
      if (c.font && !seen("caption.font")) { const n = c.font.family || (c.font.brand ? `their ${c.font.brand} font` : "a font"); put("caption.font", n, `Caption font: ${n}`); }
      if (c.emFont && !seen("caption.emFont")) { const n = c.emFont.family || (c.emFont.brand ? `their ${c.emFont.brand} font` : "a font"); put("caption.emFont", n, `Stressed word font: ${n}`); }
      if (+c.size && +c.size !== 1 && !seen("caption.size")) put("caption.size", c.size > 1 ? "bigger" : "smaller", `Captions ${c.size > 1 ? "bigger" : "smaller"} (${pct(+c.size)})`);
      if (c.color && !seen("caption.color")) put("caption.color", c.color, `Caption colour ${c.color}`);
      if (c.accentColor && !seen("caption.accent")) put("caption.accent", c.accentColor, `Stressed word colour ${c.accentColor}`);
      if (+c.words && !seen("caption.words")) put("caption.words", c.words, `${c.words} word${c.words > 1 ? "s" : ""} per caption`);
    }
    if (L.tplFor === sid) for (const st of arr(S.settings)) { const v = obj(L.tpl)[st.id]; if (v === undefined) continue;
      const nm = st.type === "seg" ? nameOf(st.options, v) : st.type === "toggle" ? (v ? "on" : "off") : v; put("tpl." + st.id, v, `${st.label}: ${nm}`); }
    for (const [k, v] of Object.entries(obj(L.pace))) put("pace." + k, v, `${v === "more" ? "More" : "Fewer"} ${{ graphics: "graphics", zooms: "zooms", cuts: "cuts", broll: "B-roll" }[k] || k}`);
    for (const [k, v] of Object.entries(obj(SD.mix))) if (k !== "duck" && +v) put("mix." + k, v > 0 ? "up" : "down", `${{ voice: "Voice", music: "Music", sfx: "Sound effects" }[k] || k} ${v > 0 ? "louder" : "quieter"} (${v > 0 ? "+" : ""}${v} dB)`);
    if (SD.voiceRaw === true) put("voice.raw", "raw", "Leave the voice as recorded");
    if (L.hookTiming && typeof L.hookTiming === "object") { const t = L.hookTiming; put("hook.timing", `${t.in}/${t.hold}/${t.out}`, `Hook comes in over ${t.in} s, holds ${t.hold} s, goes out over ${t.out} s`); }
    return { sid, out };
  }
  const readRules = () => { const r = obj(readJSON(RULES, {})); return { rules: arr(r.rules), seen: obj(r.seen), offered: obj(r.offered) }; };
  const saveRules = r => writeJSON(RULES, r);                                          // one Node thread, written whole: no lock needed (only the app writes it; studio_state.py reads)
  // one video however many versions of it: the recording, not the project
  const videoOf = pr => crypto.createHash("sha1").update(String(pr.source || pr.id || "")).digest("hex").slice(0, 12);
  function track(id, C) {
    try {
      if (isSample(id) || C.fromBatch) return;                                        // copied from another video by "Use for every video": not a change made here
      const { sid, out } = changesOf(C, catalog()); if (!sid) return;
      const pr = projectOf(id), vk = videoOf(pr), r = readRules(); let dirty = false;
      for (const [k, by] of Object.entries(r.seen)) if (k.startsWith(sid + "|") && by[vk] && !out.some(x => k === `${sid}|${x.key}`)) { delete by[vk]; dirty = true; }     // changed back
      for (const x of out) { const k = `${sid}|${x.key}`, by = r.seen[k] = r.seen[k] || {}, was = by[vk]; if (was && was.b === x.bucket && was.text === x.text) continue; by[vk] = { b: x.bucket, text: x.text, title: pr.title || id, at: new Date().toISOString() }; dirty = true; }
      if (dirty) saveRules(r);
    } catch (e) { log("rules track:", e.message || e); }
  }
  function offerFor(id, C, r = readRules()) {
    const { sid, out } = changesOf(C, catalog()); if (!sid) return null; const vk = videoOf(projectOf(id));
    for (const x of out) {
      const k = `${sid}|${x.key}`; if (r.offered[k] || r.rules.some(u => u.style === sid && u.key === x.key)) continue;
      const other = Object.entries(obj(r.seen[k])).find(([v, e]) => v !== vk && e.b === x.bucket);
      if (other) return { key: x.key, text: x.text, style: sid, styleName: styleIn(catalog(), sid).name, other: other[1].title };
    }
    return null;
  }
  async function routes(req, res, p, q) {
    let m;
    if ((m = p.match(/^\/api\/projects\/([\w-]+)\/upload$/)) && req.method === "POST") return upload(req, res, need(m[1]), q("name"));
    if ((m = p.match(/^\/api\/projects\/([\w-]+)\/rules$/))) {                         // the rules for this video's style, and the one offer waiting (never for a finished edit or the sample)
      const id = need(m[1]), C = obj(readJSON(path.join(pdir(id), "choices.json"), {})), r = readRules(), s0 = String(C.style || ""), mine = styleIn(catalog(), s0) ? s0 : null;
      return send(res, 200, { rules: mine ? r.rules.filter(u => u.style === mine) : [], off: arr(C.rulesOff), offer: isSample(id) || editLocked(id) ? null : offerFor(id, C, r) });
    }
    if (p === "/api/rules" && req.method === "GET") { const cat = catalog(); return send(res, 200, { rules: readRules().rules.map(u => ({ ...u, styleName: (styleIn(cat, u.style) || {}).name || u.style })) }); }
    if (p === "/api/rules" && req.method === "POST") {                                 // {project, key, answer: yes|no}: an offer answered is never offered again, whatever the answer; one only seen comes back until it is answered
      const b = await bodyObj(req), id = need(String(b.project || "")), C = obj(readJSON(path.join(pdir(id), "choices.json"), {})), r = readRules(), { sid, out } = changesOf(C, catalog());
      if (!sid) bad(400, "This video has no template to save a rule for."); const x = out.find(y => y.key === b.key), k = `${sid}|${b.key}`;
      if (b.answer === "yes" || b.answer === "no") r.offered[k] = r.offered[k] || new Date().toISOString();
      if (b.answer === "yes" && x && !r.rules.some(u => u.style === sid && u.key === b.key)) r.rules.push({ id: "r" + crypto.randomBytes(4).toString("hex"), style: sid, key: x.key, value: x.bucket, text: x.text, at: new Date().toISOString(), from: Object.values(obj(r.seen[k])).filter(e => e.b === x.bucket).map(e => e.title) });
      saveRules(r); return send(res, 200, { ok: true, rules: r.rules.filter(u => u.style === sid) });
    }
    if ((m = p.match(/^\/api\/rules\/([\w-]+)$/)) && req.method === "DELETE") { const r = readRules(), u = r.rules.find(x => x.id === m[1]); if (!u) bad(404, "That rule is already gone."); r.rules = r.rules.filter(x => x !== u); saveRules(r); return send(res, 200, { ok: true }); }
    return false;
  }
  // what the Preview's Edit tab may offer on visuals: the slots, each option's text fields, this video's sound mix
  function slotsFor(id) {
    const vis = obj(readJSON(path.join(pdir(id), "visuals.json"), {})), C = obj(readJSON(path.join(pdir(id), "choices.json"), {}));
    return arr(vis.slots).filter(s => s && s.id != null).map(s => { const pick = obj(C.visuals)[s.id] !== undefined ? obj(C.visuals)[s.id] : (s.pick || 0), o = obj(arr(s.options)[pick]);
      return { id: s.id, t0: s.t0, t1: s.t1, kind: s.kind || "b-roll", label: s.label || o.label || "", line: s.line || "", fields: arr(o.fields) }; });
  }
  return { routes, track, slotsFor };
};
