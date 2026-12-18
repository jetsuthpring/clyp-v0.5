#!/usr/bin/env python3
"""Step 4 — render the cut.   04_render_cut.py "<raw.MP4>" <work_dir>/edl.json "<out CUT 16x9.mp4>"
Frame-accurate select, 8ms audio crossfades at every join, HEVC 45M (keeps the 4K for cropping), AAC 320k.
Write the output."""
import needs_py
import json, subprocess, sys, tempfile, numpy as np, soundfile as sf
import os

# Off a Mac (Windows, Linux) there is no VideoToolbox: every ffmpeg call this script makes swaps the Mac's hardware
# encoder for the software one (libx264, same bitrate) and drops the Mac-only flags. On a Mac nothing changes.
import subprocess as _sp
if sys.platform != "darwin" and not getattr(_sp.Popen, "_soft_enc", False):
    def _soft_enc(a):
        out, i = [], 0
        while i < len(a):
            x = str(a[i]); n = str(a[i + 1]) if i + 1 < len(a) else ""
            if x == "-hwaccel" and n == "videotoolbox": i += 2; continue
            if x == "-tag:v" and n == "hvc1": i += 2; continue
            if x in ("-c:v", "-vcodec") and n.endswith("_videotoolbox"): out += [x, "libx264", "-preset", "fast"]; i += 2; continue
            out.append(a[i]); i += 1
        return out
    class _Popen(_sp.Popen):
        _soft_enc = True
        def __init__(self, args, *a, **k):
            if isinstance(args, (list, tuple)) and args and os.path.basename(str(args[0])).lower().startswith("ffmpeg"):
                args = _soft_enc(list(args))
            super().__init__(args, *a, **k)
    _sp.Popen = _Popen
src, edl, out = sys.argv[1:4]; E = json.load(open(edl)); keeps = E["keeps"]; FPS = E["fps"]
FR = subprocess.check_output(["ffprobe", "-v", "error", "-select_streams", "v", "-show_entries", "stream=r_frame_rate", "-of", "csv=p=0", src]).decode().strip().splitlines()[0].strip().strip(",")
tmp = tempfile.mkdtemp(); wav = f"{tmp}/a.wav"; subprocess.run(["ffmpeg", "-v", "error", "-y", "-i", src, "-vn", "-c:a", "pcm_s24le", wav], check=True)
a, sr = sf.read(wav, always_2d=True); X = int(0.008 * sr); parts = []
for s, e in keeps:
    c = a[int(round(s / FPS * sr)): int(round(e / FPS * sr))].copy(); r = np.linspace(0, 1, X)[:, None]; c[:X] *= r; c[-X:] *= r[::-1]; parts.append(c)
sf.write(f"{tmp}/t.wav", np.concatenate(parts), sr, subtype="PCM_24"); lst = f"{tmp}/l.txt"
with open(lst, "w") as L:                       # ffmpeg select dies past ~100 between() terms -> chunks of 50
    for k in range(0, len(keeps), 50):
        sel = "+".join(f"between(n,{s},{e - 1})" for s, e in keeps[k: k + 50]); p = f"{tmp}/p{k}.mp4"
        subprocess.run(["ffmpeg", "-v", "error", "-y", "-i", src, "-an", "-vf", f"select='{sel}',setpts=N/({FR})/TB", "-r", FR, "-c:v", "hevc_videotoolbox", "-b:v", "45M", "-tag:v", "hvc1", p], check=True)
        L.write(f"file '{p}'\n")
subprocess.run(["ffmpeg", "-v", "error", "-y", "-f", "concat", "-safe", "0", "-i", lst, "-i", f"{tmp}/t.wav", "-map", "0:v", "-map", "1:a", "-c:v", "copy", "-c:a", "aac", "-b:a", "320k", "-shortest", out], check=True)
print("wrote", out, f"{sum(e - s for s, e in keeps) / FPS:.2f}s")
