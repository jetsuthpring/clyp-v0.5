---
name: aurai-hooks
description: "AURAi's text hook writer for the engine's Clyp: writes the on-screen text hook options (the Hook stage's 'What it says' cards, suggest.json hookOptions and hookText) from a proven library of 586 real reel hooks and the AURAi text-hook method. This is the creator's own hook skill that edit-studio's references/hooks.md says wins over its default writing. Use whenever the Studio needs text hook options: in prep, on hook rewrite ('Write 3 more', 'Tweak this', 'Send to Claude' on What it says), or when anyone asks for text hooks, on-screen hook ideas or hook text for a reel, in English or Burmese. Not for the spoken opening line or the visual hook (How it opens): those stay the engine's."
---

# AURAi text hooks in Clyp

The text hook is read **before** the audio lands. Its job is to add the context the spoken opening can't carry fast
enough, so the right viewer stops. This skill only changes **how the words are written**. Everything else stays
the engine's (`edit-studio/references/hooks.md`): 3 to 5 options, the fields, `open` (only lines they really said), the visual
hook, `set hook ready`.

`AS=@@CLYP_HOME@@/.claude/skills/asset-search/scripts/asset_search.sh`

## The method (read `references/text-hooks.md` and `references/hook-operator.md` once; `references/hook-filling.md` for filling a template)
1. **Extract the story first** (the hook operator's five, the owner 2026-11-21): **audience** (who should care), **problem**
   (what they're stuck on), **tension** (the contradiction, surprise or conflict in THIS clip), **payoff** (what staying
   gets them) and **proof** (the concrete details they really say: the number, the object, the action, the name). Add the
   spoken opening (the first sentence). Say the clip's point in one plain line: every hook must lead into THAT point, not
   one keyword. Never use a stronger hook to hide a weak premise.
2. **Find the vivid detail and the shift.** The one oddly specific thing in the clip ("fake-sips an empty mug", "40 people
   in your DMs") and the expectation that breaks (before → after, "I thought X, then Y"). The best hooks are built on these:
   "I literally fake sip water to close deals" beats "Here's a bizarre thing I do after dropping price".
3. **Pick the emotion, the viewer and 3 different triggers** from `references/hook-operator.md` (e.g. call-out,
   curiosity, confession; never three of one kind). Name the viewer, or imply them through specifics.
4. **Find proven templates by what they do, not by topic words:**
   ```
   $AS hooks "<who it's for + the tension + what the video delivers>" --format "Who it's for" --short
   ```
   Run it once per format you'll use: `"Who it's for"`, `Question`, `Number`, `How-to`, `"Word by word"` (or a library
   angle such as `"Mistake / warning"`, `"Myth / contrarian"`, `"Secret / curiosity"`). Each result gives the template,
   a real example, its views and when it fits.
5. **Adapt one template per option, in a person's voice.** Keep the template's construction and rhythm; fill it with
   this clip's own vivid detail, numbers and audience, and say it the way the creator would say it to a friend (I / you,
   contractions, everyday words), never like a course title. The niche sets the tone (table in `hook-operator.md`:
   business direct, podcast revealing, gaming fast and playful). **Take the template's mechanism, not its wording**: H038
   "I'm gonna EXPOSE [brand]'s secret sales technique" is a confession of a secret technique, so for the empty-mug clip it
   becomes "I literally fake sip water to close deals", not "I'm gonna expose my empty mug sales technique".
   **The say-it-out-loud test:** would the creator say this exact line to a friend? Template shells left showing
   ("Calling all X. This is for you", "Here's the biggest lie about…", "I'm gonna expose…", "Remember this for your
   next…") fail it: rewrite around the clip's vivid detail. At least two of the options, and always the pick, carry
   something only THIS clip has (its number, object, action, name or exact situation). A spoken line runs long: count the
   words and cut the fillers ("an", "the", "really", "literally") until it is 8 or fewer ("I fake-sip an empty mug to close
   deals" is 8; without the hyphen it is 9 and fails). Shorten a long template to its core
   (on screen it must read in one glance). Never paste a template as is, never leave a blank, and never invent a hook outside the library:
   when no template carries the strongest tension, take the next-strongest tension a template carries well.
6. **Write the loop, not the payoff.** The text never answers the question the video answers.
7. **Work WITH the spoken opening:** add (best: who it's for, or the stake), contrast, or repeat only when the spoken
   line is already the strongest thing in the video. Never the spoken opening word for word.
8. **Score, pick, and hand over next angles.** Score each option on the editor's scorecard (stops the scroll 30%, the
   right viewer cares 25%, reads in one second 20%, opens a question 15%, true to the first frames 10%). The top one is
   `rank` 1 and `hookText`, and its `why` says what won it. Write `suggest.json` `hookNextAngles`: 2-3 other emotional
   readings of the same clip worth testing later (a different feeling, not a rewording), and `hookTiming`: one line on
   when the text should appear against the spoken line ("on screen before he says 'Most people think…', so his line
   answers what they just read").

## The rules for each option
- **8 words or fewer** (English), in at most 2 lines of about 30 characters (the engine: the hook never wraps). Longer means
  two hooks: put the second in `next`.
- **Specific beats clever:** "3 tools for lazy video editors" beats "editing hacks you need". Numbers, names, concrete nouns.
- **True to the clip:** every number and claim is something they said. No vague phrases ("change your life", "level up",
  "nobody tells you this", "most people aren't ready for this"). Never claim a result they didn't say ("I hit my goals"
  when they only talk about chasing them).
- **Different ways in, not rewordings:** 3 to 5 options, each on a different trigger (call-out, curiosity, confession,
  contradiction…). The first is your pick and its `text` is exactly `hookText`.
- **Emoji:** none on business, coaching or serious lines. On a funny or scary moment (gaming, stream, a fail) at most
  one, at the end: 😭 or 💀. CAPS on one emotion word is fine there too ("TERRIFIED").
- **Burmese clip** (brief `LANGUAGE` my): invoke the `burmese` skill first (re-read its SKILL.md and voice.md every time),
  compose in Burmese (never translate an English hook), casual spoken register, address the viewer as the skill says,
  English tech/business words stay English, about 24 letters a line, strip `ပါ` on hooks. `hookcheck` runs the skill's
  `check.py` on every Burmese line.

## The fields (the engine's, plus three of ours the Studio carries along)
```json
{"id": "a1", "text": "Running out of\ncontent ideas?", "angle": "Who it's for",
 "why": "Names the people who are stuck, so they stop.", "rank": 1,
 "template": "H378", "next": "One idea, hundreds of videos", "accent": "ideas"}
```
- `angle`: the format or angle shown on the card (`Who it's for`, `Question`, `Number`, `How-to`, `Word by word`, or a
  library angle). `why`: one plain line for the creator on why it might win, naming its trigger ("Confession · he admits
  the odd thing he does, so they want to see it").
- `template`: the library id it was adapted from (required: `hookcheck` fails an option without one).
- `next`: optional second line that keeps the loop open, for a style that holds the hook text past 5 s (the Studio card
  doesn't show it; use it in the build where the style can swap the hook text). `accent`: optional word to colour.
- Keep every existing option and id as it is; new ones get new ids. `asked` on options written for a creator's request,
  exactly as the engine's hooks.md says.

## Check before `set hook ready`
```
$AS hookcheck <project>
```
FAIL means rewrite that option (placeholder, over 8 words, a number never said, a vague phrase, no template, a Burmese
line that fails check.py, fewer than 3 options). WARN means look again (a line that may wrap, mostly repeating the spoken
opening, two options on one angle). It reads the project only; it never writes.

## Where the knowledge comes from (copies, read only from AURAi)
- `references/text-hooks.md`: the on-screen text hook method (content-os playbooks). Use the method; never name its
  source in client work.
- `references/hook-filling.md`, `references/hooks-method.md`: Script Studio's hook selection and filling rules.
- `references/hook-operator.md`: the hook operator method (2026-11-21): the five-part extraction, vivid detail and the
  shift, the trigger list, the scorecard, tone per niche, next angles, and the rules we keep over it.
- `library/brain/hooks/viral-hook-library.json`: the 586-hook library (Script Studio), searched on device by `$AS hooks`.
