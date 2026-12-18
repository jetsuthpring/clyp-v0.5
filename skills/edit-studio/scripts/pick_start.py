#!/usr/bin/env python3
"""pick_start.py <track> [--length SECONDS] [--json]

Where to start a song under a video, so it doesn't open on a near-silent intro: the first moment the music is playing
properly (2 s of loudness within 5 dB of the song's median), moved onto the first beat that is really played there.
  --length S   how long the video is: if the song would run out before the end, the start moves earlier (still on a beat)
  --json       {"start", "loud", "tempo", "duration"} instead of just the seconds
Prints the start in seconds (e.g. 12.43): use it as the music's start point. A track ffmpeg can't read stops with exit code 1
("can't read <track>"). Needs ffmpeg and numpy.
Clyp uses it when the music is "auto" (Claude picks the song); a start the creator dragged on the waveform wins."""
import json, subprocess, sys
import studio_check; studio_check.need("numpy")
import numpy as np
SR, N, HOP = 11025, 1024, 256                                         # analysis rate, window and hop (23 ms frames)
FPS = SR / HOP
ftime = lambda i: (i * HOP + N / 2) / SR                              # a frame's time is the middle of its window
fidx = lambda t: int(round((t * SR - N / 2) / HOP))

class Unreadable(Exception): pass
def load(path, limit=360):
    r = subprocess.run(["ffmpeg", "-v", "error", "-t", str(limit), "-i", path, "-vn", "-ac", "1", "-ar", str(SR), "-f", "f32le", "-"], capture_output=True)
    a = np.frombuffer(r.stdout, np.float32)
    if r.returncode != 0 or not len(a):
        err = r.stderr.decode(errors="replace")
        why = next((t for k, t in (("No such file", "there is no file there"), ("does not contain any stream", "it has no sound"), ("Invalid data", "it isn't a sound file ffmpeg can read"))
                    if k in err), (err.strip().splitlines() or ["it has no sound"])[-1])
        raise Unreadable(why)
    return a

def duration(path):
    out = subprocess.run(["ffprobe", "-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", path], capture_output=True, text=True).stdout.strip()
    try: return float(out)
    except ValueError: return None

def loud_from(a):
    """First 0.5 s step where 2 s of loudness is within 5 dB of the song's median."""
    w, step = 2 * SR, SR // 2
    if len(a) < w + step: return 0.0
    db = np.array([20 * np.log10(np.sqrt(np.mean(a[i:i + w] ** 2)) + 1e-9) for i in range(0, len(a) - w, step)])
    return float(np.argmax(db >= np.median(db) - 5)) * 0.5

def onsets(a):
    """Onset strength per frame, as (whole spectrum, beat-weighted): how much the log spectrum rises from the frame before.
    The beat-weighted one leans on the low end (kick and bass), so the grid lands on the beat, not the hi-hat between."""
    n = (len(a) - N) // HOP
    if n < 16: return np.zeros(0), np.zeros(0)
    win = np.hanning(N).astype(np.float32); full, low = np.zeros(n), np.zeros(n); prev = None; lb = int(160 * N / SR) + 1
    for c in range(0, n, 1024):                                      # in chunks, to keep memory small on long songs
        idx = np.arange(N)[None, :] + HOP * np.arange(c, min(n, c + 1024))[:, None]
        S = np.log1p(10 * np.abs(np.fft.rfft(a[idx] * win, axis=1)))
        d = np.maximum(np.diff(np.vstack([S[:1] if prev is None else prev[None, :], S]), axis=0), 0)
        full[c:c + len(S)] = d.sum(1); low[c:c + len(S)] = d[:, :lb].sum(1); prev = S[-1]
    out = []
    for f in (full, low):
        f = np.maximum(f - np.convolve(f, np.ones(16) / 16, "same"), 0)   # take out the slow loudness changes
        out.append(f / f.max() if f.max() > 0 else f)
    return out[0], out[1] + 0.35 * out[0]

def beat_grid(full, beat):
    """(beat times in seconds, tempo in BPM): tempo by autocorrelation (60-180 BPM, leaning to ~110), refined to a
    fraction of a frame, then the phase that lands the most beat-weighted onsets on the grid."""
    if len(full) < FPS * 4 or not full.any(): return np.zeros(0), None
    e = full - full.mean(); ac = np.correlate(e, e, "full")[len(e) - 1:]
    lags = np.arange(int(FPS * 60 / 180), int(FPS * 60 / 60) + 1); lags = lags[lags < len(ac)]
    if not len(lags): return np.zeros(0), None
    bpm = 60 * FPS / lags; score = ac[lags] * np.exp(-0.5 * (np.log2(bpm / 110) / 0.9) ** 2)
    coarse = float(lags[int(np.argmax(score))]); x = np.arange(len(beat)); best = (-1.0, coarse, 0.0)
    for period in np.arange(coarse - 1, coarse + 1.001, 0.02):        # whole frames are too coarse: 1 frame = 5 BPM at 120
        ph = np.arange(0, period, 0.5)[:, None]; pos = ph + period * np.arange(int(len(beat) / period) + 1)[None, :]
        val = np.where(pos < len(beat) - 1, np.interp(pos, x, beat), 0).sum(1); i = int(np.argmax(val))
        if val[i] > best[0]: best = (float(val[i]), period, float(ph[i, 0]))
    _, period, phase = best
    return np.array([ftime(i) for i in np.arange(phase, len(beat) - 1, period)]), round(60 * FPS / period, 1)

def hit(env, t, r=3):
    i = fidx(t); return env[max(0, i - r): i + r + 1].max(initial=0)

def on_beat(env, t):
    """Nudge a grid beat onto the actual onset peak within ~70 ms."""
    i = fidx(t); lo, hi = max(0, i - 3), min(len(env), i + 4)
    return ftime(lo + int(np.argmax(env[lo:hi]))) if hi > lo and env[lo:hi].any() else t

def pick(path, length=None):
    a = load(path); dur = duration(path) or len(a) / SR
    if len(a) < SR: return {"start": 0.0, "loud": 0.0, "tempo": None, "duration": dur}
    t0 = loud_from(a); full, beat = onsets(a); beats, tempo = beat_grid(full, beat)
    after = beats[beats >= t0 - 0.05] if len(beats) else beats
    if len(after):                                                    # the first beat that is really played (a grid beat in a quiet intro isn't)
        h = np.array([hit(beat, t) for t in after]); near = after < t0 + 20
        ref = np.median(h[near]) if near.any() else np.median(h)
        start = on_beat(beat, float(after[int(np.argmax(h >= 0.4 * ref)) if ref > 0 else 0]))
    else: start = t0
    if length and dur and start + length > dur:                      # the song would end before the video: start earlier, on a beat
        latest = max(0.0, dur - length); before = beats[beats <= latest] if len(beats) else beats
        start = min(latest, on_beat(beat, float(before[-1]))) if len(before) else latest
    return {"start": round(max(0.0, start), 2), "loud": t0, "tempo": tempo, "duration": round(dur, 2)}

if __name__ == "__main__":
    args = sys.argv[1:]
    if not args or args[0].startswith("-"): sys.exit(__doc__)
    ln = float(args[args.index("--length") + 1]) if "--length" in args else None
    try: r = pick(args[0], ln)
    except Unreadable as e: sys.exit(f"can't read {args[0]}: {e}")
    print(json.dumps(r) if "--json" in args else f"{r['start']:.2f}")
