# Clyp: Special kinds: vlogs, Clone, Audio Note, the boards, flat log footage

Read after `SKILL.md`, only for the presses it names. Read on any press for these kinds, with that press's stage file.

### 1c. Vlogs (a project with `vlog.json`)

A vlog starts from a **folder of clips** in the chat (`vlog-editor`), so it never goes through step 1. The chat builds the
vlog and then, **by default** (the vlog skill's "Preview first, in Clyp"), opens it here on Visuals so the creator can
swap clips, and starts `wait_for.py` for the presses. It puts it here with `python3 ~/.claude/skills/vlog-editor/scripts/studio_vlog.py make <work> <id> --preview "<preview.mp4>"`:
one B-roll slot per clip (the clip in the cut + two alternatives), the Preview, every other stage done. `vlog.json` `{work}`
names the vlog's work dir. Its presses:
- `visuals` `next` (or a build press): `studio_vlog.py apply <work> <id>` (swaps the picked clips into `<work>/edit.json`),
  then in `vlog-editor`'s scripts `assemble.py <work>`, `studio_vlog.py faces <work> <id>` (hides the people chosen on
  Faces; track them once with `faces.py track <id>` after `make`, then `studio_vlog.py split-faces <work> <id>` (the tracker merges look-alike small or dark faces across clips into one person), label who is who, `set faces ready`), `compose.py <work> <hf project> --font ...` (the fonts in
  `vlog-editor`'s Your setup), `render.sh <hf project> <work> <out> "<name> vN" preview`, then `studio_state.py <id> history add` for the old version
  (first: `make` replaces the preview) and `studio_vlog.py make <work> <id> --preview <new preview>` (it runs `add_sfx.py` when there are any, and `studio_finish.py`: the timeline, QA and `preview.json`). Direct edits: that skill's In Clyp section. After a swap, track faces again
  (`faces.py track`, `split-faces`) before hiding any: a tracked box belongs to the clip it was found on. A VISUAL NOTE is a request for a
  different clip or moment: put it in that slot's shot in `edit.json` before assembling. No rough cut or look to do.

### 1d. Clone (a style with catalog `clone: true`)

One locked-off **vertical** recording: the creator stands on the left for all the left character's lines, walks over (usually
in another top) and says all the right character's lines. The Studio treats it as one video (the gallery greys it for a
horizontal one). A single-take clip can't become this format: if the recording isn't two takes from one tripod position, say
so in `suggest.json` `detected` and recommend another style. Follow the clone-versus-reel skill (filled from the profile first,
§1b) for the look, the seam, the colour match and the composite; the Studio decides the rest:
- **Prep** (step 1, after the transcript): find the switch (the walk-over) from frames and words. The walk-over and any chat
  between the takes go in `mistakes.json` (`off-script`), retakes as usual (the last complete take of each line), then verify as
  usual. Then write **`clone.json`**: `{switch: <s>, accent: "left"|"right", pairs: [{L: {s, e, text}, R: {s, e, text}}],
  closing: [{side: "L"|"R", s, e, text}], note?}` on the recording clock, each line from its first kept word to its last, pairs
  in play order (the first left line with the right line that answers it, and so on; the lines in a pair mirror each other, the
  two never talk to each other). `note` is one plain line the Rough cut shows under "The pairs" (e.g. "Your last right line had
  no left line, so it closes the reel"). Put the titles in **`suggest.json` `clone`**: `{left: {title: "Line one\nLine two",
  bracket: "no plan"}, right: {...}, accent: "right", cx: [left x, right x], titleY, capY}` (titles from their own words;
  `cx`/`titleY`/`capY` = fractions of the 9:16 frame after the centring zoom, for The look's preview). Measure the seam and
  the gain (the skill's measure step), then make The look's still of both of them:
  `$PY $S/clone_still.py <id> --left <t> --right <t> --seam <f> [--gain <g>] [--zoom S,X,Y]`. Faces finishes by itself (one
  person at a time); if the tracker lists a poster or a photo on the wall (a person on screen under 2% of the time), `set faces done --force`. Leave `hooks` empty; two recorded closings = two versions (`preview.json` `versions`), never trial reels.
- **`cut` `next`**: `studio_cut.py --final` as usual, then the brief's PAIRS NOTE first (re-pair and rewrite `clone.json`), then
  the skill's `turns.json` from `clone.json` and the kept words (each line: its first kept word's start - 0.05 s, its last kept
  word's end + 0.1 s, recording clock; a line with no kept words is dropped, and its pair partner too unless it stands alone).
  **Don't run `studio_media.py`**: the composite is the footage. Start the skill's composite at preview height in the
  background instead, and plan `visuals.json`: one slot per turn graphic (`layout: "full"`, `t0`/`t1` on the composite's
  clock from `base.mp4.turns.json`), two or more alternatives each, as the skill describes them.
- **`look` `next`**: the brief's CLONE VERSUS lines (titles, bracket lines, the better side) and the caption type (font,
  size, words per caption) go into the skill's `config.json`. There is no hook, no zoom choice and no layout switch.
- **Build**: the skill's graphics layer and preview render, then `add_music.py` if the brief has music (§3 Sound), then
  `$PY $S/studio_finish.py <id> --video <the preview> --events <the skill's events, one record with "layout": "full" covering the reel> --original <the composite with nothing on it>` (§2b). A review note re-renders the layer, and the composite only when it changes
  a turn. The final = the composite at 1920 with the layer. Exports: MP4 only (catalog `exports`; the app offers nothing else).

### 1e. Audio Note (a style with catalog `voiceNote: true`)

One recording: the creator plays a voice note out loud, listens, reacts, then answers to camera. The Studio runs prep and the
Rough cut as usual; the voice-note-reaction skill does everything after it (filled from the profile first, §1b). Follow its
`## In Clyp` section. In short:
- **Prep** (step 1): read where the note plays (the camera transcript holds its words through the speaker). `mistakes.json`
  never cuts inside a play unless it is a replay they didn't mean. If the note's words are too muddy to follow, set
  `cut chat --message "The voice note isn't clear on your recording: send me the voice note file in the Claude chat"`
  and wait for the file (WhatsApp "Share", a voice memo, any format) before going on. Recommend it in `suggest.json` only
  when the recording really is a voice note played on camera. Leave `hooks` empty (no text hook by default).
- **`cut` `next`**: `studio_cut.py --final` as usual, then the skill's work dir `<proj>/work/voice-note/`: its transcript from the
  Studio's, `flubs.json` = the stretches the Studio's cut removed (the gaps between `work/edl_seconds.json` keeps, recording
  seconds; ignore `moves.json`: a voice-note reel plays in recording order), then its steps 3-5 (file or room route, cut,
  both voices on the cut; run its cut with `03_cut.py --studio`, which puts back any pause the Studio removed inside a play, and re-transcribe for the room route: the Studio's `work/el.json` has no speaker labels). Don't run `studio_media.py`: the skill frames and renders its own cut. Plan `visuals.json`: one slot
  `bubble` ("The voice-note bubble", `layout: "full"`, the whole reel) with one option per bubble look the skill makes
  (WhatsApp, iMessage, glass), each a still from its layer at a moment mid-play, `pick` = their setup's look. `set visuals ready`.
- **`look` `next`**: the caption type (font, size, colour, words per caption, position) goes into the skill's `06`/`08` options
  (`--size`, `--cap-top` from `look.pos.full`, `--case`). No zooms, music or sound effects unless the brief turns them on; a
  hook only when they typed one. A LOOK NOTE with a sender name, avatar, time or "disguise the voice" is the skill's own option.
- **Build**: the skill's steps 6-8 with the bubble they picked, then `$PY $S/studio_finish.py <id> --video <the preview> --events <its 10_events.py output> --original <the skill's cut>` (§2b). A review note re-runs from the step
  it touches (the skill's step 9 list). Final = the skill's `09_render.py ... final`. Exports: MP4 only (catalog `exports`).

### 1f. Above-Head Board (a style with catalog `overhead: true`)

One talking-head clip that names a lot of real things; the exact thing they name appears above their head, one picture per
phrase. The Studio runs prep and the Rough cut as usual; the overhead-explainer skill does the rest. Follow its
`## In Clyp` section. In short:
- **`cut` `next`**: `studio_cut.py --final` as usual, then the skill's work dir `<proj>/work/overhead/`: `flubs.json` = the
  stretches the Studio's cut removed (the gaps between `work/edl_seconds.json` keeps, recording seconds; ignore `moves.json`),
  then its steps 3-7 (its cut, 9:16 frame, the cut's transcript, the head measure, the phrase map, the media hunt). Don't
  run `studio_media.py`: the skill frames and pushes in its own cut. **Visuals = the media plan**: one slot per picture
  change (`layout: "full"`, `t0`/`t1` on the cut clock, the words it sits on as the slot's label), each with the picture
  found plus at least two real alternatives (still = the picture over a real frame: `oe_render.py ... stills` tiles, or
  the picture alone), `pick` = the one in `plan.json`. `set visuals ready`. Slots are many (about one every 1.3 s): that's the style.
- **`look` `next`**: the caption type (font, size, colour, words per caption up to 3) goes into `plan.json` (`font`,
  `layout.cap_size`); captions stay on top of the head (the hair, a hat or the forehead), so a dragged caption position is only
  honoured if it stays off the eyes. No hook unless they typed one; no filter on the pictures. Music only when the brief turns it on.
- **Build**: the picks (and VISUAL NOTE pictures) into `plan.json` `media`, then the skill's steps 8-10: stills (look at the
  sheet), the preview, then `$PY $S/studio_finish.py <id> --video <the preview> --events <its events.json> --original <the skill's 9:16 cut>` (§2b). A note swaps a `file`, moves `t0`/`t1` or changes `zooms`, then
  re-renders. Final = `oe_render.py ... final`. Exports: MP4 only (catalog `exports`).
- **Under-Chin Board** (`below-head-explainer`, also `overhead: true`) runs the same way in the same work dir, from its
  own skill's `## In Clyp` section, scripts and renderer: its layout, framing and picture order come from that skill (the
  picture below the head, captions under the lowest chin, no zoom). An option's `fy` (where to crop) goes into `plan.json`
  `media` with the pick.

### 1g. Flat log footage (DJI D-Log M, D-Log, Sony S-Log3): graded on the Sort tab, before any edit

Raw log clips are colour graded early, on Clyp's **Sort footage** page,
never from the Edit tab (the owner 2026-11-20: "put this color grading buttom at the sort out tab, not in edit tab"). The
**Colour grade log clips** button runs `$PY $S/log_grade.py folder <sorted folder> [--also <its library copy>]` in the
background. It checks every video and grades only flat log clips that aren't graded yet. Each clip gets the camera's
colour conversion (CST) and then the owner's approved look from the `color-grade` skill, shot by shot: the original colour,
balanced from each shot's own light, a gentle film layer, and no added saturation. The graded clip takes the log clip's
name and place. The log clip is moved to `Log originals/` and a before|after check goes to `Log originals/_checks/`.
Progress and check marks are kept in `.colour-grade.json` in that folder, and `.colour-grade.stop` stops the run after the
current clip. For one file: `log_grade.py detect <video>` and `log_grade.py preview <video> <out.jpg>`.
The CST is DJI's own LUT for the camera that shot the clip (its encoder tag, e.g. `DJI OsmoPocket4`): DJI's
standard (never "vivid") Rec.709 `.cube` files, one per camera, live in `library/luts/camera/` (from dji.com/downloads).
A DJI camera with no LUT of its own gets DJI's generic `DLog-M to Rec709.cube`; with none at all, the D-Log curve on
Rec.709 primaries. Flat 8-bit files and files re-saved by another app aren't treated as log (exports, flat profiles).
One video can also be graded from **The look › Filter**: the last tile, **Colour grade** (the owner 2026-11-27: "put the
color grading skill icon here so if they want to color grade they will click here"). It runs `log_grade.py grade <project>`
through `aura-ui/grade-api.js` (`/aurai/grade/<id>`, front end `aura-ui/clyp-grade.js`): log footage gets the same CST and
look, the graded file becomes the project's source (the original stays in `project.json` `sourceBefore`), the playback copy
and thumbnail are made again so the preview shows the grade, and `studio_media.py` remakes the camera layers if they were
made already. Footage that isn't log is left alone (`grade.json` status `not-needed`, "No grade needed" on the tile).
Undo on the tile runs `log_grade.py undo <project>`.
