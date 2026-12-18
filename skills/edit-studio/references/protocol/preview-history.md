## Preview, timeline and history

`preview.json`:
```json
{"video": "review/preview_720.mp4", "label": "Preview v2", "note": "what you did with the look note, music...",
 "changes": ["Hook one size bigger", "Music starts on the beat at 0:03"],
 "versions": [{"id": "h1", "label": "Hook 1", "video": "review/preview_h1.mp4"}, {"id": "h2", "label": "Hook 2", "video": "...", "timeline": "review/timeline_h2.json"}],
 "history": [{"label": "v1", "video": "review/preview_v1.mp4", "at": "2026-10-19T14:02:11.000Z", "changes": ["..."]}],
 "build": "/path/to/the/hyperframes/project"}
```
`changes` = what changed in the current preview. `history` = earlier previews: `studio_state.py <id> history add [<video>]
[--label vN] [--change "..."]...` appends one (`at` = now in UTC; replacing an entry with the same label; no `<video>` = copy
the current `video` to `review/preview_<label>.<ext>` and take `changes`); run it **before** replacing a preview. `studio_state.py <id> history`
lists them. The app shows chips v1, v2 ... current and plays an old one in an overlay with its change list (served with
`GET /media/<id>/<relative path>`, or `/media/<id>/abs?p=` for an absolute one). `build` = the build folder `save_style.py`
copies into a saved style.

`review/timeline.json` (from `studio_timeline.py <proj> [--video <preview>] [--events review/events.json] [--out review/timeline.json]`):
`{duration, width, height, fps, events: [{id, type, t0, t1, text, slot?}], sections, transcript: [{t, text}], original?}`: the cuts,
each block (layout + picked graphic), and the build's `review/events.json` (a list or `{"events": [...]}` of `{type, t0, t1,
text}`; numbers may be strings, a record with no usable `t0` is skipped with a warning, a missing `t1` = `t0` + 0.3, no `type` =
`insert`; with no caption events the fitted-stack captions `work/caps/review_events.json` are used). A visual is one entry on every template: a build event on the same moment as a `visuals.json` slot joins that slot's entry, takes the build's times and words and carries `slot`, so a remove or a move never lands on a copy. A short element inside a longer slot stays its own entry. Sent and done `slot-remove`, `remove`, `move`, `slot-media`, `slot-add` edits and `choices.slotsRemoved` apply here by themselves, so a removed visual never shows, whether or not `visuals.json` has caught up; a failed edit comes back when `edit-done --status failed` runs this again. **A caption, headline or bar event carries `"words"`: only the words on screen, with ` / ` or `\n` where the lines break, and `"emphasis"`: the list of words that stand out now.** `text` may stay a description (it is what the event id is made from, so keep it as it is), but the Edit tab's Words box shows `words` and the emphasis chips start from `emphasis`. An older event with neither is read as well as it can be: `Hook:`, `Stacked hook text:`, `left of head:`, `(glowing: x)`, `*x*`, `big word X`, `[...]` are taken off. Both keys pass through `studio_timeline.py` untouched and are never part of the id. A record may also carry
`"layout": "full" | "split" | "anim"` for the stretch it spans: `export_timeline.py` frames a reel's V1 from those first, then
from this file's `sections`, then from `visuals.json` slots' `layout`. `fps` = the preview's frame rate (else `media.json`, else
the EDL's, else 30). **Event ids are stable**: `<type>-<t0 to 0.01 s>-<first 6 hex of sha1(text, UTF-8)>`, e.g.
`caption-11.90-a3f2c1`. Two alike (same type, text and t0 to 0.01 s) with different times get their own times added,
`<that>-<t0 to 0.001 s>-<t1 to 0.001 s>` (`caption-11.90-a3f2c1-11.903-12.800`); only exact repeats (same type, times and
text) get `-2`, `-3`. No id depends on another event being there, so a note's `eventId` points at the same element after a
re-render, and at nothing (never at something else) once that element changes or goes. It always writes the file and exits
0. A trial version gets its own: `--video <its preview> --events review/events_<id>.json --out review/timeline_<id>.json`,
and that path goes in `preview.json` `versions[i].timeline`; the main `review/timeline.json` belongs to the first version only.

The Preview stage embeds Edit Review v2 (`/v2/?embed=1&base=/rv&id=<id>&v=<version>`). The Studio serves, in v2's format:
- `GET /rv/api/projects/<id>[?v=<version>]` → `{manifest, notes, approval: {status: "preview"}}`. Manifest: `{title, duration,
  width, height, aspect, fps, version, versions: [{id, label, duration}], events, sections, transcript, media: {edited,
  original}}`. `fps` = that version's timeline's, else the main `review/timeline.json`'s, else `media.json` `fpsFloat` / `fps`, else 30. The version is `?v=`, else the first
  of `preview.json` `versions` (a preview without versions is one version, `main`); it uses that version's own `timeline`
  when set, and a version other than the first without one gets no events. A duration missing from the timeline is the
  video's real length (ffprobe). `notes` = only that version's notes (a note with no version, or one no longer listed,
  belongs to the first).
- `PUT /rv/api/projects/<id>/notes[?v=]` (the merge below; with `?v=` or several versions, a note without a version gets this one),
  `GET .../brief`, `GET|POST .../approval` (always `preview`: the Studio's own buttons approve and send notes).
- `GET /rv/media/<id>/edited|original[?v=]`: that version's video, and the untouched cut (its timeline's `original`, else
  the main timeline's). `GET /rv/media/<id>/history/<n>`: the nth earlier preview of `preview.json` `history` (Compare versions).
- The same `GET /rv/api/projects/<id>` also carries `edits` (`{items, locked, working, sample, layouts, sound}`: this version's
  direct edits and what the Edit tab may offer) and `compare` (`[{key, label, url, current?, trial?, at?, changes?}]`: the earlier
  previews, the other trial versions, then `current` last). `GET|PUT .../edits`, `GET .../snap` (`{words: [[start, end, word], ...]}`
  on the cut clock, the first version only), `GET /rv/api/sfx` (`{files: [{name, file}]}`: sfx_map.json, then the sound-effects folder),
  `GET /rv/sfx?p=` (one of those, to hear it): the Edit tab, below.

The player's code is `app/public/v2/`: `v2.js`, `v2.css`, `index.html`, which match Edit Review's own copy in spirit but are
**served separately**: port 4190 serves `skills/edit-review/app/public/v2`, the Studio this skill's copy (Edit Review's only if ours
is missing). `edits.js` and `edits.css` exist only here. `v2.js` loads them when it is embedded with `base=/rv` (the Studio), never on
its own, so Edit Review has no Edit tab, no Layout row and no `window.__rv`. If they fail to load, the player and notes carry on. Every
hook in `v2.js` (`EX.*`) is empty unless `edits.js` filled it.
