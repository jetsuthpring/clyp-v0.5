# Colour logic: pick every colour from the footage

Study for Clyp's editing system, 2026-11-16. Source: a 22-minute editing tutorial (premium talking-head style).
The colour method sits at 1:24 to 2:03, the font and weight part at 2:03 to 2:29, and colour shows up again in the
style's lookbook (12:16 to 12:28), the edit plan (15:30 to 15:40 and 17:44) and the finished reel (19:44 to 20:52).
Every hex below was either printed on screen by the tutorial or sampled by us from the frames with PIL.
Measured values from the finished reel are a little off the plan values because of video compression and soft glows.

Files in this folder:
- `src/video.mp4` (720p copy, study only), `transcript/audio.json` (word-timed transcript)
- `frames/every10/` (one frame every 10 s), `frames/colour/` (every 0.5 s from 1:20 to 4:00), `frames/full/` (key frames)
- `sheets/` (contact sheets), `footage_palette.py` (the method as a script), `out_*.json` (script outputs)

Patterns only. Nothing from the tutorial (pictures, files, wording) goes into anything shipped.

---

## 1. The principle

An edit's colours are not picked from a colour wheel or a brand chart. They are picked out of the raw footage. You look at
the scene, list the colours that are really there (a lamp, a wall, a window, a shirt), choose one of them, and build the
whole edit from it: a bright version for the words and marks that must pop, a dark rich version for shapes, and a white and
a black that are both tinted toward that colour. Four colours, one palette for the whole clip. Because every caption,
card, shape and line carries the same light that is already in the shot, the graphics feel like they belong to the
footage, and the cut from the speaker to a full-screen card does not jump.

## 2. The method, step by step

1. **Look at the raw footage first.** Before any design, pause on a typical frame of the speaker.
2. **Collect the accent sources.** Ask what colours are in the scene. In the worked example they sampled four:
   the shirt `#1C2431`, the lamp `#FACE7C`, the window `#8B9BB5`, the wall behind `#C17246`.
   Our own samples of the same spots: lamp glow `#F9CE80`, wall `#BF7148`, window `#8E9EB6`, the black tee `#121113`.
   Good sources are things with real colour that the light hits: a practical lamp, a lit wall, a window, clothes.
3. **Pick ONE source.** They picked the lamp: the brightest, warmest, most colourful light in the shot.
4. **Make a vibrant, bright version** of it. This is the "vibrant accent".
5. **Make a dark, rich version** of it. This is the "dark, rich accent".
6. **Take a white and a black and tint both toward the accent.** On screen they first placed pure `#FFFFFF` and `#000000`,
   then swapped them for the tinted pair. A warm source gives a warm white and a warm black.
7. **Use only these four** for grounds, elements and text across the edit. One palette per clip.

### Measured shifts (OKLCH, where L = lightness 0 to 1, C = colourfulness, h = hue angle)

| Step | From | To | L | C | h | In plain words |
|---|---|---|---|---|---|---|
| Vibrant accent | lamp `#FACE7C` | gold `#F2E186` | .872 to .904 (+.03) | .112 to .113 (same) | 82 to 99 (+17) | Same brightness and colour strength, hue pushed from orange-yellow toward clean yellow. In HSL: hue 39 to 51, saturation 93 to 81, lightness 73 to 74. |
| Dark rich accent | lamp `#FACE7C` | orange `#8E4A2B` | .872 to .486 (-.39) | .112 to .102 (about same) | 82 to 44 (-38) | Much darker, keeps its colour strength, hue moved toward red. |
| (same, from the wall) | wall `#C17246` | orange `#8E4A2B` | .630 to .486 (-.14) | .116 to .102 | 48.7 to 44.1 (-4.6) | The dark accent lands almost on the warm wall's hue, just darker. So "dark rich version" in practice = the darker warm surface in the same shot. |
| Light ground | white `#FFFFFF` | warm white `#F6EBE2` | 1 to .946 | 0 to .017 | 62 | Barely tinted. Hue sits between the two accents. |
| Dark ground | black `#000000` | warm black `#15110E` | 0 to .181 | 0 to .009 | 59 | Lifted off pure black and barely tinted, same hue as the warm white. |

Rules of thumb that fall out of the numbers:
- The vibrant accent stays light (L about .90) and keeps the source's colour strength. Do not make it neon.
- The dark accent sits near L .49 with about the same colour strength as the source. Rich, not muddy.
- Both neutrals share one hue: about halfway between the source hue and the dark accent hue (82 and 44 give 63).
- Neutral tint is tiny: C .009 to .017. You feel it next to pure white or black, you do not see "a colour".
- The lookbook palettes agree: tinted whites L .93 to .99 with C .005 to .021; tinted blacks L .11 to .19 with C up to .024.

## 3. The roles

The plan screen in the tutorial labels the four colours by job: gold = "specials", dark orange = "shapes",
warm white = "text", warm black = "ground". On light cards the two neutrals swap jobs.

| Role | Where it comes from in the footage | What it is used for in the edit | Why |
|---|---|---|---|
| Vibrant accent (gold `#F2E186`) | The brightest coloured light in the shot (the lamp), made a touch cleaner | The special word in each caption (bold weight), key words on B-roll, soft glow on those words | It is the brightest, most colourful thing on screen, so the eye lands on the key word first. It is the lamp's own light, so it looks lit by the scene. |
| Dark rich accent (orange `#8E4A2B`) | The same source made dark, close to the warm wall's hue | Shapes on light cards: circles, the box behind a key word, bars, fills; low-strength tints of it for soft circles and strokes | A strong dark colour gives shapes weight on a pale card without using black. |
| Light ground (warm white `#F6EBE2`) | Pure white tinted toward the source | Full-screen card ground; plain caption words on dark scenes; text inside a dark-accent box; thin lines and rings on dark B-roll | Reads as white but carries the scene's warmth, so cards look like the same room. |
| Dark ground (warm black `#15110E`) | Pure black tinted toward the source | The fade under A-roll captions, dark grounds; headline and bold text on light cards | Deep enough for contrast, warm enough to blend into the footage's own shadows. |
| Muted text (warm grey, measured `#5A534C` on a light card) | Warm black at reduced strength | Thin filler words ("you can") on light cards, weight 300 to 400 | The filler steps back so the special word leads. |

Font pairing that goes with the roles (shown right after the colours): thin text at weight 300 to 400, special words at
600 to 700. The plan sums it up as thin filler, bold special with the accent. Colour and weight move together: the special
word is the one word that is both heavier and in the vibrant accent.

## 4. Rules (only what the video shows or says)

1. Look at the raw footage before choosing any colour. Accent sources are things in the scene.
2. Pick one source colour. The whole palette comes from it.
3. Build two accents from it: one vibrant and bright, one dark and rich.
4. Never pure white and never pure black. On screen, `#FFFFFF` and `#000000` were placed and then replaced by tinted ones.
5. Tint the white and the black toward the accent (warm source, warm neutrals).
6. Four colours, used throughout for grounds, elements and text. One palette for the whole clip (the plan screen says so).
7. Each role has a job: specials, shapes, text, ground. Do not swap them at random.
8. The special word gets the accent and the heavier weight. Filler words stay thin and plain.
9. On a light card, text flips to the dark neutral; text sitting on a dark-accent box is the light neutral.
10. In the style's lookbook, every reference palette has the same build: one tinted near-black, one tinted near-white, and
    two or three accents from one colour family (a light one and a dark one). Six of the seven near-blacks are tinted toward
    their palette's accent hue.

Observed but not stated as a rule:
- B-roll for the finished reel was mostly chosen with the same light as the source: a lamp-lit portrait for "focus", a warm
  brown gym for "exercise". One cloud shot is plain sky blue; its words stay in the palette's light neutral.
- The speaker callout card is a clean near-white box with dark text (measured `#F5F3F3` and `#373534`).

## 5. Every example in the video

### E1. Worked example: podcast desk scene (1:24 to 2:03)
- Footage: guest at a wooden desk, warm practical lamp on a shelf, warm lit plaster wall, cool blue window, dark shirt.
- Sources shown on screen: shirt `#1C2431`, lamp `#FACE7C`, window `#8B9BB5`, wall `#C17246`. Picked: the lamp.
- Palette: gold `#F2E186` (vibrant accent), orange `#8E4A2B` (dark, rich accent), warm white `#F6EBE2`, warm black `#15110E`.
- Where each went (2:00, arrows on screen; our samples in brackets):
  - Gold: the big caption word over the speaker, in bold, with a thin line under it [rendered `#F4EFAC`, glow lifts it].
  - Orange: three science circles on the full-screen card [`#86472B`].
  - Warm white: the full-screen card ground [`#F1E9E3`].
  - Warm black: the card's headline [`#19120E`], and the dark fade under the A-roll caption [`#16110C`].

### E2. Font demo on the same palette (2:05 to 2:29)
- A-roll vertical crop: small thin lead-in words in light neutral, then the special phrase in bold gold
  [measured gold core `#F4ECA8` to `#F7F2C4`; ground fade `#161211`].
- Full-screen card: warm white ground, thin warm-grey "you can" [`#5A534C`], bold warm-black "learn to" [`#28201C`],
  and the special word in light neutral inside a dark-orange box [box `#72371D`, text `#F4E6DB`].
  A soft circle behind the illustration is orange at low strength [`#EBDBCE`]; a loose brush stroke likewise [`#D7BDAE`].

### E3. Finished reel, scene by scene (19:44 to 20:52, palette gold / dark orange / warm white / warm black)
| Time | Scene | Colours measured |
|---|---|---|
| 19:50 | Hook over speaker 1: thin question words, bold key phrase, near-white name callout | callout `#F5F3F3` (measured on the 2:00 example) |
| 19:52 | Speaker 2, bold key word in gold, thin words under it | gold core `#F4ECA8`, ground `#161211` |
| 19:56 | B-roll of a person at a desk with a selector line and text | warm dark room, text in light neutral |
| 20:00 to 20:04 | Full-screen card: orange circles rising on warm white, soft orange strokes | same roles as 20:44 |
| 20:12 | "learn to focus" card (same as E2) | as E2 |
| 20:21 | Lamp-lit B-roll portrait, thin ring line, gold key word | gold `#F4EFBD`, ring in light neutral |
| 20:27 | Cloud B-roll (cool blue sky) | words in light neutral only |
| 20:31 | Warm gym B-roll, gold key word with glow | gold-cream `#EEDABD` |
| 20:36 | Card: warm black headline, dark orange circles with molecule art | headline `#241912`, circles `#66321C` (shaded) |
| 20:41 | Silhouette B-roll, gold key words with leading lines | gold `#F5F3BB` |
| 20:44 to 20:48 | Card: orange bars fading into warm white | `#C08A6C`, `#A86440`, ground `#F3EDE6` |

### E4. Palette options in the edit plan (15:30)
Four ready palettes, each in the same order: light accent, dark accent, tinted white, tinted black (our samples).
- Green + cool grey: `#D4F0CB`, `#224326`, `#FDFBF8`, `#030303`
- Gold + dark orange: `#F4E088`, `#91472B`, `#F5E9E2`, `#13100D` (the one used)
- Oxblood + peach: `#F5D1B0`, `#471409`, `#FEF4E5`, `#0C0809`
- Gold + warm grey: `#F5DF83`, `#8B6810`, `#F3E6E1`, `#1E1C1B`
The confirmed plan (17:44) prints the roles: `#F2E186` specials, `#8E4A2B` shapes, `#F6EBE2` text, `#15110E` ground.

### E5. The style's lookbook (12:21 to 12:28): seven palettes pulled from seven reference reels
Each row: tinted black, tinted white, accents, light neutral (printed hexes).
- P01: `#08161A` (teal black), `#F2E6DF`, `#A7BDB9` (soft teal), `#D71B02` (red), `#E5DECE`
- P02 (skin-led): `#0D0A09`, `#FFF6E8`, `#F3D3B1` (peach, skin tone), `#47170C` (oxblood), `#CEBDB6`
- P03: `#0A0A06` (olive black), `#ECE4D7`, `#E0E2B6` (pale olive), `#A4A188` (olive grey), `#E9E6DE`
- P04: `#0E0402` (red-brown black), `#FFF9F5`, `#F3F982` (bright yellow), `#670006` (deep red), `#F3F3F3`
- P05: `#04090C` (blue black), `#C8C6BC`, `#8C6756` (brown), `#9D3B32` (brick), `#CDC8BA`
- P06: `#050505`, `#FEFAF4`, `#8B522B` (brown), `#D5521A` (orange), `#F5F5F5`
- P07: `#030303`, `#FFFDFA`, `#D5F0CD` (pale green), `#224627` (dark green), `#E6E5E8`
What they share: the light accent sits around L .88 to .95; the dark accent around L .28 to .50; a light/dark pair from
one hue family (peach/oxblood, pale green/dark green, yellow/deep red). P02 shows that skin itself can be the source when
the shot has no stronger colour.

### E6. The tutorial's own talking-head footage
- Footage: cool scene. Teal light on a plant [`#045B5F`], blue-grey shirt [`#91969C`], cool blue backlight on dark slats.
- Captions: plain words near-white [`#FAFAFB`], the special word in light sky blue [`#94D2FE`].
- Same method with a cool source: the accent comes from the cool light in the room, not from a brand colour.

## 6. How this applies to Clyp

Every edit gets a footage palette before any graphic is built. Templates keep their layouts and motion; their colour
slots are filled by role from this palette (unless the creator picks their brand colours instead).

- **Captions and key words.** Plain words: light ground on dark scenes, weight 300 to 400. The one special word per
  caption: vibrant accent, weight 600 to 700. On light cards: headline in dark ground, filler in muted_on_light.
  Never pure `#FFFFFF` captions.
- **A-roll fades.** The gradient under captions fades to dark ground, not to black.
- **Motion graphics and shapes.** Circles, boxes behind a key word, bars, icon fills: dark accent. Softer copies
  (background circles, brush strokes, bar fades) are the dark accent at lower strength over the light ground.
- **Lines, rings, arrows, selector boxes.** On dark scenes: light ground, thin. A pointer that must lead the eye can use
  the vibrant accent.
- **Glow and highlights.** Glow only on the vibrant-accent word, in the same colour, soft.
- **Cards.** Full-screen cards use light ground; dark scenes use dark ground. Text inside a dark-accent box is light ground.
- **B-roll and pictures.** When choosing between equal pictures, prefer one lit like the source (lamp-lit, warm room for a
  warm source). Words on any B-roll stay in the palette.
- **Swatches in the Edit tab.** Today it offers "This edit's colours" and "Your brand". Add a third row, **"From the
  footage"**:
  - Compute it once per project, on the proxy, at upload: `python3 footage_palette.py proxy.mp4 > footage-palette.json`
    (12 frames, 320 px, under a few seconds). Use `--crop` when the footage is a screen-in-screen.
  - Show four swatches labelled by job, not by hex: Key word, Shapes, Light, Dark. Tooltip says where it came from
    ("from the warm light on the wall").
  - A small "Source" chip list under it shows the other candidates the script saw (`accent_sources_seen`). Tapping one
    re-runs the build from that source (`--source light|surface|skin`). Same four roles, new colours.
  - Applying the row fills every role slot in the edit at once, so the edit stays one palette.
  - Contrast check before applying: the script reports `vibrant_on_dark_ground`, `dark_ground_on_light_ground` and the box
    pair. Below 4.5 shows a warning; the measured example scores 14.0, 16.0 and 5.6.

### footage_palette.py: how it works
1. Samples 12 frames across the video (skips the first and last 5%), shrinks them, converts every pixel to OKLCH.
2. Lists colour sources: clusters of coloured pixels, each tagged `light` (L >= .78), `surface`, `skin` or `dark`,
   warm or cool, with its share of the frame.
3. Runs the lamp test: the brightest coloured pixels that are not skin. Face highlights are kept out by a skin test plus a
   skin hue band (30 to 60); a peach wall light sits above that band and passes.
4. Picks one source: a strong coloured light first; otherwise the most colourful lit area; skin only as a last resort
   (the P02 pattern).
5. Builds the roles with the measured shifts from section 2: vibrant (L .90 to .95, C .09 to .15, warm hue +17 toward
   yellow; cool sources L .84), dark accent (L .49, hue of a darker warm surface in the shot if there is one, else source
   hue -38 for warm sources), tinted white (L .946, C .017) and black (L .181, C .009) at the midpoint hue.
6. Prints JSON with sources, the pick and why, the palette with uses, and contrast checks.

### Outputs

**Tutorial desk frame** (`frames/full/t_100.5.png --crop 312,28,656,360`), against the tutorial's own palette:

| Role | Script | Tutorial |
|---|---|---|
| picked source | `#F0C371` (light, the lamp) | lamp `#FACE7C` |
| vibrant_accent | `#F2DF85` | `#F2E186` |
| dark_accent | `#8F4B2E` | `#8E4A2B` |
| light_ground | `#F6EBE2` | `#F6EBE2` |
| dark_ground | `#15110E` | `#15110E` |

**Tutorial's own cool A-roll** (`frames/full/t_1061.png`): picked the teal plant light `#025458` and built
vibrant `#7EDDE2`, dark `#246C71`, light `#E1F1F2`, dark ground `#0D1313`. The tutorial used a light blue key word
`#94D2FE` from the blue side of the same cool light, so the script lands in the right family but not the exact hue.
This is what the source chips are for.

**`~/videos/raw yap 1.mp4`** (full output in `out_raw_yap_1.json`):
- What is in the shot: pale grey wall, white ceiling, black tee, skin, and a soft warm peach light on the right-hand wall.
- Sources seen: six skin clusters (`#B78C75`, `#9E7864`, `#C89B85`, `#83614E`, `#D6B9A2`, `#5F4234`) and one warm light
  area `#E6C09C`. Darks `#1E1D21` (the tee, neutral). No strong coloured light (the brightest coloured pixels `#EECAA4`
  cover only 0.07% of the frame).
- Picked: `#E6C09C`, the warm light on the right wall ("most colourful light area in the shot").

```json
{
  "picked_source": {"hex": "#E6C09C", "kind": "light", "temp": "warm", "L": 0.831, "C": 0.064, "h": 64.8},
  "palette": {
    "vibrant_accent": "#FCD999",
    "dark_accent": "#84514B",
    "light_ground": "#F8EAE4",
    "dark_ground": "#15110E",
    "muted_on_light": "#5B5350",
    "muted_on_dark": "#C0B5B0"
  },
  "contrast": {
    "vibrant_on_dark_ground": 13.88,
    "dark_ground_on_light_ground": 15.99,
    "light_ground_on_dark_accent": 5.49,
    "dark_accent_on_light_ground": 5.49
  }
}
```

Reading it: a soft apricot gold for key words, a dusty brick for shapes, and warm neutrals. The source is weak (C .064),
so the vibrant accent was raised to the .09 floor. A skin-led alternative (`--source skin`, the P02 pattern) gives
vibrant `#FED6AA` (peach), dark `#845050`, light `#F8E9E5`, dark ground `#16100F`.
