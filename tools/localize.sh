#!/bin/bash
# localize.sh [clyp folder] — makes an unzipped Clyp folder run from where it sits. Safe to run again.
# - Fills @@CLYP_HOME@@ (this folder) and @@REAL_HOME@@ (the user's real home) into the shipped scripts and skill notes.
# - Builds the private home (.home/) the engine expects: .claude/skills and .claude/creator-profile link to this folder's
#   copies; .cache and .npm link to the real ones so HyperFrames' Chrome and npm aren't downloaded twice.
set -eu
# Windows (the runtime's Git Bash): paths go in as C:/like/this, which native Node and Python read, and folder links are
# junctions (no admin rights or Developer Mode needed; Git Bash's ln -s would copy the folder instead).
case "$(uname -s)" in MINGW*|MSYS*|CYGWIN*) WIN=1 ;; *) WIN= ;; esac
if [ -n "$WIN" ]; then
  DIR="$(cd "${1:-$(dirname "$0")/..}" && pwd -W)"; REAL="$(cygpath -m "${REAL_HOME:-$HOME}")"
else
  DIR="$(cd "${1:-$(dirname "$0")/..}" && pwd)"; REAL="${REAL_HOME:-$HOME}"
fi
linkd() {   # linkd <target folder> <link>: a symlink on a Mac, a junction on Windows (an old link is replaced, a real folder kept)
  if [ -z "$WIN" ]; then ln -sfn "$1" "$2"; return; fi
  local t w; t="$(cygpath -w "$1")"; w="$(cygpath -w "$2")"
  if [ -L "$2" ]; then MSYS_NO_PATHCONV=1 cmd /c rmdir "$w" >/dev/null 2>&1 || rm -f "$2"; fi
  [ -e "$2" ] && return 0
  MSYS_NO_PATHCONV=1 cmd /c mklink /J "$w" "$t" >/dev/null
}
case "$DIR" in *"|"*) echo "FAILED: the folder path can't contain |"; exit 1 ;; esac

n=0
while IFS= read -r f; do
  perl -pi -e "s|\@\@CLYP_HOME\@\@|$DIR|g; s|\@\@REAL_HOME\@\@|$REAL|g" "$f" && n=$((n + 1))
done < <(grep -rIl -e "@@CLYP_HOME@@" -e "@@REAL_HOME@@" "$DIR" --exclude-dir=.studio-data --exclude-dir=.home --exclude-dir=default-creator-profile --exclude-dir=runtime 2>/dev/null || true)

# The package ships the skills once, in skills/ (the pristine copy Settings compares updates against). The working copy
# Claude and the engine read is .claude/skills: made from skills/ on the first install only; an update goes through
# Settings, which keeps the creator's filled-in brand.
if [ ! -d "$DIR/.claude/skills" ]; then
  mkdir -p "$DIR/.claude" && cp -R "$DIR/skills" "$DIR/.claude/skills"
fi
mkdir -p "$DIR/.home/.claude" "$DIR/.studio-data" "$DIR/.claude/creator-profile" "$REAL/.cache" "$REAL/.npm"
mkdir -p -m 700 "$DIR/.secrets"
# A fresh install starts from the neutral brand profile; an update keeps the creator's own.
if [ ! -f "$DIR/.claude/creator-profile/profile.json" ] && [ -d "$DIR/installer/default-creator-profile" ]; then
  cp "$DIR/installer/default-creator-profile/profile.json" "$DIR/.claude/creator-profile/profile.json"
  sed "s|@@CLYP_HOME@@|$DIR|g" "$DIR/installer/default-creator-profile/pack.json" > "$DIR/.claude/creator-profile/pack.json"
fi
linkd "$DIR/.claude/skills" "$DIR/.home/.claude/skills"
linkd "$DIR/.claude/creator-profile" "$DIR/.home/.claude/creator-profile"
linkd "$REAL/.cache" "$DIR/.home/.cache"
linkd "$REAL/.npm" "$DIR/.home/.npm"
# Chrome's keychain prompt: renders run under .home, so it links to the real keychains folder (read by macOS only).
if [ -z "$WIN" ]; then
  mkdir -p "$DIR/.home/Library"
  [ -e "$DIR/.home/Library/Keychains" ] || [ -L "$DIR/.home/Library/Keychains" ] || ln -s "$REAL/Library/Keychains" "$DIR/.home/Library/Keychains"
fi
echo "Clyp is set up to run from $DIR ($n files filled in)."
