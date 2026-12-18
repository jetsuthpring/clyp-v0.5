"""Build every AURAi effect (the 171 aura-kit pieces = AURAi Templates -> Effects) in every layout it lists, and check each one.
16:9 layouts (lf-*, pr-full) are built on the 1920x1080 frame (--wide), the rest on 1080x1920.

  .venv/bin/python tools/kit_test.py [--only piece,piece] [--out <scratch dir>] [--jobs 6]

For each piece x layout, with the piece's own sample words:
  1. aura-library's lib_option.py builds the Visuals page and its still (exactly what `apply` does in a project);
  2. the still is measured: blank or one flat colour (then the moment that shows most is found and recorded as `still`);
  3. brain/fit.py's checker opens the page at the still and at the end: script errors, visible text outside the frame,
     words spilling out of their own shape (a circle, a pill, a card) and words cut off.
Writes library/brain/kit-status.json; options.layouts() then never offers a layout that failed here.
Reads AURAi's kit only through lib_option.py (read only); writes only into --out and kit-status.json.
"""
import argparse, html, json, os, re, shutil, subprocess, sys, tempfile, time
from concurrent.futures import ThreadPoolExecutor
sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
from brain import fit, modes, options, paths
from brain.store import Store
from hf_test import measure

STATUS = os.path.join(paths.BRAIN, "kit-status.json")


STILL_TIMES = (0.8, 1.0, 1.6, 2.0, 3.2, 3.8)
# reviewed by eye 2026-11-08 (stills in the run's --out folder): the words are meant to run past the frame edge
from brain.fit import RUNS_OFF_EDGE   # (moved to brain/fit.py so options.build uses the same list)
# pieces whose usual still looks empty although the animation is fine (the moment falls between beats)
WEAK_STILL = {("paint-beats", "safe-band"), ("paint-beats", "lf-big-type")}
# reviewed by eye: a real fault in the piece in this layout (aura-kit.js, not changed here): never offered
BROKEN = {("glass-stat", "hook-top"): "the chart line runs past its card to the frame edge (aura-kit.js glass-stat)"}


# the same composition idea on the other frame: an effect drawn for one shape is built in these layouts of the other
# (AuraKit.mount places any piece in any layout's graphic zone; a piece's own list is the set it was designed with)
COUNTERPART = {
    "stage": ["lf-stage"], "safe-stage": ["lf-stage"], "grid-four": ["lf-stage"], "grid-stage": ["lf-grid-stage", "lf-stage"],
    "frame-ui": ["lf-frame", "lf-stage"], "half-split": ["lf-card"], "safe-split": ["lf-card"], "split-top": ["lf-card"],
    "panel-bottom": ["lf-card"], "three-above": ["lf-card", "lf-stage"], "two-up": ["lf-card"], "slide-face": ["lf-aside", "lf-card"],
    "player": ["lf-card"], "keyword": ["lf-big-type", "lf-ears"], "hook-top": ["lf-big-type", "lf-ears"], "top-strip": ["lf-ears", "lf-big-type"],
    "top-third": ["lf-ears", "lf-big-type"], "safe-band": ["lf-big-type", "lf-caption"], "stamp": ["lf-big-type"], "chest": ["lf-caption", "lf-side"],
    "behind-head": ["lf-behind", "lf-big-type"], "side-right": ["lf-side", "lf-side-left"], "thing-above": ["lf-side", "lf-card"], "pr-full-v": ["pr-full"],
    "lf-stage": ["safe-stage", "stage"], "lf-card": ["safe-split", "split-top"], "lf-side": ["side-right", "thing-above"], "lf-side-left": ["side-right", "thing-above"],
    "lf-big-type": ["top-strip", "safe-band"], "lf-ears": ["top-strip", "hook-top"], "lf-caption": ["safe-band"], "lf-behind": ["behind-head"],
    "lf-aside": ["half-split", "safe-split"], "lf-push": ["half-split", "split-top"], "lf-frame": ["frame-ui", "safe-stage"],
    "lf-grid-stage": ["grid-stage", "safe-stage"], "pr-full": ["pr-full-v"]}
GENERIC = {"9:16": ["safe-stage", "safe-split", "stage", "split-top"],
           "16:9": ["lf-stage", "lf-card", "lf-side", "lf-big-type", "lf-ears", "lf-caption", "lf-push", "lf-aside", "pr-full"]}
PER_FRAME = 2   # the owner 2026-11-08: every effect ready in both shapes, two layouts each
# the owner 2026-11-08: "if its full screen motion style these should adapt, if its split style, it should adapt, and if its like
# no background motion only, it should adapt": a working layout of each mode (brain/modes.py) on each frame. Tried in order.
BY_MODE = {"9:16": {"stage": ["safe-stage", "stage", "grid-stage", "pr-full-v"],
                    "split": ["safe-split", "split-top", "half-split", "panel-bottom", "player"],
                    "overlay": ["top-third", "top-strip", "safe-band", "three-above", "thing-above", "chest", "behind-head", "side-right", "keyword"]},
           "16:9": {"stage": ["lf-stage", "lf-grid-stage", "pr-full"],
                    "split": ["lf-card", "lf-push"],
                    "overlay": ["lf-side", "lf-side-left", "lf-aside", "lf-big-type", "lf-ears", "lf-caption", "lf-behind"]}}
ZONE_SPILL_MAX = 0.01   # an overlay's opaque pixels outside its layout's graphic box, as a share of the frame


def derive_jobs(pieces, status):
    """(piece, layout) pairs to try so each effect has a working layout of every mode (stage, split, overlay) on each
    frame, and PER_FRAME in all: counterparts of its working layouts first, then that mode's layouts in BY_MODE order."""
    jobs = []
    for a in pieces:
        p = a["id"][4:]; tested = status.get(p, {})
        src = [l for l, r in tested.items() if r.get("ok")] or list(tested)
        for frame in ("9:16", "16:9"):
            ok = [l for l, r in tested.items() if r.get("ok") and options.layout_aspect(l) == frame]
            for m in modes.MODES:
                if any(modes.mode(l) == m for l in ok):
                    continue
                cands = [c for l in src for c in COUNTERPART.get(l, []) if options.layout_aspect(c) == frame and modes.mode(c) == m]
                cands = [c for c in dict.fromkeys(cands + BY_MODE[frame][m]) if c not in tested]
                jobs += [(p, c) for c in cands[:1]]   # one per round: run --derive again and the next is tried where this one failed
            need = PER_FRAME - len(ok) - sum(1 for j in jobs if j[0] == p and options.layout_aspect(j[1]) == frame)
            if need > 0:
                cands = [c for l in src for c in COUNTERPART.get(l, []) if options.layout_aspect(c) == frame] + GENERIC[frame]
                cands = [c for c in dict.fromkeys(cands) if c not in tested and (p, c) not in jobs]
                jobs += [(p, c) for c in cands[:need]]
    return list(dict.fromkeys(jobs))


def zone_spill(thumb, lay, wide):
    """An overlay (no background, over the whole camera) must stay in its layout's graphic box: the share of the frame
    painted outside it (with a 4 % margin). A full background or a piece too big for the box shows up here."""
    from PIL import Image
    L = fit.layouts().get(lay) or {}
    if modes.mode(lay) != "overlay" or not L.get("graphic"):
        return 0.0
    W, H = (1920, 1080) if wide else (1080, 1920)
    a = Image.open(thumb).convert("RGBA").getchannel("A").resize((W // 4, H // 4))
    x, y, w, h = L["graphic"]; m = 0.04 * W
    x0, y0, x1, y1 = (x - m) / 4, (y - m) / 4, (x + w + m) / 4, (y + h + m) / 4
    out = sum(1 for yy in range(0, H // 4, 2) for xx in range(0, W // 4, 2)
              if a.getpixel((xx, yy)) > 60 and not (x0 <= xx <= x1 and y0 <= yy <= y1))
    return round(out / ((W // 8) * (H // 8)), 4)


def one(piece, lay, out):
    name = f"{piece}__{lay}"
    t = time.time()
    wide = options.layout_aspect(lay) == "16:9"
    r = subprocess.run(["python3", options.LIB_OPTION, f"kit:{piece}", out, "--name", name, "--layout", lay, "--len", "4.2",
                        "--accent", "#FF7A1A", "--json"] + (["--wide"] if wide else []) +
                       (["--fill", json.dumps(options.FRAME_FILL["16:9"][piece])] if wide and piece in options.FRAME_FILL["16:9"] else []),
                       capture_output=True, text=True, timeout=180)
    res = {"ok": False, "secs": None}
    if r.returncode != 0:
        res["why"] = "lib_option.py failed: " + (r.stderr or r.stdout).strip()[-200:]
        return piece, lay, res
    o = json.loads(r.stdout.strip().splitlines()[-1])
    res["cam"], res["aspect"] = (o.get("place") or {}).get("cam"), "16:9" if wide else "9:16"
    th = o.get("thumb")
    if not th:
        res["why"] = "no still: " + r.stderr.strip()[-200:]
        return piece, lay, res
    opaque, spread = measure(th)
    res.update(opaque=opaque, spread=spread, thumb=th, overlay=o.get("overlay", True))
    if opaque < 0.003 or spread < 6 or (piece, lay) in WEAK_STILL:
        # the usual still can fall between beats (a word gone, a card mid-flip, an aperture shut): find the moment
        # that shows the most, and record it so options.build takes the thumb there
        best = None
        for t in STILL_TIMES:
            if options.retake_still(o["html"], t, th, wide):
                op, sp = measure(th)
                if sp >= 6 and (best is None or op > best[1]):
                    best = (t, op, sp)
        if best:
            options.retake_still(o["html"], best[0], th, wide)
            res.update(still=best[0], opaque=best[1], spread=best[2], still_note="usual still was empty; thumb taken at %ss" % best[0])
            opaque, spread = best[1], best[2]
    # brain/fit.py's checker, at the still and at the end (typed words complete): errors, off the frame, words spilling
    # out of their own shape (a circle, a pill), words cut off; the word count is recorded (real fills replace samples)
    qs = [fit.qa(o["html"], wide), fit.qa(o["html"], wide, at=4.05)]
    fin = max(reversed(qs), key=lambda qq: qq.get("words") or 0)        # the finished state (fit.text_problems)
    q = {k: [x for qq in qs for x in qq.get(k) or []] for k in ("errors", "off")}
    res["errors"], res["off_frame"], res["words"] = q["errors"][:3], q["off"][:3], fin.get("words") or 0
    off = [x for x in q["off"] if piece not in RUNS_OFF_EDGE]
    if q["off"] and not off:
        res["reviewed"] = RUNS_OFF_EDGE[piece]
    # words that spill or are cut with the piece's SAMPLE words are recorded, not a layout fault: apply re-checks the page
    # with the creator's real words (fit.text_problems) and refuses it there, saying which words to shorten
    tf = [f"'{x}' spills out of its shape" for x in fin.get("spill") or []] + \
         ([f"'{x}' is cut off" for x in fin.get("cut") or []] if piece not in RUNS_OFF_EDGE else [])
    if tf:
        res["sample_words"] = tf[:3]
    res["mode"] = modes.mode(lay)
    if fit.behind(lay):
        fit.save_mask(th, piece, lay, fin.get("lines"))        # suggest's behind-head pre-check measures what the piece really draws here
    zs = zone_spill(th, lay, wide)
    if zs:
        res["zone_spill"] = zs
    bad = ("blank" if opaque < 0.003 else "one flat colour" if spread < 6 else
           "script error: " + q["errors"][0] if q["errors"] else
           "text outside the frame: " + off[0] if off else
           f"draws outside its zone over the camera ({zs:.1%} of the frame): no background allowed here" if zs > ZONE_SPILL_MAX else
           BROKEN.get((piece, lay)))
    if bad:
        res["why"] = bad
    res["ok"] = not bad
    res["secs"] = round(time.time() - t, 1)
    return piece, lay, res


BBOX = os.path.join(paths.BRAIN, "kit-bbox.json")


def bbox_one(piece, lay, out):
    """Where a piece really draws in a layout (its still's alpha > 60, page px, sample words): suggest's face pre-check
    (options.face_safe -> fit.layout_place) measures this instead of the layout's box, the way apply measures the page."""
    from PIL import Image
    wide = options.layout_aspect(lay) == "16:9"
    r = subprocess.run(["python3", options.LIB_OPTION, f"kit:{piece}", out, "--name", f"{piece}__{lay}", "--layout", lay, "--len", "4.2",
                        "--accent", "#FF7A1A", "--json"] + (["--wide"] if wide else []) +
                       (["--fill", json.dumps(options.FRAME_FILL["16:9"][piece])] if wide and piece in options.FRAME_FILL["16:9"] else []),
                       capture_output=True, text=True, timeout=180)
    try:
        th = json.loads(r.stdout.strip().splitlines()[-1]).get("thumb")
        st = (options._kit_status().get(piece) or {}).get(lay) or {}
        if st.get("still") is not None:
            options.retake_still(th[:-4] + ".html", st["still"], th, wide)
        return piece, lay, list(Image.open(th).convert("RGBA").getchannel("A").point(lambda v: 255 if v > 60 else 0).getbbox() or [])
    except (ValueError, IndexError, OSError, TypeError, AttributeError):
        return piece, lay, None


def main():
    ap = argparse.ArgumentParser(); ap.add_argument("--only"); ap.add_argument("--out"); ap.add_argument("--jobs", type=int, default=6)
    ap.add_argument("--derive", action="store_true", help="build counterpart layouts so every effect has a stage, a split and an overlay layout on each frame")
    ap.add_argument("--layouts", help="with --only: build just these layouts for those pieces (a new layout, e.g. lf-side-left)")
    ap.add_argument("--behind", action="store_true", help="build every behind-head layout each piece offers (refreshes kit-masks/)")
    ap.add_argument("--bbox", action="store_true", help="only record where each piece draws in each working layout (kit-bbox.json)")
    a = ap.parse_args()
    paths.studio_env()
    pieces = sorted((x for x in Store("default").assets() if x["id"].startswith("kit:")), key=lambda x: x["id"])
    if a.only:
        pieces = [x for x in pieces if x["id"][4:] in a.only.split(",")]
    if a.behind:
        jobs = [(x["id"][4:], lay) for x in pieces for lay in options.layouts(x) if fit.behind(lay)]
    elif a.layouts:
        jobs = [(x["id"][4:], lay) for x in pieces for lay in a.layouts.split(",")]
    elif a.derive:
        jobs = derive_jobs(pieces, options._kit_status())
    else:
        jobs = [(x["id"][4:], lay) for x in pieces for lay in options.layouts(x, all_layouts=True)]
    own = {x["id"][4:]: set((x.get("meta") if isinstance(x.get("meta"), dict) else json.loads(x.get("meta") or "{}")).get("layouts") or [])
           for x in pieces}
    out = a.out or tempfile.mkdtemp(prefix="kit-test-")
    os.makedirs(out, exist_ok=True)
    if a.bbox:
        jobs = [(x["id"][4:], lay) for x in pieces for lay in options.layouts(x)]
        print(f"{len(jobs)} effect x layout stills -> {out}", flush=True)
        try:
            bb = json.load(open(BBOX))
        except (OSError, ValueError):
            bb = {}
        with ThreadPoolExecutor(a.jobs) as ex:
            for piece, lay, box in ex.map(lambda j: bbox_one(j[0], j[1], out), jobs):
                if box is not None:
                    bb.setdefault(piece, {})[lay] = box
        json.dump(bb, open(BBOX, "w"), separators=(",", ":"))
        print(f"{sum(len(v) for v in bb.values())} boxes in {BBOX}")
        return
    print(f"{len(pieces)} effects, {len(jobs)} effect x layout pages -> {out}", flush=True)
    done = {}
    with ThreadPoolExecutor(a.jobs) as ex:
        for i, (piece, lay, res) in enumerate(ex.map(lambda j: one(j[0], j[1], out), jobs), 1):
            if lay not in own.get(piece, ()):
                res["derived"] = True   # not in the piece's own list: built in the other frame's counterpart layout
            done.setdefault(piece, {})[lay] = res
            if not res["ok"]:
                print(f"  FAIL kit:{piece} [{lay}] {res.get('why')}", flush=True)
            if i % 50 == 0:
                print(f"  {i}/{len(jobs)}", flush=True)
    st = {}
    try:
        st = json.load(open(STATUS))
    except (OSError, ValueError):
        pass
    for p, ls in done.items():
        st.setdefault(p, {}).update(ls)
    json.dump(st, open(STATUS, "w"), indent=1)
    bad = [(p, l) for p, ls in done.items() for l, r in ls.items() if not r["ok"]]
    whole = [p for p, ls in done.items() if not any(r["ok"] for r in ls.values())]
    print(f"{len(jobs) - len(bad)}/{len(jobs)} pages pass; {len(done) - len(whole)}/{len(done)} effects have at least one working layout")
    if whole:
        print("effects with no working layout: " + ", ".join(whole))


if __name__ == "__main__":
    main()
