# Talking Head x Philosophy — FORMAT

Study of 10 reels from one philosophy clip account (refs/ holds the files and their info.json; the account name stays out
of every shipped file). Measured 2026-11-15 with `study/cuts_struct.py` (cut finder that reads shapes, not brightness, so
glow and strobe in the clips do not count as cuts), `study/shot_sheets.py` (one frame per shot + the words said over it,
`study/shots_<id>.jpg`, `study/shots.json`), local speech-to-text (`material/<id>/words.json`) and the sound run in
`sound-study/` (stems, spectrograms, sound tags).

Every claim below names two places it was seen, as `reel-id @ seconds` or `reel-id #shot`.

The reference reels are 100% clips with a voice over them. the owner wants that clip vibe mixed into his **talking head**. So
this file has two kinds of rule: **measured** (what the reels do) and **decided** (how the template blends it with a face,
section 2). Decided rules are marked *decided*.

---

## 1. What it is, in viewer terms

A calm voice says one hard truth about life. Over it, short old-cartoon and anime clips change every two seconds or so,
each one a small picture of the line being said: fire on "burn", a crowd in smiling masks on "people who mock you", an
eye on "glimpse". The clips sit in a near-square window on black, like an old TV. White words build up under your eyes
one at a time, in a narrow column, and wipe clean at the end of each thought. Soft piano or guitar sits far under the
voice. Nothing shouts. It feels like a late-night thought with pictures.

In our template the speaker's face holds the trust lines (the hook, every "you" said straight to the viewer, the turn,
the last line) and the clips carry the picture lines in between.

## 2. The decision logic (talking head vs clips) — *decided from the measures*

Measured facts it rests on:
- Shots are short: median 2.37 s, middle half 1.6 to 3.1 s, 267 shots over 10 reels (`study/shots.json`; e.g.
  DfAUlAXzqrW median 1.83 s, DfJ3F5PzD6M median 2.80 s).
- A new clip lands on a new idea or a new noun far more than on a random word: "you're not obsessed" holds one scene for
  four shots (DfAUlAXzqrW #3–#6) and "that's just a relationship" holds one dancing couple for three (DfGdPhjt0j1 #22–#24).
- The hook word is spoken over black before the first clip appears: 0.07–0.3 s of black with the first word in 8 of 10
  reels (DfAUlAXzqrW #0 "If", DfIqiCkRfnU #0 "I", DfObsVtujEy #0 "if").

The rules:
1. **Open on the face.** The hook is said to camera, face full frame, words building in the column. Hold the face for the
   whole first sentence (min 2.0 s). The refs open on black + word; our face does the same job (a person, no picture yet).
2. **Cut away on a picture line.** A line goes to clips when it has a concrete noun or action you can see (fire, mask,
   crowd, clock, door, rain, eye, couple, road, money, phone) or a strong feeling with a person in it (alone, heavy,
   crying, burned out). Clip changes on each new picture word, never mid-word, hold 1.4–3.2 s each.
3. **Come back on "you".** Lines that speak straight to the viewer ("you know you're capable", "so be honest with
   yourself", "you have two choices") go back to the face. The refs put their strongest "you" lines over a close face
   too (DfDIn9KTDYA #20 "but you did see" on a face close-up, DfAUlAXzqrW #21 "you have to burn" on a face).
4. **The turn and the last line are face.** "But", "the truth is", "so" lines and the final sentence stay on the speaker.
5. **Limits:** face share 40–60% of the runtime, clip runs at most 8.0 s (about 3 clips), no clip shorter than 1.0 s
   except a deliberate 2–3 clip flurry on a list (refs flurry: DfAUlAXzqrW #22–#25 "build greatness on the ashes" at
   0.4 s each; DfIqiCkRfnU #5–#7 "I hope the people who left" at 0.3–0.6 s).
6. **Same clip across a built phrase.** When the column builds over several shots, keep the same clip (or the same
   scene) until the thought ends.

## 3. Geometry

- Frame 1080x1920. **Clip window: full width, 952 px tall, centred (y 484–1436), black above and below.** Measured band

> **the owner's call (2026-11-15), overrides the window above for our template:** clips fill the frame in the edit's own shape: a wide edit plays clips full 16:9, a vertical edit full 9:16 (pick wide clips for wide edits, square or tall for vertical; `index.tsv` `shape`). The caption column keeps the references' placement.

  y 486–1433 on 9 reels (`cuts_struct.json` band; DfAUlAXzqrW @10.8 s, DfIqiCkRfnU @30 s); 4:3 with rounded TV corners
  on one reel only (De9wcv_TV51, band 552–1367). Clip is cover-cropped into that window, never stretched or rotated.
- Face shots: the speaker's own frame, full 9:16, no window (*decided*: a boxed face loses the talking-head trust).
- Camera on clips: still. Clips are mostly static drawings or slow pans from their own source; no added push or zoom in
  any reel (strips in `sound-study/strips/`, e.g. DfBegf2N0ls @12.79, DfDIn9KTDYA @18.26). On the face: the base
  engine's gentle settle only, no punch-ins.

## 4. Captions — "column build"

Seen in 7 of 10 reels (DfAUlAXzqrW, DfBegf2N0ls, DfDIn9KTDYA, DfGdPhjt0j1, DfIqiCkRfnU, DfJ3F5PzD6M, DfObsVtujEy).
The other three: one big serif keyword per shot inside a TV frame (De9wcv_TV51), one gold rounded bold phrase
(DfXzVglTB4e), tiny typewriter text (DfdUhs7xiHn).

- **Words appear one at a time as spoken**, each word pops on with no motion (a cut, not a fade); DfAUlAXzqrW #9→#10,
  DfDIn9KTDYA #9→#11 show the same block growing word by word.
- **Narrow column, left edge fixed, lines justified:** column x 316–764 (448 px wide) on 1080; a line with two words
  pushes them to both edges ("not ....... living", DfAUlAXzqrW @10.8; "for ....... the", DfDIn9KTDYA #1). A single word
  sits at the left edge (DfIqiCkRfnU @30 "you").
- **2 to 4 lines, then wipe:** the block clears at the end of a sentence or after 4 lines, then starts again
  (DfAUlAXzqrW #7 four lines then #8 fresh; DfBegf2N0ls #1 four lines then #2 fresh).
- **Size and font:** lowercase, white, medium weight rounded sans with tight letters; line pitch about 136 px, x-height
  about 50 px (DfAUlAXzqrW @10.8). Closest free font: **Nunito 500, letter-spacing -0.07em, 96 px, line-height 1.4**
  (OFL, `assets/fonts/`). Soft dark shadow, no box, no outline.
- **Placement:** on clips the block starts about 150 px below the top of the clip window (y ≈ 640), over the picture.
  On the face (*decided*) the same column sits in the clear zone the base engine finds below the chin, never on the face.
- **No emphasis colour.** Every word the same white (all 7 column reels).
- No em dashes, no punctuation shown except apostrophes (refs show none).

## 5. Pictures (the clips)

- **Kind:** hand-drawn animation. 90s cel anime and soft watercolour film stills (most shots), adult-cartoon TV,
  1930s rubber-hose black and white, minimal line art on white, ink silhouettes, a few surreal paintings (bowler hat man
  with hidden face, DfDIn9KTDYA #5, DfIqiCkRfnU #23). Almost never live photo (one b&w couple, DfXzVglTB4e #0).
- **Look:** soft grain, warm or deep saturated colour (red, teal, purple night skies), some b&w. One or two people, often
  alone, often from behind or in profile, mid-feeling. Wide quiet scenes (fields, trains, night roads, sunsets).
- **Repeats:** the same scene is held across a built phrase (section 2.6).
- **What we use:** the creator's own clip bank first. For the owner that is his Telegram "GIF cartoon clips" library, indexed at
  `library/philosophy-clips/own/index.tsv` (86 clips, subject, colour, feeling, the words each fits). Then his own B-roll
  library for real-life lines, then `find_pictures.py` for licence-clean outside clips. Never AI images. Source of each
  clip is written into the edit plan.
- **Rights:** many reference clips and some of the owner's bank are well-known studio cartoons. The template never fetches
  those, and the bank index flags the instantly recognisable ones as "avoid in shipped work".

### Word → clip kind (from the 10 reels)

| Words in the line | Clip kind shown | Seen at |
|---|---|---|
| people, ones, those, your people | a small group standing together, side by side | De9wcv_TV51 #22, DfBegf2N0ls #14, #18 |
| mock, laugh at, pretend, fake | crowd wearing smiling masks; masked face | De9wcv_TV51 #10, DfdUhs7xiHn #4–#5 |
| nobody's watching, alone | one figure in a dark room or on a train | De9wcv_TV51 #5, #11, DfdUhs7xiHn #8 |
| love, relationship, partner | a couple: dancing, embracing, sitting apart | DfGdPhjt0j1 #6–#7, #22–#24, DfJ3F5PzD6M #3 |
| burn, destroy, ashes, survived | fire, a burning room or house | DfAUlAXzqrW #22–#25, DfIqiCkRfnU #15 |
| die, the old you, end | grim figure in a graveyard | DfAUlAXzqrW #26, DfGdPhjt0j1 #1 (skeleton) |
| new, breathe, become | white line-art figure changing shape | DfAUlAXzqrW #27–#32, DfDIn9KTDYA #27 |
| habits, psychology, study | a literal object: a book, a desk | DfAUlAXzqrW #15, DfBegf2N0ls #10 |
| see, glimpse, notice, realise | eye close-up, glasses, a face lit up | DfDIn9KTDYA #2, #20, DfdUhs7xiHn #4 |
| haunts, fear, restlessness | dark silhouette with glowing eyes, horror manga | DfDIn9KTDYA #4, #14 |
| version of you, identity, who you are | faceless man in a bowler hat; mask with an eye window | DfDIn9KTDYA #5, DfIqiCkRfnU #23, DfdUhs7xiHn #5 |
| time, timeline, age, at 25 / 40 / 60 | trains and platforms; the same woman at three ages | DfJ3F5PzD6M #13, #18–#20 |
| tears, cried, heavy, pain | rain on a small figure; a girl crying | DfIqiCkRfnU #3, #12, DfBegf2N0ls #3 |
| seasons, change, after, leading somewhere | autumn leaves; a bike on a sunny path | DfIqiCkRfnU #17, #21 |
| door, closed, left | a figure in a doorway or walking away | DfIqiCkRfnU #9, DfBegf2N0ls #5 |
| peace, calm, quiet | birds, a still sea, someone seen from behind looking out | DfIqiCkRfnU #20, DfXzVglTB4e #15 |
| drama, chaos, argue | two people shouting, smoke, red light | DfXzVglTB4e #7–#8, #14 |
| judge, everyone, society | a classroom or crowd all looking one way | DfObsVtujEy #15, #18 |
| empty, drain, fill a hole | someone slumped, arms folded, low light | DfdUhs7xiHn #18, DfBegf2N0ls #6 |
| fire inside, hope, okay | a single flame or a sunrise | DfJ3F5PzD6M #9, DfIqiCkRfnU #24 |

Split: about 60% of shots match a word you can see (noun or verb), about 40% match the feeling only (a person feeling
it). When no word is visible, pick a person alone in a wide quiet place (the most common filler shot in all 10 reels).

## 6. Transitions, flashes, blurs

- **Hard cuts only.** No crossfade, no flash, no whip, no blur in any of the 267 shots (shot sheets; `cuts.txt` vs
  `cuts_struct.json` differences were glow inside clips, e.g. DfAUlAXzqrW #22–#25 fire, DfGdPhjt0j1 #1–#3 strobe).
- Face to clip and clip to face: hard cut too (*decided*, same grammar).

## 7. Sound

- **Voice:** clean, close, about -14 LUFS, no music swell under it (`sound-study/` loudness pass).
- **Music:** soft piano, acoustic guitar or slow lo-fi pad, 17–23 dB under the voice (De9wcv_TV51 -33.7 LUFS music vs
  voice, DfBegf2N0ls -31.1, DfGdPhjt0j1 -37.1). Light drums on 3 of 5 measured (DfBegf2N0ls, DfDIn9KTDYA), far down.
  One track for the whole video, no drop, no build.
- **Cuts on notes:** in DfBegf2N0ls 19 of 19 cuts land on a guitar strum (`sound-study/iso/DfBegf2N0ls.json`); in the
  other reels 20–43% of cuts carry a soft hit at music level (De9wcv_TV51 10/23, DfIqiCkRfnU 9/24).
- **SFX by kind:** none designed. The soft hits at cuts tag as music notes, the clips' own faint audio ("television",
  "ding") or nothing clear (`sound-study/iso/*.json`, `tags/*.json`: whoosh, boom, riser scores all under 0.01).
  *Decided:* the template places no whooshes and no impacts. It allows 2–4 very quiet textures per video (a soft room
  tone or page turn on the first cut-away, a low breath on the turn), mixed 20 dB under the voice, on stems so the editor
  can swap or mute them.

## 8. Hook and ending

- **Hook:** first word at 0.07–0.3 s (all 10). The first sentence is a hard claim or a "you" sentence ("If you're not
  willing to destroy who you were", DfAUlAXzqrW; "There is no peace for the person who has seen what they can become",
  DfDIn9KTDYA).
- **Ending:** the last line is the lesson in one sentence, held longer: last shot 2.6–6.3 s (DfBegf2N0ls 6.31 s,
  DfObsVtujEy 6.14 s, DfXzVglTB4e 6.02 s). No call to action on screen. Music keeps going to the end, no fade-out
  (spectrogram ends at full level, DfDIn9KTDYA, DfAUlAXzqrW). Loop seam: the last frame is the last clip, the reel starts
  on black + one word, so the loop reads as a cut.
- *Decided for ours:* last sentence on the face, held 1.5–3 s after the last word.

## 9. Colour and ground

- Black ground outside the clip window (all 10). Clips keep their own colour. No grade added to the owner's face (his rule:
  the footage's own colour).
- No added grain or filter: the refs' grain comes from their sources (De9wcv_TV51 #13, DfdUhs7xiHn #3), so each clip keeps
  its own look.

## 10. Ten example passages (decision → the choice it beat)

1. "Stay around ambitious people." → two men in suits, one turning, not a single face (De9wcv_TV51 #0). Group beat solo.
2. "the people who mock you" → crowd in smiling masks (De9wcv_TV51 #10), not an angry face. Symbol beat literal.
3. "you're not obsessed, you're just visiting" → one scene held 4 shots while the column builds (DfAUlAXzqrW #3–#7),
   not four clips. Hold beat change.
4. "burn the average life down and build greatness on the ashes" → fire flurry, 4 cuts at 0.4 s (DfAUlAXzqrW #22–#25).
   Flurry beat hold, because the line is a list of actions.
5. "it costs your old habits" → a red book saying PSYCHOLOGY (DfAUlAXzqrW #15). A literal object beat a person.
6. "once you catch a glimpse of your potential" → an eye drawn in close-up (DfDIn9KTDYA #2). The verb beat the noun.
7. "that version of you that could exist" → faceless bowler hat man (DfDIn9KTDYA #5). Surreal beat literal.
8. "at 25, at 40, at 60" → the same kind of woman at three ages (DfJ3F5PzD6M #18–#20). Numbers become people.
9. "This year was heavy" → a girl holding back tears, held 2.1 s (DfIqiCkRfnU #12). Feeling match when no noun to show.
10. "Yours is still being written." → hand writing on paper, held 3.1 s as the end (DfJ3F5PzD6M #24). Longest hold last.

## 11. What never varies vs what varies

Never varies: hard cuts, clip window on black, column build in white lowercase, quiet music far under, no SFX hits, hook
in the first 0.3 s, longest hold at the end, clips held across a built phrase.

Varies per video: which clips, clip run length (1 to 3 clips), colour family of the clips (warm sunset run vs b&w run),
music kind (piano vs guitar vs lo-fi), whether a flurry happens (0 to 2 per video).

## 12. What stays ours (never copied)

- No clip, frame or song from the reference reels is used. Clips come from the creator's own bank or licence-clean sources.
- The face blend (section 2) is ours. The refs have no speaker on screen.
- Font is a free close match (Nunito), not the account's font.

## 13. Open questions

1. the owner's Telegram bank: only 89 of 321 messages could be read from the app's cache (the window was beside a full-screen
   app and could not be scrolled). The rest need the topic scrolled once with the app on the main screen.
2. Many bank clips are studio cartoons (recognisable characters flagged in the index). For paid client work, should the
   template skip all flagged clips, or is the owner fine using them in his own posts?
3. Captions on the face: column under the chin (current) or the same y as on clips (consistent but may touch the head)?
