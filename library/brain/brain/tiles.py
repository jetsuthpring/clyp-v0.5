"""The pictures INSIDE a project's built graphics: are they the real ones, or filler? (Clyp, 2026-11-09)

the owner on raw yap 2: the Depth UI graphics were filled from the same 12 stock photos (a phone at sunset, a camera rig,
a ring light), each up to 11 times across the video, so "the viral video" tile was "just using some random phone
image", and "Day in the life," got a man with a gimbal. "i want our system to fix it so we dont have erro like this
in future".

audit(project) reads every option of visuals.json (its picture, or the pictures its HTML page loads) and refuses:
  REUSED  one picture in more than one moment, unless that moment's brief marks it `"same": true` (on the slot or an `inside` entry) (the
          same idea on every platform is the point there)
  FILLER  a moment whose brief asks for real videos (`find`, or `inside` with `find`) showing pictures that are not
          real covers (fetched by tools/real_covers.py into visuals/real/, listed in its covers.json)
  CROWDED more than 4 pictures in one option (the owner: "2x2 pic max ... in any style")
brain tiles <project> prints them (exit 1 when any); suggest puts them in its flags, so the style's own options are
fixed before the creator sees them.
"""
import json, os, re
from urllib.parse import unquote

from . import meaning

IMG = re.compile(r"""(?:src=|url\()["']?([^"')\s>]+\.(?:jpe?g|png|webp|gif|avif))""", re.I)
SKIP = ("aura-lib/", "/fonts/", "/assets/fonts")


def _abs(project, p):
    p = unquote(p.replace("file://", ""))
    return os.path.normpath(p if os.path.isabs(p) else os.path.join(project, p))


def pictures(project, opt):
    """The picture files one option shows (its own file, or what its page loads)."""
    out = []
    html = opt.get("html")
    if html:
        f = _abs(project, html)
        if os.path.exists(f):
            for m in IMG.findall(open(f, encoding="utf-8", errors="ignore").read()):
                if not any(k in m for k in SKIP):
                    out.append(_abs(os.path.dirname(f), m) if not (m.startswith("file://") or os.path.isabs(m)) else _abs(project, m))
    else:
        src = opt.get("src") or ""
        if re.search(r"\.(jpe?g|png|webp|avif)$", src, re.I):
            out.append(_abs(project, src))
    return list(dict.fromkeys(out))


def real_files(project):
    got = set()
    for cj in (os.path.join(project, "visuals", "real", "covers.json"),):
        if os.path.exists(cj):
            for r in json.load(open(cj, encoding="utf-8")):
                got.add(os.path.basename(r.get("file", "")))
    return got


def audit(project):
    vis = json.load(open(os.path.join(project, "visuals.json"), encoding="utf-8"))
    brief = meaning.load(project) or {}
    real = real_files(project)
    used, bad = {}, []
    for sl in vis.get("slots", []):
        sid = sl.get("id")
        sb = (brief.get("slots") or {}).get(sid) or {}
        wants_real = bool((sb.get("find") or {}).get("q") if isinstance(sb.get("find"), dict) else False) or \
            any(isinstance(x, dict) and x.get("find") for x in sb.get("inside") or [])
        same_ok = bool(sb.get("same")) or any(isinstance(x, dict) and x.get("same") for x in sb.get("inside") or [])
        for i, o in enumerate(sl.get("options") or []):
            pics = pictures(project, o)
            if len(pics) > 4:
                bad.append(f"CROWDED {sid} option {i + 1} ({o.get('label', '')[:50]}): {len(pics)} pictures, 4 at most (a 2x2)")
            for p in pics:
                used.setdefault(p, {}).setdefault(sid, same_ok)
            if wants_real and pics:
                fake = [os.path.basename(p) for p in pics if os.path.basename(p) not in real]
                if fake:
                    bad.append(f"FILLER {sid} option {i + 1} ({o.get('label', '')[:50]}): the brief asks for real videos, "
                               f"but it shows {', '.join(fake[:4])}{' ...' if len(fake) > 4 else ''}: use the real covers "
                               f"(tools/real_covers.py --meaning meaning.json --slot {sid} {project}/visuals/real)")
    for p, sids in used.items():
        if len(sids) > 1 and not all(sids.values()):
            bad.append(f"REUSED {os.path.basename(p)} in {len(sids)} moments ({', '.join(sids)}): every moment gets its own "
                       f"picture of what it means (mark `\"same\": true` in `inside` only when repeating it is the point)")
    return bad
