#!/usr/bin/env python3
"""live_cuts.py: take the parts the owner cut out live (Clyp's Preview & export timeline, the owner 2026-11-10: "everything should be
fixable live, crop, volume, cut, size, from now on and future") out of a finished video.

  live_cuts.py <project id or dir> <video> [--out <file>]

The cuts live in the project's live-graphics.json "cuts": [[from, to], ...], in the preview's own seconds. While editing
they are only skipped by the player, so the edit's own timing (notes, sounds, graphic times) never moves. The finished
file (every final and export) gets them taken out here:
  - picture: cut at those times and joined, encoded again at near-lossless settings (x264 CRF 12, slow), same frame rate
  - sound: the same parts out, with a 12 ms fade either side of every join so it never clicks
Without --out the file is replaced and the untouched one kept next to it as <name>.uncut.<ext>. A file it already cut
(<video>.clyp-cuts.json says which cuts and which file) is left alone, so running it twice is safe. A video whose length
is not the preview's (more than 0.3 s apart) is refused: the cuts would land in the wrong places.
"""
import json, os, subprocess, sys

PKG = "@@CLYP_HOME@@"
STUDIO = os.path.expanduser(os.environ.get("STUDIO_HOME", f"{PKG}/.studio-data"))
FADE = 0.012


def rd(f, d=None):
    try:
        with open(f) as h:
            return json.load(h)
    except Exception:
        return d


def project_dir(a):
    return a if os.path.isdir(a) and os.path.exists(os.path.join(a, "project.json")) else os.path.join(STUDIO, "projects", a)


def probe(f):
    out = subprocess.run(["ffprobe", "-v", "error", "-show_entries", "format=duration:stream=codec_type,r_frame_rate", "-of", "json", f],
                         capture_output=True, text=True, check=True).stdout
    j = json.loads(out); dur = float(j["format"]["duration"]); st = j.get("streams", [])
    fps = next((s["r_frame_rate"] for s in st if s.get("codec_type") == "video"), "30/1")
    return dur, fps, any(s.get("codec_type") == "audio" for s in st)


def keep_ranges(cuts, dur):
    keep, t = [], 0.0
    for a, b in sorted(cuts):
        a, b = max(0.0, a), min(dur, b)
        if b <= a:
            continue
        if a - t >= 0.04:
            keep.append((t, a))
        t = max(t, b)
    if dur - t >= 0.04:
        keep.append((t, dur))
    return keep


def main():
    a = sys.argv[1:]
    if len(a) < 2 or a[0] in ("-h", "--help"):
        print(__doc__); sys.exit(0 if a and a[0] in ("-h", "--help") else 1)
    P, video = project_dir(a[0]), os.path.abspath(a[1])
    out = os.path.abspath(a[a.index("--out") + 1]) if "--out" in a else None
    L = rd(os.path.join(P, "live-graphics.json"), {}) or {}
    cuts = [[float(x[0]), float(x[1])] for x in (L.get("cuts") or []) if isinstance(x, list) and len(x) == 2]
    if not cuts:
        print("no live cuts: nothing to do"); return
    side = video + ".clyp-cuts.json"; s = rd(side, {}) or {}
    if not out and s.get("cuts") == cuts and s.get("size") == os.path.getsize(video):
        print(f"already cut ({len(cuts)} cuts): {video}"); return
    dur, fps, has_a = probe(video)
    pv = rd(os.path.join(P, "preview.json"), {}) or {}; pf = os.path.join(P, pv.get("video") or "")
    if pv.get("video") and os.path.isfile(pf):
        pd = probe(pf)[0]
        if abs(pd - dur) > 0.3:
            sys.exit(f"REFUSED: {video} is {dur:.2f} s, the preview the cuts were made on is {pd:.2f} s")
    keep = keep_ranges(cuts, dur)
    if not keep:
        sys.exit("REFUSED: the cuts take out the whole video")
    parts, n = [], len(keep)
    for i, (x, y) in enumerate(keep):
        parts.append(f"[0:v]trim=start={x:.4f}:end={y:.4f},setpts=PTS-STARTPTS[v{i}]")
        if has_a:
            ln = y - x; fi = f",afade=t=in:st=0:d={FADE}" if i > 0 else ""; fo = f",afade=t=out:st={max(0, ln - FADE):.4f}:d={FADE}" if i < n - 1 else ""
            parts.append(f"[0:a]atrim=start={x:.4f}:end={y:.4f},asetpts=PTS-STARTPTS{fi}{fo}[a{i}]")
    parts.append("".join(f"[v{i}]" + (f"[a{i}]" if has_a else "") for i in range(n)) + f"concat=n={n}:v=1:a={1 if has_a else 0}[v]" + ("[a]" if has_a else ""))
    stem, ext = os.path.splitext(video); target = out or stem + ".cutting" + ext
    cmd = ["ffmpeg", "-v", "error", "-y", "-i", video, "-filter_complex", ";".join(parts), "-map", "[v]"] + (["-map", "[a]"] if has_a else []) + \
          ["-r", fps, "-c:v", "libx264", "-crf", "12", "-preset", "slow", "-pix_fmt", "yuv420p"] + (["-c:a", "aac", "-b:a", "256k"] if has_a else []) + \
          ["-movflags", "+faststart", target]
    subprocess.run(cmd, check=True)
    if not out:
        os.replace(video, stem + ".uncut" + ext); os.replace(target, video); target = video
    with open(target + ".clyp-cuts.json", "w") as h:
        json.dump({"cuts": cuts, "size": os.path.getsize(target), "from": os.path.basename(video), "by": "aura-ui/tools/live_cuts.py"}, h)
    nd = probe(target)[0]
    print(f"{len(cuts)} cuts out, {dur:.2f} s -> {nd:.2f} s: {target}")


if __name__ == "__main__":
    main()
