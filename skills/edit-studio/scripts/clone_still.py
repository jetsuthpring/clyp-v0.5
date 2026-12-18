#!/usr/bin/env python3
"""clone_still.py - the still The look shows for a Clone video: both of you in one 9:16 frame.

  clone_still.py <project id or folder> --left T --right T --seam F [--gain G] [--feather F] [--zoom S,X,Y]

The recording holds one of you at a time (the left take, then the right take), so The look would only ever show one person.
This takes a frame of the left take at T seconds and a frame of the right take at T seconds (recording clock: moments where
each of you stands in place), fits each to 9:16 the way the clone composite does (scaled to the height, centre cropped),
gains the right one by G (the composite's colour match, default 1) and blends them at the seam (F = fraction of the frame's
width, as the clone skill's measure step prints it) over a soft band (--feather, default 0.03 of the width). --zoom S,X,Y
applies the composite's centring zoom (scale, crop-left px, crop-top px on the 1080x1920 frame). Writes <project>/clone_still.jpg.
"""
import json, os, re, subprocess, sys, tempfile
import studio_check; studio_check.need("numpy", "PIL")                 # re-runs with the Studio's own Python when this one lacks them
import numpy as np
from PIL import Image

a = sys.argv[1:]
if not a or a[0] in ("-h", "--help"): print(__doc__); sys.exit(0 if a else 2)
opt = lambda k, d=None: a[a.index(k) + 1] if k in a and a.index(k) + 1 < len(a) else d
P = os.path.abspath(a[0])
if not os.path.isfile(os.path.join(P, "project.json")) and re.fullmatch(r"[\w-]+", a[0]):
    P = os.path.join(os.path.expanduser(os.environ.get("STUDIO_HOME", "~/edit-studio")), "projects", a[0])
if not os.path.isfile(os.path.join(P, "project.json")): sys.exit(f"not a Studio project: {a[0]}")
try: tl, tr, seam = float(opt("--left")), float(opt("--right")), float(opt("--seam"))
except (TypeError, ValueError): sys.exit("give --left T --right T --seam F (seconds, seconds, a fraction of the width)")
gain, feather = float(opt("--gain", 1) or 1), float(opt("--feather", 0.03) or 0.03)
pj = json.load(open(os.path.join(P, "project.json")))
src = pj.get("source") if pj.get("source") and os.path.isfile(pj["source"]) else os.path.join(P, "proxy.mp4")
if not os.path.isfile(src): sys.exit("no video to take the frames from (the recording and proxy.mp4 are both missing)")
sdr = ""
try: sdr = subprocess.run([sys.executable, os.path.join(os.path.dirname(os.path.abspath(__file__)), "studio_media.py"), "--sdr-vf", src], capture_output=True, text=True, timeout=60).stdout.strip()
except Exception: pass

def frame(t):
    with tempfile.TemporaryDirectory() as d:
        out = os.path.join(d, "f.png"); vf = ",".join(x for x in [sdr, "scale=-2:1920:flags=lanczos", "crop=1080:1920"] if x)
        r = subprocess.run(["ffmpeg", "-v", "error", "-y", "-ss", f"{max(0.0, t):.3f}", "-i", src, "-frames:v", "1", "-vf", vf, out], capture_output=True, text=True)
        if r.returncode or not os.path.isfile(out): sys.exit(f"couldn't read a frame at {t:.2f} s: {r.stderr.strip()[-300:]}")
        return np.asarray(Image.open(out).convert("RGB"), dtype=np.float32)

L, R = frame(tl), frame(tr) * gain
x = np.arange(1080, dtype=np.float32) / 1080.0
w = np.clip((x - (seam - feather / 2)) / max(feather, 1e-4), 0, 1)[None, :, None]      # 0 = left take, 1 = right take
img = np.clip(L * (1 - w) + R * w, 0, 255).astype(np.uint8)
im = Image.fromarray(img)
z = opt("--zoom")
if z:
    s, cx, cy = (float(v) for v in z.split(","))
    big = im.resize((round(1080 * s), round(1920 * s)), Image.LANCZOS); im = big.crop((round(cx * s), round(cy * s), round(cx * s) + 1080, round(cy * s) + 1920))
im.save(os.path.join(P, "clone_still.jpg"), quality=88)
print(os.path.join(P, "clone_still.jpg"))
