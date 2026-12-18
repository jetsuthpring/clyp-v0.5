# Writing the Hook stage's options

The first second decides whether the reel gets watched. The Hook stage gives the creator 3-5 real choices for it. Write them
while you read the transcript in prep (§1): you have the whole video in your head then, so it costs almost nothing extra.

## What a hook is here

A hook has layers: what they **say**, what the **text** says and what's **on screen**, and the order they all arrive in. The
Studio can change all of them without a re-shoot:
- **The text hook**: always free to rewrite, and every option has one.
- **The opening line**: only something they really said. An option may open on another line from the recording (a stronger
  line from later on, or another take of the hook). Never write a spoken line they didn't record.
- **The visual hook**: what's on screen in the first seconds, how it moves and what comes on first ("The visual hook", below).

## The options

- **3 to 5**, in `suggest.json` `hookOptions`, ranked. Fewer than 3 only when the video really has so little to work with.
- The first is your recommendation and its `text` is exactly `hookText`.
- **Different angles, not rewordings.** If two would stop the same person for the same reason, drop one. Pick the angles that
  suit this video:

| Angle | Works when | Shape |
|---|---|---|
| Result | they have a real number or win | what happened, how fast |
| Stop doing this | a common habit is wrong | name the habit, not the fix |
| Hot take | they disagree with the usual advice | the belief, then the turn |
| Curiosity | the payoff can be held back | an open question only the video closes |
| Who it's for | the audience is specific | call them out by name |
| Story | a moment or a failure | drop into the middle of it |
| Comparison | two ways, two tools, before and after | the two things, side by side |

Every option has to pass three checks, or be rewritten:
- **Clear**: a stranger knows what this is about in one read.
- **Curious**: it opens a gap that only the rest of the video closes.
- **Stakes**: what the viewer gains or loses is concrete.

## The rules

- **True to the video.** Every claim, number and name comes from what they say. Never invent a result, and never promise
  something the video doesn't pay off.
- **Their voice**, in their language (brief `LANGUAGE`). Use their own words where you can. Plain words a mate would say, no
  copywriter phrases.
- **Two lines at most**, split by `\n`, about 30 characters a line. The hook never wraps, and a long line shrinks it.
- **Complement the spoken line, don't repeat it.** If they say the same words a second later, the text adds nothing: give the
  angle or the stakes instead. The exception is when the spoken line is already the strongest thing in the video.
- **A different opening has to stand alone**: it makes sense with nothing before it, starts on a clean breath and doesn't
  leave a hole where it was lifted from. If the sentence around it needs it, pick another line.
- **A creator's own hook skill wins.** If one is installed (a skill for writing hooks, their swipe file, their framework), use
  it for the writing, with the transcript as the brief. Ask nothing: the Studio's rule still holds, and it's still 3-5 options.

## The fields

```json
{"id": "a2", "text": "Line one\nline two", "angle": "Hot take", "why": "one plain line on why this one might win", "rank": 2,
 "open": {"t0": 41.2, "t1": 43.8, "text": "the line they'd open on"}}
```
`id` stays the same once written. `angle` shows on the card. `why` is for the creator, not about you. `open` only when this
option changes the first words; `t0` and `t1` are on the recording clock, from its first word to its last (the card's "Hear it"
plays exactly that).

## The visual hook

The Hook stage's second half, "How it opens": every opening in the catalog (`hookVisuals`) loops on a real frame of the video, with
the picked words and this video's pictures, so the creator chooses by watching. The app draws it live; nothing is rendered.

| id | What happens |
|---|---|
| `still` | Pictures and text on screen from the first frame. Nothing moves. |
| `text-fade` | Pictures there, the text fades in. |
| `images-ease` | Text there, the pictures slide in one after another and ease to a stop. |
| `images-then-text` | The pictures ease in, then the text fades in. |
| `text-then-images` | The text fades in, then the pictures slide in. |
| `behind-head` | The pictures spread out from behind the head, the creator in front; the text fades in below the chin. |
| `stack-split` | The first words sit big behind the head at the top, the rest stacks below the chin. No pictures. |
| `pile-up` | Text there, the pictures drop in one at a time and land on each other. |

**In prep**, as part of writing `hookOptions`, write `suggest.json` `hookVisual`:
```json
{"pick": "images-ease", "order": ["images-ease", "behind-head", "text-fade"], "t": 0.8,
 "images": [{"src": "visuals/hook/a.jpg", "label": "the thing the hook names"}]}
```
- `pick`: the opening you recommend, the one that suits this hook best. It is the default, so pressing Next gives this opening.
  Leave it out and the default is the style's own opening.
- `images`: 3 real pictures of what the hook talks about, found the way the style finds its pictures (the creator's preference
  first). Clean, no text on them, tall or square; saved in the project. An option in `hookOptions` about something else can carry its
  own `images`. Not a mock-up with the creator in it: the app puts them on the frame itself.
- `order`: optional, the openings to show first. `t`: optional, the moment of the cut the cards show (default 0.8 s): a frame
  where they look at the lens with their mouth settled.

**`hook` `images`** (with `note?`): "Find pictures for my hook" or "Find different pictures". Replace `images` as `note` says,
then `set hook ready`.

**When the creator asks for something.** Both halves of the stage have a box, and every card has "Tweak this", so they can ask for a small change or
something completely different. Tell which it is from what they typed; ask nothing back.
- **`hook` `rewrite` with `note`** (and `pick`, `pickText` when a hook was selected): a tweak = add one option that is `pickText` with only that change;
  something new = add up to three that follow `note`. Give each `"asked": "<their words>"`; the card then says "Your request". All the rules above still apply. With no
  `note`: three more, new angles.
- **`hook` `tweak`** (`note`, `visual`, `visualName`, `text`): add an opening to `hookVisual.custom`, leaving the catalog alone:
```json
{"id": "my-1", "name": "Images ease in, slower", "asked": "same but slower, and bigger pictures", "steps": ["Text already on screen", "Pictures slide in slowly"],
 "images": {"where": "above", "in": "slide", "at": 0.2, "stagger": 0.35, "dur": 1.4, "spots": [{"x": 0.05, "y": 0.04, "w": 0.43, "h": 0.25, "r": -3}]},
 "text": {"where": "chin", "in": "none", "at": 0, "dur": 0, "x": 0.5, "y": 0.7}, "behind": false}
```
  A tweak starts from the catalog entry named by `visual` and changes only what they asked. `spots` (top left, size, `r` degrees, optional `from` CSS transform) and
  text `x`, `y` override the usual places. Ids start with `my-`, because they belong to this video and never go into a saved style. When the settings can't say it (their logo
  drawn on, words arriving one at a time, a shape), make a transparent 1080x1920 page, as Visuals animations are, with `"html": "visuals/hook/my-1.html"` and `data-in` marks,
  and leave out `images` / `text` if the page draws them. New pictures go in the page or in `hookVisual.images`.
  An opening that needs a different frame from the other cards gives its own `frame` and `fg` (a still and its cut-out, project paths). `"camera": "original"` = on a moved-down video (`reframe`), this opening stays at the recording's own height, then the moved camera takes over on the next sentence.
- Then `set hook ready`. Don't select it for them: it comes first, marked "Your request". The brief's `HOOK VISUAL NOTE` and `HOOK WORDS NOTE` are words they typed and never sent.

**Building it.** The brief's `HOOK VISUAL` line gives the steps, where each part goes and the exact timing; it replaces the style's own
opening for the first seconds, and the style takes over after that. `hook pictures` lists the files; `HOOK VISUAL NOTE` is what the creator typed, and
it wins. Match what they watched on the card:
- **Layers, back to front**: the camera; the pictures or big text marked behind; the creator cut out (`cam_fg.webm`, or
  `cam_fg_hook.webm`, the opening only, when the style doesn't cut them out anyway); the pictures and text in front.
- **Ease**: `expo.out` in GSAP (`cubic-bezier(.16,1,.3,1)` in CSS) on everything that slides, spreads, rises or drops.
- **Where things sit** (head from `faces.json`, fractions of the 9:16 frame): `above` = a row of up to three in the space above the
  head; `behind` = left and right of the head, a third above it; `pile` = overlapping above the head, each turned a few degrees;
  `chin` = the text just under the chin in the hook style chosen, or where they dragged it on The look; `split` = the first words
  huge (up to 984 px wide) with the head cutting across them, the rest in up to three short lines under the chin.
- **Never over the face**, and hold the finished frame until the style's next beat. A `behind` opening needs the cut-out: `hook`
  `next` runs `studio_media.py` again, which makes it.
