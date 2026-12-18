#!/usr/bin/env python3
"""cut_video.py <project_dir> <out.mp4> [--proxy] [--crop 9:16] [--faces] [--height 1920] [--exact]

Renders the locked rough cut (work/edl.json from `studio_cut.py --final`) as one video, in PLAY order (a moved section from
work/moves.json plays where it was moved to, so the video matches cut_words.json and the captions), frame-exact and in lip
sync: the picture is cut on whole frames of the project's frame grid (a phone's changing frame rate is evened out first, as
studio_media.py does) and the sound on the matching samples, with 8 ms fades at every join (no clicks). HDR (iPhone HLG, PQ)
becomes SDR Rec.709 with studio_media.py's filter.
  --proxy       cut the 720p playback copy (fast, for previews) instead of the original recording
  --crop 9:16   vertical: the 9:16 window cam_full.mp4 shows (studio_media's manifest crop, else faces.crop_box round the main face)
  --faces       hide the people chosen on the Faces stage (scripts/faces.py), on the full frame before any crop
  --height N    scale to N pixels tall (default: the source's own height; with --crop 1920, or 1280 with --proxy)
  --exact       always cut from the recording, even when studio_media.py's cut is there
When studio_media.py has already made this cut (its manifest.json is for the same edl.json), it is reused: cam_full.mp4 with
cut_master.mp4's sound for --crop 9:16, cut_master.mp4 otherwise, so a plain clean cut is ready in seconds (with --faces and
--crop 9:16, faces are hidden on cam_full.mp4 itself when faces.py knows the camera layers).
Uses: the clean cut for CapCut, a quick check of the cut, and the camera layer for styles that start from a cut video."""
import hashlib, json, os, shutil, subprocess, sys, tempfile, re
def _proj(x):            # a project folder, or its id under $STUDIO_HOME/projects (as studio_state.py takes)
    p = os.path.abspath(x)
    if not os.path.isfile(os.path.join(p, "project.json")) and re.fullmatch(r"[\w-]+", x):
        q = os.path.join(os.path.expanduser(os.environ.get("STUDIO_HOME", "~/edit-studio")), "projects", x)
        if os.path.isfile(os.path.join(q, "project.json")): return q
    return p
from fractions import Fraction

# Off a Mac (Windows, Linux) there is no VideoToolbox: every ffmpeg call this script makes swaps the Mac's hardware
# encoder for the software one (libx264, same bitrate) and drops the Mac-only flags. On a Mac nothing changes.
import subprocess as _sp
if sys.platform != "darwin" and not getattr(_sp.Popen, "_soft_enc", False):
    def _soft_enc(a):
        out, i = [], 0
        while i < len(a):
            x = str(a[i]); n = str(a[i + 1]) if i + 1 < len(a) else ""
            if x == "-hwaccel" and n == "videotoolbox": i += 2; continue
            if x == "-tag:v" and n == "hvc1": i += 2; continue
            if x in ("-c:v", "-vcodec") and n.endswith("_videotoolbox"): out += [x, "libx264", "-preset", "fast"]; i += 2; continue
            out.append(a[i]); i += 1
        return out
    class _Popen(_sp.Popen):
        _soft_enc = True
        def __init__(self, args, *a, **k):
            if isinstance(args, (list, tuple)) and args and os.path.basename(str(args[0])).lower().startswith("ffmpeg"):
                args = _soft_enc(list(args))
            super().__init__(args, *a, **k)
    _sp.Popen = _Popen
HERE = os.path.dirname(os.path.abspath(__file__)); HOME = os.path.expanduser(os.environ.get("STUDIO_HOME", "~/edit-studio"))
P = _proj(sys.argv[1]); OUT = os.path.abspath(sys.argv[2]); A = sys.argv[3:]
opt = lambda k, d=None: A[A.index(k) + 1] if k in A else d
rd = lambda f, d=None: json.load(open(f)) if os.path.exists(f) else d
proj, media = rd(f"{P}/project.json"), rd(f"{P}/media.json")
if not proj or not media or not (os.path.isfile(f"{P}/work/edl.json") or os.path.isfile(f"{P}/work/edl_seconds.json")):
    sys.exit(f"Couldn't cut the video: {P} has no Studio cut yet (project.json, media.json and work/edl.json from studio_cut.py --final).")
num, den = map(int, media["fps"].split("/")); FPS = Fraction(num, den)
E = rd(f"{P}/work/edl.json")
if E: keeps = [[int(a), int(b)] for a, b in E["keeps"]]                     # source frames, in play order
else: keeps = [[round(s * FPS), round(e * FPS)] for s, e in json.load(open(f"{P}/work/edl_seconds.json"))["keeps"]]
keeps = [k for k in keeps if k[1] > k[0]]
PROXY, V, FACES = "--proxy" in A, opt("--crop") == "9:16", "--faces" in A
OH = int(opt("--height") or ((1280 if PROXY else 1920) if V else 0)) or None   # output height (None = the source's own)
src = f"{P}/proxy.mp4" if PROXY else proj["source"]
C = rd(f"{P}/choices.json", {}) or {}
if FACES and not any(v and v != "none" for v in (C.get("faces") or {}).values()): FACES = False   # nobody to hide
ff = lambda *a: subprocess.run(["ffmpeg", "-v", "error", "-y", *a], check=True)
def probe(p):
    j = json.loads(subprocess.run(["ffprobe", "-v", "error", "-print_format", "json", "-show_streams", p], capture_output=True, text=True).stdout or "{}")
    v = next((s for s in j.get("streams", []) if s["codec_type"] == "video"), {}); a = next((s for s in j.get("streams", []) if s["codec_type"] == "audio"), {})
    w, h = int(v.get("width", 0)), int(v.get("height", 0)); rot = 0
    for sd in v.get("side_data_list", []) or []:
        if "rotation" in sd: rot = int(float(sd["rotation"]))
    if rot % 180: w, h = h, w                                                 # ffmpeg turns rotated footage upright when it decodes
    return {"w": w, "h": h, "rate": Fraction(v.get("r_frame_rate", "0/1")) if v.get("r_frame_rate", "0/0") != "0/0" else FPS,
            "sr": int(a.get("sample_rate", 0) or 0), "frames": int(v.get("nb_frames", 0) or 0), "hdr": v.get("color_transfer") in ("arib-std-b67", "smpte2084")}
TAG709 = ["-color_primaries", "bt709", "-color_trc", "bt709", "-colorspace", "bt709"]
def sdr_vf(v):
    """studio_media.py's HDR -> SDR Rec.709 filter for this video ("" when it can't say)."""
    r = subprocess.run([sys.executable, os.path.join(HERE, "studio_media.py"), "--sdr-vf", v], capture_output=True, text=True)
    out = r.stdout.strip().splitlines()
    return out[-1].strip() if r.returncode == 0 and out and "=" in out[-1] else ""

# framing: the 9:16 window cam_full.mp4 shows: studio_media's own crop once it has made it, else the same maths round the face
sys.path.insert(0, HERE)
try: from faces import crop_box, face_centre
except Exception:                                                             # an older faces.py without it: the same maths
    def face_centre(F):
        B = ((F or {}).get("people") or [{}])[0].get("boxes") or []
        if not B: return None
        med = lambda v: sorted(v)[len(v) // 2]
        return med([b[1] + b[3] / 2 for b in B]), med([b[2] + b[4] / 2 for b in B])
    def crop_box(W, H, aspect, fx=0.5, fy=0.38, head=0.42):
        if W / H > aspect + 1e-3: ch = H // 2 * 2; cw = min(W, int(round(H * aspect))) // 2 * 2
        else: cw = W // 2 * 2; ch = min(H, int(round(W / aspect))) // 2 * 2
        x = int(min(max(0, fx * W - cw / 2), W - cw)) // 2 * 2; y = int(min(max(0, fy * H - ch * head), H - ch)) // 2 * 2
        return x, y, cw, ch
FC = face_centre(rd(f"{P}/faces.json", {}) or {}) or (0.5, 0.38)
cfg = rd(f"{HOME}/config.json", {}) or {}; base = os.path.expanduser(cfg.get("media_dir") or "")
mdir = os.path.join(base, proj["id"]) if base else f"{P}/media"; man = rd(f"{mdir}/manifest.json", {}) or {}
CROP = (lambda c: c.get("cam_full_orig") or c.get("cam_full"))(man.get("crops") or {})   # moved down (move_down.py): this crops the recording, which isn't moved
def frame_vf(w, h):
    """crop + scale filters that turn a w x h picture into the output frame (empty list = leave it as it is)."""
    vf = []
    if V:
        if isinstance(CROP, list) and len(CROP) == 4 and CROP[2] > 0 and CROP[3] > 0: x, y, cw, ch = (int(round(v * d)) // 2 * 2 for v, d in zip(CROP, (w, h, w, h)))
        else: x, y, cw, ch = crop_box(w, h, 9 / 16, *FC)
        if (cw, ch) != (w, h): vf.append(f"crop={cw}:{ch}:{x}:{y}")
        H = OH or h; vf.append(f"scale={int(H) * 9 // 16 // 2 * 2}:{H}:flags=lanczos")
    elif OH and OH != h: vf.append(f"scale=-2:{OH}:flags=lanczos")
    return vf
def encode(inp, vf, out, aud=None):
    """The picture of `inp` through `vf` (copied when vf is empty), with the sound of `aud` (default: inp's own)."""
    base = ["-i", inp] + (["-i", aud] if aud else []) + ["-map", "0:v:0", "-map", "1:a:0" if aud else "0:a:0?"] + (["-vf", ",".join(vf + ["format=yuv420p"])] if vf else [])
    tail = ["-c:a", "aac", "-b:a", "256k"] if aud and aud.endswith(".wav") else ["-c:a", "copy"]
    if not vf: return ff(*base, "-c:v", "copy", *tail, "-movflags", "+faststart", out)
    try: ff(*base, "-c:v", "h264_videotoolbox", "-b:v", "6M" if PROXY else "24M", "-tag:v", "avc1", *tail, "-movflags", "+faststart", out)
    except subprocess.CalledProcessError: ff(*base, "-c:v", "libx264", "-crf", "18", "-preset", "medium", *tail, "-movflags", "+faststart", out)
def hide_faces(video, sound, w, h):
    """faces.py on the full frame (its boxes are fractions of the whole recording), on the picture only, so nothing trims it;
    then the crop/scale, and the cut's own sound put back."""
    subprocess.run([sys.executable, os.path.join(HERE, "faces.py"), "apply", P, video, f"{T}/faces.mp4", "--timeline", "cut"], check=True)
    encode(f"{T}/faces.mp4", frame_vf(w, h), OUT, sound)

os.makedirs(os.path.dirname(OUT), exist_ok=True); T = tempfile.mkdtemp(prefix=".cutvideo-", dir=os.path.dirname(OUT))   # scratch files on the output's disk
try:
    # 1. studio_media.py already cut this edit: reuse it --------------------------------------------------------------------
    fp = hashlib.sha1(json.dumps(E["keeps"]).encode()).hexdigest()[:12] if E else None
    have = lambda k: bool(man.get(k)) and os.path.exists(man[k]) and probe(man[k])["frames"] == sum(b - a for a, b in keeps)   # every frame of the cut is there
    if not PROXY and "--exact" not in A and fp and man.get("cut") == fp and have("cut_master"):
        cm = man["cut_master"]; mp = probe(cm)
        if FACES and V and have("cam_full") and OH == 1920 and "--layer" in open(os.path.join(HERE, "faces.py")).read():   # faces.py knows cam_full's crop
            subprocess.run([sys.executable, os.path.join(HERE, "faces.py"), "apply", P, man["cam_full"], f"{T}/faces.mp4", "--timeline", "cut"], check=True)
            ff("-i", f"{T}/faces.mp4", "-i", cm, "-map", "0:v:0", "-map", "1:a:0", "-c", "copy", "-movflags", "+faststart", OUT)
        elif FACES: ff("-i", cm, "-map", "0:v:0", "-c", "copy", f"{T}/picture.mp4"); hide_faces(f"{T}/picture.mp4", cm, mp["w"], mp["h"])
        elif V and have("cam_full") and OH == 1920:                            # the framed camera layer + the cut's sound: no re-encode
            ff("-i", man["cam_full"], "-i", cm, "-map", "0:v:0", "-map", "1:a:0", "-c", "copy", "-movflags", "+faststart", OUT)
        elif frame_vf(mp["w"], mp["h"]): encode(cm, frame_vf(mp["w"], mp["h"]), OUT)
        else: ff("-i", cm, "-map", "0:v:0", "-map", "0:a:0", "-c", "copy", "-tag:v", "hvc1", "-movflags", "+faststart", OUT)
        print(f"{len(keeps)} keeps, {sum(b - a for a, b in keeps) / float(FPS):.1f}s (from {os.path.basename(mdir)}'s cut_master) -> {OUT}"); sys.exit(0)

    # 2. cut it from the recording -------------------------------------------------------------------------------------------
    # the frame grid is ALWAYS the project's frame rate (edl.json's frame numbers), the proxy's too: fps= below picks each frame by
    # its time, so a proxy that kept a phone's changing frame rate (or reports an odd rate) still gives the edl's frames
    sp = probe(src); r = FPS; fk = keeps; R = f"{r.numerator}/{r.denominator}"
    vf = [] if FACES else frame_vf(sp["w"], sp["h"])                          # with faces: crop after hiding them
    sdr = sdr_vf(src) if sp["hdr"] else ""                                    # HDR -> SDR Rec.709, as studio_media.py does
    # picture: whole frames picked by number, in play order. select() keeps source order, so a moved take starts a new chunk
    runs, cur = [], []
    for kp in fk:
        if cur and (kp[0] < cur[-1][1] or len(cur) == 40): runs.append(cur); cur = []
        cur.append(kp)
    if cur: runs.append(cur)
    with open(f"{T}/list.txt", "w") as L:
        for i, run in enumerate(runs):
            # decode only this stretch, from a few frames before it. fps=<project rate> first, in front of the frame-number select,
            # lays the frames on the project's grid by their TIME (start_time=0 = the seek point), so frame n is frame f0 + n of the
            # recording even when its frame rate wanders (VFR); on a steady recording it changes nothing. studio_media.py does the same
            f0 = max(0, run[0][0] - 3); sel = "+".join(f"between(n,{s - f0},{e - 1 - f0})" for s, e in run); p = f"v{i}.mp4"
            chain = ",".join([f"fps={R}:start_time=0", f"select='{sel}'", f"setpts=N/({R})/TB"] + ([sdr] if sdr else []) + vf + ["format=yuv420p"])
            args = ["-ss", f"{f0 / float(r):.6f}", "-t", f"{(run[-1][1] - f0 + 2) / float(r):.6f}", "-i", src, "-an", "-vf", chain, "-r", R] + (TAG709 if sdr else [])
            try: ff(*args, "-c:v", "h264_videotoolbox", "-b:v", "6M" if PROXY else ("24M" if vf or not FACES else "60M"), "-tag:v", "avc1", f"{T}/{p}")
            except subprocess.CalledProcessError: ff(*args, "-c:v", "libx264", "-crf", "18" if vf or not FACES else "12", "-preset", "medium", f"{T}/{p}")
            L.write(f"file '{p}'\n")                                         # a bare name, found next to the list: a quote in the folder's name can't break it
    # sound: the matching samples of each keep (sample-exact atrim), 8 ms fades, joined in the same order
    sr = sp["sr"] or 48000; X = int(0.008 * sr); parts = []
    for i, (a, b) in enumerate(fk):
        s0 = int(round(a / r * sr)); s1 = int(round(b / r * sr)); x = min(X, (s1 - s0) // 2)   # the same clock as the picture's frames
        parts.append(f"[s{i}]atrim=start_sample={s0}:end_sample={s1},asetpts=PTS-STARTPTS,afade=t=in:ss=0:ns={x},afade=t=out:ss={s1 - s0 - x}:ns={x}[p{i}]")
    graph = f"[0:a:0]asplit={len(fk)}" + "".join(f"[s{i}]" for i in range(len(fk))) + ";" + ";".join(parts) + ";" + "".join(f"[p{i}]" for i in range(len(fk))) + f"concat=n={len(fk)}:v=0:a=1[a]"
    if len(fk) == 1: graph = parts[0].replace("[s0]", "[0:a:0]", 1).replace("[p0]", "[a]")
    ff("-i", src, "-vn", "-filter_complex", graph, "-map", "[a]", "-c:a", "pcm_s24le", f"{T}/a.wav")      # (ffmpeg 9 removed -filter_complex_script)
    if FACES:
        ff("-f", "concat", "-safe", "0", "-i", f"{T}/list.txt", "-c", "copy", f"{T}/picture.mp4"); hide_faces(f"{T}/picture.mp4", f"{T}/a.wav", sp["w"], sp["h"])
    else: ff("-f", "concat", "-safe", "0", "-i", f"{T}/list.txt", "-i", f"{T}/a.wav", "-map", "0:v", "-map", "1:a", "-c:v", "copy", "-c:a", "aac", "-b:a", "256k", "-movflags", "+faststart", OUT)
    print(f"{len(keeps)} keeps, {sum(b - a for a, b in keeps) / float(FPS):.1f}s -> {OUT}")
finally:
    shutil.rmtree(T, ignore_errors=True)
