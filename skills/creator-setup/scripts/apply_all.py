#!/usr/bin/env python3
"""Fill every installed skill of the creator pack from the shared profile, in one go.

    python3 scripts/apply_all.py             fill all installed pack skills; report which are ready, which still
                                             need a few answers of their own, and what to fix (TO FIX: a font file
                                             not found, a blank left unfilled), each once
    python3 scripts/apply_all.py --status    list every installed pack skill and whether it is configured (changes nothing)
    python3 scripts/apply_all.py --questions [--json]
                                             every set-up question the installed styles that are not ready still need,
                                             style by style (required first, with defaults), plus the questions several
                                             styles share (ask those once) - for answering them all in one pass (changes nothing)

A pack skill is any folder in ~/.claude/skills (or $CREATOR_SKILLS_DIR) that has setup/apply_profile.py.
"""
import json, os, re, shutil, subprocess, sys

ROOT = os.path.expanduser(os.environ.get("CREATOR_SKILLS_DIR", "~/.claude/skills"))
PFILE = os.path.join(os.path.expanduser(os.environ.get("CREATOR_PROFILE_DIR", "~/.claude/creator-profile")), "profile.json")
SELF = "creator-setup"


def run(skill, *args):
    p = subprocess.run([sys.executable, f"{ROOT}/{skill}/setup/apply_profile.py", *args], capture_output=True, text=True)
    return p.returncode, (p.stdout + p.stderr).strip()


def empty(v):
    return v in (None, "", [], {})


def shared_keys(skill):
    qf = f"{ROOT}/{skill}/setup/questions.json"
    return {q.get("key") for q in (json.load(open(qf)).get("questions", []) if os.path.exists(qf) else [])
            if q.get("scope") == "shared"}


def tilde(path):
    home = os.path.expanduser("~")
    return "~" + path[len(home):] if path == home or path.startswith(home + os.sep) else path


def to_fix(done):
    """The WARNING / UNFILLED lines each skill's fill printed, once each, in plain words. A blank that is one of that
    skill's own missing answers is left out: the NEED list already names it."""
    fonts, blanks, other = {}, {}, {}
    for st in done:
        miss = set(st.get("missing_answers", []))
        if "Traceback (most recent call last)" in st.get("detail", ""):     # a fill that crashed part way: say so, the skill may hold old values
            other.setdefault("Couldn't finish filling this skill: " + st["detail"].strip().splitlines()[-1][:200], set()).add(st["skill"])
        for line in st.get("detail", "").splitlines():
            m = re.match(r"WARNING \w+: (.+?) is not in .*/assets/fonts\b", line)
            if m:
                fonts.setdefault(m.group(1), set()).add(st["skill"])
            elif line.startswith("WARNING "):
                other.setdefault(line[len("WARNING "):].strip(), set()).add(st["skill"])
            elif line.startswith("UNFILLED "):
                m = re.match(r"UNFILLED @@([A-Z0-9_]+)@@", line)
                if m and m.group(1).lower() not in miss:
                    blanks.setdefault(m.group(1).lower(), set()).add(st["skill"])
    out = []
    if fonts:
        it = "it" if len(fonts) == 1 else "them"
        out.append(f"Fonts not found: {', '.join(sorted(fonts))} - copy {it} into {tilde(os.path.dirname(PFILE))}/assets/fonts "
                   f"(or drop {it} into the chat) and say 'redo my setup' (until then a stand-in font is used)")
    for k, ss in sorted(blanks.items()):
        out.append(f"Still blank: {k} (in {', '.join(sorted(ss))}) - an answer is missing: say 'redo my setup' and Claude asks for it")
    for w, ss in sorted(other.items()):
        out.append(f"{w} ({', '.join(sorted(ss))})")
    return out


def questions(skills):
    """What the not-ready styles still need: {"skills": {skill: [question, ...]}, "shared_missing": {key: [skills]},
    "asked_by_several": {key: [skills]}}. A question is {key, ask, default, required, work_out}; work_out = found or
    derived rather than asked (its "ask" starts with a bracket)."""
    p = json.load(open(PFILE)) if os.path.exists(PFILE) else {}
    out, shared, many = {}, {}, {}
    for s in skills:
        _, o = run(s, "--status")
        try:
            if json.loads(o).get("configured"):
                continue
        except ValueError:
            pass
        qf = f"{ROOT}/{s}/setup/questions.json"
        qs = json.load(open(qf)).get("questions", []) if os.path.exists(qf) else []
        mine = p.get("skills", {}).get(s, {})
        todo = []
        for q in qs:
            k = q.get("key")
            if not k:
                continue
            if q.get("scope") == "shared":
                if q.get("required") and empty(p.get(k)):
                    shared.setdefault(k, []).append(s)
                continue
            if not empty(mine.get(k)) or not empty(p.get(k)):      # answered for this style, or once for all (--set)
                continue
            todo.append({"key": k, "ask": q.get("ask", ""), "default": q.get("default"), "required": bool(q.get("required")),
                         "work_out": str(q.get("ask", "")).lstrip().startswith("(")})
            many.setdefault(k, []).append(s)
        todo.sort(key=lambda x: (not x["required"], x["work_out"]))
        out[s] = todo
    return {"skills": out, "shared_missing": shared, "asked_by_several": {k: v for k, v in many.items() if len(v) > 1}}


def show_questions(r):
    if not r["skills"]:
        print("Every installed style is ready: nothing left to ask.")
        return
    if r["shared_missing"]:
        print("SHARED ANSWERS STILL MISSING (ask once; save with creator-setup/setup/apply_profile.py --set key=value):")
        for k, ss in sorted(r["shared_missing"].items()):
            print(f"  - {k}  (needed by {', '.join(ss)})")
    if r["asked_by_several"]:
        print("ASKED BY SEVERAL STYLES (ask once, save the answer to each with --set-skill):")
        for k, ss in sorted(r["asked_by_several"].items()):
            print(f"  - {k}: {', '.join(ss)}")
    print("STILL TO ASK, STYLE BY STYLE (save with ~/.claude/skills/<style>/setup/apply_profile.py --set-skill key=value,")
    print("then run that style's apply_profile.py; its setup/SETUP.md has the full wording):")
    for s, qs in sorted(r["skills"].items()):
        print(f"{s}:" + ("" if qs else " no open questions - just run its apply_profile.py"))
        for q in qs:
            d = "" if q["default"] in (None, "") else f"  (default: {json.dumps(q['default'], ensure_ascii=False) if not isinstance(q['default'], str) else q['default']})"
            tag = "work out, don't ask" if q["work_out"] else ("required" if q["required"] else "optional")
            print(f"  - {q['key']} [{tag}]: {q['ask']}{d}")


def brand_files(skills):
    """The logo files apply_profile.py doesn't carry, into each skill that has an assets folder, then the default brand kit and its
    page brought up to date (scripts/brand_kit.py migrate). Neither can stop a fill: a problem is one line in the report."""
    pa = os.path.join(os.path.dirname(PFILE), "assets")
    for s in skills:
        if os.path.isdir(f"{ROOT}/{s}/assets"):
            for f in ("logo.png", "wordmark.png"):
                if os.path.exists(f"{pa}/{f}"):
                    shutil.copy2(f"{pa}/{f}", f"{ROOT}/{s}/assets/{f}")
    kit = os.path.join(os.path.dirname(os.path.abspath(__file__)), "brand_kit.py")
    if os.path.exists(kit) and os.path.exists(PFILE):
        p = subprocess.run([sys.executable, kit, "migrate"], capture_output=True, text=True)
        if p.returncode:
            print("Brand kit page not updated: " + (p.stderr or p.stdout).strip()[-200:])


def main():
    status_only = "--status" in sys.argv[1:]
    skills = sorted(d for d in os.listdir(ROOT)
                    if d != SELF and os.path.exists(f"{ROOT}/{d}/setup/apply_profile.py"))
    if not skills:
        print("No pack skills are installed yet in", ROOT)
        return
    if "--questions" in sys.argv[1:]:
        r = questions(skills)
        if "--json" in sys.argv[1:]:
            print(json.dumps(r, indent=1, ensure_ascii=False))
        else:
            show_questions(r)
        return
    ready, needs = [], []
    for s in skills:
        if status_only:
            _, out = run(s, "--status")
            st = json.loads(out)
        else:
            code, out = run(s)
            _, o2 = run(s, "--status")
            st = json.loads(o2)
            st["detail"] = out
        (ready if st["configured"] else needs).append(st)
    if not status_only:
        brand_files(skills)
    print(f"READY ({len(ready)}): " + (", ".join(x["skill"] for x in ready) or "none"))
    print(f"NEED THEIR OWN ANSWERS ({len(needs)}):")
    for x in needs:
        why = ", ".join(x["missing_answers"]) or "run its setup once"
        print(f"  - {x['skill']}: {why}")
    gap = sorted({k for x in needs for k in x["missing_answers"] if k in shared_keys(x["skill"])})
    if not os.path.exists(PFILE):
        print("Creator setup hasn't been run yet: say \"Run creator setup\" and it asks about your brand once.")
    elif gap:
        print(f"Shared answers still missing ({', '.join(gap)}): say \"Run creator setup\" and it asks only those.")
    elif needs:
        print("These ask only their own few questions the first time they are used. The brand is not asked again.")
    fix = to_fix(ready + needs)
    if fix:
        print("TO FIX:")
        for line in fix:
            print(f"  - {line}")


if __name__ == "__main__":
    main()
