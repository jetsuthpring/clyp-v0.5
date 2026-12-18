// Settings › Connect your apps › Claude Code › Connect (the owner 2026-11-14: "when i click connect its not driving me the connect
// page"). The old button only copied the line and tried claude://, which opens nothing useful. This opens Claude Code itself:
// a Terminal window in the Clyp folder that starts `claude "open Clyp"`, so the light turns green with no typing.
// It uses a .command file (Terminal runs those directly), so macOS asks for no automation permission.
// No Claude Code command on this Mac → opens the Claude app instead; no Claude at all → the page sends them to download it.
//
//   POST /aurai/connect/claude    this page only → {mode: "terminal" | "app" | "none"}
"use strict";
const fs = require("fs"), path = require("path"), os = require("os"), { execFile } = require("child_process");

const HOME_DIR = path.resolve(__dirname, "..");      // the Clyp folder (where Claude Code must be opened)
const LINE = "open Clyp";
const q = s => "'" + String(s).replace(/'/g, `'\\''`) + "'";

function findClaude() {
  const dirs = String(process.env.PATH || "").split(":").concat([
    path.join(os.homedir(), ".local", "bin"), path.join(os.homedir(), ".claude", "local"),
    "/opt/homebrew/bin", "/usr/local/bin", path.join(os.homedir(), ".npm-global", "bin")]);
  for (const d of dirs) { if (!d) continue; const f = path.join(d, "claude"); try { fs.accessSync(f, fs.constants.X_OK); return f; } catch {} }
  return null;
}
const hasApp = () => ["/Applications/Claude.app", path.join(os.homedir(), "Applications", "Claude.app")].some(p => fs.existsSync(p));

function route(req, res, p, isOwnPage) {
  if (p !== "/aurai/connect/claude") return false;
  const out = (st, b) => { res.writeHead(st, { "Content-Type": "application/json", "Cache-Control": "no-store" }); res.end(JSON.stringify(b)); };
  if (req.method !== "POST") { out(405, { error: "POST only" }); return true; }
  const o = req.headers.origin || req.headers.referer; if (!o || !isOwnPage(o)) { out(403, { error: "no" }); return true; }
  if (process.platform === "win32") return winConnect(out);
  const cli = findClaude();
  if (cli) {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "clyp-connect-")), f = path.join(dir, "Connect Clyp to Claude.command");
    fs.writeFileSync(f, `#!/bin/zsh -l\ncd ${q(HOME_DIR)} || exit 1\nclear\necho "Connecting Clyp to Claude Code. Keep this window open while you edit."\nexec ${q(cli)} ${q(LINE)}\n`, { mode: 0o755 });
    execFile("open", ["-a", "Terminal", f], e => out(e ? 500 : 200, e ? { error: e.message } : { mode: "terminal", dir: HOME_DIR }));
    return true;
  }
  if (hasApp()) { execFile("open", ["-a", "Claude"], e => out(e ? 500 : 200, e ? { error: e.message } : { mode: "app", dir: HOME_DIR })); return true; }
  out(200, { mode: "none" }); return true;
}

// Windows: a console window in the Clyp folder running claude, with the creator's real profile (the app runs with
// Clyp's private one) and Clyp's own Git Bash for Claude Code's Bash tool when none is set.
function winConnect(out) {
  const prof = process.env.REAL_USERPROFILE || process.env.USERPROFILE || os.homedir();
  const dirs = String(process.env.PATH || "").split(path.delimiter).concat([path.join(prof, ".local", "bin")]);
  const cli = dirs.map(d => d && path.join(d, "claude.exe")).find(f => f && fs.existsSync(f));
  if (!cli) { out(200, { mode: "none" }); return true; }
  const bash = path.join(HOME_DIR, "runtime", "git", "bin", "bash.exe");
  const f = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "clyp-connect-")), "Connect Clyp to Claude.cmd");
  fs.writeFileSync(f, ["@echo off", `set "USERPROFILE=${prof}"`, `set "HOME=${prof}"`,
    `if not defined CLAUDE_CODE_GIT_BASH_PATH if exist "${bash}" set "CLAUDE_CODE_GIT_BASH_PATH=${bash}"`,
    `cd /d "${HOME_DIR}"`, "cls", "echo Connecting Clyp to Claude Code. Keep this window open while you edit.",
    `"${cli}" "${LINE}"`, ""].join("\r\n"));
  execFile("cmd.exe", ["/c", "start", '"Clyp"', `"${f}"`], { windowsVerbatimArguments: true },   // cmd's own quoting, not Node's
    e => out(e ? 500 : 200, e ? { error: e.message } : { mode: "terminal", dir: HOME_DIR }));
  return true;
}

module.exports = { route };
