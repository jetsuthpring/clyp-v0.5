---
name: aurai-sound
description: the owner's default sound for every Clyp edit, in every template - Skytan-style sound pairs (a matched sound for each kind of motion, about half the motions silent, a chime on each step, one rise into the one reveal, a ding on the payoff) and a music bed with moves, mixed over the template's own picture. Use whenever a Studio preview, a note round, a sound edit (mix, sfx-mute, sfx-add) or a final/export is built, whenever a template's skill reaches its sound-effects or music step (mix.py, add_sfx.py, add_music.py, sfx_mix.py, a kit's own mixer), and whenever anyone asks about sound effects, SFX or music on an edit. Replaces only which sounds go under the picture; never edits the engine's pack.
---

# AURAi sound (Skytan pairs) in Clyp

the owner, 2026-11-08, after an A/B test on raw yap 2 (the engine's Business Short Form sound against Skytan's rules on the same
picture and song): "sky tan sound rule is better", then "Yes, make default". This is the sound of **every** edit now, in
every template. the engine's pack stays exactly as shipped: the template builds the picture and its timeline as it always does;
only the sound laid under that picture comes from here.

`S=@@CLYP_HOME@@/.claude/skills/aurai-sound/scripts/sound_pairs.py` (run with `source
@@CLYP_HOME@@/studio-env.sh` first, like every Studio script).

## The rules (from AURAi research/skytan-study-2026-11-08.md, 15 reels measured)
- **One sound per kind of motion**, on its frame: a card or screen slides in = soft air swoosh; a pill, label or verdict
  appears = tonal pop; a list row lands = bright tick; a number counts = short tick train; a new step or section = soft
  chime 80 ms before the word (3 a reel at most); **the one** big reveal = a rising sweep peaking on its frame, with the
  music's low end cut for 0.4 s before it and a 2 dB lift after; the final payoff = a bell ding with the music pulled out
  under it.
- **About half the motions are silent**: highlights, glows, fills, text builds, holds. **Camera moves and layout switches
  are silent** (a plain cut never gets a whoosh). A card and its contents landing together get one sound.
- **Level** (the owner 2026-11-08: "a bit too low", raised 3 dB): sounds peak 3 dB under the voice's mean (document lines, counts and the rise 5, the payoff ding 2). Each kind rotates through a few files from our imported library (library/sfx). Density 6 to 24 a
  minute, at least 0.3 s apart.
- **Music**: about 15 dB under the voice (raised from 19, the owner: "a bit too low"), from our imported library (library/music), quiet until the beat comes in (2.4 s before the first step, between 2 and 3 s),
  then the moves above, 1.5 s fade out. **No clicky songs**: a beat whose hi-hats click through under a voice is out
  (the owner: "im hearing that clicking sound every sec"). `$S songcheck <song> --start <s>` must PASS.

## Sound rules (the owner 2026-11-23, from the sound lessons: "start adding it to our system")
Every template, both apps, on top of the rules above. Which sounds a template uses, a signature set and whether a song has
lyrics stay each template's own (the owner: "its gonna be different template by template").
- **Why sound is there**: it confirms a movement (a card lands and you hear it land), it tells the eye where to look, and it
  gives the video rhythm on its key moments even when the voice is calm. A sound needs a reason tied to what is on screen;
  not every movement gets one.
- **The sound matches the object**: a phone sounds like a phone, typing like a keyboard, a pen like a pen, paper like paper
  (`$S choices <kind>`).
- **One sound per group**: five cards landing one after another, a list being checked, lines being written = one sound, on
  the first. **Never the same sound twice in a row**: a sound of the same kind within 0.8 s of the last one is dropped.
  `$S plan` does both (`SAME_GAP`); so do the templates with their own sound plan (Premium Talking Head, Modern Classic,
  Framed Keywords, Minimal Cards).
- **Variety**: two or three versions of each sound, used in turn, never the same file over and over (the lesson's mistake: a
  pen sound on every check mark).
- **The voice is king**: every sound and the music sit under the voice, never on top of it.
- **A missing sound**: describe it in one line, then generate it (ElevenLabs sound effects) or take it from a library with a
  clear licence (Epidemic Sound), and add it to `library/sfx` and its pool in `sfx-roles.json` so every edit can use it.
- **Music is a quiet bed**: very low under the voice; if you notice the music, it's too loud. It dips while the voice speaks
  and comes back up a little in the pauses (the mix's dip). Simple and steady: not epic, not sad. One cue per emotion stays
  (never one song for a whole vlog).
- **Rights**: never a song taken from the radio, YouTube or streaming: a licensed library or a tool that gives commercial
  rights. Keep the licence in the video's folder: `review/licence.json` `{"music": "<where it's from and its licence>"}`
  (`studio_qa.py` `licence` warns without one).
- **Trending audio** inside Instagram or TikTok is worth testing on a trial reel, but it can hide the voice: check the voice
  is still clear.
- The render checks: `studio_qa.py` `sfx-check` (same sound within 0.8 s fails; the same kind right after itself, one file
  over 40 % of the time, or more than 46 a minute warns) and `end` (no sound after the last word but the music's fade).

## How to build the sound (every preview, note round and final)
1. **Let the template build its picture as it always does**, but take the render from **before its sound step** (no
   sound effects, no music):
   - Business Short Form and other `kit.py` builds: the `(... - no SFX).mp4` master `09_render.sh` writes. Skip `mix.py`.
   - Templates that call `add_sfx.py` / `add_music.py`: the render before those two. Skip them.
   - Templates with their own mixer (`seven-phase-reel` mix.py, `word-morph-reel` sfx_mix.py, `word-swap`,
     `line-by-line`, `cinematic-type-reel`): the picture render before the mixer. Skip the mixer.
   - Every other step of the template (its events list, its `sfx.json`, captions, QA) stays exactly as its skill says.
2. **Plan**: `python3 $S plan <project> --events <the build's events list> --reveal <t> --payoff <t>`
   - Pick **the reveal**: the frame where the video's biggest claim or result lands (one only). Pick **the payoff**: the
     final verdict word (e.g. "winner", "that's it"). Leave either out when the video truly has none.
   - It reads the events (what lands when), the cut's words (steps) and a kit's `sfx.json` (list rows, document lines,
     counts). Read every printed cue; fix `work/sound-plan.json` by hand where a cue is wrong (a sound on a plain caption,
     a missing verdict pop). Never more than one reveal and one payoff.
   - **The whole library is yours to pick from, one cue at a time** (the owner 2026-11-21, the Drive pack: "so we got more option
     to use"). **The automatic pick already uses the newest sounds** (the owner 2026-11-21: "make sure our editing system is using
     our new latest install sfx/sound as well not just using old one"): a cue with no `file` rotates through its kind's role
     pools in `library/sfx/sfx-roles.json` (`AUTO_POOLS` in sound_pairs.py): the Drive pack (`ds-*`) first, then the kind's
     proven files, then the rest of the pool, each at its pool's level and landing by its own peak. A new pack added to those
     pools is used with no code change. Whoosh, swish and riser pools stay out unless the reference uses them: set
     `"whoosh": true` in the plan, or write them in `work/template-study.md`'s `REFERENCE SFX:` line. When what is on screen at a cue's word has a truer sound in the
     library (a phone notification lands = `notify`, a glitch text = `glitch`, a photo snaps on = `card-land`, a screen
     powers off = `drop`), `python3 $S choices <kind>` lists the sounds that fit (`--new` = only the Drive pack). Put the
     one you pick on that cue: `"file": "<path>", "anchor": <the printed anchor>, "why": "<what is on screen at that word>"`.
     The printed anchor keeps the sound on the word: "peak" for a swell (whoosh, riser, power-down) so its loudest moment
     lands on the word, "start" for a hit or a run. A pick with no reason tied to the line stays out (CLAUDE.md). Ambience
     (city, rain, office, wind) only under a scene that shows that place, very low, never as a cue sound.
   - **Meme sounds** (the owner 2026-11-29: "what we need in our clip is those meme sound effect"): 102 CC0 sounds,
     `library/sfx/meme-*.wav`, pools `meme-reveal`, `meme-fail`, `meme-hit`, `meme-voice`, `meme-win`... in sfx-roles.json.
     NOT in the automatic pick: use them only where the template does memes (comment-card, meme-voice, reaction, gaming,
     stream, funny talking head) and its own sound rules allow them, by naming the file on the cue with its `cue_under` as "under" (`python3 .claude/skills/aura-library/scripts/meme_sfx_import.py --cue <name> <t>`
     prints the cue: fill its `why` with the funny or awkward moment, or the mixer's `meme_gate` leaves it out; at most one
     every 3 s, never at random; a meme sound picked by hand plays at its own level). What each is for, where
     it lands (on the payoff frame, one per joke, 3-5 s apart) and how loud: `references/meme-sfx.md`.
   - **Every sound comes with suggestions** (the owner 2026-11-27: "give us a suggeston varaiton of sound effect that it use, so
     that we can pick the ones taht we like, or choose our own from libary, like we do on visual"). `mix` saves, for each
     sound it places, Claude's pick with its `why` and 2-3 other sounds in `review/stems/stems.json` `suggest`
     (`{t0, kind, file, why, opts:[{file, name, why, src, new}]}`). The Edit tab shows them as "Suggested for this moment"
     at the top of "Change this sound", above the library: listen, Use (swaps live), or put Claude's pick back. The order:
     the template's own other version of that sound first (its kit stays its signature), then the groups the cue's `why`
     points at (a photo snaps on = shutter, card-land), then the kind's own groups, the Drive sounds (`ds-*`) before older
     ones, rotated so neighbouring cues of one kind get different options. Only sounds whose loud part lands inside the
     kind's kept length are offered, and whoosh / riser only when the reference uses them. So write a real `why` on every
     cue: it is the reason shown to the creator and it steers the suggestions.
     The same suggestions come first on the **Visuals step's Sound tab**, before the build (edit-studio SKILL.md "Sound, on the
     Visuals step"): `python3 $S moments <project>` writes `work/sound-moments.json` (the preview's sounds once it is built,
     else Claude's `work/sound-draft.json`, else one moment per Visuals slot and the hook), and `mix` plays the creator's
     picks from `choices.json` `sfxPicks` on the built sound nearest each one's time.
     **Newer sounds win** (the owner 2026-11-27: "pay attention to those newly added sfx sound from old ones cuz those are
     better"): the automatic rotation puts the Drive sounds first and moves any sound whose peak falls outside what the cue
     keeps to the back, so a new sound never lands late on the word.
3. **Song**: `choices.json` `sound.track` when it is a path (the creator's pick: never change it, but if `songcheck`
   FAILs, say so in `preview.json` notes). `auto`: pick with asset-search (`$AS music <project>`, or the music library's
   profiles) a song that suits the video and PASSes `songcheck`; its start = the profile's `start_for`. Music off = no `--song`.
4. **Mix**: `python3 $S mix <project> --video <render from step 1> --out <the template's usual "(... - with music)" or
   final file> --events <the build's events list> [--song <file> --start <s>]`
   - It honours `choices.json` sound (sound effects off, music off, `sound.mix`, "leave my voice as recorded") and every
     sent or done `mix`, `sfx-mute` and `sfx-add` edit. It levels the voice like `mix.py`.
   - It writes `<out>.events.json` (the events with one `sfx` record per sound), `review/music.json` and the
     `review/mix_applied.json` receipt.
   - It also saves `review/stems/` (voice, sound effects and music apart, at "as designed", plus the pause map the dip
     follows) for the Edit tab's **live mixer**: the creator moves Voice / Music / Sound effects / the dip and hears it at
     once, without waiting for a render (the owner 2026-11-09: "for sound effect, music volume adjustment i can just increase
     decrease and hear the volume instantly"). Since 2026-11-10 every sound change is live (see **Live sound** below).
   - stems.json also carries each sound effect's own file, time and level (`cues`), the music's moves (`music.env`), the
     voice mean, the kinds table, `liveRev` (the live-sound.json revision this mix used) and `args` (this mix's own
     arguments, for `bake`). Older stems: `python3 $S livecues <project>` adds them (the app runs it by itself).
5. **Finish** as the engine's protocol says, with the mixed file and our events:
   `studio_finish.py <project> --video <the 720 preview of out> --events "<out>.events.json" --music "<song name>" ...`
   (for a final: `--final`). Then `python3 $S stemcheck <project> <that 720 preview>`: it lines the stems up with the
   finished video's loudness (PASS when what is left over sits more than 20 dB under the video; the live mixer only works for the
   render whose name stems.json carries, so run it on the file `preview.json` points at). Look at the sheet, then
   `studio_state.py <project> set preview ready`.
   - An older render with no stems: `python3 $S mix ... --stems-only` (same arguments as its mix) writes only the stems.

## Live sound (Clyp's Edit tab, the owner 2026-11-10: "can we make the timeline live?")
Every sound change on the Preview timeline is **live**: swapping the song, removing, moving, swapping or adding a sound
effect, and the Voice / Music / Sound effects / dip sliders. The creator hears it at once (the player plays the stems and
each sound on its own) and it is saved to the project's **`live-sound.json`**, not to edits.json: it never counts as an
edit waiting for "Send edits", and you get no handoff line for it.
- `live-sound.json` = `{rev, mix: {voice, music, sfx, duck}, song: {path, name}, musicOff, sfx: {"<t0>": {off: true} | {t: <new t0>}, gain, file},
  add: [{t, file, name, kind, swapOf, gain, r}]}`, the whole sound as the creator set it. `gain` = one sound's own volume
  (dB on top of the level the mix gives it; the "This sound" slider on a clicked sound). The mix writes it on the cue as `lg`
  (and `addId` for a sound added live) so the player knows what the render already has. A sound added live with its own
  file takes no turn in its kind's file rotation, so the sounds after it keep the files the creator heard.
- `mute: {voice, music, sfx}` (each `true` or absent) = a whole track muted from its name on the timeline (the owner 2026-11-21:
  "like capcut or davinci ... it mutes the entire video, until export if we toggle it off"; the Video and Voice rows both mute
  `voice`). `mix` leaves a muted part out of the mixed file (preview, note rounds, the final) at the level the whole mix would
  have had, and still writes all three stems, so turning it back on is heard at once. Never drop or re-add sounds for it.
- **`mix` reads it every time**, on top of `choices.json` sound and the sent/done sound edits, so every preview, note round
  and final honours it with no extra step. Never clear or edit it yourself; it is the creator's.
- **An export (or approve) when only the sound changed since the preview** (`review/stems/stems.json` `liveRev` is older
  than `live-sound.json` `rev`): no new picture. `python3 $S bake <project>` mixes again with the arguments the last mix
  saved, puts the new sound on the preview file and runs stemcheck; then export from that preview as the protocol says.
  If the stems have no `args` (made before 2026-11-10), run step 4 by hand once on the same no-sound render.
- Visual, caption and cut edits still come as edits through "Send edits", as before; build them as usual (the mix still
  reads `live-sound.json`, so the creator's sound stays).

## Sound edits from the Edit tab
Older projects may still have sent `mix` (sliders), `sfx-mute`, `sfx-add` edits (the app now makes these live instead): no new picture. Run step 4 again on the same no-sound render, then step 5 with a
`--change` line, then `edit-done` as the protocol says.

**Swaps from AURAi's pickers** (the owner 2026-11-08: "when i click the sound effect and the music, beside it should pop up the
selection"). Clicking a sound or the music bar in the Edit tab opens a list from our library to listen to and pick from:
- **A swapped sound** arrives as a pair: `sfx-mute` on the old sound + `sfx-add` at the same `t` with
  `to: {file, name, swapOf, kind}`. The mixer plays the new file at the old one's time and level. Nothing to decide.
- **A swapped song** arrives as a `mix` edit whose `to` carries `song` (its path) and `songName` (the brief prints it as
  "the sound mix: song ... dB"; the dB on those two keys mean nothing). The mixer uses that song, from the library
  profile's start, over `--song`. Run `songcheck` on it; if it FAILs, still use it (their pick) and say so in the change line.
- Both are ordinary edits: answer them with step 4 and 5 and `edit-done`, like any sound edit.

## Montage: the reference's audio, as is (the owner 2026-11-13)
The `montage` template is the one exception to everything above. Its music is ALWAYS the soundtrack of the reference the
creator pasted, laid at frame 0 at its own level, untouched: no song pick, no `songcheck`, no sound pairs, no SFX, no
music moves, no clip sound. `montage/scripts/04_build.py` copies the reference's audio stream and writes
`review/stems/` (music = that audio); `montage/scripts/05_check.py` fails on any offset or level change. Do not run
`sound_pairs.py plan/mix` on a montage (it would measure a voice that isn't there and add moves).

## Never
- Never edit the engine's pack files to change sound. Never add a whoosh on a plain cut or a sound on a camera move.
- Never use more than one reveal rise or one payoff ding in a video.
- Never ship a song that FAILs `songcheck` without saying so.

## Where it came from
- A/B test files: `@@CLYP_HOME@@/compare/skytan-sound-test/` (A the engine's sound, B Skytan's).
- The first project made with it: raw yap 2, Preview v3 (`work/sound-plan.json` there is a worked example).
