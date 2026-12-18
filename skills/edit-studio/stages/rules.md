# Clyp: Rules for every template

Read after `SKILL.md`, only for the presses it names. Read with `plan.md` (when visuals are planned) and with `build.md`.

## B-roll fills the edit's frame (the owner 2026-11-21, crop to fit 2026-11-29)

"if the footage is vertical, we gota do evertyign vertical, if its horizon, we gotta do that way. dont mix up cuz it destroy the
frame", then 2026-11-29: "Yes, crop to fit". Only B-roll is ever cropped: the creator's own recording keeps its shape. A B-roll
clip of the other shape CAN be used, but it always fills the frame: a wide clip in an upright (9:16) edit is cropped to 9:16, an
upright clip in a wide (16:9) edit to 16:9. Never black bars, a blurred copy behind it, a rotation or a flip. The crop follows
the action (the person or the thing that moves); with nothing standing out it takes the middle (`shape.py crop <clip> <project>`
shows it). A clip already in the edit's shape still wins a tie: `broll_rank.py` scores the other shape x0.8, and the "Your own"
B-roll picker lists every clip, the edit's shape first, the others marked "Cropped to fit". Every cutter (`cut_broll.py`,
Quick-Cut's `cut_clips.py`, Montage's build) crops it to fill. The edit's shape is `edit_frame.py`'s
(`python3 <skills>/edit-studio/scripts/shape.py frame <project>`). `shape.py check <project>` (studio_qa.py runs it on every
preview) fails the build with `BOXED B-ROLL` for any cut piece that would show bars or sit over a blurred copy, and names it.

## Rules
- **A reference video is inspiration, never content** (the owner 2026-11-19, every template that takes a reference link: Montage,
  B-roll Voiceover, a Library "Recreate", a Plan row's link). "We never use those reference clips. We're going to use our
  own clips instead ... if it's a New York or Tokyo video, we don't need to copy the exact text style or have text to make
  those New York or Tokyo. We can change it to something of our own. All we take as inspiration is the editing styles, the
  cuts, and the songs, and we try to create what is relevant to us." Take: the edit style, the cuts and their timing, the
  song (and a voiceover's audio when the template uses the reference's sound). Ours: every picture (the creator's own
  B-roll, never a frame of the reference), and every word on screen, written for the creator's world (their city, name,
  life, what their clips show), never the reference's place, people or story; text fonts and colours from the creator's
  brand kit when there is one. Song lyrics on screen are the one exception. Details: `montage/SKILL.md` rule 11.
- **The edit has the footage's shape, in every template** (the owner 2026-11-20, on a 16:9 clip shown as a cropped 9:16 phone on The
  look: "i told you the edit gonna be fix base on the original footage upload if its horizontal we gotta edit that way, not try
  to make it vertical"). Horizontal recording (`media.json` `aspect` "16:9") = a 1920x1080 edit; vertical = 1080x1920. Never
  cropped to the other shape, never banded, pillarboxed or rotated. Every template stays on offer; on the other shape its look
  is re-placed on the footage's frame from each element's % placement (layer sizes, safe margins, text sizes as shares of the
  frame height), the way UI Talking Head Reels' "On horizontal footage" does. `edit_frame.py` decides the frame for every
  stage, The look and every preview; a short-form template edits wide once its catalog entry has `"wideFootage": true`, which
  is set only after its engine builds and checks at 1920x1080. `studio_qa.py`'s `footage` check FAILS a render whose shape
  differs from the recording's, so it can't slip through: a template that still has no wide build is reported to the creator
  as that, in plain words, never shipped cropped.
  **Which templates this is about (the owner, same day):** the test is whether the build crops or zooms the creator's own recording
  to fit the frame. Yes = keep the footage's shape. Cut-out templates build 9:16 whatever the footage's shape: they remove
  the background and place the creator on a scene they build, so nothing of the recording's frame is cropped ("if we gonna
  do the background remove, no need to apply that rule, only we try to fit it, crop and zoom in the creator, we use that
  rule"). Those carry `"cutoutOnly": true` in the catalog (Cutout Mix, Cutout Backdrop, Cutout Grid); `edit_frame.py` keeps
  them 9:16 and the `footage` check skips them. A template that does both (cut-out moments plus moments on the camera frame,
  or a cut-out over the real room) crops the recording, so the rule applies. Sort a template by what its build does, never
  by its name.
- **Not limited to a set library, in every template and every future video** (the owner 2026-11-20: "it should have the
  ability to go and search and use new painting / create new motion / animation base on the conxtext and also not just
  limited to a set library", "make sure it has the capability to go and search when we do vidoe in the future", "but has
  to make sure its alling with the temaple style rule"). Two parts:
  - **Pictures are searched fresh for each video**: the meaning brief, then the library AND the web hunt for every slot
    (asset-search rule 0b: Openverse, Commons, Pinterest, Pexels, and `--paintings` for The Met, the Art Institute of
    Chicago and the Cleveland Museum of Art). The library is never the whole answer, and a picture used in another edit is
    only kept when it is still the best for this line.
  - **Motion made for the line**: when the line's meaning is a movement none of the template's scenes, kit graphics or
    presets can show (a jar filling as he says "more", a clock running down, a path that splits), write an animation for
    that line. Any template: list it in the project's `custom-scenes.json` with its files in `custom/`
    (`aura-ui/tools/custom_scenes.py` has the format and tokens); `live_graphics.py` puts it into the composition after
    every build and when the app opens the project, so every preview and the final carry it. A template with no HyperFrames
    page renders it alone (`custom_scenes.py page <project> <id> <out>`, then `hyperframes render`) and cuts it in as that
    line's clip. Minimal Cards has it built in (its `custom` scene).
  - **It follows the template's style rules**: before writing it, read that template's SKILL.md ("The style", its scene
    rules, its Never list) and write which rules it follows in `style_rules`. Its fonts, its colours (the page's own or the
    footage's `palette.json`), its way in and out, its caption place; text never on the face, no word touching a graphic.
    It is the line's one picture: drop the template's own visual for that line from its plan, or list its element ids in
    `replaces` so they are off for the stretch. Keep the scene under the template's captions (its `z` below theirs) and its
    drawing clear of where they sit. Play it frame by frame: `node aura-ui/tools/custom_frames.mjs <composition>` flags
    any word touching what it draws (flat lines included) and anything of the template's drawn over it; `studio_qa.py`
    runs the same and fails the render on a clash. The build flags `NO MEANING`, `NO WHAT`, `NO STYLE RULES`,
    `OFF-PALETTE`, `OFF-STYLE FONT`, `OFF-STYLE MOTION` (bounce, elastic, back, scale-pop), `WORDS IN THE SCENE`,
    `NOT FRAME-SAFE`, `IDS` and `TIMES`; fix every one before the render. Same intention rule as every visual: `means` and
    `what` tie it to the words, never "for variety".
- **Never let HyperFrames touch the skills.** `hyperframes init` overwrites `hyperframes`, `hyperframes-cli` and `hyperframes-registry` in `~/.claude/skills` and adds `media-use`, and its `--skip-skills` flag is ignored. Every pack script sets `HYPERFRAMES_SKIP_SKILLS=1`. A scaffold you run by hand: `HYPERFRAMES_SKIP_SKILLS=1 npx --yes hyperframes@0.8.140 init ...`, and never `hyperframes skills update`.
- **What a run skipped says so.** A `WARNING` or a `warn` in the QA means something the creator chose didn't reach the video: the mix (`Sound mix`: that step ran without `STUDIO_PROJECT` or the `studio` link), a direct edit (`Direct edits`), the watermark. Fix it before `set preview ready`. Long form: `02_transcribe.py --studio` notes the link, and `06_new_project.py` and `08_render.py` warn when a `cut_master` has none.
- **A note is for one render.** `studio_finish.py --note` belongs to that render; a re-finish with no `--note` clears it, so say again what still applies.

- The app never edits; it only records decisions. Every render, transcript and file is Claude's work through these scripts
  and the style skills. Never edit `choices.json`, `edits.json` or `notes.json` (answer a direct edit only with `studio_state.py <id> edit-done`, a note only with `studio_state.py <id> reply
  <note-id> --reply "..."`, the id from `studio_state.py <id> brief`), and change `state.json` only through `studio_state.py`.
- One render at a time (a render uses every core, and two writing to an external drive fail). Everything else overlaps: while one
  video renders, plan or build the next; footage jobs run in the background. Big batches are better done from the chat with a
  saved style (one session, reviewed in Edit Review) than stage by stage here: when two or more videos are dropped, pasted or
  picked with the Mac's file picker, the app asks "Step through each one here" (one project each, one batch) or "Edit them
  together from the chat", which gives the creator a line to paste
  (`Edit these N videos with the <style> style: "<path>", ...`) and adds nothing to the Studio; that line is a normal chat
  edit (edit-review).
- The ElevenLabs key is never typed into the app or the chat (setup explains the shell-profile line). `$PY $S/stt.py --key`
  says whether one is found (never prints it). ElevenLabs is the default transcriber; "On this computer" (Settings) is free
  and private, with a one-time model download. Cost: the transcript is billed by the recording's length, and every
  `studio_verify.py` run sends the cut (plus any removed stretch that still has sound) again, so a video costs a little more
  than its length at ElevenLabs' rate; say so if the creator asks. A style never transcribes the Studio's cut again: `02_transcribe.py <slug> --studio <project>` (Educational, Soft Teacher, Minimal) reuses `work/cut_words.json`, and Glass and Panel read it through `00_from_studio.py`.
- If the app isn't running when a handoff is needed, `start_studio.sh` brings it back; projects live in `~/edit-studio/projects`.
- Mac only for now (Windows is planned: the face tracker uses Apple Vision).
