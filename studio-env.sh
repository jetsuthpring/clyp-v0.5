# Environment for Clyp's editing engine. Source it from the Clyp folder: `source ~/Clyp/studio-env.sh`
# The engine looks for ~/.claude/skills, ~/.claude/creator-profile, ~/videos ..., so it gets a private home inside the Clyp
# folder (.home/) whose .claude/skills and .claude/creator-profile link back to Clyp's own copies. Nothing global changes.
# The transcription key is read from $CLYP_HOME/.secrets/elevenlabs (saved by onboarding, mode 600). It is never printed.
# On Windows this runs in the runtime's Git Bash: paths are written C:/like/this (native Node and Python read them too), and
# USERPROFILE (what Windows programs take as the home folder) follows HOME.
case "$(uname -s 2>/dev/null)" in MINGW*|MSYS*|CYGWIN*) CLYP_WIN=1 ;; *) CLYP_WIN= ;; esac
_clyp_pwd() { if [ -n "$CLYP_WIN" ]; then pwd -W; else pwd; fi; }
[ -n "${REAL_HOME:-}" ] || export REAL_HOME="$HOME"
[ -n "$CLYP_WIN" ] && { [ -n "${REAL_USERPROFILE:-}" ] || export REAL_USERPROFILE="$USERPROFILE"; }
if [ -z "${CLYP_HOME:-}" ]; then
  if [ -n "${BASH_SOURCE:-}" ]; then CLYP_HOME="$(cd "$(dirname "${BASH_SOURCE[0]}")" && _clyp_pwd)"
  elif [ -n "${ZSH_VERSION:-}" ]; then CLYP_HOME="$(cd "$(dirname "${(%):-%x}")" && _clyp_pwd)"
  else CLYP_HOME="$REAL_HOME/Clyp"; fi
fi
export CLYP_HOME
if [ -z "${ELEVENLABS_API_KEY:-}" ] && [ -r "$CLYP_HOME/.secrets/elevenlabs" ]; then
  _k=$(tr -d '[:space:]' < "$CLYP_HOME/.secrets/elevenlabs")
  [ -n "$_k" ] && export ELEVENLABS_API_KEY="$_k"
  unset _k
fi
export HOME="$CLYP_HOME/.home"
export STUDIO_HOME="$CLYP_HOME/.studio-data"
export HYPERFRAMES_SKIP_SKILLS=1
unset CREATOR_SKILLS_DIR CREATOR_PROFILE_DIR
# Renders run under the private home, which has no macOS keychain: Chrome gets a mock keychain so no pop-up appears.
export CHROME="$CLYP_HOME/bin/chrome-quiet"
if [ -n "$CLYP_WIN" ]; then
  export USERPROFILE="$HOME" CLYP_WIN
  # Clyp's tools for Windows (runtime/: Git Bash, Node, ffmpeg, whisper, HyperFrames and its Chrome, Python), first on PATH
  if [ -f "$CLYP_HOME/runtime/bin/runtime-env.sh" ]; then
    export CLYP_RUNTIME="$CLYP_HOME/runtime"
    . "$CLYP_HOME/runtime/bin/runtime-env.sh"
    export CHROME="$HYPERFRAMES_BROWSER_PATH"
  fi
# Clyp's own tools, when the pack carries them (runtime/, Clyp v0.5: Node, ffmpeg, whisper and its model, HyperFrames and its
# Chrome, Python with every package): first on PATH, so nothing has to be installed from outside (tools/RUNTIME.md).
elif [ -f "$CLYP_HOME/runtime/bin/runtime-env.sh" ]; then
  export PATH="$CLYP_HOME/runtime/bin:$PATH"
  . "$CLYP_HOME/runtime/bin/runtime-env.sh"
fi
unset -f _clyp_pwd
