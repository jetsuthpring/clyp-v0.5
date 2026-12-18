"""The meaning brief: what each moment of the video MEANS, written before any asset search.

the owner 2026-11-09: "rn its just matching keyword without understanding the meaning ... we are talking about content creation
[not taking photos]. thats why i want our entire editing system to match with context, and meaning on every edit - motion,
graphic, effect, image, b-roll. not with keyword".

So every search goes  line -> what it means in this video -> what would SHOW that  and never  line -> its nouns.
Claude (the creator's own Claude Code: no paid API) writes the brief; this module checks it and the search reads it.

<project>/meaning.json   (or W/meaning.json for a style build, keyed by beat)
{
 "topic": "why you need a personal brand in 2026, for aspiring creators and business owners",
 "slots": {
  "s8": {
   "line":    "and they're still posting content",                       # the words (copied by skeleton)
   "means":   "even the biggest names keep making and publishing content for their audience",
   "role":    "proof",                                                    # one of ROLES
   "feeling": "steady, matter-of-fact",                                   # music, sfx and motion energy read this
   "show":    ["a creator filming themselves for their channel",         # 2-4 pictures of the MEANING
               "someone editing a video on a laptop late at night",
               "a phone screen showing a freshly posted reel with comments"],
   "not":     ["a hand taking a photo with a phone"],                    # the literal trap: what the words suggest
   "named":   [],                                                         # real people / brands / places said: shown as themselves
   "says":    "still posting content",                                   # the exact words this picture tells (show and tell)
   "at":      12.65,                                                     # when those words start: the picture lands on them
   "looks":   ["editorial", "cinematic"],                                # 1-3 look tags from looks.json (the owner's keyword tags)
   "mode":    "real"                                                     # real | proof | metaphor: HOW this picture tells it
  }}}

THE WHOLE VIDEO FIRST, then the slots (the owner 2026-11-09: "every time you find a picture first, I want you to understand the overall context first and then
match it with what he's saying. First, try to understand the whole context, the idea of how it's going to be, and plan
it. You start the brief." Like @kairubok: talking about a creator, he breaks THAT creator down with real pictures of them.)
Before any slot, read `script` (the skeleton copies the whole transcript in) and write, at the top of the brief:
  "story":    what the video argues and how it unfolds, start to end (2+ sentences)
  "subjects": [{"name": "MrBeast", "kind": "person", "show_as": "him on set, his crew, his merch, his biggest stunts"}]
              every specific person, brand, product, place or example the video talks about ([] = none). A slot about
              a subject shows the REAL one, broken down (people.json has the online-business names to reach for).
  "plan":     how the pictures run through the video: which stretch breaks down which subject, what threads recur,
              where general pictures mix in (2+ sentences)
check() refuses a brief without them, a slot whose line names a subject without it in `named`, and a `named` that is
not in `subjects` (plan first, then pick).

One slot per PICTURE, never one per idea (the owner 2026-11-09, after @kairubok: "He's showing and telling simultaneously";
"we have to work like this on every image finding in our system"). An idea with three pictures is three slots that
share a `beat`. `says` + `at` tie the picture to its words; `looks` keeps the look tags ("dont forget our keyword tag"):
brain search ranks by them and find_pictures.py searches with them.

Each picture says HOW it tells its words: `mode` (the owner 2026-11-09: "match with what the speaker is saying. something we
use real exmaple and someitime metaphor"; on "Everyone thinks ads is the fastest way to grow" getting a rocket: "I'm
pairing with the ads dashboard and visual gonna be more clear, and right now its using explosion pic for no reason"):
  "real"      the actual thing, person or example the words are about (MrBeast himself, a Coca-Cola sign, a creator filming)
  "proof"     a real screenshot of it, where the thing lives on a screen: ads -> an ads dashboard (Meta Ads Manager), ad
              spend -> Amount spent, return -> ROAS, research -> the actual study page, results -> analytics, a sales
              call -> a video call, a sponsored post, a review
  "metaphor"  a picture that stands for an abstract idea no real thing shows better (deep roots for where something
              stems from, an hourglass for time running out). Never when a real or proof picture says it more clearly.
The creator's own footage (their B-roll clips and pictures cut from it) is never a candidate, unless the line talks
about it specifically (the owner 2026-11-09: "dont use any of the b-roll of the user footage ... only when the context mention
specifically"): "when I was filming in Bangkok", "this is my studio". Then the slot sets "own_footage": why (the line
must speak about the creator: I, my, me, we, our).
A line about something that lives on a screen (ads, ad spend, research, a study, analytics, views, revenue, a sales
call ...) must be "proof", or carry `mode_why`: why a real or metaphor picture tells it better here.

REAL VIDEOS FOR VIDEO TALK (the owner 2026-11-09 on raw yap 2: the reels grid for "if you have viral video" held a phone at
sunset and a camera rig, "its not the viral video, its just using some random phone image"; "Day in the life," got a
man with a gimbal, "none of those image match our context, it just gving random keyword matchhnig image"):
  A line about videos, reels, posts, formats, hooks, views or a channel (VIDEO_CUE) is shown by REAL videos of that
  kind: their covers and thumbnails, with real titles and view counts (tools/real_covers.py, free). A viral video is
  a real short with millions of views; "day in the life" is a real day-in-the-life video; three angles on one idea are
  three real videos on that idea. Never a stock photo of someone filming, a phone, a camera or a ring light: those are
  the words, not the thing. The slot sets
    "find": {"q": "day in the life entrepreneur", "shorts": true, "min_views": 100000}
  and a `show` idea about filming gear is refused. A diagram that tells it better (a step chip, a counter, a cycle) says
  why in `find_why` instead.
PICTURES INSIDE A GRAPHIC are pictures too: a slot whose `show` is an interface holding pictures (a reels grid, a feed,
search results, a channel, a profile, covers, thumbnails: UI_CUE) lists what each one IS in `inside`:
    "inside": [{"is": "the viral reel", "show": "a real get-rich short with millions of views",
                "find": "how to get rich", "shorts": true, "min_views": 1000000},
               {"is": "the creator's ordinary reels", "show": "real get-rich shorts with small view counts", "find": "get rich", "shorts": true}]
  `"same": true` on an entry = the same picture on purpose in several slots (one idea living on every platform).
  tools/real_covers.py --meaning meaning.json --slot sN fetches them; brain/tiles.py (brain tiles <project>, and
  suggest's flags) refuses built graphics whose pictures are reused filler or not the real ones.

check() refuses a brief that would still search by keyword: a `show` idea that only says the line's words back, a
`means` that only repeats the line (a "they" or "it" left unresolved), slang with no `not`, a missing topic; and one
that is not show-and-tell: no `says` (words of the line), no look tags.
THE REAL THING, AND WHAT CHANGES ON THE WORD (the owner 2026-11-13, learned from the Keyframes templates: "I really like how
Keyframes use visuals. It actually matches with the context ... it actually get the whole point"). Keyframes plans every
sentence as: the viewer's question -> the real thing the sentence is about -> what changes on which word, then a critic
reads the plan before anything is fetched. The brief now carries the same, so every template's pictures and motion get it
(their layout, timing and look stay the style's own):
  whole video  "wrong_picture": what the viewer wrongly believes before watching, in a few words (the video breaks it;
                "" when the video breaks nothing, e.g. a vlog)
               "thread": one real thing that may recur small through the video ("" for none). Every other idea gets a
                NEW main picture: the same `thing` as the hero of two different beats is refused.
  per slot     "question":   the viewer's question this moment answers ("why do ads feel like the fastest way?")
               "thing":      THE REAL THING the line is about, concrete, with parts you could photograph ("the Meta Ads
                             Manager campaign table", "a footballer's boot studs on wet grass"). Never a mood or a word.
                             A real or proof slot shows it: one `show` idea at least names it.
               "understand": the sound-off test: what a stranger gets from the picture alone, as a sentence
               "change":     {"before", "action", "after"} when the line moves something (a cause, a number, a
                             before/after, a step, "becomes", "grows", "drops"): the state on screen, what happens to that
                             same thing, how it ends, landing on `says`. Motion and built graphics animate exactly this:
                             a change of state happens to the thing already on screen, never a swap to a new card.
                             Not needed? `change_why`.
  A metaphor needs `mode_why` (why no real thing or screen says it better): never a metaphor where a real thing exists.
critic(brief) is the Keyframes critic pass: run by `brain meaning check`, it refuses a repeated hero, a metaphor without
its why and a cause the words give that the picture doesn't show.
"""
import json, os, re

from . import context as ctxmod

LOOK_NAMES = tuple(json.load(open(os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "looks.json"), encoding="utf-8"))["looks"])
ROLES = ("hook", "problem", "reason", "claim", "proof", "example", "story", "turn", "step", "result", "cta", "aside")
# words that carry no subject: a show idea made only of these plus the line's own words just says the line back
FILLER = set("""a an the of in on at to for with and or but by from into onto over under near its it's their his her our
your my this that these those some any one two someone somebody person people man woman guy girl kid boy men women
showing shows show shown photo picture image shot close closeup close-up up view scene of being is are was who which
while very really just still even also all every each something thing things lot lots way""".split())
MODES = ("real", "proof", "metaphor")
# words for things that live on a screen: their picture is the real screenshot (proof), unless mode_why says otherwise
PROOF_CUE = re.compile(r"\b(ads?|ad spend|advert\w*|sponsored|campaigns?|research|stud(y|ies)|scientists? found|data|analytics|"
                       r"insights|dashboard|revenue|sales call|zoom call|views|followers|subscribers|conversions?|roas|cpm|"
                       r"click[- ]through|open rate|testimonials?|reviews?|dms?|inbox|stripe|payouts?)\b", re.I)
FIRST_PERSON = re.compile(r"\b(i|i'm|i've|i'd|i'll|me|my|mine|myself|we|we're|our|ours|us)\b", re.I)
PRONOUN = re.compile(r"\b(they|them|their|it|its|this|that|these|those|he|she|him|her)\b", re.I)
# everyday words a creator uses with a different meaning: the literal reading must be named in `not`
VIDEO_CUE = re.compile(r"\b(videos?|reels?|shorts|viral|views|formats?|day in the life|pov|vlogs?|talking head|"
                       r"sales calls?|hooks?|thumbnails?|uploads?)\b", re.I)
UI_CUE = re.compile(r"\b(grid|feed|profile|channel (?:page|screen|tab)|videos tab|search results?|results page|thumbnails|covers|reels tab|"
                    r"for you page|fyp|interface)\b", re.I)
GEAR = re.compile(r"\b(filming|films|holding (a |his |her )?(phone|camera)|gimbal|tripod|ring ?light|camera rig|webcam|"
                  r"microphone|teleprompter)\b", re.I)
# a proof line about the creator's OWN results (gap 5 of the 2026-11-09 system test: "Coming from a person who has generated
# hundreds of millions of views for coaches" got other creators' viral shorts, which reads as "these were his clients")
SELF = re.compile(r"\b(i|i'm|i've|i'd|me|my|mine|myself|we|we've|our|ours|us)\b", re.I)
SELF_MEANS = re.compile(r"\b(the speaker'?s?|the creator'?s?|(his|her|their) own|a person who)\b", re.I)
RESULTS = re.compile(r"\b(generated|made|earned|grew|grown|built|drove|driven|helped|results?|views|clients?|customers|revenue|"
                     r"sales|followers|subscribers|students|case stud(y|ies))\b", re.I)
HIS_CLIENTS = re.compile(r"\b(my|his|her|their|our) (own )?clients?'?s?\b|\bclients?'? (own )?videos\b", re.I)
AS_EXAMPLES = re.compile(r"\bexamples?\b[^.]*\blabel", re.I)
GENERIC = set("""phone smartphone camera tripod ring light laptop microphone mic gimbal desk coffee person man woman creator
video filming photo picture image sunset stock someone people hand hands screen""".split())
SLANG = {"cooked": "food / cooking", "fire": "flames", "killing": "violence", "killing it": "violence", "crushing": "crushing things",
         "dead": "death", "sauce": "food sauce", "cap": "a hat", "goat": "a goat", "grind": "grinding", "lit": "lights",
         "sick": "illness", "flex": "muscles", "ghost": "a ghost", "ghosted": "a ghost", "broke": "something broken",
         "hustle": "a crowd", "bag": "a handbag", "secure the bag": "a handbag", "blow up": "an explosion", "blew up": "an explosion",
         "viral": "a virus", "hit different": "hitting", "level up": "a video game", "game": "a board or video game",
         "drop": "dropping something", "bread": "bread", "salty": "salt", "toxic": "poison", "trash": "rubbish",
         "nailed": "nails", "crush": "crushing", "spill": "spilling", "tea": "a cup of tea", "slaps": "slapping",
         "burn out": "fire", "burnt out": "fire", "on fire": "flames", "rat race": "rats", "red flag": "a flag",
         "posting": "a post office / a wooden post", "feed": "feeding", "reels": "film reels", "stories": "story books",
         "shorts": "clothing shorts"}

# a line that moves something: its picture needs `change` (before / action / after on the same thing), Keyframes' "word -> what changes"
CHANGE_CUE = re.compile(r"\b(because|so that|that's why|which means|turns? into|turned into|becomes?|became|grows?|grew|drops?|dropped|"
                        r"doubles?|doubled|triples?|rises?|rose|falls?|fell|goes? from|went from|from \S+ to|until|instead of|"
                        r"more and more|less and less|faster|slower|bigger|smaller|increase[sd]?|decrease[sd]?|\d[\d,.]*\s*(%|percent|x|k|m)?)\b", re.I)
VAGUE_THING = set("""success growth money results mindset motivation life time freedom happiness fear confidence power
journey idea ideas concept vibe energy content brand value""".split())


def _stem(w):
    w = w.lower().strip("'-")
    for suf in ("ing", "ers", "er", "ed", "es", "s"):
        if len(w) > 4 and w.endswith(suf):
            return w[: -len(suf)]
    return w


def content(text):
    """Subject words of a text, stemmed (filler and stop words out)."""
    from .search import STOP
    words = [re.sub(r"'s$", "", w) for w in re.findall(r"[A-Za-z][A-Za-z'-]+", text or "")]   # "creator's" is "creator"
    return {_stem(w) for w in words if w.lower() not in STOP and w.lower() not in FILLER}


def path_for(where):
    """A project dir, a W dir or a meaning.json path -> the meaning.json path."""
    if where.endswith(".json"):
        return where
    return os.path.join(where, "meaning.json")


def load(where):
    p = path_for(where)
    if not os.path.exists(p):
        return None
    return json.load(open(p, encoding="utf-8"))


def for_slot(brief, slot_id):
    """One slot's brief with the video's topic attached, or None."""
    if not brief:
        return None
    s = (brief.get("slots") or {}).get(str(slot_id))
    if not s:
        return None
    return dict(s, topic=brief.get("topic") or "")


def _blank(line, prev=None, nxt=None):
    return {"line": line, "prev": prev or "", "next": nxt or "", "means": "", "role": "", "feeling": "", "show": [],
            "not": [], "named": [], "says": "", "at": None, "looks": [], "mode": "",
            "question": "", "thing": "", "understand": "", "change": None}


def skeleton_lines(lines, old=None):
    """lines: [(id, line)] in order. Keeps whatever an old brief already filled."""
    old = old or {}
    out = {"topic": old.get("topic", ""), "script": " ".join(l for _, l in lines if l), "story": old.get("story", ""),
           "subjects": old.get("subjects", None), "plan": old.get("plan", ""),
           "wrong_picture": old.get("wrong_picture", None), "thread": old.get("thread", None), "slots": {}}
    for n, (i, line) in enumerate(lines):
        prev = lines[n - 1][1] if n else None
        nxt = lines[n + 1][1] if n + 1 < len(lines) else None
        have = (old.get("slots") or {}).get(str(i))
        out["slots"][str(i)] = dict(_blank(line, prev, nxt), **(have or {})) if have else _blank(line, prev, nxt)
        out["slots"][str(i)]["line"] = line
    return out


def skeleton(project, write=True):
    """A blank brief for every visuals.json slot (its words on the cut clock), keeping anything already written."""
    vis = json.load(open(f"{project}/visuals.json"))
    words = json.load(open(f"{project}/work/cut_words.json")) if os.path.exists(f"{project}/work/cut_words.json") else []
    lines = []
    for sl in vis.get("slots", []):
        if not isinstance(sl, dict):
            continue
        under = ctxmod.join_my(" ".join(w["w"] for w in words if w["e"] > float(sl["t0"]) and w["s"] < float(sl["t1"])))
        lines.append((sl["id"], sl.get("line") or under))
    out = skeleton_lines(lines, load(project))
    for sl in vis.get("slots", []):          # the slot's start: the picture lands on its words (refine `at` to the word)
        if isinstance(sl, dict) and out["slots"].get(str(sl["id"]), {}).get("at") is None:
            out["slots"][str(sl["id"])]["at"] = round(float(sl["t0"]), 2)
    if write:
        json.dump(out, open(path_for(project), "w", encoding="utf-8"), indent=1, ensure_ascii=False)
    return out


def check_slot(sid, s):
    """Problems with one slot's brief ([] = it searches by meaning)."""
    bad = []
    line, means = s.get("line") or "", (s.get("means") or "").strip()
    show, nots = [x for x in s.get("show") or [] if str(x).strip()], [x for x in s.get("not") or [] if str(x).strip()]
    lw = content(line)
    if len(means.split()) < 4:
        bad.append(f"{sid}: write `means`: what this line means in this video, in a full sentence")
    elif not (content(means) - lw):
        bad.append(f"{sid}: `means` only repeats the line: say what it means here (who 'they' are, what 'it' is)")
    elif PRONOUN.search(line) and len(content(means) - lw) < 2:
        bad.append(f"{sid}: the line says '{PRONOUN.search(line).group(0)}': `means` must name who or what that is")
    if not 2 <= len(show) <= 4:
        bad.append(f"{sid}: give 2-4 `show` ideas (each a picture of the MEANING), not {len(show)}")
    for x in show:
        cw = content(x)
        if len(str(x).split()) < 3:
            bad.append(f"{sid}: show '{x}' is too short: describe a picture in a phrase")
        elif cw and cw <= lw:
            bad.append(f"{sid}: show '{x}' says the line's words back: show what it MEANS")
    low = line.lower()
    slang = [k for k in SLANG if re.search(rf"\b{re.escape(k)}\b", low)]
    if slang and not nots:
        bad.append(f"{sid}: '{slang[0]}' has an everyday meaning ({SLANG[slang[0]]}): put that literal reading in `not`")
    if (s.get("role") or "") not in ROLES:
        bad.append(f"{sid}: `role` must be one of {', '.join(ROLES)}")
    says = (s.get("says") or "").strip()
    if not says:
        bad.append(f"{sid}: write `says`: the exact words of the line this picture tells (show and tell: it lands on them)")
    elif content(says) and not content(says) <= (lw | content(s.get("prev") or "") | content(s.get("next") or "")):
        bad.append(f"{sid}: `says` '{says}' is not words of the line: copy the words this picture tells")
    if s.get("at") is not None and not isinstance(s.get("at"), (int, float)):
        bad.append(f"{sid}: `at` is the time (seconds) its words start")
    looks = s.get("looks") or []
    if not 1 <= len(looks) <= 3 or any(k not in LOOK_NAMES for k in looks):
        bad.append(f"{sid}: pick 1-3 `looks` tags from {', '.join(LOOK_NAMES)} (how the picture should look)")
    if not (s.get("feeling") or "").strip():
        bad.append(f"{sid}: write `feeling` (the moment's mood and energy: music, sound and motion read it)")
    own = (s.get("own_footage") or "").strip() if isinstance(s.get("own_footage"), str) else ""
    if s.get("own_footage") and (len(own.split()) < 4 or not FIRST_PERSON.search(says + " " + line)):
        bad.append(f"{sid}: `own_footage` is only for a line that talks about the creator's own life or work (I, my, me ...): "
                   f"say why in a sentence, or drop it (the creator's own B-roll is never used otherwise)")
    find, inside = s.get("find"), [x for x in s.get("inside") or [] if isinstance(x, dict)]
    video = VIDEO_CUE.search(says or line)
    if video and not s.get("own_footage"):
        for x in show:
            if GEAR.search(str(x)):
                bad.append(f"{sid}: show '{x}' is filming gear, not the video: '{video.group(0)}' is shown by REAL videos of "
                           f"that kind (their covers / thumbnails): set `find` and fetch them with tools/real_covers.py")
                break
        if not (isinstance(find, dict) and (find.get("q") or "").strip()) and not any(x.get("find") for x in inside) \
                and len((s.get("find_why") or "").split()) < 4:
            bad.append(f"{sid}: the line talks about '{video.group(0)}': show real videos of that kind, not a stock photo. Set "
                       f"`find`: {{\"q\": \"<what to search, by meaning>\", \"shorts\": true|false, \"min_views\": N}} "
                       f"(or `inside` entries with `find`; or `find_why` when a diagram tells it better: a step chip, a counter)")
    if (s.get("role") or "") == "proof" and not s.get("own_footage") and (
            (isinstance(find, dict) and (find.get("q") or "").strip()) or any(x.get("find") for x in inside)):
        said = f"{says} {line}"
        mine = SELF.search(said) or SELF_MEANS.search(f"{said} {means}")
        why = s.get("find_why") or ""
        if mine and RESULTS.search(f"{said} {means}") and not HIS_CLIENTS.search(why) and not AS_EXAMPLES.search(why):
            bad.append(f"{sid}: a proof line about the creator's OWN results ('{(says or line)[:60]}'): real covers of other "
                       f"people's videos are not his proof and read as his clients. Show his own results (`own_footage`: his "
                       f"analytics, his clients' real videos), say in `find_why` that these ARE his clients' videos, or show "
                       f"them as plain examples, labelled as such (`find_why`: \"examples, labelled 'Examples' on screen, not his results\")")
    if any(UI_CUE.search(str(x)) for x in show) and not inside:
        bad.append(f"{sid}: a `show` idea is an interface that holds pictures: list what each picture in it IS in `inside` "
                   f"([{{\"is\": \"the viral reel\", \"show\": \"a real ... with millions of views\", \"find\": \"...\"}}]): "
                   f"never fill it with stand-in photos")
    for x in inside:
        sh = str(x.get("show") or "")
        if len((x.get("is") or "").split()) < 2 or len(sh.split()) < 3:
            bad.append(f"{sid}: each `inside` entry needs `is` (what the tile is) and `show` (the real picture, in a phrase)")
        elif content(sh) <= GENERIC or GEAR.search(sh):
            bad.append(f"{sid}: inside '{x.get('is')}' shows '{sh}': a stand-in, not the thing. Say the real picture it is")
    mode = (s.get("mode") or "").strip()
    if mode not in MODES:
        bad.append(f"{sid}: pick `mode`: real (the actual thing or example), proof (a real screenshot of it: an ads "
                   f"dashboard, the study, analytics) or metaphor (stands for an abstract idea no real thing shows better)")
    else:
        cue = PROOF_CUE.search(says or line)
        if cue and mode != "proof" and len((s.get("mode_why") or "").split()) < 4:
            bad.append(f"{sid}: '{cue.group(0)}' lives on a screen: show the real one (mode proof: e.g. an ads dashboard, "
                       f"the study page, the analytics), or write `mode_why`: why a {mode} picture tells it better here")
    # the Keyframes layer (the owner 2026-11-13): the viewer's question, the real thing, the sound-off test, what changes
    if len((s.get("question") or "").split()) < 3:
        bad.append(f"{sid}: write `question`: the viewer's question this moment answers (Keyframes plans each line from it)")
    thing = (s.get("thing") or "").strip()
    tw = content(thing)
    if len(thing.split()) < 2 or not tw:
        bad.append(f"{sid}: write `thing`: the REAL thing this line is about, concrete, with parts you could photograph "
                   f"(\"the Meta Ads Manager campaign table\", not \"ads\")")
    elif tw <= {_stem(w) for w in VAGUE_THING}:
        bad.append(f"{sid}: `thing` '{thing}' is a word or a mood, not a thing: name the real object, screen or place it is")
    elif VIDEO_CUE.search(thing) and not s.get("own_footage") and not (isinstance(s.get("find"), dict) and (s["find"].get("q") or "").strip()) \
            and not any(isinstance(x, dict) and x.get("find") for x in s.get("inside") or []) and len((s.get("find_why") or "").split()) < 4:
        bad.append(f"{sid}: the `thing` is a video ('{thing}'): show REAL ones, set `find` and fetch them with tools/real_covers.py "
                   f"(a photo hunt reads 'shorts' and 'reels' as clothing and film reels)")
    elif mode in ("real", "proof") and show and not any(content(x) & tw for x in show):
        bad.append(f"{sid}: no `show` idea shows the `thing` ('{thing}'): a {mode} slot shows the real thing itself")
    if len((s.get("understand") or "").split()) < 5:
        bad.append(f"{sid}: write `understand`: the sound-off test, what a stranger gets from the picture alone, as a sentence")
    if mode == "metaphor" and len((s.get("mode_why") or "").split()) < 4:
        bad.append(f"{sid}: a metaphor needs `mode_why`: why no real thing or screen says it better (never a metaphor where a real thing exists)")
    ch = s.get("change")
    moves = CHANGE_CUE.search(says or line)
    if isinstance(ch, dict) and any((ch.get(k) or "").strip() for k in ("before", "action", "after")):
        miss = [k for k in ("before", "action", "after") if len((ch.get(k) or "").split()) < 2]
        if miss:
            bad.append(f"{sid}: `change` needs {', '.join(miss)}: the state on screen, what happens to that same thing, how it ends")
    elif moves and len((s.get("change_why") or "").split()) < 4:
        bad.append(f"{sid}: the line moves something ('{moves.group(0)}'): write `change` {{\"before\", \"action\", \"after\"}} "
                   f"(what happens to the thing on screen, landing on `says`), or `change_why` when the picture holds still on purpose")
    return bad


def critic(brief):
    """The Keyframes critic pass over the whole brief: a hero repeated across beats, a thread nobody follows."""
    bad, slots = [], (brief or {}).get("slots") or {}
    thread = content(brief.get("thread") or "")
    seen = {}
    for sid, s in slots.items():
        tw = frozenset(content(s.get("thing") or ""))
        if not tw or (thread and tw <= thread) or s.get("same"):
            continue
        beat = s.get("beat") or sid
        for (osid, obeat), ow in seen.items():
            if obeat != beat and tw == ow:
                bad.append(f"{sid}: `thing` repeats {osid}'s hero ('{s.get('thing')}'): every idea gets a NEW main picture "
                           f"(Keyframes). Make it the `thread`, mark `same`: true on purpose, or find this line's own real thing")
                break
        seen[(sid, beat)] = tw
    return bad


def check(brief, need=None):
    """All problems with a brief; need = slot ids that must be there."""
    if not brief:
        return ["no meaning brief: write meaning.json first (brain meaning skeleton <project>, then fill it)"]
    bad = []
    if len((brief.get("topic") or "").split()) < 4:
        bad.append("write `topic`: what the whole video is about and who it's for, in a sentence")
    if len((brief.get("story") or "").split()) < 12:
        bad.append("write `story`: read the whole script first, then say what the video argues and how it unfolds (2+ sentences)")
    if len((brief.get("plan") or "").split()) < 12:
        bad.append("write `plan`: how the pictures run through the whole video (which part breaks down which subject, what recurs, where general pictures mix in)")
    subs = brief.get("subjects")
    if not isinstance(subs, list):
        bad.append("write `subjects`: every specific person, brand, place or example the video talks about, each with `show_as` ([] if none)")
        subs = []
    names = {}
    for x in subs:
        x = x if isinstance(x, dict) else {"name": str(x)}
        if not (x.get("show_as") or "").strip():
            bad.append(f"subject {x.get('name')}: write `show_as` (the real pictures that break them down)")
        for n in [x.get("name")] + list(x.get("aka") or []):
            if n: names[n.lower()] = x.get("name")
    slots = brief.get("slots") or {}
    for sid, s in slots.items():
        nm = {str(n).lower() for n in s.get("named") or []}
        for n, main in names.items():
            if re.search(rf"\b{re.escape(n)}\b", (s.get("line") or "").lower()) and n not in nm and main.lower() not in nm:
                bad.append(f"{sid}: the line names {main}: put them in `named` and show the real one")
        for n in nm:
            if names and n not in names or (not names and nm):
                bad.append(f"{sid}: `named` {n!r} is not in `subjects`: plan the whole video first, then pick")
                break
    for sid in need or []:
        if str(sid) not in slots:
            bad.append(f"{sid}: no brief for this slot")
    if brief.get("wrong_picture") is None:
        bad.append("write `wrong_picture`: what the viewer wrongly believes before watching, in a few words (\"\" when the video breaks nothing)")
    if brief.get("thread") is None:
        bad.append("write `thread`: one real thing that may recur small through the video (\"\" for none)")
    for sid, s in slots.items():
        bad += check_slot(sid, s)
    return bad + critic(brief)


HOW = ("Write the meaning first (the owner 2026-11-09: match by meaning, not keywords): "
       "`brain meaning skeleton <project>` writes meaning.json with the whole script and every slot's line; read the script, "
       "write story, subjects and plan for the WHOLE video first, then fill topic, means, role, feeling, "
       "the Keyframes layer (wrong_picture and thread for the video; per slot question, thing = the real thing, understand = the sound-off test, change = before/action/after when the line moves something), 2-4 show ideas, the literal `not`, `says` (the words it tells), `at`, 1-3 `looks` tags and `mode` (real, proof or metaphor: ads get the ads dashboard) for each (one slot per picture); a line about videos, reels or formats gets `find` (real videos of that kind, tools/real_covers.py) and an interface full of pictures gets `inside` (what each picture IS), then `brain meaning check <project>`.")
