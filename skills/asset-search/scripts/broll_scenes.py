#!/usr/bin/env python3
"""Group a B-roll library by SCENE, not by cut (the owner 2026-11-20: "its cutting a lot of clips and saying it's b roll but in reality
its just one scene b roll ... using one repeatedly"). Same place, outfit and setup = one scene, even across small angle changes
or pauses.

Two clips are the same scene when either holds:
  1. they were cut from the same source video in the same place folder   (sorted names "<source>-b<seconds>s.mp4")
  2. every still of one looks like every still of the other (local CLIP model, brain/judge.py, complete linkage, so it
     never chains a whole location into one scene) and they sit in the same place folder

  <brain venv python> broll_scenes.py apply <in library.json> <out library.json> [--sim 0.92]
        writes the library one ENTRY per scene: every clip gets "scene"; the scene's best take keeps its place and lists
        all of them in "takes" (path, length, where it was cut from); the other takes get "dup_of": <best> and
        "scene_take": true, so the index (brain/ingest.py) and every broll_rank.py, which already skip dup_of clips,
        see each scene once. Clips the describer had already marked dup_of/unusable stay as they were.
  <brain venv python> broll_scenes.py group <library.json> [--sim 0.92] > scenes.json    {"sceneOf": {clip: scene}, "scenes": {...}}
  <brain venv python> broll_scenes.py check <library.json> [--sim 0.92]                  the guard: a scene split into entries
  <brain venv python> broll_scenes.py visuals <library.json> <visuals.json>              the guard: one scene twice in an edit
Exit code 1 from check/visuals = something to fix (it prints what).
"""
import json, os, re, sys
from collections import defaultdict

def _brain():
    """the brain beside this copy: clip-finder/tools → editor/library/brain; ~/Clyp/.claude/skills/asset-search/scripts or
    an editor copy's engine/skills/asset-search/scripts → the nearest library/brain up the tree"""
    d = os.path.dirname(os.path.abspath(__file__))
    while d != os.path.dirname(d):
        for c in (os.path.join(d, "editor", "library", "brain"), os.path.join(d, "library", "brain")):
            if os.path.isdir(os.path.join(c, "brain")): return c
        d = os.path.dirname(d)
    return ""
BRAIN = os.environ.get("BRAIN_DIR") or _brain()
sys.path.insert(0, BRAIN)


def opt(k, d):
    return sys.argv[sys.argv.index(k) + 1] if k in sys.argv else d


def place(c):
    return (c["path"].split("/")[-2] if "/" in c["path"] else "").lower()


def stem(c):
    n = re.sub(r"\.[^.]+$", "", os.path.basename(c["path"]))
    # only the sorter's cuts ("<source>-b<seconds>s") say they come from one video. A "_2", "_3" ending does NOT: the sorter
    # names Drive clips by their label ("city_city-skyline_2" … "_17" are 17 different skyline clips), so those are left to
    # the stills check.
    return re.sub(r"-b\d+s$", "", n).lower()


def cut_at(c):
    m = re.search(r"-b(\d+)s\.[^.]+$", c["path"])
    return int(m.group(1)) if m else None


class UF:
    def __init__(s, xs): s.p = {x: x for x in xs}
    def find(s, x):
        while s.p[x] != x: s.p[x] = s.p[s.p[x]]; x = s.p[x]
        return x
    def union(s, a, b): s.p[s.find(a)] = s.find(b)


def vectors(clips):
    """CLIP vectors of each clip's still (cached by the judge)."""
    try:
        from brain import judge
        if not judge.available(): return {}
        J = judge.Judge()
    except Exception as e:
        print(f"scenes: no picture model ({e}); grouping by names only", file=sys.stderr); return {}
    ids = [k for k, c in clips.items() if c.get("sheet") and os.path.isfile(c["sheet"]) and "/sheets/" not in c["sheet"]]
    out = {}
    for i in range(0, len(ids), 64):
        ch = ids[i:i + 64]
        try:
            for k, v in zip(ch, J.images([clips[k]["sheet"] for k in ch])): out[k] = v
        except Exception as e:
            print(f"scenes: still failed ({e})", file=sys.stderr)
    return out


def group(clips, sim):
    uf = UF(list(clips)); why = defaultdict(set)
    by = defaultdict(list)
    for k, c in clips.items(): by[(place(c), stem(c))].append(k)
    for (pl, st), ks in by.items():                      # rule 1: cut from the same source video, same place
        for k in ks[1:]: uf.union(ks[0], k); why[k].add("same source")
    V = vectors(clips)
    import numpy as np
    byp = defaultdict(list)
    for k in V: byp[place(clips[k])].append(k)
    near = []
    # rule 2 joins whole groups, and only when EVERY still of one looks like every still of the other (complete
    # linkage). Chaining A~B~C~D would pour a whole restaurant, every outfit and night, into one "scene".
    for pl, ks in byp.items():
        if len(ks) < 2: continue
        M = np.stack([V[k] for k in ks]); S = M @ M.T; at = {k: i for i, k in enumerate(ks)}
        members = defaultdict(list)
        for k in ks: members[uf.find(k)].append(at[k])
        pairs = sorted(((S[i, j], i, j) for i in range(len(ks)) for j in range(i + 1, len(ks)) if S[i, j] >= sim), reverse=True)
        for v, i, j in pairs:
            a, b = uf.find(ks[i]), uf.find(ks[j])
            if a == b: continue
            A, B = members[a], members[b]
            if S[np.ix_(A, B)].min() < sim: continue
            uf.union(a, b); r = uf.find(a); members[r] = A + B; members.pop(b if r == a else a, None)
            near.append((ks[i], ks[j], float(v)))
    scenes = defaultdict(list)
    for k in clips: scenes[uf.find(k)].append(k)
    return scenes, near


def best_of(clips, ks):
    """the scene's entry: the longest take on this Mac, else the longest, else the first"""
    def dur(k):
        try: return float(clips[k].get("duration") or 0)
        except (TypeError, ValueError): return 0.0
    local = [k for k in ks if os.path.isfile(clips[k]["path"]) and os.path.getsize(clips[k]["path"]) > 65536]
    return max(local or ks, key=lambda k: (dur(k), -ks.index(k)))


def named(clips, scenes):
    out = {}
    for root, ks in scenes.items():
        b = best_of(clips, ks); ks = sorted(ks, key=lambda k: (cut_at(clips[k]) is None, cut_at(clips[k]) or 0, clips[k]["path"]))
        out["sc-" + b] = {"best": b, "takes": ks, "place": place(clips[b])}
    return out


def main():
    cmd, lib = sys.argv[1], sys.argv[2]; sim = float(opt("--sim", "0.92"))
    L = json.load(open(lib)); RAW = L.get("clips") or {}
    folded = lambda c: bool(c.get("scene_take"))      # our own folding: apply/group/check all look at every cut
    C = {k: dict(c) for k, c in RAW.items() if c.get("path") and not c.get("unusable") and (not c.get("dup_of") or folded(c))}
    root = L.get("folder") or os.path.dirname(os.path.dirname(os.path.abspath(lib)))
    for c in C.values():
        if not os.path.isabs(c["path"]): c["path"] = os.path.join(root, c["path"])
        if c.get("sheet") and not os.path.isabs(c["sheet"]): c["sheet"] = os.path.join(root, c["sheet"])
    if cmd == "apply":
        scenes, near = group(C, sim); S = named(C, scenes); out = json.loads(json.dumps(L))
        for sid, sc in S.items():
            b = sc["best"]
            for k in sc["takes"]:
                c = out["clips"][k]; c["scene"] = sid
                c.pop("takes", None); c.pop("scene_take", None)
                if k != b: c["dup_of"] = b; c["scene_take"] = True
            if len(sc["takes"]) > 1:
                out["clips"][b]["takes"] = [dict(id=k, path=RAW[k]["path"], duration=RAW[k].get("duration"), at=cut_at(C[k]),
                    what=RAW[k].get("what", ""), drive_id=RAW[k].get("drive_id"), sheet=RAW[k].get("sheet"),
                    local=os.path.isfile(C[k]["path"]) and os.path.getsize(C[k]["path"]) > 65536) for k in sc["takes"]]
        out["scenes"] = {"n": len(S), "clips": len(C), "sim": sim, "rule": "same place + cut from the same source video, or every still alike (CLIP >= sim, complete linkage)"}
        tmp = sys.argv[3] + ".tmp"; json.dump(out, open(tmp, "w"), indent=1); os.replace(tmp, sys.argv[3])
        print(f"{len(C)} clips -> {len(S)} scenes ({sum(1 for x in S.values() if len(x['takes']) > 1)} with more than one take)")
    elif cmd == "group":
        scenes, near = group(C, sim); S = named(C, scenes)
        json.dump({"sim": sim, "clips": len(C), "scenes": S, "sceneOf": {k: sid for sid, s in S.items() for k in s["takes"]}}, sys.stdout)
    elif cmd == "check":
        # the library as indexed: every entry should be its own scene. Entries that group together = one scene split up.
        # every cut, grouped afresh, against the entries the library has now (a folded take belongs to its dup_of entry).
        # A scene that spans more than one entry = one scene split up: searches and Visuals will offer it twice.
        entry = {k: (RAW[k]["dup_of"] if RAW[k].get("scene_take") else k) for k in C}
        scenes, near = group(C, sim); n_entries = len(set(entry.values()))
        bad = [sorted(set(entry[k] for k in ks)) for ks in scenes.values() if len(set(entry[k] for k in ks)) > 1]
        print(f"{lib}: {n_entries} entries, {len(scenes)} scenes, {len(bad)} scenes split into {sum(len(b) for b in bad)} entries")
        for ks in sorted(bad, key=len, reverse=True)[:12]:
            print(f"  {len(ks)} entries, one scene: {place(C[ks[0]])} · " + "; ".join(str(C[k].get('what', ''))[:50] for k in ks[:3]))
        sys.exit(1 if bad else 0)
    elif cmd == "visuals":
        V = json.load(open(sys.argv[3])); scene = {}
        for k, c in RAW.items(): scene[k] = c.get("scene") or (c.get("dup_of") if c.get("scene_take") else None) or k
        seen, bad = {}, []
        for sl in V.get("slots") or []:
            ids = [o.get("clip") for o in sl.get("options") or [] if o.get("clip") in scene]
            sc = [scene[i] for i in ids]
            if len(set(sc)) < len(sc): bad.append(f"{sl.get('id')}: the same scene twice in one moment's options")
            p = (sl.get("options") or [{}])[sl.get("pick") or 0].get("clip") if sl.get("options") else None
            if p in scene:
                s0 = scene[p]
                if s0 in seen: bad.append(f"{sl.get('id')}: its pick's scene is already used at {seen[s0]}")
                seen[s0] = sl.get("id")
        print(f"{sys.argv[3]}: {len(V.get('slots') or [])} moments, {len(bad)} problems"); [print("  " + b) for b in bad]
        sys.exit(1 if bad else 0)


if __name__ == "__main__":
    main()
