## Saved styles (`scripts/save_style.py`)

`~/.claude/skills/my-style-<slug>/`: `SKILL.md`, `studio-style.json` `{name, description, base, baseSkill, baseName, layouts,
look, sound, cut: {speed, fillers}, trialReels, export, mix, savedFrom, savedFromTitle, created, updated}`, `rules.md` (`## Rules` written by Claude, starting with the rules they saved in the app for this template, because `rules.json` goes by template and a saved style has its own id;
`## Evidence` written by the script, direct edits included), `thumb.jpg` (eyes open), `preview.mp4` (the hover clip), `build/`. The app lists every skill folder that has a `studio-style.json`
first in the gallery (`kind: "mine"`, never `needsSetup`), and choosing one fills `look`, `sound`, `cut.speed`, `cut.fillers`,
`trialReels` and `export`. The SKILL.md description is a quoted YAML scalar of at most 1024 characters. A style never carries
one video's hook text, `autoPos`, `hookOpts.fit` or look note (the note goes into the evidence).
`save_style.py <proj> --name N` exits with **code 3** and prints `ALREADY SAVED: "N" is their saved style <slug>` when the name
(any case or spacing) or its slug is already one of their saved styles: set `more` to `chat`, ask the creator, then run it again
with `--update <slug>` (refresh that style) or `--new` (saves "N 2", then "N 3"). Saving from a saved style under a new name
copies that style's rules, evidence and build.
