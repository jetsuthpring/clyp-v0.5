## Catalog flags (`GET /api/catalog`)

`editLayouts`: the layouts the Edit tab's Layout row offers on a template the catalog gives one layout (`layouts: ["full"]`) but which can still cover a stretch (a card run or animation is `anim`); with neither, a one-layout template says so and offers no switch. `noMedia: true`: the template's graphics are the creator's own words, so there is no picture or clip to swap: the Edit tab says that and offers no file. `soundDefaults.sfx: "off"` also takes the Sound effects slider off the Edit tab until a sound has been placed by hand. `stillsOnly: true` = its pictures are stills, so a clip dropped on a slot shows as one frame, from where it starts (the app says so). `cantEdit`: `{kind or part: why}`, what a template can't honour, said in the app instead of failing late: `caption-emphasis`, `caption-lines`, `mix-duck`, `mix-voice`, `slot-media`, `slot-remove`, `remove-<event type>` (e.g. `remove-image`: no Delete on that kind of element). `settings`: the "This template" options `[{id, label, type: seg|slider|toggle|color, options: [{id, name}]?, min?, max?, step?, default, hint?, setup?, to}]`, where `default` is what the engine does with nothing set and `to` is the plan key, variable or flag the brief names. `pace`: which of `graphics`, `zooms`, `cuts`, `broll` the template really has, `paceNote`: what less and more mean in its own numbers (a saved style's own `settings` field is its studio-style.json, so the app and the brief read these from the base template). `voice`: `"level"` or `"raw"` (caption templates: the creator's footage stays untouched, `studio_finish.py` skips the level). `headroom`: the head top the style needs at or below, a fraction of the 9:16 frame (compare `media.json` `headTop`); `headroomAuto: true` = the template handles it itself (a zoom or another layout), so nothing need be offered. `addMusic: true` = no music step of its own: `add_music.py` (the brief's `SOUND` line says so). A saved style's `video` = its own `preview.mp4` (`/userstyles/<id>/preview.mp4`), else the base template's.

`catalog/catalog.json` plus, per style: `installed` (its skill, or an alias from `aliases.json`, has a SKILL.md), `skill` (the
folder used: an alias wins over the pack folder when both are installed), `aliases`, `thumb`, `soundDefaults` (optional `{music, sfx}`: what The look and the brief start from, for a style with no music or sound-effect step), `video` (its moving sample, played on the gallery card on hover: `$STUDIO_HOME/style-samples/<id>.mp4` as `/mystyles/<id>.mp4` when there is one, else `app/public/styles/<id>.mp4`; a saved style has its base template's), and `needsSetup` (an installed pack style whose skill folder has `setup/apply_profile.py` and
no `.configured`: the app badges it "First time: a few questions in the chat"; false for an alias, i.e. this computer's own
skill, and for saved styles). Catalog fields the app reads: `kind` (`reel` | `long` | `clips` | `caption`), `aspect`
(`"16:9"`: The look draws a 16:9 frame, positions map to 1920 x 1080, no text hook or Instagram overlay, no Trial reels),
`aspect: "9:16"` (Clone, Fit-to-Frame Captions: greyed "Vertical videos" for a horizontal or square video),
`inputs` (2 = needs two recordings), `extra` (shown only when installed), `chatOnly` (text: can't be picked in the Studio,
the reason and the way to do it from the chat) and `chatLabel` (its badge, else "Chat only"), `startInChat` (Day Diary: greyed with
the `chatLabel` badge like a chat-only style, unless the project's style already is that one, i.e. a vlog made from the chat),
`clone` (Clone: Rough cut shows "The pairs" from `clone.json`, The look shows two titles and the caption boxes instead of
a hook, no zooms, layout switches or Mix), `exports` (the export ids the style can make; the app offers only those; catalog `exports[].kind` is `mp4` or `editor`, and the editors are the "Continue editing with…" list), `voiceNote` (Audio Note: SKILL.md §1e) and
`noExport` (why, shown in the Export list), `lends` (the parts a mix can
borrow), `matte` (needs the cut-out), `caption` / `hook` (its defaults). Styles with `kind: "caption"` (Fit-to-Frameed
Captions, Wide-Line Captions) are the "Caption templates" tab on Style. The other two tabs are "Short-form templates" (`kind:
"reel"`, and saved styles made from one) and "Long-form templates" (`kind: "long"`, or `aspect: "16:9"`, and saved styles made
from one). `kind: "clips"` styles are not in the gallery: a line under the short- and long-form tabs says clipping a long video
happens in the chat. Caption templates are captions only on the creator's footage, so The look shows only the captions (no hook, filter, sound or zooms) and the
Mix link and Trial reels are hidden. A caption template with `aspect: "16:9"` is greyed for a vertical or square video
(`media.json` `aspect`). They are left out of "Borrow from" (their captions are chips on The look: "Fit-to-frame", and "Ear to
Ear" on 16:9 frames only, catalog `captionStyles[].wide`). Chat-only
styles show greyed in the gallery with their `chatLabel` badge, can't be picked (a click shows the `chatOnly` text) and are
left out of "Borrow from". Saved styles come first (`kind: "mine"`).
Top level: `version`, `storyInstalled` (instagram-story-sequences is installed; the Story card hides when false),
`carouselStyles[].installed` (greyed "Not installed" when false), `carouselStyles[].thumb` (a sample slide: `$STUDIO_HOME/style-samples/<id>.jpg` as `/mystyles/<id>.jpg` when there is one, else the pack's `/styles/<id>.jpg`), `storyTypes[]` `{id, name, blurb}`, `speeds` (with the
names above), `captionStyles`, `hookStyles`, `filters`, `sfxModes`, `layoutNames`, `defaultPositions`, `exports`,
`mixParts`, `mixConflicts`, `captionAnims`, `emphasisAnims`, `zoomIntros`, and `safeZones` `{instagram|tiktok|shorts:
{name, areas: [{label, l, t, r, b}]}}` (fractions of the 9:16 frame: the apps' buttons and caption areas, drawn on The look and
kept clear by Claude when `look.safe` lists them).
