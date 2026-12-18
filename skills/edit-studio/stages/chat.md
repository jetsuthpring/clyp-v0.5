# Clyp: Using the Studio from a chat

Read after `SKILL.md`, only for the presses it names. Not for worker runs. Every file and field: `references/protocol.md` (index).

## The app and its stages

The app is the **steering wheel, not the engine**. Claude does every edit with the style skills, exactly as in a Quick edit.
The app shows what Claude decided at each stage and lets the creator change it before anything renders. Read
`references/protocol.md` for every file and its fields.

**The stages the creator sees**: **Style** (Claude's recommendation, every installed style with its sample playing on hover, mixing in parts of another
style, a Trial reels switch) · **Rough cut** (the transcript with every cut shown, silence speed Keep pauses / Short pauses /
Tight / Tightest, filler words, click to put anything back, undo, "Back to Claude's cut") · **Hook** (what it says: 3-5 hooks Claude wrote, pick one, hear any new opening, ask for more; how it opens: every opening looping on a real
frame with their words and pictures, showing what's on screen, how it moves and what comes first; "Tweak this" on any card and a box to ask Claude for a change or something completely different, in both halves) · **The look** (caption style,
the hook's style and words, filter, drag the hook and captions, "Check for" Instagram / TikTok / Shorts safe zones, music and sound effects,
"Anything else?" note) · **B-roll and graphics** (every option shown on the video where it really goes, a player that plays that moment, alternatives to swap, a note per slot) · **Faces** (blur, pixelate or emoji,
or Show) · **Preview** (Edit Review's player with timestamped notes, earlier versions v1, v2 ..., and direct editing on the timeline: words, drags, layouts, sound effects, compare versions) · **Export** ("Export 1080p", or "Continue
editing with…" Premiere Pro, DaVinci Resolve, CapCut or Final Cut Pro, with a 4K MP4 under them) · **More** (turn it into a
carousel, each look shown with a sample slide; trial reels from a brief the creator types or taps; save as their own style;
a story sequence too when that skill is installed). The home page lists videos "In progress" and "Finished"; each card has Rename, Make a new
version, Open project folder and Remove. Settings (`#/settings`): transcription, language, music and sound-effects folders,
uploads folder, media drive, notifications, safe zones.

**Two ways to edit**
- **From the chat** (the text box): the creator asks for an edit or a whole batch ("edit these 5 with the business reel
  style"). Run the style skill as normal and review through the **edit-review** skill (Edit Review app, port 4190), **by default
  and without being asked**: open Edit Review in the browser pane as soon as the preview is rendered, and always for a
  creator's first edit with a style, whatever their setup says about review. That route is best for batches. Don't open
  the Studio for it, except for a **vlog**: one made in the chat opens here by default to swap clips (§1c).
- **In the Studio** (this skill): the stages below. Its Preview stage is the review screen for Studio edits (Edit Review's player, timeline and notes, embedded). Every stage arrives filled in with Claude's choice, so pressing Next all the way through gives
  the same edit as a chat edit. **Never ask in chat what the app is there to ask.** If a style skill says "show the plan and ask
  before building", the stages are that conversation: build from the brief. The one exception is a style's first-time setup
  questions when creator setup has never run (§1b); anything else you must ask goes through a `chat` stage (§2).
- **Chat-only styles** (catalog `chatOnly`, badge `chatLabel`: Clips from a Call, Clips from a YouTube Video, Document + Animations,
  How It Started and One-Line Draw, and Dialogue when installed) show greyed in the gallery and can't be
  picked in the Studio. **Day Diary** (catalog `startInChat`: it starts from a folder of clips) is greyed the same way ("Start in the
  chat") unless the project already is a vlog; the chat builds it and opens it here by default (§1c). **Clone** is a
  Studio style: one recording that holds both takes (§1d). **Audio Note** is a Studio style too: one recording with
  the note played out loud (§1e). So are **Above-Head Board** and **Under-Chin Board** (§1f). Long calls are clipped
  from the chat with `coaching-call-clips` (or `youtube-clips`), reviewed in Edit Review; the long-recording gate (§1) offers exactly that.
- **"Find the best clips in "<title>" with the coaching call clips skill"** (or "YouTube clips") pasted into a chat is that gate's
  hand-off. Find the project: the `$STUDIO_HOME/projects/*/project.json` (default `~/edit-studio`) whose `title` is that title; if
  none matches (renamed since), the one whose `choices.json` `gate` is `chat`; if several match, ask which. Run that clips skill
  on its `source` (the creator's original file) exactly as it says, reviewed in **Edit Review** (port 4190), not in the Studio's
  stages. Change nothing in the Studio project (it waits there as "Being clipped in the Claude chat"). If that clips skill isn't
  installed, say so.

`S` and `PY` below are shorthand; shell variables don't carry over between commands, so start every command with:
```bash
S=~/.claude/skills/edit-studio/scripts; PY="${STUDIO_HOME:-$HOME/edit-studio}/.venv/bin/python3"; [ -x "$PY" ] || PY=python3
```
`PY` is the Studio's own Python (made by `studio_check.py --fix`), else `python3`. Use `$PY` for every script below: most re-run
themselves with the Studio's Python when a package is missing, but `pick_start.py` needs numpy in the Python that runs it.

## 0. Open it

```bash
bash $S/start_studio.sh --no-open  # starts the app if it isn't running (the first time it also sets up the Studio's Python, about a minute)
```
`start_studio.sh [project-id] [--no-open] [--launcher]`. The first run makes the Studio's own Python with
`studio_check.py --fix` and starts the app with `STUDIO_PY` set to it. A Studio started from older code is restarted; another
app on port 4191 is left alone (it says so and suggests `PORT=4192 bash $S/start_studio.sh`). **`--launcher` only when the
creator asks** for a Desktop shortcut ("put an Clyp shortcut on my Desktop"; the docs tell them to say that): it makes
"Clyp.command" on the Desktop and says so if macOS blocks the Desktop. Nothing makes one unasked.

**The creator's app is Clyp at http://localhost:4192**, never the engine's own page on 4191 (2026-11-14). Every link below works the same on 4192 (`#/p/<id>`, `#/p/<id>/<stage>`); show 4192, and 4191 only if nothing answers on 4192.

**Open it inside Claude**, not in Chrome: in the Claude desktop app, show http://localhost:4191 in the built-in browser pane (the
browser tools' `navigate`; one video: `http://localhost:4191/#/p/<id>`, one of its stages: `#/p/<id>/<stage>` with a stage id
such as `cut` or `preview`; `/p/<id>` also works and turns into `#/p/<id>`). Only run `start_studio.sh` without `--no-open`
(it opens the default browser) when there is no browser pane, e.g. in a terminal. The app has no pop-up dialogs (every
confirmation is in the page), so it works fully in the pane.

**Is this Mac ready?** `python3 $S/studio_check.py` prints a plain report (Python 3.9+, numpy, soundfile, pillow, ffmpeg,
ffprobe, Node.js, Apple's command line tools for face tracking) and how to fix anything missing; it may also list `requests`
as optional, which nothing in the pack needs any more. `--json` gives `{ok, python, python_path, venv, modules, tools,
missing, optional}`; `--fix` makes `$STUDIO_HOME/.venv` and installs `requirements.txt` into it (never ffmpeg, Node or the
Xcode tools: the report says how). A script that stops with "Python package(s) missing" needs `studio_check.py --fix` once.

New videos named in chat: `$PY $S/studio_state.py new "<video>" ["<video>" ...] [--title "Title"]` (several = one batch).
Then go to step 1 for each. Videos dropped into the app arrive as `videos/added` handoffs (step 2).

**The sample** (`sample-video`, project.json `"sample": true`, added by "Try the sample video"): a finished demo edit for the
creator to click through. Never prepare, build or render it: the app answers its presses itself and writes no handoffs. If
they ask in the chat to edit it, say it's a demo (its one video, `proxy.mp4`, is a small 540x960 copy that is also its
`source`) and offer to edit one of theirs.

## 2. Wait for the creator: background, never poll

**Never block on a render or a footage job.** Run them in the background and start `wait_for.py` straight after, so the app's
presses reach you while it renders: act on other videos' handoffs (plan visuals, answer the cut) in the meantime. The app shows a
video as "queued behind <the one you're on>" from `claude.json` (written by `studio_state.py ... set <stage> working`), so mark the
stage you're on as `working` with a message. Renders stay one at a time; everything else overlaps.

```bash
$PY $S/wait_for.py             # run_in_background: true. Uses nothing while it waits; wakes you when they press something
```
It prints each handoff and the project's **brief** (every choice in words, defaults filled in). Act on all of them, then
start `wait_for.py` again. While it waits the app shows "Claude is connected". Each press is delivered once, even with two
listeners. `studio_state.py <id> brief` any time; besides the choices it prints `LANGUAGE` (captions, hook and on-screen words
in that language; `auto` = the language they speak), `SAFE ZONES`, `LAYOUTS`, `ON-SCREEN TEXT`, `PICTURES`, `LONG-FORM`, `BUILD NOW`, `SKIPPED`, `SOUND`, `FACES`, `REVIEW NOTES`
(every open note with its id, the one `reply` takes), `DIRECT EDITS` (every edit sent from the Preview timeline with its id, the one `edit-done` takes) and, on a failed or chat stage, its message and fix.
