# Clyp: Every picture goes through the trained picture hunt

Read after `SKILL.md`, only for the presses it names.

### 2c. Every picture, in every style, goes through Clyp's trained picture hunt (the owner 2026-11-12)
the owner: "all our clyp system / template should run the ones we train". A style skill's own way of fetching pictures
(Wikimedia Commons by keyword, `fetch_images.py`, "a real image per item") is **not** used to choose pictures. It gave a
ranking video a São Paulo street sleeper, a car and a dog for "sleeping without eating after a match". Whenever you plan
`visuals.json`, and before any picture goes into a style's own build (cards, pop-ups, panels, item images), run the
`asset-search` skill's picture steps for that video:
1. `$AS meaning skeleton <proj>`, fill the brief (whole video first: `topic`, `story`, `subjects`, `plan`, `wrong_picture`,
   `thread`; then per slot `question`, `thing` = the REAL thing the line is about, `understand` = the sound-off test,
   `change` = before / action / after when the line moves something, `means`, `show` = pictures of the MEANING with the
   creator's world in them, `not` = the literal traps, `looks`, `mode`), `$AS meaning check <proj>` must say OK. It also
   runs the critic: the same hero in two ideas, a metaphor where a real thing exists, a moving line with nothing moving.
2. `library/brain/tools/find_pictures.py - <proj>/visuals/hunt --meaning <proj>/meaning.json --frame <the slot's WxH>`:
   the slot's `thing` first, then its `show` ideas; Pinterest first (no key, headless Chrome), then Openverse and Commons,
   every query with the slot's look tag, each picture measured and judged against the meaning. Look at `sheet_*.jpg`
   yourself and pick only pictures that show what the line means, in one look across the video. Hold each pick to the
   slot's `understand`: with the sound off, would a stranger get that from it? Nothing fits = say so; never pad with a
   near miss.
3. The style's own slot `pick` and its built images use those picks, labelled by what they show and the words they land
   on. A motion or graphic option on a slot with `change` plays that change on the thing already on screen, landing on
   `says` (a counter rolls to its number, the list grows, the screen fills), never a swap to a new card. `$AS suggest` /
   `apply` then add the extra options as that skill says.
The Keyframes layer (the owner 2026-11-13: "keyframe matches with motion/image ... it actually get the whole point") lives in the
brief and the hunt only. **A style's own clip bank counts too** (the owner 2026-11-19: the philosophy bank gave "riders on a dark road" for "they've never
decided what they will say"): bank picks are held to the same brief. Every option on a slot (pick and alternatives)
passes its `understand`; a mood-only match is a near miss and is never offered. Nothing in the bank shows it = hunt it
(step 2) in the style's look, or leave the line on the face.
This is the only change to how a style works: its layout, timing, cards and look stay exactly as
the style says.
