## config.json

The app's settings (the Settings page, `#/settings`); the creator profile (`~/.claude/creator-profile/profile.json`) is the
fallback for `transcriber`, `language`, `music_dir` and `sfx_dir`. `PUT /api/config` takes exactly these (null or "" unsets one, a bad value is refused with 400, any other key is ignored and
listed in the reply's `ignored`):

| Key | Values | Default |
|---|---|---|
| `transcriber` | `elevenlabs` \| `local` (on this computer) | `elevenlabs` (no key: on-device for that video, with a note) |
| `language` | an ISO 639-1 code (`en`, `es`...) or `auto` (detect). Every `stt.py` in the pack reads it, so chat edits use it too; when set it wins over the profile, and creator setup's `--set language=` changes it too | profile `language`, else `en` |
| `music_dir`, `sfx_dir` | folders | profile's; none = music and sound effects default off |
| `uploads_dir` | where dragged-in videos are copied (e.g. an external drive; refused, never redirected to the internal disk, when that drive is unplugged) | `$STUDIO_HOME/uploads` |
| `media_dir` | where `studio_media.py` writes each project's heavy footage | `<project>/media` |
| `notify` | `true` \| `false` (Mac notifications) | `true` |
| `safe_zones` | any of `instagram`, `tiktok`, `shorts`: which safe-zone overlays The look offers | `["instagram"]` |

Read-only, never written by the app: `search_dirs` (extra folders to look in when a dropped video is matched to its original
instead of being copied), and, from an older config only, `accent`, `font_main_bold`, `font_accent` (dropped the first time the
default brand kit is edited in Settings, so the kit is the answer from then on). Fonts and the accent
belong to the creator profile (profile.json), edited by creator setup and by Settings > Your brand kit; `GET /api/config` adds `brand {accent, font_main, font_accent (resolved files or
null), font_main_url / font_accent_url ("/brandfont/main" | "/brandfont/accent" | null), font_main_local / font_accent_local
(names for CSS local()), font_main_name, font_accent_name}`, plus `uploads`, `uploadsError`, `missing`, `elevenlabsKey`
(whether one is found, never the key), `home`, `defaultLook`, `claude`. `missing` lists the folder settings that point at nothing: any
of `music_dir`, `sfx_dir`, `media_dir` set to a path that isn't a folder (a typo, a drive that isn't plugged in), and
`uploads_dir` when its drive is missing (the uploads folder itself is made on first use); Settings shows a warning under each
and nothing is changed. The `PUT` reply is the same payload plus `ignored`. Setup font specs may be `{"file": "<name>"}` (in
`~/.claude/creator-profile/assets/fonts/`), `{"local": ["Family Style", "PostScript-Name"]}` or a plain path; a spec that
can't be resolved is null, never an error.
