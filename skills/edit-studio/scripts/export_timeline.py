#!/usr/bin/env python3
"""export_timeline.py <project_dir> <out_dir> [--premiere] [--resolve] [--fcpx] [--capcut] [--srt] [--graphics <overlay.mov>] [--music <file> [--music-start S]]
                     [--shape 9:16|source] [--tc auto|source|none] [--camera layers|source]

Editable timelines of the locked cut, so the edit can be finished in another editor:
  --premiere   <title>.xml     Final Cut Pro 7 XML: File > Import in Premiere Pro (also opens in DaVinci Resolve)
  --resolve    <title>.fcpxml  FCPXML 1.10: File > Import > Timeline in DaVinci Resolve (also Final Cut Pro)
  --fcpx       <title>.fcpxml  the same FCPXML 1.10, with a Final Cut Pro read-me: File > Import > XML in Final Cut Pro 10.6 or later
  --capcut     <title> - clean cut.mp4 + captions .srt (+ the graphics layer if given). CapCut has no timeline import
               that works reliably, so it gets the finished cut (in play order, in sync, framed like the reel, faces hidden),
               the captions and the graphics as a separate layer.
  --srt        <title>.srt     captions from the kept words (2-4 words a line), on the cut's clock, with the creator's sent caption edits in: a caption-text or caption-lines edit is one cue of their words at the speaker's timing, a removed caption is gone, a moved one moves
Shape: a reel style (catalog kind "reel", the default) gets a 1080x1920 timeline; a long-form style (kind "long") keeps the
recording's shape. --shape 9:16 or --shape source forces it.
Layout (reels): which stretches are split screen or full-screen animation comes from the build's own record when it has one
(review/events.json: the build adds "layout": "split" | "anim" | "full" to its "panel" / "animation" events, one event per
stretch, t0/t1 in seconds on the cut's clock; studio_timeline.py ignores the key), else the preview's blocks
(review/timeline.json "sections"), else the plan (visuals.json slots' "layout"). Split stretches put the camera in the bottom
half with a through edit on V1 where one starts or ends (an edge within 3 frames of a cut moves to that cut); split and
full-screen-animation stretches are marked on the timeline where V1 switches. With no layout record at all, V1 stays full
screen and the read-me says so.
V1's camera (--camera, default: the layers whenever they can be used):
  layers  a reel whose footage studio_media.py has made for THIS cut (manifest "cut" = this edl.json, every frame there):
          cam_full.mp4, and cam_split.mp4 in the split-screen stretches, already framed on the face, upright, steady and SDR, i.e.
          exactly what the reel shows, and A1 the cut's sound from cut_master.mp4. They are copied next to the timeline
          ("<title> - camera.mp4", an instant clone on APFS; "<title> - camera, split screen.mp4", cam_split in the bottom half of
          a full 1080x1920 frame, black above, so no editor has to move or scale anything; "<title> - voice.m4a"), because
          studio_media.py makes its own files again when the cut changes. Faces hidden on the Faces stage are hidden in those
          copies (faces.py apply --layer). They are already cut: a clip can be shortened but not dragged open.
  source  the ORIGINAL recording, one clip per keep, framed on the face like cam_full.mp4 (its manifest "crops", else
          faces.crop_box; Premiere: Basic Motion scale + centre; FCPXML: fill + position) and, in split stretches, like cam_split.mp4
          trimmed at the middle (Premiere: Crop; FCPXML: trim): nothing re-encoded and every cut can be dragged open. When faces are
          hidden on the Faces stage, V1 points at "<title> - camera, faces hidden.mov", a copy of the recording on its own clock with
          those faces hidden (faces.py apply --timeline source), made upright, at a steady frame rate and in SDR first when the
          recording needs it (phone footage); when the cut uses under 70% of the recording everything more than 3 s from the cut is
          black, so it is quick to make. A1 is the recording's own sound. Long-form timelines always use this.
Also: V2 the real B-roll and images picked in the Studio (visuals.json + the user's swaps + edits.json: a sent or done slot-remove, a remove or move on a B-roll or picture, slot-media and slot-add all apply here by themselves, so an export agrees with the video whether or not visuals.json was updated; slot times are on the cut's clock;
graphic slots are only mock-ups of what the style builds, so they come in on V3 instead; picture only, their own sound left
out), V3 the graphics layer (--graphics: a transparent render of the style's animations, e.g. HyperFrames with a transparent
background; copied into the export folder as "<title> - graphics.mov", which V3 and the CapCut read-me use), A2 music
(--music). Each editor also gets a read-me.
Timecode (FCPXML, source camera): a QuickTime timecode track (tmcd, e.g. DJI cameras) sets the clips' source times, as Final Cut
and Resolve read it. Sony's embedded timecode is left out, the way Final Cut ignores it. --tc source uses any timecode tag, --tc none none.
Needs: work/edl.json (or edl_seconds.json) and work/cut_words.json from `studio_cut.py --final`. If a camera copy can't be made
(faces.py or ffmpeg fails), it stops with one plain line and exit 1 before writing any timeline: fix that and run it again."""
import hashlib, json, os, re, shutil, subprocess, sys, urllib.parse
def _proj(x):            # a project folder, or its id under $STUDIO_HOME/projects (as studio_state.py takes)
    p = os.path.abspath(x)
    if not os.path.isfile(os.path.join(p, "project.json")) and re.fullmatch(r"[\w-]+", x):
        q = os.path.join(os.path.expanduser(os.environ.get("STUDIO_HOME", "~/edit-studio")), "projects", x)
        if os.path.isfile(os.path.join(q, "project.json")): return q
    return p
from fractions import Fraction
from xml.sax.saxutils import escape, quoteattr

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
P = _proj(sys.argv[1]); OUT = os.path.abspath(sys.argv[2]); A = sys.argv[3:]; os.makedirs(OUT, exist_ok=True)
opt = lambda k, d=None: A[A.index(k) + 1] if k in A else d
FCPX = "--fcpx" in A; XMLOUT = "--resolve" in A or FCPX               # Final Cut Pro and Resolve read the same FCPXML
TL = "--premiere" in A or XMLOUT                                     # any editable timeline asked for
rd = lambda f, d=None: json.load(open(f)) if os.path.exists(f) else d
for _f in ("project.json", "media.json", "work/edl_seconds.json", "work/cut_words.json"):    # a vlog, Screen + Camera or Clone build has no Studio cut to lay out
    if not os.path.isfile(f"{P}/{_f}"): print(f"Couldn't make an editable timeline: {P}/{_f} is missing. This edit wasn't cut by the Studio's rough cut (studio_cut.py --final), so export the MP4 instead.", file=sys.stderr); sys.exit(1)
proj = json.load(open(f"{P}/project.json")); M = json.load(open(f"{P}/media.json"))
K = json.load(open(f"{P}/work/edl_seconds.json"))["keeps"]; CW = json.load(open(f"{P}/work/cut_words.json"))
E = rd(f"{P}/work/edl.json")                                         # the same keeps in source frames (exact), in play order
CH = rd(f"{P}/choices.json", {}); VIS = rd(f"{P}/visuals.json", {"slots": []}); FJ = rd(f"{P}/faces.json", {}) or {}
SRC = proj["source"]; TITLE = re.sub(r'[\\/:*?"<>|]', "", proj.get("title") or proj["id"])
num, den = map(int, M["fps"].split("/")); FPS = Fraction(num, den); W, H = M["width"], M["height"]
FD = FPS.denominator * Fraction(1, FPS.numerator)                   # one frame, in seconds
TB = 1001 if den == 1001 else 1; TBASE = round(float(FPS))         # xmeml timebase (24 / 25 / 30 / 60) + NTSC flag
fr = lambda sec: int(round(sec * float(FPS)))                       # seconds -> frames
url = lambda p: "file://" + urllib.parse.quote(os.path.abspath(p))
TCMODE = opt("--tc", "auto")
mmss = lambda sec: f"{int(sec // 60)}:{int(sec % 60):02d}"
sys.path.insert(0, HERE)
try: from faces import crop_box, face_centre                        # the framing studio_media.py gives cam_full.mp4 and cam_split.mp4
except Exception:                                                    # an older faces.py without it: the same maths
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

def tc_seconds(tc, rate):
    """'01:02:03:04' (or ';' = drop frame) at the file's frame rate -> seconds from midnight, as a Fraction."""
    m = re.match(r"(\d+):(\d+):(\d+)([:;.,])(\d+)$", tc.strip())
    if not m or not rate: return Fraction(0)
    h, mi, s, sep, f = int(m.group(1)), int(m.group(2)), int(m.group(3)), m.group(4), int(m.group(5)); tb = round(float(rate))
    n = (h * 3600 + mi * 60 + s) * tb + f
    if sep != ":" and rate.denominator == 1001 and tb in (30, 60):                     # drop frame: 2 (or 4 at 59.94) frame numbers skipped each minute but every tenth
        mins = h * 60 + mi; n -= (tb // 15) * (mins - mins // 10)
    return n / rate
def probe(p):
    j = json.loads(subprocess.run(["ffprobe", "-v", "error", "-print_format", "json", "-show_streams", "-show_format", p], capture_output=True, text=True).stdout or "{}")
    S = j.get("streams", []); v = next((s for s in S if s["codec_type"] == "video" and s.get("codec_tag_string") != "[0][0][0][0]"), None) or next((s for s in S if s["codec_type"] == "video"), None)
    w, h = (int(v["width"]), int(v["height"])) if v else (0, 0)
    rot = 0
    for sd in (v or {}).get("side_data_list", []) or []:
        if "rotation" in sd: rot = int(float(sd["rotation"]))
    rot = rot or int(float(((v or {}).get("tags") or {}).get("rotate", 0) or 0))
    if rot % 180: w, h = h, w                                        # rotated phone/camera footage: the editors show it upright
    try: rate = Fraction(v["r_frame_rate"]) if v else None
    except (ValueError, ZeroDivisionError, KeyError): rate = None
    try: avg = Fraction(v["avg_frame_rate"]) if v else None
    except (ValueError, ZeroDivisionError, KeyError): avg = None
    tc, df = None, False                                             # start timecode: a tmcd track is what Final Cut and Resolve read
    for s in S:
        t = (s.get("tags") or {}).get("timecode")
        if t and (s.get("codec_tag_string") == "tmcd" or TCMODE == "source"): tc = t; break
    if not tc and TCMODE == "source": tc = (j.get("format", {}).get("tags") or {}).get("timecode")
    if tc: df = bool(re.search(r"[;.,]\d+$", tc))
    ext = p.lower().endswith((".png", ".jpg", ".jpeg", ".webp", ".heic", ".tif", ".tiff", ".gif"))
    return {"dur": float(j.get("format", {}).get("duration", 0) or 0) if not ext else 0.0, "w": w, "h": h, "video": bool(v), "still": ext,
            "audio": any(s["codec_type"] == "audio" for s in S), "rate": rate, "sr": next((int(s.get("sample_rate", 0) or 0) for s in S if s["codec_type"] == "audio"), 0) or 48000,
            "ch": next((int(s.get("channels", 0) or 0) for s in S if s["codec_type"] == "audio"), 0) or 2,   # the first sound track's channels
            "tc": tc_seconds(tc, rate) if tc and rate and TCMODE != "none" else Fraction(0), "tcText": tc if TCMODE != "none" else None, "df": df,
            "rot": rot, "vfr": bool(rate and avg and abs(rate - avg) / avg > Fraction(1, 100)), "hdr": (v or {}).get("color_transfer") in ("arib-std-b67", "smpte2084")}

# shape: the reel's 9:16 frame, or the recording's own shape for long-form styles ------------------------------------------
def style_kind():
    cat = json.load(open(os.path.join(HERE, "..", "catalog", "catalog.json"))); styles = {s["id"]: s for s in cat["styles"]}
    sid = CH.get("style") or ((rd(f"{P}/suggest.json", {}) or {}).get("recommended") or [{}])[0].get("style")
    sk = os.path.expanduser(os.environ.get("CLAUDE_SKILLS_DIR", "~/.claude/skills"))
    mine = rd(f"{sk}/{sid}/studio-style.json") if sid else None     # a saved style: its base style decides
    st = styles.get((mine or {}).get("base") or sid) or {}
    return "long" if st.get("aspect") == "16:9" else st.get("kind", "reel")      # a 16:9 caption template (Ear to Ear) keeps the recording's shape too
from edit_frame import frame as _edit_frame                                 # AURAi: horizontal footage on a wide-ready short-form template = 16:9
shape = opt("--shape") or ("source" if style_kind() == "long" or _edit_frame(P) == "16:9" else "9:16")
REEL = shape == "9:16"; SW, SH = (1080, 1920) if REEL else (W, H)
def manifest():
    """studio_media.py's manifest ("crops" = the part of the recording each camera layer shows, fractions of the upright frame)."""
    cfg = rd(f"{HOME}/config.json", {}) or {}; base = os.path.expanduser(cfg.get("media_dir") or "")
    return rd(os.path.join(base, proj["id"], "manifest.json") if base else f"{P}/media/manifest.json", {}) or {}
MAN = manifest(); CROPS = MAN.get("crops") or {}; FC = face_centre(FJ) or (0.5, 0.38)
def window(layer, w, h):
    """The part of the camera's w x h picture the reel shows in cam_full (9:16) or cam_split (9:8): studio_media's own crop once
    it has made that layer, else the same maths round the main face."""
    c = CROPS.get("cam_full_orig") if layer == "full" and CROPS.get("cam_full_orig") else CROPS.get("cam_" + layer)   # moved down (move_down.py): the recording itself isn't moved
    if isinstance(c, list) and len(c) == 4 and c[2] > 0 and c[3] > 0: return tuple(int(round(v * d)) for v, d in zip(c, (w, h, w, h)))
    return crop_box(w, h, 9 / 16 if layer == "full" else 9 / 8, *FC)
FULL, TOP, BOTTOM = (0, 0, SW, SH), (0, 0, SW, SH // 2), (0, SH // 2, SW, SH - SH // 2)    # the frame and its split-screen halves
def place(w, h, win=None, reg=FULL, crop=False, fit=False):
    """How a w x h picture sits in the SW x SH timeline so its win = (x, y, cw, ch) part covers reg = (x, y, w, h) of the frame
    (no win: the middle of the picture; fit: the whole picture inside the frame, for graphics). Returns (scale of its own size,
    dx, dy = its centre's offset from the frame's centre in timeline pixels, y down, crop = (left, top, right, bottom) in its own
    pixels, trimming whatever would spill out of reg, or None)."""
    if not w or not h: return 1.0, 0.0, 0.0, None
    if fit: return min(SW / w, SH / h), 0.0, 0.0, None
    rx, ry, rw, rh = reg; x, y, cw, ch = win or crop_box(w, h, rw / rh, 0.5, 0.5, 0.5)
    s = max(rw / cw, rh / ch); fill = max(SW / w, SH / h)
    if abs(s / fill - 1) < 2e-3: s = fill                            # within rounding of a plain fill (cam_full's even-pixel crop): use it
    dx = rx + rw / 2 - SW / 2 + (w / 2 - (x + cw / 2)) * s; dy = ry + rh / 2 - SH / 2 + (h / 2 - (y + ch / 2)) * s
    if not crop: return s, dx, dy, None
    vw, vh = rw / s, rh / s; vx, vy = x + cw / 2 - vw / 2, y + ch / 2 - vh / 2
    return s, dx, dy, (max(0.0, vx), max(0.0, vy), max(0.0, w - vx - vw), max(0.0, h - vy - vh))

# faces hidden on the Faces stage --------------------------------------------------------------------------------------------
hide = {k: v for k, v in (CH.get("faces") or {}).items() if v and v != "none"}
people = {p["id"]: p.get("label") or p["id"] for p in FJ.get("people", [])}
hide = {k: v for k, v in hide.items() if k in people}
written = []

# timeline pieces ------------------------------------------------------------
keeps = [list(map(int, k)) for k in E["keeps"]] if E and len(E.get("keeps", [])) == len(K) else [[fr(s), fr(e)] for s, e in K]
clips, t = [], 0                                                     # V1/A1: one clip per keep, frame-exact on the cut clock, in play order
for a, b in keeps:
    if b - a < 1: continue
    clips.append({"in": a, "out": b, "start": t, "end": t + (b - a)}); t += b - a
TOTAL = t
def layout_record():
    """The reel's layout on the cut clock, [(t0, t1, "full" | "split" | "anim")], and where it came from: the build's own record
    first (review/events.json events with a "layout"), then the preview's blocks (review/timeline.json "sections", which
    studio_timeline.py writes), then the plan (visuals.json slots' "layout"). ([], None) when there is no layout record at all."""
    def safe(f, d):
        try: return rd(f, d)
        except ValueError: return d
    ev = safe(f"{P}/review/events.json", []); ev = ev.get("events") if isinstance(ev, dict) else ev
    got = [(e.get("t0"), e.get("t1"), e["layout"]) for e in (ev if isinstance(ev, list) else []) if isinstance(e, dict) and e.get("layout") in ("full", "split", "anim")]
    if got: return got, "events.json"
    names = (("full-screen animation", "anim"), ("split screen", "split"), ("full screen", "full"))   # studio_timeline.py's block names
    for s in (safe(f"{P}/review/timeline.json", {}) or {}).get("sections") or []:
        lab = str(s.get("label", "")).lower() if isinstance(s, dict) else ""
        l = next((v for k, v in names if lab.startswith(k)), None)
        if l: got.append((s.get("t0"), s.get("t1"), l))
    if got: return got, "timeline.json"
    got = [(s.get("t0"), s.get("t1"), s["layout"]) for s in VIS.get("slots", []) if isinstance(s, dict) and s.get("layout") in ("full", "split", "anim")]
    return got, ("visuals.json" if got else None)
LAYOUT, LAYOUT_FROM = layout_record() if REEL else ([], None)
LAY = []                                                             # the split-screen and full-screen-animation stretches, cut-clock frames
for t0, t1, l in LAYOUT:
    try: a, b = max(0, fr(float(t0))), min(TOTAL, fr(float(t1)))
    except (TypeError, ValueError): continue
    if l in ("split", "anim") and b > a: LAY.append((a, b, l))
LAY.sort(); SPLIT = []
for a, b, l in LAY:                                                  # split stretches a few frames apart are one stretch
    if l != "split": continue
    if SPLIT and a - SPLIT[-1][1] < 6: SPLIT[-1][1] = max(SPLIT[-1][1], b)
    else: SPLIT.append([a, b])
edges = sorted({x for a, b in SPLIT for x in (a, b)})
v1 = []                                                              # V1/A1 pieces: a clip gets a through edit where a split stretch starts or ends
for c in clips:
    pts = [c["start"]] + [x for x in edges if c["start"] + 3 < x < c["end"] - 3] + [c["end"]]   # within 3 frames of a cut (3 included): that cut
    for p0, p1 in zip(pts, pts[1:]):
        if p1 > p0: v1.append({"in": c["in"] + p0 - c["start"], "out": c["in"] + p1 - c["start"], "start": p0, "end": p1, "split": any(a <= (p0 + p1) / 2 < b for a, b in SPLIT)})
MKS = []                                                             # the marked stretches, on the edges V1 really switches at
for p in v1:                                                         # split: each run of split-screen pieces
    if not p["split"]: continue
    if MKS and MKS[-1][1] == p["start"]: MKS[-1][1] = p["end"]
    else: MKS.append([p["start"], p["end"], "split"])
CUTS = sorted({x for c in clips for x in (c["start"], c["end"])})
def snap(x):                                                         # an edge within 3 frames of a cut is that cut (as for V1's pieces)
    n = min(CUTS, key=lambda c: abs(c - x)) if CUTS else x
    return n if abs(n - x) <= 3 else x
MKS = sorted(MKS + [[snap(a), snap(b), l] for a, b, l in LAY if l == "anim" and snap(b) > snap(a)])

# V1's camera ----------------------------------------------------------------------------------------------------------------
# A reel timeline uses studio_media.py's own camera layers when they are there for this cut: cam_full.mp4, and cam_split.mp4 in
# the split-screen stretches (already framed on the face, upright, steady and SDR: exactly what the reel shows), with the cut's
# sound from cut_master.mp4. Otherwise (a long-form timeline, layers not made yet or made for another cut, or --camera source)
# the original recording, framed with Scale/Position, which can also be dragged open at every cut.
CAMERA = opt("--camera", "auto")
def nframes(p):
    j = json.loads(subprocess.run(["ffprobe", "-v", "error", "-select_streams", "v:0", "-show_entries", "stream=nb_frames:format=duration", "-of", "json", p], capture_output=True, text=True).stdout or "{}")
    try: return int((j.get("streams") or [{}])[0].get("nb_frames"))
    except (TypeError, ValueError): return int(round(float((j.get("format") or {}).get("duration") or 0) * float(FPS)))
NEED = ["cut_master", "cam_full"] + (["cam_split"] if any(c["split"] for c in v1) else [])
FP = hashlib.sha1(json.dumps(E["keeps"]).encode()).hexdigest()[:12] if E else None
if not TL: WHY = "no editable timeline asked for"
elif not REEL: WHY = "a long-form timeline uses the recording itself"
elif CAMERA == "source": WHY = "--camera source"
elif not E or MAN.get("cut") != FP: WHY = "studio_media.py hasn't made the camera layers for this cut"
elif hide and not all((MAN.get("crops") or {}).get(k) for k in NEED if k != "cut_master"): WHY = "the camera layers have no framing record to hide faces in"
else:
    short = [k for k in NEED if not (MAN.get(k) and os.path.exists(MAN[k]) and nframes(MAN[k]) == TOTAL)]
    WHY = f"studio_media.py's {', '.join(short)} isn't there or doesn't hold every frame of the cut" if short else None
LAYERS = WHY is None
if CAMERA == "layers" and not LAYERS: print(f"note: V1 uses the recording, not the camera layers: {WHY}", flush=True)
CAM, BLACK, PAD, SP, CAMS, VOICE = SRC, False, 3, None, None, None   # BLACK: the faces-hidden copy is black more than PAD s from the cut
CPS = VP = None
TAG709 = ["-color_primaries", "bt709", "-color_trc", "bt709", "-colorspace", "bt709"]
def sdr_vf(v):
    """studio_media.py's HDR -> SDR Rec.709 filter for this video ("" when it can't say)."""
    r = subprocess.run([sys.executable, os.path.join(HERE, "studio_media.py"), "--sdr-vf", v], capture_output=True, text=True)
    out = r.stdout.strip().splitlines()
    return out[-1].strip() if r.returncode == 0 and out and "=" in out[-1] else ""
def must(cmd, what, then="No timeline was written: fix that and run the export again."):
    """Run a step that makes an export file. If it fails: its error, then one plain line saying what failed, and exit 1."""
    r = subprocess.run(cmd, stderr=subprocess.PIPE, text=True)
    if r.returncode:
        sys.stderr.write((r.stderr or "")[-1500:])
        why = ([l.strip() for l in (r.stderr or "").splitlines() if l.strip()] or ["it stopped without saying why"])[-1][-200:]
        sys.exit(f"Couldn't make {what}: {why}\n{then}")
def stamps(f):
    """{output folder: stamp} of the camera copies made for this project's exports, for folders whose copies are still there."""
    try: S = rd(f) or {}
    except ValueError: S = {}
    return {k: v for k, v in S.items() if k.startswith("/") and isinstance(v, dict) and all(os.path.exists(x) for x in v.get("files") or [])} if isinstance(S, dict) else {}
def colour_tags(p):
    """The video's colour tags as ffmpeg output options, so a re-encoded copy keeps them."""
    s = (json.loads(subprocess.run(["ffprobe", "-v", "error", "-select_streams", "v:0", "-show_entries", "stream=color_primaries,color_transfer,color_space,color_range",
                                    "-of", "json", p], capture_output=True, text=True).stdout or "{}").get("streams") or [{}])[0]
    return [x for k, o in (("color_primaries", "-color_primaries"), ("color_transfer", "-color_trc"), ("color_space", "-colorspace"), ("color_range", "-color_range"))
            if s.get(k) and s[k] not in ("unknown", "reserved") for x in (o, s[k])]
def pad_split(src, dst):
    """cam_split (1080x960) in the bottom half of a full 1080x1920 frame, black above, every frame kept: on V1 it then needs no
    move or scale in any editor (apps read Premiere's Basic Motion centre and Resolve's scaling differently)."""
    pr = probe(src); w, h = pr["w"] or SW, pr["h"] or SH // 2
    vf = ([] if (w, h) == (SW, SH // 2) else [f"scale={SW}:{SH // 2}:flags=lanczos"]) + [f"pad={SW}:{SH}:0:{SH // 2}:color=black", "format=yuv420p"]
    base = ["ffmpeg", "-v", "error", "-y", "-i", src, "-map", "0:v:0", "-an", "-vf", ",".join(vf)]; tail = colour_tags(src) + ["-movflags", "+faststart", dst]
    if subprocess.run(base + ["-c:v", "h264_videotoolbox", "-b:v", "24M", "-tag:v", "avc1"] + tail, stderr=subprocess.DEVNULL).returncode:
        must(base + ["-c:v", "libx264", "-preset", "medium", "-crf", "15"] + tail, "the split-screen camera")
if LAYERS:
    for c in v1: c["in"], c["out"] = c["start"], c["end"]           # the layers are on the cut's clock
    # the timeline gets its own copies next to it (an instant clone on APFS): studio_media.py makes its files again whenever the
    # cut changes, which would quietly change this timeline. Faces hidden on the Faces stage are hidden in these copies.
    names = {"cam_full": f"{TITLE} - camera.mp4", "cam_split": f"{TITLE} - camera, split screen.mp4"}
    files = {k: os.path.join(OUT, names[k]) for k in NEED if k in names}
    VOICE = os.path.join(OUT, f"{TITLE} - voice.m4a") if probe(MAN["cut_master"])["audio"] else None
    stampf = f"{P}/work/export_camera.json"; ST = stamps(stampf)   # one stamp per export folder: going back to an older folder reuses its copies
    stamp = {"cut": FP, "faces": hide, "boxes": os.path.getmtime(f"{P}/faces.json") if hide else None, "crops": MAN.get("crops"),
             "made": {k: os.path.getmtime(MAN[k]) for k in NEED}, "files": sorted(files.values()) + ([VOICE] if VOICE else []), "v": 2}
    if not (ST.get(OUT) == stamp and all(os.path.exists(f) for f in stamp["files"])):
        if hide: print(f"hiding {len(hide)} face(s) in the camera layers for the editable timelines...", flush=True)
        for k, dst in list(files.items()) + ([("voice", VOICE)] if VOICE else []):
            tmp = os.path.join(OUT, f".{os.getpid()}-{k}" + (".m4a" if k == "voice" else ".mp4")); tmp2 = os.path.join(OUT, f".{os.getpid()}-{k}-faces.mp4")
            label = {"voice": "the voice track", "cam_full": "the camera", "cam_split": "the split-screen camera"}[k] + (" with faces hidden" if hide and k != "voice" else "")
            try:
                if k == "voice":                                     # the cut's sound as it is in cut_master.mp4 (8 ms fades at each join)
                    base = ["ffmpeg", "-v", "error", "-y", "-i", MAN["cut_master"], "-map", "0:a:0", "-vn"]
                    if subprocess.run(base + ["-c:a", "copy", tmp], stderr=subprocess.DEVNULL).returncode: must(base + ["-c:a", "aac", "-b:a", "320k", tmp], label)
                else:
                    pic = MAN[k]
                    if hide:
                        pic = tmp2 if k == "cam_split" else tmp
                        must([sys.executable, os.path.join(HERE, "faces.py"), "apply", P, MAN[k], pic, "--layer", k[4:], "--timeline", "cut"], label)
                    if k == "cam_split": pad_split(pic, tmp)        # into the bottom half of the full frame
                    elif not hide and subprocess.run(["cp", "-c", pic, tmp], stderr=subprocess.DEVNULL).returncode: shutil.copyfile(pic, tmp)
                os.replace(tmp, dst)
            finally:
                for x in (tmp, tmp2):
                    if os.path.exists(x): os.remove(x)
        ST[OUT] = stamp; json.dump(ST, open(stampf, "w"))
    written += stamp["files"]
    CAM, CAMS = files["cam_full"], files.get("cam_split")
    CP = probe(CAM); CPS = probe(CAMS) if CAMS else None; VP = probe(VOICE) if VOICE else None
    CW_, CH_ = CP["w"] or SW, CP["h"] or SH
    TCS = Fraction(0)
    CAMFULL = place(CW_, CH_, (0, 0, CW_, CH_))                      # already the reel's 9:16 framing: nothing to move
    CAMSPLIT = (place(CPS["w"], CPS["h"], (0, 0, CPS["w"], CPS["h"]), FULL if CPS["w"] * SH == CPS["h"] * SW else BOTTOM)
                if CPS else None)                                    # padded to the full frame: nothing to move (a bare 9:8 copy: the bottom half)
else:
    if hide and TL:             # a copy of the recording with those faces hidden, on its own clock
        CAM = os.path.join(OUT, f"{TITLE} - camera, faces hidden.mov"); SP = probe(SRC); nf = fr(M["duration"]); pad = fr(PAD)
        rng = []                                                     # the stretches of the recording the cut uses, PAD s either side, in source order
        for a, b in sorted([list(map(int, k)) for k in E["keeps"]] if E else [[fr(s), fr(e)] for s, e in K]):
            a, b = max(0, a - pad), min(nf, b + pad)
            if rng and a <= rng[-1][1]: rng[-1][1] = max(rng[-1][1], b)
            elif b > a: rng.append([a, b])
        real = sum(b - a for a, b in rng); BLACK = real < 0.7 * nf  # mostly cut away: black out the rest, so the copy is quick to make
        pre = BLACK or SP["rot"] % 180 != 0 or SP["vfr"] or SP["hdr"]   # faces.py wants an upright, steady-rate, SDR picture: make one first
        stampf = f"{P}/work/faces_hidden.json"; ST = stamps(stampf)  # one stamp per export folder, as for the camera layers
        stamp = {"src": SRC, "faces": hide, "boxes": os.path.getmtime(f"{P}/faces.json"), "out": CAM, "black": rng if BLACK else None, "files": [CAM], "v": 3}
        if not (os.path.exists(CAM) and ST.get(OUT) == stamp):
            px = (SP["w"] or W) * (SP["h"] or H); n_real = real if BLACK else nf
            est = (n_real * px / 40e6 + (nf - n_real) * px / 400e6) * (1.3 if pre else 1)   # rough: about 40 megapixels a second
            print(f"hiding {len(hide)} face(s) in a copy of the recording for the editable timelines, " + (f"about {round(est / 60)} min" if est >= 90 else "under 2 min")
                  + (f" ({mmss(n_real / float(FPS))} of picture, the rest black)" if BLACK else "") + "...", flush=True)
            inp = None
            try:
                if pre:                                              # upright (ffmpeg turns rotated footage when it decodes), on the frame grid, SDR, gaps black
                    inp = os.path.join(OUT, f".{TITLE} - upright {os.getpid()}.mov"); sdr = sdr_vf(SRC) if SP["hdr"] else ""
                    vf = [f"fps={num}/{den}:start_time=0"] + ([sdr] if sdr else [])
                    if BLACK: vf.append("drawbox=x=0:y=0:w=iw:h=ih:color=black:t=fill:enable='not(" + "+".join(f"between(n,{a},{b - 1})" for a, b in rng) + ")'")
                    cmd = ["ffmpeg", "-v", "error", "-y", "-i", SRC, "-map", "0:v:0", "-map", "0:a:0?", "-vf", ",".join(vf + ["format=yuv420p"]),
                           "-r", f"{num}/{den}", "-c:v", "libx264", "-preset", "veryfast", "-crf", "14"] + (TAG709 if sdr else [])
                    if subprocess.run(cmd + ["-c:a", "copy", inp], stderr=subprocess.DEVNULL).returncode: must(cmd + ["-c:a", "pcm_s24le", inp], "an upright copy of the recording to hide faces in")
                must([sys.executable, os.path.join(HERE, "faces.py"), "apply", P, inp or SRC, CAM, "--timeline", "source"], "the recording with faces hidden")
            finally:
                if inp and os.path.exists(inp): os.remove(inp)
            ST[OUT] = stamp; json.dump(ST, open(stampf, "w"))
        written.append(CAM)
    CP = probe(CAM) if os.path.exists(CAM) else {"dur": M["duration"], "w": W, "h": H, "video": True, "audio": M.get("audio", True), "rate": FPS, "sr": 48000, "tc": Fraction(0), "tcText": None, "df": False, "still": False}
    CW_, CH_ = CP["w"] or W, CP["h"] or H
    TCS = CP["tc"]                                                   # the camera file's start timecode in seconds (0 when none)
    CAMFULL = place(CW_, CH_, window("full", CW_, CH_) if REEL else (0, 0, CW_, CH_))   # the camera, full screen like cam_full.mp4
    CAMSPLIT = place(CW_, CH_, window("split", CW_, CH_), BOTTOM, crop=True) if REEL else None   # the bottom half of a split screen, like cam_split.mp4
MARK = {"split": ("Split screen", "In the reel the graphic is on top and you are in the bottom half."),
        "anim": ("Full-screen animation", "In the reel the animation fills the screen and you are hidden.")}
V0 = str((((rd(f"{P}/preview.json", {}) or {}).get("versions") or [{}])[0] or {}).get("id") or "main")      # a trial version has its own cut: only the first version's edits belong to this timeline
EDS = sorted([x for x in (rd(f"{P}/edits.json", {}) or {}).get("items", []) if isinstance(x, dict) and x.get("status") in ("sent", "done") and str(x.get("version") or V0) == V0], key=lambda x: str(x.get("at") or ""))      # what the creator asked for and the video now carries; a failed or waiting edit isn't in it
VISUAL = ("broll", "b-roll", "image")
def live_slots():
    """visuals.json's slots with the direct edits applied, so V2 can't disagree with the video when a plan was changed and visuals.json wasn't. Each step is harmless when visuals.json already has it."""
    out = [dict(s) for s in VIS.get("slots", []) if isinstance(s, dict)]
    def near(f):                                                      # the slot behind a timeline element: within 0.5 s, as studio_timeline.py matches them
        if not isinstance(f, dict) or f.get("type") not in VISUAL or not isinstance(f.get("t0"), (int, float)): return None
        c = [s for s in out if s.get("kind") != "graphic" and abs(float(s.get("t0", -9)) - f["t0"]) < 0.5]
        return min(c, key=lambda s: abs(float(s["t0"]) - f["t0"])) if c else None
    def own(s, m):                                                    # their own file in a B-roll or picture slot
        if s.get("kind") == "graphic": return
        s["options"] = [{"src": m["src"], "in": m.get("start") or 0, "kind": "image" if m.get("kind") == "image" else "b-roll", "label": m.get("name") or os.path.basename(m["src"])}]; s["pick"] = 0; s["own"] = True
    for s in out:
        m = (CH.get("slotMedia") or {}).get(s.get("id"))
        if isinstance(m, dict) and m.get("src") and not m.get("off"): own(s, m)
    for x in EDS:
        k, to = x.get("kind"), x.get("to")
        if k == "slot-remove": out = [s for s in out if s.get("id") != x.get("target")]
        elif k == "remove" and near(x.get("from")): out.remove(near(x.get("from")))
        elif k == "move" and near(x.get("from")) and isinstance(to, dict): near(x.get("from")).update(t0=to.get("t0"), t1=to.get("t1"))
        elif k == "slot-media" and isinstance(to, dict) and to.get("src"):
            for s in out:
                if s.get("id") == x.get("target"): own(s, to)
        elif k == "slot-add" and isinstance(to, dict) and to.get("src") and to.get("kind") in ("broll", "image") and not any(abs(float(s.get("t0", -9)) - float(x.get("t") or 0)) < 0.5 and os.path.basename(str(((s.get("options") or [{}])[0] or {}).get("src"))) == os.path.basename(to["src"]) for s in out):
            out.append({"id": x.get("id"), "t0": x.get("t"), "t1": x.get("t1"), "kind": to["kind"], "pick": 0, "own": True, "options": [{"src": to["src"], "kind": "image" if to["kind"] == "image" else "b-roll", "label": to.get("name") or os.path.basename(to["src"])}]})
    return out
broll = []                                                           # V2: chosen B-roll (videos and stills), never a graphic slot's mock-up
for sl in live_slots():
    k = 0 if sl.get("own") else (CH.get("visuals") or {}).get(sl["id"], sl.get("pick", 0)); opts = sl.get("options") or []
    o = opts[k] if isinstance(k, int) and 0 <= k < len(opts) else None
    if not o or not o.get("src"): continue
    kind = o.get("kind") or sl.get("kind") or ("graphic" if o.get("html") else "b-roll")
    if kind == "graphic" or o.get("html"): continue                 # graphics are built by the style and come in on the graphics layer (V3)
    if sl.get("layer"): continue                                     # drawn by the style on its own graphics layer (e.g. Feed Native's pop-up pictures)
    f = o["src"] if o["src"].startswith("/") else os.path.join(P, o["src"])
    if os.path.exists(f) and fr(sl["t1"]) > fr(sl["t0"]):
        pr = probe(f); top = REEL and sl.get("layout") == "split"       # a split-screen slot: the B-roll fills the top half
        s0, e0 = fr(sl["t0"]), min(TOTAL, fr(sl["t1"]))
        if top: s0, e0 = snap(s0), snap(e0)                         # on the cut V1 switches at, so the top half is never empty
        broll.append({"file": f, "start": s0, "end": e0, "in": fr(o.get("in", 0)), "ins": float(o.get("in", 0) or 0), "pr": pr,
                      "name": o.get("label") or os.path.basename(f), "pl": place(pr["w"], pr["h"], None, TOP if top else FULL, crop=top)})
broll = [b for b in broll if b["end"] > b["start"]]
gfx = opt("--graphics"); music = opt("--music"); mstart = float(opt("--music-start", 0))
for what, f in (("graphics layer", gfx), ("music", music)):
    if f and not os.path.isfile(f): sys.exit(f"Couldn't find the {what}: {os.path.abspath(f)}\nNo timeline was written: fix that and run the export again.")
if gfx and (TL or "--capcut" in A):
    # the graphics layer goes in the export folder as "<title> - graphics.mov" (an instant clone on APFS), so the folder holds
    # everything V3 and the CapCut read-me name, and a new render of the graphics can't quietly change this export
    src_g = os.path.abspath(gfx); gfx = os.path.join(OUT, f"{TITLE} - graphics{os.path.splitext(src_g)[1].lower() or '.mov'}")
    if gfx != src_g and not (os.path.exists(gfx) and os.path.getsize(gfx) == os.path.getsize(src_g) and os.path.getmtime(gfx) >= os.path.getmtime(src_g)):
        tmp = os.path.join(OUT, f".{os.getpid()}-graphics{os.path.splitext(gfx)[1]}")
        try:
            if subprocess.run(["cp", "-c", src_g, tmp], stderr=subprocess.DEVNULL).returncode: shutil.copyfile(src_g, tmp)
            os.replace(tmp, gfx)
        finally:
            if os.path.exists(tmp): os.remove(tmp)
    written.append(gfx)
GP = probe(gfx) if gfx else None; MP = probe(music) if music else None

# captions (SRT) -----------------------------------------------------------------
def ts(sec): ms = int(round(sec * 1000)); return f"{ms // 3600000:02d}:{ms // 60000 % 60:02d}:{ms // 1000 % 60:02d},{ms % 1000:03d}"
def spoken():
    """The kept words with the creator's caption edits in. An edited caption becomes one cue of their words, at the speaker's timing."""
    W = [dict(w) for w in CW]
    for x in EDS:
        k, f, to = x.get("kind"), x.get("from") if isinstance(x.get("from"), dict) else {}, x.get("to")
        if not (k in ("caption-text", "caption-lines") or (k in ("remove", "move") and (f.get("type") == "caption" or str(x.get("target")).startswith("caption-")))): continue
        if k in ("caption-text", "caption-lines") and f.get("type", "caption") != "caption" and not str(x.get("target")).startswith("caption-"): continue      # a card or a heading: on the graphics layer, not a caption
        a, b = x.get("t", f.get("t0")), x.get("t1", f.get("t1"))
        if not isinstance(a, (int, float)) or not isinstance(b, (int, float)): continue
        i = [n for n, w in enumerate(W) if a - 0.03 <= (w["s"] + w["e"]) / 2 <= b + 0.03]; old = [W[n] for n in i]
        s, e = (old[0]["s"], old[-1]["e"]) if old else (a, b)
        txt = " ".join(w["w"] for w in old) if k == "move" else str(to or "").strip()
        if k == "move" and isinstance(to, dict): s, e = to.get("t0", s), to.get("t1", e)
        W = [w for n, w in enumerate(W) if n not in i]
        if k != "remove" and txt: W.append({"s": s, "e": e, "w": txt, "cue": True})
    return sorted(W, key=lambda w: w["s"])
def srt():
    lines, cur = [], []
    for w in spoken():                                               # cut_words.json is already in play order (moves applied)
        if w.get("cue"):
            if cur: lines.append(cur); cur = []
            lines.append([w]); continue
        cur.append(w)
        if len(cur) >= 4 or re.search(r"[.?!,]$", w["w"]) and len(cur) >= 2: lines.append(cur); cur = []
    if cur: lines.append(cur)
    out = []
    for i, l in enumerate(lines):
        end = max(l[-1]["e"], l[0]["s"] + 0.3)
        if i + 1 < len(lines): end = min(end, lines[i + 1][0]["s"])  # never overlap the next line (two captions on screen at once)
        out.append(f"{i + 1}\n{ts(l[0]['s'])} --> {ts(max(end, l[0]['s'] + 0.04))}\n{' '.join(x['w'] for x in l).strip()}\n")
    return "\n".join(out)
def write(name, text): f = os.path.join(OUT, name); open(f, "w").write(text); written.append(f)
if "--srt" in A or "--capcut" in A: write(f"{TITLE}.srt", srt())

# FCP 7 XML (Premiere) -----------------------------------------------------------
def rate(r=None):
    """xmeml <rate>: the sequence's, or frame rate r (a Fraction): its whole-number timebase + the NTSC flag (29.97 = 30 NTSC)."""
    if not r: return f"<rate><timebase>{TBASE}</timebase><ntsc>{'TRUE' if TB == 1001 else 'FALSE'}</ntsc></rate>"
    tb = max(1, round(float(r))); ntsc = r.denominator == 1001 or (abs(float(r) - tb) > 1e-3 and abs(float(r) * 1001 / 1000 - tb) < 1e-2)
    return f"<rate><timebase>{tb}</timebase><ntsc>{'TRUE' if ntsc else 'FALSE'}</ntsc></rate>"
def xfile(fid, path, dur_frames, pr, first=True, fps=None):
    """A <file>, described as it is: its own frame rate (fps, else the file's; the sequence's for sound files and stills), its
    length in its own frames (dur_frames, in the sequence's frames, when it has no rate or length of its own), its picture size
    and its real channel count and sample rate. The clipitem around it keeps its start/end/in/out on the sequence's clock."""
    if not first: return f'<file id="{fid}"/>'
    r = fps or (pr.get("rate") if pr.get("video") and not pr.get("still") else None)
    r = r if r and 1 <= r <= 240 else None                             # no rate, or one ffprobe can't really mean: the sequence's
    d = int(round(pr["dur"] * float(r))) if r and pr.get("dur") else dur_frames
    return (f'<file id="{fid}"><name>{escape(os.path.basename(path))}</name><pathurl>{escape(url(path))}</pathurl>{rate(r)}<duration>{d}</duration>'
            f'<media>{"<video><samplecharacteristics><width>%d</width><height>%d</height></samplecharacteristics></video>" % (pr["w"], pr["h"]) if pr.get("video") else ""}'
            f'{"<audio><samplecharacteristics><depth>16</depth><samplerate>%d</samplerate></samplecharacteristics><channelcount>%d</channelcount></audio>" % (pr.get("sr") or 48000, pr.get("ch") or 2) if pr.get("audio") else ""}'
            '</media></file>')
def motion(w, h, pl):
    """Basic Motion (+ Crop) for place() result pl. Scale in % of the clip's own size; centre = the clip's offset from the middle
    of the frame in timeline pixels, divided by the clip's own pixel size (Premiere's FCP 7 XML convention, y down); Crop in %
    of the clip's own width (left, right) and height (top, bottom)."""
    scale, dx, dy, cr = pl; out = ""
    if abs(scale - 1) >= 1e-4 or abs(dx) >= 0.5 or abs(dy) >= 0.5:
        out += ('<filter><effect><name>Basic Motion</name><effectid>basic</effectid><effectcategory>motion</effectcategory><effecttype>motion</effecttype><mediatype>video</mediatype>'
                f'<parameter authoringApp="PremierePro"><parameterid>scale</parameterid><name>Scale</name><valuemin>0</valuemin><valuemax>1000</valuemax><value>{scale * 100:.4f}</value></parameter>'
                f'<parameter authoringApp="PremierePro"><parameterid>center</parameterid><name>Center</name><value><horiz>{dx / (w or SW):.6f}</horiz><vert>{dy / (h or SH):.6f}</vert></value></parameter>'
                '</effect></filter>')
    if cr and w and h:
        out += ('<filter><effect><name>Crop</name><effectid>crop</effectid><effectcategory>motion</effectcategory><effecttype>motion</effecttype><mediatype>video</mediatype>'
                + "".join(f'<parameter authoringApp="PremierePro"><parameterid>{k}</parameterid><name>{k.title()}</name><valuemin>0</valuemin><valuemax>100</valuemax><value>{100 * v / d:.4f}</value></parameter>'
                          for k, v, d in (("left", cr[0], w), ("right", cr[2], w), ("top", cr[1], h), ("bottom", cr[3], h)))
                + '</effect></filter>')
    return out
def premiere():
    # V1's file for full-screen pieces and for split-screen ones (the camera layers: two files; the recording: one, moved and cropped)
    cam = {False: ("src", CAM, CP, motion(CW_, CH_, CAMFULL)),
           True: ("srcsplit", CAMS, CPS, motion(CPS["w"], CPS["h"], CAMSPLIT)) if CAMS else ("src", CAM, CP, motion(CW_, CH_, CAMSPLIT) if CAMSPLIT else "")}
    has_a = VOICE is not None if LAYERS else True
    vt, a1, seen = [], [], set()
    span = lambda c, d: f"<duration>{d}</duration>{rate()}<start>{c['start']}</start><end>{c['end']}</end><in>{c['in']}</in><out>{c['out']}</out>"
    for i, c in enumerate(v1):
        fid, path, pr, mot = cam[c["split"]]; d = fr(pr["dur"] or M["duration"])
        links = (f'<link><linkclipref>v1-{i}</linkclipref><mediatype>video</mediatype></link><link><linkclipref>a1-{i}</linkclipref><mediatype>audio</mediatype></link>' if has_a else "")
        vt.append(f'<clipitem id="v1-{i}"><name>{escape(os.path.basename(path) if LAYERS else TITLE)}</name><enabled>TRUE</enabled>{span(c, d)}{xfile(fid, path, d, pr, fid not in seen, FPS)}{mot}{links}</clipitem>')
        seen.add(fid)
        if not has_a: continue
        if LAYERS: ad = fr(VP["dur"]); af = xfile("voice", VOICE, ad, VP, "voice" not in seen); seen.add("voice")   # the cut's sound, its own file
        else: ad, af = d, '<file id="src"/>'                         # the recording's own sound
        a1.append(f'<clipitem id="a1-{i}"><name>{escape(TITLE)}</name><enabled>TRUE</enabled>{span(c, ad)}{af}<sourcetrack><mediatype>audio</mediatype><trackindex>1</trackindex></sourcetrack>{links}</clipitem>')
    v2 = []
    for i, b in enumerate(broll):
        still = b["pr"]["still"] or not b["pr"]["dur"]; d = fr(b["pr"]["dur"]) or (b["end"] - b["start"])
        v2.append(f'<clipitem id="v2-{i}"><name>{escape(b["name"])}</name><enabled>TRUE</enabled><duration>{max(d, b["end"] - b["start"])}</duration>{rate()}<start>{b["start"]}</start><end>{b["end"]}</end>'
                  f'<in>{0 if still else b["in"]}</in><out>{(b["end"] - b["start"]) if still else b["in"] + b["end"] - b["start"]}</out>{xfile(f"broll{i}", b["file"], max(d, b["end"] - b["start"]), b["pr"])}'
                  f'{motion(b["pr"]["w"], b["pr"]["h"], b["pl"])}</clipitem>')
    tracks_v = [f"<track>{''.join(vt)}</track>"] + ([f"<track>{''.join(v2)}</track>"] if v2 else [])
    if gfx: gd = fr(GP["dur"]); tracks_v.append(f'<track><clipitem id="v3-0"><name>Graphics</name><enabled>TRUE</enabled><duration>{gd}</duration>{rate()}<start>0</start><end>{min(TOTAL, gd)}</end><in>0</in><out>{min(TOTAL, gd)}</out>{xfile("gfx", gfx, gd, GP)}{motion(GP["w"], GP["h"], place(GP["w"], GP["h"], fit=True))}</clipitem></track>')
    tracks_a = [f"<track>{''.join(a1)}</track>"] if a1 else []
    if music: md = fr(MP["dur"]); tracks_a.append(f'<track><clipitem id="a2-0"><name>Music</name><enabled>TRUE</enabled><duration>{md}</duration>{rate()}<start>0</start><end>{min(TOTAL, fr(MP["dur"] - mstart))}</end><in>{fr(mstart)}</in><out>{fr(mstart) + min(TOTAL, fr(MP["dur"] - mstart))}</out>{xfile("music", music, md, MP)}</clipitem></track>')
    marks = "".join(f"<marker><name>{MARK[l][0]}</name><comment>{MARK[l][1]}</comment><in>{a}</in><out>{b}</out></marker>" for a, b, l in MKS)
    return ('<?xml version="1.0" encoding="UTF-8"?>\n<!DOCTYPE xmeml>\n<xmeml version="4"><sequence id="seq"><name>' + escape(TITLE + " - Studio cut") + f"</name><duration>{TOTAL}</duration>{rate()}{marks}"
            f'<media><video><format><samplecharacteristics>{rate()}<width>{SW}</width><height>{SH}</height><pixelaspectratio>square</pixelaspectratio></samplecharacteristics></format>{"".join(tracks_v)}</video>'
            f'<audio>{"".join(tracks_a)}</audio></media></sequence></xmeml>\n')
if "--premiere" in A: write(f"{TITLE}.xml", premiere())

# FCPXML 1.10 (DaVinci Resolve / Final Cut Pro) ----------------------------------
def rts(sec):                                                        # seconds (Fraction) -> rational FCPXML time
    sec = Fraction(sec)
    return "0s" if sec == 0 else (f"{sec.numerator}s" if sec.denominator == 1 else f"{sec.numerator}/{sec.denominator}s")
def rt(frames): return rts(frames * FD) if frames else "0s"         # timeline frames -> rational seconds (always on the frame grid)
def dstr(fd): return f"{fd.numerator}/{fd.denominator}s"
RATES = {"1001/24000s": "2398", "1/24s": "24", "1/25s": "25", "1001/30000s": "2997", "1/30s": "30", "1/50s": "50", "1001/60000s": "5994", "1/60s": "60"}
SIZES = {(1280, 720): "720p", (1920, 1080): "1080p", (3840, 2160): "2160p"}
def fcpxml():
    fmts, assets = {}, []
    def fmt(w, h, fd):                                                # one <format> per size + rate; Final Cut's own name only for its standard sizes
        key = (w, h, fd)
        if key not in fmts:
            i = f"r{len(fmts) + 1}"; nm = "FFVideoFormatRateUndefined" if fd is None else ("FFVideoFormat" + SIZES[(w, h)] + RATES[fd] if (w, h) in SIZES and fd in RATES else None)
            fmts[key] = (i, f'<format id="{i}"' + (f' name="{nm}"' if nm else "") + (f' frameDuration="{fd}"' if fd else "") + f' width="{w}" height="{h}"/>')
        return fmts[key][0]
    seqf = fmt(SW, SH, dstr(FD))
    def ffd(pr): return dstr(1 / pr["rate"]) if pr.get("rate") and pr["rate"] > 0 else dstr(FD)
    def own(pr, sec):                                                 # a time inside a file, on that file's own frame grid
        r = pr.get("rate") if pr.get("rate") and pr["rate"] > 0 else FPS; return rts(pr["tc"] + Fraction(round(sec * r)) / r)
    def look(w, h, pl, fit=False):                                    # trim, spatial conform, transform for place() result pl
        if not w or not h: return ""
        s, dx, dy, cr = pl; out = ""
        if cr: out += '<adjust-crop mode="trim"><trim-rect left="%.4f" top="%.4f" right="%.4f" bottom="%.4f"/></adjust-crop>' % tuple(100 * v / h for v in cr)   # % of the picture's height
        if fit or abs(w / h - SW / SH) < 1e-3: base = min(SW / w, SH / h)   # no adjust-conform = "fit"
        else: base = max(SW / w, SH / h); out += '<adjust-conform type="fill"/>'   # "fill" covers the frame like the reel does
        at = ([f'position="{dx / SH * 100 + 0.0:.4f} {-dy / SH * 100 + 0.0:.4f}"'] if abs(dx) >= 0.5 or abs(dy) >= 0.5 else []) + ([f'scale="{s / base:.5f} {s / base:.5f}"'] if abs(s / base - 1) > 2e-3 else [])
        return out + ("<adjust-transform " + " ".join(at) + "/>" if at else "")   # positions are % of the frame height, y up
    camf = fmt(CW_, CH_, ffd(CP)); tcf = "DF" if CP["df"] else "NDF"
    assets.append(f'<asset id="a1" name={quoteattr(os.path.basename(CAM))} start="{rts(TCS)}" duration="{rt(fr(CP["dur"] or M["duration"]))}" hasVideo="1" hasAudio="{1 if CP["audio"] else 0}" format="{camf}" videoSources="1"'
                  + (f' audioSources="1" audioChannels="{CP.get("ch") or 2}" audioRate="{CP["sr"]}"' if CP["audio"] else "") + f'><media-rep kind="original-media" src={quoteattr(url(CAM))}/></asset>')
    splitf = fmt(CPS["w"], CPS["h"], ffd(CPS)) if CAMS else None     # the camera layers: the split-screen camera and the cut's sound are files of their own
    if CAMS: assets.append(f'<asset id="as" name={quoteattr(os.path.basename(CAMS))} start="0s" duration="{rt(fr(CPS["dur"]))}" hasVideo="1" hasAudio="0" format="{splitf}" videoSources="1"><media-rep kind="original-media" src={quoteattr(url(CAMS))}/></asset>')
    if LAYERS and VOICE: assets.append(f'<asset id="av" name={quoteattr(os.path.basename(VOICE))} start="0s" duration="{rt(fr(VP["dur"]))}" hasVideo="0" hasAudio="1" audioSources="1" audioChannels="{VP["ch"]}" audioRate="{VP["sr"]}"><media-rep kind="original-media" src={quoteattr(url(VOICE))}/></asset>')
    extra, n = {}, 2
    for b in broll:
        if b["file"] not in extra:
            pr = b["pr"]; extra[b["file"]] = f"a{n}"
            if pr["still"]: assets.append(f'<asset id="a{n}" name={quoteattr(b["name"])} start="0s" duration="0s" hasVideo="1" format="{fmt(pr["w"], pr["h"], None)}" videoSources="1"><media-rep kind="original-media" src={quoteattr(url(b["file"]))}/></asset>')
            else: assets.append(f'<asset id="a{n}" name={quoteattr(b["name"])} start="{rts(pr["tc"])}" duration="{own(dict(pr, tc=0), pr["dur"])}" hasVideo="1" hasAudio="{1 if pr["audio"] else 0}" format="{fmt(pr["w"], pr["h"], ffd(pr))}" videoSources="1"'
                                + (f' audioSources="1" audioChannels="{pr["ch"]}" audioRate="{pr["sr"]}"' if pr["audio"] else "") + f'><media-rep kind="original-media" src={quoteattr(url(b["file"]))}/></asset>')
            n += 1
    if gfx: extra[gfx] = f"a{n}"; assets.append(f'<asset id="a{n}" name="Graphics" start="0s" duration="{own(dict(GP, tc=0), GP["dur"])}" hasVideo="1" hasAudio="0" format="{fmt(GP["w"] or SW, GP["h"] or SH, ffd(GP))}" videoSources="1"><media-rep kind="original-media" src={quoteattr(url(gfx))}/></asset>'); n += 1
    if music: extra[music] = f"a{n}"; assets.append(f'<asset id="a{n}" name="Music" start="0s" duration="{rt(fr(MP["dur"]))}" hasVideo="0" hasAudio="1" audioSources="1" audioChannels="{MP["ch"]}" audioRate="{MP["sr"]}"><media-rep kind="original-media" src={quoteattr(url(music))}/></asset>'); n += 1
    camlook = {False: look(CW_, CH_, CAMFULL), True: look(CPS["w"], CPS["h"], CAMSPLIT, fit=CPS["w"] == SW) if CAMS else look(CW_, CH_, CAMSPLIT) if CAMSPLIT else ""}   # fit: natural size in every app
    voice = LAYERS and VOICE is not None; mlane = -2 if voice else -1      # the cut's sound on lane -1 under each piece, the music below it
    spine = []
    for i, c in enumerate(v1):
        local = lambda frames: rts(TCS + frames * FD)                # a time inside this clip's source: anchored items are placed on it
        att = []
        if i == 0 and gfx: att.append(f'<asset-clip ref="{extra[gfx]}" lane="2" offset="{local(c["in"])}" start="0s" duration="{rt(min(TOTAL, fr(GP["dur"])))}" name="Graphics" format="{fmt(GP["w"] or SW, GP["h"] or SH, ffd(GP))}">{look(GP["w"], GP["h"], place(GP["w"], GP["h"], fit=True), fit=True)}</asset-clip>')
        if voice: att.append(f'<asset-clip ref="av" lane="-1" offset="{local(c["in"])}" start="{rt(c["start"])}" duration="{rt(c["end"] - c["start"])}" name="Voice"/>')
        if i == 0 and music: att.append(f'<asset-clip ref="{extra[music]}" lane="{mlane}" offset="{local(c["in"])}" start="{rt(fr(mstart))}" duration="{rt(min(TOTAL, fr(MP["dur"] - mstart)))}" name="Music"/>')
        for b in broll:                                               # attach B-roll to the clip it starts over, as lane 1
            if c["start"] <= b["start"] < c["end"]:
                off = local(c["in"] + (b["start"] - c["start"])); pr = b["pr"]; bl = look(pr["w"], pr["h"], b["pl"])
                if pr["still"]: att.append(f'<video ref="{extra[b["file"]]}" lane="1" offset="{off}" start="0s" duration="{rt(b["end"] - b["start"])}" name={quoteattr(b["name"])}>{bl}</video>')
                else:                                                 # its picture only, as on Premiere's V2: the B-roll's own sound stays out
                    mute = ' srcEnable="video"' if pr["audio"] else ""; vol = '<adjust-volume amount="-96dB"/>' if pr["audio"] else ""   # -96 dB too, for apps that ignore srcEnable
                    att.append(f'<asset-clip ref="{extra[b["file"]]}" lane="1" offset="{off}" start="{own(pr, b["ins"])}" duration="{rt(b["end"] - b["start"])}" name={quoteattr(b["name"])}{mute}>{bl}{vol}</asset-clip>')
        mk = [f'<marker start="{local(c["in"] + max(a, c["start"]) - c["start"])}" duration="{rt(min(b, c["end"]) - max(a, c["start"]))}" value="{MARK[l][0]}" note={quoteattr(MARK[l][1])}/>'
              for a, b, l in MKS if min(b, c["end"]) > max(a, c["start"])]   # each stretch is marked on every piece it covers
        sp = CAMS and c["split"]                                     # the camera layers: the split-screen camera file
        spine.append(f'<asset-clip ref="{"as" if sp else "a1"}" offset="{rt(c["start"])}" start="{local(c["in"])}" duration="{rt(c["end"] - c["start"])}" name={quoteattr(os.path.basename(CAMS if sp else CAM) if LAYERS else TITLE)} format="{splitf if sp else camf}" tcFormat="{tcf}">{camlook[c["split"]]}{"".join(att)}{"".join(mk)}</asset-clip>')
    return ('<?xml version="1.0" encoding="UTF-8"?>\n<!DOCTYPE fcpxml>\n<fcpxml version="1.10"><resources>' + "".join(v[1] for v in fmts.values()) + "".join(assets) + "</resources>"
            f'<library><event name={quoteattr(TITLE)}><project name={quoteattr(TITLE + " - Studio cut")}><sequence format="{seqf}" duration="{rt(TOTAL)}" tcStart="0s" tcFormat="{tcf}" audioLayout="stereo" audioRate="48k"><spine>{"".join(spine)}</spine></sequence></project></event></library></fcpxml>\n')
if XMLOUT: write(f"{TITLE}.fcpxml", fcpxml())

# read-me for the editable timelines ----------------------------------------------------------------------
facetxt = ", ".join(f"{people[k]} ({v.split(':')[0]})" for k, v in hide.items())
if TL:
    GV = "V3" if broll else "V2"                                     # the timeline has no empty track: with no B-roll the graphics layer sits straight above the camera
    L = ["Your cut as an editable timeline:"]
    if "--premiere" in A: L.append(f"  {TITLE}.xml: Premiere Pro, File > Import (DaVinci Resolve opens it too)")
    if "--resolve" in A: L.append(f"  {TITLE}.fcpxml: DaVinci Resolve, File > Import > Timeline (Final Cut Pro: File > Import > XML)")
    if FCPX and "--resolve" not in A: L.append(f"  {TITLE}.fcpxml: Final Cut Pro (10.6 or later), File > Import > XML. It opens as a new event with the project inside")
    L += ["", f"The timeline is {SW}x{SH}" + (" (9:16)." if REEL else ", the shape of your recording.")]
    if LAYERS:                                                       # studio_media's camera layers, copied next to the timeline
        L += ["V1 is the camera your reel was built from, already framed on your face:", f"  \"{os.path.basename(CAM)}\"" + (" (full screen)" if CAMS else "")]
        if CAMS: L.append(f"  \"{os.path.basename(CAMS)}\" (the split-screen parts)")
        L += ["One clip per take, in the order the video plays. These files are already cut, so a clip can be shortened but not",
              "dragged open: to bring back a word that was cut, ask Claude for this timeline on your original recording instead.",
              "Keep these files next to the timeline file."]
    else:
        L += ["V1 is your recording cut into one clip per take, in the order the video plays. Nothing is re-encoded,",
              "so you can drag any cut open to bring a word back."]
        if REEL and (abs(CAMFULL[1]) >= 0.5 or abs(CAMFULL[2]) >= 0.5):   # moved onto the face (a 9:16 recording is only scaled)
            L += ["Each clip is framed on your face the way the Studio framed it: change it in Premiere's Effect Controls > Motion",
                  "(Scale, Position) or in the Transform settings in Resolve and Final Cut."]
    if SPLIT and LAYERS:
        L += ["Split-screen parts (marked on the timeline) use the split-screen camera file: you in the bottom half of the frame and",
              "black above, so nothing needs moving; a clip is split where one starts or ends.",
              "The top half is for the graphic" + (f" on {GV}." if gfx else f": add the graphics layer on {GV} (ask Claude for it).")]
    elif SPLIT:
        L += ["Split-screen parts (marked on the timeline) have you in the bottom half, framed like the reel and trimmed at the middle",
              "(Effect Controls > Crop in Premiere, Crop > Trim in Final Cut and Resolve); a clip is split where one starts or ends.",
              "The top half is for the graphic" + (f" on {GV}." if gfx else f": add the graphics layer on {GV} (ask Claude for it).")]
    elif REEL and LAYOUT_FROM is None:
        L += ["The Studio has no record of which parts of this reel are split screen, so V1 is full screen all the way through.",
              "If your reel has split-screen parts, move the camera into the bottom half there."]
    if any(l == "anim" for a, b, l in MKS):
        L.append("Full-screen animation parts (marked) hide you in the reel" + (f": the graphics layer on {GV} covers them." if gfx else f": they need the graphics layer on {GV}."))
    if broll: L.append("V2 holds the B-roll you picked.")
    if gfx: L += [f"{GV} is the graphics layer, \"{os.path.basename(gfx)}\": captions, hook and animations on a transparent background.",
                  "Keep it next to the timeline file."]
    if LAYERS and not VOICE: L.append("There is no sound track" + (": A1 is the music." if music else "."))
    else: L.append("A1 is your voice" + (f" from the same cut (\"{os.path.basename(VOICE)}\")" if LAYERS else "") + (", A2 the music." if music else "."))
    if hide and LAYERS:
        L += ["", f"Faces: these camera files have {facetxt} hidden, so the faces you hid stay hidden."]
    elif hide and CAM != SRC:
        L += ["", f"Faces: the clips use \"{os.path.basename(CAM)}\", a copy of your recording with {facetxt} hidden,",
              "so the faces you hid stay hidden. Keep it next to the timeline file."]
        if BLACK: L += [f"To make it quicker it only holds the parts the cut uses and {PAD} seconds either side; the rest is black,",
                        f"so you can drag a cut open up to {PAD} seconds."]
        made = [x for x, on in (("turned upright", SP["rot"] % 180), ("in standard colour (SDR)", SP["hdr"])) if on] if SP else []
        if made: L.append("It is " + " and ".join(made) + ", like the Studio's own render.")
        L.append("Relinking the clips to the original recording brings the faces back" + (", and the parts that are black here." if BLACK else "."))
    if TCS and XMLOUT: L += ["", f"Timecode: the clips carry the camera's timecode, starting {CP['tcText']}."]
    if REEL and "--resolve" in A and not LAYERS:
        L += ["", "If the picture doesn't fill the frame in Resolve: File > Project Settings > Image Scaling > Input Scaling >",
              "Mismatched resolution files: Scale full frame with crop."]
    apps = [n for k, n in (("--premiere", "Premiere Pro"), ("--resolve", "DaVinci Resolve"), ("--fcpx", "Final Cut Pro")) if k in A]
    write(("Premiere Pro and DaVinci Resolve" if apps == ["Premiere Pro", "DaVinci Resolve"] else " and ".join(apps)) + " - read me.txt", "\n".join(L) + "\n")

# CapCut bundle -----------------------------------------------------------------
if "--capcut" in A:
    clean = os.path.join(OUT, f"{TITLE} - clean cut.mp4")             # cut_video: in play order, in sync, framed like the reel, faces hidden
    must([sys.executable, os.path.join(HERE, "cut_video.py"), P, clean] + (["--crop", "9:16"] if REEL else []) + (["--faces"] if hide else []), "the clean cut for CapCut",
         "The other export files are written: fix that and run it again with --capcut.")
    written.append(clean)                                            # the graphics layer is already in this folder (see --graphics above)
    write("CapCut - read me.txt", "Open CapCut, start a new project and import these files from this folder:\n"
          + f"  1. \"{os.path.basename(clean)}\" (your video, already cut" + (", 9:16, framed on your face" if REEL else "") + (f", with {facetxt} hidden" if hide else "") + ")\n"
          + ("     It is full screen all the way through: the reel's split-screen parts aren't split here.\n" if SPLIT else "")
          + f"  2. \"{TITLE}.srt\" (the captions): Text > Captions > Import captions (style them in CapCut)\n"
          + (f"  3. \"{os.path.basename(gfx)}\" (the graphics layer): drop it on the track above and set it to 'Screen' or keep its transparency\n" if gfx else "")
          + "Music and sound effects can be added in CapCut, or ask Claude for the mixed MP4 instead.\n")
print("\n".join(written)); print(f"timeline: {len(clips)} clips" + (f" ({len(v1)} pieces, {len(SPLIT)} split-screen stretches)" if SPLIT else "") + f", {len(broll)} B-roll, {TOTAL / float(FPS):.1f}s, {SW}x{SH}"
                               + (f", faces hidden: {facetxt}" + (" (black away from the cut)" if BLACK else "") if hide else ""))
if TL:
    print("V1 camera: " + ("studio_media.py's camera layers (copied next to the timeline)" if LAYERS else f"the original recording ({WHY})")
          + (f"; layout from {LAYOUT_FROM}" if LAYOUT_FROM else "; no layout record: full screen throughout" if REEL else ""))
