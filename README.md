# Clyp v0.5

**Made by Jet · [AI for Burma](https://t.me/learnwithjet)**

👉 **Join the Telegram channel: [t.me/learnwithjet](https://t.me/learnwithjet)** for updates, new templates and help.

Clyp is a video editor you drive by talking to Claude. v0.5 is a small test pack: one editing template, **UI Talking
Head** (short vertical talking-head reels with clean captions that stay off your face), plus Clyp's web app for your
videos, templates, gallery and settings. Transcription runs locally on your computer.

> **⚠️ Not open source. No cloning, forking, copying, re-uploading or reselling.** Clyp is owned by Jet (AI for Burma).
> You may download it from the official [Releases](../../releases/latest) page and use it yourself; nothing else is
> allowed without written permission. See [LICENSE](LICENSE).

## Install

Download the zip for your computer from **[Releases](../../releases/latest)**. It carries everything Clyp needs
(Node, ffmpeg, whisper, a headless Chrome, Python). The only thing installed from the internet is Claude Code.

| Computer | Download | Then |
|---|---|---|
| Mac with Apple Silicon (M1 or newer), macOS 13+ | `Clyp-v0.5-Mac.zip` | Unzip, open Terminal in the folder, run `bash install.sh` |
| Windows 10 (1809+) or 11, 64-bit | `Clyp-v0.5-Windows.zip` | Unzip, double-click `Install Clyp.cmd` |

After installing, open the Claude app's **Code** tab, start a session in the **Clyp** folder, and say
**Run creator setup**, then **Open Clyp**.

The Windows version is new and hasn't been tested on many PCs yet. If a step fails, the installer prints a `FAILED`
line saying which one.

## What's in this repo

The pack's own files: the web app (`aura-ui/`), the editing skills (`skills/`), the picture library (`library/`) and the
setup scripts. The bundled programs (`runtime/`) and the picture-search models are only in the release zips, because
they are too big for git. `windows/` holds the Windows installer files.

## Follow AI for Burma

- **Telegram:** [t.me/learnwithjet](https://t.me/learnwithjet)

© 2026 Jet, AI for Burma. All rights reserved. Proprietary: see [LICENSE](LICENSE).
