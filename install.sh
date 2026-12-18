#!/bin/bash
# install.sh - installs Clyp on this Mac in one go. Run it from the unzipped folder:  bash install.sh
# 1. Copies Clyp to ~/Clyp (CLYP_INSTALL_DIR to change). An older ~/Clyp is moved aside, never deleted, and its
#    brand answers, projects and keys carry over.
# 2. Makes the folder run from where it sits (tools/localize.sh).
# 3. Tools. A pack that carries Clyp's own (runtime/: Node, ffmpeg, whisper and its model, HyperFrames and its Chrome, Python)
#    uses those and installs nothing else. Otherwise adds ffmpeg, Node.js and Python 3.12+ with Homebrew if they are missing.
#    Claude Code's command line tool comes from Anthropic's own installer when it isn't on this Mac.
# 4. Sets up the picture search (offline with the runtime; else needs the internet once, a few minutes).
# Nothing outside the Clyp folder changes, apart from Claude Code and what Homebrew installs.
#
# FOR CLAUDE, installing this for a creator: unzip the zip into a NEW empty folder (Safari may already have unzipped it:
# then run that folder's install.sh as it is), run `bash install.sh`, show the creator what it prints from
# "Installed Clyp" down, and tell them the NEXT steps it prints. Never type passwords for them.
set -u
SRC="$(cd "$(dirname "$0")" && pwd)"
DEST="${CLYP_INSTALL_DIR:-$HOME/Clyp}"
say() { printf '%s\n' "$*"; }

case "$(uname -s)" in
  Darwin) ;;
  MINGW*|MSYS*|CYGWIN*) say "This is the Mac copy of Clyp. On Windows, use the Windows zip (Clyp-v0.5-Windows.zip) and double-click its Install Clyp.cmd."; exit 1 ;;
  *) say "FAILED: Clyp runs on a Mac with Apple Silicon, or on Windows with the Windows zip."; exit 1 ;;
esac
[ -f "$SRC/runtime/python/python.exe" ] && { say "This is the Windows copy of Clyp. On a Mac, use the Mac zip."; exit 1; }
[ -d "$SRC/skills" ] && [ -f "$SRC/tools/localize.sh" ] || { say "FAILED: run this from the unzipped Clyp folder."; exit 1; }

# 1. Clyp's own folder
OLD=""
if [ "$SRC" != "$DEST" ]; then
  if [ -e "$DEST" ] || [ -L "$DEST" ]; then
    OLD="$DEST-old-$(date +%Y%m%d-%H%M%S)"
    mv "$DEST" "$OLD" || { say "FAILED: couldn't move the older $DEST aside."; exit 1; }
  fi
  mkdir -p "$(dirname "$DEST")"
  cp -R "$SRC" "$DEST" || { say "FAILED: couldn't copy Clyp to $DEST."; exit 1; }
  if [ -n "$OLD" ]; then                       # an update: keep the creator's answers, projects and keys
    for k in .claude/creator-profile .studio-data .secrets; do
      if [ -e "$OLD/$k" ]; then mkdir -p "$(dirname "$DEST/$k")"; rm -rf "${DEST:?}/$k"; mv "$OLD/$k" "$DEST/$k"; fi
    done
  fi
fi
cd "$DEST" || exit 1
# A zip downloaded in a browser marks every file "from the internet"; macOS then blocks the bundled programs. Clear it once.
xattr -dr com.apple.quarantine "$DEST" 2>/dev/null || true
RUNTIME=""
if [ -f "$DEST/runtime/bin/runtime-env.sh" ]; then
  [ "$(uname -m)" = "arm64" ] || { say "FAILED: this Clyp needs a Mac with Apple Silicon (M1 or newer)."; exit 1; }
  [ "$(sw_vers -productVersion | cut -d. -f1)" -ge 13 ] 2>/dev/null || { say "FAILED: this Clyp needs macOS 13 (Ventura) or newer. Update macOS in System Settings, then run this again."; exit 1; }
  RUNTIME="$DEST/runtime"; export PATH="$RUNTIME/bin:$PATH"; . "$RUNTIME/bin/runtime-env.sh"
fi

# 2. Run from here
bash tools/localize.sh "$DEST" || { say "FAILED: couldn't set Clyp up in $DEST."; exit 1; }
# The ElevenLabs key: the engine runs with this folder's private home (.home), so it would miss a key saved in the creator's
# own ~/.zshrc (a buyer's Mac, 2026-12-13: key pasted and saved, Clyp still said ElevenLabs wasn't connected). So .home's
# shell files are links to the real ones: a key saved in either place lands in the same file. A .home file that already
# holds the key is kept as it is.
for rc in .zshrc .zprofile .bash_profile .bashrc .profile; do
  H="$DEST/.home/$rc"; R="$HOME/$rc"
  [ -L "$H" ] && continue
  { [ "$rc" = .zshrc ] || [ -e "$R" ]; } || continue
  if [ -f "$H" ]; then grep -q 'ELEVENLABS_API_KEY=' "$H" && continue; mv "$H" "$H.clyp-old"; fi
  ln -s "$R" "$H"
done

# 3. Tools
BREW=""; for b in /opt/homebrew/bin/brew /usr/local/bin/brew; do [ -x "$b" ] && BREW="$b" && break; done
[ -n "$BREW" ] && eval "$("$BREW" shellenv)"
node_ok() { command -v node >/dev/null 2>&1 && [ "$(node -p 'process.versions.node.split(".")[0]' 2>/dev/null || echo 0)" -ge 22 ]; }
find_py() { for p in python3.14 python3.13 python3.12 /opt/homebrew/bin/python3 python3; do
    command -v "$p" >/dev/null 2>&1 && "$p" -c 'import sys; sys.exit(0 if sys.version_info >= (3, 12) else 1)' 2>/dev/null \
      && { command -v "$p"; return 0; }; done; return 1; }
NEED=()
[ -n "$RUNTIME" ] && BREW=""                    # the pack carries every tool: Homebrew is never needed
command -v ffmpeg >/dev/null 2>&1 || NEED+=(ffmpeg)
node_ok || NEED+=(node)
find_py >/dev/null || NEED+=(python@3.12)
MISSING=""
if [ ${#NEED[@]} -gt 0 ]; then
  if [ -n "$BREW" ]; then
    say "Installing with Homebrew: ${NEED[*]} (a few minutes)..."
    "$BREW" install "${NEED[@]}" >/dev/null 2>&1 || say "Homebrew couldn't install everything: ${NEED[*]}"
  fi
  command -v ffmpeg >/dev/null 2>&1 || MISSING="$MISSING ffmpeg"
  node_ok || MISSING="$MISSING node"
  find_py >/dev/null || MISSING="$MISSING python@3.12"
fi
[ -n "$RUNTIME" ] || xcode-select -p >/dev/null 2>&1 || MISSING="$MISSING xcode-tools"   # the runtime ships the face tools built
# Claude Code's command line tool: Clyp's edit worker runs it, on the Claude model picked in Settings
claude_bin() { for c in "$(command -v claude 2>/dev/null)" "$HOME/.local/bin/claude" "$HOME/.claude/local/claude" /opt/homebrew/bin/claude /usr/local/bin/claude; do
    [ -n "$c" ] && [ -x "$c" ] && { echo "$c"; return 0; }; done; return 1; }
if ! claude_bin >/dev/null; then                # Anthropic's own installer (no Homebrew needed); Homebrew only if that fails
  say "Installing Claude Code (Anthropic's installer, a minute)..."
  curl -fsSL https://claude.ai/install.sh 2>/dev/null | bash >/dev/null 2>&1 || true
  if ! claude_bin >/dev/null && [ -n "$BREW" ]; then "$BREW" install --cask claude-code >/dev/null 2>&1 || true; fi
  claude_bin >/dev/null && say "  Done. Clyp's Connect button signs it in to your Claude account the first time."
fi
claude_bin >/dev/null || MISSING="$MISSING claude-code"

# 4. Picture search
PY="$(find_py || true)"; SEARCH="not set up"
[ -n "$RUNTIME" ] && PY="$RUNTIME/bin/python3"     # the runtime's Python already holds the search's packages
if [ -n "$PY" ]; then
  say "Setting up the picture search (a few minutes the first time)..."
  CLYP_HOME="$DEST" CLYP_PYTHON="$PY" bash tools/setup-brain.sh 3>&1 >/dev/null 2>&1 && SEARCH="ready" || SEARCH="failed"
fi

say ""
say "Installed Clyp in $DEST"
[ -n "$OLD" ] && say "Your older Clyp folder is kept at $OLD (your answers and projects moved over)."
say "Picture search: $SEARCH"
if [ -n "$MISSING" ]; then
  say "Still missing:$MISSING"
  [ -z "$BREW" ] && [ -z "$RUNTIME" ] && say "  Install Homebrew first (https://brew.sh: paste its line into Terminal), then run this installer again."
  case "$MISSING" in *claude-code*) say "  Claude Code's command line tool (runs your edits on the model you pick in Settings) didn't install: check the internet connection and run this installer again." ;; esac
  case "$MISSING" in *xcode-tools*) say "  Apple's command line tools: run  xcode-select --install  and click Install." ;; esac
fi
say ""
say "NEXT:"
say "1. In the Claude app's Code tab, start a new session and choose the Clyp folder ($DEST)."
say "2. Say: Run creator setup"
say "3. Say: Open Clyp"
