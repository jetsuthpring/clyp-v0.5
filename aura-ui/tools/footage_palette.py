#!/usr/bin/env python3
"""footage_palette.py: pick an edit's colours from the footage itself.

Given a video (or one image), it samples frames, lists the colour sources it can see
(coloured lights, walls, clothes, skin, darks), picks ONE accent source the way
COLOUR-LOGIC.md describes, and prints the palette as JSON:

  vibrant_accent  bright version of the source   -> key words, highlights, glows
  dark_accent     dark, rich version             -> shapes, circles, boxes, bars
  light_ground    white tinted to the source     -> card grounds, text on dark
  dark_ground     black tinted to the source     -> dark grounds, fades, text on light
  muted_on_light  thin filler text on light cards
  muted_on_dark   thin filler text on dark scenes

Usage:
  python3 footage_palette.py VIDEO_OR_IMAGE [--frames 12] [--crop x,y,w,h] [--source auto|light|surface|skin]

Needs numpy + Pillow, and ffmpeg/ffprobe on PATH for video input. Reads the input only.
The shift numbers below are measured from worked examples (see COLOUR-LOGIC.md section 2).
"""
import argparse
import io
import json
import math
import os
import subprocess
import sys

import numpy as np
from PIL import Image

IMAGE_EXT = {".png", ".jpg", ".jpeg", ".webp", ".bmp", ".tif", ".tiff"}

# ---- measured targets (OKLCH) ---------------------------------------------------------
# Worked example: lamp #FACE7C (L.872 C.112 h82) -> gold #F2E186 (L.904 C.113 h99)
#                 -> orange #8E4A2B (L.486 C.102 h44); white -> #F6EBE2 (L.946 C.017 h62);
#                 black -> #15110E (L.181 C.009 h59). Lookbook palettes agree:
#                 tinted whites L.93-.99 C<=.021, tinted blacks L.11-.19 C<=.024.
VIBRANT_L = (0.90, 0.95)      # warm sources: at least as light as the gold (0.904), never past 0.95
VIBRANT_L_COOL = 0.84         # cool sources measured lighter-blue key word at L 0.838
VIBRANT_C = (0.09, 0.15)      # keep the source's colourfulness, never dull, never neon
WARM_HUE_PUSH = 17.0          # warm sources move toward clean yellow (82 -> 99)
WARM_HUE_MAX = 105.0
DARK_L = 0.49                 # dark rich accent sits near mid-dark (0.486 measured)
DARK_C = (0.07, 0.13)
WARM_DARK_HUE_DROP = 38.0     # warm source with no warm surface to borrow: 82 -> 44
SURFACE_HUE_NUDGE = -4.6      # when a warm wall exists: wall h48.7 -> orange h44.1
LIGHT_GROUND = (0.946, 0.017)  # L, C
DARK_GROUND = (0.181, 0.009)
MUTED_ON_LIGHT = (0.45, 0.012)  # measured thin filler text on a light card: #5A534C
MUTED_ON_DARK = (0.78, 0.015)


# ---- colour maths ------------------------------------------------------------------------
def srgb_to_linear(c):
    return np.where(c <= 0.04045, c / 12.92, ((c + 0.055) / 1.055) ** 2.4)


def linear_to_srgb(c):
    c = np.clip(c, 0, 1)
    return np.where(c <= 0.0031308, c * 12.92, 1.055 * np.power(c, 1 / 2.4) - 0.055)


def rgb_to_oklab(rgb):  # rgb: (...,3) floats 0..1
    r, g, b = [srgb_to_linear(rgb[..., i]) for i in range(3)]
    l = 0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b
    m = 0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b
    s = 0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b
    l, m, s = np.cbrt(l), np.cbrt(m), np.cbrt(s)
    L = 0.2104542553 * l + 0.7936177850 * m - 0.0040720468 * s
    A = 1.9779984951 * l - 2.4285922050 * m + 0.4505937099 * s
    B = 0.0259040371 * l + 0.7827717662 * m - 0.8086757660 * s
    return np.stack([L, A, B], -1)


def oklab_to_rgb_unclipped(L, A, B):
    l = (L + 0.3963377774 * A + 0.2158037573 * B) ** 3
    m = (L - 0.1055613458 * A - 0.0638541728 * B) ** 3
    s = (L - 0.0894841775 * A - 1.2914855480 * B) ** 3
    r = 4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s
    g = -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s
    b = -0.0041960863 * l - 0.7034186147 * m + 1.7076147010 * s
    return np.array([r, g, b])


def oklch_to_hex(L, C, h):
    """Convert OKLCH to hex, lowering chroma until the colour fits in sRGB."""
    for _ in range(40):
        A, B = C * math.cos(math.radians(h)), C * math.sin(math.radians(h))
        lin = oklab_to_rgb_unclipped(L, A, B)
        if lin.min() >= -1e-4 and lin.max() <= 1 + 1e-4:
            break
        C *= 0.95
    rgb = linear_to_srgb(lin)
    return "#%02X%02X%02X" % tuple(int(round(v * 255)) for v in np.clip(rgb, 0, 1))


def hex_to_oklch(hx):
    rgb = np.array([int(hx[i:i + 2], 16) for i in (1, 3, 5)]) / 255.0
    L, A, B = rgb_to_oklab(rgb)
    return float(L), float(math.hypot(A, B)), float(math.degrees(math.atan2(B, A)) % 360)


def rel_lum(hx):
    rgb = srgb_to_linear(np.array([int(hx[i:i + 2], 16) for i in (1, 3, 5)]) / 255.0)
    return 0.2126 * rgb[0] + 0.7152 * rgb[1] + 0.0722 * rgb[2]


def contrast(h1, h2):
    a, b = sorted([rel_lum(h1), rel_lum(h2)], reverse=True)
    return round((a + 0.05) / (b + 0.05), 2)


def circ_mean(h1, h2):
    x = math.cos(math.radians(h1)) + math.cos(math.radians(h2))
    y = math.sin(math.radians(h1)) + math.sin(math.radians(h2))
    return math.degrees(math.atan2(y, x)) % 360


def hue_diff(a, b):
    return (a - b + 180) % 360 - 180


def is_warm(h):
    return 20 <= h <= 110


# ---- frame loading -----------------------------------------------------------------------
def load_frames(path, n, crop):
    ext = os.path.splitext(path)[1].lower()
    frames = []
    if ext in IMAGE_EXT:
        frames.append(Image.open(path).convert("RGB"))
    else:
        dur = float(subprocess.run(
            ["ffprobe", "-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", path],
            capture_output=True, text=True, check=True).stdout.strip() or 0)
        if dur <= 0:
            sys.exit("could not read video duration")
        times = [dur * (0.05 + 0.9 * i / max(1, n - 1)) for i in range(n)]
        for t in times:
            out = subprocess.run(
                ["ffmpeg", "-v", "error", "-ss", f"{t:.2f}", "-i", path, "-frames:v", "1",
                 "-f", "image2pipe", "-vcodec", "png", "-"], capture_output=True, check=True).stdout
            if out:
                frames.append(Image.open(io.BytesIO(out)).convert("RGB"))
    out = []
    for im in frames:
        if crop:
            x, y, w, h = crop
            im = im.crop((x, y, x + w, y + h))
        im.thumbnail((320, 320))
        out.append(np.asarray(im).astype(np.float64) / 255.0)
    return out


# ---- analysis ----------------------------------------------------------------------------
def skin_mask(rgb):
    r, g, b = rgb[:, 0] * 255, rgb[:, 1] * 255, rgb[:, 2] * 255
    y = 0.299 * r + 0.587 * g + 0.114 * b
    cb = 128 - 0.168736 * r - 0.331264 * g + 0.5 * b
    cr = 128 + 0.5 * r - 0.418688 * g - 0.081312 * b
    return (cr > 135) & (cr < 175) & (cb > 80) & (cb < 125) & (y > 50) & (r > g) & (g > b)


def kmeans(x, k, iters=25, seed=0):
    rng = np.random.default_rng(seed)
    k = min(k, len(x))
    c = x[rng.choice(len(x), k, replace=False)]
    for _ in range(iters):
        d = ((x[:, None, :] - c[None]) ** 2).sum(-1)
        lab = d.argmin(1)
        new = np.array([x[lab == i].mean(0) if (lab == i).any() else c[i] for i in range(k)])
        if np.allclose(new, c):
            break
        c = new
    return lab


def describe(px_lab, share_of_all, skin_frac):
    L = float(np.median(px_lab[:, 0]))
    A, B = float(np.median(px_lab[:, 1])), float(np.median(px_lab[:, 2]))
    C, h = math.hypot(A, B), math.degrees(math.atan2(B, A)) % 360
    if skin_frac > 0.5 and (L < 0.78 or 30 <= h <= 60):  # bright light passes only if its hue is not a skin hue
        kind = "skin"
    elif L >= 0.78:
        kind = "light"       # a lamp, a lit window, a bright coloured highlight
    elif L >= 0.35:
        kind = "surface"     # a wall, a shirt, a prop
    else:
        kind = "dark"
    temp = "warm" if is_warm(h) else ("green" if 110 < h < 180 else "cool")
    return {"hex": oklch_to_hex(L, C, h), "kind": kind, "temp": temp,
            "share": round(share_of_all, 4), "L": round(L, 3), "C": round(C, 3), "h": round(h, 1)}


def analyse(frames, force=None):
    rgb = np.concatenate([f.reshape(-1, 3) for f in frames])
    lab = rgb_to_oklab(rgb)
    C = np.hypot(lab[:, 1], lab[:, 2])
    skin = skin_mask(rgb)
    hue = np.degrees(np.arctan2(lab[:, 2], lab[:, 1])) % 360
    skin_hue = (hue >= 30) & (hue <= 60)  # face highlights stay in this band; a peach wall light sits above it
    total = len(rgb)

    # 1. colour sources: cluster the coloured pixels (not near-grey, not clipped white)
    colored = (C >= 0.035) & (lab[:, 0] < 0.985)
    sources = []
    if colored.sum() > 50:
        feat = lab[colored] * np.array([1.0, 2.5, 2.5])
        sub = np.arange(len(feat))
        if len(sub) > 40000:
            sub = np.random.default_rng(1).choice(len(sub), 40000, replace=False)
        labels = kmeans(feat[sub], 7)
        scale = colored.sum() / len(sub)
        for i in np.unique(labels):
            m = labels == i
            if m.sum() < 20:
                continue
            idx = np.where(colored)[0][sub[m]]
            d = describe(lab[idx], m.sum() * scale / total, skin[idx].mean())
            sources.append(d)

    # 2. the strongest light source: brightest coloured pixels (the lamp test).
    #    First pass skips skin-like pixels; a bright warm light can look skin-like, so if the
    #    first pass finds nothing worth using, a second pass lets very bright ones back in.
    light = None
    for cand in ((C >= 0.045) & (~skin) & (lab[:, 0] < 0.985),
                 (C >= 0.045) & ((~skin) | ((lab[:, 0] >= 0.78) & ~skin_hue)) & (lab[:, 0] < 0.985)):
        if cand.sum() <= 30:
            continue
        Ls = lab[cand, 0]
        thr = max(0.72, np.quantile(Ls, 0.97))
        top = np.where(cand)[0][Ls >= thr]
        if len(top) >= 15:
            light = describe(lab[top], len(top) / total, 0.0)
            light["kind"] = "light"
            light["note"] = "brightest coloured pixels (light source test)"
            if light["C"] >= 0.05 and light["share"] >= 0.002:
                break

    skin_src = None
    if skin.sum() > 50:
        skin_src = describe(lab[skin], skin.mean(), 1.0)

    dark_px = lab[lab[:, 0] < 0.3]
    darks = describe(dark_px, len(dark_px) / total, 0.0) if len(dark_px) > 20 else None

    # 3. pick ONE accent source
    nonskin = [s for s in sources if s["kind"] in ("light", "surface") and s["C"] >= 0.045]
    def score(s):
        return s["C"] * math.sqrt(s["share"]) * (1.25 if s["kind"] == "light" else 1.0)
    picked, why = None, ""
    if force in (None, "auto", "light") and light and light["C"] >= 0.05 and light["share"] >= 0.002:
        picked, why = light, "bright coloured light in the scene (first choice)"
    if picked is None and force in (None, "auto", "surface", "light") and nonskin:
        picked = max(nonskin, key=score)
        why = f"most colourful {picked['kind']} area in the shot (no single strong coloured light)"
    if picked is None and skin_src:
        picked, why = skin_src, "fallback: skin is the only real colour in the shot"
    if force == "skin" and skin_src:
        picked, why = skin_src, "forced: skin"
    if picked is None:
        picked = {"hex": "#C8A27A", "kind": "none", "L": 0.72, "C": 0.06, "h": 70.0, "share": 0}
        why = "no colour found; neutral warm fallback"
    return sources, light, skin_src, darks, picked, why


def build_palette(picked, sources):
    L0, C0, h0 = picked["L"], picked["C"], picked["h"]
    warm = is_warm(h0)

    v_L = min(max(L0 + 0.03, VIBRANT_L[0] if warm else VIBRANT_L_COOL), VIBRANT_L[1])
    v_C = min(max(C0, VIBRANT_C[0]), VIBRANT_C[1])
    v_h = min(h0 + WARM_HUE_PUSH, WARM_HUE_MAX) if warm and h0 < WARM_HUE_MAX else h0

    # dark accent: borrow the hue of a darker surface of the same family if the footage has one
    family = [s for s in sources if s["kind"] == "surface" and s["C"] >= 0.05
              and -50 <= hue_diff(s["h"], h0) <= 10 and s["hex"] != picked["hex"]]
    if family:
        surf = max(family, key=lambda s: s["C"] * math.sqrt(s["share"]))
        d_h, d_from = (surf["h"] + SURFACE_HUE_NUDGE) % 360, f"surface {surf['hex']} in the footage"
    elif warm:
        d_h, d_from = max(h0 - WARM_DARK_HUE_DROP, 20.0), "source hue moved toward red"
    else:
        d_h, d_from = h0, "source hue kept"
    d_C = min(max(C0 * 0.9, DARK_C[0]), DARK_C[1])

    n_h = circ_mean(h0, d_h)  # neutrals lean to the middle of the accent family
    pal = {
        "vibrant_accent": {"hex": oklch_to_hex(v_L, v_C, v_h),
                           "from": f"{picked['hex']} made brighter and cleaner",
                           "use": "key word in captions, highlights, glows, thin lines and pointers on dark scenes"},
        "dark_accent": {"hex": oklch_to_hex(DARK_L, d_C, d_h), "from": d_from,
                        "use": "shapes: circles, boxes behind a key word, bars, icons, fills on light cards"},
        "light_ground": {"hex": oklch_to_hex(LIGHT_GROUND[0], LIGHT_GROUND[1], n_h),
                         "from": "white tinted toward the accent",
                         "use": "full-screen card ground; plain caption text on dark scenes; text inside a dark-accent box"},
        "dark_ground": {"hex": oklch_to_hex(DARK_GROUND[0], DARK_GROUND[1], n_h),
                        "from": "black tinted toward the accent",
                        "use": "dark grounds and the fade under A-roll captions; headline text on light cards"},
        "muted_on_light": {"hex": oklch_to_hex(MUTED_ON_LIGHT[0], MUTED_ON_LIGHT[1], n_h),
                           "use": "thin filler words on light cards"},
        "muted_on_dark": {"hex": oklch_to_hex(MUTED_ON_DARK[0], MUTED_ON_DARK[1], n_h),
                          "use": "thin filler words on dark scenes"},
    }
    p = {k: v["hex"] for k, v in pal.items()}
    checks = {
        "vibrant_on_dark_ground": contrast(p["vibrant_accent"], p["dark_ground"]),
        "dark_ground_on_light_ground": contrast(p["dark_ground"], p["light_ground"]),
        "light_ground_on_dark_accent": contrast(p["light_ground"], p["dark_accent"]),
        "dark_accent_on_light_ground": contrast(p["dark_accent"], p["light_ground"]),
    }
    warn = [k for k, v in checks.items() if v < 4.5]
    return pal, checks, warn


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("path")
    ap.add_argument("--frames", type=int, default=12)
    ap.add_argument("--crop", help="x,y,w,h in source pixels (use to skip borders or UI)")
    ap.add_argument("--source", default="auto", choices=["auto", "light", "surface", "skin"])
    a = ap.parse_args()
    crop = tuple(int(v) for v in a.crop.split(",")) if a.crop else None
    frames = load_frames(a.path, a.frames, crop)
    if not frames:
        sys.exit("no frames read")
    sources, light, skin_src, darks, picked, why = analyse(frames, a.source)
    pal, checks, warn = build_palette(picked, sources)
    sources.sort(key=lambda s: -s["share"])
    print(json.dumps({
        "input": os.path.basename(a.path),
        "frames_sampled": len(frames),
        "accent_sources_seen": sources,
        "light_source": light,
        "skin": skin_src,
        "darks": darks,
        "picked_source": {**picked, "why": why},
        "palette": pal,
        "contrast": checks,
        "contrast_warnings": warn,
    }, indent=2))


if __name__ == "__main__":
    main()
