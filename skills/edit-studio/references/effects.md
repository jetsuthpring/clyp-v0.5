# Effects: caption design, stressed words, zooms

The Look stage's choices (the brief's `caption type` and `ZOOMS` lines) and the code that makes them in a
HyperFrames build. Every snippet here was rendered and checked in `effects-example.html` (same folder): a 6-second
test on real footage. It is drawn in the creator's brand, never a fixed look: fonts `Brand Main` / `Brand Accent` and
colour `var(--accent)`, set from `~/.claude/creator-profile/profile.json` (or copy the style skill's own `@font-face`
rules, which setup already filled). The example's own `--accent` (a loud magenta) and its two `@font-face` `src` values are
stand-ins: whenever you copy from it, ALWAYS replace them with the creator's accent and fonts, never ship the stand-ins.
Use the same timing and values unless the style skill says otherwise. GSAP, one
paused timeline `tl`, global seconds. `#cam` = the camera layer, `#frame` = a wrapper round the camera layers.

## Caption design (`look.capType[layout]`)

- **words**: the most words in one caption (a fitted stack keeps its own shape: Lines doesn't apply to it, Words still caps it). Group the transcript into captions of at most that many words, breaking at
  phrase ends (never end a caption on the first word of the next sentence). 1 = one word at a time.
- **lines**: 1, 2 or 3. Split each caption's words into that many balanced lines (`<br>`); one line never wraps.
- **accent**: `false` = one font, one colour, one size all the way through: no accent font, no accent colour, no big anchor word (a
  fitted stack becomes plain lines). `true` = the style's emphasis on the words they stress (`emFont` if they chose one).
- **anim** (how each caption appears):
  - `cut`: `tl.set(cap, {opacity: 1}, t0); tl.set(cap, {opacity: 0}, t1)`. No movement.
  - `pop`: `tl.fromTo(cap, {opacity: 0, scale: .6}, {opacity: 1, scale: 1, duration: .35, ease: "back.out(1.6)"}, t0)`.
  - `fade`: `tl.fromTo(cap, {opacity: 0}, {opacity: 1, duration: .3}, t0)`.
  - `words`: word by word, each word fading UP into place on its own: `fromTo(w, {opacity: 0, y: 18}, {opacity: 1, y: 0, duration: .3, ease: "power3.out"}, wordTime - lead)` (lead e.g. 0.22 s).
- **Fitted stack** (the fitted-stacked-captions skill renders it): `anim` `words` = its default word-by-word reveal; `cut`, `pop` or
  `fade` = plan `"reveal": "whole"` (each caption appears whole on its first word) with `"emIn"` = their stressed-word animation
  (`fade`, `flicker`; anything else fades). Never ship word-by-word when they picked cut.
- **font / emFont / spacing / size / color / accentColor**: see SKILL.md §3 "Caption type". Size scales every word, the stressed word too.

## Stressed words (`emAnim`, only with accent on)

The words they stress: the caption's anchor (fitted stack) or the word the style emphasises. Pick by meaning and by how they
said it (louder, slower, a pause before).
- `pop`: `fromTo(w, {scale: .6, opacity: 0}, {scale: 1, opacity: 1, duration: .4, ease: "back.out(1.8)"}, t)`.
- `fade`: `fromTo(w, {opacity: 0, y: 26}, {opacity: 1, y: 0, duration: .5, ease: "power3.out"}, t)`.
- `flicker`: on-off-on-off-on in 60 ms steps, ending visible:
  `[0, .06, .12, .18, .24].forEach((d, k) => tl.set(w, {opacity: k % 2 ? 0 : 1}, t + d))`.
- `glow`: `fromTo(w, {textShadow: "0 0 0 rgba(255,255,255,0)"}, {textShadow: "0 0 24px rgba(255,255,255,.95), 0 0 48px <accent>", duration: .4, yoyo: true, repeat: 1}, t)`.
- `echo`: the signature echo below, on that word.

## Signature echo (caption style `signature`, or `emAnim: "echo"`)

Plain captions everywhere, and on the words they stress (one word, or a phrase of three at most) a signature moment: the
phrase three times in a CSS grid cell (same position), the solid one in the accent font/colour, one outlined ghost above and
one below (`color: transparent; -webkit-text-stroke: 3px <accent>`, opacity .55). **The solid word comes in first, then the
ghosts, each at its own time**:
```js
tl.fromTo(main,  {y: 28,  opacity: 0}, {y: 0,   opacity: 1,   duration: .45, ease: "power3.out"}, t);        // the word
tl.fromTo(above, {y: -60, opacity: 0}, {y: -88, opacity: .55, duration: .45, ease: "power3.out"}, t + .24);  // ghost above
tl.fromTo(below, {y: 116, opacity: 0}, {y: 88,  opacity: .55, duration: .45, ease: "power3.out"}, t + .5);   // ghost below
```
Size ~190 px for one word on the 1080 frame (shrink to fit 940 px), spacing ±88 px. Hold it at least 0.8 s, never over the face.
With accent off it is one plain heavy line instead (no ghosts).

## More caption styles (`highlight`, `bold-caps`, `minimal`, `neon`, `hard-shadow`, `underline`)

The same grouping, lines and animations as above; only the type differs. Sizes are on the 1080-wide frame (scale them by
`size`); `<accent>` = their accent (`accentColor`, else the brand accent); `.em` = the stressed word (accent on only). These
match the app's previews (`app/public/studio.css`); snapshot them with `motion_check.py` like any other effect.
```css
.cap.highlight    { font-weight: 800; font-size: 58px; letter-spacing: -.02em; }
.cap.highlight .em{ background: <accent>; color: #111; border-radius: .22em; padding: 0 .2em; text-shadow: none; }
.cap.bold-caps    { font-weight: 900; font-size: 76px; letter-spacing: -.02em; text-transform: uppercase; line-height: 1.02;
                    -webkit-text-stroke: 4px #000; paint-order: stroke fill; }        /* .em: color <accent> */
.cap.minimal      { font-weight: 500; font-size: 43px; letter-spacing: -.01em; text-transform: lowercase;
                    text-shadow: 0 1px 8px rgba(0,0,0,.45); }                          /* accent off unless they turn it on */
.cap.neon         { font-weight: 700; font-size: 60px; letter-spacing: -.02em; color: #fff;
                    text-shadow: 0 0 .18em <accent>, 0 0 .5em <accent at 70%>; }
.cap.neon .em     { text-shadow: 0 0 .12em #fff, 0 0 .3em <accent>, 0 0 .8em <accent>, 0 0 1.4em <accent>; }
.cap.hard-shadow  { font-weight: 900; font-size: 67px; letter-spacing: -.03em; color: #fff; text-shadow: .07em .07em 0 <accent>; }
.cap.hard-shadow .em { color: <accent>; text-shadow: .07em .07em 0 #000; }
.cap.underline    { font-weight: 700; font-size: 54px; letter-spacing: -.02em; }
.cap.underline .em{ background: linear-gradient(<accent>, <accent>) 0 94% / 0% .13em no-repeat; }
```
`underline`: draw the line in as the word is said, `tl.to(em, {backgroundSize: "100% .13em", duration: .45, ease: "power3.out"}, wordTime + .15)`.

## Bold stack (caption style `bold-stack`)

One font, no colour: a centred stack of 1-3 lines where the word the voice lands on goes bold and bigger and the rest stay medium.
Works over any layout. Pop Cards's `P.captions` is the reference build; any other engine gets the same result from this.

- **Grouping is written by hand**, by sense, not by word count: up to `words` words (default 6), broken where a speaker would breathe, with
  the stressed word usually on its own line ("how many / **implants** / will I need?"). Short groups win: a stack changes every 1-2 s.
  Keep a sentence's full stop or question mark, drop commas, keep sentence case as spoken.
- **One stressed word per stack**, rarely two. It stays bold with accent off: weight is the emphasis, the accent is only an added colour if they turn it on.
- **Numbers and tech terms** ("3D", "11") may be hollow outlined type instead of bold, three or four per reel at most.
- **Lay every line out first, then reveal.** Words sit in their final place from the start, so nothing shifts as the stack fills. With `anim` `words` (the default):
  `fromTo(w, {opacity: 0, y: 26, filter: "blur(7px)"}, {opacity: 1, y: 0, filter: "blur(0px)", duration: .2, ease: "power3.out"}, wordTime - .05)`, and `y: 34` on the bold word.
- The whole stack holds until the next one starts, then goes on a hard cut. Middle of the stack at about y 1290, below any chest graphic.
```css
.cap.bold-stack     { display: flex; flex-direction: column; align-items: center; color: #fff; text-shadow: 0 2px 14px rgba(0,0,0,.6), 0 0 3px rgba(0,0,0,.35); }
.cap.bold-stack .ln { display: flex; align-items: baseline; justify-content: center; gap: 13px; line-height: .98; }
.cap.bold-stack .w  { display: inline-block; font-weight: 500; font-size: 52px; letter-spacing: -.035em; }
.cap.bold-stack .em { font-weight: 700; font-size: 76px; letter-spacing: -.045em; }                /* colour <accent> only with accent on */
.cap.bold-stack .o  { font-weight: 700; font-size: 96px; letter-spacing: -.02em; color: transparent; -webkit-text-stroke: 3px #fff;
                      text-shadow: 0 0 12px rgba(0,0,0,.55), 0 0 20px rgba(255,255,255,.4); }       /* a number or tech term */
```
Over a light picture or B-roll, deepen the shadow: `text-shadow: 0 2px 20px rgba(0,0,0,.85), 0 0 7px rgba(0,0,0,.6)`. Use a medium and a bold weight of the same family: the caption font and the main bold.

## Zooms (`look.zoom`)

- **drift[layout]** (slow zoom): on the camera layers only (the camera and, when the style has one, the cut-out; never captions, hook, graphics),
  from 1.05 (`subtle`) or 1.10 (`medium`) to 1 over each block of that layout, `ease: "sine.out"`, `transform-origin: 50% 40%`.
  Layouts not lit: no drift. Restart it at each block.
- **punchPct** (punch-ins on sentence cuts: 0 = off, 5, 10, 15 or 20 %, default 10): at a sentence cut inside a block,
  `tl.set(cam, {scale: 1 + punchPct / 100})` for the next sentence, back to 1 at the next one.
- **intro** (`intro`, `introPct`, `introDur`): a smooth zoom on the first shot, on the camera wrapper (`#frame`: the camera
  layers and the cut-out, never captions, hook or graphics). **It never goes below scale 1**, so the edges of the picture never
  show (no black borders), and it has no blur. It scales around the creator's **eyes**, so the eyes stay at the same height (and
  the same spot) on screen the whole way: `transform-origin` = the face centre x and eye level y on that camera layer (eye level =
  face top + 0.42 x face height, the median of `faces.json`'s track over the first shot, mapped into the layer's own crop; no face =
  `50% 38%`). `Z` = 1 + `introPct` / 100 (their choice, default 30 %), `D` = `introDur` (their slider, default 2 s), ease
  `power2.inOut` (eases in and eases out):
  ```js
  gsap.set("#frame", { transformOrigin: `${eyeX * 100}% ${eyeY * 100}%` });
  // in: starts on the original shot and eases in
  tl.fromTo("#frame", { scale: 1 }, { scale: Z, duration: D, ease: "power2.inOut" }, 0);
  // out: the same the other way: starts Z in and eases back to the original shot
  tl.fromTo("#frame", { scale: Z }, { scale: 1, duration: D, ease: "power2.inOut" }, 0);
  ```
  `in` holds at `Z` until the first cut (`tl.set("#frame", {scale: 1}, firstCut)`); if the first shot is shorter than `D`, the zoom
  is shortened to end on that cut. The first block's slow drift starts after the intro, not during it. The hook sits outside the
  wrapper so it stays still and sharp.

GSAP owns `transform` on anything it scales: put sizes in the tween, never a CSS `transform` on the same element (HyperFrames lint
flags it). Snapshot every effect (`motion_check.py`) before the full render.
