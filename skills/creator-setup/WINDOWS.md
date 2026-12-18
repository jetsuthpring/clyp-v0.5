# The pack on Windows (read this on a Windows PC)

**First: does this folder have `runtime/python/python.exe`?** Then it is a Windows pack that carries every tool (Node,
ffmpeg, whisper, HyperFrames and its Chrome, Python with its packages, Git Bash, zsh) and its own face finder. Install
nothing from this page: `source studio-env.sh` puts the tools first, `runtime/bin/clyp-runtime-check` checks them, and
the "Windows" part of this folder's CLAUDE.md is the guide. The rest of this page is for a pack without `runtime/`.

The pack is built and tested on Mac. It installs and runs on Windows too: Claude Code on Windows runs the pack's
commands in Git Bash, and wherever a step uses a Mac-only tool, Claude uses the Windows alternative below. It has not
been tested end to end on a Windows PC yet, so when a step uses an alternative, say so in one line and check its result
(look at the frames) before moving on.

## Tools (instead of Homebrew and Apple's command line tools)

Install with `winget` (built into Windows 10 and 11). Say in one line what each is for and ask before installing, as
on a Mac. Open a new Git Bash (or restart Claude Code) after installing so the new commands are found.

| Tool | Command |
|---|---|
| Git for Windows (Git Bash: Claude Code needs it anyway) | `winget install --id Git.Git -e` |
| Node.js 22 or newer | `winget install --id OpenJS.NodeJS.LTS -e` |
| ffmpeg + ffprobe | `winget install --id Gyan.FFmpeg -e` |
| Python 3.12 | `winget install --id Python.Python.3.12 -e` |
| Google Chrome (HyperFrames renders with it) | `winget install --id Google.Chrome -e` |
| yt-dlp (only for video links) | `winget install --id yt-dlp.yt-dlp -e` |

No Homebrew and no `xcode-select` on Windows: skip those steps in creator setup. `npx --yes hyperframes@0.8.140 doctor` is the same
check as on a Mac.

## How to run the pack's commands

- **Python:** where a step says `python3`, use `python` (Windows' `python3` is often a Microsoft Store stub that opens
  the Store). Check once with `python --version`.
- **`.sh` scripts** start with `#!/bin/zsh` and Windows has no zsh: run them with `bash <script>`. They are plain enough
  for bash; if one line uses zsh-only syntax, rewrite that line for the run and tell the creator.
- **Paths:** `~` is the user folder (`C:\Users\<name>`). The skills live in `~/.claude/skills` as on a Mac. Give
  Windows paths to the creator, forward-slash paths to the scripts.
- **Opening things:** `open <file>` is `start "" <file>`; Finder is File Explorer.

## Mac-only parts and what to use instead

| On a Mac | On Windows |
|---|---|
| The Mac video encoder (`h264_videotoolbox`, `hevc_videotoolbox`, `-hwaccel videotoolbox`, `-tag:v hvc1`) | The pack's Python scripts switch to `libx264` by themselves. In a command written out in a SKILL.md, use `-c:v libx264 -preset fast` with the same bitrate and drop `-hwaccel videotoolbox` and `-tag:v hvc1` |
| Cut-outs for graphics behind the head (`npx --yes hyperframes@0.8.140 remove-background`) | The same command: it works on Windows |
| Apple Vision helpers (`.swift` files: face boxes, head and gaze tracking, eye and expression scores, face blur, person cut-out stills, screen-camera mattes) | Make a private Python once: `python -m venv ~/.claude/creator-profile/win-venv` then `~/.claude/creator-profile/win-venv/Scripts/python -m pip install mediapipe opencv-python pillow`. Write a short script with MediaPipe (face detection, face mesh, selfie segmentation) that prints exactly what the Swift helper prints (its first comment line says the format), and use it in its place. For face blur, apply the boxes with ffmpeg (`boxblur` or `pixelize` in each box) |
| `sips` (resize or convert a picture) | ffmpeg or Pillow |
| `afconvert` (convert audio) | ffmpeg |
| `mdfind` / `mdls` (Spotlight search, file details) | Search the creator's folders directly (`find`), `ffprobe` for video details |
| `osascript`, `pbcopy` | Skip it, or `clip.exe` for the clipboard |
| On-device transcription (free on Mac) | Works the same through `stt.py`; ElevenLabs is the easier choice on Windows |

## The apps

- **Edit Review** (http://localhost:4190) runs on Node and works on Windows. If `start_review.sh` stops (it uses Mac
  tools like `lsof` to check the port), start the app yourself in the background:
  `node ~/.claude/skills/edit-review/app/server.js`, then open http://localhost:4190/v2/ in the Claude app's browser
  pane as usual.
- **Clyp** (http://localhost:4191) also runs on Node. Its face tracking and blur use Apple Vision: use the
  MediaPipe alternative above, or edit that video from the chat.
