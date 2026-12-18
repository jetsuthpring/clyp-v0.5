# Clyp files

Everything lives in `~/edit-studio/` (`$STUDIO_HOME` to move it). One folder per video: `projects/<id>/`.

Paths inside a project's JSON files are relative to the project folder or absolute. Every JSON file is written whole (a temp
file, then a rename), so a reader never sees half a file.

| File | Written by | What |
|---|---|---|
| `project.json` | app / `studio_state.py new` / `/api/sample` / `/version` | `{id, title, source, batch, created, sample?, versionOf?}`. `created` is ISO time in UTC (`…Z`), from the app and from `studio_state.py new` alike (older projects may have a local time without `Z`; the app compares them as times) |
| `state.json` | `studio_state.py set` and the app's presses (below) | `{stages: {style, cut, hook, look, visuals, faces, preview, more: waiting\|working\|ready\|done\|chat\|failed}, turn: you\|claude, message, fix?, progress?, seq, notifiedAt?}` |
| `gate.json` | `studio_prep.py` | a long recording waiting on the creator: `{kind: "long", duration, at}` (`at` = when, ISO time in UTC to the second, e.g. `2026-10-19T14:02:11Z`; below) |
| `media.json`, `thumb.jpg`, `proxy.mp4`, `work/` | `studio_prep.py` | probe `{width, height (upright), rotation, fps "30000/1001", fpsFloat, duration, codec, audio, aspect "9:16"\|"1:1"\|"16:9", hdr}`, thumbnail, 720p playback copy (short GOP; HDR made standard colour with `studio_media.py --sdr-vf`), `work/a48.wav`, `a16.wav`, `a16.flac`, `el.json` transcript (`_engine`, `_language`) |
| `cut.json` | `studio_cut.py` | words, Claude's mistakes, the keeps for every speed × fillers, the measured `levels` (below) |
| `mistakes.json` | Claude | `[{s, e, reason: retake\|mistake\|off-script, note}]` raw seconds to remove |
| `clone.json`, `clone_still.jpg` | Claude, `clone_still.py` | Clone only (SKILL.md §1d): `{switch, accent: left\|right, pairs: [{L: {s, e, text}, R: {s, e, text}}], closing: [{side: L\|R, s, e, text}], note?}` on the recording clock (Rough cut shows "The pairs" and where the right take starts); the still of both takes The look shows |
| `suggest.json` | Claude | style recommendation, hook text, hooks (below) |
| `faces.json`, `faces/p<N>.jpg` | `faces.py track`, `studio_prep.py` | `{people: [{id, label, first, last, boxes, thumb, share, detections}], width, height, duration, sps, video}`; one person or none: prep adds `"auto": true, "message": "Only you on camera"` and sets Faces done; tracking failed: `{error, fix, people: []}` |
| `choices.json` | **the app only** (`gate` too, from `/gate`) | everything the creator decided (below) |
| `visuals.json` | Claude | B-roll / picture / graphic slots with alternatives (below) |
| `preview.json` | Claude (+ `studio_state.py history add`) | `{video, label, note, changes?: [...], versions?: [{id, label, video, timeline?}], history?: [{label, video, at, changes}], build?}` (below) |
| `notes.json` | the app's server, and Claude only through `studio_state.py <id> reply` (both under `notes.json.lock`) | a list of notes, merged by id (below) |
| `edits.json` | the app's server, and Claude only through `studio_state.py <id> edit-done` (both under `edits.json.lock`) | `{"items": [...]}`, the direct edits made on the Preview stage, merged by id (below) |
| `earlier.json` | the app's `/version` | on a new version only: `{from, edits, notes}`, the `done` edits and notes of the version it came from (the brief's `EARLIER CHANGES`) |
| `uploads/` | the app (`POST .../upload`) | the creator's own clips, photos and screenshots for a slot, with `<file>.thumb.jpg` for a clip. An iPhone HEIC photo is kept as a JPEG. `/version` hard-links them into the new project |
| `exports.json` | Claude | `{files: [{label, path}], made: [export ids], note}` (the app's "Show in Finder" works for these; `made` = every export made so far, e.g. `["mp4-1080", "fcpx"]`: the app marks those "Made ✓" and the Export button "again") |
| `more.json` | Claude | `{items: [{kind, label, status, files: [paths], note}]}` |
| `handoff.jsonl` | the app (server) | one line per press; also appended to `$STUDIO_HOME/handoff.jsonl`, the queue `wait_for.py` reads (below) |
| `jobs/prep.json` | `studio_prep.py` | `{status: running\|done\|failed, step, pct (0-99) or null, eta_s or null, error, fix, note, phase: quick\|rest\|all, at (unix)}`. Failed = `error` (what happened) + `fix` (one sentence the creator can act on), and the script exits 1. `note`: e.g. "Used on-device transcription: no ElevenLabs key yet". Long-recording stop: `done`, step "Waiting for your choice" |
| `jobs/media.json`, `<media_dir>/<id>/manifest.json` | `studio_media.py` | job `{status, step, pct, eta_s, at (unix, when pct / eta_s were measured), out, started, note?, error + fix when failed}` (reset at each run; `jobs/.media.lock` = one run per video). Manifest: `cut_master.mp4`, `cam_full.mp4`, `cam_split.mp4`, `cam_fg.webm`, the cut's fingerprint, `crops {cam_full\|cam_split: [x, y, w, h]}` (fractions of the upright recording), `framing {face: [x, y] \| null}`, `made {cfr, sdr}`, `ready` |
| `logs/prep.log` | `faces.py`, prep | face-tool build and tracking errors |
| `work/edl.json`, `edl_seconds.json`, `cut_words.json`, `moves.json`, `verify.json`, `faces_hidden.json`, `export_camera.json` | `studio_cut.py --final`, Claude (`moves.json`), `studio_verify.py`, `export_timeline.py` | the locked cut in source frames and seconds (play order; `dur` = the cut's own length, `source_dur` = the recording's), kept words on the cut clock, moved sections `[{"from": [s, e], "after": t}]`, the verify report (`{gaps: [{s, e, text}], edit: [{w, t, src}], repeats: [{phrase, words, first, second}], listen: [{t, why}]}`, times in recording seconds except `edit` `t`; `listen` only from an on-device transcript: places Claude listens to before the cut is ready), the stamps of the export's faces-hidden recording and of its copied camera layers (reused while nothing changed) |
| `review/` | the build, `studio_timeline.py`, `studio_state.py history add` | `events.json`, `timeline.json`, `original_720.mp4`, per-version `events_<id>.json` / `timeline_<id>.json`, kept previews `preview_vN.mp4` (below) |
| `visuals/` | Claude, `faces.py still` | slot previews; `<slot>_still.jpg` + `<slot>_fg.png` for graphics behind the creator |
