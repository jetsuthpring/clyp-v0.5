#!/bin/bash
# install-steps.sh - the Git Bash half of install.ps1, run from the installed Clyp folder: bash install-steps.sh <step>
#   localize  make the folder run from where it sits     brain  set up the picture search     check  check the tools
cd "$(dirname "$0")" || exit 1
case "$(uname -s)" in MINGW*|MSYS*|CYGWIN*) ;; *) echo "This is the Windows installer's helper; on a Mac run: bash install.sh"; exit 1 ;; esac
case "${1:-}" in
  localize) bash tools/localize.sh "$(pwd -W)" ;;
  brain)    . ./studio-env.sh && CLYP_HOME="$(pwd -W)" CLYP_PYTHON="$CLYP_RUNTIME/python/python.exe" bash tools/setup-brain.sh 3>&1 >/dev/null 2>&1 ;;
  check)    bash runtime/bin/clyp-runtime-check ;;
  *) echo "usage: bash install-steps.sh localize|brain|check"; exit 2 ;;
esac
