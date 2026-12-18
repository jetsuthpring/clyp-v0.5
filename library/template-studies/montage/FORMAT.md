# Montage — format study

Five references from the Content Formats library entry `magnet/montage` (5 examples), copied from the local media folder
into `refs/`: **9abdd56c** (14.5 s, 9:16 canvas with a letterboxed 16:9 picture, 30 fps, "pov:" line), **e681a0cd**
(10.8 s, 16:9, 24 fps, spoken mood line then a beat), **c6038909** (6.1 s, 16:9, 23.976 fps, sung lyric lockups),
**de61b20e** (13.1 s, 16:9, 30 fps, one-word rap captions), **7e12b63c** (17.9 s, 16:9, 24 fps, travel catalogue, "REC" card).

Method: material per video (every source frame numbered, cut scores, librosa beat/onset grid, cut-vs-beat table, lyrics
through stt.py) in `material/`; pass 1 (one agent per video, `study/pass1/`); pass 2 (six specialists across all five:
`study/pass2/cut-to-beat.md`, `shots-arc.md`, `look-speed-fx.md`, `text.md`, `sound.md`, `hook.md`); this synthesis.
Reference frames: `review/contact-sheet.jpg` (one frame from the middle of every shot, all five videos).

Frame numbers are 0-based source frames ("n51" = frame 51 of that file). "+" offsets = the cut lands after the sound.

**Independence warning.** c6038909 and e681a0cd show the same rooms (the same white curved desk from above, the same
night-skyline laptop window: c6038909 n4 vs e681a0cd n150). They are probably one creator. A pattern seen only in those
two is marked **NOTE+**, not a rule.

---

## 0. the owner's rules (his words beat every measurement here)

From `study/OWNER-NOTES.md`, 2026-11-13:

1. **This format works by replication.** The user hands in ONE reference montage they want to copy, plus their own
   clips. The study's job is to make the editor understand montages well enough to read any reference and rebuild it.
2. **"For montage u have to always use the reference video music that the user has given, and try to match the exact
   style but with our clip/b roll."** The soundtrack is always the reference's own audio. The edit copies the reference's
   exact style. Only the pictures change, to the user's own clips.
3. His description: "fast-paced B-roll, with hard clip transitions, and go with the music beat." Checked in §2: true
   for the body of every montage, with three corrections (the opening is slow, a few transitions are flashes, and "the
   beat" means the drum hits and the song's sections more than an even grid).
4. **Canvas = the footage's ratio** (the owner, 2026-11-13, answering "reference's frame or footage's ratio?": "Footage's
   ratio"). The edit is made in the ratio of the user's clips, whatever the reference's frame is: a 16:9 reference with
   vertical clips becomes a 9:16 edit, and vertical clips are never rotated, boxed or letterboxed to fit a 16:9
   reference. Everything else (timing, effects, look, text) is still copied; positions and sizes carry over as shares of
   the picture. A reference's letterbox (9abdd56c's 16:9 strip in a 9:16 canvas) is part of its frame, so it is not
   forced onto footage of another ratio.
5. **The cut count always matches the reference** (the owner, 2026-11-13, asked whether Clyp may drop loose cuts when the
   user has fewer clips than the reference has shots: "No, repeat clips"). Every reference cut is kept, the loose
   "filler" cuts too. With too few clips, clips are repeated: a different moment of the same clip first, then the same
   moment again, spread apart in time.
6. **Heard words on screen stay exactly as the reference shows them** (the owner, 2026-11-13, asked whether to keep the
   reference's on-screen lyrics: "Keep exact words"). When the reference writes its lyrics or spoken line on screen, the
   edit shows the same words, in the same order, on the same frames, with the reference's own spellings and rewrites
   ("$10,000" for a sung "10K"). They are never left out or reworded.
7. **The reference comes in as a pasted link** (the owner, 2026-11-13: "the user gonna paste the referecne video link so make
   it available to paste"). The Montage template asks for one thing besides the user's clips: a box to paste the
   reference video's link (Instagram, TikTok, YouTube, or any link `yt-dlp` reads). Clyp downloads it itself (§6 Step 0);
   an uploaded file is the fallback when a link will not download.
8. **No translation: copy the reference's words as they are** (the owner, 2026-11-14, after a Burmese pov line was proposed:
   "montage doesn't need Myanmar translation. just copy the reference video"). A Burmese user's montage keeps the
   reference's own words and language on screen. Nothing is written in Burmese for it.

Because of rule 2, the reference's cut map lands on the same audio timeline **frame for frame**. Everything in this
file serves two jobs: reading a reference exactly (§5, §6) and choosing the right user clip for each of its slots (§7).

---

## 1. What a montage is, in one paragraph

A 6–18 s piece of B-roll with no talking, carried by one continuous stretch of a song. It opens slow: a held or
restless shot, often with one line of text, over a thin part of the song with the bass held back. On the drop (the
first full bass hit) the strongest picture in the video arrives on that exact frame, often through a white flash, and
from there hard cuts ride the drum hits in sections that alternate fast and slow. When the song stops, the picture
stops. It ends either on a held calm shot fading out with the music, or on a hard stop that loops straight back to
frame one. Each video has one base colour look, one text style (or none), and no sound but the song.

---

## 2. The rules (each seen in two or more videos)

### Structure and energy

- **The opening is the slow part; the speed lives after the drop.** The longest shot of every video sits in its first
  21 % (9abdd56c 52 f @ 0.00; 7e12b63c 28 f @ 0.00; e681a0cd 41 f @ 1.42; de61b20e 46 f @ 2.60; c6038909 34 f @ 1.29).
  *Why:* the viewer needs one readable beat to learn who and where before the speed starts; fast only feels fast
  against slow. This is the main correction to "fast-paced": none of the five openings is fast-cut.
- **The bass is held back and its return is the drop** (9abdd56c @ 1.68, +43 dB low band; de61b20e @ 4.10, +29 dB;
  7e12b63c @ 4.0 click / 4.3 bass, +24 dB; e681a0cd @ 5.78, +16 dB). Exception: c6038909 (6 s lyric clip) has no drop
  and rides one vocal arc instead. *Why:* the drop only hits if the low end was missing before.
- **The drop gets the headline picture**, the one image that states the claim: a status object (9abdd56c @ 1.73 cars in
  a garage; 7e12b63c @ 4.08 a wide lot of colourful cars), proof (de61b20e @ 4.13 a revenue screen on the word
  "numbers"), or a transformation (e681a0cd @ 5.83 the same desk, now lit). It contrasts with the shot before by a
  brightness swing of 40+ levels or a white flash (9abdd56c 149→50 + flash; e681a0cd 153→48; 7e12b63c flash).
  *Why:* the hook asks a question and the drop answers it in one picture; the change in picture makes the change in
  sound visible.
- **Pace changes by section, not as a steady speed-up.** Median shot length per quarter (frames): 9abdd56c 22/12/15/22;
  de61b20e 13/17/11/10; 7e12b63c 11/6/16/7. Only e681a0cd speeds up steadily. *Why:* cut speed follows what each
  section does: a line to read (≥2 beats), a proof to register (~1 beat), a chop (a hat's length).
- **Silences get the stillest picture, and the restart gets a cut.** 9abdd56c silence 4.70–4.88 → 3-frame true freeze
  n143–145, restart cut n146 on the kick (+0.1 f); 7e12b63c dropout 15.1–15.8 → near-still sea, restart cut n383;
  e681a0cd muffled pause 3.1–4.9 → freeze frames n75–104. *Why:* when the sound stops the picture stops too, so the
  restart lands like a second drop.
- **Something comes back.** The same clip (de61b20e crowd @ 0.00 and 11.50), the same place at both ends (7e12b63c palms
  @ 0.0 and 17.33; 9abdd56c waterfront @ 0.0 and 13.23), or the same framing changed (e681a0cd desk dark @ 0.29 → lit @
  5.83). *Why:* a return turns loose B-roll into "one life" and makes the loop replay cleanly.
- **The last shot is longer than the one before and calm or emotional** (9abdd56c 38 f vs 22; de61b20e 17 vs 8;
  7e12b63c 13 vs 5; c6038909 19 vs 10).

### Cuts and the music

- **Cuts ride drum hits (kick/808, snare, fills, hats), not an even metronome.** 9abdd56c follows its syncopated
  3+3+4+6 kick: kick within ±1 f for 52 % of cuts against 8 % by chance, 100 % within ±2 f in its pure kick phrases;
  de61b20e drop: snare within ±2 f for 88 % (chance 34 %); 7e12b63c final chop: every cut within ±0.6 f of a hat.
  Strictly "on the beat grid" beats chance clearly only in 9abdd56c. *Why:* the viewer feels the hit, not the grid.
- **A cut placed on a hit sits on the frame of the attack or the one after: −1.1 to +1.1 f** (9abdd56c twelve kick cuts
  −1.1…+1.1; de61b20e @ 4.133 +1.1; e681a0cd @ 9.792 +0.3).
- **The drop transition's first frame lands within −0.6 to +1.1 f of the drop** (9abdd56c flash n51 +0.8; e681a0cd
  n140 +1.0; de61b20e n124 +1.1; 7e12b63c flash n95 −0.6). Never more than a frame early.
- **Flash and negative transitions are timed by their white/negative frame; the new picture lands 1–3 f later**
  (9abdd56c n51 → n52; 7e12b63c flash n95 → picture n98; e681a0cd negatives n173 +0.4, n206 +0.9).
- **Not every strong hit gets a cut** (only 25–58 % of each song's 12 strongest hits). A shot that carries a line or a
  breath is worth more than one more cut; uncut hits sit inside held shots or get an in-shot effect instead (9abdd56c
  7.26 and 12.06; 7e12b63c break box steps 12.25/12.46/12.63).
- **Chops are 2–6 f shots on the fastest drum layer**, either one per hit (9abdd56c snare fill 4.06/4.26/4.48, cuts
  +0.6…+1.1; 7e12b63c final chop) or a fixed frame cadence that drifts against the hats (7e12b63c drop chop, steady 4 f;
  de61b20e background swaps every 1–2 f). They never appear in held text stretches.
- **Where words are heard, cuts often follow the words, not the beat**: lyric-led (c6038909 cuts 0–3.5 f before sung
  lines; de61b20e build, each cut on a sung word) or voice-led with no pulse (e681a0cd intro, cuts in the pauses).

### Transitions, look and speed

- **Hard cuts carry it: 79 % of all 112 cuts are plain hard cuts, 85 % counting whip-linked ones.** Effect transitions
  (15 %) sit only on the biggest hits: the drop (9abdd56c n51, 7e12b63c n95), the hardest snares (e681a0cd n173, n206),
  a line start or 808 hit (de61b20e n304, n368). the owner's "hard clip transitions" holds.
- **The white flash is the main effect transition**: 1 frame (9abdd56c n51, de61b20e n304) or 3 frames, outgoing
  blown then white with the next shot ghosted (7e12b63c n25–27, n95–97). Whites are kept below clipping in 4 of 5 so
  the flash is the brightest thing on screen.
- **Negative/invert frames go only on sharp percussive hits, 1–2 frames each** (e681a0cd n173, n206 ±0.1 f; 7e12b63c
  n303 −0.2 f; de61b20e solarise n360 +0.2 f).
- **Whips link two shots into one gesture: a whip-out is answered by a whip-in** (7e12b63c n107→109, n392→394;
  e681a0cd n189–196 → n218–220). Whips, flashes and negatives are silent: no whoosh in any video.
- **One base look per video; no regrade at the drop** (the drop gets a short event instead). Looks seen: natural muted
  (9abdd56c), dark neon with a matte black floor (c6038909), dark moody with capped whites (e681a0cd), punchy saturated
  with crushed blacks (de61b20e), faded film with lifted blacks, green shadows and warm highlights (7e12b63c).
  Black-and-white is always a 1–10 frame event, never a look (9abdd56c n47–56; 7e12b63c n399–402; de61b20e n135–147).
- **Brightness swings hard from shot to shot on purpose** (luma jumps of 50–120 levels: 9abdd56c @ 4.87, 36→143;
  e681a0cd @ n223, 21→116). It keeps a 3–6 f shot readable.
- **Shots "land"**: the in-point is inside the fastest part of a move that settles within 3–8 f (7e12b63c n126 flow
  17→3; de61b20e n169 17→1.7; 9abdd56c n52 22→3.5). The cut gets impact from the footage itself.
- **Stutter (held frames) makes motion feel rough**: an irregular 2–6 f hold run on the drop's car shots (e681a0cd
  n166–222), or stop-motion on a locked opener (c6038909 n0–30; e681a0cd n0–6). **Light changes inside a locked shot do
  the work of a cut** (c6038909 n3/n6/n9; e681a0cd n147/n154/n159) — NOTE+, same creator.
- No added grain, no reverse, no long fades (fade-in ≤ 0.3 s, fade-out ≤ 0.45 s).

### Shots

- **Wide shots are 45–64 % of shots; close shots are objects, not faces** (badges, wheels, phone, watch, gear hand:
  9abdd56c #10, #13; 7e12b63c 11 detail shots; de61b20e #7, #12).
- **People walk away from the camera, never toward it, and seldom look into the lens** (9abdd56c #2, #5, #7; de61b20e
  #6, #10; 7e12b63c #19, #27). The only faces to camera are the creator's own selfies. *Why:* a back to the camera lets
  the viewer stand in that place ("pov").
- **Cars appear in all five** — the default status object, parked and filmed low or tracked from another car.
- **The shot under a heard key word shows that word's meaning** (de61b20e revenue phone on "numbers", one villa shot per
  counted number; 9abdd56c handshake under the "business" line; c6038909 car under "made it").
- **Two story families** — name which the reference is: *one person's arc* with a before/after (e681a0cd, c6038909,
  9abdd56c) or *a catalogue of a world* with no protagonist (7e12b63c, de61b20e).
- **Fast runs carry motion across the cut** by one of three links: one screen direction (e681a0cd cars all left→right
  n174, n212, n229), whip pairs (7e12b63c), or a match on action (de61b20e hand n197→n202; 9abdd56c hug 20→21).

### Text

- **Text lives before the drop.** The drop clears it or carries its last word; no new text after (9abdd56c gone on the
  flash n51; e681a0cd last card ends n139, drop n140; de61b20e last word "NUMBERS" on the drop, then 8.6 s with none;
  7e12b63c gone at 1.1 s). Exception: c6038909, the no-drop lyric clip, keeps text on every line. *Why:* after the drop
  the eye belongs to the cuts.
- **One text system per video** (all five), **screen-fixed** (never tracks the footage), **no exit animation** (leaves
  on a cut, a flash or the next word), **no outline, plate or drop shadow** (a soft glow at most).
- **Two timing families, never mixed:** word-synced (each word within ±2.6 f of its sound, median 0: de61b20e,
  c6038909; a slow fade leads the voice up to 13 f: e681a0cd) or an unsynced title held from frame 0 and wiped by the
  first flash (9abdd56c pov line, 7e12b63c REC card).
- **Text sits in the empty side of the shot, or is made part of the picture** with a blend mode or the subject in front
  of it (empty side: c6038909 n84, n92; e681a0cd n60. Part of the picture: 9abdd56c lighten-type blend over the people;
  de61b20e words behind the propeller n97 and the phone n128). Plain text never sits on a face.
- **When there are two type layers, the accent face carries the meaning word** (e681a0cd one italic serif word;
  c6038909 a big script word per line; 7e12b63c one big word over small labels).
- **Entrance speed follows how fast the words come**: 1-frame swap for rap (de61b20e), pop + 3–10 f fade for a sung
  line (c6038909), 9–12 f blur-fade with drift for a slow spoken line (e681a0cd).
- Lowercase for a mood/voice/premise line (9abdd56c, e681a0cd, c6038909); caps for a hype rap word (de61b20e) or a
  device label (7e12b63c).

### Sound

- **The song is the only sound** in 4 of 5. No sound effects anywhere (every whip, flash and negative checked on the
  spectrogram), no camera sound from the B-roll. The fifth (e681a0cd) adds one spoken line at the start, sitting on the
  music, not over a ducked bed.
- **One continuous stretch of the song, never looped or rearranged.** The only edit to the song is where the window
  starts and ends (9abdd56c phrases at exactly 1.68 / 4.88 / 8.05 / 11.28; de61b20e lines one bar apart).
- **Sound on frame 1–2, never a silent pre-roll** (7e12b63c −12 dB at 0.00; de61b20e −11 dB at 0.00). Frame 0 is
  always a picture, never black.
- **The drop comes at the end of a voice phrase**: right after the last word (e681a0cd word ends 5.76, drop 5.78) or on
  it (de61b20e "numbers" = the 808 return).
- **Two endings, each tied to the picture:** a hard stop on the last frame with a white-out or a cut (de61b20e @ 13.07,
  7e12b63c @ 17.88), or a 0.2–0.45 s fade with a picture fade to black (9abdd56c 14 f, e681a0cd 4 f, c6038909 + 1 black
  frame).

---

## 2b. Sound effects, transitions and camera motion — measured (2026-11-14)

Run: `add-template/scripts/sound-transitions/run.sh` over all five refs → `sound-study/` (demucs stems, AST tags, a sound
isolated at every cut in `iso/`, frame strips of every flash, dip and soft run in `strips/`), then `zoom_track.py` on every
soft run of 8+ frames, then my own recurrence test (`sound-study/recurrence.json`, below). Every claim here cites two videos.

### Sound effects: none (0 in 5 videos, measured, not assumed)

- The detector flagged **69 sounds at cuts** (9abdd56c 16, 7e12b63c 20, de61b20e 12, e681a0cd 8, c6038909 4; tagged
  "swish" 12, "tick" 15, "thud" 2, "other" 21 in `sfx-summary.json`). A montage has no voice, so "music subtracted" leaves
  the song's own drums and hats; the tags are weak (best "Sound effect" score 0.35).
- **Recurrence test:** for each flagged sound, slide its mel-spectrogram along the whole non-voice track. A song element
  comes back elsewhere (the next bar, the next beat); an added effect is unique to its cut. **68 of 69 recur with
  correlation ≥ 0.75 at a moment that has no cut** (e.g. 9abdd56c 4.84 = 11.23 = 8.03 at 0.99; 7e12b63c 12.58 = 15.49 at
  0.97; de61b20e 10.28 = 10.06 at 0.98; e681a0cd 9.75 = 7.99 at 0.98; c6038909 1.11 = 3.31 at 0.96).
- The one that does not recur, **9abdd56c 4.50**, is the snare right before the song's own break: every stem goes silent
  together at 4.60–4.65 (vocals −24 → −52 dB, drums −34 → −64, other −33 → −56), so its tail never matches. A song event.
- "Swish" candidates are 0.04–0.14 s long and only in the top band (9abdd56c 7.64, 9.66, 10.91; 7e12b63c 11.87, 14.05):
  open hats, not swishes (a swish is 0.3–0.6 s and rises into the cut). They recur off-cut 4–10 times each.
- So: **0 swishes, 0 thuds, 0 ticks, 0 object sounds, 0 risers, 0 booms added, per minute 0.0 in all five.** Whips,
  flashes and negatives are silent; they "hit" because they sit on a drum hit already in the song (also pass 2 R6). This
  confirms the owner's rule 1. The template's kit is empty on purpose.

### Music level and the voice

Bed vs voice (demucs): 9abdd56c +2.9 dB, 7e12b63c +4.3, de61b20e and e681a0cd under a rap/spoken line, c6038909 −3.8
(the sung voice sits over the bed). Nothing is ducked: the voice is part of the song (or, e681a0cd, laid on it at the
song's level). The song is never cut, looped, faded in more than 0.3 s or ducked (§2 Sound, pass 2 R1–R5).

### Transitions, frame by frame (strips in `sound-study/strips/`)

Counts over all 112 cuts (with the box-aware cut list from `01_reference.py`; the full-frame detector found only 15 of
9abdd56c's 21 cuts because its picture is a 31.7 % strip, so that video's events come from pass 1 + `01_reference.py`):

| kind | where (video @ frame) | frames | how it looks, measured |
|---|---|---|---|
| hard cut | 88 of 112 cuts | 0 | — |
| **white flash-through** | 7e12b63c n26, n96, n169, n203, n291, n345 (6×); de61b20e n148, n304, n368 | 2–3 | outgoing blooms (luma 95–119 → 141–162), then 2 frames of milky white with the next shot ghosted in (217–230, never 255), then the new shot sharp. 7e12b63c always exactly 1 bloom + 2 white; de61b20e n368 3 white frames, n304 1 frame |
| white flash, 1 frame | 9abdd56c f51 (drop) | 1 | pure white frame after the b&w drain f47–50 |
| negative / invert | e681a0cd n173, n206, n208 (+n175 inside the shot); de61b20e n14–15; 7e12b63c n272 (sketch-negative, then 2 white) | 1–2 | e681a0cd strobes negative–normal–negative on alternate frames (n206/207/208); de61b20e 2 negative frames over a dark shot |
| colour solarise | de61b20e n360–361 | 2 | inside one shot, no cut, on the 808 |
| dip to black + blur-in | de61b20e n163 | 1 + 2 | 1 black frame (luma 3), then the new shot dim and blurred (33) and sharp on frame 3 |
| split wipe | de61b20e n251–253 | 3 | the frame splits top/bottom: one half blows to white while the other half is the next shot, blurred |
| zoom-through into a flash | de61b20e n140–147 → flash n148 | 8 ramp | the shot zooms faster and faster (>4 %/frame, past the tracker's range) and the flash takes it |
| whip pair | 7e12b63c n107→109, n392→394; e681a0cd n189–196 → n218–220 (pass 1/2) | 2–8 | a whip-out answered by a whip-in in the same direction |
| b&w + zoom blur hit | 9abdd56c f52–56 | 5 | radial smear easing to rest over 5 f |
| fade to black (end) | 9abdd56c f421–434 (14 f); e681a0cd n255–258 (4 f, luma 48 → 0); c6038909 last frame black (1 f) | 1–14 | |
| white-out (end) | 7e12b63c n427–428 | 2 | the same flash-through look, hard stop on white |

Which moments get which: the drop (9abdd56c f51, 7e12b63c n96 = 4.00 s, de61b20e n148), the hardest snare/808 hits
(e681a0cd n173, n206; de61b20e n304, n368) and nothing else. **Each video uses one transition family** (7e12b63c only
flash-throughs; e681a0cd only negatives; 9abdd56c one flash), except de61b20e, the rap edit, which mixes five kinds.

### Flashes and blurs

White never clips in 4 of 5 (217–230 of 255; 9abdd56c's single frame is the exception). Blur appears only on effect
frames or whips; soft runs found: 9abdd56c 2, e681a0cd 4, c6038909 2, 7e12b63c 14, de61b20e 18 — the last two are the
two "catalogue" edits with constant camera motion.

### Camera motion curves (`zoom_track.py`, % scale change per frame)

- **Hard start, drift to rest** (the common curve): de61b20e 8.47–8.70 zoom-out −3.9, −4.0, −2.2, −2.9, −1.8, −0.3;
  9abdd56c f111–122 push-in +3.5, +3.2, +4.1, +3.2, +1.8, +1.8, +1.9, +1.5, +1.2 (a walk-forward that settles); de61b20e
  11.10–11.47 −2.7 steady then −0.8 → −0.2. Tail 3–6 frames.
- **Ramp-up into the cut** (zoom-through): de61b20e 4.17–4.90 (still for 8 f, then +2.9 → >4.4 %/f until the flash);
  c6038909 1.34–1.84 (+1.5 → >4.4 at the end).
- **Slow handheld push**: 7e12b63c 2.08–3.00, +0.3 to +1.6 %/f with bumps (4 stutters = handheld, not an effect).
- **No digital zoom at all** in e681a0cd (no soft run ≥ 8 f; motion is tracking from a car) and in most of 9abdd56c.
- Values at ±4.0–4.4 are the tracker's ceiling: those moves are whips or blur, faster than it can measure.
- Kinks/stutters in the curve come from held frames (9abdd56c f52–66: 5 stutters on the drop shot = the freeze/blur hit).

---

## 3. Measured numbers (the five side by side)

| | 9abdd56c | e681a0cd | c6038909 | de61b20e | 7e12b63c |
|---|---|---|---|---|---|
| length / fps | 14.5 s / 30 | 10.8 s / 24 | 6.1 s / 23.976 | 13.1 s / 30 | 17.9 s / 24 |
| frame | 9:16 canvas, 16:9 strip rows 437–842 (31.7 % of height) | 16:9 | 16:9 | 16:9 | 16:9 |
| true tempo | 149.75 bpm (tracker said 99) | 120 from the drop; intro no pulse | 99.4 (phase fixed) | 139.7, half-time feel | 82.9 felt (tracker said 167) |
| shots | 22 | 22 | 7 setups / 18 pieces | 29 | 37 |
| median shot | 18 f (0.60 s) | ~10 f (0.42 s) | 4 f pieces / 19 f setups | 13 f (one beat) | 8 f |
| first cut | 1.73 s | 0.29 s | 0.13 s jump | 0.33 s | 1.04 s flash |
| drop | 1.68 s (12 %) | 5.78 s (54 %) | none | 4.10 s (32 %) | 4.0 s (23 %) |
| cut system | kick-pattern lock | big hits exact, fillers float | lyric-led, hat accents | snare + word locked | off-beat verse + hat chops |
| effect cuts / all cuts | 1 / 21 | 5 / 21 (3 whip, 2 negative) | 0 / 6 | 7 / 28 | 11 / 36 (7 flash, 4 whip) |
| base look | natural muted, clips whites | dark moody, capped whites | dark neon, matte blacks | punchy saturated | faded film |
| text | "pov:" line, lowercase bold geometric sans, 0–1.7 s, lighten blend | spoken line as cards + words around the subject, lowercase grotesque + one italic serif word, 0.7–5.8 s | each lyric line: small difference-blend sans + big script word, all 6 s | one rap word at a time, caps, turquoise glow, 14.3 % cap height, behind the subject, 1.1–4.5 s | "REC" device card + 2 labels, letters build out of order, 0–1.1 s |
| ending | 14 f fade, audio fades | 4 f fade | audio fade + 1 black frame | hard stop | 3 f white-out, hard stop |

Closest free fonts and Burmese twins (from `library/fonts/my/my-twins.css`), per `study/pass2/text.md`: Poppins Bold →
Noto Sans Myanmar Bold; Inter Tight ExtraBold + Instrument Serif Italic → Noto Sans Myanmar ExtraBold + Noto Serif
Myanmar; Inter/Manrope ExtraBold + Pinyon Script → Noto Sans Myanmar ExtraBold + Myanmar Uni Round; Montserrat
ExtraBold caps → Noto Sans Myanmar Black; Inter Bold → Noto Sans Myanmar Bold.

---

## 4. Ten passages: the decision and what it beat

1. **9abdd56c 0.00–1.73, one held wide with the pov line.** A calm status wide (friends, cars, water) holds 52 f with
   the line on from frame 0, then is wiped by a 1-frame white flash on the drop kick. *Beat:* cutting B-roll over the
   intro, which would spend the speed before the drop and give the line no time to be read.
2. **9abdd56c n47–57, the drop as an event, not a regrade.** Colour drops to near-grey in one frame at n47, a white
   frame at n51 (+0.8 f on the kick), the new shot in black-and-white with a sideways smear n52–56, colour back at n57.
   *Beat:* a plain cut, which would make the biggest sound change look like any other cut.
3. **9abdd56c 4.06–4.48, three 6-frame cuts on a snare fill**, landing on the sung "go / from / here". *Beat:* holding
   one shot through the fill, which would leave the fastest drum moment with no picture answer.
4. **9abdd56c 4.70–4.88, a 3-frame freeze over the song's silence**, then the next cut exactly on the returning kick
   (+0.1 f). *Beat:* a cut inside the silence, which would make the silence look like a mistake.
5. **e681a0cd 3.1–4.9, frozen scenery over the muffled pause** in the spoken line, after "stands still". *Beat:* moving
   B-roll, which would contradict the words and kill the contrast with the drop.
6. **e681a0cd 5.83, the same overhead desk framing returns at the drop**, now in neon and typing. *Beat:* a new subject,
   which would lose the before/after that tells the story without words.
7. **e681a0cd n173 and n206, 4-frame black-and-white negative flicker cuts** on the two hardest snare hits of the drop
   (±0.1 f). *Beat:* flashes everywhere; the effect is saved for the two loudest hits only.
8. **de61b20e 1.07–4.13, three long shots (23/23/46 f) under one word at a time** on the rap, the beat stripped of its
   808. *Beat:* fast cuts under the text, which would make one-word captions unreadable.
9. **de61b20e 4.13, the revenue phone on the sung word "numbers" as the 808 returns**, the word bleached by the drop's
   bloom, then no text for the rest of the video. *Beat:* any random luxury shot; the drop proves what the line claimed.
10. **7e12b63c 5.83–12.2, verse shots about one felt beat long, cut just before the off-beat**, so the kick and clap land
    inside each shot. *Beat:* cutting on every beat, which would feel mechanical; here the hit happens inside the
    picture.

---

## 5. What varies between montages vs what never varies

**Never varies (all five, or every one where the situation exists):**
- frame 0 is a picture and the song is heard from frame 1–2;
- the opening is slower than the body, with the longest shot early;
- the drop (when there is one) gets the headline picture on its first frame, within about a frame;
- hard cuts are the large majority; effects are short and sit on hits;
- music stops get a still or frozen picture and a cut on the restart;
- one base look, one text system (or none), no sound effects, no camera sound;
- the soundtrack is one continuous stretch of one song.

**Varies (read it from the reference, never average):**
- tempo (83–150 bpm) and what the cuts ride (kick pattern / big hits / off-beats / hats / lyric lines);
- the opener: calm hold (9abdd56c), sting then settle (de61b20e, 7e12b63c), or stuck origin at a desk (e681a0cd,
  c6038909 — NOTE+);
- where the drop sits (12–54 % of the length) or no drop at all;
- the text: none after 1 s, a pov line, a spoken line as cards, lyric lockups, one-word captions;
- the effect density (9abdd56c one effect cut; de61b20e fifteen effect events in 13 s);
- the base look, the story family (one person's arc vs a world catalogue), the ending (fade vs hard stop);
- the frame (16:9 full frame vs a 16:9 strip in a 9:16 canvas).

---

## 6. How to replicate a user's reference montage

The user gives one reference montage (and their own clips). The edit plays **the reference's own soundtrack** and copies
**the reference's exact style**; only the pictures change. The reference's frame numbers become the edit's frame
numbers.

### Step 0 — The pasted link (§0 rule 7)
- The user pastes the reference's link in the Montage template's paste box. Clyp downloads it at the best quality with
  `uvx yt-dlp -f "bv*+ba/b" --merge-output-format mp4 -o "<project>/reference/%(id)s.%(ext)s" <link>` (the same line the
  `add-template` skill uses).
- Check the download before anything else: it has both picture and sound, its length matches the post, it is one video
  (a carousel or a multi-clip post: ask which one). A link that fails (private post, login wall, removed): say so in
  plain words and offer the upload fallback; never guess or use a different video.
- Keep the downloaded file as is (no re-encode): its audio becomes the edit's soundtrack (rule 2), byte for byte.

### Step 1 — Lift the reference and its audio
- Probe it: fps, canvas, picture area (find letterbox bars: rows whose max value ≤ 3), audio and video start times.
- Extract the audio exactly: same first and last sample, no re-encode where possible
  (`ffmpeg -i ref.mp4 -map 0:a -c:a copy ref_audio.m4a`). The edit renders at the reference's fps and length, in the
  **footage's ratio** (§0 rule 4).
- Transcribe it (any template's `scripts/stt.py`, after `source @@CLYP_HOME@@/studio-env.sh`; it detects Burmese vs
  English). Mark each voice stretch as sung, rapped or spoken.

### Step 2 — Map the music (the beat grid)
- Build the material the way `study/prep_material.sh` and `study/grid.py` do (every frame numbered, per-frame scene
  scores, onsets, percussive onsets, low band).
- **Never trust the tracker's tempo or phase** — it was wrong or mis-phased in 4 of 5 here. Split the drums: kick/808
  (≥10 dB rise of the <120 Hz band), snare (percussive mids), hats (percussive highs). Autocorrelate hats + snare, test
  ×2 and ÷2, fit the phase to the strongest hits. Mark sections with no pulse.
- Write the section map with frame numbers: intro (no bass), **drop** (low band jumps ≥ 10–15 dB and stays), **stops**
  (all bands fall ≥ 15 dB for ≥ 0.1 s), muffles, breaks, line/phrase starts, the ending (hard or fade, its length).
- Tool: `study/pass2/scratch-cut-to-beat/cutmap.py` (librosa + ffmpeg) writes this map with offsets and a chance test.
  Give it the confirmed cut list and the checked tempo.

### Step 3 — Map the cuts (the cut map)
- **Confirm every cut by eye on the numbered frames.** Scene detectors invent cuts on flashes, strobes, whips, light
  switches and moving boxes and miss cuts inside whips (7e12b63c: 7 false, 1 missed).
- For each shot: in and out frame; for a flash/negative/dip transition, its first effect frame and the first clean
  picture frame; jump cuts inside one setup as their own pieces.
- Label each cut with what it rides (kick > snare > hat > word > onset > free) and its offset in frames, and give it a
  priority: **A** = drop, restart after a stop, phrase-start kick, flash frames (never move); **B** = cuts on kicks,
  snares, claps and per-hit chops (keep); **C** = floating fillers (still kept: the cut count always matches, §0 rule 5; the
  label only says which slots are fine for a repeated clip).

### Step 4 — Map the effects, speed and look (the effect track)
- Per frame: luma, saturation, black floor (p5), highlight cap (p95), shadow/highlight tint, frame difference, correlation
  with the previous frame, sharpness, optical-flow p90 (scripts in `study/pass2/scratch-look-speed-fx/`).
- Detect: **flash** (luma +40 then ≥ 200 with saturation < 0.05); **negative** (correlation with the previous frame
  ≤ −0.5); **black-and-white** (saturation < 0.05, normal luma); **freeze** (difference < 0.6 and flow < 0.08 for ≥ 2
  frames); **stutter** (held frames alternating with jumps inside one shot); **whip/zoom blur** (sharpness < 15 % of the
  shot's median, flow > 15); **strobe / light switch** (luma alternating every 2 f / tint jump with high correlation);
  **fade/dip** (luma falling steadily to < 10).
- Output one event list: frame in, frame out, effect, parameters, nearest music event. It becomes the edit's effect track 1:1.
- Base look = the video-wide medians (black floor, highlight cap, tint direction); per-shot brightness and saturation for
  each slot.

### Step 5 — Map the text (the word-timing table)
- Every text event: first faint frame, first full frame, last frame (from full-resolution frames, not the 360 px ones).
- For each word: its sound start from the transcript × fps, its first visible frame, the difference in frames. Median
  |diff| ≤ 3 f = word-synced; on from frame 0 or the first hit while the vocal says other things = an unsynced title.
- Font look (closest free font + its Burmese twin), weight, case, ink size as a share of the frame height, colour, blend
  (sample strokes over light, mid and dark ground: normal / lighten-overlay / difference / behind the subject), glow,
  entrance and its length, drift, what removes it, words per card, position against the shot (empty side / centred /
  blended / behind).

### Step 6 — Write the shot list by role (the slots)
One slot per reference shot or piece, at the reference's exact in and out frames. For each slot: section, **role**, size,
vantage, subject and verb, travel direction, light (brightness, warmth), motion class, and whether it links to the slot
before (direction, whip pair, match on action, cluster, callback). Roles (`study/pass2/shots-arc.md` §9):

| role | what the slot means | what a user clip needs |
|---|---|---|
| premise wide | who and where, place + status in one frame (held opener) | wide, steady, room for the text |
| payoff flash / sting | the best moment shown before it is earned | loudest, busiest, hottest colour; reads in 8–10 f |
| state close | a feeling on a body (stress, joy) | an honest gesture, light in contrast to neighbours |
| line carrier | literal to the line on screen | held, subject off-centre, an empty side for the text |
| still breath | time stops, a view (silences) | the stillest wide (or a freeze of one) |
| drop hero | the claim itself: status object, proof, transformation | the strongest image the user has, contrasting with the shot before |
| proof | evidence: a number on a screen, a badge, a key | close, sharp, readable in under a second |
| journey / motion | progress: driving, walking away, passing | moving, one direction per run |
| chop filler | one category of the identity (car, water, people) | 3–6 f, one clear shape, varied against neighbours |
| cluster | a closer look at one hero thing, 2–6 angles | the place the user has the most angles of |
| breather wide | open world between fast runs | the calmest wide not used yet |
| team / payoff people | others share the win | real interactions, not posed |
| callback / bookend | back where we started, same or changed | the opener clip again, or another take of its place |
| closer | resolution: a view from behind, the team, a feeling | longer than the shot before, calm (or the ref's hard-stop shot) |

### Step 7 — Fill the slots with the user's OWN clips
Clyp's house rule: **the creator's own footage first, matched by meaning and feeling.**
- Index the user's whole library first and describe every clip (the `personal-broll-library` way: what it shows, what
  ideas it can stand for, size, motion, light, direction, day/night).
- **Fill the anchor slots first, with the strongest clips:** drop hero, closer, premise/opener, every held text slot,
  every still breath. Then the journeys and clusters. Then the chops (they need almost nothing).
- Score each candidate per slot on: **meaning** (the same idea in the user's world — any status object can be "the
  car", any screen with a number can be "proof"; under a heard key word, the clip shows that word's meaning), **feeling**
  (motion class, brightness within ±15 of the reference shot, warmth, contrast kept at the drop), **shot size** (within
  one class), **direction** (the same travel direction where the reference holds one).
- **The in-point is free inside a clip:** trim into the fastest part of a move so the shot "lands" like the reference's.
- **Outside pictures only through Clyp's trained picture hunt** (`edit-studio` SKILL.md §2c: `asset-search` meaning brief
  + `find_pictures.py`, Pinterest first), and only for a slot no user clip can fill (usually a proof or a status object
  the user does not have). Say so in the notes; never pad with a near miss.
- **Never flip footage** (house rule) — pick a different clip to match a direction. Never reuse the reference's footage.

### Step 8 — Rebuild exactly on the reference timeline
- Timeline = the reference's fps, length and audio, in the **footage's ratio** (§0 rule 4). Timeline frame n =
  reference frame n.
- **Copy exactly:** every cut frame, every effect frame with its length and frame order, freeze and stutter hold
  patterns, black-and-white windows, strobes and light switches, the ending, the base look, every text event's frames
  and look.
- **Ratio** (footage's, never the reference's): text size and position, the inverted-box and other placed effects carry
  over as shares of the picture (a word at 14.3 % of the height stays 14.3 % of the height). "Empty side" text follows
  the user's shot. Most of the user's clips set the ratio; a clip in another ratio is cropped to it around its subject,
  never stretched, boxed or rotated. A reference letterbox is kept only when the footage has that same shape.
- **Copy closely:** per-shot brightness (±15 luma), saturation (±0.05), tint direction, motion class.
- ffmpeg building blocks for every effect are in `study/pass2/look-speed-fx.md` §7 (flash, b&w window, negative,
  inverted box, solarise, freeze, stutter, strobe, whip, zoom blur, dip, fades, letterbox), applied by frame number with
  `enable='between(n,A,B)'`.
- **When the footage cannot match** (the timing never moves; the picture adapts):
  - clip shorter than its slot → another in-point or a longer clip; else slow a 50/60 fps clip; else hold the last
    frame (the references freeze themselves: 9abdd56c n143–145, e681a0cd n91–104). Never shorten a slot.
  - too few clips → **repeat clips, never drop a cut** (§0 rule 5). In order: a different moment of a clip already
    used (neighbouring slots read like a jump cut; 2–4 moments of one place read as a cluster); callback slots take
    the opener clip again; only then the same moment again, placed far apart and preferably in C-priority chop slots
    (2–6 f) where a repeat is hardest to notice.
  - no wide shots → the steadiest shot with the most empty space on the wides; say the arc loses its open-world beat.
  - no slow motion → a freeze of the stillest 0.5 s for a still breath.
  - no proof → the user's biggest change of state (before/after of one framing, or bright after dark) on the drop, and
    tell the owner.
  - an effect that needs a subject matte (white matte, cut-out figure, text behind the subject) → run the matte; if it
    fails, text on top is acceptable (Q6).
  - a mirrored-strip effect (de61b20e n210–215) → **not copied as a flip** (never flip footage): an unflipped 3-strip
    repeat instead.
  - anything dropped is a last resort and is reported: keep the core (cuts, flashes/negatives/b&w on hits, freezes on
    silences, stutter runs, ending) and drop the one-off flavour first.

### Step 9 — Text (copied, never translated: §0 rule 8)
- Text keeps the reference's exact frames, look, entrance, blend and position logic. "Empty side" text follows the rule,
  not the coordinates: it goes in the empty side of the user's shot at the same height and size. Text in a letterboxed
  reference stays inside the picture strip.
- **Heard words** (lyrics, a spoken line) are kept **exactly** as the reference shows them: same words, order, frames,
  spellings and rewrites ("$10,000") (§0 rule 6). Never left out, reworded or translated into them unless asked (Q3).
- **Unheard words** (a pov line, a title or device card) are the reference's own words, copied (§0 rule 8), unless the
  user types their own line in the note box; then same shape: same word count (±1), case, one line, same width share.
- **Burmese** letters appear only when the reference itself shows them (or the user types a Burmese line). Twin font
  from `library/fonts/my/my-twins.css` at the same weight, letter-spacing 0; display size about 2/3 of the Latin, then
  check the visible ink is within ~10 % of the Latin; "caps hype" becomes the heaviest weight; per-letter/per-word
  entrances split on whole syllables (the `aurai-burmese` fixer); a longer line gets a shorter phrasing, never a wrap
  where the reference has one line.

### Step 10 — Sound through `aurai-sound`, with stems
- The music is the reference audio, whole, at its own level, from 0 to the end. The user's clips are muted. No sound
  effects on any cut, whip, flash or text.
- **Skip** for montage: the song pick, `songcheck`, the sound plan and SFX kinds, and every music move (quiet beat-in,
  fade-in, low cut before a reveal, pull under a payoff, 1.5 s fade-out, "music under the voice").
- **Keep:** stems for the live mixer (music stem = the reference audio, or its non-vocal stem if a spoken line is
  replaced; voice stem = that line; effects stem empty), `review/music.json` with start 0, `stemcheck`.
- **Gap to close when this is packaged** (code read, not run): `sound_pairs.py mix` measures the voice of the render;
  on muted B-roll that is silence, and it would also apply the music moves. Montage needs a "reference audio as is" path
  (lay at t = 0, unity gain, no moves).
- A spoken line in someone else's voice (like e681a0cd) is kept by default. Replacing it with the user's own line needs
  stem separation (Demucs is installed; its model weights download on first run) and must fit the same slots so the
  drop still lands right after it.
- Check before delivery: cross-correlate the build's audio with the reference's — offset must be 0 frames.

### Step 11 — Check against the reference
Side by side at the same frames: the drop frame, every stop and restart, the first and last shots, every text event, two
chop runs. Every A-priority cut on its frame; the drop hero contrasting with the shot before; nothing moving over a
silence; the ending the same kind.

---

## 7. Open questions for the owner (his answers go into §0 and win)

1. ~~Canvas~~ **Answered 2026-11-13: the footage's ratio wins** (§0 rule 4).
2. ~~Fewer clips than shots~~ **Answered 2026-11-13: repeat clips; the cut count always matches** (§0 rule 5).
3. **Heard words.** ~~Keep or leave out~~ **answered 2026-11-13: keep the exact words** (§0 rule 6). Still open: for a
   Burmese user, the words as heard only, or a Burmese subtitle added under them? **Answered 2026-11-14: as heard only,
   no translation** (§0 rule 8).
4. ~~The pov / title line~~ **Answered 2026-11-14: copy the reference's line as it is, never translated** (§0 rule 8);
   the user may type their own in the note box.
5. **A spoken line in someone else's voice** (like e681a0cd): always keep it, or offer "replace with my own line"?
6. **Effects that need cutting the person out** (text behind the subject, a white silhouette flash, the figure over
   changing backgrounds): worth running a matte on the user's clips, or skip those frames when it fails?
7. **Shorter footage or story gaps.** If the reference tells a before/after and the user only has "after" clips, fill the
   "before" slots with their darkest, stillest clips, or ask them to film one?
8. **Small slips in the reference** (9abdd56c's last cut is about 2 frames early): copy them too, as part of "exact"?

More detailed questions per subject are at the end of each `study/pass2/*.md` file.

## 8. Nothing left out (checked 2026-11-14)

| item | measured by | answer |
|---|---|---|
| layouts | pass 1 + 01_reference box | one: full-frame picture (16:9 in 4 of 5; 9abdd56c a 16:9 strip in a 9:16 canvas). Splits: 0 in 5 (one 3-frame split wipe, de61b20e n251) |
| captions | pass 2 text | no running captions in 5 of 5; text = §2 Text (pov line, lyric words, cards) |
| camera size | pass 1 | wide 45–64 % of shots, close shots are objects (§2 Shots) |
| camera motion curve | zoom_track.py, §2b | hard start → rest in 3–6 f; ramp-in on zoom-throughs |
| punch-ins (size change on a cut, same subject) | pass 1 | 2: 9abdd56c 20→21 (same moment, another angle), de61b20e hand n197→n202 (match on action) |
| cut rhythm | 01_reference + pass 2 cut-to-beat | §3 table: median 4–18 f, cuts on kick/snare/word |
| B-roll | — | the whole montage is B-roll (§2 Shots) |
| pictures (graphics, stills, cut-outs) | pass 1 | 0 in 5 besides text; 1 overlay picture-in-picture (7e12b63c n166–170 inset) |
| transitions | strips, §2b | 88/112 hard; flash-through 9; negatives 6; others listed |
| flashes and blurs | frame_signals, §2b | whites 217–230, 1–3 frames; blur only on effect frames |
| sound effects by kind | run.sh + recurrence test, §2b | **none**: 0 of 69 candidates (68 recur off-cut, 1 = song break) |
| music | pass 2 sound, §2b | the reference's own song, as is (the owner rule 1) |
| the hook | pass 2 hook | text from frame 0 + the drop by 12–54 % |
| ending and loop seam | strips | fade to black 1–14 f (3), white-out 2 f (1), hard stop (1); no loop seam built in 5 of 5 |
| colour and ground | pass 2 look | one base look per video (§2), b&w only as a 1–10 f event |
