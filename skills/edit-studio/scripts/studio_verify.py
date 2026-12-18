#!/usr/bin/env python3
"""studio_verify.py <project_dir>   Claude runs this after every change to mistakes.json, BEFORE handing the cut over.
The same check the chat route runs (the reel skills' 03_verify_cut): read it all, fix mistakes.json, re-run studio_cut.py, verify again.

  1. GAP lines: every removed stretch that still has sustained sound, once the declared retakes (mistakes.json) are taken out
     of it, is transcribed. Real words there = a hidden retake to declare, or content the cut lost (put it back by narrowing
     a mistakes range).
  2. EDIT: the cut audio transcribed end to end, with ‖ at every cut. Read it as a script: no repeated words or phrases,
     no clipped words, no half sentences, nothing that only makes sense with the bit that was cut.
  3. REPEATS: phrases said twice within a few seconds of each other in the edit (the usual sign of a missed retake): 3 words
     or more, or 2 when one of them is more than a little word ("and then" is not a repeat); only the longest repeated run at
     each place is listed, not every shorter phrase inside it.
  4. LISTEN lines (on-device transcription only): places where the transcript may hide a repeat or a false start, because
     on-device transcription can write a repeat said without a pause once: a word stretched over a pause inside it, or a
     stretch of speech with too few words for its length. Listen to the proxy there before handing the cut over.
Uses the creator's transcriber (ElevenLabs or on this computer, in their language; on-device when ElevenLabs can't be used);
two calls in total (on-device: each kept stretch is transcribed on its own, so a retake kept on both sides of a cut shows up
as a REPEAT). Writes work/verify.json. "Sound" is measured against the recording's own noise floor (cut.json "levels").
Checks the cut as the creator currently has it (choices.json), or Fast + fillers removed if nothing is chosen yet."""
import json, os, re, subprocess, sys, wave
def _proj(x):            # a project folder, or its id under $STUDIO_HOME/projects (as studio_state.py takes)
    p = os.path.abspath(x)
    if not os.path.isfile(os.path.join(p, "project.json")) and re.fullmatch(r"[\w-]+", x):
        q = os.path.join(os.path.expanduser(os.environ.get("STUDIO_HOME", "~/edit-studio")), "projects", x)
        if os.path.isfile(os.path.join(q, "project.json")): return q
    return p
import studio_check; studio_check.need("numpy")                 # re-runs with the Studio's own Python when this one lacks numpy
import numpy as np
P = _proj(sys.argv[1]); W = f"{P}/work"; HERE = os.path.dirname(os.path.abspath(__file__))
subprocess.run([sys.executable, f"{HERE}/studio_cut.py", P, "--final"], check=True, stdout=subprocess.DEVNULL)
K = json.load(open(f"{W}/edl_seconds.json"))["keeps"]; C = json.load(open(f"{P}/cut.json")); MIST = C.get("mistakes", [])
w = wave.open(f"{W}/a16.wav"); a = np.frombuffer(w.readframes(w.getnframes()), np.int16); D = len(a) / 16000
fr = a[: len(a) // 160 * 160].astype(np.float32).reshape(-1, 160) / 32768
r = 20 * np.log10(np.sqrt((fr ** 2).mean(1)) + 1e-9)                       # loudness per 10 ms
lev = C.get("levels") or {}
floor = lev.get("floor", float(np.percentile(np.maximum(r, -100), 5)) if len(r) > 100 else -80.0)
LOUD = min(-24.0, max(-40.0, floor + 15))                                   # "sound" (-40 dBFS in a quiet room, higher in a noisy one)
QUIET = lev.get("silence", min(-30.0, max(-46.0, floor + 9)))              # a pause (the cut's own word-edge level)
sys.path.insert(0, HERE); import stt
NOTES, ENGINES = set(), set()
LOCAL = stt.studio_engine()[0] == "local"                                    # on-device: each kept stretch is transcribed on its own
SPACE = 2.0 if LOCAL else 1.0                                                # silence between stretches in the files sent (seconds)

def wr(p, x):
    o = wave.open(p, "wb"); o.setnchannels(1); o.setsampwidth(2); o.setframerate(16000); o.writeframes(x.astype(np.int16).tobytes()); o.close()
def words_of(p):
    J, note = stt.transcribe_studio(p, diarize=False, events=False)
    if note: NOTES.add(note)
    ENGINES.add(str(J.get("_engine", "")))
    return [(x["text"].strip(), float(x["start"]), float(x["end"])) for x in J["words"] if x.get("type", "word") == "word" and x["text"].strip()]
fmt = lambda t: f"{int(t // 60)}:{t % 60:04.1f}"
def spaced(spans):
    """The audio of each span, one after the other with SPACE s of silence before, between and after: (samples, [(t0, t1, A, B)])
    where t0-t1 is the span's place in the file and A-B its place in the recording."""
    sil = np.zeros(int(SPACE * 16000), np.int16); parts, offs, t = [sil], [], SPACE
    for A, B in spans:
        seg = a[int(A * 16000): int(B * 16000)]; offs.append((t, t + len(seg) / 16000, A, B)); parts += [seg, sil]; t += len(seg) / 16000 + SPACE
    return np.concatenate(parts), offs
def owner(m, offs):
    """The span a word belongs to: the one whose place, widened by half the silence on each side, holds the word's middle."""
    for k, (t0, t1, _, _) in enumerate(offs):
        if t0 - SPACE / 2 <= m < t1 + SPACE / 2: return k
    return min(range(len(offs)), key=lambda k: min(abs(m - offs[k][0]), abs(m - offs[k][1])))

# 1. removed stretches with sound, once the declared retakes are taken out of them
gaps, cur = [], 0.0
for s, e in sorted(K):                                                  # recording order: a take moved later (work/moves.json) is still kept
    if s - cur >= 0.3: gaps.append([cur, s])
    cur = e
if D - cur >= 0.3: gaps.append([cur, D])
try: CH = json.load(open(f"{P}/choices.json")).get("cut")              # the cut as chosen: are fillers removed?
except (OSError, ValueError, AttributeError): CH = None
CH = CH if isinstance(CH, dict) else {}
KNOWN = [(float(m.get("s", 0)), float(m.get("e", 0))) for m in MIST] + \
        ([(x["s"], x["e"]) for x in C.get("words", []) if x.get("f")] if CH.get("fillers", True) else [])   # removed filler words
def undeclared(A, B):
    """[A, B] minus every mistakes.json range and every removed filler word: the parts of a removed stretch nobody has
    explained yet."""
    out = [[A, B]]
    for ms, me in sorted(KNOWN):
        nxt = []
        for x, y in out:
            if me <= x or ms >= y: nxt.append([x, y]); continue
            if ms > x: nxt.append([x, ms])
            if me < y: nxt.append([me, y])
        out = nxt
    return [g for g in out if g[1] - g[0] >= 0.3]
loud = lambda A, B: (r[int(A * 100): int(B * 100)] > LOUD).sum() >= 25
G = [g for A, B in gaps for g in undeclared(A, B) if loud(*g)]
out = {"gaps": [], "edit": [], "repeats": [], "listen": []}
if G:
    x, offs = spaced(G); wr(f"{W}/verify_gaps.wav", x)
    got = [[] for _ in offs]
    for t, s, e in words_of(f"{W}/verify_gaps.wav"): got[owner((s + e) / 2, offs)].append(t)
    for (t0, t1, A, B), g in zip(offs, got):
        out["gaps"].append({"s": round(A, 2), "e": round(B, 2), "text": " ".join(g)})
# 2. the edit, end to end (on-device: each kept stretch apart, with silence between, so none can swallow its neighbour; a
#    keep under 0.6 s that follows the one before it closely (a silence trimmed mid-sentence) stays with it, as a word alone
#    is often not heard at all)
starts, acc = [], 0.0                                   # where each keep starts on the cut's clock
for s, e in K: starts.append(acc); acc += e - s
units = []                                              # runs of keeps sent together: [keep index, ...]
for k, (s, e) in enumerate(K):
    if units and e - s < 0.6 and s - K[k - 1][1] < 0.5: units[-1].append(k)
    else: units.append([k])
if LOCAL:
    sil = np.zeros(int(SPACE * 16000), np.int16); parts, eoffs, t = [sil], [], SPACE
    for u in units:
        seg = np.concatenate([a[int(K[k][0] * 16000): int(K[k][1] * 16000)] for k in u])
        eoffs.append((t, t + len(seg) / 16000, u)); parts += [seg, sil]; t += len(seg) / 16000 + SPACE
    wr(f"{W}/verify_edit.wav", np.concatenate(parts))
else:
    wr(f"{W}/verify_edit.wav", np.concatenate([a[int(s * 16000): int(e * 16000)] for s, e in K])); eoffs = None
ew = words_of(f"{W}/verify_edit.wav")
def place(t):
    """A time in verify_edit.wav -> (keep index, time on the cut's clock, time on the recording's clock)."""
    if eoffs:
        t0, t1, u = eoffs[owner(t, [(o[0], o[1], 0, 0) for o in eoffs])]; d = min(max(0.0, t - t0), t1 - t0)
        for k in u:
            n = K[k][1] - K[k][0]
            if d < n or k == u[-1]: return k, starts[k] + min(d, n), K[k][0] + min(d, n)
            d -= n
    k = max([i for i, s0 in enumerate(starts) if s0 <= t] or [0]); d = min(max(0.0, t - starts[k]), K[k][1] - K[k][0])
    return k, starts[k] + d, K[k][0] + d
line, last, ewc = [], 0, []
for x, s, e in ew:
    k, tc, ts = place(s)
    line += ["‖"] * max(0, k - last)                     # one ‖ for every cut since the last word
    last = max(last, k); line.append(x); ewc.append((x, tc, ts, k, min(K[k][1], ts + max(0.0, e - s))))
    out["edit"].append({"w": x, "t": round(tc, 2), "src": round(ts, 2)})
# 3. repeats: the same phrase twice within 6 s of edit time (2 words: within 4 s, and not only little words); each repeat
#    once, at its longest
SMALL = set("a an the and but or so to of in on at for with from by as it its it's is was be are am i i'm i'll you you're you'll we we're "
             "they they're he she that that's this then there there's just like my your me do did don't not if up out what their now "
             "have has had will would can um uh yeah okay oh".split())
norm = lambda x: "".join(c for c in x.lower() if c.isalnum() or c == "'")
ws = [(norm(x[0]), x[1]) for x in ewc]; seen = set(); said = set()     # said: (phrase, word index) already part of a reported repeat
for i in range(len(ws)):
    for j in range(i + 1, min(len(ws), i + 40)):
        if ws[j][1] - ws[i][1] > 6: break
        if (i, j) in seen: continue
        n = 0
        while j + n < len(ws) and i + n < j and ws[i + n][0] and ws[i + n][0] == ws[j + n][0]: n += 1
        for k in range(n): seen.add((i + k, j + k))        # the shorter phrases inside this run are the same repeat
        ph = " ".join(x for x, _ in ws[i:i + n])
        if n >= 3 or (n == 2 and len(ph) >= 8 and ws[j][1] - ws[i][1] <= 4 and any(x not in SMALL for x, _ in ws[i:i + n])):
            if (ph, i) not in said:                         # a phrase said three times is one repeat, not three
                out["repeats"].append({"phrase": ph, "words": n, "first": round(ewc[i][2], 2), "second": round(ewc[j][2], 2)})
            said.update([(ph, i), (ph, j)])
# 4. LISTEN (on-device only): a word stretched over a pause, or a kept stretch with too few words for its speech
if any(e.startswith("local") for e in ENGINES) or str(json.load(open(f"{W}/el.json")).get("_engine", "")).startswith("local"):
    lv = [float(v) for v in np.maximum(r, -100)]
    for x, tc, ts, k, te in ewc:
        loud_ = (r[int(ts * 100): int(te * 100)] > QUIET).any()     # (quiet speech is all "pause" at this level: not judged)
        if te - ts >= 0.3 and loud_ and stt.stretched({"text": x, "start": ts, "end": te}, lv, QUIET):
            out["listen"].append({"t": round(ts, 2), "why": f"\"{x}\" is stretched over a pause: a repeat or false start may be hidden there"})
    VO = min(QUIET, floor + 15)                          # speech, quiet speech included
    for u in units:                                      # each stretch sent on its own
        A, B = K[u[0]][0], K[u[-1]][1]
        voiced = sum(float((r[int(K[k][0] * 100): int(K[k][1] * 100)] > VO).sum()) for k in u) / 100
        n = sum(1 for x in ewc if x[3] in u)
        if (voiced >= 1.0 and n / voiced < 1.5) or (voiced >= 0.5 and not n):
            out["listen"].append({"t": round(A, 2), "why": f"{voiced:.1f}s of speech came back as {n} word(s): words may be missing ({fmt(A)}-{fmt(B)})"})
    out["listen"].sort(key=lambda x: x["t"])
json.dump(out, open(f"{W}/verify.json", "w"), indent=1, ensure_ascii=False)
print(f"cut {sum(e - s for s, e in K):.1f}s, {len(K)} keeps, {len(G)} removed stretches with sound")
for n in sorted(NOTES): print("NOTE", n)
if out["listen"] or any(e.startswith("local") for e in ENGINES):
    print("NOTE on-device transcription: a repeat or false start said without a pause can come back as one take. "
          "Listen to the proxy at each LISTEN line (and around the pauses) before handing the cut over.")
for g in out["gaps"]: print(f"GAP {fmt(g['s'])}-{fmt(g['e'])} ({g['e'] - g['s']:.1f}s): {g['text'] or '(no words: breath / noise)'}")
for rp in out["repeats"]: print(f"REPEAT \"{rp['phrase']}\" at {fmt(rp['first'])} and {fmt(rp['second'])} (recording time)")
for li in out["listen"]: print(f"LISTEN at {fmt(li['t'])}: {li['why']} (recording time)")
print("\nEDIT (‖ = a cut):\n" + " ".join(line))
