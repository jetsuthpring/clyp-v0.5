"""Burmese captions through the engine's caption styles, his scripts unchanged (Phase 9, behind the per-project switch).

    python3 -m my.captions <project> --style fitted-stacked-captions sheet|preview|final|overlay
                           [--plan plan.json | --auto] [--font pyidaungsu|pyidaungsu-regular|noto] [--gap 30]
                           [--video V] [--audio A] [--out O] [--work W]
    python3 -m my.captions <project> --review                       # the spots the transcriber got wrong, to read
    python3 -m my.captions <project> --mark 2 --as fixed|ok [--note ".."]   # after the read (a fix is the creator's word edit)

What it rewrites (inputs only, all under <project>/work/burmese/; the engine's files are read, never written):
  words.json  a copy of the engine's work/cut_words.json with "။" on the last chunk before a pause of 0.6 s or more (and at
              the end). The styles' own matching drops "။", so the text still matches the transcript.
  plan.json   fitted-stacked-captions: Claude's plan (or --auto: plain lines grouped by width, never across a "။") with
              the Burmese font as fontCaption/fontAccent, letter-spacing 0 and a wider gap (Burmese marks stack above and
              below the line; 5 px let small lines touch the anchor). "။" is shown where a sentence ends, as the style
              shows full stops. Each caption carries `said` (the same words), so the style's English rules (3-5 words a
              line) don't count Burmese phrase chunks as words; this module's own rules replace them.
Checks before anything renders:
  - the chosen font has every character in the captions (Chrome would silently draw a missing one in another font);
  - a caption never runs across a sentence end (warning for sheet/preview, refused for final/overlay);
  - review gate: final/overlay are refused while any transcriber spot in work/burmese/review.json is still open.
    Nothing here corrects Burmese: a fix comes from the creator (a word edit) or a spelling read with the burmese skill.
ear-to-ear-captions: refused for now; see EAR_NOTE.
"""
import argparse, json, os, re, subprocess, sys, time

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.dirname(HERE))
from brain import paths
from my import chunks
from my.transcribe import switch

SKILLS = f"{paths.ROOT}/.claude/skills"
FIT = f"{SKILLS}/fitted-stacked-captions/scripts/fit_captions.py"
FONTS = {"pyidaungsu": f"{HERE}/fonts/pyidaungsu/Pyidaungsu-2.5.3_Bold.ttf",
         "pyidaungsu-regular": f"{HERE}/fonts/pyidaungsu/Pyidaungsu-2.5.3_Regular.ttf",
         "noto": f"{HERE}/fonts/noto-sans-myanmar/noto-sans-myanmar-100-900-normal-myanmar.woff2"}   # Burmese letters only
STOP, PAUSE = "။", 0.6
GAP = 30               # px between the anchor and the small lines (the style's 5 is tuned for Latin; 14 still let a line sit between stacked marks on C0209, 30 clears them)
MAXW, SMALL = 860, 52  # auto plan: one plain line, measured at the style's plain-line size, kept inside its 940 px
EAR_NOTE = ("ear-to-ear-captions takes its font only from the creator profile (no per-video font option like "
            "fitted-stacked-captions' fontCaption), and on this Mac it can't find even the profile's Helvetica Neue "
            "(it looks fonts up with fc-list, which isn't installed), so it doesn't run here in English either. "
            "Burmese for it needs a decision from the owner; its word input is ready (ear_words).")
KEYS = ("pre", "em", "post")


def _rd(f, d=None):
    try:
        return json.load(open(f, encoding="utf-8"))
    except (OSError, ValueError):
        return d


def _wr(f, o):
    os.makedirs(os.path.dirname(f), exist_ok=True)
    t = f + ".tmp"; json.dump(o, open(t, "w", encoding="utf-8"), ensure_ascii=False, indent=1); os.replace(t, f)


# ---------- fonts
_cmaps = {}


def missing_glyphs(text, font):
    """Characters in text the font file has no glyph for (spaces ignored). fontTools reads .ttf/.otf/.woff2."""
    if font not in _cmaps:
        from fontTools.ttLib import TTFont
        _cmaps[font] = set(TTFont(font, fontNumber=0).getBestCmap())
    return sorted({c for c in text if not c.isspace() and ord(c) not in _cmaps[font]})


# ---------- sentence ends
def add_stops(words, pause=PAUSE):
    """[{w,s,e}] -> a copy with "။" on the last Burmese chunk before a pause >= pause seconds, and on the last one."""
    out = [dict(w) for w in words]
    for i, w in enumerate(out):
        t = str(w["w"])
        if not chunks.is_my(t) or t.endswith(STOP) or re.search(r"[.?!]$", t):
            continue
        if i + 1 == len(out) or float(out[i + 1]["s"]) - float(w["e"]) >= pause:
            w["w"] = t + STOP
    return out


# Sentence-final endings (spoken register). A chunk ending in one of these, followed by even a short pause in the
# RECORDING, ends a sentence. the engine's fast cut shortens pauses to ~0.1-0.5 s, so a pause on the cut clock alone misses
# most sentence ends; the recording's own pause (cut_words "src" -> el.json) is the speaker's.
FINAL = ("ပါတယ်", "ပါပြီ", "ပါမယ်", "ပါဘူး", "တယ်", "ပြီ", "ဘူး", "မယ်", "နော်", "ပေါ့", "လား", "လဲ", "ပါ")
SHORT = 0.25
# ...and endings that always continue the sentence (object, topic, linking, purpose, condition, "because"): a pause after
# one of these is the speaker thinking, never a sentence end.
CONTINUE = ("ကို", "တဲ့", "တော့", "နဲ့", "ရဲ့", "လို့", "ရင်", "ပြီး", "ဖို့", "အတွက်", "သဖြင့်", "ကနေ", "မှ", "လည်း", "က", "မှာ",
            "ဆိုတော့", "ပေမဲ့", "ပေမယ့်", "ကြောင့်")


def raw_gaps(words, el_words):
    """gap after each cut word in the RECORDING (seconds), via cut_words' "src" index into el.json's word items; None if
    unknown."""
    ew = [w for w in (el_words or []) if w.get("type", "word") == "word" and str(w.get("text", "")).strip()]
    out = []
    for w in words:
        i = w.get("src")
        out.append(float(ew[i + 1]["start"]) - float(ew[i]["end"]) if isinstance(i, int) and 0 <= i < len(ew) - 1 else None)
    return out


def sentence_stops(words, el_words=None, pause=PAUSE, short=SHORT):
    """[{w,s,e,src}] -> a copy with "။" where a sentence ends: the last chunk; a pause of `pause` s or more (in the recording
    when el_words is given, else on the cut clock) after a chunk that doesn't end in a CONTINUE particle; or a chunk ending
    in a sentence-final particle followed by `short` s."""
    if not el_words:                       # no recording clock: the Phase 9 rule (pause on the cut clock) exactly
        return add_stops(words, pause)
    out = [dict(w) for w in words]
    rg = raw_gaps(out, el_words)
    for i, w in enumerate(out):
        t = str(w["w"])
        if not chunks.is_my(t) or t.endswith(STOP) or re.search(r"[.?!]$", t):
            continue
        last = i + 1 == len(out)
        g = rg[i] if rg[i] is not None else (None if last else float(out[i + 1]["s"]) - float(w["e"]))
        if last or (g is not None and ((t.endswith(FINAL) and g >= short) or (g >= pause and not t.endswith(CONTINUE)))):
            w["w"] = t + STOP
    return out


def ear_words(words):
    """For ear-to-ear-captions (breaks on [.?!], hides full stops on screen): "။" becomes "." so a pair ends on it and
    nothing shows, exactly like an English full stop."""
    return [dict(w, w=str(w["w"])[:-1] + ".") if str(w["w"]).endswith(STOP) else dict(w) for w in words]


def burmese_words(project):
    cw = _rd(f"{project}/work/cut_words.json")
    if not cw:
        raise SystemExit("no work/cut_words.json yet: the engine's final cut writes it (studio_cut.py <project> --final)")
    el = (_rd(f"{project}/work/el.json", {}) or {}).get("words")
    W = sentence_stops(cw, el)
    _wr(f"{project}/work/burmese/words.json", W)
    return W


# ---------- review gate
def review(project):
    """work/burmese/review.json: one item per spot the transcriber flagged (el.json _burmese.review). New spots are added,
    marks are kept."""
    f = f"{project}/work/burmese/review.json"
    R = _rd(f, {"items": []})
    have = {i["what"] for i in R["items"]}
    for what in ((_rd(f"{project}/work/el.json", {}) or {}).get("_burmese") or {}).get("review") or []:
        if what not in have:
            R["items"].append({"n": len(R["items"]) + 1, "what": what, "status": "open", "note": ""})
    _wr(f, R)
    return R


def mark(project, n, status, note=""):
    if status not in ("fixed", "ok"):
        raise SystemExit("mark an item 'fixed' (the creator corrected it) or 'ok' (read, and it is right as it is)")
    R = review(project)
    it = next((i for i in R["items"] if i["n"] == n), None)
    if not it:
        raise SystemExit(f"no review item {n}")
    it.update(status=status, note=note, at=time.strftime("%Y-%m-%dT%H:%M:%S"))
    _wr(f"{project}/work/burmese/review.json", R)
    return it


def open_items(project):
    return [i for i in review(project)["items"] if i["status"] == "open"]


# ---------- fitted-stacked-captions
def _measure(font):
    from PIL import ImageFont
    f = ImageFont.truetype(font, SMALL) if not font.endswith(".woff2") else None
    return (lambda t: f.getlength(t)) if f else (lambda t: len(t) * SMALL * 0.42)


def auto_plan(words, font, maxw=MAXW):
    """Plain one-line captions: chunks added while the line fits, and a line always ends at a sentence end."""
    meas, caps, cur = _measure(font), [], []
    for w in words:
        t = str(w["w"])
        if cur and meas(" ".join(cur + [t])) > maxw:
            caps.append(cur); cur = []
        cur.append(t)
        if t.endswith(STOP):
            caps.append(cur); cur = []
    if cur:
        caps.append(cur)
    return {"cy": 1125, "lead": 0.22, "captions": [{"id": f"cap{i:02d}", "pre": " ".join(c)} for i, c in enumerate(caps)]}


def burmese_plan(plan, words, font, gap=GAP):
    """Claude's plan -> the Burmese copy (see the module doc). Returns (plan, problems)."""
    P = json.loads(json.dumps(plan)); problems = []
    P.update(fontCaption=font, fontAccent=font, trackSmall=0, trackAnchor=0)
    P["gap"] = max(float(P.get("gap", 0) or 0), gap)
    pos = 0
    for c in P["captions"]:
        if c.get("said") or c.get("hide"):          # the creator's own word edit: their words stand
            pos += len((c.get("said") or " ".join(c.get(k, "") for k in KEYS)).split()); continue
        toks = [(k, n) for k in KEYS for n, _ in enumerate((c.get(k) or "").split())]
        parts = {k: (c.get(k) or "").split() for k in KEYS}
        for j, (k, n) in enumerate(toks):
            if pos + j >= len(words):
                break
            if str(words[pos + j]["w"]).endswith(STOP) and not parts[k][n].endswith(STOP):
                parts[k][n] += STOP
            if parts[k][n].endswith(STOP) and j < len(toks) - 1:
                problems.append(f"{c.get('id')}: runs across a sentence end after '{parts[k][n]}': split it there")
        for k in KEYS:
            if c.get(k):
                c[k] = " ".join(parts[k])
        c["said"] = " ".join(x for k in KEYS for x in parts[k])
        pos += len(toks)
    return P, problems


def run(project, style, mode, plan=None, auto=False, font="pyidaungsu", gap=GAP, video=None, audio=None, out=None, work=None):
    project = os.path.abspath(project)
    if not switch(project):
        raise SystemExit(f"{project}: Burmese captions are off for this project (python3 -m my.transcribe --enable <project>)")
    if style == "ear-to-ear-captions":
        raise SystemExit("ear-to-ear-captions: not yet. " + EAR_NOTE)
    if style != "fitted-stacked-captions":
        raise SystemExit(f"{style}: no Burmese support yet (fitted-stacked-captions only)")
    ff = FONTS.get(font, font)
    if not os.path.exists(ff):
        raise SystemExit(f"font not found: {ff}")
    words = burmese_words(project)
    if auto:
        src = auto_plan(words, ff)
    elif plan:
        src = _rd(plan)
        if not src:
            raise SystemExit(f"can't read the plan {plan}")
    else:
        raise SystemExit("give Claude's plan (--plan plan.json) or --auto")
    P, problems = burmese_plan(src, words, ff, gap)
    text = " ".join(c.get(k, "") for c in P["captions"] for k in KEYS + ("said",))
    miss = missing_glyphs(text, ff)
    if miss:
        raise SystemExit(f"the font {os.path.basename(ff)} has no glyph for {' '.join(miss)} "
                         f"({', '.join(f'U+{ord(c):04X}' for c in miss)}): Chrome would draw them in another font. Pick another font.")
    gate = open_items(project)
    for p in problems:
        print("BURMESE RULE:", p)
    for i in gate:
        print(f"READ {i['n']}: {i['what']}")
    if mode in ("final", "overlay"):
        if problems:
            raise SystemExit("fix the Burmese rule problems above before the final")
        if gate:
            raise SystemExit(f"{len(gate)} transcriber spot(s) still open: read them, then fix (a word edit) or mark "
                             f"them (python3 -m my.captions <project> --mark N --as fixed|ok) before the final")
    elif gate:
        print(f"note: {len(gate)} spot(s) to read before the final")
    W = os.path.abspath(work or f"{project}/work/burmese/fitted")
    _wr(f"{project}/work/burmese/plan.json", P)
    cmd = [sys.executable, FIT, mode, "--plan", f"{project}/work/burmese/plan.json", "--words", f"{project}/work/burmese/words.json", "--work", W]
    for k, v in (("--video", video), ("--audio", audio), ("--out", out)):
        if v:
            cmd += [k, v]
    r = subprocess.run(cmd)
    if r.returncode:
        raise SystemExit(r.returncode)
    return P


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("project"); ap.add_argument("mode", nargs="?", choices=["sheet", "preview", "final", "overlay"])
    ap.add_argument("--style", default="fitted-stacked-captions"); ap.add_argument("--plan"); ap.add_argument("--auto", action="store_true")
    ap.add_argument("--font", default="pyidaungsu"); ap.add_argument("--gap", type=float, default=GAP)
    for k in ("--video", "--audio", "--out", "--work"):
        ap.add_argument(k)
    ap.add_argument("--review", action="store_true"); ap.add_argument("--mark", type=int); ap.add_argument("--as", dest="status")
    ap.add_argument("--note", default="")
    a = ap.parse_args()
    p = os.path.abspath(a.project)
    if a.review:
        for i in review(p)["items"]:
            print(f"{i['n']:>2} {i['status']:<6} {i['what']}" + (f"  ({i['note']})" if i.get("note") else ""))
        return
    if a.mark:
        it = mark(p, a.mark, a.status or "", a.note); print(f"{it['n']} {it['status']}: {it['what']}"); return
    if not a.mode:
        raise SystemExit("give a mode: sheet, preview, final or overlay")
    run(p, a.style, a.mode, a.plan, a.auto, a.font, a.gap, a.video, a.audio, a.out, a.work)


if __name__ == "__main__":
    main()
