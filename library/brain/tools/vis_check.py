#!/usr/bin/env python3
"""vis_check.py <project|id> [--slot t3] [--json]   Check every Visuals option's words before the owner sees them.

For each option with a page (html) in the project's visuals.json, at its still and at the end of its animation:
  - words drawn on other words (the owner 2026-11-08: "avoid those text overlap error");
  - words where the captions go for that moment, when the caption stays on (an option with words takes the caption's place:
    AURAi options always, any option on a 16:9 reel) (the creator's caption spot for the layout, and for a full-screen page
    also the spot the render puts captions under a full animation), so a graphic's line never sits under a caption;
  - words off the frame, spilling out of their shape, or cut off (fit.text_problems);
  - ANY graphic drawn in FRONT of the creator where the caption goes (a badge, card, picture, panel: read from the option's
    see-through thumb), when the caption stays on (the owner 2026-11-09, after the Word Swap badge landed on a wrapped caption:
    "not just for this tempalte, update our system as well"). The Visuals preview moves its caption off such a graphic
    (aura-ui studio.js capClear); the build must too, by one measured rule (word-swap/scripts/ws_layout.py is the worked
    example). A graphic behind the creator, or one that carries the line's words, is fine.
Exit 1 when any option fails, with one line per problem. Read-only: it never edits a page.
Runs on any template; the frame (16:9 or 9:16) comes from Clyp's edit_frame.py.
"""
import argparse, importlib.util, json, os, sys

BRAIN = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, BRAIN)
from brain import fit  # noqa: E402

ROOT = os.path.dirname(os.path.dirname(BRAIN))
STUDIO = os.path.join(ROOT, ".studio-data", "projects")
EF = os.path.join(ROOT, ".claude", "skills", "edit-studio", "scripts", "edit_frame.py")


def frame_of(P):
    spec = importlib.util.spec_from_file_location("edit_frame", EF); m = importlib.util.module_from_spec(spec); spec.loader.exec_module(m)
    return m.frame(P)


def page_path(P, html):
    return html if os.path.isabs(html) else os.path.join(P, html)


def zones(P, sl, op, wide):
    pl = op.get("place") or sl.get("place") or {}
    layout = "split" if pl.get("cam") == "split" or sl.get("layout") == "split" else "full"
    z = [fit.caption_zone(P, layout, wide)]
    if layout == "full" and (pl.get("cam") == "none" or op.get("full") or "stage" in open(page_path(P, op["html"]), encoding="utf-8").read()):
        # a full-screen animation: the render puts its caption under the graphic (16:9 y 930 / 1080, 9:16 the engine's own spot)
        W, H = (1920, 1080) if wide else (1080, 1920)
        y = 930 if wide else 1180
        z.append({"x0": W * 0.2, "x1": W * 0.8, "y0": y - 10, "y1": y + (70 if wide else 90), "why": "the caption under a full-screen animation"})
    return z


def worded(op):
    fl = op.get("fields") or []
    fl = list(fl.values()) if isinstance(fl, dict) else fl          # a brain option keeps its fill as {name: text}
    return bool(op.get("words")) or any(str((f.get("text") if isinstance(f, dict) else f) or "").strip() for f in fl)


def steps_aside(op, wide):
    """The caption isn't drawn while this option is on screen: AURAi options with words (asset-search rule 11), and on a 16:9
    reel any graphic with words (the template's hide rule), so only its own words need checking."""
    ours = bool(op.get("libraryId")) or "AURAi" in str(op.get("source") or "")
    return worded(op) and (ours or wide)


def drawn_in(png, zone, wide):
    """share of a caption zone the option's see-through thumb draws on (0-1), or None without a usable thumb"""
    try:
        from PIL import Image
        im = Image.open(png)
        if im.mode != "RGBA":
            return None
        W, H = (1920, 1080) if wide else (1080, 1920)
        a = im.split()[-1].resize((W // 8, H // 8))
        x0, x1, y0, y1 = [max(0, int(v / 8)) for v in (zone["x0"], zone["x1"], zone["y0"], zone["y1"])]
        box = a.crop((x0, y0, min(W // 8, x1), min(H // 8, y1)))
        px = list(box.getdata())
        return sum(1 for v in px if v > 60) / max(1, len(px))
    except Exception:
        return None


def main():
    ap = argparse.ArgumentParser(); ap.add_argument("project"); ap.add_argument("--slot"); ap.add_argument("--json", action="store_true")
    a = ap.parse_args()
    P = a.project if os.path.isdir(a.project) else os.path.join(STUDIO, a.project)
    V = json.load(open(os.path.join(P, "visuals.json")))
    wide = frame_of(P) == "16:9"
    bad, report = 0, []
    for sl in V.get("slots", []):
        if a.slot and sl.get("id") != a.slot:
            continue
        for i, op in enumerate(sl.get("options", [])):
            if not op.get("html") or not os.path.exists(page_path(P, op["html"])):
                continue
            probs, _ = fit.text_problems(page_path(P, op["html"]), wide, length=max(1.0, float(sl.get("t1", 4)) - float(sl.get("t0", 0))),
                                         cam=(op.get("place") or {}).get("cam", "full"), keep_clear=[] if steps_aside(op, wide) else zones(P, sl, op, wide))
            probs = [x for x in probs if "words on screen" not in x]      # how much text is asset-search's call, not an error
            pl = op.get("place") or sl.get("place") or {}
            thumb = op.get("thumb") or ""
            if thumb.lower().endswith(".png") and not steps_aside(op, wide) and not op.get("ownCaption") and not pl.get("behind"):
                for z in zones(P, sl, op, wide):
                    share = drawn_in(page_path(P, thumb), z, wide)
                    if share is not None and share > 0.08:
                        probs.append(f"a graphic is drawn where the caption goes ({z['why']}, {share:.0%} of it): the build must move the "
                                     f"caption clear of it by one measured rule (or move the graphic), never one on top of the other")
                        break
            report.append({"slot": sl.get("id"), "option": i, "label": op.get("label"), "problems": probs})
            if probs:
                bad += 1
                if not a.json:
                    print(f"FAIL {sl.get('id')} option {i + 1} ({op.get('label')}): " + "; ".join(probs))
    if a.json:
        print(json.dumps(report, indent=1))
    else:
        print(f"{len(report)} options checked, {bad} with problems ({'16:9' if wide else '9:16'})")
    sys.exit(1 if bad else 0)


if __name__ == "__main__":
    main()
