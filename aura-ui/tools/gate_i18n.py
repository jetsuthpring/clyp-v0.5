#!/usr/bin/env python3
"""Run the /burmese gate (~/.claude/skills/burmese/scripts/check.py) on every Myanmar UI line, one line at a time.

A UI dictionary is a list of separate labels, not prose: the gate's cross-sentence checks (staccato runs, parallel
stacks) and the density bands only mean something on running text, so each line is checked on its own with the gate's
own functions: the Humanizer checks, literary markers, ခင်ဗျား / မင်း, ...လေ။ endings and the owner's word list.
Prints every failing line; exit 1 if any."""
import contextlib, glob, importlib.util, io, json, os, re, sys

spec = importlib.util.spec_from_file_location("check", os.path.expanduser("~/.claude/skills/burmese/scripts/check.py"))
C = importlib.util.module_from_spec(spec); spec.loader.exec_module(C)
UI = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
D = {}
# optional: a folder of other Myanmar line files to gate the same way (i18n/lib: library descriptions keyed by asset id)
DIR = sys.argv[1] if len(sys.argv) > 1 else os.path.join(UI, "i18n")
for f in sorted(glob.glob(os.path.join(DIR, "*.json"))):
    D.update(json.load(open(f, encoding="utf-8")))
fails = []
for k, v in D.items():
    probs = []
    try:
        with contextlib.redirect_stdout(io.StringIO()):
            C.humanizer(v, probs)          # includes the owner's word list
    except Exception as e:
        probs.append(f"humanizer error {e}")
    for m in C.LITERARY_HARD:
        if C.count(v, m) > 0:
            probs.append(f"literary {m}")
    for m in ("ခင်ဗျား", "မင်း"):
        if C.count(v, m) > 0:
            probs.append(f"pronoun {m}")
    if re.search(r"လေ(?=[။\n]|$)", v):
        probs.append("ends on လေ")
    if probs:
        fails.append((k, v, probs))
for k, v, p in fails:
    print("FAIL", json.dumps(k, ensure_ascii=False)[:90], "=>", v[:90], p)
print(f"{len(D)} lines, {len(fails)} failing")
sys.exit(1 if fails else 0)
