#!/usr/bin/env python3
"""studio_media.py <project_dir> [--matte | --no-matte]
The heavy footage work, started in the BACKGROUND the moment the creator locks the cut (the `cut next` handoff), so it is done
by the time they press Build. Nothing here needs judgement; it only depends on the locked cut and the chosen style.

  1. cut_master.mp4   the locked cut at full resolution: frame-accurate, 8 ms audio crossfades at every join (no clicks).
                      A variable-frame-rate recording (phone Auto FPS, screen or Zoom recordings) is evened out to the project's
                      frame rate first, so picture and sound stay in sync; HDR (iPhone HLG, PQ) becomes SDR Rec.709 8-bit.
  2. cam_full.mp4     1080x1920 camera layer: any other shape (16:9, 4:3, square, 4:5) is cropped to 9:16 around the face, never stretched
                      (a 16:9 edit, edit_frame.py: 1920x1080, the whole horizontal frame)
  3. cam_split.mp4    1080x960 camera layer for split screens, framed on the face (a 16:9 edit: 960x1080, the right half)
  4. cam_fg.webm      the creator cut out (graphics BEHIND the head): only for styles that need it (catalog "matte"), or --matte
Output: $media_dir/<id>/ (config "media_dir", e.g. an external drive; default <project>/media).
Progress: jobs/media.json {status: running|done|failed, step, pct, eta_s, at (unix time pct/eta_s were measured), error + fix when it fails, note}.
Any python3 works: one without numpy / soundfile re-runs this with the Studio's own Python ($STUDIO_HOME/.venv, studio_check.py --fix).
Writes media/manifest.json with the cut's fingerprint; re-running with the same cut skips what is already done, and a changed
cut redoes everything. Only one runs per video: a second one waits for the first, then checks the cut again. If the cut is
locked again (changed) while this runs, it notices and starts over with the new cut, so "done" is always the latest cut.
The camera framing comes from faces.json: while face tracking is still running this waits for it, and the layers are made
again whenever faces.json moves the face (by more than 1% of the frame). manifest "crops" = the part of the recording's picture each
layer shows (x, y, w, h fractions of the upright frame): faces.py apply reads it to hide faces in the right place.

  studio_media.py --sdr-vf <video>   prints the ffmpeg filter that turns that video's HDR into SDR Rec.709 8-bit (empty line for
                                     SDR video). studio_prep.py can put it in front of the playback copy's filter."""
import fcntl, hashlib, json, os, re, shutil, signal, subprocess, sys, tempfile, time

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
def _proj(x):            # a project folder, or its id under $STUDIO_HOME/projects (as studio_state.py takes)
    p = os.path.abspath(x)
    if not os.path.isfile(os.path.join(p, "project.json")) and re.fullmatch(r"[\w-]+", x):
        q = os.path.join(os.path.expanduser(os.environ.get("STUDIO_HOME", "~/edit-studio")), "projects", x)
        if os.path.isfile(os.path.join(q, "project.json")): return q
    return p
HERE = os.path.dirname(os.path.abspath(__file__)); HOME = os.path.expanduser(os.environ.get("STUDIO_HOME", "~/edit-studio"))
rd = lambda f, d=None: json.load(open(f)) if os.path.exists(f) else d

class Fail(Exception):
    """A failure the creator can read: what happened, and one thing they can do about it."""
    def __init__(self, msg, fix=""): Exception.__init__(self, msg); self.msg, self.fix = msg, fix
class Restart(Exception):
    """The creator locked a different cut while this ran."""

def probe(v):
    try: return json.loads(subprocess.run(["ffprobe", "-v", "error", "-select_streams", "v:0", "-show_entries", "stream=color_transfer,color_primaries,r_frame_rate,avg_frame_rate",
                                           "-of", "json", v], capture_output=True, text=True).stdout)["streams"][0]
    except (ValueError, IndexError, KeyError): return {}
_help = {}
def ff_help(name):
    if name not in _help: _help[name] = subprocess.run(["ffmpeg", "-hide_banner", "-h", "filter=" + name], capture_output=True, text=True).stdout
    return _help[name]
def sdr_chains(v):
    """ffmpeg filters that turn this video's HDR (HLG, PQ) into SDR Rec.709 8-bit, best first; [] for SDR video."""
    if probe(v).get("color_transfer") not in ("arib-std-b67", "smpte2084"): return []
    out = []
    if "Filter zscale" in ff_help("zscale"):                                   # zimg + a real tone map
        out.append("zscale=t=linear:npl=100,format=gbrpf32le,zscale=p=bt709,tonemap=tonemap=hable:desat=0,zscale=t=bt709:m=bt709:r=tv,format=yuv420p")
    h = ff_help("scale")
    if "out_transfer" in h and "perceptual" in h:                              # ffmpeg 8's own colour management, perceptual tone map
        out.append("scale=out_transfer=bt709:out_primaries=bt709:out_color_matrix=bt709:out_range=tv:intent=perceptual,format=yuv420p")
    out.append("colorspace=all=bt709:iall=bt2020:itrc=bt2020-10:fast=0:format=yuv420p")   # older ffmpeg: Rec.709 colours, no real tone map
    return out
TAG709 = ["-color_primaries", "bt709", "-color_trc", "bt709", "-colorspace", "bt709", "-color_range", "tv"]
if "--sdr-vf" in sys.argv:
    print((sdr_chains(sys.argv[sys.argv.index("--sdr-vf") + 1]) or [""])[0]); sys.exit(0)

sys.path.insert(0, HERE); from faces import crop_box, face_centre, framed, studio_python
P = _proj(sys.argv[1]) if len(sys.argv) > 1 else sys.exit(__doc__)
if not os.path.isfile(f"{P}/project.json"): sys.exit("not a Studio project folder: " + P)
J, OUT, T0 = {}, None, time.time()
def step(s, pct=None, **k):
    """Progress for the app (jobs/media.json)."""
    J.update(step=s, out=OUT, at=time.time(), **k)                         # at: when pct / eta_s were measured (the app counts down from it)
    if pct is not None:
        J["pct"] = int(pct)
        if J.get("status") == "running" and "eta_s" not in k: el = time.time() - T0; J["eta_s"] = int(el * (100 - pct) / pct) if pct >= 5 else None
    os.makedirs(f"{P}/jobs", exist_ok=True); f = f"{P}/jobs/media.json"
    json.dump(J, open(f + ".tmp", "w")); os.replace(f + ".tmp", f); print(s, flush=True)
def why(r):              # the last real line a failed tool printed (hyperframes ends on terminal colour codes)
    lines = [x for x in (re.sub(r"\x1b\[[0-9;?]*[A-Za-z]", "", l).strip() for l in (r.stderr or r.stdout or "").splitlines()) if x]
    return (lines or ["no reason given"])[-1][-200:]

def ff(*a):
    r = subprocess.run(["ffmpeg", "-v", "error", "-y", *a], capture_output=True, text=True)
    if r.returncode != 0: sys.stderr.write(r.stderr); raise subprocess.CalledProcessError(r.returncode, "ffmpeg", r.stdout, r.stderr)
def prep_running(P):
    """Is face tracking (studio_prep.py --rest, or faces.py track) still running for this project?"""
    ps = subprocess.run(["ps", "-axo", "command="], capture_output=True, text=True).stdout.splitlines()
    me = re.compile(r"(^|[/\s])" + re.escape(os.path.basename(P)) + r"(/|\s|$)")
    return any(("studio_prep.py" in l or "faces.py track" in l) and me.search(l) for l in ps)

def edl():
    """work/edl.json (the locked cut), read again if it is caught half-written."""
    for k in range(5):
        try: return rd(f"{P}/work/edl.json")
        except ValueError: time.sleep(0.5)
    return rd(f"{P}/work/edl.json")
cut_id = lambda E: hashlib.sha1(json.dumps(E["keeps"]).encode()).hexdigest()[:12] if E and E.get("keeps") else None

def main():
    global OUT
    J.clear(); J.update(status="running", started=time.time(), pct=0, eta_s=None)      # a fresh job: nothing left over from a failed run
    import numpy as np, soundfile as sf
    proj, media, C = rd(f"{P}/project.json"), rd(f"{P}/media.json"), rd(f"{P}/choices.json", {}) or {}
    if not proj or not media: raise Fail("This video isn't prepared yet (no project.json or media.json).", "Ask Claude to prepare the video first.")
    E = edl()
    if not E: raise Fail("The cut isn't locked yet, so there is nothing to make.", "Ask Claude to lock the cut (studio_cut.py --final), then start the footage again.")
    cfg = rd(f"{HOME}/config.json", {}) or {}; base = os.path.expanduser(cfg.get("media_dir") or "")
    if base and base.startswith("/Volumes/") and not os.path.exists("/".join(base.split("/")[:3])):
        raise Fail(f"The drive for the footage isn't plugged in ({'/'.join(base.split('/')[:3])}).", "Plug it in (or change the footage folder in Settings), then ask Claude to start the footage again.")
    src = proj["source"]
    if not os.path.exists(src): raise Fail(f"The original video isn't where it was ({src}).", "Plug in the drive it's on, or put the file back, then ask Claude to start the footage again.")
    OUT = os.path.join(base, proj["id"]) if base else f"{P}/media"; os.makedirs(OUT, exist_ok=True)
    fp = cut_id(E)
    def check():                                                             # the cut was locked again (changed) since we started
        if cut_id(edl()) != fp: raise Restart()
    man = rd(f"{OUT}/manifest.json", {}) or {}
    if man.get("cut") != fp: man = {"cut": fp}                               # a different cut: redo everything
    def done(k, path): man[k] = path; json.dump(man, open(f"{OUT}/manifest.json", "w"), indent=1)
    have = lambda k: man.get(k) and os.path.exists(man[k])
    step("Starting", pct=0)

    # 1. the cut at full resolution (frame-accurate select in chunks; audio joined with 8 ms crossfades)
    keeps, FPS, FR = E["keeps"], E["fps"], media["fps"]; cut = f"{OUT}/cut_master.mp4"
    pr = probe(src); rf, af = pr.get("r_frame_rate", "0/1"), pr.get("avg_frame_rate", "0/1")
    num = lambda r: (int(r.split("/")[0]) / int(r.split("/")[1])) if "/" in r and int(r.split("/")[1]) else 0.0
    vfr = num(af) > 0 and abs(num(rf) - num(af)) / num(af) > 0.01
    sdr = sdr_chains(src); notes = []
    if vfr: notes.append("Your recording has a changing frame rate (phone or screen recording): evened out to %s fps so picture and sound stay in sync." % round(num(FR) if "/" in FR else float(FR), 2))
    if sdr: notes.append("Your video is HDR: turned into standard colour (SDR) so it matches the graphics.")
    if notes: J["note"] = " ".join(notes)
    if have("cut_master") and not (man.get("made") or {}).get("cfr") and (vfr or sdr): man.pop("cut_master")   # made before these fixes: redo
    if not have("cut_master"):
        step("Cutting the full-resolution footage", pct=1)
        for k in ("cam_full", "cam_split", "cam_fg", "cam_fg_hook"): man.pop(k, None)
        T = tempfile.mkdtemp(); has_audio = media.get("audio", True)
        if has_audio:
            ff("-i", src, "-vn", "-c:a", "pcm_s24le", f"{T}/a.wav")
            a, sr = sf.read(f"{T}/a.wav", always_2d=True); X = int(0.008 * sr); parts = []
            for s, e in keeps:
                c = a[int(round(s / FPS * sr)): int(round(e / FPS * sr))].copy(); n = min(X, len(c) // 2); r = np.linspace(0, 1, n)[:, None]
                if n: c[:n] *= r; c[-n:] *= r[::-1]
                parts.append(c)
            sf.write(f"{T}/t.wav", np.concatenate(parts), sr, subtype="PCM_24")
        runs, cur = [], []                                  # select() outputs frames in source order: start a new chunk wherever a moved take breaks the order
        for kp in keeps:
            if cur and (kp[0] < cur[-1][1] or len(cur) == 50): runs.append(cur); cur = []
            cur.append(kp)
        runs.append(cur)
        chains = sdr or [""]
        def chunk(seek, sel, p):
            nonlocal chains
            while True:
                vf = f"fps={FR}:start_time=0,select='{sel}',setpts=N/({FR})/TB" + ("," + chains[0] if chains[0] else ""); tag = TAG709 if chains[0] else []
                try:
                    try: ff(*seek, "-i", src, "-an", "-vf", vf, "-r", FR, "-c:v", "hevc_videotoolbox", "-b:v", "45M", "-tag:v", "hvc1", *tag, p)
                    except subprocess.CalledProcessError: ff(*seek, "-i", src, "-an", "-vf", vf, "-r", FR, "-c:v", "libx265", "-crf", "16", "-tag:v", "hvc1", *tag, p)
                    return
                except subprocess.CalledProcessError:
                    if len(chains) == 1: raise
                    chains = chains[1:]                     # that HDR filter doesn't work with this ffmpeg: the next one, for every chunk
        with open(f"{T}/l.txt", "w") as L:
            for k, run in enumerate(runs):
                # decode only this stretch, from a few frames before it. fps= first lays the frames on the project's frame grid by
                # their TIME (start_time=0 = the seek point), so frame n below is frame f0 + n of the recording even when the
                # recording's frame rate wanders (VFR); for a steady recording it changes nothing.
                f0 = max(0, run[0][0] - 3); seek = ["-ss", f"{f0 / FPS:.6f}", "-t", f"{(run[-1][1] - f0 + 2) / FPS:.6f}"]
                sel = "+".join(f"between(n,{s - f0},{e - 1 - f0})" for s, e in run); p = f"{T}/p{k}.mp4"
                chunk(seek, sel, p)
                L.write(f"file '{p}'\n"); step("Cutting the full-resolution footage", pct=1 + 49 * (k + 1) / len(runs))
        if has_audio: ff("-f", "concat", "-safe", "0", "-i", f"{T}/l.txt", "-i", f"{T}/t.wav", "-map", "0:v", "-map", "1:a", "-c:v", "copy", "-c:a", "aac", "-b:a", "320k", cut)   # no -shortest: it dropped the last frame
        else: ff("-f", "concat", "-safe", "0", "-i", f"{T}/l.txt", "-map", "0:v", "-c:v", "copy", cut)
        shutil.rmtree(T, ignore_errors=True); man["made"] = {"cfr": True, "sdr": True}; done("cut_master", cut)
    check()

    # framing from face tracking: centre of the main face (fractions of the frame). Never freeze a guess: wait for faces.json
    # while tracking is still running, and redo the layers whenever the tracked face moves the framing.
    FJ, t0 = f"{P}/faces.json", time.time()
    while not os.path.exists(FJ) and time.time() - t0 < 30 * 60 and prep_running(P):
        step("Waiting for face tracking, to frame the camera layers", pct=50, eta_s=None); time.sleep(5)
    fc = face_centre(rd(FJ, {}) or {}, framed(P)); fx, fy = fc or (0.5, 0.38)      # choices.json framing: the person the creator keeps in frame (Faces), else the main face
    framing = {"face": [round(fx, 3), round(fy, 3)] if fc else None}
    W, H = media["width"], media["height"]
    if "framing" not in man and (have("cam_full") or have("cam_split")):
        # layers made by an older studio_media.py (no framing recorded): keep them unless face tracking finished after they were
        # made, and note the crop that older version used so faces.py apply still hides faces in the right place
        made = min(os.path.getmtime(man[k]) for k in ("cam_full", "cam_split") if have(k))
        if not os.path.exists(FJ) or os.path.getmtime(FJ) <= made:
            man["framing"] = framing; cr = man.setdefault("crops", {})
            if have("cam_full") and "cam_full" not in cr:
                cw = int(H * 9 / 16) // 2 * 2; x = int(min(max(0, fx * W - cw / 2), W - cw))
                cr["cam_full"] = [0.0, 0.0, 1.0, 1.0] if H >= W else [round(x / W, 5), 0.0, round(cw / W, 5), 1.0]
            if have("cam_split") and "cam_split" not in cr:
                cw = W if H >= W else min(W, int(H * 9 / 8)) // 2 * 2; ch = int(cw * 8 / 9) // 2 * 2
                x = int(min(max(0, fx * W - cw / 2), W - cw)); y = int(min(max(0, fy * H - ch * 0.42), H - ch)) // 2 * 2
                cr["cam_split"] = [round(x / W, 5), round(y / H, 5), round(cw / W, 5), round(ch / H, 5)]
    def same(a, b):                                                         # the same framing, give or take 1% of the frame
        fa, fb = (a or {}).get("face"), (b or {}).get("face")
        if fa is None or fb is None: return a is not None and fa is None and fb is None
        return max(abs(fa[0] - fb[0]), abs(fa[1] - fb[1])) <= 0.01
    # AURAi (the owner 2026-11-08): horizontal footage on a short-form template that edits wide gets 16:9 layers (edit_frame.py):
    # cam_full = the whole 1920x1080 frame, cam_split = a 960x1080 panel on the face for the right half of a split screen
    from edit_frame import frame as _edit_frame
    FRAME = _edit_frame(P); WIDE = FRAME == "16:9"
    if not same(man.get("framing"), framing) or man.get("frame", "9:16") != FRAME:
        for k in ("cam_full", "cam_split", "cam_fg", "cam_fg_hook"): man.pop(k, None)
        man["framing"] = framing
    man["frame"] = FRAME
    pre = sdr_chains(cut)                                                    # an HDR cut_master from before: tone-map the layers
    def enc(vf, out):
        if pre: vf = pre[0] + "," + vf
        try: ff("-i", cut, "-an", "-vf", vf + ",format=yuv420p", "-c:v", "h264_videotoolbox", "-b:v", "24M", "-movflags", "+faststart", *(TAG709 if pre else []), out)
        except subprocess.CalledProcessError: ff("-i", cut, "-an", "-vf", vf + ",format=yuv420p", "-c:v", "libx264", "-crf", "15", "-preset", "medium", "-movflags", "+faststart", *(TAG709 if pre else []), out)
    def layer(name, aspect, size):
        x, y, cw, ch = crop_box(W, H, aspect, fx, fy)
        vf = (f"crop={cw}:{ch}:{x}:{y}," if (cw, ch) != (W, H) else "") + f"scale={size}:flags=lanczos"
        man.setdefault("crops", {})[name] = [round(x / W, 5), round(y / H, 5), round(cw / W, 5), round(ch / H, 5)]
        enc(vf, f"{OUT}/{name}.mp4"); done(name, f"{OUT}/{name}.mp4")
    # 2. full-screen camera, 1080x1920 (cropped to 9:16 around the face whatever the recording's shape: never stretched)
    if not have("cam_full"):
        step("Camera layer (full screen)", pct=55); man.pop("cam_fg", None); man.pop("cam_fg_hook", None)
        layer("cam_full", 16 / 9, "1920:1080") if WIDE else layer("cam_full", 9 / 16, "1080:1920"); check()
        dy = None if WIDE else ((rd(f"{P}/suggest.json", {}) or {}).get("reframe") or {}).get("dy")      # the camera was moved down for this video (move_down.py): a new layer moves too
        if dy:
            from move_down import move
            move(man["cam_full"], f"{OUT}/cam_full_moved.mp4", int(round(dy * 1920 / 2)) * 2); man["cam_full_orig"] = man["cam_full"]; man["moved"] = int(round(dy * 1920 / 2)) * 2
            cr = man["crops"]; cr["cam_full_orig"] = cr["cam_full"]; x_, y_, w_, h_ = cr["cam_full"]; cr["cam_full"] = [x_, round(y_ - dy * h_, 5), w_, h_]; done("cam_full", f"{OUT}/cam_full_moved.mp4")
    # 3. split-screen camera, 1080x960 framed on the face
    if not have("cam_split"):
        step("Camera layer (split screen)", pct=72); layer("cam_split", 8 / 9, "960:1080") if WIDE else layer("cam_split", 9 / 8, "1080:960"); check()
    # 4. the cut-out, when the style puts graphics behind the creator
    cat = json.load(open(os.path.join(HERE, "..", "catalog", "catalog.json"))); styles = {s["id"]: s for s in cat["styles"]}
    sid = C.get("style") or ((rd(f"{P}/suggest.json", {}) or {}).get("recommended") or [{}])[0].get("style")
    sk = os.path.expanduser(os.environ.get("CLAUDE_SKILLS_DIR", "~/.claude/skills"))      # where the skills are (as save_style.py)
    mine = rd(f"{sk}/{sid}/studio-style.json") if sid else None
    base_id = mine["base"] if mine else sid; mix = C["mix"] if isinstance(C.get("mix"), list) else (mine or {}).get("mix") or []   # this video's mix (the app fills it from a saved style)
    need = "--matte" in sys.argv or (styles.get(base_id, {}).get("matte") or any(styles.get(m["style"], {}).get("matte") and set(m.get("parts", [])) & {"graphics", "backgrounds"} for m in mix))
    if "--no-matte" in sys.argv: need = False
    if need and not have("cam_fg"):
        step("Cutting you out (graphics behind your head)", pct=82)
        tmp = f"{OUT}/cam_fg.tmp.webm"
        r = subprocess.run(["npx", "--yes", "hyperframes@0.8.140", "remove-background", man["cam_full"], "-o", tmp, "--quality", "best"], capture_output=True, text=True)
        if r.returncode == 0 and os.path.exists(tmp): os.replace(tmp, f"{OUT}/cam_fg.webm"); done("cam_fg", f"{OUT}/cam_fg.webm")
        else:
            sys.stderr.write((r.stderr or r.stdout)[-2000:])
            raise Fail("Cutting you out of the footage failed: " + why(r),
                       "Ask Claude to try the cut-out again; the rest of the footage is ready.")
    # the opening alone, when the Hook stage's pick has something behind the creator and the rest of the style doesn't need the cut-out
    sv = (rd(f"{P}/suggest.json", {}) or {}).get("hookVisual") or {}; hv = (C.get("look") or {}).get("hookVisual") or sv.get("pick")
    if any(v.get("id") == hv and v.get("behind") for v in cat.get("hookVisuals", []) + [x for x in (sv.get("custom") or []) if isinstance(x, dict)]) and not have("cam_fg") and not have("cam_fg_hook"):
        step("Cutting you out for your hook", pct=90)
        clip, tmp = f"{OUT}/cam_hook.tmp.mp4", f"{OUT}/cam_fg_hook.tmp.webm"
        ff("-t", "7", "-i", man["cam_full"], "-an", "-c", "copy", clip)
        r = subprocess.run(["npx", "--yes", "hyperframes@0.8.140", "remove-background", clip, "-o", tmp, "--quality", "best"], capture_output=True, text=True)
        try: os.remove(clip)
        except OSError: pass
        if r.returncode == 0 and os.path.exists(tmp): os.replace(tmp, f"{OUT}/cam_fg_hook.webm"); done("cam_fg_hook", f"{OUT}/cam_fg_hook.webm")
        else:
            sys.stderr.write((r.stderr or r.stdout)[-2000:])
            raise Fail("Cutting you out for the hook failed: " + why(r),
                       "Ask Claude to try the cut-out again; the rest of the footage is ready.")
    check()                                                                  # never call footage for an older cut ready
    man["ready"] = True; json.dump(man, open(f"{OUT}/manifest.json", "w"), indent=1)
    J["status"] = "done"; step("Footage ready for the build", pct=100, eta_s=0)
    print(json.dumps(man, indent=1))

def run():
    for k in range(5):
        try: return main()
        except Restart: print("the cut changed while the footage was being made: starting again with the new cut", flush=True)
    raise Fail("The cut kept changing while the footage was being made.", "Ask Claude to start the footage again once the cut is locked.")

if __name__ == "__main__":
    studio_python("numpy", "soundfile")                                       # plain python3 without them: the Studio's own Python
    os.makedirs(f"{P}/jobs", exist_ok=True); lk = open(f"{P}/jobs/.media.lock", "w")
    try: fcntl.flock(lk, fcntl.LOCK_EX | fcntl.LOCK_NB)
    except OSError:                                                          # one at a time: wait, then check the cut again (a newer
        print("another studio_media.py is making this video's footage: waiting for it, then checking the cut again", flush=True)
        fcntl.flock(lk, fcntl.LOCK_EX)                                       # cut is redone, the same cut finishes in seconds)
    for sg in (signal.SIGTERM, signal.SIGHUP): signal.signal(sg, lambda *a: sys.exit(143))   # stopped from outside: still say so in the job
    try: run()
    except BaseException as e:
        if isinstance(e, SystemExit) and e.code in (0, None): raise
        if isinstance(e, Fail): msg, fix = e.msg, e.fix
        elif isinstance(e, subprocess.CalledProcessError):
            err = (e.stderr or "").strip().splitlines(); msg = "Making the footage failed (" + (J.get("step") or "ffmpeg") + "): " + (err[-1][-200:] if err else "ffmpeg stopped")
            full = any("No space left" in l for l in err)
            fix = "Free up space on the drive the footage goes to, then ask Claude to start the footage again." if full else "Ask Claude to start the footage again; if it fails twice, send Claude this message."
        elif isinstance(e, ImportError): msg, fix = f"This computer's Python is missing a part the footage needs ({e.name or e}).", "Ask Claude to set up the Studio's Python (studio_check.py --fix), then start the footage again."
        elif isinstance(e, KeyboardInterrupt) or isinstance(e, SystemExit): msg, fix = "The footage job was stopped before it finished.", "Ask Claude to start the footage again."
        else: msg, fix = f"Making the footage failed: {type(e).__name__}: {e}", "Ask Claude to start the footage again; if it fails twice, send Claude this message."
        J.update(status="failed", error=msg, fix=fix, eta_s=None); J.setdefault("step", "Stopped")
        try: step(J["step"])
        except OSError: pass
        sys.stderr.write(msg + "\n" + fix + "\n"); sys.exit(1)
