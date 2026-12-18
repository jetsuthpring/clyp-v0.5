// Every finished export also lands in ~/Downloads/Clyp (moved there from ~/Movies/Clyp 2026-11-13, the owner: "just make it land on download tab") (the owner 2026-11-13: "where the render lands? rn i cant find the video
// i've exported"). The engine writes each video's files inside its project folder (.studio-data, hidden in Finder) and lists
// them in <project>/exports.json. This watches those lists and copies each file once it has stopped growing. On APFS the
// copy is a clone, so it takes no extra disk space. A re-export replaces its own copy; two videos with the same file name
// get " (2)". What was copied is remembered in aura-ui/.data/export-copies.json. The engine and the Studio are never changed.
//
//   GET  /aurai/exports/folder        {dir}
//   POST /aurai/exports/open          this page only: shows ~/Downloads/Clyp in Finder
"use strict";
const fs = require("fs"), path = require("path"), os = require("os"), { execFile } = require("child_process");

const ROOT = __dirname, STUDIO = process.env.STUDIO_HOME || path.join(ROOT, "..", ".studio-data");
const DEST = process.env.CLYP_EXPORTS_DIR || path.join(os.homedir(), "Downloads", "Clyp");
const MEMO = path.join(ROOT, ".data", "export-copies.json");
const readJ = (f, d) => { try { return JSON.parse(fs.readFileSync(f, "utf8")); } catch { return d; } };
const stat = f => { try { return fs.statSync(f); } catch { return null; } };
const seen = new Map();   // source → "size:mtime" last scan, so a file still being written waits a round

function freeName(name, src, memo) {
  const taken = new Set(Object.entries(memo).filter(([s]) => s !== src).map(([, v]) => v.dest));
  const ext = path.extname(name), base = name.slice(0, name.length - ext.length);
  for (let i = 1; ; i++) { const n = i === 1 ? name : `${base} (${i})${ext}`; if (!taken.has(n)) return n; }
}

function scan() {
  let ids = []; try { ids = fs.readdirSync(path.join(STUDIO, "projects")); } catch { return; }
  const memo = readJ(MEMO, {}); let changed = false;
  for (const id of ids) {
    if (id.startsWith(".")) continue;
    const proj = path.join(STUDIO, "projects", id), ex = readJ(path.join(proj, "exports.json"), null);
    for (const f of (ex && Array.isArray(ex.files) ? ex.files : [])) {
      if (!f || typeof f.path !== "string") continue;
      const src = path.resolve(proj, f.path);
      if (!src.startsWith(proj + path.sep) || !/\.(mp4|mov|m4v|webm)$/i.test(src)) continue;   // finished videos only (not editor project files)
      const st = stat(src); if (!st || !st.isFile() || !st.size) continue;
      const sig = st.size + ":" + st.mtimeMs, prev = memo[src];
      if (prev && prev.sig === sig && stat(path.join(DEST, prev.dest))) continue;           // already copied, copy still there
      if (seen.get(src) !== sig || Date.now() - st.mtimeMs < 5000) { seen.set(src, sig); continue; }   // still growing: next round
      try {
        fs.mkdirSync(DEST, { recursive: true });
        const name = prev ? prev.dest : freeName(path.basename(src), src, memo), to = path.join(DEST, name), tmp = to + ".part";
        fs.copyFileSync(src, tmp, fs.constants.COPYFILE_FICLONE); fs.renameSync(tmp, to);
        fs.utimesSync(to, new Date(), st.mtime);
        memo[src] = { dest: name, sig, project: id, at: new Date().toISOString() }; changed = true;
        console.log(`[exports] ${path.basename(src)} → ${to}`);
      } catch (e) { console.error(`[exports] couldn't copy ${src}: ${e.message}`); }
    }
  }
  if (changed) { fs.mkdirSync(path.dirname(MEMO), { recursive: true }); fs.writeFileSync(MEMO, JSON.stringify(memo, null, 1)); }
}

function start() { scan(); setInterval(scan, 4000).unref(); }

function route(req, res, p, isOwnPage) {
  const out = (st, b) => { res.writeHead(st, { "Content-Type": "application/json", "Cache-Control": "no-store" }); res.end(JSON.stringify(b)); };
  if (p === "/aurai/exports/folder" && req.method === "GET") { out(200, { dir: DEST, label: "Downloads › Clyp" }); return true; }
  if (p === "/aurai/exports/open" && req.method === "POST") {
    const o = req.headers.origin || req.headers.referer; if (!o || !isOwnPage(o)) { out(403, { error: "no" }); return true; }
    fs.mkdirSync(DEST, { recursive: true });
    execFile(process.platform === "win32" ? "explorer.exe" : "open", [DEST], e => (e = process.platform === "win32" ? null : e, out(e ? 500 : 200, e ? { error: e.message } : { ok: true }))); return true; // explorer exits 1 even when it opened
  }
  return false;
}

module.exports = { start, route, DEST };
