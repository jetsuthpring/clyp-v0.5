## Notes (`notes.json`, both review players and both servers)

```json
[{"id": "nmgx1k2ab", "t": 11.9, "t1": 12.8, "text": "make this caption smaller", "tag": "Design", "eventId": "caption-11.90-a3f2c1",
  "status": "open" | "done", "created": "<iso>", "updatedAt": "<iso>", "at": "<iso>", "version": "h1",
  "reply": "Made it one size smaller", "repliedAt": "<iso>"}]
```
- The player sets `updatedAt` on every change it makes and sends only the notes it changed: `PUT .../notes` with
  `{"notes": [...], "deleted": [ids]}` (a bare array is still accepted = notes, no deletions). The reply is `{ok, notes:
  <merged list>, saved}` and the player replaces its list with it.
- **Merge, per id, against the file**: a note on disk that isn't in the request stays, unless its id is in `deleted`; a note
  in the request that isn't on disk is added as sent; a note with no `id` in the request is dropped (one on disk stays). For
  an id in both, the request's `text`, `t`, `t1`, `tag`, `eventId`, `version`, `status` (and its `updatedAt`) are taken only
  when the request's `updatedAt` is **later** than the file's (`request.updatedAt > disk.updatedAt`; a missing or unreadable
  stamp = 0). An **equal stamp** is the same edit sent again (a retry): it changes nothing, so it can't undo Claude's done
  mark. **Neither stamped** (a note from an older page): the request's fields are still taken, as before stamps. A stamped
  file note and an unstamped request: the file's stay. `reply` and `repliedAt` always come from the file (they are Claude's);
  and when the file's `repliedAt` is later than the request's `updatedAt`, the file's `status` stays (Claude marked it done
  after that edit was made).
- **Claude, handling a note, answers it with a command and never edits `notes.json` by hand**:
  `studio_state.py <id> reply <note-id> --reply "what you changed" [--status done|open]` (Studio) or
  `register_review.py --id <id> --reply <note-id> "what you changed" [--status done|open]` (Edit Review). Both set
  `status` (default `done`), `reply` and `repliedAt` = now (UTC ISO with milliseconds and `Z`, e.g.
  `2026-10-19T14:02:11.482Z`) on that one note, and never touch `updatedAt`, `text` or anything else. The note's `id`: in the
  Studio, `studio_state.py <id> brief` lists every open note with its id; in Edit Review, `register_review.py --id <id>
  --status` prints the open notes with theirs (reading `notes.json` is fine too). An unknown id changes nothing and the
  command lists the ids there are. If `notes.json` isn't valid JSON at that moment, nothing is changed: `studio_state.py`
  stops with "notes.json couldn't be read", `register_review.py` reads it again for a moment and then stops with "Run this
  again in a moment"; run it again.
- **The lock**: every writer of a `notes.json` (both servers' notes PUT, `studio_state.py reply`, `register_review.py
  --reply`) does its read-modify-write inside `<same folder>/notes.json.lock`, with exactly the `state.json.lock` rules
  (above): created exclusively, containing `<pid> <unix seconds>`; stale after 5 s judged by the lock file's own mtime;
  a held lock is retried every 25 ms for up to 2 s, then the write goes ahead without it; each writer removes only the
  lock it created; the file is written to a temp file and renamed. So a note the creator saves while Claude replies is
  never lost, and a reply is never undone by a save that started earlier.
- **A half-written `notes.json`** (something that doesn't take the lock is writing it): the notes `PUT` (both servers)
  reads it again every 25 ms for up to 200 ms and never merges into a file that isn't valid JSON. Still not valid and
  changed in the last 5 s: **503** `{"error": "The notes are being written right now. They'll save in a moment.",
  "retry": true}`, nothing written; the player keeps its notes and sends them again (after 2 s, then 4, 8 ... up to 30 s,
  with a retry button). Older than 5 s: the bad file is kept as `notes.json.unreadable-<ms time>` (logged), and the
  merge starts from an empty list, so the request's notes are saved. Any other read error (a folder in the way, no
  permission) answers an error and writes nothing. `GET` of a project reads a file that doesn't parse again for up to
  200 ms before answering.
- `studio_state.py brief` lists the open notes (`REVIEW NOTES`), each with its id (for `reply`), its time, and the element it
  names described against its own version's timeline (`preview.json` `versions[i].timeline`, else `review/timeline.json` for
  the first version).
- `eventId` is set only when the creator picked an element (or exactly one edit was on screen); with none, use whatever is on
  screen at `t`. `version` = the trial version the note is on.
- The servers and both commands read the file leniently (a list, `{"notes": [...]}` or an object keyed by note id); the
  servers and `register_review.py` write it back as a list, `studio_state.py reply` in the shape it found. Edit Review
  (`~/edit-review/projects/<id>/notes.json`, lock `~/edit-review/projects/<id>/notes.json.lock`) follows the same rules.
