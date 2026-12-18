## Handoffs

The server appends one JSON line per press to `<project>/handoff.jsonl` and `$STUDIO_HOME/handoff.jsonl`:
`{"seq", "project", "stage", "action", "at", ...extra}`. `seq` counts up per project; `extra` keys (identifier-like names) are
merged in but can't replace those five; U+2028, U+2029 and U+0085 are written as `\u` escapes, so a line never breaks; a line
is at most 64 KB. `wait_for.py` splits the queue on `\n` only, skips a line that isn't JSON (with a note), and claims each line
under `.cursor.lock`. Presses on a sample project are answered `{ok: true, sample: true}` and write nothing.

| stage / action | extra | Sent when | Server sets |
|---|---|---|---|
| `videos` `added` | | a video is added (drop, picker, paste, `POST /api/projects`) | new project: all `waiting`, turn claude |
| `videos` `added` | `retry: true`, `transcriber?: "local"` | "Ask Claude to try again" / "Transcribe on this computer instead" after a failed prep (prepare it again from the start) | stages unchanged; clears `fix`, turn claude |
| `videos` `gate` | `choice: chat\|long\|remove` | a choice on the long-recording screen (`POST .../gate`) | `choices.gate`; `long`: style `waiting`, turn claude; `remove`: the project goes to the Trash |
| `videos` `version` | `from: <id>` | "Make a new version" (`POST .../version`), written on the new project | see `/version` below |
| `videos` `removed` | | "Remove" on a video (`DELETE /api/projects/<id>`) while it still has presses Claude hasn't read, or while it is the video Claude is on (`claude.json`); written to `$STUDIO_HOME/handoff.jsonl` only (the project folder is gone). Never for a sample, nor after the long-recording "Remove" (its `gate` line already says so) | nothing: the project is in the Trash. Claude has nothing to do but forget that project; its unread presses no longer count as waiting, and a later video may get the same id |
| `hook` `rewrite` | `note?`, `pick?`, `pickText?` | "Write 3 more" / "Write my hooks" / "Send to Claude" under What it says | `hook` `working`; Claude adds options, then sets it `ready` |
| `hook` `tweak` | `note`, `visual`, `visualName`, `text` | "Send to Claude" under How it opens (a tweak of the selected opening, or something different) | `hook` `working`; Claude adds to `hookVisual.custom`, then sets it `ready` |
| `hook` `images` | `note?` | "Find pictures for my hook" / "Find different pictures" on the Hook stage | `hook` `working`; Claude replaces `suggest.json` `hookVisual.images`, then sets it `ready` |
| `<stage>` `next` | `skipped?: [stages]`, `build?: true` | Next on that stage | that stage `done`; every earlier stage still `ready` → `done` and listed in `skipped`; `build` (from any stage but preview / more) also sets preview `working` |
| `all` `skip` | | "Build my preview" beside Next (on every stage before the preview from Style on, until a build is on its way; hidden where Next itself builds) | every stage not done → `done` (preview `working`, more untouched); no `skipped` list. It can come before any `cut` `next`: Claude locks the cut first (`studio_cut.py --final`, `studio_media.py`, visuals) when `work/edl.json` is missing |
| `<stage>` `retry` | | "Ask Claude to try again" on a `failed` stage | that stage `working` |
| `preview` `notes` | | "Send notes to Claude" | preview `working` |
| `preview` `edits` | `count` (how many went) | "Send edits" on the Preview timeline (`POST .../next` `{stage: "preview", action: "edits"}`): every `pending` edit, on every trial version, becomes `sent` under the lock before the line is written. Refused with 409 when none are waiting or the edit is finished | preview `working` |
| `preview` `approve` | `exports: [...]` (one id: `mp4-1080` from "Export 1080p", `premiere` / `resolve` / `capcut` / `fcpx` from "Continue editing with…", or `mp4-4k`), `openNotes: N`, `applyOpenNotes: false` | "Export 1080p" or an app under "Continue editing with…" (open notes are not applied unless `applyOpenNotes`). Edits still `pending` on the timeline go first: the server sends them and writes a `preview` `edits` line (`count`, `beforeExport: true`) just before this one, so Claude applies them, then exports | preview `working` |
| `more` `make` | `kind` + its options: `carousel` `{style}`, `story` `{type}`, `trial-reels` `{brief, count, hooks}` (`brief` = what the creator typed or tapped, may be empty; `count` 1-10), `style` `{name, description}` | a button on More (also saved in `choices.more`) | more `working` |

`build: true` comes with Next on any stage when every stage after it (up to Faces) is already done: Claude builds the preview,
as for `faces` `next`. Every `/next` press clears `fix`, sets `turn` to claude and the message (the app's, at most 300
characters, else "Over to Claude…"). The server accepts stage `videos` only with action `added` on `/next`; `gate`,
`version` and `removed` lines are written by their own endpoints.
