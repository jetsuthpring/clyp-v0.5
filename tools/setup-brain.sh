#!/bin/bash
# setup-brain.sh — makes the brain's own Python (library/brain/.venv) and builds its search index (library/brain/global.db)
# on this Mac. Run once after install (the installer does), and again after an update. Safe to run again.
# The picture hunt (find_pictures.py), asset search, the hook library and the motion-library options all run on it.
# Needs Python 3.12+ and the internet once (the packages come from PyPI). Models ship in library/brain/models.
# Progress (2026-12-13): one line that says which of the 3
# steps it is on and the time so far, ticking every second. It goes to file descriptor 3 when the caller opened one (the
# installer: `3>&1 >/dev/null`, so only this line shows), else to the terminal when there is one.
set -euo pipefail
DIR="${CLYP_HOME:-$(cd "$(dirname "$0")/.." && pwd)}"; B="$DIR/library/brain"
PY="${CLYP_PYTHON:-python3}"
if { true >&3; } 2>/dev/null; then PFD=3; elif [ -t 1 ]; then PFD=1; else PFD=; fi
TICK=; T0=$SECONDS
stop_tick() { [ -n "$TICK" ] && kill "$TICK" 2>/dev/null; TICK=; return 0; }
step() {   # step <n> <what>: the line "  Picture search · step n of 3 · what · m:ss", redrawn every second until the next step
  stop_tick; [ -z "$PFD" ] && return 0
  [ "$1" -gt 1 ] && printf '\n' >&"$PFD"
  ( s=$SECONDS; while :; do e=$((SECONDS - s)); printf '\r  Picture search · step %s of 3 · %s · %d:%02d ' "$1" "$2" $((e / 60)) $((e % 60)) >&"$PFD"; sleep 1; done ) &
  TICK=$!
}
trap 'stop_tick; [ -n "$PFD" ] && printf "\n" >&"$PFD"; true' EXIT
"$PY" -c 'import sys; sys.exit(0 if sys.version_info >= (3, 12) else 1)' \
  || { echo "FAILED: Clyp's search needs Python 3.12 or newer (this one is $("$PY" -V 2>&1)). Install it from python.org, then run this again."; exit 1; }
# an older search Python (made before Clyp needed 3.12) is made again
if [ -x "$B/.venv/bin/python" ] && ! "$B/.venv/bin/python" -c 'import sys; sys.exit(0 if sys.version_info >= (3, 12) else 1)' 2>/dev/null; then
  rm -rf "$B/.venv"; fi
# Windows with Clyp's runtime: the runtime's Python already holds every package, so .venv/bin IS that Python's folder (a
# junction: .venv/bin/python and python3 then work for every caller, as on a Mac). No venv, nothing downloaded.
case "$(uname -s)" in MINGW*|MSYS*|CYGWIN*)
  if [ -n "${CLYP_RUNTIME:-}" ] && [ -x "$CLYP_RUNTIME/python/python.exe" ]; then
    step 1 "using Clyp's own Python"
    if [ ! -x "$B/.venv/bin/python.exe" ]; then
      rm -rf "$B/.venv"; mkdir -p "$B/.venv"
      MSYS_NO_PATHCONV=1 cmd /c mklink /J "$(cygpath -w "$B/.venv/bin")" "$(cygpath -w "$CLYP_RUNTIME/python")" >/dev/null \
        || { echo "FAILED: couldn't link the search's Python."; exit 1; }
    fi
    step 2 "checking its packages"
    "$B/.venv/bin/python" -c "import numpy, onnxruntime, tokenizers, PIL" || { echo "FAILED: Clyp's Python is missing a package the search needs."; exit 1; }
    step 3 "building the index (usually a few minutes the first time)"
    cd "$B" && PYTHONPATH="$B" "$B/.venv/bin/python" -m brain.cli index
    stop_tick; [ -n "$PFD" ] && printf '\r  Picture search · ready in %d:%02d                                              ' $(((SECONDS - T0) / 60)) $(((SECONDS - T0) % 60)) >&"$PFD"
    echo "Clyp's search is ready."; exit 0
  fi ;;
esac
step 1 "making its Python"
# With Clyp's bundled runtime (runtime/, Clyp v0.5) its Python already holds every package: the venv sees them, nothing downloads.
VENV_OPT=""; [ -n "${CLYP_RUNTIME:-}" ] && VENV_OPT="--system-site-packages"
if [ ! -x "$B/.venv/bin/python" ]; then echo "Making the search's Python (one time)..."; "$PY" -m venv $VENV_OPT "$B/.venv"; fi
step 2 "installing its packages"
{ [ -n "${CLYP_RUNTIME:-}" ] && "$B/.venv/bin/python" -m pip install -q --disable-pip-version-check --no-index -r "$B/requirements.txt" >/dev/null 2>&1; } || "$B/.venv/bin/python" -m pip install -q --disable-pip-version-check -r "$B/requirements.txt" \
  || { echo "FAILED: couldn't install the search's packages. Check the internet connection and run this again."; exit 1; }
step 3 "building the index (usually a few minutes the first time)"
echo "Building the search index (a few minutes the first time)..."
cd "$B" && PYTHONPATH="$B" "$B/.venv/bin/python" -m brain.cli index
stop_tick; [ -n "$PFD" ] && printf '\r  Picture search · ready in %d:%02d                                              ' $(((SECONDS - T0) / 60)) $(((SECONDS - T0) % 60)) >&"$PFD"
echo "Clyp's search is ready."
