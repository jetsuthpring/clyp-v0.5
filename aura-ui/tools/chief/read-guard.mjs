// read-guard — a PreToolUse hook on Read for every Clyp chat (chief-api.js passes it in --settings). A whole big file is
// the costliest thing a chat can do: every later step re-reads it (the Full Visual test read a 69 KB market research file
// and a 56 KB ICP whole; 3 messages cost ~1.7M tokens). Files over 30 KB are refused unless the Read asks for a slice
// (offset/limit); the reason tells the chat to use clyp-find instead. Skills (under ~25 KB) still read whole.
import fs from "node:fs";
let raw = "";
process.stdin.on("data", (d) => (raw += d));
process.stdin.on("end", () => {
  let ev = {}; try { ev = JSON.parse(raw); } catch {}
  const i = ev.tool_input || {}, f = String(i.file_path || "");
  let size = 0; try { size = fs.statSync(f).size; } catch {}
  if (size <= 30_000 || i.limit || /\.(png|jpe?g|gif|webp|pdf)$/i.test(f)) process.exit(0);
  process.stdout.write(JSON.stringify({ hookSpecificOutput: { hookEventName: "PreToolUse", permissionDecision: "deny",
    permissionDecisionReason: `${f} is ${Math.round(size / 1000)} KB: too big to read whole (it costs tokens on every later step). Run clyp-find "<what you need>" --in "${f}" for the passages that answer it, or Read it with offset and limit (about 150 lines) around a hit.` } }));
});
