## Studio home (`$STUDIO_HOME`, default `~/edit-studio`)

`config.json` (below) · `my-look.json` (the saved look) · `rules.json` (remembered preferences, the app only; below) · `aliases.json` (optional, never shipped: `{"<style id>":
["my-own-skill-name"]}` lets a style use a differently named installed skill on this computer) · `handoff.jsonl` (every
project's presses) with `.cursor` (a plain count of lines delivered; the app reads it), `.cursor.last` (`<count> <fingerprint of
the last delivered line>`, so an emptied or replaced queue still delivers new presses) and `.cursor.lock` (taken by
`wait_for.py` while it reads and moves the cursor, so two listeners never deliver the same press) · `listening.json` `{pid, since,
pids}` (written by `wait_for.py` while it waits: "Claude is connected") · `claude.json` `{at, pid, project?, message?, since?}`
(heartbeat from `studio_state.py`: "Claude is working", and which video it is on; the others show as queued behind it; the
light also stays on for 5 minutes after `.cursor` moves) · `notified.json` (notification throttle) · `.venv/` (the Studio's
own Python, `studio_check.py --fix`) · `bin/<tool>-<hash>` (the compiled face tools, rebuilt when their `.swift` source
changes) · `studio.pid` (`<pid> <code fingerprint>`, `start_studio.sh`) · `studio.log` · `fonts.json` (font list cache, rebuilt
when a font folder changes) · `waves/` (song waveforms) · `uploads/` (dragged-in videos, unless `uploads_dir`) · `styles.html`.
