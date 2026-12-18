#!/bin/bash
# start_studio.sh [project-id] [--no-open] [--launcher]
# Start Clyp (if it isn't already running) and open it in the browser. Everything stays on this computer: http://localhost:4191
#   --no-open    don't open the default browser (Claude shows the app in its own browser pane)
#   --launcher   also put "Clyp.command" on the Desktop: a double-click starts the Studio and opens it (only when asked)
# The first time it also makes the Studio's own Python ($STUDIO_HOME/.venv: numpy, soundfile, pillow, requests) with
# studio_check.py --fix, and the app runs every script with it (STUDIO_PY).
# A Studio this script started from older code is restarted (the code's fingerprint is kept in $STUDIO_HOME/studio.pid);
# any other app on the port is left alone, with a note.
HERE="$(cd "$(dirname "$0")" && pwd)"; ROOT="$(cd "$HERE/.." && pwd)"; APP="$ROOT/app/server.js"; CAT="$ROOT/catalog/catalog.json"
HOME_DIR="${STUDIO_HOME:-$HOME/edit-studio}"; PORT="${PORT:-4191}"; PIDF="$HOME_DIR/studio.pid"; LOG="$HOME_DIR/studio.log"
# Node from Homebrew, nvm (the newest version), Volta or ~/.local: a double-clicked launcher is a bare shell that loads none of them
NVM=$(ls -d "$HOME"/.nvm/versions/node/*/bin 2>/dev/null | sort -V | tail -1)
export PATH="/opt/homebrew/bin:/usr/local/bin:$PATH:$HOME/.volta/bin:$HOME/.local/bin${NVM:+:$NVM}"
mkdir -p "$HOME_DIR"
OPEN=1; PROJ=""; LAUNCHER=0
for a in "$@"; do case "$a" in --no-open) OPEN=0;; --launcher) LAUNCHER=1;; *) PROJ="$a";; esac; done
if ! command -v node >/dev/null; then echo "Node.js isn't installed. Install Node.js 22 or newer: brew install node  (or from https://nodejs.org)"; exit 1; fi

# 1. the Studio's own Python, once (and again if it's broken or missing a package)
PY="$HOME_DIR/.venv/bin/python3"
case "$(uname -s)" in MINGW*|MSYS*|CYGWIN*) WIN=1 ;; *) WIN= ;; esac
# Windows with Clyp's runtime: the runtime's Python has every package, so .venv/bin is a junction to its folder (no venv)
if [ -n "$WIN" ] && [ -n "${CLYP_RUNTIME:-}" ] && [ ! -x "$HOME_DIR/.venv/bin/python3.exe" ] && [ -x "$CLYP_RUNTIME/python/python3.exe" ]; then
  mkdir -p "$HOME_DIR/.venv"
  MSYS_NO_PATHCONV=1 cmd /c mklink /J "$(cygpath -w "$HOME_DIR/.venv/bin")" "$(cygpath -w "$CLYP_RUNTIME/python")" >/dev/null 2>&1
fi
# Apple's Python (command line tools) runs the check: ready-made numpy and Pillow wheels always exist for it, while Homebrew's
# newest may not have them yet. Only when the tools are installed (else /usr/bin/python3 opens an install window).
BOOT=python3; xcode-select -p >/dev/null 2>&1 && [ -x /usr/bin/python3 ] && BOOT=/usr/bin/python3
if [ ! -x "$PY" ] || ! "$PY" -c "import numpy, soundfile, PIL" >/dev/null 2>&1; then
  if command -v "$BOOT" >/dev/null && "$BOOT" -c "import sys" >/dev/null 2>&1; then
    echo "Setting up the Studio's Python (one time, about a minute)…"
    if ! STUDIO_HOME="$HOME_DIR" "$BOOT" "$HERE/studio_check.py" --fix; then
      if [ -x "$PY" ] && "$PY" -c "import numpy, soundfile, PIL" >/dev/null 2>&1; then
        echo "The Studio check found something missing (see above). The app still opens; install it when you can."
      else
        echo "The Studio's Python isn't fully set up yet (see above). The app still opens; ask Claude to run studio_check.py --fix when you can."
      fi
    fi
  else
    echo "Python 3 isn't ready on this Mac yet: install Apple's command line tools (xcode-select --install), then start the Studio again."
  fi
fi
[ -x "$PY" ] && export STUDIO_PY="$PY"

# 2. the app: start it, or check what is already on the port
FP=$(cat "$ROOT"/app/*.js "$CAT" 2>/dev/null | { command -v shasum >/dev/null && shasum || sha1sum; } | cut -c1-16)                 # this code's fingerprint
WANT=$(node -e 'const fs=require("fs");let v="";try{const m=/\bVERSION\s*=\s*["\x27]([^"\x27]+)["\x27]/.exec(fs.readFileSync(process.argv[1],"utf8"));if(m)v=m[1]}catch{}
if(!v){try{v=String(JSON.parse(fs.readFileSync(process.argv[2],"utf8")).version||"")}catch{}}console.log(v)' "$APP" "$CAT")
status() { curl -fsS --max-time 2 "http://127.0.0.1:$PORT/api/status" 2>/dev/null; }
kind() {   # what answered: "studio <version>", "legacy" (an Clyp from before versions), or "other"
  node -e 'let s="";process.stdin.on("data",d=>s+=d).on("end",()=>{let o="other";try{const j=JSON.parse(s);if(j&&j.app==="edit-studio")o="studio "+(j.version||"");else if(j&&typeof j==="object"&&"claude" in j&&!("app" in j))o="legacy"}catch{}console.log(o)})'
}
listener() { lsof -nP -iTCP:"$PORT" -sTCP:LISTEN -t 2>/dev/null | head -1; }
is_studio_proc() { ps -o command= -p "$1" 2>/dev/null | grep -Eq "node .*edit-studio/(scripts/\.\./)?app/server\.js"; }
start() {
  if [ -n "$WIN" ]; then NPID=$(PORT="$PORT" STUDIO_HOME="$HOME_DIR" clyp-bg "$LOG" node "$APP")   # no window; outlives this console
  else PORT="$PORT" STUDIO_HOME="$HOME_DIR" nohup node "$APP" >> "$LOG" 2>&1 &
    NPID=$!; fi
  for i in $(seq 1 40); do S=$(status) && break; sleep 0.25; done
  if [ -z "$S" ]; then echo "The Studio didn't start. See $LOG"; exit 1; fi
  echo "$NPID $FP" > "$PIDF"
}
stop() {
  if [ -n "$WIN" ]; then MSYS_NO_PATHCONV=1 taskkill /PID "$1" /T /F >/dev/null 2>&1; sleep 0.5; return 0; fi
  kill "$1" 2>/dev/null
  for i in $(seq 1 20); do kill -0 "$1" 2>/dev/null || return 0; sleep 0.2; done
  kill -9 "$1" 2>/dev/null; sleep 0.3
}

S=$(status); L=$(listener)
if [ -z "$S" ] && [ -n "$L" ] && is_studio_proc "$L"; then   # a Studio that didn't answer may only be busy: ask again for about 8 s
  for i in 1 2 3 4; do sleep 2; [ "$(listener)" = "$L" ] || break; S=$(status) && break; done
  N=$(listener); [ -z "$S" ] && [ -n "$N" ] && [ "$N" != "$L" ] && S=$(status); L="$N"   # it was replaced meanwhile: ask the new one
fi
if [ -z "$S" ] && [ -z "$L" ]; then
  start
else
  K=$( [ -n "$S" ] && printf '%s' "$S" | kind || echo other )
  if [ "$K" = other ]; then
    if [ -n "$L" ] && is_studio_proc "$L"; then           # a Studio that hasn't answered for 8 s (or answers oddly): start it again
      echo "The Studio wasn't answering: restarting it."; stop "$L"; start
    else
      WHO=$( [ -n "$L" ] && ps -o comm= -p "$L" 2>/dev/null | sed 's#.*/##' )
      echo "Port $PORT is already used by another app${WHO:+ ($WHO)}, so the Studio can't start there."
      echo "Quit that app, or start the Studio on a free port: PORT=$((PORT + 1)) bash \"$HERE/start_studio.sh\""
      exit 1
    fi
  else
    OPID=""; OFP=""; [ -f "$PIDF" ] && read -r OPID OFP < "$PIDF"
    HAVE="${K#studio }"; STALE=""
    if [ "$K" = legacy ]; then STALE="an older version"
    elif [ -n "$L" ] && [ "$OPID" = "$L" ] && [ "$OFP" != "$FP" ]; then STALE="older code"
    elif [ "$OPID" != "$L" ] && [ -n "$WANT" ] && [ -n "$HAVE" ] && [ "$HAVE" != "$WANT" ]; then STALE="version $HAVE"; fi
    if [ -n "$STALE" ]; then
      if [ -n "$L" ] && is_studio_proc "$L"; then
        echo "The Studio running on port $PORT is $STALE: restarting it with this one."; stop "$L"; start
      else
        echo "Note: the Studio on port $PORT is $STALE and wasn't started here, so it was left running. If the app looks wrong, restart the Mac."
      fi
    fi
  fi
fi

# 3. the Desktop launcher, only when asked
if [ "$LAUNCHER" = 1 ]; then
  D="$HOME/Desktop"; LF="$D/Clyp.command"
  if [ -e "$LF" ]; then echo "The Desktop launcher is already there: $LF"
  else
    echo "Making a launcher on your Desktop (macOS may ask to allow access to the Desktop folder)…"
    if [ -d "$D" ] && { printf '#!/bin/bash\n# Opens Clyp. Made on this Mac by the edit-studio skill.\nbash "%s"\n' "$HERE/start_studio.sh" > "$LF"; } 2>/dev/null && chmod +x "$LF" 2>/dev/null; then
      echo "Made \"Clyp.command\" on your Desktop: double-click it to start the Studio and open it in your browser."
    else
      rm -f "$LF" 2>/dev/null
      echo "Couldn't make the Desktop launcher: macOS didn't allow access to the Desktop folder. Nothing else is affected; you can allow it in System Settings > Privacy & Security > Files and Folders and try again."
    fi
  fi
fi

# The creator's app is Clyp (its front end on 4192 talks to this engine). Open Clyp when it answers; the engine's own page
# only when Clyp isn't installed (2026-11-14: "open Clyp" landed on the old 4191 page).
UI_PORT="${CLYP_UI_PORT:-4192}"; OPEN_PORT="$PORT"
curl -fsS --max-time 2 -o /dev/null "http://127.0.0.1:$UI_PORT/" 2>/dev/null && OPEN_PORT="$UI_PORT"
[ "$OPEN" = 1 ] && { [ -n "$WIN" ] && start "" "http://localhost:$OPEN_PORT/${PROJ:+#/p/$PROJ}" || open "http://localhost:$OPEN_PORT/${PROJ:+#/p/$PROJ}"; }
echo "Clyp is running. Open Clyp: http://localhost:${OPEN_PORT:-$PORT}"
