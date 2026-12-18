#!/usr/bin/env python3
"""export_live.py <project id | folder> [--check <final video>] [--json]

The Export gets exactly what the preview showed (the owner 2026-11-27: "if we make any changes and then we click Export, it has to
auto-know that the changes are not fixed yet, so it goes and fixes and then exports ... the export should get the exact same
thing"). The Edit tab keeps three kinds of change apart from the template's own files, and plays them over the preview:

  live-graphics.json  graphics and captions moved, resized, retimed, words changed, split and deleted pieces, zooms
  live-slip.json      B-roll slid to another part of its clip, moved, trimmed, split, swapped, removed or added
  live-sound.json     levels, muted rows, the song swapped, music trimmed or deleted, sounds dropped, moved, swapped or added

(Everything else the creator changes is an edit in edits.json, which the Export sends to Claude before it renders.)

  export_live.py <project>                   put the page changes back into the composition the final renders from
                                             (live_graphics.py, live_slip.py apply). Run it after any rebuild and right
                                             before the final render. Writes nothing when the page already has them;
                                             exit 2 when it had to put them back (a final rendered before that lacks them).
  export_live.py <project> --list            only say what is live (the brief), change nothing
  export_live.py <project> --check <final>   is everything live in this final? exit 1 with what is missing:
                                             the page changes in the composition before the final was rendered (the page
                                             unchanged since), and the sound put in (studio_finish.py --final does that)
The brief lists them (LIVE EDITS), studio_finish.py --final runs both, and studio_qa.py --final fails `live-edits` on a miss.
"""
import json, os, re, subprocess, sys

HERE = os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0, HERE)
import live_graphics as LG                                                  # comp_dir, apply
rd = lambda f, d=None: (lambda: json.load(open(f)))() if f and os.path.exists(f) else d
SOUND = ("mix", "song", "musicAt", "musicGap", "musicOff", "mute", "sfx", "add")


def project(a):
    return os.path.abspath(a) if os.path.isdir(a) else LG.project_dir(a)


def live(P):
    """what the Edit tab changed live, in words"""
    g = rd(os.path.join(P, "live-graphics.json"), {}) or {}; b = rd(os.path.join(P, "live-slip.json"), {}) or {}; s = rd(os.path.join(P, "live-sound.json"), {}) or {}
    out = []
    n = lambda k: len(g.get(k) or {})
    for k, w in (("g", "moved or resized"), ("tm", "retimed or trimmed"), ("w", "words changed"), ("z", "zooms"), ("k", "colours or looks"), ("sp", "split"), ("off", "with pieces deleted")):
        if n(k): out.append(f"{n(k)} graphic(s)/caption(s) {w}")
    if g.get("cuts"): out.append(f"{len(g['cuts'])} live cut(s)")
    if g.get("tr"): out.append(f"{len(g['tr'])} transition(s) added on the timeline")
    e, a = b.get("edits") or {}, b.get("added") or {}
    c = {k: v for k, v in (b.get("clips") or {}).items() if (v or {}).get("by") == "creator"}
    if c: out.append(f"{len(c)} B-roll slid to another part of its clip")
    if e: out.append(f"{len(e)} B-roll moved, trimmed, split or removed")
    if a: out.append(f"{len(a)} B-roll added")
    for k in SOUND:
        if s.get(k): out.append({"mix": "sound levels", "song": f"song swapped to {(s.get('song') or {}).get('name', '')}", "musicAt": "music trimmed or slid",
                                 "musicGap": "music pieces deleted", "musicOff": "music off", "mute": "rows muted", "sfx": "sounds dropped, moved or re-levelled",
                                 "add": "sounds added or swapped"}[k])
    page = bool(any(g.get(k) for k in ("g", "z", "w", "tm", "k", "sp", "off", "cuts", "tr")) or e or a or c)
    return out, page, any(s.get(k) for k in SOUND)


def sound_step(P):
    """how the Edit tab's sound gets into the final, for this project's stems (None: no live sound)"""
    s = rd(os.path.join(P, "live-sound.json"), {}) or {}
    if not any(s.get(k) for k in SOUND): return None
    st = rd(os.path.join(P, "review", "stems", "stems.json"), {}) or {}
    if st.get("separated") or not st:
        return "studio_finish.py --final puts it into the final and every copy (make_stems.py apply)"
    stale = (s.get("rev") or 0) > (st.get("liveRev") or 0)
    return ("the final's sound comes from aurai-sound's sound_pairs.py mix, which reads live-sound.json: run that mix for the final "
            "(the style's own final mix step, or `sound_pairs.py bake <project>` when the final is the preview's picture)"
            + (" - the last mix is older than these changes" if stale else ""))


def _out(P, cmd):
    return subprocess.run([sys.executable, os.path.join(HERE, "live_slip.py"), P, cmd], capture_output=True, text=True).stdout


def apply(P):
    """the page changes into the composition (both tools write only when their block changes)"""
    d = LG.comp_dir(P); res = {}
    if not d: return {"comp": None}
    f = os.path.join(d, "index.html"); h0 = open(f, encoding="utf-8").read() if os.path.exists(f) else None
    res["graphics"] = LG.apply(P, quiet=True)
    # a slide (the creator's in-point) a rebuild wrote over: listing the B-roll puts it back (live_slip.py heal_lost)
    ats = lambda info: [x.get("at") for x in (info or {}).get("clips") or []]
    try:
        import live_slip as LS; before = ats(LS.resolve(P, heal=False)[1])
    except Exception: before = None
    after = ats(json.loads(_out(P, "list") or "{}"))
    res["slide"] = {"changed": before is not None and before != after}
    r = subprocess.run([sys.executable, os.path.join(HERE, "live_slip.py"), P, "apply"], capture_output=True, text=True)
    res["broll"] = (r.stdout or r.stderr).strip()[-300:]
    res["comp"] = d
    # wrote = the page lacked them (a rebuild since): a final rendered before now doesn't have them
    res["wrote"] = h0 is not None and open(f, encoding="utf-8").read() != h0 or any(x.get("changed") for x in [res.get("slide") or {}])
    return res


def check(P, video):
    """what is not in this final (empty = everything is)"""
    miss = []; _, page, sound = live(P); d = LG.comp_dir(P); f = os.path.join(d, "index.html") if d else None
    g = rd(os.path.join(P, "live-graphics.json"), {}) or {}; b = rd(os.path.join(P, "live-slip.json"), {}) or {}
    if page and f and os.path.exists(f):
        h = open(f, encoding="utf-8").read()
        if any(g.get(k) for k in ("g", "z", "w", "tm", "k", "sp", "off", "cuts", "tr")):
            m = re.search(r"<!-- clyp-live-graphics rev=(\d+)", h)
            if not m or int(m.group(1)) != int(g.get("rev") or 0): miss.append("graphic and caption changes are not in the composition")
        if ((b.get("edits") or {}) or (b.get("added") or {})) and "<!-- clyp-broll" not in h: miss.append("B-roll changes are not in the composition")
        if any((v or {}).get("by") == "creator" for v in (b.get("clips") or {}).values()):
            try:
                import live_slip as LS
                _, info = LS.resolve(P, heal=False); kept = b.get("clips") or {}
                # the same test heal_lost puts a slide back on (the very same cut; a new cut by Claude wins)
                same = lambda x, k: k.get("by") == "creator" and x.get("mode") == k.get("mode") and x.get("at") is not None and abs(x["at"] - k["in"]) >= .002 \
                    and k.get("src") == x["src"] and k.get("clip") == x.get("clip") and abs(k.get("dur", -1) - x["dur"]) <= .002 and abs(k.get("ai", -1) - x["at"]) <= .002
                lost = [x["el"] for x in info.get("clips") or [] if same(x, kept.get(x["el"]) or {})]
                if lost: miss.append(f"{len(lost)} B-roll slide(s) written over by a rebuild")
            except Exception: pass
        if not miss and os.path.getmtime(f) > os.path.getmtime(video) + 1:
            miss.append("the composition changed after this final was rendered (a rebuild, or live changes put back since)")
    if sound:
        st = rd(os.path.join(P, "review", "stems", "stems.json"), {}) or {}; s = rd(os.path.join(P, "live-sound.json"), {}) or {}
        if st.get("separated"):
            ap = rd(os.path.join(P, "review", "live_sound_applied.json"), {}) or {}
            if ap.get("rev") != s.get("rev") or os.path.abspath(video) not in (ap.get("videos") or []): miss.append("the Edit tab's sound is not in it")
        elif st and (s.get("rev") or 0) > (st.get("liveRev") or 0): miss.append("the Edit tab's sound changed after the last mix (mix the final again)")
    return miss


def main():
    a = sys.argv[1:]
    if not a: sys.exit(__doc__)
    P = project(a[0]); J = "--json" in a
    if "--check" in a:
        v = a[a.index("--check") + 1]; miss = check(P, os.path.abspath(v))
        if J: print(json.dumps({"missing": miss}))
        else: print("every live change is in " + os.path.basename(v) if not miss else "NOT IN THE FINAL: " + "; ".join(miss))
        sys.exit(1 if miss else 0)
    what, page, sound = live(P)
    if "--list" in a: print(json.dumps({"live": what, "sound": sound_step(P)}) if J else ("live changes: " + ("; ".join(what) if what else "none"))); return
    r = apply(P) if page else {}
    if J: print(json.dumps({"live": what, "applied": r}, default=str))
    else:
        print("live changes: " + ("; ".join(what) if what else "none"))
        if page: print(("they were missing from " if r.get("wrote") else "already in ") + (os.path.basename(r.get("comp") or "") or "no composition")
                       + (" (a rebuild since): put back now, so a final rendered before this doesn't have them: render it again" if r.get("wrote") else ": render the final from it"))
        if sound: print("the sound: " + sound_step(P))
    sys.exit(2 if r.get("wrote") else 0)


if __name__ == "__main__":
    main()
