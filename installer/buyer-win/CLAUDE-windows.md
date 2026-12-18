
## This copy runs on Windows

Everything above holds, with these differences (they win where they disagree):
- Your Bash tool runs in Git Bash. Clyp's own tools are in `runtime/` (Node, ffmpeg, whisper, HyperFrames and its Chrome,
  Python, zsh, Git Bash); `source studio-env.sh` puts them first. Never install Homebrew, winget packages, Python or Node.
- Install or update: unzip into a new empty folder and double-click its **Install Clyp.cmd** (or run
  `powershell -ExecutionPolicy Bypass -File install.ps1` in it). There is no `install.sh` on Windows. "Check my Clyp setup"
  = run `runtime/bin/clyp-runtime-check` and show what it prints.
- Open Clyp: `bash start-clyp.sh` (the Desktop shortcut "Clyp" does the same). Claude Code's sign-in: a Command Prompt
  window, `claude`, once.
- Face boxes come from Clyp's own face finder (`faces_onnx.py`, the same `faces.json`), not Apple Vision. Steps that only
  Macs have (Apple Vision cutouts and masks) are skipped with a note; carry on without them.
- Paths: give programs `C:/...` paths (`pwd -W`, `cygpath -m`), never `/c/...`.
