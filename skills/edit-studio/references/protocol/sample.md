## The sample project

`skills/edit-studio/sample/project/` is a finished 40-second edit with every stage filled and its preview ready; every path
inside it is relative. It holds one recording, `proxy.mp4` (540x960), which is both the playback copy and the `source`
(project.json `"source": "proxy.mp4"`), plus the preview `review/preview.mp4`. `POST /api/sample` copies it to
`$STUDIO_HOME/projects/sample-video` (once), with project.json `"sample": true`, `source` made absolute and `created` = now.
Its `choices.json` is what a buyer would see untouched: Claude's hook from `suggest.json` (no `hookText`), positions from
`autoPos` only (no drags), sound effects `key`, music off (the preview has none). On a sample the server answers next / skip / notes / approve /
make / retry / gate with `{ok: true, sample: true}`, writes no handoff and changes no state, and it never notifies; the app
says "This is the sample: on your own videos Claude does this part". Claude never prepares, builds or renders it. Its preview
has no music on purpose. Deleting `skills/edit-studio/sample/` is safe (the button then answers 404).
