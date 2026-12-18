## state.json

```json
{"stages": {"style": "done", "cut": "done", "hook": "done", "look": "ready", "visuals": "working", "faces": "done", "preview": "waiting", "more": "waiting"},
 "turn": "claude", "message": "Claude is planning the B-roll", "fix": "only while a stage is failed",
 "progress": {"stage": "visuals", "pct": 40, "eta_s": 90, "label": "Claude is planning the B-roll", "at": 1760870000.0},
 "seq": 12, "notifiedAt": 1760869000.0}
```
- Statuses: `waiting` · `working` (Claude is on it) · `ready` (the creator's move) · `done` · `chat` (Claude is asking the
  creator in the Claude chat; default message "Claude has a question for you in the Claude chat") · `failed` (`message` says
  what happened, `fix` one short action; `fix` is removed once no stage is failed). When a failed or chat stage moves on, its
  message is cleared.
- `turn` = `you` when any stage is `chat`, or when a stage is `ready` / `failed` and none is `working`; else `claude`. While its
  tab is hidden, the app's title reads "● Your turn · Clyp" when any project is the creator's turn (never a sample, a
  long recording being clipped in the chat, or a finished edit whose only open stage is More).
- `progress` is set by `--pct` / `--eta` on a `working` stage (a later `set <stage> working` without `--pct` keeps the pct and
  updates the label) and removed when that stage stops working. Job files carry their own `pct` / `eta_s` / `at`; the app's
  countdown uses `eta_s` with `at`.
- Notifications: a stage becoming `ready`, preview `done`, `chat` or `failed` posts a Mac notification (title "Clyp",
  subtitle the video's title) unless config `notify` is false: at most one per video every 45 s and one every 20 s overall
  (the preview, questions and failures always), never for a sample. `notifiedAt` here and `$STUDIO_HOME/notified.json` keep
  the throttle.
- Faces done automatically (`faces.json` `auto`) stays done when set ready again, unless `--force`.
- **Writers**: Claude only through `studio_state.py set` (and stage `-` for the message or progress alone); the app's presses
  through the server; `studio_prep.py` only through `studio_state.py`, and it replaces only its own or the app's status lines
  (never Claude's). Both writers (`studio_state.py`'s `Lock`, the server's `withState`) do read-modify-write under
  `<project>/state.json.lock`: created exclusively (Python `O_CREAT|O_EXCL`, Node `"wx"`) containing `<pid> <unix seconds>`.
  A lock is stale when it is more than 5 s old by the file's own time (its mtime; Python also uses the time written in it
  when that is older, and counts a lock dated more than 5 s ahead as stale) or isn't a plain file (a symlink); a stale lock
  is removed (Python moves it aside first and puts it back if a fresh one took its place, so two writers never clear the same
  lock). A held lock is retried every 25 ms for up to 2 s, then the write goes ahead without it (never hangs) and leaves the
  other writer's lock where it is. Each writer removes only the lock it created itself. The file is written through a temp
  file + rename. A script that changes a stage sets `STUDIO_STATE_NO_BEAT=1` (`studio_prep.py` does), so `claude.json` stays Claude's.
