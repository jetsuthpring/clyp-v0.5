#!/bin/bash
# add_elevenlabs_key.sh - save your ElevenLabs key on this Mac, without it ever going into the chat.
#   bash ~/.claude/skills/creator-setup/scripts/add_elevenlabs_key.sh      (paste this one line into Terminal)
# - Asks for the key with hidden typing (nothing shows while you paste) and refuses an empty answer.
# - Takes out any older ELEVENLABS_API_KEY line from ~/.zshrc (the file as it was is kept as ~/.zshrc.bak),
#   then adds: export ELEVENLABS_API_KEY="<your key>"
# - Never prints the key. Then checks that the pack's transcription finds it.
set -u
# Inside Clyp (studio-env.sh sets CLYP_HOME) the key goes to Clyp's private .secrets/elevenlabs instead of a shell profile.
if [ -n "${CLYP_HOME:-}" ] && [ -f "$CLYP_HOME/tools/save-elevenlabs-key.sh" ]; then exec bash "$CLYP_HOME/tools/save-elevenlabs-key.sh" "$@"; fi
RC="$HOME/.zshrc"
HERE="$(cd "$(dirname "$0")" && pwd)"

echo "Paste your ElevenLabs key and press Return. Nothing shows while you paste: that's on purpose."
KEY=""
IFS= read -r -s -p "ElevenLabs key: " KEY; echo
KEY=$(printf '%s' "$KEY" | tr -d '\r\n' | sed -e 's/^[[:space:]]*//' -e 's/[[:space:]]*$//' \
  -e 's/^export[[:space:]]*//' -e 's/^ELEVENLABS_API_KEY=//' -e 's/^["'\'']//' -e 's/["'\'']$//')
if [ -z "$KEY" ]; then
  echo "Nothing was pasted, so nothing changed. Copy the key from ElevenLabs (Developers > API Keys) and run this again."
  exit 1
fi
case "$KEY" in
  *[[:space:]]*|*\"*|*\'*|*\$*|*\`*|*\\*)
    echo "That doesn't look like a key (it has spaces or quote marks in it), so nothing changed. Copy just the key and run this again."
    exit 1 ;;
esac

umask 077                                                            # a new ~/.zshrc is readable only by you
BAK=""
if [ -f "$RC" ]; then
  BAK=" (the file as it was before is in ~/.zshrc.bak)"
  cp -p "$RC" "$RC.bak" || { echo "Couldn't make a backup of ~/.zshrc, so nothing changed."; exit 1; }
  TMP=$(mktemp "${TMPDIR:-/tmp}/zshrc.XXXXXX") || { echo "Couldn't change ~/.zshrc, so nothing changed."; exit 1; }
  grep -v -E '^[[:space:]]*(export[[:space:]]+)?ELEVENLABS_API_KEY=' "$RC.bak" > "$TMP"
  [ $? -le 1 ] || { rm -f "$TMP"; echo "Couldn't read ~/.zshrc, so nothing changed."; exit 1; }   # 1 = no other lines
  cat "$TMP" > "$RC" && rm -f "$TMP" || { rm -f "$TMP"; echo "Couldn't change ~/.zshrc. It is as it was."; exit 1; }
  [ -s "$RC" ] && [ -n "$(tail -c 1 "$RC")" ] && echo >> "$RC"        # the new line must start on a line of its own
fi
printf 'export ELEVENLABS_API_KEY="%s"\n' "$KEY" >> "$RC" || { echo "Couldn't write to ~/.zshrc."; exit 1; }
KEY=""
echo "Saved in ~/.zshrc$BAK."

# the same check the pack runs: Clyp's copy of the transcription script, else this skill's own
STT="$HOME/.claude/skills/edit-studio/scripts/stt.py"; [ -f "$STT" ] || STT="$HERE/stt.py"
if [ -f "$STT" ] && { [ "$(uname)" != "Darwin" ] || xcode-select -p >/dev/null 2>&1; }; then
  env -u ELEVENLABS_API_KEY python3 "$STT" --key \
    || { echo "The check didn't find it. Go back to Claude Code and say \"my key isn't found\"."; exit 1; }
fi
echo "Done. Go back to Claude Code and start a new chat, so it picks up the key."
