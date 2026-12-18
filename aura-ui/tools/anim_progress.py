#!/usr/bin/env python3
"""anim_progress.py <project>/anim <pct> "<plain words>"

Claude's progress on an AI animation video (Wanted Reel, Motion Studio), shown on its Clyp page (#/ai/<id>).
Writes <anim>/progress.json {pct, note, notes: [{text, at}], at}. The last 12 notes are kept. Safe to call often.
"""
import json, os, sys, time

def main():
    if len(sys.argv) < 4:
        print(__doc__.strip()); sys.exit(2)
    d, pct, text = sys.argv[1], sys.argv[2], " ".join(sys.argv[3:]).strip()
    os.makedirs(d, exist_ok=True)
    f = os.path.join(d, "progress.json")
    try:
        cur = json.load(open(f))
    except Exception:
        cur = {}
    notes = [n for n in cur.get("notes", []) if isinstance(n, dict)]
    now = time.strftime("%Y-%m-%dT%H:%M:%S")
    if text and (not notes or notes[-1].get("text") != text):
        notes.append({"text": text, "at": now})
    try:
        p = max(0, min(100, round(float(pct))))
    except ValueError:
        p = cur.get("pct", 0)
    out = {"pct": p, "note": text or cur.get("note", ""), "notes": notes[-12:], "at": now}
    tmp = f + ".tmp"
    json.dump(out, open(tmp, "w"), ensure_ascii=False, indent=1)
    os.replace(tmp, f)
    print(f"{p}% {text}")

if __name__ == "__main__":
    main()
