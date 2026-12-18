#!/bin/bash
# install.sh in the Windows copy of Clyp: points to the right installer for this computer.
case "$(uname -s)" in
  MINGW*|MSYS*|CYGWIN*) echo "On Windows, double-click Install Clyp.cmd in this folder (or run: powershell -ExecutionPolicy Bypass -File install.ps1)." ;;
  *) echo "This is the Windows copy of Clyp. On a Mac, use the Mac zip and run its install.sh." ;;
esac
exit 1
