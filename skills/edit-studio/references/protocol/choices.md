## choices.json (the app writes; Claude reads through the brief)

```json
{"style": "business-short-form-reels", "trialReels": true, "hooks": ["h1", "h3"], "hookPick": "a2", "hookVisualNote": "my logo first",
 "mix": [{"style": "depth-ui-reel", "parts": ["graphics"]}, {"style": "personal-short-form-reels", "parts": ["broll"]}],
 "cut": {"speed": "fast", "fillers": true, "restore": [[s, e]], "remove": [[s, e]]},
 "look": {"caption": "one-word", "capByLayout": {"split": "plain"}, "hook": "block-accent", "hookText": "...", "filter": "warm",
          "hookBracket": "1 year, zero cracks",
          "hookOpts": {"size": 1.1, "fit": 0.92, "tint": "dark", "shape": "pill", "blur": 24, "box": "custom", "boxColor": "#1d3557", "textColor": "#ffffff"},
          "pos": {"hook": {"x": .5, "y": .14}, "full": {"x": .5, "y": .7}, "split": {...}, "anim": {...}},
          "autoPos": {"hook": {...}, "full": {...}}, "safe": ["instagram", "tiktok"], "note": "free text (LOOK NOTE)",
          "capType": {...}, "zoom": {...},
          "layoutsOn": {"full": true, "split": false, "anim": true}, "layoutsFor": "<style id>",
          "text": {"anim": "type", "bg": "black", "pos": "lower-left", "color": "#ffffff"},
          "images": {"place": "beside", "bg": "none", "enter": "cut", "stack": "pile"},
          "long": {"agenda": "on", "stay": "auto", "chapters": "black", "subscribe": "three", "ending": "offer"},
          "tpl": {"cardCorners": "round"}, "tplFor": "<template id>", "pace": {"graphics": "more"}, "hookTiming": {"in": 0.3, "hold": 2.5, "out": 0.2}},
 "sound": {"music": true, "track": "auto" | "/path/song.mp3", "trackStart": 12.4, "sfx": "off" | "key" | "captions" | "all", "mix": {"voice": 2, "music": -3, "sfx": 1, "duck": 9}, "voiceRaw": true},
 "visuals": {"s1": 2}, "visualNotes": {"s3": "free text"}, "placement": {"s2": "above"}, "faces": {"p1": "none", "p2": "blur" | "pixelate" | "emoji:😎"},
 "brandKit": "<kit id>", "framing": {"person": "p2"}, "moveDown": 480, "rulesOff": ["r3f02ef1a"],
 "slotMedia": {"s2": {"src": "uploads/8fd2c1-shot.png", "kind": "image", "start": 0, "crop": {"x": .1, "y": 0, "w": .8, "h": 1}, "name": "shot.png", "thumb": null, "duration": null, "width": 1280, "height": 720, "off": false}},
 "graphicText": {"s1": {"0": {"title": "New words"}}}, "slotsAdded": [{"id": "u1", "t0": 5.1, "t1": 7.1, "kind": "broll", "note": "...", "src": "uploads/...", "name": "...", "media": "video"}], "slotsRemoved": ["s4"],
 "export": ["mp4-1080", "premiere"], "more": {"carousel": {"style": "interface-carousel"}},
 "gate": "chat" | "long" | "remove", "moreDraft": {...}, "fromBatch": "<id>", "updated": "<iso>"}
```
Positions are the element's centre as a fraction of the frame (9:16: `x * 1080`, `y * 1920`; a 16:9 long-form style: `x *
1920`, `y * 1080`). Deleting a `pos` key ("Back to Claude's spot") brings back `autoPos` / the default. Missing keys = the
default: the style's caption and hook (the app writes `look.caption` / `look.hook` only once the creator picks one, or accepts
Claude's style), no filter, an empty `hookText` = Claude's hook from `suggest.json`, music on only when there is a music
folder, sound effects `key` with a sound-effects folder and `off` without. `hookOpts.fit` is only there when The look measured
this video's own hook text. `look.safe` = the apps ticked under "Check for" (only those in config `safe_zones` are offered;
absent = none). `gate` = the creator's choice on the long-recording screen (a string, or `{choice}`). `moreDraft` = picks on
More not sent yet (ignore it). Clone only: `look.clone` = `{left?: {title?, bracket?}, right?: {...}, accent?: "left"|"right"}`,
only what the creator typed or picked on The look (anything unset = `suggest.json` `clone`), and `cut.pairsNote` = their note
under "The pairs" on Rough cut (the brief prints both as CLONE VERSUS lines). `fromBatch` = these choices were copied from that video by "Use for every video in this batch"
(style, mix, trial reels, look, sound, export, cut speed and fillers; each video keeps its own hook text, look note,
`autoPos`, `hookOpts.fit` and put-backs). `updated` = the last save.
