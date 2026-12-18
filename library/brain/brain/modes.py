"""The three ways a motion effect can sit in an edit (the owner 2026-11-08): "if its full screen motion style these should
adapt, if its split style, it should adapt, and if its like no background motion only, it should adapt, like not limited
to vertical video or horizontal video only."

  stage    full-screen animation: the graphic owns the frame, no camera (Studio cam "none"; The look's "Full-screen animation")
  split    the camera moves aside or down and the graphic gets its own part of the frame (cam split; "Split screen")
  overlay  no background: the graphic floats over the full camera, above the head, under the chin, beside, or behind the
           head with the creator cut out on top (cam full; The look's "Full screen")

Every aura-kit layout (aura-kit.js LAYOUTS, read via fit.layouts()) is one of these, on one frame (9:16 or 16:9), so an
effect "adapts" by having a working layout of each mode on each frame (tools/kit_test.py builds and checks them).
"""
import json, os

from . import fit, paths

MODES = ("stage", "split", "overlay")
LOOK_TO_MODE = {"full": "overlay", "split": "split", "anim": "stage"}   # The look's layout switches (studio.js LAYS)


def mode(layout):
    """stage | split | overlay for an aura-kit layout ('wide' / 'fill' / 'band' = HyperFrames block fits); None if unknown."""
    if layout in ("fill", "wide"):
        return "stage"
    if layout == "band":
        return "split"
    l = fit.layouts().get(layout)
    if not l:
        return None
    f = l.get("face")
    if not f:
        return "stage"
    if f == "full":
        return "overlay"
    # a face box: the camera is moved. Below the graphic (y > 0) = a split; beside it at the top (lf-aside) = still the
    # whole camera with the graphic next to the creator
    return "split" if f[1] > 0 else "overlay"


def _rd(p, d=None):
    try:
        return json.load(open(p))
    except (OSError, ValueError):
        return d


def _catalog_style(sid):
    """the engine's catalog entry for a style (read only), {} when unknown."""
    for x in (_rd(paths.CATALOG, {}) or {}).get("styles") or []:
        if x.get("id") == sid:
            return x
    return {}


def look_modes(project, tpl=None):
    """The modes this edit uses, decided exactly like the Studio's The look (aura-ui/studio.js layoutsOn / effective()):
    the switches (choices.json look.layoutsOn) count only when they were set on THIS project's style (look.layoutsFor ==
    choices.style); switches left from a style the creator looked at earlier, or with no layoutsFor, are ignored and the
    style's own layouts apply (a layout lent by a mixed-in style when the style isn't 16:9 long-form). Caption, Screen +
    Camera and clone styles never use the switches. All three modes when nothing says."""
    ch = _rd(f"{project}/choices.json", {}) or {}
    style, look = ch.get("style"), ch.get("look") or {}
    if tpl is None:
        tpl = (_rd(paths.TEMPLATES, {}) or {}).get(style or "", {})
    cat = _catalog_style(style)
    base = (tpl or {}).get("layouts") or cat.get("layouts") or []
    long_ = (tpl or {}).get("kind") == "long" or cat.get("kind") == "long" or cat.get("aspect") == "16:9"
    for m in ch.get("mix") or []:                # studio.js effective(): a mixed-in style can lend its layouts
        if isinstance(m, dict) and "layout" in (m.get("parts") or []) and m.get("style") != style and not long_:
            lent = _catalog_style(m.get("style"))
            if lent:
                base = lent.get("layouts") or base
                break
    on = look.get("layoutsOn")
    kind = (tpl or {}).get("kind") or cat.get("kind")
    if isinstance(on, dict) and style and look.get("layoutsFor") == style and kind != "caption" \
            and not cat.get("screenInput") and not cat.get("clone"):
        lays = [l for l in ("full", "split", "anim") if (on[l] if l in on else l in base)] or base
    else:
        lays = base
    out = [LOOK_TO_MODE[l] for l in lays if l in LOOK_TO_MODE]
    return list(dict.fromkeys(out)) or list(MODES)


def of_option(o):
    """The mode of a built Visuals option, from where the Studio puts the camera (place.cam): works for every family,
    including HyperFrames blocks, whose 'fill' is a stage when opaque and an overlay when see-through."""
    cam = ((o or {}).get("place") or {}).get("cam", "full")
    return "stage" if cam == "none" else "split" if cam in ("split", "splitTop", "panel") else "overlay"
