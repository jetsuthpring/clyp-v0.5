#!/bin/bash
# save-elevenlabs-key.sh — saves the creator's own ElevenLabs key for Clyp's transcription, privately.
#   bash ~/Clyp/tools/save-elevenlabs-key.sh            (Clyp's onboarding runs the same thing)
#   printf '%s' "$KEY" | bash tools/save-elevenlabs-key.sh --stdin     (for the app: the key never goes on a command line)
# - Asks with hidden typing; the key is never printed, echoed, logged or put in a command's arguments.
# - Writes <Clyp>/.secrets/elevenlabs: folder mode 700, file mode 600, replaced in one step (no half-written key).
# - studio-env.sh reads it into ELEVENLABS_API_KEY for the engine. Nothing in the shell profile changes.
# - Checks the key with ElevenLabs (GET /v1/user, the key sent as a header read from a private file) and says if it's wrong.
set -u
DIR="${CLYP_HOME:-$(cd "$(dirname "$0")/.." && pwd)}"
SEC="$DIR/.secrets"; F="$SEC/elevenlabs"
umask 077
KEY=""
if [ "${1:-}" = "--stdin" ]; then IFS= read -r KEY || true
else
  echo "Paste your ElevenLabs key and press Return. Nothing shows while you paste: that's on purpose."
  IFS= read -r -s -p "ElevenLabs key: " KEY; echo
fi
KEY=$(printf '%s' "$KEY" | tr -d '\r\n' | sed -e 's/^[[:space:]]*//' -e 's/[[:space:]]*$//' \
  -e 's/^export[[:space:]]*//' -e 's/^ELEVENLABS_API_KEY=//' -e 's/^["'\'']//' -e 's/["'\'']$//')
if [ -z "$KEY" ]; then echo "Nothing was pasted, so nothing changed."; exit 1; fi
case "$KEY" in *[[:space:]]*|*\"*|*\'*|*\$*|*\`*|*\\*)
  KEY=""; echo "That doesn't look like a key (it has spaces or quote marks in it), so nothing changed."; exit 1 ;;
esac
mkdir -p "$SEC" && chmod 700 "$SEC" || { KEY=""; echo "Couldn't make $SEC, so nothing changed."; exit 1; }
TMP=$(mktemp "$SEC/.elevenlabs.XXXXXX") || { KEY=""; echo "Couldn't write the key, so nothing changed."; exit 1; }
printf '%s' "$KEY" > "$TMP" && chmod 600 "$TMP" && mv -f "$TMP" "$F" || { rm -f "$TMP"; KEY=""; echo "Couldn't save the key."; exit 1; }
# Check it. The header comes from a private temp file, so the key never shows in `ps` or a log.
H=$(mktemp "$SEC/.hdr.XXXXXX"); printf 'xi-api-key: %s\n' "$KEY" > "$H"; KEY=""
CODE=$(curl -s -o /dev/null -w '%{http_code}' --max-time 15 -H @"$H" https://api.elevenlabs.io/v1/user 2>/dev/null); rm -f "$H"
case "$CODE" in
  200) echo "Saved. ElevenLabs accepted the key." ;;
  400|401|403) echo "Saved, but ElevenLabs says this key is wrong or switched off. Copy it again from ElevenLabs (Developers > API Keys) and run this again."; exit 2 ;;
  000|"") echo "Saved. Couldn't reach ElevenLabs to check it (no internet?); Clyp will check again on the first transcription." ;;
  *) echo "Saved. ElevenLabs answered $CODE when checking it; if transcription fails, run this again." ;;
esac
