#!/usr/bin/env python3
"""options_check.py <project dir> [--count N]: checks a project's visuals.json before Visuals is handed to the creator.
FAILs: a moment without exactly N options (default 3), an option whose picture (thumb / src) is missing or won't open,
and, in a pack with library/offer-only.json, an option that is neither the template's own built graphic nor one of the
pack's animations. Exit 1 when anything fails, so the plan is fixed before the creator sees grey boxes."""
import json, os, sys
a = sys.argv[1:]
if not a or a[0] in ("-h", "--help"): print(__doc__); sys.exit(0 if a else 2)
P = os.path.abspath(a[0]); N = int(a[a.index("--count") + 1]) if "--count" in a else 3
HERE = os.path.dirname(os.path.abspath(__file__))
only = None
for c in (os.environ.get("CLYP_HOME", ""), os.path.join(HERE, "..", "..", "..", ".."), os.path.join(HERE, "..", "..", "..")):
    f = os.path.join(c, "library", "offer-only.json") if c else ""
    if f and os.path.isfile(f): only = set(json.load(open(f)).get("only") or []); break
slots = (json.load(open(os.path.join(P, "visuals.json"))).get("slots") or [])
bad = []
def opens(p):
    if not p: return False
    q = p if os.path.isabs(p) else os.path.join(P, p)
    if not os.path.isfile(q) or os.path.getsize(q) < 500: return False
    try:
        from PIL import Image; Image.open(q).verify(); return True
    except ImportError: return True
    except Exception: return False
for i, s in enumerate(slots, 1):
    o = s.get("options") or []; at = f"moment {i} ({s.get('t0', 0):.1f}s)"
    if len(o) != N: bad.append(f"COUNT {at}: {len(o)} options, not {N}")
    for k, x in enumerate(o, 1):
        if not opens(x.get("thumb") or (x.get("src") if not str(x.get("src", "")).endswith((".mp4", ".mov", ".webm")) else None)):
            bad.append(f"NO PREVIEW {at} option {k}: {x.get('label') or '?'}")
        lib = x.get("libraryId") or x.get("asset")
        if only is not None and k > 1 and lib not in only:
            bad.append(f"NOT OFFERED {at} option {k}: {lib or 'not a pack animation'} (use one of {sorted(only)})")
# Jet 2026-12-19 ("why its all look same pattern, play around so they think its different"): the styles on one moment come
# from different look families, and the same piece doesn't sit on two moments in a row.
FAMILY = {"kit:steps": "rows", "kit:checklist": "rows", "kit:notifications": "stack", "kit:counter": "number",
          "kit:hook-box": "words", "kit:offer": "card", "kit:versus": "split"}
prev = set()
for i, s in enumerate(slots, 1):
    libs = [x.get("libraryId") or x.get("asset") for x in (s.get("options") or [])[1:]]
    fams = [FAMILY.get(l, l) for l in libs if l]
    at = f"moment {i} ({s.get('t0', 0):.1f}s)"
    if len(fams) != len(set(fams)): bad.append(f"SAME LOOK {at}: {libs} look alike (pick two different families: {sorted(set(FAMILY.values()))})")
    if prev & set(libs): bad.append(f"REPEAT {at}: {sorted(prev & set(libs))} was also on the moment before")
    prev = set(libs)
for b in bad: print("FAIL", b)
print(f"{'FAIL' if bad else 'PASS'}: {len(slots)} moments checked, {len(bad)} problem(s)")
sys.exit(1 if bad else 0)
