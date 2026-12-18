## suggest.json

```json
{"recommended": [{"style": "ranking-format", "why": "You grade each platform S to F."}, {"style": "...", "why": "..."}],
 "detected": "a tier list of six platforms",
 "hookText": "Line one\nline two",
 "hooks": [{"id": "h1", "text": "...", "t0": 5.2, "t1": 7.4, "rank": 1, "note": "strongest"}],
 "hookOptions": [{"id": "a1", "text": "Line one\nline two", "angle": "Hot take", "why": "...", "rank": 1,
                  "open": {"t0": 41.2, "t1": 43.8, "text": "..."}}],
 "hookVisual": {"pick": "images-ease", "order": ["images-ease", "behind-head"], "t": 0.8, "images": [{"src": "visuals/hook/a.jpg", "label": "..."}]},
 "trialSuggested": true,
 "trialIdeas": [{"text": "Reorder the list, create 5 trial versions", "count": 5}],
 "recommendedMix": {"mix": [{"style": "depth-ui-reel", "parts": ["graphics"]}], "why": "..."}, "mixNote": "optional: why a mix won't work"}
```
`hooks` = what they recorded. `hookOptions` = the 3-5 options on the Hook stage (`references/hooks.md`): the first one's `text` is
`hookText`; `open` only when an option changes the first words. `ids` never change. Picking one saves `choices.hookPick` and, unless
it is `hookText`, `look.hookText`. `hookVisual` = how the hook opens (`references/hooks.md`, The visual hook): `pick` is one of the
catalog's `hookVisuals` (Claude's default; missing = the style's own opening), `images` the pictures the app shows in the openings
(an option in `hookOptions` may carry its own `images`; with none, the app borrows real pictures from `visuals.json`), `order` the openings
to show first, `t` the moment of the cut the cards show, `custom` the openings Claude made because they asked (`references/hooks.md`, ids `my-…`, marked "Your request" with `asked`; `hookOptions` entries can carry `asked` too). The creator's pick saves `look.hookVisual` (an id, or `"style"` for the style's
own opening; unset = Claude's), which a saved style keeps; `hookVisualNote` and `hookWordsNote` (top level in choices) are what they typed and haven't sent; sending clears them. The brief prints both as `HOOK VISUAL` lines.
`reframe` (`{"dy": 0.2}`) = the camera sits this fraction of the frame lower than the recording (a style that needs headroom the recording lacks): `manifest.json` `cam_full` then points at the moved camera, and the app shifts the face track and The look's video to match.
Clone adds `"clone": {left: {title, bracket}, right: {title, bracket}, accent: "left"|"right", cx: [x, x], titleY, capY}`:
Claude's titles (two lines split by `\n`) and bracket lines, the better side, and where The look's preview draws them (fractions
of the 9:16 frame). Recommend only installed styles that aren't chat-only. Caption templates (`kind: "caption"`: Fit-to-Frame Captions, Ear to
Ear Captions) are recommended only when the creator asked for captions only, and are never a lender in `recommendedMix`.
