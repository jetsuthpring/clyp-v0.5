# Retention Loop — FORMAT

References (all 720x1280, 30 fps, from the owner's format page `content-formats.vercel.app/f/22c5b37e8aa8`, 6 tiles = 5 videos,
one listed twice): **64a54116, 7b7bd294, b966399e are ONE creator** ("creator 1", same edit kit and the same music
track); **387cc5af** is creator 2; **698c03fa** is creator 3. A rule only creator 1 supports is marked *(one creator)*.
Seen once = NOTE. Times are seconds, `n` = frame number. Pixels on the 1080x1920 frame (source ×1.5).
Built from study/pass1/* (5 videos) and study/pass2/{captions, camera-transitions, camera-motion, transitions, sound,
sound-effects, rhythm-loop-hook}.md, plus the add-template sound/transition/motion run in sound-study/. Where two
specialists disagreed it is said below and settled by eye.

## 0. the owner's call (2026-11-14, study/OWNER-NOTES.md) — this beats everything below

"Very simple and straightforward": **cut out the dead space, then add the numbers and a text hook.** So the template does
three things: (1) trim pauses and flubs so the rules run back to back (§8: ≤ ~100 ms between rules, cuts only on rule
boundaries, framing kept); (2) the `#n` counter ticking on each rule's first syllable (§4); (3) the text hook, the
number-first title pinned in the top bar from frame 0 (§4, §14). Everything else stays off by default: no zooms, no
B-roll, no transitions, no sound effects, clean cut at the end. He then asked for "more of your defaults that you think
are good", so §21's defaults are adopted: short label caption per rule on the chest, `#n` in the top bar, quiet pad bed
~13 LU under the voice looped with no gap, no SFX (tick opt-in, off), no zoom (4% snap opt-in, off), clean seam, and the
"one sentence shape for every rule, outcome rule last" script tip.

## 1. What it is, in viewer terms

One person, seated and locked off, reads a list of short rules straight to camera, fast (214–307 wpm) and flat, with the
pauses cut out. The picture is a 4:3 window across the middle of a black 9:16 frame. Above it, the title states a number
("N rules for an outcome") and, under it, a big `#n` counter starts at 1 on frame 0 and ticks with every rule. Each rule
appears as a short white label, swapped hard on its first syllable. Nothing moves except the person: no zooms, no
B-roll, no transitions, no sound effects. Under it, either nothing or a steady quiet bed that never ducks. There is no
hook sentence: the title is the hook, rule 1 starts within 0.27 s. The last rule pays off the title's outcome, the reel
cuts straight back to rule 1, and the replay reads as "next rule".

## 2. The decision logic

1. **One rule = one beat.** Every visible change (caption swap, counter tick, picture cut) happens on a rule boundary,
   within 0–3 frames before the rule's first syllable. 38 of 38 cuts on a boundary (all 5 videos); 234 of 234 text
   changes hard one-frame swaps. *Why:* the eye gets "next item" exactly as the ear does, ~1 a second, so there is no
   moment to swipe.
2. **Cut the picture only where there is something to remove** (a pause, a flub, a new take): 64a54116 cuts 6 of 14
   boundaries, b966399e 4 of 21; creators who film one take per rule cut every boundary (7b7bd294 5/5, 698c03fa 13/13).
   The counter and caption carry the beat on the others. *Why:* a cut every second would flicker; the tick is the beat.
3. **Keep the framing across a jump cut** (27 of 29 same-take jump cuts, all 3 creators). The pose jump is the beat; the
   text is pinned over the room, so a reframe would slide the room under it.
4. **Go out on stillness, come in on motion.** Motion in the 3 frames before a cut is a median 0.4× normal, after it 2×
   (29/38 and 30/38). 387cc5af @ n101, 698c03fa @ n70 (the bottle already moving in), b966399e @ n174. The outgoing take
   settles, the incoming one starts with the gesture.
5. **Short surprising rule first, a burst of the shortest rules a little past the middle, the outcome rule last and
   longest.** Rule 1 is 2 words / ~0.85 s in 387cc5af, 64a54116, b966399e. The fastest 3-rule run starts 44–67% in
   (b966399e @ 11.0 s 0.71 s/rule, 64a54116 @ 10.8 s, 387cc5af @ 24.1 s). The last real rule is 1.3–2.7× the median
   and says the title's outcome back in 4 of 5 (698c03fa @ 21.3 s 4.87 s long, 64a54116 @ 14.8 s). The pace never speeds
   up at the end.
6. **The title's number is met exactly.** 64a54116 #15, 7b7bd294 #6, 698c03fa 14. If short, it is padded only at the end
   (387cc5af counts the follow call to action as tip 33; b966399e says one rule three times to reach #22). NOTE each.
7. **The seam is one more cut.** Best loops (7b7bd294, 387cc5af): last frame a real picture, plain hard cut to frame 0,
   seam silence ≈ the normal rule gap. The three that read as a restart add something: a 1-frame black blink (64a54116
   @ n482), 3 black frames (b966399e @ n743–745), a 15-frame fade-up (698c03fa @ n0–15).

## 3. Geometry (1080x1920; identical in all 5 videos, every frame)

| Element | Measured | Notes |
|---|---|---|
| Picture | **1080x810 (4:3), rows 555–1364**, exact vertical centre; bars 0–554 and 1365–1919 pure black | never moves or scales; the format page says "16:9 shot" but all five are cropped to 4:3 |
| Title, counter in bar (7b7bd294, b966399e) | baseline y 299–311 (15.5–16.2 %H), cap 45–46 px, one line ≤ 77% W | |
| Counter `#n` in bar | ink 86 px (b966399e) to 132 px (7b7bd294), centred x 540, 36–45 px above the picture | grows from its centre |
| Title, no counter in bar (387cc5af, 64a54116, 698c03fa) | baseline y 423–497 (22–26 %H), 57–130 px above the picture | 387cc5af wraps to 2 lines |
| Caption on the chest (b966399e) | block centre y ≈ 1215 (82% down the picture), max 73% W, 198–216 px under the face box | |
| Caption beside the head (7b7bd294) / over the wall (64a54116) | 7b: block x 118–566, y 742–890 at eye level; 64a: baseline 639 | creator 1 varies it per video |
| Caption below the picture (387cc5af) | baseline 1476, 72 px under the picture, one line ≤ 69% W | |
| Word card (698c03fa) | baseline 1312, 51 px above the picture bottom | |

## 4. Captions, title, counter (study/pass2/captions.md)

- **Title:** digit first, plural list noun, connector, outcome: "N Rules for …", "N Tips on How to …", "N Actions to …",
  "N things that'll …" (5/5, 3 creators). Static from frame 0 to the end, no animation (387cc5af all 1287 frames, 7b7bd294).
  Tight grotesk semibold (creator 1) or a geometric-humanist sans regular/medium (creators 2, 3). White, centred.
- **Counter:** `#n` in the top bar (7b7bd294, b966399e) or inside the picture on the empty side opposite the face
  (64a54116 `#n` left over the desk; 698c03fa `n.` heavy rounded, top-left); none in 387cc5af. Always the biggest text on
  screen (counter > caption > title, 4/4). Ticks with the rule's first word, same frame as the caption ±1 (64a54116
  15/15 same frame; b966399e 1 frame after on 21/22; 698c03fa on the cut frame 13/13).
- **Caption, three kinds (never averaged):** a *label* of 2–6 words (creator 1, all three videos), the *whole rule* in
  sentence case with a full stop, split into two one-line captions when ≥ 30 characters (387cc5af), or *one uppercase
  word per card* (698c03fa, 99 cards for 99 words).
- **Label rewrite** (creator 1, 44 captions): kept word for word when ≤ ~4–5 words; else drop "I", drop a light lead verb,
  frequency → "daily", cut the trailing clause, keep the action half of two clauses, digits/acronyms/"$", a long measure
  → a short noun phrase. 2–6 words, no full stop.
- **Look:** white, no outline, no plate; a soft dark shadow on text over the picture (≈ 20 px blur, 35% black at 1080;
  64a54116 wall 12–20 levels darker within 15 px of glyphs; b966399e ring 14–19 levels darker). Never over the face.
- **Motion:** hard one-frame swap, 0 of 234 fades, pops or slides. Lands 0–3 frames before the first syllable (64a54116
  median 1.7 f, b966399e 1.1 f, 387cc5af −1 to +2). Follows the voice, not the cut (64a54116, 7b7bd294, b966399e: cut 1–4
  f before the caption). Butted end to end, never blank (one slip, b966399e @ n443).
- **Burmese:** pairing via Clyp's twin map (Noto Sans Myanmar SemiBold beside Inter Tight), Burmese ~2/3 size, line step
  ≥ 1.36×; all Burmese wording through the `burmese` skill and its gate. Nothing in Burmese is written in this study.

## 5. Camera size

Locked-off seated framing, face 12–31% of the picture height. Creator 1: face box ~185–192 px source at frame 0 in
7b7bd294, mid-chest up. **Shot-size variety comes from the creator moving the chair, not from the edit:** 387cc5af's ten
"setups" are one locked camera (painting-to-pillar distance 448.4–448.9 px in all ten, position ±0.7 px; checked again by
eye on 12 frames), with the chair moved between takes of about 3 rules so the face changes ×0.39 to ×1.71 at a hard
cut. Pass 1 and the camera-transitions specialist called these "new camera setups"; camera-motion and the eye check
settle it as one camera.

## 6. Camera motion curve

**None.** 0 digital zooms, pushes, pans or shakes in any stretch of any video: background landmarks hold ≤ 0.2% scale and
≤ 1.8 px over b966399e A–E, 387cc5af S3/S8/S10, 64a54116, 698c03fa n20–784, 7b7bd294 (wall picture-frame edges every
frame). Every "zoom" in the raw motion numbers is the person leaning (7b7bd294 face grows 4–11% inside each rule and
snaps back at each cut). Only in-camera event: autofocus breathing to a held bottle, −2.4% over 3 frames, 698c03fa
n95–98 (NOTE, not an edit). Two specialists, two methods, same answer.

## 7. Punch-ins

**2 real ones, one creator, both single-frame snaps:** b966399e n471 −3.9 to −4.3% (zoom out) and n588 +3.5 to +3.6% (back
in). Per frame: n468–470 −0.01%, n471 −3.88%, n472–481 −3.88 to −3.93%; n587 −0.01%, n588 +3.51%, n589–597 +3.49%. No ramp,
no overshoot, no blur (sharpness 971 → 945). Both ride a jump cut; none without a cut. Two tiny ones in the same video
(n174 −1.0%, n325 −0.5%) read as camera bumps. The other 33 cuts in 4 videos: ≤ 0.25%. So the *only* curve to copy is a
step function, and only as an option.

## 8. Cut rhythm and pace (study/pass2/rhythm-loop-hook.md, camera-transitions.md)

| Video | Rules | s/rule median | wpm | Cuts | Rule gap at a cut (median) |
|---|---|---|---|---|---|
| 387cc5af | 33 | 1.12 | 214 | 10 (chair moves ×9 + 1 jump) | 90 ms |
| 64a54116 | 15 | 0.85 | 290 | 6 | 130 ms |
| 698c03fa | 14 | 1.82 | 227 | 13 | 15 ms |
| 7b7bd294 | 6 | 1.91 | 307 | 5 | 75 ms |
| b966399e | 22 + tail | 1.06 | 272 | 4 | 62 ms |

Two pace variants, kept apart: **short rules** (2–9 words, ~1.1 s each: 387cc5af, 64a54116, b966399e) and **sentence
rules** (6–12 words, ~1.9 s: 698c03fa, 7b7bd294). Silence inside a rule never > 95 ms; between rules median 15–130 ms;
2 of 93 boundaries > 0.2 s. Cuts are hard splices with no crossfade, 1–5 frames before the next word; the incoming
consonant is never clipped; an outgoing tail is clipped at 6 of 38 cuts.

## 9. B-roll and pictures

**None.** 0 cut-aways in 5 videos (every frame is the presenter in the window). The only "pictures" are real props the
creator holds up to the lens on the cut frame (698c03fa: supplement bottle @ 2.33 s, water glass @ 4.7 s, tinted glasses
@ 8.13 s; 7 of its 14 rules get a prop or hand sign) — one creator, NOTE. Creator 1 uses one repeated gesture (a raised
finger: 7b7bd294 every rule, b966399e). Clyp's picture hunt is not used in this template.

## 10. Transitions

Every in-list picture change is a **hard cut complete on one frame**: 38 of 38. Over 43 picture transitions (38 + 5
seams): white flash 0, dip to black inside a list 0, blur-in/out 0, whip 0, push/slide 0, dissolve 0, zoom-through or
eased punch 0, B-roll burst 0. Proof: luma steps once on the cut frame (387cc5af n101: 91 91 91 | 103 103 103 103;
698c03fa n110: 62 62 61 | 43 44 45 45), sharpness never dips for a frame (387cc5af n1033), the frame difference spikes
on the cut frame only and is back to the motion level on n+1. Two independent specialists (camera-transitions,
transitions) built the cut list separately and got the same 38; both also found the jump cut pass 1 missed
(387cc5af n914).

## 11. Flashes and blurs

**None inside the lists** (0 of 38 cuts, measured as above). At the start/seam only: 698c03fa fades the picture and the
counter up from black over n0–15, **linear** in display values (opacity .00 .05 .11 .17 .23 .30 .36 .43 .49 .57 .65 .72
.78 .85 .91 .99), title and caption full from n0 (one creator, NOTE; it is the worst seam). Black at the end: 64a54116
n482 (picture + title black one frame, caption and counter stay), b966399e n743 (caption on black) + n744–745 full black.
Both look like layers ending a frame apart (an export slip), not a design.

## 12. Sound effects, by kind

**None: 0 swishes, 0 thuds/hits, 0 ticks/clicks/pops, 0 object sounds, 0 risers, 0 booms, 0 dings, in 5 videos.**
Checked three ways:
- **study/pass2/sound.md:** all 36 cuts, 127 caption/counter swaps, first and last second of every video, against random
  times and matched word onsets, on the stems, the full mix and the stereo side channel (voice-free in creator 1's
  three videos). Peak-over-bed at cuts / swaps / random: 387cc5af 13.0/9.2/9.2, 64a54116 7.4/6.3/6.1, 698c03fa
  8.2/8.1/8.1, 7b7bd294 7.1/7.1/7.0, b966399e 7.4/7.7/7.4 dB — boundaries are no louder than random moments. In 387cc5af's
  16 clean between-rule gaps (−45 to −56 dBFS) an injected library whoosh at −18 dB rose +10.8 dB; no real gap did.
  Calibrated detectors (click, whoosh, hit, riser, catching 28–88% of library sounds at −6 dB) fire at chance.
- **sound-study/ run:** AudioSet tags over the whole non-voice track: no whoosh/hit/tick/ding class above chance in any
  video; the two "thuds" it flagged (387cc5af 3.39, 37.96) sit 44.5 dB under the voice, at chair-move cuts (room tone).
- **pass 1 (3 agents):** no SFX in any video.
- **sound-effects specialist:** see §12a.
**Limit stated honestly:** the stem separator pushes added effects mostly into the voice stem (sound.md injection test),
so stem checks alone prove little; the mix and side-channel tests rule out anything at −6 dB under the voice on the
boundaries; an effect quieter than about −18 dB under continuous speech could still hide. I cannot listen; the
spectrograms, injection tests and tags are the ears here.

## 12a. Second check (sound-effects specialist)

Independent rebuild (study/pass2/sound-effects.md): 98 windows (85 rule changes, 10 split-caption swaps, the tail line,
the end-black frames) + first/last 1 s + all 5 seams, each against random, word-onset and mid-rule controls. **Count 0
for every kind in every video.** Rule changes cross the control p95 at chance on every detector (tick 0–5 of 42, swish 0–2,
low 0–4, side channel 0–6 of 22); event-locked averages on the voice-free stems within ±2 dB of controls; AudioSet
"whoosh" ≤ 0.023 anywhere; full-mix spectrograms of all 98 windows show only speech, bed, the beat's snare and one splice
click. Recall, injected into the **full mix** (not the stem) at every second real rule change: ticks caught 57–100% at
−6 dB, 0–64% at −12; stereo whooshes 43–100% at −12 on the side channel; mono whooshes and dings visible by eye at −12,
faint at −18. In 387cc5af (no music) 9 of 42 rule changes have a hole ≥ 30 dB under the voice; a −18 dB whoosh filled
every one. Explained look-alikes: 387cc5af "thuds" 3.39/37.96 = plosives and room tone at a take cut; 698c03fa bursts at
2.39, 3.73, 6.46, 11.90 = the beat's own snare on the 89.1 BPM grid (matches a snare at 9.18 s with no cut, r 0.82–0.93);
64a54116 @ 8.80 = a 1 ms splice click.
**Detection limit (both sound specialists agree):** anything 12 dB or less under the voice is ruled out in all five; a
mono whoosh or ding 18–28 dB under the voice, under the music bed of 64a54116/698c03fa/7b7bd294/b966399e, cannot be ruled
out. 387cc5af, with no music, rules out sustained sounds down to −30 dB at 9 boundaries.

## 13. Music

| Video | Bed | Level vs voice | Start | End |
|---|---|---|---|---|
| 64a54116, 7b7bd294, b966399e (creator 1) | **the same tonal pad/piano track**, started from its top (side-channel correlation 0.94–0.96), no pulse | −8.9 / −12.9 / −15.2 LU | near silent to ~0.2 s, full by ~0.5 s | cut hard, never faded (7b7bd294 runs to the last sample at −30 dB) |
| 698c03fa | drums + bass, 89.1 BPM | −12.4 LU | beat in at 0.25 s | tapers in the last 0.1 s |
| 387cc5af | none (non-voice stems 45 dB under the voice) | — | — | — |

No ducking anywhere (gain within ±0.25 dB IQR, ≤ 0.4 dB shift when talking), no change at rule boundaries, no hits, no
drop-outs before key lines. 698c03fa's cuts ignore the beat (0.181 s to the nearest beat vs 0.168 s random). The voice
is heavily levelled: mix −14.1 to −14.8 LUFS, true peak −0.0 to −0.8 dBTP, loudness range 1.5–3.7 LU, warm, breaths cut,
room floor −67 to −77 dBFS (noise-reduced). **At the seam the music gives the restart away in all four music videos**:
the bed drops ~0.2 s and the phrase jumps (698c03fa's beat jumps 0.88 s against a 0.673 s grid).

## 14. The hook

**No hook sentence in 0 of 5: the title is the hook.** Frame 0 is a finished frame (title, counter "1", rule 1's caption,
picture, all at full) in 4 of 5 (387cc5af, 64a54116, 7b7bd294, b966399e); voice starts on frames 0–8 (median ~2–3,
0.08 s). Rule 1 is a terse 2-word rule in 3 of 5 (fully said by ~0.9 s). The open loop is the title's number against
`#1`, visible from frame 0; the counter passes half at 46–54% of the running time (64a54116 #8 @ 7.43 of 16.1 s,
b966399e #11 @ 10.97 of 24.9 s).

## 15. The ending and the loop seam

| | 387cc5af | 64a54116 | 698c03fa | 7b7bd294 | b966399e |
|---|---|---|---|---|---|
| last → first words | call to action → rule 1 | payoff → rule 1 | payoff → rule 1 | "I + past verb" → same shape | closing line → rule 1 |
| voice silence across seam | ~0.07–0.18 s | 0.36 s | ~0.05 s | 0.19 s | 0.40 s |
| normal rule gap | 50–90 ms | 20–130 ms | 15 ms | 75 ms | 62–92 ms |
| picture | real frame → chair-move cut | **1 black frame** | real frame → **fade-up** | real frame, 0% reframe, same pose | **caption on black + 2 black** |
| giveaway | the CTA wording only | blink, gap, +10 levels exposure jump, music hole | fade, beat jump | counter reset, 0.2 s music re-entry | closing line, black, gap, music hole |

**No reference uses a grammatical bridge** (0 of 5: the last words never run into the first as a sentence). What makes
the best loop (7b7bd294) is that every rule has one shape ("I + past verb"), so rule 1 sounds like rule 7, plus a matching
pose (face Δh 8%, inset luma 55.5 vs 56.0) and a seam gap near the normal gap. The format page's advice ("write the last
rule so it leads straight back into the first") is therefore the owner's own addition, not something the references do — see
question 2.

## 16. Colour and ground

Ground: pure black (0) bars above and below the picture, all frames, all videos. Picture: the creator's own room, dim and
warm, ungraded-looking; inset luma 45–107 (creator 1 rooms 55–87, dark warm walls; 698c03fa dark with a purple accent
light; 387cc5af bright white gallery, the exception). No grade change, colour drain or flash anywhere. Text pure white.
Exposure can drift in camera over a take (64a54116 wall 59 → 49 by the end), which shows at the seam.

## 17. Ten example passages (a decision and the alternative it beat)

1. **7b7bd294 @ n0:** title, `#1`, "Gym daily" and the picture all full on frame 0, voice at 0.08 s — over a title card
   or a hook line, because frame 0 is also the replay frame.
2. **b966399e @ 0.27–0.80:** rule 1 is two words ("act broke"-type) — over a fuller sentence, so it is understood before
   the eye has left the title.
3. **64a54116 @ n47:** a jump cut removes a 0.2 s pause, framing 0%, caption and counter swap 1–4 frames later on the
   voice — over a punch-in, which would slide the wall under the pinned `#2`.
4. **64a54116 @ n51–n109:** two rules with no picture cut; only caption + counter swap — over cutting every rule, which
   would flicker at 0.85 s a rule.
5. **698c03fa @ n70 (2.33 s):** cut lands with the bottle already moving toward the lens — out on stillness, in on
   motion, over cutting mid-gesture.
6. **387cc5af @ n785 (26.17 s):** a hard cut to the widest chair position for 6 rules — size variety by moving the
   chair, over a digital zoom.
7. **b966399e @ n471 / n588:** one-frame −4% / +3.6% snaps for a wider middle stretch — over an eased push (none exists).
8. **b966399e @ 11.0–13.1 s:** three 2–3 word rules at 0.71 s each, two with the same verb — the mid-list burst, over an
   even tempo.
9. **698c03fa @ 21.3–26.2 s:** the longest rule (4.87 s) is last and states the title's outcome — over ending on a
   throwaway rule.
10. **7b7bd294 @ n343 → n0:** a plain hard cut, same pose, 0.19 s gap, `#6 → #1` — over b966399e's closing line and
    black frames, which announce "the end".

## 18. What varies, what never varies

**Never varies (5/5, 3 creators):** black 9:16 canvas with a fixed 4:3 window across the middle; title with the number
first, static; white text, no plates; hard one-frame cuts and text swaps on rule boundaries; locked camera; no B-roll,
no transitions, no sound effects, no ducking; no spoken hook; pauses cut out (≤ 95 ms inside a rule); the payoff or close
comes last.

**Varies:** counter (bar / in picture / none); caption kind (label / full rule / word cards) and place (chest / beside head /
over wall / below picture / bottom of picture); rule length (2–9 vs 6–12 words); cuts per boundary (all / where needed);
music (pad / beat / none); padding (CTA, repetition, none); seam (clean cut / blink / black / fade); chair moves (one
creator); props (one creator); one ±4% snap pair (one creator).

## 19. Nothing left out (checked against study.md's list)

| Item | Status | Measured by |
|---|---|---|
| Layouts | one: 4:3 window in a black 9:16 frame | pass 1 ×5, camera-transitions §7 |
| Captions | 3 kinds, measured (§4) | captions.md (ink on every swap), pass 1 |
| Camera size | locked seated framing, face 12–31% | camera-motion, camera-transitions |
| Camera motion curve | **none**: 0 zooms in all stretches | camera-motion (landmarks, zoom_track ×9), camera-transitions (landmarks ×4 + eye) |
| Punch-ins | 2 snap reframes (one creator), 0 eased | both camera specialists, per-frame |
| Cut rhythm | §8 table | rhythm-loop-hook, camera-transitions |
| B-roll | **none**: 0 cut-aways in 5 videos | pass 1 ×5, transitions |
| Pictures | none besides held props (one creator) | pass 1, transitions |
| Transitions | hard cuts only, 38/38 | camera-transitions + transitions (separately) |
| Flashes and blurs | 0 of 43 in lists; one fade-up and two black tails at seams | transitions, camera-transitions |
| Sound effects by kind | **none**: 0 of 163 boundaries + 10 start/end windows | sound.md (mix, side channel, injection recall), sound-effects specialist, sound-study run, pass 1 |
| Music | §13 | sound.md, pass 1 |
| Hook | §14 | rhythm-loop-hook, pass 1 |
| Ending and loop seam | §15 | rhythm-loop-hook, transitions, camera-transitions, sound.md |
| Colour and ground | §16 | pass 1, rhythm-loop-hook (luma), camera-transitions |

## 20. What stays ours (packaging notes, not decided yet)

The creator's own take only (no reference footage, fonts, wording or music). Fonts: free look-alikes (Inter Tight for the
creator-1 look) set from the creator's brand. Labels written fresh from the creator's own rules. Music from Clyp's
library through `aurai-sound`. Clyp fixes three things none of the references get right: no black/fade at the seam, the
music bed made to loop without a hole, and a 5–10 ms crossfade on every splice.

## 21. Open questions for the owner (each with the default I recommend)

1. Who is this format from and what do you love about it? (The study skill asks this up front; I went ahead without it.)
2. **The loop line.** None of the 5 references actually writes the last rule to run into the first; the good loops use
   one rule shape for every rule and a clean cut. *Default: same shape for every rule + clean cut; the "last rule leads
   into the first" wording is a script tip we give the creator, not something the edit fakes.*
3. **Counter:** in the top bar, in the picture, or none? *Default: `#n` big in the top bar under the title (creator 1).*
4. **Captions:** short label, the full rule, or one word at a time? *Default: short label on the chest, sentence case.*
5. **Music:** quiet pad bed, a beat, or no music? *Default: quiet pad ~13 LU under the voice, made to loop seamlessly.*
6. **Sound effects:** the references have none. *Default: none (a quiet tick on each counter change as an opt-in only).*
7. **Zoom:** the references never zoom. *Default: no zooms at all; a one-frame 4% snap only to hide a jumpy cut, off.*
8. **The end:** clean cut back to the start, or a 1-frame black blink like two of the references? *Default: clean cut.*
