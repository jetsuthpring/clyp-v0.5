# Mixing styles

A mix is **one main style plus parts borrowed from up to two others**. The same rules apply whether the creator picks the
mix in Clyp (`choices.mix`, shown as `MIX:` lines in the brief) or asks in the chat ("the business reel, but with
UI Screens's interfaces behind my head and Quick-Cut's B-roll").

**Caption templates are not styles to mix in.** Fit-to-Frame Captions and Wide-Line Captions (catalog `kind: "caption"`)
are picked on their own, from the "Caption templates" tab, for a captions-only edit; and on top of a video template their
captions are a caption choice: the "Fit-to-frame" / "Wide-Line" chip on The look (`look.caption` / `look.capByLayout` =
`fitted-stack` / `ear-to-ear`), made by that skill on top of whichever style is the engine. The Studio leaves them out of
"Borrow from", and a caption template as the main style has no Mix. Chat-only styles
show greyed in the gallery (their `chatLabel` badge), can't be picked, and are left out of "Borrow from" too. In the chat,
"with fitted stacked captions" means the same caption choice, not a borrowed part. An older mix that still borrows `captions`
from `fitted-stacked-captions` (the brief prints it as a `MIX:` line, e.g. on the sample project) means the same: make the
fitted stack as the caption choice, not as a borrowed part.

## Who does what

- **The main style is the engine.** Its skill makes the cut, plans the blocks, owns the layout rotation, renders and mixes
  the sound. Follow it for everything not borrowed.
- **Each borrowed part replaces the main style's own version of that part.** Read the lending skill's SKILL.md for that part,
  plus its engine and assets for the components, and build that part into the main style's composition. Use the creator's
  brand (fonts, accent) and the Studio choices (positions, filter), not the lending style's personal defaults.

| Part | What gets borrowed | How to bring it in |
|---|---|---|
| `captions` | the lender's caption system (one-word, serif emphasis, chest captions, cinematic type...) | its caption timing and styling from `work/cut_words.json`, placed at the Studio's caption positions, on top of the main style's layers |
| `hook` | the lender's text hook treatment | its hook component with the creator's hook text |
| `graphics` | the lender's animation components (glass cards, interfaces behind the head, tier table, image clusters...) | its components dropped into the main style's graphic slots; keep the main style's timing rules (land on cuts, hold ≥0.5 s). Bring the lender's base font and text colour with them (they usually sit on its page root), or labels fall back to a serif in dark text. Behind-the-head graphics go inside the main style's zoom wrapper, between the camera and the cut-out, so a punch-in moves all three together |
| `backgrounds` | what sits behind the cut-out presenter (evidence wall, backdrop images, 2x2 grid, moody footage) | needs the presenter cut out (the lender's matte step); only in the main style's full-screen moments |
| `broll` | the lender's B-roll approach (own library on the cuts, stock cut to the words) | its B-roll picking rules feed `visuals.json`; the main style places them |
| `layout` | the lender's layout (split face-top, panel, full frame with punch-ins; side-by-side clones from Clone only in the chat, with two recordings, when it is installed) | the main style's blocks are re-planned in the lender's layout; graphics go where that layout has room |
| `sound` | the lender's music bed and sound-effect rules | its mix settings, under the Studio's sound choices (sfx mode, music on/off) |

## Clashes

The Studio warns about these (`catalog.json` → `mixConflicts`); in the chat, say so before building:
- one part can only come from one style;
- UI Screens is full frame the whole way: borrowing a layout that still has full-screen moments (UI Talking Head's rotation) works, with the interfaces behind the head in those moments and in the top half of splits; a layout with no full-frame face (Split Reel) or a panel layout doesn't. Backdrop or grid **backgrounds** would hide its interfaces;
- Clone (chat only, when installed) needs the whole frame;
- the evidence wall, the backdrop images and the image grid all replace what's behind the presenter: pick one.
If a mix can't work for this video (no cut-out possible, no room for the graphics), say why in `suggest.json` → `mixNote`, or in the chat.

## Recommending a mix

When a video clearly suits one, put it in `suggest.json`:
```json
"recommendedMix": {"mix": [{"style": "depth-ui-reel", "parts": ["graphics"]}, {"style": "personal-short-form-reels", "parts": ["broll"]}],
                   "why": "You talk through apps the whole time, so their interfaces behind you will land, and your own B-roll fills the rest."}
```
Only installed styles that lend that part (catalog `lends`), never a chat-only style or Fit-to-Frame Captions (a fitted
stack is a caption choice the creator makes on The look). The Studio shows it on the Style stage with a "Use it" button.
Never apply it without the creator choosing it.

## Saving

A mix can be saved as the creator's own style (`save_style.py` keeps `mix`); its SKILL.md lists the borrowed parts and the
skills they come from.
