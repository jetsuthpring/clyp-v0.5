#!/bin/bash
# check-buyer.sh <folder | zip> — fails (exit 1) if anything of Jet's, any key, the engine's source name or any licensed
# media is inside a buyer build. Prints every hit. Run by build-buyer.sh on every build; run it by hand on a release zip.
set -u
T="${1:?usage: check-buyer.sh <dist folder or zip>}"
if [ -f "$T" ]; then
  D="$(mktemp -d "${TMPDIR:-/tmp}/clyp-check.XXXXXX")" || { echo "FAIL: no temp folder"; exit 1; }; trap 'rm -rf "$D"' EXIT
  unzip -q "$T" -d "$D" || { echo "FAIL: can't unzip $T"; exit 1; }
  R="$D"; set -- "$D"/*; [ $# -eq 1 ] && [ -d "$1" ] && R="$1"     # the zip holds one clyp-<version>/ folder
else D="$T"; fi
[ -n "${R:-}" ] || R="$D"
[ -d "$R" ] || { echo "FAIL: $T is not a folder or zip"; exit 1; }
cd "$R" || exit 1
hits=0
say() { echo "  $1"; hits=$((hits + 1)); }

echo "== Strings that must never ship"
# The source name is assembled so this file doesn't trip its own check.
SRC_NAME="a""jene|pin""nock"
PATTERNS=(
  "/Users/""jet"                     "Jet's paths"
  "/Users/[A-Za-z]"                "an absolute home path (any user)"
  "Edit Studio/\\.env"             "the owner's AURAi .env"
  "jetj""97053"                      "Jet's email"
  "Suth""pring"                      "Jet's surname"
  "\\bjet\\b"                      "Jet's name"
  "Claude Code Main ""Folder"        "Jet's folders"
  "AI-Editor-""Package"              "Jet's folder name"
  "Edit ""Studio"                    "the old name (the product is Clyp)"
  "$SRC_NAME"                      "the engine's source name"
  "sk-ant-[A-Za-z0-9_-]{20,}"      "Anthropic key"
  "\\bsk_[a-f0-9]{40,}"            "ElevenLabs key"
  "gh[pousr]_[A-Za-z0-9]{30,}"     "GitHub token"
  "github_pat_[A-Za-z0-9_]{30,}"   "GitHub token"
  "AKIA[0-9A-Z]{16}"               "AWS key"
  "AIza[0-9A-Za-z_-]{35}"          "Google key"
  "xox[abpr]-[0-9A-Za-z-]{10,}"    "Slack token"
  "eyJ[A-Za-z0-9_-]{20,}\\.eyJ[A-Za-z0-9_-]{20,}" "JWT"
  "-----BEGIN [A-Z ]*PRIVATE KEY"  "private key"
)
for ((i = 0; i < ${#PATTERNS[@]}; i += 2)); do
  pat="${PATTERNS[i]}"; what="${PATTERNS[i+1]}"
  while IFS= read -r f; do
    [ -n "$f" ] || continue
    if [ "$what" = "Jet's name" ]; then          # the word, not the thing: "private jet" is fine
      n=$(grep -Ei -- "$pat" "$f" | grep -Eivc "private jet|jet (black|lag|stream|engine|ski)")
      [ "$n" -gt 0 ] || continue
    else n=$(grep -EIic -- "$pat" "$f"); fi
    say "$what: $f ($n lines)"
  done < <(grep -rEIil --exclude=check-buyer.sh --exclude-dir=models -- "$pat" . 2>/dev/null)
done

echo "== Inside binary files (databases, caches)"
for pat in "/Users/""jet" "jetj""97053" "Suth""pring"; do
  while IFS= read -r f; do
    [ -n "$f" ] && ! grep -Iq . "$f" 2>/dev/null && say "binary holds Jet's data: $f"
  done < <(grep -rlaF --exclude=check-buyer.sh -- "$pat" . 2>/dev/null)
done

echo "== Files and folders that must never ship"
while IFS= read -r f; do
  [ -n "$f" ] && say "$f"
done < <(find . \( -name ".env" -o -name ".env.*" -o -name "*.pem" -o -name "*.key" -o -name "issued.csv" \
  -o \( -name "CLAUDE.md" -not -path "./CLAUDE.md" \) -o -name "PROGRESS.md" -o -name "*.before-*" -o -name "*.orig-*" \
  -o -name "account.json" -o -name "workspace.json" -o -name "claude-usage.json" -o -name ".configured" \
  -o -name "*.m4a" -o -name "*.mp3" -o -name "*.aac" -o -name "*.flac" \
  -o -path "*/.data" -o -path "*/.studio-data" -o -path "*/.home" -o -path "*/.secrets" -o -path "*/.git" \
  -o -path "*/library/music" -o -path "*/library/faces" -o -path "*/sfx/epidemic" -o -path "*/Creator packs*" \
  -o -path "*/creator-profile/*" -o -path "*/styles-jet" -o -iname "*epidemic*" \) -print 2>/dev/null)

echo "== Sound and video: only the cleared kinds, only where they belong"
# Audio: only library/sfx (top level + cc0-editing-videos), and every top-level sound must be one of the CC0 set.
while IFS= read -r f; do
  [ -n "$f" ] || continue
  case "$f" in
    ./library/sfx/cc0-editing-videos/*.wav) ;;
    ./library/sfx/clyp-made/*.wav) ;;                                     # made in code for Clyp (library/sfx/clyp-made/README.md)
    ./skills/*/assets/sfx/*.wav) ;;                                       # a template's own CC0 kit (its SKILL.md says so)
    ./library/sfx/*/*) say "sound file in an unreviewed folder: $f" ;;
    ./library/sfx/*.wav) [ -f "./library/sfx/cc0-editing-videos/$(basename "$f")" ] || [ -f "./library/sfx/clyp-made/$(basename "$f")" ] \
      || say "sound file not in the CC0 set: $f" ;;
    *) say "sound file outside library/sfx: $f" ;;
  esac
done < <(find . -type f \( -iname "*.wav" -o -iname "*.mp3" -o -iname "*.m4a" -o -iname "*.aac" -o -iname "*.flac" \
  -o -iname "*.ogg" -o -iname "*.opus" -o -iname "*.aif" -o -iname "*.aiff" -o -iname "*.caf" \) 2>/dev/null)
# Video: only the style previews (Jet's own footage since 2026-12-07; the pack's sample project no longer ships).
while IFS= read -r f; do
  [ -n "$f" ] || continue
  case "$f" in
    ./skills/edit-studio/app/public/styles/*|./skills/edit-studio/sample/project/*) ;;
    *) say "video outside the style previews and sample: $f" ;;
  esac
done < <(find . -type f \( -iname "*.mp4" -o -iname "*.mov" -o -iname "*.m4v" -o -iname "*.webm" -o -iname "*.mkv" \) 2>/dev/null)
# Test renders and contact sheets are made from the owner's own footage.
while IFS= read -r f; do [ -n "$f" ] && say "test render (the owner's footage): $f"; done < <(find . -path "*/tests/*" \
  \( -iname "*.png" -o -iname "*.jpg" -o -iname "*.mp4" \) 2>/dev/null)

# Every sound aurai-sound can lay under an edit must be in the package (a missing one is a silent cue: tools/buyer-sfx-swap.tsv).
SP=./skills/aurai-sound/scripts/sound_pairs.py
if [ -f "$SP" ]; then
  while IFS= read -r f; do [ -n "$f" ] && say "aurai-sound cue sound not in the package: library/sfx/$f"; done < <(python3 - "$SP" <<'PY'
import os, re, sys
t = open(sys.argv[1], encoding="utf-8").read(); i = t.find("KINDS = {")
blk = t[i:t.index("}\n", i)] if i >= 0 else ""
for f in sorted(set(re.findall(r'"([^"/]+\.wav)"', blk))):
    if not os.path.exists(os.path.join("library/sfx", f)): print(f)
PY
)
fi

echo "== Doubles"
[ -d ./.claude/skills ] && say "the skills ship twice (.claude/skills next to skills/): localize.sh makes .claude/skills on install"
n=$(find . -name "__pycache__" -o -name "*.pyc" 2>/dev/null | wc -l | tr -d ' '); [ "$n" -gt 0 ] && say "$n compiled-Python cache files"

echo
if [ "$hits" -gt 0 ]; then echo "FAIL: $hits problem(s). Nothing above may ship."; exit 1; fi
echo "PASS: nothing of Jet's, no keys, no source name, no licensed media."
