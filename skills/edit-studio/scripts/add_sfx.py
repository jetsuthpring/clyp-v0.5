#!/usr/bin/env python3
"""add_sfx.py <project> --video <render> --events <events.json> [--out <file>] [--level -4] [--json]
The shared sound-effects step for styles with none of their own (Clone, Audio Note, Vlog, Panel, B-roll, Split, Quick-Fire List). The picture is copied; only the sound changes.
  When: sound.sfx in the choices (off, key, captions or all). Missing = the same default the brief's SOUND line prints: the style's soundDefaults, else key when they have a sound-effects folder or sfx_map.json, else off.
  key = the catalog's "Key moments": a soft pop on the hook, on each layout switch and as each graphic lands (see KEY below); captions = a soft tick on each caption; all = both. At least 0.15 s apart.
  KEY reads the events: the hook (a `hook`, or the first `headline`); a layout switch (a record with `layout` that differs from the one before, so a Close-up block counts as a switch, never as a graphic); a graphic landing (`graphic` with no `layout`, `image`, `animation`, `section`, `headline`, `bar`, `voice note`, `card`, `type card`, `logo`, `text`). B-roll cuts, `cut` and `zoom` records stay silent.
  What: the creator's sfx_map.json (project folder, then their creator profile), then the files in this video's sound-effects folder (kit_sound.py: a brand kit's own, over Settings and setup; a kit with no folder has none), else nothing, and it says so.
  Level: each sound's peak sits --level dB (default -4) from the voice's mean level, plus sound.mix.sfx (the creator's mix, dB). Run add_music.py before it, level_voice.py after it (studio_finish.py does).
  Direct edits: review/sfx.json {"mute": [t, ...], "add": [{"t": 12.3, "file": "/path/sound.wav"}]} on the cut clock. sfx-mute adds its time to mute, sfx-add adds to add; both stay on every later run.
It appends one {"type": "sfx", "t0", "t1", "text"} record per sound to the --events file, so the timeline shows them and each can be muted. Run again on a fresh render, with the same events file:
records from an earlier run are replaced. Same run on the preview and the final."""
import json, os, subprocess, sys
HERE = os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0, HERE)
import studio_check; studio_check.need("numpy")
import numpy as np
a = sys.argv[1:]
if not a or a[0] in ("-h", "--help") or "--video" not in a: print(__doc__); sys.exit(0 if a and a[0] in ("-h", "--help") else 2)
opt = lambda k, d=None: a[a.index(k) + 1] if k in a and a.index(k) + 1 < len(a) else d
HOME = os.path.expanduser(os.environ.get("STUDIO_HOME", "~/edit-studio"))
P = os.path.abspath(a[0]) if os.path.isfile(os.path.join(a[0], "project.json")) else os.path.join(HOME, "projects", a[0])
if not os.path.isfile(f"{P}/project.json"): sys.exit("not a Studio project folder or id: " + a[0])
def rd(f, d=None):
    try: return json.load(open(os.path.expanduser(f), encoding="utf-8"))
    except (OSError, ValueError): return d
inp = lambda f: f if os.path.isabs(f) or os.path.exists(f) else f"{P}/{f}"
VID = inp(opt("--video")); OUT = inp(opt("--out")) if opt("--out") else VID; EVF = inp(opt("--events") or "review/events.json")
if not os.path.isfile(VID): sys.exit("no video at " + VID)
C = rd(f"{P}/choices.json", {}) or {}; sd = C.get("sound") if isinstance(C.get("sound"), dict) else {}; mixv = sd.get("mix") if isinstance(sd.get("mix"), dict) else {}
for e_ in (rd(f"{P}/edits.json", {}) or {}).get("items", []) if isinstance(rd(f"{P}/edits.json", {}), dict) else []:      # a `mix` edit on the Preview means the same as sound.mix
    if e_.get("kind") == "mix" and e_.get("status") in ("sent", "done"): mixv = {**mixv, **(e_.get("to") or {})}
CAT = rd(os.path.join(HERE, "..", "catalog", "catalog.json"), {}) or {}; sug = rd(f"{P}/suggest.json", {}) or {}; sid = C.get("style") or ((sug.get("recommended") or [{}])[0].get("style"))
sid = (rd(os.path.join(os.path.expanduser(os.environ.get("CLAUDE_SKILLS_DIR", "~/.claude/skills")), str(sid), "studio-style.json"), {}) or {}).get("base") or sid      # a saved style starts from its base template's sound
ST = next((s for s in CAT.get("styles", []) if s.get("id") == sid), {})
PD = os.path.expanduser(os.environ.get("CREATOR_PROFILE_DIR", "~/.claude/creator-profile")); cfg = rd(f"{HOME}/config.json", {}) or {}; prof = rd(f"{PD}/profile.json", {}) or {}
import kit_sound
FD = kit_sound.folders(C, cfg, prof); sdir = os.path.expanduser(FD["sfx"]); MAPS = [f"{P}/sfx_map.json"] + ([] if FD["kit"] and not os.environ.get("CREATOR_PROFILE_DIR") else [f"{PD}/assets/sfx_map.json"])      # a kit's run never reads the main brand's map
sok = (bool(sdir) and os.path.isdir(sdir)) or any(os.path.exists(f) for f in MAPS[1:])      # the same test as the brief's SOUND line
mode = sd.get("sfx", (ST.get("soundDefaults") or {}).get("sfx", "key" if sok else "off"))
plan = rd(f"{P}/review/sfx.json", {}) or {}; mute = [float(x) for x in plan.get("mute", [])]; added = [x for x in plan.get("add", []) if isinstance(x, dict) and "t" in x]
ej = rd(EVF, []); rec = ej.get("events", []) if isinstance(ej, dict) else (ej or [])
rec = [e for e in rec if not (isinstance(e, dict) and e.get("type") == "sfx" and str(e.get("id", "")).startswith("sx"))]
def smap():
    for f in MAPS:
        M = rd(f)
        if not M: continue
        root = os.path.expanduser(M.get("dir", "")); out = {}
        for n, v in (M.get("sounds") or {}).items():
            p = os.path.expanduser(v["file"]); p = p if os.path.isabs(p) else os.path.join(root, p)
            if os.path.isfile(p): out[n] = p
        if out: return out
    return {os.path.splitext(n)[0].lower(): os.path.join(sdir, n) for n in sorted(os.listdir(sdir)) if n.lower().endswith((".wav", ".mp3", ".m4a", ".aif", ".aiff", ".flac", ".ogg"))} if sdir and os.path.isdir(sdir) else {}      # no map: the folder's own files, as the Edit tab's list
S = smap(); byname = lambda w: S.get(w) or next((v for k, v in S.items() if w in k), None)
pop = byname("pop") or (next(iter(S.values())) if S else None); tick = byname("tick") or pop
LAND = ("graphic", "image", "animation", "section", "headline", "bar", "voice note", "card", "type card", "logo", "text")
def key_moments():                                                               # catalog sfxModes key: the hook, layout switches and graphics landing
    out, seen, hook, last = [], set(), False, None
    for e in sorted((e for e in rec if isinstance(e, dict) and float(e.get("t0", -1)) >= 0), key=lambda e: float(e["t0"])):
        ty, t, lay = str(e.get("type")), float(e["t0"]), e.get("layout")
        switch = bool(lay) and last is not None and lay != last
        if lay: last = lay
        if ty == "hook" or (ty == "headline" and not hook): hook = True; out.append((t, "hook")); continue
        if switch: out.append((t, "layout")); continue
        if ty in LAND and (not lay or ty == "animation"): out.append((t, ty))    # a layout block (Close-up, Full screen, a panel) is not a graphic; a new animation in the same layout is
    return out
want = []
if mode in ("key", "all"): want += [(t, tick if why == "bar" else pop, why) for t, why in key_moments()]      # Quick-Fire List: a soft tick per row, never a pop
if mode in ("captions", "all"): want += [(float(e["t0"]), tick, "caption") for e in rec if str(e.get("type")) == "caption" and float(e.get("t0", -1)) >= 0]
if mode != "off" and not S and want: print("SFX none: no sfx_map.json with sounds that exist; say so in preview.json")
want = [w for w in want if w[1]]; want.sort(key=lambda w: w[0]); kept = []
for w in want:
    if kept and w[0] - kept[-1][0] < 0.15: continue
    kept.append(w)
want = [w for w in kept if not any(abs(w[0] - m) < 0.08 for m in mute)] + [(float(x["t"]), os.path.expanduser(x.get("file") or pop or ""), "added") for x in added]
want = [w for w in want if w[1] and os.path.isfile(w[1])]; want.sort(key=lambda w: w[0])
def same(src, dst):
    if os.path.abspath(src) != os.path.abspath(dst):
        import shutil; shutil.copy2(src, dst)
if not want:
    print(f"SFX {mode}: nothing to add"); same(VID, OUT)
    json.dump(rec if isinstance(ej, list) else {**ej, "events": rec}, open(EVF, "w"), indent=1, ensure_ascii=False); sys.exit(0)
SR = 48000
def pcm(f):
    r = subprocess.run(["ffmpeg", "-nostdin", "-v", "error", "-i", f, "-map", "0:a:0", "-ac", "2", "-ar", str(SR), "-f", "f32le", "-"], capture_output=True)
    return np.frombuffer(r.stdout, np.float32).reshape(-1, 2).astype(np.float64)
V = pcm(VID)
if not len(V): sys.exit("this render has no sound: " + VID)
hop = int(0.02 * SR); fr = np.sqrt(np.add.reduceat((V ** 2).mean(axis=1), np.arange(0, len(V), hop)) / hop) + 1e-9; db = 20 * np.log10(fr)
talk = db > max(db.max() - 45, np.percentile(db, 95) - 30); vmean = 10 * np.log10(np.mean(fr[talk] ** 2)) if talk.any() else -30.0
level = vmean + float(opt("--level", -4)) + (float(mixv["sfx"]) if isinstance(mixv.get("sfx"), (int, float)) else 0.0) - (float(mixv["voice"]) if isinstance(mixv.get("voice"), (int, float)) else 0.0)   # the voice setting moves the voice only: the effects stay where they were
L = np.zeros_like(V); cache = {}; outev = []
for t, f, why in want:
    if f not in cache:
        x = pcm(f)[: int(1.2 * SR)]
        if not len(x): continue
        fo = min(int(0.05 * SR), len(x)); x = x.copy(); x[-fo:] *= np.linspace(1, 0, fo)[:, None]; cache[f] = x / (np.abs(x).max() + 1e-9)
    x = cache[f] * 10 ** (level / 20); i = int(t * SR); n = min(len(x), len(L) - i)
    if n > 0: L[i:i + n] += x[:n]
    outev.append({"id": f"sx{len(outev)}", "type": "sfx", "t0": round(t, 3), "t1": round(t + min(len(x) / SR, 0.6), 3), "text": f"{os.path.splitext(os.path.basename(f))[0]} ({why})"})
mixd = V + L; peak = float(np.abs(mixd).max())
if peak > 0.97: mixd *= 0.97 / peak                                                    # never over full scale: level_voice.py sets the real level after
tmp = f"{OUT}.sfx.{os.getpid()}{os.path.splitext(OUT)[1] or '.mp4'}"
p = subprocess.Popen(["ffmpeg", "-nostdin", "-v", "error", "-y", "-i", VID, "-f", "f32le", "-ar", str(SR), "-ac", "2", "-i", "-", "-map", "0:v:0", "-map", "1:a:0", "-c:v", "copy", "-c:a", "aac", "-b:a", "256k", "-map_metadata", "0", "-movflags", "+faststart", tmp], stdin=subprocess.PIPE, stderr=subprocess.PIPE)
_, err = p.communicate(mixd.astype(np.float32).tobytes())
if p.returncode: sys.exit("ffmpeg stopped: " + err.decode(errors="replace")[-200:])
os.replace(tmp, OUT)
os.makedirs(f"{P}/review", exist_ok=True); json.dump({"mix": {**(rd(f"{P}/review/mix_applied.json", {}) or {}).get("mix", {}), "sfx": mixv.get("sfx", 0)}}, open(f"{P}/review/mix_applied.json", "w"))      # the receipt: studio_qa.py warns when a mix the creator chose never reached a mix step
rec = rec + outev; json.dump(rec if isinstance(ej, list) else {**ej, "events": rec}, open(EVF, "w"), indent=1, ensure_ascii=False)
info = {"sounds": len(outev), "level": round(level, 1), "voice": round(vmean, 1), "mode": mode}
print(json.dumps(info) if "--json" in a else f"SFX {mode}: {len(outev)} sounds, peaks at {level:.1f} dB (voice mean {vmean:.1f}) -> {OUT}")
