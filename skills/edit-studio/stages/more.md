# Clyp: More from this video, and saving a style

Read after `SKILL.md`, only for the presses it names. Fields: `references/protocol/` saved-styles.md.

| Handoff | What to do |
|---|---|
| `more` `make` | Make what was asked (§5), add it to `more.json` with its files, `set more ready`. `kind: "trial-reels"` carries `brief` (what the creator typed or tapped, may be empty) and `count` (how many versions). `kind: "style"` = save this edit as their own style (§6). |

- **Trial reels** (`trialReels`, `hooks`; from More: `brief`, `count`): **the creator's brief comes first**: make `count`
  versions the way it says ("Reorder the list, create 5 trial versions" = the same items in five different orders, each still
  making sense, hook and CTA kept in place; "cut the part about pricing" = that stretch out of every version; a different hook
  on each...). If a brief can't work (a list whose order matters, fewer hooks than versions), make the closest that does and say
  why in `more.json` `note`. With no brief: one body, one version per kept hook. Build the body once; per version swap the
  opening (that hook's take, cut on its own) and vary one or two graphics (colour, which interface, the order of B-roll) so
  Instagram treats them as different reels. **Use `make_trial.py`, never write this by hand.** `$PY $S/make_trial.py <id> --words` lists the kept words, numbered; write `trial.json` `{"versions": [{"id": "b", "label": "B: cold open", "keep": [[64, 72], [0, 63], [73, 95]], "filter": "warm"}]}` (word ranges in play order, so a list can be reordered and a stretch dropped), then `$PY $S/make_trial.py <id> --plan trial.json [--final <approved final> --out-dir <folder>]`. Each version is cut from the finished render on the word gaps, with its own `review/preview_<id>.mp4`, `original_<id>.mp4`, `words_<id>.json`, `events_<id>.json`, timeline, QA and its entry in `preview.json` `versions`. **Read `review/joins_<id>.jpg`**: the frames either side of each join show a graphic chopped by a join. A version that needs a new hook, a changed graphic or anything the render can't give: `"rebuild": true` and `--build <the HyperFrames project>` make `<project>/trial/<id>/` (the build with its camera re-cut, `voice.wav`, `trial_clock.py`: `mp(t)`, `remap(W)`, `DUR`, `CUTS`); change `build.py` through those, render with the style's own preview, then `make_trial.py <id> --plan trial.json --id <vid> --video <render>`. Then add the versions to `more.json`.

## 5. More from this video

- **Carousel** (`kind: carousel`, `style`): the carousel skill of that name (video-caption-carousel, interface-carousel, photo-carousel,
  diagram-carousel, tweet-carousel) from this video's words and stills. Tweet cards are text only: no pictures or graphics on
  the slides. The app shows each look with a sample slide (catalog `carouselStyles[].thumb`). The pack ships all four (in the carousels, stories and extras zip);
  the app only offers installed ones (the rest are greyed "Not installed"); if one still isn't installed, say so in
  `more.json`. **Each carousel has its own folder**, `<project>/more/<style>/` (a second one in the same style: `<style>-2`), so
  making another look never stops on, or overwrites, the first.
- **Story** (`kind: story`, `type`: lore / case-study / shame / launch): instagram-story-sequences with that type, frames from
  this video, saved to `<project>/more/story/`, text never on the face. It comes in the carousels, stories and extras zip: the app shows the Story card only
  when it is installed (catalog `storyInstalled`). Never offer a story sequence when it isn't.
- **Trial reels** (`kind: trial-reels`, `brief`, `count`): §3, as extra versions of the approved edit, made the way the brief says.

## 6. Save as their own style

The creator pressed **Save as your own style** (`kind: "style"`, `name`, `description`). Turn this edit into a style they can
reuse: a real skill that appears first in the Studio's gallery ("Your styles") and answers "edit this in my <name> style".

1. `$PY $S/save_style.py <proj> --name "<name>" --description "<description>" [--build <hyperframes project>]`. It writes
   `~/.claude/skills/my-style-<slug>/`: `studio-style.json` (base style, look, sound, cut speed, fillers, exports), `SKILL.md`,
   `thumb.jpg` (from their render), `build/` (from `--build` or `preview.json` `build`) and `rules.md` with an **Evidence**
   list: every review note and your reply, words they put back or took out, B-roll swaps, a rewritten hook, moved positions.
   The hook text, face-based placement (`autoPos`), `hookOpts.fit` and the look note never go into a style (the look note
   goes into the evidence for you to judge).
   **Name already taken**: it stops with exit code 3 and `ALREADY SAVED: "<name>" is their saved style <slug>`. Then
   `set more chat --message "..."`, ask the creator in the chat: update that style (`save_style.py <proj> --update <slug>`) or
   keep both (`--new` saves it as "<name> 2"). Never two styles with one name.
2. **Write the `## Rules` section of `rules.md` from the evidence.** This is what makes it theirs. Turn each one-off fix into
   a general rule ("Take out" of a tangent → "cut side stories that don't serve the point"; "make the hook bigger" → "hook
   ~15% larger than the style's default"; swaps to their own B-roll → "prefer the creator's own B-roll over stock"). Keep
   the base style's rules unless the evidence contradicts them. Short, specific, one line each. Leave the Evidence list.
3. Add it to `more.json`: `{kind: "style", label: "<name>", status: "done", note: "Saved as my-style-<slug>"}`, `set more ready`.
   Tell them it's ready: first in the gallery, and in chat straight away ("edit this in my <name> style"; a new chat at the latest).

A saved style runs on the base style skill with its settings and rules on top. When a style is chosen in the gallery, the app
fills every stage from `studio-style.json` (the hook text and face-based placement stay per video), and the brief says
"THEIR SAVED STYLE": follow that skill's `SKILL.md`. To refresh a style from a newer edit:
`save_style.py <proj> --update my-style-<slug>`, then fold the new evidence into the rules. Saving from a video that already
used a saved style keeps that style's base and says so in the evidence; saving it under a new name starts from that style
(its rules, evidence and build come along).
