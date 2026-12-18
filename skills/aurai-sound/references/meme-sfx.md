# Meme sound effects: what each one is for, where it lands, how loud

the owner 2026-11-29: "what we need in our clip is those meme sound effect ... so our clyp editor can edit it and use it."
102 CC0 sounds, `library/sfx/meme-*.wav` (folder `Meme SFX 2026-11-29`), each in a `meme-*` pool of `library/sfx/sfx-roles.json`
with its moment, level, tags, source and licence. Built by `.claude/skills/aura-library/scripts/meme_sfx_import.py`.
Licence: CC0 (public domain): fine for client and buyer videos, no credit needed. Never Epidemic Sound.

These pools are not in the automatic pick (sound_pairs.py AUTO_POOLS), so templates that don't do memes never get them.
Use them in comment-card, meme-voice, reaction, gaming, stream and funny talking-head edits, when the template's own sound rules
allow meme sounds (sound rules stay per template, memory feedback-sound-rules-per-template).

## How to find one
- In the editor: Sound tab, "Your own", search `meme` (or `meme fail`, `meme boom`, `bruh`...). The file name says what it is.
- From a plan: `$AS search "<what happens on screen>" --style <style> --types sfx` (asset_search.sh). Describe the MOMENT
  ("he slips and falls", "the twist reveal, shocked face") and the meme sounds rank first. All are `cleared`.
- In a cue: `meme_sfx_import.py --cue <name> <t>` prints it, e.g. `{"t": 12.4, "kind": "payoff", "file": "@@CLYP_HOME@@/library/sfx/meme-boom-drama.wav", "heard": 2.2, "under": -9.6, "anchor": "start", "why": "..."}`.

## Where it lands (from viral meme/gaming edits and editor guides, studied 2026-11-29)
1. **On the payoff frame, never before it.** The sound is the laugh: it goes where a real laugh would, at the end of the
   thought, on the frame of the fail/hit/scare, or on the first frame of the cut to the reaction face. Line the sound's own
   first spike (its peak for booms) up with that frame, then try it 1-2 frames earlier if it feels late.
2. **Three landing spots:** (a) right as the last word of the line ends (verbal joke, roast, one-liner); (b) the first frame of
   the reaction face / freeze-frame; (c) after a half-second of silence (deadpan, the slow realisation). Never mid-word.
3. **One sound per joke.** A boom + a scratch + a laugh on the same moment kills it. Pair only on purpose (see combos).
4. **Space them.** Comedy/meme edits: at most one meme sound every 3-5 s, fewer in slow parts. The biggest sound (vine boom,
   airhorn) is saved for the biggest moment, once or twice a video, or it stops meaning anything.
5. **The real laugh wins.** If the person on screen is already laughing or screaming, their sound is the payoff: add nothing,
   or only a crowd/laugh tail after it.
6. **Match the meaning, not just the energy.** Sudden twist = boom / dun dun dun. Fail = sad trombone / buzzer / game over.
   Awkward = crickets / silence. Dumb move = bonk / clown horn. Win = airhorn / tada / crowd cheer. A clashing sound reads random.
7. **Cut the music for the big one.** Duck or stop the song for a beat under the boom / record scratch; a record scratch IS a
   music stop, so cut the bed on its frame.
8. **Peak beats only** (memory feedback-peak-beats-meme-edits): a meme sound goes on a real peak. If the beat has no payoff,
   fix the beat; a sound doesn't rescue it.

## How loud (counted in loudness, like Clip Finder's meme library)
House rule: SFX sit 1-8 dB under the voice. For meme sounds that means the sound's LOUDNESS sits that many LU under the
voice's (pool `under_voice_db`, `"level": "loudness"`). The files are levelled alike (loudest 400 ms at -14 LUFS, peak
<= -1 dBFS).
**Put each file's `cue_under` on the cue as `"under"`, and its length as `"heard"`.** sound_pairs.py places a sound's PEAK
under the voice's mean, which is right for clicks and pops but leaves a meme sound 15-18 LU under the voice (tested
2026-11-29: a boom at under 1 came out 17 LU under, barely there). `cue_under` converts the pool's loudness number into
that mixer's terms (it is usually negative, that's expected). Easiest: `python3 .claude/skills/aura-library/scripts/meme_sfx_import.py --cue boom-drama 12.4`
prints the whole cue line. Tested on a scratch mix: boom 1.2 LU under the voice (target 2), bruh 3.5 (3), sad trombone 3.0 (3),
whole mix peak -1.1 dBFS.
- 2 LU under (the payoff itself): meme-reveal, meme-scare
- 3 LU: meme-drama, meme-fail, meme-hit, meme-stop, meme-voice, meme-win
- 4 LU: meme-punchline, meme-cartoon, meme-gross. 6 LU: meme-crowd, meme-laugh (longer, they sit behind)
- 8 LU: meme-awkward (crickets is a quiet joke), meme-tension (heartbeat, drum roll, alarm under a build; cut dead on the payoff)
- Never louder than the punchline line itself. Nobody should miss a word because of a meme sound.
- Picked or swapped by hand (Edit tab "Your own", a live add, the Visuals step's Sound tab), a meme sound plays at its own
  `cue_under` and full length, in the render and in the Edit tab's live preview (sound_pairs.py `filelevels()`, stems.json
  `fileLevels`; the owner 2026-11-29 "Yes, fix the mixer"). Test: a hand-added bruh went from 20.6 LU under the voice (cut to 0.5 s)
  to 3.5 LU, a hand-picked trombone from 11.3 to 3.0.

## Only on a real moment, never at random
the owner 2026-11-29: "make sure the edit system doesn't put those meme sounds randomly, only if it's needed, like awkward, funny
moments". Meme sounds are never an automatic pick (not in AUTO_POOLS, KEY_POOLS or any kit). A plan cue or a
`work/sound-draft.json` moment that names one must say the moment in its `why` ("awkward silence after the joke", "he
fails the shot", "the twist lands"), and two sit at least 3 s apart. The mixer (`meme_gate`) leaves out any that doesn't and prints why.
A plain "a card lands" or "the payoff" is not a meme moment. What the creator picks by hand always plays.

## The pools
| pool | moment | sounds |
|---|---|---|
| meme-reveal | the twist / reveal / punchline lands, cut to the shocked face | boom-drama (vine boom), boom-bass-reverb, boom-sub, boom-cinematic, boom-explosion, anime-impact, thunder |
| meme-drama | the realisation, a betrayal, a dark twist | dun-dun-dun, horror-realisation, shock-stab, piano-chord-dramatic, gong |
| meme-tension | the build right before the fail/reveal | heartbeat, drum-roll, falling-whistle, piano-tension, alarm-nuclear, siren-air-raid |
| meme-scare | jump scare, monster lunges at the camera | jumpscare, scream-horror, scream-male |
| meme-fail | fail, loss, wrong answer, plan collapses | sad-trombone, horn-fail, tiny-violin, error-buzzer, wrong-buzzer, wrong-answer, game-over-8bit, error-8bit, glass-break, toilet-flush |
| meme-hit | contact frame of a hit, fall, dumb move | bonk, bonk-short, punch, punch-cartoon, slap, metal-pipe, metal-pipe-drop, metal-hit-cartoon, body-fall, whip-crack |
| meme-stop | everything stops / freeze / swear | record-scratch-short, needle-skip, camera-snap (freeze-frame), censor-beep |
| meme-punchline | a corny joke or one-liner just ended | rimshot, ba-dum-tss |
| meme-awkward | awkward silence, a dead joke, a cringe stare | crickets, awkward-tag, yawn |
| meme-laugh | a roast or a ridiculous moment (after it, never over a line) | laugh-sitcom, laugh-small-crowd, laugh-awkward, laugh-haha, laugh-cartoon, laugh-evil (villain plan), baby-giggle |
| meme-crowd | an imaginary audience reacts | crowd-cheer, crowd-roar, crowd-ooh (flex), crowd-aww (pity), crowd-boo (bad take), crowd-gasp (shock) |
| meme-voice | a one-word comment in the gap after a line | bruh, oof, huh, what, nope, uh-oh, wow, wow-male, gasp, kids-woah, kids-yay, kiss |
| meme-win | a win, clutch, flex, glow-up | airhorn, airhorn-blast, tada, fanfare-win, jackpot, cha-ching, coin-8bit, power-up, ding-correct, correct-answer, angel-choir, angel-reveal, boxing-bell |
| meme-cartoon | cartoon physics on screen | boing, cartoon-fall, slide-dizzy, slide-whistle-up, cartoon-run-slip, zip-quick, pop-cartoon, clown-horn, squeak-toy, bike-horn, sparkle, whoosh (whoosh only when the template allows it) |
| meme-gross | toilet humour the words or picture point at | fart, burp |

## Combos that work (one moment, used on purpose)
- **Damage sting:** punch on the hit, dun-dun-dun right after (Clip Finder's Dead Last edits).
- **Vine boom freeze:** freeze-frame + camera-snap on the freeze, boom-drama on the same frame, 1.2x punch-in.
- **Bro dipped:** zip-quick (or whoosh) as he leaves frame, cartoon-fall if he trips.
- **Record stop:** record-scratch-short as the music cuts, then silence or crickets, then the next line.
- **Fail chain:** falling-whistle under the build, cut dead into body-fall or glass-break, sad-trombone after.
- **Win:** airhorn on the clutch frame, crowd-roar tail 4 dB under.

## What's not here, and why
The famous originals (the vine boom recording, "emotional damage", "FBI open up", the Taco Bell bong, Spongebob cards, the
Wilhelm scream) are copyrighted clips or of unknown origin, so they're left out; the sounds above are CC0 look-alikes that
do the same job. Six candidates were dropped for unclear origin (see `meme_sfx_sources.json` "dropped").
