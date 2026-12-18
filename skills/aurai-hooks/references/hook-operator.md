# The hook operator method (the owner 2026-11-21)

Studied from a hook-writing GPT the owner trusts ("its very good at generating hook"): 6 test chats on business, podcast,
gaming, Burmese and 8 real Clip Finder clips, plus its own write-up of its method. This file keeps what makes it good and
the rules we keep over it. Use the method; never name where it came from in client work.

## What it is built on (asked directly, three times)

No knowledge files, no course modules, no swipe file, no scoring rubric, no word limit, no banned list: it says it can
see none, and its answers match that. It is a short instruction set on top of a strong general model:
- role: scroll-stopping, story-based hooks for Instagram Reels; win the first 1-2 seconds, then watch-through and shares;
- the one structure it was given: **grab attention → build intrigue → tease the payoff**;
- the triggers it was given: **emotional tension, surprise, controversy, a relatable personal twist** (mistakes, failures,
  unexpected results, turning points, transformations);
- voice: a real creator talking, conversational and punchy, never corporate or polished; specific over general;
- always connected to the real content; never reveal the payoff; no long intros, no generic openers;
- always suggest next angles (confessions, client success breakdowns, mistake-I-made stories, duets / reactions,
  trend-based stories). Numbering, emoji, "best pick" and the editing tip are its own habits, not rules.

So the edge is not secret knowledge. It is that it **thinks in stories and writes like a person**, while ours thought in
templates and wrote like a course. Our method already had the deeper rules; this adds its voice and its story lens.

## What makes it good (take all of it)

1. **It extracts the story before it writes.** Five things, every time:
   - **audience**: who should care;
   - **problem**: what they're stuck on;
   - **tension**: the contradiction, surprise or conflict in the clip ("you want more money, but you give your free time to
     Facebook");
   - **payoff**: what the viewer gets by staying;
   - **proof**: the concrete details the clip really has (40 DMs, $2M, six months, fake-sipping an empty mug).
   "The strongest raw material is usually the tension, not the topic." A topic line ("how to make extra income") is not a
   hook; a conflict line is.
2. **It writes the vivid detail, not the category.** "I literally fake sip water to close deals" beats "Here's a bizarre
   thing I do after dropping price". "40 warm leads. Zero follow-ups." beats "the follow-up mistake". Find the one oddly
   specific thing in the clip (an object, a number, an action, a name) and build the hook around it.
3. **It tells the shift.** Story hooks name a person and the expectation that is about to break: "Kai thought he was
   ready for this horror game", "Bro went from fearless to TERRIFIED in 1 second", "He really thought he was safe",
   "I kept telling myself I'd be happy when…". Before → after, calm → crash, "we're fine" → the turret.
4. **It talks like a person, not a template.** The hook sounds like the viewer's friend sending the clip, or the creator
   confessing ("I", "you", "bro"), never like a course title. Contractions, everyday words.
5. **Three options = three different psychological triggers, labelled.** Not three rewordings. Each option says its
   trigger and one plain line on why it might win ("Confrontational · calls out the real problem", "Curiosity · makes
   viewers want to check their inbox", "Specificity · an uncomfortable, relatable moment").
6. **It picks one and says why**, with an editor's scorecard (see below), and admits it's an editorial pick, not a
   proven result.
7. **It hands over next angles**: 2-3 *different emotional readings* of the same clip worth testing later (guilt →
   challenge → regret → comparison), never more synonyms.
8. **It thinks about the edit.** When the text should appear against the spoken line ("put the hook on screen before he
   says 'Most people think they need more leads', so his line challenges what they just read"; "keep the text up as he
   says it, then cut to the host's silence").
9. **Tone follows the niche** (table below), and in another language it writes natively, never a translation.

## The triggers (pick 3 different ones per clip)

Grouped the way the GPT teaches them. Each maps to library angles, so the template still comes from the 586-hook library.

| Group | Triggers | Example (from the study) |
| --- | --- | --- |
| Problem and tension | direct call-out · pain recognition · contradiction · uncomfortable truth · common mistake · myth-busting | "You're not short on leads. You're ignoring them." |
| Curiosity and suspense | open question · hidden reason · unexpected discovery · incomplete story · counterintuitive claim · delayed reveal | "His best friend lost $2M… then hid it for 6 months." |
| Story | personal confession · turning point · before vs after · failure story · client transformation · realization | "I kept telling myself I'd be happy when…" |
| Value and aspiration | specific promise · time-bound challenge · simple framework · opportunity cost · future self · comparison | "Five hours scrolling is five hours you can't get back." |
| Stream and gaming moments | frame (the stakes) · shift (the person and the broken expectation) · question (the specific thing to know) | "Kai thought he was ready for this horror game" |

## How the best pick is chosen (the scorecard)

Score each option 1-5 on five things, weighted:

| What | Weight |
| --- | --- |
| Stops the scroll | 30% |
| The right viewer cares (audience relevance) | 25% |
| Reads in one second (clarity) | 20% |
| Opens a question (curiosity) | 15% |
| True to the first frames (footage alignment) | 10% |

The top score goes first and is `hookText`. Say in `why` which line of the scorecard won it. Best editorial pick is not
best-performing hook: only posting it tells us that.

## Tone per niche

| Niche | Tone | Leans on |
| --- | --- | --- |
| Business, coaching | direct, credible, a little confrontational | a recognisable pain, a specific number, a realistic outcome |
| Podcast, interview | conversational, revealing | the confession, the disagreement, the line that changed the room |
| Gaming, streaming | fast, playful, reactive, sometimes chaotic | the stakes, the name, the reaction; CAPS on one emotion word; one 😭 or 💀 on a funny or scary moment |
| Lifestyle, personal | intimate, vulnerable | the personal stake, the moment of recognition |
| Burmese and other languages | native spoken register, code-switching where the audience does (Skill, Facebook, Online), local context (Yangon) | through the `burmese` skill and its `check.py`, always |

## What we keep over it (the GPT breaks these; we don't)

Seen in the tests. Every one of these is still a FAIL here:

- **It repeats the audio.** "OPEN THE DOOR BRO 😭" over a clip of someone yelling "open the door" was its pick. Our
  mentors call that the weakest hook there is: the text adds the frame the audio can't ("WHY WON'T THEY OPEN THE DOOR?").
- **It invents.** "I hit my goals. So why wasn't I happy?" for a clip where the creator never says he hit them. Every claim
  and number is something they said.
- **It goes vague when it's tired.** "Most Christian men aren't ready for this", "Nobody tells you this about chasing
  success". Specific beats mysterious.
- **It runs long.** Its English hooks run 5-12 words. On screen we keep 8 or fewer (stream 3-9).
- **It writes outside a library.** Ours adapts a proven template (talking-head) or follows the mentors' stream table.
- **Its Burmese is unchecked.** Ours goes through the `burmese` skill and the gate every time.
- **It follows one keyword.** Ours follows what the whole clip means (the meaning test: say the clip's point in plain
  words, then check the hook leads into THAT point).
