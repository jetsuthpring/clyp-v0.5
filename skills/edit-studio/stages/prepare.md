# Clyp: A new video (`videos` presses)

Read after `SKILL.md`, only for the presses it names. Fields: `references/protocol/` state.md, cut.md, suggest.md, long-recordings.md, projects.md.

## 1. Prepare every new video (no judgement needed, then think)

1. `$PY $S/studio_prep.py <id> --quick` (the id or the project folder; about 10 s: probe, thumbnail, audio, transcript
   (ElevenLabs or on this computer, the creator's switch, in their language), the first silence + filler cut for every
   speed), then IMMEDIATELY start `studio_prep.py <id> --rest` in the BACKGROUND (720p playback copy + face tracking: about
   half real-time, because 10-bit camera files can't use the Mac's hardware decoder) and read the transcript while it runs.
   Batches: quick for every video first, then the rest one at a time. Progress goes to `jobs/prep.json` (the app shows it).
   - **Long recording** (20 minutes or more, a new project): `--quick` prints `LONG RECORDING ... stopped before
     transcribing` and exits 0 with `gate.json` written and Style set ready ("Long recording"). Stop there (no `--rest`): the
     app asks the creator to find the clips in the chat, edit it here, or remove it. Wait for the `videos` `gate` handoff.
     Every run stops at the gate (`--rest` too) until `choices.gate` is `long` or the run has `--allow-long`. If the creator
     answers in the chat instead of on the gate screen, ask them to press their choice there: the app keeps showing the
     gate until it records one (Claude never writes `choices.json`).
   - **"Make the playback copy again"** (an older project whose `proxy.mp4` was cleared; the app says to ask): `studio_prep.py <id> --rest`. It skips what's there and needs the original recording, so if `source` is gone (a drive not plugged in), say so.
   - **It failed**: exit 1, `FAILED: <error>` / `FIX: <fix>` on stderr, `jobs/prep.json` status `failed` (the app shows both;
     a video with no sound also sets Rough cut `failed`). Fix what you can and run it again (finished steps are skipped),
     or leave it for the creator's "Ask Claude to try again" (§2, `videos` `added` with `retry`). No ElevenLabs key, a
     rejected key, no credit or no connection doesn't stop it: prep transcribes on this computer instead and says so in the
     job's `note` (only if that fails too does the job fail).
   - `--rest` also measures the room above the head (`head_top.py`): `media.json` `headTop`, the highest head top as a fraction of the 9:16 frame. Styles that need room list `headroom` in the catalog (§3).
   - HDR phone footage (iPhone HLG / PQ, `media.json` `"hdr": true`) gets a standard-colour playback copy and thumbnail by itself,
     and `studio_media.py` / `cut_video.py` tone-map it too. Rendering from the HDR source yourself: `$PY $S/studio_media.py
     --sdr-vf <video>` prints the ffmpeg filter that turns it into SDR Rec.709 8-bit (an empty line for SDR video); put it first
     in the filter chain and tag the output bt709.
2. Read the transcript (`cut.json` words, or `work/el.json`) **and look at the video** (`thumb.jpg`, a few frames from `proxy.mp4`). Then write:
   - `mistakes.json`: retakes, false starts, off-script chat, and filler words the filler list misses ("like", "you know"
     used as filler). **Keep the LAST complete take.** A range runs from the first bad word to just before the good take.
     Reasons: `retake`, `mistake`, `off-script`. Then `$PY $S/studio_cut.py <proj>` (it includes the word guard: no cut
     clips a kept word).
   - **Then `$PY $S/studio_verify.py <proj>` and read ALL of it** (the same check as the chat route's 03_verify_cut):
     GAP lines = sound in removed stretches (hidden retakes, or content the cut lost); REPEAT lines; LISTEN lines (below);
     and the EDIT read as a script, ‖ at every cut: no repeated phrases, no clipped words, no half sentences. Fix
     `mistakes.json`, re-cut, verify again until the EDIT reads clean. Only then mark the cut ready. The creator will hear
     every cut.
   - **On-device transcript** (`work/el.json` `_engine` starts with `local`, or verify itself ran on this computer): it can
     write a repeat said without a pause once, or drop a false start and stretch the take over the gap, so the EDIT can
     read clean while a retake is still in. `studio_verify.py` then prints `NOTE on-device transcription: ...` and one
     `LISTEN at <m:ss.s>: <why> (recording time)` line per place to check (a word stretched over a pause, or a stretch with
     too few words for its speech; also in `work/verify.json` `listen`). **Listen to `proxy.mp4` at every LISTEN line, and
     around the pauses, before you mark the cut ready.** Put any retake or false start you hear in `mistakes.json`, re-cut
     and verify again. A LISTEN line stays when the take is fine: once you've heard it, it's done.
   - `suggest.json`: the recommended style (+ a runner-up) with a one-line reason the creator will understand, what you
     heard (`detected`), the text hook (`hookText`, two lines split by `\n`, from their own opening line), and every distinct
     hook they recorded (`hooks`, ranked) with `trialSuggested: true` when there are two or more, `hookOptions`: **3-5 hooks for
     the Hook stage, written with the `aurai-hooks` skill** (the owner 2026-11-13: every text hook comes from the 586-hook library and its method, Burmese ones through the `burmese` skill; `references/hooks.md` still sets the fields, `open` and the visual hook; read both; the first is `hookText`; when the recommended
     style has no text hook (16:9, a caption template, catalog `hook: "none"`) write **opening-only** options instead, so the Hook step still
     runs (the owner 2026-11-16: every template walks all six steps): 2-4 options `{"id", "openOnly": true, "text": <the spoken line>, "angle", "why"}`,
     the first is Claude's pick and stands when the creator picks nothing; one keeps the recording's own opening (`"hear": {"t0", "t1"}` on the
     recording clock, no `open`), the others start on a stronger line from later in the video (`"open": {"t0", "t1", "text"}`: a whole sentence
     that stands alone, never half of one). Nothing goes on screen: no `hookText`, no `hookVisual`. Clone and long-form: none), `hookVisual` (with text `hookOptions`: the
     opening you recommend and 3 real pictures for it, `references/hooks.md`, The visual hook), and `trialIdeas`: 2-4
     trial-reel ideas for THIS video, each `{text, count}` in the creator's words ("Reorder the list, create 5 trial versions"
     when it is a list whose items still make sense in any order; "One version per hook" with two or more hooks; "Cut the
     intro and start on the first tip"...), shown first as suggestions on More. Match on the catalog's
     `cues`: tier-list words ("S tier", "I'd rank") = `ranking-format`; sorting into two buckets ("always / never", "do / don't") =
     `this-versus-that-format`; one repeated "if you do X, then Y" chain = `if-then-grid-reel`; a long list read fast ("50 X for your Y") =
     `rapid-list`; a calm personal story or lesson = `natural-story-reel`; a short, simple talking-head clip that names real things
     (a product, a place, a number) where they want it clean and TikTok-native = `tiktok-style-edit`. Numbers instead of tiers ("my number one", "number three", "top five") = `top-five-ranking`. A calm, simple talking head that names products or tools worth showing, with room above the head, where they want it premium rather than busy = `pop-out-stack`. A 16:9 video that walks through a list of points ("tip number one", "mistake three", "the first step") = `tips-breakdown-youtube`. A talking head that keeps pointing at things they can prove (results, screenshots, posts, tools, documents, other videos) and wants that proof on screen while they talk = `yap-and-show`. Close pairs, so pick on what's in the clip: real app or platform screens they name = `depth-ui-reel` (full frame, interfaces behind the head), a calm personal story = `natural-story-reel` (pictures behind the head), their own proof = `yap-and-show`, metaphors and memes with headroom above them = `image-cluster-reel`; business advice with steps, numbers or tools = `business-short-form-reels`, a personal story or opinion with their own B-roll = `personal-short-form-reels`, just a clean cut with B-roll and captions = `broll-stacked-text-edit`; the bottom-panel explainer = `explainer-panel-reel`, the same with real business graphics on glass cards = `glass-explainer-reel`; a video that is already cut and needs diagrams = `split-reel`. A strong opening line they want huge, big type behind their head with the rest stacking in front and pictures easing in above them = `big-type-stack`. Words that can become things (counts, prices, levels, brands, products) = `word-morph-reel`; brands, people and years shown in place of the word in the caption, feelings on paper cards = `word-swap`; a scripted clip where every line wants its own look (statement cards, a stat, a system, a short story with their B-roll) = `line-by-line`; a struggle-to-result reel with a glowing hook, word cards, black-and-white B-roll and a logo animation = `seven-phase-reel`, or one part of it alone: word cards = `flip-cards`, glowing stacked captions the whole way = `glow-stack`, full-screen logo animations between talking = `logo-spotlight`. A 16:9 lesson or list with step titles = `lesson-steps` (tips with chapter markers = `tips-breakdown-youtube`). Playing a voice note on camera and reacting = `voice-note-reaction` (a Studio style, §1e). A fast talking head that names one real thing after another (tools, products, companies, studies) and wants each shown above their head the moment it is said = `overhead-explainer` (a Studio style, §1f); the same with no room above the head, or a creator who doesn't want to be zoomed in = `below-head-explainer` (a Studio style, §1f). Only recommend styles that are installed and not
     chat-only (`curl -s localhost:4191/api/catalog` → `installed`, no `chatOnly`). When the video really suits a chat-only
     style, say so in `detected` and recommend the closest one-video style. A call or podcast with several speakers belongs in
     the chat with `coaching-call-clips` (reviewed in Edit Review; long recordings never reach this step, the gate offers it);
     a camera + document recording needs its screen recording too, so `split-screen-document-plus-animations` is edited from the
     chat; one locked-off vertical recording with the creator on the left for a set of lines, then on the right answering them =
     `clone-versus-reel` (a Studio style, §1d); two characters filmed as two recordings (novice and expert) = `dual-role-dialogue`
     (chat only): name either **only when that skill is installed**, otherwise just say what it needs.
3. `$PY $S/studio_state.py <id> set style ready`, then `cut`, `look` ready, `hook` ready with `hookOptions` written (opening-only ones count; `hook`
   done without any), and `faces` ready once `faces.json` lists two or
   more people (with one person or none, prep marks Faces `done` by itself: `faces.json` `"auto": true`, "Only you on
   camera"; setting it ready again leaves it done unless `--force`). `visuals` and `preview` stay `waiting` until you build them.
4. Wait (step 2).

### 1b. A style that isn't filled in yet (no questions once creator setup has run)

Every editing template is ready as soon as creator setup has run: its own answers all have defaults, and the brand, handle,
fonts and B-roll folder come from the creator profile. So when a style (or one mixed in) is about to be used (`style`
`next`, or the build) and its skill folder has `setup/apply_profile.py` but no `.configured` (installed after setup, or
setup's fill never ran), **fill it silently**: `python3 ~/.claude/skills/<skill>/setup/apply_profile.py`. It fills every
placeholder from the profile and the defaults and writes `.configured`. Ask nothing; carry on.

Only two cases go to the chat, and the app shows them as "First time: a few questions in the chat" (catalog `needsSetup`):
creator setup has never run (no brand in `~/.claude/creator-profile/profile.json`), or the fill above prints `STILL TO ASK`.
Then `$PY $S/studio_state.py <id> set style chat --message "A few first-time questions about <style> in the Claude chat"`,
run creator setup (no brand yet) or just the keys `STILL TO ASK` names (one question at a time), fill the skill, `set style
done` and carry on. This is the one exception to "never ask in chat what the app is there to ask".

| Handoff | What to do |
|---|---|
| `videos` `added` | Step 1 for that project. With `retry: true` (after a failed prep the creator pressed "Ask Claude to try again", or "Transcribe on this computer instead", which also sends `transcriber: "local"` and has already switched Settings to on-device): run step 1 again, `--quick` then `--rest`. Finished steps are skipped, so only what failed runs again. |
| `videos` `gate` (`choice`) | A long recording (§1). `long`: `$PY $S/studio_prep.py <id> --quick --allow-long`, then `$PY $S/studio_prep.py <id> --rest --allow-long` in the background (the flag does no harm once `choices.gate` is `long`), then step 1 as usual (transcribing takes a while). `chat`: nothing to do in the Studio. The creator pastes `Find the best clips in "<title>" with the coaching call clips skill` (or YouTube clips) into a Claude Code chat; that chat finds the project by its title and runs `coaching-call-clips` / `youtube-clips` on its `source` (see "Two ways to edit" above), and the clips are reviewed in **Edit Review** (port 4190), not here. If that skill isn't installed, say so. `remove`: nothing (the project is in the Trash; their video file isn't touched). |
| `videos` `version` (`from`) | The creator made a new version of an edit: project `<base>-vN` (`<base>` = the `from` id with any `-vN` ending dropped, so `x-v2` makes `x-v3`; the next free number; title "... (vN)") with that video's transcript, cut, choices, faces and B-roll options copied; style, cut and look are ready, preview waiting. Nothing to prepare: its presses follow as usual, and `studio_media.py` runs again at `cut` `next` (a new id has its own media folder). The brief's `EARLIER CHANGES` lists what the creator changed by hand on the old preview (direct edits and notes): make them again in this build unless a choice now replaces them. |
| `videos` `removed` | The creator removed that video (its folder is in the Trash) while it still had presses you hadn't read, or while you were working on it. Nothing to do: forget that project. Drop whatever you had planned or queued for it, and skip its earlier presses in the same wake-up (their brief says `REMOVED`). Never recreate its folder; a later video may get the same id. |
