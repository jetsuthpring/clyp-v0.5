#!/usr/bin/env python3
"""make_stems.py <project id | project dir> [--force]

Voice, music and sound-effect stems for a preview whose template mixes its own sound (Seven Phase, Fitted Captions,
Challenge Funnel, Yellow Captions ...), so the Edit tab can swap the song, trim the music, mute a track or drop a sound
and hear it at once, the way it does for previews aurai-sound's sound_pairs.py mixed (the owner 2026-11-27: "separate voice /
music / SFX stems for every template's preview").

Writes review/stems/ in sound_pairs.py's own shape (stems.json + voice.m4a, music.m4a, sfx.m4a), named after the preview
preview.json points at, so the page server calls them current:
  - voice: the voice separated from the preview's own sound (demucs htdemucs, two stems), cached in work/stems-src/
  - sfx:   each sound the build lists (the render's events, the build's sfx.json / sound.json), placed and levelled by
           matching it against what is left of the sound; one cue per sound, as sound_pairs.py writes them
  - music: everything else (the preview minus voice minus the sounds), so voice + sfx + music is the preview's own sound
  - music info: the song and its moves (env, 50 a second) so a swapped song follows the same dips; when the song is not
           known, the moves come from the bed itself
  - pause: where the voice stops (0.4 s or more), the map the Edit tab's dip follows
Then runs sound_pairs.py stemcheck, which lines them up with the preview and saves the gain.

Nothing a mix saves for `sound_pairs.py bake` is written ("args"): these templates make their sound in their own render,
so a live song swap is heard in the preview but goes into the video only when the template renders again.
"""
import hashlib, json, os, shutil, subprocess, sys, tempfile, time
import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__)); PKG = os.path.dirname(os.path.dirname(HERE))   # aura-ui/tools -> Clyp, app/tools -> editor
SCRIPTS = os.path.join(PKG, ".claude", "skills", "aurai-sound", "scripts")
STUDIO = os.path.expanduser(os.environ.get("STUDIO_HOME") or os.path.join(PKG, ".studio-data"))
_argv = sys.argv; sys.argv = [_argv[0]]; sys.path.insert(0, SCRIPTS)
import sound_pairs as sp                                                    # load, KINDS, MUSIC_UNDER, SR: the same numbers the mixer uses
sys.argv = _argv
SR, db, rms_db = sp.SR, sp.db, sp.rms_db
rd = lambda f, d=None: json.load(open(f)) if f and os.path.exists(f) else d
AUDIO = (".wav", ".m4a", ".mp3", ".aac", ".aif", ".aiff", ".flac", ".ogg")
NAMES = {"swoosh": "slide", "whoosh": "slide", "slide": "slide", "pop": "pop", "tick": "tick", "click": "tick", "ding": "payoff",
         "bell": "payoff", "chime": "section", "riser": "reveal", "rise": "reveal", "count": "count", "line": "line"}


def project(arg):
    if os.path.isdir(arg): return os.path.abspath(arg)
    p = os.path.join(STUDIO, "projects", arg)
    if not os.path.isdir(p): sys.exit(f"no such project: {arg}")
    return p


def probe(f):
    r = subprocess.run(["ffprobe", "-v", "error", "-show_entries", "format=duration", "-of", "default=nw=1:nk=1", f], capture_output=True, text=True)
    try: return float(r.stdout.strip())
    except ValueError: return 0.0


def has_audio(f):
    r = subprocess.run(["ffprobe", "-v", "error", "-select_streams", "a", "-show_entries", "stream=index", "-of", "csv=p=0", f], capture_output=True, text=True)
    return bool(r.stdout.strip())


def separate(P, render):
    """the voice and the rest, by demucs; cached per preview file (path, size, time)"""
    st = os.stat(render); key = hashlib.sha1(f"{render}|{st.st_size}|{int(st.st_mtime)}".encode()).hexdigest()[:12]
    d = os.path.join(P, "work", "stems-src", key); v = os.path.join(d, "vocals.wav")
    if os.path.exists(v): return v
    os.makedirs(d, exist_ok=True); tmp = tempfile.mkdtemp(prefix="stems-", dir=os.path.join(P, "work", "stems-src"))
    try:
        wav = os.path.join(tmp, "in.wav")
        subprocess.run(["ffmpeg", "-v", "error", "-y", "-i", render, "-vn", "-ac", "2", "-ar", "44100", wav], check=True)
        t = time.time(); err = ""
        for dev in (["mps"] if sys.platform == "darwin" else []) + ["cpu"]:
            r = subprocess.run([sys.executable, "-m", "demucs", "--two-stems", "vocals", "-n", "htdemucs", "-d", dev, "-o", tmp,
                                "--filename", "{stem}.{ext}", wav], capture_output=True, text=True)
            if r.returncode == 0: break
            err = (r.stderr or r.stdout)[-400:]
        else: sys.exit("demucs failed: " + err)
        out = next((os.path.join(a, "vocals.wav") for a, _, fs in os.walk(tmp) if "vocals.wav" in fs), None)
        if not out: sys.exit("demucs wrote no vocals.wav")
        shutil.move(out, v); print(f"voice separated in {time.time() - t:.0f} s ({dev})")
    finally: shutil.rmtree(tmp, ignore_errors=True)
    return v


def find_sound(name, roots):
    """a sound the build names without a path ("swoosh", "pop"): its file in the build's assets, else the library"""
    n = str(name).lower()
    for r in roots:
        if not r or not os.path.isdir(r): continue
        for a, _, fs in os.walk(r):
            for f in sorted(fs):
                if f.lower().endswith(AUDIO) and os.path.splitext(f)[0].lower().startswith(n): return os.path.join(a, f)
    return None


def listed_sounds(P, render, build):
    """(t, file, kind) for every sound the render or the build lists"""
    out = []
    ev = rd(os.path.splitext(render)[0] + ".events.json") or rd(os.path.join(P, "review", "events.json"), []) or []
    for e in ev if isinstance(ev, list) else []:
        if e.get("type") == "sfx" and e.get("file") and os.path.exists(e["file"]): out.append((float(e.get("t0", 0)), e["file"], e.get("text")))
    if out or not build: return out
    roots = [os.path.join(build, "assets", "sfx"), os.path.join(build, "assets"), os.path.join(PKG, "library", "sfx")]
    sj = rd(os.path.join(build, "sfx.json"), {}) or {}
    for x in sj.get("sfx") or []:
        t, name = (x[0], x[1]) if isinstance(x, list) and len(x) > 1 else (x.get("t"), x.get("file") or x.get("name") or x.get("kind")) if isinstance(x, dict) else (None, None)
        if t is None or not name: continue
        f = name if os.path.isabs(str(name)) and os.path.exists(name) else find_sound(name, roots)
        if f: out.append((float(t), f, str(name)))
    so = rd(os.path.join(build, "sound.json"), {}) or {}
    if so.get("pop") and os.path.exists(so["pop"]):
        lead = float(so.get("lead") or 0)
        for x in so.get("pops") or []: out.append((float(x["t"]) - lead, so["pop"], "pop"))
    return sorted(out)


def shapes(raw, kind):
    """(start in the file, the piece) the way sound_pairs.py cuts a sound of this kind (its heard length, a peak anchor, the
    0.12 s fade), then the file's first 0.6 s and first 3 s"""
    out = []
    if kind in sp.KINDS:
        _, _, heard, anchor, _, _ = sp.KINDS[kind]; s = raw.copy(); off = 0.0
        if anchor == "peak":
            env = np.convolve(np.abs(s).mean(1), np.ones(480) / 480, "same"); pk = int(np.argmax(env)); off = max(0, pk - int(heard * SR)) / SR
            s = s[max(0, pk - int(heard * SR)): pk + int(.08 * SR)]
        else: s = s[: int(heard * SR)]
        fd = min(len(s), int(.12 * SR)); s[-fd:] *= np.linspace(1, 0, fd)[:, None]; out.append((off, s))
    for L in (.6, 3.0): out.append((0.0, raw[: int(L * SR)]))
    return out


def kind_of(name, file):
    s = f"{name or ''} {os.path.basename(file)}".lower()
    if name in sp.KINDS: return name
    return next((k for w, k in NAMES.items() if w in s), "pop")


def place(rest, s, t):
    """where the sound sits (within 80 ms of its listed time, 1 ms steps) and at what gain, by least squares on what is left"""
    N, L = len(rest), len(s); best = None; ss = float((s * s).sum()) + 1e-12
    for d in range(-int(.08 * SR), int(.08 * SR) + 1, SR // 1000):
        i = int(round(t * SR)) + d
        if i < 0 or i + L > N: continue
        c = float((rest[i: i + L] * s).sum()); g = c / ss
        if g > 0 and (best is None or c * g > best[2]): best = (i, g, c * g)
    if not best: return None
    i, g, gain_e = best; seg = float((rest[i: i + L] ** 2).sum()) + 1e-12
    return (i, g, gain_e / seg) if gain_e / seg > .05 else None                            # the sound explains too little of that stretch: not in it


def env_from_song(bed, song, start, dur, vmean):
    """the music's moves against the song itself, as sound_pairs.py livecues reads them"""
    m = sp.load(song, start, dur); n = min(len(bed), len(m)); w = SR // 50; nb = n // w
    eb = np.sqrt((bed[: nb * w] ** 2).mean(1).reshape(nb, w).mean(1)); em = np.sqrt((m[: nb * w] ** 2).mean(1).reshape(nb, w).mean(1))
    ok = em > db(-60); g0 = np.full(nb, np.nan); g0[ok] = 20 * np.log10(eb[ok] + 1e-9) - 20 * np.log10(em[ok])
    if ok.any(): g0 = np.interp(np.arange(nb), np.flatnonzero(ok), g0[ok])
    g0 = np.convolve(np.pad(g0, 2, mode="edge"), np.ones(5) / 5, "valid")
    win = [min(4, dur / 4), min(40, dur)]; base0 = vmean - sp.MUSIC_UNDER - rms_db(m[int(win[0] * SR): int(win[1] * SR)])
    return [round(float(np.clip(x - base0, -80, 12)), 2) for x in g0], win


def env_from_bed(bed, dur, vmean):
    """the song is not known: the bed's own level against where a song sits (MUSIC_UNDER under the voice), 0.4 s smoothing"""
    w = SR // 50; nb = len(bed) // w; e = (bed[: nb * w] ** 2).mean(1).reshape(nb, w).mean(1)
    e = np.convolve(np.pad(e, 10, mode="edge"), np.ones(20) / 20, "valid")[:nb]
    lv = 10 * np.log10(e + 1e-12); win = [min(4, dur / 4), min(40, dur)]
    return [round(float(np.clip(x - (vmean - sp.MUSIC_UNDER), -80, 12)), 2) for x in lv], win


def song_of(P, build):
    """the song and where it starts: review/music.json, else a music file the build names"""
    mj = rd(os.path.join(P, "review", "music.json"), {}) or {}
    sg = mj.get("song") and next((c for c in (mj["song"], os.path.join(PKG, mj["song"]), os.path.join(P, mj["song"])) if os.path.exists(c)), None)
    if sg: return os.path.abspath(sg), float(mj.get("start") or 0), mj.get("name")
    for f in ("music.json", "sound.json", "meta.json", "plan.json"):
        j = rd(os.path.join(build, f), {}) if build else {}
        for o in (j, j.get("music") if isinstance(j, dict) else None):
            if isinstance(o, dict):
                s = o.get("song") or o.get("file") or o.get("path")
                if isinstance(s, str) and s.lower().endswith(AUDIO) and os.path.exists(s):
                    return s, float(o.get("start") or o.get("music_start") or 0), o.get("name")
    return None, 0.0, None


def enc(y, f):
    subprocess.run(["ffmpeg", "-v", "error", "-y", "-f", "f32le", "-ar", str(SR), "-ac", "2", "-i", "-", "-c:a", "aac", "-b:a", "192k",
                    "-movflags", "+faststart", f], input=np.ascontiguousarray(y, np.float32).tobytes(), check=True)


def make(P, render, d, build=None):
    """the stems of one render into folder d (voice / sfx / music .m4a + stems.json)"""
    dur = probe(render); N = int(round(dur * SR))
    fit = lambda x: np.concatenate([x[:N], np.zeros((max(0, N - len(x)), 2), np.float32)]) if len(x) != N else x
    y = fit(sp.load(render)); voice = fit(sp.load(separate(P, render)))
    rest = y - voice                                                         # voice + rest is the preview's sound, exactly
    loud = voice[np.abs(voice).mean(1) > db(-45)]; vmean = float(rms_db(loud)) if len(loud) > SR // 10 else -20.0

    fx = np.zeros_like(y); cues = []; in_music = []                         # listed sounds too faint to take out: they stay in the music stem
    for t, f, name in listed_sounds(P, render, build):
        try: raw = sp.load(f)
        except Exception: print("can't read", f); continue
        if not len(raw): continue
        k = kind_of(name, f); best = None
        for off, s in shapes(raw, k):                                        # cut as the mixer cuts it, else the file's start
            hit = place(rest, s, t)
            if hit and (best is None or hit[2] > best[2][2]): best = (off, s, hit)
        if not best: print(f"{t:7.2f}  {os.path.basename(f)}: not heard there, left in the music"); in_music.append({"t": round(t, 3), "file": f, "kind": k}); continue
        off, s, (i, g, _) = best; part = g * s; fx[i: i + len(s)] += part; rest[i: i + len(s)] -= part
        cues.append({"t0": round(i / SR, 3), "file": f, "kind": k, "off": round(off, 4), "len": round(len(s) / SR, 4), "gain": round(float(g), 6)})
    bed = rest; has_bed = rms_db(bed) > vmean - 26                          # a bed further under the voice than that is what the split left
    if not has_bed: voice = voice + bed; bed = np.zeros_like(bed)           # behind (the template has no music): back into the voice

    w = int(.01 * SR); fr = np.abs(voice[: N // w * w].mean(1)).reshape(-1, w).mean(1); talk = 20 * np.log10(fr + 1e-9) > vmean - 14
    run = np.convolve(talk.astype(float), np.ones(40), "same") > 0
    gap = np.pad(np.repeat(~run, w).astype(np.float32), (0, N - len(run) * w)); gap = np.convolve(gap, np.ones(int(.3 * SR)) / int(.3 * SR), "same")

    music = None
    if has_bed:
        song, start, name = song_of(P, build)
        if song:
            env, win = env_from_song(bed, song, start, dur, vmean); read = "from the song"
        else:
            env, win = env_from_bed(bed, dur, vmean); read = "from the bed (the song is not known)"
        music = {"song": song, "name": name or (os.path.splitext(os.path.basename(song))[0] if song else "the template's music"), "start": start,
                 "env": env, "rate": 50, "under": sp.MUSIC_UNDER, "win": win, "read": read}

    os.makedirs(d, exist_ok=True); files = {}
    for k, x in (("voice", voice), ("sfx", fx if cues else None), ("music", bed if has_bed else None)):
        f = os.path.join(d, f"{k}.m4a")
        if x is None:
            if os.path.exists(f): os.remove(f)
            continue
        enc(x, f); files[k] = f"{k}.m4a"
    meta = {"render": os.path.basename(render), "dur": round(dur, 3), "k": 1.0, "applied": {}, "files": files,
            "pause": [round(float(x), 3) for x in gap[:: SR // 50]], "rate": 50, "cues": cues, "music": music, "vmean": round(vmean, 3),
            "liveRev": 0, "kinds": {n: {"under": v[1], "heard": v[2], "anchor": v[3], "files": [f"{sp.SFX}/{x}" for x in v[0]]} for n, v in sp.KINDS.items()},
            "inMusic": in_music if has_bed else [], "separated": True, "by": "make_stems.py (separated from the preview's own sound)"}
    json.dump(meta, open(os.path.join(d, "stems.json"), "w"))
    print(f"voice, {len(cues)} sound(s), music: {music['name'] + ' (' + music['read'] + ')' if music else 'none'} -> {d}/stems.json")
    return meta


# ---------- the live sound into a finished video (the owner 2026-11-27: "make sure all the change we make, update on export too")
# The Edit tab plays the live sound (live-sound.json) on the stems; on a template with its own mixer nothing put it into the
# video. `apply` does, the way the player plays it (v2/edits.js lmPlan / lmLevels / lmMusicCurve / lmShape / musicGate):
# the levels, a muted row, the music off, a swapped song shaped by the same moves, the music trimmed or slid (musicAt), music
# pieces deleted (musicGap), sounds dropped, moved, made louder or quieter, swapped and added. studio_finish.py --final runs it
# on every final (and its copies) before the voice is levelled.
NEAR = .06


def song_start(p):
    """where a library song starts: library/index.json start_for 60, as live-sound-api.js songStart"""
    for it in (rd(os.path.join(PKG, "library", "index.json"), {}) or {}).get("items", []):
        if p in (it.get("files") or []): return float((it.get("start_for") or {}).get("60") or 0)
    return 0.0


def shape_of(f, kind, kinds, vmean):
    """a sound added live, cut and levelled as the player cuts it (lmShape): (piece, gain, peak anchor)"""
    K = kinds.get(kind) or {"under": 3, "heard": .5, "anchor": "start"}; b = sp.load(f); n = len(b); i0, i1 = 0, min(n, int(K["heard"] * SR))
    if K.get("anchor") == "peak":
        w = SR // 100; a = np.abs(b).mean(1); run = np.convolve(a, np.ones(w), "full")[:n]; pk = max(0, int(np.argmax(run)) - w // 2)
        i0 = max(0, pk - int(K["heard"] * SR)); i1 = min(n, pk + int(.08 * SR))
    s = b[i0:i1].copy(); L = max(1, len(s)); fd = min(L, int(.12 * SR)); s[L - fd:] *= np.linspace(1, 0, fd)[:, None]
    return s, db(vmean - K["under"] - (20 * np.log10(np.max(np.abs(s)) + 1e-9))), K.get("anchor") == "peak"


def changes(meta, L, force=()):
    """what the live sound changes against this render, as lmPlan decides it"""
    ap = meta.get("applied") or {}; mx = L.get("mix") if isinstance(L.get("mix"), dict) else {}; lv = {}
    for k in ("voice", "music", "sfx", "duck"):
        d0 = 6 if k == "duck" else 0; x = mx.get(k)
        lv[k] = ap.get(k, 0) if x is None or x == ap.get(k, d0) else x
    levels = any(lv[k] != ap.get(k, 0) for k in lv)
    S = L.get("sfx") if isinstance(L.get("sfx"), dict) else {}; rv = meta.get("liveRev") or 0; cues = []; cue_change = False
    for c in meta.get("cues") or []:
        ent = None
        for k, v in S.items():
            try: kt = float(k)
            except ValueError: continue
            if abs(kt - c["t0"]) < NEAR and (not v.get("file") or v.get("file") == c["file"]) and (ent is None or abs(kt - c["t0"]) < abs(float(ent[0]) - c["t0"])): ent = (k, v)
        if ent and ent[1].get("off"): cue_change = True; continue
        lg = c.get("lg") or 0; want = ent[1]["gain"] if ent and isinstance(ent[1].get("gain"), (int, float)) else 0
        if abs(want - lg) > .05: cue_change = True
        cc = dict(c, vol=db(want - lg))
        if ent and ent[1].get("t") is not None: cue_change = True; cc["t0"] = float(ent[1]["t"])
        for q in ("fi", "fo"):                                              # its own fades (the owner 2026-12-04), against what this render has
            cc[q] = float(ent[1][q]) if ent and isinstance(ent[1].get(q), (int, float)) else 0.0
            if abs(cc[q] - float(c.get(q) or 0)) > .005: cue_change = True
        cues.append(cc)
    adds = [x for x in (L.get("add") or []) if x.get("vo") or (x.get("r") or 0) > rv]     # a recording (vo) is never in a render's stems
    mu = meta.get("music") or {}; sg = L.get("song") if isinstance(L.get("song"), dict) else None
    song = sg["path"] if sg and sg.get("path") and sg["path"] != mu.get("song") else None
    mute = {k: bool((L.get("mute") or {}).get(k)) or k in force for k in ("voice", "music", "sfx")}; was = meta.get("mute") or {}
    # sounds still inside the music stem (too faint to take out): when that stem isn't played (a new song, the music off or
    # muted) they play on by themselves at their usual level, as the Edit tab plays them, so a song swap never drops them
    if song or L.get("musicOff") or mute["music"]:
        adds = adds + [{"id": f"m{i}", "t": x["t"], "file": x["file"], "kind": x.get("kind"), "gain": 0} for i, x in enumerate(meta.get("inMusic") or [])]
    if adds: cue_change = True
    mute_any = any(mute[k] != bool(was.get(k)) for k in mute)
    ma = L.get("musicAt") if isinstance(L.get("musicAt"), dict) else None; mg = [w for w in (L.get("musicGap") or []) if isinstance(w, list) and len(w) == 2]
    trim = (ma or None) != (meta.get("musicAt") or None) or (mg or None) != (meta.get("musicGap") or None)
    off = bool(L.get("musicOff")) and bool((meta.get("files") or {}).get("music"))
    return {"lv": lv, "cues": cues, "adds": adds, "cue_change": cue_change, "song": song, "mute": mute, "musicOff": bool(L.get("musicOff")),
            "musicAt": ma, "musicGap": mg, "any": levels or cue_change or bool(song) or off or mute_any or trim}


def live_audio(d, meta, L, N, force_mute=()):
    """the sound the Edit tab plays for this live sound, N samples long, at the render's own level"""
    ch = changes(meta, L, force_mute); lv = ch["lv"]; mute = dict(ch["mute"]); vmean = meta.get("vmean", -20); r = meta.get("rate", 50)
    st = lambda k: (lambda y: np.concatenate([y[:N], np.zeros((max(0, N - len(y)), 2), np.float32)]))(sp.load(os.path.join(d, meta["files"][k]))) if (meta.get("files") or {}).get(k) else np.zeros((N, 2), np.float32)
    g = (meta.get("post") or 1) * (meta.get("k") or 1); t = np.arange(N) / SR; out = np.zeros((N, 2), np.float32)
    if not mute["voice"]: out += st("voice") * db(lv["voice"] or 0)
    # your own recorded voice (vo, the owner 2026-12-05): whole, on the voice, at its own level (cleaned to -16 LUFS like the voice) and fades
    for x in ch["adds"] if not mute["voice"] else []:
        if not x.get("vo"): continue
        f = x.get("file")
        if not f or not os.path.exists(f): print("recording missing:", f); continue
        try: s = sp.load(f).copy()
        except Exception: print("can't read", f); continue
        fq = lambda q: float(x[q]) if isinstance(x.get(q), (int, float)) and not isinstance(x.get(q), bool) else 0.0
        o = int(max(0.0, fq("off")) * SR); s = s[o: o + int(fq("dur") * SR)] if fq("dur") > 0 else s[o:]     # trimmed or split: its own part of the file
        if not len(s): continue
        fd = min(len(s), int(max(.12, fq("fo")) * SR)); s[len(s) - fd:] *= np.linspace(1, 0, fd)[:, None]
        fn = min(len(s) // 2, int(fq("fi") * SR))
        if fn: s[:fn] *= np.linspace(0, 1, fn)[:, None]
        i = int(round(max(0.0, float(x["t"])) * SR)); j = min(N, i + len(s))
        if j > i: out[i:j] += s[: j - i] * db(fq("gain")) * db(lv["voice"] or 0)
    ch["adds"] = [x for x in ch["adds"] if not x.get("vo")]
    if not mute["sfx"]:
        if not ch["cue_change"]: out += st("sfx") * db(lv["sfx"] or 0)
        else:
            fx = np.zeros((N, 2), np.float32); kinds = meta.get("kinds") or {}
            pieces = [(c["file"], c["off"], c["len"], c["gain"] * c.get("vol", 1), c["t0"], c.get("fi") or 0, c.get("fo") or 0) for c in ch["cues"]]
            for x in ch["adds"]:
                kn = x.get("kind") if x.get("kind") in kinds else next((c["kind"] for c in meta.get("cues") or [] if abs(c["t0"] - x["t"]) < NEAR), "pop")
                f = x.get("file") or ((kinds.get(kn) or {}).get("files") or [None])[0]
                if not f or not os.path.exists(f): print("added sound missing:", f); continue
                s, gn, peak = shape_of(f, kn, kinds, vmean); t0 = max(0, x["t"] - (len(s) / SR - .08) if peak else x["t"])
                fq = lambda q: float(x[q]) if isinstance(x.get(q), (int, float)) and not isinstance(x.get(q), bool) else 0.0
                pieces.append((s, 0, len(s) / SR, gn * db(float(x.get("gain") or 0)), t0, fq("fi"), fq("fo")))
            for f, off, ln, gn, t0, fi, fo in pieces:
                if isinstance(f, str):
                    try: s = sp.load(f)[int(off * SR): int((off + ln) * SR)].copy()
                    except Exception: print("can't read", f); continue
                    fd = min(len(s), int(max(.12, fo) * SR))                 # the 0.12 s tail, longer with its own fade out
                    if fd: s[-fd:] *= np.linspace(1, 0, fd)[:, None]
                else:
                    s = f.copy()                                             # shape_of has the 0.12 s tail already
                    fd = min(len(s), int(fo * SR)) if fo > .12 else 0
                    if fd: s[-fd:] *= np.linspace(1, 0, fd)[:, None]
                fn = min(len(s) // 2, int(fi * SR))                          # its own fade in
                if fn: s[:fn] *= np.linspace(0, 1, fn)[:, None]
                i = int(round(t0 * SR)); j = min(N, i + len(s))
                if j > i: fx[i:j] += s[: j - i] * gn
            out += fx * db(lv["sfx"] or 0)
    if not mute["music"] and not ch["musicOff"]:
        sh = float((ch["musicAt"] or {}).get("shift") or 0); mu = meta.get("music") or {}; env = np.array(mu.get("env") or [0.0]); p = np.array(meta.get("pause") or [0.0])
        jj = (t * r).astype(int)
        pv = p[np.minimum(jj, len(p) - 1)] if len(p) else 0
        curve = lv["music"] + lv["duck"] * pv
        if ch["song"]:
            s0 = song_start(ch["song"]); win = mu.get("win") or [min(4, N / SR / 4), min(40, N / SR)]
            whole = sp.load(ch["song"]); seg = whole[int((s0 + win[0]) * SR): int((s0 + win[1]) * SR)]
            base = vmean - (mu.get("under") or sp.MUSIC_UNDER) - (rms_db(seg) if len(seg) else -20)
            curve = curve + base + env[np.minimum(jj, len(env) - 1)]
            src = whole[int(s0 * SR):]
        else: src = st("music")
        k = int(round(sh * SR)); bed = np.zeros((N, 2), np.float32)            # heard at t: the music's own t - shift
        if k >= 0: n = max(0, min(N - k, len(src))); bed[k: k + n] = src[:n]
        else: n = max(0, min(N, len(src) + k)); bed[:n] = src[-k: -k + n]
        gate = np.ones(N)
        if ch["musicAt"]: gate = np.clip(np.minimum((t - float(ch["musicAt"]["t0"])) / .25, (float(ch["musicAt"]["t1"]) - t) / .25), 0, 1)
        for w0, w1 in ch["musicGap"]: gate = np.minimum(gate, np.clip(np.maximum((w0 - t) / .06, (t - w1) / .06), 0, 1))
        out += bed * (np.power(10, curve / 20) * gate)[:, None].astype(np.float32)
    out *= g; pk = float(np.max(np.abs(out))) if len(out) else 0
    if pk > db(-1): out *= db(-1) / pk                                          # never clipped
    return out, ch


def stems_for(P, video):
    """the stems this video's sound is made of: the preview's when they match it, else made from the video itself"""
    d = os.path.join(P, "review", "stems"); meta = rd(os.path.join(d, "stems.json"))
    y = sp.load(video); n = len(y)
    if meta and meta.get("files", {}).get("voice"):
        ys = [sp.load(os.path.join(d, f)) for f in meta["files"].values()]; m = min([n] + [len(x) for x in ys])
        s = sum(x[:m] for x in ys) * (meta.get("k") or 1); r = y[:m]; gg = float((r * s).sum() / ((s * s).sum() + 1e-12))
        res = float(rms_db(r - gg * s) - rms_db(r))
        if res < -20 and abs(m - n) < SR // 5: return d, dict(meta, post=gg)
        print(f"the preview's stems are {res:.1f} dB from this video: making its own")
    st = os.stat(video); key = hashlib.sha1(f"{video}|{st.st_size}|{int(st.st_mtime)}".encode()).hexdigest()[:12]
    d2 = os.path.join(P, "work", "stems-final", key); m2 = rd(os.path.join(d2, "stems.json"))
    if not m2:
        pv = rd(os.path.join(P, "preview.json"), {}) or {}; m2 = make(P, video, d2, pv.get("build") if pv.get("build") and os.path.isdir(pv.get("build")) else None)
        if meta:                                                            # the same edit: the preview's song and the sounds it already found
            if meta.get("music") and m2.get("music") and meta["music"].get("song") and not m2["music"].get("song"): m2["music"].update({k: meta["music"][k] for k in ("song", "name", "start")})
            json.dump(m2, open(os.path.join(d2, "stems.json"), "w"))
    return d2, m2


def apply_cmd():
    """make_stems.py apply <project> --video <final> [--copy <file> ...]: the live sound into the final and every copy"""
    a = sys.argv[2:]; P = project(a[0]); opt = lambda k: a[a.index(k) + 1] if k in a and a.index(k) + 1 < len(a) else None
    V = opt("--video"); copies = [a[i + 1] for i, x in enumerate(a) if x == "--copy" and i + 1 < len(a)]
    L = rd(os.path.join(P, "live-sound.json"), {}) or {}; meta0 = rd(os.path.join(P, "review", "stems", "stems.json"))
    if not V or not os.path.exists(V): sys.exit("apply needs --video <final>")
    pv = rd(os.path.join(P, "preview.json"), {}) or {}; pvf = os.path.join(P, pv["video"]) if pv.get("video") else None
    stale = meta0 and meta0.get("separated") and pvf and meta0.get("render") != os.path.basename(pvf)
    if (not meta0 or not (meta0.get("files") or {}).get("voice") or stale) and pvf and os.path.exists(pvf) and has_audio(pvf):
        print("live sound: no tracks for this preview yet: making them first")                # the Edit tab plays on them; the Export needs them too
        make(P, pvf, os.path.join(P, "review", "stems"), pv.get("build") if pv.get("build") and os.path.isdir(pv.get("build")) else None)
        subprocess.run([sys.executable, os.path.join(SCRIPTS, "sound_pairs.py"), "stemcheck", P], check=False, env={**os.environ, "STUDIO_HOME": STUDIO})
        meta0 = rd(os.path.join(P, "review", "stems", "stems.json"))
    if not meta0 or not meta0.get("separated"):
        print("live sound: this template's own mix (sound_pairs.py) already reads live-sound.json"); return
    seen = lambda: json.dump({"rev": L.get("rev", 0), "videos": [os.path.abspath(x) for x in [V] + copies], "by": "make_stems.py apply"},
                             open(os.path.join(P, "review", "live_sound_applied.json"), "w"))
    if not changes(meta0, L)["any"]: print("live sound: nothing changed in the Edit tab"); seen(); return
    d, meta = stems_for(P, V)                                               # the final's stems; its copies are the same edit (a row left out)
    for f in [V] + copies:
        nm = os.path.basename(f).lower(); force = ("music",) if "no music" in nm else ("sfx",) if "no sfx" in nm else ()
        if not has_audio(f): print("no sound in", f); continue
        N = int(round(probe(f) * SR))
        y, ch = live_audio(d, meta, L, N, force)
        tmp = f + ".live.mp4"
        subprocess.run(["ffmpeg", "-v", "error", "-y", "-f", "f32le", "-ar", str(SR), "-ac", "2", "-i", "-", "-i", f, "-map", "1:v", "-map", "0:a",
                        "-c:v", "copy", "-c:a", "aac", "-b:a", "256k", "-movflags", "+faststart", tmp],
                       input=np.ascontiguousarray(y, np.float32).tobytes(), check=True)
        os.replace(tmp, f)
        what = [w for w, on in (("levels", ch["lv"] != {"voice": 0, "music": 0, "sfx": 0, "duck": 0}), ("song " + os.path.basename(ch["song"] or ""), ch["song"]),
                                ("sounds", ch["cue_change"]), ("music trimmed", ch["musicAt"]), ("music pieces deleted", ch["musicGap"]),
                                ("music off", ch["musicOff"]), ("muted " + ",".join(k for k, v in ch["mute"].items() if v), any(ch["mute"].values()))) if on]
        print(f"live sound into {os.path.basename(f)}: {', '.join(what) or 'changes'}")
    seen()

def main():
    if len(sys.argv) < 2: sys.exit(__doc__)
    if sys.argv[1] == "apply": return apply_cmd()
    P = project(sys.argv[1]); force = "--force" in sys.argv
    pv = rd(os.path.join(P, "preview.json"), {}) or {}
    if not pv.get("video"): sys.exit("no preview yet")
    render = os.path.join(P, pv["video"])
    if not os.path.exists(render): sys.exit(f"the preview file is missing: {pv['video']}")
    d = os.path.join(P, "review", "stems"); cur = rd(os.path.join(d, "stems.json"))
    if cur and cur.get("files", {}).get("voice") and not force and (not cur.get("separated") or cur.get("render") == os.path.basename(render)):
        sys.exit("stems are already there (--force to make them again)")
    if not has_audio(render): sys.exit("the preview has no sound")
    make(P, render, d, pv.get("build") if pv.get("build") and os.path.isdir(pv.get("build")) else None)
    subprocess.run([sys.executable, os.path.join(SCRIPTS, "sound_pairs.py"), "stemcheck", P], check=False, env={**os.environ, "STUDIO_HOME": STUDIO})


if __name__ == "__main__":
    main()
