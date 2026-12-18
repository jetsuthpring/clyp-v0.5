// Settings › Connect your apps › ElevenLabs in one go (the owner 2026-12-18: "the eleven lab should be one click work too, like go
// to connect, eleven lab pop up, authorize done"). ElevenLabs has no sign-in that hands its key to another app, so the page
// opens ElevenLabs' API key page, the creator presses Copy there, and Clyp takes the key from the clipboard (or a paste)
// and saves it here, with no Claude chat and no Terminal. The key is saved by tools/save-elevenlabs-key.sh (private
// <Clyp>/.secrets/elevenlabs, mode 600, checked with ElevenLabs), which the engine reads fresh (stt.py _clyp_secret), so
// it counts at once. The key goes to the script on stdin: never in a command line, a log or the answer.
//
//   POST /aurai/connect/elevenlabs   this page only, body {key} → {ok, code, msg}
//     code: saved (ElevenLabs accepted it) | wrong (ElevenLabs refused it: not kept) | offline (saved, checked later) | bad
"use strict";
const path = require("path"), { spawn } = require("child_process"), fs = require("fs");

const HOME_DIR = path.resolve(__dirname, "..");
const SAVE = path.join(HOME_DIR, "tools", "save-elevenlabs-key.sh");
const KEY_RE = /^[A-Za-z0-9_-]{20,200}$/;

function route(req, res, p, isOwnPage) {
  if (p !== "/aurai/connect/elevenlabs") return false;
  const out = (st, b) => { res.writeHead(st, { "Content-Type": "application/json", "Cache-Control": "no-store" }); res.end(JSON.stringify(b)); };
  if (req.method !== "POST") { out(405, { error: "POST only" }); return true; }
  const o = req.headers.origin || req.headers.referer; if (!o || !isOwnPage(o)) { out(403, { error: "no" }); return true; }
  let body = "";
  req.on("data", c => { body += c; if (body.length > 4096) req.destroy(); });
  req.on("end", () => {
    let key = "";
    try { key = String(JSON.parse(body).key || "").trim().replace(/^export\s+/, "").replace(/^ELEVENLABS_API_KEY=/, "").replace(/^["']|["']$/g, ""); } catch {}
    body = "";
    if (!KEY_RE.test(key)) { out(200, { ok: false, code: "bad", msg: "That doesn't look like an ElevenLabs key. Copy it again from the ElevenLabs page." }); return; }
    if (!fs.existsSync(SAVE)) { out(500, { ok: false, code: "bad", msg: "Clyp's key saver is missing (tools/save-elevenlabs-key.sh)." }); return; }
    const sec = path.join(HOME_DIR, ".secrets", "elevenlabs");
    let before = null; try { before = fs.readFileSync(sec); } catch {}
    const ch = spawn("/bin/bash", [SAVE, "--stdin"], { env: { ...process.env, CLYP_HOME: HOME_DIR }, stdio: ["pipe", "pipe", "pipe"] });
    let said = "";
    ch.stdout.on("data", d => { said += d; }); ch.stderr.on("data", () => {});
    ch.on("error", e => out(500, { ok: false, code: "bad", msg: e.message }));
    ch.on("close", rc => {
      if (rc === 2) {                                  // ElevenLabs refused it: put back what was there, so a good key isn't lost to a bad copy
        try { if (before) fs.writeFileSync(sec, before, { mode: 0o600 }); else fs.unlinkSync(sec); } catch {}
        out(200, { ok: false, code: "wrong", msg: "ElevenLabs says this key is wrong or switched off. Make a new one with Speech to Text on, press Copy, and come back." });
        return;
      }
      if (rc !== 0) { out(200, { ok: false, code: "bad", msg: (said.trim().split("\n").pop() || "Couldn't save the key.") }); return; }
      out(200, { ok: true, code: /Couldn't reach/.test(said) ? "offline" : "saved", msg: /Couldn't reach/.test(said) ? "Saved. ElevenLabs will be checked on the first video (no internet right now)." : "ElevenLabs is connected." });
    });
    ch.stdin.end(key + "\n"); key = "";
  });
  return true;
}

module.exports = { route };
