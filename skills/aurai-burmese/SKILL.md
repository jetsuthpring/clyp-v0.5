---
name: aurai-burmese
description: "AURAi's Burmese layer for the engine's Clyp: makes a Myanmar creator's video come out at the same quality as an English one in every Studio style, with the engine's pack unchanged. Switches on when the Studio language is my (config.json language, the brief's LANGUAGE line says my, or the creator writes in Burmese). Use at EVERY Studio hand-off of a Burmese project: videos added (Burmese transcript before the engine's prep), cut next (Burmese words, review spots), visuals planning (labels and why lines in Burmese), the build (the Myanmar font fixer on the style's composition, Burmese shaping for Pillow-drawn styles, per-style wrappers, the Burmese QA), preview notes and replies, progress messages and the final (review gate). Also use when anyone asks to make a Burmese / Myanmar / မြန်မာ video, captions or edit in the Studio, or to check Burmese text in a render. Not for English projects: nothing here runs for them."
---

# Burmese videos in Clyp (AURAi)

A Myanmar creator gets exactly what an English creator gets: the same style, cut, captions, hook, graphics and checks.
Only the language differs. Everything below is a **layer beside the engine's pack**: his scripts run unchanged, on inputs we
write and on compositions after his style has written them. His files are never edited (pack check: 0 OTHER), and an
English project never runs any of it, so English output never changes.

```
MY=@@CLYP_HOME@@/.claude/skills/aurai-burmese/scripts/my.sh     # lang / prep / words / build / gate / styles
PIL=@@CLYP_HOME@@/.claude/skills/aurai-burmese/scripts/pil.sh   # a Pillow-drawn style's script, unchanged, Burmese shaped
B=@@CLYP_HOME@@/library/brain                                   # the code: library/brain/my/
```
Both scripts source the engine's environment (`studio-env.sh`) themselves.

## 1. Is this project Burmese?
`$MY lang` prints the Studio language (the engine's `/api/config` `language`, the same setting Settings and the account's
language switch write). `my` = this skill applies to every video of the account, every hand-off. The brief's `LANGUAGE`
line says the same. `auto` with Burmese speech: treat it as `my` once the transcript shows Myanmar letters.

## 2. The hand-offs (the engine's `edit-studio` SKILL.md stays the procedure; these are the Burmese changes)

| Hand-off | Do this |
|---|---|
| `videos` `added` | **Instead of** `studio_prep.py <id> --quick`: `$MY prep <id>`. It switches the project to Burmese, writes the Burmese `work/el.json` (ElevenLabs Scribe with language `my` first; the on-device Omnilingual model if Scribe can't, with a printed note), joins Scribe's letter pieces into whole phrase chunks, marks standalone fillers (`အမ်း`...) as "um" so the engine's cut and the creator's fillers switch treat them like English ones, then runs the engine's `studio_prep.py --quick` unchanged. Then `studio_prep.py <id> --rest` in the background as usual. It prints the transcriber's dropped-letter spots: keep them for the review gate (§4). |
| `cut` `next` | the engine's steps as usual (`studio_cut.py --final`, `studio_media.py`, plan visuals). Then `$MY words <id>`: `work/burmese/words.json`, the cut words with `။` at pauses of 0.6 s or more (styles break sentences on `.?!`, which Burmese doesn't use). A style that reads a words file takes this one; one that reads `cut_words.json` itself is handled by its wrapper (§3). |
| Visuals planning (`cut`/`hook`/`look` `next`) | Every word the creator reads is Burmese: each slot's `label`, `why`, option names, `visuals.json` `note`, a graphic's `fields`. Write them with the `burmese` skill (§5). Search (`asset-search`) already understands Burmese lines. |
| Hook | `aurai-hooks` writes Burmese hooks (its own Burmese rules). The spoken opening stays the creator's words. |
| Build (`faces` `next`, `build: true`, `all` `skip`) | Run the style skill exactly as usual, plus its Burmese step from `$MY styles <style-id>` (§3) at the point it names: for a HyperFrames style, after the style writes its composition and **before** its render, `$MY build <composition folder> --style <id>`; for a Pillow-drawn style, run its drawing scripts through `$PIL [--soft-enc] <script> args`. `build` prints the Burmese QA: render only when it says PASS. Every rebuild (notes, edits) rewrites the composition, so run it again each time. |
| `preview` `notes` / `edits` | The creator's notes may be Burmese: read them as written. Your `reply` / `edit-done --reply` lines are Burmese (§5). A caption edit keeps the creator's Burmese exactly as they typed it. |
| Progress and problems | Any `studio_state.py ... --message` / `--fix` the creator sees is Burmese (§5). |
| Final | `$MY gate <id>` first: while a transcriber spot is open the final is refused (§4). |

## 3. How each style takes Burmese
`$MY styles <style-id>` prints the style's route and the exact Burmese steps for it (the `command` each style's
Burmese/English pair proved, in `library/brain/my/styles.json`; pairs in `library/brain/my/pairs/<id>/`, pair.jpg = the
English render over the Burmese one). Follow that line: most styles also need their wrapper from `library/brain/my/styles/`
(it fixes the style's own measuring, word matching, typing or caption grouping for Burmese, English untouched). The routes:
- **inject** (HyperFrames styles): `$MY build <composition> --style <id>` = `my.inject` + `my.qa`. The fixer gives every
  Burmese run a Myanmar face matched to the style's own (Helvetica / kit aliases -> Noto Sans Myanmar at the same weight,
  Bebas-like -> Myanmar Head One, serif -> Noto Serif Myanmar), letter-spacing 0, room for the stacked marks, letters split
  into whole syllables (static spans and script `split("")` alike), and shrinks a Burmese line that runs past its box or
  the frame (it measures the text, not its box, and shrinks once). Latin words keep exactly the style's font. Options per
  style live in `styles.json` (`--lh`, `--no-fit`, `--wrap`). A style that screenshots several pages from one folder:
  `env PYTHONPATH=$B $B/.venv/bin/python -m my.inject <page.html> --no-siblings` (other pages are left for their own run).
- **pil** (styles that draw text with Pillow): `$PIL <script> args`. Pillow here can't shape Burmese (no RAQM); this draws
  only the Burmese strings in the same headless Chrome HyperFrames uses, in the style's own font + its Myanmar twin, with
  the style's colours, strokes and anchors. English strings stay Pillow's. A pack shell script works too: `$PIL <script.sh> args`.
- **wrapper**: a module in `my/styles/<id>.py` that feeds the style its own plan options (font, gap, `said`...), as
  `my.captions` does for fitted-stacked-captions. The table says the command.
- **not yet**: the table gives the reason in plain words; tell the creator that reason (in Burmese) and offer the nearest
  style that works. (Today: clone-versus-reel needs two takes from one locked camera; screen-camera-tutorial needs a
  screen recording to lay out; lesson-doc-builder makes a document, not a video. Their Burmese text treatments are ready.)
- Pack scripts that clean words with `\w` / `norm` or type and group by code points lose or break Burmese marks without
  any dotted circle: when a style's own text looks shorter than the transcript, that is why (its wrapper fixes it).

## 4. Review gate (the transcriber's dropped letters)
`$MY prep` lists spots where the transcript lost a letter (a vowel sign with no consonant). Nothing corrects Burmese
automatically. Before `set preview ready`, if `$MY gate <id>` shows open spots, put them in the preview's message (Burmese,
§5) so the creator reads them before the final. A fix is the creator's own word edit (or a spelling read with the `burmese`
skill), then `python3 -m my.captions <project> --mark N --as fixed|ok`. The final waits until the gate is clear.

## 5. Every Burmese word you write goes through the `burmese` skill
Captions are the creator's own words (the transcript): never rewritten. Everything **you** write that the creator or a
viewer reads is composed in Burmese, never translated word for word: on-screen headlines, card titles, labels, list items,
graphic `fields`, Visuals labels and `why` lines, note replies, progress messages, the review-gate message.
- Before writing, re-read `~/.claude/skills/burmese/SKILL.md` and `references/voice.md` (every time: the rules change), and
  check `shasum -a 256` of those two and `scripts/check.py` against what you read last.
- Casual spoken register (`တယ်` / `မယ်`), the viewer is `သင်`, tech words stay English (`content`, `system`, `ads`).
- Put every new line in a file and run `python3 ~/.claude/skills/burmese/scripts/check.py <file>`: a FAIL blocks it. On
  short UI lines (under ~400 Burmese characters) a LOW/HIGH particle band can't be met with a valid value: say so plainly
  instead of contorting the line. On-screen labels checked one per line trip the staccato rule: check a graphic's labels
  joined on one line with ၊ (they are read together on screen).

## 6. Checks before a Burmese render
`$MY build` runs them; `env PYTHONPATH=$B $B/.venv/bin/python -m my.qa <composition> --at 1,3,6 --shots <dir>` runs them
alone (after `source studio-env.sh`). PASS means: every Burmese run on screen is in a loaded Myanmar face (no system fallback), letter-spacing 0, no
dotted circle (a mark split from its letter), no stacked marks cut by a mask or the frame edge, no glyph missing from the
face. A `WARN ink-overlap` line names two pieces of text whose ink touches at a moment (a Burmese mark running into the
line above or below): look at that frame and give the line room in the style's wrapper if it really touches. Then look at
the shots yourself: same layout and timing as the style's English version, nothing sitting on the face.
A composition built by an older fixer: `python3 -c "from my import inject; inject.refresh('<dir>')"` (run from
`library/brain`) swaps in the current runtime with the same settings.

## Never
- Edit anything in the engine's pack (`.claude/skills/<his skills>/`). (AURAi itself was removed on 2026-12-03.)
- Run any of this on an English project.
- Correct or "improve" the creator's Burmese words in captions.
