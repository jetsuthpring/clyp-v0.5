---
name: aura-library
description: "AURAi library alternatives for the engine's Clyp. Use whenever you plan or update a Studio project's visuals.json (edit-studio stages cut next / look next / a visual note): next to the style's own pick, add at least 2 options per slot from the owner's AURAi motion, text and graphics library (library/index.json) as live html + motion options with a thumb and source \"AURAi library\". Also use when the owner asks for AURAi motion, kit pieces, text looks, graphics, music or sound effects in an edit, or says \"use my library\"."
---

# AURAi library in Clyp

the owner's own libraries from AURAi, copied (read-only) into `@@CLYP_HOME@@/library/`, so the Studio's Visuals tab
offers more than each style's own pick. **This skill only adds options.** the engine's pack, styles and Studio stay exactly as
shipped: never edit anything else under `.claude/skills/`, and never change a style's own pick, order or rules.

**A client's video takes only that client's B-roll** (the owner 2026-11-20, Miles: "every B-roll option must be Miles own footage ... The last options came from the owner library by mistake; none of those may stay"). When the look note, the brand kit or the project names a client's B-roll folder (e.g. `library/broll-clients/<client>`), every B-roll and picture option on Visuals comes from that folder: no "AURAi library" B-roll or stills, nothing from the owner's own library (B-roll Library, the owner Content Folder) or another client's. Where the client has nothing that fits, leave the moment on the face or use a found picture only if the note allows it. Clips that are only linked (`drive_id`) are fetched first; Google Drive can refuse with a 2 KB "Quota exceeded" HTML page saved under the clip's name, so check each download is a real video (ffprobe) and delete it if not.

Before running anything: `source @@CLYP_HOME@@/studio-env.sh` (private HOME, STUDIO_HOME, HYPERFRAMES_SKIP_SKILLS=1).
`L=@@CLYP_HOME@@/library`, `A=@@CLYP_HOME@@/.claude/skills/aura-library/scripts`.

## What is in the library (`$L/index.json`, one entry per item)

Each item: `id`, `kind` (motion | text | graphic | music | sfx), `type`, `name`, `tags`, `description`, `thumb`, `preview`,
`files`, `duration`, `offer`, and `tested` when it went through a test build. `offer` says how it can be used:

| offer | items | use |
|---|---|---|
| `visuals-option` | `kit:` 171 AURAi aura-kit pieces, `gfx:` 26 HyperFrames graphics-kit snippets, `look:` 7 AURAi text looks, the owner's pick (2026-11-08): `b3` Blue box, `p13` Butter, `d26` Calm, `b6` Cream note, `e16` Dark glow, `dj1` Devin, `o4` Thin outline. Never offer any other look (`KEEP_LOOKS` in build_index.mjs); `vibe:` 3 AURAi talking-head vibes (`real-room-popups`, `clean-split-teacher`, `blue-grid-studio`) | **offer these in Visuals** (thumb ready in `$L/motion/thumbs/`) |
| `motion-of-an-option` | `preset:` 150 aura-motion presets | the motion numbers for a piece or a build (`AuraMotion.gsap(gsap, tl, sel, name, at)`) |
| `layout-reference` | `layout:` 37 aura-kit layouts | where a kit piece sits; `layouts` on each piece lists the ones it fits |
| `build-only` | `hf:` 386 HyperFrames registry blocks/components (AURAi's fx-library) | install into a build with its `install` command; not offered in Visuals (untested here, previews are remote) |
| `reference` | `capfx:` 118 Creator Studio caption styles and effects rendered on the owner | a look to rebuild, never a drop-in |
| `music-folder` / `sfx-folder` | 73 songs, 334 sounds | already wired: Settings music folder = `$L/music`, sound-effects folder = `$L/sfx`, roles in `.claude/creator-profile/assets/sfx_map.json`. When you pick the song ("track auto"), choose it with the asset search (`$AS music <project>`) and pass it as `add_music.py --song` |

**the owner's Drive sound pack (2026-11-21, "so we got more option to use"):** 55 sounds as `ds-*.wav` (folder
`$L/sfx/Drive SFX 2026-11-21/`, hard-linked at the top level), each in a pool of `$L/sfx/sfx-roles.json` with plain tags
(whoosh, hit, click, ding…). New pools: whoosh, riser, drop, glitch, transform, ambience, foley, vocal. Its licence is
unknown (mixed sources), so the search marks it `unknown:drive-sfx-2026-11-21` and it never ships to a buyer or goes in a
client's video unless that client's settings allow it. To add another pack the same way: copy `$A/sfx_import.py` (download
into `$L/drive-downloads/`, skip duplicates, convert to 48 kHz WAV with the silence before the sound trimmed off), then
`node $A/build_index.mjs` and `$AS index`.
A second pack, "SFX 🔊" (2026-11-27, "those are better"): 14 more `ds-*.wav` in `$L/sfx/Drive SFX 2026-11-26/` (camera
clicks, flash, flick, beep, arcade and hi-tech pops, bass drop, charge, flicker, music box, a woosh and a short riser),
same pools and same unknown licence: `python3 $A/sfx_import.py --pack sfx2`.
**The meme pack (2026-11-29, "lets add them to our meme sound effect library so our clyp editor can edit it"):** 102
`meme-*.wav` (folder `$L/sfx/Meme SFX 2026-11-29/`, hard-linked at the top level), CC0 from Freesound (each page read
2026-11-29; the search marks them `cleared`), in 15 `meme-*` pools of sfx-roles.json, loudness-levelled (loudest 400 ms at
-14 LUFS, peak <= -1 dBFS; each file's `cue_under` is the cue "under" that lands it at its pool's loudness: `$A/meme_sfx_import.py --cue <name> <t>`). Not in the automatic pick. Rebuild or add sounds: edit `$A/meme_sfx_sources.json`, run
`python3 $A/meme_sfx_import.py`, then `node $A/build_index.mjs` and `$AS index`. Usage: `.claude/skills/aurai-sound/references/meme-sfx.md`.

**Find candidates with the asset search (the `asset-search` skill), not by reading `index.json`:**
`$AS suggest <project>` ranks real candidates per slot (its words, its label, the lines around it, the video's topic),
already filtered by the style's rules, the sound state, the client's licences and exclusions.
(`AS=@@CLYP_HOME@@/.claude/skills/asset-search/scripts/asset_search.sh`; one-off: `$AS search "<line>" --style <id> --types graphic,text`.)
Match the moment: a number → `kit:counter`, `kit:stat-pair`, `gfx:countdown`; a list → `kit:checklist`, `kit:steps`, `kit:rapid-list`,
`gfx:key-chips`; a name/role → `gfx:lower-third`; pointing at something → `gfx:arrow-*`, `gfx:callout-box`, `gfx:box-highlight`;
one punch word → `kit:big-word`, `kit:keyword-box`, a `look:`; social proof → `kit:notifications`, `kit:comments`, `kit:testimonial`.
**Vibes are motion graphics too** (the owner 2026-11-10: "make it like motion graphic, so we can use them, and suggest in visual"):
`vibe:<id>` draws ONE of the vibe's kit pieces, in one of its layouts, in its world (ground, cards, type, accent). Offer one
when the moment suits the vibe's own use (its `layouts[].use`: Clean Split Teacher = steps / a rule / a before-after on a
board above you; Blue Grid Studio = a graphic on a dark grid above you, or a full UI wall; Real Room Pop-ups = a big claim
or number behind your head, pop-ups, a keyword box). The suggest output gives each vibe's working `layouts`, `by_layout`
(the piece it uses there) and `pieces` (`{piece: [layouts]}`): pick the piece the line needs (a number → `counter`, a list
→ `steps`) and put it in the pick as `"piece"` with its `"layout"` and `"fill"`.
Read `tested` notes first (some pieces only work in their own layouts).

## Adding the alternatives to visuals.json

When the style skill has planned its slots (edit-studio `cut next` / `look next`, or a visual note), add library options
**after** the style's own options (the style's pick stays `pick`, so nothing changes unless the creator picks ours).
the engine's rule of at least three options per slot still holds; ours count toward it, but **only real items that truly fit
count: never add one just to reach a number.** A slot that can't reach three is flagged, not padded (the owner, 2026-11-08).

0. The brief comes first and is whole-video: `story`, `subjects`, `plan`, then one slot per picture with `says`, `at` and look tags (asset-search step 0; the owner 2026-11-09).
1. Take the search's candidates and keep the ones whose `description` fits what the slot's line MEANS (the slot's meaning brief, `<project>/meaning.json`: asset-search step 0; never a shared word, the owner 2026-11-09), preferring pieces whose
   `layouts` match how the style frames that moment (face full → a `full-face`/`keyword` piece; the creator in the bottom
   half → a `split-top` / `half-split` piece). The easiest way to add them is `$AS apply <project> --picks picks.json`
   (asset-search skill): it re-checks each id, calls `lib_option.py` below for you and never touches existing options.
2. Make each option with the generator (it writes the page into the project's `visuals/`, copies the runtime next to it,
   makes the transparent thumb with the pack's own `edit-studio/scripts/visual_thumb.py`, and prints the option JSON):
   ```
   python3 $A/lib_option.py kit:counter <project>/visuals --name s3_lib1 --len <t1-t0> --fill '{"to":"47","label":"days since my last post"}'
   python3 $A/lib_option.py gfx:lower-third <project>/visuals --name s5_lib2 --len 3 --fill '{"t1":"the owner","t2":"Your Brand"}'
   python3 $A/lib_option.py look:d26 <project>/visuals --name s7_lib1 --len 2.5 --text "Charge more"
   python3 $A/lib_option.py vibe:clean-split-teacher <project>/visuals --name s4_lib1 --len 3.5 --layout panel-bottom --piece steps --fill '{"title":"Three steps"}'
   ```
   A vibe on a split layout paints its board (the vibe's ground) in the graphic's half, as its card shows; on `stage` the
   whole frame is its ground. A piece/layout pair the vibe doesn't use is refused with the ones that work there.
   Options: `--layout` (kit; default the piece's own or `keyword`), `--vars` (gfx CSS props in composition px), `--accent`
   (default: the Studio's brand accent), `--wide` (16:9 styles). Fill the words from the transcript line under the slot, not
   the sample words. The creator's own language: Burmese words go through the `burmese` skill first.

   **Burmese (Myanmar accounts).** `--lang my`, or Burmese anywhere in `--fill` / `--text`, makes a Burmese option:
   kit pieces start from their gated Burmese sample words (`fillMy`, every piece has one) with your `--fill` on top;
   text looks use their `css_my`; the page links the local Myanmar fonts (`library/fonts/my`, copied to
   `<out>/aura-lib/fonts-my/` by `scripts/my_fonts.py`; never Google Fonts) and redraws its still once they load.
   The kit handles Burmese by itself (syllable typing, no caps tracking, taller line height). `hf_beats.py` takes
   `--lang my` or a per-beat `"lang": "my"`. English output is byte-for-byte unchanged. Burmese previews are
   `aura-ui/.libprev/<id>-<v|w>-my.*` (`make_lib_previews.py --lang my`), served by `/aurai/library?lang=my`
   (gfx snippets have no Burmese twin and fall back to English).
3. Append the printed object to the slot's `options`. It already has: `html` (the page), `motion: true`, `overlay: true`
   (transparent page over the real video; a full-frame item comes back `overlay: false` with `place.cam: "none"`), `thumb`,
   `label` ("AURAi library: …"), `source: "AURAi library"`, `libraryId`, `place` and `fields` (the words the creator can edit).
   Adjust `place` to where the style really puts graphics on that slot. Keep paths absolute or inside the project.
4. Re-run for a slot whenever the creator edits its `fields` (GRAPHIC TEXT) or the line changes.

The page plays itself in the Visuals player (served by the Studio's `/play`, looping for the slot) and holds its finished
still when opened as a file (that is the thumb). Text looks animate through the Studio's `motion.js` (`data-in="pop"`).

## When the creator picks a library option (the build)

The brief shows the picked option (its `libraryId`, `fields` and any GRAPHIC TEXT). Build it **into the style's own
composition**, at the slot's `t0`/`t1` on the cut clock, with the same order and timing as its Visuals page:
```
echo '[{"id":"kit:counter","t0":3.0,"t1":6.0,"layout":"full-face","fill":{"to":"47","label":"days since my last post"}}]' > /tmp/beats.json
python3 $A/hf_beats.py /tmp/beats.json <the style's HyperFrames project dir>
```
It copies `gsap.min.js`, `aura-motion.js`, `aura-kit.js` into `<project>/aura-lib/` and prints `{head, body, script}`: put
`head` in the composition's `<head>`, `body` inside the root composition element, and `script` after the composition's
`const tl = gsap.timeline({paused: true})` (it mounts kit pieces with `AuraKit.gsapDriver(gsap, tl)`, calls each snippet's
`gfx.<name>(tl, el, {at, duration})`, and pops text looks in with GSAP). The script already shows each beat only inside its
own slot, so add no show/hide of your own, and never tween the beat's wrapper (`#aura-bN`, the timed `.clip`): HyperFrames
refuses that (`gsap_animates_clip_element`). The block passes `npx --yes hyperframes@0.8.140 check` as printed (the owner
2026-11-09: a build was spending minutes fixing these by hand every time). If the style's build has no HyperFrames composition
of its own, render the beats as an overlay with `hf_beats.py … --footage <the cut>` and composite it the way that style adds
graphics. A kit piece in a split layout expects the camera in the layout's face zone (`AuraKit.frame(layoutId)` gives the
video's CSS); otherwise keep the style's framing. List the option's sound cue (`sfx` on kit pieces: pop, tick, woosh…) as
an `sfx` event so the engine's mixer plays it from `sfx_map.json`. Name what was used in `preview.json` `changes`
("s3: AURAi library Number count-up"). A `hf:` item, if the owner asks for one: `npx --yes hyperframes@0.8.140 add <name> --dir <project>`
and use it as its registry docs say.

**An Effect (`csfx:<key>`, the library's "Effects" group).** These are AURAi's edit-page Effects (Orbit, Couch Wall, Sticky
Text…): the Creator Studio plugin's effects, shown in the library on the owner's own re-renders (`$L/effects/creator-studio.json`,
written by `$A/csfx_import.py`). They are not overlays: each one is rebuilt on THIS video's own clip at the edit's `t0`–`t1`.
1. Read `<plugin>/effects/INDEX.md` ("Before you use one") and `<plugin>/effects/<key>/effect.md` + `slot.json`
   (`<plugin>` = `plugin` in creator-studio.json, the installed Creator Studio skill). If the plugin is not installed, say so
   and offer the nearest kit piece instead.
2. Run its footage check on this clip first; a `SKIP` means leave it out and tell the creator the one line it prints.
3. Build the slot with the effect's own machinery on the cut's frames for that stretch (its CLIP block / run order), then
   bring the result into the style's composition at `t0`–`t1` as a clip, restyled to this edit's look (its fonts, accent,
   caption rules: captions step aside or hide for that slot when the effect has its own words, as `effect.md` says).
4. Name it in `preview.json` `changes` ("s4: Effect Couch Wall"). Never use the plugin's demo clips in a reel.

**A vibe (`vibe:<id>`, in the library's Motion graphics group).** Build it like a kit beat, with its `piece` and `layout`:
`hf_beats.py` takes `{"id": "vibe:<id>", "t0", "t1", "layout", "piece", "fill"}` and mounts that piece in the vibe's world
(`AuraVibe.world`, from `library/motion/aura-vibe.js`), on the vibe's board in a split layout's graphic half (full frame on
`stage`), exactly as its Visuals page. The vibe file (`$L/motion/vibes/<id>.json`, copied from AURAi by
`$A/vibe_import.py`) also holds its caption look and punch-ins: use them only when the creator asks for the vibe across
the whole video. Its library card (`.libprev/vibe-<id>-v[-my].html`, `GET /aurai/vibes`) plays the vibe's demo on the owner's
own take via `library/motion/aura-presenter.js`; an edit always uses the creator's own cut, never that take.

## Tested (2026-11-08)

Two HyperFrames 0.8.140 builds on the owner's footage (`HYPERFRAMES_SKIP_SKILLS=1`, draft renders), contact sheets in `tests/`,
results per item in `tests/results.json` (also copied into `index.json` as `tested`):

| item | kind | result |
|---|---|---|
| `kit:hook-box` | text | works (layout hook-top) |
| `kit:counter` | motion | works, counts up |
| `kit:notifications` | motion | works (split-top); live Visuals page checked at 0.3 / 1.2 / 2.6 s: it animates |
| `kit:big-word` | motion/text | works, words stamp in |
| `kit:checklist` | motion | **works only in its own layouts** (split-top, half-split, thing-above, panel-bottom); in full-face the rows overlap |
| `kit:card-cycle` | motion | works in the build; its Visuals still is blank with `--len` over ~4 s (thumb made with `--len 3`) |
| `gfx:callout-box` | graphic | works; built for 16:9 px, so set `--gfx-x/--gfx-y` on 9:16 |
| `gfx:arrow-curved` | motion | works, draws on |
| `gfx:lower-third` | text | works |

All 274 `visuals-option` items produced a thumb (`$L/motion/thumbs/`); 10 are full-frame by design (`kit:mask-word`,
`kit:mask-open`, `kit:flood-title`, `kit:iris-open`, `kit:notif-stack`, `kit:waveform-bars`, `kit:grid-gem`,
`gfx:chapter-card`, `gfx:before-after-split`, `gfx:end-screen`): offer those as `overlay: false`, `place.cam: "none"`.
Untested items are not known to be broken, just not proven: prefer tested ones, and look at the rendered frames of any
other before calling the preview ready. AURAi's own fonts (Geist, Bricolage Grotesque, Instrument Serif) are not installed
here, so kit pieces fall back to the brand font / Helvetica Neue.

## Upkeep

**Motion families** (2026-12-05). A new piece joins a family in `AuraKit.STYLES` (aura-kit.js); `build_index.mjs` writes each
kit item's `families` into `index.json`, then `$AS index` so search sees them. Which families fit which template:
`library/brain/style-families.json` (asset-search "A template's whole motion range"). A new family that fits a template
gets added to that template's list there, or search never offers it.

`node $A/build_index.mjs` rebuilds `index.json` (after new thumbs or test results). `bash`-loop `lib_option.py` over the
`visuals-option` ids to remake thumbs. AURAi was removed on 2026-12-03; everything this skill took from it lives in this app.
