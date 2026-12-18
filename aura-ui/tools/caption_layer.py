#!/usr/bin/env python3
"""caption_layer.py: the caption the creator PICKED on The look wins over the template's own, on every template.

the owner (2026-11-16): "if we choose the caption style it has to edit with the caption we chosen, only go default if we do
not select. for all template". A template's engine makes its own captions (Talking Head x Philosophy: the column; Modern
Classic: the calm/cloud words; B-roll Voiceover: Mid + Down ...). When the creator picks another caption chip, the
template is built with ITS captions off and this layer lays the picked captions on top. Nothing picked (or the template's
own picked) = the template's own captions, untouched.

    T=@@CLYP_HOME@@/aura-ui/tools/caption_layer.py
    python3 $T pick   <project>                                  # what to build: {"picked", "default", "use", "how"} (exit 0)
    python3 $T inject <project> --build <dir> [--style id]       # HyperFrames builds: the picked captions INTO the composition
                                                                 # (live in the Clyp editor, rendered with it). Run it after
                                                                 # every build (a build rewrites index.html), before rendering.
    python3 $T burn   <project> --video <render> --out <file> [--style id]   # any engine: a transparent layer laid on the render
    python3 $T record <project> --style id --by "<how>"          # the engine made the picked style itself (no layer needed)
    python3 $T check  <project>                                  # exit 1 when a pick is not honoured (studio_qa runs it too)
    python3 $T words  <project> [--build <dir>] --out <words.json>    # the words for a skill-made layer (Ear to Ear, Fitted Stack):
                                                                 # the cut's words minus those said under a graphic with words
    python3 $T over   <project> [--build <dir>]                  # CAPTION OVER WORD GRAPHIC: exit 1 when a caption is on screen
                                                                 # while a graphic with words is up (studio_qa runs it too)

No caption while a graphic with words is up (the owner 2026-11-19: "hide them all"): while a slide, card, word graphic, headline or
animated text with words is on screen, no caption shows, whatever it says; captions come back the moment it leaves. inject
hides the layer on the composition's timeline, burn switches the overlay off, `words` leaves out the words said under it.

Live edits (move, resize, words in Clyp's Edit tab) reach the laid-on captions like any other: they are elements of the
composition with their own ids and events. A direct edit Claude applies (caption-text, remove, move): column / yellow =
change <project>/caplayer/<style>/plan.json ("show", "hide", moving words), the plain chips = the cut words; then run
`inject` again (auto only adds a missing layer, it never rebuilds one that is there).

Every way writes review/captions.json {"style", "picked", "default", "by", "at"}: studio_qa's "captions" check FAILs a
render when the creator picked a caption and that file doesn't name it.

Styles: column (Philosophy Captions skill), yellow (Yellow Captions skill), and the plain chips drawn here: one-word,
plain, karaoke, serif-emphasis, bold-stack, boxed, chest-small, minimal, outline, highlight, bold-caps, neon,
hard-shadow, underline, signature. fitted-stack and ear-to-ear come from their own skills' overlay: make that layer
with the skill, then `burn --mov <their .mov>`. `none` = no captions at all (the template's are switched off too).
Positions: look.pos[full] (moved by the creator) > look.autoPos[full] (the app's spot, clear of the face) > the catalog
default. capType (size, words, lines, accent, colours) from The look is applied."""
import html as _html, json, os, re, shutil, subprocess, sys, time

CLYP = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
SK = os.path.join(CLYP, ".claude", "skills")
CAT = os.path.join(SK, "edit-studio", "catalog", "catalog.json")
HF = ["npx", "--yes", "hyperframes@0.8.140"]
OWN = {"column": "philosophy-captions/scripts/philosophy_captions.py", "yellow": "yellow-captions/scripts/yellow_captions.py"}
SKILLMADE = {"fitted-stack": "fitted-stacked-captions", "ear-to-ear": "ear-to-ear-captions"}
STOP = {"the", "a", "an", "and", "or", "but", "so", "to", "of", "in", "on", "at", "for", "with", "is", "are", "was", "were",
        "it", "its", "it's", "i", "you", "we", "they", "he", "she", "my", "your", "our", "their", "this", "that", "be", "just",
        "if", "then", "as", "do", "not", "can", "will", "have", "has", "me", "them", "there", "what", "how", "when", "up"}
MYR = re.compile(r"[က-႟ꩠ-ꩿ]")
SENT = re.compile(r"[.?!။]['\"’”]?$")


_CTM = []


def _ct():
    """Clyp's shared caption timing and wording rules (edit-studio/scripts/caption_timing.py), or None"""
    if not _CTM:
        m = None
        try:
            import importlib.util as u
            f = os.path.join(SK, "edit-studio", "scripts", "caption_timing.py")
            sp = u.spec_from_file_location("caption_timing", f); m = u.module_from_spec(sp); sp.loader.exec_module(m)
        except Exception:
            m = None
        _CTM.append(m)
    return _CTM[0]


def caption_lead(fps, t=None):
    """how early a caption shows before the word starting at t: Clyp's one shared rule (caption_timing.lead: 1 frame in
    running speech, none for the first word after a pause; the owner 2026-11-23 "text is fast"). Settings: caption_lead.json"""
    if _ct():
        return _ct().lead(fps, t)
    env = os.environ.get("CLYP_CAPTION_LEAD_FRAMES")
    if env:
        return float(env) / fps
    try:
        return float(json.load(open(os.path.join(SK, "edit-studio", "catalog", "caption_lead.json")))["frames"]) / fps
    except Exception:
        return 1 / fps


# chip -> (px on the short side of 1080, words per caption, lines, uppercase, how the words come on, accent kind)
CHIP = {"one-word": (86, 1, 1, True, "group", "color"), "plain": (64, 3, 1, False, "group", None),
        "karaoke": (54, 6, 2, False, "lit", "lit"), "serif-emphasis": (62, 4, 1, False, "group", "serif"),
        "bold-stack": (60, 6, 3, False, "word", "big"), "boxed": (54, 3, 1, False, "group", None),
        "chest-small": (40, 2, 1, False, "group", None), "minimal": (46, 4, 1, False, "group", None),
        "outline": (50, 4, 2, False, "group", None), "highlight": (60, 3, 1, False, "group", "box"),
        "bold-caps": (72, 3, 1, True, "group", "color"), "neon": (62, 3, 1, False, "group", "glow"),
        "hard-shadow": (66, 3, 1, False, "group", "color"), "underline": (60, 4, 1, False, "group", "underline"),
        "signature": (62, 3, 1, False, "group", "color")}


def rd(f, d=None):
    try:
        return json.load(open(f, encoding="utf-8"))
    except (OSError, ValueError):
        return d


def wr(f, o):
    t = f"{f}.{os.getpid()}.tmp"; json.dump(o, open(t, "w", encoding="utf-8"), indent=1, ensure_ascii=False); os.replace(t, f)


def run(cmd, **kw):
    r = subprocess.run(cmd, capture_output=True, text=True, **kw)
    if r.returncode:
        sys.exit(f"{os.path.basename(cmd[1] if cmd[0].endswith('python3') else cmd[0])} failed:\n{(r.stderr or r.stdout)[-1500:]}")
    return r.stdout


def project(p):
    p = os.path.abspath(p)
    if not os.path.isfile(f"{p}/project.json"):
        p2 = os.path.join(os.environ.get("STUDIO_HOME", os.path.join(CLYP, ".studio-data")), "projects", os.path.basename(p))
        if not os.path.isfile(f"{p2}/project.json"):
            sys.exit("not a Studio project: " + p)
        p = p2
    return p


def styles():
    return {s["id"]: s for s in (rd(CAT, {}) or {}).get("styles", [])}


def pick(P):
    """(picked or None, the template's default, look) for the full layout"""
    C = rd(f"{P}/choices.json", {}) or {}
    S = styles()
    sid = C.get("style")
    st = S.get(sid) or {}
    if not st and sid and str(sid).startswith("my-style"):
        base = (rd(os.path.join(SK, sid, "studio-style.json"), {}) or {}).get("base")
        st = S.get(base) or {}
    lend = {p: S.get(m.get("style"), {}) for m in (C.get("mix") or []) if isinstance(m, dict) for p in (m.get("parts") or [])}
    default = (lend.get("captions") or st).get("caption")
    lk = C.get("look") or {}
    src = next((m.get("style") for m in (C.get("mix") or []) if isinstance(m, dict) and "captions" in (m.get("parts") or [])), None) or sid
    if lk.get("capFrom") and src and lk.get("capFrom") != src:      # picks made on another style (a version on a new style): not a pick here
        lk = {k: v for k, v in lk.items() if k not in ("caption", "capByLayout", "hook", "hookOpts", "capType")}
    picked = (lk.get("capByLayout") or {}).get("full") or lk.get("caption")
    return (picked if picked and picked != default else None), default, lk, st


def record(P, style, by, default=None, hidden=None):
    os.makedirs(f"{P}/review", exist_ok=True)
    p, d, _, _ = pick(P)
    wr(f"{P}/review/captions.json", {"style": style, "picked": p, "default": d, "by": by, "at": time.strftime("%Y-%m-%dT%H:%M:%S"),
                                     **({"hidden": hidden} if hidden else {})})     # where the layer is off: a graphic with words is up


# ---------------------------------------------------------------- words
def words_for(P, build=None):
    """the build's own words (its timeline) when it has them, else the locked cut's"""
    for f in ([f"{build}/words.json"] if build else []) + [f"{P}/work/cut_words.json"]:
        raw = rd(f)
        if raw is None:
            continue
        raw = raw.get("words", raw) if isinstance(raw, dict) else raw
        out = []
        for x in raw:
            if isinstance(x, dict):
                if x.get("type", "word") != "word":
                    continue
                t, s, e = x.get("w", x.get("word", x.get("text"))), x.get("s", x.get("start")), x.get("e", x.get("end"))
            else:
                s, e, t = x[0], x[1], x[2]
            if t is None or s is None or not str(t).strip():
                continue
            out.append([float(s), float(e if e is not None else s), str(t).strip()])
        if out:
            if _ct():                                            # rule 7 (numbers as digits) and the pauses for lead()
                out = [list(w) for w in _ct().digits(out)]
                _ct().use_words(out)
            return f, out
    sys.exit("no words: neither the build's words.json nor work/cut_words.json")


# ---------------------------------------------------------------- no caption while a graphic with words is on screen
# the owner (2026-11-19): "If it is already seen in the motion, the animation, or the graphics, the text doesn't need to be a popup
# anymore because right now it's overlapping, which makes it messy", then, asked whether captions stay off the whole time a
# slide is up even for words it doesn't show: "Yes, hide them all". So while a slide, card, word graphic, headline or animated
# text with words is on screen, NO caption shows; captions come back the moment it leaves. Every layer made here is hidden
# for those stretches (inject: the layer's own timeline, burn: the overlay is off), the words said under a graphic are left
# out of the layer (drop_under_graphics, `words`), and `over` checks any build: CAPTION OVER WORD GRAPHIC.
SHOWN_TYPES = {"graphic", "animation", "headline", "text", "card", "quote", "title", "word", "words", "list", "panel", "slide",
               "kinetic", "lower-third", "callout", "notification", "search", "steps", "counter"}     # never image / logo / broll: their text describes a picture
TEXT_IS_WORDS = {"headline", "title", "quote", "card", "word", "words"}    # these show their text; the rest show only their `words` ("Full screen" is a label)


def _plain(t):
    t = _html.unescape(re.sub(r"<[^>]+>", " ", str(t or "")))
    return re.sub(r"^(left|right|top|bottom) of head:\s*", "", t.replace("/", " "), flags=re.I)


def _evlist(f):
    e = rd(f)
    e = e.get("events", e) if isinstance(e, dict) else e
    return [x for x in e if isinstance(x, dict)] if isinstance(e, list) else []


def build_of(P, build=None):
    b = build or (rd(f"{P}/preview.json", {}) or {}).get("build")
    if b and not os.path.isabs(b): b = os.path.join(P, b)
    return b if b and os.path.isdir(b) else None


def graphics(P, build=None):
    """[(t0, t1, text, id, scene)]: every graphic with words on screen, from the build's events.json and review/events.json"""
    b, seen, out = build_of(P, build), set(), []
    for f in ([f"{b}/events.json"] if b else []) + [f"{P}/review/events.json"]:
        for x in _evlist(f):
            ty = str(x.get("type", "")).lower()
            if x.get("layer") == "clyp-caption-layer" or ty not in SHOWN_TYPES: continue
            txt = x.get("words") or (re.sub(r"^\w+:\s*", "", str(x.get("text") or "")) if ty in TEXT_IS_WORDS else "")   # "Hook: ..." -> the words
            try: t0, t1 = float(x.get("t0")), float(x.get("t1"))
            except (TypeError, ValueError): continue
            if not _plain(txt).strip() or not 0.25 <= t1 - t0 <= 12: continue  # a marker, or a board / frame that stays up all video
            k = (round(t0, 2), round(t1, 2))
            if k not in seen: seen.add(k); out.append((t0, t1, _plain(txt).strip(), x.get("id") or x.get("slot") or ty, x.get("scene")))
    return sorted(out, key=lambda g: g[:2])


def quiet_stretches(P, build=None):
    """[[t0, t1]] merged: where no laid-on caption may show"""
    out = []
    for t0, t1, *_ in graphics(P, build):
        if out and t0 <= out[-1][1] + 0.05: out[-1][1] = max(out[-1][1], t1)
        else: out.append([round(t0, 3), round(t1, 3)])
    return out


def drop_under_graphics(P, words, build=None):
    """(kept words, [(t0, t1, text, id, words left out)]): every word said while a graphic with words is up is left out"""
    hidden, notes = set(), []
    for t0, t1, txt, gid, _ in graphics(P, build):
        under = [i for i, (s, e, w) in enumerate(words) if t0 <= (s + e) / 2 < t1]      # said under it (a word mostly before or after keeps its caption; the layer is off for the stretch anyway)
        if under: hidden.update(under); notes.append((t0, t1, txt, gid, " ".join(words[i][2] for i in under)))
    return [w for i, w in enumerate(words) if i not in hidden], notes


def say_dropped(notes):
    for t0, t1, txt, gid, said in notes:
        print(f"no captions under {gid} {t0:.2f}-{t1:.2f} (it shows \"{txt[:60]}\"): {said[:80]}")


def over(P, build=None, quiet=False):
    """CAPTION OVER WORD GRAPHIC: a caption on screen while a graphic with words is up. Any template's own captions and any
    laid-on layer (events with type caption), less the stretches the layer was hidden for (review/captions.json "hidden");
    a burned skill-made layer (Ear to Ear, Fitted Stack) with no events is read from the words it was made with
    (caplayer/<style>.words.json, else the cut's words). A template's words typed inside its own scene (the caption carries
    the graphic's `scene`: Premium Talking Head, Minimal Cards) ARE that graphic."""
    b, caps, seen = build_of(P, build), [], set()
    for f in ([f"{b}/events.json"] if b else []) + [f"{P}/review/events.json"] + sorted(
            os.path.join(P, "caplayer", x) for x in (os.listdir(f"{P}/caplayer") if os.path.isdir(f"{P}/caplayer") else []) if x.endswith(".events.json")):
        for x in _evlist(f):
            if x.get("type") != "caption" or x.get("hide") or x.get("hidden"): continue
            try: t0, t1 = float(x.get("t0")), float(x.get("t1"))
            except (TypeError, ValueError): continue
            txt = _plain(x.get("words") or x.get("text") or "").strip(); k = (round(t0, 2), txt)
            layer = x.get("layer") == "clyp-caption-layer"
            if txt and k not in seen: seen.add(k); caps.append((t0, t1, txt, None if layer else x.get("scene"), layer))
    rec = rd(f"{P}/review/captions.json", {}) or {}
    if not caps and rec.get("style") in SKILLMADE:                        # burned from the skill's own .mov: what words went in?
        f = f"{P}/caplayer/{rec['style']}.words.json"
        try: _, ws = (None, [[float(w["start"]), float(w["end"]), w["text"]] for w in rd(f, {}).get("words", [])]) if os.path.exists(f) else words_for(P)
        except SystemExit: ws = []
        caps = [(s - caption_lead(30), e + 0.25, w, None, True) for s, e, w in ws]
    masked = [(float(a), float(z)) for a, z in (rec.get("hidden") or [])]     # where the laid-on layer was switched off
    def shows(c, g0, g1):                                                  # seconds the caption is really on screen during the graphic
        a, z = max(c[0], g0), min(c[1], g1)
        if c[4]:
            for m0, m1 in masked:
                if m0 <= a + 0.02 and m1 >= z - 0.02: return 0
        return z - a
    bad = []
    for g0, g1, gtxt, gid, gsc in graphics(P, build):
        bad += [(c, g0, g1, gtxt, gid) for c in caps if shows(c, g0, g1) > 0.08 and not (gsc and c[3] == gsc)]
    for (c0, c1, ctxt, *_), g0, g1, gtxt, gid in bad:
        print(f"CAPTION OVER WORD GRAPHIC {c0:.2f}-{c1:.2f} \"{ctxt[:40]}\" while {gid} ({g0:.2f}-{g1:.2f}) shows \"{gtxt[:60]}\": no caption while a graphic with words is up")
    if not bad and not quiet: print(f"PASS no caption over a graphic with words ({len(caps)} captions, {len(graphics(P, build))} graphics with words)")
    return bad


repeats = over                                                             # the first name of this check (same day)


def scribe(words, f):
    json.dump({"words": [{"text": t, "start": s, "end": e, "type": "word"} for s, e, t in words]}, open(f, "w"), ensure_ascii=False)


def probe(v):
    j = json.loads(run(["ffprobe", "-v", "error", "-select_streams", "v:0", "-show_entries", "stream=width,height,r_frame_rate:format=duration",
                        "-of", "json", v]))
    s = j["streams"][0]
    a, b = (s.get("r_frame_rate", "30/1") + "/1").split("/")[:2]
    return {"w": s["width"], "h": s["height"], "fps": s.get("r_frame_rate", "30/1"), "fpsf": float(a) / float(b or 1), "dur": float(j["format"]["duration"])}


# ---------------------------------------------------------------- the plain chips, drawn here
def clean(t, my, upper):
    t = re.sub(r"[—–]", " ", t.replace("’", "'"))
    t = re.sub(r"^[^\w']+|[^\w']+$", "", t)
    if my:
        return re.sub(r"[။၊]", "", t)
    return t.upper() if upper else (t if re.fullmatch(r"I('[a-z]+)?", t) else t.lower())


# text never covers the face (the owner 2026-11-18: "if its covering my face, dont do that. move to side or down"). One spot for the
# whole video was placed from the face's MEDIAN size, so a caption at a moment the creator leaned in sat on his chin (crypto
# Explainer Panel, 0:09.7, 2026-11-26). Each caption is now placed from the face at its own moment.
CHIN = 1.27     # Apple Vision's face box stops near the mouth: the chin is about a quarter of the box lower (measured 2026-11-26)
AIR = 0.03      # clear air between the face (chin included) and the words, as a share of the frame (the recording's face track
                # lands within ~2 % of the face in the render, and studio_qa face-text wants 1.2 % on top)


def face_track(P):
    """the main face's boxes on the cut's clock in the full-screen frame, [(t, x, y, w, h)] as fractions; [] when unknown.
    faces.json is on the recording's clock and framing: work/edl_seconds.json and the manifest's cam_full crop map it,
    plus the camera's move-down (as studio.js placeClearOfFace)"""
    fj = rd(f"{P}/faces.json", {}) or {}
    ppl = [p for p in fj.get("people") or [] if isinstance(p, dict) and p.get("boxes")]
    if not ppl:
        return []
    main = max(ppl, key=lambda p: (p.get("share") or 0, p.get("detections") or 0))
    keeps = (rd(f"{P}/work/edl_seconds.json", {}) or {}).get("keeps")
    cx, cy, cwf, chf = ((rd(f"{P}/media/manifest.json", {}) or {}).get("crops") or {}).get("cam_full") or [0, 0, 1, 1]
    C = rd(f"{P}/choices.json", {}) or {}
    try:
        dy = float(C["moveDown"]) / 1920 if C.get("moveDown") is not None else float((((rd(f"{P}/suggest.json", {}) or {}).get("reframe") or {}).get("dy")) or 0)
    except (TypeError, ValueError):
        dy = 0.0
    out = []
    for b in main["boxes"]:
        try:
            t, bx, by, bw, bh = [float(v) for v in b[:5]]
        except (TypeError, ValueError):
            continue
        tc = t
        if keeps:
            acc, tc = 0.0, None
            for k0, k1 in keeps:
                if k0 <= t <= k1:
                    tc = acc + t - k0
                    break
                acc += k1 - k0
            if tc is None:
                continue
        out.append((tc, (bx - cx) / (cwf or 1), (by - cy) / (chf or 1) + dy, bw / (cwf or 1), bh / (chf or 1)))
    return sorted(out)


def clear_of_face(ft, t0, t1, x, y, hw, hh, tall):
    """(x, y, how, hw, hh) for a caption centred at x, y (half width hw, half height hh; fractions of the frame) that stays off
    the face, chin included, from t0 to t1: where it was (how None), under the chin ("below"), or beside the face ("beside",
    in two shorter lines when one doesn't fit). Down first, then the side (the owner's order); never into the app's bottom band or
    right-side icons on a tall video"""
    B = [b for b in ft if t0 - 0.5 <= b[0] <= t1 + 0.5]
    if not B:
        return x, y, None, hw, hh
    fx0, fx1 = min(b[1] for b in B) - AIR, max(b[1] + b[3] for b in B) + AIR
    top, chin = min(b[2] for b in B) - AIR, max(b[2] + CHIN * b[4] for b in B) + AIR
    if x + hw <= fx0 or x - hw >= fx1 or y + hh <= top or y - hh >= chin:
        return x, y, None, hw, hh
    low, right = (0.87, 0.89) if tall else (0.95, 0.97)
    if chin + 2 * hh <= low:
        return x, max(y, chin + hh), "below", hw, hh
    room_l, room_r = fx0 - 0.03, right - fx1
    side = lambda w: ((0.03 + fx0) / 2 if room_l >= room_r else (fx1 + right) / 2)
    yb = min(max(y, top + hh), low - hh)
    if max(room_l, room_r) >= 2 * hw:
        return side(hw), yb, "beside", hw, hh
    if max(room_l, room_r) >= 1.15 * hw:                          # two shorter lines beside the face
        return side(hw * 0.58), min(yb, low - 2 * hh), "beside", hw * 0.58, hh * 2
    return x, low - hh, "below", hw, hh                           # no room under or beside: as low as it may go (studio_qa face-text says)


def chip_page(P, style, words, cw, ch, dur, fps):
    """a HyperFrames page of the chip (elements class "cap", data-in / data-out, gsap sets): the same shape the caption
    template scripts write, so inject and burn treat every style alike"""
    _, _, lk, _ = pick(P)
    ct = (lk.get("capType") or {}).get("full") or {}
    px0, nw, nl, upper, mode, acc = CHIP[style]
    nw = int(ct.get("words") or nw)
    short = min(cw, ch)
    px = px0 * short / 1080 * float(ct.get("size") or 1)
    prof = rd(os.path.join(os.environ.get("HOME", os.path.expanduser("~")), ".claude", "creator-profile", "profile.json"), {}) or {}
    accent = ct.get("accentColor") or prof.get("accent") or "#F2C744"
    if not re.fullmatch(r"#[0-9A-Fa-f]{6}", str(accent)) or sum(int(accent[i:i + 2], 16) for i in (1, 3, 5)) < 200:
        accent = "#F2C744"                                       # a very dark brand colour can't be read on video
    color = ct.get("color") or "#FFFFFF"
    if "accent" in ct and not ct["accent"]:
        acc = None
    pos = (lk.get("pos") or {}).get("full") or (lk.get("autoPos") or {}).get("full") or ((rd(CAT, {}) or {}).get("defaultPositions") or {}).get("full") or {"x": 0.5, "y": 0.66}
    my = sum(bool(MYR.search(w[2])) for w in words) > len(words) * 0.3
    if my:
        nw = max(1, min(nw, 2)); px *= 0.85
    # group: nw words, break at a sentence end or a pause
    G, cur = [], []
    for w in words:
        if w[0] >= dur - 0.02:
            break
        if cur and (len(cur) >= nw or SENT.search(cur[-1][2]) or w[0] - cur[-1][1] > 0.45):
            G.append(cur); cur = []
        cur.append(w)
    if cur:
        G.append(cur)
    if _ct():                                                    # one sentence per caption, no bad breaks (shared rules 5-6)
        G = _ct().fix_groups(G, max_words=nw)
        _ct().use_words([w for g in G for w in g])
    els, tl, ev = [], [], []
    on = lambda t: max(0.0, t - caption_lead(fps, t))             # 1 frame early, none after a pause
    for gi, g in enumerate(G):
        gid = f"cl{gi:03d}"
        t0 = on(g[0][0])
        nxt = on(G[gi + 1][0][0]) if gi + 1 < len(G) else dur
        t1 = min(dur, nxt if nxt - (g[-1][1] + 0.35) < 0.3 else g[-1][1] + 0.35)
        if _ct():
            t1 = min(dur, _ct().hold(t0, t1, nxt))                # on screen long enough to read
        toks = [clean(w[2], my, upper) for w in g]
        toks = [t for t in toks if t] or [g[0][2]]
        cand = [i for i, t in enumerate(toks) if t.lower() not in STOP]
        em = max(cand, key=lambda i: len(toks[i])) if acc and cand else -1
        spans = []
        for i, t in enumerate(toks):
            cls = "w" + (" em" if i == em else "")
            spans.append(f'<span id="{gid}w{i}" class="{cls}">{_html.escape(t)}</span>')
            if mode == "word" and max(t0, on(g[min(i, len(g) - 1)][0])) > t0 + 0.002:
                tl.append(f"tl.set('#{gid}w{i}', {{opacity:0}}, {t0:.3f}); tl.set('#{gid}w{i}', {{opacity:1}}, {max(t0, on(g[min(i, len(g) - 1)][0])):.3f});")
            if mode == "lit":
                tl.append(f"tl.set('#{gid}w{i}', {{color:'{accent}'}}, {max(t0, on(g[min(i, len(g) - 1)][0])):.3f}); tl.set('#{gid}w{i}', {{color:'{color}'}}, {min(t1, g[min(i, len(g) - 1)][1] + 0.02):.3f});")
        els.append(f'<div class="cap cl {style}" id="{gid}" data-in="{t0:.3f}" data-out="{t1:.3f}">{" ".join(spans)}</div>')
        tl.append(f"tl.set('#{gid}', {{opacity:1}}, {t0:.3f}); tl.set('#{gid}', {{opacity:0}}, {t1:.3f});")
        ev.append({"id": gid, "type": "caption", "t0": round(t0, 3), "t1": round(t1, 3), "text": " ".join(toks), "words": " ".join(toks),
                   "emphasis": [toks[em]] if em >= 0 else [], "style": style})
    y = float(pos.get("y", 0.66)) * ch; x = float(pos.get("x", 0.5)) * cw
    maxw = cw * (0.76 if ch > cw else 0.6)                       # 0.76 on 9:16: centred, it ends left of the app's right-side icons (89 %)
    ft = face_track(P)                                            # each caption off the face at its own moment (CHIN, clear_of_face)
    spots = []
    for e in ev:
        tw = len(e["text"]) * 0.56 * px
        lines = 1 if tw <= maxw else 2
        hw, hh = min(maxw, tw + px * 0.6) / 2 / cw, lines * px * (1.6 if my else 1.15) / 2 / ch
        spots.append(list(clear_of_face(ft, e["t0"], e["t1"], x / cw, y / ch, hw, hh, ch > cw)))
    run = []                                                      # back-to-back captions moved down share one line (the lowest), so they don't hop
    for i in range(len(ev) + 1):
        if run and (i == len(ev) or ev[i]["t0"] - ev[run[-1]]["t1"] > 0.4 or spots[i][2] != "below"):
            low = max(spots[j][1] for j in run)
            for j in run: spots[j][1] = low
            run = []
        if i < len(ev) and spots[i][2] == "below": run.append(i)
    lo, hi = (0.082, 0.858) if ch > cw else (0.05, 0.95)          # the safe area (the owner 2026-11-27): under the top bar, above the bottom band
    for i, e in enumerate(ev):
        nx, ny, how, hw, hh = spots[i]
        sy = min(max(ny, lo + hh), hi - hh)
        if abs(sy - ny) > 1e-4:
            ny, how = sy, how or "safe"
        if how:
            w_ = 2 * hw * cw if how == "beside" else maxw
            halo = ";text-shadow:0 0 .3em rgba(0,0,0,.85),0 0 .9em rgba(0,0,0,.55),0 2px 6px rgba(0,0,0,.6)" if how == "beside" else ""   # beside the face it sits on the room (a white wall at 0:06 of the crypto edit), not the dark shirt: a halo keeps it readable
            els[i] = els[i].replace(f'id="{e["id"]}"', f'id="{e["id"]}" style="top:{ny * ch:.0f}px;left:{nx * cw - w_ / 2:.0f}px;width:{w_:.0f}px{halo}"', 1)
            e["moved"] = "inside the safe area" if how == "safe" else how + " the face"
        e["box"] = [round(nx - hw, 4), round(ny - hh, 4), round(nx + hw, 4), round(ny + hh, 4)]
    sh = "0 2px 8px rgba(0,0,0,.55), 0 0 2px rgba(0,0,0,.4)"
    base = {"one-word": "font-weight:900;letter-spacing:-.02em;", "plain": "font-weight:800;", "karaoke": "font-weight:800;",
            "serif-emphasis": "font-weight:700;", "bold-stack": "font-weight:500;", "boxed": f"font-weight:700;background:rgba(14,14,14,.82);padding:.12em .45em;border-radius:.3em;text-shadow:none;",
            "chest-small": "font-weight:700;", "minimal": "font-weight:500;", "outline": f"font-weight:800;-webkit-text-stroke:.12em #000;paint-order:stroke fill;text-shadow:none;",
            "highlight": "font-weight:800;", "bold-caps": "font-weight:900;-webkit-text-stroke:.06em #000;paint-order:stroke fill;",
            "neon": f"font-weight:700;text-shadow:0 0 .25em {accent},0 0 .6em {accent};", "hard-shadow": f"font-weight:900;text-shadow:.08em .08em 0 {accent};",
            "underline": "font-weight:800;", "signature": "font-weight:800;"}[style]
    emc = {"color": f"color:{accent};", "serif": f"font-family:Georgia,'Times New Roman',serif;font-style:italic;font-weight:600;color:{accent};",
           "big": "font-weight:900;font-size:1.45em;", "box": f"background:{accent};color:#111;padding:0 .2em;border-radius:.2em;text-shadow:none;",
           "glow": f"text-shadow:0 0 .3em {accent},0 0 .9em {accent},0 0 1.4em {accent};", "underline": f"text-decoration:underline;text-decoration-color:{accent};text-decoration-thickness:.12em;text-underline-offset:.15em;",
           "lit": ""}.get(acc or "", "")
    if style == "hard-shadow": emc = f"color:{accent};text-shadow:.08em .08em 0 #000;"
    css = f"""
@font-face {{ font-family: "ClLayer"; src: url("assets/cl-800.ttf"); font-weight: 600 900; }}
@font-face {{ font-family: "ClLayer"; src: url("assets/cl-500.ttf"); font-weight: 100 599; }}
@font-face {{ font-family: "ClLayerMy"; src: url("assets/cl-my.woff2") format("woff2"); font-weight: 100 900; }}
.cl {{ position: absolute; left: {x - maxw / 2:.0f}px; width: {maxw:.0f}px; top: {y:.0f}px; transform: translateY(-50%); text-align: center;
  font-family: "ClLayer", "ClLayerMy", sans-serif; font-size: {px:.1f}px; line-height: 1.15; color: {color}; opacity: 0; z-index: 40;
  pointer-events: none; text-shadow: {sh}; {base} }}
/* a template's own ".cap span" rule (absolute, no wrap, its own font: Explainer Panel, UI Talking Head, Coaching ...) must
   never reach these words: it stacked them on top of each other ("strong skill set" read as "sisetg", crypto edit 2026-11-26) */
.cl.cl > span.w.w {{ position: static; display: inline; left: auto; right: auto; top: auto; bottom: auto; transform: none; white-space: normal;
  opacity: 1; font: inherit; letter-spacing: inherit; color: inherit; text-shadow: inherit; text-align: inherit; background: none; padding: 0; }}
.cl.cl.{style} > .w.em {{ {emc} }}
html[lang="my"] .cl {{ letter-spacing: 0; line-height: 1.6; }}
"""
    return css, els, tl, ev, my


def chip_fonts(dst):
    os.makedirs(dst, exist_ok=True)
    F = os.path.join(SK, "talking-head-philosophy", "assets", "fonts")
    for a, b in (("Nunito-800-normal.ttf", "cl-800.ttf"), ("Nunito-500-normal.ttf", "cl-500.ttf"), ("noto-sans-myanmar-100-900-normal-myanmar.woff2", "cl-my.woff2")):
        shutil.copy2(os.path.join(F, a), os.path.join(dst, b))


# ---------------------------------------------------------------- the caption template skills' pages
def skill_page(P, style, words, video, work):
    """column / yellow: the skill's own track + plan + build (page only), in work/; returns its page's parts"""
    S = os.path.join(SK, OWN[style])
    os.makedirs(work, exist_ok=True)
    wj = f"{work}/words.json"; scribe(words, wj)
    if not os.path.exists(f"{work}/track.json"):
        run([sys.executable, S, "track", "--video", video, "--work", work])
    if not os.path.exists(f"{work}/plan.json"):
        run([sys.executable, S, "plan", "--words", wj, "--work", work, "--video", video])
    out = run([sys.executable, S, "build", "--plan", f"{work}/plan.json", "--words", wj, "--work", work, "--video", video])
    for l in out.splitlines():
        if l.startswith("WARN"): print(l)
    return parts(open(f"{work}/index.html").read()), rd(f"{work}/events.json", [])


def parts(page):
    css = re.search(r"<style>(.*?)</style>", page, re.S).group(1)
    css = "\n".join(l for l in css.splitlines() if not re.match(r"\s*(body|#root|#a-roll)\s*\{", l))
    els = re.findall(r'(<div class="cap[^"]*" id="[^"]+".*?</div>)(?=\s*(?:<div class="cap|</div>))', page, re.S)
    tl = re.findall(r"tl\.set\([^;]*\);", page.split("const tl = gsap.timeline")[1].split("window.__timelines")[0])
    lang = "my" if 'lang="my"' in page[:300] else "en"
    return css, els, tl, lang


def make(P, style, video, build=None):
    """(css, elements, tl lines, events, lang, assets dir) for any style, sized to `video`"""
    v = probe(video)
    cw, ch = (round(1080 * v["w"] / v["h"] / 2) * 2, 1080) if v["w"] > v["h"] else (1080, round(1080 * v["h"] / v["w"] / 2) * 2)
    if build and os.path.exists(f"{build}/index.html"):
        m = re.search(r'data-width="(\d+)"\s+data-height="(\d+)"', open(f"{build}/index.html").read())
        if m: cw, ch = int(m.group(1)), int(m.group(2))
    _, words = words_for(P, build)
    words, notes = drop_under_graphics(P, words, build); say_dropped(notes)   # no caption while a graphic with words is up
    work = f"{P}/caplayer/{style}"
    if style in OWN:
        (css, els, tl, lang), ev = skill_page(P, style, words, video, work)
        css = css.replace('url("assets/', f'url("assets/caplayer-{style}/')
        return css, els, tl, ev, lang, f"{work}/assets", (cw, ch)
    if style not in CHIP:
        sys.exit(f"{style}: no layer for it here" + (f" (make it with the {SKILLMADE[style]} skill's overlay, then burn --mov)" if style in SKILLMADE else ""))
    css, els, tl, ev, my = chip_page(P, style, words, cw, ch, v["dur"], v["fpsf"])
    os.makedirs(work, exist_ok=True); chip_fonts(f"{work}/assets")
    css = css.replace('url("assets/', f'url("assets/caplayer-{style}/')
    return css, els, tl, ev, "my" if my else "en", f"{work}/assets", (cw, ch)


# ---------------------------------------------------------------- inject (HyperFrames builds) and burn (any render)
A, Z = "<!-- clyp-caption-layer", "<!-- /clyp-caption-layer -->"
BLK = re.compile(re.escape(A) + r".*?" + re.escape(Z) + r"\n?", re.S)


def strip(page):
    return BLK.sub("", page)


def cmd_inject(P, build, style):
    idx = f"{build}/index.html"
    page = strip(open(idx).read())
    vid = None
    for c in (f"{P}/media/cut_master.mp4", f"{build}/assets/cam_full.mp4"):
        if os.path.exists(c): vid = os.path.realpath(c); break
    css, els, tl, ev, lang, assets, _ = make(P, style, vid, build)
    dst = f"{build}/assets/caplayer-{style}"
    shutil.rmtree(dst, ignore_errors=True); shutil.copytree(assets, dst)
    head = f'{A} -->\n<style id="clyp-caption-layer-css">{css}</style>\n{Z}\n'
    layer = (f'{A} -->\n<div id="clyp-caption-layer" data-layer-style="{style}" style="position:absolute;inset:0;z-index:60;pointer-events:none">\n'
             + "\n".join(els) + "\n</div>\n" + Z + "\n")
    quiet = quiet_stretches(P, build)                                     # no caption while a graphic with words is up
    tl = tl + [f'tl.set("#clyp-caption-layer",{{opacity:0}},{a0});tl.set("#clyp-caption-layer",{{opacity:1}},{a1});' for a0, a1 in quiet]
    body = (f'{A} -->\n<script id="clyp-caption-layer-tl">(function(){{var tl=window.__timelines&&window.__timelines.main;if(!tl)return;\n'
            + "\n".join(tl) + "\n})();</script>\n" + Z + "\n")
    page = page.replace("</head>", head + "</head>", 1)
    m = re.search(r'<div[^>]*data-composition-id="main"[^>]*>', page)
    if not m: sys.exit("no main composition in " + idx)
    page = page[:m.end()] + "\n" + layer + page[m.end():]                 # the captions inside the composition, on top (z 60)
    k = page.rfind("</body>")
    page = page[:k] + body + page[k:]                                     # their timing, after the page's own timeline exists
    if lang == "my" and 'lang="my"' not in page[:400]:
        page = page.replace("<html", '<html data-cl-lang="my"', 1)
    open(idx, "w").write(page)
    evf = f"{build}/events.json"
    cur = rd(evf, []) or []
    cur = [e for e in cur if not (isinstance(e, dict) and e.get("layer") == "clyp-caption-layer")]
    if any(isinstance(e, dict) and e.get("type") == "caption" for e in cur):
        print("WARN the build still has captions of its own in events.json: build the template with its captions OFF (caption=\"none\")")
    cur += [{**e, "layer": "clyp-caption-layer"} for e in ev]
    wr(evf, cur)
    record(P, style, f"caption_layer inject into {os.path.relpath(build, P)}", hidden=quiet)
    print(f"{len(els)} {style} captions in {idx} (and {evf}); review/captions.json written")


def cmd_burn(P, video, out, style, mov=None):
    v = probe(video)
    if not mov:
        css, els, tl, ev, lang, assets, (cw, ch) = make(P, style, video)
        F = f"{P}/caplayer/.burn-{style}"
        shutil.rmtree(F, ignore_errors=True); os.makedirs(F)
        shutil.copytree(assets, f"{F}/assets/caplayer-{style}")
        dur = round(v["dur"], 3)
        page = f"""<!doctype html><html lang="{lang}"><head><meta charset="UTF-8" /><meta name="viewport" content="width={cw}, height={ch}" />
<script src="https://cdn.jsdelivr.net/npm/gsap@3.14.2/dist/gsap.min.js"></script>
<style>body {{ margin: 0; background: transparent; }} #root {{ position: relative; width: {cw}px; height: {ch}px; overflow: hidden; }}
.cline, .cap {{ }}{css}</style></head><body>
<div id="root" data-composition-id="main" data-start="0" data-width="{cw}" data-height="{ch}" data-duration="{dur}">
{chr(10).join(els)}
</div>
<script>const tl = gsap.timeline({{ paused: true }});
{chr(10).join(tl)}
window.__timelines["main"] = tl;</script></body></html>"""
        open(f"{F}/index.html", "w").write(page)
        mov = f"{P}/caplayer/{style}.mov"
        r = subprocess.run(HF + ["render", F, "-o", mov, "--format", "mov", "--fps", v["fps"]], capture_output=True, text=True)
        if r.returncode or not os.path.exists(mov):
            sys.exit("layer render failed:\n" + (r.stderr or r.stdout)[-1500:])
        json.dump(ev, open(f"{P}/caplayer/{style}.events.json", "w"), indent=1, ensure_ascii=False)
    quiet = quiet_stretches(P)                                            # no caption while a graphic with words is up
    en = (":enable='not(" + "+".join(f"between(t,{a0:.3f},{a1:.3f})" for a0, a1 in quiet) + ")'") if quiet else ""
    if quiet: print("captions off while a graphic with words is up: " + ", ".join(f"{a0:.2f}-{a1:.2f}" for a0, a1 in quiet))
    run(["ffmpeg", "-v", "error", "-y", "-i", video, "-i", mov, "-filter_complex",
         f"[1:v]scale={v['w']}:{v['h']}[o];[0:v][o]overlay=0:0:eof_action=pass{en},format=yuv420p[v]", "-map", "[v]", "-map", "0:a?",
         "-c:v", "libx264", "-preset", "medium", "-crf", "18", "-c:a", "copy", "-movflags", "+faststart", os.path.abspath(out)])
    record(P, style, f"caption_layer burn onto {os.path.basename(video)}", hidden=quiet)
    print(os.path.abspath(out))


def cmd_check(P, quiet=False):
    p, d, _, _ = pick(P)
    if not p:
        if not quiet: print(f"PASS nothing picked: the template's own captions ({d})")
        return 0
    rec = rd(f"{P}/review/captions.json", {}) or {}
    if rec.get("style") == p:
        if not quiet: print(f"PASS the picked captions ({p}) are in: {rec.get('by')}")
        return 0
    print(f"FAIL the creator picked {p} captions on The look, but this build " + (f"used {rec.get('style')}" if rec.get("style") else f"recorded none (the template's own are {d})")
          + ": build the template with its captions off and run caption_layer.py inject / burn")
    return 1



def auto(P, d, quiet=True):
    """called by live_graphics.py after every build (and when the app opens a project): the picked captions go into the
    composition when they aren't there yet. Never doubles captions: a build that still has captions of its own (made before
    the pick, or by an engine with no off switch) is left alone with a note. No pick any more: the layer comes out."""
    idx = os.path.join(d, "index.html")
    if not os.path.exists(idx):
        return None
    page = open(idx, encoding="utf-8").read()
    p, dflt, _, _ = pick(P)
    if not p or p == "none":
        if A in page:
            open(idx, "w", encoding="utf-8").write(strip(page))
            evf = os.path.join(d, "events.json"); ev = rd(evf)
            if isinstance(ev, list): wr(evf, [e for e in ev if not (isinstance(e, dict) and e.get("layer") == "clyp-caption-layer")])
            if not quiet: print("caption layer removed (nothing picked now)")
        return None
    if f'data-layer-style="{p}"' in page:
        return "already"
    if p in SKILLMADE or (p not in OWN and p not in CHIP):
        if not quiet: print(f"caption layer: {p} is made by its own skill; not added automatically")
        return None
    own = [e for f in ("events.json", "review_events.json") for e in (rd(os.path.join(d, f), []) or [])
           if isinstance(e, dict) and e.get("type") == "caption" and e.get("layer") != "clyp-caption-layer"]
    if own:
        if not quiet: print(f"caption layer: NOT added, this build still has {len(own)} captions of its own (rebuild with its captions off)")
        return "own-captions"
    cmd_inject(P, d, p)
    return "injected"

def main():
    a = sys.argv[1:]
    if len(a) < 2 or a[0] not in ("pick", "inject", "burn", "record", "check", "words", "over", "repeats"):
        print(__doc__); sys.exit(2)
    opt = lambda k, d=None: a[a.index(k) + 1] if k in a and a.index(k) + 1 < len(a) else d
    P = project(a[1])
    p, d, lk, st = pick(P)
    style = opt("--style") or p
    if a[0] == "pick":
        how = ("the template's own captions" if not p else "no captions: build the template with captions off" if p == "none"
               else f"{p}: build the template with its captions OFF, then caption_layer.py inject (HyperFrames build) or burn")
        print(json.dumps({"picked": p, "default": d, "use": p or d, "how": how})); return
    if a[0] == "check":
        sys.exit(cmd_check(P))
    if a[0] in ("over", "repeats"):
        sys.exit(1 if over(P, opt("--build")) else 0)
    if a[0] == "words":                                                     # the words a skill-made layer (Ear to Ear, Fitted Stack) is made from
        if not opt("--out"): sys.exit("words needs --out <words.json>")
        _, ws = words_for(P, opt("--build")); kept, notes = drop_under_graphics(P, ws, opt("--build")); say_dropped(notes)
        out = os.path.abspath(opt("--out")); os.makedirs(os.path.dirname(out), exist_ok=True); scribe(kept, out)
        os.makedirs(f"{P}/caplayer", exist_ok=True); sk = opt("--style") or p or d
        if sk: scribe(kept, f"{P}/caplayer/{sk}.words.json")                 # what `repeats` reads for a burned skill layer
        print(f"{len(kept)} words -> {out} ({len(ws) - len(kept)} left out under {len(notes)} graphic(s))"); return
    if a[0] == "record":
        record(P, opt("--style") or p or d, opt("--by", "the engine")); print("review/captions.json written"); return
    if not style:
        print(f"nothing picked: the template's own captions ({d}) stay; no layer needed"); return
    if style == "none":
        if a[0] == "inject":
            f = f"{opt('--build')}/index.html"; open(f, "w").write(strip(open(f).read()))
        record(P, "none", "captions off"); print("no captions: review/captions.json says none"); return
    if a[0] == "inject":
        if not opt("--build"): sys.exit("inject needs --build <dir>")
        cmd_inject(P, os.path.abspath(opt("--build")), style)
    elif a[0] == "burn":
        if not (opt("--video") and opt("--out")): sys.exit("burn needs --video and --out")
        cmd_burn(P, os.path.abspath(opt("--video")), opt("--out"), style, opt("--mov"))


if __name__ == "__main__":
    main()
