#!/usr/bin/env python3
"""crop_media.py <file> <out> [--start s] [--crop x,y,w,h] [--dur s]   The creator's own clip or picture (YOUR MEDIA in the brief, a slot-media or slot-add edit) ready for a template.
--crop = fractions of the file (the brief's x y w h), --start = where a clip starts, --dur = how long it runs. Needs only ffmpeg. A picture stays a picture; a clip loses its sound."""
import subprocess, sys
a = sys.argv[1:]
if len(a) < 2 or a[0] in ("-h", "--help"): print(__doc__); sys.exit(0 if a else 2)
opt = lambda k, d=None: a[a.index(k) + 1] if k in a and a.index(k) + 1 < len(a) else d
SRC, OUT = a[0], a[1]; vf = []
if opt("--crop"):
    x, y, w, h = (float(v) for v in opt("--crop").split(",")); vf.append(f"crop=trunc(iw*{w}/2)*2:trunc(ih*{h}/2)*2:iw*{x}:ih*{y}")
pic = OUT.lower().endswith((".jpg", ".jpeg", ".png", ".webp"))
cmd = ["ffmpeg", "-nostdin", "-v", "error", "-y", *(["-ss", opt("--start")] if opt("--start") and not pic else []), "-i", SRC, *(["-t", opt("--dur")] if opt("--dur") and not pic else []), *(["-vf", ",".join(vf)] if vf else [])]
cmd += ["-frames:v", "1", "-q:v", "2", OUT] if pic else ["-an", "-c:v", "libx264", "-preset", "veryfast", "-crf", "18", "-pix_fmt", "yuv420p", "-movflags", "+faststart", OUT]
sys.exit(subprocess.run(cmd).returncode)
