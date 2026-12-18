# Minimal Cards: the format

## 0. The rebuild of 2026-11-16 (this section wins over everything below it)

the owner rejected the word-card version: "mostly just white and blue back cover... not seeing those clean visual style... not
seeing those transition effect... dont use the creator b-roll any more cuz its not how this edit style work instead just use
visual and photo", then "only one transition effect being used multiple times, make it vary and a bit long, study the pacing".
He liked the blue-graded painting with the torn-paper burst and the object call-outs most. The style was rebuilt from two
newer studies: `material/yt/LOOK.md` (the scene recipes, the hero painting, colours, sizes, the caption system) and
`material/VISUALS.md` (how pictures enter and leave, the return to the face, pacing). Sections 1-14 below are the first
study (plain word cards) and are kept for the record only; where they disagree with this section, this section holds.

**What the edit is now.** Every shot off the face is a treated picture with cinematic words set in its gaps:
- `paint` a warm low-key classical painting (public domain), paper + canvas texture moving with it, a slide-in or push,
  a blue highlight box wiping behind one word.
- `hero` the one hero line per edit: the painting warm, a white flash, then the same painting navy with a torn-paper burst
  of the warm colours growing round the head over a push; the last line left as a ghost; the key word in Playfair Bold Italic.
- `ink` a cut-out (bin/lift) as an electric-blue ink monotone with dry-brush edges and a painted halo on halftone paper.
  The ink is levelled per picture (its own dark and light points), so a dark painting still prints with paper-white lights.
  A wide cut-out stands centred like an object with the word on its foot; a tall one bleeds off the bottom.
- `arc` a glowing blue arc on black, a white dot riding to its crest, the picture under it as glowing line-art (grey first,
  blue two frames later).
- `line` a thick azure line that runs into each key word, stops short of it, carries on after it; the camera pans on with a
  strong eased move and motion blur, only after the word has landed.
- `graph` a dark ruled graph, a white glowing line led by a blue ball: rise, flat, dip, stairs.
- `quote` the deep-blue quote card, rare. `text` words alone on paper, rarest (about 1 in 25).
- `prints` (photos as prints with a border, shadow and slight turn) and `stock` (graded stock) are kept for an edit whose
  picture family is photos. One picture family per edit; a repeated idea reuses the same picture.
- No creator B-roll anywhere. Pictures come from the trained picture hunt (Pinterest first), public-domain paintings from
  Wikimedia Commons, or free stock, each recorded in `assets/pic/sources.json` (the build warns on a missing one).

**Captions.** One key word big (Inter ExtraBold 800 or Playfair Display Bold Italic) with the small words (Inter Medium,
about a third of the key word) on a line above, left-aligned to it, and below, right-aligned to its end. Lines of five words
or fewer; a lone word never strands after a full line, and a line of only small words joins the line before it. Each word
blurs in over 5 frames on its own word, the blur starting a frame ahead so it reads as on at the shared caption lead
(3 frames). The hero word strobes in over 6 frames. On some edits the words on a picture blur out over the last 3 frames
before the return. White on pictures and dark grounds, black with a blue key word on paper.

**Transitions.** Into a picture: always a hard cut with motion on the incoming shot, varied and never the same twice in a
row: blur + scale settle (10-12 frames), whip (5 frames of streak out, 10 in; only between two pictures), slide up
(8 frames), white flash, burst reveal (a torn-paper mask growing over 10 frames; only between two pictures, off the face it
read as a stain). Back to the face: ONE soft effect per edit, used on every return, picked per edit from the title or set:
frost (~12 frames), gold leak with streaks (5), red leak (3-5), blue flash with scanlines (4-8). That per-edit return plus
the varied entries is the variety the owner asked for.

**Pacing (VISUALS.md, with the compromise).** A picture within 3 s, at least 2 every 12 s; a picture comes in on its noun
and leaves on the next cut; open and end on the face; never more than 4.5 s off the face. The reels run cards of 0.6-0.7 s
in runs of 2-4 and ~9.6 layout changes per 10 s, but their cards are bare word cards; this style's scenes (a burst, an arc,
a line with pans) need 1-3 s to read, so the edit runs 6-8 layout changes per 10 s (scene changes plus the hero's flash and
the line's pans), pictures 0.8-3 s in runs of 1-3, face shots about 2 s, pictures 45-60 % of the time. `finish()` prints
the layout changes per 10 s in thirds.

**Sound.** Quiet and premium, all CC0: a click as a key word lands and on about 2 in 3 hard cuts into a picture; a soft
whoosh on the whip, slide, pans and the arc; a breath of air on the flash; a paper sound on the burst; a pencil stroke as a
graph line draws; returns silent; a soft flat bed. Each sound is its own stem (`sound_pairs.py mix`).

**Planning (METHOD.md).** Each visual beat (one thought) gets three options from three different scene types, each with a
title, a one-line description against the beat's words and its pictures; they go to Clyp's Visuals step as one slot
with Claude's pick and two alternatives, each a page that plays the beat; the pick feeds the build.

**Proof.** raw yap 1, 47 s: 30 windows (13 face, 17 pictures: hero, 8 paintings, 2 ink, arc, line, 2 graphs, quote, text),
pictures 56 %, return "gold", 39 sounds, caption sync PASS (-2.2 frames, meant -3).

Study of 2026-11-15. References: 9 short vertical reels from one editor's portfolio (the owner: "those are the type we looking
for"), plus a 21-minute tutorial video about a "minimal" talking-head style (seen at 15 s steps; used for the reasons, not
the numbers). Each reel shows the raw take beside the finished edit inside a portfolio frame (a "before / after" or
"raw / finished" card and a call to comment). **That frame is the editor's showcase, not the format.** Every measure below is
taken inside the finished card only, cropped to 9:16 (`crop/refs/<id>.mp4`, 540x960).

| id | words | kind |
|---|---|---|
| DexAKxnpyTS, DZMjXCSJdMq, DfP-XYDJuuL, DaDCHnQpPWx, DecLR5LJOaL, DepQy5YJYVN, DfSpif5JyDl | 27-53 | the card format (the 7 the rules come from) |
| DfclboCJ4GT | 50 | the same clip as DepQy5YJYVN, cut again: used to check which choices repeat |
| DZj0BJapeo_ | 20 | the cinematic variant: no cards, full-frame film pictures with the one word over them (the B-roll rule) |

Nothing from the references is reused: no footage, wording, logos or pictures. The chrome objects are only a kind of picture.

## The first study (word cards, superseded by section 0)

## 1. What it is in one line
A talking head cut into short bursts of **full-frame word cards**: the key words of a sentence land alone on a plain white or
deep navy card, one after another, then the face comes back through a frosted blur with **one small white word at a time**
under the chin. Quiet, premium, almost no motion graphics. The words do the work.

## 2. The decision logic (why each thing happens)
- **Cards carry the sentence's spine, the face carries the rest.** The card words are the nouns and verbs that make the
  point (DZM 0.0 "the smartest", 1.6 "everything", 2.5 "they decide", 4.0 "the opportunity"; DfP 0.0 "discipline", 3.9
  "motivation", 7.7 "obsession"). Filler and connecting words stay on the face as single words.
- **A card run opens every video** (7 of 7 have a card in the first 1.1 s, 6 of 7 at frame 0): the hook is said as cards.
- **Cards come in runs of 1-4 (median 2) and every next card swaps ground**: white then navy then white (29 of 29
  card-to-card cuts alternate). The swap is the rhythm; two white cards in a row never happen.
- **Navy is for the short connecting beat, white for the payoff word.** Navy cards hold the short words or the said-before
  phrase ("is" x3 in DfP 1.2 / 5.2 / 8.9, "here's", "nobody", "to", "have" in DepQ); white cards hold the concept and get the
  picture (DfP "discipline / motivation / obsession", DepQ "great life", "whine").
- **Brackets mark the ironic or judging word** on navy: "[surprising]" (Dex 8.1), "[third]" (Dex 13.1), "[shut up]" (DepQ 5.2),
  "[gratitude]" (DepQ 11.0), "[powerful]" (DfS 1.9), "[negotiation]" (DfS 10.0). 4 of 7 videos, 1-2 times each.
- **The key word goes navy and large on white, with a small lead word above it** when the line names the thing:
  "the / smartest", "they / decide", "the / opportunity", "certainty / in life" (DZM 0.6, 2.5, 4.0, 10.2; DaD 2.5, 4.5, 8.5).
- **A serif italic second word** sits small under or after the key word when the line adds a qualifier: "deep *level*"
  (Dex 7.0), "certainty *in life*" (DZM 10.2), "absolute *certainty*" (DZM 8.3), "hear you *whine*" (DepQ 10.0), "think *is good*" (DZj 5.0).
- **A picture only on a white card, only for the concept word, and always one object**: a chrome or silver 3D object, cut out,
  centred above the word, the word overlapping its foot: an iceberg on "deep" (Dex 6.6), a winged running figure on
  "discipline / motivation / obsession" (DfP 0.4, 4.4, 8.2) and "so" (DfS 1.0), a star on "great life" (DepQ 1.1) and "output"
  (DfS 8.6), chat bubbles on "whine" (DepQ 10.2), a logo-like icon on "social media" (Dex 1.6). 6 of 7 videos, 1-3 each.
- **The face comes back whenever the speaker explains, lists or gives the "you" line**, for 1.1-5.7 s (median 2.1).
- **The cinematic variant** (DZj) puts a film-still picture full frame on the concept ("idea" = an eye macro, "think" = a
  figure in a field), still with one word over it. That is the B-roll rule: a picture that IS the word, held 0.5-1.5 s.

## 3. Layouts (measured on 1080x1920)
| layout | share of time | geometry |
|---|---|---|
| face | 35-64 % (median 51 %) | full frame, the take as filmed, slow push-in |
| white card | 16-41 % | #FFFFFF full frame, text centred on the frame's middle (centre y 0.50 in 30 of 33 measured cards) |
| navy card | 9-23 % | #002258 full frame (measured 0,34,88 on 6 of 7 videos; DZM 2,36,87), white text, centre y 0.50 |
| picture card | inside white | object 0.28-0.37 of the height, 0.42-0.65 of the width, centred x, its centre at y 0.44-0.49 |
| B-roll (variant) | DZj only | full frame, one word over it |

## 4. Captions on the face
- **One word at a time** (every word, every face shot, 7 of 7): no groups, no karaoke, no box, no highlight colour.
- White, bold grotesque sans, lowercase as spoken, tight letter-spacing (about -0.035 em). Closest free face: **Inter Tight 700**.
  Burmese pairing: Noto Sans Myanmar 700, 2/3 the size.
- Size: ink box (ascender to descender) 0.045-0.067 of the height, median 0.054 -> font about 0.055 H (106 px on 1920).
- Place: centred, its middle 0.50-0.65 of the height: **just under the chin, on the chest**, picked per video from where the
  face sits (DfP 0.64 with the face high, Dex 0.50 with a seated wide frame). It does not move inside a video.
- A soft dark shadow, no outline. The word swaps hard on its own onset (one frame before).
- After a card, the first word shows when the frost clears (4-5 frames into the return), never on the frosted frames.

## 5. Card type
- Plain card word: same face and weight as the captions, about 0.055 H, near-black #0A0A0A on white, white on navy. 1-3 words.
- **Words build in place**: the whole phrase is laid out centred, and each word fades in at its own place on its onset
  (opacity 0 -> 1 in 4-6 frames, a 2-4 px rise; DZM 9.2-9.9 "there's . no . absolute" with wide word gaps, Dex 1.4 "flattened"
  -> "flattened out"). A word that arrives mid-fade reads light grey on a still frame: that is the fade, not a grey style.
- Key word: navy on white, about 1.5x (0.08 H), lead word above-left at 0.4x in near-black.
- Serif accent: Playfair Display italic, about 0.55x, under the key word, offset right, in the same colour.
- Brackets: thin brackets with a space inside, "[ word ]", white on navy, same size as a plain word.
- Typewriter (once, DZM 6.6-7.1 "that's tru" -> "that's true in life..."): letters by onset on a white card, for a line said
  as an aside. Rare; never more than once.

## 6. Camera
- **Slow push-in on every face shot**, starting from 1.0 at each return: +4 % (Dex 3.2-5.6), +9.4 % (DecL 7.2-9.1), +10.6 % (DZM
  5.4-7.3), +14 % (DfS 2.6-7.7), +18 % (DepQ 1.8-4.6). Speed is highest at the start and slows (fits 1 + 0.18 (1 - e^(-t/2.6))).
- Punch-ins: none (0 snaps over 21 face shots). No shake, no pan, no rotation.

## 7. Transitions
- face -> card, card -> card: **hard cut** (64 of 64 measured cuts are hard on the card side).
- card -> face: **frosted blur-in** on 18 of 20 returns (the 2 others: DZM 10.4 and Dex 13.3 come back sharp). Frame by frame
  (DepQ 1.37, Dex 2.73, DfS 2.13): frame 0 heavy blur; frames 1-3 the same blur under a milky white veil (brightness 71 -> 138
  on a 76 base, about 35 % white); frame 4 the veil half gone; frame 5 the veil gone; the blur then clears to sharp by frame
  10-13 (sharpness 0.04, 0.06, 0.09, 0.19, 0.43, 0.88 of normal), the radius falling about evenly. Total about 0.4 s.
- Flashes, dips, whips, zoom-throughs: none (0 of 64 cuts).
- The loop seam: none; the videos end hard on the face mid push (6 of 7; DecL ends on a white card).

## 8. Rhythm
- Card: 0.33-1.77 s (median 0.75, middle half 0.60-0.97), 50 cards.
- Face shot: 1.07-5.67 s (median 2.1, middle half 1.4-2.95), 21 shots.
- Card time 36-65 % of the video (median about 45 %). About 4 cards for every 10 s.
- The cut always lands 0-2 frames before the word that the next picture shows; no word is cut in half.

## 9. Sound
- **Music**: a soft, slow bed with sustained chords and a low pulse under every video (non-voice stem 7-18 dB under the
  voice, median about 9.5 dB). No hits on cards, no drops, no ducking measured.
- **Sound effects** (each cut checked on its high band, the separated non-voice stems):
  - face -> card: a short click on 11 of 15 cuts (about 30 ms tail, starting 0-50 ms after the cut, median +25 ms).
  - card -> card: a click on 15 of 29 cuts (median +7 ms), the same kind.
  - card -> face (the frost): silent on 18 of 20.
  - Longer swishes: 5 of 64 cuts (tails 0.18-0.33 s): rare, not a rule.
  - Level: the click window sits about 11 dB under the voice's loud parts (median of 26).
  - Booms, risers, dings, whooshes: none as a rule.
- Kit (Clyp's own CC0 sounds, never the references'): `click-soft.wav` (26 ms), `click-mouse.wav` (38 ms), `tap.wav` (25 ms).

## 10. Hook and ending
- Hook: the first spoken words as a card run (2-4 cards, alternating ground, the key word last), then the first frosted return.
- Ending: on the face, the last word on screen, a hard stop shortly after it, mid push.

## 11. Colour and ground
White #FFFFFF and navy #002258 only, plus the take's own colour. No brand colour, no gradient, no texture in these 7.
The tutorial's own examples use a textured paper ground and a blue figure: a richer cousin of the same "few colours, one
word, one object" idea.

## 12. What varies, what never varies
Never varies: one word on the face, hard cuts into cards, alternating grounds, the frost return, slow push, two grounds only,
centred type, a card run first. Varies: caption height (follows the chin), card share (36-65 %), whether there are pictures
(6 of 7), brackets (4 of 7), key-word size cards (2 of 7), serif accents (4 of 9).

## 13. Ten example passages
1. DZM 0.0-1.07, white "the / smartest" (key, lead above): the thesis noun, not the face; beat a face open.
2. DZM 1.07-1.5, navy "everything": short, the swap keeps the beat; beat a second white card.
3. DexAK 2.73, frosted return on "way": the shot comes back soft so the cut from a flat card is not a jolt; beat a hard cut.
4. DexAK 6.6, white iceberg + "deep" + serif "level": the one concept gets the one object; beat a stock photo.
5. DexAK 8.1, navy "[surprising]": the judging word bracketed; beat a coloured highlight.
6. DfP 1.2 / 5.2 / 8.9, navy "is" each time: the repeated verb is the hinge of a 3-part definition; beat skipping it.
7. DfP 0.4 / 4.4 / 8.2, white figure + the three nouns: one object reused as the motif of a list; beat 3 different pictures.
8. DepQ 1.37-4.63, face 3.3 s while the list is introduced: explaining stays on the face; beat cards for every word.
9. DZM 9.2-9.9, navy "there's . no . absolute" building word by word: a slow line read word by word; beat a single word.
10. DfS 2.13-7.8, the longest face shot (5.7 s) on the reasoning: the face for the argument; beat more cards.

## 14. Open questions for the owner
- The navy is the reference's own colour. The template keeps it as the default with a setting for the creator's brand
  colour instead. Is navy right for Clyp, or should it start on the brand colour?
- Pictures: chrome 3D objects come from the picture hunt (cut out, on white). Fine as the default kind?
