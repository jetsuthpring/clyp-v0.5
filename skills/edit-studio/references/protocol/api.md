## The app's API (http://localhost:4191)

Only this computer's own page may call it: the Host must be localhost / 127.0.0.1 / [::1] / *.localhost; a non-GET request from
a browser needs Origin `http://localhost:<port>` (or 127.0.0.1); other sites get 403. JSON bodies up to 8 MB (413 above), bad
JSON 400, an unknown project 404. Errors come back as `{error}`; one bad request never stops the app (`studio.log`).

| Endpoint | What |
|---|---|
| `GET /api/status` | `{app: "edit-studio", version, catalog, port, claude}`: `version` is `VERSION` in `server.js`, `catalog` the catalog's `version`; `start_studio.sh` uses it to spot an older Studio or another app on the port |
| `GET /api/catalog` | the catalog with what's installed (below) |
| `GET`, `PUT /api/config` | the settings (above) |
| `GET`, `POST /api/brand-kits` | `{kits, profile, refill}`; `{name, from?}` makes a kit (a copy of default, or of `from`) |
| `GET`, `PUT`, `DELETE /api/brand-kits/<id>` | a kit with `paths`, `fontView`, `usedBy`, `refill`; `PUT` takes any kit fields (`fonts: {main: {family}}` by name from `/api/fonts`, null = the fallback); default re-fills the skills. Refused with 400 and a plain message: a bad colour, emptying a name every template prints, deleting default |
| `POST`, `DELETE /api/brand-kits/<id>/asset?slot=logo_light\|logo_dark\|avatar` | a picture (raw body, up to 40 MB; PNG, JPG, WebP, SVG for a logo), or remove it |
| `GET /api/brand-kits/<id>/page`, `/file/<slot>` | the live page (`font_main\|font_accent\|font_caption` are slots here too) |
| `POST /api/brand-kits/refill` | run `apply_all.py` again (Try again) |
| `GET /api/templates/updates?pack=`, `POST` `{ids, pack?}` | `{available}` + `scripts/update_templates.py --json` as it prints it; the `POST` runs `--apply <id> ... --json`. `pack` = a folder or zip the creator pasted (`--pack`) |
| `GET /api/projects` | every project: `{id, title, batch, created, sample, versionOf, stages, turn, message, fix, progress (only while its stage is working), finished (preview done), gate, queue, thumb, duration, openNotes, jobs}`, newest first |
| `POST /api/projects` | `{paths, title?, batch?}` → `{ids, batch}`; every path is checked first (exists, a file, a video extension) and one bad path adds nothing: 400 `{error, errors: [{path, error}]}` |
| `GET /api/projects/<id>` | `{id, project, media, state, choices, suggest, cut, visuals, faces, preview, previewStat, notes, exports, more, jobs, queue, gate, sample}`. `previewStat` = the size and modified time of the preview video (and of each version's): the page reloads its player when `preview` or `previewStat` changes, so a re-render written over the same file is picked up even when `preview.json` stays the same (still write `changes`). `notes` is read again for up to 200 ms when the file is mid-write |
| `PATCH`, `DELETE /api/projects/<id>` | rename, remove (above) |
| `PUT /api/projects/<id>/choices` | merges the body into `choices.json` (+ `updated`); a top-level key sent as `null` is removed (e.g. `screen` after "Change") |
| `PUT /api/projects/<id>/notes` | the notes merge (above) |
| `POST /api/projects/<id>/next` | `{stage, action?, message?, extra?}` → `{ok, handoff}` (Handoffs above) |
| `GET`, `PUT /api/projects/<id>/edits` | direct edits (above): `{items, locked}`; `PUT {items, deleted}` → `{ok, items}` |
| `POST /api/projects/<id>/upload?name=` | a clip or picture for a slot (raw body) saved in `uploads/` → `{src, name, kind: video\|image, width, height, duration?, thumb?}`. Another file type 400, a full disk 507, a finished edit 409 |
| `GET /api/projects/<id>/rules` | `{rules, off, offer}`: this style's rules, the ones off for this video, and the one offer waiting (`{key, text, style, styleName, other}`, null on the sample or a finished edit) |
| `GET`, `POST /api/rules`, `DELETE /api/rules/<id>` | every rule (with `styleName`); `{project, key, answer: yes\|no}` answers an offer (either answer means it isn't offered again); remove one |
| `POST /api/projects/<id>/gate` | `{choice: chat\|long\|remove}` → `{ok, choice, handoff}` (`remove`: `{ok, choice, removed: true, trash}`) |
| `POST /api/projects/<id>/version` | a new version (above) |
| `POST /api/projects/<id>/apply-to-batch` | copies this video's choices to the rest of its batch, never to a finished one (preview `done`) → `{ok, applied, skipped}`; each video keeps its own hook text, bracket line, Clone titles, look note and face-clear positions |
| `GET /api/projects/<id>/brief` | `studio_state.py brief` as text |
| `POST /api/sample` | adds the sample (below) → `{id}`; 404 when this copy has no sample |
| `POST /api/reveal` | `{id, path}` (path relative to the project, or "" for the folder): `open -R` in Finder, only for a file in the project, its `source`, the folder itself, or one listed (or inside a folder listed) in `exports.json` `files[].path` / `more.json` `items[].files`; else 403, missing 404 |
| `POST /api/upload?name=&batch=` | a dragged-in video (raw body) copied to the uploads folder → `{id}`; a non-video name 400, a full disk 507 |
| `POST /api/locate` | `{files: [{name, size, mtime}]}` → `{found: [path\|null]}`: finds a dropped video on this Mac so it's used in place |
| `POST /api/choose`, `POST /api/music/folder` | the Mac's file picker: adds the picked videos in place → `{ids, batch}`, or with `{add: false}` (what the app sends) adds nothing and answers `{paths}` (`{paths: [], cancelled: true}` when nothing was picked), so the app can ask "here or in the chat" for two or more and add them with `POST /api/projects`; non-video files picked are skipped / the folder picker (sets `music_dir` → `{dir}`); one at a time: 409 while one is open |
| `GET /api/music`, `GET /api/music/wave?p=` | songs in the music folder; a song's waveform |
| `PUT /api/my-look` | the saved look (`my-look.json`) |
| `GET /api/fonts`, `/fontfile`, `/brandfont/main\|accent` | fonts (above) |
| `GET /media/<id>/<file>`, `/media/<id>/abs?p=` | a project file, or a file a project JSON names (in the music folder: songs only) |
| `GET /frame/<id>?t=<cut seconds>&layer=full\|split\|source&fg=1` | one frame of the cut (`faces.py frame`), kept in `work/frames` for this cut, three made at a time; `fg=1` = the creator cut out, as a PNG |
| `GET /footage/<id>/cam_full\|cam_fg\|cam_fg_hook\|cut_master` | the locked cut's footage from the manifest, 404 until `studio_media.py` has made it (the player falls back to a frame) |
| `/rv/...`, `/v2/...` | the Preview stage (above) |
| `GET /styles` | the editing-styles page |

The app's own pages: `#/` home, `#/settings`, `#/p/<id>` a video (it opens on its current stage: the one waiting on the
creator, else the one Claude is on; the sample on Style) and `#/p/<id>/<stage>` one stage of it (`style`, `cut`, `look`,
`visuals`, `faces`, `preview`, `more`; an unknown stage = the video's own). What's on screen always follows the address. The
server also answers `/p/<id>` and `/p/<id>/<stage>` with the app, which turns them into `/#/p/<id>[/<stage>]` (a `#...`
already in the address wins).
