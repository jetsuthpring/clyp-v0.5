#!/usr/bin/env python3
"""head_top.py <project> [--force]   Where the top of the creator's head sits in the 9:16 frame, for styles that need room above it.
Writes media.json "headTop": the highest head top (hair or hat included) as a fraction of the 1080x1920 frame, 0 = top edge, with
"headTopFrom": "mask" (Apple Vision's person cut-out on 7 frames across the recording, the same 9:16 crop as cam_full) or "face" (an
estimate from the face box, when the cut-out can't run). Catalog styles list "headroom": the head top they need at or below that
fraction; a head top higher than that means the style needs the camera moved down (move_down.py) or a different style.
studio_prep.py --rest runs this after face tracking, and a failure here never stops prep. Skipped when media.json already has it."""
import json, os, subprocess, sys, tempfile
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from faces import Fail, _proj, crop_box, cutout, face_centre, framed, playback

def rd(f, d=None):
    try: return json.load(open(f))
    except (OSError, ValueError): return d
def frames(v, x, y, cw, ch, T, D):
    px = lambda t: subprocess.run(["ffmpeg", "-nostdin", "-v", "error", "-y", "-ss", f"{t:.2f}", "-i", v, "-frames:v", "1", "-vf", f"crop={cw}:{ch}:{x}:{y},scale=540:960", "-q:v", "3", f"{D}/f.jpg"]).returncode
    for t in T:
        if px(t) == 0 and os.path.exists(f"{D}/f.jpg"): yield t, f"{D}/f.jpg"
def top_of(png, cx, half=0.16, W=270, H=480):
    """First row, from the top, where the person fills a few columns round the face (arms out wide don't count). None = nobody there."""
    a = subprocess.run(["ffmpeg", "-nostdin", "-v", "error", "-i", png, "-vf", f"alphaextract,scale={W}:{H}:flags=area", "-f", "rawvideo", "-pix_fmt", "gray", "-"], capture_output=True).stdout
    if len(a) < W * H: return None
    x0, x1 = max(0, int((cx - half) * W)), min(W, int((cx + half) * W))
    for r in range(H):
        row = a[r * W + x0: r * W + x1]
        if sum(1 for b in row if b >= 128) >= max(4, (x1 - x0) // 12): return r / H
    return None
def measure(P):
    M = rd(f"{P}/media.json", {}) or {}; v = playback(P)
    if not (M.get("width") and M.get("height") and v and os.path.exists(v)): return None, None
    p = json.loads(subprocess.run(["ffprobe", "-v", "error", "-select_streams", "v:0", "-show_entries", "stream=width,height:stream_side_data=rotation:format=duration", "-of", "json", v], capture_output=True, text=True).stdout or "{}")
    s = (p.get("streams") or [{}])[0]; W, H = int(s.get("width") or 0), int(s.get("height") or 0); dur = float((p.get("format") or {}).get("duration") or M.get("duration") or 0)
    if any(abs(int(sd.get("rotation", 0))) % 180 == 90 for sd in s.get("side_data_list") or []): W, H = H, W
    if not (W and H and dur): return None, None
    fj = rd(f"{P}/faces.json", {}) or {}; fc = face_centre(fj, framed(P)) or (0.5, 0.38)
    x, y, cw, ch = crop_box(W, H, 9 / 16, *fc); cx = (fc[0] * W - x) / cw
    tops = []
    with tempfile.TemporaryDirectory() as D:
        for t, jpg in frames(v, x, y, cw, ch, [dur * (0.08 + 0.84 * i / 6) for i in range(7)], D):
            try: cutout(jpg, f"{D}/f.png", P)
            except (Fail, OSError, subprocess.SubprocessError): continue
            r = top_of(f"{D}/f.png", cx)
            if r is not None: tops.append(r)
    if len(tops) >= 2: return round(sorted(tops)[1], 4), "mask"              # the highest, ignoring one odd frame (a raised hand)
    B = ((fj.get("people") or [{}])[0].get("boxes") or [])
    if B:                                                                    # the face box's top, less the forehead and hair above it
        tb = sorted(b[2] for b in B)[len(B) // 10]; hb = sorted(b[4] for b in B)[len(B) // 2]
        return round(max(0.0, ((tb - hb * 0.45) * H - y) / ch), 4), "face"
    return None, None

if __name__ == "__main__":
    if len(sys.argv) < 2 or sys.argv[1] in ("-h", "--help"): print(__doc__); sys.exit(0 if len(sys.argv) > 1 else 2)
    P = _proj(sys.argv[1])
    if not os.path.isfile(f"{P}/project.json"): sys.exit("not a Studio project folder: " + P)
    M = rd(f"{P}/media.json", {}) or {}
    if "headTop" in M and "--force" not in sys.argv: print("headTop already measured:", M["headTop"]); sys.exit(0)
    top, how = measure(P)
    if top is None: print("headTop: nothing to measure (no playback copy, or nobody on camera)"); sys.exit(0)
    M = rd(f"{P}/media.json", {}) or {}; M.update(headTop=top, headTopFrom=how); t = f"{P}/media.json.{os.getpid()}.tmp"
    json.dump(M, open(t, "w"), indent=1); os.replace(t, f"{P}/media.json")
    print(f"headTop {top} (y {round(top * 1920)} of 1920, from the {how})")
