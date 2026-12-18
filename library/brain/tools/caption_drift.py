#!/usr/bin/env python3
"""Caption drift check: does every caption word stay on the voice for as long as it is said?

  python3 caption_drift.py <words.json> <audio or video> [--json out.json]
  python3 caption_drift.py --events <the build's events.json> <the render or its voice> [--json out.json]
      the captions as SHOWN (each caption event's t0..t1); stretches under a word graphic ("card" events, where captions
      hide on purpose) count as covered. studio_qa runs this one as "caption-drift".

the owner, 2026-12-02 (curl-the-ball): "the caption becomes very fast and is not syncing well with the audio. Make sure, for
our future videos, all the captions sync well". ElevenLabs Scribe hears a Burmese phrase at the right START but often
reports its END far too early, so the caption went blank while the voice kept talking (17 places, up to 2.3 s), then the
next words were crammed in (7 words in 1.2 s). caption_sync.py voice compares caption STARTS with a transcript of the
final, and that transcript has the same short ends, so it could not see this. This check reads the sound itself.

Two FAILs (exit 1):
  - GAP:   the voice talks more than 0.4 s between two words with no word on (word end -> next word start, minus pauses)
  - CRAM:  three words in a row said faster than 1.8x the clip's normal rate, inside 1.2 s
Pauses = 80 ms or more under the clip's noise floor + 8 dB (caption_timing.voice_pauses). Rates are in syllables for Burmese, letters/4 otherwise.
Words in any of Clyp's shapes ([s, e, w], [w, s, e], {"text","start","end"}, Scribe {"words": [...]}).

Fix for both: caption_timing.stretch_ends() (or Keyframes align.py's extend_to_pauses), then re-time the captions.
"""
import json
import os
import re
import subprocess
import sys

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "..", "..", ".claude", "skills", "edit-studio", "scripts"))
import caption_timing as ct  # noqa: E402

MY = re.compile(r"[က-႟]")
GAP_S, CRAM_X, CRAM_SPAN = 0.4, 1.8, 1.2


def pauses(audio):
    """the voice's pauses by caption_timing's own measure (the clip's floor + 8 dB, 80 ms or more)"""
    return ct.voice_pauses(audio)


def syllables(text):
    """Burmese syllables: letters that are not killed by an asat or stacked under the next"""
    n = 0
    for i, c in enumerate(text):
        if "က" <= c <= "ဪ" or "ဿ" <= c <= "၉" or c in "၌၍၎၏":
            nxt = text[i + 1] if i + 1 < len(text) else ""
            nxt2 = text[i + 2] if i + 2 < len(text) else ""
            if not (nxt in ("်", "္") or (nxt == "့" and nxt2 == "်")):
                n += 1
    return max(1, n)


def check(words, audio, covered=()):
    lst, _ = ct._unwrap(words)
    W = [g for g in (ct._get(w) for w in lst if ct._is_word(w)) if g and str(g[2]).strip()]
    P, total = pauses(audio)
    P = sorted(list(P) + [tuple(c) for c in covered])
    burmese = sum(bool(MY.search(t)) for _, _, t in W) > len(W) * 0.3
    unit = (lambda t: syllables(t)) if burmese else (lambda t: max(1.0, len(re.sub(r"\W", "", t)) / 4))
    out = []
    for (s0, e0, t0), (s1, e1, t1) in zip(W, W[1:] + [(total, total, "(end)")]):
        gap = s1 - e0
        if gap < 0.45:
            continue
        quiet = sum(max(0.0, min(s1, b) - max(e0, a)) for a, b in P)
        if gap - quiet > GAP_S:
            out.append({"kind": "GAP", "at": round(e0, 2), "talk_s": round(gap - quiet, 2), "after": t0, "before": t1})
    rates = sorted(unit(t) / max(0.01, e - s) for s, e, t in W)
    med = rates[len(rates) // 2] if rates else 0.0
    for i in range(len(W) - 2):
        run = W[i:i + 3]
        span = run[-1][1] - run[0][0]
        rate = sum(unit(t) for _, _, t in run) / max(0.01, span)
        if med and rate > CRAM_X * med and span < CRAM_SPAN:
            out.append({"kind": "CRAM", "at": round(run[0][0], 2), "rate": round(rate, 1), "normal": round(med, 1),
                        "words": " ".join(t for _, _, t in run)})
    return out, med, len(W), burmese


def main():
    a = sys.argv[1:]
    if len(a) < 2:
        sys.exit(__doc__)
    covered = []
    if a[0] == "--events":
        ev = [e for e in json.load(open(a[1], encoding="utf-8")) if isinstance(e, dict)]
        words = sorted([[float(e["t0"]), float(e["t1"]), str(e.get("text") or e.get("words") or "")] for e in ev if e.get("type") == "caption"])
        # page captions (2026-12-13, Premium Talking Head): words build up on a page and all stay on until it leaves, so a
        # word's t1 is the page's end, not its own. A word is "its own" from when it comes on until the next word comes on
        # while it is still showing; a word still alone on screen keeps its own t1. Same reading as words mode.
        # words that come on together (a key phrase landing as one unit) are one caption, as caption_sync.py voice reads them
        merged = []
        for w in words:
            if merged and abs(w[0] - merged[-1][0]) < 0.005:
                merged[-1] = [merged[-1][0], max(merged[-1][1], w[1]), merged[-1][2] + " " + w[2]]
            else:
                merged.append(list(w))
        words = merged
        for i in range(len(words) - 1):
            if words[i + 1][0] < words[i][1]:
                words[i][1] = max(words[i][0] + 0.01, words[i + 1][0])
        # a word graphic covers the voice: a "card", or any graphic event that lists the words it shows on screen
        covered = [(float(e["t0"]), float(e["t1"])) for e in ev if "t0" in e and "t1" in e and (
            e.get("type") == "card" or (e.get("type") == "graphic" and str(e.get("words") or "").strip()))]
        a = [None] + a[2:]
    else:
        words = json.load(open(a[0], encoding="utf-8"))
    bad, med, n, my = check(words, a[1], covered)
    for b in bad:
        if b["kind"] == "GAP":
            print(f"FAIL  GAP   the voice talks {b['talk_s']:.2f} s after \"{b['after']}\" ({b['at']:.2f} s) with no caption word on")
        else:
            print(f"FAIL  CRAM  \"{b['words']}\" at {b['at']:.2f} s: {b['rate']} a second, normal {b['normal']}")
    print(f"{'FAIL' if bad else 'PASS'}  {n} words ({'Burmese syllables' if my else 'English'}), normal {med:.1f} a second, "
          f"{sum(b['kind'] == 'GAP' for b in bad)} gaps, {sum(b['kind'] == 'CRAM' for b in bad)} crammed runs")
    if "--json" in a:
        json.dump({"pass": not bad, "issues": bad, "normal": med}, open(a[a.index("--json") + 1], "w"), ensure_ascii=False, indent=1)
    sys.exit(1 if bad else 0)


if __name__ == "__main__":
    main()
