"""Pooling for the golden set (standard IR practice): for each test line, the union of the top results of every system
being compared, shown without saying which system found it, so each candidate can be judged on its own.
  python3 tools/pool.py tests/golden/lines.json [--ids E01,M03] [--models a,b]  -> prints the pool per line
"""
import argparse, json, os, sys
sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
from brain import embed, paths, search
from brain.store import Store

STYLE, TYPES = "personal-short-form-reels", ["broll", "image"]


def pool(line, s, models, k=10):
    got = {}
    runs = [dict(keyword_only=True)] + [dict(model=m, floor=-1) for m in models] + [dict(model=m, floor=-1, meaning_only=True) for m in models]
    for kw in runs:
        try:
            r = search.search(line, STYLE, types=TYPES, k=k, store=s, **kw)
        except SystemExit:
            continue
        for x in r["results"]:
            got.setdefault(x["id"], x)
    return got


if __name__ == "__main__":
    ap = argparse.ArgumentParser(); ap.add_argument("lines"); ap.add_argument("--ids"); ap.add_argument("--models", default=paths.DEFAULT_MODEL)
    ap.add_argument("--skip-judged", help="judgments.json: leave out ids already judged for a line")
    a = ap.parse_args()
    L = json.load(open(a.lines)); s = Store("default")
    J = json.load(open(a.skip_judged)) if a.skip_judged and os.path.exists(a.skip_judged) else {}
    want = set(a.ids.split(",")) if a.ids else None
    for q in L:
        if want and q["id"] not in want: continue
        P = pool(q["line"], s, a.models.split(","))
        done = set((J.get(q["id"]) or {}).get("judged", []))
        print(f"\n## {q['id']} [{q['lang']}] {q['line'][:160]}" + (f"   (means: {q['gloss']})" if q.get("gloss") else ""))
        for i, x in sorted(P.items()):
            if i in done: continue
            print(f"  {i:<24} {x['type']:<5} {x['text'].split(':', 1)[-1].strip()[:150]}")
