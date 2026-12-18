"""Horizontal footage, shown whole on a 9:16 reel (the owner 2026-11-08: "instead of trying to make it the 16:9 ratio like
image 2, it's trying to fit that horizontal video into the vertical format, and it's trying to zoom in so much").

the engine's pack always crops a recording to a 9:16 window round the face (cut_video.py / studio_media.py crop_box), so a
16:9 video loses two thirds of its width. Rather than change the pack, this makes a vertical COPY of the video: the
whole wide picture in the middle of a 1080x1920 frame, with black (or a blurred fill of the same shot) above and below,
like a horizontal video on TikTok. Start the Studio edit from the copy: it is already 9:16, so the pack crops nothing,
and every template works as shipped (hook text in the space above, captions in the space below).

  .venv/bin/python tools/fit_horizontal.py <video> [--bg black|blur] [--y 0.5] [--out <file.mp4>] [--4k]

  --bg    black (default) or blur: the same shot, blurred and darkened, fills the space above and below
  --y     where the picture sits, as a fraction of the frame height (0.5 = centred)
  --4k    a 2160x3840 copy (keeps every pixel of a 1920-wide source; the Studio finishes at 1080x1920 either way)
  --out   default: library/brain/fitted/<name> (vertical).mp4. The source is only read, never changed.

Black bars already baked into the recording (a 2.35:1 film crop inside 16:9) are found with ffmpeg cropdetect and
removed first, so the copy never shows bars inside bars.
"""
import argparse, json, os, re, subprocess, sys
from collections import Counter

BRAIN = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT_DIR = os.path.join(BRAIN, "fitted")


def probe(src):
    r = subprocess.run(["ffprobe", "-v", "error", "-select_streams", "v:0", "-show_entries", "stream=width,height:stream_side_data=rotation:format=duration",
                        "-of", "json", src], capture_output=True, text=True, check=True)
    j = json.loads(r.stdout); s = j["streams"][0]
    w, h = s["width"], s["height"]
    rot = next((abs(int(d.get("rotation", 0))) for d in s.get("side_data_list") or [] if "rotation" in d), 0)
    if rot in (90, 270):
        w, h = h, w
    return w, h, float(j["format"].get("duration") or 0)


def baked_bars(src, dur, w, h):
    """The picture inside any black bars burnt into the recording: (cw, ch, x, y), or None when there are none."""
    seen = Counter()
    for t in [dur * f for f in (0.1, 0.3, 0.5, 0.7, 0.9)] if dur else [1]:
        r = subprocess.run(["ffmpeg", "-v", "info", "-ss", f"{t:.2f}", "-i", src, "-t", "1.5", "-vf", "cropdetect=24:2:0", "-an", "-f", "null", "-"],
                           capture_output=True, text=True)
        m = re.findall(r"crop=(\d+):(\d+):(\d+):(\d+)", r.stderr)
        if m:
            seen[tuple(map(int, m[-1]))] += 1
    if not seen:
        return None
    (cw, ch, x, y), n = seen.most_common(1)[0]
    # only trust it when most samples agree and it really trims something (a dark shot can look like bars once)
    if n * 2 <= sum(seen.values()) or (cw >= w - 8 and ch >= h - 8) or cw < w * 0.5 or ch < h * 0.4:
        return None
    return cw, ch, x, y


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("video"); ap.add_argument("--bg", choices=("black", "blur"), default="black")
    ap.add_argument("--y", type=float, default=0.5); ap.add_argument("--out"); ap.add_argument("--4k", dest="k4", action="store_true")
    a = ap.parse_args()
    src = os.path.abspath(os.path.expanduser(a.video))
    if not os.path.isfile(src):
        sys.exit(f"No such video: {src}")
    w, h, dur = probe(src)
    if w <= h:
        sys.exit(f"{os.path.basename(src)} is already vertical ({w}x{h}): start the Studio edit from it as it is.")
    W, H = (2160, 3840) if a.k4 else (1080, 1920)
    bars = baked_bars(src, dur, w, h)
    crop = f"crop={bars[0]}:{bars[1]}:{bars[2]}:{bars[3]}," if bars else ""
    pw, ph = (bars[0], bars[1]) if bars else (w, h)
    fh = int(round(W * ph / pw / 2)) * 2                              # the picture's height at the frame's full width
    y = int(min(max(0, a.y * H - fh / 2), H - fh)) // 2 * 2
    if a.bg == "black":
        vf = f"[0:v]{crop}scale={W}:{fh}:flags=lanczos,setsar=1,pad={W}:{H}:0:{y}:color=black,format=yuv420p[v]"
    else:
        vf = (f"[0:v]{crop}split[a][b];[a]scale=-2:{H},crop={W}:{H},boxblur=60:3,eq=brightness=-0.18:saturation=0.8,setsar=1[bg];"
              f"[b]scale={W}:{fh}:flags=lanczos,setsar=1[fg];[bg][fg]overlay=0:{y},format=yuv420p[v]")
    name = os.path.splitext(os.path.basename(src))[0]
    out = os.path.abspath(os.path.expanduser(a.out)) if a.out else os.path.join(OUT_DIR, f"{name} (vertical).mp4")
    if out == src:
        sys.exit("The copy can't overwrite the source.")
    os.makedirs(os.path.dirname(out), exist_ok=True)
    base = ["ffmpeg", "-nostdin", "-v", "error", "-stats", "-y", "-i", src, "-filter_complex", vf, "-map", "[v]", "-map", "0:a:0?", "-c:a", "copy",
            "-movflags", "+faststart"]
    try:
        subprocess.run(base + ["-c:v", "h264_videotoolbox", "-b:v", "40M" if a.k4 else "20M", "-tag:v", "avc1", out], check=True)
    except subprocess.CalledProcessError:
        subprocess.run(base + ["-c:v", "libx264", "-crf", "17", "-preset", "medium", out], check=True)
    # where it came from, so Clyp's footage.py edits the original in 16:9 if this copy is ever added to the Studio
    json.dump({"original": src, "made_by": "fit_horizontal.py"}, open(out + ".aurai.json", "w"), indent=1)
    print(json.dumps({"out": out, "frame": f"{W}x{H}", "picture": f"{W}x{fh} at y {y}", "source": f"{w}x{h}",
                      "removed_bars": f"{w}x{h} -> {pw}x{ph}" if bars else None, "bg": a.bg}, indent=1))


if __name__ == "__main__":
    main()
