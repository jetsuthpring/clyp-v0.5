# Montage x Talking Head: format study

Source: the owner's Content Formats page `f/55da03078087` ("Montage x Talking Head", 4 examples, 2026-11-18). All four come from
one creator, so a pattern seen in all four is a habit of that creator as much as of the format: say so to the owner.
References in `refs/`: **9b7b** (16.3 s, 1024x576, "people laughed at me"), **7f5d** (20.8 s, 1024x576, a money rule),
**64b6** (22.3 s, 1024x576, a teaser for a big move), **2158** (15.5 s, 576x1024, a 16:9 strip letterboxed in a vertical
frame, then photos). All 30 fps. 4 references is under the method's 6: these are notes that hold across all four, not a
broad sample. Material: `material/<ref>/` (sheets every 0.5 s, cuts, words), `study/frames/` (every frame of the word
runs), `study/beats.json` (tempo, cut-to-hit offsets), `sound-study/` (stems, strips, sfx summary), `study/board/board.jpg`.

## 0. the owner's rules (his words beat every measurement here)
1. **Two parts, one after the other** (the owner 2026-11-18, while the study ran: "its like talking head going and the
   montage style comes in"). The talking head runs first with its words; then the montage takes over. Confirms §1-2.
2. **Word fill = the footage's light** (the owner 2026-11-18, answering §9.1: "Footage light"). The letters are filled with the
   brightest part of the creator's own shot, as in 3 of 4 refs. A solid colour from the footage and plain white are settings.
3. **Depth = mix** (the owner 2026-11-18, answering §9.2: "mix"). Like the refs: a word goes behind the person only where they
   would cover an edge of it (head, hair, a hand: 7f5d "CARS", 2158 "KIMCHI"), and stays in front where they would hide
   too much of it to read (9b7b "ME", 64b6 "BUSINESS" over the torso). Measured per word on the person matte.
4. **Ice flicker = an option, off by default** (the owner 2026-11-18, §9.3).
5. **Montage clips = the creator's own B-roll library** (the owner 2026-11-18, §9.4), each picked to prove the line, a pick and
   two alternatives per slot in the Visuals step.
6. **The handover is chosen, never automatic** (the owner 2026-11-18: "it has to find a good moment to transition, we do not
   transition to montage without intention and meaning"). The montage comes in right after the word that completes the
   line's claim (the thing the montage proves), after the face's own reaction, on a strong hit of the song. The refs agree:
   9b7b cuts after "shit ain't so funny anymore, you know" once his laugh ends (1.27 s), then shows why it isn't funny;
   7f5d after "use that cash flow to buy cars, man", then 10 of 11 shots are cars; 64b6 after "some big business moves, you
   know me man", then the team and the deals. Each montage opens the moment the claim is complete, and proves it.
   Every build states the reason (`M.handover(why=...)`), and the first montage shot is the most literal proof of that claim.

7. **Text never covers the face** (the owner 2026-11-18: "if its covering my face, dont do that. move to side or down"). Beats
   §3's 50-66 % placement: the word goes lower, or beside the face, whenever chest height would touch the face or chin.
8. **The word sits where it looks best in each shot** (the owner 2026-11-19: "the text under there look ugly, move it to side or
   put in best look position base on the footage"). Beats §3's fixed centre-chest slot: an even, plain, readable part of
   the frame beside or above the person at head-to-chest height, never low on the ground, with its reason written down.
9. **The montage matches the line and the take's vibe** (the owner 2026-11-19: "dont slap random b roll, put the b-roll that
   match with the talking head and the vibe, has to be intentional"). Same time of day and light as the take, each shot
   with a one-line reason tied to the line; a clip that does not fit stays out even if the montage gets shorter.
10. **Cut on the claim, never mid-conversation** (the owner 2026-11-19: "u can transtion earlier but u keep it til next 2 sec
   making the clip to contine for anthoer message . cut out well"). The face stops at the claim word (and its own
   reaction); the next sentence never runs on before the montage.

## 1. The format in one paragraph
One casual line said to camera in a real lifestyle spot (3.8 to 9.5 s), every spoken word on screen as one giant capital
word, one at a time, dead centre at chest height. The moment the line ends the words stop, a hard cut lands on a hit of
the song, and the song takes over: 10.5 to 12.8 s of the creator's own lifestyle shots cut on the drum hits, ending on a
candid shot of the creator. Total 15.5 to 22.3 s. No lesson, no list, no call to action.

## 2. The two parts
| | 9b7b | 7f5d | 64b6 | 2158 | rule |
|---|---|---|---|---|---|
| line length | 3.8 s | 8.7 s | 9.5 s | 5.0 s | one or two sentences |
| picture under the line | face, one take | B-roll under the voice, face for the last clause (7.0-8.9) | 1.8 s of him in the room, then face | face, one take, whip blur out | face; own B-roll may carry the first part of a longer line (2 of 4) |
| gap: last word -> first montage cut | 1.27 s (laughing, no text) | 0.21 s | 0.10 s | 0.59 s | the face holds its natural reaction, then cuts on the next strong hit |
| montage length | 12.5 s | 12.2 s | 12.8 s | 10.5 s | about 12 s whatever the line's length |
| montage cuts | 11 | 11 | 13 | 14 | |
| last shot | him smiling in his garage, 1.4 s | blue car driving, 1.1 s (laughing driver 1 shot before) | him laughing at night, 3.0 s | his selfie, 0.7 s, then black 0.7 s | ends on the creator, candid or selfie (3 of 4; 7f5d one shot before) |

## 3. The giant word (captions)
- **Every spoken word**, in capitals, one at a time, no punctuation; swear words starred in the middle ("SH*T" 9b7b f72,
  "F*CK" 2158 4.5 s). Measured frame by frame on 9b7b (study/frames/9b7b_words.png) and 7f5d (7f5d_0-3.png).
- **Hard swap**: the next word replaces the last in one frame, no fade, no pop, no scale (0 entrances animated in 4 refs).
  Off in pauses (9b7b f49-51 between "ME" and "BUT"), and off for good the frame the line ends (9b7b f124, 64b6 9.5 s).
- **Place**: centred on the picture's width whatever the speaker does (7f5d "CONSISTENT" centred while he sits left), the
  word's middle at 50 to 66 % of the picture height (chest): ME 58 %, CONSISTENT 50 %, BUSINESS 58 %, KIMCHI 66 %.
- **Size**: one size for the whole video, never fitted to the word: cap height 12 to 16 % of the picture height (ME and
  KIMCHI both 15.5 %); a long word just gets wider (CONSISTENT 55 % of the width).
- **Font**: a heavy grotesque, tight letter spacing (3 refs); a tall condensed bold (64b6). Free matches: Inter 800 at
  -0.045em; Anton for the condensed. Burmese: Noto Sans Myanmar Black, 2/3 the size.
- **Fill**: the "chrome" in 3 refs is not a gradient, it is a picture inside the letters: the word is filled with a bright
  photo of sky, sea and light (KIMCHI shows sea and sky, ME shows clouds, SET a lilac glow from the room). The fill is fixed
  to the screen, so a long word's right end shows more colour than its white middle. 64b6 is one solid red (#D22521)
  with a slight grain. -> In Clyp the fill is the footage's own light (COLOUR-LOGIC): the brightest band of the shot, made
  light and soft, so the word looks cut from the scene's own sky. The solid-colour option uses the footage palette's
  vibrant accent, never a stock red.
- **Depth**: 2 of 4 put the word behind the person where they overlap (7f5d "CARS": the S goes behind his hair, f34-43;
  2158 "KIMCHI": the K goes behind his hand); 9b7b and 64b6 sit in front. -> a setting, default in front (open question).

## 4. The picture
- **Ratio**: 3 refs are 16:9 full frame; 2158 is a vertical frame with the 16:9 picture as a strip (44 % of the height)
  and the photos taller. Clyp edits in the footage's own ratio (the owner's montage rule 4), so: wide footage -> a wide edit.
  The letterbox only when the canvas is vertical and the take is wide (2158).
- **Grade**: contrasty, true black shadows (luma 5th percentile 0 to 8 in all 4), neutral highlights (about 216-226),
  moderate saturation (0.31-0.47), a soft dark vignette in 9b7b, 64b6, 2158. Each shot keeps its own colours.
- **Camera**: no digital zoom, punch-in or push in any ref (0 in 4). All motion is in the shots themselves (handheld,
  driving, a whip blur at 2158 4.6 s).

## 5. The montage
- **Cuts land on the song's hits**: every montage cut is within about 0.05 s of a drum onset (median |offset| 0.02 s,
  `study/beats.json`); on the beat or the half beat.
- **Length per shot**: video shots 0.5 to 1.3 s (mean 0.74-0.91 s; 1 to 2 beats at 103-112 bpm); photos 0.43-0.67 s (one
  beat at 129 bpm, 2158). The format page says 1.2-1.4 s and 2.5 s for photos: measured, the refs are faster.
- **Rhythm**: mostly 1-beat and 2-beat shots mixed; a 3-frame quick flick in 7f5d (16.6-16.7 s); the last shot holds
  longest (1.1 to 3.0 s).
- **What is shown**: the creator's life: cars, a pool, the team at the office, dinners, nights out, cash, travel, friends.
  The creator is in most shots (9b7b 10 of 12, 64b6 9 of 14), candid, laughing, walking, never posing to camera except a selfie.
- **Transitions**: hard cuts (all 4). One signature in 9b7b only: 4 to 7 frames before a cut, the person from the next
  shot (or the current one) is cut out and flickers over the picture in an icy inverted blue, every other frame
  (5.43 s, 6.13 s, 7.23 s, 11.03 s, 11.73 s: 5 of 12 cuts). One ref = a note, offered as a setting. 2158 puts a red
  "MOGGED" censor bar over a friend's eyes once (a meme sticker, one ref, not copied).
- **Ending**: hard end on the last shot (3 of 4); 2158 cuts to black for the last 0.7 s with the song's tail.

## 6. Sound
- **Music from frame 1** in all 4: a hip-hop or trap track with its own rap vocals (demucs vocal stem after the line sits
  at -26 to -34 dB: the song's voice, not the creator's).
- **Level**: two patterns. 64b6 and 7f5d: the song sits 14-15 dB under the voice during the line and rises 16 dB on the
  first montage cut (a drop). 7f5d also opens a silence hole (-58 dB) for about 1 s before the drop. 9b7b and 2158: the
  song only 3-4 dB under the voice and flat. -> default: low under the line, full on the cut (2 of 4), a setting for flat.
- **Sound effects**: none. The automatic counter flagged 1-9 "swishes" per ref; 49 of the 51 sit within 0.13 s of a drum onset in
  the song's own drum stem (the other 2, both 7f5d, sit 0.33 s and 0.93 s from one), and the format page says "let the song be the only sound". Natural sound of the shots: none audible
  over the song.

## 7. Kind of line -> picture (PICTURE-LOGIC for this format)
| The line part is... | Picture | Why |
|---|---|---|
| the whole spoken line (default) | the face, in the lifestyle spot | the line is personal and casual: the viewer meets the person first |
| the first half of a longer line naming an action or thing ("buy a lot of cars", "woke up at noon") | own B-roll of exactly that, under the voice (7f5d, 64b6) | shows what the words describe; the face comes back for the last clause |
| the montage | own lifestyle shots that PROVE the line: the cars for "buy cars", the team for "business moves", the wins for "they laughed" | the montage is the proof of the line, not decoration |
| the last shot | the creator candid or a selfie | ends on the person, the brand is them |
Sound-off test for the montage: with the line hidden, the shots alone should say what the line claimed (7f5d: 10 of 11
montage shots are cars after "buy a lot of cars"; 64b6: the team, the office, the deals after "big business moves").

## 8. What varies, what never varies
Never varies (4 of 4): every word on screen one at a time, centred, one size, hard swaps; words gone when the voice stops;
hard cuts on the song's hits; music from frame 1; no zooms; no sound effects; 15-22 s; crushed blacks.
Varies: the word's fill (picture vs solid colour), depth (front vs behind), B-roll under the line, the music level under
the line, the ending (last shot vs black), the cut-out flicker (one ref).

## 9. Open questions for the owner
1. Word fill default: the footage's own light inside the letters (3 refs), or one solid colour from the footage (64b6)?
2. Words in front of the person (simple) or behind them where they overlap (2 refs)?
3. The icy cut-out flicker before some montage cuts (one ref): keep as an option, on by default, or leave out?
4. Music: low under the line and full on the montage (2 refs), or one level throughout (2 refs)?
5. The montage clips: from the owner's B-roll library automatically (picked to prove the line), or the creator uploads them?
