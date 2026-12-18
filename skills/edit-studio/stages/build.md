# Clyp: Building the preview (and how every choice becomes the edit)

Read after `SKILL.md`, only for the presses it names. Fields: `references/protocol/` finishing-a-render.md, look-notes.md, own-controls.md, preview-history.md, brand-kits.md, visuals.md. Sound: `references/mixing.md`; effects: `references/effects.md`; hook openings: `references/hooks.md`.

| Handoff | What to do |
|---|---|
| `faces` `next`, any `next` with `build: true`, or `all` `skip` | **Build** (§2b). The app sends `build: true` ("Build my preview", brief `BUILD NOW`) on Next from any stage when every stage after it is already done (Faces done by itself, Visuals done with no slots); the server then sets preview `working`, whichever stage it came from: treat it exactly like `faces` `next`. A brief `HOOK OPENING` line that isn't in `work/moves.json` yet (they changed their pick and moved on without Next) gets the `hook` `next` steps first. **First make sure the cut is locked**: on `all` `skip` (it can be pressed on Style or Rough cut, before any `cut` `next`), when `cut` is in `skipped`, or whenever `work/edl.json` is missing, do the `cut` `next` steps first (`studio_cut.py --final`, `studio_media.py` in the background, plan `visuals.json` if there is none), then build; re-running them on an unchanged cut is cheap (`studio_media.py` skips what it already made for that cut). A preview already there (they went back, changed something and pressed "Build a new preview") is kept first with `$PY $S/studio_state.py <id> history add`. Run the style skill's build + render with every choice from the brief, hide faces (§3), render the 720p preview. The build writes its events list (captions, hook, sound effects, music, punch-ins: see `studio_timeline.py`; put `"layout": "full" \| "split" \| "anim"` on one record per layout stretch, e.g. its `panel` or `animation` record, `t0` / `t1` in seconds on the cut clock, because the editable exports frame the camera from them first). A style with no music step of its own: `add_music.py` next (§3 Sound). **Then always finish with `$PY $S/studio_finish.py <id> --video <the preview> --events <its events> --build <the build> [--music "<song>"]`**: it levels the voice, makes `review/original_720.mp4`, writes `preview.json`, runs `studio_timeline.py` and `studio_qa.py`, and stops with `review/look.jpg`: read it, then `set preview ready` (§2b). Never write those by hand. Trial reels: `make_trial.py` (§3). **`all` `skip` is the "Build my preview" button beside Next** (on every stage from Style on, until a build is on its way; the owner 2026-11-21: "either i go step by step or just click directly build my preview cuz sometime i want speed"). The server marks every stage that isn't done `done` (preview `working`) and sends no `skipped` list. Keep every choice already in `choices.json` and the brief, finished or not (the style picked, or Claude's recommendation, which the app writes into `choices.style`; cut edits; a hook or opening they picked; look and sound settings; notes), and use your own choice only where the creator chose nothing: the best hook option (write them first if there are none), the planned visuals as they are, faces hidden as planned. Then go straight through to the build in one run: never stop at an in-between stage, set it `ready` or ask, except for a real `chat` question you can't answer yourself. |

### 2b. Build fast

- **Footage is already rendering** (started at `cut next`; on a build with no locked cut, start it now, see the Build row
  above): read `<media dir>/manifest.json` (`jobs/media.json` shows progress; wait for `ready`). Use its `cam_full.mp4`,
  `cam_split.mp4`, `cam_fg.webm`, `cut_master.mp4` (the voice: the camera layers are silent).
- **Start caption overlays early**: at `look next`, write the caption plan and render any separate caption layer (e.g. the
  fitted-stacked-captions overlay) in the background.
- **Saved styles carry a build** (`~/.claude/skills/my-style-*/build/`, see its README): start from it, change only what is
  about this video (blocks on this cut's cut points, details timed to its words, hook). Never write a build from scratch when one exists.
- **Before the full render**: `$PY $S/motion_check.py <build> <from-to:frames> ...` on every moment that moves (rings,
  counters, swaps, fly-ins) and read the sheet. A full render to find an animation bug costs minutes; this costs seconds.
- **Review notes and direct edits re-render only what changed**: `$PY $S/render_segment.py <build> <from> <to> --base <last render> --out <new>
  [--quality Q]` (give ~0.3 s either side; the same --quality as the full render, `--fps` defaults to the base's). The result has exactly the base's frames and the base's sound track copied across, so use a base with the voice only and run `mix.py` or `add_music.py` on it as on a full render. Then the finishing step
  again. Scenes that began before `<from>` keep their own clock; if it stops with "Render in full", do that. Full render only
  when a note changes timing or the cut, or touches most of the video.
- One render at a time; write renders to the creator's media drive when the internal disk is low.
- **Every preview ends with `studio_finish.py`**: `$PY $S/studio_finish.py <id> --video <render> [--events <f>] [--original <f>] [--build <dir>] [--music <song>] [--change "..."] [--label "..."] [--note "..."]`. In order: brings the render into `review/`, `level_voice.py` (two-pass loudnorm to -16 LUFS, picture copied; skipped for catalog `voice: "raw"` and `sound.voiceRaw`), `review/original_720.mp4` from the manifest's camera and voice (pass `--original` when the style makes its own cut), `preview.json`, `studio_timeline.py`, `studio_qa.py`, then `review/look.jpg` (12 to 36 frames through the video) and it stops: the creator can't see it yet. **Read the sheet** (faces clear, captions and graphics where they belong, nothing blank or broken), fix anything wrong and finish again, then `$PY $S/studio_state.py <id> set preview ready`. `--no-ready` skips the sheet (a note round: look at the stretch you changed); `--ready` marks it ready with no look, for a test with nobody to look. About 3 s on a reel.
- **QA** (`review/qa.json`, shown on Preview): silent or quiet sound, clipped peaks, black or frozen stretches, length against the cut, picture size. **A fail stops `studio_finish.py`**: exit 3, the fails printed, no sheet. Fix it and run it again. A frozen or black fail on something you have looked at and meant (a long held card): `--accept-qa`. Warns don't stop it; read them.

Mark a stage `working` (with `--message "what you're doing"`, and `--pct` / `--eta` when you can tell) when you start
something long, so the app shows it, and start `$PY $S/studio_state.py keepalive 90` in the background for the length of the
build: without it the app's light drops to "Claude isn't connected" after 15 minutes of rendering. It stops by itself once
`wait_for.py` is listening again.

## 3. Turning the choices into the edit

- **Style** → the skill in the catalog (`catalog.json` → `id`, or a differently named skill on this computer listed for that
  style in `~/edit-studio/aliases.json`, e.g. `{"business-short-form-reels": ["my-own-skill-name"]}`). This computer's own
  skill wins over a pack copy installed beside it: the brief's STYLE line says `-> run the skill <name>` whenever it isn't the id.
  Follow that skill for everything the Studio doesn't decide.
- **Language** (brief `LANGUAGE`): captions, the hook and any words on screen are in the language they speak (`auto` = the
  recording's). The transcript already used it.
- **Brand kit** (`choices.brandKit`, the brief's `BRAND KIT` lines; `references/protocol.md`, Brand kits). The picker on Style
  chooses the brand a video is made in. `default` (or nothing chosen) is their main brand: every skill already holds it, so
  there is nothing to do. Any other kit is for **this video only**, usually a client:
  - **Never** `--set` a kit's values, never run `apply_all.py` for one, never edit `~/.claude/skills` or `profile.json`: that
    would rebrand every other video they make.
  - Before the first build, run the `build from a private copy` line the brief prints. It makes a filled copy of the style skill,
    each MIX skill and every skill those run on, by itself (Minimal and Soft Teacher bring `educational-youtube-editor`; Colour Flip brings `seven-phase-reel`), in `<project>/work/brand-kit/<skill>` and prints `{skills, env}`. For this video, use those copies
    instead of `~/.claude/skills/<skill>` for every script and engine (`K=<project>/work/brand-kit/<skill>`, and `ED=<project>/work/brand-kit/educational-youtube-editor/scripts` where a skill says `ED=`), and run them with
    `CREATOR_PROFILE_DIR=<project>/work/brand-kit/.profile` set. Then everything filled from the profile is the kit's: colours and
    the shades worked out from them, fonts, names, handle, sound folders. Run it again if the kit changed before a new build;
    a finished edit is never rebuilt for a kit change.
  - Every value is also printed in the brief. Use those wherever the Studio's own steps set brand values by hand (`references/
    effects.md` captions, `--bg-color`, hook colours), and for a skill with no fill: a caption template's plan keys,
    say. A few scripts read `~/.claude/creator-profile` directly; check a frame of the first build shows the kit's accent and font.
  - **Fonts**: the kit's fonts go in every font slot it sets (`fonts:` in the brief). A template's signature font (TikTok Sans on Feed Native, a title font on One-Line Draw or Stack Words) is that template's own answer: it stays while the kit leaves that font alone (the kit's font is the main brand's, or the kit sets none), and the kit's font replaces it the moment the kit really differs. `for-video` does this by itself; do the same by hand wherever you set a font from the brief.
  - **Sound folders** (`scripts/kit_sound.py`, the one rule the brief, `add_music.py` and `add_sfx.py` share): a kit's own music and sound-effects folders win over Settings and creator setup. **A kit with none has none**: the main folders hold the creator's own music, often licensed to them alone, so a client's video never takes from them unasked. The brief says so, there is no automatic music and no effects, and you say so in `preview.json`. A song the creator picked on The look is their choice and plays whatever the kit says. To give a kit sound, set its folders in Settings > Brand kits. The main brand and `default` keep Settings, then setup.
  - Its `how this brand sounds` guides any words Claude writes.
  - A line saying the kit was deleted: use their main brand and say so in `preview.json`.
  - **Watermark** (printed for any kit when on, default included): one way on every template, on the picture before the sound. **Set `STUDIO_PROJECT=<project folder>` (an absolute path) on the style's render and it is built in**: `preview.sh`, `final.sh`, `render_preview.sh`, `render_final.sh`, `08_render.py`, `09_render.py` (Panel, Glass) run it between the render and the mix, and a preview keeps the unmarked picture as `review/base_720.mp4`. Educational, Soft Teacher and Minimal take the link from `project.json` `studio`. Any other style: `$PY $S/add_watermark.py <id> --video <render> --out <render with the mark>`, on the preview and on the final, before `add_music.py`, `add_sfx.py` and `studio_finish.py`. Never split a one-step script by hand. It reads the kit, so nothing goes by hand: the kit's logo, or with no logo the handle set in the kit's main font; the kit's corner; 64 px tall (34 px text) at 1080 wide; on its own rounded backing, so it reads on a white paper card and on black; moved in from any safe zone (`look.safe`, every app when none is ticked), so it never sits under an app's buttons. Off = a plain copy. The render without the mark is `render_segment.py`'s `--base`, and the mark goes on again after a re-render. QA warns when the kit's watermark is on and no mark step ran. A template that draws the main brand's handle itself (Panel, Glass, Easy Storyteller) is left alone; on a client kit the engines' own watermark is off and this draws it. Never overlay one by hand and never use `yt_engine.watermark()` here.
  Editing the default kit in Settings re-fills the skills through `apply_all.py`; new edits use it, finished edits never change.
  It can't reach a build already running, so say so if they change it mid-build.
- **Mix** (`choices.mix`, `MIX:` lines in the brief): the chosen style is the engine; each borrowed part comes from the other
  style's skill. Follow `references/mixing.md`. Recommend a mix in `suggest.json` (`recommendedMix`) when the video clearly
  suits one, and explain a mix that can't work in `mixNote`.
- **Captions are per layout** (`look.capByLayout[full|split|anim]`, falling back to `look.caption`), each with its own
  position (`look.pos[layout]`): the brief prints one line per layout. When the edit switches layout, switch the caption
  style and position with it, on the cut.
- **Caption styles**: `one-word` one word at a time, accent on key words · `plain` 2-4 words, no box ·
  `karaoke` full line with the spoken word lit · `serif-emphasis` sans with the key word in the serif italic accent ·
`highlight` bold words, the stressed word on a rounded accent box with dark text · `bold-caps` heavy capitals with a thin black
outline, 2-3 words, the stressed word in the accent · `minimal` small lowercase words, medium weight, soft shadow (accent off by
default) · `neon` white words with a soft accent glow, the stressed word brighter · `hard-shadow` heavy white words with a solid
offset accent shadow, the stressed word accent on a black shadow · `underline` bold words, an accent underline drawing in under
the stressed word (the CSS for these six: `references/effects.md` "More caption styles") ·
  `bold-stack` one font in a centred stack of 1-3 lines, the stressed word bold and bigger, the rest medium, words rising in one at a time (`references/effects.md` "Bold stack"; any style's engine can make it) ·
  `fitted-stack` the "Fit-to-frame" chip, made by the fitted-stacked-captions skill (also a caption template, below; never a
  part to borrow) · `ear-to-ear` words either side of the head at eye level, left side then right, fading up, one line each
  (16:9 frames only: the chip shows only on a 16:9 style; made by the ear-to-ear-captions skill's `overlay` on top of a
  long-form edit) · `boxed` white on a dark rounded box · `chest-small` 1-3 small words on the chest · `signature` plain
  captions with a signature echo on the stressed words (`references/effects.md`) · `outline` white words with a thick rounded
  black outline, 1-3 at a time (TikTok; made by the tiktok-style-edit skill's layer) · `column` the Philosophy column: white
  lowercase words building one at a time in a narrow justified column, wiping at each thought's end (made by the
  philosophy-captions skill) · `yellow` one small golden-yellow phrase at a time, low in the middle (made by the
  yellow-captions skill) · `none`. Use the style skill's own caption engine and set it to match; the creator's fonts and
  accent from setup.
- **The picked caption wins, on every template** (the owner 2026-11-16: "if we choose the caption style it has to edit with the
  caption we chosen, only go default if we do not select"). The brief prints `captions X (PICKED by the creator ...)` when
  the creator chose a chip other than the template's own, and `(the template's own: nobody picked another)` otherwise. A
  pick is never swapped back for the template's look, never "close enough", whatever the style skill says about its own
  captions. How: the template's engine makes it when it can (most of the original styles draw any chip per
  `references/effects.md`: then `python3 aura-ui/tools/caption_layer.py record <project> --style X --by "<engine>"`); else
  build with the template's captions OFF and lay the pick on with `aura-ui/tools/caption_layer.py`: `inject <project>
  --build <dir>` puts it into a HyperFrames composition (live in the Clyp editor, rendered with it), `burn <project> --video
  <render> --out <file>` lays it on any finished render. The Clyp engines (Talking Head x Philosophy, Modern Classic, B-roll
  Voiceover) switch their own captions off by themselves when there is a pick, and their render scripts' live-edits step
  (`aura-ui/tools/live_graphics.py`) injects the pick after every build. `fitted-stack` / `ear-to-ear` come from those
  skills' overlays (`burn --mov`). `studio_qa.py` FAILs a render whose `review/captions.json` doesn't name the pick.
- **No caption while a graphic with words is up** (the owner 2026-11-19, on Wide-Line words popping up under a Modern Classic
  steps slide: "If it is already seen in the motion, the animation, or the graphics, the text doesn't need to be a popup
  anymore because right now it's overlapping, which makes it messy"; asked whether captions stay off the whole time a slide
  is up, even for words it doesn't show: "Yes, hide them all"). While a slide, card, word graphic, headline or animated text
  with words is on screen, no caption shows, whatever it says; captions come back the moment it leaves. Every template, every
  caption look: `caption_layer.py inject` hides the layer on the composition's timeline and `burn` (with or without `--mov`)
  switches the overlay off for those stretches (from the build's `events.json` graphics with `words`; written to
  `review/captions.json` `hidden`); a skill-made layer (Wide-Line, Fit-to-Frame) is made from `caption_layer.py words
  <project> --out <its words.json>` (the words said under a graphic left out) instead of `work/cut_words.json`; a template's
  own captions are hidden for that stretch in its own plan. `caption_layer.py over <project>` and `studio_qa.py`
  (`caption-over-graphic`) FAIL any caption on screen while such a graphic is up: `CAPTION OVER WORD GRAPHIC`. A template's
  words typed inside its own scene (Premium Talking Head, Minimal Cards: the caption carries the graphic's `scene`) ARE the
  graphic. Graphics under 0.25 s (markers) or over 12 s (a board that stays up all video) don't count.
- **Caption templates** (catalog `kind: "caption"`: Fit-to-Frame Captions, Wide-Line Captions; the "Caption templates" tab
  on Style, next to "Short-form templates" and "Long-form templates"): the creator wants **captions only** on their own footage. The footage is untouched: no
  B-roll, graphics, hook, music, sound effects, filter, zooms, punch-ins or crops (The look hides all of those; ignore any
  sound, filter or zoom values the brief still prints). The rough cut still runs as usual (silences and retakes out; the slowest speed keeps the pauses). At `cut next` / `look next`: write `visuals.json` with `"slots": []` and a note
  ("Captions only"), set visuals **done**; Faces stays as it is (hide faces only if the creator asked). Build = that skill alone:
  **Wide-Line** on `<media dir>/cut_master.mp4` (the full-resolution cut in the recording's own shape, never the 9:16 camera
  layers) with `work/cut_words.json`, work folder `work/ear-to-ear/` (its `## In Clyp` section); **Fit-to-Frameed**
  on `cam_full.mp4` (9:16) with `--audio` from `cut_master.mp4`. The caption type from The look (font, colour, size,
  spacing) goes into that skill's plan keys. Then `$PY $S/studio_finish.py <id> --video <the preview> --events review_events.json` (`--original <media dir>/cut_master.mp4` for Wide-Line; a caption template's voice stays raw). Exports: the final MP4 is the skill's
  final; an editable export lays the skill's transparent `overlay` over the cut. Never recommend a caption template in
  `suggest.json` unless the creator asked for captions only.
- **Caption type** (`look.capType[layout]`, "caption type" in the brief): `font` = the words, `emFont` = the accent / emphasis
  word, each `{family, file, index?, ps?}` (any font on the computer; `index` = the face inside a .ttc collection, missing = 0,
  `ps` = its PostScript name, both printed on the brief's `caption type` line: open that face, e.g. PIL
  `ImageFont.truetype(file, size, index=index)`, in CSS / HyperFrames the face with that PostScript name) or `{brand:
  "main"|"accent"}` (the setup fonts); `spacing` = hundredths of an em ADDED to the style's own letter spacing; `size` =
  scale on the style's sizes (the stressed word too); `color` = the words'
  colour, `accentColor` = the stressed word's (fitted stack plan keys `color`, `accent`). Fit-to-frame: plan keys `fontCaption` /
  `fontAccent` (the files), `trackSmall` = -0.05 + spacing, `trackAnchor` = -0.03 + spacing, `small` / `em` x size. Other caption
  engines: the same files through @font-face, the same spacing and scale.
- **Caption design, stressed words, zooms** (`capType` words / lines / accent / anim / emAnim, caption style `signature`,
  `zoom`; the brief's `caption type` and `ZOOMS` lines): make them exactly as `references/effects.md` says (tested code).
  Accent off = one font, one colour, no emphasis. Words = the most per caption. A fitted stack ignores Lines (it is its own shape).
- **Positions** are the CENTRE of the element as a fraction of the frame: `x * 1080`, `y * 1920` px on a 9:16 reel; on a
  long-form 16:9 style (catalog `kind: "long"` / `aspect: "16:9"`) `x * 1920`, `y * 1080`, and no text hook (the app hides it).
  `hook` for the hook; `full`, `split`, `anim` for the captions in each layout. On a template with `bottomPanel` in the catalog (Panel Talk, Glass Effect), `split` is its Panel layout: the same key, called Panel on The look and drawn at the real panel's size, so its position is where the caption sits over the panel stretches. `faceOnTop` (Split Reel) only flips the Studio's mock-ups: the face in the top half, the graphic below. The brief prints a position only for "moved by user" (they dragged it; "Back to Claude's spot" removes the
  drag). Everything else reads "the template's own spot": use the spot the template's skill gives. The app's place clear of the face (`autoPos`) and the catalog's `defaultPositions` are only what The look drew; use them on a template with no spot of its own. **Never cover the face** even if a drag would.
- **Who wins** when the brief and a template's skill disagree. What the creator set wins over any default: a moved position, a caption or hook style marked `(their pick)`, `TEMPLATE SETTINGS`, `caption type` (words per caption, case, colours), `PACING`. A value marked `(the template's default)` is only the catalog's short name for that template: if its skill says something more exact (2-4 words where the chip says `one-word`, a spot, a case), the skill wins. Read the creator's settings over the default together: `stacked-caps` as the template's default with `keyCase` set to "As spoken" means as spoken. What the creator set never overrides a rule that protects the video (the face stays clear, two hook lines at most).
- **Safe zones** (brief `SAFE ZONES`, `look.safe`): the apps the creator ticked under "Check for". Keep the hook, captions and
  graphics out of those apps' button and caption areas (catalog `safeZones`: `{l, t, r, b}` fractions of the 9:16 frame).
- **Layout switches** (brief `LAYOUTS`, `look.layoutsOn`): the creator switched layouts on or off on The look. A layout switched
  off is never used: its blocks go to the layouts still on. A layout switched on that the template doesn't use: add it where
  it fits, built in the template's own look (its fonts, colours, graphics). Plan the visuals with the layouts in this line,
  not the template's own list.
- **On-screen text, pictures, long-form parts** (brief `ON-SCREEN TEXT`, `PICTURES`, `LONG-FORM`; `look.text`, `look.images`,
  `look.long`, ids in catalog `lookOptions`; 16:9 YouTube templates only, the app hides them for short-form and the brief
  leaves them out): follow them over the style skill's defaults: how text comes on and what's behind
  it; where photos, screenshots and proof go, on what, how they arrive and whether they pile up; for 16:9 long-form, the typed
  agenda, the "stay till the end" line (only when it's true), chapter cards, the subscribe pop and the ending. Anything the
  brief doesn't list = the template's own way. `references/protocol.md` has the fields.
- **Long-form parts on the frame** (brief `CHAPTER CARDS`, `PLACED ON THE VIDEO`; `look.chapter`, `look.pos.{text, chapter, pictures,
  agenda, stay, subscribe, ending}`; 16:9 only): on The look a long-form creator styles each part and drags it on the big frame.
  A dragged spot is the part's centre: use exactly it, as long as it stays off the face (if the speaker moves into it, nudge it
  the least you can and say so in `preview.json`). The kits read them from `look.json` (Minimal YouTube Edit, Soft Teacher), Screen
  + Camera's `finish.py` from `--studio`; the templates built by hand position the part in `build.py`.
- **Filter** (`look.filter`): the catalog gives a CSS filter (use it on the camera layer in HyperFrames) and an ffmpeg chain
  (for anything rendered outside HyperFrames). Grade first, filter on top.
- **Sound** (brief `SOUND`): music off = no music (the default when there's no music folder); `track: "auto"` = choose a song
  from this video's music folder (a brand kit's own, else `config.json` `music_dir`, else creator setup's: Brand kit above) by the style skill's music rule, and where it
  starts: `$PY $S/pick_start.py <song> --length <video seconds> [--json]` prints the start in seconds, on a beat after any quiet
  intro (exit 1 "can't read <track>" = pick another song, never assume 0); otherwise that file, starting `trackStart` seconds
  into it (they dragged it on the waveform: use exactly that, no pick_start). Sound effects `off` / `key` (hook, layout
  switches, graphics landing) / `captions` (a soft tick as each caption animates in) / `all` (off by default when there's no
  sound-effects folder). Music or sound effects on with no folder: use the style skill's own sounds if it has some, otherwise
  none, and say so in `preview.json`. Keep them quiet under the voice. **Every template's sound goes through the `aurai-sound` skill** (the owner 2026-11-12: "i cant edit the volume or those live, i want to hear the actual change without waiting", "i cant change the song live as well"): `sound_pairs.py plan`, then `sound_pairs.py mix <id> --video <the render with NO music and NO effects> --out <preview> [--song f --start s]`, then `studio_finish.py`, then `sound_pairs.py stemcheck <id>`. Only that mix writes `review/stems/` (voice, music and effects apart), and without stems the Preview's Edit tab can't play a level, a song swap or a sound change live: the creator waits for you. `add_music.py`, `add_sfx.py` and a template's own mixer are not used for the sound (the template still renders its picture as it says). The lines below on each style's music and effects steps say WHAT the brief wants (song, start, effects on or off, `sound.mix`); `sound_pairs.py mix` honours all of them. Check before `set preview ready`: `review/stems/stems.json` exists and stemcheck says PASS. **A style with no music step of its own** (UI Screens, Pop Cards, Clone, Ranking, Top 5, Comparison, Quick-Fire List, Choice Style, Overhead, Below-Head, Easy Storyteller, the Cut-out styles, Image Cluster, Talk & Point, Feed Native, Audio Note): `$PY $S/add_music.py <id> --video <render> [--song f] [--start S] [--keep-dry]` (on the final always `--keep-dry`, §4) picks the song the brief says, finds the start with `pick_start.py`, sits it 25 dB under the voice, rising 6 dB when they stop talking, 0.4 s fade in, 1.5 s out, picture copied, and reads `sound.mix`; same `--start` on the preview and the final. It writes `review/music.json`; `studio_finish.py` names the song. **A style with no sound-effects step of its own** (Clone, Audio Note, Vlog, Panel, B-roll, Split, Quick-Fire List, and any of the styles below when the creator turns effects on): `$PY $S/add_sfx.py <id> --video <render> --events <its events>` after the music: it follows `sound.sfx` (missing = what the brief prints: the catalog's `soundDefaults`, else `key` when they have a sound-effects folder or `sfx_map.json`) and `sound.mix.sfx`; `key` = the hook, each layout switch and each graphic landing, never a B-roll cut. **What sound effects mean is per style, and the brief says it**: a style with sounds of its own has catalog `sfxCues`, printed in `SOUND` as `its cues here`, and `captions` or `all` on it play those same cues (only `add_sfx.py` has caption ticks). A style with none (`soundDefaults.sfx: "off"`, Minimal among them) starts with effects off, and only a creator who turns them on gets `add_sfx.py`. Never promise more than the line says. It lists each sound as an `sfx` event so the creator can mute it, and `review/sfx.json` holds `sfx-add` and `sfx-mute` edits (protocol.md). **The voice**: every template is levelled to -16 LUFS on the finished render (`level_voice.py`, in `studio_finish.py`), except caption templates and `sound.voiceRaw` (brief `SOUND`). `sound.mix` = `{voice, music, sfx, duck}` in dB: voice, music and sfx are added to the template's own levels (0 = as designed; `studio_finish.py` levels to -16 plus `voice`, so the voice really moves, music or not), duck = how far music dips under speech.
- **Captions the creator can correct.** Every caption, headline and bar in a build's `events.json` carries `"words"` (only the words on screen, ` / ` where the lines break) and `"emphasis"` (the words that stand out now), beside its `text`: the Edit tab shows those, and the chips start from them (`references/protocol.md`, review/timeline.json). A template's review events with a description in `text` still work, but the creator then sees less.
- **The creator's own controls** (`references/protocol.md`, The creator's own controls). The app records them and the brief prints only what they changed; nothing printed = the template's own way, so do nothing. Follow each line over the skill's default:
  `TEMPLATE SETTINGS`: each line names the plan key, variable or flag to set (also in that skill's In Clyp section). `PACING`: one step less or more than the template's normal, inside its rules and its numbers (the line quotes them). `hook timing` (under LOOK): how long the hook takes to come in, holds and goes out. `SOUND ... the creator's mix`: `add_music.py` reads `sound.mix`; a style with its own music step applies the same dB to its own levels. `sfx` moves every sound effect. `VOICE LEFT AS RECORDED`: `sound.voiceRaw`, so `studio_finish.py` skips the level. `FRAMING`: `studio_media.py <id>` re-frames the camera layers on that person (it re-makes them only if the framing moved). `YOUR MEDIA`, `GRAPHIC TEXT`, `ADD MOMENT`, `REMOVE MOMENT`: changes made on Visuals before a preview existed. Their file goes in that moment as it is, never swapped for something "better"; `start` and `crop` say which part. After a preview the same four are direct edits (`slot-media`, `graphic-text`, `slot-add`, `slot-remove`), with `src` relative to the project. `THEIR RULES`: saved by the creator for this style, shown on The look: do each unless a choice in the brief says otherwise, and name them in `preview.json` `changes`. Never add a rule yourself; rules come only from their yes in the app.
- **A style needs headroom the recording lacks**: catalog `headroom` = the head top the style needs at or below, as a fraction of the 9:16 frame; `media.json` `headTop` = where it is (a smaller number = higher up). `headTop` under `headroom` on a style without `headroomAuto` (Image Cluster, Easy Storyteller, Stack Words): the Style card warns and The look offers "Move me down" with a slider on their real frame. Their pick is `choices.moveDown` (px), and the brief's `MOVE DOWN` line gives the exact command: run it before the build. No `MOVE DOWN` line and no room: build it as they chose, and say so in `preview.json`. (Only from the chat, with no Studio page in front of them: set the stage to `chat` and offer to move them down or change style.) Styles with `headroomAuto` deal with it themselves (zoom or layout). Moving them down: `$PY $S/move_down.py <id> <pixels | auto>` (`auto` = what the style needs): it stretches the top rows (seamless), keeps `cam_full_orig`, points the manifest, writes `suggest.json` `reframe`, shifts the crop so hidden faces stay on the face, clears `work/frames`, and on a style with a cut-out makes `cam_fg` again from the moved camera (about 3 s per second of video; run it in the background). `--undo` puts it back; a second move starts from the recording, so they never add up. The chin moves too: captions under it go down by the same pixels.
- **Faces**: hide them on the camera layers before compositing: `$PY $S/faces.py apply <proj> <media dir>/cam_full.mp4 <out>`
  (likewise `cam_split.mp4` or `cut_master.mp4`: the crop and the cut clock are picked up from the manifest by their path).
  A copied or renamed layer needs `--layer full|split` (crop from the manifest, cut clock) or `--crop x,y,w,h` (fractions
  of the upright recording) plus `--timeline cut|source`; without them a copied layer gets the boxes in the wrong place.
  An emoji always has a heavy blur under it. B-roll over a face doesn't need it. `cut_video.py <proj> <out> --faces` renders
  the cut with faces hidden. Face tracking failed (brief `FACES: face tracking failed`, `faces.json` `error` + `fix`): nothing
  can be hidden until it runs. Fix what `fix` says (`xcode-select --install` when the tools are missing; `faces.py build`
  compiles the face tools), then `$PY $S/studio_prep.py <id> --rest`: it runs face tracking again when the last run failed.
