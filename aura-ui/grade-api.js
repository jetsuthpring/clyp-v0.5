// The "Colour grade" tile on The look › Filter (the owner 2026-11-27: "put the color grading skill icon here so if they want to
// color grade they will click here"). It runs the editing engine's log_grade.py on THIS project only: camera log footage
// (DJI D-Log M / D-Log, S-Log3) gets the camera's own LUT and the owner's approved look (the footage's own colour, balanced shot
// by shot, a gentle film layer, no added saturation). The graded file becomes the project's source, the original is kept
// (project.json sourceBefore), and the playback copy and thumbnail are made again, so the preview shows the real grade.
// Footage that isn't log is left alone (grade.json status "not-needed"). If the camera layers were made already they are
// made again from the graded footage (studio_media.py), so the build uses it. Undo puts the original back.
//
//   GET  /aurai/grade/<id>                 grade.json + {running}
//   POST /aurai/grade/<id>  {action}       this page only: "start" | "undo"
//   GET  /aurai/grade/<id>/peek-before.jpg | peek-after.jpg   the preview frame as camera log / graded (the tile's sweep)
"use strict";
const fs = require("fs"), path = require("path"), { spawn } = require("child_process");

module.exports = function gradeApi({ ROOT, STUDIO }) {
  const PKG = path.join(ROOT, "..");
  const pick = (...xs) => xs.find(x => { try { return fs.existsSync(x); } catch { return false; } }) || "";
  // the editing engine's scripts: Clyp (.claude/skills or skills) or Clip Finder's editor copy (engine/skills)
  const scripts = () => pick(...[".claude/skills", "skills", "engine/skills"].map(d => path.join(PKG, d, "edit-studio", "scripts", "log_grade.py")));
  const python = () => pick(path.join(STUDIO, ".venv", "bin", "python3"), path.join(PKG, ".studio-data", ".venv", "bin", "python3"),
    "/Library/Frameworks/Python.framework/Versions/Current/bin/python3", "/opt/homebrew/bin/python3", "/usr/local/bin/python3") || "python3";
  const out = (res, st, b) => { res.writeHead(st, { "Content-Type": "application/json", "Cache-Control": "no-store" }); res.end(JSON.stringify(b)); };
  const rd = (f, d) => { try { return JSON.parse(fs.readFileSync(f, "utf8")); } catch { return d; } };
  const alive = pid => { try { process.kill(pid, 0); return true; } catch { return false; } };
  const pidFile = P => path.join(P, "grade", "job.pid");
  const running = P => { const pid = +(fs.existsSync(pidFile(P)) ? fs.readFileSync(pidFile(P), "utf8") : 0); return pid > 0 && alive(pid); };
  const body = req => new Promise(ok => { let s = ""; req.on("data", d => { s += d; if (s.length > 1e4) req.destroy(); }); req.on("end", () => { try { ok(JSON.parse(s || "{}")); } catch { ok({}); } }); req.on("error", () => ok({})); });

  return function route(req, res, p, isOwnPage) {
    const m = /^\/aurai\/grade\/([\w-]+)(?:\/(peek-before|peek-after)\.jpg)?$/.exec(p || ""); if (!m) return false;
    const P = path.join(STUDIO, "projects", m[1]);
    if (!fs.existsSync(path.join(P, "project.json"))) { out(res, 404, { error: "No such video." }); return true; }
    if (m[2]) {
      const f = path.join(P, "grade", m[2] + ".jpg");
      fs.readFile(f, (e, b) => { if (e) return out(res, 404, { error: "Not made yet." }); res.writeHead(200, { "Content-Type": "image/jpeg", "Cache-Control": "no-store" }); res.end(b); });
      return true;
    }
    const state = () => { const g = rd(path.join(P, "grade.json"), {}) || {}; const pj = rd(path.join(P, "project.json"), {}) || {}; const run = running(P);
      if (!run && ["grading", "checking"].includes(g.status)) { g.status = "failed"; g.error = g.error || "Colour grading stopped before it finished."; }
      return { ...g, running: run, graded: !!pj.sourceBefore && g.status === "done" }; };
    if (req.method === "GET") { out(res, 200, state()); return true; }
    if (req.method !== "POST") { out(res, 405, { error: "Use GET or POST." }); return true; }
    const o = req.headers.origin || req.headers.referer;
    if (!o || !isOwnPage(o)) { out(res, 403, { error: "Only from this page." }); return true; }
    body(req).then(b => {
      const action = b.action === "undo" ? "undo" : "start", tool = scripts();
      if (!tool) return out(res, 503, { error: "The colour grade tool (log_grade.py) isn't in this editor." });
      if (running(P)) return out(res, 409, { error: "Colour grading is already running on this video." });
      const media = path.join(path.dirname(tool), "studio_media.py");
      fs.mkdirSync(path.join(P, "grade"), { recursive: true });
      const log = fs.openSync(path.join(P, "grade", "grade.log"), "a");
      // grade (or undo), then make the camera layers again from the new source when they had been made from the old one
      const sh = action === "undo"
        ? `"$0" "$1" undo "$2" && "$0" "$3" "$2"`
        : `"$0" "$1" grade "$2" && grep -q '"redo_media": true' "$2/grade.json" && "$0" "$3" "$2"; exit 0`;
      const child = spawn("/bin/sh", ["-c", sh, python(), tool, P, media], { detached: true, stdio: ["ignore", log, log], env: { ...process.env, STUDIO_HOME: STUDIO } });
      child.unref(); fs.closeSync(log);
      fs.writeFileSync(pidFile(P), String(child.pid));
      out(res, 200, { ok: true, action, ...state(), running: true });
    });
    return true;
  };
};
