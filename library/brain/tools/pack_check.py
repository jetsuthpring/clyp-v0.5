#!/usr/bin/env python3
"""Proof that the engine's pack is untouched: every file listed in each skill's .pack.json is compared with its SHA-1.
A file that differs passes only if every removed line held a setup placeholder (@@...@@) and no line was simply added
(the setup fills placeholders in place, it never inserts lines), checked against the pristine copy in
@@CLYP_HOME@@/skills/<skill>/ (the pack as shipped).
A change the owner approved (2026-11-08: short-form templates edit horizontal footage in 16:9) keeps the file's original beside it
as <file>.orig-aurai; such a file is listed as APPROVED, not OTHER, as long as that original itself passes the check.
  python3 pack_check.py            -> summary, exit 1 if anything else changed
"""
import difflib, glob, hashlib, json, os, sys

ROOT = "@@CLYP_HOME@@"


def sha1(p):
    return hashlib.sha1(open(p, "rb").read()).hexdigest()


def unfilled(q, p):
    """'' when p differs from the shipped q only by filled-in setup placeholders, else the first line that shows otherwise."""
    a = open(q, encoding="utf-8", errors="replace").read().splitlines()
    b = open(p, encoding="utf-8", errors="replace").read().splitlines()
    sm = difflib.SequenceMatcher(None, a, b, autojunk=False)   # autojunk mis-aligns repeated lines (``` fences)
    for t, i1, i2, j1, j2 in sm.get_opcodes():
        if t in ("replace", "delete"):
            for l in a[i1:i2]:
                if "@@" not in l and l.strip():
                    return "-" + l[:120]
        if t == "insert":
            for l in b[j1:j2]:
                if l.strip():
                    return "+" + l[:120]
    return ""


def main():
    n = same = filled = 0
    bad, missing, approved = [], [], []
    for pj in sorted(glob.glob(f"{ROOT}/.claude/skills/*/.pack.json")):
        s = os.path.basename(os.path.dirname(pj))
        for rel, h in json.load(open(pj))["files"].items():
            n += 1
            p, q = f"{ROOT}/.claude/skills/{s}/{rel}", f"{ROOT}/skills/{s}/{rel}"
            if not os.path.exists(p):
                missing.append(p); continue
            if sha1(p) == h:
                same += 1; continue
            if not os.path.exists(q) or sha1(q) != h:
                bad.append((p, "no pristine copy to compare")); continue
            why = unfilled(q, p)
            if not why:
                filled += 1
            elif os.path.exists(p + ".orig-aurai") and (sha1(p + ".orig-aurai") == h or not unfilled(q, p + ".orig-aurai")):
                approved.append(p)
            else:
                bad.append((p, why))
    skills = len(glob.glob(f"{ROOT}/.claude/skills/*/.pack.json"))
    print(f"{n} pack files in {skills} skills: {same} identical, {filled} differ only by setup placeholders, "
          f"{len(bad)} OTHER changes, {len(missing)} missing" + (f"; {len(approved)} approved AURAi changes (original kept as .orig-aurai)" if approved else ""))
    for p, why in bad: print("  CHANGED", p, "|", why)
    for p in missing: print("  MISSING", p)
    for p in approved: print("  APPROVED", p)
    sys.exit(1 if bad or missing else 0)


if __name__ == "__main__":
    main()
