#!/usr/bin/env python3
"""level_voice.py <in> <out> [--target -16] [--tp -1.5] [--lra 11] [--force] [--json]
Level the sound of any finished render with two-pass loudnorm. The picture is copied, never re-encoded, so it works on every
template's render without touching its engine. <in> and <out> can be the same file.
  Pass 1 measures, pass 2 applies those numbers. A render that loudnorm could only reach by squeezing it (quiet, with sharp peaks) gets
  an exact final gain, measured again, so the result sits within 0.5 LU of the target with true peaks under -1 dBTP. The true peak is met by itself: the limiter's ceiling drops until the
  encoded file reads under -1 dBTP, however hot the render. If the loudness can't stay within 0.5 LU with that peak, the peak wins and it says how far off it is.
  A mono track becomes stereo (both ears the same) and is measured as stereo, the way it plays: a meter reading one channel says 3 dB less than the speakers do.
  Already there (stereo, within 0.5 LU, peaks under -1): the file is copied as it is, no new encode, unless --force. No sound or a silent track:
  copied as it is, and it says so.
  --json   prints {input_i, input_tp, output_i, output_tp, gain, route: "linear"|"dynamic"|"copied"|"silent", seconds}
Studio rule: everything except caption templates (catalog "voice": "raw") and sound.voiceRaw. studio_finish.py runs it on every preview;
run it yourself on a final. Needs only ffmpeg: any python3 runs it."""
import json, os, re, shutil, subprocess, sys, tempfile, time

a = sys.argv[1:]
pos = [x for i, x in enumerate(a) if not x.startswith("--") and (i == 0 or a[i - 1] not in ("--target", "--tp", "--lra"))]
if len(pos) != 2: print(__doc__); sys.exit(0 if a and a[0] in ("-h", "--help") else 2)
SRC, DST = pos
opt = lambda k, d: float(a[a.index(k) + 1]) if k in a and a.index(k) + 1 < len(a) else d
I, TP, LRA = opt("--target", -16.0), opt("--tp", -1.5), opt("--lra", 11.0)
T0 = time.time()
def ff(*x):
    r = subprocess.run(["ffmpeg", "-nostdin", "-hide_banner", "-nostats", *x], capture_output=True, text=True)
    return r.returncode, r.stderr
def fail(m): print("FAILED: " + m, file=sys.stderr); sys.exit(1)
def out(res):
    res["seconds"] = round(time.time() - T0, 1)
    print(json.dumps(res) if "--json" in a else f"{res['route']}: {res['input_i']} LUFS {res['input_tp']} dBTP -> {res['output_i']} LUFS {res['output_tp']} dBTP ({res['seconds']} s) -> {DST}")
    sys.exit(0)
def copied(route, i, tp):
    if os.path.abspath(SRC) != os.path.abspath(DST): shutil.copy2(SRC, DST)
    out({"route": route, "input_i": i, "input_tp": tp, "output_i": i, "output_tp": tp, "gain": 0.0})
def channels(f):
    r = subprocess.run(["ffprobe", "-v", "error", "-select_streams", "a:0", "-show_entries", "stream=channels", "-of", "csv=p=0", f], capture_output=True, text=True)
    try: return int(r.stdout.split()[0])
    except (IndexError, ValueError): return 2
PRE = lambda f: "pan=stereo|c0=c0|c1=c0," if channels(f) == 1 else ""      # one channel plays in both ears: measured, and written, as the stereo it is
def measure(f):
    """Integrated loudness and true peak, as the meter reads them (ebur128), so the check doesn't lean on loudnorm's own numbers."""
    rc, t = ff("-i", f, "-map", "0:a:0", "-af", PRE(f) + "ebur128=peak=true:framelog=quiet", "-f", "null", "-")
    sm = t[t.rfind("Summary:"):] if "Summary:" in t else ""
    g = lambda rx: (lambda m: float(m.group(1)) if m and "inf" not in m.group(1) else -99.0)(re.search(rx, sm))
    return g(r"I:\s+(-?[\d.]+|-?inf)\s+LUFS"), g(r"Peak:\s+(-?[\d.]+|-?inf)\s+dBFS")
if not os.path.isfile(SRC): fail(f"there is no file at {SRC}")
try:
    p = subprocess.run(["ffprobe", "-v", "error", "-show_entries", "stream=codec_type", "-of", "csv=p=0", SRC], capture_output=True, text=True)
except OSError as e: fail(f"ffprobe didn't run ({e}): brew install ffmpeg")
kinds = p.stdout.split()
if "audio" not in kinds: copied("silent", None, None)
i0, tp0 = measure(SRC)
if i0 < -60: copied("silent", i0, tp0)
MONO = channels(SRC) == 1
if abs(i0 - I) <= 0.5 and tp0 <= -1.0 and "--force" not in a and not MONO: copied("copied", i0, tp0)
OUT = os.path.splitext(DST)[1] or ".mp4"
def encode(af, dst):
    has_v = "video" in kinds
    rc, t = ff("-y", "-i", SRC, *(["-map", "0:v:0", "-c:v", "copy"] if has_v else []), "-map", "0:a:0", "-af", af, "-ar", "48000", "-c:a", "aac", "-b:a", "256k", "-map_metadata", "0", "-movflags", "+faststart", dst)
    if rc: fail("ffmpeg stopped: " + (t.strip().splitlines() or ["no reason given"])[-1][-200:])
d = os.path.dirname(os.path.abspath(DST)); os.makedirs(d, exist_ok=True); tmp = tempfile.mkdtemp(prefix=".level-", dir=d); t1 = f"{tmp}/o{OUT}"; t2 = f"{tmp}/n{OUT}"
try:
    rc, t = ff("-i", SRC, "-map", "0:a:0", "-af", f"{PRE(SRC)}loudnorm=I={I}:TP={TP}:LRA={LRA}:print_format=json", "-f", "null", "-")
    m = re.search(r"\{[^{}]*\"input_i\"[^{}]*\}", t, re.S)
    if not m: fail("loudnorm gave no measurement")
    L = json.loads(m.group(0)); route = "linear"
    fnum = lambda k: float(L[k]) if str(L.get(k)) not in ("inf", "-inf", "nan", "") else 0.0
    # What linear needs: gain to the target. If that would put the peaks over the ceiling loudnorm drops to its dynamic mode, whose loudness drifts, so check it
    af = f"{PRE(SRC)}loudnorm=I={I}:TP={TP}:LRA={LRA}:linear=true:measured_I={min(0.0, fnum('input_i'))}:measured_TP={fnum('input_tp')}:measured_LRA={fnum('input_lra')}:measured_thresh={fnum('input_thresh')}:offset={fnum('target_offset')}:print_format=json"
    if (I - i0) + tp0 > TP or fnum("input_lra") > LRA: route = "dynamic"
    encode(af, t1); i1, tp1 = measure(t1); gain = 0.0
    if abs(i1 - I) > 0.3 or tp1 > -1.0:                                  # the exact last step: a plain gain, then a true-peak limit, on what loudnorm made
        ceil = TP; best = None; gain = round(I - i1, 2)
        for k in range(10):
            ch = f"{af},volume={gain}dB,aresample=192000,alimiter=limit={10 ** (ceil / 20):.4f}:attack=2:release=50:level=false,aresample=48000"
            encode(ch, t2); i2, tp2 = measure(t2)
            if tp2 <= -1.0 and (best is None or abs(i2 - I) < abs(best[0] - I)): os.replace(t2, t1); best = (i2, tp2)
            i1, tp1 = i2, tp2
            if tp2 <= -1.0 and abs(i2 - I) <= 0.3: break
            if tp2 > -1.0 and ceil > TP - 9: ceil = round(max(TP - 9, ceil - max(0.5, tp2 + 1.2)), 2)      # the encoder overshoots the limit, and the file is what counts: the ceiling comes down until it reads under -1 dBTP
            elif tp2 > -1.0: gain = round(gain - (tp2 + 1.2), 2)                                          # past what a limiter can honestly do: the whole track comes down, the peak wins
            else: gain = round(gain + (I - i2), 2)
        if best is None: fail(f"true peak stayed over -1 dBTP: {tp1} dBTP at {i1} LUFS with the ceiling at {ceil} dB")
        i1, tp1 = best
        if abs(i1 - I) > 0.5: print(f"NOTE the true peak needed more than the loudness could give: {i1} LUFS at {tp1} dBTP, target {I} LUFS", file=sys.stderr)
    os.replace(t1, DST)
finally: shutil.rmtree(tmp, ignore_errors=True)
out({"route": route, "input_i": i0, "input_tp": tp0, "output_i": i1, "output_tp": tp1, "gain": gain})
