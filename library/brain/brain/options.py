"""Turn a real asset into a visuals.json option exactly as the engine's protocol describes (references/protocol.md):
  B-roll  -> {src: the clip itself, in: the second it starts on, thumb: one frame at `in`}  (like the styles' own B-roll
             options, so an editable export can put the real clip on V2)
  picture -> {src: the picture, thumb: the same picture}
  kit / gfx / look -> the aura-library generator (lib_option.py: live page + transparent thumb + fields)
Every option also carries `asset` (its id in the index) and `source: "AURAi asset search"`; the Studio shows `label`
and ignores fields it doesn't know. `place` is left out so the slot's own place (the style's) applies.
Motion presets, registry items and reference renders never become options: they are suggestions only.
A kit piece can be offered more than once in a slot, each time in a different layout it supports (`variant`).
HyperFrames blocks that passed the 9:16 test are options too (brain/hfblock.py): layout "fill" (the whole frame) or "band".
Files are written only inside <project>/visuals/brain/ (thumbs) and <project>/visuals/ (lib_option pages).
"""
import json, shutil, os, re, subprocess

from . import paths

SOURCE = "AURAi asset search"
LIB_OPTION = f"{paths.ROOT}/.claude/skills/aura-library/scripts/lib_option.py"
OPTION_ROLE = "visuals-option"


def _short(text, n=60):
    t = re.sub(r"\s+", " ", text or "").strip().rstrip(".")
    t = re.split(r"(?<=[a-z])[.;:]\s", t)[0]
    return t if len(t) <= n else t[: n - 1].rsplit(" ", 1)[0] + "…"


def broll_in(asset, slot_len):
    """Where the clip starts: a steady point from the describer's flow, about a third in, leaving the slot's length."""
    dur = asset.get("duration") or 0
    meta = asset.get("meta") if isinstance(asset.get("meta"), dict) else json.loads(asset.get("meta") or "{}")
    room = max(0.0, dur - (slot_len or 0) - 0.2)
    pts = [0.0] + [f["t"] for f in meta.get("flow", []) if isinstance(f, dict) and f.get("motion") != "shaky"]
    pts = [t for t in pts if t <= room] or [0.0]
    return round(min(pts, key=lambda t: abs(t - room * 0.33)), 2)


KIT_JS = f"{paths.ROOT}/library/motion/aura-kit.js"
_ASPECT = {}


def layout_aspect(layout):
    """The frame a kit layout is drawn for, read from aura-kit.js LAYOUTS (read only): "9:16" or "16:9" (lf-*, pr-full)."""
    if not _ASPECT:
        try:
            _ASPECT.update(re.findall(r'"([\w-]+)":\s*\{\s*name:\s*"[^"]*",\s*aspect:\s*"(\d+:\d+)"', open(KIT_JS, encoding="utf-8").read()))
        except OSError:
            pass
    return _ASPECT.get(layout, "9:16")


def _meta(asset):
    m = asset.get("meta")
    return m if isinstance(m, dict) else json.loads(m or "{}")


def kit_piece(asset, layout=None, piece=None):
    """The aura-kit piece an asset draws: kit:<p> -> p. vibe:<id> (a talking-head vibe, one kit piece in its own world,
    lib_option.py vibe:) -> `piece` when the pick names one, else the piece the vibe itself uses in `layout`."""
    i = asset["id"]
    if not i.startswith("vibe:"):
        return i.split(":", 1)[1]
    m = _meta(asset)
    return piece or (m.get("by_layout") or {}).get(layout) or (m.get("pieces") or [""])[0]


def layouts(asset, all_layouts=False, aspect=None):
    """The layouts an aura-kit piece supports (its index entry). Each one is a real, different composition of the same
    piece (behind the head, three above, split top...): the way to give a slot several distinct options from one strong piece."""
    meta = asset.get("meta") if isinstance(asset.get("meta"), dict) else json.loads(asset.get("meta") or "{}")
    if asset["id"].startswith("hf:") and aspect == "16:9":
        return ["wide"]          # a HyperFrames block is authored 1920x1080: on horizontal footage it plays as it is
    lays = list(meta.get("layouts") or [])
    tested = _kit_status().get(asset["id"].split(":", 1)[-1]) or {} if asset["id"].startswith("kit:") else {}
    if asset["id"].startswith("vibe:"):         # each vibe layout as the effect check found the piece the vibe draws there
        st = _kit_status()
        tested = {l: (st.get(kit_piece(asset, l)) or {}).get(l) or {} for l in lays}
    # counterpart layouts on the other frame (kit_test.py --derive), offered only once they passed the same check
    lays += [l for l, r in tested.items() if r.get("derived") and r.get("ok") and l not in lays]
    if all_layouts:
        return lays + [l for l, r in tested.items() if r.get("derived") and l not in lays]
    # layouts tools/kit_test.py built and found broken (blank, script error, text off the frame) are never offered
    # only layouts drawn for this video's frame: a 16:9 long-form layout on a 9:16 reel runs off the side
    return [l for l in lays if (tested.get(l) or {}).get("ok", True) and (aspect is None or not asset["id"].startswith(("kit:", "vibe:")) or layout_aspect(l) == aspect)]


KIT_STATUS = os.path.join(paths.BRAIN, "kit-status.json")
# "marks on the frame" pieces take pixel positions in their fill, and aura-kit.js's samples are for a 1080x1920 frame.
# On horizontal footage these defaults (the same marks, placed on 1920x1080) go under the pick's own fill.
FRAME_FILL = {"16:9": {"label-box": {"box": [240, 640, 1440, 200]}, "sound-pill": {"y": 860},
                       "form-note": {"point": [1100, 820], "from": [300, 640]}, "callout": {"point": [760, 700], "at": [1140, 420]}}}
KIT_STILL = "Math.min(LEN*0.62, 2.6)"   # where lib_option.py holds a kit page's still (its finished frame)
VISUAL_THUMB = f"{paths.ROOT}/.claude/skills/edit-studio/scripts/visual_thumb.py"


def retake_still(page, t, thumb, wide=False):
    """A kit page whose usual still falls between beats (a word just gone, a card mid-flip) gets its thumb taken at `t`
    instead: a temporary copy of the page with that still, through the pack's visual_thumb.py. The page itself is unchanged,
    so it still plays the whole animation live. Returns True when the thumb was replaced."""
    src = open(page, encoding="utf-8").read()
    if KIT_STILL not in src:
        return False
    tmp = page[:-5] + f"__still{t}.html"
    open(tmp, "w", encoding="utf-8").write(src.replace(KIT_STILL, str(float(t)), 1))
    py = os.path.join(os.environ.get("STUDIO_HOME", os.path.expanduser("~/edit-studio")), ".venv/bin/python3")
    try:
        r = subprocess.run([py if os.access(py, os.X_OK) else "python3", VISUAL_THUMB, tmp, thumb + ".new.png", "--wait", "2500"]
                           + (["--wide"] if wide else []), capture_output=True, text=True, timeout=120)
        if os.path.exists(thumb + ".new.png") and (r.returncode == 0 or "NOT TRANSPARENT" in r.stdout):
            os.replace(thumb + ".new.png", thumb)
            return True
        return False
    finally:
        os.path.exists(tmp) and os.remove(tmp)
        os.path.exists(thumb + ".new.png") and os.remove(thumb + ".new.png")


def _kit_status():
    try:
        return json.load(open(KIT_STATUS))
    except (OSError, ValueError):
        return {}


def variant_key(asset_id, layout=None):
    return f"{asset_id}@{layout}" if layout else asset_id


def face_safe(asset, project, t0, t1, aspect, on=None, exclude=()):
    """{layout: placement} for the layouts of a kit piece that would pass apply's face checks on THIS video, before any
    page is built: drawn for this frame (9:16 / 16:9), a format The look has on (modes.look_modes), clear of the face by
    apply's own rule (fit.layout_place / box_place), and, behind the head, not hidden by the creator past
    fit.HIDDEN_PRECHECK (fit.layout_hidden: apply's hidden_share on what the piece draws there). suggest, apply and the refusal texts all use this one test."""
    from . import fit, modes
    on = on or modes.look_modes(project)
    wide, zone = aspect == "16:9", fit.face_zone(project, t0, t1)
    out = {}
    for l in layouts(asset, aspect=aspect):
        if l in exclude or (modes.mode(l) or "overlay") not in on:
            continue
        where, ok = fit.layout_place(l, zone, wide, piece=kit_piece(asset, l))
        if not ok:
            continue
        if where == "marks on the frame" and zone and not _marks_clear(asset, aspect, zone):
            continue                         # its marks (FRAME_FILL) would land on this face: give positions in fill
        if fit.behind(l):
            hid = fit.layout_hidden(project, t0 + 0.05, l, wide, piece=kit_piece(asset, l))
            if hid is not None and hid > fit.HIDDEN_PRECHECK:
                continue
        out[l] = where
    return out


def _marks_clear(asset, aspect, zone):
    """A marks-on-the-frame piece built with its default marks (FRAME_FILL): does every point and box stay off the face?"""
    W, H = (1920, 1080) if aspect == "16:9" else (1080, 1920)
    base = FRAME_FILL.get(aspect, {}).get(kit_piece(asset)) or {}
    m = 0.03 * H
    zx0, zx1, zy0, zy1 = zone["x0"] * W - m, zone["x1"] * W + m, zone["y0"] * H - m, zone["y1"] * H + m
    for v in base.values():
        if isinstance(v, list) and len(v) == 2 and zx0 <= v[0] <= zx1 and zy0 <= v[1] <= zy1:
            return False
        if isinstance(v, list) and len(v) == 4 and min(v[0] + v[2], zx1) > max(v[0], zx0) and min(v[1] + v[3], zy1) > max(v[1], zy0):
            return False
    return True


# kit pieces whose fill.items[].src paints a real picture (aura-kit.js): the ones that can SHOW real video covers
COVER_PIECES = ("reel-cards", "pictures", "photo-stack", "polaroids", "orbit")


def covers_for(project, slot_id):
    """The real covers tools/real_covers.py fetched for a slot (<project>/visuals/real/covers.json, key '<slot>' or
    '<slot>_<n>'), each {file, src (relative to the visuals pages), title, views, url}."""
    try:
        cov = json.load(open(f"{project}/visuals/real/covers.json"))
    except (OSError, ValueError):
        return []
    sid = str(slot_id)
    out = []
    for c in cov if isinstance(cov, list) else []:
        k = str(c.get("key") or "")
        if (k == sid or k.startswith(sid + "_")) and c.get("file") and os.path.exists(c["file"]):
            out.append({"file": c["file"], "src": rel_src(project, c["file"]), "title": c.get("title") or "",
                        "views": c.get("views") or "", "url": c.get("url") or ""})
    return out


def rel_src(project, f):
    """A picture inside <project>/visuals as the page (also in <project>/visuals) reaches it: relative, so it loads both
    from the file (thumb) and from the Studio's server. Anything else is left as it is."""
    vis = os.path.realpath(f"{project}/visuals")
    rf = os.path.realpath(f) if isinstance(f, str) and f.startswith("/") else None
    return os.path.relpath(rf, vis) if rf and rf.startswith(vis + os.sep) else f


def _fill_srcs(fill, project):
    """fill with every absolute picture path inside the project made relative (rel_src); the list of those pictures."""
    used = []

    def walk(o):
        if isinstance(o, dict):
            out = {}
            for k, v in o.items():
                if k == "src" and isinstance(v, str):
                    used.append(v); out[k] = rel_src(project, v)
                else:
                    out[k] = walk(v)
            return out
        return [walk(x) for x in o] if isinstance(o, list) else o
    return walk(fill), used


def cover_credit(project, files):
    """'title · views · url' for each real cover a fill uses (covers.json), joined with ' | '."""
    try:
        cov = json.load(open(f"{project}/visuals/real/covers.json"))
    except (OSError, ValueError):
        return ""
    vis = os.path.realpath(f"{project}/visuals")
    want = {os.path.realpath(f if f.startswith("/") else os.path.join(vis, f)) for f in files}
    got = [c for c in cov if isinstance(c, dict) and c.get("file") and os.path.realpath(c["file"]) in want]
    return " | ".join(" · ".join(x for x in (c.get("title"), c.get("views"), c.get("url")) if x) for c in got)


def frame(src, at, out):
    os.makedirs(os.path.dirname(out), exist_ok=True)
    r = subprocess.run(["ffmpeg", "-v", "error", "-y", "-ss", str(at), "-i", src, "-frames:v", "1", "-vf", "scale=540:-2", "-q:v", "4", out],
                       capture_output=True, text=True)
    return out if r.returncode == 0 and os.path.exists(out) else None


def build(asset, slot, project, pick=None, aspect="9:16"):
    """The option dict for this asset in this slot. `pick` = Claude's choices for it: in, label, fill, text, layout.
    `aspect` = the style's frame (templates.json): kit layouts and HyperFrames blocks are built for it."""
    pick = dict(pick or {})
    if aspect == "16:9":
        pick["wide"] = True
    t, sid = asset["type"], slot["id"]
    slot_len = max(0.1, float(slot["t1"]) - float(slot["t0"]))
    key = re.sub(r"[^\w-]", "-", asset["id"])
    if asset.get("role") != OPTION_ROLE:
        raise ValueError(f"{asset['id']} is a {asset.get('role')} item: suggest it, never offer it as a Visuals option")
    if t == "broll":
        at = float(pick["in"]) if pick.get("in") is not None else broll_in(asset, slot_len)
        if asset.get("duration") and at + slot_len > asset["duration"] + 0.05:
            raise ValueError(f"{asset['id']}: starting at {at} s, the clip ends before the slot does")
        from . import remote
        remote.ensure_local(asset)          # a linked Drive clip comes to this Mac only now, when an edit uses it
        thumb = frame(asset["path"], at + min(0.5, slot_len / 2), f"{project}/visuals/brain/{sid}_{key}.jpg")
        o = {"src": asset["path"], "in": at, "label": pick.get("label") or "Your B-roll: " + _short(asset["text"].split(":", 1)[-1])}
        if thumb: o["thumb"] = thumb
    elif t == "image":
        meta = asset.get("meta") if isinstance(asset.get("meta"), dict) else json.loads(asset.get("meta") or "{}")
        title = asset["text"].split(":", 1)[-1].split(".")[0].strip()
        o = {"src": asset["path"], "thumb": asset["path"], "label": pick.get("label") or "Picture: " + _short(title)}
        if asset.get("licence_class") == "attribution":
            o["credit"] = f"{title}, {meta.get('author') or 'see source'}, {asset.get('licence')}"
    elif asset["id"].startswith("hf:"):
        from . import hfblock
        o = hfblock.option(asset, slot, project, pick)
    elif asset["id"].split(":")[0] in ("kit", "gfx", "look", "vibe"):
        lay = pick.get("layout")
        if asset["id"].startswith(("kit:", "vibe:")):
            ok = layouts(asset, aspect=aspect)
            if lay and lay not in ok:
                every = layouts(asset, all_layouts=True)
                why = (f"layout '{lay}' is drawn for {layout_aspect(lay)}, this video is {aspect}" if lay in every and layout_aspect(lay) != aspect
                       else f"layout '{lay}' failed the effect check (kit-status.json)" if lay in every else f"no layout '{lay}'")
                raise ValueError(f"{asset['id']}: {why} (it can use: {', '.join(ok) or 'none for this frame'})")
            if not lay:
                if not ok:
                    raise ValueError(f"{asset['id']} has no working layout for a {aspect} video")
                lay = next((l for l in ok if l in ("keyword", "full-face")), ok[0])
                pick["layout"] = lay
        vibe = asset["id"].startswith("vibe:")
        if vibe:
            pick["piece"] = kit_piece(asset, lay, pick.get("piece"))
        base = FRAME_FILL.get(aspect, {}).get(kit_piece(asset, lay, pick.get("piece"))) if asset["id"].startswith(("kit:", "vibe:")) else None
        if base:
            pick["fill"] = {**base, **(pick.get("fill") or {})}
        pics = []
        if isinstance(pick.get("fill"), dict):      # real covers / pictures in the fill: reachable from the page
            pick["fill"], pics = _fill_srcs(pick["fill"], project)
        name = f"{sid}_brain_{key}" + (f"_{re.sub(r'[^\w-]', '-', lay)}" if lay else "") + (f"_{pick['piece']}" if vibe else "")
        cmd = ["python3", LIB_OPTION, asset["id"], f"{project}/visuals", "--name", name, "--len", f"{slot_len:.2f}", "--json"]
        if pick.get("fill") is not None: cmd += ["--fill", json.dumps(pick["fill"], ensure_ascii=False)]
        if pick.get("text"): cmd += ["--text", pick["text"]]
        if pick.get("layout"): cmd += ["--layout", pick["layout"]]
        if vibe: cmd += ["--piece", pick["piece"]]
        if pick.get("wide"): cmd += ["--wide"]
        r = subprocess.run(cmd, capture_output=True, text=True)
        if r.returncode != 0:
            raise ValueError(f"{asset['id']}: lib_option.py failed: {(r.stderr or r.stdout).strip()[:300]}")
        o = json.loads(r.stdout.strip())
        if pick.get("label"): o["label"] = pick["label"]
        cr = pick.get("credit")
        cr = " | ".join(map(str, cr)) if isinstance(cr, list) else cr
        if cr or pics:                               # whose videos / pictures these are (covers.json: title · views · url)
            cr = cr or cover_credit(project, pics)
            if cr: o["credit"] = cr
        if lay: o["variant"] = lay
        better = ((_kit_status().get(kit_piece(asset, lay, pick.get("piece"))) or {}).get(lay) or {}).get("still") if asset["id"].startswith(("kit:", "vibe:")) else None
        o["_still"] = better
    else:
        raise ValueError(f"{asset['id']}: no option builder for {t}")
    if o.get("html") and o.get("motion"):
        fit_option(o, asset, slot, project, o.get("variant"), bool(pick.get("wide")), slot_len, check=pick.get("check", True))
    o.pop("_still", None)
    o["source"] = SOURCE
    o["asset"] = asset["id"]
    return o


def _shows(png):
    from .hfblock import looks
    return looks(png) if png and os.path.exists(png) else (0, 0)


def finished_thumb(o, slot_len, still=None, wide=False):
    """The thumb at the kit-status still when there is one, else at the end of the animation (typed words complete, every
    card in) when that frame shows at least as much as the usual one (a piece that fades out at the end keeps its still)."""
    th = o.get("thumb")
    if not th or not os.path.exists(th):
        return
    if still is not None:
        retake_still(o["html"], still, th, wide=wide); return
    old = th + ".old.png"
    shutil.copy2(th, old)
    try:
        before = _shows(old)
        if retake_still(o["html"], round(max(0.5, slot_len - 0.15), 2), th, wide=wide):
            after = _shows(th)
            if after[0] < before[0] - 0.002 or (before[0] > 0.98 and after[1] < before[1] * 0.9):
                os.replace(old, th)
    finally:
        os.path.exists(old) and os.remove(old)


def _fix_it(asset, project, t0, t1, aspect, lay, behind=True):
    """What to do instead, naming only layouts that exist for this frame, whose format is on and that pass here."""
    if not asset["id"].startswith(("kit:", "vibe:")):
        return ("a text look has no other placement: pick a kit piece in a layout clear of the face" if asset["id"].startswith("look:")
                else "pick a piece with a layout clear of the face")
    from . import fit
    ok = {l: w for l, w in face_safe(asset, project, t0, t1, aspect, exclude=(lay,)).items() if behind or not fit.behind(l)}
    if not ok:
        return f"no layout of this piece passes on this {aspect} video with the formats The look has on: pick another piece"
    return "use " + ", ".join(f"'{l}' ({w})" for l, w in ok.items()) + " instead"


def fit_option(o, asset, slot, project, lay, wide, slot_len, check=True):
    """Make a motion option right where it really sits on this video (brain/fit.py), or refuse it (ValueError, the reason):
    behind-head layouts draw the creator cut out on top; a full-stage page gets an opaque ground (the live camera is hidden
    there, a see-through page would show a frozen still); the thumb is the finished frame; the graphic never covers the
    face; the words fit their shapes and aren't a wall of text; the tile is the graphic over the real frame of this moment."""
    from . import fit
    place = o.setdefault("place", {"x": 0.5, "y": 0.5, "w": 1, "h": 1, "cam": "full"})
    if lay and fit.behind(lay):
        place["behind"] = True
    piece = kit_piece(asset, lay, o.get("piece")) if asset["id"].startswith(("kit:", "vibe:")) else asset["id"].split(":", 1)[1]
    if asset["id"].startswith(("kit:", "gfx:", "look:", "vibe:")):
        if place.get("cam") == "none":
            fit.make_opaque(o["html"])
            o["overlay"] = False
            if o.get("thumb"):
                fit.snap(o["html"], o["thumb"], wide)
        finished_thumb(o, slot_len, o.get("_still"), wide)
    elif place.get("cam") == "none":        # a full-frame HyperFrames block
        fit.make_opaque(o["html"]); o["overlay"] = False
    t0, t1 = float(slot["t0"]), float(slot["t1"])
    if check:
        zone = fit.face_zone(project, t0, t1)
        where, cover = fit.placement(o.get("thumb"), place, lay, zone)
        o["placement"] = where
        aspect = "16:9" if wide else "9:16"
        if where == "over face":
            raise ValueError(f"{asset['id']}" + (f" in '{lay}'" if lay else "") + f" covers the face ({cover:.0%} of it): " +
                             _fix_it(asset, project, t0, t1, aspect, lay))
        if place.get("behind"):
            hid = fit.hidden_share(project, t0 + 0.05, o.get("thumb"), wide)
            o["hidden"] = hid
            if hid is not None and hid > fit.HIDDEN_MAX:
                raise ValueError(f"{asset['id']} in '{lay}': the head in front hides {hid:.0%} of it (words lost behind the head): " +
                                 _fix_it(asset, project, t0, t1, aspect, lay, behind=False))
        bad, words = fit.text_problems(o["html"], wide, slot_len, place.get("cam", "full"), piece in fit.RUNS_OFF_EDGE)
        if place.get("behind") and not bad:
            wh = fit.words_hidden(project, t0 + 0.05, fit.qa(o["html"], wide, max(0.5, slot_len - 0.15)).get("lines") or [], wide)
            if wh:
                raise ValueError(f"{asset['id']} in '{lay}': the head in front hides '{wh[0]}' ({wh[1]:.0%} of those words): " +
                                 _fix_it(asset, project, t0, t1, "16:9" if wide else "9:16", lay, behind=False))
        o["words"] = words
        if bad:
            raise ValueError(f"{asset['id']}" + (f" in '{lay}'" if lay else "") + ": " + "; ".join(bad))
    if o.get("thumb"):
        tile = re.sub(r"\.(png|jpg)$", "", o["thumb"]) + "_tile.jpg"
        if fit.composite_tile(project, t0 + 0.05, o["thumb"], place, tile, wide):
            o["thumb"] = tile
    return o
