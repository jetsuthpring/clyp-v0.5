"""Hook template search: the proven hook library (586 templates from real reels, copied read only from Script Studio's
library/hooks/viral-hook-library.json into library/brain/hooks/) searched by what the template DOES, on device.

  search(idea, fmt=None, k=8, short=False)
    idea   what the video is about and the tension the text hook should carry (plain words, English or Burmese)
    fmt    one of the five proven on-screen formats (FORMATS), or a library angle ("Mistake / warning", ...)
    short  only templates whose example (or template) is 8 words or fewer: the on-screen text hook length

It only retrieves templates. Claude adapts one to the clip (aurai-hooks skill); a template is never pasted as is.
Vectors are cached per model in library/brain/hooks/vectors-<model>.npz, rebuilt when the library text changes.
"""
import hashlib, json, os, re

import numpy as np

from . import paths

LIB = os.path.join(paths.BRAIN, "hooks", "viral-hook-library.json")
# The five proven on-screen text hook formats (MinoAI study), mapped onto the library's angles.
FORMATS = {
    "Who it's for": {"angles": ["Audience callout", "Relatable / POV"]},
    "Question": {"question": True},
    "Number": {"angles": ["List / tips", "Money breakdown", "Result / desire"], "number": True},
    "How-to": {"angles": ["How-to / tutorial"]},
    "Word by word": {"short": True},
}
NUM = re.compile(r"\d|\[(?:number|#|x)\]|\bX+\b|\b(?:one|two|three|four|five|six|seven|ten|hundred)\b", re.I)


def library():
    return json.load(open(LIB, encoding="utf-8"))


def example(h):
    return h.get("hook") or h.get("example") or (h.get("examples") or [None])[0] or ""


def words(t):
    return len(re.sub(r"[_\[\]()]+", " ", t).split())


def _text(h):
    return f"{h['template']} | {h.get('when', '')} | {', '.join(h.get('angles', []))}"


def _vectors(lib, model):
    from . import embed
    texts = [_text(h) for h in lib]
    sig = hashlib.sha1("\n".join(texts).encode()).hexdigest()
    f = os.path.join(os.path.dirname(LIB), f"vectors-{model}.npz")
    if os.path.exists(f):
        z = np.load(f)
        if str(z["sig"]) == sig:
            return z["v"]
    v = embed.get(model).passages(texts)
    np.savez(f, v=v, sig=sig)
    return v


def fits(h, fmt):
    if not fmt:
        return True
    rule = FORMATS.get(fmt)
    if rule is None:                                   # a plain library angle
        return fmt in h.get("angles", [])
    ex = example(h) or h["template"]
    if rule.get("question") and "?" not in h["template"]:
        return False
    if rule.get("short") and words(ex) > 8:
        return False
    if rule.get("number") and not NUM.search(h["template"] + " " + ex):
        return False
    return not rule.get("angles") or bool(set(rule["angles"]) & set(h.get("angles", [])))


def search(idea, fmt=None, k=8, short=False, model=None):
    model = model or paths.DEFAULT_MODEL
    lib = library()
    from . import embed
    q = embed.get(model).query(idea)
    sims = _vectors(lib, model) @ q
    out = []
    for i in np.argsort(-sims):
        h = lib[i]
        if not fits(h, fmt) or (short and words(example(h) or h["template"]) > 8):
            continue
        out.append({"id": h["id"], "template": h["template"], "example": example(h), "angles": h.get("angles", []),
                    "when": h.get("when", ""), "views": h.get("views"), "creator": h.get("creator"), "similarity": round(float(sims[i]), 3)})
        if len(out) >= k:
            break
    return {"idea": idea, "format": fmt, "model": model, "results": out}


def get(hid):
    return next((h for h in library() if h["id"] == hid), None)
