#!/usr/bin/env python3
"""edit_frame.py <project_dir|id>   prints the edit's frame: 9:16 or 16:9 (AURAi addition, 2026-11-08, approved by the owner).

The one rule every part of the Studio uses for the shape of an edit:
  - a long-form style (catalog kind "long") or a 16:9 style keeps 16:9, as before;
  - horizontal footage (media.json aspect "16:9") on a short-form template that can edit wide (catalog "wideFootage": true)
    is edited on a 16:9 canvas, the way long-form is. the owner: "if the footage is 16:9 ratio, u have to edit only within that,
    no crossing and doing edit on black border";
  - everything else is a 9:16 reel, as before.
the owner's test for which templates the footage rule is about (2026-11-20): does the build crop or zoom the creator's own
recording to fit the frame? Yes -> the edit keeps the footage's shape. A cut-out template that removes the background and
places the creator on a scene it builds (catalog "cutoutOnly": true) is not cropping the recording, so it keeps its 9:16
whatever the footage's shape ("if we gonna do the background remove, no need to apply that rule"). A template that does
both (cuts out some moments, shows the camera frame in others) crops the recording, so the rule applies.
A saved style (<skills>/<id>/studio-style.json) has its base template's shape.
"""
import json, os, sys

HERE = os.path.dirname(os.path.abspath(__file__))
HOME = os.path.expanduser(os.environ.get("STUDIO_HOME", "~/edit-studio"))
_CAT = {}


def _rd(f, d=None):
    try:
        return json.load(open(f))
    except (OSError, ValueError):
        return d


def styles():
    if not _CAT:
        _CAT.update({s["id"]: s for s in (_rd(os.path.join(HERE, "..", "catalog", "catalog.json"), {}) or {}).get("styles", [])})
    return _CAT


def base_style(sid):
    """The catalog entry of a style id, following a saved style to its base template."""
    if not sid:
        return {}
    S = styles()
    if sid in S:
        return S[sid]
    sk = os.path.expanduser(os.environ.get("CLAUDE_SKILLS_DIR", "~/.claude/skills"))
    mine = _rd(f"{sk}/{sid}/studio-style.json") or {}
    return S.get(mine.get("base"), {}) if mine else {}


def style_of(P):
    C = _rd(f"{P}/choices.json", {}) or {}
    return C.get("style") or (((_rd(f"{P}/suggest.json", {}) or {}).get("recommended") or [{}])[0] or {}).get("style")


def frame(P, sid=None):
    """'16:9' or '9:16' for project folder P (sid: the style to ask about, default the project's)."""
    st = base_style(sid or style_of(P))
    if st.get("kind") == "long" or st.get("aspect") == "16:9":
        return "16:9"
    if st.get("cutoutOnly"):
        return "9:16"
    media = _rd(f"{P}/media.json", {}) or {}
    if st.get("wideFootage") and media.get("aspect") == "16:9" and st.get("kind") in ("reel", None):
        return "16:9"
    return "9:16"


def wide_reel(P, sid=None):
    """A short-form template edited on a 16:9 canvas because the footage is horizontal (not a long-form style)."""
    st = base_style(sid or style_of(P))
    return frame(P, sid) == "16:9" and st.get("kind") != "long" and st.get("aspect") != "16:9"


def _proj(a):
    return a if os.path.isdir(a) else os.path.join(HOME, "projects", a)


if __name__ == "__main__":
    if len(sys.argv) < 2:
        sys.exit(__doc__)
    print(frame(_proj(sys.argv[1])))
