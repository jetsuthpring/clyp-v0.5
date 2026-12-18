# Install Clyp

**Use Claude Code, not a normal chat.** Claude Code is the **Code** tab in the Claude desktop app (or the `claude`
command in Terminal). A normal chat can't install anything on your Mac.

## What you need

- A Mac with Apple Silicon (M1 or newer) and about 10 GB free
- A paid Claude plan (Pro or Max) and the Claude desktop app, signed in
- These tools. The installer adds any that are missing with Homebrew (https://brew.sh):
  - **ffmpeg** (cuts and joins the video)
  - **Node.js 22 or newer** (runs the Clyp app)
  - **Python 3.12 or newer** (runs the picture search)

## Install (about 5 minutes)

1. Open the Claude desktop app and click the **Code** tab.
2. Start a new session and choose your **Downloads** folder.
3. Drag `Clyp-1.0.0.zip` into the chat and say: **Install Clyp**

Claude unzips it and runs the installer. Click **Allow** when it asks to run a command.

**Prefer Terminal?** Double-click the zip, then paste this and press Return:

```bash
bash ~/Downloads/clyp-1.0.0/install.sh
```

The installer puts Clyp in a folder called **Clyp** in your home folder.

## Set it up and open it

1. In the Code tab, start a **new session** and choose the **Clyp** folder in your home folder.
2. Say: **Run creator setup** (about 10 minutes: your name, brand, colours and transcript key).
3. Say: **Open Clyp**. Clyp opens at http://localhost:4192. Drop in a video to make your first edit.

Which AI does your edits: **Settings → AI and model**. Pick the Claude model (Opus, Sonnet or Haiku) and how hard it thinks. Better models use more of your plan.

Keep that Claude Code session open while you edit: Claude does the editing, and Clyp shows each step.

## If something goes wrong

- **"Can't install skills" in a chat:** you're in a normal chat. Switch to the **Code** tab and start again.
- **A tool is missing:** say "Check my Clyp setup" in the Code tab, in the Clyp folder.
