#!/usr/bin/env python3
"""The Studio rough cut.

  studio_cut.py <project_dir>            work out every variant (4 speeds x fillers on/off)  -> cut.json
  studio_cut.py <project_dir> --final    apply choices.json (speed, fillers, words put back / taken out)
                                         -> work/edl.json  {keeps:[[f0,f1],...] source frames, dur (the cut's length), source_dur (the recording's), fps}   (the format the reel skills' render step reads)
                                            work/edl_seconds.json, work/cut_words.json (kept words on the OUTPUT timeline, for captions)

Reads work/el.json (transcript, ElevenLabs shape), work/a48.wav + a16.wav, and mistakes.json if Claude has written it:
  mistakes.json  [{"s": 12.31, "e": 15.02, "reason": "retake" | "mistake" | "off-script", "note": "first try of the hook"}]   RAW seconds to remove.
                 Keep the LAST complete take; a range runs from the first bad word to just before the good take.

Same standard as the reel skills' 02_cut.py ("sharp fast cuts that leave no gaps at the end or start of my sentences"):
word edges from full-band RMS (>=100 ms below -46 dBFS), a pause longer than the speed's gap is cut leaving a little air,
a short gap with sustained sound is kept (part of a word), and breaths (unvoiced + quiet) are cut on the faster speeds.
The levels follow the room: the noise floor (the quietest 5% of the recording) is measured, and in a noisy room (AC, a phone
mic, high gain) "silence" starts 9 dB above it instead of at -46 dBFS, so every speed still finds the pauses. cut.json "levels".
A removed word (a filler, or one inside a mistakes.json range) is cut by its own transcript span when the words around it run
straight into it, so a fluent "um" still goes.
Fast = exactly today's default (gap 0.12 s, 35 ms after a word, 25 ms before the next)."""
import json, os, sys, wave, re
def _proj(x):            # a project folder, or its id under $STUDIO_HOME/projects (as studio_state.py takes)
    p = os.path.abspath(x)
    if not os.path.isfile(os.path.join(p, "project.json")) and re.fullmatch(r"[\w-]+", x):
        q = os.path.join(os.path.expanduser(os.environ.get("STUDIO_HOME", "~/edit-studio")), "projects", x)
        if os.path.isfile(os.path.join(q, "project.json")): return q
    return p
import studio_check; studio_check.need("numpy")                 # re-runs with the Studio's own Python when this one lacks numpy
import numpy as np
P = _proj(sys.argv[1]); W = f"{P}/work"; FINAL = "--final" in sys.argv
CAT = json.load(open(os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "catalog", "catalog.json")))
SPEEDS = {s["id"]: s for s in CAT["speeds"]}
FILLERS = {"um", "uh", "umm", "uhm", "uhh", "erm", "er", "ah", "ahh", "hmm", "hm", "mm", "mmm", "eh"}

J = json.load(open(f"{W}/el.json"))
words = []
for x in J["words"]:
    if x.get("type") != "word": continue
    t = x["text"].strip()
    if not t: continue
    words.append({"i": len(words), "w": t, "s": round(float(x["start"]), 3), "e": round(float(x["end"]), 3),
                  "f": 1 if re.sub(r"[^a-z]", "", t.lower()) in FILLERS else 0})
w48 = wave.open(f"{W}/a48.wav"); n = w48.getnframes(); a = np.frombuffer(w48.readframes(n), np.int16).astype(np.float32) / 32768
DUR = n / 48000; h = 480; m = len(a) // h
rms = 20 * np.log10(np.sqrt((a[: m * h].reshape(m, h) ** 2).mean(1)) + 1e-9); rms = np.convolve(rms, np.ones(3) / 3, "same")
FLOOR = float(np.percentile(np.maximum(rms, -100), 5)) if len(rms) > 100 else -80.0   # the room's noise (digital silence counts as -100)
TH = min(-30.0, max(-46.0, FLOOR + 9))                           # word edge: quieter than this = silence (-46 dBFS in a quiet room)
SUS = TH + 6                                                     # sustained sound inside a short gap = part of a word (-40)
BRQ = min(-20.0, max(-30.0, FLOOR + 14))                         # breaths: unvoiced and quieter than this (-30)
above = lambda t: rms[max(0, min(len(rms) - 1, int(t * 100)))] > TH
GH = min(TH, FLOOR + 15)                                         # quiet speech (a whisper, further from the mic) is still sound under a word
if str(J.get("_engine", "")).startswith("local"):                 # on-device words can stretch over the pause after (or before) them,
    for x in words:                                                # and the word guard would keep that pause: trim them to their sound
        a0, b0 = int(x["s"] * 100), max(int(x["s"] * 100) + 1, int(x["e"] * 100)); on = np.nonzero(rms[a0:b0] > TH)[0]
        if not len(on):                                            # no sound at all under it: whisper put it in a silence, so it guards
            if not (rms[a0:b0] > GH).any(): x["ghost"] = 1         # nothing (quiet speech is kept, untrimmed)
            continue
        if b0 - a0 < 30: continue
        s2, e2 = (a0 + on[0]) / 100, (a0 + on[-1] + 1) / 100
        if s2 - x["s"] >= 0.15: x["s"] = round(s2 - 0.03, 3)
        if x["e"] - e2 >= 0.15: x["e"] = round(e2 + 0.05, 3)
WL = [x for x in words if not x.get("ghost")]                       # the words the cut is worked out from (all of them for ElevenLabs)
for j, x in enumerate(WL): x["j"] = j

def word_end(x):
    t = x["e"]; lim = x["e"] + 1.0; q = 0
    while t < lim:
        if above(t): q = 0
        else:
            q += 1
            if q >= 10: return t - 0.09
        t += 0.01
    return lim
def word_start(x):
    t = x["s"]; lim = max(0, x["s"] - 1.0); q = 0
    while t > lim:
        if above(t): q = 0
        else:
            q += 1
            if q >= 10: return t + 0.09
        t -= 0.01
    return lim
for x in words: x["ee"] = round(min(word_end(x), DUR), 3); x["ss"] = round(max(word_start(x), 0), 3)

# voicing (for breath cuts), computed once
b16 = wave.open(f"{W}/a16.wav"); b = np.frombuffer(b16.readframes(b16.getnframes()), np.int16).astype(np.float32) / 32768
hop, win = 160, 640; nn = max(0, (len(b) - win) // hop); vo = np.zeros(nn, np.float32)
if nn:
    sw = np.lib.stride_tricks.sliding_window_view(b, win)
    for s0 in range(0, nn, 20000):
        idx = np.arange(s0, min(nn, s0 + 20000)); fr = sw[idx * hop]; fr = fr - fr.mean(1, keepdims=True)
        X = np.fft.rfft(fr, n=2 * win, axis=1); ac = np.fft.irfft(np.abs(X) ** 2, axis=1)[:, :win]
        vo[idx] = (ac / (ac[:, :1] + 1e-9))[:, 53:229].max(1)
mm = min(len(rms), len(vo)); quiet = (vo[:mm] < 0.45) & (rms[:mm] < BRQ)

MIST = json.load(open(f"{P}/mistakes.json")) if os.path.exists(f"{P}/mistakes.json") else []
inr = lambda t, R: any(r[0] <= t < r[1] for r in R)

def merge(R, join=0.02):
    R = sorted([list(r) for r in R if r[1] - r[0] > 0.0005]); M = []
    for A, B in R:
        if M and A <= M[-1][1] + join: M[-1][1] = max(M[-1][1], B)
        else: M.append([A, B])
    return M
def invert(cuts):
    K, cur = [], 0.0
    for A, B in merge(cuts):
        if A > cur: K.append([cur, A])
        cur = max(cur, B)
    if cur < DUR: K.append([cur, DUR])
    return K

def variant(speed, fillers):
    S = SPEEDS[speed]; GAP, PO, PI, BR = S["gap"], S["padOut"], S["padIn"], S["breath"]
    MR = [[x["s"], x["e"]] for x in MIST]
    dropped = lambda x: inr((x["s"] + x["e"]) / 2, MR) or (fillers and x["f"])
    kw = [x for x in WL if not dropped(x)]
    if not kw: return [[0, DUR]]
    cuts = [list(r) for r in MR]
    for p, nx in zip(kw, kw[1:]):
        e, s = p["ee"], nx["ss"]
        between = WL[p["j"] + 1: nx["j"]]
        if between and all(dropped(x) for x in between):           # a removed filler or retake sits here: cut it all, keep the air
            A, B = e + PO, s - PI
            b0, b1 = min(x["s"] for x in between), max(x["e"] for x in between)
            if A > b0: A = max(b0, p["e"])                         # p's sound runs straight into it: cut from the removed word's own start
            if B < b1: B = min(b1, nx["s"])                         # it runs straight into nx: cut to the removed word's own end
            if B > A: cuts.append([A, B])
            continue
        if s - e > GAP:
            A, B = e + PO, s - PI
            seg = rms[int(A * 100): int(B * 100)] > SUS; run = mx = 0
            for v in seg: run = run + 1 if v else 0; mx = max(mx, run)
            if B - A > 0.04 and not (B - A < 0.4 and mx >= 6): cuts.append([A, B])
    head, tail = WL[: kw[0]["j"]], WL[kw[-1]["j"] + 1:]                 # removed words before the first / after the last kept word
    c0 = kw[0]["ss"] - 0.1; c1 = kw[-1]["ee"] + 0.12
    if head and c0 < max(x["e"] for x in head): c0 = min(max(x["e"] for x in head), kw[0]["s"])
    if tail and c1 > min(x["s"] for x in tail): c1 = max(min(x["s"] for x in tail), kw[-1]["e"])
    cuts.append([0, max(0, c0)]); cuts.append([min(DUR, c1), DUR])
    K = invert(cuts)
    if BR:
        extra = []; need = int(round(BR * 100))
        for ks, ke in K:
            run = 0; hi = min(int(ke * 100), mm)
            for i in range(int(ks * 100), hi + 1):
                qv = quiet[i] if i < hi else False
                if qv: run += 1
                else:
                    if run >= need:
                        t0, t1 = (i - run) / 100, i / 100
                        if not [x for x in WL if t0 + 0.06 < x["s"] < t1 - 0.06] and t0 > ks + 0.05 and t1 < ke - 0.05: extra.append([t0 + 0.05, t1 - 0.04])
                    run = 0
        K = invert(cuts + extra)
    # word guard (the chat pipeline's 02b): a silence or breath cut may never clip a kept word's transcript span
    K = merge(K + [[x["s"], x["e"]] for x in kw], 0.06)
    return [[round(s, 3), round(e, 3)] for s, e in K if e - s >= 0.06]

if not FINAL:
    V = {}
    for sp in SPEEDS:
        for fl in (0, 1):
            K = variant(sp, bool(fl)); V[f"{sp}|{fl}"] = {"keeps": K, "dur": round(sum(e - s for s, e in K), 2)}
    out = {"duration": round(DUR, 3), "words": [{k: x[k] for k in ("i", "w", "s", "e", "f")} for x in words], "mistakes": MIST,
           "variants": V, "default": {"speed": "fast", "fillers": True}, "claudeReviewed": os.path.exists(f"{P}/mistakes.json"),
           "levels": {"floor": round(FLOOR, 1), "silence": round(TH, 1), "sustained": round(SUS, 1), "breath": round(BRQ, 1)}}
    json.dump(out, open(f"{P}/cut.json.tmp", "w")); os.replace(f"{P}/cut.json.tmp", f"{P}/cut.json")
    f = V["fast|1"]; print(f"raw {DUR:.1f}s -> fast+fillers {f['dur']:.1f}s ({len(f['keeps'])} keeps); {len(MIST)} retake/mistake ranges; {sum(x['f'] for x in words)} fillers; "
                         f"noise floor {FLOOR:.0f} dBFS, silence below {TH:.0f}")
    sys.exit()

# --final: the user's choices on top of the chosen variant
C = (json.load(open(f"{P}/choices.json")) if os.path.exists(f"{P}/choices.json") else {}).get("cut", {})
sp = C.get("speed", "fast"); fl = C.get("fillers", True)
K = variant(sp, bool(fl))
for s, e in C.get("restore", []): K.append([max(0, s - 0.04), min(DUR, e + 0.04)])
K = merge(K, 0.0)
for s, e in C.get("remove", []):
    out = []
    for ks, ke in K:
        if e <= ks or s >= ke: out.append([ks, ke])
        else:
            if s > ks: out.append([ks, s])
            if e < ke: out.append([e, ke])
    K = out
K = [[round(s, 3), round(e, 3)] for s, e in K if e - s >= 0.06]
MV = f"{W}/moves.json"      # a spoken note like "put the CTA after number three": [{"from": [s, e], "after": t}] on the recording's clock
if os.path.exists(MV):
    for m in json.load(open(MV)):
        a, b = m["from"]
        # split a kept stretch that runs across either edge, so a moved line never leaves its first or last word behind (2026-11-16)
        for t in (a, b):
            K = [part for k in K for part in (([k[0], t], [t, k[1]]) if k[0] + 0.02 < t < k[1] - 0.02 else (k,))]
        seg = [k for k in K if a <= (k[0] + k[1]) / 2 <= b]; rest = [k for k in K if k not in seg]
        at = max([i for i, k in enumerate(rest) if k[1] <= m["after"] + 0.05], default=-1) + 1
        K = rest[:at] + seg + rest[at:]
M = json.load(open(f"{P}/media.json")); num, den = M["fps"].split("/"); FPS = int(num) / int(den)
keeps = [[round(s * FPS), round(e * FPS)] for s, e in K]; keeps = [k for k in keeps if k[1] - k[0] >= 2]
K = [[round(a / FPS, 4), round(b / FPS, 4)] for a, b in keeps]      # seconds snapped to the same frames, so the words and the footage share one clock
CUTLEN = round(sum(b - a for a, b in K), 3)            # dur = the cut's own length; source_dur = the recording it came from
json.dump({"keeps": keeps, "dur": CUTLEN, "source_dur": DUR, "fps": FPS}, open(f"{W}/edl.json", "w"))
json.dump({"keeps": K, "dur": CUTLEN, "source_dur": DUR, "speed": sp, "fillers": fl}, open(f"{W}/edl_seconds.json", "w"))
cw, acc = [], 0.0                                   # kept words on the output timeline
for ks, ke in K:
    for x in words:
        mid = (x["s"] + x["e"]) / 2
        if ks <= mid < ke: cw.append({"w": x["w"], "s": round(acc + max(0, x["s"] - ks), 3), "e": round(acc + min(ke, x["e"]) - ks, 3), "src": x["i"]})
    acc += ke - ks
json.dump(cw, open(f"{W}/cut_words.json", "w"))
print(f"final cut: {sp}, fillers {'removed' if fl else 'kept'}, {len(C.get('restore', []))} put back, {len(C.get('remove', []))} taken out -> {acc:.1f}s, {len(K)} keeps -> {W}/edl.json")
