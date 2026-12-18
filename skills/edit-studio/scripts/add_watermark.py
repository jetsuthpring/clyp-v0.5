#!/usr/bin/env python3
"""add_watermark.py <project> --video <render> [--out <file>] [--keep-base] [--json]
The brand kit's watermark, the same way on every template: small, for the whole video, in the kit's corner. The picture is re-encoded; the sound is copied.
  What: nothing when the kit's watermark is off. The kit's logo (the dark-background one, else the other) as a PNG or JPEG; with no logo, or one ffmpeg can't overlay, the handle set in the kit's main font, in its text colour.
  It reads on any picture: the handle, and a logo with see-through parts, sit on their own rounded backing (dark at 60%, pale for a dark logo), so white paper cards and black frames both hold it at 4.5:1 or better. An opaque logo is its own backing. No handle either: nothing, and it says so.
  Where: the kit's corner, inside the frame's margin and clear of every safe zone (catalog safeZones): the apps ticked under "Check for" (look.safe), all of them when none is ticked. A corner the apps' buttons cover moves inwards until it is clear. 16:9 has no app zones: the margin only.
  Size: 64 px tall for a logo, 34 px text, at 1080 wide; a smaller or larger frame scales with it.
  A template that draws the creator's main-brand handle itself (catalog watermarkOwn: Panel, Glass, Easy Storyteller, when their setup has it on) is left alone, so it never shows twice. Client kits always come through here: their private copies have the engines' own watermark off.
Run it on the render, before add_music.py, add_sfx.py and studio_finish.py, on the preview and on the final. The style scripts that render and mix in one step run it themselves between the two when STUDIO_PROJECT=<project folder> is set (preview.sh, final.sh, render_preview.sh, render_final.sh, 08_render.py, 09_render.py).
--keep-base keeps the render without the mark as review/base_720.mp4, or give --out: render_segment.py's --base must be that one, or a re-rendered stretch would lose the mark. Writes review/watermark.json {on, what, x, y, w, h}.
Needs Pillow (the Studio's Python)."""
import json, os, subprocess, sys
HERE = os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0, HERE)
import kit_sound, studio_check; studio_check.need("PIL")
from PIL import Image, ImageDraw, ImageFont
a = sys.argv[1:]
if not a or a[0] in ("-h", "--help") or "--video" not in a: print(__doc__); sys.exit(0 if a and a[0] in ("-h", "--help") else 2)
opt = lambda k, d=None: a[a.index(k) + 1] if k in a and a.index(k) + 1 < len(a) else d
HOME = os.path.expanduser(os.environ.get("STUDIO_HOME", "~/edit-studio"))
P = os.path.abspath(a[0]) if os.path.isfile(os.path.join(a[0], "project.json")) else os.path.join(HOME, "projects", a[0])
if not os.path.isfile(f"{P}/project.json"): sys.exit("not a Studio project folder or id: " + a[0])
def rd(f, d=None):
    try: return json.load(open(os.path.expanduser(f), encoding="utf-8"))
    except (OSError, ValueError): return d
inp = lambda f: f if os.path.isabs(f) or os.path.exists(f) else f"{P}/{f}"
VID = inp(opt("--video")); OUT = inp(opt("--out")) if opt("--out") else VID
if not os.path.isfile(VID): sys.exit("no video at " + VID)
if "--keep-base" in a:
    import shutil; os.makedirs(f"{P}/review", exist_ok=True); shutil.copy2(VID, f"{P}/review/base_720.mp4")
def same():
    if os.path.abspath(VID) != os.path.abspath(OUT):
        import shutil; shutil.copy2(VID, OUT)
def stop(msg, **k):
    os.makedirs(f"{P}/review", exist_ok=True); json.dump({"on": False, **k}, open(f"{P}/review/watermark.json", "w"), indent=1); print(("WATERMARK " + msg) if "--json" not in a else json.dumps({"on": False, **k})); same(); sys.exit(0)
C = rd(f"{P}/choices.json", {}) or {}; kid = C.get("brandKit") if isinstance(C.get("brandKit"), str) and C.get("brandKit") else "default"
if kid != "default" and not kit_sound.kit_of(C): kid = "default"                 # deleted since: the main brand, as the brief says
kitpy = next((f for f in (os.path.join(HERE, "..", "..", "creator-setup", "scripts", "brand_kit.py"), os.path.expanduser("~/.claude/skills/creator-setup/scripts/brand_kit.py")) if os.path.exists(f)), None)
if not kitpy: stop("off: creator-setup isn't installed", why="no kit")
env = {k: v for k, v in os.environ.items() if k != "CREATOR_PROFILE_DIR"}        # the real kits, even inside a kit's private run
if kit_sound.root() != os.path.expanduser("~/.claude/creator-profile"): env["CREATOR_PROFILE_DIR"] = kit_sound.root()
r = subprocess.run([sys.executable, kitpy, "show", kid], capture_output=True, text=True, env=env)
if r.returncode: sys.exit("couldn't read the brand kit: " + r.stderr.strip()[-200:])
K = json.loads(r.stdout); wm = K.get("watermark") or {}
if not wm.get("on"): stop("off: this kit's watermark isn't on", why="off")
CAT = rd(os.path.join(HERE, "..", "catalog", "catalog.json"), {}) or {}; sug = rd(f"{P}/suggest.json", {}) or {}; sid = C.get("style") or ((sug.get("recommended") or [{}])[0].get("style"))
sid = (rd(os.path.join(os.path.expanduser(os.environ.get("CLAUDE_SKILLS_DIR", "~/.claude/skills")), str(sid), "studio-style.json"), {}) or {}).get("base") or sid
ST = next((s for s in CAT.get("styles", []) if s.get("id") == sid), {})
if kid == "default" and ST.get("watermarkOwn"): stop(f"left to the template: {ST.get('name')} draws their main-brand handle itself", why="template")
pr = subprocess.run(["ffprobe", "-v", "error", "-select_streams", "v:0", "-show_entries", "stream=width,height", "-of", "csv=p=0", VID], capture_output=True, text=True).stdout.strip().split(",")
W, H = int(pr[0]), int(pr[1]); u = W / 1080 if H > W else H / 1080; m = round(44 * u)
paths = K.get("paths") or {}; logo = paths.get("logo_dark") or paths.get("logo_light"); mark = None; what = None
if logo and os.path.isfile(logo) and logo.lower().endswith((".png", ".jpg", ".jpeg", ".webp")):
    try:
        im = Image.open(logo).convert("RGBA"); hh = round(64 * u); mark = im.resize((max(1, round(im.width * hh / im.height)), hh), Image.LANCZOS); what = "logo"
        A_ = mark.getchannel("A")
        if A_.getextrema()[0] < 128:                                             # see-through parts: what's behind would show through, so it gets a backing in the opposite tone
            px = [p for p in mark.getdata() if p[3] > 128]; lum = sum(0.2126 * p[0] + 0.7152 * p[1] + 0.0722 * p[2] for p in px) / max(1, len(px))
            pad = round(12 * u); bk = (0, 0, 0, 153) if lum > 110 else (255, 255, 255, 200)
            box = Image.new("RGBA", (mark.width + 2 * pad, mark.height + 2 * pad), (0, 0, 0, 0)); ImageDraw.Draw(box).rounded_rectangle((0, 0, box.width - 1, box.height - 1), radius=round(16 * u), fill=bk); box.alpha_composite(mark, (pad, pad)); mark = box
    except OSError: mark = None
if mark is None:
    text = str(K.get("handle") or "").strip()
    if not text: stop("none: this kit has no logo and no handle", why="nothing to show")
    fv = ((K.get("fontView") or {}).get("main") or {}); size = round(34 * u); font = None
    for f in (fv.get("path"), "/System/Library/Fonts/HelveticaNeue.ttc", "/System/Library/Fonts/Helvetica.ttc"):
        try:
            if f: font = ImageFont.truetype(f, size); break
        except OSError: continue
    font = font or ImageFont.load_default(); pad = round(14 * u); box = ImageDraw.Draw(Image.new("L", (8, 8))).textbbox((0, 0), text, font=font)
    w, h = box[2] - box[0] + 2 * pad, box[3] - box[1] + 2 * pad
    col = tuple(int(str(K.get("paper") or "#F2F0EC").lstrip("#")[i:i + 2], 16) for i in (0, 2, 4))
    mark = Image.new("RGBA", (w, h), (0, 0, 0, 0)); ImageDraw.Draw(mark).rounded_rectangle((0, 0, w - 1, h - 1), radius=round(16 * u), fill=(0, 0, 0, 153))      # 60% dark: white on it is 4.5:1 or better on a white card, and it melts into a dark frame
    if 0.2126 * col[0] + 0.7152 * col[1] + 0.0722 * col[2] < 150: col = (255, 255, 255)        # a dark kit "paper" would sink into the backing
    ImageDraw.Draw(mark).text((pad - box[0], pad - box[1]), text, font=font, fill=col + (255,)); what = "handle " + text
os.makedirs(f"{P}/review", exist_ok=True); png = f"{P}/review/watermark.png"; mark.save(png)
mw, mh = mark.size; pos = str(wm.get("position") or "bottom-right"); right, bottom = pos.endswith("right"), pos.startswith("bottom")
x, y = (W - mw - m if right else m), (H - mh - m if bottom else m)
safe = ((C.get("look") or {}).get("safe") if isinstance(C.get("look"), dict) else None) or list((CAT.get("safeZones") or {}).keys())
areas = [z for s in safe for z in ((CAT.get("safeZones") or {}).get(s) or {}).get("areas", [])] if H > W else []
for _ in range(4):                                                               # bands move it up or down, the button columns inwards
    clash = [z for z in areas if x < z["r"] * W and x + mw > z["l"] * W and y < z["b"] * H and y + mh > z["t"] * H]
    if not clash: break
    for z in clash:
        if z["l"] <= 0 and z["r"] >= 1: y = round(z["b"] * H) + m if z["t"] <= 0 else round(z["t"] * H) - mh - m
        else: x = round(z["l"] * W) - mw - m if right else round(z["r"] * W) + m
tmp = f"{OUT}.mark.{os.getpid()}{os.path.splitext(OUT)[1] or '.mp4'}"
r = subprocess.run(["ffmpeg", "-nostdin", "-v", "error", "-y", "-i", VID, "-i", png, "-filter_complex", f"[0:v][1:v]overlay={x}:{y}:format=auto,format=yuv420p[v]", "-map", "[v]", "-map", "0:a:0?", "-c:v", "libx264", "-preset", "fast", "-crf", "16", "-c:a", "copy", "-map_metadata", "0", "-movflags", "+faststart", tmp], capture_output=True, text=True)
if r.returncode: sys.exit("ffmpeg stopped: " + r.stderr.strip()[-200:])
os.replace(tmp, OUT)
info = {"on": True, "what": what, "position": pos, "x": x, "y": y, "w": mw, "h": mh}
json.dump(info, open(f"{P}/review/watermark.json", "w"), indent=1, ensure_ascii=False); print(json.dumps(info) if "--json" in a else f"WATERMARK {what}, {pos}, at x {x} y {y} ({mw}x{mh}) -> {OUT}")
