## Look and visual notes, caption type, fonts

`choices.json`: `look.capType = {full|split|anim: {font?: {family, file, index?, ps?} | {brand: "main"|"accent"}, emFont?: same,
spacing?: int (1/100 em added), size?: float, words?, lines?, accent?: bool, anim?, emAnim?, color?, accentColor?}}` (`index` =
the face inside a .ttc / .otc collection, missing = 0; `ps` = that face's PostScript name: open that face, e.g. PIL
`ImageFont.truetype(file, size, index=index)`), `look.zoom` (slow zoom per layout, punch-ins, intro `in`/`out` with `introPct` (default 30) and `introDur` seconds (default 2); `references/effects.md`),
`look.note` (free text), `look.hookOpts.fit` (the hook size the app showed after shrinking a too-wide line; hooks are two lines at
most and never wrap; cleared whenever the style, hook style, a saved style or a saved look is applied), `visualNotes = {slotId:
text}`. `GET /api/fonts` lists the fonts on the computer (fontconfig, else each font file's name table; the creator-profile fonts
folder included) as `{i, family, bold, italic, boldIndex, italicIndex, boldPs, italicPs, boldSrc, italicSrc}`, cached in
`$STUDIO_HOME/fonts.json` until a font folder changes (`?refresh=1` rebuilds); `/fontfile?p=<file>[&i=<face>]` serves one face
to the previews (a .ttc face as a standalone font); `/brandfont/main|accent` serves the setup fonts. The "More options" fold
on The look is remembered in the browser only (`localStorage` `editStudio.lookMoreOptions`); it changes no field.

**Layout switches, on-screen text, pictures, long-form parts** (The look, every template but the caption templates):
- Screen + Camera templates (catalog style `screenInput: true`, `inputs: 2`): `choices.screen` = `{path, name}` or
  `{tella: "<link>", name}`, the screen recording given on The look (the project's own video is the camera), and
  `look.screen` = only what the creator changed of `{layouts: [ids], side: right|left, switch: auto|rotate, bg: dark|light|brand,
  move: smooth|cut}`
  (defaults: the style's `lookDefaults.screen`; the tiles come from catalog `lookOptions.screen`, a copy of
  screen-camera-tutorial/references/layouts.json). The brief prints `SCREEN LAYOUTS:` and `SCREEN RECORDING:`. The tiles use
  the project's `screen_thumb.jpg` and `person.png` when they exist (screen-camera-tutorial/scripts/studio_assets.py).
- `look.layoutsOn {full, split, anim}` + `look.layoutsFor` (the style id they were set on): the creator switched layouts on or
  off. They apply only while `layoutsFor` is the chosen style (another template starts from its own layouts). The template's
  `layouts` say which start on, so a long-form template without split or animation starts with them off. Switching on a
  layout the template doesn't use is allowed: the app warns, and the brief's `LAYOUTS:` line says to add it where it fits, in
  the template's look. A layout switched off is never used. At least one stays on.
- `look.text {anim: type|words|pop|cut|fade|slide, bg: none|black|white|blur|accent, pos: lower-left|center|beside|upper-left|left-middle|right-middle|lower-right, color, font, size (scale on the template's size), lines (most lines), case: said|upper|lower, align: left|center|right}`: how any text Claude
  puts on screen looks (lists, titles, key lines; not the captions and not the hook). 16:9 long-form only, like `look.images`:
  short-form templates place their own text and pictures, so the app hides both and the brief ignores them.
- `look.images {place: beside|corner|full|split, bg: none|white|black, enter: cut|pop|slide, stack: pile|single, size: small|medium|large, corners: square|rounded|round, shadow: true|false}`: how
  photos, screenshots and proof are put on screen. `beside` = in the empty space next to the head, never over the face.
- `look.long {agenda: on|off, agendaMarker: number|bullet|none, stay: auto|off, chapters: black|white|full-black|glass|accent|lower-third|corner|none, subscribe: off|once|three, endLine, ending:
  offer|line|none}` (16:9 long-form only): the typed agenda in the intro; the "stay till the end" line (`auto` = only when the
  video really has a later moment worth waiting for); chapter cards; the subscribe pop; the ending's call to action.
- `look.chapter {label: title|number|word, anim: type|words|fade|slide|pop|cut, hold (seconds), font, size, case, color}` (16:9 long-form only): how a chapter card reads. `lower-third` and `corner` are tags over the video: no held pause.
- `look.pos.{text, chapter, pictures, agenda, stay, subscribe, ending}` `{x, y}` (16:9 long-form only): where the creator dragged that part on the big frame of The look: its centre, as fractions of the frame. Same object as the hook and caption positions. Picking a Where tile for the text clears `pos.text`. The brief prints them as `PLACED ON THE VIDEO`.
- Only what the creator picked is written. A missing key = the template's own way: the style's catalog `lookDefaults`
  (`{text: {...}, images: {...}, long: {...}}`, same ids), else whatever the style skill does. The ids, names and hints are
  catalog `lookOptions`. Every option on The look is a small moving preview on the creator's own video (and a "Template's way"
  tile showing the template's picture when the style has no default for that field), never just a word.
- The brief prints `LAYOUTS:`, `ON-SCREEN TEXT:`, `PICTURES:`, `LONG-FORM:`, `CHAPTER CARDS:` and `PLACED ON THE VIDEO:` lines only for what was set. A style skill that
  reads Studio briefs follows them over its own defaults.
