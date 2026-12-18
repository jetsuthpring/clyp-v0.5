#!/usr/bin/env python3
"""shape.py - B-roll keeps the edit's shape. One helper for every template, every B-roll picker and every build check.

the owner 2026-11-21: "if the footage is vertical, we gota do evertyign vertical, if its horizon, we gotta do that way. dont mix up
cuz it destroy the frame". the owner 2026-11-29 ("Yes, crop to fit" + "Yes, apply them"): B-roll of the other shape CAN be used, but it
always FILLS the frame: a wide clip in an upright (9:16) edit is cropped to 9:16, an upright clip in a wide (16:9) edit is cropped
to 16:9. Never letterboxed, pillarboxed, put over a blurred copy of itself, rotated or flipped. The crop follows the action (the
person or the thing that moves, focus()); with nothing standing out it takes the middle. A clip already in the edit's shape still
wins a tie (rankers score the other shape lower). Only B-roll is ever cropped: the creator's own recording keeps its shape.
The edit's shape is edit_frame.py's (the one rule the Studio uses: horizontal footage on a template that can edit wide is a 16:9
edit; a cut-out template stays 9:16).

  shape.py frame <project | build folder | any file inside one>   vertical | horizontal (or "unknown")
  shape.py clip <video or picture> ...                             the shape of each (from its pixels, rotation included)
  shape.py filter <vertical|horizontal|16:9|9:16|project> <file> ...   prints only the files of that shape
  shape.py crop <clip> <frame|project> [in s] [secs]              the ffmpeg crop that fills the frame, following the action
  shape.py check <Studio project | build folder> [--json]          BOXED B-ROLL lines for every cut B-roll piece in the build that
                                                                   does not fill the frame (another shape, bars, a blurred copy);
                                                                   other-shape source clips are fine (they get cropped); exits 1
                                                                   when there is one

From Python (any skill: the skills are siblings, so this file is <skills>/edit-studio/scripts/shape.py):
  sys.path.insert(0, os.path.join(<skills dir>, "edit-studio", "scripts")); import shape
  fr = shape.frame_shape(<path inside the build or project>)          # 'vertical' | 'horizontal' | None
  shape.clip_shape(path=..., w=..., h=..., thumb=...)                  # 'vertical' | 'horizontal' | 'square' | None
  shape.fits(clip, fr)                                                 # False only when both are known and differ (= needs a crop)
  shape.crop_filter(w, h, fr, cx, cy)                                  # "crop=W:H:X:Y" that fills fr (centred on cx, cy 0..1), or ""
  shape.focus(path, t_in, secs, vf="")                                 # (cx, cy) where the action is, (0.5, 0.5) when nothing stands out
  shape.fill_vf(path, w, h, fr, t_in, secs, vf="")                     # crop_filter at the action: the one call a cutter makes
"""
import glob, json, os, re, subprocess, sys

HERE = os.path.dirname(os.path.abspath(__file__))
VIDEO = (".mp4", ".mov", ".m4v", ".webm", ".mkv", ".avi", ".mts")
IMAGE = (".jpg", ".jpeg", ".png", ".webp", ".heic", ".gif")
_CACHE = {}


def of(w, h, rot=0):
    """'vertical' | 'horizontal' | 'square' from a width and height (a 90/270 rotation swaps them)."""
    try:
        w, h = float(w), float(h)
    except (TypeError, ValueError):
        return None
    if not w or not h:
        return None
    if abs(int(float(rot or 0))) % 180 == 90:
        w, h = h, w
    r = w / h
    return "horizontal" if r > 1.1 else "vertical" if r < 1 / 1.1 else "square"


def from_ratio(s):
    """'16:9' -> horizontal, '9:16' -> vertical, 'vertical'/'horizontal' unchanged."""
    s = str(s or "").strip().lower()
    if s in ("vertical", "horizontal", "square"):
        return s
    m = re.match(r"^(\d+(?:\.\d+)?)\s*[:x/]\s*(\d+(?:\.\d+)?)$", s)
    return of(m.group(1), m.group(2)) if m else None


def probe(path):
    """(width, height, rotation) of a video or picture, or None."""
    if not path or not os.path.isfile(path):
        return None
    try:
        key = (path, os.path.getmtime(path))
    except OSError:
        return None
    if key in _CACHE:
        return _CACHE[key]
    res = None
    try:
        j = json.loads(subprocess.run(["ffprobe", "-v", "error", "-select_streams", "v:0", "-show_entries",
                                       "stream=width,height:stream_tags=rotate:stream_side_data=rotation", "-of", "json", path],
                                      capture_output=True, text=True, timeout=30).stdout or "{}")
        s = (j.get("streams") or [{}])[0]
        rot = (s.get("tags") or {}).get("rotate") or next((d.get("rotation") for d in s.get("side_data_list") or [] if "rotation" in d), 0)
        if s.get("width") and s.get("height"):
            res = (int(s["width"]), int(s["height"]), int(float(rot or 0)))
    except (OSError, ValueError, subprocess.SubprocessError):
        res = None
    _CACHE[key] = res
    return res


def clip_shape(path=None, w=None, h=None, thumb=None, rot=0):
    """The clip's shape: its known size first, else its file, else its thumbnail (a library clip on Drive has only that)."""
    s = of(w, h, rot)
    if s:
        return s
    p = probe(path)
    if p:
        return of(*p)
    t = probe(thumb) if thumb else None     # a thumbnail is one frame of the clip (never pass a contact sheet here)
    return of(*t) if t else None


def fits(clip, frame):
    """True unless both shapes are known and differ (a square clip fits neither a wide nor an upright edit)."""
    return not (clip and frame) or clip == frame


# ------------------------------------------------------------------ crop to fill (the owner 2026-11-29)
RATIO = {"vertical": 9 / 16, "horizontal": 16 / 9}


def crop_filter(w, h, frame, cx=0.5, cy=0.5):
    """'crop=W:H:X:Y,' that turns a w x h picture into the frame's ratio (9:16 or 16:9), its window centred on (cx, cy) as far as
    the picture allows. "" when it already has the frame's shape or the frame is unknown. Even sizes (yuv420p)."""
    try:
        w, h = int(w), int(h)
    except (TypeError, ValueError):
        return ""
    r = RATIO.get(frame)
    if not r or not w or not h or of(w, h) == frame:
        return ""
    if w / h > r:                                  # too wide: keep the full height, take a slice of the width
        cw, ch = max(2, int(h * r) // 2 * 2), h // 2 * 2
    else:                                          # too tall: keep the full width, take a slice of the height
        cw, ch = w // 2 * 2, max(2, int(w / r) // 2 * 2)
    x = int(round(min(max(cx * w - cw / 2, 0), w - cw)))
    y = int(round(min(max(cy * h - ch / 2, 0), h - ch)))
    return f"crop={cw}:{ch}:{x}:{y},"


def _tracker():
    """The compiled Apple Vision face tool (faces_track.swift, built by faces.py), or None."""
    for d in (os.environ.get("STUDIO_HOME"), "~/.clyp-studio", "~/edit-studio"):
        if d:
            hits = sorted(glob.glob(os.path.join(os.path.expanduser(d), "bin", "faces_track-*")), key=os.path.getmtime)
            hits = [h for h in hits if not h.endswith(".tmp")]
            if hits:
                return hits[-1]
    try:
        sys.path.insert(0, HERE)
        import faces
        return faces.tracker()
    except Exception:
        return None


def _face(path, t_in, secs, vf=""):
    """(fx, fy, fh) 0..1 of the main face over the window (centre and height, Apple Vision on this Mac), or None."""
    try:
        import tempfile
        tool = _tracker()
        if not tool:
            return None
        with tempfile.TemporaryDirectory() as td:
            win = os.path.join(td, "w.mp4")
            subprocess.run(["ffmpeg", "-v", "error", "-y", "-ss", f"{max(0.0, float(t_in)):.3f}", "-i", path, "-t", f"{max(0.5, float(secs)):.3f}", "-an",
                            "-vf", f"{vf}scale='if(gt(iw,ih),640,-2)':'if(gt(iw,ih),-2,640)'", "-c:v", "libx264", "-preset", "ultrafast", "-crf", "28", win],
                           capture_output=True, timeout=90)
            if not os.path.isfile(win):
                return None
            subprocess.run([tool, win, td, "3"], capture_output=True, timeout=90)
            j = _rd(os.path.join(td, "faces_raw.json"), {}) or {}
        people = [q for q in j.get("people") or [] if (q.get("share") or 0) >= 0.3]
        if not people:
            return None
        bx = max(people, key=lambda q: (q.get("detections", 0), max((b[3] * b[4] for b in q.get("boxes") or [[0] * 5]), default=0)))["boxes"]
        xs = sorted(b[1] + b[3] / 2 for b in bx)
        ys = sorted(b[2] + b[4] / 2 for b in bx)
        hs = sorted(b[4] for b in bx)
        return round(xs[len(xs) // 2], 3), round(ys[len(ys) // 2], 3), round(hs[len(hs) // 2], 3)
    except Exception:
        return None


def focus(path, t_in=0.0, secs=3.0, vf=""):
    """(cx, cy) 0..1: the middle of what moves in the clip over this window (a person walking, a hand, a ball), from frame
    differences on a small grey copy; (0.5, 0.5) when the motion is spread out or there is none. vf = filters applied before
    (bars cropped, SDR), so the answer is in the same picture the crop is cut from. A clear face wins over motion: the window is
    centred on it, and on an upright clip cut to 16:9 the face sits a little above the middle so the head is never cut off."""
    fc = _face(path, t_in, secs, vf)
    if fc:
        p = probe(path)
        w, h = ((p[1], p[0]) if abs(p[2]) % 180 == 90 else (p[0], p[1])) if p else (16, 9)
        if h > w:                                   # upright clip -> a 16:9 slice of its height: the eyes 40% down the slice
            ch = min(1.0, (w / h) * 9 / 16)
            eyes = fc[1] - 0.2 * fc[2]              # Vision's box centre is about the nose; the eyes sit a fifth of the face higher
            return 0.5, round(min(1.0, max(0.0, eyes + 0.10 * ch)), 3)
        return fc[0], 0.5
    try:
        import numpy as np
        n = 10
        sw, sh = 96, 96
        raw = subprocess.run(["ffmpeg", "-v", "error", "-ss", f"{max(0.0, float(t_in)):.3f}", "-i", path, "-t", f"{max(0.5, float(secs)):.3f}",
                              "-vf", f"{vf}fps={n / max(0.5, float(secs)):.4f},scale={sw}:{sh},format=gray", "-f", "rawvideo", "-"],
                             capture_output=True, timeout=60).stdout
        f = np.frombuffer(raw, np.uint8)
        k = len(f) // (sw * sh)
        if k < 3:
            return 0.5, 0.5
        f = f[:k * sw * sh].reshape(k, sh, sw).astype(np.float32)
        m = np.abs(np.diff(f, axis=0)).sum(axis=0)
        m = np.where(m > np.percentile(m, 80), m, 0)            # only the parts that clearly move
        tot = m.sum()
        if tot < k * sw * sh * 0.4:                              # nothing moves enough to follow: the middle
            return 0.5, 0.5
        col, row = m.sum(axis=0) / tot, m.sum(axis=1) / tot
        xs, ys = (np.arange(sw) + 0.5) / sw, (np.arange(sh) + 0.5) / sh
        cx, cy = float((col * xs).sum()), float((row * ys).sum())
        sx, sy = float(np.sqrt((col * (xs - cx) ** 2).sum())), float(np.sqrt((row * (ys - cy) ** 2).sum()))
        # motion all over the picture (a shaky handheld shot, rain): the middle. A clear subject sits in a narrow band.
        cx = cx if sx < 0.24 else 0.5
        cy = cy if sy < 0.24 else 0.5
        # lean a little toward the middle so a crop never hugs an edge on a small movement
        return round(0.5 + (cx - 0.5) * 0.85, 3), round(0.5 + (cy - 0.5) * 0.85, 3)
    except Exception:
        return 0.5, 0.5


def fill_vf(path, w, h, frame, t_in=0.0, secs=3.0, vf=""):
    """The crop a cutter adds (after vf) so a B-roll piece fills the frame, centred on the action. "" when it already fits."""
    if not frame or of(w, h) == frame:
        return ""
    cx, cy = focus(path, t_in, secs, vf)
    return crop_filter(w, h, frame, cx, cy)


def _rd(f, d=None):
    try:
        return json.load(open(f))
    except (OSError, ValueError):
        return d


def _project_frame(d):
    """edit_frame.py's answer for a Studio project folder."""
    try:
        sys.path.insert(0, HERE)
        import edit_frame
        return from_ratio(edit_frame.frame(d))
    except Exception:
        m = _rd(os.path.join(d, "media.json"), {}) or {}
        return of(m.get("width"), m.get("height"), m.get("rotation"))


def _page_frame(d):
    f = os.path.join(d, "index.html")
    if not os.path.isfile(f):
        return None
    try:
        html = open(f, encoding="utf-8", errors="ignore").read(200000)
    except OSError:
        return None
    m = re.search(r'data-width="(\d+)"[^>]*data-height="(\d+)"', html)
    return of(m.group(1), m.group(2)) if m else None


def frame_shape(path=None):
    """The edit's shape for a build or project folder, or any file inside one: CLYP_FRAME / PSF_FRAME / EPR_FRAME (16:9 | 9:16),
    else the build page's own canvas or the Studio project's edit_frame.py (walking up from path), else STUDIO_PROJECT's."""
    for k in ("CLYP_FRAME", "PSF_FRAME", "EPR_FRAME"):
        s = from_ratio(os.environ.get(k))
        if s:
            return s
    d = os.path.abspath(path) if path else ""
    if d and not os.path.isdir(d):
        d = os.path.dirname(d)
    for _ in range(7):
        if not d or d == os.path.dirname(d):
            break
        if os.path.isfile(os.path.join(d, "choices.json")) and (os.path.isfile(os.path.join(d, "media.json")) or os.path.isfile(os.path.join(d, "project.json"))):
            return _project_frame(d)
        s = _page_frame(d)
        if s:
            return s
        d = os.path.dirname(d)
    sp = os.environ.get("STUDIO_PROJECT")
    if sp and os.path.isdir(sp):
        return _project_frame(sp)
    return None


def say(frame):
    return {"horizontal": "wide (16:9)", "vertical": "upright (9:16)", "square": "square"}.get(frame, "unknown")


# ------------------------------------------------------------------ the build check
def _placed(proj, build):
    """(where, clip path, thumb) for every B-roll clip the edit places."""
    out, seen = [], set()

    def add(where, src, thumb=None):
        if not src or not isinstance(src, str):
            return
        if not os.path.isabs(src) and build:
            src = os.path.join(build, src)
        if not src.lower().endswith(VIDEO) or (src, where) in seen:
            return
        b = os.path.basename(src).lower()
        if b.startswith(("cam", "proxy", "source", "footage", "preview", "final")) or "/media/reel/" in src:
            return
        seen.add((src, where)); out.append((where, src, thumb))

    if proj:
        v = _rd(os.path.join(proj, "visuals.json"), {}) or {}
        for s in (v.get("slots") or []) if isinstance(v, dict) else []:
            if str(s.get("kind", "")).replace("-", "").replace("_", "") not in ("broll", "video", "clip"):
                continue
            ops = s.get("options") or []
            i = s.get("pick", 0) if isinstance(s.get("pick"), int) else 0
            o = ops[i] if 0 <= i < len(ops) else (ops[0] if ops else {})
            if o.get("off") or s.get("off"):
                continue
            add(f"visuals {s.get('id', '?')} \"{(s.get('line') or s.get('label') or '')[:40]}\"", o.get("src"), o.get("thumb"))
        for f in glob.glob(os.path.join(proj, "work", "**", "*broll*.json"), recursive=True):
            j = _rd(f)
            for it in j if isinstance(j, list) else (j or {}).get("clips", []) if isinstance(j, dict) else []:
                if isinstance(it, dict) and it.get("fit") != "screen":
                    add(f"{os.path.relpath(f, proj)} {it.get('name', '')}", it.get("src") or it.get("path"), it.get("thumb"))
    if build:
        for f in sorted(glob.glob(os.path.join(build, "assets", "broll", "*"))):
            if f.lower().endswith(VIDEO) and not os.path.islink(os.path.dirname(f)):
                add(f"build assets/broll/{os.path.basename(f)}", f)
    return out


def _bars(src):
    """True when a cut piece shows black bars (a box around the picture) on its first seconds."""
    try:
        e = subprocess.run(["ffmpeg", "-v", "info", "-i", src, "-t", "2", "-vf", "cropdetect=16:2:0", "-f", "null", "-"],
                           capture_output=True, text=True, timeout=60).stderr
        m = re.findall(r"crop=(\d+):(\d+):(\d+):(\d+)", e)
        p = probe(src)
        if not m or not p:
            return False
        cw, ch, cx, cy = (int(v) for v in m[-1])
        w, h = (p[1], p[0]) if abs(p[2]) % 180 == 90 else (p[0], p[1])
        # real bars are even on both sides (a letterbox or pillarbox); a dark corner of a night shot is not
        side = cw < w * 0.92 and abs(cx - (w - cw - cx)) <= w * 0.04
        topb = ch < h * 0.92 and abs(cy - (h - ch - cy)) <= h * 0.04
        return (side or topb) and cw > w * 0.2 and ch > h * 0.2
    except Exception:
        return False


def check(target):
    """[{where, clip, clip_shape, frame, why}] for every cut B-roll piece in the build that does not fill the frame: another
    shape (the page would box it or sit it over a blurred copy) or black bars. Source clips of the other shape are fine now:
    the cutter crops them to fill (the owner 2026-11-29)."""
    target = os.path.abspath(target)
    proj = target if os.path.isfile(os.path.join(target, "choices.json")) else None
    build = None
    if proj:
        b = (_rd(os.path.join(proj, "preview.json"), {}) or {}).get("build")
        build = b if b and os.path.isdir(b) else None
    else:
        build = target
    fr = frame_shape(proj or build)
    bad = []
    for where, src, thumb in _placed(proj, build):
        if not where.startswith("build "):
            continue                       # a source clip: any shape is fine, the cut piece is what the viewer sees
        p = probe(src)
        cs = of(*p) if p else None
        if cs and fr and cs != fr:
            bad.append({"where": where, "clip": src, "clip_shape": cs, "frame": fr, "why": "not cropped"})
        elif p and _bars(src):
            bad.append({"where": where, "clip": src, "clip_shape": cs, "frame": fr, "why": "bars"})
    return fr, bad


def main(a):
    if not a or a[0] in ("-h", "--help"):
        sys.exit(__doc__)
    cmd, rest = a[0], a[1:]
    if cmd == "frame":
        print(frame_shape(rest[0] if rest else None) or "unknown")
    elif cmd == "clip":
        for f in rest:
            print(f"{clip_shape(path=f) or 'unknown':10s} {f}")
    elif cmd == "filter":
        fr = from_ratio(rest[0]) or frame_shape(rest[0])
        for f in rest[1:]:
            if fits(clip_shape(path=f), fr) and clip_shape(path=f):
                print(f)
    elif cmd == "crop":
        fr = from_ratio(rest[1]) or frame_shape(rest[1])
        p = probe(rest[0])
        w, h = ((p[1], p[0]) if abs(p[2]) % 180 == 90 else (p[0], p[1])) if p else (0, 0)
        t0 = float(rest[2]) if len(rest) > 2 else 0.0
        sc = float(rest[3]) if len(rest) > 3 else 3.0
        cx, cy = focus(rest[0], t0, sc)
        print(json.dumps({"clip": say(of(w, h)), "frame": say(fr), "focus": [cx, cy], "crop": crop_filter(w, h, fr, cx, cy).rstrip(",")}))
    elif cmd == "check":
        fr, bad = check(rest[0] if rest else ".")
        if "--json" in rest:
            print(json.dumps({"frame": fr, "wrong": bad}, indent=1))
        else:
            for b in bad:
                why = "shows black bars" if b["why"] == "bars" else f"is {say(b['clip_shape'])}, the edit is {say(b['frame'])}"
                print(f"BOXED B-ROLL {b['where']}: {os.path.basename(b['clip'])} {why}. Re-cut it with cut_broll.py so it is cropped"
                      f" to fill the {say(b['frame'])} frame (never bars or a blurred copy behind it).")
            print(f"PASS every B-roll piece fills the {say(fr)} frame" if not bad else f"{len(bad)} B-roll piece(s) that don't fill the frame")
        sys.exit(1 if bad else 0)
    else:
        sys.exit(__doc__)


if __name__ == "__main__":
    main(sys.argv[1:])
