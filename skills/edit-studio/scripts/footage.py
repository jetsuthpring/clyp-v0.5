#!/usr/bin/env python3
"""footage.py: what shape the footage REALLY is (AURAi addition, 2026-11-08, part of the 16:9 change the owner approved).

the owner: "even its horizontal video, its trying to edit on black border and the layout doesnt change too. add that footage
detective system". A horizontal recording can arrive inside a tall file: a 1080x1920 export (CapCut, a phone, or AURAi's
old fit_horizontal.py copy) with the wide picture in a band and black above and below. By its file size it is 9:16, so the
Studio made a 9:16 reel and laid the edit over the black. This looks at the picture itself:

  - a tall file whose picture (inside the black, found with ffmpeg cropdetect) is wider than tall is horizontal footage.
    The edit is made from the horizontal picture alone: the original recording when the copy says where it came from
    (<copy>.aurai.json, written by fit_horizontal.py), otherwise a copy of just the picture (black cut away, never
    stretched) in the project's footage/ folder. media.json then says 16:9 and edit_frame.py gives the 16:9 edit.
  - a wide file with film bars baked in (2.35:1 inside 16:9) stays as it is: the owner uses those bars as canvas.
  - anything else is left alone.

  footage.py check <video>         what the picture is, as JSON (read-only)
  footage.py fix <project|id>      point an existing project at its horizontal picture and redo what depends on the
                                   file (media.json, thumbnail, playback copy, face tracking, camera layers). The cut, the
                                   transcript, the audio and the creator's choices stay (same recording, same timing);
                                   saved spots for text (look.pos) are cleared, since they were spots on the tall frame.
Used by studio_prep.py before it probes a new video.
"""
import json, os, re, shutil, subprocess, sys
from collections import Counter

HOME = os.path.expanduser(os.environ.get("STUDIO_HOME", "~/edit-studio"))
WIDE_PICTURE = 1.3          # a picture this much wider than tall is horizontal footage (16:9 = 1.78, 4:3 = 1.33)


def _probe(src):
    r = subprocess.run(["ffprobe", "-v", "error", "-select_streams", "v:0", "-show_entries",
                        "stream=width,height:stream_side_data=rotation:stream_tags=rotate:format=duration", "-of", "json", src],
                       capture_output=True, text=True)
    j = json.loads(r.stdout or "{}"); s = (j.get("streams") or [{}])[0]
    w, h = int(s.get("width") or 0), int(s.get("height") or 0)
    rot = next((int(d["rotation"]) for d in s.get("side_data_list") or [] if "rotation" in d), int((s.get("tags") or {}).get("rotate", 0)))
    if abs(rot) % 180 == 90:
        w, h = h, w
    return w, h, float((j.get("format") or {}).get("duration") or 0)


def picture(src, w=None, h=None, dur=None):
    """The picture inside any black around it: (cw, ch, x, y) in display pixels, or None when nothing is black.
    Five moments must mostly agree, so one dark shot never reads as bars."""
    if w is None:
        w, h, dur = _probe(src)
    seen = Counter()
    for t in [dur * f for f in (0.1, 0.3, 0.5, 0.7, 0.9)] if dur else [0.5]:
        r = subprocess.run(["ffmpeg", "-v", "info", "-ss", f"{t:.2f}", "-i", src, "-t", "1.5", "-vf", "cropdetect=24:2:0", "-an", "-f", "null", "-"],
                           capture_output=True, text=True)
        m = re.findall(r"crop=(\d+):(\d+):(\d+):(\d+)", r.stderr)
        if m:
            seen[tuple(map(int, m[-1]))] += 1
    if not seen:
        return None
    (cw, ch, x, y), n = seen.most_common(1)[0]
    if n * 2 <= sum(seen.values()) or (cw >= w - 8 and ch >= h - 8) or cw < 64 or ch < 64:
        return None
    return cw, ch, x, y


def original_of(src):
    """The recording an AURAi copy was made from (fit_horizontal.py leaves <copy>.aurai.json beside it), if it still exists."""
    j = {}
    try:
        j = json.load(open(src + ".aurai.json"))
    except (OSError, ValueError):
        pass
    o = j.get("original")
    return o if o and os.path.isfile(o) else None


def check(src):
    w, h, dur = _probe(src)
    out = {"file": src, "width": w, "height": h, "file_shape": "9:16" if h > w else ("1:1" if h == w else "16:9")}
    if h > w:
        pic = picture(src, w, h, dur)
        out["picture"] = list(pic) if pic else None
        if pic and pic[0] / pic[1] >= WIDE_PICTURE:
            out["footage"] = "16:9"
            out["why"] = f"a {w}x{h} file with a {pic[0]}x{pic[1]} horizontal picture inside black bars"
            out["original"] = original_of(src)
        else:
            out["footage"] = "9:16"
    else:
        out["footage"] = out["file_shape"]
    return out


def horizontal_source(src, project):
    """The file the Studio should edit from: the original recording, a picture-only copy, or src itself when the footage
    is what its file says. Returns (path, note) - note is None when nothing changed."""
    c = check(src)
    if c["file_shape"] != "9:16" or c.get("footage") != "16:9":
        return src, None
    if c.get("original"):
        ow, oh, _ = _probe(c["original"])
        if ow > oh:
            return c["original"], f"{c['why']}: editing the original recording ({os.path.basename(c['original'])}) in 16:9"
    cw, ch, x, y = c["picture"]
    cw, ch = cw // 2 * 2, ch // 2 * 2
    os.makedirs(os.path.join(project, "footage"), exist_ok=True)
    out = os.path.join(project, "footage", os.path.splitext(os.path.basename(src))[0] + " (picture).mp4")
    if not os.path.exists(out):
        tmp = out[:-4] + ".tmp.mp4"
        r = subprocess.run(["ffmpeg", "-v", "error", "-y", "-i", src, "-map", "0:v:0", "-map", "0:a?", "-vf", f"crop={cw}:{ch}:{x}:{y}",
                            "-c:v", "libx264", "-crf", "14", "-preset", "medium", "-pix_fmt", "yuv420p", "-c:a", "copy", tmp],
                           capture_output=True, text=True)
        if r.returncode != 0:
            return src, None              # never stop prep over this: the tall file still works as a 9:16 edit
        os.replace(tmp, out)
    return out, f"{c['why']}: editing just the picture ({cw}x{ch}, the black cut away) in 16:9"


def _proj(a):
    return a if os.path.isdir(a) else os.path.join(HOME, "projects", a)


def fix(P):
    proj = json.load(open(os.path.join(P, "project.json")))
    src = proj["source"]
    new, note = horizontal_source(src, P)
    if not note:
        print(json.dumps({"changed": False, "footage": check(src).get("footage"), "source": src}))
        return
    nw, nh, ndur = _probe(new); _, _, odur = _probe(src)
    if abs(ndur - odur) > 0.1:
        sys.exit(f"Not changed: {os.path.basename(new)} is {ndur:.2f} s and the project's video {odur:.2f} s, so the cut wouldn't line up.")
    keep = os.path.join(P, "footage", "before-16x9"); os.makedirs(keep, exist_ok=True)
    for f in ("project.json", "media.json", "faces.json", "choices.json", "thumb.jpg"):
        if os.path.exists(os.path.join(P, f)) and not os.path.exists(os.path.join(keep, f)):
            shutil.copy2(os.path.join(P, f), os.path.join(keep, f))
    proj["source"] = new; proj["sourceBefore"] = src
    json.dump(proj, open(os.path.join(P, "project.json"), "w"), indent=1)
    for f in ("media.json", "thumb.jpg", "proxy.mp4", "faces.json"):          # remade from the horizontal picture by studio_prep.py
        try:
            os.remove(os.path.join(P, f))
        except OSError:
            pass
    shutil.rmtree(os.path.join(P, "faces"), ignore_errors=True)
    shutil.rmtree(os.path.join(P, "work", "frames"), ignore_errors=True)
    C = json.load(open(os.path.join(P, "choices.json"))) if os.path.exists(os.path.join(P, "choices.json")) else {}
    L = C.get("look") or {}
    for k in ("pos", "autoPos", "capByLayout"):
        L.pop(k, None)
    if C:
        C["look"] = L
        json.dump(C, open(os.path.join(P, "choices.json"), "w"), indent=1)
    print(json.dumps({"changed": True, "note": note, "source": new, "was": src, "size": f"{nw}x{nh}",
                      "next": "run studio_prep.py <project> (media.json, thumbnail, playback copy, faces), then studio_media.py for the camera layers"}))


if __name__ == "__main__":
    if len(sys.argv) < 3 or sys.argv[1] not in ("check", "fix"):
        sys.exit(__doc__)
    if sys.argv[1] == "check":
        print(json.dumps(check(os.path.abspath(os.path.expanduser(sys.argv[2]))), indent=1))
    else:
        fix(_proj(sys.argv[2]))
