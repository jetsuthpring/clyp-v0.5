#!/usr/bin/env python3
"""visual_thumb.py <page.html> <out.png> [--wide] [--wait <ms>] [--json]   The finished still of an animation page, on a transparent background, for an option's `thumb` in visuals.json.
The Visuals stage lays that PNG over the real frame, so a page built with `"overlay": true` needs one (protocol.md, visuals.json). `motion.js` isn't loaded, so every element sits where it ends up. The page must not paint its own background.
1080x1920, or 1920x1080 with --wide. --wait = milliseconds for fonts and pictures, default 1500. It checks the PNG really has see-through pixels: exit 1 if the page painted over everything.
Uses HyperFrames' own Chrome (~/.cache/hyperframes/chrome), else Google Chrome. Needs Pillow for the check (the Studio's Python)."""
import glob, json, os, subprocess, sys, tempfile
HERE = os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0, HERE)
a = sys.argv[1:]
if len(a) < 2 or a[0] in ("-h", "--help"): print(__doc__); sys.exit(0 if a and a[0] in ("-h", "--help") else 2)
import studio_check; studio_check.need("PIL")
from PIL import Image
SRC, OUT = os.path.abspath(a[0]), os.path.abspath(a[1]); opt = lambda k, d=None: a[a.index(k) + 1] if k in a and a.index(k) + 1 < len(a) else d
os.path.isfile(SRC) or sys.exit("no page at " + SRC)
W, H = (1920, 1080) if "--wide" in a else (1080, 1920)
def chrome():
    if os.path.isfile(os.environ.get("HYPERFRAMES_BROWSER_PATH") or ""): return os.environ["HYPERFRAMES_BROWSER_PATH"]   # Clyp's own (Windows)
    for f in sorted(glob.glob(os.path.expanduser("~/.cache/hyperframes/chrome/**/chrome-headless-shell"), recursive=True), reverse=True):
        if os.path.isfile(f): return f
    for f in ("/Applications/Google Chrome.app/Contents/MacOS/Google Chrome", "/Applications/Chromium.app/Contents/MacOS/Chromium", "/usr/bin/google-chrome"):
        if os.path.exists(f): return f
    sys.exit("no Chrome here: install Google Chrome, or run any HyperFrames render once (it fetches its own)")
ch = chrome(); os.makedirs(os.path.dirname(OUT), exist_ok=True); tmp = tempfile.mkdtemp(prefix="thumb-")
r = subprocess.run([ch, "--headless=new" if "headless-shell" not in ch else "--headless", "--disable-gpu", "--hide-scrollbars", "--no-first-run", "--use-mock-keychain", "--password-store=basic", f"--user-data-dir={tmp}", "--allow-file-access-from-files",
                    f"--window-size={W},{H}", "--force-device-scale-factor=1", "--default-background-color=00000000", f"--virtual-time-budget={int(opt('--wait', 1500))}", f"--screenshot={OUT}", __import__("pathlib").Path(SRC).as_uri()], capture_output=True, text=True, timeout=120)
if r.returncode or not os.path.exists(OUT): sys.exit("Chrome made no picture: " + (r.stderr.strip()[-300:] or "no reason given"))
im = Image.open(OUT).convert("RGBA"); lo, hi = im.getchannel("A").getextrema(); clear = sum(im.getchannel("A").histogram()[:8]) / (im.width * im.height)
info = {"thumb": OUT, "size": list(im.size), "clear": round(clear, 3)}
if clear < 0.02: print(f"NOT TRANSPARENT: {OUT} is {clear:.0%} see-through. Give the page a transparent background (html, body and the root element), then run this again."); sys.exit(1)
print(json.dumps(info) if "--json" in a else f"{OUT}: {im.width}x{im.height}, {clear:.0%} see-through")
