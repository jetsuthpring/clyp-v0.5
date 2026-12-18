#!/usr/bin/env python3
"""Join the creator's Rough cut into clean-cut.wav without chopping a sound (the owner 2026-12-17: "I see some voice error here,
make sure it maintains our cut version and doesn't have any of those voice corruption errors").

The Studio's cut points come from the transcriber's word times, which run up to ~0.05 s late on Burmese, so a part could
start after a word's first consonant (good-work-not-save 0:59: "က" clipped). Each join moves to the quietest 5 ms within
SNAP s of where the cut put it (never past the next or previous part, never at a join the creator made seamless by
putting a word back), then the parts are joined with short fades. The caption words are re-timed by the same moves, so
they still land on the voice.

  fv_join.py <studio project dir> <keyframes project dir>
writes clean-cut.wav + clean-cut-words.json in the keyframes project and prints {"seconds","parts","moved","still_mid"}.
"""
import json, sys, wave
import numpy as np

SNAP, FADE, FRAME = 0.06, 0.008, 0.005

sd, out = sys.argv[1], sys.argv[2]
keeps = [k for k in json.load(open(f"{sd}/work/edl_seconds.json"))["keeps"] if k[1] - k[0] > 0.02]
words = json.load(open(f"{sd}/work/cut_words.json"))
w = wave.open(f"{sd}/work/a48.wav"); sr, ch, sw = w.getframerate(), w.getnchannels(), w.getsampwidth()
assert sw == 2, "a48.wav must be 16-bit"
a = np.frombuffer(w.readframes(w.getnframes()), np.int16).astype(np.float32) / 32768
if ch > 1: a = a.reshape(-1, ch).mean(1)
n = len(a)

def rms(t0, t1):
    x = a[max(0, int(t0 * sr)):min(n, int(t1 * sr))]
    return float(np.sqrt((x * x).mean())) if len(x) else 0.0

def quietest(t, lo, hi):
    lo, hi = max(lo, t - SNAP, 0.0), min(hi, t + SNAP, n / sr)
    best, bt = rms(t - FRAME / 2, t + FRAME / 2), t
    c = lo
    while c <= hi:
        r = rms(c - FRAME / 2, c + FRAME / 2)
        if r < best - 1e-6: best, bt = r, c
        c += 0.001
    return bt

med0 = float(np.median([rms(s, e) for s, e in keeps])) or 1.0
loud = lambda t: rms(t - FRAME / 2, t + FRAME / 2) > 0.25 * med0   # a join in silence stays exactly where the cut put it
seam = lambda i: 0 < i < len(keeps) and abs(keeps[i - 1][1] - keeps[i][0]) < 0.005   # part i joins part i-1 seamlessly
new = []
for i, (s, e) in enumerate(keeps):
    prev_end = keeps[i - 1][1] if i and keeps[i - 1][1] <= s else 0.0
    next_start = keeps[i + 1][0] if i + 1 < len(keeps) and keeps[i + 1][0] >= e else n / sr
    s2 = s if seam(i) or not loud(s) else quietest(s, prev_end, e - 0.02)
    e2 = e if seam(i + 1) or not loud(e) else quietest(e, s2 + 0.02, next_start)
    new.append((s2, e2))

pieces, moved = [], []
for i, ((s, e), (s2, e2)) in enumerate(zip(keeps, new)):
    x = a[int(round(s2 * sr)):int(round(e2 * sr))].copy()
    f = min(int(FADE * sr), len(x) // 4)
    if f and not seam(i): x[:f] *= np.linspace(0, 1, f)
    if f and not seam(i + 1): x[-f:] *= np.linspace(1, 0, f)
    pieces.append(x)
    if abs(s2 - s) > 0.0005 or abs(e2 - e) > 0.0005: moved.append([i, round(s2 - s, 3), round(e2 - e, 3)])
y = np.concatenate(pieces)
o = wave.open(f"{out}/clean-cut.wav", "wb"); o.setnchannels(1); o.setsampwidth(2); o.setframerate(sr)
o.writeframes((np.clip(y, -1, 1) * 32767).astype(np.int16).tobytes()); o.close()

# re-time the words: a word inside old part i moves by (new start of part i on the output) - (old start) + (cut-in shift)
old_at, new_at, t0, t1 = [], [], 0.0, 0.0
for (s, e), (s2, e2) in zip(keeps, new):
    old_at.append(t0); new_at.append(t1); t0 += e - s; t1 += e2 - s2
for wd in words:
    mid = (wd["s"] + wd["e"]) / 2   # the part a word sits in is decided by its middle, so both ends move together
    i = max(0, min(len(keeps) - 1, int(np.searchsorted(old_at, mid, side="right")) - 1))
    d = new_at[i] - old_at[i] + (keeps[i][0] - new[i][0])
    lo, hi = new_at[i], new_at[i] + (new[i][1] - new[i][0])
    wd["s"], wd["e"] = round(min(hi, max(lo, wd["s"] + d)), 3), round(min(hi, max(lo, wd["e"] + d)), 3)
json.dump(words, open(f"{out}/clean-cut-words.json", "w"), ensure_ascii=False)

# the check: any join that still starts or ends inside a sound as loud as speech
med = med0
still = [round(new_at[i], 2) for i, (s, e) in enumerate(new)
         if (i and not seam(i) and rms(s, s + FRAME) > 0.6 * med) or (i + 1 < len(new) and not seam(i + 1) and rms(e - FRAME, e) > 0.6 * med)]
print(json.dumps({"seconds": round(len(y) / sr, 2), "parts": len(new), "moved": [[round(new_at[m[0]], 2), m[1], m[2]] for m in moved], "still_mid": still}))
