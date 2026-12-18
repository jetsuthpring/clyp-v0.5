"""Burmese through Pillow-drawn styles, the engine's scripts unchanged (Part 2).

Pillow here has no RAQM layout (no FriBiDi), so `draw.text("ကျွန်တော်")` comes out unshaped: vowel signs and medials in the
wrong place, stacked consonants broken, measured widths wrong. Several styles draw their captions, labels and cards with
Pillow (cutout-backdrop, cutout-grid, ranking-format, top-five, overhead/below-head explainers, origin-story, yap-and-show,
screen-camera-tutorial, big-type-stack's measuring ...). install() patches Pillow IN THIS PROCESS ONLY so that any string
holding Myanmar letters is measured and drawn by the same headless Chrome HyperFrames renders with (my/shape.mjs, HarfBuzz),
with the style's own font first and its Myanmar twin after it (the faces my/inject.py uses). Strings with no Myanmar letter
go through Pillow untouched: English is drawn exactly as before.

Patched: ImageDraw.text / textbbox / textlength / multiline_text, FreeTypeFont.getlength / getbbox / getmask2 (Pillow's own
text path). Semantics follow Pillow: anchors (la, mm, ms, rs ...), stroke_width + stroke_fill (stroke under the fill), the
draw's blend mode, fill colours in every image mode.

Use it without touching a pack script:
    python3 -m my.run <pack script.py> [args ...]          # this process and every Python it starts (sitecustomize)
or in code:  from my import pilshape; pilshape.install()
"""
import atexit, base64, io, json, os, subprocess, sys, threading

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.dirname(HERE))
from my import inject

_MY = inject.HAS_MY
_proc = None
_lock = threading.Lock()
_cache = {}
_n = [0]


def _start():
    global _proc
    if _proc and _proc.poll() is None:
        return _proc
    from my.qa import tools
    pup, chrome = tools()
    _proc = subprocess.Popen(["node", f"{HERE}/shape.mjs", pup, chrome], stdin=subprocess.PIPE, stdout=subprocess.PIPE,
                             stderr=subprocess.DEVNULL, text=True, bufsize=1)
    atexit.register(_stop)
    return _proc


def _stop():
    if _proc and _proc.poll() is None:
        try:
            _proc.stdin.write('{"op":"quit"}\n'); _proc.stdin.flush(); _proc.wait(3)
        except Exception:
            _proc.kill()


def _ask(q):
    k = json.dumps(q, sort_keys=True)
    if k in _cache:
        return _cache[k]
    with _lock:
        p = _start()
        _n[0] += 1
        q = dict(q, id=_n[0])
        p.stdin.write(json.dumps(q, ensure_ascii=False) + "\n"); p.stdin.flush()
        r = json.loads(p.stdout.readline())
    if r.get("error"):
        raise RuntimeError(f"Burmese shaping failed: {r['error']}")
    _cache[k] = r
    return r


# ---------- the faces for a Pillow font
def _weight(font):
    try:
        style = font.getname()[1] or ""
    except Exception:
        style = ""
    return inject.implied_weight(style, getattr(font, "path", "") or "") or 400


def faces(font):
    """[style's own font file, its Myanmar twin file] for a FreeTypeFont."""
    path = os.path.abspath(getattr(font, "path", "") or "") if isinstance(getattr(font, "path", None), str) else ""
    try:
        fam = font.getname()[0] or ""
    except Exception:
        fam = ""
    twin = inject.twin_for(fam, path)
    w = _weight(font)
    files = inject.TWIN_FILES[twin]
    f = min(files, key=lambda o: 0 if o[0] <= w <= o[1] else min(abs(w - o[0]), abs(w - o[1])))[2]
    out = [path] if path and os.path.exists(path) and not path.endswith((".ttc", ".otc")) else []
    return out + [os.path.join(inject.FONTS, f)]


def _q(font, text, op, stroke=0):
    return {"op": op, "text": text, "fonts": faces(font), "size": float(getattr(font, "size", 10)), "weight": _weight(font),
            "stroke": float(stroke or 0)}


def measure(font, text):
    return _ask(_q(font, text, "measure"))


def _metrics(font):
    try:
        return font.getmetrics()
    except Exception:
        s = float(getattr(font, "size", 10)); return (s * 0.9, s * 0.25)


def _offset(font, text, anchor, m):
    """Pen origin (x, baseline y) relative to the anchor point, Pillow's rules."""
    anchor = anchor or "la"
    h, v = anchor[0], anchor[1]
    asc, desc = _metrics(font)
    dx = {"l": 0, "m": -m["w"] / 2, "r": -m["w"], "s": 0}.get(h, 0)
    dy = {"a": asc, "t": m["a"], "m": (asc - desc) / 2, "s": 0, "b": -m["d"], "d": -desc}.get(v, asc)
    return dx, dy


def _png(b64):
    from PIL import Image
    return Image.open(io.BytesIO(base64.b64decode(b64))).getchannel("A")


# ---------- the patches
_orig = {}


def install():
    from PIL import ImageDraw, ImageFont, ImageColor
    if _orig:
        return
    D, F = ImageDraw.ImageDraw, ImageFont.FreeTypeFont
    _orig.update(text=D.text, textbbox=D.textbbox, textlength=D.textlength, multiline_text=D.multiline_text,
                 getlength=F.getlength, getbbox=F.getbbox, getmask2=F.getmask2)

    def is_my(text):
        return isinstance(text, str) and bool(_MY.search(text))

    def getlength(self, text, *a, **k):
        if not is_my(text):
            return _orig["getlength"](self, text, *a, **k)
        return measure(self, text)["w"]

    def getbbox(self, text, mode="", direction=None, features=None, language=None, stroke_width=0, anchor=None, *a, **k):
        if not is_my(text):
            return _orig["getbbox"](self, text, mode, direction, features, language, stroke_width, anchor, *a, **k)
        m = measure(self, text)
        dx, dy = _offset(self, text, anchor, m)
        s = stroke_width or 0
        return (round(dx - m["l"] - s), round(dy - m["a"] - s), round(dx + m["r"] + s), round(dy + m["d"] + s))

    def getmask2(self, text, mode="", *a, **k):
        if not is_my(text):
            return _orig["getmask2"](self, text, mode, *a, **k)
        sw = k.get("stroke_width", 0) or 0
        m = _ask(dict(_q(self, text, "draw", sw), pad=0))
        im = _png(m.get("stroke") or m["png"])
        asc, _ = _metrics(self)
        return im.im, (int(-m["ox"]), int(asc - m["oy"]))

    def textlength(self, text, font=None, direction=None, features=None, language=None, embedded_color=False, *a, **k):
        if not is_my(text):
            return _orig["textlength"](self, text, font, direction, features, language, embedded_color, *a, **k)
        return measure(font or self.getfont(), text)["w"]

    def textbbox(self, xy, text, font=None, anchor=None, spacing=4, align="left", direction=None, features=None,
                 language=None, stroke_width=0, embedded_color=False, *a, **k):
        if not is_my(text):
            return _orig["textbbox"](self, xy, text, font, anchor, spacing, align, direction, features, language, stroke_width,
                                     embedded_color, *a, **k)
        font = font or self.getfont()
        if "\n" in text:
            boxes = [textbbox(self, (xy[0], xy[1] + i * _line(font, spacing)), ln, font, anchor, spacing, align,
                              stroke_width=stroke_width) for i, ln in enumerate(text.split("\n"))]
            return (min(b[0] for b in boxes), min(b[1] for b in boxes), max(b[2] for b in boxes), max(b[3] for b in boxes))
        b = font.getbbox(text, stroke_width=stroke_width, anchor=anchor)
        return (b[0] + xy[0], b[1] + xy[1], b[2] + xy[0], b[3] + xy[1])

    def _line(font, spacing):
        try:
            return _orig["getbbox"](font, "A")[3] + spacing
        except Exception:
            return float(getattr(font, "size", 10)) * 1.2 + spacing

    def _ink(self, fill):
        im = self._image
        if fill is None:
            fill = self.ink if False else (255 if im.mode in ("L", "1") else (255, 255, 255, 255) if "A" in im.mode else (255, 255, 255))
        if isinstance(fill, str):
            fill = ImageColor.getcolor(fill, im.mode if im.mode in ("RGB", "RGBA", "L", "LA") else "RGBA")
        if isinstance(fill, (int, float)):
            fill = int(fill)
            return fill, 255
        fill = tuple(int(x) for x in fill)
        alpha = fill[3] if len(fill) > 3 else 255
        if im.mode == "RGBA" and len(fill) == 3:
            fill = fill + (255,)
        if im.mode == "RGB":
            fill = fill[:3]
        if im.mode == "L":
            fill = int(round(0.299 * fill[0] + 0.587 * fill[1] + 0.114 * fill[2]))
        return fill, alpha

    def _paste(self, fill, mask, x, y):
        im = self._image
        col, alpha = _ink(self, fill)
        blend = im.mode != "RGBA" or getattr(self, "_aurai_blend", False)
        if alpha < 255 and blend:
            mask = mask.point(lambda v: v * alpha // 255)
        im.paste(col, (x, y, x + mask.size[0], y + mask.size[1]), mask)

    def text(self, xy, text, fill=None, font=None, anchor=None, spacing=4, align="left", direction=None, features=None,
             language=None, stroke_width=0, stroke_fill=None, embedded_color=False, *a, **k):
        if not is_my(text):
            return _orig["text"](self, xy, text, fill, font, anchor, spacing, align, direction, features, language,
                                 stroke_width, stroke_fill, embedded_color, *a, **k)
        font = font or self.getfont()
        if k.get("font_size") and hasattr(font, "font_variant"):
            font = font.font_variant(size=k["font_size"])
        if "\n" in text:
            return multiline_text(self, xy, text, fill, font, anchor, spacing, align, stroke_width=stroke_width, stroke_fill=stroke_fill)
        sw = stroke_width or 0
        m = _ask(_q(font, text, "draw", sw))
        dx, dy = _offset(font, text, anchor, m)
        x, y = int(round(xy[0] + dx - m["ox"])), int(round(xy[1] + dy - m["oy"]))
        if sw and m.get("stroke"):
            _paste(self, stroke_fill if stroke_fill is not None else fill, _png(m["stroke"]), x, y)
            if stroke_fill is None:
                return
        _paste(self, fill, _png(m["png"]), x, y)

    def multiline_text(self, xy, text, fill=None, font=None, anchor=None, spacing=4, align="left", direction=None,
                       features=None, language=None, stroke_width=0, stroke_fill=None, embedded_color=False, *a, **k):
        if not is_my(text):
            return _orig["multiline_text"](self, xy, text, fill, font, anchor, spacing, align, direction, features, language,
                                           stroke_width, stroke_fill, embedded_color, *a, **k)
        font = font or self.getfont()
        lines = text.split("\n")
        lh = _line(font, spacing)
        widths = [self.textlength(ln, font=font) for ln in lines]
        W = max(widths) if widths else 0
        a = anchor or "la"
        y0 = xy[1] - {"m": lh * (len(lines) - 1) / 2, "d": lh * (len(lines) - 1), "b": lh * (len(lines) - 1)}.get(a[1], 0)
        for i, ln in enumerate(lines):
            shift = {"left": 0, "center": (W - widths[i]) / 2, "right": W - widths[i]}.get(align, 0)
            hx = {"l": 0, "m": -W / 2, "r": -W}.get(a[0], 0)
            text(self, (xy[0] + hx + shift, y0 + i * lh), ln, fill, font, "l" + (a[1] if a[1] != "m" else "a"), spacing,
                 stroke_width=stroke_width, stroke_fill=stroke_fill)

    _init = D.__init__

    def __init__(self, im, mode=None):
        _init(self, im, mode)
        self._image = im
        self._aurai_blend = bool(mode and mode != im.mode)

    D.__init__ = __init__
    D.text, D.textbbox, D.textlength, D.multiline_text = text, textbbox, textlength, multiline_text
    F.getlength, F.getbbox, F.getmask2 = getlength, getbbox, getmask2


def installed():
    return bool(_orig)
