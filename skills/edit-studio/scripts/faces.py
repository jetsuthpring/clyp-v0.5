#!/usr/bin/env python3
"""Face privacy for the Studio. Runs on this computer (Apple Vision + ffmpeg), no Claude, no upload.

  faces.py track <project_dir>                       find + track every face in proxy.mp4  -> faces.json, faces/p<N>.jpg
  faces.py apply <project_dir> <in> <out> [--timeline source|cut] [--crop x,y,w,h | --layer full|split]
        hides the people chosen in choices.json  {"faces": {"p1": "blur" | "pixelate" | "emoji:😎" | "none"}}
        --timeline source (default): <in> is on the raw recording's clock (the source or anything cut from 0 the same way)
        --timeline cut:  <in> is the rough cut (work/edl_seconds.json maps its clock back to the recording)
        --crop x,y,w,h:  <in> shows only that part of the recording's picture (fractions of the upright frame)
        --layer full|split: <in> is studio_media.py's cam_full / cam_split framing (its crop is read from the manifest)
        The camera layers from studio_media.py (cut_master, cam_full, cam_split) are recognised by their path: their crop and
        the cut clock are then used automatically. When faces are hidden, a file stored on its side (phone / camera rotation
        -90 or 90) comes out upright; levels, colour range and colour tags stay the source's; every frame is kept (the sound is
        cut to the picture). With nobody chosen the picture is copied as it is (still stored sideways, with its rotation tag).
  faces.py still <project_dir> <cut_seconds> <out_prefix>
        a 1080x1920 frame of the full-screen camera layer at that moment of the cut -> <out_prefix>_still.jpg, plus the creator
        cut out of it -> <out_prefix>_fg.png (Apple Vision). For previews of a graphic BEHIND the creator: still, graphic, fg on top.
  faces.py cutout <in.jpg|png> <out.png>             the person cut out of any still, on a transparent background
  faces.py build                                     compile the Swift helpers now (faces_track, person_mask)
The helpers are compiled from the .swift files next to this script into $STUDIO_HOME/bin, once per version of the source
(needs Apple's command line tools: xcode-select --install). Errors go to <project>/logs/prep.log and, for track, faces.json;
a failure exits 1 with  FAILED: <what happened>  and  FIX: <what to do>  on stderr (like studio_prep.py).
apply needs Pillow: a python3 without it re-runs this with the Studio's own Python ($STUDIO_HOME/.venv, studio_check.py --fix)."""
import json, os, re, subprocess, sys, bisect, hashlib, shutil, time, traceback
def _proj(x):            # a project folder, or its id under $STUDIO_HOME/projects (as studio_state.py takes)
    p = os.path.abspath(x)
    if not os.path.isfile(os.path.join(p, "project.json")) and re.fullmatch(r"[\w-]+", x):
        q = os.path.join(os.path.expanduser(os.environ.get("STUDIO_HOME", "~/edit-studio")), "projects", x)
        if os.path.isfile(os.path.join(q, "project.json")): return q
    return p
HERE = os.path.dirname(os.path.abspath(__file__)); HOME = os.path.expanduser(os.environ.get("STUDIO_HOME", "~/edit-studio")); BIN = f"{HOME}/bin"
APPLY_FIX = "Check the path (for the camera layers, make the footage first: studio_media.py), then hide the faces again."
NO_TOOLS = "Run  xcode-select --install  in Terminal (Apple's free command line tools), then ask Claude to run face tracking again."

class Fail(Exception):
    """A failure the creator can read: what happened, and one thing they can do about it."""
    def __init__(self, msg, fix=""): Exception.__init__(self, msg); self.msg, self.fix = msg, fix

def studio_python(*mods):
    """If this Python can't import mods, re-run this script once with the Studio's own Python (STUDIO_PY, else studio_check.need:
    $STUDIO_HOME/.venv, made by studio_check.py --fix). A Python that already has them just carries on; if neither has them this
    returns and the caller's import fails with its own plain message (a failed job, a faces.json error)."""
    try:
        for m in mods: __import__(m)
        return
    except ImportError: pass
    me = os.path.abspath(sys.argv[0]); py = os.environ.get("STUDIO_PY") or ""        # the app's choice of Python first
    if os.path.isabs(py) and os.path.exists(py) and os.environ.get("STUDIO_PY_RERUN") != me \
            and os.path.realpath(sys.prefix) != os.path.realpath(os.path.dirname(os.path.dirname(py))):
        os.environ["STUDIO_PY_RERUN"] = me; sys.stdout.flush(); sys.stderr.flush()
        try: os.execv(py, [py] + sys.argv)
        except OSError as e: os.environ.pop("STUDIO_PY_RERUN", None); sys.stderr.write("couldn't run STUDIO_PY %s: %s\n" % (py, e))   # try the venv next
    try:
        if HERE not in sys.path: sys.path.insert(0, HERE)
        import studio_check
        studio_check.need(*mods)                                     # re-runs this with the Studio's venv Python (once), or exits
    except SystemExit: pass                                          # no Python here has them: the caller says how to fix it
    except OSError as e:                                             # the venv's Python is there but won't run: the same plain failure
        os.environ.pop("STUDIO_PY_RERUN", None); sys.stderr.write("couldn't run the Studio's Python: %s\n" % e)
    except ImportError:                                              # studio_check.py missing: the same re-run, done here
        vpy = f"{HOME}/.venv/bin/python3"
        if os.path.exists(vpy) and os.environ.get("STUDIO_PY_RERUN") != me and os.path.realpath(sys.prefix) != os.path.realpath(f"{HOME}/.venv"):
            os.environ["STUDIO_PY_RERUN"] = me; sys.stdout.flush(); sys.stderr.flush()
            try: os.execv(vpy, [vpy] + sys.argv)
            except OSError as e: os.environ.pop("STUDIO_PY_RERUN", None); sys.stderr.write("couldn't run the Studio's Python %s: %s\n" % (vpy, e))

def project_json(P):
    """<project>/project.json, or a Fail when <P> isn't a Studio project."""
    try:
        pj = json.load(open(f"{P}/project.json"))
        if isinstance(pj, dict): return pj
    except (OSError, ValueError): pass
    raise Fail("There's no Studio project at " + str(P) + " (project.json is missing or unreadable).", "Check the project folder ($STUDIO_HOME/projects/<id>), then try again.")

def playback(P):
    """The video face tracking and stills read: the playback copy (proxy.mp4), else the recording itself."""
    if os.path.exists(f"{P}/proxy.mp4"): return f"{P}/proxy.mp4"
    src = project_json(P).get("source")
    if not src or not os.path.isfile(src):
        raise Fail("This project has no playback copy (proxy.mp4) and the recording isn't there: %s" % (src or "no source in project.json"),
                   "Plug in the drive the recording is on (or make the playback copy: studio_prep.py), then try again.")
    return src

def video_stream(f, entries, fix):
    """ffprobe's first picture stream of <f> (with "format" when asked for), or a Fail the creator can read when <f> is missing,
    unreadable, or not a video (ffprobe then gives no "streams")."""
    if not os.path.isfile(f): raise Fail("The video isn't there: " + f, fix)
    r = subprocess.run(["ffprobe", "-v", "error", "-select_streams", "v:0", "-show_entries", entries, "-of", "json", f], capture_output=True, text=True)
    try:
        j = json.loads(r.stdout or "{}"); st = (j.get("streams") or [])[0]
        if int(st["width"]) > 0 and int(st["height"]) > 0: return st, j.get("format") or {}
    except (ValueError, KeyError, IndexError, TypeError, AttributeError): pass
    why = ((r.stderr or "").strip().splitlines() or ["no picture in it"])[-1]
    why = (why[len(f) + 2:] if why.startswith(f + ": ") else why)[-160:]       # ffprobe says "<path>: <reason>": the reason
    raise Fail("Couldn't read the picture in %s (ffmpeg can't open it as a video: %s)." % (os.path.basename(f), why), fix)

def log(P, text):
    """Append to <project>/logs/prep.log (the file the app's face error points to). A path that isn't a folder gets no log."""
    if not P or not os.path.isdir(P): return
    try:
        os.makedirs(f"{P}/logs", exist_ok=True)
        with open(f"{P}/logs/prep.log", "a") as f: f.write(time.strftime("%H:%M:%S") + " faces: " + text.rstrip() + "\n")
    except OSError: pass

def build(name, P=None):
    """Compile <name>.swift into $STUDIO_HOME/bin/<name>-<hash of the source>: a changed source always gets a fresh build."""
    s = f"{HERE}/{name}.swift"; h = hashlib.sha1(open(s, "rb").read()).hexdigest()[:10]; b = f"{BIN}/{name}-{h}"
    if os.path.exists(b): return b
    if sys.platform == "win32":                              # no Apple Vision on Windows: track() uses faces_onnx.py instead
        raise Fail("This step uses Apple Vision (%s), which only Macs have." % name, "On Windows Clyp skips it: carry on without it.")
    rt = os.environ.get("CLYP_RUNTIME")                      # Clyp's bundled runtime ships them built (tools/build-buyer.sh), so no
    if rt and os.access(f"{rt}/face-tools/{name}-{h}", os.X_OK): return f"{rt}/face-tools/{name}-{h}"   # Apple tools are needed
    if not shutil.which("swiftc"): raise Fail("This Mac can't build the face tools yet (Apple's command line tools aren't installed).", NO_TOOLS)
    os.makedirs(BIN, exist_ok=True); tmp = f"{b}.{os.getpid()}.tmp"
    r = subprocess.run(["swiftc", "-O", "-swift-version", "5", s, "-o", tmp], capture_output=True, text=True)
    if r.returncode != 0 or not os.path.exists(tmp):
        log(P, f"swiftc {name}.swift failed:\n{r.stderr or r.stdout}"); sys.stderr.write(r.stderr or r.stdout)
        if os.path.exists(tmp): os.remove(tmp)
        last = [m.group(1) for m in (re.search(r"\berror: (.+)", l) for l in (r.stderr or r.stdout or "").splitlines()) if m] or ["swiftc failed"]   # the compiler's own diagnostic, not a quoted source line
        raise Fail(f"The face tools didn't build on this Mac ({last[0][:160]}).", "Update Apple's command line tools (xcode-select --install, or Software Update), then ask Claude to try again.")
    os.replace(tmp, b)
    for old in os.listdir(BIN):                              # older builds of this tool (same name, other hash)
        if old.startswith(name + "-") and len(old) == len(name) + 11 and old != os.path.basename(b):
            try: os.remove(f"{BIN}/{old}")
            except OSError: pass
    return b
def tracker(P=None):
    """The face tracker as a command: Apple Vision's faces_track on a Mac; on Windows faces_onnx.py (onnxruntime), same output."""
    if sys.platform == "win32": return [sys.executable, f"{HERE}/faces_onnx.py"]
    return [build("faces_track", P)]

def track(P):
    v = playback(P)
    r = subprocess.run(tracker(P) + [v, P, "5"], capture_output=True, text=True)
    if r.stdout: print(r.stdout.strip())
    if r.returncode != 0 or not os.path.exists(f"{P}/faces_raw.json"):
        log(P, f"faces_track exit {r.returncode}:\n{r.stderr}"); sys.stderr.write(r.stderr)
        why = (r.stderr.strip().splitlines() or ["it stopped without saying why"])[-1][-160:]
        raise Fail(f"Face tracking stopped: {why}", "Ask Claude to run face tracking again. If it fails twice, the video may be in a format this Mac can't read.")
    raw = json.load(open(f"{P}/faces_raw.json")); os.remove(f"{P}/faces_raw.json")
    raw["people"] = [p for p in raw["people"] if p["share"] >= 0.01 or p["detections"] >= 10]      # ignore faces seen for a moment
    for k, p in enumerate(raw["people"]): p["label"] = "Person %d" % (k + 1)
    try: old = json.load(open(f"{P}/faces.json"))
    except (OSError, ValueError): old = None
    if isinstance(old, dict) and old.get("auto"):                    # tracked again (by hand): Faces was done by itself (studio_prep)
        if len(raw["people"]) <= 1: raw.update(auto=True, message="Only you on camera" if raw["people"] else "Nobody on camera")
        else: print(f"{len(raw['people'])} people now: Faces needs the creator again: studio_state.py <project> set faces ready --force")
    tmp = f"{P}/faces.json.{os.getpid()}.tmp"; json.dump(raw, open(tmp, "w")); os.replace(tmp, f"{P}/faces.json")
    print(f"{len(raw['people'])} people:", ", ".join("%s %d%% of frames" % (p["id"], round(p["share"] * 100)) for p in raw["people"]))

# ---- framing: the crop of the recording's picture each camera layer shows (shared with studio_media.py)
def framed(P):
    """The person the creator chose to keep in frame on Faces (choices.json framing), or None = the main face."""
    try: f = json.load(open(f"{P}/choices.json")).get("framing")
    except (OSError, ValueError, AttributeError): return None
    return (f.get("person") if isinstance(f, dict) else None) or None
def face_centre(F, who=None):
    """Centre of the main face (fractions of the upright frame) from faces.json, or None. who = a person id: their face instead (a person no longer tracked = the main face)."""
    ppl = (F or {}).get("people") or [{}]
    B = next((p for p in ppl if who and p.get("id") == who), ppl[0]).get("boxes") or []
    if not B: return None
    med = lambda v: sorted(v)[len(v) // 2]
    return med([b[1] + b[3] / 2 for b in B]), med([b[2] + b[4] / 2 for b in B])
def crop_box(W, H, aspect, fx=0.5, fy=0.38, head=0.42):
    """The biggest crop of a W x H picture with this shape (width / height), centred across on the face (fx) and with the face
    at `head` of the crop's height (fy): (x, y, w, h) in pixels, all even. Never stretches: the shape is cut, not squeezed."""
    if W / H > aspect + 1e-3: ch = H // 2 * 2; cw = min(W, int(round(H * aspect))) // 2 * 2
    else: cw = W // 2 * 2; ch = min(H, int(round(W / aspect))) // 2 * 2
    x = int(min(max(0, fx * W - cw / 2), W - cw)) // 2 * 2; y = int(min(max(0, fy * H - ch * head), H - ch)) // 2 * 2
    return x, y, cw, ch
def manifest(P):
    """studio_media.py's manifest for this project (the footage folder can be on another drive), or {}."""
    pj = project_json(P); cfg = {}
    try: cfg = json.load(open(f"{HOME}/config.json"))
    except (OSError, ValueError): pass
    base = os.path.expanduser(cfg.get("media_dir") or ""); out = os.path.join(base, pj["id"]) if base else f"{P}/media"
    try: return json.load(open(f"{out}/manifest.json"))
    except (OSError, ValueError): return {}

def box_at(B, T, t):
    """Interpolated [x,y,w,h] at time t from samples B (sorted by T), or None if the face isn't there."""
    i = bisect.bisect_left(T, t)
    a = B[i - 1] if i > 0 else None; b = B[i] if i < len(B) else None
    if a and b and b[0] - a[0] < 0.7:
        f = (t - a[0]) / max(1e-6, b[0] - a[0]); return [a[k] + (b[k] - a[k]) * f for k in range(1, 5)]
    near = min([x for x in (a, b) if x], key=lambda x: abs(x[0] - t), default=None)
    return near[1:] if near and abs(near[0] - t) < 0.35 else None

def layer_of(P, src):
    """If <src> is one of studio_media.py's outputs: (crop as fractions or None, "cut"); else (None, None)."""
    man = manifest(P); real = os.path.realpath(src)
    for k in ("cam_full", "cam_split", "cut_master"):
        if man.get(k) and os.path.realpath(man[k]) == real: return ((man.get("crops") or {}).get(k), "cut")
    return None, None

def apply(P, src, dst, timeline=None, crop=None):
    from PIL import Image, ImageDraw, ImageFilter, ImageFont
    if not os.path.isfile(src): raise Fail("The video to hide faces in isn't there: " + src, APPLY_FIX)
    pr, fmt = video_stream(src, "stream=width,height,r_frame_rate,duration,color_space,color_range,color_primaries,color_transfer:stream_tags=rotate,duration:stream_side_data=rotation:format=duration",
                           "Check it plays, or make it again, then hide the faces again.")
    if not os.path.exists(f"{P}/faces.json"): raise Fail("There is no face tracking for this video yet (faces.json).", "Run  faces.py track <project>  first.")
    F = json.load(open(f"{P}/faces.json")); C = (json.load(open(f"{P}/choices.json")) if os.path.exists(f"{P}/choices.json") else {}).get("faces", {})
    todo = [(p, C[p["id"]]) for p in F.get("people", []) if C.get(p["id"], "none") != "none"]
    ac = subprocess.run(["ffprobe", "-v", "error", "-select_streams", "a:0", "-show_entries", "stream=codec_name", "-of", "csv=p=0", src], capture_output=True, text=True).stdout.strip()
    fits = {".mp4": ("aac", "mp3", "alac", "ac3", "eac3", "opus", "flac"), ".m4v": ("aac", "mp3", "alac", "ac3", "eac3"), ".mov": ("aac", "mp3", "alac", "ac3", "eac3", "pcm_")}
    ok_a = fits.get(os.path.splitext(dst)[1].lower())
    acodec = ["-c:a", "aac", "-b:a", "320k"] if ac and ok_a and not ac.startswith(ok_a) else ["-c:a", "copy"]   # e.g. a camera's PCM into .mp4
    if not todo:
        r = subprocess.run(["ffmpeg", "-v", "error", "-y", "-i", src, "-map", "0:v:0", "-map", "0:a?", "-c:v", "copy", *acodec, dst], capture_output=True, text=True)
        if r.returncode != 0:
            sys.stderr.write(r.stderr); raise Fail("Copying %s failed: %s" % (os.path.basename(src), ((r.stderr or "").strip().splitlines() or ["ffmpeg stopped"])[-1][-160:]),
                                                   "Ask Claude to try again (check there is free disk space).")
        print("no faces chosen: copied"); return
    auto_crop, auto_tl = layer_of(P, src)
    crop = crop or auto_crop; timeline = timeline or auto_tl or "source"
    cx, cy, cw, ch = crop or (0.0, 0.0, 1.0, 1.0)                 # the part of the recording's picture <src> shows
    if timeline == "cut" and not os.path.exists(f"{P}/work/edl_seconds.json"):
        raise Fail("This video is on the cut's clock but the cut isn't locked (work/edl_seconds.json is missing).", "Lock the cut first (studio_cut.py <project> --final).")
    keeps = json.load(open(f"{P}/work/edl_seconds.json"))["keeps"] if timeline == "cut" else None
    def to_source(t):
        if not keeps: return t
        acc = 0.0
        for s, e in keeps:
            if t < acc + (e - s): return s + (t - acc)
            acc += e - s
        return keeps[-1][1]
    try:
        fmt_dur = fmt.get("duration")
        Wd, Ht = int(pr["width"]), int(pr["height"]); n, d = pr["r_frame_rate"].split("/"); fps = int(n) / int(d)
    except (ValueError, KeyError, IndexError, TypeError, AttributeError, ZeroDivisionError):
        raise Fail("Couldn't read the picture in " + os.path.basename(src) + " (ffmpeg can't open it as a video).", "Check it plays, or make it again, then hide the faces again.")
    rot = [sd.get("rotation") for sd in pr.get("side_data_list") or [] if "rotation" in sd] or [(pr.get("tags") or {}).get("rotate") or 0]
    try: rot = int(float(rot[0]))
    except (TypeError, ValueError): rot = 0
    if abs(rot) % 180 == 90: Wd, Ht = Ht, Wd                      # a phone / camera file stored on its side: ffmpeg decodes it upright
    # colour: the same matrix and range both ways round the RGB step, and the source's own tags on the output, so the picture's
    # levels and colours come back as they were (an untagged source stays untagged: players treat both files alike). The decode
    # uses accurate_rnd+full_chroma_int: ffmpeg's default (and accurate_rnd alone) brighten the round trip by 0.5-2 levels.
    MX = {"bt709": "bt709", "smpte170m": "smpte170m", "bt470bg": "bt470", "bt2020nc": "bt2020", "bt2020c": "bt2020", "smpte240m": "smpte240m", "fcc": "fcc"}
    cs = pr.get("color_space") if pr.get("color_space") in MX else None
    mx = MX[cs] if cs else "smpte170m"                             # untagged: what ffmpeg (every other step here) assumes
    rng = "pc" if pr.get("color_range") in ("pc", "jpeg") else "tv"
    tags = (["-colorspace", cs] if cs else []) + (["-color_range", rng] if pr.get("color_range") in ("pc", "tv", "jpeg", "mpeg") else []) + \
           [x for k, o in (("color_primaries", "-color_primaries"), ("color_transfer", "-color_trc")) if pr.get(k) and pr[k] not in ("unknown", "reserved") for x in (o, pr[k])]
    PRIM = ("bt709", "bt470m", "bt470bg", "smpte170m", "smpte240m", "film", "bt2020", "smpte428", "smpte431", "smpte432", "jedec-p22", "ebu3213")
    TRC = ("bt709", "bt470m", "bt470bg", "smpte170m", "smpte240m", "linear", "log100", "log316", "iec61966-2-4", "bt1361e", "iec61966-2-1",
           "bt2020-10", "bt2020-12", "smpte2084", "smpte428", "arib-std-b67")
    # ffmpeg 8 tags the file from the frames, not from -color_* (those are kept for older ffmpeg): set them on the frames
    setp = "setparams=colorspace=%s:range=%s:color_primaries=%s:color_trc=%s" % (cs or "unknown", rng if pr.get("color_range") in ("pc", "tv", "jpeg", "mpeg") else "unknown",
                                                                                    pr.get("color_primaries") if pr.get("color_primaries") in PRIM else "unknown",
                                                                                    pr.get("color_transfer") if pr.get("color_transfer") in TRC else "unknown")
    def num(x):
        try: return float(x)
        except (TypeError, ValueError): return 0.0
    vdur = num(pr.get("duration")) or num(fmt_dur)                 # the sound is cut to the picture's length, never the other way
    emoji_cache = {}
    def emoji(ch, size):
        if ch not in emoji_cache:
            img = None
            for fp in ("/System/Library/Fonts/Apple Color Emoji.ttc",):
                try:
                    fnt = ImageFont.truetype(fp, 160); img = Image.new("RGBA", (200, 200)); ImageDraw.Draw(img).text((100, 100), ch, font=fnt, embedded_color=True, anchor="mm"); img = img.crop(img.getbbox())
                except Exception: img = None
            if img is None:                                        # no emoji font: a solid disc instead
                img = Image.new("RGBA", (160, 160)); ImageDraw.Draw(img).ellipse((0, 0, 159, 159), fill=(255, 200, 40, 255))
            emoji_cache[ch] = img
        return emoji_cache[ch].resize((size, size), Image.LANCZOS)
    def soft_blur(frame, reg, x0, y0, strength):
        rw, rh = reg.size; bl = reg.filter(ImageFilter.GaussianBlur(max(12, rw / strength))); mask = Image.new("L", (rw, rh), 0)
        ImageDraw.Draw(mask).ellipse((0, 0, rw - 1, rh - 1), fill=255); mask = mask.filter(ImageFilter.GaussianBlur(max(3, rw / 30)))
        frame.paste(bl, (x0, y0), mask)
    tracks = [(sorted(p["boxes"]), mode) for p, mode in todo]; tracks = [(B, [b[0] for b in B], mode) for B, mode in tracks]
    dec = subprocess.Popen(["ffmpeg", "-v", "error", "-i", src, "-vf", f"scale=in_color_matrix={mx}:in_range={rng}:flags=accurate_rnd+full_chroma_int,format=rgb24",
                            "-f", "rawvideo", "-pix_fmt", "rgb24", "-"], stdout=subprocess.PIPE)
    # no -shortest: a sound track that ends early must not take the last frames with it (the picture sets the length)
    enc = subprocess.Popen(["ffmpeg", "-v", "error", "-y", "-f", "rawvideo", "-pix_fmt", "rgb24", "-s", f"{Wd}x{Ht}", "-r", f"{n}/{d}", "-i", "-",
                            *(["-t", "%.6f" % vdur] if vdur > 0 else []), "-i", src,
                            "-map", "0:v", "-map", "1:a?", "-vf", f"scale=out_color_matrix={mx}:out_range={rng},format=yuv420p,{setp}",
                            "-c:v", "libx264", "-preset", "medium", "-crf", "16", "-pix_fmt", "yuv420p", *tags, *acodec, dst], stdin=subprocess.PIPE)
    fsz = Wd * Ht * 3; k = 0
    while True:
        buf = dec.stdout.read(fsz)
        if len(buf) < fsz: break
        t = to_source(k / fps); k += 1
        frame = None
        for B, T, mode in tracks:
            bx = box_at(B, T, t)
            if not bx: continue
            x, y, w, h = (bx[0] - cx) / cw, (bx[1] - cy) / ch, bx[2] / cw, bx[3] / ch      # into <src>'s own picture
            g = 0.28                                                                     # grow the box to cover hair, ears and chin
            x0, y0 = max(0, int((x - w * g) * Wd)), max(0, int((y - h * g * 1.2) * Ht)); x1, y1 = min(Wd, int((x + w * (1 + g)) * Wd)), min(Ht, int((y + h * (1 + g)) * Ht))
            if x1 - x0 < 4 or y1 - y0 < 4: continue
            if frame is None: frame = Image.frombuffer("RGB", (Wd, Ht), buf, "raw", "RGB", 0, 1).copy()
            reg = frame.crop((x0, y0, x1, y1)); rw, rh = reg.size
            if mode == "pixelate":
                blk = max(8, rw // 7); frame.paste(reg.resize((max(1, rw // blk), max(1, rh // blk)), Image.BILINEAR).resize((rw, rh), Image.NEAREST), (x0, y0))
            elif mode == "blur": soft_blur(frame, reg, x0, y0, 9)
            elif mode.startswith("emoji"):
                soft_blur(frame, reg, x0, y0, 4)                   # always a heavy blur underneath: a see-through or small glyph never shows the face
                ch_ = mode.split(":", 1)[1] if ":" in mode else "😎"; sz = int(max(rw, rh) * 1.05)
                em = emoji(ch_, sz); frame.paste(em, (x0 + (rw - sz) // 2, y0 + (rh - sz) // 2), em)
            else: soft_blur(frame, reg, x0, y0, 9)                 # an unknown choice still hides the face
        enc.stdin.write(frame.tobytes() if frame is not None else buf)
    enc.stdin.close(); enc.wait(); dec.wait()
    if enc.returncode != 0: raise Fail("Hiding faces stopped: ffmpeg couldn't write " + os.path.basename(dst), "Ask Claude to try again (check there is free disk space).")
    print("faces hidden (%s)%s: %d frames -> %s" % (", ".join("%s=%s" % (p["id"], m) for p, m in todo), " in crop %s" % [round(v, 3) for v in crop] if crop else "", k, dst))

def grab(P, t, out, layer="full"):
    """The camera at <t> seconds into the cut: the 1080x1920 layer, the 1080x960 split-screen layer, or "source" (the recording's own shape)."""
    man = manifest(P); key = {"full": "cam_full", "split": "cam_split", "source": "cut_master"}[layer]
    os.makedirs(os.path.dirname(os.path.abspath(out)), exist_ok=True)
    if man.get(key) and os.path.exists(man[key]):
        subprocess.run(["ffmpeg", "-v", "error", "-y", "-ss", "%.3f" % t, "-i", man[key], "-frames:v", "1", "-q:v", "2", out], check=True); return
    keeps = json.load(open(f"{P}/work/edl_seconds.json"))["keeps"] if os.path.exists(f"{P}/work/edl_seconds.json") else None; s = t   # footage not made yet: the playback copy, framed the same way
    if keeps:
        acc = 0.0; s = keeps[-1][1]
        for a, b in keeps:
            if t < acc + (b - a): s = a + (t - acc); break
            acc += b - a
    v = playback(P)
    if layer == "source": subprocess.run(["ffmpeg", "-v", "error", "-y", "-ss", "%.3f" % s, "-i", v, "-frames:v", "1", "-q:v", "2", out], check=True); return
    pr = video_stream(v, "stream=width,height:stream_side_data=rotation", "Check the video plays (or make the playback copy again: studio_prep.py), then take the still again.")[0]
    W, H = int(pr["width"]), int(pr["height"])
    if any(abs(int(sd.get("rotation", 0))) % 180 == 90 for sd in pr.get("side_data_list", []) or []): W, H = H, W
    fc = face_centre(json.load(open(f"{P}/faces.json")) if os.path.exists(f"{P}/faces.json") else None, framed(P)) or (0.5, 0.38)
    try: from edit_frame import frame as _ef; wide = _ef(P) == "16:9"           # AURAi: a 16:9 edit's layers (edit_frame.py)
    except Exception: wide = False
    asp, size = ((8 / 9, "960:1080") if layer == "split" else (16 / 9, "1920:1080")) if wide else ((9 / 8, "1080:960") if layer == "split" else (9 / 16, "1080:1920"))
    x, y, cw, ch = crop_box(W, H, asp, *fc)
    subprocess.run(["ffmpeg", "-v", "error", "-y", "-ss", "%.3f" % s, "-i", v, "-frames:v", "1", "-vf", f"crop={cw}:{ch}:{x}:{y},scale={size}:flags=lanczos", "-q:v", "2", out], check=True)

def still(P, t, prefix):
    """The full-screen camera layer at <t> seconds into the cut (1080x1920) and the creator cut out of it."""
    out = prefix + "_still.jpg"; grab(P, t, out)
    fg = prefix + "_fg.png"; cutout(out, fg, P); print(out); print(fg)

def cutout(src, dst, P=None):
    r = subprocess.run([build("person_mask", P), src, dst], capture_output=True, text=True)
    if r.returncode != 0: log(P, f"person_mask {src}: {r.stderr}"); raise Fail("Couldn't cut the person out of " + os.path.basename(src) + ": " + (r.stderr.strip() or "no reason given")[-160:], "Use a still where the person is clearly in shot.")

if __name__ == "__main__":
    A = sys.argv[1:]; cmd = A[0] if A else ""; P = _proj(A[1]) if cmd in ("track", "apply", "still", "frame") and len(A) > 1 else None
    opt = lambda k: A[A.index(k) + 1] if k in A and A.index(k) + 1 < len(A) else None
    try:
        if cmd == "track": track(P)
        elif cmd == "apply":
            if len(A) < 4 or A[2].startswith("--") or A[3].startswith("--"): sys.exit(__doc__)
            if not os.path.isfile(A[2]): raise Fail("The video to hide faces in isn't there: " + A[2], APPLY_FIX)
            studio_python("PIL")
            try: import PIL
            except ImportError: raise Fail("This computer's Python is missing a part hiding faces needs (Pillow).", "Ask Claude to set up the Studio's Python (studio_check.py --fix), then hide the faces again.")
            crop = [float(v) for v in opt("--crop").split(",")] if opt("--crop") else None
            if opt("--layer"):
                crop = (manifest(P).get("crops") or {}).get("cam_" + opt("--layer"))
                if not crop: raise Fail("No cam_%s framing in the footage manifest yet." % opt("--layer"), "Run studio_media.py <project> first, or pass --crop x,y,w,h.")
            apply(P, A[2], A[3], opt("--timeline") or ("cut" if opt("--layer") else None), crop)
        elif cmd == "still": still(P, float(A[2]), os.path.abspath(A[3]))
        elif cmd == "frame":                                         # faces.py frame <proj> <t> <out.jpg> [--layer full|split|source] [--fg <out.png>]: for the Hook and Visuals stages
            grab(P, float(A[2]), os.path.abspath(A[3]), opt("--layer") or "full")
            if opt("--fg"): cutout(os.path.abspath(A[3]), os.path.abspath(opt("--fg")), P)
        elif cmd == "cutout": cutout(A[1], A[2])
        elif cmd == "build": print(build("faces_track")); print(build("person_mask"))
        else: sys.exit(__doc__)
    except Fail as e:
        log(P, e.msg + (" | " + e.fix if e.fix else ""))
        if cmd == "track" and P and os.path.isdir(P): json.dump({"error": e.msg, "fix": e.fix, "people": []}, open(f"{P}/faces.json", "w"))
        sys.stderr.write("FAILED: " + e.msg + "\n" + ("FIX: " + e.fix + "\n" if e.fix else "")); sys.exit(1)
    except Exception as e:
        log(P, traceback.format_exc())
        if cmd == "track" and P and os.path.isdir(P): json.dump({"error": "Face tracking couldn't run on this computer: %s" % e, "fix": "Ask Claude to run face tracking again (the details are in logs/prep.log).", "people": []}, open(f"{P}/faces.json", "w"))
        traceback.print_exc()                                        # for Claude; the creator's two lines come last
        sys.stderr.write("FAILED: faces.py %s stopped: %s: %s\nFIX: Ask Claude to try again%s.\n" % (cmd, type(e).__name__, str(e)[:200], " (the details are in logs/prep.log)" if P else ""))
        sys.exit(1)
