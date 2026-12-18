#!/usr/bin/env python3
"""sound_pairs.py: the owner's default sound for every Clyp edit (2026-11-08, after an A/B test on raw yap 2: "sky tan sound
rule is better", then "Yes, make default"). Skytan's rules (AURAi research/skytan-study-2026-11-08.md section 5): every kind of
motion gets its own sound, about half the motions stay silent, camera moves are silent, one sound per group, sounds sit
3 dB under the voice, the music has moves (beat in, low end out before the reveal, a lift after it, out under the payoff).

  sound_pairs.py plan <project> [--events f] [--sfxjson f] [--reveal t] [--payoff t] [--out work/sound-plan.json]
      Drafts the cue list from the build's events (what lands when), the cut's words (steps, numbers) and, for kit builds,
      the kit's sfx.json. Prints every cue with its reason. Read it, fix it (the reveal and payoff are yours to pick), save.
  sound_pairs.py mix <project> --video <render with NO sound effects and NO music> --out <file>
                 [--plan work/sound-plan.json] [--song <file> --start s] [--events f]
      Mixes voice + cues + music into <out> (picture copied). Honours choices.json sound (sfx off, music off, sound.mix,
      voiceRaw), every sent/done mix, sfx-mute and sfx-add edit, and live-sound.json (mute = whole tracks left out). Writes <out-dir>/<out-stem>.events.json (the events with
      one "sfx" record per cue, for studio_finish --events), review/mix_applied.json and review/music.json, and review/stems/
      (voice, sfx, music apart + the pause map) for the Edit tab's live mixer. --stems-only writes just the stems.
      A plan may carry "music": {"flat": true (no quiet intro), "holes": [[t, seconds], ...] (the bed drops out), "hardEnd":
      true (stops with the picture, no 1.5 s fade), "under": dB the bed's mean sits under the voice (default 15), "beatIn": s
      (the quiet intro ends here, default 2-3 s), "introDrop": dB the intro sits under the bed (default 8), "rise": seconds the
      bed takes to come up at beatIn (default 0.3)}: a template's own shape (modern-classic-talking-head's and b-roll-voiceover's
      sound_plan.py).
      Without it nothing changes. A plan cue may also carry its own "under" (dB its peak sits under the voice's mean),
      "heard" (seconds kept) and "anchor" ("start" | "peak": the loudest moment lands on t), for quiet cut sounds
      (modern-classic-talking-head's swish / thud / tick). Cues without them mix as before.
  sound_pairs.py stemcheck <project> [<render>]
      After studio_finish: saves the gain that lines the stems up with the finished video (the live mixer uses it).
  sound_pairs.py livecues <project>
      For stems made before 2026-11-10: adds each sound effect's own file, time and level and the music's moves to
      review/stems/stems.json, so the Edit tab can drop, move or swap one sound, or swap the song, and play it live.
  sound_pairs.py bake <project>
      The creator's live sound (Clyp's Edit tab, live-sound.json) into the video with no new picture: the mix again on the
      same no-sound render (the arguments the last mix saved in stems.json), the new sound put on the preview, then stemcheck.
  sound_pairs.py choices [<kind>] [--pool p] [--new]
      The library sounds that fit each cue kind (library/sfx/sfx-roles.json pools, the 2026-11-21 Drive pack included), with
      where each one peaks. To give one cue a better sound than its kind's rotation, put the file on that cue in
      work/sound-plan.json with its "why" (what is on screen at that word): {"t": .., "kind": .., "file": "<path>",
      "anchor": "peak" | "start", "why": ".."}. The printed anchor keeps the sound on its word: "peak" when the file's loudest
      moment comes late (whooshes, risers, power-downs), so the peak lands on t. --new lists only the Drive pack (ds-*).
  sound_pairs.py songcheck <song> [--start s]
      FAILs a song whose beat clicks under a voice (the owner 2026-11-08: "im hearing that clicking sound every sec").

Nothing in the engine's pack is changed or read-modified; this only replaces which sounds are laid under the picture."""
import json, os, re, subprocess, sys
import numpy as np

PKG = "@@CLYP_HOME@@"; SFX = f"{PKG}/library/sfx"
HOME = os.path.expanduser(os.environ.get("STUDIO_HOME", f"{PKG}/.studio-data")); SR = 48000
# kind: (file, dB under the voice mean, longest heard s, anchor, priority when the density cap drops cues)
# the owner 2026-11-08 after hearing it: "the background music is abit too low, and the sound effect as well. make abit higher":
# every sound 3 dB up from the first version (sounds 3 dB under the voice mean, music 15 dB under). Each kind rotates through
# a few files from our imported library (library/sfx), so a repeated motion never plays the identical sound twice running.
# kind: ([files], dB under the voice mean, longest heard s, anchor, priority when the density cap drops cues, what)
KINDS = {
    "slide":   (["whoosh-medium-1s.wav", "whoosh-soft.wav", "whoosh-short.wav"], 3, .6, "start", 3, "a card or screen slides or morphs in: soft air swoosh"),
    "pop":     (["notification-1.wav", "check-mark.wav", "select-1.wav"], 3, .5, "start", 1, "a pill, label or verdict appears: tonal pop"),
    "tick":    (["key-press.wav", "select-2.wav", "clock-tick.wav"], 3, .15, "start", 2, "a list row lands: bright tick"),
    "line":    (["select-2.wav", "clock-tick.wav"], 5, .12, "start", 0, "a document writes a line: a quieter tick, the first sound dropped when there are too many"),
    "count":   (["coins-clink-sequence.wav", "calculator-keys.wav"], 5, .5, "start", 4, "a number counts on screen: short tick train"),
    "section": (["success-chime.wav", "success-bell.wav"], 3, 1.2, "start", 5, "a new step or section opens: soft chime, 80 ms before the word"),
    "reveal":  (["sweep-long.wav"], 5, 1.2, "peak", 6, "the ONE big reveal: a rising sweep peaking on the reveal frame"),
    "payoff":  (["bell-ding.wav"], 2, 1.6, "start", 7, "the final payoff or verdict: bell ding, music pulled out under it"),
}
MUSIC_UNDER = 15                     # the music bed's mean, dB under the voice's mean (was 19, the owner: "a bit too low")
MAX_PER_MIN, MIN_GAP, MAX_SECTIONS = 24, 0.3, 3
SAME_GAP = 0.8                       # the same kind of sound again within this = the same group, or a repeat: dropped (the owner 2026-11-23)
a = sys.argv[1:]
opt = lambda k, d=None: a[a.index(k) + 1] if k in a and a.index(k) + 1 < len(a) else d
if "--song" in a and a.index("--song") + 1 < len(a):      # a relative song path: from here, else from the Clyp folder; always kept absolute
    _i = a.index("--song") + 1; _s = os.path.expanduser(a[_i])
    if not os.path.isabs(_s): _s = next((os.path.abspath(c) for c in (_s, f"{PKG}/{_s}") if os.path.exists(c)), os.path.abspath(_s))
    a[_i] = _s
rd = lambda f, d=None: json.load(open(f)) if f and os.path.exists(f) else d
db = lambda x: 10 ** (x / 20)
rms_db = lambda x: 20 * np.log10(np.sqrt(np.mean(x ** 2)) + 1e-12)
peak_db = lambda x: 20 * np.log10(np.max(np.abs(x)) + 1e-12)

def load(f, start=0.0, dur=None, af=None, ch=2):
    cmd = ["ffmpeg", "-v", "error", "-ss", str(start)] + (["-t", str(dur)] if dur else []) + ["-i", f] + (["-af", af] if af else []) + ["-ac", str(ch), "-ar", str(SR), "-f", "f32le", "-"]
    x = np.frombuffer(subprocess.run(cmd, capture_output=True, check=True).stdout, np.float32)
    return x.reshape(-1, ch).copy() if ch > 1 else x.copy()

def project(p):
    P = p if os.path.isfile(os.path.join(p, "project.json")) else os.path.join(HOME, "projects", p)
    if not os.path.isfile(f"{P}/project.json"): sys.exit("not a Studio project: " + p)
    return P

def clicky(song, start=0.0):
    """sharp high hits a second over 60 s: a beat that clicks through under a voice (Memory Reboot measured 1.89, Blade Runner 2049 0.92)"""
    x = load(song, start, 60, af="highpass=f=3500", ch=1); w = int(.01 * SR); m = len(x) // w
    e = 10 * np.log10((x[:m * w].reshape(m, w) ** 2).mean(1) + 1e-12); d = np.diff(e)
    hits = sum(1 for i in range(1, len(d) - 1) if d[i] > 9 and d[i] >= d[i - 1] and d[i] >= d[i + 1]) / (m * .01)
    full = load(song, start, 60, ch=1); share = rms_db(x) - rms_db(full)
    return hits, share

# which library pools (sfx-roles.json) suit each cue kind: what the mixer may play there when a cue names its own file
KIND_POOLS = {"slide": ["whoosh", "card-land", "transform"], "pop": ["popup", "tap", "notify", "ui-toggle", "negative", "glitch", "shutter", "money", "paper", "foley", "vocal"],
              "tick": ["list-tick", "tap"], "line": ["list-tick", "typing"], "count": ["counter"], "section": ["correct", "tone"],
              "reveal": ["riser", "thump"], "payoff": ["correct", "thump"], "drop": ["drop", "negative"]}

# the AUTOMATIC pick per cue kind (the owner 2026-11-21: "make sure our editing system is using our new latest install sfx/sound as well
# not just using old one"). Each kind rotates through its role pools in library/sfx/sfx-roles.json: the newest sounds first
# (the Drive pack, ds-*), then the proven files the kind always had, then the rest of the pool, so a repeated motion never plays
# the identical sound twice running and a new pack is heard without anyone naming its files. A proven file keeps its kind's level;
# a pool file plays at its pool's under_voice_db; every file lands on its word by its own peak (a late-peaking sound peaks on t).
# Whoosh, swish and riser pools stay out unless the reference uses them (memory feedback_premium_sfx_no_whoosh, 2026-10-30:
# "those make it really cheap"): work/sound-plan.json "whoosh": true, or work/template-study.md's "REFERENCE SFX:" line naming one.
AUTO_POOLS = {"slide": ["card-land", "transform"], "pop": ["popup", "tap"], "tick": ["list-tick"], "line": ["list-tick"], "count": ["counter"],
              "section": ["correct", "tone"], "reveal": ["thump"], "payoff": ["correct"]}
WHOOSH_POOLS = {"slide": ["whoosh"], "reveal": ["riser"]}
NOT_AUTO = {"crash", "demolition", "break", "boom"}     # too big for a generic cue: kept for a cue that names its file
SWELL = ("whoosh", "riser", "drop", "transform")
_ROT, _PEAK = {}, {}
def whoosh_ok(P, pl):
    if (pl or {}).get("whoosh") is True: return True
    try:
        for ln in open(f"{P}/work/template-study.md", encoding="utf-8"):
            if ln.strip().upper().startswith("REFERENCE SFX:"): return bool(re.search(r"whoosh|swoosh|swish|riser", ln, re.I)) and not re.search(r"\b(no|none|never)\b[^.]*\b(whoosh|swoosh|swish)", ln, re.I)
    except OSError: pass
    return False
def peak_at(f):
    if f not in _PEAK:
        try: x = load(f, 0, 8, ch=1); env = np.convolve(np.abs(x), np.ones(480) / 480, "same") if len(x) else np.zeros(1); _PEAK[f] = float(np.argmax(env)) / SR
        except Exception: _PEAK[f] = 0.0
    return _PEAK[f]
_FL = None
def filelevels():
    """{file name: {"under", "heard", "anchor"}} for the sounds whose pool counts in loudness (sfx-roles.json "level": "loudness",
    the meme pack). Their own level and full length win wherever they play, a sound picked or swapped by hand in the Edit tab
    included: with the cue kind's level a meme sound landed ~13 LU under the voice (the owner 2026-11-29: "Yes, fix the mixer")."""
    global _FL
    if _FL is None:
        _FL = {}
        for pv in ((rd(f"{SFX}/sfx-roles.json", {}) or {}).get("pools", {}) or {}).values():
            if not isinstance(pv, dict) or pv.get("level") != "loudness": continue
            for x in pv.get("files", []):
                n, u = x.get("name"), x.get("cue_under")
                if n and isinstance(u, (int, float)): _FL[n] = {"under": float(u), "heard": float(x.get("dur") or 2.0), "anchor": "start"}
    return _FL
# the owner 2026-11-29: "make sure the edit system doesn't put those meme sounds randomly, only if it's needed, like awkward, funny
# moments". A meme sound is never an automatic pick (AUTO_POOLS, KEY_POOLS and the kits have none). A plan or draft that names
# one must say the moment on the cue's "why" (MEME_WHY), and two sit at least MEME_GAP s apart (meme-sfx.md: one per joke, 3-5 s).
# Otherwise it is left out, with the reason printed. A sound the creator picked or added by hand always plays.
MEME_WHY = re.compile(r"funn|joke|laugh|\blol\b|punch ?line|awkward|cringe|silence|deadpan|\bfail|mistake|oops|blunder|shock|surpris|twist|"
                      r"reveal|scare|gross|disgust|\bwin\b|winn|clutch|victory|roast|dumb|stupid|silly|bruh|wtf|meme|freeze|sarcas|iron(y|ic)|"
                      r"embarrass|caught|exposed|plot|unexpected|ridiculous|absurd|chaos|rage|tension|suspense|dramatic", re.I)
MEME_GAP = 3.0
def is_meme(f): return bool(f) and os.path.basename(str(f)) in filelevels()
def meme_gate(cues, by_hand=lambda c: False):
    """the cues kept: a planned meme sound needs its funny/awkward moment named and MEME_GAP s to the next meme sound"""
    hand = [c["t"] for c in cues if is_meme(c.get("file")) and by_hand(c)]; kept, last = [], []
    for c in sorted(cues, key=lambda c: c["t"]):
        if is_meme(c.get("file")) and not by_hand(c):
            n = os.path.basename(str(c["file"]))
            if not MEME_WHY.search(str(c.get("why") or "")): print(f"meme sound {n} at {c['t']:.2f}: left out, its cue does not say the funny or awkward moment it lands on"); continue
            if any(abs(c["t"] - t) < MEME_GAP for t in hand + last): print(f"meme sound {n} at {c['t']:.2f}: left out, under {MEME_GAP:g} s from another meme sound"); continue
            last.append(c["t"])
        kept.append(c)
    return kept
def rotation(kind, allow_whoosh=False):
    """[(file, under dB, anchor or None = the kind's)] for a cue kind: new pack first, then the kind's proven files, then the pool"""
    key = (kind, allow_whoosh)
    if key in _ROT: return _ROT[key]
    fs0, under0, heard0, anchor0, _, _ = KINDS.get(kind, KINDS["pop"]); pools = (rd(f"{SFX}/sfx-roles.json", {}) or {}).get("pools", {})
    names = AUTO_POOLS.get(kind, []) + (WHOOSH_POOLS.get(kind, []) if allow_whoosh else [])
    banned = lambda n: not allow_whoosh and re.search(r"whoosh|swoosh|swish|riser|downlift", n, re.I)
    pool = []
    for pn in names:
        pv = pools.get(pn) or {}; u = pv.get("under_voice_db")
        for x in pv.get("files", []):
            n = x.get("name") or ""
            if n and os.path.exists(f"{SFX}/{n}") and not banned(n) and not (set(x.get("tags") or []) & NOT_AUTO) and n not in [p[0] for p in pool]:
                pool.append((n, float(u) if isinstance(u, (int, float)) else under0, pn))
    new = [p for p in pool if p[0].startswith("ds-")]
    proven = [(n, under0, None) for n in fs0 if os.path.exists(f"{SFX}/{n}") and not banned(n)]
    rest = [p for p in pool if not p[0].startswith("ds-") and p[0] not in fs0]
    out, late = [], []
    for n, u, pn in new + proven + rest:
        f = f"{SFX}/{n}"
        if pn is None: out.append((f, u, None)); continue                               # a proven file: its kind's anchor, as always
        pk = peak_at(f); anc = "peak" if pk > .12 and (pn in SWELL or pk < .8) else "start"
        # the owner 2026-11-27 ("new sounds first"): a sound only takes its turn when its loud part is inside what the cue keeps, so it
        # lands on the word: a start-anchored file must peak within the first 60 % of the kind's heard length. The rest wait at
        # the back of the line (still offered as suggestions and in the library).
        (out if anc == "peak" or pk <= heard0 * .6 else late).append((f, u, anc))
    out += late
    if not out: out = [(f"{SFX}/{n}", under0, None) for n in fs0]                       # nothing usable in the pools: the old rotation
    _ROT[key] = out; return out

# Suggestions (the owner 2026-11-27: "give us a suggeston varaiton of sound effect that it use, so that we can pick the ones taht we like,
# or choose our own from libary, like we do on visual"): every sound the mix places gets Claude's reason and 2-3 alternatives,
# saved in review/stems/stems.json "suggest" for the Edit tab's "Change this sound". A template's own kit comes first (its other
# versions of the same sound), then the library groups the moment's words point at, then the kind's own groups, new Drive sounds
# (ds-*) before older ones. Only sounds whose loud part is inside what the cue keeps, so a pick still lands on the word.
KEY_POOLS = [(r"phone|notif|message|\bdms?\b|comment|inbox|text me", "notify"), (r"photo|camera|picture|snap|screenshot|flash", "shutter"),
             (r"wrong|mistake|fail|error|declin|\bred x\b", "negative"), (r"correct|right answer|\bwin|check ?mark|approve|\bdone\b", "correct"),
             (r"\bcash|coins?\b|money|\$|dollar", "money"), (r"typ(e|es|ed|ing)\b|keyboard|search bar", "typing"), (r"paper|page|note|document|letter", "paper"),
             (r"glitch|flicker", "glitch"), (r"\bcount(s|ing|er)?\b|percent|%|\bgraphs?\b|\bcharts?\b|\bnumbers?\b", "counter"), (r"lock|toggle|switch|button", "ui-toggle"),
             (r"card|lands|settles|panel|photo snaps|snaps on", "card-land")]
def suggest(c, f, kind, k, allow_whoosh=False):
    _, _, heard, anchor, _, _ = KINDS.get(kind, KINDS["pop"]); heard = max(heard, float(c.get("heard") or 0)); anchor = c.get("anchor", anchor)   # a swapped sound plays at its kind's own length
    pools =(rd(f"{SFX}/sfx-roles.json", {}) or {}).get("pools", {}); why = str(c.get("why") or ""); out, seen = [], {os.path.realpath(f)}
    fits = lambda x: anchor == "peak" or peak_at(x) <= heard * .6
    banned = lambda n: not allow_whoosh and re.search(r"whoosh|swoosh|swish|riser|downlift", n, re.I)
    def add(x, reason, src):
        r = os.path.realpath(x)
        if r in seen or not os.path.exists(x) or not fits(x): return
        seen.add(r); out.append({"file": x, "name": os.path.splitext(os.path.basename(x))[0], "why": reason, "src": src, **({"new": True} if os.path.basename(x).startswith("ds-") else {})})
    if not os.path.realpath(f).startswith(os.path.realpath(SFX)):                    # a template's own kit: its other versions first
        d = os.path.dirname(f); stem = re.sub(r"[-_ ]?\d+$", "", os.path.splitext(os.path.basename(f))[0])
        tpl = (re.search(r"/skills/([^/]+)/", f) or [None, "this template"])[1]
        try: sib = sorted(x for x in os.listdir(d) if x.lower().endswith(".wav") and re.sub(r"[-_ ]?\d+$", "", os.path.splitext(x)[0]) == stem)
        except OSError: sib = []
        for x in [x for x in sib if os.path.realpath(os.path.join(d, x)) not in seen][:1]: add(os.path.join(d, x), f"another version of this style's own {stem}", "kit")
    said = [pn for rx, pn in KEY_POOLS if re.search(rx, why, re.I)]                    # groups the moment's own words point at come first
    news, old = [], []
    for grp in (said, AUTO_POOLS.get(kind, []) + (WHOOSH_POOLS.get(kind, []) if allow_whoosh else [])):
        gn, go = [], []
        for pn in dict.fromkeys(grp):
            pv = pools.get(pn) or {}; what = re.split(r" \(|; |: ", pv.get("what") or pn)[0]
            for x in pv.get("files", []):
                n = x.get("name")
                if n and not banned(n) and not (set(x.get("tags") or []) & NOT_AUTO) and fits(f"{SFX}/{n}"):
                    (gn if n.startswith("ds-") else go).append((n, what, pn))
        rot = lambda L: L[k % len(L):] + L[: k % len(L)] if L else L                   # neighbours of the same kind get different suggestions
        news.append(rot(gn)); old += rot(go)
    new = [x for pair in __import__("itertools").zip_longest(*news) for x in pair if x]     # the moment's own group and the kind's, taken in turn
    for n, what, pn in new[:2] + old + new[2:]:                                        # up to two new Drive sounds, then the older library
        if len(out) >= 3: break
        add(f"{SFX}/{n}", what, pn)
    return out[:3]

# The Visuals step's Sound tab (the owner 2026-11-27: "make anoter tab ( sound ) then we can switch and pick the soudn effect we want
# to use on those moemt" ... "that proces on the visual tab shold come first"): every sound moment with Claude's pick, 2-3 other
# sounds and the creator's own, BEFORE the preview is built. Before a build the moments are a draft: work/sound-draft.json when
# Claude wrote one from the template's playbook ({"moments": [{"t", "kind", "why"}]}, e.g. a type card lands on every line),
# else one per picture or graphic on the Visuals step and the hook. After a build they are the real sounds (stems.json cues).
# The creator's picks are saved in choices.json "sfxPicks" ({id: {t, file, name, kind}}) and `mix` plays each on the built
# sound nearest its time (within 0.4 s); a later build may add small sounds the draft did not list (they keep Claude's pick).
def words_at(P, t, n=9):
    W = rd(f"{P}/work/cut_words.json", []) or []
    near = [w for w in W if isinstance(w, dict) and w.get("s") is not None and t - .25 <= float(w["s"]) <= t + 2.2][:n]
    return " ".join(str(w.get("w", "")).strip() for w in near).strip()
KIT_NAMES = {"pop": r"pop|pluck|tap|click|blip", "tick": r"tick|click", "line": r"tick|click|highlight|pen", "count": r"tick|count|coin",
             "slide": r"whoosh|swoosh|swish|slide", "section": r"chime|ding|bell", "reveal": r"riser|rise|boom", "payoff": r"ding|bell|chime"}
def kit_pick(style, kind, k=0):
    """the template's own sound for this kind (its kit in skills/<style>/assets/sfx), its versions in turn; None = no kit"""
    d = f"{PKG}/.claude/skills/{style}/assets/sfx" if style else ""
    try: fs = sorted(x for x in os.listdir(d) if x.lower().endswith(".wav"))
    except OSError: return None
    for wd in KIT_NAMES.get(kind, "pop").split("|"):                                      # the first word that names a kit file wins
        hit = [x for x in fs if re.search(wd, x, re.I)]
        if hit: return os.path.join(d, hit[k % len(hit)])
    return None
def moments(P):
    pl = rd(f"{P}/work/sound-plan.json") or {}; st = rd(f"{P}/review/stems/stems.json") or {}; ch = rd(f"{P}/choices.json", {}) or {}
    W = whoosh_ok(P, pl); style = ch.get("style") if isinstance(ch.get("style"), str) else (ch.get("style") or {}).get("id") if isinstance(ch.get("style"), dict) else None
    out = []; seen = {}
    if st.get("cues"):                                                                   # built: the real sounds of the preview
        sug = {round(x["t0"], 2): x for x in st.get("suggest") or []}
        for c in sorted(st["cues"], key=lambda c: c["t0"]):
            k = seen[c["kind"]] = seen.get(c["kind"], -1) + 1
            x = sug.get(round(c["t0"], 2))
            if not x:
                pc = min(pl.get("cues") or [{}], key=lambda p: abs(p.get("t", -99) - c["t0"])) if pl.get("cues") else {}
                pc = pc if abs(pc.get("t", -99) - c["t0"]) < .35 else {}
                x = {"t0": c["t0"], "kind": c["kind"], "file": c["file"], "why": pc.get("why") or KINDS.get(c["kind"], KINDS["pop"])[5], "opts": suggest(pc, c["file"], c["kind"], k, W)}
            out.append({"id": f"c{c['t0']:.3f}", "t": round(c["t0"], 3), "kind": c["kind"], "file": x["file"], "why": x["why"], "opts": x["opts"], "line": words_at(P, c["t0"])})
        phase = "built"
    else:                                                                                # before a build: Claude's draft, else the pictures + the hook
        dr = (rd(f"{P}/work/sound-draft.json") or {}).get("moments")
        if not dr:
            dr = [{"t": .1, "kind": "pop", "why": "the hook appears on the first frame"}]
            for v in (rd(f"{P}/visuals.json") or {}).get("slots") or []:
                if isinstance(v.get("t0"), (int, float)):
                    dr.append({"t": float(v["t0"]), "kind": "slide" if v.get("kind") in ("b-roll", "broll", "video") else "pop",
                               "why": f"{'a picture' if v.get('kind') in ('b-roll', 'broll', 'video', 'photo', 'picture') else 'a graphic'} lands: {v.get('label') or v.get('line') or ''}".strip(), "line": v.get("line")})
        last = {}; dr = [m for m in dr if isinstance(m, dict) and isinstance(m.get("t"), (int, float))]
        ok = {id(m) for m in meme_gate(dr)}                                              # a drafted meme sound with no funny/awkward moment: the kind's own sound instead
        dr = [m if not (is_meme(m.get("file")) and id(m) not in ok) else {k: v for k, v in m.items() if k != "file"} for m in dr]
        for m in sorted(dr, key=lambda m: m["t"]):
            kind = m.get("kind") if m.get("kind") in KINDS else "pop"
            if kind in last and m["t"] - last[kind] < SAME_GAP: continue
            last[kind] = m["t"]; k = seen[kind] = seen.get(kind, -1) + 1
            f = m.get("file") if m.get("file") and os.path.exists(str(m.get("file"))) else kit_pick(style, kind, k)
            if not f: rot = rotation(kind, W); f = rot[k % len(rot)][0]
            c = {"t": m["t"], "kind": kind, "why": m.get("why") or ""}
            out.append({"id": f"m{m['t']:.2f}", "t": round(m["t"], 3), "kind": kind, "file": f, "why": c["why"] or KINDS[kind][5],
                        "opts": suggest(c, f, kind, k, W), "line": m.get("line") or words_at(P, m["t"])})
        phase = "draft"
    for o in out: o["name"] = os.path.splitext(os.path.basename(o["file"]))[0]
    res = {"phase": phase, "style": style, "moments": out, "by": "aurai-sound sound_pairs.py moments"}
    os.makedirs(f"{P}/work", exist_ok=True); json.dump(res, open(f"{P}/work/sound-moments.json", "w"), indent=1)
    print(f"{len(out)} sound moments ({phase}) -> {P}/work/sound-moments.json")

def choices():
    """the library sounds per cue kind, each with its peak time and the anchor that lands it on the word"""
    roles = rd(f"{SFX}/sfx-roles.json", {}) or {}; pools = roles.get("pools", {}); want = a[1] if len(a) > 1 and not a[1].startswith("--") else None
    if want and want not in KIND_POOLS: sys.exit(f"no kind {want}: one of {', '.join(KIND_POOLS)}")
    for k in ([want] if want else list(KIND_POOLS)):
        print(f"\n== {k}" + (f": {KINDS[k][5]}" if k in KINDS else "") + (f" (automatic rotation, no whoosh: {', '.join(os.path.basename(r[0]) for r in rotation(k))})" if k in KINDS else ": no kind of its own, so give the cue kind \"pop\" plus this file, its anchor and \"heard\" (seconds kept)"))
        for pn in KIND_POOLS[k]:
            if opt("--pool") and pn != opt("--pool"): continue
            pv = pools.get(pn) or {}; fs = [f for f in pv.get("files", []) if os.path.exists(f"{SFX}/{f['name']}") and (not "--new" in a or f["name"].startswith("ds-"))]
            if not fs: continue
            print(f"  [{pn}] {pv.get('what', '')}")
            for f in fs:
                x = load(f"{SFX}/{f['name']}", 0, 8, ch=1); env = np.convolve(np.abs(x), np.ones(480) / 480, "same") if len(x) else np.zeros(1)
                pk = float(np.argmax(env)) / SR; anc = "peak" if pk > .12 and (pn in ("whoosh", "riser", "drop", "transform") or pk < .8) else "start"   # a swell peaks on the word; a run (pops, typing, a readout) starts on it
                print(f"    {f['name']:34s} {f.get('dur', 0):6.2f}s  peak at {pk:4.2f}s  anchor {anc:5s}  {' '.join(f.get('tags', []))}")

NUM = {"one": 1, "two": 2, "three": 3, "four": 4, "five": 5, "six": 6, "seven": 7, "eight": 8, "nine": 9, "ten": 10, "hundred": 100, "thousand": 1000}
STEP = re.compile(r"^(step|part|phase|number|first(ly)?|second(ly)?|third(ly)?|finally|lastly)\b", re.I)

def plan(P):
    events = rd(opt("--events") or f"{P}/review/events.json", []) or []
    words = rd(f"{P}/work/cut_words.json", []) or []
    W = [(w.get("s"), w.get("e"), str(w.get("w", ""))) for w in words if isinstance(w, dict)] or [(w[0], w[1], str(w[2])) for w in words if isinstance(w, list)]
    dur = max([e.get("t1", 0) for e in events] + [w[1] for w in W] + [1])
    cues = []
    add = lambda t, k, why: cues.append({"t": round(t, 3), "kind": k, "why": why})
    # visuals landing: one sound per group (events starting within 0.25 s are one landing)
    vis = sorted([e for e in events if e.get("type") in ("graphic", "animation", "image", "card", "panel", "type card", "logo", "bar", "voice note", "text") and not e.get("layout")], key=lambda e: e.get("t0", 0))   # a record with "layout" is a layout block, not a visual (switches stay silent)
    last_layout, last_t = None, -9
    for e in vis:
        t = e.get("t0", 0)
        if t - last_t < .25: continue
        last_t = t; lay = e.get("layout") or e.get("scene")
        kind = "slide" if e.get("type") in ("animation", "panel") or (lay and lay != last_layout and e.get("type") != "graphic") else "pop"
        last_layout = lay or last_layout
        add(t, kind, f"{e.get('type')} lands: {re.sub('<[^>]+>|&[a-z#0-9]+;', ' ', str(e.get('text', '')))[:50].strip()}")
    # the kit's own accents (Business Short Form and other kit builds): list rows, document lines, counters
    sj = rd(opt("--sfxjson") or next((f for f in [f"{(rd(f'{P}/preview.json', {}) or {}).get('build', '')}/sfx.json"] if os.path.exists(f)), None))
    if sj:
        acc = sorted(tuple(x[:2]) for x in sj.get("accents", []))
        pops = [t for t, r in acc if r == "pop"]; run = set(); k = 0
        while k < len(pops):                                    # a run of 3+ pops under 0.7 s apart is a list filling, row by row
            j = k
            while j + 1 < len(pops) and pops[j + 1] - pops[j] < .7: j += 1
            if j - k >= 2: run.update(pops[k:j + 1])
            k = j + 1
        for t, r in acc:
            if r == "dtext": add(t, "line", "a document writes a line (kit dtext)")
            elif r == "data": add(t, "count", "a number counts (kit data)")
            elif r == "pop" and t in run: add(t, "tick", "a list row lands (kit pop run)")
            # single kit pops are covered by the visual landing above; shine (glow) stays silent
    # steps and sections, from the words: a chime 80 ms before the word that opens the step (at most 3)
    n = 0
    for i, (s, e, w) in enumerate(W):
        prev = W[i - 1][2] if i else "."
        if STEP.match(w) and (i == 0 or re.search(r"[.?!,]$", prev) or W[i][0] - W[i - 1][1] > .35) and n < MAX_SECTIONS:
            nxt = " ".join(x[2] for x in W[i:i + 3])
            if re.match(r"(step|part|phase|number)\s+\w+|first|second|third|finally|lastly", nxt, re.I):
                add(max(0, s - .08), "section", f'"{nxt}"'); n += 1
    rv, po = opt("--reveal"), opt("--payoff")
    if rv: add(float(rv), "reveal", "the one big reveal (picked)")
    if po: add(float(po), "payoff", "the payoff (picked)")
    # one sound per group, with priority: within 0.3 s keep the stronger kind
    cues.sort(key=lambda c: (c["t"], -KINDS[c["kind"]][4])); out = []
    for c in cues:
        if out and c["t"] - out[-1]["t"] < MIN_GAP:
            if KINDS[c["kind"]][4] > KINDS[out[-1]["kind"]][4]: out[-1] = c
            continue
        out.append(c)
    # the owner 2026-11-23 (sound lessons 10, 11): one sound per group, and never the same sound twice close together. Cards landing
    # one after another, a list being checked, lines being written = ONE sound on the first; a cue of the same kind closer
    # than SAME_GAP to the last one of its kind (the chain keeps going) is dropped. The reveal and the payoff always stay.
    kept, last_of = [], {}
    for c in out:
        k = c["kind"]; p = last_of.get(k); last_of[k] = c["t"]
        if k not in ("reveal", "payoff") and p is not None and c["t"] - p < SAME_GAP:
            continue
        kept.append(c)
    if len(kept) < len(out): print(f"one sound per group: {len(out) - len(kept)} cue(s) of the same kind right after another dropped")
    out = kept
    cap = int(MAX_PER_MIN * dur / 60)
    while len(out) > cap:
        out.remove(min(out, key=lambda c: (KINDS[c["kind"]][4], c["t"])))
    plan = {"made": "sound_pairs.py plan", "dur": round(dur, 2), "cues": out,
            "todo": [] if rv and po else ["pick the ONE big reveal (--reveal t: the frame the biggest claim or result lands) and the payoff (--payoff t: the final verdict word, e.g. 'winner')"]}
    f = opt("--out") or f"{P}/work/sound-plan.json"; json.dump(plan, open(f, "w"), indent=1)
    for c in out: print(f'{c["t"]:7.2f}  {c["kind"]:8s} {c["why"]}')
    print(f"{len(out)} cues, {len(out) / dur * 60:.0f} a minute -> {f}")
    for t in plan["todo"]: print("TODO", t)

def stems(P, out, voice, fx, bed, gap, k, mixv, dur, live=None):
    """The Edit tab's live mixer: voice, sound effects and music saved apart at "as designed" (0 dB, no dip), plus the
    pause map the dip follows, so the creator hears a slider move at once. Claude still bakes their pick into the video."""
    d = f"{P}/review/stems"; os.makedirs(d, exist_ok=True); files = {}
    for name, y in (("voice", voice), ("sfx", fx), ("music", bed)):
        f = f"{d}/{name}.m4a"
        if y is None:
            if os.path.exists(f): os.remove(f)
            continue
        subprocess.run(["ffmpeg", "-v", "error", "-y", "-f", "f32le", "-ar", str(SR), "-ac", "2", "-i", "-", "-c:a", "aac", "-b:a", "192k",
                        "-movflags", "+faststart", f], input=np.ascontiguousarray(y, np.float32).tobytes(), check=True)
        files[name] = f"{name}.m4a"
    pause = [] if gap is None else [round(float(x), 3) for x in gap[:: SR // 50]]                    # 50 a second
    json.dump({"render": os.path.basename(out), "dur": round(dur, 3), "k": round(float(k), 5), "applied": mixv, "files": files,
               "pause": pause, "rate": 50, **(live or {}), "by": "aurai-sound sound_pairs.py"}, open(f"{d}/stems.json", "w"))

def stemcheck(P):
    """Lines the stems up with the finished render (studio_finish levels the loudness after the mix): saves the gain that
    makes voice + sfx + music sound like the video, and how far apart they still are."""
    d = f"{P}/review/stems"; meta = rd(f"{d}/stems.json")
    if not meta: sys.exit("no stems: run mix first")
    ys = [load(f"{d}/{f}") for f in meta["files"].values()]
    def check(render):
        if not os.path.isabs(render): render = renderfile(P, render) or next((f for f in (render, f"{P}/{render}") if os.path.exists(f)), render)   # the preview's folder is inside the project
        r = load(render); n = min([len(r)] + [len(y) for y in ys])
        s = sum(y[:n] for y in ys) * meta.get("k", 1); r = r[:n]
        g = float((r * s).sum() / ((s * s).sum() + 1e-12)); return render, g, float(rms_db(r - g * s) - rms_db(r))
    # the file to line up with: the one named, else the preview the player shows (preview.json) when it is a copy of this mix (a 720
    # copy: Personal Short-Form Reels' preview_*_720.mp4), else the mix itself. Stems that match the preview belong to it: the page
    # server calls them current only when "render" names the preview, and only then does the Edit tab play live sound on it
    # (the owner 2026-11-21, muting a whole row: without this every live change on those templates waited for the next render).
    pv = (rd(f"{P}/preview.json", {}) or {}).get("video")
    if len(a) > 2: render, g, res = check(a[2])
    else:
        render = None
        if pv and os.path.exists(f"{P}/{pv}") and os.path.basename(pv) != meta["render"]:
            try:
                render, g, res = check(f"{P}/{pv}")
                if res >= -20: render = None
            except Exception: render = None
        if render is None: render, g, res = check(meta["render"])
    if res < -20 and pv and os.path.basename(render) == os.path.basename(pv) and meta.get("render") != os.path.basename(pv):
        meta["render"] = os.path.basename(pv); print(f"stems now belong to the preview {meta['render']}")
    meta.update(post=round(g, 5), match_db=round(res, 1)); json.dump(meta, open(f"{d}/stems.json", "w"))
    print(f"{'PASS' if res < -20 else 'WARN'} stems vs {os.path.basename(render)}: post gain {20 * np.log10(g):+.2f} dB, still {res:.1f} dB apart")

def renderfile(P, name):
    """the file a stems.json "render" names: beside the preview preview.json points at, else in the project"""
    pv = (rd(f"{P}/preview.json", {}) or {}).get("video") or ""
    for c in ((f"{P}/{pv}" if pv and os.path.basename(pv) == name else None), f"{P}/{os.path.dirname(pv)}/{name}" if pv else None, f"{P}/{name}", name):
        if c and os.path.exists(c): return c
    return None

def livecues(P):
    """Stems made before the live timeline (2026-11-10) only had the sound effects as one track. This adds what the Edit tab
    needs to play each sound on its own and to swap the song: every cue's file, time, start in its file, length and level
    (from the render's own events list), the voice's mean, and the music's moves (read back from the music stem)."""
    d = f"{P}/review/stems"; meta = rd(f"{d}/stems.json")
    if not meta or not meta.get("files", {}).get("voice"): sys.exit("no stems: run mix first")
    voice = load(f"{d}/{meta['files']['voice']}"); vmean = rms_db(voice[np.abs(voice).mean(1) > db(-45)]); N = len(voice); dur = N / SR
    rf = renderfile(P, meta["render"]); evf = os.path.splitext(rf)[0] + ".events.json" if rf else None
    ev = rd(evf if evf and os.path.exists(evf) else f"{P}/review/events.json", []) or []
    cues = []
    for e in sorted([e for e in ev if e.get("type") == "sfx" and e.get("file")], key=lambda e: e.get("t0", 0)):
        f = e["file"]
        if not os.path.exists(f): print("missing sound", f); continue
        fs, under, heard, anchor, _, _ = KINDS.get(e.get("text"), KINDS["pop"]); s = load(f); off = 0.0
        fl = filelevels().get(os.path.basename(f))
        if fl: under, heard, anchor = fl["under"], fl["heard"], fl["anchor"]             # a meme sound: its own level and length
        if anchor == "peak":
            env = np.convolve(np.abs(s).mean(1), np.ones(480) / 480, "same"); pk = int(np.argmax(env)); off = max(0, pk - int(heard * SR)) / SR
            s = s[max(0, pk - int(heard * SR)): pk + int(.08 * SR)]
        else: s = s[: int(heard * SR)]
        fd = min(len(s), int(.12 * SR)); s[-fd:] *= np.linspace(1, 0, fd)[:, None]
        cues.append({"t0": round(float(e["t0"]), 3), "file": f, "kind": e.get("text"), "off": round(off, 4), "len": round(len(s) / SR, 4), "gain": round(float(db(vmean - under - peak_db(s))), 6)})
    mus = None; mj = rd(f"{P}/review/music.json", {}) or {}
    if meta["files"].get("music") and mj.get("song") and os.path.exists(mj["song"]):
        start = float(mj.get("start") or 0); bed0 = load(f"{d}/{meta['files']['music']}"); m = load(mj["song"], start, dur)
        n = min(len(bed0), len(m)); w = SR // 50; nb = n // w
        eb = np.sqrt((bed0[: nb * w] ** 2).mean(1).reshape(nb, w).mean(1)); em = np.sqrt((m[: nb * w] ** 2).mean(1).reshape(nb, w).mean(1))
        ok = em > db(-60); g0 = np.full(nb, np.nan); g0[ok] = 20 * np.log10(eb[ok] + 1e-9) - 20 * np.log10(em[ok])
        if ok.any(): g0 = np.interp(np.arange(nb), np.flatnonzero(ok), g0[ok])
        g0 = np.convolve(np.pad(g0, 2, mode="edge"), np.ones(5) / 5, "valid")                    # 0.1 s smoothing
        win = [min(4, dur / 4), min(40, dur)]; base0 = vmean - MUSIC_UNDER - rms_db(m[int(win[0] * SR): int(win[1] * SR)])
        mus = {"song": mj["song"], "name": mj.get("name") or os.path.splitext(os.path.basename(mj["song"]))[0], "start": start,
               "env": [round(float(np.clip(x - base0, -80, 12)), 2) for x in g0], "rate": 50, "under": MUSIC_UNDER, "win": win, "read": "from the stem"}
    meta.update(cues=cues, music=mus, vmean=round(float(vmean), 3), liveRev=meta.get("liveRev", 0),
                kinds={n: {"under": v[1], "heard": v[2], "anchor": v[3], "files": [f"{SFX}/{x}" for x in v[0]]} for n, v in KINDS.items()}, fileLevels=filelevels())
    json.dump(meta, open(f"{d}/stems.json", "w"))
    print(f"{len(cues)} sounds, music: {mus['name'] if mus else 'none'} -> {d}/stems.json")

def bake(P):
    """The live sound into the video, no new picture: the mix again with the arguments the last mix saved, then the new sound
    on the preview file preview.json points at (when that is not the mix's own output), then stemcheck."""
    meta = rd(f"{P}/review/stems/stems.json") or {}; ar = meta.get("args") or {}
    if not ar.get("video") or not ar.get("out") or not os.path.exists(ar["video"]):
        sys.exit("bake needs the arguments a mix saves (stems made before 2026-11-10 don't have them): run mix once as SKILL.md step 4 says")
    cmd = [sys.executable, os.path.abspath(__file__), "mix", P, "--video", ar["video"], "--out", ar["out"]]
    for k in ("events", "plan", "song", "start"):
        if ar.get(k) is not None: cmd += [f"--{k}", str(ar[k])]
    subprocess.run(cmd, check=True)
    pv = (rd(f"{P}/preview.json", {}) or {}).get("video"); pf = f"{P}/{pv}" if pv else None
    if pf and os.path.exists(pf) and os.path.abspath(pf) != os.path.abspath(ar["out"]):
        tmp = pf + ".bake.mp4"
        subprocess.run(["ffmpeg", "-v", "error", "-y", "-i", pf, "-i", ar["out"], "-map", "0:v", "-map", "1:a", "-c", "copy", "-shortest", "-movflags", "+faststart", tmp], check=True)
        os.replace(tmp, pf); m2 = rd(f"{P}/review/stems/stems.json"); m2["render"] = os.path.basename(pf); json.dump(m2, open(f"{P}/review/stems/stems.json", "w"))
    subprocess.run([sys.executable, os.path.abspath(__file__), "stemcheck", P], check=True)
    print("baked: the live sound is in", pf if pf and os.path.exists(pf) and os.path.abspath(pf) != os.path.abspath(ar["out"]) else ar["out"])

def mix(P):
    video, out = opt("--video"), opt("--out")
    if not video or not out: sys.exit("mix needs --video <render with no sound effects and no music> --out <file>")
    pl = rd(opt("--plan") or f"{P}/work/sound-plan.json")
    if not pl: sys.exit("no plan: run sound_pairs.py plan first")
    WHOOSH = whoosh_ok(P, pl)          # whoosh / riser pools only when the reference uses them (rotation above)
    if WHOOSH: print("the reference uses whooshes: the whoosh and riser pools are in the rotation")
    ch = rd(f"{P}/choices.json", {}) or {}; sd = ch.get("sound") or {}
    MIXV = dict(sd.get("mix") or {}); mute, extra = [], []
    cur = rd(opt("--events") or f"{P}/review/events.json", []) or []
    sx = {e.get("id"): e.get("t0") for e in cur if e.get("type") == "sfx" and e.get("id")}
    for e in (rd(f"{P}/edits.json", {}) or {}).get("items", []):
        if e.get("status") not in ("sent", "done"): continue
        if e.get("kind") == "mix": MIXV.update(e.get("to") or {})
        elif e.get("kind") == "sfx-mute":
            tg = e.get("target"); t = sx.get(tg, e.get("t"))
            if t is None and tg is not None:
                m = re.search(r"-?\d+(\.\d+)?", str(tg)); t = float(m.group()) if m else None
            if t is not None: mute.append(float(t))
        elif e.get("kind") == "sfx-add" and e.get("t") is not None:
            to = e.get("to") or {}       # AURAi's "Change this sound" picker sends {file, name, swapOf, kind}: the new sound keeps the old one's kind and level
            extra.append({"t": float(e["t"]), "kind": to.get("kind") if to.get("kind") in KINDS else None, "file": to.get("file"),
                          "why": "swapped in the Edit tab" if to.get("swapOf") else "added in the Edit tab"})
    # Clyp's Edit tab, live (the owner 2026-11-10: "can we make the timeline live?"): the sound as the creator set it and heard it,
    # with no Claude round. live-sound.json is the whole state, so it wins over older sound edits: the levels, the song, music
    # off, sounds dropped or moved ({"<t0>": {"off": true} | {"t": new t0}, "file": the sound that was there}) and sounds added.
    LIVE = rd(f"{P}/live-sound.json", {}) or {}
    MA = LIVE.get("musicAt") if isinstance(LIVE.get("musicAt"), dict) and "t0" in LIVE["musicAt"] and "t1" in LIVE["musicAt"] else None   # the music trimmed or slid on the timeline (the owner 2026-11-22)
    MG = [[float(w[0]), float(w[1])] for w in (LIVE.get("musicGap") or []) if isinstance(w, list) and len(w) == 2 and float(w[1]) > float(w[0])]   # music pieces deleted on the timeline (2026-11-27)
    if isinstance(LIVE.get("mix"), dict): MIXV.update({k: v for k, v in LIVE["mix"].items() if k in ("voice", "music", "sfx", "duck")})
    if isinstance(LIVE.get("song"), dict) and LIVE["song"].get("path"): MIXV["song"] = LIVE["song"]["path"]
    if LIVE.get("musicOff"): sd = {**sd, "music": False}
    # a whole track muted from its name on the timeline (the owner 2026-11-21, CapCut/DaVinci style): {"voice"|"music"|"sfx": true}.
    # Left out of the mixed file only: the stems below keep every part, so the Edit tab can turn it back on live.
    LMUTE = {k for k, v in (LIVE.get("mute") or {}).items() if v is True and k in ("voice", "music", "sfx")} if isinstance(LIVE.get("mute"), dict) else set()
    if LMUTE: print("muted on the timeline, left out of this mix:", ", ".join(sorted(LMUTE)))
    LOFF, LMV, LGN = [], [], []         # dropped, moved, and a sound's own volume ({"gain": dB on top of its level}, the owner 2026-11-10)
    LFD = []                            # a sound's own fade in / fade out in seconds ({"fi", "fo"}, the owner 2026-12-04)
    fnum = lambda v, q: float(v[q]) if isinstance(v.get(q), (int, float)) and not isinstance(v.get(q), bool) else 0.0
    for k, v in (LIVE.get("sfx") or {}).items():
        if not isinstance(v, dict): continue
        try: k = float(k)
        except ValueError: continue
        if v.get("off"): LOFF.append((k, v.get("file")))
        else:
            if isinstance(v.get("t"), (int, float)): LMV.append((k, float(v["t"]), v.get("file")))
            if isinstance(v.get("gain"), (int, float)) and not isinstance(v.get("gain"), bool): LGN.append((k, float(v["gain"]), v.get("file")))
            if fnum(v, "fi") or fnum(v, "fo"): LFD.append((k, fnum(v, "fi"), fnum(v, "fo"), v.get("file")))
    VO = [x for x in LIVE.get("add") or [] if isinstance(x, dict) and x.get("vo") and isinstance(x.get("t"), (int, float)) and x.get("file")]   # your recorded voice (below)
    for x in LIVE.get("add") or []:
        if isinstance(x, dict) and x.get("vo"): continue
        if isinstance(x, dict) and isinstance(x.get("t"), (int, float)):
            extra.append({"t": float(x["t"]), "kind": x.get("kind") if x.get("kind") in KINDS else None, "file": x.get("file"), "why": "set live in the Edit tab", "liveadd": True,
                          "lg": float(x["gain"]) if isinstance(x.get("gain"), (int, float)) and not isinstance(x.get("gain"), bool) else 0.0, "addId": x.get("id"),
                          "fi": fnum(x, "fi"), "fo": fnum(x, "fo")})
    for c in extra:                      # a sound with no kind takes the kind of the planned cue it replaces, else a pop
        if not c["kind"]: c["kind"] = next((p["kind"] for p in pl["cues"] if abs(p["t"] - c["t"]) < .06), "pop")
    # AURAi's "Change the song" picker: a mix edit carrying {song, songName}. It wins over --song; its start = the library profile's
    song0, start0 = opt("--song"), opt("--start")          # the build's own song, for bake (a picked song is read again each time)
    if MIXV.get("song") and os.path.exists(str(MIXV["song"])):
        global a
        idx = rd(f"{PKG}/library/index.json", {}) or {}
        it = next((i for i in idx.get("items", []) if str(MIXV["song"]) in (i.get("files") or [])), {})
        st = (it.get("start_for") or {}).get("60", 0)
        a = [x for i, x in enumerate(a) if x not in ("--song", "--start") and (i == 0 or a[i - 1] not in ("--song", "--start"))] + ["--song", str(MIXV["song"]), "--start", str(st)]
        print(f"song from the Edit tab: {os.path.basename(str(MIXV['song']))} from {st} s")
    MIXV = {k: float(v) for k, v in MIXV.items() if isinstance(v, (int, float)) and not isinstance(v, bool)}
    cues = [c for c in pl["cues"] if not any(abs(c["t"] - m) < .06 for m in mute)] + extra
    # the sounds the creator picked on the Visuals step's Sound tab (choices.json sfxPicks): each plays on the built sound nearest its time
    PK = sorted([x for x in (ch.get("sfxPicks") or {}).values() if isinstance(x, dict) and isinstance(x.get("t"), (int, float)) and x.get("file") and os.path.exists(str(x["file"]))], key=lambda x: x["t"])
    for x in PK:
        cand = [c for c in cues if not c.get("liveadd") and not c.get("picked") and abs(c["t"] - x["t"]) <= .4]
        if not cand: print(f"your pick {os.path.basename(x['file'])} at {x['t']:.2f}: no sound there in this build"); continue
        c = min(cand, key=lambda c: abs(c["t"] - x["t"])); i = cues.index(c)
        cues[i] = c = {**c, "file": x["file"], "picked": True, "why": (c.get("why") or "") + " (your pick)", "heard": max(KINDS.get(c["kind"], KINDS["pop"])[2], float(c.get("heard") or 0))}
        c.pop("anchor", None)
    if PK: print(f"{sum(1 for c in cues if c.get('picked'))} of {len(PK)} sounds picked on the Visuals step are in this mix")
    cues = meme_gate(cues, lambda c: c.get("liveadd") or c.get("picked"))
    if sd.get("sfx") == "off": cues = []
    voice = load(video) if sd.get("voiceRaw") else load(video, af="loudnorm=I=-16:TP=-1.5:LRA=11")
    N = len(voice); dur = N / SR
    vmean = rms_db(voice[np.abs(voice).mean(1) > db(-45)]); voice *= db(MIXV.get("voice", 0))
    fx = np.zeros_like(voice); recs = []; seen = {}; cueinfo = []; sugg = []
    for k, c in enumerate(sorted(cues, key=lambda c: c["t"])):
        fs, under, heard, anchor, _, _ = KINDS.get(c["kind"], KINDS["pop"])
        if not (c.get("liveadd") and c.get("file")): seen[c["kind"]] = seen.get(c["kind"], -1) + 1   # a sound picked live has its own file: it takes no turn, so the sounds after it keep theirs
        f = c.get("file")
        if not f:                                                      # the automatic pick: the kind's rotation through its pools (AUTO_POOLS)
            rot = rotation(c["kind"], WHOOSH); f, under, anc = rot[seen.get(c["kind"], 0) % len(rot)]; anchor = anc or anchor
        if not c.get("liveadd"):                                       # a template's plan may set its own level/shape per cue (opt-in)
            under = float(c.get("under", under)); heard = float(c.get("heard", heard)); anchor = c.get("anchor", anchor)
        fl = filelevels().get(os.path.basename(str(f)))                # a meme sound added, swapped or picked by hand: its own level and length, not the kind's
        if fl and (c.get("liveadd") or c.get("picked") or "under" not in c): under, heard, anchor = fl["under"], fl["heard"], fl["anchor"]
        if not os.path.exists(f): print("missing sound", f); continue
        s = load(f)
        if anchor == "peak":
            env = np.convolve(np.abs(s).mean(1), np.ones(480) / 480, "same"); pk = int(np.argmax(env)); off = max(0, pk - int(heard * SR)) / SR
            s = s[max(0, pk - int(heard * SR)): pk + int(.08 * SR)]; at = c["t"] - (len(s) / SR - .08)
        else: s = s[: int(heard * SR)]; at = c["t"]; off = 0.0
        t0 = max(0, at); lg = float(c.get("lg") or 0)                                                # live: dropped, moved or its own volume here
        if not c.get("liveadd"):                                                                     # Claude's pick + 2-3 alternatives for the Edit tab, kept even when the creator has swapped it live
            try: sugg.append({"t0": round(t0, 3), "kind": c["kind"], "file": f, "why": c.get("why") or KINDS.get(c["kind"], KINDS["pop"])[5], "opts": suggest(c, f, c["kind"], seen.get(c["kind"], 0), WHOOSH)})
            except Exception as ex: print("no suggestions for", c.get("t"), ex)
        if not c.get("liveadd"):                                                                     # a sound added live moves with its own t and has its own gain
            if any(abs(t0 - lk) < .06 and (not lf or lf == f) for lk, lf in LOFF): continue
            mv = next((nt for lk, nt, lf in LMV if abs(t0 - lk) < .06 and (not lf or lf == f)), None)
            if mv is not None: at += mv - t0
            lg = next((g for lk, g, lf in LGN if abs(t0 - lk) < .06 and (not lf or lf == f)), 0.0)
        lg = max(-40.0, min(24.0, lg))
        fi, fo = (float(c.get("fi") or 0), float(c.get("fo") or 0)) if c.get("liveadd") else \
            next(((a, b) for lk, a, b, lf in LFD if abs(t0 - lk) < .06 and (not lf or lf == f)), (0.0, 0.0))
        fi, fo = max(0.0, min(2.0, fi)), max(0.0, min(2.0, fo))
        fd = min(len(s), int(.12 * SR)); s[-fd:] *= np.linspace(1, 0, fd)[:, None]
        gdb = vmean - under - peak_db(s) + lg; s *= db(gdb + MIXV.get("sfx", 0))
        fd = min(len(s), int(fo * SR)) if fo > .12 else 0                                       # its own fade out / in, after the level is set
        if fd: s[-fd:] *= np.linspace(1, 0, fd)[:, None]
        fn = min(len(s) // 2, int(fi * SR))
        if fn: s[:fn] *= np.linspace(0, 1, fn)[:, None]
        cueinfo.append({"t0": round(max(0, at), 3), "file": f, "kind": c["kind"], "off": round(off, 4), "len": round(len(s) / SR, 4), "gain": round(float(db(gdb)), 6),
                        **({"lg": round(lg, 2)} if lg else {}), **({"addId": c["addId"]} if c.get("addId") else {}),
                        **({"fi": round(fi, 2)} if fi else {}), **({"fo": round(fo, 2)} if fo else {})})
        i = int(max(0, at) * SR); fx[i: i + len(s)] += s[: max(0, N - i)]
        recs.append({"id": f"sx{k + 1}", "type": "sfx", "t0": round(max(0, at), 3), "t1": round(max(0, at) + len(s) / SR, 3), "text": c["kind"], "file": f})
    bed = np.zeros_like(voice); song = opt("--song"); music = None; musicinfo = None
    if song and not os.path.exists(song): sys.exit(f"--song not found: {song}")
    if song and sd.get("music") is not False:
        start = float(opt("--start", 0)); hits, _ = clicky(song, start)
        if hits > 1.5: print(f"WARN {os.path.basename(song)}: {hits:.2f} sharp high hits a second, its beat will click under the voice (the owner 2026-11-08). Pick a smoother song.")
        m = load(song, start, dur); mh = load(song, start, dur, af="highpass=f=400")
        m = np.pad(m[:N], ((0, max(0, N - len(m))), (0, 0))); mh = np.pad(mh[:N], ((0, max(0, N - len(mh))), (0, 0)))
        MU = pl.get("music") or {}       # a template's own music shape, opt-in from its plan (modern-classic-talking-head: flat, holes, hardEnd; b-roll-voiceover: under, beatIn)
        base = vmean - float(MU.get("under", MUSIC_UNDER)) - rms_db(m[int(min(4, dur / 4) * SR): int(min(40, dur) * SR)]) + MIXV.get("music", 0)
        t = np.arange(N) / SR; g = np.full(N, base)
        secs = [c["t"] for c in cues if c["kind"] == "section"]; beat_in = max(2.0, min(3.0, (secs[0] - 2.4) if secs else 3.0))
        if MU.get("beatIn") is not None: beat_in = max(0.5, float(MU["beatIn"]))
        drop = float(MU.get("introDrop", 8)); rise = max(.01, float(MU.get("rise", .3)))      # montage-talking-head: a deeper drop, a hard rise on the cut
        if not MU.get("flat"): g = np.where(t < beat_in + rise, base - drop + drop * np.clip((t - beat_in) / rise, 0, 1), g)   # quiet intro, the beat comes in
        rv = [c["t"] for c in cues if c["kind"] == "reveal"]; po = [c["t"] for c in cues if c["kind"] == "payoff"]
        hp = np.zeros(N, np.float32)
        if rv:
            g = np.where(t >= rv[0], g + 2, g)                                                      # a lift after the reveal
            hp[int(max(0, rv[0] - .4) * SR): int(rv[0] * SR)] = 1                                    # low end out before it
        if po: g = g - 30 * np.clip(np.minimum((t - (po[0] - .15)) / .15, (po[0] + 1.4 - t) / .5), 0, 1)   # out under the payoff
        # the Edit tab's "Music dips under your voice", as the engine's mix.py reads it: the music rises this many dB wherever they
        # stop for 0.4 s or more. The pause map is always worked out: the Edit tab's live mixer (stems below) needs it.
        w = int(.01 * SR); fr = np.abs(voice[: N // w * w].mean(1)).reshape(-1, w).mean(1); talk = 20 * np.log10(fr + 1e-9) > vmean - 14
        run = np.convolve(talk.astype(float), np.ones(40), "same") > 0                               # speech within 0.2 s either side
        gap = np.repeat(~run, w).astype(np.float32); gap = np.pad(gap, (0, N - len(gap)))
        gap = np.convolve(gap, np.ones(int(.3 * SR)) / int(.3 * SR), "same")                         # 0.3 s glide in and out
        for h0, hd in MU.get("holes") or []:                                                     # silence holes: the bed drops out, 20 ms edges
            g = g - 60 * np.clip(np.minimum((t - h0) / .02, (h0 + hd - t) / .02), 0, 1)
        g = g - (np.where(t > dur - .03, 60 * (t - (dur - .03)) / .03, 0) if MU.get("hardEnd") else np.where(t > dur - 1.5, 40 * (t - (dur - 1.5)) / 1.5, 0))
        g0 = g - MIXV.get("music", 0)                                                                # the bed at "as designed"
        if MIXV.get("duck", 0) > 0: g = g + MIXV["duck"] * gap
        hp = np.convolve(hp, np.ones(240) / 240, "same")[:, None]
        fi = int((.03 if MU.get("flat") else .4) * SR); shaped = m * (1 - hp) + mh * hp; shaped[:fi] *= np.linspace(0, 1, fi)[:, None]
        bed = shaped * db(g)[:, None]; bed0 = shaped * db(g0)[:, None]
        if MA:                                                                                   # live musicAt: the song `shift` s later, heard only from t0 to t1
            sh = int(round(float(MA.get("shift") or 0) * SR))                                       # (0.25 s in and out). The mixed file only: the stems stay as designed,
            if sh > 0: bed = np.concatenate([np.zeros((sh, bed.shape[1]), bed.dtype), bed[: max(0, N - sh)]])[:N]   # the Edit tab plays the trim on them live
            elif sh < 0: bed = np.concatenate([bed[-sh:], np.zeros((min(N, -sh), bed.shape[1]), bed.dtype)])[:N]
            bed = bed * np.clip(np.minimum((t - float(MA["t0"])) / .25, (float(MA["t1"]) - t) / .25), 0, 1)[:, None]
            print(f"music trimmed on the timeline: {float(MA['t0']):.2f}-{float(MA['t1']):.2f}s, shifted {float(MA.get('shift') or 0):+.2f}s")
        for g0w, g1w in MG:                                                                      # live musicGap: silent there, 0.06 s fades. The mixed file only, as musicAt
            bed = bed * np.clip(np.maximum((g0w - t) / .06, (t - g1w) / .06), 0, 1)[:, None]
        if MG: print(f"music deleted on the timeline: {', '.join(f'{a_:.2f}-{b_:.2f}s' for a_, b_ in MG)}")
        music = os.path.splitext(os.path.basename(song))[0]
        win = [min(4, dur / 4), min(40, dur)]; base0 = vmean - MUSIC_UNDER - rms_db(m[int(win[0] * SR): int(win[1] * SR)])
        env = g0[:: SR // 50] - base0; nf = 2 if MU.get("flat") else int(.4 * 50); env[:nf] += 20 * np.log10(np.maximum(np.arange(nf) / nf, 1e-3))
        musicinfo = {"song": song, "name": music, "start": start, "env": [round(float(x), 2) for x in env], "rate": 50, "under": MUSIC_UNDER, "win": win}
    # your own voice recorded in the Edit tab (vo, the owner 2026-12-05): whole, on the voice, its own volume and fades. The file was cleaned to
    # -16 LUFS (the voice's level here). Mixed into this file only, never the stems: the Edit tab keeps playing it as a clip you can move
    rec = np.zeros_like(voice)
    for x in VO:
        if not os.path.exists(str(x["file"])): print("recording missing", x["file"]); continue
        s = load(str(x["file"])); fq = lambda q: float(x[q]) if isinstance(x.get(q), (int, float)) and not isinstance(x.get(q), bool) else 0.0
        o = int(max(0.0, fq("off")) * SR); s = s[o: o + int(fq("dur") * SR)] if fq("dur") > 0 else s[o:]   # trimmed or split: its own part of the file
        if not len(s): continue
        fd = min(len(s), int(max(.12, fq("fo")) * SR)); s[len(s) - fd:] *= np.linspace(1, 0, fd)[:, None]
        fn = min(len(s) // 2, int(fq("fi") * SR))
        if fn: s[:fn] *= np.linspace(0, 1, fn)[:, None]
        i = int(max(0.0, float(x["t"])) * SR); j = min(N, i + len(s))
        if j > i: rec[i:j] += s[: j - i] * db(max(-40.0, min(24.0, fq("gain"))) + MIXV.get("voice", 0))
    if VO: print(f"{len(VO)} recording(s) of your voice in this mix")
    y = voice + rec + fx + bed; k = min(1.0, db(-1.0) / (np.max(np.abs(y)) + 1e-9))   # the level of the whole mix, muted or not, so a muted track changes nothing else
    if LMUTE: y = ((voice + rec) * (0.0 if "voice" in LMUTE else 1.0)) + (fx * (0.0 if "sfx" in LMUTE else 1.0)) + (bed * (0.0 if "music" in LMUTE else 1.0))
    y *= k
    ab = lambda x: os.path.abspath(x) if x else None
    live = {"cues": cueinfo, "suggest": sugg, "music": musicinfo, "vmean": round(float(vmean), 3), "liveRev": LIVE.get("rev", 0), "mute": {x: True for x in sorted(LMUTE)},
            "kinds": {n: {"under": v[1], "heard": v[2], "anchor": v[3], "files": [r[0] for r in rotation(n, WHOOSH)]} for n, v in KINDS.items()},
            "fileLevels": filelevels(),                                  # the Edit tab plays a meme sound added live at this level too
            "args": {"video": ab(video), "out": ab(out), "events": ab(opt("--events")), "plan": ab(opt("--plan") or f"{P}/work/sound-plan.json"), "song": song0, "start": start0}}
    if MG: live["musicGap"] = MG                                                         # the Edit tab stops silencing these itself
    if MA: live["musicAt"] = {k: MA[k] for k in ("t0", "t1", "shift") if k in MA}         # what this mix applied: the Edit tab stops playing it itself
    stems(P, out, voice / db(MIXV.get("voice", 0)), fx / db(MIXV.get("sfx", 0)) if recs else None, bed0 if music else None,
          gap if music else None, k, MIXV, dur, live)
    if "--stems-only" in a: print(f"stems only -> {P}/review/stems"); return
    subprocess.run(["ffmpeg", "-v", "error", "-y", "-f", "f32le", "-ar", str(SR), "-ac", "2", "-i", "-", "-i", video, "-map", "1:v", "-map", "0:a",
                    "-c:v", "copy", "-c:a", "aac", "-b:a", "256k", "-movflags", "+faststart", out], input=y.astype(np.float32).tobytes(), check=True)
    ev = [e for e in cur if e.get("type") != "sfx"] + recs; ev.sort(key=lambda e: e.get("t0", 0))
    ef = os.path.splitext(out)[0] + ".events.json"; json.dump(ev, open(ef, "w"), indent=1)
    os.makedirs(f"{P}/review", exist_ok=True); json.dump({"mix": MIXV, "liveRev": LIVE.get("rev", 0), "by": "aurai-sound sound_pairs.py"}, open(f"{P}/review/mix_applied.json", "w"))
    if music: json.dump({"song": song, "name": music, "start": float(opt("--start", 0)), "by": "aurai-sound sound_pairs.py"}, open(f"{P}/review/music.json", "w"))
    print(f"{len(recs)} sounds ({len(recs) / dur * 60:.0f} a minute), music: {music or 'none'} -> {out}\nevents -> {ef}")

if __name__ == "__main__":
    if not a or a[0] in ("-h", "--help"): print(__doc__); sys.exit(0)
    if a[0] == "songcheck":
        h, s = clicky(a[1], float(opt("--start", 0))); print(f"{'FAIL' if h > 1.5 else 'PASS'} {h:.2f} sharp high hits a second, high band {s:.1f} dB"); sys.exit(1 if h > 1.5 else 0)
    if a[0] == "choices": choices(); sys.exit(0)
    {"plan": plan, "mix": mix, "stemcheck": stemcheck, "livecues": livecues, "bake": bake, "moments": moments}[a[0]](project(a[1]))
