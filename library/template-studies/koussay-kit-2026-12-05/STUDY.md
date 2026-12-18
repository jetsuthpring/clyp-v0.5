# Reel Editing Kit + final reel study (2026-12-05)

Source: the public preview grid on koussayedits.com ("Reel Editing Kit") and the final reel at 11:08 of
youtube.com/watch?v=GKk_LBuHvHs. **Patterns only.** Every piece is our own design and code in `library/motion/aura-kit.js`;
no frames, art or files were copied.

## What the kit does that we didn't have

- **Studio paper:** warm off-white paper ground with a faint dot grid, one heavy sans headline, a small serif italic
  kicker above it, one accent colour, real objects (hourglass, clapper, camera, magazine, folders, phones) drawn simply.
- **App UI rebuilt:** the real screen the line names (a replay graph, sort by popular, a profile) rebuilt so it moves,
  with no platform logos.
- **Chest glass:** a small frosted card that sits on the speaker's chest (`chest-card` layout), so the face stays clear.
- **Transitions from the final reel:** a dot that grows into a circle reveal, a blur swap on a held paper ground, a
  defocus back to the face, a full page that rises into a top-half split over the face and lifts off, a word held while
  the picture hard-cuts underneath.

## What we skipped (already in the library)

Big word behind head, strike-through, DM thread, list card, marker swipe, red label, two-word captions, glowing accent
word, loop/cycle, reels behind head.

## The 23 new pieces

| Family (New edit → Motion) | Pieces |
|---|---|
| Studio paper (`studio`) | hourglass-notes, clapper-slate, photo-number, social-count, camera-frame, wave-path, funnel-3d, magazine-cover, pen-circle-stack, select-box, folders-phone, two-phones |
| App UI rebuilt (`app-ui`) | replay-graph, sort-top, source-cards, profile-circle |
| Chest glass (`chest-glass`) | glass-flop, reach-bars |
| Transitions (`transitions`) | dot-iris, blur-swap, defocus-cross, split-rise, word-hold-cut (+ iris-open, whip-out/in, zoom-snap, white-flash) |

New seam in `aura-motion.js`: `SEAMS.blur` (exit `focus-out`, enter `focus-in`).

## Rules kept

House motion rules hold: no blur while travelling, no loops, at most one overshoot, no glow on light ground, no words in
the top 15 % / bottom 20 % / right rail. Every piece has a Burmese twin (`FILL_MY`), composed with /burmese and gated
with check.py. Each piece reads finished by ~2.2 s after it starts (the library thumb is shot at 2.25 s).

## Checks run

Frame sheets of every piece at 9 times (9:16) plus 16:9 checks; select-box handles fixed; four pieces retimed so they
land before the thumb moment; 92 previews (EN + MY, 9:16 + 16:9) and 23 thumbs rendered; `index.json` rebuilt;
asset search re-indexed (24 new assets) and returns the new pieces first for matching lines.
