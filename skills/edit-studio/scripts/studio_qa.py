#!/usr/bin/env python3
"""studio_qa.py <project> [--video <file>] [--out <file>] [--final] [--copy <file> ...] [--json]   Check a finished render before the creator sees it.
<project> is the project's folder or its id; "-" checks a loose file (needs --video; nothing about the cut or style is checked).
--video defaults to preview.json "video", else review/preview_720.mp4. --out defaults to review/qa.json (review/qa_final.json with --final).
Writes {at, video, status, checks: [{id, label, status, detail, t?}]}, status pass | warn | fail, t = where to look, in seconds.
  file      the video opens and has a picture             size      the shape the style expects, a normal size, plays in a browser
  custom    (Clyp) every animation in custom-scenes.json is in the render's composition and passes its style checks
  footage   (Clyp) a short-form or caption edit has the recording's own shape (media.json aspect): wide footage cropped to 9:16 is a fail (cut-out-only templates, catalog "cutoutOnly", are skipped)
  broll-shape (Clyp) BOXED B-ROLL: every cut B-roll piece fills the frame (shape.py check); another shape is cropped to fill, bars or a blurred copy is a fail
  sound     there is an audio track and it isn't silent   loudness  speech near -16 LUFS (a caption template keeps the recording's level)
  clipping  no peaks squashed at full scale               quiet     no long stretch with no sound at all
  black     no black start, no black stretch              frozen    no stretch where the picture stops moving
  length    picture and sound end together, and the render is as long as the locked cut
            A style's catalog "tail" (Word Swap's closing card, 0.65 s) may run past the cut
  edits     every direct edit still to answer shows in the render's own events (edit_check.py): a warn names the edit and what is off, so read it before you answer the edit
  copies    with --final and --copy <file> (studio_finish.py passes each one): every delivered copy has the final's channels and level, and nothing unfinished sits beside it with its name
  watermark the brand kit's watermark is on and add_watermark.py ran (review/watermark.json)
  captions  (Clyp) the caption the creator picked on The look is the one in the render (review/captions.json, aura-ui/tools/caption_layer.py): a fail when the template's own went out instead
  caption-over-graphic  (Clyp) CAPTION OVER WORD GRAPHIC: a caption on screen while a slide, card or animated text with words is up (caption_layer.py over): a fail
  mix       a sound.mix or `mix` edit the creator chose reached a mix step (each one leaves review/mix_applied.json). A warn = it was skipped: that step didn't know this project
black = pure black (a word card with its word on it isn't). A held card (still text on a plain colour) is fine, so frozen is a fail only on
a picture that looks like the camera or a photo for 3 s or more, or anything for 8 s or more; shorter or plainer is a warn: look at it. Exit 0 = no fail, 1 = at least one fail, 2 = couldn't run.
Needs only ffmpeg and ffprobe: any python3 runs it. Run by studio_finish.py after every preview; run it on a final with --final."""
import json, os, re, subprocess, sys, time

a = sys.argv[1:]
if not a or a[0] in ("-h", "--help"): print(__doc__); sys.exit(0 if a else 2)
opt = lambda k, d=None: a[a.index(k) + 1] if k in a and a.index(k) + 1 < len(a) else d
HERE = os.path.dirname(os.path.abspath(__file__)); HOME = os.path.expanduser(os.environ.get("STUDIO_HOME", "~/edit-studio"))
LOOSE = a[0] == "-"
P = None if LOOSE else (os.path.abspath(a[0]) if os.path.isfile(os.path.join(a[0], "project.json")) else os.path.join(HOME, "projects", a[0]))
if P and not os.path.isfile(f"{P}/project.json"): sys.exit("not a Studio project folder or id: " + a[0])
FINAL = "--final" in a
def rd(f, d=None):
    try: return json.load(open(f, encoding="utf-8"))
    except (OSError, ValueError): return d
PV = rd(f"{P}/preview.json", {}) if P else {}
PV = PV if isinstance(PV, dict) else {}
vid = opt("--video") or PV.get("video") or "review/preview_720.mp4"
if not LOOSE and not os.path.isabs(vid) and (os.path.exists(os.path.join(P, vid)) or not os.path.exists(vid)): vid = os.path.join(P, vid)     # the project's file first: a build folder has its own review/preview_720.mp4
if LOOSE and "--video" not in a: sys.exit("with - give the file: studio_qa.py - --video <file>")
OUT = opt("--out") or (None if LOOSE else f"{P}/review/{'qa_final' if FINAL else 'qa'}.json")
checks = []
def add(id, label, status, detail, t=None):
    c = {"id": id, "label": label, "status": status, "detail": detail}
    if t is not None: c["t"] = round(float(t), 2)
    checks.append(c)
clock = lambda t: f"{int(t // 60)}:{t % 60:04.1f}"

def finish():
    order = {"pass": 0, "warn": 1, "fail": 2}; worst = max((order[c["status"]] for c in checks), default=0)
    res = {"at": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime()), "video": os.path.relpath(vid, P) if P and vid.startswith(P + "/") else vid,
           "status": ["pass", "warn", "fail"][worst], "checks": checks}
    if OUT:
        os.makedirs(os.path.dirname(os.path.abspath(OUT)), exist_ok=True); t = f"{OUT}.{os.getpid()}.tmp"
        with open(t, "w", encoding="utf-8") as f: json.dump(res, f, indent=1, ensure_ascii=False)
        os.replace(t, OUT)
    if "--json" in a: print(json.dumps(res, indent=1, ensure_ascii=False))
    else:
        for c in checks: print(f"{c['status'].upper():4} {c['label']}: {c['detail']}" + (f"  (at {clock(c['t'])})" if "t" in c else ""))
        print(f"QA {res['status'].upper()}" + (f" -> {OUT}" if OUT else ""))
    sys.exit(1 if worst == 2 else 0)

if not os.path.isfile(vid) or os.path.getsize(vid) == 0: add("file", "The video", "fail", f"There is no video at {vid}."); finish()
try: r = subprocess.run(["ffprobe", "-v", "error", "-show_streams", "-show_format", "-of", "json", vid], capture_output=True, text=True)
except OSError as e: print(f"ffprobe didn't run ({e}): brew install ffmpeg", file=sys.stderr); sys.exit(2)
try: J = json.loads(r.stdout or "{}")
except ValueError: J = {}
S = J.get("streams") or []; VS = next((s for s in S if s.get("codec_type") == "video"), None); AS = next((s for s in S if s.get("codec_type") == "audio"), None)
if r.returncode or not VS: add("file", "The video", "fail", "It won't open as a video: " + ((r.stderr or "no picture in it").strip().splitlines() or [""])[-1][-160:]); finish()
num = lambda x, d=0.0: (lambda v: v if v == v else d)(float(x)) if x not in (None, "N/A", "") else d
DUR = num((J.get("format") or {}).get("duration")); VD = num(VS.get("duration"), DUR); AD = num(AS.get("duration"), DUR) if AS else 0.0
W, H = int(VS.get("width") or 0), int(VS.get("height") or 0)
add("file", "The video", "pass", f"{W}x{H}, {VD:.2f} s, {VS.get('codec_name')}" + (f" + {AS.get('codec_name')}" if AS else ""))

# ---- picture size: the shape the style expects, a normal size
CAT = rd(os.path.join(HERE, "..", "catalog", "catalog.json"), {}) or {}
C = rd(f"{P}/choices.json", {}) if P else {}; C = C if isinstance(C, dict) else {}
M = rd(f"{P}/media.json", {}) if P else {}; M = M if isinstance(M, dict) else {}
Sug = rd(f"{P}/suggest.json", {}) if P else {}; Sug = Sug if isinstance(Sug, dict) else {}
sid = C.get("style") or ((Sug.get("recommended") or [{}])[0].get("style") if isinstance(Sug.get("recommended"), list) else None)
if sid and str(sid).startswith("my-style"):
    st = rd(os.path.expanduser(f"~/.claude/skills/{sid}/studio-style.json"), {}) or {}; sid = st.get("base") or sid
STYLE = next((s for s in CAT.get("styles", []) if s.get("id") == sid), {})
kind, asp = STYLE.get("kind"), STYLE.get("aspect")
want = "9:16" if asp == "9:16" or (kind == "reel" and not asp) else "16:9" if asp == "16:9" or kind == "long" else None
if kind == "caption" and STYLE.get("id") == "ear-to-ear-captions": want = M.get("aspect") or want                                    # captions on the recording's own shape
try:                                                                       # AURAi: horizontal footage on a wide-ready short-form template is a 16:9 edit
    sys.path.insert(0, os.path.dirname(os.path.abspath(__file__))); from edit_frame import frame as _ef
    if P and want == "9:16" and _ef(P) == "16:9": want = "16:9"
except Exception: pass
rot = next((abs(int(float(x.get("rotation", 0)))) for x in VS.get("side_data_list") or [] if "rotation" in x), 0)
if rot in (90, 270): W, H = H, W
shape = "9:16" if H > W else "16:9" if W > H else "1:1"; short = min(W, H)
if want and abs((W / H if W > H else H / W) - 16 / 9) > 0.02: add("size", "Picture size", "fail", f"{W}x{H} isn't {want}, the shape of this style.")
elif want and shape != want: add("size", "Picture size", "fail", f"{W}x{H} is {shape}, but this style is {want}.")
elif W % 2 or H % 2: add("size", "Picture size", "warn", f"{W}x{H}: an odd size. Some apps won't play it.")
elif short < 540: add("size", "Picture size", "warn", f"{W}x{H} is very small.")
elif FINAL and short < 1080: add("size", "Picture size", "fail", f"{W}x{H}: a final should be 1080 or bigger.")
elif VS.get("pix_fmt") not in ("yuv420p", "yuvj420p"): add("size", "Picture size", "warn", f"{W}x{H}, but {VS.get('pix_fmt')}: a browser may not play this. Render 8-bit yuv420p.")
elif VS.get("codec_name") not in ("h264", "hevc"): add("size", "Picture size", "warn", f"{W}x{H}, but {VS.get('codec_name')}: a browser may not play this.")
else: add("size", "Picture size", "pass", f"{W}x{H}" + (f", {want}" if want else ""))
# ---- footage shape (the owner 2026-11-20: "if its horizontal we gotta edit that way, not try to make it vertical"): a short-form or
# caption template's edit has the recording's own shape. Wide footage cropped to a 9:16 reel (or the reverse) is a fail, whatever
# the template: make the template build on the footage's frame (its catalog "wideFootage", edit_frame.py) instead.
# the owner's test: does the build crop or zoom the creator's recording to fit the frame? A cut-out-only template (catalog
# "cutoutOnly": background removed, creator placed on a built scene) does not, so it keeps its 9:16 and this check skips it.
fa = M.get("aspect") if M.get("aspect") in ("16:9", "9:16") else None
if fa and kind != "long" and asp != "16:9" and not STYLE.get("cutoutOnly") and shape in ("16:9", "9:16"):
    if shape != fa: add("footage", "Footage shape", "fail", f"The recording is {fa} but this edit is {shape} ({W}x{H}): "
                       + ("horizontal footage was cropped to a vertical reel" if fa == "16:9" else "vertical footage was turned into a wide edit")
                       + f". The edit keeps the footage's shape: {STYLE.get('name', sid) or 'this template'} has to build on a {fa} frame"
                       + (" (it has no wide build yet: catalog wideFootage)" if fa == "16:9" and not STYLE.get("wideFootage") else "") + ".")
    else: add("footage", "Footage shape", "pass", f"{shape}, the recording's own shape")

# ---- B-roll shape (the owner 2026-11-21: "if the footage is vertical, we gota do evertyign vertical, if its horizon, we gotta do that way.
# dont mix up cuz it destroy the frame"): every B-roll clip the edit places (visuals.json picks, the engine's B-roll list, the cut
# pieces in the build) FILLS the frame. the owner 2026-11-29 ("Yes, crop to fit"): a clip of the other shape is fine once it is cropped to fill;
# a cut piece that would show boxed (bars) or over a blurred copy of itself (not cropped to the frame's shape) is the fail.
if P:
    try:
        sys.path.insert(0, os.path.dirname(os.path.abspath(__file__))); import shape as _shape
        _fr, _bad = _shape.check(P)
        _names = list(dict.fromkeys(f"{os.path.basename(b['clip'])} ({_shape.say(b['clip_shape'])})" for b in _bad))
        if _bad: add("broll-shape", "B-roll shape", "fail", f"BOXED B-ROLL: {', '.join(_names[:6])}{' and more' if len(_names) > 6 else ''}. "
                     f"The edit is {_shape.say(_fr)}: re-cut each with cut_broll.py so it is cropped to fill the frame (never bars or a blurred copy).")
        elif _fr: add("broll-shape", "B-roll shape", "pass", f"every B-roll piece fills the {_shape.say(_fr)} frame")
    except Exception as e:
        add("broll-shape", "B-roll shape", "warn", f"could not check the B-roll's shape: {e}")

# ---- animations made for their lines (the owner 2026-11-20: "not just limited to a set library ... alling with the temaple style
# rule"): every scene in the project's custom-scenes.json is in the composition behind the render, and its checks are clean
CS = (rd(f"{P}/custom-scenes.json", {}) or {}).get("scenes") if P else None
if CS:
    try:
        for _ag in [os.path.join(os.environ.get("CLYP_HOME", "/nonexistent"), "aura-ui", "tools"),
                    os.path.join(os.path.dirname(HERE), "..", "..", "..", "aura-ui", "tools"), "@@CLYP_HOME@@/aura-ui/tools"]:
            if os.path.exists(os.path.join(_ag, "custom_scenes.py")):
                sys.path.insert(0, os.path.abspath(_ag)); break
        import live_graphics as _lg, custom_scenes as _cs
        _d = _lg.comp_dir(P); _h = open(os.path.join(_d, "index.html"), encoding="utf-8").read() if _d else ""
        miss = [x.get("id") for x in CS if isinstance(x, dict) and f'id="{x.get("id")}"' not in _h]
        _S, _w = _cs.scenes(P); _look = _cs.look_of(P, _d, _cs.BLOCK.sub("", _h)) if _d else None
        for _sc in _S:
            _hh, _jj = _cs.fill(P, None, _sc, W, H, _cs.words(P, _d), _w); _cs.checks(P, _sc, _hh, _jj, _cs.code(P, _sc.get("js"))[0], _w); _cs.style_checks(_sc, _hh, _jj, _look, _w)
        if not miss and not _w and _d:                                   # played frame by frame: no word on what it draws, nothing over it
            _fm = os.path.join(os.path.dirname(_cs.__file__), "custom_frames.mjs")
            try:
                _r = subprocess.run(["node", _fm, _d], capture_output=True, text=True, timeout=300)
                if _r.returncode == 1:
                    _w = [l for l in _r.stdout.splitlines() if l.startswith("WORDS ON CUSTOM")][:4] or ["words touch a custom scene"]
            except Exception as _e:
                _w = []; add("custom-frames", "Made-for-the-line animations, frame by frame", "warn", f"could not play them: {_e}")
        if miss: add("custom", "Made-for-the-line animations", "fail", f"{', '.join(map(str, miss))} not in the composition this render came from: run aura-ui/tools/live_graphics.py <project> after the build, then render again")
        elif _w: add("custom", "Made-for-the-line animations", "fail", "; ".join(_w[:4]))
        else: add("custom", "Made-for-the-line animations", "pass", f"{len(CS)} in the edit, in the template's own style")
    except Exception as e:
        add("custom", "Made-for-the-line animations", "warn", f"could not check them: {e}")

# ---- sound: one pass over the audio
RAW = STYLE.get("voice") == "raw" or (C.get("sound") or {}).get("voiceRaw") is True if isinstance(C.get("sound"), dict) else STYLE.get("voice") == "raw"
if not AS: add("sound", "Sound", "fail", "This video has no sound track.")
else:
    p = subprocess.run(["ffmpeg", "-nostdin", "-hide_banner", "-nostats", "-i", vid, "-map", "0:a:0", "-af", "ebur128=peak=true:framelog=quiet,astats=metadata=0:measure_perchannel=none,silencedetect=n=-48dB:d=2.5", "-f", "null", "-"], capture_output=True, text=True)
    t = p.stderr; sm = t[t.rfind("Summary:"):] if "Summary:" in t else ""
    grab = lambda rx, d=None, src=None: (lambda m: float(m.group(1)) if m and m.group(1) not in ("inf", "-inf", "nan") else d)(re.search(rx, sm if src is None else src))
    I, TP, PK, PC, FF = grab(r"I:\s+(-?[\d.]+|-?inf)\s+LUFS", -99.0), grab(r"Peak:\s+(-?[\d.]+|-?inf)\s+dBFS", -99.0), grab(r"Overall.*?Peak level dB:\s*(-?[\d.]+|-?inf)", -99.0, t[t.rfind("Overall"):] if "Overall" in t else ""), grab(r"Peak count:\s*([\d.]+)", 0.0, t[t.rfind("Overall"):] if "Overall" in t else ""), grab(r"Flat factor:\s*([\d.]+)", 0.0, t[t.rfind("Overall"):] if "Overall" in t else "")
    if I < -55 or TP < -55: add("sound", "Sound", "fail", "The sound track is silent.")
    else:
        add("sound", "Sound", "pass", f"{I:.1f} LUFS, peaks {TP:.1f} dBTP")
        if I < -24 and not RAW: add("loudness", "Loudness", "fail" if I < -32 else "warn", f"{I:.1f} LUFS is quiet: speech should be near -16.")
        elif I > -11: add("loudness", "Loudness", "warn", f"{I:.1f} LUFS is loud: speech should be near -16.")
        elif RAW: add("loudness", "Loudness", "pass", f"{I:.1f} LUFS, the recording's own level (not levelled)")
        else: add("loudness", "Loudness", "pass", f"{I:.1f} LUFS")
        hard = PK >= -0.05 and (FF >= 1 or PC >= 50)                       # flat tops at full scale: real clipping, not one lucky peak
        if hard: add("clipping", "Clipping", "fail", f"The sound hits full scale {int(PC)} times and is squashed flat there. Turn it down and mix again.")
        elif TP >= 1.0: add("clipping", "Clipping", "fail", f"Peaks reach {TP:+.1f} dBTP, well over full scale: it will distort. Turn it down and mix again.")
        elif TP > 0.0: add("clipping", "Clipping", "warn", f"Peaks reach {TP:+.1f} dBTP, over full scale. Phones can distort it.")
        else: add("clipping", "Clipping", "pass", f"Peaks stay at {TP:.1f} dBTP")
        gaps = [(float(s), float(e)) for s, e in re.findall(r"silence_start:\s*(-?[\d.]+).*?silence_end:\s*(-?[\d.]+)", t, re.S)]
        ends = re.findall(r"silence_start:\s*(-?[\d.]+)(?![\s\S]*silence_end)", t)
        if ends: gaps.append((float(ends[-1]), AD or DUR))
        if gaps: s, e = max(gaps, key=lambda g: g[1] - g[0]); add("quiet", "Quiet stretches", "warn", f"{len(gaps)} stretch{'es' if len(gaps) > 1 else ''} with no sound, the longest {e - s:.1f} s.", max(s, 0))
        else: add("quiet", "Quiet stretches", "pass", "No dead air")

# ---- picture: black and frozen, on a small copy so a long video stays quick
f = subprocess.run(["ffmpeg", "-nostdin", "-hide_banner", "-nostats", "-i", vid, "-map", "0:v:0", "-vf", "fps=15,scale=320:-2:flags=bilinear,blackdetect=d=0.13:pic_th=0.998:pix_th=0.07,freezedetect=n=-58dB:d=1.2", "-f", "null", "-"], capture_output=True, text=True).stderr
blacks = [(float(s), float(e)) for s, e in re.findall(r"black_start:(-?[\d.]+)\s+black_end:(-?[\d.]+)", f)]
b0 = next((b for b in blacks if b[0] <= 0.1), None); mids = [b for b in blacks if b is not b0 and b[1] - b[0] >= 0.5 and b[1] < VD - 0.6]
if b0 and b0[1] - b0[0] >= 0.3: add("black", "Black frames", "fail", f"The video opens on {b0[1] - b0[0]:.1f} s of black.", 0)
elif mids: s, e = max(mids, key=lambda b: b[1] - b[0]); add("black", "Black frames", "fail" if e - s >= 1.5 else "warn", f"{e - s:.1f} s of black in the middle.", s)
elif blacks and blacks[-1][1] - blacks[-1][0] >= 2 and blacks[-1][1] >= VD - 0.6: add("black", "Black frames", "warn", f"It ends on {blacks[-1][1] - blacks[-1][0]:.1f} s of black.", blacks[-1][0])
else: add("black", "Black frames", "pass", "None" if not blacks else "Only a short fade")
fs = [float(x) for x in re.findall(r"lavfi\.freezedetect\.freeze_start:\s*(-?[\d.]+)", f)]; fe = [float(x) for x in re.findall(r"lavfi\.freezedetect\.freeze_end:\s*(-?[\d.]+)", f)]
fr = [(s, fe[i] if i < len(fe) else VD) for i, s in enumerate(fs)]
fr = [(s, e) for s, e in fr if not any(bs <= s + 0.3 and e <= be + 0.3 for bs, be in blacks)]     # a black stretch is reported above
def flat(t):
    """How much of the frame at t is one plain colour: near 1 = a card, low = a photo or the camera (raw grey pixels, no numpy)."""
    px = subprocess.run(["ffmpeg", "-nostdin", "-v", "error", "-ss", f"{t:.2f}", "-i", vid, "-frames:v", "1", "-vf", "scale=120:-2,format=gray", "-f", "rawvideo", "-"], capture_output=True).stdout
    if not px: return 0.0
    n = [0] * 256
    for b in px: n[b] += 1
    return max(sum(n[max(0, i - 3): i + 4]) for i in range(256)) / len(px)
if fr:
    worst, why = None, 0
    for s, e in sorted(fr, key=lambda x: x[1] - x[0], reverse=True)[:6]:         # the worst kind first: a stuck camera beats a longer held card
        n = e - s; cam = flat((s + e) / 2) < 0.5; lvl = 2 if n >= 8 or (cam and n >= 3) else 1
        if lvl > why: worst, why = (s, e, cam), lvl
    s, e, cam = worst; n = e - s
    add("frozen", "Frozen picture", "fail" if why == 2 else "warn", f"The picture doesn't move for {n:.1f} s" + (" on what looks like the camera or a photo" if cam else " on a plain card") + (f" ({len(fr)} stretches)" if len(fr) > 1 else "") + ". Look at it: a held card is fine, a stuck camera isn't.", s)
else: add("frozen", "Frozen picture", "pass", "The picture keeps moving")

# ---- length: picture against sound, and against the locked cut
if AS:
    gap = abs(VD - AD)
    if gap > 0.5: add("sync", "Picture and sound", "fail", f"The picture runs {VD:.2f} s and the sound {AD:.2f} s.")
    elif gap > 0.25: add("sync", "Picture and sound", "warn", f"The picture runs {VD:.2f} s and the sound {AD:.2f} s.")
    else: add("sync", "Picture and sound", "pass", f"They end together ({gap:.2f} s apart)")
keeps = (rd(f"{P}/work/edl_seconds.json", {}) or {}).get("keeps") if P else None
wants = opt("--length")
if "--no-cut" in a: keeps = wants = None
L = float(wants) if wants else sum(e - s for s, e in keeps) if keeps else None
if L:
    C0 = (rd(f"{P}/choices.json", {}) or {}) if P else {}; CAT0 = rd(os.path.join(HERE, "..", "catalog", "catalog.json"), {}) or {}; tail = next((float(s.get("tail") or 0) for s in CAT0.get("styles", []) if s.get("id") == C0.get("style")), 0.0)      # catalog "tail": a closing card the template holds past the cut on purpose
    gap = VD - L
    if 0 < gap <= tail: gap = 0
    if abs(gap) > 0.5: add("length", "Length", "fail", f"{VD:.2f} s, but the cut is {L:.2f} s: {abs(gap):.2f} s too {'long' if gap > 0 else 'short'}.")
    elif abs(gap) > 0.2: add("length", "Length", "warn", f"{VD:.2f} s, the cut is {L:.2f} s: {abs(gap):.2f} s {'over' if gap > 0 else 'short'}.")
    else: add("length", "Length", "pass", f"{VD:.2f} s, the cut is {L:.2f} s")
COPIES = [a[i + 1] for i, x in enumerate(a[:-1]) if x == "--copy"]
def voice_of(f):
    """(channels, LUFS as it plays) of a file: mono counts as both ears."""
    try: ch = int((subprocess.run(["ffprobe", "-v", "error", "-select_streams", "a:0", "-show_entries", "stream=channels", "-of", "csv=p=0", f], capture_output=True, text=True).stdout.split() or ["0"])[0])
    except ValueError: ch = 0
    if not ch: return 0, None
    t = subprocess.run(["ffmpeg", "-nostdin", "-hide_banner", "-nostats", "-i", f, "-map", "0:a:0", "-af", ("pan=stereo|c0=c0|c1=c0," if ch == 1 else "") + "ebur128=framelog=quiet", "-f", "null", "-"], capture_output=True, text=True).stderr
    m = re.findall(r"I:\s+(-?[\d.]+)\s+LUFS", t); return ch, float(m[-1]) if m else None
if FINAL and not LOOSE and VS:
    ch0, lu0 = voice_of(vid); off = []
    for c_ in COPIES:
        ch, lu = voice_of(c_); n_ = os.path.basename(c_)
        if not os.path.exists(c_): off.append(f"{n_} is missing")
        elif ch != ch0: off.append(f"{n_} has {ch} channel{'s' if ch != 1 else ''}, the final has {ch0}")
        elif lu is not None and lu0 is not None and abs(lu - lu0) > 1.0: off.append(f"{n_} plays at {lu:.1f} LUFS, the final at {lu0:.1f}")
    # anything else beside the final with its name: an unfinished render a creator could pick up by mistake
    d_ = os.path.dirname(vid); st_ = re.split(r" - | \(", os.path.splitext(os.path.basename(vid))[0])[0]; ex_ = rd(f"{P}/exports.json", {}) or {}; L_ = {os.path.realpath(str(x.get("path"))) for x in ex_.get("files") or [] if isinstance(x, dict) and x.get("path")} | {os.path.realpath(vid)} | {os.path.realpath(c) for c in COPIES}
    stray = sorted(f for f in os.listdir(d_) if f.lower().endswith(".mp4") and f.startswith(st_) and os.path.realpath(os.path.join(d_, f)) not in L_ and not f.startswith("cut_master")) if d_ and os.path.isdir(d_) else []
    if stray: off.append("not part of the delivery but sitting beside it: " + ", ".join(stray) + " (delete it, or finish it and list it in exports.json)")
    if COPIES or stray: add("copies", "Delivered copies", "warn" if off else "pass", "; ".join(off) if off else f"{len(COPIES)} checked: same channels and level as the final")
if P and not opt("--out", "").rsplit("/", 1)[-1].startswith("qa_") or P and FINAL:      # a trial version's QA has its own events: edit-done checks those
    sys.path.insert(0, HERE); import edit_check
    res = edit_check.check_all(P); bad = [w for _, st, w in res if st == "warn"]
    if bad: add("edits", "Direct edits", "warn", "Not in the render yet: " + " | ".join(bad))
    elif any(st == "ok" for _, st, _w in res): add("edits", "Direct edits", "pass", "Every one the events can show is in the render")
    C_ = rd(f"{P}/choices.json", {}) or {}; sd_ = C_.get("sound") if isinstance(C_.get("sound"), dict) else {}; want = dict(sd_.get("mix") if isinstance(sd_.get("mix"), dict) else {})
    for x in edit_check.items(P):
        if x.get("kind") == "mix" and x.get("status") in ("sent", "done") and isinstance(x.get("to"), dict): want.update(x["to"])
    want = {k: v for k, v in want.items() if k in ("music", "sfx", "duck") and isinstance(v, (int, float)) and not isinstance(v, bool) and v}      # the voice is studio_finish.py's, and it never skips it
    if sd_.get("music") is False: want = {k: v for k, v in want.items() if k == "sfx"}
    if sd_.get("sfx") == "off": want.pop("sfx", None)
    got = (rd(f"{P}/review/mix_applied.json", {}) or {}).get("mix") or {}; miss = {k: v for k, v in want.items() if float(got.get(k) or 0) != float(v)}
    kid = C_.get("brandKit") if isinstance(C_.get("brandKit"), str) and C_.get("brandKit") else "default"; root_ = os.path.expanduser(os.environ.get("CREATOR_PROFILE_DIR", "~/.claude/creator-profile"))
    kit_ = rd(f"{root_}/brand-kits/{kid}/kit.json", {}) or {}; cat_ = rd(os.path.join(HERE, "..", "catalog", "catalog.json"), {}) or {}; own_ = next((s.get("watermarkOwn") for s in cat_.get("styles", []) if s.get("id") == C_.get("style")), False)
    if (kit_.get("watermark") or {}).get("on") and not (kid == "default" and own_) and not os.path.exists(f"{P}/review/watermark.json"): add("watermark", "Watermark", "warn", "This brand kit's watermark is on and no mark step ran: set STUDIO_PROJECT on the style's render, or run add_watermark.py before the music.")
    try:                                                                   # Clyp: the caption the creator picked on The look is in the render (aura-ui/tools/caption_layer.py)
        _cl = next((os.path.join(d_, "aura-ui", "tools", "caption_layer.py") for d_ in (os.environ.get("CLYP_HOME") or "", os.path.join(HERE, "..", "..", "..", ".."), os.path.join(HERE, "..", "..", ".."))
                    if d_ and os.path.isfile(os.path.join(d_, "aura-ui", "tools", "caption_layer.py"))), None)
        if _cl:
            import importlib.util; _sp = importlib.util.spec_from_file_location("clyp_caption_layer", _cl); CL = importlib.util.module_from_spec(_sp); _sp.loader.exec_module(CL)
            _p, _d, _lk, _st = CL.pick(P); _rec = rd(f"{P}/review/captions.json", {}) or {}
            _nm = lambda i: next((c.get("name") for c in cat_.get("captionStyles", []) if c.get("id") == i), i)
            if _p and _rec.get("style") != _p:
                add("captions", "Picked captions", "fail", f"The creator picked {_nm(_p)} captions on The look, but this render " + (f"has {_nm(_rec.get('style'))}" if _rec.get("style") else f"has the template's own ({_nm(_d)})")
                    + ". Build the template with its captions off and lay the picked ones on: aura-ui/tools/caption_layer.py inject (a HyperFrames build) or burn.")
            elif _p: add("captions", "Picked captions", "pass", f"{_nm(_p)}, as picked on The look ({_rec.get('by')})")
    except Exception as _e: add("captions", "Picked captions", "warn", f"couldn't check the picked captions: {_e}")
    try:                                                                   # Clyp (the owner 2026-11-19: "hide them all"): no caption while a graphic with words is up
        if _cl and hasattr(CL, "over"):
            import contextlib, io as _io
            with contextlib.redirect_stdout(_io.StringIO()): _rp = CL.over(P, PV.get("build"), quiet=True)
            if _rp:
                (_c0, _c1, _ct, *_), _g0, _g1, _gt, _gid = _rp[0]
                add("caption-over-graphic", "Captions over a word graphic", "fail", f"CAPTION OVER WORD GRAPHIC: {len(_rp)} caption(s) on screen while a graphic with words is up, first \"{_ct[:40]}\" at {clock(_c0)} over {_gid} (\"{_gt[:50]}\"). "
                    "No caption while a slide, card or animated text with words shows: caption_layer.py inject / burn hide the layer for those stretches (a skill-made layer: make it from caption_layer.py words, then burn --mov); a template's own captions: hide them there.", _c0)
            else: add("caption-over-graphic", "Captions over a word graphic", "pass", "no caption while a graphic with words is up")
    except Exception as _e: add("caption-over-graphic", "Captions over a word graphic", "warn", f"couldn't check captions against the graphics: {_e}")
    if miss: add("mix", "Sound mix", "warn", "The creator chose " + ", ".join(f"{k} {v:g} dB" for k, v in miss.items()) + ", and no mix step applied it: run the style's mix step with STUDIO_PROJECT=<this project> (the long-form styles: the project's \"studio\" link).")
finish()
