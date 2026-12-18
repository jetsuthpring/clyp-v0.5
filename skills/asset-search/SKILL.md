---
name: asset-search
description: "AURAi asset search for the engine's Clyp: finds real B-roll, pictures, kit graphics, text looks, motion, songs and sound effects for each moment of a video, in English or Burmese, and adds the ones you judge right as extra Visuals options after the style's own. Use whenever a Studio project's visuals.json has been planned (edit-studio cut next / look next, or a visual note), when the brief says music track auto (you pick the song), when a style's build needs you to choose a sound or a motion treatment, or when anyone asks to find or search assets, B-roll, pictures, music or sound effects for a video. Respects the style's rules, the project's real sound state, the client's licences and exclusions. Never edits the engine's pack."
---

# Asset search (AURAi) in Clyp

A local search engine over every library in this package (`library/brain/`, SQLite + on-device embeddings, no paid
calls). **It only retrieves real assets. You make the creative call**, and you can only offer what it returns.

`AS=@@CLYP_HOME@@/.claude/skills/asset-search/scripts/asset_search.sh` (it sets the engine's environment itself).
Projects: `$STUDIO_HOME/projects/<id>` (absolute paths).

## The rules (the owner, 2026-11-08; never bend them)
0. **Every template uses this for its pictures** (the owner 2026-11-12: "all our clyp system / template should run the ones we train"). The meaning brief and `find_pictures.py --meaning` choose every picture a style shows, its own slots and built cards included (edit-studio §2c). Rule 1 still holds for everything else: you never change a style's layout, timing or look. **Hand-planned templates are not exempt** (the owner 2026-11-18: "make sure we dont make mistakes like this for any edit, new ones in the futrue"): a template that plans its own scenes (Minimal Cards `beats.json`, any engine plan) writes this meaning brief FIRST and copies each line's `means` onto its beat, then picks the scene by the playbook logic in `library/template-studies/minimal-talking-head/CONTEXT-PLAYBOOK.md` and `PICTURE-LOGIC.md` §0b.
0b. **Never limited to the library: search fresh for every video** (the owner 2026-11-20: "make sure it has the capability to
   go and search when we do vidoe in the future. not limited to the library"). The library is a head start, never the
   whole answer. For every slot of every new video, also run the web hunt for that line's meaning:
   `find_pictures.py --meaning` (Openverse, Wikimedia Commons, Pinterest; add `--paintings` for any painting or
   philosophical picture: The Met, the Art Institute of Chicago and the Cleveland Museum of Art), Pexels for B-roll
   (Playwriter), and the named person's or brand's real pictures. Pick the best of library + web by the meaning; a library
   hit wins only when it shows the line better, never because it is at hand or was used before. A slot with nothing that
   shows its meaning gets a motion made for it (below), not a loose library picture.
   **Motion is not a set library either**: when no preset, kit graphic or scene can show the line's meaning, write an
   animation for that line with `aura-ui/tools/custom_scenes.py` (edit-studio "Not limited to a set library"), inside the
   template's own style rules.
0c. **The creator's own photos and clips only for a line about them** (the owner 2026-11-20: "we dont use our photo on those card. only personal thing mention specifically. other than that we wont"): their pictures, B-roll of themselves, their face, desk or room go ONLY on a line that names something personal to them ("my dad", "when I started", "my first client", "my studio", their own result). A line about people in general, an idea or advice ("a personal brand", "they're still posting content") never gets the creator's own photos, even when their folder has a close match: it gets the picture of what the line means. Their own folders are searched only for those personal lines. **The same holds outside the search** (the owner 2026-11-26: the crypto opener showed Miles under "other crypto creators"): hook pictures, openers, hand-picked B-roll and hand-written build plans follow it too; the brief marks each line `own_footage` (about them) or `about: "others"` / `"general"`, and `edit-studio/scripts/own_footage.py` FAILs `OWN FOOTAGE OFF-MEANING` in visuals_check, `set hook ready` / `set visuals ready` and studio_qa.
0d. **One scene per edit** (the owner 2026-11-20: "its making a lot of b roll error, using one repeatedly. no need to do that. its cutting a lot of clips and saying it's b roll but in reality its just one scene b roll"). A scene is one place, outfit and setup, however many cuts the sorter made of it (Miles' terrace take is 40 cuts). A client's library is one entry per scene (clip-finder tools/broll_scenes.py): the scene's other cuts are `dup_of` its entry and listed in its `takes`. So: never use two takes of one scene in one edit, never offer two takes of one scene as one moment's options (show fewer options instead, two or one is fine), and pass every clip already used to `--avoid` / `--used`. Any clip you pick by hand from a library.json: look up its `scene` (or its `dup_of`) first. The guard `broll_scenes.py visuals <library.json> <visuals.json>` must pass.
1. **the engine's system stays as shipped.** Never edit anything under `.claude/skills/` except this skill and `aura-library`.
   The style skill plans `visuals.json` first; you only **append** options after its own. Never change an existing option,
   their order, a slot's `pick`, `choices.json`, or any other stage's files.
2. **Only real assets.** Every id you use comes from a search result. `apply` re-checks each one and refuses anything
   invented, missing, excluded, licence-blocked, of a type the slot or style doesn't allow, or already used in a
   neighbouring slot. Never write an option into `visuals.json` by hand.
3. **Three options per slot at least, four at most.** The protocol wants at least three. the owner (2026-11-08): "givng 4
   proper option variation is enough, no need alot. keep 4 option max". Four per slot, the style's own counted (`aim` in
   each slot says how many more); `apply` refuses a fifth. If a slot can't reach three, leave it and say so (the flags tell
   you). Never pad.
4. **The project's real sound state.** Search already follows it (the creator's choices, then the style's defaults,
   exactly like the brief's SOUND line). A song the creator picked is theirs: never offer another.
5. **Licences.** the owner's own workspace (`default`) may use everything. A client workspace is commercial-only: unknown,
   subscription (Epidemic) and restricted assets are hidden unless that client was granted them. Never work around it.
   A picture with an `attribution` licence carries a `credit`: name it in `preview.json` notes.
6. **Text hooks** (the Hook stage's "What it says" cards) are written with the `aurai-hooks` skill, checked with
   `$AS hookcheck <project>`.
7. **Burmese.** Search understands Burmese lines; nothing to do. Any Burmese you WRITE (a graphic's `fields`, a label the
   creator sees) goes through the `burmese` skill and its `check.py` first. Burmese captions: see the last section.
8. **Never across the face.** A graphic over the camera sits above the head, under the chin, beside, behind the head (the
   creator cut out on top) or on a split / full stage. `suggest` runs apply's own face test for this video's face
   (`options.face_safe`: clear of the face, not hidden past 35% behind the head, format on), so every `layouts` entry
   would pass `apply`. A piece or text look with no passing layout is left out and listed in `dropped_for_face`. If
   `apply` still refuses a built page, its message names only layouts that exist for this frame, have their format on
   and pass here. Pick another layout; never work around it. On a 16:9 edit the face is measured on the cut's real 16:9
   frame (faces.py `--layer source`), not the vertical crop.
9. **Words fit, and few of them.** Every word stays inside its own shape (a circle, a pill, a card), is never cut off and
   never leaves the frame; at most 10 visible words over the camera, 16 on a split or full stage. the owner: "lot of text going
   on". Put only the words that carry the line in `fill` (`Idea`, not `One single idea`). `apply` refuses a page that
   breaks this and says which words; shorten them and apply again.
10. **No piece twice in one video.** Variety across the whole video, not only per slot: `apply` refuses a piece we already
   put in another slot (add `"repeat": true` only when repeating it is the point, a recurring device). `suggest` ranks
   used pieces lower and marks them `used_elsewhere`.
11. **Captions step aside, and never on the face** (the owner, 2026-11-08: "make sure our text is not covering the face",
   "motion and text overlap"). While one of OUR options that carries words is on screen (`words` > 0 or `fields` with
   text), the build shows no caption for that span: the graphic's own words carry the line. Any other caption that would
   land on the face, in that moment's framing (full camera, split camera in the lower half, or no camera), moves just
   below the face, or above it when there's no room. The Visuals preview (aura-ui studio.js `caption`) follows the same
   rule, so what the creator sees is what renders. the engine's own options keep his caption places.

## B-roll fills the edit's frame (the owner 2026-11-21, crop to fit 2026-11-29)

"if the footage is vertical, we gota do evertyign vertical, if its horizon, we gotta do that way. dont mix up cuz it destroy the
frame", then 2026-11-29: "Yes, crop to fit". Only B-roll is ever cropped: the creator's own recording keeps its shape. A B-roll
clip of the other shape CAN be used, but it always fills the frame: a wide clip in an upright (9:16) edit is cropped to 9:16, an
upright clip in a wide (16:9) edit to 16:9. Never black bars, a blurred copy behind it, a rotation or a flip. The crop follows
the action (the person or the thing that moves); with nothing standing out it takes the middle (`shape.py crop <clip> <project>`
shows it). A clip already in the edit's shape still wins a tie: `broll_rank.py` scores the other shape x0.8, and the "Your own"
B-roll picker lists every clip, the edit's shape first, the others marked "Cropped to fit". Every cutter (`cut_broll.py`,
Personal Short Form's `cut_clips.py`, Montage's build) crops it to fill. The edit's shape is `edit_frame.py`'s
(`python3 <skills>/edit-studio/scripts/shape.py frame <project>`). `shape.py check <project>` (studio_qa.py runs it on every
preview) fails the build with `BOXED B-ROLL` for any cut piece that would show bars or sit over a blurred copy, and names it.

## 0. First, the meaning (never search by keyword)
the owner (2026-11-09): "its just matching keyword without understanding the meaning ... i want our entire editing system to
match with context, and meaning on every edit - motion, graphic, effect, image, b-roll. not with keyword". His example:
"and they're still posting content" in a personal-brand video got hands taking phone photos (the words). It means
creators making and publishing content.

**Whole video first, then the pictures** (the owner 2026-11-09: "every time you find a picture first, I want you to understand the overall context first and then match it with what
he's saying. First, try to understand the whole context, the idea of how it's going to be, and plan it. You start the
brief. That's how all our templates, like the find-the-image system, should work." Like @kairubok: talking about a creator, he
breaks THAT creator down with real pictures of them, mixed with general ones). The skeleton copies the whole
`script` in. Read it, then write at the top of the brief, before any slot:
- `story`: what the video argues and how it unfolds, start to end;
- `subjects`: every specific person, brand, place or example it talks about, each with `show_as` (the real pictures
  that break them down; people.json for online-business names; `[]` if none);
- `plan`: how the pictures run through the video (which stretch breaks down which subject, what recurs, where
  general pictures mix in).
Only then the slots. The check refuses a brief without the three, a slot whose line names a subject without it in
`named`, and a `named` that is not in `subjects`. `find_pictures.py --meaning` and `suggest` both refuse until it passes.

So before any search, write the **meaning brief**, `<project>/meaning.json`:
```
$AS meaning skeleton <project>   # one entry per slot, with its line and the lines around it
# fill it: topic (what the whole video is about, for whom), and per slot:
#   means   what the line means HERE (who "they" are, what slang means), a full sentence
#   role    hook | problem | reason | claim | proof | example | story | turn | step | result | cta | aside
#   feeling the moment's mood and energy (music, sound and motion read it)
#   show    2-4 pictures of the MEANING ("a creator filming himself for his channel"), never the line's words back
#   not     the literal trap the words suggest ("a hand taking a photo with a phone"); always for slang
#   named   real people, brands or places said: these stay literal (shown as themselves); people examples: library/brain/people.json
#   says    the exact words this picture tells (show and tell: it lands on them, like @kairubok)
#   at      when those words start (the skeleton puts the slot's start: move it to the word)
#   looks   1-3 look tags from library/brain/looks.json (cinematic, vintage, philosophy, editorial ...): the keyword tags
#   mode    real (the actual thing or example) | proof (the real screenshot: ads -> Meta Ads Manager, ad spend -> Amount
#           spent, research -> the study page, results -> analytics, a sales call -> a video call) | metaphor (an abstract
#           idea no real picture says better). An ads / research / analytics line must be proof, or give `mode_why`
$AS meaning check <project>      # must say OK
```
**The real thing, and what changes on the word** (the owner 2026-11-13, learned from the Keyframes templates: "I really like how
Keyframes use visuals. It actually matches with the context ... it actually get the whole point"). Keyframes plans every line
as: the viewer's question, then the real thing the line is about, then what changes on which word, and a critic reads the
plan before anything is fetched. The brief carries the same:
- Whole video: `wrong_picture` (what the viewer wrongly believes before watching; `""` if nothing) and `thread` (one real
  thing that may recur small; `""` for none). Every other idea gets a NEW main picture.
- Per slot: `question` (the viewer's question this moment answers); `thing` (THE REAL thing, concrete, with parts you could
  photograph: "the Meta Ads Manager campaign table", not "ads"; a real or proof slot shows it in a `show` idea and the hunt
  searches it first); `understand` (the sound-off test: what a stranger gets from the picture alone); `change`
  (`{"before", "action", "after"}` when the line moves something: a cause, a number, a before/after, a step, "becomes",
  "grows". Motion and built graphics play exactly that change on the thing already on screen, landing on `says`; or write
  `change_why` when the picture holds still on purpose).
- A metaphor always needs `mode_why`: never a metaphor where a real thing exists.
- The check runs the critic: the same `thing` as the hero of two different beats is refused, unless it is the `thread` or
  marked `same`.
Layout, timing and look stay the style's own; this changes only what each picture and move shows.
**One slot per picture, on its words** (the owner 2026-11-09: "we have to work like this on every image finding in our system. not just those 3 tempalte" ... "dont forget our keyword tag"): a moment that shows three pictures is three
slots, each with its own `says` / `at`. The look tags re-rank the library (`look #N` in `why`) and drive the web hunt
(`find_pictures.py --meaning`). No close-up microphone pictures (excluded for client default).
**Match what the speaker is saying: real, proof or metaphor** (the owner 2026-11-09: "everyone thinks ads is the fastest way to grow, so I'm pairing with the ads dashboard
and visual gonna be more clear, and right now its using explosion pic for no reason"). "Ads" in a creator's video is
paid online ads: show the Ads Manager, not billboards or a rocket. A proof slot lets screenshots through in
find_pictures; crop out account names and ids.
**Never a metaphor that echoes a word** ("stem from" is not tree roots, "fit" is not puzzle pieces: the owner 2026-11-09).
**Never the creator's own footage** (the owner 2026-11-09: "dont use any of the b-roll of the user footage ... only when the context mention specifically"): their B-roll and
the pictures cut from it (licence class `own`) are hidden from every search unless the slot sets `own_footage` (why),
for a line that talks about it ("when I was filming in Bangkok"). The check refuses `own_footage` on a line without I / my / me / we / our.

**Real videos for video talk; every picture inside a graphic is its own, real one** (the owner 2026-11-09, raw yap 2: the
reels grid for "if you have viral video" held stock phone and camera photos reused in every graphic: "its not the viral
video, its just using some random phone image"; "i want our system to fix it so we dont have erro like this in future"):
- A line about videos, reels, posts, formats, hooks or views (VIDEO_CUE) sets `find` (`{"q": "day in the life of an
  entrepreneur", "shorts": true, "min_views": 100000}`). Its pictures are REAL videos of that kind: covers with real
  titles and view counts, from `library/brain/tools/real_covers.py --meaning <meaning.json> --slot sN <project>/visuals/real`.
  - It's free: YouTube's public search, no key.
  - It writes `covers.json`, `sources.txt` and `sheet.jpg`. Pick from the sheet by meaning, and put the title and views
    in the option's `credit`.
  - A `show` idea about filming gear (gimbal, tripod, ring light, someone filming) is refused.
  - A diagram that tells it better (a step chip, a counter, a cycle) writes `find_why` instead.
- A `show` idea that is an interface holding pictures (a grid, feed, profile, channel, search results, covers) lists
  what each picture IS in `inside`: `[{"is": "the viral video", "show": "a real get-rich short with millions of views",
  "find": "how to get rich", "shorts": true, "min_views": 1000000}]`.
  - `"same": true` marks a picture that repeats on purpose (the same idea on every platform).
  - The style's own graphics (built before you, from its skill) must use these real covers. Never fill tiles with
    whatever library pictures are at hand.
- **Not his results.** A `proof` line about the creator's OWN results ("I generated hundreds of millions of views",
  my clients, my results) is never proved with other people's viral videos: they read as his clients. Use his own
  results (`own_footage`: his analytics, his clients' real videos), or say in `find_why` that these are his clients'
  videos, or show them as plain examples labelled as such (`find_why`: "examples, labelled 'Examples' on screen").
  `$AS meaning check` refuses the brief otherwise.
- **Where the covers go.** A slot with `find` / `inside` gets `covers` in suggest's output: the fetched files and the
  pieces that can show them (`kit:reel-cards`, `pictures`, `photo-stack`, `polaroids`, `orbit`), each with a layout
  that passes on this video and a ready `pick` (`fill.items[].src`). On 16:9, `lf-side-left` puts them beside a
  right-of-centre head. `apply` makes the paths relative to the page and writes each cover's title · views · url as
  the option's `credit` (or pass `"credit"` in the pick).
- `$AS tiles <project>` (and `suggest`'s flags) checks every built option:
  - REUSED: one picture in several moments.
  - FILLER: not the real covers the brief asks for.
  - CROWDED: more than 4 pictures.

  Fix the style's own options until it says OK, then re-thumb each one with `edit-studio/scripts/visual_thumb.py
  <page.html> <out.png>`.
- `library/brain/tools/vis_check.py <project>` checks that no graphic sits where the caption goes (words or not, in every
  template: the owner 2026-11-09, "not just for this tempalte, update our system as well"). The preview moves the caption off
  it; the build must too, by one measured rule (worked example: `word-swap/scripts/ws_layout.py`).

`suggest` refuses to run until the check passes (it writes the skeleton for you and returns NEEDS_MEANING). With the brief,
the search scores every candidate against the best `show` idea, plus `means` and the topic. The line's own keywords are
off. A candidate closer to a `not` reading than to the meaning sinks. Pictures and B-roll are also matched by what their
frames show (the local CLIP model). Music and sound effects follow `feeling` and the topic; motion follows `role` and
`feeling`. Graphics follow `means`: a comparison, a process, a big number.

## 1. After the style has planned visuals.json: get candidates
```
$AS suggest <project>            # writes <project>/work/asset-suggestions.json only; visuals.json untouched
```
Per slot you get `candidates` (id, type, what it shows, licence, why it ranked, a suggested `in` for B-roll),
`motion_treatments` for graphic slots, the slot's `meaning`, and `flags`. Each slot's `label` should name the picture of
the MEANING ("a creator filming himself on a train", not "phone"), never "s3 proof".

## 2. Judge them yourself, one slot at a time
Read every candidate's text against the moment, and keep only those that pass all of these:
- **Meaning:** it shows what the line MEANS (the slot's `meaning.means`), not what its words say. Drop anything that
  only matches the words (`meaning.not`, or a `why` with "literal trap"), however high it ranked.
- **Feeling:** its mood and energy fit the moment (a calm line gets no frantic clip).
- **Style:** it fits how this style frames that slot (`place`, layout, a 9:16 crop of 16:9 footage still reads).
- **Pacing:** the clip has enough usable length from `in` for the slot.
- **No repeats:** nothing near-identical to the style's own options, and no piece already used elsewhere in this video.
- **Context:** the slot's `cues` say what the line itself asks for ("a number is said": a counter or stat; "a short line":
  a keyword box, a big word or a title). Match the motion to what is said, not just a shared word.
- **Worth it:** it is at least as good as the style's own options. Otherwise leave it out.

Weak descriptions ("sb m2", "gs typing") tell you nothing: skip them. If no candidate passes, that slot gets nothing
from search. Write `NO_MATCH` for it in your notes, with the reason. That is a correct result, not a failure.

**A template's whole motion range, not a couple of pieces** (the owner 2026-12-05: "update the template skill to use a variety of
motion animation from our library that related to their style, and not only limit to a couple since we have a large
library"; rules approved "Yes, apply them"). `library/brain/style-families.json` lists the New edit → Motion families that
fit each template's look, out of 31 (every one of the 194 kit pieces sits in one; Premium Talking Head has 14,
from studio paper and app UI to titles & hooks, numbers, social proof and transitions). `suggest` reads it for you: every graphic slot gets candidates from **all** of those families, each family's
best match gets a seat (`why` "<family> family top-up"), a piece in one of them carries `motion_family` and ranks a little
higher ("fits <template>'s look"), and a slot whose two slots before already lead with that family ranks it lower.
1. **Judge across the families.** Read every family's candidate against the line before you pick. Don't stop at the first
   two that pass.
2. **Spread across the video.** A different piece on every graphic moment (no piece twice already holds). With 6 or more
   graphic slots use at least 3 families, and never lead 3 slots in a row with the same family. `suggest` and `apply`
   flag both (`spread` in asset-suggestions.json lists the families used per slot).
3. **Transitions come from the whole Transitions family** (dot-iris, blur-swap, defocus-cross, split-rise, word-hold-cut,
   iris-open, whip-out/in, zoom-snap, white-flash), each chosen for its move: dot-iris when the next scene answers what was
   just said, blur-swap when the content changes on the same page, defocus-cross back to the face, split-rise into a step,
   word-hold-cut on a key word that stays while the picture cuts. Never two transitions back to back, never the same one
   twice in a row (flagged).
4. **Meaning still decides.** These are candidates and flags, never a rotation: fix a flag by picking the piece from
   another family that shows the line *as well*. When none does, keep the better fit and write why in the notes. "For
   variety" is never a reason (Clyp CLAUDE.md).
A template with `[]` in the file has no graphic slots. To change which families fit a template, edit that file only.

**Variety, from real assets only.** Different pieces, in different places: per slot, aim for one camera-integrated option
(above head, under chin or behind head: keyword box, big word, title, a list above the head), one split and one full
stage or beside (`placements_now` says where the slot's options already sit; `apply` flags two in the same place). A
piece in a second layout counts as variety only when no other fitting piece is left. Give each its own `label` that says
where it sits. One layout per option; never the same piece and layout twice in a slot, never the same piece twice in the
video. Every word and number in `fill` comes from
the line (no invented views, prices or percentages: skip a piece that needs one the creator didn't say).
Candidates arrive already mixed by `family` (`kit-graphic` = AURAi effects, `kit-text`, `hf` = HyperFrames motion blocks,
`gfx`, `look`, `broll`, `img`): give a graphic slot at least one moving graphic, not only text cards. A candidate whose
`why` says "family top-up" is that family's best match, added because none ranked in the pool: judge it like any other
and leave it out when it doesn't fit the line.
The **template's frame decides** (`frame` in suggest's output): the Studio renders the template's frame, so a 9:16 reel template gets vertical layouts even from horizontal footage (the render crops it), and a 16:9 long-form template gets horizontal ones (`lf-*`, `pr-full`), every graphic built 1920x1080. For a horizontal edit of horizontal footage, pick a 16:9 template (or use the vertical fitted copy). Each candidate layout carries its **format** (`modes`: `stage` = full-screen animation, `split`, `overlay` = over the camera with no background); only the formats this edit's look has on are offered (`modes_on`; `apply` refuses the others), so spread a slot's options across them (`modes_now`). `modes_on` follows the Studio exactly: The look's switches count only when `look.layoutsFor` is this project's style; switches left from a style the creator looked at earlier are ignored and the style's own layouts apply. Every AURAi effect has at least 2 working layouts in each shape (its own, plus counterpart
layouts built and checked by `tools/kit_test.py --derive`). `layouts` lists only layouts for this frame that passed the
check; `apply` refuses any other, saying why. Marks on the frame (callout, form-note, label-box, sound-pill) take positions
in `fill`: give them in the frame's pixels (1080x1920 or 1920x1080).
An `hf:` block's `layouts` are how it fits a reel: `fill` (re-laid on the whole 9:16 frame) or `band` (the 16:9 block shown
whole in the top half, the camera below); on horizontal footage it is `wide` (plays as authored). Its words and data are the block's own sample: pick one only when that motion
reads right without changing its text (a background, a transition, a device, a chart shape), and label it by what it shows.

## 3. Append the ones you chose
Write `picks.json` and apply it:
```json
{"slots": {"s2": [{"id": "broll:7b1ea74c92"}, {"id": "broll:1760fe844d", "in": 1.5}],
           "s3": [{"id": "kit:tile-grid", "layout": "half-split", "label": "Four steps light up, half screen", "fill": {"...": "the words from the line"}},
                  {"id": "kit:tile-grid", "layout": "stage", "label": "Four steps light up, full screen", "fill": {"...": "the same words"}}],
           "s4": [{"id": "img:f60e5bbf419e", "label": "Picture: cash fanned out"}]},
 "music": "music:8893c8b916d7234b"}
```
```
$AS apply <project> --picks picks.json
```
Each B-roll option is the clip itself with `in` and a one-frame thumb; a picture is the file; `kit:` / `gfx:` / `look:` /
`vibe:` go through aura-library's `lib_option.py` (give `fill` / `text` from the transcript line, `layout`; a 16:9 style is built wide
by itself); an `hf:` block is built by `brain/hfblock.py` with its files copied into the project. A `vibe:` (one of the vibe's
kit pieces in its world) also takes `"piece"`, chosen from its candidate's `pieces` for that layout, e.g.
`{"id": "vibe:clean-split-teacher", "layout": "panel-bottom", "piece": "steps", "fill": {"title": "..."}}`.
Every motion option is made right for where it sits: a behind-head layout sets `place.behind` (the Studio draws the creator
cut out on top), a full-stage page gets an opaque ground (the live camera is hidden there; a see-through page would show a
frozen still), the thumb is the finished frame and the tile is the graphic over the real frame of that moment, like the
AURAi Effects gallery (the player still plays the page over the live camera).
It prints what was `added`, `refused` (with why) and `flags`. Fix a refused pick or drop it; never force it.
The first apply keeps `work/visuals.before-asset-search.json`.

## Music (only when the brief says track auto)
`suggest` also lists `music.candidates` from the project's own music folder (or run `$AS music <project> [--mood ".."]`).
Pick by the video's feel; put it in `picks.json` as `"music"`. `apply` checks it and prints the exact command. At build time
(on the creator's press, never earlier) the `aurai-sound` skill mixes it (the owner 2026-11-08: Skytan sound is the default
for every template): `sound_pairs.py mix ... --song "<path>" --start <its start_for>`. Run `sound_pairs.py songcheck` on
it first and pick another when it FAILs (a beat that clicks under the voice).
Music off, or a song the creator picked: no music search, and nothing to do.

## Sound effects
The `aurai-sound` skill places them (Skytan pairs, from library/sfx). Search for a sound (`$AS search "<what happens>" --style <id>
--types sfx`) only when you must choose one yourself: a style that mixes its own cues, or a creator's "add a sound here".

## Motion and builds
`motion_treatments` (aura-motion presets) are how a picked graphic moves: use them in the build, never as options.
The 148 `hf:` registry blocks are installed (`library/motion/hf-blocks/`) and the usable ones are options (above); the other
`hf:` registry items stay build-only. `capfx:` renders are references to rebuild, never drop-ins. Search them with
`$AS search "<line>" --style <id> --types motion`.
None of them shows the line's meaning? Write the motion for it: `custom_scenes.py` (any template; Minimal Cards has its own
`custom` scene), in the template's own fonts, colours and moves (edit-studio "Not limited to a set library").

## When the creator picks one of ours
The brief prints `VISUAL sN: swap to option K: <label> (src: …)`. A B-roll or picture pick is the file at `src` from
`in`. A kit / gfx / look pick is built with aura-library's `hf_beats.py` (see that skill). Name it in `preview.json`
`changes`, with any `credit`.

## Picked from the library ("Add yours" → "Choose from our library")
The Visuals tab's library panel (aura-ui/library-panel.js) hands one moment back as the engine's own press:
`{"stage": "visuals", "action": "retry", "slot": "s3", "library": {"id": "kit:counter", "name": "Number count-up"}}`.
The server has set visuals `working`. This is not a failed stage. The creator picked that item for that slot:
1. Write `picks.json` with just that id for that slot, its `fill` taken from the slot's own `line` (rules 8-10 still apply),
   a layout that fits how the style frames the slot, and `wide` for a 16:9 edit. Then `$AS apply <project> --picks picks.json`.
2. If apply refuses it (face, words, layout), fix the fill or layout and apply again. If it still can't fit this moment,
   add nothing and set the stage `ready` with a message that says why, in plain words.
3. `studio_state.py <project> set visuals ready "Added <name> from your library as option N."`. Never change the slot's
   `pick`: the creator chooses it on the tab.
A `visuals` `retry` without `library` is the ordinary "Ask Claude to try again".

**From the Preview's Edit tab** ("Pictures, clips and graphics" → "Our library", the same library): the pick arrives as a
direct edit in the brief's `DIRECT EDITS`, sent with the creator's other edits, and carries `to.library` `{id, name, group}`:
- a motion graphic or text look on an existing moment = `slot-remove` on that slot plus a `slot-add` over the same times
  whose note reads `From our library: <name> [<id>], in place of "<old label>"` (`to.replaces` = the slot id);
- one added with nothing selected = a `slot-add` at the playhead (2 s) with the same note;
- a picture = `slot-media` (on a moment) or `slot-add` with `src`: the library file itself, used like any picture.
Build the item exactly as in step 1 above: its `fill` from the line spoken at those times, a layout that fits how the
style frames that moment, `wide` for 16:9. Then do the rest as the edit-studio skill says for direct edits: re-render,
then `edit-done` with a one-line reply. If it can't fit that moment, answer the edit `--status failed` with the reason.

## After the creator decides: learn from it
Once the brief shows Visuals `done` (the creator pressed Next on Visuals, or "Use Claude's picks"), run
```
$AS harvest <project>
```
It reads what they did with our options (kept one on screen = accepted; swapped in their own media = replaced; removed
the slot = rejected; our other options there = not chosen) into that client's own database, which nudges that client's
future rankings only. Before Visuals is done it says `NOT_READY` and writes nothing. A new version replaces its earlier
version's decisions. Feedback never hides an asset; only `$AS client <id> --exclude` does, and only when someone asks.
`$AS harvest` alone shows the client's scores; `$AS harvest --all` re-reads every project asset search touched.

## Other commands
`$AS search "<line>" --style <id> [--types broll,image] [--project <p> --slot s3] [--meaning meaning.json] [--json]`: one search, with reasons (with `--project` and `--slot` it reads that slot's meaning brief). `$AS meaning skeleton|check <project>`: the brief. `$AS pixels`: embeds new pictures and B-roll frames for the pixel channel (`index` runs it too).
`$AS stats` (what is indexed, by licence) · `$AS index` (refresh after a library changes: incremental, seconds).
`$AS client <id> --commercial-only true|false` · `--exclude <asset-id> --why ".."` (a client's own settings).

## Burmese captions (separate release, per project, off by default)
Only when a project's speech is Burmese and someone switches it on. the engine's scripts run unchanged; ours only writes
`work/el.json` (before his prep) and `work/burmese/`. `M="PYTHONPATH=@@CLYP_HOME@@/library/brain @@CLYP_HOME@@/library/brain/.venv/bin/python -m"`
```
$M my.transcribe <project> --enable          # the switch (work/burmese.json)
$M my.transcribe <project> --prep            # Burmese transcript, then the engine's prep (engine below)
$M my.captions <project> --review            # spots the transcriber got wrong: read them
$M my.captions <project> sheet --plan plan.json     # or --auto; then preview / final --video V --out O
```
Engine (the owner, 2026-11-08): ElevenLabs Scribe first (the engine's stt.py with the creator's key, language my); with no key, or
if Scribe fails, the free on-device model, with a printed note. `--engine omni` = on device only.
fitted-stacked-captions only for now (ear-to-ear-captions has no per-video font option, so it refuses). Captions break
at a "။" where the speaker paused 0.6 s or more; the font is Pyidaungsu Bold, checked to cover every character. A final
is refused until every review spot is marked (`--mark N --as fixed|ok`). Never correct the Burmese yourself: a fix is the
creator's word edit, or a spelling read with the `burmese` skill.
