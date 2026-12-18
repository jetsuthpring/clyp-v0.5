#!/usr/bin/env python3
"""make_trial.py <project> --words                         the kept words, numbered, on the cut clock: plan the versions from these
make_trial.py <project> --plan <trial.json> [--id b ...] [--render <file>] [--final <approved final> --out-dir <folder>] [--build <HyperFrames project>]
make_trial.py <project> --plan <trial.json> --id b --video <its own render>     finish a version rebuilt by hand
Trial reels (More, kind trial-reels): extra versions of the approved edit, each a re-cut from a word-level plan, so nobody writes this by hand.
trial.json: {"versions": [{"id": "b", "label": "B: cold open", "keep": [[64, 72], [0, 63], [73, 95]], "filter": "warm", "note": "...", "rebuild": false}]}
  keep = word ranges in PLAY order, first and last word numbers from --words (the same word lists as work/cut_words.json), so a list can be reordered, a stretch dropped, an
  ending moved. Each edge is placed in the gap between words, with 8 ms sound fades. filter = a catalog filter id, to vary the look. id "a" is kept for the approved edit.
Without "rebuild" (the default, any template): the version is cut from the finished render, --render or preview.json "video", so captions and graphics come with their words:
  review/preview_<id>.mp4, original_<id>.mp4, words_<id>.json (its own clock), events_<id>.json (every event mapped, cuts at the joins), joins_<id>.jpg (the frames either side of
  each join: READ IT, a graphic chopped by a join is the one thing this can't see), then studio_finish.py --version: its timeline, QA and its entry in preview.json versions.
  With --final, the same cut of the approved final goes to <out-dir>/<id>.mp4, level and QA included: that is the version's export.
With "rebuild": true (a different hook, a graphic that must change, a look the render can't give): the version needs the style's own build. --build makes <project>/trial/<id>/:
  build/ (a copy of the HyperFrames project with its camera videos re-cut onto the new clock), voice.wav (the cut's voice on that clock) and trial_clock.py: SEGS, DUR, CUTS,
  mp(t) = where a time on the approved cut lands on this version (None if it was dropped), remap(W) = a [[s, e, word]] list on the new clock with its word numbers unchanged.
  In build.py: W = remap(W), DUR, zooms from CUTS, block times through mp(). Render with the style's own preview, then finish it with --id <id> --video <render>.
Afterwards add the versions to more.json as usual; the printed line has the files."""
import json, os, re, shutil, subprocess, sys
HERE = os.path.dirname(os.path.abspath(__file__)); HOME = os.path.expanduser(os.environ.get("STUDIO_HOME", "~/edit-studio"))
a = sys.argv[1:]
if not a or a[0] in ("-h", "--help"): print(__doc__); sys.exit(0 if a else 2)
opt = lambda k, d=None: a[a.index(k) + 1] if k in a and a.index(k) + 1 < len(a) else d
many = lambda k: [a[i + 1] for i, x in enumerate(a[:-1]) if x == k]
P = os.path.abspath(a[0]) if os.path.isfile(os.path.join(a[0], "project.json")) else os.path.join(HOME, "projects", a[0])
if not os.path.isfile(f"{P}/project.json"): sys.exit("not a Studio project folder or id: " + a[0])
def rd(f, d=None):
    try: return json.load(open(f, encoding="utf-8"))
    except (OSError, ValueError): return d
def wr(f, o): t = f"{f}.{os.getpid()}.tmp"; json.dump(o, open(t, "w", encoding="utf-8"), indent=1, ensure_ascii=False); os.replace(t, f)
W = rd(f"{P}/work/cut_words.json")
if not W: sys.exit("no work/cut_words.json: lock the cut first (studio_cut.py <project> --final)")
if "--words" in a:
    line = []
    for i, w in enumerate(W):
        line.append(f"{i}:{w['w']}")
        if re.search(r"[.?!,]$", w["w"]) or len(line) >= 10 or i == len(W) - 1:
            print(f"{W[i - len(line) + 1]['s']:7.2f}  " + " ".join(line)); line = []
    sys.exit(0)
PLAN = rd(opt("--plan") or "") or sys.exit("--plan <trial.json> is needed (see --help)")
VERS = PLAN.get("versions") or sys.exit("trial.json has no versions")
want = many("--id"); pv = rd(f"{P}/preview.json", {}) or {}
num = lambda f: float(subprocess.run(["ffprobe", "-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", f], capture_output=True, text=True).stdout.strip() or 0)
RENDER = opt("--render") or (os.path.join(P, pv["video"]) if pv.get("video") else None)
if RENDER and not os.path.isabs(RENDER) and not os.path.exists(RENDER): RENDER = os.path.join(P, RENDER)
if not RENDER or not os.path.exists(RENDER): sys.exit("no finished render to cut: --render <file>, or preview.json video")
DUR = num(RENDER); N = len(W)
CAT = rd(os.path.join(HERE, "..", "catalog", "catalog.json"), {}); FILT = {f["id"]: f.get("ffmpeg") or "" for f in CAT.get("filters", [])}
E_ = rd(f"{P}/work/edl.json", {}) or {}; acc, CUTS0 = 0.0, []
for k in (E_.get("keeps") or [])[:-1]: acc += (k[1] - k[0]) / E_["fps"]; CUTS0.append(round(acc, 3))
def segs_of(keep):
    """Word ranges -> stretches of the cut clock in play order, each edge in the gap between words (never inside one), touching stretches joined."""
    out = []
    for r in keep:
        if not (isinstance(r, (list, tuple)) and len(r) == 2 and all(isinstance(x, int) for x in r) and 0 <= r[0] <= r[1] < N): sys.exit(f"bad word range {r!r}: use [first, last] from --words (0-{N - 1})")
        i, j = r
        t0 = 0.0 if i == 0 else max(W[i]["s"] - 0.06, (W[i - 1]["e"] + W[i]["s"]) / 2); t1 = DUR if j == N - 1 else min(W[j]["e"] + 0.09, (W[j]["e"] + W[j + 1]["s"]) / 2)
        if out and abs(out[-1][1] - t0) < 0.002: out[-1][1] = t1
        else: out.append([round(t0, 3), round(t1, 3)])
    return [tuple(s) for s in out]
def mapper(segs):
    def mp(t):
        o = 0.0
        for s, e in segs:
            if s - 1e-6 <= t < e - 1e-6: return round(o + t - s, 3)
            o += e - s
        return None
    return mp
def cut(src, segs, dst, vf="", q=None):
    """Those stretches of src, joined: the picture to the frame, the sound with 8 ms fades at each join."""
    has_a = "audio" in subprocess.run(["ffprobe", "-v", "error", "-show_entries", "stream=codec_type", "-of", "csv=p=0", src], capture_output=True, text=True).stdout
    fc, inn = "", ""
    for i, (s, e) in enumerate(segs):
        fc += f"[0:v]trim=start={s}:end={e},setpts=PTS-STARTPTS[v{i}];"; inn += f"[v{i}]"
        if has_a: fc += f"[0:a]atrim=start={s}:end={e},asetpts=PTS-STARTPTS,afade=t=in:d=0.008,afade=t=out:st={max(0, e - s - 0.008):.3f}:d=0.008[a{i}];"; inn += f"[a{i}]"
    fc += f"{inn}concat=n={len(segs)}:v=1:a={1 if has_a else 0}" + ("[vc][ao]" if has_a else "[vc]") + f";[vc]{(vf + ',') if vf else ''}format=yuv420p[vo]"
    for enc in (["-c:v", "h264_videotoolbox", "-b:v", q or "6M"], ["-c:v", "libx264", "-crf", "18", "-preset", "medium"]):
        r = subprocess.run(["ffmpeg", "-nostdin", "-v", "error", "-y", "-i", src, "-filter_complex", fc, "-map", "[vo]", *(["-map", "[ao]", "-c:a", "aac", "-b:a", "256k"] if has_a else []), *enc, "-movflags", "+faststart", dst], capture_output=True, text=True)
        if r.returncode == 0: return
    sys.exit("FAILED: couldn't cut " + os.path.basename(dst) + ": " + (r.stderr.strip().splitlines() or [""])[-1][-200:])
def joins_sheet(f, segs, dst):
    """A frame either side of each join: the one thing to read with your own eyes."""
    fps = eval(subprocess.run(["ffprobe", "-v", "error", "-select_streams", "v:0", "-show_entries", "stream=r_frame_rate", "-of", "csv=p=0", f], capture_output=True, text=True).stdout.strip().rstrip(",") or "30", {"__builtins__": {}})
    t, jn = 0.0, []
    for s, e in segs[:-1]: t += e - s; jn.append(t)
    if not jn: return
    fr = sorted({max(0, int(x * fps) + d) for x in jn for d in (-2, 2)}); sel = "+".join(f"eq(n,{n})" for n in fr)
    subprocess.run(["ffmpeg", "-nostdin", "-v", "error", "-y", "-i", f, "-vf", f"select='{sel}',scale=-2:360,tile={min(len(fr), 8)}x{(len(fr) + 7) // 8}", "-frames:v", "1", "-fps_mode", "passthrough", "-q:v", "4", dst])
def words_on(segs):
    out = []
    mp = mapper(segs); o = 0.0
    for s, e in segs:
        for w in W:
            if s - 1e-6 <= w["s"] and w["e"] <= e + 0.12: out.append({"w": w["w"], "s": round(o + w["s"] - s, 3), "e": round(o + min(w["e"], e) - s, 3)})
        o += e - s
    return out
def events_on(segs, ev):
    out, o = [], 0.0; spans = []
    for s, e in segs: spans.append((s, e, o)); o += e - s
    for x in ev:
        if not isinstance(x, dict) or x.get("t0") is None: continue
        try: t0 = float(x["t0"]); t1 = float(x.get("t1", t0 + 0.3))
        except (TypeError, ValueError): continue
        if x.get("type") == "cut": continue
        for s, e, off in spans:
            if t0 < e and t1 > s:
                y = dict(x); y["t0"] = round(off + max(t0, s) - s, 3); y["t1"] = round(off + min(t1, e) - s, 3); y.pop("id", None); out.append(y)
                if x.get("type") in ("caption", "sfx", "headline") : break              # a word or a hit lands once
    for s, e, off in spans[1:]: out.append({"type": "cut", "t0": round(off - 0.04, 3), "t1": round(off + 0.04, 3), "text": "Cut"})
    for s, e, off in spans:
        for c in CUTS0:
            if s + 0.05 < c < e - 0.05: out.append({"type": "cut", "t0": round(off + c - s - 0.04, 3), "t1": round(off + c - s + 0.04, 3), "text": "Cut"})
    return sorted(out, key=lambda x: x["t0"])
def finish(v, vid, length, level=False):
    r = subprocess.run([sys.executable, f"{HERE}/studio_finish.py", P, "--video", vid, "--version", v["id"], "--label", v.get("label") or f"Version {v['id'].upper()}", "--words", f"review/words_{v['id']}.json", "--original", f"review/original_{v['id']}.mp4", "--length", f"{length:.3f}", *([] if level else ["--no-level"])], capture_output=True, text=True)
    print("\n".join(l for l in (r.stdout + r.stderr).splitlines() if l.startswith(("WARN", "FAIL", "QA", "warning", "FAILED"))))
    return r.returncode
ev0 = rd(f"{P}/review/events.json", []) or []; ev0 = ev0.get("events", []) if isinstance(ev0, dict) else ev0
orig = f"{P}/review/original_720.mp4"; rc = 0; made = []
for v in VERS:
    vid = str(v.get("id") or ""); 
    if want and vid not in want: continue
    if not re.fullmatch(r"[a-z0-9]{1,12}", vid) or vid == "a": sys.exit(f"bad version id {vid!r}: a short lowercase id, and a is the approved edit")
    segs = segs_of(v.get("keep") or sys.exit(f"version {vid} has no keep")); length = sum(e - s for s, e in segs); fname = v.get("filter")
    if fname and fname not in FILT: sys.exit(f"version {vid}: no filter {fname!r} in the catalog ({', '.join(FILT)})")
    words, evs = words_on(segs), events_on(segs, ev0); wr(f"{P}/review/words_{vid}.json", words); wr(f"{P}/review/events_{vid}.json", evs)
    print(f"{vid}: {len(segs)} stretch{'es' if len(segs) > 1 else ''}, {length:.2f} s, opens \"{' '.join(w['w'] for w in words[:6])}...\", ends \"...{' '.join(w['w'] for w in words[-4:])}\"")
    if os.path.exists(orig) and not os.path.exists(f"{P}/review/original_{vid}.mp4") or os.path.exists(orig) and "--video" not in a: cut(orig, segs, f"{P}/review/original_{vid}.mp4", q="4M")
    out = f"{P}/review/preview_{vid}.mp4"
    if opt("--video"):
        src = os.path.abspath(opt("--video"))
        if os.path.realpath(src) != os.path.realpath(out): shutil.copy2(src, out)
        rc |= finish(v, out, num(out), level=True); made.append(out); continue    # a version rebuilt by hand has not been levelled; one cut from the render has
    if v.get("rebuild"):
        B = opt("--build") or pv.get("build")
        if not B or not os.path.isfile(f"{B}/hyperframes.json"): sys.exit(f"version {vid} is a rebuild: pass --build <HyperFrames project>")
        D = f"{P}/trial/{vid}"; shutil.rmtree(D, ignore_errors=True); os.makedirs(D)
        shutil.copytree(B, f"{D}/build", symlinks=True, ignore=shutil.ignore_patterns("review", "snapshots", "renders", "work", "__pycache__", "_final*", "_preview*"))
        man = rd(f"{os.path.join(os.path.expanduser((rd(f'{HOME}/config.json', {}) or {}).get('media_dir') or ''), os.path.basename(P))}/manifest.json", {}) or rd(f"{P}/media/manifest.json", {}) or {}
        for pg in [f"{dp}/{f}" for dp, dn, fs in os.walk(f"{D}/build") for f in fs if f.endswith(".html")]:
            for src in sorted(set(re.findall(r'<video\b[^>]*\bsrc="([^"]+)"', open(pg, encoding="utf-8").read()))):
                p = os.path.normpath(os.path.join(os.path.dirname(pg), src))
                if os.path.lexists(p) and os.path.basename(p).startswith("cam") and not p.endswith(".webm"):
                    tgt = f"{D}/{os.path.basename(p)}"; cut(os.path.realpath(p), segs, tgt, q="24M"); os.remove(p); os.symlink(tgt, p)
        cm = man.get("cut_master")
        if cm and os.path.exists(cm):                                          # the voice on this clock, for the style's own mix
            fc = "".join(f"[0:a]atrim=start={s}:end={e},asetpts=PTS-STARTPTS,afade=t=in:d=0.008,afade=t=out:st={max(0, e - s - 0.008):.3f}:d=0.008[a{i}];" for i, (s, e) in enumerate(segs)) + "".join(f"[a{i}]" for i in range(len(segs))) + f"concat=n={len(segs)}:v=0:a=1[ao]"
            subprocess.run(["ffmpeg", "-nostdin", "-v", "error", "-y", "-i", cm, "-filter_complex", fc, "-map", "[ao]", "-c:a", "pcm_s24le", f"{D}/voice.wav"], check=True)
        open(f"{D}/trial_clock.py", "w").write(f"""# Version {vid}: where the approved cut's times land on this version's clock. build.py: sys.path.insert(0, os.path.dirname(P) + "/..") or copy this file beside it.
SEGS = {segs!r}
DUR = {round(length, 3)}
CUTS = {sorted(y['t0'] + 0.04 for y in evs if y['type'] == 'cut')!r}
def mp(t):
    \"\"\"A time on the approved cut -> this version's clock, None if that moment was dropped.\"\"\"
    o = 0.0
    for s, e in SEGS:
        if s - 1e-6 <= t < e - 1e-6: return round(o + t - s, 3)
        o += e - s
    return None
def remap(W):
    \"\"\"A [[s, e, word], ...] list in the approved order: the same list, the same indexes (so word numbers in build.py still work), on this clock; dropped words go past the end.\"\"\"
    return [[mp(a), mp(a) + b - a, w] if mp(a) is not None else [DUR + 1, DUR + 1.1, w] for a, b, w in W]
""")
        print(f"{vid}: build ready in {D}/build, trial_clock.py beside it. Change build.py's times with mp(), render it, then: make_trial.py {a[0]} --plan {opt('--plan')} --id {vid} --video <render>"); continue
    cut(RENDER, segs, out, FILT.get(fname or "", ""))
    joins_sheet(out, segs, f"{P}/review/joins_{vid}.jpg"); rc |= finish(v, out, length); made.append(out)
    if opt("--final"):
        od = opt("--out-dir") or f"{P}/exports"; os.makedirs(od, exist_ok=True); fo = f"{od}/{vid}.mp4"
        cut(opt("--final"), segs, fo, FILT.get(fname or "", ""), q="24M")
        r = subprocess.run([sys.executable, f"{HERE}/studio_finish.py", P, "--video", fo, "--final", "--no-level", "--length", f"{length:.3f}"], capture_output=True, text=True); print(f"{vid}: final -> {fo}"); rc |= r.returncode
print("files:", json.dumps([os.path.relpath(m, P) for m in made])); sys.exit(1 if rc else 0)
