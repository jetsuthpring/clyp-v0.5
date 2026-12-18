#!/usr/bin/env python3
"""render_4k.py <project> [--build <HyperFrames project>] [--audio <final or mix>] [--out <file>] [--quality looks] [--camera <4K footage>]
render_4k.py <project> --upscale <1080p final> [--out <file>]
The 4K MP4 (export mp4-4k). A HyperFrames style: renders the same composition at 2160x3840 (3840x2160 on a 16:9 style) with a sharp camera.
  - The build is copied next to itself as <build>_4k (links, so it costs no disk). Default build: preview.json "build".
  - The 1080 camera layers would be upscaled, so every camera video in the composition is swapped for one cut from the full-size cut_master.mp4: linked
    when its crop is the whole frame and it is already 4K, else cropped the same way as the layer (a move down too) and scaled to fit. A recording smaller
    than 4K stays soft, and it says so. A cut-out (cam_fg.webm) stays 1080: its edges are a little soft at 4K.
  - A style that makes its own footage and has no cut_master.mp4 (Clone: the composite): --camera <its footage at 4K> takes the place of the composition's one video.
  - The sound is the approved mix: --audio (the 1080 final, or a wav), else the build's work/mix.wav, else the preview's sound. Nothing is mixed again.
  - Then studio_finish.py --final: levels the voice unless the style keeps it raw, and QA writes review/qa_final.json.
--upscale <final>: a style with its own renderer (no hyperframes.json in its build): the approved final scaled to 4K with lanczos, sound copied. It is an upscale, so say so.
Default output: <project>/exports/<title> 4K.mp4. Prints FINAL <path>; list it in exports.json. Run it inside the one-render-at-a-time rule."""
import json, os, re, shutil, subprocess, sys, tempfile, time
HERE = os.path.dirname(os.path.abspath(__file__)); HOME = os.path.expanduser(os.environ.get("STUDIO_HOME", "~/edit-studio")); sys.path.insert(0, HERE)
HF = ["npx", "--yes", "hyperframes@0.8.140"]
a = sys.argv[1:]
if not a or a[0] in ("-h", "--help"): print(__doc__); sys.exit(0 if a else 2)
opt = lambda k, d=None: a[a.index(k) + 1] if k in a and a.index(k) + 1 < len(a) else d
P = os.path.abspath(a[0]) if os.path.isfile(os.path.join(a[0], "project.json")) else os.path.join(HOME, "projects", a[0])
if not os.path.isfile(f"{P}/project.json"): sys.exit("not a Studio project folder or id: " + a[0])
def rd(f, d=None):
    try: return json.load(open(f, encoding="utf-8"))
    except (OSError, ValueError): return d
pj = rd(f"{P}/project.json", {}); pv = rd(f"{P}/preview.json", {}) or {}; cfg = rd(f"{HOME}/config.json", {}) or {}
base = os.path.expanduser(cfg.get("media_dir") or ""); OUTD = os.path.join(base, pj["id"]) if base else f"{P}/media"; man = rd(f"{OUTD}/manifest.json", {}) or {}
safe = re.sub(r'[\\/:*?"<>|]+', "-", pj.get("title") or pj["id"]).strip()
OUT = os.path.abspath(opt("--out") or f"{P}/exports/{safe} 4K.mp4"); os.makedirs(os.path.dirname(OUT), exist_ok=True)
def size(f):
    s = subprocess.run(["ffprobe", "-v", "error", "-select_streams", "v:0", "-show_entries", "stream=width,height", "-of", "csv=p=0", f], capture_output=True, text=True).stdout.strip()
    return tuple(int(x) for x in s.split(",")[:2]) if s else (0, 0)
def ff(*x):
    r = subprocess.run(["ffmpeg", "-nostdin", "-v", "error", "-y", *x], capture_output=True, text=True)
    return r.returncode, (r.stderr.strip().splitlines() or [""])[-1][-200:]
def fin():
    r = subprocess.run([sys.executable, f"{HERE}/studio_finish.py", P, "--video", OUT, "--final"]); print("FINAL", OUT); sys.exit(r.returncode)
T0 = time.time()
if opt("--upscale"):
    src = os.path.abspath(opt("--upscale")); w, h = size(src); W, H = (2160, 3840) if h > w else (3840, 2160)
    for enc in (["-c:v", "hevc_videotoolbox", "-b:v", "60M", "-tag:v", "hvc1"], ["-c:v", "libx264", "-crf", "16", "-preset", "medium"]):
        rc, why = ff("-i", src, "-map", "0:v:0", "-map", "0:a:0?", "-vf", f"scale={W}:{H}:flags=lanczos,format=yuv420p", *enc, "-c:a", "copy", "-movflags", "+faststart", OUT)
        if rc == 0: break
    if rc: sys.exit("FAILED: " + why)
    print(f"upscaled {w}x{h} to {W}x{H} in {time.time() - T0:.0f} s"); fin()
B = os.path.abspath(os.path.expanduser(opt("--build") or pv.get("build") or ""))
if not os.path.isfile(f"{B}/hyperframes.json"): sys.exit(f"no HyperFrames project at {B or 'preview.json build'}: pass --build, or --upscale <final> for a style with its own renderer")
html = open(f"{B}/index.html", encoding="utf-8").read()
dims = re.search(r'data-width="(\d+)"[^>]*data-height="(\d+)"', html) or re.search(r'data-height="(\d+)"[^>]*data-width="(\d+)"', html)
cw0, ch0 = (int(dims.group(1)), int(dims.group(2))) if dims else (1080, 1920)
if dims and "data-height" in dims.group(0)[:12]: cw0, ch0 = ch0, cw0
wide = cw0 > ch0; RES = "landscape-4k" if wide else "portrait-4k"; D = B.rstrip("/") + "_4k"
def link(s, d):
    try: os.link(s, d)
    except OSError: shutil.copy2(s, d)
shutil.rmtree(D, ignore_errors=True)
shutil.copytree(B, D, symlinks=True, copy_function=link, ignore=shutil.ignore_patterns("review", "snapshots", "renders", "__pycache__", "*.tmp", "_final*", "_preview*"))
CAM = os.path.abspath(opt("--camera")) if opt("--camera") else None
cm = CAM or man.get("cut_master")
if not cm or not os.path.exists(cm): sys.exit("no cut_master.mp4 in the footage manifest: run studio_media.py first (a style with its own footage: --camera <that footage at 4K>)")
SW, SH = size(cm); crops = man.get("crops") or {}; made = {}
def layer(key):
    """A camera layer at 4K from cut_master, cropped as the 1080 layer was (and moved down the same way)."""
    if key in made: return made[key]
    moved = int(man.get("moved") or 0) if key == "cam_full" else 0; c = crops.get(key + "_orig") if moved else crops.get(key); W2, H2 = (3840, 2160) if key == "cam_full" and wide else ((1920, 2160) if wide else (2160, 1920)) if key == "cam_split" else (2160, 3840)   # AURAi: a 16:9 edit's split panel is 960x1080
    c = [0.0, 0.0, 1.0, 1.0] if wide and key == "cam_full" else c or [0.0, 0.0, 1.0, 1.0]   # a 16:9 style shows the whole recording, not the reel's 9:16 crop
    x, y, w, h = [int(round(v * d)) // 2 * 2 for v, d in zip(c, (SW, SH, SW, SH))]; whole = (w, h) == (SW, SH)
    if whole and (SW, SH) == (W2, H2) and not moved: made[key] = cm; print(f"{key}: the 4K cut as it is"); return cm
    if w < W2: print(f"NOTE {key}: the recording gives {w}x{h}, so 4K is an upscale here and stays soft. Say so.")
    out = f"{D}/{key}_4k.mp4"; vf = ("" if whole else f"crop={w}:{h}:{x}:{y},") + f"scale={W2}:{H2}:flags=lanczos,format=yuv420p"
    if moved:
        from move_down import vf as mvf
        fc = f"[0:v]{vf}[c];" + mvf(moved * 2, W2, H2).replace("[0:v]split", "[c]split")
        args = ["-filter_complex", fc, "-map", "[v]"]
    else: args = ["-map", "0:v:0", "-vf", vf]
    print(f"{key}: making a {W2}x{H2} copy from the {SW}x{SH} cut...", flush=True)
    for enc in (["-c:v", "hevc_videotoolbox", "-b:v", "60M", "-tag:v", "hvc1"], ["-c:v", "libx264", "-crf", "16", "-preset", "medium"]):
        rc, why = ff("-i", cm, *args, "-map", "0:a:0?", "-c:a", "copy", *enc, "-movflags", "+faststart", out)     # the sound stays: a style can read it (data-has-audio), and the final's sound replaces it
        if rc == 0: break
    if rc: sys.exit("FAILED: " + why)
    made[key] = out; return out
pages = [f"{dp}/{f}" for dp, dn, fs in os.walk(D) for f in fs if f.endswith(".html")]; n = 0
real = {os.path.realpath(p): k for k, p in (("cam_full", man.get("cam_full")), ("cam_full", man.get("cam_full_orig")), ("cam_full", cm), ("cam_split", man.get("cam_split"))) if p}
for pg in pages:
    for src in sorted(set(re.findall(r'<video\b[^>]*\bsrc="([^"]+)"', open(pg, encoding="utf-8").read()))):
        p = os.path.normpath(os.path.join(os.path.dirname(pg), src)); key = real.get(os.path.realpath(p))
        if CAM:
            if os.path.lexists(p) and os.path.realpath(p) != CAM: os.remove(p); os.symlink(CAM, p); n += 1
            continue
        nm = os.path.basename(src).lower()
        if not key and not nm.endswith(".webm") and nm.startswith("cam") and os.path.exists(p):     # a style's own camera file (cam_top.mp4...): tell the layer by its shape
            w0, h0 = size(p); r0 = w0 / h0 if h0 else 0
            key = "cam_split" if abs(r0 - (8 / 9 if wide else 9 / 8)) < 0.03 else "cam_full" if abs(r0 - (16 / 9 if wide else 9 / 16)) < 0.03 else None
            if key: print(f"{os.path.basename(src)}: framed like the footage's {key}")
        if not key or not os.path.lexists(p): continue
        f = layer(key)
        if os.path.realpath(p) != os.path.realpath(f): os.remove(p); os.symlink(f, p); n += 1
print(f"{n} camera video(s) in the composition now at 4K")
fps = open(f"{D}/fps.txt").read().strip() if os.path.exists(f"{D}/fps.txt") else (rd(f"{P}/media.json", {}) or {}).get("fps") or "30000/1001"
tv = f"{D}/_final_4k.mp4"; t1 = time.time()
r = subprocess.run([*HF, "render", "--resolution", RES, "-q", opt("--quality", "looks"), "-f", str(fps), "-o", tv, "--quiet", D], capture_output=True, text=True)
if r.returncode or not os.path.exists(tv):
    ls = [l.strip() for l in re.sub(r"\x1b\[[0-9;?]*[A-Za-z]", "", (r.stderr or "") + (r.stdout or "")).splitlines() if l.strip()]
    sys.exit("FAILED: the 4K render stopped: " + ((([l for l in ls if re.search(r"error|fail|timed? ?out", l, re.I)] or ls or ["no reason given"])[-1])[-240:]))
print(f"rendered {RES} in {time.time() - t1:.0f} s, {size(tv)[0]}x{size(tv)[1]}")
au = opt("--audio") or (f"{B}/work/mix.wav" if os.path.exists(f"{B}/work/mix.wav") else None) or (os.path.join(P, pv["video"]) if pv.get("video") else None)
if not au or not os.path.exists(au): sys.exit("no sound to put on it: pass --audio <the 1080 final or a mix>")
dur = re.search(r'id="root"[^>]*data-duration="([\d.]+)"', html); dur = dur.group(1) if dur else None
ca = ["-c:a", "aac", "-b:a", "320k"] if au.lower().endswith((".wav", ".aif", ".aiff")) else ["-c:a", "copy"]
rc, why = ff("-i", tv, "-i", au, "-map", "0:v:0", "-map", "1:a:0", "-c:v", "copy", *ca, *(["-t", dur] if dur else []), "-movflags", "+faststart", OUT)
if rc: sys.exit("FAILED: " + why)
try: os.remove(tv)
except OSError: pass
fin()
