## Brand kits

`~/.claude/creator-profile/brand-kits/<id>/kit.json` + its pictures and `fonts/`. Every rule lives in creator-setup's
`scripts/brand_kit.py` (standard library only; its commands are at the top of the file); `app/brandkits.js` is thin routes over it and
`app/public/brandkit.js` draws Settings > Your brand kit, Template updates and the Style picker.

`kit.json`: `{id, name, brandName, creatorName, logo: {light, dark}, avatar, accent, accentName, bg, paper, grey, handle, platform,
website, tagline, niche, voiceNote, fonts: {main, accent, caption}, watermark: {on, position}, sfxDir, musicDir, updated}`. A font is `{family,
file?, local?, regular?}`; `accent` null = the shipped Playfair Display Italic, `caption` null = the main font. A missing field is
filled by `norm()` with the defaults (`#D9772B`, `#050505`, `#F2F0EC`, `#9A928A`), so nothing stops on an old or partial kit. `position` =
`top-left`, `top-right`, `bottom-left`, `bottom-right`. `sfxDir`, `musicDir`: the kit's own folders. A non-default kit with them empty has no sound of its own, never the main folders (`scripts/kit_sound.py`; a song picked on The look still plays). `for-video` gives such a kit's copies an empty folder, no `sfx_map.json` and no `music.json`, and with an `sfxDir` makes its own map.
Tints are worked out from the kit in `apply_profile.py`, so a client's video never carries the default's orange: the placeholders `ACCENT_RGB`, `ACCENT_LIGHT`, `ACCENT_DARK`, `ACCENT_TINT`, `ACCENT_GLOW_RGB`, `ACCENT_RIM_RGB`, `ACCENT_SHEEN_RGB`, `ACCENT_PALE`, `ON_ACCENT`, `PAPER_RGB`, `BG_RGB`. The default accent gets exactly the designed values. Never write a tint of `#D9772B` as a literal: `_build/tests/accent_tints.py` fails the release.

**`default` mirrors profile.json.** It is always read from the profile, and `kit.json` is rewritten when it differs, so an existing buyer
has a default kit with nothing to answer, and a `--set` in the chat shows up at once. Its name is the one thing only `kit.json` holds.
Its pictures live in `~/.claude/creator-profile/assets/` (`avatar.jpg`, `logo-light.*`, `logo-dark.*`); older `logo.png` / `wordmark.png` are
picked up. Extra profile keys it writes: `website`, `tagline`, `voice_note`, `logo_light`, `logo_dark`, `logo` (`assets/logo.png`, kept in step
for the templates' logo option), `watermark_on`, `watermark_position`, and `watermark` / `handle_watermark` as words (`on: small, top right` or
`off`), which the skills' own watermark answers fill from. `--set` still works for all of these. A client kit's private copies have both words `off`: its watermark is `add_watermark.py`'s.

**Editing default** writes the profile, then the app re-fills the skills: `apply_all.py` a moment after the last change, one run at a
time, on a private copy of the profile (each skill's `apply_profile.py` writes the profile back as it ends, which would undo an edit made
during the run). `apply_all.py` also copies `logo.png` / `wordmark.png` into skills with an `assets/` folder, and rebuilds `brand-kit.html`.
A crash in a skill's fill is printed under `TO FIX`. Settings shows queued, running, done (with `TO FIX`) or failed, with Try again.
Finished edits are never touched: only skills are filled.

**Any other kit** changes `kit.json` only. It reaches one video through `choices.brandKit`: the brief's `BRAND KIT` lines, then
`brand_kit.py for-video <project> --kit <id> --skill <skill> ...`, which writes `work/brand-kit/.profile/` (profile.json as it would read
with this kit, the real fonts linked, the kit's copied) and a filled copy of each skill in `work/brand-kit/<skill>`. A skill's own answer for
a brand key stands unless the kit really differs there (Feed Native's caption font). Installed skills and `profile.json` are not
touched. `Use for every video in this batch` copies `brandKit` too. A kit deleted after it was chosen falls back to default, and the brief says so.

`brand_kit.py` with no command writes the page, `~/.claude/creator-profile/brand-kit.html` (`brand-kits/<id>/brand-kit.html` for a kit):
one self-contained file with the pictures and fonts embedded (a font over 14 MB is linked by path; a face inside a .ttc is asked for by name).
Settings shows the same page with `--asset-url`, so files are linked and a change appears at once. It reads the viewer's light or dark mode.
No font ships with it: it embeds only what is already on that computer, and copies a chosen font only into that computer's own profile.
