#!/usr/bin/env python3
"""From Clyp to this skill's project.   studio_layers.py <Studio project folder> <work dir> <out dir>
The Studio has already made the locked cut and the camera layers, so steps 1-3 are skipped. This puts them where steps 5-8 look for them:
  <out>/hf-media/cam_top.mp4   the Studio's cam_split.mp4 WITH the cut's voice (the Studio's camera layers are silent; this file carries the reel's sound)
  <out>/hf-media/cam_full.mp4  the Studio's cam_full.mp4
  <out>/hf-media/cam_fg.webm   the cut-out, when the Studio made one
  <work>/edl.json, <work>/cut/words.json  the locked cut, and its words as [[start, end, word], ...]
Horizontal footage on a 16:9 edit (edit_frame.py says 16:9): the Studio's cam_split is 960x1080 (the right half of a split screen) and
cam_full / cam_fg are 1920x1080, so cam_top.mp4 comes out 960x1080 and the engine builds a 1920x1080 reel (reel_engine.WIDE)."""
import json, os, shutil, subprocess, sys
P, W, OUT = (os.path.abspath(os.path.expanduser(x)) for x in sys.argv[1:4])
home = os.path.expanduser(os.environ.get("STUDIO_HOME", "~/edit-studio"))
try: base = os.path.expanduser(json.load(open(f"{home}/config.json")).get("media_dir") or "")
except (OSError, ValueError): base = ""
pid = os.path.basename(P.rstrip("/")); mf = os.path.join(base, pid, "manifest.json") if base else f"{P}/media/manifest.json"
M = json.load(open(mf)) if os.path.exists(mf) else sys.exit(f"no {mf}: run the Studio's studio_media.py first")
M.get("ready") or sys.exit("the footage isn't ready yet (the Studio's jobs/media.json): wait for it")
os.makedirs(f"{OUT}/hf-media", exist_ok=True); os.makedirs(f"{W}/cut", exist_ok=True)
subprocess.run(["ffmpeg", "-v", "error", "-y", "-i", M["cam_split"], "-i", M["cut_master"], "-map", "0:v", "-map", "1:a", "-c:v", "copy", "-c:a", "aac", "-b:a", "320k", "-shortest", "-movflags", "+faststart", f"{OUT}/hf-media/cam_top.mp4"], check=True)
for k in ("cam_full", "cam_fg"):
    d = f"{OUT}/hf-media/{k}.{'webm' if k == 'cam_fg' else 'mp4'}"
    if os.path.lexists(d): os.remove(d)
    if M.get(k) and os.path.exists(M[k]): os.symlink(M[k], d)
shutil.copy(f"{P}/work/edl.json", f"{W}/edl.json")
json.dump([[w["s"], w["e"], w["w"]] for w in json.load(open(f"{P}/work/cut_words.json")) if not w.get("event")], open(f"{W}/cut/words.json", "w"))
wh = subprocess.run(["ffprobe", "-v", "error", "-select_streams", "v:0", "-show_entries", "stream=width,height", "-of", "csv=p=0", f"{OUT}/hf-media/cam_top.mp4"], capture_output=True, text=True).stdout.strip()
print("ready:", f"{OUT}/hf-media", f"{W}/cut/words.json", "cut-out" if M.get("cam_fg") else "no cut-out", "| cam_top", wh, "(16:9 edit)" if wh.startswith("960,") else "")
