---
name: edit-studio
description: Clyp - the guided, in-app way to use the editing skills. A local app (http://localhost:4192, runs only on this computer) where the creator drops in a video and steers each stage before anything renders - style, rough cut, the look with its hook, B-roll and graphics, faces, preview with timestamped notes, exports, then a carousel and trial reels from the same video. Claude does all the editing with the style skills; the app only records the decisions. Use whenever the creator says "open Clyp", "open the studio", "studio edit", "edit this in the studio", "guided edit", "I want to check each step", "let me choose the style", "show me the rough cut first", or drops videos in the app; to answer the app ("I pressed next", "I sent my notes in the studio"); and when the creator pastes the Studio's "Find the best clips in ..." line. Edits asked for in the chat are reviewed with edit-review instead.
---

# Clyp

The app is the **steering wheel, not the engine**. Claude does every edit with the style skills, exactly as in a chat edit;
the app shows what Claude decided at each stage and records what the creator changes before anything renders. The stages:
**Style** · **Rough cut** · **The look** (two tabs: **Hook**, then captions, filter and sound; one Next for both) ·
**Visuals** (with a **Sound** tab) · **Faces** (long-form only) · **Preview & export** · **More** (carousel, trial reels, save
as a style). Every stage arrives filled in with Claude's choice: pressing Next all the way through gives the same edit as a
chat edit. **Never ask in chat what the app is there to ask**; a style's "show the plan and ask first" is the stages.

## Read only what the press needs

This file is what every press needs. Then read **only** the stage file for the press below, and only the
`references/protocol/` section files it names (`references/protocol.md` is the index). Don't read other stage files, the
whole protocol, or a style's whole skill folder: open the style's own SKILL.md, and its references only where it points.

| Press (handoff `stage` `action`) | Read |
|---|---|
| `videos` `added` / `gate` / `version` / `removed` | `stages/prepare.md` |
| `style` `next`, `cut` `next`, `look` `next` (`hook`?), `hook` `next` / `rewrite` / `tweak` / `images`, `visuals` `next`, `<stage>` `retry`, a `next` with `skipped` | `stages/plan.md`, and when it plans or changes `visuals.json` or chooses any picture: `stages/pictures.md` and `stages/rules.md` |
| `faces` `next`, any `next` with `build: true`, `all` `skip` | `stages/build.md` and `stages/rules.md` (`stages/pictures.md` when the build chooses a picture) |
| `preview` `notes` / `edits` / `approve` | `stages/preview.md` (re-renders: `stages/build.md` §2b) |
| `more` `make` | `stages/more.md` |
| `answer`, `keyframes`, `montage` | `stages/templates.md` |
| A vlog (`vlog.json`), Clone, Audio Note, Above-/Under-Chin Board, or flat log footage, on any press | also `stages/kinds.md` |
| A chat, not a worker run ("open Clyp", waiting for presses, a pasted "Find the best clips in ..." line) | `stages/chat.md` |

Section numbers in those files: §0, §2 waiting: `chat.md` · §1, §1b: `prepare.md` · §1c-§1g: `kinds.md` · §2 press rows:
the file for that press · §2b: `build.md` · §2c: `pictures.md` · §3: `build.md` (the hook, notes and visuals parts in
`plan.md`) · §4: `preview.md` · §5, §6: `more.md` · Rules: `rules.md`.

`S` and `PY` are shorthand; shell variables don't carry over between commands, so start every command with:
```bash
S=~/.claude/skills/edit-studio/scripts; PY="${STUDIO_HOME:-$HOME/edit-studio}/.venv/bin/python3"; [ -x "$PY" ] || PY=python3
```
Use `$PY` for every script (most re-run themselves with the Studio's Python when a package is missing; `pick_start.py` needs it).

## Every press

- **The brief** (`$PY $S/studio_state.py <id> brief`; a worker run gets it in its prompt) holds every choice in words with
  the defaults filled in: `LANGUAGE` (captions, hook and on-screen words in that language; `auto` = the one they speak),
  `SAFE ZONES`, `LAYOUTS`, `ON-SCREEN TEXT`, `PICTURES`, `LONG-FORM`, `BUILD NOW`, `SKIPPED`, `SOUND`, `FACES`,
  `REVIEW NOTES` (ids for `reply`), `DIRECT EDITS` (ids for `edit-done`), and a failed or chat stage's message and fix.
  What the creator set wins over any default.
- **The app never edits; it records.** Never edit `choices.json`, `edits.json` or `notes.json` (answer a direct edit only with
  `studio_state.py <id> edit-done`, a note only with `studio_state.py <id> reply <note-id> --reply "..."`); change
  `state.json` only through `studio_state.py`.
- **One render at a time** (a render uses every core). Everything else can overlap.

**Stage statuses**: `$PY $S/studio_state.py <id> set <stage> <status> [--message M] [--fix F] [--pct P] [--eta SECONDS] [--force]`
(stage `-` changes only the message or the progress). Never write `state.json` yourself.
- `waiting` · `working` you're on it: the app shows `--message`, and `--pct 0-100` / `--eta` seconds draw a progress bar with
  time left (`set preview working --message "Rendering your preview" --pct 40 --eta 90`, then `set - - --pct 70` as it goes;
  cleared when the stage stops working) · `ready` the creator's move · `done`.
- `chat`: you're asking the creator something in the Claude chat (a style's first-time questions, a saved-style name that's
  taken, a note too vague to guess): the app says "Claude has a question for you in the Claude chat". Set the stage on
  again once they answer.
- `failed`: a step broke. `--message` says what happened in plain words, `--fix` one short thing the creator can do; the app
  shows both with "Ask Claude to try again" (the `retry` handoff below).
- A stage becoming ready, preview done, a question or a failure posts a Mac notification unless the creator turned them off in
  Settings (throttled per video; never for the sample). Nothing to do for it.


**Hand the turn back.** Every press sets the app to "Claude" with a message like "Claude is locking the cut…", and only `studio_state.py set` changes that. So finish every press with a `set`: when your row ends on `set <stage> ready`, that does it. When it doesn't (`style` `next`, `cut` `next` with Hook still to pick, `look` `next` with visuals already ready, `visuals` `next` with no build) and the next move is the creator's, run `$PY $S/studio_state.py <id> set - - --message ""`: it clears the message and shows it as their turn. Footage rendering in the background has its own progress and doesn't need the turn.

**Do only the press you were given.** The next stage's work waits for its own press unless the row says otherwise.
