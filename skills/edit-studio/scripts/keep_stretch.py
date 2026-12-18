#!/usr/bin/env python3
"""keep_stretch.py <project> <t> <t1> --from <the version to keep> [--video <current preview>] [--out <file>]   A keep-version edit: this stretch of the preview comes back from another version, picture and sound.
Default --video and --out = preview.json's video. `studio_state.py <id> history add` first. The two must be on the same clock (Compare warns when they are not): over 0.2 s apart it stops.
A preview-only splice: undo the same change in the build's plan as well, so the final matches. Needs only ffmpeg."""
import json, os, subprocess, sys
a = sys.argv[1:]
if len(a) < 3 or a[0] in ("-h", "--help") or "--from" not in a: print(__doc__); sys.exit(0 if a and a[0] in ("-h", "--help") else 2)
opt = lambda k, d=None: a[a.index(k) + 1] if k in a and a.index(k) + 1 < len(a) else d
HOME = os.path.expanduser(os.environ.get("STUDIO_HOME", "~/edit-studio")); P = os.path.abspath(a[0]) if os.path.isfile(os.path.join(a[0], "project.json")) else os.path.join(HOME, "projects", a[0])
if not os.path.isfile(f"{P}/project.json"): sys.exit("not a Studio project folder or id: " + a[0])
T0, T1 = float(a[1]), float(a[2]); inp = lambda f: f if os.path.isabs(f) else f"{P}/{f}"
pv = json.load(open(f"{P}/preview.json")); CUR = inp(opt("--video") or pv["video"]); OLD = inp(opt("--from")); OUT = inp(opt("--out") or opt("--video") or pv["video"])
def dur(f): return float(subprocess.check_output(["ffprobe", "-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", f]))
if abs(dur(CUR) - dur(OLD)) > 0.2: sys.exit(f"these two aren't on the same clock ({dur(CUR):.2f} s and {dur(OLD):.2f} s): this stretch has to go back through the build")
s = subprocess.check_output(["ffprobe", "-v", "error", "-select_streams", "v:0", "-show_entries", "stream=width,height,r_frame_rate", "-of", "csv=p=0", CUR]).decode().strip().split(","); W, H, R = s[0], s[1], s[2]
fc = (f"[1:v]scale={W}:{H},setsar=1,fps={R},null[o];[0:v]setsar=1,fps={R},split=2[a][c];[a]trim=0:{T0},setpts=PTS-STARTPTS[a1];[o]trim={T0}:{T1},setpts=PTS-STARTPTS[o1];[c]trim={T1},setpts=PTS-STARTPTS[c1];[a1][o1][c1]concat=n=3:v=1:a=0,format=yuv420p[v];"
      f"[0:a]asplit=2[x][y];[x]atrim=0:{T0},asetpts=PTS-STARTPTS[x1];[1:a]atrim={T0}:{T1},asetpts=PTS-STARTPTS[z1];[y]atrim={T1},asetpts=PTS-STARTPTS[y1];[x1][z1][y1]concat=n=3:v=0:a=1[s]")
tmp = OUT + ".keep.mp4"
subprocess.run(["ffmpeg", "-nostdin", "-v", "error", "-y", "-i", CUR, "-i", OLD, "-filter_complex", fc, "-map", "[v]", "-map", "[s]", "-c:v", "libx264", "-preset", "veryfast", "-crf", "20", "-c:a", "aac", "-b:a", "192k", "-movflags", "+faststart", tmp], check=True)
os.replace(tmp, OUT); print(f"kept {T0:.2f}-{T1:.2f} from {os.path.basename(OLD)} -> {OUT}")
