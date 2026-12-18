// Brand kits and template updates for Settings: thin routes over creator-setup's scripts/brand_kit.py, which holds every kit rule
// (references/protocol.md, Brand kits). `default` mirrors profile.json; only editing it re-fills the skills, through creator-setup's apply_all.py.
const fs = require("fs"), path = require("path"), os = require("os"), crypto = require("crypto");

const MAX_PICTURE = 40 * 1024 * 1024;
module.exports = function brandKits({ HOME, PROJ, SKILL, SCRIPTS, PY, run, send, bad, Bad, log, readJSON, writeJSON, rawConfig, bodyObj, stream, sendFont, fontList, isFile, obj, arr }) {
  // creator-setup's scripts: the installed copy first (the buyer's), else the copy beside this skill
  const setupScript = f => [path.join(os.homedir(), ".claude/skills/creator-setup/scripts", f), path.join(SKILL, "..", "creator-setup/scripts", f)].find(isFile) || null;
  const sibling = f => [path.join(SKILL, "..", "creator-setup/scripts", f), path.join(os.homedir(), ".claude/skills/creator-setup/scripts", f)].find(isFile) || null;
  const kitPy = () => sibling("brand_kit.py");           // the newest copy: an older creator-setup beside a new Studio has none
  const plain = e => { const t = String(e && e.stderr || "").trim(); return t ? t.split("\n").filter(Boolean).slice(-1)[0] : String(e && e.message || e); };

  // one kit change at a time: each call waits its turn, so two quick edits never read the same file
  let turn = Promise.resolve();
  const inTurn = fn => { const p = turn.then(fn, fn); turn = p.catch(() => {}); return p; };
  async function py(args, opt = {}) {
    const f = kitPy(); if (!f) bad(503, "Creator setup isn't installed, so brand kits aren't available. In Claude, say “run creator setup”.");
    try { return await run(PY(), [f, ...args], { timeout: 60000, ...opt }); }
    catch (e) { if (e instanceof Bad) throw e; if (e.code === 2 || e.stderr) bad(400, plain(e)); throw e; }
  }
  const pyJSON = async args => JSON.parse(await py(args));

  // ---------- re-filling the skills: only the default kit, one run at a time, a burst of edits = one run. Each skill's apply_profile.py writes
  // profile.json back when it ends, which would undo an edit made during the run, so the run works on a copy of the profile (the same assets) and the real file is never in its hands.
  const PDIR = () => path.join(os.homedir(), ".claude/creator-profile");
  const REFILL = { state: "idle", at: null, error: null, ready: null, needs: null, toFix: [] };
  let timer = null, running = false, again = false;
  function refillSoon(ms = 900) { if (running) { again = true; REFILL.state = "running"; } else { REFILL.state = "queued"; clearTimeout(timer); timer = setTimeout(refill, ms); } REFILL.error = null; }
  async function refill() {
    if (running) return; const f = setupScript("apply_all.py") || sibling("apply_all.py");
    if (!f) return Object.assign(REFILL, { state: "failed", at: Date.now(), error: "Creator setup isn't installed, so your templates can't be updated.", toFix: [] });
    running = true; again = false; REFILL.state = "running";
    const snap = path.join(HOME, "brand-fill-" + process.pid); let out = "", err = null;
    try {
      fs.rmSync(snap, { recursive: true, force: true }); fs.mkdirSync(snap, { recursive: true });
      fs.copyFileSync(path.join(PDIR(), "profile.json"), path.join(snap, "profile.json")); try { fs.symlinkSync(path.join(PDIR(), "assets"), path.join(snap, "assets")); } catch { fs.cpSync(path.join(PDIR(), "assets"), path.join(snap, "assets"), { recursive: true }); }
      out = await run(PY(), [f], { timeout: 10 * 60000, env: { ...process.env, CREATOR_PROFILE_DIR: snap } });
      await inTurn(async () => {                 // the copy's "configured" dates, back onto the real profile; then the default kit's page
        const fresh = obj(readJSON(path.join(snap, "profile.json"), {})).skills, pf = path.join(PDIR(), "profile.json"), p = obj(readJSON(pf, {})); let touched = false;
        for (const [s, v] of Object.entries(obj(fresh))) { const c = obj(v).configured, cur = p.skills && p.skills[s]; if (c && obj(cur).configured !== c) { p.skills = obj(p.skills); p.skills[s] = { ...obj(cur), configured: c }; touched = true; } }
        if (touched && Object.keys(p).length) writeJSON(pf, p);
        await py(["migrate"]);
      });
    } catch (e) { err = e; out = String(e.stdout || out || ""); log("apply_all:", plain(e)); }
    fs.rmSync(snap, { recursive: true, force: true }); running = false;
    const m = out.match(/^READY \((\d+)\)/m), n = out.match(/^NEED THEIR OWN ANSWERS \((\d+)\)/m), lines = out.split(snap).join("~/.claude/creator-profile").split("\n"), i = lines.findIndex(l => l.trim() === "TO FIX:");
    Object.assign(REFILL, { at: Date.now(), ready: m ? +m[1] : null, needs: n ? +n[1] : null, toFix: i >= 0 ? lines.slice(i + 1).map(l => l.replace(/^\s*-\s*/, "").trim()).filter(Boolean) : [] });
    Object.assign(REFILL, err ? { state: "failed", error: plain(err) } : { state: "done", error: null });
    if (again) refillSoon(200);
  }
  // older setups saved these in the Studio's own config.json, which wins over the profile: once the kit is edited here, the kit is the answer
  function dropOldBrandConfig() {
    const c = rawConfig(); let touched = false; for (const k of ["accent", "font_main_bold", "font_accent"]) if (k in c) { delete c[k]; touched = true; }
    if (touched) writeJSON(path.join(HOME, "config.json"), c);
  }

  // a font picked by name: the file comes from this computer's own font list, never from the request
  async function resolveFonts(patch) {
    const fonts = patch && patch.fonts; if (!fonts || typeof fonts !== "object") return patch;
    const list = await fontList(), out = {};
    for (const [role, v] of Object.entries(fonts)) {
      if (v === null) { out[role] = null; continue; }
      const f = list.find(x => x.family === (v && v.family)); if (!f) bad(400, "That font isn't on this computer any more.");
      const face = role === "accent" ? { file: f.italic, index: f.italicIndex || 0, ps: f.italicPs || "" } : { file: f.bold, index: f.boldIndex || 0, ps: f.boldPs || "" };
      const reg = arr(f.faces).find(x => /^(regular|book|roman)$/i.test(x.style)) || arr(f.faces).find(x => /^medium$/i.test(x.style));
      out[role] = { family: f.family, face, regular: role === "main" && reg ? { file: reg.file, index: reg.index || 0, ps: reg.ps || "" } : undefined };
    }
    return { ...patch, fonts: out };
  }
  // which videos have this kit chosen, for the Delete button
  function usedBy(id) {
    let n = 0, names = []; try { names = fs.readdirSync(PROJ); } catch {}
    for (const d of names) if (obj(readJSON(path.join(PROJ, d, "choices.json"), {})).brandKit === id) n++;
    return n;
  }
  const IMG = /\.(png|jpe?g|webp|svg)$/i;
  const fileOf = async (id, slot) => {
    const k = await pyJSON(["show", id]), fv = k.fontView || {};
    if (/^font_/.test(slot)) { const f = fv[slot.slice(5)]; return f && f.path; }
    return obj(k.paths)[slot];
  };
  // a raw picture from the page, to a temp file brand_kit.py then checks and stores
  const receive = (req, to) => new Promise((ok, no) => { let n = 0; const out = fs.createWriteStream(to);
    req.on("data", c => { n += c.length; if (n > MAX_PICTURE) { req.destroy(); out.destroy(); no(new Bad(413, "That picture is too big: 40 MB at most.")); } });
    req.on("error", no); out.on("error", no); out.on("finish", () => ok(n)); req.pipe(out); });

  async function routes(req, res, p, q) {
    let m;
    if (p === "/api/brand-kits" && (req.method === "GET" || req.method === "HEAD")) { const l = await inTurn(() => pyJSON(["list"])); return send(res, 200, { ...l, refill: REFILL }); }
    if (p === "/api/brand-kits" && req.method === "POST") {
      const b = await bodyObj(req); const k = await inTurn(() => pyJSON(["new", String(b.name || ""), ...(b.from ? ["--from", String(b.from)] : [])])); return send(res, 200, k);
    }
    if ((m = p.match(/^\/api\/brand-kits\/([a-z0-9-]+)$/))) {
      const id = m[1];
      if (req.method === "GET" || req.method === "HEAD") return send(res, 200, { ...(await inTurn(() => pyJSON(["show", id]))), usedBy: usedBy(id), refill: REFILL });
      if (req.method === "PUT") {
        const patch = await resolveFonts(await bodyObj(req));
        const k = await inTurn(() => pyJSON(["set", id, JSON.stringify(patch)]));
        if (k.refill) { dropOldBrandConfig(); refillSoon(); }
        return send(res, 200, { ...k, refill: REFILL });
      }
      if (req.method === "DELETE") { await inTurn(() => pyJSON(["delete", id])); return send(res, 200, { ok: true }); }
    }
    if ((m = p.match(/^\/api\/brand-kits\/([a-z0-9-]+)\/asset$/))) {
      const id = m[1], slot = q("slot");
      if (req.method === "DELETE") { const k = await inTurn(() => pyJSON(["clear", id, slot])); if (k.refill) refillSoon(); return send(res, 200, { ...k, refill: REFILL }); }
      if (req.method === "POST") {
        const tmp = path.join(os.tmpdir(), "edit-studio-kit-" + crypto.randomBytes(6).toString("hex"));
        try { await receive(req, tmp); const k = await inTurn(() => pyJSON(["asset", id, slot, tmp])); if (k.refill) refillSoon(); return send(res, 200, { ...k, refill: REFILL }); }
        finally { fs.promises.unlink(tmp).catch(() => {}); }
      }
    }
    if ((m = p.match(/^\/api\/brand-kits\/([a-z0-9-]+)\/page$/))) {            // the visual kit itself, the same page brand_kit.py writes, with files linked so a change shows at once
      return send(res, 200, await inTurn(() => py(["--kit", m[1], "--stdout", "--asset-url", `/api/brand-kits/${m[1]}/file/`])), "text/html; charset=utf-8");
    }
    if ((m = p.match(/^\/api\/brand-kits\/([a-z0-9-]+)\/file\/(logo_light|logo_dark|avatar|font_main|font_accent|font_caption)$/))) {
      const f = await inTurn(() => fileOf(m[1], m[2])); if (!f || !isFile(f)) return send(res, 404, { error: "not there" });
      if (/^font_/.test(m[2])) return sendFont(req, res, f, 0, 86400);
      return IMG.test(f) ? stream(req, res, f, { "Cache-Control": "max-age=86400", "Content-Security-Policy": "default-src 'none'; style-src 'unsafe-inline'; sandbox" }) : send(res, 404, { error: "not there" });
    }
    if (p === "/api/brand-kits/refill" && req.method === "POST") { refillSoon(0); return send(res, 200, { refill: REFILL }); }

    // ---------- template updates: scripts/update_templates.py lists what is behind the pack (--json) and updates with a backup (--apply <id> ... --json)
    if (p === "/api/templates/updates") {
      const f = path.join(SCRIPTS, "update_templates.py"); if (!isFile(f)) return send(res, 200, { available: false, behind: [] });
      const packArg = v => { const d = String(v || "").trim().replace(/^~(?=\/|$)/, os.homedir()); return d ? ["--pack", d] : []; };
      if (req.method === "POST") {
        const b = await bodyObj(req), ids = arr(b.ids).filter(x => typeof x === "string" && /^[\w-]+$/.test(x)); if (!ids.length) bad(400, "Pick a template to update.");
        try { return send(res, 200, JSON.parse(await run(PY(), [f, "--apply", ...ids, "--json", ...packArg(b.pack)], { timeout: 10 * 60000 }))); }
        catch (e) { let o = null; try { o = JSON.parse(e.stdout); } catch {} if (o) return send(res, 200, o); bad(500, "The update didn't finish: " + plain(e)); }   // one template failing still answers with what was done
      }
      try { return send(res, 200, { available: true, ...JSON.parse(await run(PY(), [f, "--json", ...packArg(q("pack"))], { timeout: 120000 })) }); }
      catch (e) { if (e instanceof Bad) throw e; bad(500, "The template check didn't finish: " + plain(e)); }
    }
    return false;
  }
  return { routes };
};
