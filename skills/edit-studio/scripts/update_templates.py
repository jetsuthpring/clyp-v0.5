#!/usr/bin/env python3
"""update_templates.py --json [--pack <folder|zip>]                 which installed templates are behind the pack (changes nothing)
update_templates.py --apply <id> [<id> ...] [--pack <folder|zip>] [--json]   update those templates
update_templates.py --apply all [--pack <folder|zip>] [--json]      every template behind the pack that was filled in by creator setup
Settings > Templates runs this. No app talks to the internet: a creator gets a newer pack as a zip (the seller's email), and this compares what is installed with it.

Finding the pack, first that exists: --pack; the folder install.sh last ran from (~/.claude/creator-profile/pack.json "dir"); the folder Clyp itself sits in when it is
a link; else the newest unzipped pack in ~/Downloads or ~/Desktop (a folder with install.sh and skills/edit-studio). pack.version = catalog/pack.json in that pack, if it has one.
Behind = a file differs from the pack and the installed template isn't from a later pack. Versions come from the stamps (.pack.json "pack" on each skill, catalog/pack.json "version"), compared as numbers: an install newer than this pack is listed in "newer", never as behind, and is never updated from it. No stamp on either side: the files decide. A filled-in file is compared by its setup/.pristine copy (the template before the creator's answers), so answers never count as changes.
With the pack's stamp (.pack.json, added to every skill by make_dist.py, {"pack", "files": {path: sha1}}) a file the creator edited and the pack didn't is kept, and a file the pack dropped is removed.
--json output: {"pack": {"dir", "version", "from", "found"}, "behind": [{"id", "name", "changed": n, "new": n, "removed": n, "edited": [paths], "files": [up to 12 paths], "canApply"}],
  "newer": [{"id", "name", "version"}], "current": n, "skipped": [{"id", "why"}], "notInstalled": [ids]}. canApply false = not filled by creator setup (no setup/.pristine): a personal copy, so "all" leaves it; naming its id updates it.
--apply: keeps a backup in ~/.claude/skills-backup/<date>/<id> first, copies the pack's files over, keeps every file the creator added, fills it again from the profile (apply_profile.py) and stamps it.
  --json output: {"backup", "updated": [{"id", "changed", "kept": [paths], "edited": [paths], "filled", "note"}], "failed": [{"id", "error"}]}. Clyp itself is never updated here (install.sh does that)."""
import atexit, datetime, glob, hashlib, json, os, re, shutil, subprocess, sys, tempfile, zipfile
a = sys.argv[1:]
if a and a[0] in ("-h", "--help"): print(__doc__); sys.exit(0)
JS = "--json" in a; opt = lambda k, d=None: a[a.index(k) + 1] if k in a and a.index(k) + 1 < len(a) else d
HERE = os.path.dirname(os.path.abspath(__file__)); ROOT = os.path.expanduser(os.environ.get("CREATOR_SKILLS_DIR", "~/.claude/skills"))
PDIR = os.path.expanduser(os.environ.get("CREATOR_PROFILE_DIR", "~/.claude/creator-profile"))
SKIP_N = {"MAINTAINER.md", ".DS_Store", ".configured", ".pack.json"}; SKIP_D = {"__pycache__", ".git", "node_modules", ".pristine"}; SKIP_E = (".pyc", ".bak")
NEVER = {"edit-studio"}
def rd(f, d=None):
    try: return json.load(open(f, encoding="utf-8"))
    except (OSError, ValueError): return d
def sha(f):
    h = hashlib.sha1()
    with open(f, "rb") as x:
        for b in iter(lambda: x.read(1 << 20), b""): h.update(b)
    return h.hexdigest()
def tree(src):
    out = []
    for d, ds, fs in os.walk(src):
        ds[:] = [x for x in ds if x not in SKIP_D]
        for f in fs:
            p = os.path.join(d, f)
            if f in SKIP_N or f.endswith(SKIP_E) or os.path.islink(p): continue
            out.append(os.path.relpath(p, src).replace(os.sep, "/"))
    return sorted(out)
def is_pack(d): return os.path.isdir(f"{d}/skills") and os.path.isfile(f"{d}/skills/edit-studio/SKILL.md")
def find_pack():
    p = opt("--pack")
    if p:
        p = os.path.abspath(os.path.expanduser(p))
        if os.path.isfile(p) and p.endswith(".zip"):
            t = tempfile.mkdtemp(prefix="pack-"); atexit.register(shutil.rmtree, t, True)
            with zipfile.ZipFile(p) as z:
                for n in z.namelist():                                             # stay inside the folder, whatever the zip says
                    if n.startswith("/") or ".." in n.split("/"): sys.exit("that zip has an unsafe path in it: " + n)
                z.extractall(t)
                for m in z.infolist():                                             # extractall drops the file mode: put it back, or scripts stop being executable
                    if not m.is_dir() and m.external_attr >> 16 & 0o777: os.chmod(os.path.join(t, m.filename), m.external_attr >> 16 & 0o777)
            kids = [t] + [os.path.join(t, x) for x in os.listdir(t)]
            p = next((k for k in kids if is_pack(k)), t)
        if os.path.basename(p) == "skills" and is_pack(os.path.dirname(p)): p = os.path.dirname(p)
        return (p, "--pack") if os.path.isdir(f"{p}/skills") else (None, "--pack")
    rec = (rd(f"{PDIR}/pack.json", {}) or {}).get("dir")
    if rec and os.path.isdir(f"{rec}/skills"): return rec, "install"
    me = os.path.realpath(os.path.join(HERE, ".."))
    if os.path.dirname(me) != os.path.realpath(ROOT) and os.path.isdir(os.path.dirname(me)): return os.path.dirname(os.path.dirname(me)), "edit-studio"
    home = os.path.expanduser("~"); found = [os.path.dirname(os.path.dirname(os.path.dirname(os.path.dirname(x)))) for w in ("Downloads", "Desktop") for x in glob.glob(f"{home}/{w}/*/skills/edit-studio/SKILL.md")]
    found = [x for x in found if os.path.isfile(f"{x}/install.sh")]
    return (max(found, key=lambda x: os.path.getmtime(f"{x}/skills/edit-studio/SKILL.md")), "downloads") if found else (None, "none")
PACK, HOW = find_pack()
VER = (rd(f"{PACK}/skills/edit-studio/catalog/pack.json", {}) or {}).get("version") if PACK else None
def name_of(i):
    cat = rd(os.path.join(HERE, "..", "catalog", "catalog.json"), {}) or {}
    return next((s.get("name") for s in cat.get("styles", []) if s.get("id") == i), i)
def vkey(v): return tuple(int(x) for x in re.findall(r"\d+", str(v or "")))      # 2026.10.31.1405 as numbers, so 2026.10.9 is older than 2026.10.31
def newer(i):
    """The version of an installed template from a later pack than this one, else None."""
    mine = (rd(f"{ROOT}/{i}/.pack.json", {}) or {}).get("pack"); theirs = (rd(f"{PACK}/skills/{i}/.pack.json", {}) or {}).get("pack") or VER
    return mine if vkey(mine) and vkey(theirs) and vkey(mine) > vkey(theirs) else None
def compare(i):
    """What differs between the installed skill and the pack's: (changed, new, removed, edited)."""
    S, D = f"{PACK}/skills/{i}", f"{ROOT}/{i}"; stamp = rd(f"{D}/.pack.json", {}) or {}; old = stamp.get("files") or {}; ch, nw, ed = [], [], []
    for r in tree(S):
        pr, f = f"{D}/setup/.pristine/{r}", f"{D}/{r}"
        cur = pr if os.path.exists(pr) else f
        if not os.path.exists(cur): nw.append(r); continue
        s_new, s_cur = sha(f"{S}/{r}"), sha(cur)
        if s_new == s_cur: continue
        if old and old.get(r) == s_new and not os.path.exists(pr): ed.append(r); continue    # the pack didn't change it: the creator did
        ch.append(r)
    gone = [r for r in old if not os.path.exists(f"{S}/{r}") and os.path.exists(f"{D}/{r}")]
    return ch, nw, gone, ed
def status():
    out = {"pack": {"dir": PACK, "version": VER, "from": HOW, "found": bool(PACK)}, "behind": [], "newer": [], "current": 0, "skipped": [], "notInstalled": []}
    if not PACK: return out
    for i in sorted(os.listdir(f"{PACK}/skills")):
        if not os.path.isfile(f"{PACK}/skills/{i}/SKILL.md"): continue
        if not os.path.isfile(f"{ROOT}/{i}/SKILL.md"): out["notInstalled"].append(i); continue
        if i in NEVER: out["skipped"].append({"id": i, "why": "Clyp updates through install.sh"}); continue
        if os.path.realpath(f"{ROOT}/{i}") == os.path.realpath(f"{PACK}/skills/{i}"): out["skipped"].append({"id": i, "why": "the same folder as the pack"}); continue
        ch, nw, gone, ed = compare(i)
        if not (ch or nw or gone): out["current"] += 1; continue
        if newer(i): out["newer"].append({"id": i, "name": name_of(i), "version": newer(i)}); continue
        can = os.path.isdir(f"{ROOT}/{i}/setup/.pristine")
        out["behind"].append({"id": i, "name": name_of(i), "changed": len(ch), "new": len(nw), "removed": len(gone), "edited": ed, "files": (ch + nw + gone)[:12], "canApply": can})
        if not can: out["skipped"].append({"id": i, "why": "not filled in by creator setup (no setup/.pristine). Name its id to update it."})
    return out
def apply(ids, explicit):
    st = status(); stamp = datetime.datetime.now().strftime("%Y-%m-%d-%H%M%S"); BK = os.path.join(os.path.dirname(ROOT), "skills-backup", stamp)
    res = {"backup": BK, "updated": [], "failed": []}; beh = {b["id"]: b for b in st["behind"]}
    for i in ids:
        try:
            if i in NEVER: raise ValueError("Clyp updates through install.sh")
            if not os.path.isfile(f"{PACK}/skills/{i}/SKILL.md"): raise ValueError("it isn't in the pack")
            D, S = f"{ROOT}/{i}", f"{PACK}/skills/{i}"
            if not os.path.isfile(f"{D}/SKILL.md"): raise ValueError("it isn't installed")
            if os.path.realpath(D) == os.path.realpath(S): raise ValueError("it is the same folder as the pack")
            if not os.path.isdir(f"{D}/setup/.pristine") and i not in explicit: raise ValueError("not filled by creator setup: a personal copy")
            if i not in beh: res["updated"].append({"id": i, "changed": 0, "kept": [], "edited": [], "filled": True, "note": "newer than this pack, left as it is" if newer(i) else "already up to date"}); continue
            ch, nw, gone, ed = compare(i); pk = set(tree(S)); inst = set(tree(D))
            kept = sorted(r for r in inst - pk - set(gone) if not r.startswith(("assets/fonts/", "assets/reels/")) and r not in ("assets/avatar.jpg", "assets/sfx_map.json", "assets/music.json"))
            os.makedirs(BK, exist_ok=True); shutil.copytree(D, f"{BK}/{i}", symlinks=True)
            for r in sorted(pk):
                if r in ed: continue
                q = f"{D}/{r}"; os.makedirs(os.path.dirname(q), exist_ok=True)
                if os.path.islink(q): os.remove(q)
                shutil.copy2(f"{S}/{r}", q)
            for r in gone:
                try: os.remove(f"{D}/{r}")
                except OSError: pass
            shutil.rmtree(f"{D}/setup/.pristine", ignore_errors=True)         # made again from the new files by the fill below
            filled, note = True, ""
            if os.path.isfile(f"{D}/setup/apply_profile.py"):
                r = subprocess.run([sys.executable, f"{D}/setup/apply_profile.py"], capture_output=True, text=True)
                t = (r.stdout + r.stderr).strip(); filled = r.returncode == 0; note = next((l for l in t.splitlines() if l.startswith(("STILL TO ASK", "UNFILLED"))), "")
            s = rd(f"{S}/.pack.json")
            if s: json.dump(s, open(f"{D}/.pack.json", "w"))
            res["updated"].append({"id": i, "changed": len(ch) + len(nw) + len(gone), "kept": kept, "edited": ed, "filled": filled, "note": note})
        except (OSError, ValueError, shutil.Error) as e: res["failed"].append({"id": i, "error": str(e)})
    return res
if "--apply" in a:
    if not PACK: sys.exit("No pack folder found: give it with --pack <folder or zip>.")
    k = a.index("--apply"); ids = []
    for x in a[k + 1:]:
        if x.startswith("--"): break
        ids.append(x)
    explicit = [] if ids in ([], ["all"]) else ids
    if not explicit: ids = [b["id"] for b in status()["behind"] if b["canApply"]]
    res = apply(ids, explicit)
    if JS: print(json.dumps(res, indent=1, ensure_ascii=False))
    else:
        for u in res["updated"]: print(f"{u['id']}: {u.get('note') or str(u['changed']) + ' files updated'}" + (f", kept {len(u['kept'])} of theirs" if u["kept"] else ""))
        for f in res["failed"]: print(f"{f['id']}: NOT updated, {f['error']}")
        if res["updated"]: print("Backup:", res["backup"])
    sys.exit(1 if res["failed"] else 0)
st = status()
if JS: print(json.dumps(st, indent=1, ensure_ascii=False))
else:
    print(f"Pack: {PACK or 'not found'} ({HOW}), version {VER or 'unknown'}")
    for b in st["behind"]: print(f"  {b['id']}: {b['changed']} changed, {b['new']} new, {b['removed']} removed" + ("" if b["canApply"] else " (a personal copy: name it to update)"))
    print(f"{len(st['behind'])} behind, {st['current']} up to date, {len(st['notInstalled'])} not installed")
