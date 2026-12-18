## Direct edits (`edits.json`, the Edit tab on Preview)

The app never edits: a direct control records a structured instruction, far more exact than a note, and Claude does the work with
the template's own engine. That is why it works on every template with no per-template editor. Notes stay as they were, beside it.

```json
{"items": [{"id": "emvvoxgdgevi3", "kind": "caption-text", "target": "caption-5.23-30383a", "t": 5.23, "t1": 5.81,
  "from": {"type": "caption", "t0": 5.23, "t1": 5.81, "text": "and TikTok"}, "to": "and also TikTok",
  "status": "pending" | "sent" | "done" | "failed", "at": "<iso>", "updatedAt": "<iso>", "sentAt": "<iso>", "version": "h1",
  "reply": "Changed the words", "repliedAt": "<iso>"}]}
```
`target` = the timeline event's id, `from` = that event as it was when the edit was made (so an edit still means something once a new
preview has changed the ids), `version` = the trial version it was made on (`main` with one version; not on `keep-version`, see
below). Times are seconds on the cut clock.

| `kind` | Fields | Means | Made by |
|---|---|---|---|
| `caption-text` | `target`, `to` = the new words | change the words | Words box, clicked from the timeline or the transcript |
| `caption-lines` | `target`, `to` = the text with `\n` where the lines break | where the lines break | Enter in the Words box |
| `caption-emphasis` | `target`, `to` = the list of emphasised words | exactly these stand out, `[]` = none | the word chips |
| `move` | `target`, `to` = `{t0, t1}` | new start and end (a drag or a trim) | dragging on the timeline, the Starts / Ends boxes |
| `remove` | `target` | take it out | Delete key or button |
| `remove` on a `cut` | `target` = the cut, `to` = `{restore: [s, e]}` (recording seconds: the gap between the two `work/edl_seconds.json` keeps that meet there) | put that removed part back | Delete or the × on a cut (the owner 2026-11-22; the player plays the part live, `clyp-livecut.js`). Claude: add `to.restore` to `choices.json` `cut.restore`, `studio_cut.py --final`, `studio_media.py`, rebuild (everything after the cut moves later by that length) |
| `move` on a `cut` | `target`, `to` = `{t0, t1, remove?: [[s, e], ...]}` (`t0` / `t1` on the cut clock, wider than the cut; `remove` = the extra in recording seconds) | cut that stretch out as well | dragging a cut's edge out (skipped live). Claude: add `to.remove` to `cut.remove` (or work it out from `t0` / `t1` and the keeps), re-lock and rebuild as above |
| `layout` | `t`, `t1`, `to` = `full`\|`split`\|`anim` | this stretch in that layout | a stretch dragged on the Layout row. A new one replaces any waiting one it overlaps |
| `hook-timing` | `target`, `to` = `{in, hold, out}` seconds | comes in over, holds, goes out over | the hook's three boxes |
| `slot-add` | `t`, `t1`, `to` = `{kind: broll\|image\|graphic, src?, note?}` | add a visual | Visuals, or the Edit tab's "Add at the playhead" |
| `slot-remove` | `target` = slot id | remove that visual | Visuals, or the Edit tab's list of moments |
| `slot-media` | `target` = slot id, `to` = `{src, start?, crop?}` | swap its picture or clip for their own | as above |
| `graphic-text` | `target` = slot id, `to` = `{field id: value}` (the option's `fields`) | change a graphic's words | as above |
| `sfx-mute` | `target` | mute that sound effect | Mute, on a selected sound effect |
| `sfx-add` | `t`, `to` = `{file?}` | a sound effect at `t` (no `file` = Claude picks) | "Add at the playhead" |
| `mix` | `target` = `mix`, `to` = `{voice, music, sfx, duck}` dB | the sound mix (the same meaning as `sound.mix`; what isn't listed stays as it is) | the Edit tab's sliders |
| `keep-version` | `t`, `t1`, `version` = the label of the version to keep (`to` the same), `from` = the one it was compared with | for this stretch, keep that version | Compare versions, then "Keep ... here" on a stretch |

Shared helpers for the edits: `scripts/crop_media.py <file> <out> [--start s] [--crop x,y,w,h] [--dur s]` (their clip or picture, cut to what they chose), `scripts/keep_stretch.py <id> <t> <t1> --from <video>` (a `keep-version`: that stretch back from another version, on the same clock; undo the same change in the build for the final). Each style skill's In Clyp section says where every other kind goes in its plan.

- **Pending** edits are the creator's: one per element and kind (changing it again replaces it), undone and redone with ⌘Z / ⇧⌘Z or
  the buttons, and removed from the list. "Send edits" turns them all to `sent` and fires handoff `preview` `edits`; from then on
  they are Claude's and undo no longer reaches them. An element with a sent edit can't be dragged until Claude answers.
- **Merge, per id, under `edits.json.lock`** (the `state.json.lock` rules; a file that won't parse: 503 and the page sends again, or
  an old one kept as `edits.json.unreadable-<ms>`): `PUT .../edits` `{items, deleted}` (`/api/projects/<id>/edits`, or `/rv/...`
  which also stamps `version`). Only a `pending` edit changes, and only when the request's `updatedAt` is later; an id in the file
  with any other status is left alone. `status`, `reply`, `repliedAt` always come from the file. `deleted` removes `pending` and
  `failed` only. An unknown `kind`, a `t` that isn't a time, a missing `to`: 400. A finished edit: 409.
- **Claude answers only with** `studio_state.py <id> edit-done <edit-id> [...] --reply "what you did" [--status done|failed] [--checked "what you looked at"]`. Never
  edit `edits.json`. `edit-done` refuses an unknown id (it lists them) and an edit still `pending`. `--status failed` with a plain reason
  in `--reply` is how Claude says it can't honour one: the creator sees the reason on that edit, with Try again (a new pending copy) and Remove. An edit only partly done is `--status failed` too, saying what did land.
- **`done` is checked.** `edit_check.py` compares a `move` (both ends, within 0.2 s), `remove` or `caption-text` with `review/events.json`: it must be newer than the edit and show it. An event's `"seen": [a, b]` (Panel, Glass) is when it is really on screen, a close-up on top taken off, and wins over `t0`, `t1`. No match: `edit-done` prints `WARNING`, changes nothing and exits 3; `--checked` overrides it only after looking at the frames, and is kept on the edit. `studio_qa.py` runs the same check on every sent edit (check `edits`). `review/events.json` written after an edit was sent is also the timeline's truth: the timeline no longer applies that edit over it, so it can't show a half-done edit as done.
- `studio_state.py brief` prints `DIRECT EDITS (n)`: every `sent` edit, in time order, with its id, in words, to 0.01 s, plus a line
  saying how many are still pending (leave those).
- **Keep `visuals.json` in step**: `move`, `remove`, `slot-*` on a picture change its slot as well as the plan. `studio_timeline.py` draws the pictures from the slots, so a slot left behind shows on the timeline after the picture has gone.
- **Read-only**: preview `done`, or `working` on a finished edit (`state.json` `finished`, an `exports.json` with files, or the last press
  was `approve`). The Edit tab says so and the server answers 409. A new version starts with an empty edit list; what was done on the old preview comes through `earlier.json` (Projects, versions, the Trash).
- **The sample**: edits can be tried and stay pending; Send answers `{ok: true, sample: true}` and sends nothing.
- **The music trimmed or slid** (the Edit tab, live, the owner 2026-11-22): `live-sound.json` `musicAt` = `{t0, t1, shift}`, cut clock. aurai-sound's `sound_pairs.py` plays the bed only from `t0` to `t1` (0.25 s in and out) and `shift` seconds later than designed, in the mixed file only (the stems stay as designed; `stems.json` `musicAt` = what that mix applied, so the Edit tab stops playing it itself). A template with its own mix script carries it once that script reads `musicAt`.
- **Sound edits apply themselves in the styles with their own mix script** (`seven-phase-reel`'s `mix.py` for its kit, `word-morph-reel`'s `sfx_mix.py`, `word-swap`, `line-by-line`, `cinematic-type-reel`): each reads `choices.json` `sound.mix`, `sound.sfx`, `sound.voiceRaw`, then every `mix`, `sfx-mute` and `sfx-add` edit that is `sent` or `done` in `edits.json`, from the folder one up from the build. So those three kinds need no change to the plan and stay in force on later renders. The same scripts accept `VIDEO=<picture>` to skip the render, for the output of `render_segment.py`.
- **The hook** on the timeline is the first `headline` event, when it starts inside the first 5 s. A template with catalog `hook: "none"` has no hook: the payload's `noHook` keeps those boxes off, and its first headline is an ordinary one. Dragging it records a `move`; its three boxes record `hook-timing`. The Words box shows an event's `words` (see `review/timeline.json`). Any event with `words` gets the box, whatever its type, so a text card or a stat can be corrected too. The emphasis chips start from what stands out now, and the list is the whole answer: `[]` = none.
- **The timeline in the Studio**: lanes grow a row for each overlap, so every element can be reached. Pending edits show with a dashed
  outline (a ghost where a moved element was), sent ones with a solid one. Snapping: cuts within 8 px, word edges within 6 px, then
  the playhead; Alt turns it off. Captions and cuts aren't dragged (captions follow their words; a cut change is a note), music neither.
