# Clyp-made sounds

Made 2026-11-14 by `make_sfx.py` after the owner sent two sound-pack reels as examples of what to add (DfSDjylSHXI,
DfXXfKfySxF; studied in `library/template-studies/sfx-refs/`). Only the KIND of sound, its timing and its feel were
taken from those reels. Nothing was copied from them. Epidemic Sound refused the downloads on 2026-11-14 ("no permission
to download this asset"), so these are made in code instead: Clyp owns them outright. The grid clicks are sequenced from
the library's own engine clicks.

Listen to all 17 in one file: `library/template-studies/sfx-refs/clyp-made-listen-all.wav`, in the order below, 0.8 s apart.

| Sound | What it is | Use it when |
|---|---|---|
| charge-1..3 | a short power-up: a rising tone and clicks that speed up, ending on a click | a picture or word charges into place, a build just before a reveal |
| gridclick-1..3 | a run of mechanical clicks | a grid of tiles or cards fills in, a counter rolls |
| data-1..4 | digital read-out chirps | an interface, a screen recording, numbers or a stat appear |
| plop-1, plop-2 | a round, soft pop | a sticker, bubble or card pops in |
| plop-up-3, plop-up-4 | a brighter, rising pop | a pop-UP: something appears from nothing |
| flicker-1..3 | a short electric crackle | a subject or title flickers on, a glitch flash |

Rules that still hold: each sound sits under the voice, only where something lands on screen, never on a camera move.
Check a template's own levels: most use 13-20 dB under the voice for cut sounds.

The top-level `library/sfx/<name>.wav` files are hard links to these, so the library index (`aura-library`
`build_index.mjs`) lists them as `sfx:<name>` (folder `clyp-made`). They are not yet in the Studio's role pools
(`sfx-roles.json`, built by the Studio's own `sfx_kit.py`), so the automatic role picker won't choose them yet. Templates
can name them directly, and so can the Preview edit tab.
