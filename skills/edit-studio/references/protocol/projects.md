## Projects, versions, the Trash

- `PATCH /api/projects/<id>` `{title}` → `{ok, title}` (renames project.json `title`).
- `POST /api/projects/<id>/version` → `{id}`: a new project `<base>-vN` (the next free number; `<base>` drops an existing
  `-vN`), title "<title> (vN)", `versionOf` = the source id, `batch` null. Copies `choices.json`, `suggest.json`, `cut.json`,
  `mistakes.json`, `faces.json` + `faces/`, `media.json`, `thumb.jpg`, `vlog.json`, `clone.json`, `clone_still.jpg`,
  `screen_thumb.jpg`, `person.png`, `work/el.json` and `visuals.json` (relative option paths pointed at the original project); hard-links `proxy.mp4` and `work/a48.wav`, `a16.wav`, `a16.flac` (a copy if linking fails),
  so nothing is transcribed twice. The source's `done` edits and notes go into `earlier.json` `{from, edits, notes}`: the new version has no `edits.json` of its own, but it is rebuilt from the choices, so the brief's `EARLIER CHANGES` lists them for Claude to make again. State: style, cut, look `ready` (a vlog, or a project with no `cut.json`: as in the original,
  visuals `ready`); visuals and faces as in the original; preview and more
  `waiting`; turn you. Handoff `{stage: "videos", action: "version", from: <id>}` (none for a sample). A finished edit
  (preview `done`) opens read-only in the app with "Make a new version".
- `DELETE /api/projects/<id>` → `{ok, trash, upload?}`: the folder goes to the Trash under a unique name (a project on another
  drive to that drive's Trash, else copied over); if the Trash can't be written, it is set aside as `$STUDIO_HOME/.trash-<id>-<time>`.
  A video that was dragged in (its copy in the uploads folder) goes to the Trash too once no other project uses it (`upload`);
  a video used where it is on the Mac is never touched. A removed video with unread presses (or the one Claude is on) gets a
  `videos` `removed` handoff (Handoffs above).
