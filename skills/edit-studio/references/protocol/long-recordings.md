## Long recordings (`gate.json`)

`studio_prep.py --quick` probes first; a recording of 20 minutes or more on a NEW project (no transcript, no cut, every stage
waiting) with no `choices.gate` writes `gate.json` `{"kind": "long", "duration": s, "at": "2026-10-19T14:02:11Z"}` (`at` in
UTC), sets style `ready` with message "Long recording", and stops before transcribing (exit 0, `jobs/prep.json` `done`, step "Waiting for
your choice").
`--allow-long` (or `choices.gate` `long`) goes ahead and takes the gate's "your turn" back. Projects prepared before the gate
existed are never gated. The app shows the gate in place of every stage until `choices.gate` is `long`:
- "Find the clips in the chat" (`chat`): the app shows a line to paste into Claude Code, `Find the best clips in "<title>" with
  the coaching call clips skill` (YouTube clips when only `youtube-clips` is installed). The clips are reviewed in Edit Review
  (port 4190); the video waits in the Studio as "Being clipped in the Claude chat" and is not the creator's turn. Prep stops
  with step "Finding the clips in the chat". The line carries only the title: the chat that receives it finds the project whose
  `project.json` `title` matches (else the one whose `choices.json` `gate` is `chat`) and clips its `source`.
- "Edit it as one long video here" (`long`): Claude runs `studio_prep.py <id> --quick --allow-long`, then `studio_prep.py
  <id> --rest --allow-long` (`--rest` without the flag stops at the gate again unless `choices.gate` is already `long`). The
  app shows the gate screen until `choices.gate` is `long`, so a choice made in the chat still needs the creator's press there.
- "Remove" (`remove`): the handoff is written, then the project goes to the Trash.
