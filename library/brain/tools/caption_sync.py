#!/usr/bin/env python3
"""Caption sync check: do the captions land when the words are spoken?

  python3 caption_sync.py words <audio or video> <words.json> [--fps 29.97]
      Are the word timestamps on the voice? Cross-correlates the words (speech spans + word starts) with the sound's
      voice activity and onsets over the whole clip. lag > 0 = timestamps LATE. Checked: a +/-150 ms shift is found
      within 5 ms.

  python3 caption_sync.py video <final.mp4> --words <words.json> [--ref <full render.mp4>] [--json out.json]
      Do the captions SHOW on the words in the finished picture? The frame-by-frame strongest local change (a caption
      appearing) is cross-correlated with the word starts; the sound and picture start times in the file count too.
      --ref places a short clip (a trimmed export) inside the full render by its sound first. lag > 0 = captions LATE.

  python3 caption_sync.py video <final.mp4> --words <words.json> --events <the build's events.json>     (USE THIS ONE)
      End to end in three measured parts that add up: word times vs the voice, the build's caption times vs the words (the
      designed lead, and how many captions come later than their word), and the picture vs the build's caption times.
      More exact than the words-only picture check, which cards and cuts near word starts can pull by a frame or two.

  python3 caption_sync.py voice <final.mp4> --events <the build's events.json> [--ref-words <transcript of the final>]
                             [--json out.json]                                                  (THE GATE, 2026-11-23)
      Captions against the REAL VOICE, not the build's own word times (which can be wrong themselves: the owner 2026-11-23 "text
      is fast" - on-device word times sat up to 0.36 s early and the old checks, trusting them, still said PASS). The final's
      sound is transcribed with ElevenLabs Scribe (or --ref-words is used); every caption's first word is found in it and the
      caption's on time compared with when that word is really said. Target = the shared rule (caption_timing.lead: 1 frame
      early, 0 after a pause). FAIL when the median is more than 2 frames off the target, or any caption comes on more than
      0.15 s before its word or more than 0.20 s after it. Exit 1 on FAIL.

PASS = within 1 frame of the target, FAIL = more than 2 frames off. Target: `words` 0; `video` = the shared caption lead
(.claude/skills/edit-studio/catalog/caption_lead.json, 3 frames early since 2026-11-16, so a PASS reads about -3 frames).
A template is not finished until both PASS on its English proof, its Burmese pair and its Export (add-template step 5).
"""
import json
import subprocess
import sys

import numpy as np

SR = 16000
HOP = 0.005


def _probe(path, sel, entries):
    out = subprocess.run(["ffprobe", "-v", "error", "-select_streams", sel, "-show_entries", entries, "-of", "json", path],
                         capture_output=True, text=True).stdout
    return json.loads(out or "{}")


def _start(path, sel):
    s = (_probe(path, sel, "stream=start_time").get("streams") or [{}])[0].get("start_time")
    try:
        return float(s)
    except (TypeError, ValueError):
        return 0.0


def audio(path):
    """mono 16 kHz float samples and the time of the first sample (the audio stream's own start)"""
    raw = subprocess.run(["ffmpeg", "-v", "error", "-i", path, "-vn", "-ac", "1", "-ar", str(SR), "-f", "f32le", "-"],
                         capture_output=True).stdout
    return np.frombuffer(raw, np.float32), _start(path, "a:0")


def envelope(x):
    """speech-band energy in dB every 5 ms (a 20 ms window), with the low rumble and hiss filtered out"""
    n = int(HOP * SR); w = int(0.02 * SR)
    spec_len = 512
    frames = max(0, (len(x) - w) // n)
    if frames == 0:
        return np.zeros(0)
    idx = np.arange(w)[None, :] + n * np.arange(frames)[:, None]
    seg = x[idx] * np.hanning(w)[None, :]
    F = np.abs(np.fft.rfft(seg, spec_len, axis=1)) ** 2
    f = np.fft.rfftfreq(spec_len, 1 / SR)
    band = (f >= 200) & (f <= 4000)
    return 10 * np.log10(F[:, band].sum(1) + 1e-10)


def onsets(env):
    """clean voice onsets: the env rises above the floor + 15 dB after at least 120 ms under floor + 8 dB. Returns times (s)
    at the point the rise crosses floor + 10 dB (the audible start of the word)."""
    if len(env) == 0:
        return np.zeros(0)
    floor = np.percentile(env, 10)
    quiet = env < floor + 8
    loud = env > floor + 15
    out = []
    need = int(0.12 / HOP)
    run = 0
    i = 0
    while i < len(env):
        if quiet[i]:
            run += 1
        else:
            if run >= need:
                # look ahead up to 80 ms for the word to really start
                j = i
                while j < min(len(env), i + int(0.08 / HOP)) and not loud[j]:
                    j += 1
                if j < len(env) and loud[j]:
                    k = i
                    while k < j and env[k] < floor + 10:
                        k += 1
                    out.append(k * HOP + 0.01)          # the window's middle
            run = 0
        i += 1
    return np.array(out)


def _match(times, refs, within=0.25):
    d = []
    for t in times:
        if len(refs) == 0:
            break
        j = int(np.argmin(np.abs(refs - t)))
        if abs(refs[j] - t) <= within:
            d.append(t - refs[j])
    return np.array(d)


def _verdict(d, fps, what):
    if len(d) < 8:
        return "WARN", f"{what}: only {len(d)} clean words matched (need 8): can't judge"
    med = float(np.median(d)); fr = 1 / fps
    sp = float(np.percentile(d, 75) - np.percentile(d, 25))
    s = f"{what}: lag median {med * 1000:+.0f} ms ({med / fr:+.1f} frames), middle half within {sp * 1000:.0f} ms, {len(d)} words"
    if abs(med) <= fr + 1e-6:
        return "PASS", s
    return ("FAIL" if abs(med) > 2 * fr else "WARN"), s


def _starts(words_json):
    W = json.load(open(words_json))
    W = W.get("words", W) if isinstance(W, dict) else W
    out = []
    for w in W:
        if isinstance(w, (list, tuple)):
            s, e, t = float(w[0]), float(w[1]), str(w[2])
        else:
            s, e = float(w.get("start", w.get("s"))), float(w.get("end", w.get("e")))
            t = str(w.get("text", w.get("w", w.get("word", ""))))
        if t.strip():
            out.append((s, e, t))
    return out


def offset(env, words, t0=0.0, span=0.4):
    """global lag of the word timestamps against the voice, by cross-correlation over the whole clip.
    Two signals per 5 ms: (a) speech mask from the words vs the voice-activity of the audio; (b) word-start impulses vs the
    audio's rise (onset strength). lag > 0 = timestamps are LATE. Returns (lag_s, confidence 0..1)."""
    n = len(env)
    if n == 0 or not words:
        return 0.0, 0.0
    floor = np.percentile(env, 10)
    vad = np.clip((env - floor - 6) / 12, 0, 1)
    rise = np.maximum(0, np.convolve(np.diff(env, prepend=env[0]), np.ones(4) / 4, "same"))
    mask = np.zeros(n); imp = np.zeros(n)
    for s, e, _ in words:
        a, b = int((s - t0) / HOP), int((e - t0) / HOP)
        if 0 <= a < n:
            mask[a:max(a + 1, min(n, b))] = 1; imp[a] = 1
    imp = np.convolve(imp, np.hanning(9), "same")
    L = int(span / HOP); lags = np.arange(-L, L + 1)
    def xc(x, y):
        x = x - x.mean(); y = y - y.mean()
        r = np.array([np.dot(x[max(0, k):n + min(0, k)], y[max(0, -k):n - max(0, k)]) for k in lags])
        return r / (np.linalg.norm(x) * np.linalg.norm(y) + 1e-9)
    r = xc(mask, vad) + xc(imp, rise)   # mask/imp shifted by k matches audio when timestamps sit k late
    k = int(np.argmax(r))
    conf = float((r[k] - np.median(r)) / (abs(r[k]) + 1e-9))
    return float(lags[k] * HOP), conf


def lead_frames():
    """the shared caption lead (edit-studio/catalog/caption_lead.json): captions are MEANT to show this many frames early"""
    import os
    if os.environ.get("CLYP_CAPTION_LEAD_FRAMES"):
        return float(os.environ["CLYP_CAPTION_LEAD_FRAMES"])
    root = os.path.dirname(os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__)))))
    try:
        return float(json.load(open(os.path.join(root, ".claude", "skills", "edit-studio", "catalog", "caption_lead.json")))["frames"])
    except Exception:
        return 3.0


def _verdict2(lag, conf, fps, what, want=0.0):
    fr = 1 / fps
    s = f"{what}: lag {lag * 1000:+.0f} ms ({lag / fr:+.1f} frames at {fps:.2f} fps)"
    if want:
        s += f", meant {-want:+.0f} frames (shared lead)"
    s += f", confidence {conf:.2f}"
    if conf < 0.15:
        return "WARN", s + " (too weak to judge)"
    lag = lag + want * fr
    if abs(lag) <= fr + 1e-6:
        return "PASS", s
    return ("FAIL" if abs(lag) > 2 * fr else "WARN"), s


def words_mode(media, words_json, fps=29.97):
    x, a0 = audio(media)
    lag, conf = offset(envelope(x), _starts(words_json), a0)
    v, s = _verdict2(lag, conf, fps, "word timestamps vs voice")
    return {"verdict": v, "line": s, "lag": round(lag, 4), "confidence": round(conf, 3)}


def video_mode(path, words_json, span_frames=15, shift=0.0):
    """when do captions SHOW in the finished picture, against the words? Per frame, the strongest local change (mean of the
    top 1.5% changed pixels) is the caption signal; it is cross-correlated with the word starts (word timestamps are checked
    against the sound by `words`). Also checks the two streams start together. lag > 0 = captions show AFTER the word starts."""
    info = _probe(path, "v:0", "stream=width,height,avg_frame_rate")["streams"][0]
    W, H = int(info["width"]), int(info["height"])
    num, den = (int(v) for v in info["avg_frame_rate"].split("/")); fps = num / den
    v0, a0 = _start(path, "v:0"), _start(path, "a:0")
    sw = 180; sh = int(round(sw * H / W / 2)) * 2
    raw = subprocess.run(["ffmpeg", "-v", "error", "-i", path, "-an", "-vf", f"scale={sw}:{sh},format=gray", "-f", "rawvideo", "-"],
                         capture_output=True).stdout
    fr = np.frombuffer(raw, np.uint8).reshape(-1, sh * sw).astype(np.int16)
    d = np.abs(np.diff(fr, axis=0))
    k = max(1, int(0.015 * d.shape[1]))
    sig = np.partition(d, -k, axis=1)[:, -k:].mean(1)
    big = (d > 24).mean(1) > 0.2                           # a cut or a full-frame card: not a caption, left out
    sig[big] = 0
    sig = np.concatenate([[0], sig])                       # sig[i] = change INTO frame i
    sig = np.maximum(0, sig - np.convolve(sig, np.ones(15) / 15, "same"))
    n = len(sig); imp = np.zeros(n)
    for s0, _, _ in _starts(words_json):
        i = int(round((s0 + shift - v0) * fps))
        if 0 <= i < n: imp[i] = 1
    lags = np.arange(-span_frames, span_frames + 1)
    x = imp - imp.mean(); y = sig - sig.mean()
    r = np.array([np.dot(x[max(0, -l):n - max(0, l)], y[max(0, l):n + min(0, l)]) for l in lags])
    r = r / (np.linalg.norm(x) * np.linalg.norm(y) + 1e-9)
    j = int(np.argmax(r)); lag = lags[j] / fps
    conf = float((r[j] - np.median(r)) / (abs(r[j]) + 1e-9))
    v, s = _verdict2(lag, conf, fps, "captions on screen vs words (end to end)", lead_frames())
    off = a0 - v0
    if abs(off) > 0.5 / fps:
        s += f"; sound starts {off * 1000:+.0f} ms after picture"
    return {"verdict": v, "line": s, "lag": round(lag, 4), "confidence": round(conf, 3), "fps": fps,
            "curve": {int(l): round(float(c), 3) for l, c in zip(lags, r)}}


def _caption_t0s(events_json):
    E = json.load(open(events_json)); E = E.get("events", E) if isinstance(E, dict) else E
    return sorted(float(e["t0"]) for e in E if e.get("type") == "caption" and e.get("t0") is not None)


def chain_mode(video, words_json, events_json):
    """end to end in three measured parts, which add up:
    (1) the word times against the voice (sound of the same video),
    (2) the build's caption times (events.json t0) against the word times: the designed lead,
    (3) the picture against the build's caption times: does the render show each caption when the page says."""
    fps = (lambda n, d: n / d)(*(int(v) for v in _probe(video, "v:0", "stream=avg_frame_rate")["streams"][0]["avg_frame_rate"].split("/")))
    fr = 1 / fps
    x, a0 = audio(video)
    W = _starts(words_json)
    l1, c1 = offset(envelope(x), W, a0)
    caps = _caption_t0s(events_json)
    st = np.array([w[0] for w in W]); lead = lead_frames() * fr
    d2 = [c - st[int(np.argmin(np.abs(st - c - lead)))] for c in caps] if len(st) else []
    l2 = float(np.median(d2)) if d2 else 0.0
    late = sum(1 for v in d2 if v > fr * 0.5)
    tmp = [[c, c + 0.1, "x"] for c in caps]
    import tempfile, os
    with tempfile.NamedTemporaryFile("w", suffix=".json", delete=False) as f:
        json.dump(tmp, f); tf = f.name
    old = os.environ.get("CLYP_CAPTION_LEAD_FRAMES"); os.environ["CLYP_CAPTION_LEAD_FRAMES"] = "0"
    try:
        r3 = video_mode(video, tf)
    finally:
        os.unlink(tf)
        if old is None: os.environ.pop("CLYP_CAPTION_LEAD_FRAMES", None)
        else: os.environ["CLYP_CAPTION_LEAD_FRAMES"] = old
    l3 = r3["lag"]
    tot = l2 + l3 + l1        # captions vs the real voice: designed lead + render offset + how late the word times sit
    want = -lead_frames()
    s = (f"word times vs voice {l1 * 1000:+.0f} ms; captions in the build vs words {l2 / fr:+.1f} fr ({late} of {len(d2)} later than "
         f"their word); picture vs build {l3 / fr:+.1f} fr  =>  captions vs voice {tot / fr:+.1f} frames, meant {want:+.0f}")
    off = tot / fr - want
    v = "PASS" if abs(off) <= 1.01 and late == 0 and min(c1, r3["confidence"]) >= 0.15 else ("FAIL" if abs(off) > 2.01 or late else "WARN")
    return {"verdict": v, "line": s, "lag": round(tot, 4), "parts": {"words_vs_voice": l1, "build_vs_words": l2, "picture_vs_build": l3},
            "late": late, "fps": fps}


def place(clip, ref):
    """where a short clip (a Style-list sample, a trimmed export) sits inside the full render, by its sound: returns the time
    to ADD to the full render's word times so they land on the clip (clip_t = ref_t + shift)."""
    xc, _ = audio(clip); xr, _ = audio(ref)
    ec, er = envelope(xc), envelope(xr)
    if len(ec) == 0 or len(er) < len(ec):
        return 0.0
    ec = (ec - ec.mean()) / (ec.std() + 1e-9)
    best, bi = -1e9, 0
    m = len(ec)
    # coarse-to-fine: FFT correlation
    N = 1 << int(np.ceil(np.log2(len(er) + m)))
    r = np.fft.irfft(np.fft.rfft(er - er.mean(), N) * np.conj(np.fft.rfft(ec, N)), N)[:len(er) - m + 1]
    bi = int(np.argmax(r))
    return -bi * HOP


# ---------------------------------------------------------------- the gate: captions vs the real voice (2026-11-23)
def _ct():
    import importlib.util as u, os
    d = os.path.dirname(os.path.abspath(__file__))
    for _ in range(6):
        f = os.path.join(d, ".claude", "skills", "edit-studio", "scripts", "caption_timing.py")
        if os.path.isfile(f):
            sp = u.spec_from_file_location("caption_timing", f); m = u.module_from_spec(sp); sp.loader.exec_module(m); return m
        d = os.path.dirname(d)
    raise SystemExit("caption_timing.py not found")


def _norm(t):
    import re
    return re.sub(r"[^a-z0-9%$.']", "", str(t).lower()).strip(".")


def _ref_words(video, ref):
    """the real voice's words: --ref-words, else ElevenLabs Scribe of the final's sound (cached beside the video)"""
    import os, tempfile
    ct = _ct()
    if ref:
        J = json.load(open(ref))
    else:
        cache = os.path.splitext(video)[0] + ".voice-words.json"
        if os.path.isfile(cache) and os.path.getmtime(cache) >= os.path.getmtime(video):
            J = json.load(open(cache))
        else:
            import importlib.util as u
            f = os.path.join(os.path.dirname(ct.__file__), "stt.py")
            sp = u.spec_from_file_location("stt_gate", f); stt = u.module_from_spec(sp); sp.loader.exec_module(stt)
            if not stt.el_key(False):
                raise SystemExit("caption_sync voice: no ElevenLabs key to hear the voice (or pass --ref-words)")
            with tempfile.TemporaryDirectory() as d:
                a = os.path.join(d, "voice.flac")
                subprocess.run(["ffmpeg", "-v", "error", "-y", "-i", video, "-vn", "-ac", "1", "-ar", "16000", a], check=True)
                J = stt.transcribe(a, use="elevenlabs", events=False)
            json.dump(J, open(cache, "w"))
    W = [ct._get(w) for w in ct._unwrap(ct.digits(J))[0] if ct._is_word(w)]
    return [w for w in W if w]


def voice_mode(video, events_json, ref=None, fps=None):
    ct = _ct()
    if not fps:
        r = (_probe(video, "v:0", "stream=r_frame_rate").get("streams") or [{}])[0].get("r_frame_rate", "30/1")
        n, d = (r.split("/") + ["1"])[:2]; fps = float(n) / float(d or 1) or 30.0
    fr = 1 / fps
    R = _ref_words(video, ref)
    ct.use_words([[s, e, t] for s, e, t in R])
    E = json.load(open(events_json)); E = E.get("events", E) if isinstance(E, dict) else E
    caps0 = sorted((e for e in E if e.get("type") == "caption" and e.get("t0") is not None), key=lambda e: float(e["t0"]))
    # words that come on together (a template's key phrase landing as one unit) are one caption: judged by its first word
    caps = []
    for e in caps0:
        if caps and abs(float(e["t0"]) - float(caps[-1]["t0"])) < 0.005:
            caps[-1] = dict(caps[-1], words=f"{caps[-1].get('words') or caps[-1].get('text') or ''} {e.get('words') or e.get('text') or ''}")
        else:
            caps.append(e)
    rows, used = [], set()
    starts = np.array([s for s, _, _ in R]) if R else np.zeros(0)
    for c in caps:
        toks = [x for x in (str(c.get("words") or c.get("text") or "")).split() if _norm(x)]
        if not toks or not len(starts):
            continue
        t0 = float(c["t0"]); first = _norm(toks[0])
        cand = [k for k in np.where(abs(starts - t0) <= 0.8)[0] if k not in used and _norm(R[k][2]) == first]
        if not cand:
            continue
        k = min(cand, key=lambda k: abs(starts[k] - t0)); used.add(k)
        want = -ct.lead(fps, R[k][0])
        rows.append({"t0": round(t0, 3), "word": R[k][2], "said": round(R[k][0], 3), "off": round(t0 - R[k][0], 3),
                     "want": round(want, 3), "text": " ".join(toks)[:40]})
    if len(rows) < 3:
        return {"verdict": "WARN", "line": f"captions vs voice: only {len(rows)} captions matched to the voice (too few to judge)", "rows": rows}
    off = np.array([r["off"] for r in rows]); err = np.array([r["off"] - r["want"] for r in rows])
    early = [r for r in rows if r["off"] < -0.15]; late = [r for r in rows if r["off"] > 0.20]
    med = float(np.median(err))
    v = "PASS" if abs(med) <= fr * 1.01 and not early and not late else (
        "FAIL" if abs(med) > 2.01 * fr or early or late else "WARN")
    line = (f"captions vs the real voice: median {np.median(off) * 1000:+.0f} ms ({np.median(off) / fr:+.1f} frames; target "
            f"{np.median([r['want'] for r in rows]) * 1000:+.0f} ms), {len(rows)} of {len(caps)} captions matched, "
            f"{len(early)} more than 150 ms early, {len(late)} more than 200 ms late")
    worst = sorted(rows, key=lambda r: r["off"])[:3]
    if early or late:
        line += "; worst: " + ", ".join(f"'{r['text']}' at {r['t0']:.2f}s ({r['off'] * 1000:+.0f} ms)" for r in (early[:3] + late[:2]))
    return {"verdict": v, "line": line, "median_ms": round(float(np.median(off)) * 1000), "p10_ms": round(float(np.percentile(off, 10)) * 1000),
            "p90_ms": round(float(np.percentile(off, 90)) * 1000), "early": len(early), "late": len(late), "fps": fps, "rows": rows}


def main():
    a = sys.argv[1:]
    if len(a) < 2 or a[0] not in ("words", "video", "voice") or (a[0] == "video" and "--words" not in a) or (a[0] == "words" and len(a) < 3) \
            or (a[0] == "voice" and "--events" not in a):
        sys.exit(__doc__)
    opt = lambda k, d=None: a[a.index(k) + 1] if k in a else d
    if a[0] == "voice":
        r = voice_mode(a[1], opt("--events"), opt("--ref-words"))
    elif a[0] == "words":
        r = words_mode(a[1], a[2], float(opt("--fps", 29.97)))
    elif opt("--events"):
        r = chain_mode(a[1], opt("--words"), opt("--events"))
    else:
        sh = place(a[1], opt("--ref")) if opt("--ref") else 0.0
        r = video_mode(a[1], opt("--words"), shift=sh)
        if opt("--ref"): r["line"] += f" (clip starts {-sh:.2f} s into the full render)"
    print(r["verdict"], r["line"])
    if opt("--json"):
        json.dump(r, open(opt("--json"), "w"), indent=1)
    sys.exit(0 if r["verdict"] != "FAIL" else 1)


if __name__ == "__main__":
    main()
