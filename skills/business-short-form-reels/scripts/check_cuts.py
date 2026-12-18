#!/usr/bin/env python3
"""Verify cut alignment on the RENDERED reel.   check_cuts.py "<reel.mp4>" "<hf-media dir>" <work>/edl.json [allowed small-cut frames, comma separated]
Works out the mode of every frame by comparing it with cam_top.mp4 (split = the creator's camera in the bottom half), then reports any split on/off
switch that is not on an edit cut and any edit cut sitting inside a split block. (Face windows are zoomed and carry overlays, so they are
checked through the split windows either side of them.)"""
import needs_py
import json, math, subprocess, sys, numpy as np
reel, media, edl = sys.argv[1:4]; allow = {int(x) for x in sys.argv[4].split(",")} if len(sys.argv) > 4 else set()
E = json.load(open(edl)); F = E["fps"]; acc = 0; C = []
for s, e in E["keeps"]: acc += e - s; C.append(acc)
RR = 24000 / 1001; C = [math.ceil(c / F * RR - 1e-6) for c in C[:-1]]; F = RR      # on the reel's own frames (the recording may run at another rate)
def load(p, w, h): return np.frombuffer(subprocess.run(["ffmpeg", "-v", "error", "-i", p, "-vf", f"fps=24000/1001,scale={w}:{h},format=gray", "-f", "rawvideo", "-"], capture_output=True).stdout, np.uint8).reshape(-1, h, w).astype(np.float32)
wh = subprocess.run(["ffprobe", "-v", "error", "-select_streams", "v:0", "-show_entries", "stream=width,height", "-of", "csv=p=0", reel], capture_output=True, text=True).stdout.strip().split(",")
if int(wh[0]) > int(wh[1]):      # a 16:9 reel (horizontal footage): split = the creator's camera in the RIGHT half
    R = load(reel, 160, 90); T = load(media + "/cam_top.mp4", 80, 90); n = min(len(R), len(T))
    S = [np.abs(R[i][:, 80:160] - T[i]).mean() < 8 for i in range(n)]
else:
    R = load(reel, 90, 160); T = load(media + "/cam_top.mp4", 90, 80); n = min(len(R), len(T))
    S = [np.abs(R[i][80:160] - T[i]).mean() < 8 for i in range(n)]
sw = [i for i in range(1, n) if S[i] != S[i - 1]]
print("split switches:", len(sw)); print("split switches NOT on an edit cut:", [round(i / F, 3) for i in sw if i not in C])
print("edit cuts inside a split block (not in the allowed list):", [round(c / F, 3) for c in C if c < n and S[c] and S[c - 1] and c not in allow])
