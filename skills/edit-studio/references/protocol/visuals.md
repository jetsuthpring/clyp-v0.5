## visuals.json

```json
{"slots": [
  {"id": "s1", "t0": 3.2, "t1": 6.0, "kind": "b-roll" | "image" | "graphic", "layout": "full" | "split" | "anim",
   "label": "laptop at night", "line": "the words under it", "pick": 0,
   "options": [{"src": "/abs/or/relative.mp4", "thumb": "optional.jpg", "html": "visuals/s1_0.html", "motion": true, "overlay": true, "onVideo": false, "label": "Your B-roll: desk at night", "source": "library", "in": 2.5, "wide": true, "place": {}}],
   "place": {"x": 0.5, "y": 0.2, "w": 0.82, "h": 0.28, "cam": "full", "in": "rise", "at": 0.1, "dur": 0.5, "behind": false, "radius": 0.03, "fit": "cover", "fy": 0.4},
   "placement": "cover", "placements": ["cover", "above", "below"], "layer": true}
 ], "note": "optional message when there are no slots"}
```
**Every option is shown on the video.** The Visuals stage puts each tile on a real frame of its moment (`GET /frame`), and a player
beside the list plays that moment of the cut with the option coming on and going off at `t0` / `t1`. So say where it goes:
- `place` (on the slot, or on an option to override it): `x`, `y` = its centre, `w`, `h` = its size, fractions of the frame; `cam` = what's
  under it: `full`, `split` (the creator in the bottom half), `panel` (the creator in the Panel and Glass bottom panel) or `none` (it fills the frame); `in` = `none|fade|rise|drop|left|right|pop`
  with `at` and `dur` seconds, the way it really arrives; `behind: true` = behind the creator (the app cuts them out of the frame);
  `radius` (fraction of the frame's width, 0 = square), `shadow: false` (no drop shadow), `fit` = `cover|contain`, `fy` = where to crop, 0 top to 1 bottom. Write it for
  every slot, from what the style really does.
- Without `place` the layout decides: `split` = the top half; `placement` `above` / `below` = beside the head; anything else fills the frame.
- `overlay: true` on an `html` option: the page has a **transparent** background, so it plays over the real video. Build animation
  pages this way, with `thumb` a transparent PNG of the finished still: `visual_thumb.py <page.html> <out.png> [--wide]` makes it and refuses a page that paints over everything.
- `onVideo: true`, or a `kind: "graphic"` / `html` option with no `place` and no `overlay`: its `thumb` is already a mock-up on a real frame (older
  plans), so the tile shows it as it is and the player shows it across the slot.

**Animations that play**: an option with `html` (its page, 1080x1920, or 1920x1080 with `wide`) and `"motion": true` shows ▶ and
plays in the player, live in the browser, looping for the slot's length (`GET /play/<id>?f=<html>&s=<seconds>` serves the page with
`app/public/motion.js`; `file://` pictures and fonts in it just work). No render, so it costs a few words per element and no wait.
Mark what moves: `data-in="rise|drop|left|right|pop|fade|wipe"`, `data-at="0.4"` (seconds), `data-dur="0.7"`, or
`data-count="1200"` on a number that ticks up. Anything else (a line drawing, a pulse) is a CSS animation on the page: those loop
with it. `src` / `thumb` stays the finished still, shown until the hover. Without `motion` the option is a still as before.

Optional per slot: `placements` = where this picture may go; the Visuals stage then shows a switch (Covering / Above / Below)
under the slot's time, starting on `placement` (Claude's choice), and saves a change to `choices.placement[slot]` (unset =
Claude's choice; the brief prints a `PLACEMENT` line). `cover` = over most of the frame, face included; `above` = on top, the
creator slides down; `below` = under the chin. `layer: true` = the style draws this picture on its own graphics layer, so an
editable export never also puts it on the B-roll track (`export_timeline.py`). Used by `tiktok-style-edit`.
Times are on the **cut** clock. Every slot needs at least three options (Claude's pick + two alternatives). Paths outside the
project must appear in this file for the app to show them. A slot's `layout` drives the Preview timeline's blocks and the
editable exports (split stretches put the camera in the bottom half); `kind: "graphic"` (or an option with `html`) is a
mock-up of what the style builds and never goes on an export's B-roll track. **No swappable visuals**: write `"slots": []`
with a `note` and set visuals **done** (not ready); the app's Next passes over it, and when the creator has already reached Visuals its Next becomes "Build my preview" (the build is only ever started by a press, so never start one because visuals are done). A new version (`/version`) copies this file
with relative option paths pointed back at the original project.

**The words in a graphic: `fields`.** An option with text on screen lists it, so the creator can change it with no note: `"fields": [{"id": "title", "label": "Heading", "text": "The 3 platforms", "max": 40, "lines": 1}]`. `id` = unique in the option, `label` = what the form calls it, `text` = what the graphic says now, `max` = longest it can be (optional), `lines` over 1 = a text box. The form shows under the option when it is picked (not when their own file is in the slot), on Visuals and on the Preview's Edit tab. Only what changed is saved: `choices.graphicText[slot][<option index>] = {id: words}` before a preview, a `graphic-text` edit after. No `fields` = no form.
