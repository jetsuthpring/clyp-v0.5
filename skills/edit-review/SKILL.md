---
name: edit-review
description: Edit Review - the preview-first review step for EVERY video edit made with the editing skills when the creator works from the chat (the text box) - single videos or whole batches. Never render the full-quality final first. Render a fast 720p preview, put it in the Edit Review app (http://localhost:4190, runs only on this computer), tell the creator to review it and leave timestamped notes, wait for approval, apply the notes, and only then render the final. Batches - review video 1, carry its notes to the rest as rules. Load this whenever an edit made from chat is about to be rendered, and whenever the creator says "apply my review notes", "approve", "approved", "preview", "show me before you render", "review my batch". (Edits made inside Clyp use the Studio's own Preview stage instead.)
---

# Edit Review: the review step for chat edits

There are two ways to edit with this pack:

| | **From the chat** (this skill) | **In Clyp** (`edit-studio`) |
|---|---|---|
| How | Type what you want in Claude Code: "edit these 5 videos with the business reel style" | Drop videos in the Studio app and steer each stage |
| Best for | **Batches**, and trusting the defaults | One video at a time, full control before rendering |
| Review | **Edit Review** app (here) | The Studio's Preview stage |

Every chat edit goes through the review below, **by default and without being asked**: as soon as the preview is rendered,
register it and open Edit Review in Claude's browser pane. A creator's **first edit with any style is always reviewed here**,
whatever their setup says about review (a "straight to the final" answer only counts from their second edit in that style).
A vlog made from the chat opens in **Clyp** instead (vlog-editor), so its clips can be swapped. The preview stays on the creator's computer next to the project; the app runs
locally (port 4190) and keeps reviews in `~/edit-review/projects/<id>/`. Nothing is uploaded.
`R=~/.claude/skills/edit-review/scripts` below.

## The flow

1. **Build the edit exactly as the style skill says, but render a PREVIEW, not the final.**
   - Preview: **720p H.264, ~3 Mbps, AAC 128k** (1280x720 landscape, 720x1280 vertical, 720x900 for 4:5), same frame rate as the edit.
   - Build previews (and every re-render after notes) from a 720p working copy of the source:
     `ffmpeg -i SRC -vf scale=1280:-2 -c:v h264_videotoolbox -b:v 8M -g 30 -c:a pcm_s16le src_720.mov` (use `libx264` if the
     Mac encoder is missing). Only the final is rendered from the full-resolution source.
   - HyperFrames: `npx --yes hyperframes@0.8.140 render --quality draft`, then scale it to 720p with ffmpeg (`--resolution` only takes its
     presets, landscape / portrait / square and their 4k versions, and only supersamples: it never renders below the
     composition's size). Remotion: `--scale 0.5`. ffmpeg composites: scale
     overlays and positions to preview size.
2. **Write `events.json` while you build**: one record per thing you ADD, `{id, type, t0, t1, text}` in seconds: captions,
   headlines, graphics, animations, panels, zooms, images, b-roll, screenshots, logos, sfx, music, and every cut. Keep ids stable
   across re-renders so notes stay attached. The more complete it is, the more useful the review.
3. **Put it up for review:**
   ```
   python3 $R/register_review.py --id <short-id> --title "<title>" --preview <preview.mp4> --events events.json \
       --words words.json [--original original_720.mp4] [--batch <batch-name>]
   ```
   `--words` = the word-timed transcript (turns on the Transcript tab). `--original` = 720p of the untouched footage, so they can
   flip between Edited and Original. It ends by printing the review's address,
   `registered <id>: ... -> http://localhost:4190/v2/?r=<n>#<id>` (`?r=` is this preview's revision: a new number each time,
   so opening it loads the page afresh with the new preview). Re-registering the same id keeps their notes. It starts the
   app if it isn't running (with `start_review.sh --no-open`: no browser opens). To start it by hand:
   `bash $R/start_review.sh --no-open`
   (`start_review.sh [<id>] [--no-open] [--launcher]`; without `--no-open` it opens the default browser, so only use that
   when there is no browser pane). **`--launcher` only when the creator asks** for a Desktop shortcut ("put an Edit Review
   shortcut on my Desktop"): it makes "Edit Review.command" on the Desktop. Nothing makes one unasked.
4. **Stop and hand over, listening.** Start `python3 $R/review_wait.py` with `run_in_background: true` (it uses nothing while it
   waits; the app shows "Claude is listening"). It wakes you the moment they press **Approve & render final** or **Send notes to
   Claude**, with the open notes. Then **show the review inside Claude**, not in Chrome: in the Claude desktop app, open the
   exact address `register_review.py` printed (`http://localhost:4190/v2/?r=<n>#<id>`) in the built-in browser pane (the
   browser tools' `navigate`), after every registration. The page has no pop-up dialogs, so it works fully in the pane.
   Only when there is no pane (e.g. a terminal) give that link or run `start_review.sh <id>` to open the default browser.
   Say what to look at. **Don't render the final.**
   Never poll in a loop. Keep the listener running whenever a preview is waiting on them: start it again after every wake-up.
5. **When it wakes you** (or they come back: "apply my review notes", "approved", or anything about the review):
   `python3 $R/register_review.py --id <id> --status`: it prints the approval status and every open note with its `id`, time,
   `eventId` and text (reading `~/edit-review/projects/<id>/notes.json` is fine too; writing it is not).
   - Open notes / `changes`: apply every open note (map by `eventId`, else whatever is on screen at `t`). Re-render only what changed,
     rebuild the preview, re-register (same id), then answer each handled note with
     `python3 $R/register_review.py --id <id> --reply <note-id> "what you changed, one line"` (the `<note-id>` from
     `--status`; repeat `--reply <note-id> "..."` for several notes in one command). It sets the note's `status` to done
     (`--status open` keeps it open), the `reply` the creator sees and `repliedAt`, and leaves `updatedAt` and the rest of
     the note alone. If it says the notes can't be read right now, run it again in a moment. **Never edit `notes.json`
     yourself**: the app and this command both change it under `notes.json.lock` (same folder), so a note the creator adds
     while you work is never lost, and the app keeps your done mark unless the creator edits that note again afterwards.
     Ask before guessing on a vague note. Then back to step 4.
   - `approved`: render the **final at full quality**, then `register_review.py --id <id> --mark-final /path/final.mp4` and say where it is.
6. **Approval in the chat counts too** ("approved", "looks good, render it").

## Batches (the reason to edit from the chat)

"Edit this folder with the business reel style", "do 02-05 the same way":
- Build and review **video 1 only** first. Register it with `--batch <name>`.
- When they approve it, read `approval.json`. `applyToBatch: true` (they ticked "apply my notes to the rest") → turn every note on
  video 1 into a rule ("captions one size smaller", "hook on screen 3 s", "no music"), apply those rules to the rest, render and
  register their previews with the same `--batch`, then render their finals without waiting. `applyToBatch: false` → review each one.
- Always list the rules you carried across. One render at a time.
- Long batches: start a fresh Claude chat every few videos (or `/clear`), because a long chat uses more of the plan per video.

## Mixing styles from the chat
"The business reel with Depth UI graphics" works here too: the first style is the engine and the others lend parts. Follow
`~/.claude/skills/edit-studio/references/mixing.md` when Clyp is installed (who provides what, the clashes to warn about);
without it: the first style makes the cut, layout and render, a borrowed part replaces only that part, and say so when two
parts clash (two caption styles, two hooks). "With fitted stacked
captions" or "with ear to ear captions" is a caption choice (that skill on top of the engine), not a borrowed style.

## Rules
- Never skip the review because an edit is "small". Final renders only after approval.
- The app never edits anything: Claude does every change. The app only shows the preview and collects notes.
- Never write `notes.json` by hand: answer notes only with `register_review.py --id <id> --reply <note-id> "TEXT" [--status done|open]`.
- Mac only for now.
