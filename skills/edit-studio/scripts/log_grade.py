#!/usr/bin/env python3
"""log_grade.py: colour grade flat LOG footage before the cut (the owner 2026-11-20: "add the button for color grade if its d log raw
one that need to color grade ... make sure the CST change correctly and color grade well").

Runs with no one at the keyboard: ffmpeg + numpy only (no Resolve). Two steps, baked into one 3D LUT per shot:

  1. CST: the camera's log -> standard colour (Rec.709).
       DJI D-Log M (Osmo Pocket 3/4, Osmo Action 4/5, Mini 4/5 Pro, Air 3, Avata 2): DJI never published a D-Log M equation, so the
         correct conversion is DJI's OWN "D-Log M to Rec.709" LUT. Put it in library/luts/camera/ (any .cube whose name has
         DLogM / D-Log M in it) and it is used as the CST. Without it, a built-in curve is used (the D-Log white-paper curve, which
         puts 18% grey and black at the same codes as D-Log M, on Rec.709 primaries so colour is never pushed past the footage),
         and grade.json says so. Tested 2026-11-20 on Osmo Pocket 4 footage: Rec.709 primaries gave natural skin; Rec.2020
         and P3 pushed faces red, so the built-in curve keeps the footage's colour as Rec.709 (never more colour than shot).
       DJI D-Log (Mavic 3, Inspire, Ronin 4D): DJI's published D-Log / D-Gamut equations.
       Sony S-Log3 (S-Gamut3.Cine): Sony's published equations.
       Other flat log: the built-in D-Log M curve.
     Scene light -> screen: a soft highlight shoulder (bright skies keep detail instead of clipping) and the Rec.709 curve.
  2. the owner's approved look (the color-grade skill, approved 2026-10-14), measured on the converted frames of EACH shot:
       Layer 1: the footage's own colour and brightness (tone curve untouched from ~0.06 to ~0.82, faces keep their brightness),
         ~70% of the measured white-balance cast neutralised, only genuinely dark shots lifted, colour pulled toward one band but
         never above the converted footage, skin exactly its own colour, loud hues calmed, soft highlight roll-off, film blacks.
       Outdoor shots (sky in the top of the frame) use the outdoor layer instead: greens/grass never drained, haze toe, sky held.
       Layer 2: a gentle film layer (golden-cream highlights that never go white, olive shadows) with every pixel's brightness put
         back and chroma capped at Layer 1 x1.08: tone only, never brighter or more saturated.

  log_grade.py detect <video | project>        is it ungraded log? JSON. With a project, writes grade.json (status suggested /
                                               not-needed); never changes a project that is graded already.
  log_grade.py grade <project> [--profile auto|dlogm|dlog|slog3|flat] [--outdoor auto|all|none|1,3] [--force]
                                               grade the project's camera file: <project>/footage/graded/<name>-graded.mp4 becomes
                                               the source (project.json sourceBefore = the original, kept untouched), the playback
                                               copy and thumbnail are remade, grade/compare.jpg shows before | after.
  log_grade.py undo <project>                  back to the original camera file (the graded file stays on disk).
  log_grade.py folder <dir> [--also <mirror>] [--redo] [--profile ...] [--outdoor ...]
                                               the Sort footage tab's "Colour grade log clips": every ungraded log clip in a sorted
                                               folder is graded IN PLACE (same name, same folder; the log clip moves to
                                               "Log originals/", never deleted), the rest marked "no grade needed"; progress and the
                                               check marks in <dir>/.colour-grade.json; <dir>/.colour-grade.stop stops after the
                                               current clip.
  log_grade.py preview <video> <out.jpg> [--profile ...] [--outdoor ...]
                                               before | CST only | full grade, for 3 moments, without touching any project.
Progress for the app: grade.json {status, step, pct, error, fix}.
"""
import glob, hashlib, json, os, re, shutil, subprocess, sys, time
import numpy as np

np.seterr(divide="ignore", over="ignore", invalid="ignore")     # numpy 2 on macOS Accelerate warns on plain matmuls; values are clipped
HERE = os.path.dirname(os.path.abspath(__file__))
SKILL = os.path.dirname(HERE)
HOME = os.path.expanduser(os.environ.get("STUDIO_HOME", "~/edit-studio"))
L = np.array([0.2126, 0.7152, 0.0722])
GRID = 33


def _lib_dirs():
    """library/luts/camera next to the skills (Clyp layout: <root>/.claude/skills/edit-studio or <root>/skills/edit-studio)."""
    out, d = [], SKILL
    for _ in range(4):
        d = os.path.dirname(d)
        out.append(os.path.join(d, "library", "luts", "camera"))
    out.append(os.path.join(HOME, "luts", "camera"))
    out.append(os.path.expanduser("~/Library/Containers/com.blackmagic-design.DaVinciResolveLite/Data/Library/Application Support/LUT/DJI"))
    out.append("/Library/Application Support/Blackmagic Design/DaVinci Resolve/LUT/DJI")
    return out


# ---------------------------------------------------------------- probing and frames
def run(cmd, **kw):
    return subprocess.run(cmd, capture_output=True, text=True, **kw)


def probe(src):
    r = run(["ffprobe", "-v", "error", "-show_entries",
             "stream=index,codec_type,codec_name,width,height,pix_fmt,color_transfer,color_primaries,color_space,r_frame_rate,bit_rate,duration:"
             "stream_side_data=rotation:stream_tags=handler_name,rotate,encoder:format=duration,bit_rate:format_tags",
             "-of", "json", src])
    j = json.loads(r.stdout or "{}")
    vs = [s for s in j.get("streams", []) if s.get("codec_type") == "video" and s.get("codec_name") not in ("mjpeg", "png")]
    v = vs[0] if vs else {}
    w, h = int(v.get("width") or 0), int(v.get("height") or 0)
    rot = next((int(d["rotation"]) for d in v.get("side_data_list") or [] if "rotation" in d), int((v.get("tags") or {}).get("rotate", 0) or 0))
    if abs(rot) % 180 == 90:
        w, h = h, w
    fmt = j.get("format") or {}
    tags = {k.lower(): str(val) for k, val in (fmt.get("tags") or {}).items()}
    handlers = [str((s.get("tags") or {}).get("handler_name", "")) for s in j.get("streams", [])]
    pf = str(v.get("pix_fmt") or "")
    return dict(w=w, h=h, dur=float(fmt.get("duration") or 0), vdur=float(v.get("duration") or fmt.get("duration") or 0), pix=pf, bits=10 if re.search(r"10|12|p010", pf) else 8,
                trc=str(v.get("color_transfer") or ""), prim=str(v.get("color_primaries") or ""), matrix=str(v.get("color_space") or ""),
                encoder=tags.get("encoder", "") or str((v.get("tags") or {}).get("encoder", "")), handlers=handlers,
                br=int(fmt.get("bit_rate") or v.get("bit_rate") or 0), fps=str(v.get("r_frame_rate") or ""))


def _in_vf(pr):
    m = "bt2020" if "2020" in pr["matrix"] else "bt709"
    return f"scale=in_color_matrix={m}:in_range=tv:flags=accurate_rnd+full_chroma_int"


def frame(src, t, pr, width=256):
    """One frame as float RGB 0-1 (16-bit, the same YUV -> RGB conversion the render uses)."""
    hh = max(2, int(round(width * pr["h"] / max(pr["w"], 1) / 2)) * 2)
    r = subprocess.run(["ffmpeg", "-v", "error", "-ss", f"{max(0.0, t):.3f}", "-i", src, "-frames:v", "1",
                        "-vf", f"{_in_vf(pr)},scale={width}:{hh}:flags=area,format=rgb48le", "-f", "rawvideo", "-"], capture_output=True)
    a = np.frombuffer(r.stdout, dtype="<u2")
    if a.size != width * hh * 3:
        return None
    return a.reshape(hh, width, 3).astype(np.float32) / 65535.0


def header_strings(src, n=4 << 20):
    """Text tags in the first and last few MB (Sony writes its gamma, DJI its model)."""
    try:
        sz = os.path.getsize(src)
        with open(src, "rb") as f:
            a = f.read(n)
            if sz > 2 * n:
                f.seek(sz - n); a += f.read(n)
        return a.decode("latin-1")
    except OSError:
        return ""


# ---------------------------------------------------------------- the CSTs
def _npm(prim, white=(0.3127, 0.3290)):
    """RGB -> XYZ matrix from xy primaries."""
    P = np.array([[x / y, 1.0, (1 - x - y) / y] for x, y in prim]).T
    W = np.array([white[0] / white[1], 1.0, (1 - white[0] - white[1]) / white[1]])
    return P * np.linalg.solve(P, W)


REC709 = _npm([(0.64, 0.33), (0.30, 0.60), (0.15, 0.06)])
GAMUTS = {
    "rec2020": _npm([(0.708, 0.292), (0.170, 0.797), (0.131, 0.046)]),
    "dgamut": _npm([(0.71, 0.31), (0.21, 0.88), (0.09, -0.08)]),
    "sgamut3cine": _npm([(0.766, 0.275), (0.225, 0.800), (0.089, -0.087)]),
}


def dlog_lin(x):            # DJI D-Log white paper
    return np.where(x <= 0.14, (x - 0.0929) / 6.025, (10 ** (3.89616 * x - 2.27752) - 0.0108) / 0.9892)


def slog3_lin(x):           # Sony S-Log3
    c = x * 1023.0
    return np.where(c >= 171.2102946929, (10 ** ((c - 420.0) / 261.5)) * 0.19 - 0.01, (c - 95.0) * 0.01125 / (171.2102946929 - 95.0))


def to_display(lin):
    """Scene-linear Rec.709 -> Rec.709 video: soft gamut fit, highlight shoulder from 0.6 (asymptote 1.05), Rec.709 curve."""
    y = lin @ L
    mn = lin.min(-1)
    t = np.where(mn < 0, np.clip(y / np.maximum(y - mn, 1e-6), 0, 1), 1.0)[..., None]   # out-of-gamut: toward grey, keep brightness
    lin = np.where(y[..., None] > 0, y[..., None] + (lin - y[..., None]) * t, 0.0)
    k, m = 0.6, 1.05
    lin = np.where(lin > k, k + (lin - k) / (1 + (lin - k) / (m - k)), lin)
    lin = np.clip(lin, 0, 1)
    return np.where(lin < 0.018, 4.5 * lin, 1.099 * lin ** 0.45 - 0.099)


def read_cube(p):
    size, rows, dmin, dmax = None, [], [0, 0, 0], [1, 1, 1]
    for ln in open(p, errors="ignore"):
        s = ln.strip()
        if not s or s.startswith("#"):
            continue
        u = s.upper()
        if u.startswith("LUT_3D_SIZE"):
            size = int(s.split()[1])
        elif u.startswith("DOMAIN_MIN"):
            dmin = [float(v) for v in s.split()[1:4]]
        elif u.startswith("DOMAIN_MAX"):
            dmax = [float(v) for v in s.split()[1:4]]
        elif re.match(r"^[-+0-9.eE]+\s+[-+0-9.eE]+\s+[-+0-9.eE]+$", s):
            rows.append([float(v) for v in s.split()])
    if not size or len(rows) != size ** 3:
        raise ValueError(f"not a 3D cube: {p}")
    return np.array(rows, dtype=np.float64).reshape(size, size, size, 3), np.array(dmin), np.array(dmax)   # [b][g][r]


def apply_cube(c, x):
    tab, dmin, dmax = c
    n = tab.shape[0]
    u = np.clip((x - dmin) / (dmax - dmin), 0, 1) * (n - 1)
    i0 = np.clip(np.floor(u).astype(int), 0, n - 2); f = u - i0
    r0, g0, b0 = i0[..., 0], i0[..., 1], i0[..., 2]; fr, fg, fb = f[..., 0:1], f[..., 1:2], f[..., 2:3]
    o = 0
    for db, wb in ((0, 1 - fb), (1, fb)):
        for dg, wg in ((0, 1 - fg), (1, fg)):
            for dr, wr in ((0, 1 - fr), (1, fr)):
                o = o + tab[b0 + db, g0 + dg, r0 + dr] * wb * wg * wr
    return o


def _cam(s):
    """'DJI OsmoPocket4' / 'DJI OSMO Pocket 4 D-Log to Rec.709 V2.0.cube' -> 'pocket4' / 'pocket4dlogtorec709v20cube'."""
    s = re.sub(r"[^a-z0-9]", "", (s or "").lower())
    for w in ("dji", "osmo", "series"):
        s = s.replace(w, "")
    return s


def dji_cube(camera="", log="dlogm"):
    """DJI's own LUT for THIS camera (DJI makes one per camera: library/luts/camera, downloaded from dji.com/downloads
    2026-11-20 with the owner's OK). Standard Rec.709 only, never "vivid" (the owner's look adds no saturation). The camera's own
    LUT wins even when its log is called D-Log rather than D-Log M (Osmo Pocket 4). A camera with no LUT of its own
    gets DJI's generic D-Log M LUT for D-Log M, else None (the built-in curve)."""
    key, rows = _cam(camera), []
    for d in _lib_dirs():
        for p in sorted(glob.glob(os.path.join(d, "*.cube"))):
            n = _cam(os.path.basename(p))
            if "vivid" in n or "709" not in n or "dlog" not in n:
                continue
            i = n.find("dlog"); rest = n[i:]
            v = re.search(r"v(\d)(\d?)", rest[rest.find("709"):])
            rows.append(dict(p=p, model=n[:i], m=rest.startswith("dlogm"), log2=rest.startswith("dlog2"),
                             ver=float(f"{v.group(1)}.{v.group(2) or 0}") if v else 1.0))
    def best(rs):
        return sorted(rs, key=lambda r: (r["m"] == (log == "dlogm"), not r["log2"], r["ver"]), reverse=True)[0]["p"] if rs else None
    own = [r for r in rows if key and r["model"] == key]
    if log == "dlog" and own and all(r["m"] for r in own):
        own = []          # only a D-Log M LUT for this camera: its D-Log uses DJI's published D-Log equations instead
    if own:
        return best(own), True
    if log == "dlogm":
        gen = [r for r in rows if not r["model"] and r["m"]]
        if gen:
            return best(gen), False
    return None, False


def cst_for(profile, camera=""):
    """(function code -> Rec.709 video, plain-words name)."""
    if profile in ("dlogm", "dlog"):
        p, own = dji_cube(camera, profile)
        if p:
            c = read_cube(p)
            who = f"{camera}'s own LUT" if own else "DJI's generic D-Log M LUT"
            return (lambda x: np.clip(apply_cube(c, x), 0, 1)), f"{camera or 'DJI'} log -> Rec.709 ({who}: {os.path.basename(p)})"
    if profile == "dlogm":
        return (lambda x: to_display(dlog_lin(x))), "DJI D-Log M -> Rec.709 (built-in curve: add DJI's D-Log M LUT to library/luts/camera for the exact one)"
    if profile == "dlog":
        M = np.linalg.inv(REC709) @ GAMUTS["dgamut"]
        return (lambda x: to_display(dlog_lin(x) @ M.T)), "DJI D-Log / D-Gamut -> Rec.709 (DJI's published equations)"
    if profile == "slog3":
        M = np.linalg.inv(REC709) @ GAMUTS["sgamut3cine"]
        return (lambda x: to_display(slog3_lin(x) @ M.T)), "Sony S-Log3 / S-Gamut3.Cine -> Rec.709 (Sony's published equations)"
    return (lambda x: to_display(dlog_lin(x))), "flat log -> Rec.709 (built-in log curve)"


# ---------------------------------------------------------------- the owner's look (color-grade skill, approved 2026-10-14)
HUES = {'red': 0, 'orange': 30, 'yellow': 55, 'grass': 95, 'green': 130, 'cyan': 190, 'blue': 225, 'violet': 270, 'magenta': 330}
SAT_BAND = 0.075


def hue_of(y):
    r, g, b = y[..., 0], y[..., 1], y[..., 2]
    return (np.degrees(np.arctan2(np.sqrt(3) * (g - b), 2 * r - g - b)) + 360) % 360


def stats(frames):
    x = np.stack(frames).astype(np.float64); y = x @ L; ch = x.max(-1) - x.min(-1); h = hue_of(x)
    neu = (ch < 0.06) & (y > 0.25) & (y < 0.9)
    cast = [float((x[..., 0] - x[..., 2])[neu].mean() * 100) if neu.sum() > 200 else 0.0,
            float((x[..., 1] - (x[..., 0] + x[..., 2]) / 2)[neu].mean() * 100) if neu.sum() > 200 else 0.0]
    skin = (ch > 0.05) & ((((h - 25 + 180) % 360 - 180) ** 2) < 15 ** 2) & (y > 0.15); loud = ch > 0.22
    top = x[:, : max(1, x.shape[1] * 3 // 10)]; ty = top @ L; tch = top.max(-1) - top.min(-1); th = hue_of(top)
    sky = (ty > 0.5) & ((tch < 0.08) | ((th > 170) & (th < 250)))
    return dict(p2=float(np.percentile(y, 2)), med=float(np.median(y)), p98=float(np.percentile(y, 98)), clip=float((y > 0.97).mean()),
                sat=float(ch.mean()), cast_rb=cast[0], cast_g=cast[1], neu=float(neu.mean()), skin=float(skin.mean()),
                sky=float(sky.mean()), loud={k: float((loud & ((((h - c + 180) % 360 - 180) ** 2) < 20 ** 2)).mean()) for k, c in HUES.items()})


def params(s, outdoor):
    p = {}
    trust = min(1.0, s['neu'] / 0.08)
    p['wb_rb'] = round(-0.7 * trust * (s['cast_rb'] - 1.0) / 100, 3); p['wb_g'] = round(-0.7 * trust * s['cast_g'] / 100 * 1.4, 3)
    m = s['med']
    p['e'] = round(float(min(0.5, np.log2(0.24 / max(m, 0.04)) / 2.4)) if m < 0.22 else 0.0, 2)
    sat = float(np.clip((SAT_BAND / max(s['sat'], 0.01)) ** 0.35, 0.88, 1.10))
    p['sat'] = round(min(sat, 1.0) if s['sat'] > 0.05 else min(sat, 1.04), 2)        # never more colour than the footage
    p['sh'] = 0.78 if s['clip'] > 0.02 else (0.82 if s['clip'] > 0.003 else 0.86)
    p['pull'] = [(HUES[k], 22, 0.72 if f > 0.06 else 0.82) for k, f in s['loud'].items() if f > 0.015 and k != 'orange']
    if s['loud'].get('orange', 0) > 0.04 and s['skin'] < 0.05:
        p['pull'].append((30, 14, 0.85))
    if outdoor:
        p['pull'] = [q for q in p['pull'] if q[0] not in (95, 130, 55)]
        p['sat'] = max(p['sat'], 1.0)
        p['haze'] = round(float(np.clip(s['p2'] - 0.02, 0, 0.35)), 3)
        p['osat'] = round(float(np.clip((0.12 / max(s['sat'], 0.01)) ** 0.5, 1.0, 1.30)), 3)
    return p


def layer1(x, wb_rb=0.0, wb_g=0.0, e=0.0, sh=0.86, sat=1.0, pull=(), **_):
    y = np.clip(x, 0, 1); lin = np.clip(y, 1e-6, 1) ** 2.4
    lin = lin * np.array([1 - wb_rb * 1.1, 1 + wb_g * 1.1, 1 + wb_rb * 1.1]) * 2 ** e
    y = np.clip(lin, 0, 1.6) ** (1 / 2.4)
    y = np.where(y > sh, sh + (1 - sh) * np.tanh((y - sh) / (1 - sh) * 1.05) / np.tanh(1.05) * 0.965, y)
    y = np.where(y < 0.06, 0.018 + y * (1 - 0.018 / 0.06), y)
    y = np.clip(y, 0, 1)
    m = y.mean(-1, keepdims=True); h = hue_of(y); ch = y.max(-1) - y.min(-1)
    skin = np.exp(-(((h - 25 + 180) % 360 - 180) / 14) ** 2) * np.clip(ch / 0.05, 0, 1)
    k = np.full(h.shape, sat); k = k + (1 - k) * skin
    for c_, w, kk in pull:
        k = k * (1 + (kk - 1) * np.exp(-(((h - c_ + 180) % 360 - 180) / w) ** 2) * (1 - skin))
    y = m + (y - m) * k[..., None]
    l2 = (y @ L)[..., None]
    y = y + ((1 - l2) ** 3) * np.array([-0.005, 0.002, 0.004]) + (l2 ** 3) * np.array([0.006, 0.003, -0.004])
    return np.clip(y, 0, 1)


def outdoor_base(x, haze=0.0, osat=1.0, **p):
    y = layer1(x, **p)
    if haze > 0:
        l = (y @ L)[..., None]; w = np.clip(1 - l / 0.55, 0, 1) ** 1.6
        y = np.clip(y - haze * w * (y / np.maximum(l, 1e-4)).clip(0, 3) * 0.9, 0, 1)
    m = y.mean(-1, keepdims=True); h = hue_of(y); ch = y.max(-1) - y.min(-1)
    G = lambda c, w: np.exp(-(((h - c + 180) % 360 - 180) / w) ** 2)
    skin = G(25, 14) * np.clip(ch / 0.05, 0, 1)
    k = np.full(h.shape, osat) * (1 + 0.10 * G(110, 35)) * (1 + 0.30 * G(200, 30) * np.clip(ch / 0.03, 0, 1))
    k = k + (1 - k) * skin
    y = m + (y - m) * k[..., None]
    gr = (G(100, 35) * np.clip(ch / 0.05, 0, 1))[..., None]
    y = y * (1 - 0.08 * gr) + gr * np.array([-0.004, 0.003, 0.0]) * G(80, 15)[..., None]
    return np.clip(y, 0, 1)


def look(x, outdoor=False, **p):
    """Layer 1 (or the outdoor layer) + the film tone layer, luma restored, chroma capped."""
    p = dict(p, sh=min(p.get('sh', 0.86), 0.80))
    y0 = outdoor_base(x, **p) if outdoor else layer1(x, **p)
    y = y0.copy()
    l = (y @ L)[..., None]; h = hue_of(y); ch = y.max(-1) - y.min(-1)
    G = lambda c, w: np.exp(-(((h - c + 180) % 360 - 180) / w) ** 2)
    skin = (G(25, 14) * np.clip(ch / 0.05, 0, 1))[..., None]
    hi = np.clip((l - 0.55) / 0.4, 0, 1) ** 1.5; shd = np.clip((0.30 - l) / 0.30, 0, 1) ** 1.5; mid = np.clip(1 - np.abs(l - 0.45) / 0.25, 0, 1)
    y = y + hi * np.array([0.020, 0.009, -0.018]) + shd * np.array([-0.004, 0.009, -0.001]) + (1 - skin) * mid * np.array([0.006, 0.003, -0.006])
    gold = (G(55, 14) * np.clip(ch / 0.08, 0, 1))[..., None]; y = y + gold * np.array([0.008, 0.004, -0.012]) * (1 - skin)
    sky = (G(200, 30) * np.clip(ch / 0.04, 0, 1))[..., None] * hi; y = y + sky * np.array([-0.022, 0.0, 0.016])
    y = y + (y0 @ L - y @ L)[..., None]
    m = y.mean(-1, keepdims=True); c1 = y.max(-1) - y.min(-1); c0 = y0.max(-1) - y0.min(-1)
    y = m + (y - m) * np.minimum(1.0, (c0 * 1.08 + 0.004) / np.maximum(c1, 1e-4))[..., None]
    return np.clip(y, 0, 1)


def write_cube(path, fn, title):
    g = np.linspace(0, 1, GRID); bb, gg, rr = np.meshgrid(g, g, g, indexing='ij')
    grid = np.stack([rr, gg, bb], -1).reshape(-1, 3)
    out = np.clip(fn(grid), 0, 1)
    with open(path + ".tmp", "w") as f:
        f.write(f'TITLE "{title}"\nLUT_3D_SIZE {GRID}\nDOMAIN_MIN 0 0 0\nDOMAIN_MAX 1 1 1\n')
        f.write("\n".join(f"{a:.6f} {b:.6f} {c:.6f}" for a, b, c in out)); f.write("\n")
    os.replace(path + ".tmp", path)


# ---------------------------------------------------------------- detection
DJI_LOGM = ("pocket", "action", "mini", "air", "avata", "neo", "flip", "osmo360", "nano")
DJI_DLOG = ("mavic3", "mavic 3", "inspire", "ronin", "zenmuse", "x7", "x9")


def detect(src):
    pr = probe(src)
    if not pr["w"]:
        return dict(log=False, why="no video stream", file=src)
    if pr["trc"] in ("arib-std-b67", "smpte2084"):
        return dict(log=False, why="HDR (HLG/PQ): the Studio converts it to standard colour already", file=src, profile=None)
    hs = header_strings(src); low = hs.lower(); enc = pr["encoder"]
    camera, profile, hint = "", None, []
    # the camera's own file (DJI writes its name as the encoder and adds its CAM/DJI meta tracks); a file re-saved by
    # another app (Apple's Core Media, an editor) only keeps "DJI" somewhere in its header and may be graded already
    cam_orig = "dji" in enc.lower() or any("DJI meta" in h or "CAM meta" in h for h in pr["handlers"])
    if "dji" in enc.lower() or any("DJI meta" in h or "CAM meta" in h for h in pr["handlers"]) or "dji" in low[:200000]:
        mm = re.search(r"DJI ?[A-Za-z0-9 ]{2,24}", enc) or re.search(r"DJI ?Osmo[A-Za-z0-9]{2,16}|DJI ?[A-Z][A-Za-z0-9]{2,20}", hs)
        camera = (mm.group(0) if mm else "DJI").strip()
        n = camera.lower().replace(" ", "")
        profile = "dlog" if any(k.replace(" ", "") in n for k in DJI_DLOG) else "dlogm"
    m = re.search(r'CaptureGammaEquation value="([^"]+)"', hs)
    if m:
        camera = camera or "Sony"; g = m.group(1).lower()
        if "s-log3" in g or "slog3" in g:
            profile = "slog3"; hint.append(f"the camera says its picture profile is {m.group(1)}")
        else:
            return dict(log=False, profile=None, camera=camera, why=f"the camera says its picture profile is {m.group(1)} (not log)", file=src)
    graded_by = next((k for k in ("davinci", "resolve", "premiere", "final cut", "capcut", "lightroom", "vn video") if k in enc.lower()), None)
    # the picture: log is flat (blacks lifted, whites held low) and soft in colour
    ts = [pr["dur"] * f for f in (0.1, 0.3, 0.5, 0.7, 0.9)] if pr["dur"] > 1 else [0]
    fr = [a for a in (frame(src, t, pr, 160) for t in ts) if a is not None]
    if not fr:
        return dict(log=False, why="couldn't read frames", file=src)
    x = np.stack(fr).astype(np.float64); y = x @ L
    p2, p50, p98 = (float(v) for v in np.percentile(y, [2, 50, 98])); sat = float((x.max(-1) - x.min(-1)).mean())
    flat = float(np.clip((0.07 - p2) / -0.06, 0, 1) * 0.35 + np.clip((0.86 - p98) / 0.2, 0, 1) * 0.25 +
                 np.clip((0.70 - (p98 - p2)) / 0.25, 0, 1) * 0.25 + np.clip((0.09 - sat) / 0.05, 0, 1) * 0.15)
    score = flat
    if profile in ("dlogm", "dlog") and pr["bits"] >= 10 and cam_orig:
        score += 0.2
    if profile == "slog3":
        score += 0.5
    if graded_by:
        score -= 0.25
    score = float(np.clip(score, 0, 1))
    if not profile:
        profile = "flat"
    blown = None
    if score >= 0.55:
        # decode it as log: real log looks normal after the CST; normal-colour footage that is only soft (a 10-bit DJI
        # clip in "Normal" shot in flat light, tested 2026-11-20) blows out, so it isn't log
        c = cst_for(profile, camera)[0](x); cy = c @ L
        cl, cm = float((cy > 0.97).mean()), float(np.median(cy))
        if cl > 0.05 or cm > 0.82:
            blown = f"decoding it as log would blow it out ({cl * 100:.0f}% of the picture clipped, middle at {cm:.2f}), so it is normal colour that is just soft"
            score = min(score, 0.4)
    eight = None
    if score >= 0.55 and profile != "slog3" and pr["bits"] < 10:
        # D-Log M / D-Log are 10-bit only; a flat 8-bit file is an export or a flat picture profile (D-Cinelike), and the
        # right conversion for it isn't known (tested 2026-11-20: 8-bit "selects" exports went dark and blue), so leave it
        eight = "8-bit: real camera log (D-Log M, D-Log) is 10-bit, so this is an export or a flat picture profile and is left as it is"
        score = min(score, 0.4)
    is_log = score >= 0.55
    why = []
    if camera:
        why.append(f"{camera}, {pr['bits']}-bit")
    why += hint
    why.append(f"blacks sit at {p2:.2f} and whites at {p98:.2f} (graded video: ~0.02 and ~0.9), colour {sat:.3f}")
    if graded_by:
        why.append(f"the file was written by {graded_by.title()}, so it may be graded already")
    if blown:
        why.append(blown)
    if eight:
        why.append(eight)
    return dict(log=is_log, profile=profile if is_log else None, guess=profile, camera=camera, confidence=round(score, 2),
                why="; ".join(why), file=src, bits=pr["bits"], stats=dict(p2=round(p2, 3), med=round(p50, 3), p98=round(p98, 3), sat=round(sat, 4)))


# ---------------------------------------------------------------- shots
def shots(src, pr):
    """Shot changes (ffmpeg scene score) -> [(start, end)], short pieces merged."""
    d = pr["dur"]
    r = subprocess.run(["ffmpeg", "-hide_banner", "-nostats", "-hwaccel", "videotoolbox", "-i", src, "-an", "-vf",
                        "scale=160:-2,select='gt(scene,0.32)',metadata=print:file=-", "-f", "null", "-"], capture_output=True, text=True)
    cuts = sorted(float(m) for m in re.findall(r"pts_time:([0-9.]+)", r.stdout))
    b = [0.0] + [c for c in cuts if 0.8 < c < d - 0.8] + [d]
    seg = []
    for a, z in zip(b, b[1:]):
        if seg and z - a < 1.5:
            seg[-1] = (seg[-1][0], z)
        elif seg and seg[-1][1] - seg[-1][0] < 1.5:
            seg[-1] = (seg[-1][0], z)
        else:
            seg.append((a, z))
    return seg or [(0.0, d)]


def shot_frames(src, pr, a, z, cst):
    n = int(np.clip((z - a) / 2.0, 3, 8))
    out = []
    for f in np.linspace(0.08, 0.92, n):
        fr = frame(src, a + (z - a) * f, pr, 256)
        if fr is not None:
            out.append(cst(fr.astype(np.float64)))
    return out


def plan(src, pr, profile, outdoor_opt, camera=""):
    cst, cst_name = cst_for(profile, camera)
    segs = shots(src, pr); out = []
    for i, (a, z) in enumerate(segs, 1):
        fr = shot_frames(src, pr, a, z, cst)
        if not fr:
            continue
        s = stats(fr)
        od = (outdoor_opt == "all") or (outdoor_opt == "auto" and s["sky"] > 0.30) or (str(i) in outdoor_opt.split(","))
        if outdoor_opt == "none":
            od = False
        p = params(s, od)
        key = hashlib.md5(json.dumps([profile, cst_name, p, od], sort_keys=True).encode()).hexdigest()[:8]
        out.append(dict(shot=i, start=round(a, 3), end=round(z, 3), outdoor=od, params=p, key=key,
                        measured={k: (round(v, 4) if isinstance(v, float) else v) for k, v in s.items() if k != "loud"}))
    # neighbours with the same look become one window
    merged = []
    for s in out:
        if merged and merged[-1]["key"] == s["key"]:
            merged[-1]["end"] = s["end"]
        else:
            merged.append(s)
    return merged, cst, cst_name


def full_fn(cst, s):
    p = dict(s["params"]); od = s["outdoor"]
    return lambda x: look(cst(x), outdoor=od, **p)


# ---------------------------------------------------------------- render
def encode_args(pr):
    """Bitrate for the graded file: about the camera's own, 12-90 Mb/s."""
    return int(np.clip((pr["br"] or 30_000_000) * 0.9, 12_000_000, 90_000_000))


def render(src, pr, segs, cubes, out, progress=None):
    vf = [_in_vf(pr), "format=gbrp16le"]
    if len(segs) == 1:
        vf.append(f"lut3d=file='{cubes[0]}':interp=tetrahedral")
    else:
        for i, (s, c) in enumerate(zip(segs, cubes)):
            a = 0 if i == 0 else s["start"]; z = 1e9 if i == len(segs) - 1 else s["end"]
            vf.append(f"lut3d=file='{c}':interp=tetrahedral:enable='gte(t,{a:.3f})*lt(t,{z:.3f})'")
    vf.append("scale=out_color_matrix=bt709:out_range=tv")
    root, ext = os.path.splitext(out); tmp = root + ".tmp" + (ext or ".mp4"); br = encode_args(pr)
    tags = ["-color_primaries", "bt709", "-color_trc", "bt709", "-colorspace", "bt709", "-color_range", "tv"]
    rate = ["-b:v", str(br), "-maxrate", str(int(br * 1.5)), "-bufsize", str(br * 2)]
    # (pixel format, encoder): the Mac's hardware HEVC 10-bit first; an Intel ffmpeg on Apple silicon can't open it (tested
    # 2026-11-20: 3K D-Log M took 14 min on libx265), so hardware H.264 at the camera's bitrate is next (~10x faster), then software
    tries = [("p010le", ["-c:v", "hevc_videotoolbox", "-profile:v", "main10", *rate, "-tag:v", "hvc1"]),
             ("nv12", ["-c:v", "h264_videotoolbox", "-profile:v", "high", *rate]),
             ("yuv420p10le", ["-c:v", "libx265", "-preset", "fast", "-crf", "16", "-tag:v", "hvc1"]),
             ("yuv420p", ["-c:v", "libx264", "-preset", "fast", "-crf", "14"])]
    err = ""
    for fmt, enc in tries:
        cmd = ["ffmpeg", "-y", "-v", "error", "-hide_banner", "-nostats", "-progress", "pipe:1", "-hwaccel", "videotoolbox", "-i", src,
               "-map", "0:v:0", "-map", "0:a?", "-vf", ",".join(vf + [f"format={fmt}"]), "-c:a", "copy", *tags, "-movflags", "+faststart", *enc, tmp]
        p = subprocess.Popen(cmd, stdout=subprocess.PIPE, stderr=subprocess.PIPE, text=True)
        for ln in p.stdout:
            m = re.match(r"out_time_us=(\d+)", ln)
            if m and progress and pr["dur"]:
                progress(min(99, int(int(m.group(1)) / 1e6 / pr["dur"] * 100)))
        err = p.stderr.read(); p.wait()
        if p.returncode == 0 and os.path.exists(tmp) and os.path.getsize(tmp) > 1000:
            os.replace(tmp, out); return enc[1]
    raise RuntimeError("ffmpeg couldn't write the graded video: " + (err.strip().splitlines() or ["?"])[-1])


# ---------------------------------------------------------------- comparison sheet
def sheet(rows, out, labels):
    from PIL import Image, ImageDraw
    ims = [[Image.fromarray((np.clip(c, 0, 1) * 255).astype(np.uint8)) for c in r] for r in rows]
    w, h = ims[0][0].size; pad = 6; top = 22
    S = Image.new("RGB", (len(labels) * (w + pad) + pad, len(ims) * (h + pad) + pad + top), (18, 18, 18))
    d = ImageDraw.Draw(S)
    for j, t in enumerate(labels):
        d.text((pad + j * (w + pad) + 4, 5), t, fill=(235, 235, 235))
    for i, r in enumerate(ims):
        for j, im in enumerate(r):
            S.paste(im, (pad + j * (w + pad), top + pad + i * (h + pad)))
    S.save(out, quality=90)


# ---------------------------------------------------------------- project plumbing
def _proj(a):
    return a if os.path.isdir(a) else os.path.join(HOME, "projects", a)


def rd(p, d=None):
    try:
        return json.load(open(p))
    except Exception:
        return d


def wr(p, o):
    json.dump(o, open(p + ".tmp", "w"), indent=1); os.replace(p + ".tmp", p)


def gset(P, **kw):
    g = rd(os.path.join(P, "grade.json"), {}) or {}
    for k, v in kw.items():
        if v is None:
            g.pop(k, None)
        else:
            g[k] = v
    g["updated"] = time.strftime("%Y-%m-%dT%H:%M:%S")
    wr(os.path.join(P, "grade.json"), g)
    return g


def remake_playback(P, src, pr):
    """The playback copy and thumbnail from the graded file (same settings as studio_prep.py)."""
    vf = "scale='if(gt(iw,ih),-2,720)':'if(gt(iw,ih),720,-2)',format=yuv420p"
    tmp = os.path.join(P, "proxy.tmp.mp4")
    common = ["-g", "12", "-c:a", "aac", "-b:a", "128k", "-movflags", "+faststart", "-color_primaries", "bt709", "-color_trc", "bt709", "-colorspace", "bt709", tmp]
    r = run(["ffmpeg", "-y", "-v", "error", "-i", src, "-vf", vf, "-c:v", "h264_videotoolbox", "-b:v", "3M", *common])
    if r.returncode != 0:
        r = run(["ffmpeg", "-y", "-v", "error", "-i", src, "-vf", vf, "-c:v", "libx264", "-preset", "veryfast", "-crf", "24", *common])
    if r.returncode != 0:
        raise RuntimeError("couldn't remake the playback copy: " + r.stderr.strip()[-200:])
    os.replace(tmp, os.path.join(P, "proxy.mp4"))
    t = min(1.0, pr["dur"] / 3)
    run(["ffmpeg", "-y", "-v", "error", "-ss", str(t), "-i", src, "-frames:v", "1", "-vf", "scale='if(gt(iw,ih),640,-2)':'if(gt(iw,ih),-2,640)'",
         "-q:v", "4", "-strict", "unofficial", os.path.join(P, "thumb.tmp.jpg")])
    if os.path.exists(os.path.join(P, "thumb.tmp.jpg")):
        os.replace(os.path.join(P, "thumb.tmp.jpg"), os.path.join(P, "thumb.jpg"))


def park(P, rel, tag):
    """Move a file aside (never deleted) so the step that made it makes it again from the new source."""
    f = os.path.join(P, rel)
    if os.path.exists(f):
        d = os.path.join(P, "grade", "before"); os.makedirs(d, exist_ok=True)
        dst = os.path.join(d, os.path.basename(rel).replace(".", f".{tag}.", 1))
        os.replace(f, dst)
        return dst


def media_manifests(P, pid):
    cfg = rd(os.path.join(HOME, "config.json"), {}) or {}
    out = [os.path.join(P, "media", "manifest.json")]
    if cfg.get("media_dir"):
        out.append(os.path.join(os.path.expanduser(cfg["media_dir"]), pid, "manifest.json"))
    return [m for m in out if os.path.exists(m)]


def cmd_detect(a):
    if os.path.isfile(os.path.join(_proj(a), "project.json")):
        P = _proj(a); pj = rd(os.path.join(P, "project.json"), {})
        g = rd(os.path.join(P, "grade.json"), {}) or {}
        src = g.get("original") or pj.get("sourceBefore") if g.get("status") == "done" else pj.get("source")
        d = detect(src or pj.get("source"))
        if g.get("status") in ("queued", "grading", "done"):
            gset(P, detect=d)
        else:
            gset(P, detect=d, status="suggested" if d.get("log") else "not-needed")
        print(json.dumps(d, indent=1))
    else:
        print(json.dumps(detect(os.path.abspath(os.path.expanduser(a))), indent=1))


def cmd_preview(src, out, profile, outdoor):
    pr = probe(src); d = detect(src)
    profile = d.get("guess") or "dlogm" if profile == "auto" else profile
    segs, cst, name = plan(src, pr, profile, outdoor, d.get("camera", ""))
    rows = []
    for s in segs[:4]:
        for f in ((0.2, 0.7) if len(segs) < 3 else (0.5,)):
            t = s["start"] + (s["end"] - s["start"]) * f
            raw = frame(src, t, pr, 360).astype(np.float64); c = cst(raw)
            rows.append([raw, c, look(c, outdoor=s["outdoor"], **s["params"])])
    sheet(rows, out, ["camera log", "CST only", "graded (the owner's look)"])
    print(json.dumps({"profile": profile, "cst": name, "shots": segs, "sheet": out}, indent=1))


def peek_frames(src, pr, segs, cubes, folder):
    """Two stills of the frame the Studio preview shows (min(4 s, a third in)): the camera log and the same frame graded with
    that shot's LUT. The Colour grade tile shows the graded one sweeping across the preview as the render goes."""
    t = min(4.0, (pr.get("dur") or 8) / 3)
    i = next((k for k, s in enumerate(segs) if s["start"] <= t < s["end"]), 0)
    os.makedirs(folder, exist_ok=True)
    for name, vf in (("peek-before.jpg", "scale=540:-2"),
                     ("peek-after.jpg", f"{_in_vf(pr)},format=gbrp16le,lut3d=file='{cubes[i]}':interp=tetrahedral,"
                                        "scale=540:-2,scale=out_color_matrix=bt709:out_range=pc,format=yuvj420p")):
        subprocess.run(["ffmpeg", "-v", "error", "-y", "-ss", f"{t:.3f}", "-i", src, "-frames:v", "1", "-vf", vf, "-q:v", "3",
                        os.path.join(folder, name)], capture_output=True)


def grade_file(src, out, profile="auto", outdoor="auto", work=None, progress=None, sheet_out=None, peek=None):
    """Grade one camera file into `out` (CST + the owner's look, one LUT per shot). The original is never touched."""
    say = progress or (lambda step, pct=None: None)
    say("Checking the footage", 2)
    pr = probe(src); d = detect(src)
    if profile == "auto":
        profile = d.get("guess") or "dlogm"
    say("Finding the shots and measuring each one", 6)
    segs, cst, name = plan(src, pr, profile, outdoor, d.get("camera", ""))
    work = work or os.path.join(os.path.dirname(out), ".grading"); os.makedirs(os.path.join(work, "luts"), exist_ok=True)
    cubes = []
    for s in segs:
        c = os.path.join(work, "luts", f"shot{s['shot']:02d}-{s['key']}.cube")
        write_cube(c, full_fn(cst, s), f"Clyp grade shot {s['shot']} {profile}"); cubes.append(c)
    if peek:
        try:
            peek_frames(src, pr, segs, cubes, peek)
        except Exception:
            pass
    say("Grading the video", 10)
    enc = render(src, pr, segs, cubes, out, progress=lambda q: say("Grading the video", 10 + int(q * 0.8)))
    npr = probe(out)
    if abs(npr["vdur"] - pr["vdur"]) > 0.1:                      # the picture's own length (a copied file's sound can run longer)
        raise RuntimeError(f"the graded picture is {npr['vdur']:.2f} s and the original {pr['vdur']:.2f} s, so the timing wouldn't line up")
    say("Checking the graded frames", 92)                       # before | after from the REAL graded file
    rows = []
    for s in segs[:4]:
        for f in ((0.25, 0.75) if len(segs) < 3 else (0.5,)):
            t = s["start"] + (s["end"] - s["start"]) * f
            rows.append([frame(src, t, pr, 360), frame(out, t, npr, 360)])
    rows = [r for r in rows if r[0] is not None and r[1] is not None]
    if sheet_out and rows:
        os.makedirs(os.path.dirname(sheet_out), exist_ok=True)
        sheet(rows, sheet_out, ["before (camera log)", "after (graded)"])
    before = stats([r[0].astype(np.float64) for r in rows]) if rows else {}; after = stats([r[1].astype(np.float64) for r in rows]) if rows else {}
    pick = lambda S: {k: round(S[k], 3) for k in ("p2", "med", "p98", "sat")} if S else {}
    return dict(profile=profile, cst=name, shots=segs, encoder=enc, detect=d, duration=round(npr["dur"], 2),
                check=dict(before=pick(before), after=pick(after), skin_after=round(after.get("skin", 0), 3)))


def cmd_grade(a, profile, outdoor, force):
    """A Studio project: the graded file becomes its source (the original stays as sourceBefore)."""
    P = _proj(a); pj = rd(os.path.join(P, "project.json"))
    if not pj:
        sys.exit(f"No Studio project at {P}")
    g = rd(os.path.join(P, "grade.json"), {}) or {}
    if g.get("status") == "done" and not force:
        sys.exit("Graded already (grade.json). Pass --force to grade the original again.")
    src = (g.get("original") or pj.get("sourceBefore") or pj["source"]) if g.get("status") == "done" else pj["source"]
    if not os.path.exists(src):
        gset(P, status="failed", error=f"The video isn't where it was added from: {src}", fix="Plug in the drive it's on, then grade it again.")
        sys.exit(1)
    t_start = time.time()                                        # the tile's "running for" clock covers the whole job
    if profile == "auto" and not force:
        # the Colour grade tile on The look: only camera log is graded; normal-colour footage would be wrecked by a log CST
        gset(P, status="checking", step="Checking the footage", pct=None, error=None, fix=None, started=t_start, left=None)
        d = detect(src)
        if not d.get("log"):
            gset(P, status="not-needed", step=None, why=d.get("why", ""), at=time.strftime("%Y-%m-%dT%H:%M:%S"))
            print(json.dumps({"graded": None, "why": d.get("why", "")}, indent=1)); return
    try:
        G = os.path.join(P, "grade"); out_dir = os.path.join(P, "footage", "graded"); os.makedirs(out_dir, exist_ok=True)
        out = os.path.join(out_dir, os.path.splitext(os.path.basename(src))[0] + "-graded.mp4")
        if os.path.exists(out):
            park(P, os.path.relpath(out, P), time.strftime("%Y%m%d-%H%M%S"))
        for f in ("peek-before.jpg", "peek-after.jpg"):
            if os.path.exists(os.path.join(G, f)):
                os.remove(os.path.join(G, f))                    # this run's stills, not the last run's
        gset(P, status="grading", error=None, fix=None, started=t_start, left=None)
        rt = {}

        def prog(step, pct=None):
            # time left, from how fast the render itself is going (the measuring before it has no steady pace)
            left = None
            if step == "Grading the video" and pct is not None:
                q = (pct - 10) / 80.0; now = time.time(); rt.setdefault("t", now); el = now - rt["t"]
                if q > 0.02 and el > 2:
                    run = el / q
                    left = int(round(run * (1 - q) + max(6, run * 0.15)))   # + checking the frames and the playback copy
            if pct == rt.get("pct") and step == rt.get("step") and now_ok(rt):
                return                                           # the render reports twice a second: write when it moves
            rt.update(pct=pct, step=step, w=time.time())
            gset(P, step=step, pct=pct, left=left if left is not None else (rt.get("left") if step == "Grading the video" else None))
            if left is not None:
                rt["left"] = left

        def now_ok(r):
            return time.time() - r.get("w", 0) < 3
        info = grade_file(src, out, profile, outdoor, work=G, sheet_out=os.path.join(G, "compare.jpg"), progress=prog, peek=G)
        bk = os.path.join(G, "before"); os.makedirs(bk, exist_ok=True)
        if not os.path.exists(os.path.join(bk, "project.json")):
            shutil.copy2(os.path.join(P, "project.json"), os.path.join(bk, "project.json"))
        for f, k in (("proxy.mp4", "proxy-before.mp4"), ("thumb.jpg", "thumb-before.jpg")):
            if os.path.exists(os.path.join(P, f)) and not os.path.exists(os.path.join(G, k)):
                shutil.copy2(os.path.join(P, f), os.path.join(G, k))
        gset(P, step="Remaking the playback copy", pct=95, left=5)
        remake_playback(P, out, probe(out))
        pj = rd(os.path.join(P, "project.json")); pj["source"] = out; pj["sourceBefore"] = src
        pj["graded"] = {"from": src, "at": time.strftime("%Y-%m-%dT%H:%M:%S")}
        wr(os.path.join(P, "project.json"), pj)
        mans = media_manifests(P, pj["id"])
        for m in mans:                                           # the camera layers were made from the log file: made again
            os.replace(m, m.replace("manifest.json", "manifest.before-grade.json"))
        gset(P, status="done", step=None, pct=100, left=None, original=src, graded=out, compare="grade/compare.jpg", redo_media=bool(mans),
             at=time.strftime("%Y-%m-%dT%H:%M:%S"), **{k: info[k] for k in ("profile", "cst", "shots", "encoder", "detect", "check")})
        print(json.dumps({"graded": out, "original": src, "cst": info["cst"], "shots": len(info["shots"]), "compare": os.path.join(G, "compare.jpg"),
                          "check": info["check"], "next": "look at grade/compare.jpg; if the camera layers were made already, run studio_media.py again"}, indent=1))
    except Exception as e:
        gset(P, status="failed", step=None, error=f"Colour grading stopped: {e}", fix="Ask Claude to look at it, or grade it again.")
        raise


# ---------------------------------------------------------------- a whole folder (the Sort footage tab's "Colour grade log clips")
VIDEO = re.compile(r"\.(mp4|mov|m4v|mkv|mts|m2ts|avi|insv)$", re.I)
ORIG_DIR = "Log originals"
LEDGER = ".colour-grade.json"
SKIP = {ORIG_DIR, "Duplicates", ".grading"}


def _alive(pid):
    try:
        os.kill(int(pid), 0); return True
    except Exception:
        return False


def folder_videos(root):
    out = []
    for d, dirs, files in os.walk(root):
        dirs[:] = sorted(x for x in dirs if not x.startswith(".") and x not in SKIP)
        for f in sorted(files):
            if VIDEO.search(f) and not f.startswith(".") and ".tmp." not in f:
                out.append(os.path.relpath(os.path.join(d, f), root))
    return out


def _busy(f):
    """another app has the file open (Clip Finder clipping it, a copy still running) or it changed in the last minute."""
    try:
        if time.time() - os.path.getmtime(f) < 60:
            return "it is still being copied"
        r = subprocess.run(["/usr/sbin/lsof", "-t", "--", f], capture_output=True, text=True, timeout=20)
        if r.stdout.strip():
            return "another app has it open (being clipped or copied)"
    except Exception:
        pass
    return None


def cmd_folder(root, profile, outdoor, also, redo):
    """Grade every ungraded log clip in a (sorted) folder, in place: the graded file takes the clip's own name and place,
    the log clip moves to "Log originals/<same path>" (never deleted), a before | after check goes to Log originals/_checks.
    Clips that aren't log are marked "no grade needed". .colour-grade.json remembers every file, so pressing it again only
    does new clips. --also <dir>: a mirror of the B-roll (the B-roll library copy) whose same-named clips get the graded file too."""
    root = os.path.abspath(os.path.expanduser(root)); lp = os.path.join(root, LEDGER)
    led = rd(lp, {}) or {}
    if led.get("status") == "running" and _alive(led.get("pid", 0)):
        sys.exit("Colour grading is already running on this folder.")
    files = led.get("files") or {}
    stopf = os.path.join(root, ".colour-grade.stop")
    if os.path.exists(stopf):
        os.remove(stopf)
    vids = folder_videos(root)
    for r in vids:
        f = files.get(r) or {}
        if redo or f.get("state") not in ("graded", "no-grade"):
            files[r] = {"state": "waiting"}
    led.update(status="running", pid=os.getpid(), started=time.strftime("%Y-%m-%dT%H:%M:%S"), files=files, current=None, error=None, folder=root)
    def save(**kw):
        led.update(kw); led["updated"] = time.strftime("%Y-%m-%dT%H:%M:%S"); wr(lp, led)
    save()
    todo = [r for r in vids if files[r]["state"] == "waiting"]
    for i, r in enumerate(todo, 1):
        if os.path.exists(stopf):
            os.remove(stopf); save(status="stopped", current=None); return
        src = os.path.join(root, r)
        files[r] = {"state": "checking"}; save(current=r, step=f"Checking {i} of {len(todo)}", pct=None)
        b = _busy(src)
        if b:
            files[r] = {"state": "waiting", "why": f"{b}: graded next time"}; save(); continue
        try:
            d = detect(src)
            if not d.get("log"):
                files[r] = {"state": "no-grade", "why": d.get("why", ""), "at": time.strftime("%Y-%m-%dT%H:%M:%S")}; save(); continue
            base, ext = os.path.splitext(r)
            work = os.path.join(root, ".grading"); tmp_out = os.path.join(work, base.replace(os.sep, "__") + "-graded" + (ext or ".mp4"))
            os.makedirs(work, exist_ok=True)
            files[r] = {"state": "grading", "profile": d.get("guess")}
            sheet_out = os.path.join(root, ORIG_DIR, "_checks", base + ".jpg")
            info = grade_file(src, tmp_out, profile, outdoor, work=work, sheet_out=sheet_out,
                              progress=lambda step, pct=None: save(step=f"{step} ({i} of {len(todo)})", pct=pct))
            keep = os.path.join(root, ORIG_DIR, r); os.makedirs(os.path.dirname(keep), exist_ok=True)
            if os.path.exists(keep):
                keep = os.path.splitext(keep)[0] + time.strftime("-%Y%m%d-%H%M%S") + ext
            if os.stat(src).st_nlink > 1 and not _busy(src):
                # a hard-linked clip (Clip Finder's client folder shares one file with its uploads and B-roll library):
                # the graded picture is written INTO that same file, so every link shows it and the folder sync never
                # copies the log clip back. The log clip is kept as a clone (APFS: no extra disk until it differs).
                if subprocess.run(["/bin/cp", "-c", src, keep]).returncode != 0:
                    shutil.copy2(src, keep)
                shutil.copyfile(tmp_out, src); os.remove(tmp_out)
            elif os.stat(src).st_nlink > 1:
                files[r] = {"state": "waiting", "why": "another app opened it while it was grading: graded next time"}; save(); continue
            else:
                os.replace(src, keep)                            # the log clip, kept
                os.replace(tmp_out, src)                         # the graded clip takes its name and place
            mirrored = None
            if also and r.split(os.sep)[0] == "B-roll":
                m = os.path.join(also, *r.split(os.sep)[1:])
                # only this folder's own copy of THIS clip (same size as the log original), never another client's
                # same-named file (the owner 2026-11-20: "make sure its not confuse and mix up and keep each user account seperated")
                if os.path.isfile(m) and os.path.getsize(m) == os.path.getsize(keep):
                    mk = os.path.join(also, ".log-originals", *r.split(os.sep)[1:]); os.makedirs(os.path.dirname(mk), exist_ok=True)
                    os.replace(m, mk)
                    if subprocess.run(["/bin/cp", "-c", src, m]).returncode != 0:
                        shutil.copy2(src, m)
                    mirrored = m
            files[r] = {"state": "graded", "profile": info["profile"], "cst": info["cst"], "shots": len(info["shots"]), "encoder": info["encoder"],
                        "original": os.path.relpath(keep, root), "check": info["check"], "compare": os.path.relpath(sheet_out, root),
                        "library": mirrored, "at": time.strftime("%Y-%m-%dT%H:%M:%S")}
        except Exception as e:
            files[r] = {"state": "failed", "error": str(e)[:300], "at": time.strftime("%Y-%m-%dT%H:%M:%S")}
        save()
    n = lambda k: sum(1 for f in files.values() if f.get("state") == k)
    save(status="done", current=None, step=None, pct=None, finished=time.strftime("%Y-%m-%dT%H:%M:%S"),
         summary=dict(graded=n("graded"), no_grade=n("no-grade"), failed=n("failed")))
    print(json.dumps(led["summary"], indent=1))


def cmd_undo(a):
    P = _proj(a); pj = rd(os.path.join(P, "project.json")); g = rd(os.path.join(P, "grade.json"), {}) or {}
    orig = g.get("original") or pj.get("sourceBefore")
    if g.get("status") != "done" or not orig:
        sys.exit("Not graded: nothing to undo.")
    G = os.path.join(P, "grade")
    if os.path.exists(os.path.join(P, "proxy.mp4")):
        shutil.copy2(os.path.join(P, "proxy.mp4"), os.path.join(G, "proxy-graded.mp4"))
    if os.path.exists(os.path.join(G, "proxy-before.mp4")):
        shutil.copy2(os.path.join(G, "proxy-before.mp4"), os.path.join(P, "proxy.mp4"))
        if os.path.exists(os.path.join(G, "thumb-before.jpg")):
            shutil.copy2(os.path.join(G, "thumb-before.jpg"), os.path.join(P, "thumb.jpg"))
    else:
        remake_playback(P, orig, probe(orig))
    pj["source"] = orig; pj.pop("sourceBefore", None); pj.pop("graded", None)
    wr(os.path.join(P, "project.json"), pj)
    for m in media_manifests(P, pj["id"]):
        os.replace(m, m.replace("manifest.json", "manifest.before-undo.json"))
    gset(P, status="undone", step=None, pct=None)
    print(json.dumps({"source": orig, "graded_kept": g.get("graded")}, indent=1))


if __name__ == "__main__":
    A = sys.argv[1:]
    opt = lambda k, d: A[A.index(k) + 1] if k in A and A.index(k) + 1 < len(A) else d
    if not A or A[0] not in ("detect", "grade", "undo", "preview", "folder") or len(A) < 2:
        sys.exit(__doc__)
    if A[0] == "detect":
        cmd_detect(A[1])
    elif A[0] == "grade":
        cmd_grade(A[1], opt("--profile", "auto"), opt("--outdoor", "auto"), "--force" in A)
    elif A[0] == "undo":
        cmd_undo(A[1])
    elif A[0] == "folder":
        cmd_folder(A[1], opt("--profile", "auto"), opt("--outdoor", "auto"), opt("--also", None), "--redo" in A)
    else:
        if len(A) < 3:
            sys.exit(__doc__)
        cmd_preview(os.path.abspath(os.path.expanduser(A[1])), A[2], opt("--profile", "auto"), opt("--outdoor", "auto"))
