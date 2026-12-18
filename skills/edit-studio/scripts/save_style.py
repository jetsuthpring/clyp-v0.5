#!/usr/bin/env python3
"""save_style.py <project> --name "My Coaching Style" [--description "..."] [--update <slug> | --new] [--build <hyperframes project dir>]

Saves a finished Studio edit as the creator's own style: a real skill in ~/.claude/skills/my-style-<slug>/ that shows up in
the Studio's style gallery ("Your styles") and works in chat ("edit this in my Coaching style").

Does the mechanical part; Claude does the thinking:
  studio-style.json   the settings: base style, look (captions, hook, filter, positions), sound, cut speed + fillers, exports
  SKILL.md            the skill: run the base style skill with these settings and rules on top
  rules.md            "## Rules" for Claude to write + "## Evidence": every review note and Claude's reply, words put back or
                      taken out, B-roll swaps, hook rewrites, moved positions. CLAUDE TURNS THE EVIDENCE INTO RULES.
  thumb.jpg           a frame from their approved render with their eyes open (eyes_open.swift, the gallery card)
  preview.mp4         6 s of that render, no sound: what the gallery card plays on hover
  build/              the build that made the edit (from --build, or preview.json "build"): the next video starts from it
--update <slug> refreshes an existing style from a new edit: settings replaced, new evidence added under the old evidence.
A name that is already one of their saved styles stops with exit code 3 and says so: ask the creator in the chat whether to
update that style (--update <slug>) or keep both (--new, which saves it as "<name> 2"). Never two styles with one name.
Saving from a saved style under a new name starts from that style: its rules (and its build, unless this edit has one) come along.
What stays with the video, never the style: the hook text, the face-based placement (autoPos), the hook's shrink-to-fit size
(hookOpts.fit) and the look note (it goes into the evidence for Claude to judge)."""
import json, os, re, subprocess, sys, time
HERE = os.path.dirname(os.path.abspath(__file__)); HOME = os.path.expanduser(os.environ.get("STUDIO_HOME", "~/edit-studio"))
SKILLS = os.path.expanduser(os.environ.get("CLAUDE_SKILLS_DIR", "~/.claude/skills"))
CAT = json.load(open(os.path.join(HERE, "..", "catalog", "catalog.json")))
_al = os.path.expanduser(os.environ.get("STUDIO_HOME", "~/edit-studio")) + "/aliases.json"   # optional: this computer's own skill names per style
try: _AD = json.load(open(_al)) if os.path.exists(_al) else {}
except (OSError, ValueError): _AD = {}
_AD = _AD if isinstance(_AD, dict) else {}
for _s in CAT["styles"]:
    _v = _AD.get(_s["id"], []); _s["aliases"] = (_s.get("aliases") or []) + ([_v] if isinstance(_v, str) else [x for x in _v if isinstance(x, str)] if isinstance(_v, list) else [])
a = sys.argv[1:]
if not a or "--name" not in a and "--update" not in a: sys.exit(__doc__)
opt = lambda k, d=None: a[a.index(k) + 1] if k in a else d
P = os.path.abspath(a[0]) if os.path.isdir(a[0]) else f"{HOME}/projects/{a[0]}"
rd = lambda f, d=None: json.load(open(f"{P}/{f}")) if os.path.exists(f"{P}/{f}") else d
proj, C, sug, notes, vis, cut, pv = rd("project.json", {}), rd("choices.json", {}), rd("suggest.json", {}), rd("notes.json", []), rd("visuals.json", {}), rd("cut.json", {}), rd("preview.json", {})

def user_styles():
    out = {}
    for d in os.listdir(SKILLS) if os.path.isdir(SKILLS) else []:
        f = f"{SKILLS}/{d}/studio-style.json"
        if os.path.exists(f): out[d] = json.load(open(f))
    return out
styles = {s["id"]: s for s in CAT["styles"]}; mine = user_styles()
chosen = C.get("style") or ((sug.get("recommended") or [{}])[0].get("style"))
inherited = None
if chosen in mine: inherited = chosen; base = mine[chosen]["base"]          # saving from a saved style: keep its base + rules
else: base = chosen
if base not in styles: sys.exit(f"unknown base style: {base}")
B = styles[base]
base_skill = next((n for n in [*B.get("aliases", []), base] if os.path.exists(f"{SKILLS}/{n}/SKILL.md")), base)

slugify = lambda nm: "my-style-" + (re.sub(r"[^a-z0-9]+", "-", nm.lower()).strip("-")[:40] or "style")
same = lambda a, b: re.sub(r"\s+", " ", a.strip().lower()) == re.sub(r"\s+", " ", b.strip().lower())
if opt("--update"):
    slug = opt("--update"); D = f"{SKILLS}/{slug}"
    if not os.path.exists(f"{D}/studio-style.json"): sys.exit(f"no saved style {slug}")
    old = json.load(open(f"{D}/studio-style.json")); name, desc = opt("--name", old["name"]), opt("--description", old.get("description", ""))
else:
    name = opt("--name").strip(); desc = (opt("--description") or "").strip()
    taken = [d for d, st in mine.items() if same(st.get("name", ""), name) or d == slugify(name)]
    if taken and "--new" not in a:                                     # the same name again: update it or keep both? The creator decides
        nm = mine.get(taken[0], {}).get("name") or name
        print(f"ALREADY SAVED: \"{nm}\" is their saved style {taken[0]}.\nAsk the creator in the chat: update that style with this edit "
              f"(save_style.py {a[0]} --update {taken[0]}) or keep both (--new saves this one as \"{nm} 2\").")
        sys.exit(3)
    if taken:                                                          # --new: a name no other saved style has
        k = 2
        while any(same(st.get("name", ""), f"{name} {k}") for st in mine.values()): k += 1
        name = f"{name} {k}"
    base_slug = slugify(name); slug, n = base_slug, 2
    while os.path.exists(f"{SKILLS}/{slug}"): slug = f"{base_slug}-{n}"; n += 1
    D = f"{SKILLS}/{slug}"
os.makedirs(D, exist_ok=True)

# ---- settings
PER_VIDEO = ("hookText", "hookBracket", "autoPos", "note", "clone")                   # this video's words (hook, bracket, Clone titles), face placement and look note: never part of a style
look = {k: v for k, v in (C.get("look") or {}).items() if k not in PER_VIDEO}
if str(look.get("hookVisual", "")).startswith("my-"): look.pop("hookVisual")   # an opening made for this video alone
if isinstance(look.get("hookOpts"), dict): look["hookOpts"] = {k: v for k, v in look["hookOpts"].items() if k != "fit"}   # the size this hook text needed
look.setdefault("caption", B.get("caption")); look.setdefault("hook", B.get("hook")); look.setdefault("filter", "none")
if look.get("layoutsOn"): look["layoutsFor"] = os.path.basename(D)          # the layout switches belong to this style now (the app and the brief apply them only to the style they were set on)
cutc = C.get("cut") or {}
settings = {"name": name, "description": desc, "base": base, "baseSkill": base_skill, "baseName": B["name"], "layouts": B.get("layouts", ["full"]),
            "look": look, "sound": C.get("sound") or {"music": True, "track": "auto", "sfx": "key", **(B.get("soundDefaults") or {})},
            "cut": {"speed": cutc.get("speed", "fast"), "fillers": cutc.get("fillers", True)},
            "trialReels": bool(C.get("trialReels")), "export": C.get("export") or ["mp4-1080"],
            "mix": [m for m in (C.get("mix") or []) if m.get("parts") and m.get("style") in styles and m.get("style") != base],
            "savedFrom": proj.get("id"), "savedFromTitle": proj.get("title"), "updated": time.strftime("%Y-%m-%d"),
            "created": (json.load(open(f"{D}/studio-style.json")).get("created") if os.path.exists(f"{D}/studio-style.json") else time.strftime("%Y-%m-%d"))}

# ---- thumbnail and hover clip: from the approved render (else the project thumbnail)
vid = pv.get("video"); vid = (vid if vid and vid.startswith("/") else f"{P}/{vid}") if vid else None
def best_frame(v, dur):
    """The frame for the card: 12 stills from the render, the one with their eyes most open (Apple Vision), so it never catches a blink. No Vision or no face: 30% in."""
    import tempfile
    sys.path.insert(0, HERE); T = [dur * (0.12 + 0.76 * i / 11) for i in range(12)]
    try:
        from faces import build, Fail
        tool = build("eyes_open")
    except (ImportError, OSError, subprocess.SubprocessError, Exception): return dur * 0.3
    with tempfile.TemporaryDirectory() as d:
        fs = []
        for i, t in enumerate(T):
            f = f"{d}/{i:02d}.jpg"; subprocess.run(["ffmpeg", "-nostdin", "-v", "error", "-y", "-ss", f"{t:.2f}", "-i", v, "-frames:v", "1", "-vf", "scale=360:-2", "-q:v", "4", f])
            if os.path.exists(f): fs.append(f)
        r = subprocess.run([tool, *fs], capture_output=True, text=True); seen = []
        for l in r.stdout.splitlines():
            try: e = json.loads(l)
            except ValueError: continue
            seen.append((e.get("open", 0), T[int(os.path.basename(e["file"])[:2])]))
    good = [x for x in seen if x[0] > 0]
    return max(good)[1] if good else dur * 0.3
if vid and os.path.exists(vid):
    dur = float(subprocess.run(["ffprobe", "-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", vid], capture_output=True, text=True).stdout or 4)
    wide = (lambda s: s[0] > s[1])([int(x) for x in subprocess.run(["ffprobe", "-v", "error", "-select_streams", "v:0", "-show_entries", "stream=width,height", "-of", "csv=p=0", vid], capture_output=True, text=True).stdout.strip().split(",")[:2]])
    subprocess.run(["ffmpeg", "-nostdin", "-v", "error", "-y", "-ss", f"{best_frame(vid, dur):.2f}", "-i", vid, "-frames:v", "1", "-vf", "scale=540:-2", "-q:v", "3", f"{D}/thumb.jpg"])
    W_, H_ = (720, 404) if wide else (404, 720)              # the moving card: 6 s from their render, the opening (their hook shows there), no sound
    subprocess.run(["ffmpeg", "-nostdin", "-v", "error", "-y", "-t", "6", "-i", vid, "-an", "-vf", f"scale={W_}:{H_}:force_original_aspect_ratio=increase,crop={W_}:{H_},format=yuv420p", "-c:v", "libx264", "-preset", "medium", "-crf", "26", "-movflags", "+faststart", f"{D}/preview.mp4"])
elif os.path.exists(f"{P}/thumb.jpg"): subprocess.run(["cp", f"{P}/thumb.jpg", f"{D}/thumb.jpg"])

# ---- evidence for the rules (what made this edit theirs)
fmt = lambda t: f"{int(t // 60)}:{t % 60:04.1f}"
words = (cut or {}).get("words", [])
span = lambda s, e: " ".join(w["w"] for w in words if w["s"] >= s - 0.01 and w["e"] <= e + 0.01)
rules_f = f"{D}/rules.md"
def section(txt, head):                                                # the body of a "## head" section of a rules.md
    m = re.search(r"^## " + head + r"\s*\n(.*?)(?=^## |\Z)", txt, re.S | re.M); return (m.group(1).strip() if m else "")
parent = f"{SKILLS}/{inherited}/rules.md" if inherited and inherited != os.path.basename(D) else None
appending = os.path.exists(rules_f) and bool(opt("--update"))          # --update on a style that has rules: new evidence goes under the old
prules = section(open(parent).read(), "Rules") if parent and os.path.exists(parent) and not appending else ""
prules = "\n".join(l for l in prules.split("\n") if not l.strip().startswith(("<!-- Claude: write the rules", "<!-- From their saved style"))).strip()
ev = [f"### From \"{proj.get('title')}\" ({proj.get('id')}), {time.strftime('%d %b %Y')}"]
for m in settings["mix"]: ev.append(f"- Mixed in {', '.join(m['parts'])} from {styles[m['style']]['name']}.")
if inherited: ev.append(f"- Started from their saved style `{inherited}`" + ("; its rules still apply." if inherited == os.path.basename(D)
                        else "; its rules are copied in above." if prules else "; the edit followed that style's rules (they are in its own rules.md)."))
lnote = ((C.get("look") or {}).get("note") or "").strip()
if lnote: ev.append(f"- Look note on this video: \"{lnote}\" (make it a rule only if it is about the style, not this one video).")
ev.append(f"- Base style {B['name']}; captions `{look.get('caption')}`, hook `{look.get('hook')}`, filter `{look.get('filter')}`; "
          f"silence speed `{settings['cut']['speed']}`, fillers {'removed' if settings['cut']['fillers'] else 'kept'}; "
          f"music {'on (' + str(settings['sound'].get('track', 'auto')) + ')' if settings['sound'].get('music', True) else 'off'}, sound effects `{settings['sound'].get('sfx', 'key')}`.")
for k, p in (look.get("pos") or {}).items(): ev.append(f"- Moved the {k if k == 'hook' else k + '-screen caption'} to x {p['x']:.2f}, y {p['y']:.2f} of the frame (centre).")
hookPick = next((o for o in sug.get("hookOptions") or [] if isinstance(o, dict) and o.get("id") == C.get("hookPick")), None)
if hookPick and hookPick.get("angle"): ev.append(f"- Chose a {hookPick['angle']} hook on the Hook stage: \"{str(hookPick.get('text', '')).replace(chr(10), ' / ')}\".")
if (C.get("look") or {}).get("hookText") and sug.get("hookText") and C["look"]["hookText"].strip() != sug["hookText"].strip() and not (hookPick and C["look"]["hookText"].strip() == str(hookPick.get("text", "")).strip()):
    ev.append(f"- Rewrote the hook: Claude's \"{sug['hookText'].replace(chr(10), ' / ')}\" became \"{C['look']['hookText'].replace(chr(10), ' / ')}\".")
for s, e in cutc.get("restore", []): ev.append(f"- Put back a cut at {fmt(s)}: \"{span(s, e) or 'a pause'}\" (they want this kind of thing kept).")
for s, e in cutc.get("remove", []): ev.append(f"- Took out at {fmt(s)}: \"{span(s, e)}\" (they want this kind of thing cut).")
for sl in (vis or {}).get("slots", []):
    k, ops = (C.get("visuals") or {}).get(sl["id"]), sl.get("options") or []
    if isinstance(k, int) and 0 <= k < len(ops) and k != sl.get("pick", 0) and 0 <= sl.get("pick", 0) < len(ops):     # a pick that's no longer there is skipped
        o, was = ops[k], ops[sl.get("pick", 0)]
        ev.append(f"- At {fmt(sl['t0'])} ({sl.get('kind', 'b-roll')}, \"{sl.get('line', sl.get('label', ''))}\") swapped \"{was.get('label', was.get('src'))}\" for \"{o.get('label', o.get('src'))}\" ({o.get('source', '')}).")
others = [f"{k} {v}" for k, v in (C.get("faces") or {}).items() if v != "none"]
if others: ev.append(f"- Hid faces: {', '.join(others)}.")
for nt in sorted(notes, key=lambda n: n.get("t", 0)):
    ev.append(f"- Review note at {fmt(nt.get('t', 0))}: \"{nt.get('text', '').strip()}\"" + (f" → Claude: {nt['reply']}" if nt.get("reply") else ""))
for x in ((rd("edits.json", {}) or {}).get("items") or []):                # exact changes the creator made on the Preview timeline
    if isinstance(x, dict) and x.get("status") == "done": ev.append(f"- Direct edit at {fmt(x.get('t') or 0)} ({x.get('kind')}): {json.dumps(x.get('to'), ensure_ascii=False)}" + (f" → Claude: {x['reply']}" if x.get("reply") else ""))
if len(ev) == 2: ev.append("- No changes from Claude's defaults: this style is the base style with the settings above.")
# the rules they saved in the app (The look, Settings) for this template: a saved style has its own id, so they come along here or they'd stop applying
try: saved = json.load(open(f"{HOME}/rules.json")).get("rules") or []
except (OSError, ValueError): saved = []
kept = [f"- {x.get('text')}" for x in saved if isinstance(x, dict) and x.get("style") in (base, chosen) and x.get("id") not in (C.get("rulesOff") or [])]

if appending:
    txt = open(rules_f).read(); txt = txt.rstrip() + "\n\n" + "\n".join(ev) + "\n"
    new_rules = [l for l in kept if l not in txt]
    if new_rules: txt = txt.replace("## Rules\n\n", "## Rules\n\n" + "\n".join(new_rules) + "\n", 1)
else:
    prules = "\n".join(([prules] if prules else []) + [l for l in kept if l not in prules])
    pev = section(open(parent).read(), "Evidence") if parent and os.path.exists(parent) else ""
    pev = "\n".join(l for l in pev.split("\n") if not l.startswith("What the creator changed or asked for.")).strip()
    txt = (f"# {name}: rules\n\nThese rules make the edit theirs. They win over the base style ({B['name']}) wherever the two disagree.\n\n"
           "## Rules\n\n" + ((f"<!-- From their saved style {inherited}: keep these unless the new evidence below says otherwise. -->\n" if inherited else "") + f"{prules}\n\n" if prules else "")
           + "<!-- Claude: write the rules here from the evidence below. Plain, specific, one line each. -->\n\n"
           "## Evidence\n\nWhat the creator changed or asked for. Keep this list: new edits saved with --update are added under it.\n\n"
           + (pev + "\n\n" if pev else "") + "\n".join(ev) + "\n")
open(rules_f, "w").write(txt)

# ---- the skill
trig = name.lower()
def alias(i): T = styles[i]; return next((n for n in [*T.get("aliases", []), i] if os.path.exists(f"{SKILLS}/{n}/SKILL.md")), i)
mixtxt = ("\n\n**It's a mix.** Also borrow, following `~/.claude/skills/edit-studio/references/mixing.md`:\n" + "\n".join(
    f"- {', '.join(styles[m['style']]['lends'].get(p, p) for p in m['parts'])}: from {styles[m['style']]['name']} (skill `{alias(m['style'])}`)" for m in settings["mix"])) if settings["mix"] else ""
about = (f"{name}: the creator's own editing style, saved from Clyp. Built on {B['name']}. Use whenever the creator says \"edit this in my {name} style\", "
         f"\"use my {trig} style\", \"{trig}\", \"same as my {trig} edit\", or picks {name} in Clyp.")
if desc: about = about.replace(f"Built on {B['name']}.", f"Built on {B['name']}: " + re.sub(r"\s+", " ", desc)[: max(0, 1000 - len(about))].strip() + ".", 1)
def yq(t):                                                             # a YAML double-quoted scalar (JSON's escapes are YAML's; keep line separators escaped)
    return json.dumps(t, ensure_ascii=False).replace("\u2028", "\\u2028").replace("\u2029", "\\u2029").replace("\u0085", "\\u0085")
skill = f"""---
name: {os.path.basename(D)}
description: {yq(about[:1024])}
---

# {name}

The creator's own style, saved in Clyp on {settings['created']} from "{proj.get('title')}". It runs on the **{B['name']}**
style (skill `{base_skill}`) with this creator's settings and rules on top.{mixtxt}

1. Run the `{base_skill}` skill as normal, but:
   - apply `studio-style.json` exactly (look, sound, silence speed and fillers, exports), mapped the way Clyp's
     SKILL.md §3 explains (captions, hook, positions as fractions of the 9:16 frame, filter, sound effects);
   - follow every rule in `rules.md`. **Where a rule and the base style disagree, the rule wins.**
2. In Clyp, choosing **{name}** in the style gallery fills every stage from `studio-style.json`; anything can still be changed.
3. Quick edit in chat: run it as in step 1, then put the preview up in Clyp for review.
4. To refresh this style from a newer edit ("update my {name} style from this edit"):
   `python3 ~/.claude/skills/edit-studio/scripts/save_style.py <project> --update {os.path.basename(D)}`, then fold the new evidence into the rules.
"""
open(f"{D}/SKILL.md", "w").write(skill)
fm = re.match(r"---\n(.*?)\n---\n", skill, re.S).group(1)                 # check the frontmatter parses, so the skill loads
try:
    import yaml; meta = yaml.safe_load(fm)
except ImportError: meta = {k: (json.loads(v) if v.startswith('"') else v) for k, v in (l.split(": ", 1) for l in fm.split("\n"))}
assert isinstance(meta, dict) and meta.get("name") == os.path.basename(D) and isinstance(meta.get("description"), str) and meta["description"], "SKILL.md frontmatter did not parse"
# keep the build that made this edit, so the next video starts from working code instead of a blank page
bdir = opt("--build") or ((rd("preview.json", {}) or {}).get("build"))
if not (bdir and os.path.isdir(os.path.expanduser(bdir))) and parent and os.path.isdir(f"{SKILLS}/{inherited}/build") and not os.path.isdir(f"{D}/build"):
    import shutil; shutil.copytree(f"{SKILLS}/{inherited}/build", f"{D}/build"); print("build template copied from", inherited)
if bdir and os.path.isdir(os.path.expanduser(bdir)):
    import glob, shutil
    bdir = os.path.expanduser(bdir); os.makedirs(f"{D}/build", exist_ok=True)
    for x in glob.glob(f"{bdir}/*.py") + glob.glob(f"{bdir}/hyperframes.json") + glob.glob(f"{bdir}/package.json"): shutil.copy(x, f"{D}/build/")
    open(f"{D}/build/README.md", "w").write(f"""# Build template for {name}
Copied from {bdir} ({proj.get('title')}). Start a new video's build from these files instead of writing one:
1. Make the new HyperFrames project (media from studio_media.py: cam_full.mp4, cam_split.mp4, cam_fg.webm; fonts; real assets).
2. Copy build.py (and the helpers next to it) in. Change only what is about THIS video: the project path, the block list
   (layout + times, snapped to this cut's cut points), the per-block details timed to this video's words, the hook text.
   Keep everything else: the layer order, the split / animation layers, the hook styling, the sound rules, the finishing step.
3. Snapshot every animated moment before the full render (SKILL.md, "Before the full render").""")
    print("build template saved ->", f"{D}/build")
json.dump(settings, open(f"{D}/studio-style.json.tmp", "w"), indent=1, ensure_ascii=False); os.replace(f"{D}/studio-style.json.tmp", f"{D}/studio-style.json")   # last: it is what makes the folder a style
print(f"saved style: {name} -> {D}\n  base {B['name']} ({base_skill}); {len(ev) - 1} evidence lines\nNEXT: write the '## Rules' section of {rules_f} from its evidence.")
print("\n".join(ev))
