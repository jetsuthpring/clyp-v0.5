# Premium Talking Head: the format

The synthesis of the whole study, 2026-11-16. The sources are:
- the 22-minute editing tutorial (the playbook): its full transcript with word times, frames every 2 s, and frames every
  0.5 s on every demo and on its finished example;
- 10 reference reels from one editor's page, each studied frame by frame (0.5 s) and word by word.

Study files:
- `study/tutorial/` (a to d), `study/pass1/` (one file per reel);
- `study/pass2/design.md`, `motion.md`, `script.md`;
- `study/board.md` with `study/board/board.jpg` (18 scene tiles);
- `crop/sound-study/` (the sound measurements).

Every claim below was seen in at least two places: a reel plus the tutorial, or two reels.
Patterns only: nothing from the references (footage, art, wording, names) ships.

## 0. The format in one paragraph

One person (or two, podcast style) talks to camera. The face is home: about half the time is on the face, and most trips
off it are one scene and straight back. The edit uses ONE palette taken from the footage itself, and ONE type family:
thin filler words around one bold special phrase per page, which blurs in word by word on the speaker's chest. Concrete
lines leave the face for a picture that shows exactly what the line says: B-roll for an action, a labelled photo with an
arrow or selector box for a kind of person, discs or an object card for named things, a graph for a number. Abstract lines
stay on the face, or become a word card when the words are the picture. Full-screen scenes sit on a near-white ground with
soft long shadows and out-of-focus depth marks. Every event has its own quiet sound. The feel is calm, lit, expensive.

## 1. Line kind -> scene (204 passages: 10 reels + the tutorial's finished example; the kinds below add to 202, plus one caption-only passage and one wordless burst)

| The line is... | n | On the face | Off the face goes to | Template scene |
|---|---|---|---|---|
| a description | 41 | 66 % | a picture only when the thing can be SEEN (skin, a mirror moment, a metaphor to picture) | face; `side`, `broll` |
| the big point | 38 | 68 % | a words-only card, or the literal object of its metaphor | face (biggest caption); `word`, `behind`, `object` |
| a specific named thing / proof | 24 | 12 % | one picture of that thing: object card 9, image 5, B-roll 5 | `object`, `discs`, `snap`, `broll mode=box` |
| a question | 19 | 68 % (13 of 14 outside one reel) | rarely a card | face |
| a number / trend | 16 | 19 % | a graph or a counted set, built on the voice | `chart`, `discs` |
| an announcement ("here are the steps") | 14 | 86 % | only a brand name or a named title | face |
| an action | 14 | 7 % | footage of that exact verb (an interface when it is done on a screen) | `broll` |
| a transition line ("what does that mean?") | 13 | 85 % | - | face, thin words only |
| a person described | 9 | 11 % | their picture, labelled, with an arrow or selector | `selects`, `broll mode=arrow` |
| a list | 6 | 33 % | one clip or one step per nameable item | `selects`, `snap`, `discs` |
| a quote (third party, definition) | 4 | 50 % | a card with the whole sentence | `word` |
| a personal line + its proof | (3 reels) | - | the speaker in a framed box, the words under it | `inset` |
| call to action | 2 | 100 % | - | face |

Totals across all passages:
- **Passages by scene:** A-roll 106, image 32, B-roll 23, object 14, word card 8, graph 7, interface 7, split 3, quote card 2.
- **Share of time:** face 51 %, pictures 26 %, full screen 21 %, split 2 %.
- **Tutorial rule book:** 57 % A-roll, 24 % B-roll, 18 % full screen.

**The sound-off test** (`library/template-studies/PICTURE-LOGIC.md`): could a viewer guess the line from the picture with
the sound off?
- 78 of 98 pictures pass on their own and 16 pass only with their words (88 reel pictures plus the tutorial's 10).
- The 4 that fail are all mood or keyword pictures: a drummer for "the force that pulls", clouds for "tiny audiences", an
  old computer for "run your ad", and a wordless burst.

## 2. Planning rules (from the script pass; the counts are in `study/pass2/script.md` section 6)

1. **The face is home.** Plan in pairs: face, picture, face. 55 of 71 trips off the face are one scene. A run of 3 or more
   scenes is always one sentence split over its parts.
2. **Announce on the face, describe with a picture.**
   - Announcements stay on the face (12 of 14), and so do transition lines (11 of 13).
   - Reasons, consequences, opinions and feelings stay on the face too.
3. **Concrete lines leave the face.**
   - An action gets footage of that verb (13 of 14). Search by the verb.
   - A named thing gets one picture of it (21 of 24).
   - A described person gets their picture (8 of 9).
   - A number gets a graph or a counted set (13 of 16). Never draw a number nobody says.
4. **In one sentence, the clause with the concrete noun gets the picture.** The clause that judges, warns or talks to "you"
   goes back to the face, so split the sentence at the comma. This is a habit (seen in 2 reels), not a law.
5. **One picture per line.** No picture repeats in 186 reel passages (one borderline case in DUOO, where a post card slides aside and carries on in changed form). A scene comes back only as a payoff, in changed form:
   the tutorial's threshold scene returns 44 s later with the discs breaking through.
6. **Abstract words get words, never a mood picture.** Use a word card or a giant word behind the head.
7. **The speaker's own past or proof is shown only with their own photos or clips.**
8. **Save one signature move for the one word that matters most** (8 of 10 reels). Examples: the threshold breaking, a
   colour used once.

## 3. Colour (method: `library/template-studies/colour-from-footage/COLOUR-LOGIC.md` + `footage_palette.py`)

**Four colours for the whole edit, all taken from the footage:**
- a vibrant accent for the special words: the room's brightest coloured light, made clean;
- a dark rich accent for shapes, discs, pills and tags: the darkest warm surface, moved toward red;
- a white and a black, both tinted toward the accent.

**Tutorial example:**
- The lamp `#FACE7C` gives gold `#F2E186` (specials) and orange `#8E4A2B` (shapes).
- The neutrals are warm white `#F6EBE2` and warm black `#15110E`.
- In the finished reel: gold `#F3E79E` on the A-roll, cream `#F6F2EC` grounds, rust discs `#B2653C`.

**How well it holds in the reels:**
- The rule holds in 7 of 10 reels. Each takes its accent from the room: a green sign, a wood wall, a curtain, a peach
  wall, room greens, an olive shirt, a navy jersey.
- Exceptions: one brand lime (DP6), one lavender with no source in the footage (DUOO), one unclear (DVD9).
- Special words sit at OKLCH hue 65-123, L .83-.97 (median .88), C median .11.

**The dark accent has two tiers:**
- plates behind A-roll words: L .22-.34;
- shapes and headlines on cards: L .41-.51.

**Where the footage rule bends (measured, kept in the template):**
- Card grounds are near-neutral white in 7 of 9 reels (C under .005), not the tinted white. The engine pulls the light
  ground 60 % toward a neutral `#F7F5F2` and keeps the tint on the text.
- An accent never sits on a light card (0 references). On light grounds the special word turns to the tinted black, and
  shapes use the dark accent.
- A stamp red appears only for an alarm word (2 reels).
- Where `footage_palette.py` misreads: it skips a dark, strongly coloured shirt (DRZ navy, DcY olive). Then the source is
  picked by eye (`palette.json` can be written by hand).

**The A-roll fade:**
- The lower 25-40 % of the frame falls to the tinted black (9 of 10 reels), so thin words read with no plate.
- Never pure `#000` (9 of 10).

**the owner's proof footage** (raw yap 2; read off the frame where the script picks skin):
- accent `#FED6AD`, dark `#845050`, light `#F8E9E5`, black `#16100F`;
- the source is a warm peach from the skin and the window light.

## 4. Type

**Font and weights:**
- One family. Filler words are thin (300-400) and the special phrase is bold (600-700).
- Sans in most reels; a serif italic for the special in some (the template setting `font: serif`).
- The template ships Urbanist (variable) and Instrument Serif italic, plus Noto Sans Myanmar.

**Pages:**
- Up to 8 words per page (median 4), one clause per page.
- Each page has ONE special phrase of 1-3 words, or none: a thin-only page for transition lines.

**Sizes:**
- The special is .039-.091 H in the reels (median .058).
- The tutorial's own build fills 65-81 % of the frame width. **The template follows the playbook:** about 72 % of the width,
  clamped to .040-.105 H.
- Thin words are .016-.033 H.

**Line structure:** the lead words sit thin above the special (left-aligned to it), the tail sits thin below
(right-aligned to its end).

**Where the words sit:**
- On the A-roll, at .42-.70 H, never lower: on the chest, with the chin about on the .50 line.
- On B-roll, around .47 H, or in the empty side.

**Callouts:**
- **Speaker name card:** 6 of 10 reels have one, always on the first shot inside 0.5 s, but each in its own form (a
  green box at chest height, a name at the right edge, a serif name behind the head, an outlined box or pill at .60-.70 H)
  and with its own entry (wipe, type-on, slide or block flash).
  - The template takes the TUTORIAL's card: a white plate with the name in black and a thin role line under it.
  - It sits lower left at .815-.85 H; a second speaker gets one on the opposite side.
  - It holds 1.5-3 s and has no exit animation.
- **Light-ground cards:** the special is the tinted black and heavy. A word tag (dark accent, light text) is for one
  single word only.

**"None" claims (each counted, `study/pass2/design.md` section 4):**

| Never seen | Count |
|---|---|
| outline on caption letters | 0 of 10 |
| hard offset drop shadow on captions | 0 of 10 |
| emoji | 0 in 188 passages |
| an accent word on a light card | 0 |
| pure black fade | 1 of 10 |

## 5. Motion (medians at 30 fps; `study/pass2/motion.md` section 7)

| Move | Value | Why |
|---|---|---|
| Opening | zoom-out from 1.24x (8 of 10 reels; the tutorial's demo 1.17x, its finished example opens on a white bloom), 0.85 of the distance kept per frame, 90 % home by f14, no overshoot, 7 f blur-in | frame 0 moves without a cut |
| Name card | lands within 0.5 s, blur + scale 0.9 -> 1 over 8 f | answers "who is this" once |
| Caption word | blur-in 3 f in the reels, about 8 f in the tutorial's build (template: 7 f, the playbook's); next word starts when the last is 3/4 sharp | the line ripples on with the voice |
| Caption lead | specials 4-10 f early, filler 0-6 f late in the reels; the tutorial asks for early | Clyp's shared lead (3 f, `caption_lead.json`) for every word |
| Page leave | 3 f blur-out or a hard swap | |
| Cuts | 84 % hard cuts; 14 % blur-crosses (3 f out, 7 f in), mostly picture -> face | the motion lives inside the shot |
| Cut timing | about 1 f before the line's first sound, 91 % within ±6 f | the picture changes with the thought |
| Return to the face | settle from 1.12x over about 13 f, or push to 1.09x over 11 f (36 of 65 returns move) | the face arrives, it does not just reappear |
| Jump-cut reframe | 1.1-1.15x, 0 f | hides the cut |
| Picture inner zoom | 10-30 % over 30-60 f; some reels step at 15 fps | still pictures never sit dead |
| Elements | land on their noun (median 0 f, range -6 to +5); a wipe or box starts 5-17 f early so it is complete on the word | the viewer counts with the speaker |
| Pop | 4-6 f, about 105 % overshoot (discs: object first, then the disc grows under it with its shadow, 6-8 f) | |
| Draw-on (arrow, ring, line) | about 6 f (4-13), ease-out | |
| Bars | 12-15 f each, staggered | a number felt as a height |
| Into a full-screen scene | a hard cut in the tutorial's finished example; the scene LEAVES with a blur-out back to the face (a white bloom in is only a demo at 6:35, so the template keeps it for a beat that asks for it) | the light change is hidden on the way out |
| Payoff | the threshold scene: one disc per name rises through the dotted line, the pill shatters | the setup 40 s earlier pays off |

## 6. Sound (`crop/sound-study/`, the tutorial's audit at 19:16-19:33, `study/pass2/motion.md` section 5)

**How dense:**
- The tutorial's finished reel has 85 cues in 63 s (about 81 a minute).
- The reels have about 28 a minute (range 10-42). This count is thinner than it looks: a full sound study was run on 4
  reels only (DP6, DRZ, DZk, DcY); for the other 6 the count comes from the motion pass, so read it as a rough figure.
- The template follows the playbook (dense) but keeps every cue small.

**Each event kind has its own sound family, and a repeat never uses the same file twice in a row:**

| Event | Sound |
|---|---|
| special word | soft UI pop |
| tail line | dull click |
| name card | pluck |
| still-photo cut | camera shutter |
| selector box | soft glitch |
| bar or line | highlighter stroke |
| pan or rise | whoosh, starting 0.3-0.4 s early so it peaks on the cut |
| bloom | a breath of air |

Filler words and returns to the face are silent.

**Levels:** effects sit 9-19 dB under the voice (shutter loudest, cut air quietest).

**Music:**
- Picked by ear from about 10 previews.
- The drop lands on or near the first cut (about 2.0-2.5 s in the tutorial reel).
- The bed sits about 13 dB under the voice, swells a little on picture runs and drops out under a call to action.

## 7. Pacing

**Passages per 10 s:**
- 4.4 / 4.1 / 3.2 by thirds: the edit slows toward the end (10 of 11).
- Median 2.8 cut-aways per 15 s.

**Passage lengths (median):**
- face 2.07 s (0.54-7.56);
- picture 2.19 s;
- full screen 2.50 s.

**Longest time off the face:**
- 3.6-6.7 s in the reels; the tutorial example holds 11.0 s once.
- The template warns over 8 s.

## 8. Hook and ending

**Hook:**
- It opens on the face (11 of 11): a zoom-out settle in 8 of 10 reels, a white bloom in the tutorial's example, and a
  name card in 6 of 10 reels.
- The first page is the big question or the claim, with the special phrase set biggest.
- The first picture comes at a median 2.15 s, on the first noun or verb that can be drawn.

**Ending:**
- It closes on the face (10 of 11), usually right after one last picture (7 of 11).
- The closing face is held long (median 4.1 s), and the last words are the big point.
- A hard stop 0.25 s after the last word.

## 9. The four questions, per scene type

| Scene | Why this design | Why these colours | Why these effects | Why this animation |
|---|---|---|---|---|
| A-roll + captions | the face says who; one special phrase per page is the reason to keep watching | special in the room's own light, so the word looks lit by the scene | the bottom fade gives thin words a dark ground on any shirt | words blur in on their word, so reading keeps pace with listening |
| B-roll + cinematic text | the clip shows the verb or noun; the text says what the clip cannot | words take the room's palette, the clip is warmed to match the A-roll | rough grain, darkened blurred edges, so stock sits with the A-roll | slow push; text blurs in |
| Arrow / selector / ring / leading line | ties a word to a visible thing: the sound-off proof | thin white only, never fighting the footage | hand-drawn curve reads as a note, not UI | draws on after the label lands, complete on the word |
| Photos with selector boxes | a kind of person and what they do, shown three ways | the photos' own colour | the box frames the proof | pan + shutter on each still cut |
| Text behind the subject | the face stays while the key word fills the room | accent on the dark photo | depth: the subject covers letters | words blur in behind the figure |
| Picture beside the words | one named thing explained, or a person in a state | near-white ground, dark special | cast shadow, a blurred copy as a depth mark | slides in from its side, slow drift |
| Discs per name | named things become countable objects | dark-accent discs on the light ground | long soft shadow, out-of-focus corner arcs | one disc per name: object first, disc grows under it |
| Threshold | "too high" becomes a height you can see | dotted dark line, dark-accent pill | a light column rises under each disc | each disc rises through on its name; the pill shatters once (the payoff) |
| Graph / bars | a number felt as a height | one accent family, gradient fading to the ground | no grid, no axes | bars grow on their numbers; the line draws, the number blurs in |
| Real photos snapped on | many real examples at once | the photos' own colours | white stroke, small tilts, drop shadows make photos objects | one photo per noun, snapping on with a tap |
| One object centred | one thing in focus, a product-shot look | near-white ground, dark heavy word | long hard diagonal shadow, thin corner arcs | rises a little and settles; slow push |
| Illustrated poster | the key promise as a calm picture | soft circle in a tint of the dark accent, one word in a dark tag | pills either side add the two named levers | pills pop on their words |
| Word card | when the words ARE the picture, take everything else away | one flat palette colour (dark accent toward black) | grain only | the whole thought builds word by word; a slow push |
| Me in a framed box | a personal line plus "this is the proof" | near-white ground, shadow in the dark accent | a long soft 45-degree shadow | the box settles 1.088 -> 1 over 20 f, the shadow sweeps in |
| Name card | who is talking, once | white plate, black name | none | blur-in, gone with no exit move |

## 10. What stays ours

- The cut (Clyp's clean cut).
- The pictures (Clyp's trained picture hunt, Pexels, the creator's own B-roll first).
- The sound kit (CC0 files, `aurai-sound` mix and stems).
- The creator's brand and name card, and the checks.

Never from the references: their footage, illustrations, molecules, words, names or music.
