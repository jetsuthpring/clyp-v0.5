#!/bin/bash
# start-clyp.sh - starts Clyp: the editing engine (localhost:4191) and the Clyp app (localhost:4192), then opens the app.
#   bash start-clyp.sh            (add --no-open to start without opening the browser)
# Other ports (for a second copy or a test): CLYP_ENGINE_PORT, CLYP_UI_PORT, CLYP_REMOTE_PORT.
case "$(uname -s)" in MINGW*|MSYS*|CYGWIN*) WIN=1 ;; *) WIN= ;; esac
DIR="$(cd "$(dirname "$0")" && { [ -n "$WIN" ] && pwd -W || pwd; })"; cd "$DIR" || exit 1
# a copy for the other system (the Windows zip on a Mac, or the Mac zip on Windows) says so instead of failing halfway
if [ -d "$DIR/runtime" ]; then
  if [ -n "$WIN" ] && [ ! -f "$DIR/runtime/python/python.exe" ]; then echo "This is the Mac copy of Clyp. On Windows, use the Windows zip (Clyp-v0.5-Windows.zip)."; exit 1; fi
  if [ -z "$WIN" ] && [ -f "$DIR/runtime/python/python.exe" ]; then echo "This is the Windows copy of Clyp. On a Mac, use the Mac zip."; exit 1; fi
fi
REAL_HOME="$HOME"; REAL_USERPROFILE="${USERPROFILE:-}"   # Claude Code keeps the real home (the creator's login); the engine gets the private one below
source "$DIR/studio-env.sh"
mkdir -p "$STUDIO_HOME"
# an edition's first settings (Clyp v0.5: transcription on this Mac), only when this copy has none yet
[ -f "$DIR/defaults/config.json" ] && [ ! -f "$STUDIO_HOME/config.json" ] && cp "$DIR/defaults/config.json" "$STUDIO_HOME/config.json"
# The ElevenLabs key: the engine runs with this folder's private home (.home), so it would miss a key saved in the creator's
# own ~/.zshrc (a buyer's Mac, 2026-12-13: key pasted and saved, Clyp still said ElevenLabs wasn't connected). So .home's
# shell files are links to the real ones: a key saved in either place lands in the same file. A .home file that already
# holds the key is kept as it is.
for rc in .zshrc .zprofile .bash_profile .bashrc .profile; do
  H="$DIR/.home/$rc"; R="$REAL_HOME/$rc"
  [ -n "$WIN" ] && break   # Windows: no rc links (the key lives in Settings / the user's environment)
  [ -L "$H" ] && continue
  { [ "$rc" = .zshrc ] || [ -e "$R" ]; } || continue
  if [ -f "$H" ]; then grep -q 'ELEVENLABS_API_KEY=' "$H" && continue; mv "$H" "$H.clyp-old"; fi
  ln -s "$R" "$H"
done
EP="${CLYP_ENGINE_PORT:-4191}"; UP="${CLYP_UI_PORT:-4192}"; RP="${CLYP_REMOTE_PORT:-4194}"
up() { curl -s -o /dev/null --max-time 2 "http://127.0.0.1:$1/"; }
command -v node >/dev/null 2>&1 || { echo "FAILED: Node.js isn't installed. Run: bash $DIR/install.sh"; exit 1; }

# Another copy of the editor on Clyp's ports (an older editor, or Clyp from another folder) leaves this app talking to
# the wrong engine: the light stays "Claude isn't connected" and edits never start, even with the worker on (a buyer's Mac,
# 2026-12-13). Stop such a copy first, so this folder's own engine and app start. Anything that isn't the editor is left alone.
pid_on() { lsof -nP -iTCP:"$1" -sTCP:LISTEN -t 2>/dev/null | head -1; }
cmd_of() { ps -o command= -p "$1" 2>/dev/null; }
alive() { if [ -n "$WIN" ]; then tasklist //FI "PID eq $1" //NH 2>/dev/null | grep -q " $1 "; else kill -0 "$1" 2>/dev/null; fi; }
bg() { local log="$1"; shift; if [ -n "$WIN" ]; then clyp-bg "$log" "$@" >/dev/null; else nohup "$@" >> "$log" 2>&1 & fi; }   # Windows: no console window, outlives it
[ -n "$WIN" ] && stop_pid() { taskkill //PID "$1" //T //F >/dev/null 2>&1; sleep 0.5; } ||
stop_pid() { kill "$1" 2>/dev/null; for _ in $(seq 1 20); do kill -0 "$1" 2>/dev/null || return 0; sleep 0.2; done; kill -9 "$1" 2>/dev/null; sleep 0.3; }
engine_is() {   # own | other | old (an editor from before it said its home) | none (nothing answered)
  curl -fsS --max-time 3 "http://127.0.0.1:$EP/api/status" 2>/dev/null | node -e '
    const fs = require("fs"), rp = p => { try { return fs.realpathSync(p); } catch { return p; } };
    let s = ""; process.stdin.on("data", d => s += d).on("end", () => {
      let j = null; try { j = JSON.parse(s); } catch {}
      if (!j || j.app !== "edit-studio") return console.log("none");
      console.log(!j.home ? "old" : rp(j.home) === rp(process.argv[1]) ? "own" : "other"); });' "$STUDIO_HOME"
}
L=$(pid_on "$EP")
if [ -n "$L" ] && cmd_of "$L" | grep -q 'node'; then   # the engine says who it is (/api/status), so only a node process that answers as the editor is stopped
  OPID=""; [ -f "$STUDIO_HOME/studio.pid" ] && read -r OPID _ < "$STUDIO_HOME/studio.pid"
  E=$(engine_is)
  if [ "$E" = other ] || { [ "$E" = old ] && [ "$OPID" != "$L" ]; }; then
    echo "Another copy of the editor was running on port $EP (pid $L). Stopping it so this Clyp's own engine starts."
    stop_pid "$L"
  fi
fi
L=$(pid_on "$UP")
if [ -n "$L" ] && C=$(cmd_of "$L") && echo "$C" | grep -q 'aura-ui/serve\.js' && ! echo "$C" | grep -qF "$DIR/aura-ui/serve.js"; then
  echo "Another copy of the Clyp app was running on port $UP (pid $L). Stopping it so this one starts."
  stop_pid "$L"
fi

# The picture search (library/brain) must be set up, or Claude plans each picture option as a name with no picture (a test
# copy started without install.sh, 2026-12-19: 27 options, none with a preview). Set up here once, in the background (~1 min).
if [ ! -e "$DIR/library/brain/.venv/bin/python" ] && [ -f "$DIR/tools/setup-brain.sh" ]; then
  BPY=""; [ -x "$DIR/runtime/bin/python3" ] && BPY="$DIR/runtime/bin/python3"; [ -n "$WIN" ] && [ -f "$DIR/runtime/python/python.exe" ] && BPY="$DIR/runtime/python/python.exe"
  if [ -n "$BPY" ]; then echo "Setting up the picture search in the background (about a minute)."
    CLYP_HOME="$DIR" CLYP_PYTHON="$BPY" bg "$STUDIO_HOME/picture-search-setup.log" bash "$DIR/tools/setup-brain.sh"; fi
fi
PORT="$EP" CLYP_UI_PORT="$UP" bash "$HOME/.claude/skills/edit-studio/scripts/start_studio.sh" --no-open \
  || { echo "FAILED: the editing engine didn't start."; exit 1; }
if ! up "$UP"; then
  PORT="$UP" STUDIO_URL="http://127.0.0.1:$EP" REMOTE_PORT="$RP" bg "$STUDIO_HOME/clyp-app.log" node "$DIR/aura-ui/serve.js"
  for _ in $(seq 1 30); do up "$UP" && break; sleep 0.5; done
fi
up "$UP" || { echo "FAILED: the Clyp app didn't start. Its log: $STUDIO_HOME/clyp-app.log"; exit 1; }
echo "Clyp is open at http://localhost:$UP"
if [ "$(engine_is)" != own ]; then
  echo "WARNING: the editor answering on port $EP isn't this Clyp's own, so the app may say \"Claude isn't connected\"."
  echo "  Fix: in a plain Terminal window run   lsof -ti tcp:$EP,$UP | xargs kill; bash \"$DIR/start-clyp.sh\""
fi

# The edit worker does the button presses with Claude, using the model and effort picked in Settings > AI and model.
CB=""; for c in "$(command -v claude 2>/dev/null)" "$REAL_HOME/.local/bin/claude" "$REAL_USERPROFILE/.local/bin/claude.exe" "$REAL_HOME/.claude/local/claude" /opt/homebrew/bin/claude /usr/local/bin/claude; do
  [ -n "$c" ] && [ -x "$c" ] && CB="$c" && break; done
if [ -n "$CB" ]; then
  WP="$STUDIO_HOME/worker.pid"
  if ! { [ -f "$WP" ] && alive "$(cat "$WP")"; }; then
    UPF=(); [ -n "$WIN" ] && UPF=("USERPROFILE=$REAL_USERPROFILE")   # Windows: claude finds its login in the real profile
    bg "$STUDIO_HOME/worker-start.log" env HOME="$REAL_HOME" "${UPF[@]}" "CLAUDE_BIN=$CB" CLYP_WORKER_URL="http://127.0.0.1:$EP" node "$DIR/bin/clyp-worker.mjs"
  fi
  echo "Edits: the background worker is on. It uses the Claude model picked in Settings. Its log: $STUDIO_HOME/worker.log"
else
  echo "Edits: the background worker is off (Claude Code's command line tool isn't installed), so this chat does the edits."
fi
[ "${1:-}" = "--no-open" ] || { [ -n "$WIN" ] && start "" "http://localhost:$UP"; } || open "http://localhost:$UP" >/dev/null 2>&1 || true
