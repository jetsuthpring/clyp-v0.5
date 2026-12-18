# Clyp: Typed answers, Keyframes templates and Montage

Read after `SKILL.md`, only for the presses it names.

| Handoff | What to do |
|---|---|
| `montage` `make` / `note` / `redo` (`work`, `link`, `note`?) | A video on the **Montage** template (Clyp's Montage card on Style, `aura-ui/montage-api.js`). The app has already downloaded the pasted reference, read it, indexed the clips, made the first plan and a draft (`<work>/progress.json`). Follow `montage/SKILL.md` "The judgment pass" in `work`; `note` = change only what the creator wrote; `redo` = plan again from the reference. Progress with `montage/scripts/note.py <work> <pct> "..."`. It walks the six steps on its own page (the Montage page's step strip, `aura-ui/clyp-montage.js` `stepsHtml`): Rough cut, Hook and The look pass by themselves (the reference sets them: no talking to cut, its first shot opens, its look is copied), Visuals = Shot by shot (every shot gets a clip, the big moments 2-3 other ideas, the owner 2026-11-14), Preview & export = the Edit timeline (`06_studio.py`). It never uses the Studio's own cut, hook or visuals presses. |

### Answers typed in Clyp (`answer` presses)

When a stage waits on a question (`chat`), Clyp shows a box under "Claude has a question for you." What the creator types
arrives as a press `{stage: "<the stage that asked>", action: "answer", text: "..."}` (written by `aura-ui/keyframes-api.js`,
delivered by `wait_for.py` like any other). Treat `text` as the creator's reply to your question and carry on that stage.
Because the creator reads the question in Clyp, not in the chat, put the whole question in the stage message when you set
`chat`: short, plain, every item they must answer (e.g. the seven habits by number), never "answer in the Claude chat".

### Keyframes templates (`keyframes` presses)

Two Style cards, **Full Visual** and **Split Explainer**, are Keyframes templates. A video on one opens on its own page in the
app (`#/kf/<id>`, `aura-ui/clyp-keyframes.js`) and its presses arrive as stage `keyframes` with `template`, `folder` (the
Keyframes project folder), `keyframes` (the Keyframes folder), `source` (the video's recording) and, for Full Visual, `voice`
(`footage` or `voiceover`). The work runs in the Keyframes folder with its own skills, engine and checks, never in the Studio:
`cd` to `keyframes`, read its `AGENTS.md` and `.agents/skills/<template>/SKILL.md` (and the pages it points at) before acting,
and never set Studio stages for these. The app reads progress from the Keyframes files themselves, so writing them is how the
page moves on.

**Check the press is still live.** Before acting on any `keyframes` press, read
`curl -s http://127.0.0.1:4192/aurai/kf/v/<project>`: if its `template` is null or differs from the press, the creator
left that template (a misclick, "Back to my Clyp edit") and the press is skipped, never run.

**The app has already started.** The moment the template is picked, the app creates `folder/project.json`
(`format`, `title`, `source`, `voice`) and transcribes `source` itself into `folder/words.json` with ElevenLabs Scribe
(`scripts/transcribe.mjs`, language detected; it writes `project.json` `language`, `"my"` for Burmese). Wait for
`words.json` if it is not there yet; never transcribe again. Every transcription in these templates is ElevenLabs Scribe
(the owner, 2026-11-12: "all use eleven lab transcription api").

**Run straight through, no presses in between.** From `use`, keep going to the step where the creator must choose: Full
Visual to the hook clips (`variations/hooks.json`), Split Explainer through to delivery. Do not stop at research or the
transcript to wait for a "go".

**Post progress as you work.** The page shows a percent bar and your last few notes under it. After every real step:
`node scripts/clyp-progress.mjs <folder> <percent> "<one short plain line>"` (from the Keyframes folder), e.g. `25
"Checking the facts you mention"`, `55 "Drawing scene 3 of 7"`, `90 "Rendering the five openings"`. The app wrote 3-10 for
the transcript. Full Visual ends the run at about 85 (hook clips ready) and 100 when the picked video is delivered; Split
Explainer reaches 100 at delivery. Notes are for the creator: no file names, commands or jargon.
**The creator decides from this bar, so it moves with the real work** (the owner 2026-12-03: "make sure all the progress show
correctly since the user decide on that"; a video once sat at 35 for 90 minutes while 8 scenes and 5 openings were drawn).
Post after EACH scene and EACH opening, and at least every 10 minutes in any long step: Full Visual build = 35 + 50 x (pieces
done / pieces planned), e.g. `48 "Drawing scene 3 of 8"`, `80 "Rendering opening 2 of 5"`. Say at once when something is
skipped, fails or waits on the creator ("Openings 3 and 4 weren't finished"). Write the reel's folder name into the project's
project.json as `"reel"` once you create it: the page then also shows when that folder last changed ("last change 1 min
ago", or "No change for 25 min" when nothing moves). Every Keyframes press carries this rule as `progress`.

**Full Visual, `voice`.** `footage` (the default): the creator's recording is the voice, never cut, sped or spliced
(`reel.json` `"voice": {"source": "recording"}`); the caption is their words. `voiceover`: their footage is only the brief.
Write the script from what they said (`full-visual-script` skill) and voice it the way `references/voice.md` says. If the
ElevenLabs key cannot do it (a free plan cannot use library voices), say so in a progress note and in chat, and stop. A
`mode` press switches it midway: redo only what the switch changes.

**Burmese** (`project.json` `"language": "my"`). Set `"language": "my"` in the Full Visual `reel.json` too: the engine then
loads Noto Sans Myanmar, matches the caption to the voice letter by letter, and checks pace in syllables. Split Explainer
reads it from `project.json` and captions in Noto Sans Myanmar. In `caption.txt` a "word" is one spoken phrase, written
without inner spaces, two phrases a block at most. **Every Burmese word Claude writes** (the script, captions it composes,
labels and words in pictures, the hook titles, the post caption) **goes through the `burmese` skill**: re-read its
`SKILL.md` and `references/voice.md`, write in Burmese from the idea, then pass
`python3 ~/.claude/skills/burmese/scripts/check.py <draft>`. The creator's own spoken words (footage mode) are kept exactly as
said and are not rewritten. Burmese has no capitals and no tracking: never uppercase it or add letter-spacing.

| Press | What to do |
|---|---|
| `use` | Wait for `words.json`, then run the template from the start without stopping. **full-visual**: `transcript.md` from the words (footage: word for word, never rewritten; voiceover: the script), research into `research.md` + `facts.md` (`references/workspace.md` Step 1), then build with `Workflow({ name: "full-visual-pick", args: { slug, project: <folder name> } })`; it ends with `variations/hooks.json`, which the page shows as hook cards. **split-explainer**: run the skill on `source` with this `folder` and the transcript in `words.json`; it writes `steps.json` and goes on to delivery. |
| `next` (`step`) | Go on from that step if a run stopped (a failure, a question answered). |
| `hook` (`hook`) | full-visual: render only that hook and deliver to `workspace/output/<folder name>/` (`SKILL.md`, "Pick, then one render"). split-explainer: the creator chose that opening to post; deliver it as the main video. |
| `note` (`step`, `note`) | Apply the change to that step's files the way the template's skill handles notes, then re-check. A note on `video` re-renders only that video. |
| `mode` (`voice`) | Full Visual's switch changed: carry on in the new mode from the earliest step it changes. |
