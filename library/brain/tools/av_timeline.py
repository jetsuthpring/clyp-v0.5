#!/usr/bin/env python3
"""av_timeline.py: the picture must stay in step with the sound in every template (the owner 2026-12-13: "the audio is fast
and not allign", then "apply this fix to all templates too").

What broke: a video joined from pieces with `ffmpeg -f concat -c copy`, where each piece carried its own sound track a
little longer than its picture. ffmpeg starts the next piece after the longer track, so every joint leaves a hole in the
picture's timeline (3 frames on the gym reel). Captions and visuals timed on the joined cut then fall behind the voice,
0.63 s by the end of a 12-piece reel. The plan's timing files were right, so no caption check saw it.

  av_timeline.py check <mp4> [--voice <seconds or audio file>] [--json <out>]
        PASS / FAIL on: holes in the picture timeline, holes in the sound timeline, picture and sound lengths apart
        (more than 3 frames), and with --voice the picture against the voice's length. Exit 1 on FAIL.
  av_timeline.py join <out.mp4> [--audio <file>] <piece1> <piece2> ...
        join pieces frame after frame. The picture comes from each piece alone. The sound is either --audio (one whole
        voice or mix laid over the joined picture) or each piece's own sound cut to exactly its picture's length, then
        joined sample by sample. Refuses to finish if the result still has a hole.

Import: from av_timeline import problems, join
"""
import json, os, subprocess, sys, tempfile


def _probe(args):
    return subprocess.run(["ffprobe", "-v", "error", *args], capture_output=True, text=True).stdout


def _pts(mp4, stream):
    out = _probe(["-select_streams", stream, "-show_entries", "packet=pts_time,duration_time", "-of", "csv=p=0", mp4])
    rows = []
    for line in out.split():
        p = line.split(",")
        try:
            rows.append((float(p[0]), float(p[1]) if len(p) > 1 and p[1] not in ("", "N/A") else 0.0))
        except ValueError:
            pass
    return sorted(rows)


def _rate(mp4):
    r = _probe(["-select_streams", "v:0", "-show_entries", "stream=avg_frame_rate,r_frame_rate", "-of", "json", mp4])
    s = (json.loads(r or "{}").get("streams") or [{}])[0]
    for k in ("r_frame_rate", "avg_frame_rate"):
        n, _, d = (s.get(k) or "0/0").partition("/")
        if n and d and float(d) and float(n):
            return float(n) / float(d)
    return 30.0


def _seconds(x):
    if x is None:
        return None
    try:
        return float(x)
    except (TypeError, ValueError):
        d = _probe(["-show_entries", "format=duration", "-of", "csv=p=0", x]).strip()
        return float(d) if d else None


def problems(mp4, voice=None):
    """A list of plain-words problems; empty when the picture and sound run frame after frame together."""
    out = []
    v = _pts(mp4, "v:0")
    if not v:
        return [f"no picture in {mp4}"]
    step = 1 / _rate(mp4)
    holes = [(a[0], b[0] - a[0]) for a, b in zip(v, v[1:]) if b[0] - a[0] > 1.5 * step]
    if holes:
        out.append(f"{len(holes)} holes in the picture timeline (at {', '.join(f'{t:.2f}' for t, _ in holes[:8])} s, "
                   f"{sum(g - step for _, g in holes):.2f} s in all): the picture falls behind the sound at every joint. "
                   f"Join pieces with av_timeline.py join, never `concat -c copy` on pieces that carry their own sound")
    vend = v[-1][0] + step
    a = _pts(mp4, "a:0")
    if a:
        apk = a[0][1] or 0.03
        aholes = [(x[0], y[0] - (x[0] + (x[1] or apk))) for x, y in zip(a, a[1:]) if y[0] - (x[0] + (x[1] or apk)) > 0.02]
        if aholes:
            out.append(f"{len(aholes)} holes in the sound timeline (at {', '.join(f'{t:.2f}' for t, _ in aholes[:8])} s)")
        aend = a[-1][0] + (a[-1][1] or apk)
        if abs(aend - vend) > 3 * step:
            out.append(f"picture runs {vend:.2f} s but the sound runs {aend:.2f} s")
    vs = _seconds(voice)
    if vs and abs(vend - vs) > 3 * step:
        out.append(f"picture runs {vend:.2f} s but the voice runs {vs:.2f} s")
    return out


def _ff(*args):
    subprocess.run(["ffmpeg", "-v", "error", "-y", *args], check=True)


def join(out, pieces, audio=None):
    """Join pieces with no holes. Returns the problems left (empty = fine); the file is only written when there are none."""
    out = os.path.abspath(out)
    with tempfile.TemporaryDirectory() as tmp:
        vl, al = open(os.path.join(tmp, "v.txt"), "w"), open(os.path.join(tmp, "a.txt"), "w")
        own_sound = audio is None
        for i, p in enumerate(pieces):
            p = os.path.abspath(p)
            v = os.path.join(tmp, f"v{i:04d}.mp4")
            _ff("-i", p, "-an", "-c", "copy", v)            # the picture alone: the piece's sound must not set its length
            vl.write(f"file '{v}'\n")
            if own_sound:
                vp = _pts(v, "v:0"); dur = (vp[-1][0] - vp[0][0] + 1 / _rate(v)) if vp else 0
                w = os.path.join(tmp, f"a{i:04d}.wav")
                if _probe(["-select_streams", "a:0", "-show_entries", "stream=index", "-of", "csv=p=0", p]).strip():
                    _ff("-i", p, "-vn", "-af", f"apad,atrim=0:{dur:.6f}", "-ar", "48000", "-ac", "2", w)
                else:                                       # a silent piece keeps its place in time
                    _ff("-f", "lavfi", "-i", "anullsrc=r=48000:cl=stereo", "-t", f"{dur:.6f}", w)
                al.write(f"file '{w}'\n")
        vl.close(); al.close()
        jv = os.path.join(tmp, "joined.mp4")
        _ff("-f", "concat", "-safe", "0", "-i", vl.name, "-c", "copy", jv)
        left = [x for x in problems(jv) if "picture timeline" in x]
        if left:
            return left
        if own_sound:
            ja = os.path.join(tmp, "joined.wav")
            _ff("-f", "concat", "-safe", "0", "-i", al.name, "-c", "copy", ja)
            audio = ja
        tmp_out = out + ".joining.mp4"
        _ff("-i", jv, "-i", os.path.abspath(audio), "-map", "0:v", "-map", "1:a", "-c:v", "copy", "-c:a", "aac", "-b:a", "192k",
            "-shortest", tmp_out)
    left = problems(tmp_out)
    if left:
        os.remove(tmp_out)
        return left
    os.replace(tmp_out, out)
    return []


def _opt(a, name):
    if name in a:
        i = a.index(name); v = a[i + 1]; del a[i:i + 2]; return v
    return None


if __name__ == "__main__":
    a = sys.argv[1:]
    if len(a) >= 2 and a[0] == "check":
        voice, js = _opt(a, "--voice"), _opt(a, "--json")
        pr = problems(a[1], voice)
        for p in pr:
            print("FAIL  " + p)
        line = ("FAIL " + pr[0]) if pr else "PASS picture and sound run frame after frame together"
        print(line)
        if js:
            json.dump({"video": a[1], "status": "fail" if pr else "pass", "problems": pr}, open(js, "w"), indent=1)
        sys.exit(1 if pr else 0)
    if len(a) >= 3 and a[0] == "join":
        audio = _opt(a, "--audio")
        left = join(a[1], a[2:], audio)
        print(("FAIL " + "; ".join(left)) if left else f"PASS joined {len(a) - 2} pieces -> {a[1]}")
        sys.exit(1 if left else 0)
    sys.exit(__doc__)
