"""Test every installed HyperFrames block on a 9:16 frame and record which ones can be Visuals options.

  .venv/bin/python tools/hf_test.py [--only a,b] [--out <scratch dir>]

For each block: build its Visuals page (brain/hfblock.py), take the finished still with the pack's visual_thumb.py and
measure it. ok = something visible (a transparent overlay, or a full-frame picture that isn't one flat colour). Blank
stills (WebGPU shaders headless Chrome can't draw, blocks that need a slotted video or data) are recorded as not usable.
Writes library/brain/hf-status.json; the next `index` gives the usable ones the role visuals-option.
"""
import argparse, json, os, re, sys, tempfile
from concurrent.futures import ThreadPoolExecutor
sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
from brain import hfblock
from PIL import Image

measure = hfblock.looks


def cut_off(png):
    """Content running off one side but not the other: a 16:9 layout cropped by the 9:16 frame."""
    a = Image.open(png).convert("RGBA").getchannel("A")
    w, h = a.size; edge = max(2, w // 50)
    side = lambda x0: sum(1 for x in range(x0, x0 + edge) for y in range(0, h, 8) if a.getpixel((x, y)) > 40)
    l, r = side(0), side(w - edge)
    return abs(l - r) > 0.25 * max(l, r, 1) and max(l, r) > 10


def responsive(src):
    """Laid out in viewport units (vmin / vw / vh), so it re-flows onto a 9:16 frame. Blocks laid out in fixed 1920x1080 px
    get cropped on a portrait frame (the still can't always show it): they're shown whole, as a band, instead."""
    v = len(re.findall(r"[\d.]+(?:vmin|vw|vh)\b", src)); px = len(re.findall(r"\b\d{3,4}(?:\.\d+)?px", src))
    return v >= 5 and v > px


def one(name, out):
    res = {"ok": False, "fits": []}
    fits = ("fill", "band") if responsive(hfblock.source(name) or "") else ("band",)
    if "fill" not in fits:
        res["fill"] = {"why": "fixed 1920x1080 layout: shown whole as a band instead"}
    for fit in fits:
        try:
            p, dur = hfblock.page(name, out, f"{name}_{fit}", fit=fit)
            th, full, msg = hfblock.thumb(p, f"{out}/{name}_{fit}.png")
        except Exception as e:
            res.setdefault("why", {})[fit] = str(e)[:200]; continue
        if not th:
            res.setdefault("why", {})[fit] = "no still: " + msg; continue
        opaque, spread = measure(th)
        still = None
        if opaque < 0.003 or spread < 6:
            # the usual moment (62 %) can fall before a title is written or after a card has gone: try others
            for f in (0.25, 0.4, 0.5, 0.8, 0.95):
                p2, _ = hfblock.page(name, out, f"{name}_{fit}_t", fit=fit, still=round(dur * f, 2))
                th2, full2, _ = hfblock.thumb(p2, f"{out}/{name}_{fit}_t.png")
                if th2:
                    op2, sp2 = measure(th2)
                    if op2 >= 0.003 and sp2 >= 6 and op2 > opaque:
                        still, opaque, spread, full = round(dur * f, 2), op2, sp2, full2
                        os.replace(th2, th)
        bad = "blank" if opaque < 0.003 else "one flat colour" if spread < 6 else \
              "paints over the camera below the band" if fit == "band" and opaque > 0.6 else \
              "cut off by the 9:16 frame" if fit == "fill" and not full and cut_off(th) else None
        res[fit] = {"opaque": opaque, "spread": spread, "frame": "full" if full else "overlay", "thumb": th} | \
                   ({"why": bad} if bad else {}) | ({"still": still} if still is not None else {})
        if not bad:
            res["fits"].append(fit); res["duration"] = dur
    res["ok"] = bool(res["fits"])
    return name, res


def main():
    ap = argparse.ArgumentParser(); ap.add_argument("--only"); ap.add_argument("--out")
    a = ap.parse_args()
    names = hfblock.names()
    if a.only:
        names = [n for n in names if n in a.only.split(",")]
    out = a.out or tempfile.mkdtemp(prefix="hf-test-")
    os.makedirs(out, exist_ok=True)
    with ThreadPoolExecutor(4) as ex:
        res = dict(ex.map(lambda n: one(n, out), names))
    st = hfblock.status(); st.update(res)
    json.dump(st, open(hfblock.STATUS, "w"), indent=1)
    ok = [n for n, r in res.items() if r["ok"]]
    print(f"{len(ok)}/{len(res)} usable ({sum('fill' in r['fits'] for r in res.values())} on the whole 9:16 frame, "
          f"{sum('band' in r['fits'] for r in res.values())} as a 16:9 band); stills in {out}")


if __name__ == "__main__":
    main()
