"""Checks a Studio project's text hook options (suggest.json hookOptions, the Hook stage's "What it says" cards) against
AURAi's text hook rules (aurai-hooks skill) and the engine's own (edit-studio references/hooks.md). Read only.

FAIL (rewrite it): placeholder left in ([..], (..), ___), more than 8 words (English), more than 2 lines, a vague phrase,
  a number the creator never said, no library template named (`template`: an H-id from the hook library), a Burmese
  line that fails the burmese skill's check.py Humanizer section; for the set: fewer than 3 or more than 5 options, or
  hookText not the first option's text.
WARN (look again): a line over about 30 characters (the engine: the hook never wraps), the text mostly repeats the spoken
  opening, two options on the same angle, no `why`.
"""
import json, os, re, subprocess, sys, tempfile

from . import hooks

CHECK = os.path.join(os.environ.get("REAL_HOME") or os.path.expanduser("~"), ".claude/skills/burmese/scripts/check.py")
VAGUE = ["change your life", "level up", "next level", "game changer", "game-changer", "secret sauce", "running it up",
         "you need to see this", "you won't believe", "mind blowing", "mind-blowing", "unlock your potential"]
NUMWORDS = {"one": 1, "two": 2, "three": 3, "four": 4, "five": 5, "six": 6, "seven": 7, "eight": 8, "nine": 9, "ten": 10,
            "eleven": 11, "twelve": 12, "twenty": 20, "fifty": 50, "hundred": 100, "hundreds": 100, "thousand": 1000}
STOP = set("a an the to of and or is are you your it this that for in on with i my me we our so just".split())
MY = re.compile(r"[က-႟]")


def _rd(f, d=None):
    try:
        return json.load(open(f, encoding="utf-8"))
    except (OSError, ValueError):
        return d


def toks(t):
    return re.findall(r"[a-z0-9']+", t.lower())


def nums(t):
    out = {int(n) for n in re.findall(r"\d+", t.replace(",", ""))}
    return out | {NUMWORDS[w] for w in toks(t) if w in NUMWORDS}


def said_text(project):
    cw = _rd(f"{project}/work/cut_words.json")
    if cw:
        return " ".join(w.get("w", "") for w in cw)
    cut = _rd(f"{project}/cut.json", {}) or {}
    return " ".join(w.get("w", "") for c in cut.get("clips", []) for w in c.get("words", []))


def opening(said):
    m = re.split(r"(?<=[.?!။])\s", said, maxsplit=1)
    return m[0] if m else said


def burmese_ok(lines):
    if not os.path.exists(CHECK):
        return False, "burmese check.py not found"
    with tempfile.NamedTemporaryFile("w", suffix=".txt", delete=False, encoding="utf-8") as f:
        f.write("\n".join(l.rstrip("။") + "။" for l in lines)); p = f.name
    try:
        out = subprocess.run([sys.executable, CHECK, p], capture_output=True, text=True, timeout=60).stdout
    finally:
        os.unlink(p)
    hum = out.split("HUMANIZER", 1)[-1]
    bad = re.findall(r"^\s*FAIL.*$", hum, re.M)
    return ("HUMANIZER" in out and not bad), "; ".join(b.strip() for b in bad) or ("" if "HUMANIZER" in out else "no Humanizer section")


def check_option(o, said, lib_ids):
    fail, warn = [], []
    text = str(o.get("text", "")); lines = text.split("\n"); flat = " ".join(lines)
    my = bool(MY.search(flat))
    if re.search(r"[\[\]]|_{2,}|\(.*\)", flat):
        fail.append("placeholder left in")
    if len(lines) > 2:
        fail.append(f"{len(lines)} lines (2 at most)")
    if not my and len(flat.split()) > 8:
        fail.append(f"{len(flat.split())} words (8 at most)")
    for l in lines:
        if len(l) > (24 if my else 32):
            warn.append(f"line '{l}' is {len(l)} characters: it may wrap or shrink")
    low = flat.lower()
    for v in VAGUE:
        if v in low:
            fail.append(f"vague phrase '{v}'")
    unsaid = sorted(nums(flat) - nums(said))
    if unsaid and not my:
        fail.append(f"number(s) never said in the video: {unsaid}")
    if not o.get("template"):
        fail.append("no library template named (template: H-id)")
    elif o["template"] not in lib_ids:
        fail.append(f"template {o['template']} is not in the hook library")
    content = [t for t in toks(flat) if t not in STOP]
    op = set(toks(opening(said)))
    if content and sum(t in op for t in content) / len(content) >= 0.8:
        warn.append("mostly repeats the spoken opening: add who it's for or the stake instead")
    if not o.get("why"):
        warn.append("no why for the creator")
    if o.get("next") and not my and len(str(o["next"]).split()) > 8:
        fail.append("next line over 8 words")
    return fail, warn, my


def check(project):
    project = os.path.abspath(project)
    sg = _rd(f"{project}/suggest.json", {}) or {}
    opts = [o for o in sg.get("hookOptions") or [] if isinstance(o, dict) and o.get("text")]
    said = said_text(project)
    lib_ids = {h["id"] for h in hooks.library()}
    rep = {"project": os.path.basename(project), "spoken_opening": opening(said)[:200], "options": [], "set": {"fail": [], "warn": []}}
    if not 3 <= len(opts) <= 5 and not any(o.get("asked") for o in opts):
        rep["set"]["fail"].append(f"{len(opts)} options (3 to 5)")
    if opts and sg.get("hookText") != opts[0]["text"] and not any(o.get("asked") for o in opts):
        rep["set"]["warn"].append("hookText is not the first option's text")
    angles = [o.get("angle") for o in opts]
    for a in {a for a in angles if a and angles.count(a) > 1}:
        rep["set"]["warn"].append(f"two options on the same angle: {a}")
    my_lines = []
    for o in opts:
        f, w, my = check_option(o, said, lib_ids)
        if my:
            my_lines += [l for l in str(o["text"]).split("\n")] + ([o["next"]] if o.get("next") else [])
        rep["options"].append({"id": o.get("id"), "text": o["text"].replace("\n", " / "), "angle": o.get("angle"),
                               "template": o.get("template"), "fail": f, "warn": w})
    if my_lines:
        ok, why = burmese_ok(my_lines)
        if not ok:
            rep["set"]["fail"].append(f"Burmese lines fail the burmese skill's check.py: {why}")
    rep["status"] = "FAIL" if rep["set"]["fail"] or any(o["fail"] for o in rep["options"]) else \
        "WARN" if rep["set"]["warn"] or any(o["warn"] for o in rep["options"]) else "PASS"
    return rep


def show(rep):
    print(f"{rep['status']}  {rep['project']}  (spoken opening: \"{rep['spoken_opening']}\")")
    for o in rep["options"]:
        tag = "FAIL" if o["fail"] else "WARN" if o["warn"] else "ok  "
        print(f"  {tag} {o['id']} [{o['angle']}] {o['text']}" + (f"  <- {o['template']}" if o.get("template") else ""))
        for x in o["fail"]:
            print("       FAIL", x)
        for x in o["warn"]:
            print("       warn", x)
    for x in rep["set"]["fail"]:
        print("  FAIL", x)
    for x in rep["set"]["warn"]:
        print("  warn", x)
