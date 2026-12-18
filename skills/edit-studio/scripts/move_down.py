#!/usr/bin/env python3
"""move_down.py <project> <pixels | auto> [--no-matte]        Move the creator down the 9:16 frame, for a style that needs room above the head.
move_down.py <project> --undo [--no-matte]                  Put the camera back as it was recorded.
<pixels> = how far down on the 1080x1920 frame (rounded to even). auto = what the chosen style needs: catalog "headroom" less media.json
"headTop". The picture grows upward by stretching its top rows (seamless: a mirror brings the bright wall back above the head and
leaves a line). Run it again with another number and it starts from the recording, so moves never add up.
  - keeps the original as manifest "cam_full_orig" and points manifest "cam_full" at the new file (cam_full_moved.mp4)
  - shifts manifest crops.cam_full, so faces.py hides faces in the right place on the moved camera
  - writes suggest.json "reframe" {"dy": fraction of the frame}: the app's face boxes and safe spots follow it
  - clears work/frames and review/original_720.mp4 (studio_finish.py makes it again from the moved camera)
  - a style with graphics behind the head (catalog "matte", or a mix or hook that needs the cut-out): drops cam_fg and cam_fg_hook and
    runs studio_media.py, so the cut-out is made from the moved camera (about 3 s per second of video). --no-matte leaves that to you.
The chin moves too: captions under it go down by the same pixels. A cut locked again later moves the new camera the same way."""
import json, os, re, shutil, subprocess, sys
HERE = os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0, HERE)
HOME = os.path.expanduser(os.environ.get("STUDIO_HOME", "~/edit-studio"))

def vf(d, w=1080, h=1920):
    """The filter: the top 6 rows stretched to d rows, softly blurred across, on top of the frame less its bottom d rows."""
    return f"[0:v]split[a][b];[a]crop={w}:6:0:0,scale={w}:{d},gblur=sigma=30:sigmaV=2[top];[b]crop={w}:{h - d}:0:0[main];[top][main]vstack,format=yuv420p[v]"
def move(src, dst, d):
    p = subprocess.run(["ffprobe", "-v", "error", "-select_streams", "v:0", "-show_entries", "stream=width,height", "-of", "csv=p=0", src], capture_output=True, text=True).stdout.strip()
    w, h = (int(x) for x in p.split(",")[:2]); tmp = dst + ".tmp.mp4"; fc = vf(d, w, h)
    for enc in (["-c:v", "h264_videotoolbox", "-b:v", "24M"], ["-c:v", "libx264", "-crf", "15", "-preset", "medium"]):
        r = subprocess.run(["ffmpeg", "-nostdin", "-v", "error", "-y", "-i", src, "-an", "-filter_complex", fc, "-map", "[v]", *enc, "-movflags", "+faststart", tmp], capture_output=True, text=True)
        if r.returncode == 0: os.replace(tmp, dst); return
    raise SystemExit("FAILED: couldn't make the moved camera: " + (r.stderr.strip().splitlines() or ["no reason given"])[-1][-200:])

if __name__ == "__main__":
    a = sys.argv[1:]; undo = "--undo" in a; pos = [x for x in a if not x.startswith("--")]
    if a and a[0] in ("-h", "--help") or not pos or (not undo and len(pos) < 2): print(__doc__); sys.exit(0 if a else 2)
    P = os.path.abspath(pos[0]) if os.path.isfile(os.path.join(pos[0], "project.json")) else os.path.join(HOME, "projects", pos[0])
    if not os.path.isfile(f"{P}/project.json"): sys.exit("not a Studio project folder or id: " + pos[0])
    def rd(f, d=None):
        try: return json.load(open(f, encoding="utf-8"))
        except (OSError, ValueError): return d
    def wr(f, o): t = f"{f}.{os.getpid()}.tmp"; json.dump(o, open(t, "w", encoding="utf-8"), indent=1, ensure_ascii=False); os.replace(t, f)
    pj = rd(f"{P}/project.json", {}); cfg = rd(f"{HOME}/config.json", {}) or {}
    base = os.path.expanduser(cfg.get("media_dir") or ""); OUT = os.path.join(base, pj["id"]) if base else f"{P}/media"; MF = f"{OUT}/manifest.json"
    man = rd(MF, {}) or {}
    if not man.get("cam_full") or not os.path.exists(man["cam_full"]): sys.exit("No camera layer yet: run studio_media.py first (it starts at cut next).")
    CAT = rd(os.path.join(HERE, "..", "catalog", "catalog.json"), {}); styles = {s["id"]: s for s in CAT["styles"]}; C = rd(f"{P}/choices.json", {}) or {}; sug = rd(f"{P}/suggest.json", {}) or {}
    sid = C.get("style") or ((sug.get("recommended") or [{}])[0].get("style"))
    mine = rd(os.path.expanduser(os.environ.get("CLAUDE_SKILLS_DIR", "~/.claude/skills")) + f"/{sid}/studio-style.json") if sid else None
    bid = (mine or {}).get("base") or sid; S = styles.get(bid, {}); M = rd(f"{P}/media.json", {}) or {}
    mix = C["mix"] if isinstance(C.get("mix"), list) else (mine or {}).get("mix") or []
    matte = S.get("matte") or any(styles.get(m.get("style"), {}).get("matte") and set(m.get("parts", [])) & {"graphics", "backgrounds"} for m in mix) or man.get("cam_fg") or man.get("cam_fg_hook")
    orig = man.get("cam_full_orig") or man["cam_full"]
    if undo:
        if not man.get("cam_full_orig"): print("The camera isn't moved: nothing to put back."); sys.exit(0)
        d = 0
    else:
        if pos[1] == "auto":
            if not S.get("headroom") or "headTop" not in M: sys.exit("auto needs the style's headroom and media.json headTop: give the pixels.")
            d = int((S["headroom"] - M["headTop"]) * 1920)
            if d <= 0: print(f"No move needed: the head top is at y {round(M['headTop'] * 1920)} and {S.get('name')} needs y {round(S['headroom'] * 1920)}."); sys.exit(0)
        else: d = int(float(pos[1]))
        d = d // 2 * 2
        if not 2 <= d <= 1200: sys.exit("pixels must be between 2 and 1200 on the 1080x1920 frame")
    cr = man.setdefault("crops", {})
    if d:
        new = f"{OUT}/cam_full_moved.mp4"
        move(orig, new, d)
        cr.setdefault("cam_full_orig", cr.get("cam_full"))
        if cr.get("cam_full_orig"): x, y, w, h = cr["cam_full_orig"]; cr["cam_full"] = [x, round(y - d / 1920 * h, 5), w, h]
        man.update(cam_full=new, cam_full_orig=orig, moved=d); sug["reframe"] = {"dy": round(d / 1920, 4)}
    else:
        try: os.remove(man["cam_full"])
        except OSError: pass
        man["cam_full"] = man.pop("cam_full_orig"); man.pop("moved", None); sug.pop("reframe", None)
        if cr.get("cam_full_orig"): cr["cam_full"] = cr.pop("cam_full_orig")
    if matte and "--no-matte" not in a:
        for k in ("cam_fg", "cam_fg_hook"):
            if man.get(k):
                try: os.remove(man[k])
                except OSError: pass
            man.pop(k, None)
    wr(MF, man); wr(f"{P}/suggest.json", sug)
    shutil.rmtree(f"{P}/work/frames", ignore_errors=True)
    try: os.remove(f"{P}/review/original_720.mp4")
    except OSError: pass
    if "headTop" in M: print(f"Head top now at y {round(M['headTop'] * 1920) + d} of 1920" + (f" ({S.get('name')} needs y {round(S['headroom'] * 1920)})" if S.get("headroom") else ""))
    print(("Moved the camera down " + str(d) + " px") if d else "Camera back as recorded", "->", man["cam_full"])
    if d: print(f"Captions under the chin go down {d} px too.")
    if matte and "--no-matte" not in a:
        print("Making the cut-out again from this camera (studio_media.py)...", flush=True)
        r = subprocess.run([sys.executable, f"{HERE}/studio_media.py", P]); sys.exit(r.returncode)
