#!/usr/bin/env python3
"""studio_prep.py <project> [--quick | --rest] [--allow-long]   Claude runs this first for every new Studio video.
<project> is the project's folder or its id ($STUDIO_HOME/projects/<id>).
  --quick  probe, thumbnail, audio, transcript, first cut: about 10 seconds, everything Claude needs to start reading.
  --rest   the 720p playback copy and face tracking: about half real-time on 10-bit camera files (software decode). Run it
           in the BACKGROUND right after --quick, and read the transcript meanwhile. No flag = both, in order.
  --allow-long  go ahead with a recording of 20 minutes or more (the creator chose "Edit it as one long video here").

  1. probe the video                      -> media.json   (display size after rotation, fps, duration)
  2. thumbnail                            -> thumb.jpg
     20 minutes or more, a new project (no transcript or cut yet, every stage waiting) and no choices.gate yet: gate.json +
     style "ready" ("Long recording"), and stop (exit 0) before the heavy work: the app asks the creator (clips in the chat /
     edit it here / remove). "long" = run again with --allow-long. Projects prepared before the gate existed carry on.
  3. playback proxy (720p H.264, short GOP so the rough-cut player can jump between keeps)  -> proxy.mp4   (pct + eta;
     HDR such as iPhone HLG becomes standard colour, see below)
  4. audio for the cut                    -> work/a48.wav, work/a16.wav   (no sound track: a clear failure, cut stage "failed")
  5. transcript                          -> work/el.json   (the app's Transcription switch, else the setup answer; ElevenLabs
                                             with no key / a rejected key / no credit = on-device for this video + a "note";
                                             the language setting is passed through; the one-time model download shows pct)
  6. first rough cut: silences + fillers only, every speed  -> cut.json   (Claude adds retakes/mistakes later)
  7. face tracking (Apple Vision)         -> faces.json + faces/*.jpg   (1 person or none: faces "done", faces.json "auto" and
                                             "message": "Only you on camera" (nobody: "Nobody on camera"); the project's status line is left as it is.
                                             When tracking fails, faces.py's own "error" and "fix" stay in faces.json, and the
                                             next --rest tries it again: that is how Claude re-runs face tracking)
  8. head top                             -> media.json "headTop" (head_top.py: fraction of the 9:16 frame; a failure here never stops prep)
  HDR (iPhone HLG, PQ): proxy.mp4 and thumb.jpg go through studio_media.py --sdr-vf first, then the scale, so they show standard
  colour (Rec.709); proxy.mp4 is tagged Rec.709 (a JPEG can't carry the tags, its pixels are converted).
Progress: jobs/prep.json {status: running|done|failed, step, pct, eta_s, error, fix, note, phase, at}. Every failure ends there
as "failed" with what happened (error) and one sentence the creator can act on (fix), and exits 1.
Each step is skipped if its output already exists, so it is safe to re-run. state.json is only changed through studio_state.py,
and prep never replaces a message Claude set (nor the app's "Claude is working" heartbeat, claude.json)."""
import json, os, re, signal, subprocess, sys, threading, time, traceback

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
ARGS = [a for a in sys.argv[1:] if not a.startswith("--")]
if not ARGS: sys.exit(__doc__)
PHASE = "quick" if "--quick" in sys.argv else "rest" if "--rest" in sys.argv else "all"
ALLOW_LONG = "--allow-long" in sys.argv
STUDIO_HOME = os.path.expanduser(os.environ.get("STUDIO_HOME", "~/edit-studio"))
P = os.path.abspath(ARGS[0]) if os.path.isdir(ARGS[0]) else os.path.join(STUDIO_HOME, "projects", ARGS[0])   # a folder, or an id like studio_state.py takes
HERE = os.path.dirname(os.path.abspath(__file__)); W = f"{P}/work"
LONG = 1200                                                       # seconds: longer recordings wait for the creator's choice
PREP_MSGS = ("", "Claude is getting your video ready…", "Waiting for Claude to pick this up…", "Claude is watching your video…",   # set by new/the app/prep;
             "Claude is getting your long recording ready…", "Long recording")                                                       # Claude's own are never replaced
TRY_AGAIN = "Ask Claude to try again in the chat."
SRC, M, CHILD = None, {}, [None]

def utc_now():
    """Now as an ISO time in UTC with Z and milliseconds, like the app's own times (new Date().toISOString())."""
    t = time.time(); return time.strftime("%Y-%m-%dT%H:%M:%S", time.gmtime(t)) + ".%03dZ" % (int(t * 1000) % 1000)
def rd(f, d=None):
    try: return json.load(open(f))
    except (OSError, ValueError): return d

class Fail(Exception):
    """A failure the creator can act on: error = what happened, fix = one sentence; stage = also mark that stage failed."""
    def __init__(self, error, fix=TRY_AGAIN, stage=None): Exception.__init__(self, error); self.error, self.fix, self.stage = error, fix, stage
class Skip(Exception):
    """Stop without touching jobs/prep.json (it already says what the creator needs to know)."""
def src():
    """The source video, checked only when a step needs it (finished steps don't)."""
    if not os.path.exists(SRC): raise Fail(f"The video isn't where it was added from: {SRC}", "Plug in the drive it's on (or put it back), then ask Claude to try again.")
    return SRC

_lk = threading.Lock(); _cur = {"step": None, "t": 0.0}
def job(**kw):
    """Update jobs/prep.json, the app's progress line. A key set to None is dropped (pct / eta_s stay as null)."""
    with _lk:
        os.makedirs(f"{P}/jobs", exist_ok=True); f = f"{P}/jobs/prep.json"; j = rd(f, {}) or {}
        j.update(kw, phase=PHASE, at=round(time.time(), 1)); j = {k: v for k, v in j.items() if v is not None or k in ("pct", "eta_s")}
        tmp = f"{f}.{os.getpid()}.{threading.get_ident()}.tmp"; json.dump(j, open(tmp, "w")); os.replace(tmp, f)
def step(name, pct=None, eta=None):
    now = time.time()
    if name == _cur["step"] and now - _cur["t"] < 0.5: return              # progress: at most two writes a second
    if name != _cur["step"]: print(time.strftime("%H:%M:%S"), name, flush=True)
    _cur.update(step=name, t=now)
    job(status="running", step=name, pct=None if pct is None else max(0, min(99, int(pct))), eta_s=None if eta is None else max(0, int(eta)), error=None, fix=None)
def finish(name):
    job(status="done", step=name, pct=None, eta_s=None, error=None, fix=None); print(time.strftime("%H:%M:%S"), name, flush=True)

def state_set(stage, status, message=None, fix=None):
    """Change state.json through studio_state.py (one writer with the app's own changes), never directly. STUDIO_STATE_NO_BEAT:
    a script isn't Claude, so this leaves claude.json (the app's "Claude is working" light and which video Claude is on) alone."""
    cmd = [sys.executable, f"{HERE}/studio_state.py", P, "set", stage, status] + (["--message", message] if message is not None else []) + (["--fix", fix] if fix else [])
    r = subprocess.run(cmd, stdout=subprocess.PIPE, stderr=subprocess.PIPE, text=True, env=dict(os.environ, STUDIO_STATE_NO_BEAT="1"))
    if r.returncode: print("couldn't update the app's state:", (r.stderr or r.stdout).strip()[-300:], file=sys.stderr)
def ours(st):
    """True when the project message is empty or one prep wrote: prep may replace it. Claude's own messages stay."""
    return (st.get("message") or "") in PREP_MSGS

def last_line(txt):
    L = [l.strip() for l in (txt or "").strip().splitlines() if l.strip()]
    return L[-1][:300] if L else "no details"
def fix_for(txt):
    t = (txt or "").lower()
    if "no space left" in t: return "Free up some space on this Mac, then ask Claude to try again."
    if "studio_check.py --fix" in t: return "Ask Claude to run the Studio check (it sets up the Studio's Python)."
    if "no such file" in t or "does not exist" in t: return "Make sure the video is still where you added it from (plug in its drive), then ask Claude to try again."
    if "invalid data" in t or "moov atom" in t or "end of file" in t: return "Check the video plays (it may be damaged, or still copying), then ask Claude to try again."
    return TRY_AGAIN
def run(cmd, what):
    """Run a command; on failure raise Fail with its last error line. Returns its output."""
    try: r = subprocess.run(cmd, stdout=subprocess.PIPE, stderr=subprocess.PIPE, text=True)
    except FileNotFoundError: raise Fail(f"{os.path.basename(cmd[0])} isn't installed on this Mac.", "Ask Claude to run the Studio check (it says what to install).")
    if r.returncode:
        m = re.search(r"Python package\(s\) missing: ([^.]+)\.", r.stderr + r.stdout)
        if m: raise Fail(f"The Studio's Python isn't set up yet (missing {m.group(1)}).", fix_for(r.stderr + r.stdout))
        raise Fail(f"{what}: {last_line(r.stderr or r.stdout)}", fix_for(r.stderr + r.stdout))
    return r.stdout
def ff(what, *a): return run(["ffmpeg", "-v", "error", "-y", *a], what)
def ff_progress(what, label, *a):
    """ffmpeg with -progress: pct and eta in jobs/prep.json while it runs."""
    dur, t0, err = max(0.1, float(M.get("duration") or 0)), time.time(), []
    try: p = subprocess.Popen(["ffmpeg", "-v", "error", "-y", "-nostats", "-progress", "pipe:1", *a], stdout=subprocess.PIPE, stderr=subprocess.PIPE, text=True)
    except FileNotFoundError: raise Fail("ffmpeg isn't installed on this Mac.", "Ask Claude to run the Studio check (it says what to install).")
    CHILD[0] = p; th = threading.Thread(target=lambda: err.extend(p.stderr), daemon=True); th.start()
    step(label, 0)
    for line in p.stdout:
        k, _, v = line.strip().partition("=")
        if k in ("out_time_us", "out_time_ms"):                          # both are microseconds
            try: t = int(v) / 1e6
            except ValueError: continue
            el = time.time() - t0
            step(label, 100 * t / dur, el * (dur - t) / t if t > 1 and el > 2 else None)
    p.wait(); th.join(2); CHILD[0] = None
    if p.returncode: raise Fail(f"{what}: {last_line(''.join(err))}", fix_for("".join(err)))

# ---------------------------------------------------------------- the steps
def probe():
    step("Reading the video")
    pr = json.loads(run(["ffprobe", "-v", "error", "-print_format", "json", "-show_streams", "-show_format", src()], "Couldn't read the video") or "{}")
    S = pr.get("streams") or []
    v = next((s for s in S if s.get("codec_type") == "video" and not (s.get("disposition") or {}).get("attached_pic")), None)
    if not v: raise Fail("This file has no picture to edit (it may be audio only, or damaged).", "Add the video file instead.")
    a = next((s for s in S if s.get("codec_type") == "audio"), None)
    rot = 0
    for sd in v.get("side_data_list", []) or []:
        if "rotation" in sd: rot = int(sd["rotation"])
    rot = int(v.get("tags", {}).get("rotate", rot))
    w, h = int(v["width"]), int(v["height"])
    if abs(rot) % 180 == 90: w, h = h, w
    num, den = 30, 1
    for fr in (v.get("r_frame_rate"), v.get("avg_frame_rate")):
        try:
            n, d = (int(x) for x in fr.split("/"))
            if n > 0 and d > 0: num, den = n, d; break
        except (AttributeError, ValueError): pass
    dur = float((pr.get("format") or {}).get("duration") or v.get("duration") or 0)
    if dur <= 0: raise Fail("Couldn't tell how long this video is (it may be damaged, or still copying).", "Check the video plays, then ask Claude to try again.")
    out = {"width": w, "height": h, "rotation": rot, "fps": f"{num}/{den}", "fpsFloat": round(num / den, 4), "duration": dur,
           "codec": v.get("codec_name"), "audio": bool(a), "aspect": "9:16" if h > w else ("1:1" if h == w else "16:9"),
           "hdr": v.get("color_transfer") in ("arib-std-b67", "smpte2084")}                 # iPhone HLG / PQ
    json.dump(out, open(f"{P}/media.json.tmp", "w"), indent=1); os.replace(f"{P}/media.json.tmp", f"{P}/media.json")

def gate():
    """20 minutes or more: stop before the heavy work until the creator chooses on the app's gate screen."""
    if float(M.get("duration") or 0) < LONG: return
    g = (rd(f"{P}/choices.json", {}) or {}).get("gate"); g = g.get("choice") if isinstance(g, dict) else g
    if ALLOW_LONG or g == "long":                                  # they chose to edit it here: take back the gate's "your turn"
        st = rd(f"{P}/state.json", {}) or {}
        if (st.get("stages") or {}).get("style") == "ready" and st.get("message") == "Long recording": state_set("style", "waiting", message="Claude is watching your video…")
        return
    if g in ("chat", "remove"):
        finish("Finding the clips in the chat" if g == "chat" else "Removed"); sys.exit(0)
    new = not os.path.exists(f"{P}/gate.json"); S = (rd(f"{P}/state.json", {}) or {}).get("stages") or {}
    if new and (os.path.exists(f"{W}/el.json") or os.path.exists(f"{P}/cut.json") or any(v != "waiting" for v in S.values())):
        return                                                     # prepared before the gate existed, or already being edited: carry on
    if new:
        json.dump({"kind": "long", "duration": round(float(M["duration"]), 2), "at": utc_now()}, open(f"{P}/gate.json.tmp", "w"), indent=1)
        os.replace(f"{P}/gate.json.tmp", f"{P}/gate.json")
    if new or S.get("style") == "waiting": state_set("style", "ready", message="Long recording")
    finish("Waiting for your choice")
    print(f"LONG RECORDING ({float(M['duration']) / 60:.0f} min): stopped before transcribing. The app asks the creator: find the clips in the chat, "
          "edit it here (then run this again with --allow-long), or remove it. Wait for the videos/gate handoff.")
    sys.exit(0)

def no_sound():
    step("Checking the sound")
    raise Fail("This video has no sound, so there's nothing to transcribe or cut.",
               "Add the version of the video with sound, or ask Claude to edit it in the chat.", stage="cut")

TAG709 = ["-color_primaries", "bt709", "-color_trc", "bt709", "-colorspace", "bt709", "-color_range", "tv"]
def sdr_vf():
    """HDR video (iPhone HLG, PQ): the ffmpeg filter that turns it into standard colour (studio_media.py --sdr-vf), so the
    app's players don't show it washed out. "" for standard video, or when that can't be worked out."""
    if M.get("hdr") is False: return ""
    try: r = subprocess.run([sys.executable, f"{HERE}/studio_media.py", "--sdr-vf", src()], stdout=subprocess.PIPE, stderr=subprocess.DEVNULL, text=True, timeout=60)
    except (OSError, subprocess.TimeoutExpired): return ""
    v = r.stdout.strip()
    return v if r.returncode == 0 and v and "\n" not in v and "=" in v else ""

def proxy():
    step("Making a playback copy", 0)
    s, tmp, sdr = src(), f"{P}/proxy.tmp.mp4", sdr_vf()
    vf = "scale='if(gt(iw,ih),-2,720)':'if(gt(iw,ih),720,-2)'"
    common = ["-g", "12", "-c:a", "aac", "-b:a", "128k", "-movflags", "+faststart", tmp]
    # HDR: the colour filter goes FIRST, on the recording's own frames and colour tags, the same order studio_media.py uses for
    # the reel's footage (so the app shows the colours the reel will have), then the 720p scale; the result is tagged Rec.709
    tries = ([(f"{sdr},{vf}", TAG709)] if sdr else []) + [(vf + ",format=yuv420p", [])]
    for i, (f, tag) in enumerate(tries):
        try:
            try: ff_progress("Making the playback copy didn't work", "Making a playback copy", "-i", s, "-vf", f, "-c:v", "h264_videotoolbox", "-b:v", "3M", *tag, *common)
            except Fail: ff_progress("Making the playback copy didn't work", "Making a playback copy", "-i", s, "-vf", f, "-c:v", "libx264", "-preset", "veryfast", "-crf", "24", *tag, *common)
            break
        except Fail as e:
            if i == len(tries) - 1: raise
            print("the HDR to standard colour filter didn't work with this ffmpeg, so the playback copy keeps the original colours:", e.error, flush=True)
    os.replace(tmp, f"{P}/proxy.mp4")

def audio():
    step("Pulling the audio")
    ff("Couldn't pull the sound out of the video", "-i", src(), "-vn", "-ac", "1", "-ar", "48000", "-c:a", "pcm_s16le", f"{W}/a48.tmp.wav"); os.replace(f"{W}/a48.tmp.wav", f"{W}/a48.wav")
    ff("Couldn't pull the sound out of the video", "-i", f"{W}/a48.wav", "-ac", "1", "-ar", "16000", "-c:a", "pcm_s16le", f"{W}/a16.tmp.wav"); os.replace(f"{W}/a16.tmp.wav", f"{W}/a16.wav")

def transcript():
    step("Transcribing"); job(note=None)                           # a note belongs to the transcript it describes
    sys.path.insert(0, HERE); import stt
    flac = f"{W}/a16.flac"
    if not os.path.exists(flac): ff("Couldn't prepare the sound for transcription", "-i", f"{W}/a16.wav", "-c:a", "flac", f"{W}/a16.tmp.flac"); os.replace(f"{W}/a16.tmp.flac", flac)
    lang = stt.default_language(); print("language:", lang or "auto-detect", flush=True)
    try: J, note = stt.transcribe_studio(flac, diarize=False, events=True, language=lang, progress=lambda s, pct=None, eta=None: step(s, pct, eta))
    except stt.STTError as e: raise Fail(str(e).splitlines()[0] if str(e) else "Transcription failed.", e.fix or TRY_AGAIN)
    J["_language"] = lang or "auto"
    json.dump(J, open(f"{W}/el.json.tmp", "w")); os.replace(f"{W}/el.json.tmp", f"{W}/el.json")
    job(note=note)
    if note: print("NOTE", note, flush=True)
    if not [x for x in J.get("words", []) if x.get("type", "word") == "word"]: print("NOTE no speech found in this video", flush=True)

def first_cut():
    step("First rough cut")
    print(run([sys.executable, f"{HERE}/studio_cut.py", P], "The first rough cut didn't work").strip(), flush=True)

def faces():
    step("Finding faces")
    old = rd(f"{P}/faces.json")
    if isinstance(old, dict) and old.get("error"): os.remove(f"{P}/faces.json")   # a retry: the last failure's text mustn't outlive it
    r = subprocess.run([sys.executable, f"{HERE}/faces.py", "track", P], stdout=subprocess.PIPE, stderr=subprocess.PIPE, text=True)
    if r.stdout.strip(): print(r.stdout.strip(), flush=True)
    if r.returncode != 0 or not os.path.exists(f"{P}/faces.json"):
        print(r.stderr.strip()[-1500:], file=sys.stderr)
        F = rd(f"{P}/faces.json")
        if isinstance(F, dict) and F.get("error"): return            # faces.py wrote what went wrong and its own fix: keep them
        json.dump({"error": "Face tracking could not run on this computer (see logs/prep.log).", "fix": "Ask Claude to run face tracking again.",   # = studio_prep.py --rest
                   "people": []}, open(f"{P}/faces.json.tmp", "w")); os.replace(f"{P}/faces.json.tmp", f"{P}/faces.json")

def head_top():
    """Where the head top sits in the 9:16 frame (media.json headTop), for styles that need room above it. Never stops prep."""
    if "headTop" in (rd(f"{P}/media.json", {}) or {}): return
    try:
        step("Measuring the room above your head")
        r = subprocess.run([sys.executable, f"{HERE}/head_top.py", P], stdout=subprocess.PIPE, stderr=subprocess.PIPE, text=True, timeout=240)
        print((r.stdout or r.stderr).strip()[-300:], flush=True)
    except (OSError, subprocess.SubprocessError) as e: print("head top not measured:", e, flush=True)

def faces_auto():
    """One person (or nobody) on camera: nothing to hide, so the faces stage is done by itself (the tab stays clickable)."""
    F = rd(f"{P}/faces.json")
    if not isinstance(F, dict) or F.get("error") or F.get("auto") is not None or len(F.get("people") or []) > 1: return
    msg = "Only you on camera" if F.get("people") else "Nobody on camera"   # the app's Faces tab says it; the status line stays as it is
    F.update(auto=True, message=msg); json.dump(F, open(f"{P}/faces.json.tmp", "w")); os.replace(f"{P}/faces.json.tmp", f"{P}/faces.json")
    if ((rd(f"{P}/state.json", {}) or {}).get("stages") or {}).get("faces", "waiting") in ("waiting", "ready"): state_set("faces", "done")
    print("faces:", msg, f"({len(F.get('people') or [])} found) -> faces done", flush=True)

def hand_over():
    """After --quick: the app says Claude is watching the video, but only while Claude hasn't said anything itself yet."""
    st = rd(f"{P}/state.json", {}) or {}; S = st.get("stages") or {}
    if S and all(v == "waiting" for v in S.values()) and ours(st) and st.get("message") != "Claude is watching your video…":
        state_set("-", "waiting", message="Claude is watching your video…")

def main():
    global SRC, M
    if not os.path.exists(f"{P}/project.json"):                   # a wrong folder or id: say so to Claude, and write nothing there
        raise Skip(f"No Studio project at {P} (no project.json). Pass the project's folder or its id (studio_state.py list shows them).")
    proj = rd(f"{P}/project.json")
    if not proj or not proj.get("source"): raise Fail("This project has no video attached (project.json is empty or damaged).", "Remove it and add the video again.")
    SRC = proj["source"]; os.makedirs(W, exist_ok=True)
    if PHASE == "rest":                                           # don't hide a --quick failure behind the playback copy's progress
        j = rd(f"{P}/jobs/prep.json", {}) or {}
        if j.get("status") == "failed" and j.get("phase") in ("quick", "all") and not os.path.exists(f"{P}/cut.json"):
            raise Skip("The quick part failed (see jobs/prep.json): fix that and run --quick again before --rest.")
    if not os.path.exists(f"{P}/media.json"):
        # AURAi (the owner 2026-11-08, approved 16:9 change): a horizontal recording inside a tall file (black above and below) is
        # edited as the horizontal footage it is: footage.py points the project at the original or at just the picture
        try:
            sys.path.insert(0, os.path.dirname(os.path.abspath(__file__))); import footage
            new, note = footage.horizontal_source(SRC, P)
            if note:
                proj["source"], proj["sourceBefore"] = new, SRC; SRC = new
                json.dump(proj, open(f"{P}/project.json", "w"), indent=1); print("footage: " + note, flush=True)
        except Exception as e:                                     # never stop prep over it: the file still edits as it is
            print(f"footage check skipped: {e}", flush=True)
        probe()
    M = rd(f"{P}/media.json", {}) or {}
    if PHASE != "rest" and not os.path.exists(f"{P}/thumb.jpg"):
        step("Thumbnail")
        sc, sdr = "scale='if(gt(iw,ih),640,-2)':'if(gt(iw,ih),-2,640)'", sdr_vf()
        th = lambda vf: ff("Couldn't make the thumbnail", "-ss", str(min(1.0, float(M["duration"]) / 3)), "-i", src(), "-frames:v", "1", "-vf", vf,
                           "-q:v", "4", "-strict", "unofficial", f"{P}/thumb.jpg")      # unofficial: JPEG from standard-range (tv) frames
        try: th(f"{sdr},{sc}") if sdr else th(sc)                  # HDR: converted to standard colour first, as the playback copy (JPEG has no tags)
        except Fail:
            if not sdr: raise
            th(sc)                                                 # that HDR filter doesn't work here: the original colours
    if not M.get("audio"): no_sound()
    gate()
    if PHASE != "rest":
        if not os.path.exists(f"{W}/a16.wav"): audio()
        if not os.path.exists(f"{W}/el.json"): transcript()
        if not os.path.exists(f"{P}/cut.json"): first_cut()
        hand_over()
    if PHASE != "quick":
        if not os.path.exists(f"{P}/proxy.mp4"): proxy()
        F = rd(f"{P}/faces.json")
        if not os.path.exists(f"{P}/faces.json") or (isinstance(F, dict) and F.get("error")): faces()   # missing, or failed last time: (again)
        faces_auto()
        head_top()
    finish("Ready" if PHASE != "quick" else "Transcript ready (playback copy next)")

def fail(error, fix, stage=None):
    for t in (f"{P}/proxy.tmp.mp4", f"{W}/a48.tmp.wav", f"{W}/a16.tmp.wav", f"{W}/a16.tmp.flac"):   # half-written files
        try: os.remove(t)
        except OSError: pass
    job(status="failed", error=error, fix=fix, pct=None, eta_s=None)
    print(f"FAILED: {error}\nFIX: {fix}", file=sys.stderr, flush=True)
    if stage: state_set(stage, "failed", message=error, fix=fix)
    sys.exit(1)

def _stop(*_):
    if CHILD[0] is not None:                                      # stop ffmpeg too, and wait for it to let go of its file
        try: CHILD[0].terminate(); CHILD[0].wait(5)
        except (OSError, subprocess.TimeoutExpired): CHILD[0].kill()
    raise KeyboardInterrupt

if __name__ == "__main__":
    signal.signal(signal.SIGTERM, _stop)
    try: main()
    except Fail as e: fail(e.error, e.fix, e.stage)
    except Skip as e: print(e, file=sys.stderr); sys.exit(1)
    except KeyboardInterrupt: fail("Preparing the video was stopped before it finished.", "Ask Claude to start it again.")
    except SystemExit as e:
        if e.code in (0, None): raise
        fail(str(e.code) if isinstance(e.code, str) else "Preparing the video stopped unexpectedly.", fix_for(str(e.code)))
    except Exception as e:
        traceback.print_exc(); fail(f"Something went wrong while preparing the video ({type(e).__name__}: {e}).", TRY_AGAIN)
