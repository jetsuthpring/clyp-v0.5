#!/usr/bin/env python3
"""make_sfx.py [out dir]: Clyp's own editing sounds, made from scratch in code (no samples, so Clyp owns them outright).
Made 2026-11-14 after the owner sent two sound-pack reels as examples of what to add. The reels were only studied for KIND,
timing and feel (sfx-refs study); nothing was taken from them. Kinds:
  charge-*      a short power-up: a rising tone and a ratchet of clicks that speeds up, ending on a crisp click
                (a picture or word "charging" into place, a build before a reveal)
  gridclick-*   a run of mechanical clicks (a grid of tiles / cards filling in, a counter rolling), sequenced from
                the library's own engine clicks (synthesised clicks never sounded mechanical)
  data-*        digital read-out chirps (an interface, numbers, a screen recording, a stat appearing)
  plop-*        a round, soft pop (a sticker / bubble / card popping in); "up" variants rise for a pop-UP
  flicker-*     a short electric crackle (a subject or title flickering on, a glitch flash)
All 48 kHz stereo, peak -3 dBFS, with a tiny stereo spread. Deterministic (fixed seeds): re-running gives the same files."""
import os, sys
import numpy as np, soundfile as sf

SR = 48000
OUT = sys.argv[1] if len(sys.argv) > 1 else os.path.dirname(os.path.abspath(__file__))
os.makedirs(OUT, exist_ok=True)


def t_(d): return np.arange(int(d * SR)) / SR


def env_ad(n, a, d):
    """attack a s, exponential decay with time-constant d s"""
    t = np.arange(n) / SR
    return np.minimum(1, t / max(a, 1e-4)) * np.exp(-np.maximum(0, t - a) / d)


def bp(x, lo, hi):
    """band-pass by FFT mask with soft edges"""
    X = np.fft.rfft(x); f = np.fft.rfftfreq(len(x), 1 / SR)
    m = 1 / (1 + (lo / np.maximum(f, 1)) ** 4) / (1 + (f / hi) ** 4)
    return np.fft.irfft(X * m, len(x))


def reson(x, fc, q):
    """two-pole resonator (a ringing body for clicks)"""
    w = 2 * np.pi * fc / SR; r = np.exp(-w / (2 * q)); y = np.zeros_like(x); y1 = y2 = 0.0
    a1, a2 = 2 * r * np.cos(w), -r * r
    for i, v in enumerate(x):
        y0 = v + a1 * y1 + a2 * y2; y[i] = y0; y2, y1 = y1, y0
    return y


def click(rng, fc=3500, q=6, body=0.0, ln=0.012):
    n = int(ln * SR); x = rng.standard_normal(n) * env_ad(n, 0.0003, 0.0015)
    y = reson(x, fc, q)
    if body:
        tt = np.arange(n) / SR; y += body * np.sin(2 * np.pi * 180 * tt) * np.exp(-tt / 0.004)
    return y


def place(buf, s, at):
    i = int(max(0.0, at) * SR); j = min(len(buf), i + len(s)); buf[i:j] += s[: j - i]


def finish(x, name, spread=0.12, fade=0.01):
    x = x - np.mean(x)
    n = int(fade * SR); x[-n:] *= np.linspace(1, 0, n)
    x = x / (np.max(np.abs(x)) + 1e-9) * 10 ** (-3 / 20)
    d = int(0.00035 * SR)                               # a 0.35 ms inter-channel offset: width without phasey mono
    L = x; R = np.r_[np.zeros(d), x[:-d]] * (1 - spread) + x * spread
    sf.write(os.path.join(OUT, name + ".wav"), np.stack([L, R], 1).astype(np.float32), SR, subtype="PCM_24")
    return name


made = []
# --- charge: rising tone + accelerating ratchet + end click ---------------------------------------------------------
for k, (dur, f0, f1, seed) in enumerate([(0.9, 220, 1600, 1), (1.1, 160, 1200, 2), (0.7, 300, 2200, 3)], 1):
    rng = np.random.default_rng(seed); t = t_(dur); u = t / dur
    f = f0 * (f1 / f0) ** (u ** 1.6)                    # exponential sweep, slow then fast
    ph = 2 * np.pi * np.cumsum(f) / SR
    tone = (np.sin(ph) + 0.35 * np.sin(2 * ph + 0.3) + 0.15 * np.sign(np.sin(3 * ph))) * (0.25 + 0.75 * u ** 1.3)
    tone *= 1 + 0.25 * np.sin(2 * np.pi * (6 + 20 * u) * t)                     # a wobble that speeds up
    hiss = bp(rng.standard_normal(len(t)), 2500, 9000) * u ** 2 * 0.25
    x = tone * 0.5 + hiss
    tc = 0.0; gap = 0.09
    while tc < dur - 0.03:                              # the ratchet: clicks closing in
        place(x, click(rng, 2800 + 2500 * tc / dur, 8) * 0.6, tc); tc += gap; gap = max(0.018, gap * 0.86)
    end = np.zeros(int(0.12 * SR)); place(end, click(rng, 4200, 5, body=0.6, ln=0.03) * 1.6, 0)
    made.append(finish(np.r_[x * np.r_[np.ones(len(x) - 200), np.linspace(1, 0.3, 200)], end], f"charge-{k}"))

# --- gridclick: a run of mechanical clicks, sequenced from Clyp's own library clicks (the engine clicks Clyp
#     owns; synthesis never sounded mechanical), each one shifted a little in pitch and level so the run sounds alive --
LIB = os.path.dirname(os.path.abspath(__file__)).rsplit("/", 1)[0]
SRC = ["cp-mechanical-click.wav", "cp-click-3.wav", "cp-click-5.wav", "cp-click-7.wav", "click-sharp.wav"]

def lib_click(name, rate):
    a, sr = sf.read(os.path.join(LIB, name), always_2d=True); x = a.mean(1)
    if sr != SR: x = np.interp(np.arange(int(len(x) * SR / sr)) * sr / SR, np.arange(len(x)), x)
    x = np.interp(np.arange(0, len(x) - 1, rate), np.arange(len(x)), x)       # rate > 1 = higher and shorter
    x = x[: int(0.06 * SR)]; x = x / (np.max(np.abs(x)) + 1e-9)
    n = int(0.004 * SR); x[-n:] *= np.linspace(1, 0, n); return x

for k, (n, gap, pick, seed) in enumerate([(9, 0.05, [0, 1], 11), (14, 0.035, [0, 2, 3], 12), (6, 0.075, [0, 4], 13)], 1):
    rng = np.random.default_rng(seed); x = np.zeros(int((n * gap + 0.1) * SR))
    for i in range(n):
        c = lib_click(SRC[pick[i % len(pick)]], rng.uniform(0.92, 1.1))
        place(x, c * rng.uniform(0.55, 1.0), i * gap * (1 + rng.uniform(-0.1, 0.1)))
    made.append(finish(x, f"gridclick-{k}"))

# --- data: digital read-out chirps ---------------------------------------------------------------------------------
for k, (n, seed, shape) in enumerate([(10, 21, "sq"), (18, 22, "sin"), (7, 23, "sq"), (26, 24, "mix")], 1):
    rng = np.random.default_rng(seed); x = np.zeros(int(0.06 * SR)); parts = []
    for i in range(n):
        d = rng.choice([0.012, 0.018, 0.025, 0.035]); tt = t_(d); fq = rng.choice([1200, 1600, 2000, 2400, 3200, 4000, 4800])
        s = np.sign(np.sin(2 * np.pi * fq * tt)) * 0.5 if (shape == "sq" or (shape == "mix" and i % 3 == 0)) else np.sin(2 * np.pi * fq * tt)
        s *= env_ad(len(tt), 0.001, d * 0.6); parts.append(s); parts.append(np.zeros(int(rng.uniform(0.004, 0.02) * SR)))
    x = np.concatenate(parts + [x])
    x = np.round(x * 24) / 24                           # a light bit-crush: the "digital" grain
    made.append(finish(bp(x, 600, 12000), f"data-{k}"))

# --- plop: a bubble-like pop (a short, fast RISING chirp, like a real plop); up = brighter, for a pop-UP -----------
for k, (f0, f1, d, up) in enumerate([(320, 1100, 0.045, False), (260, 850, 0.055, False), (300, 1250, 0.04, True), (340, 1450, 0.035, True)], 1):
    rng = np.random.default_rng(30 + k); t = t_(0.12)
    f = f1 - (f1 - f0) * np.exp(-t / (d * 0.45))            # rises quickly, then settles
    s_ = np.sin(2 * np.pi * np.cumsum(f) / SR) * env_ad(len(t), 0.0008, d * 0.55)
    s_ += 0.12 * np.sin(4 * np.pi * np.cumsum(f) / SR) * env_ad(len(t), 0.0005, d * 0.3)
    made.append(finish(s_, f"plop-{'up-' if up else ''}{k}", fade=0.005))

# --- flicker: short electric crackle -------------------------------------------------------------------------------
for k, (dur, dens, seed) in enumerate([(0.35, 70, 41), (0.5, 45, 42), (0.25, 110, 43)], 1):
    rng = np.random.default_rng(seed); t = t_(dur)
    gate = np.zeros(len(t)); tc = 0.0
    while tc < dur:
        ln = rng.uniform(0.004, 0.03); i, j = int(tc * SR), int(min(dur, tc + ln) * SR); gate[i:j] = rng.uniform(0.4, 1.0); tc += ln + rng.exponential(1 / dens)
    gate = np.convolve(gate, np.ones(48) / 48, "same")
    buzz = np.sign(np.sin(2 * np.pi * 120 * t)) * 0.3 + np.sin(2 * np.pi * 240 * t) * 0.2
    x = (bp(rng.standard_normal(len(t)), 1500, 9000) + buzz) * gate * np.exp(-t / (dur * 0.9))
    made.append(finish(x, f"flicker-{k}", fade=0.02))

print(len(made), "sounds ->", OUT); print(" ".join(made))
