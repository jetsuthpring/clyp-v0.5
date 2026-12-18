#!/usr/bin/env python3
"""cutout_fit.py: frame the speaker's cut-out from the head down to where the shot ends (half body), every time, for Cut-out Backdrop / Cut-out Grid.

  python3 cutout_fit.py --video V --work W --plan plan.json --style backdrop|grid [--check-only]

the owner 2026-11-08: "i can only see my head, like i dont want to happen error like this when we edit. make sure it do well
always." the engine's renderers crop a fixed window from the source (plan `cutout`: top / left / width [/ height]) and cut the
chest flat; with a tight `top`, a close-up and a black top, the window shows just a head in a box. This tool, run after
`... matte` and before the sheet / preview (the engine's scripts are not changed):

1. finds the face (Apple Vision, tools/face_box.swift) and the top of the hair (the matte) over 9 frames of the clip;
2. sets the plan's window from them: hair + a little air at the top, down to where the camera frame ends (a half-body
   shot shows the half body; at most the waist, chin + 3 face heights), centred on the face, in the renderer's own window shape. The window may run past the clip's edges: the renderer's
   crop leaves that part transparent, so the speaker is never stretched or zoomed into a head-only box;
3. uses only what the camera filmed: nothing is painted in and nothing is faded. Where the camera frame cut his shoulders
   off, the cut-out ends there with a crisp edge, like the bottom of the shot (the owner: "i dont like that side its being soft
   cut", then "why are u making with black painter to make it look like my shoulder? its not my hand"). For a cut-out
   with whole shoulders, the take needs room at the sides. W/matte.webm is the matte step's own (an older softened one
   is put back from W/matte.orig.webm). Render with the clip itself;
4. checks the result and exits 1 with the reason when it still crops the head or shows only the head.
"""
import argparse, json, os, shutil, subprocess, sys
import numpy as np

import tempfile

HERE = os.path.dirname(os.path.abspath(__file__))
BIN = os.path.join(os.path.dirname(HERE), "bin", "face_box")

# the renderer's window shape (height / width of the source crop) and on-screen size, from the engine's scripts:
#   cutout_reel.py: POS corner windows 560x480 (BIG 1000x930); the crop height = width * h / w
#   grid_reel.py: crop width x height, shown CUT['w'] wide
SHAPE = {"backdrop": 480 / 560, "grid": None}
HEAD_AIR = 0.12        # air above the hair, in face heights
# the owner 2026-11-08 (with a reference reel): "if the video is shot until half body, do it till there, rn its still like around
# shoulder". The window runs down to where the camera frame ends, so a half-body shot shows the half body, hands included;
# a wider shot stops at about the waist (chin + WAIST face heights) so he never shrinks to a full-body figure
WAIST = 3.0            # the lowest the window goes, in face heights under the chin
MIN_BODY = 0.8         # and never less than this under the chin (the head-only check)
# the owner 2026-11-08: no soft fade at the sides, and nothing painted in ("its not my hand"): where the shoulders run past the
# camera frame the cut-out simply ends at the frame, crisp
SHOULDERS = 3.0        # the full shoulder width, in face widths (how wide the grid window is)
RIM_MAX = 0.3          # the renderer's light rim follows the alpha: over a soft fade a strong rim shows as a pale haze


def probe(v):
    o = subprocess.run(["ffprobe", "-v", "error", "-select_streams", "v:0", "-show_entries", "stream=width,height:format=duration",
                        "-of", "json", v], capture_output=True, text=True).stdout
    j = json.loads(o); s = j["streams"][0]
    return s["width"], s["height"], float(j["format"]["duration"])


def frame_rgb(v, t, W, H):
    b = subprocess.run(["ffmpeg", "-v", "error", "-ss", f"{t:.3f}", "-i", v, "-frames:v", "1", "-f", "rawvideo", "-pix_fmt", "rgb24", "-"],
                       capture_output=True).stdout
    return np.frombuffer(b, np.uint8).reshape(H, W, 3) if len(b) == W * H * 3 else None


def frame_alpha(m, t, W, H):
    b = subprocess.run(["ffmpeg", "-v", "error", "-c:v", "libvpx-vp9", "-ss", f"{t:.3f}", "-i", m, "-frames:v", "1", "-vf", "alphaextract",
                        "-f", "rawvideo", "-pix_fmt", "gray", "-"], capture_output=True).stdout
    return np.frombuffer(b, np.uint8).reshape(H, W) if len(b) == W * H else None


def face_tool():
    """Apple Vision face finder (face_box.swift), compiled once."""
    src = f"{HERE}/face_box.swift"
    if not os.path.exists(BIN) or os.path.getmtime(BIN) < os.path.getmtime(src):
        os.makedirs(os.path.dirname(BIN), exist_ok=True)
        r = subprocess.run(["swiftc", "-O", src, "-o", BIN], capture_output=True, text=True)
        if r.returncode:
            sys.exit("cutout_fit.py: could not build face_box: " + (r.stderr or r.stdout)[-300:])
    return BIN


def faces(rgbs):
    """The largest face (x, y, w, h) in each frame, or None."""
    from PIL import Image
    with tempfile.TemporaryDirectory() as d:
        paths = []
        for i, rgb in enumerate(rgbs):
            p = f"{d}/{i}.png"; Image.fromarray(rgb).save(p); paths.append(p)
        out = subprocess.run([face_tool()] + paths, capture_output=True, text=True).stdout.split("\n")
    res = []
    for line in out[:len(rgbs)]:
        v = line.split()
        res.append(tuple(int(float(x)) for x in v) if len(v) == 4 else None)
    return res + [None] * (len(rgbs) - len(res))


def measure(video, matte, W, H, dur):
    """Median face box (x, y, w, h) and hair top over 9 frames."""
    boxes, tops, frames = [], [], []
    for i in range(9):
        t = dur * (i + 0.5) / 9
        rgb, al = frame_rgb(video, t, W, H), frame_alpha(matte, t, W, H)
        if rgb is not None and al is not None:
            frames.append((rgb, al))
    for (rgb, al), f in zip(frames, faces([r for r, _ in frames])):
        if f is None:
            continue
        x, y, w, h = f
        boxes.append((x, y, w, h))
        cols = al[:, x + w // 4: x + 3 * w // 4] > 128       # the middle of the face's columns
        rows = np.where(cols.mean(axis=1) > 0.3)[0]
        rows = rows[rows < y + h]
        if len(rows):
            tops.append(int(rows[0]))
    if len(boxes) < 3:
        return None, None
    b = np.median(np.array(boxes), axis=0)
    top = int(np.median(tops)) if tops else int(b[1] - 0.45 * b[3])
    return tuple(float(v) for v in b), top


def window(fb, hair, style, CUT, H):
    """The source crop (left, top, width, height) for this face."""
    x, y, w, h = fb
    top = hair - HEAD_AIR * h
    bottom = min(H, y + h + WAIST * h)
    ht = bottom - top
    ratio = SHAPE[style] or (CUT.get("height", 1180) / CUT.get("width", 1080))
    wd = ht / ratio
    if not SHAPE[style]:                 # the grid's window shape is free: wide enough for the whole shoulder line
        wd = max(wd, SHOULDERS * w * 1.1)
        return round(x + w / 2 - wd / 2), round(top), round(wd), round(ht)
    left = x + w / 2 - wd / 2
    return round(left), round(top), round(wd), round(wd * ratio)


def check(fb, hair, box, W, H):
    """Reasons the window is still wrong ([] = fine)."""
    x, y, w, h = fb; L, T, Wd, Ht = box
    bad = []
    if hair < T + 0.04 * h:
        bad.append(f"crops the head (hair at y {hair}, window top {T})")
    if T + Ht < y + h + MIN_BODY * h:
        bad.append(f"shows only the head (window ends {T + Ht - (y + h):.0f} px under the chin, needs {MIN_BODY * h:.0f})")
    if w / Wd > 0.5:
        bad.append(f"the face fills {w / Wd:.0%} of the window width (a head in a box)")
    if H - (y + h) < 0.5 * h:          # the clip itself has (almost) nothing below the chin
        bad.append("the clip itself ends at the chin: there is no chest to show, reframe or use another take")
    return bad


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--video", required=True); ap.add_argument("--work", required=True); ap.add_argument("--plan", required=True)
    ap.add_argument("--style", choices=("backdrop", "grid"), required=True); ap.add_argument("--check-only", action="store_true")
    a = ap.parse_args()
    W, H, dur = probe(a.video)
    matte, orig = f"{a.work}/matte.webm", f"{a.work}/matte.orig.webm"
    src = orig if os.path.exists(orig) else matte
    if not os.path.exists(src):
        sys.exit("no W/matte.webm: run the style's matte step first")
    P = json.load(open(a.plan)); CUT = P.get("cutout") or {}
    fb, hair = measure(a.video, src, W, H, dur)
    if not fb:
        sys.exit("cutout_fit.py: no face found in the clip; frame the cut-out by hand and check the sheet")
    if a.check_only:
        L, T, Wd = CUT.get("left", 0), CUT.get("top", 250), CUT.get("width", 1080)
        Ht = CUT.get("height") if a.style == "grid" else round(Wd * SHAPE["backdrop"])
        bad = check(fb, hair, (L, T, Wd, Ht), W, H)
        print("OK: head down to where the shot ends" if not bad else "FAIL: " + "; ".join(bad)); sys.exit(1 if bad else 0)
    box = window(fb, hair, a.style, CUT, H)
    bad = check(fb, hair, box, W, H)
    if bad:
        print("FAIL: " + "; ".join(bad)); sys.exit(1)
    # real footage only (the owner 2026-11-08: "why are u making with black painter to make it look like my shoulder? its not
    # my hand"): the matte is the clip's own, so where the camera frame cut him off the cut-out ends there, crisp
    if os.path.exists(orig):
        shutil.copy2(orig, matte)
    for f in (f"{a.work}/cutout_src.mp4",):
        if os.path.exists(f):
            os.remove(f)
    CUT.update({"left": box[0], "top": box[1], "width": box[2], "rim": min(float(CUT.get("rim", 0.5)), RIM_MAX)})
    if a.style == "grid":
        CUT["height"] = box[3]
    P["cutout"] = CUT
    json.dump(P, open(a.plan, "w"), indent=1, ensure_ascii=False)
    x, y, w, h = fb
    cutl, cutr = box[0] < 0 and x - 1.2 * w < 0, box[0] + box[2] > W and x + 2.2 * w > W
    print(f"face {w:.0f} px at ({x:.0f},{y:.0f}), hair at y {hair}; window {box[0]},{box[1]} {box[2]}x{box[3]}"
          + ("; the camera frame cuts the shoulders" + (" on the left" if cutl and not cutr else " on the right" if cutr and not cutl else "")
             + ": the cut-out ends there (nothing is painted in)" if (cutl or cutr) else ""))
    print(f"RENDER WITH: --video {a.video}")
    print("OK: head down to where the shot ends")


if __name__ == "__main__":
    main()
