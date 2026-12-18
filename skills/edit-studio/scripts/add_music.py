#!/usr/bin/env python3
"""add_music.py <project> --video <render> [--out <file>] [--song <file>] [--start S] [--under 25] [--keep-dry] [--json]
The shared music step for styles with none of their own (UI Screens, Clone, Ranking, Top 5, Comparison, Quick-Fire List, If/Then Grid, Overhead, Below-Head, Easy Storyteller, Cut-out
Backdrop, Four-Square Green Screen, Image Cluster, Talk & Point, Feed Native, Audio Note). The picture is copied; only the sound changes.
  Which song: --song, else choices.json sound.track, else one from this video's music folder (kit_sound.py: a brand kit's own, never the main folder for a client's kit; otherwise config music_dir, else creator setup's), the
  same one every run for this video. Where it starts: --start, else sound.trackStart (they dragged it), else pick_start.py (on a beat, after any
  quiet intro), and a song too short for the video repeats. Music off in the choices (sound.music false, or the style's soundDefaults): the file is left as it is.
  Level: the music sits --under dB (default 25) below the voice's mean level while they talk, 0.4 s fade in, 1.5 s fade out, and rises
  when they stop for 0.4 s or more (the duck, default 6 dB).
  sound.mix (the creator's mix, all dB, 0 or missing = as designed): voice = added to the voice, music = added to the music, duck = how far the music
  dips under speech (0 = a flat bed). --duck N = this style's own design when they haven't set it (Stack Words: 0). Run level_voice.py after it (studio_finish.py does).
Writes review/music.json {song, name, start, under, duck, gain} and prints MUSIC <name>: studio_finish.py names it in preview.json. --keep-dry also keeps
"<render> (no music).mp4": every MP4 export with music comes with one (SKILL.md §4), and studio_finish.py --final levels it with the final. Run it BEFORE studio_finish.py, on the preview and on the final with the same --start."""
import hashlib, json, os, subprocess, sys
HERE = os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0, HERE)
import studio_check; studio_check.need("numpy")
import numpy as np
a = sys.argv[1:]
if not a or a[0] in ("-h", "--help"): print(__doc__); sys.exit(0 if a else 2)
opt = lambda k, d=None: a[a.index(k) + 1] if k in a and a.index(k) + 1 < len(a) else d
HOME = os.path.expanduser(os.environ.get("STUDIO_HOME", "~/edit-studio"))
P = os.path.abspath(a[0]) if os.path.isfile(os.path.join(a[0], "project.json")) else os.path.join(HOME, "projects", a[0])
if not os.path.isfile(f"{P}/project.json"): sys.exit("not a Studio project folder or id: " + a[0])
def rd(f, d=None):
    try: return json.load(open(os.path.expanduser(f), encoding="utf-8"))
    except (OSError, ValueError): return d
VID = opt("--video") or sys.exit("--video <render> is needed")
if not os.path.isabs(VID) and not os.path.exists(VID): VID = f"{P}/{VID}"
OUT = opt("--out") or VID
if not os.path.isfile(VID): sys.exit("no video at " + VID)
C = rd(f"{P}/choices.json", {}) or {}; sd = C.get("sound") if isinstance(C.get("sound"), dict) else {}; mixv = sd.get("mix") if isinstance(sd.get("mix"), dict) else {}
for e_ in (rd(f"{P}/edits.json", {}) or {}).get("items", []) if isinstance(rd(f"{P}/edits.json", {}), dict) else []:      # a `mix` edit on the Preview means the same as sound.mix
    if e_.get("kind") == "mix" and e_.get("status") in ("sent", "done"): mixv = {**mixv, **(e_.get("to") or {})}
num = lambda v, d=0.0: float(v) if isinstance(v, (int, float)) and not isinstance(v, bool) else d
CAT = rd(os.path.join(HERE, "..", "catalog", "catalog.json"), {}); sug = rd(f"{P}/suggest.json", {}) or {}
sid = C.get("style") or ((sug.get("recommended") or [{}])[0].get("style"))
ST = next((s for s in CAT["styles"] if s["id"] == sid), {}); dflt = ST.get("soundDefaults") or {}
cfg = rd(f"{HOME}/config.json", {}) or {}; prof = rd("~/.claude/creator-profile/profile.json", {}) or {}
import kit_sound
FD = kit_sound.folders(C, cfg, prof); mdir = os.path.expanduser(FD["music"])      # a brand kit's own folder, over Settings and setup
EXT = (".mp3", ".wav", ".m4a", ".aac", ".flac", ".ogg", ".aif", ".aiff")
def same(src, dst):
    if os.path.abspath(src) != os.path.abspath(dst):
        import shutil; shutil.copy2(src, dst)
SONG = opt("--song")
if not SONG:
    t = sd.get("track", "auto"); picked = bool(t and t != "auto")
    if not sd.get("music", True if picked else dflt.get("music", bool(mdir and os.path.isdir(mdir)))): print("MUSIC off: nothing added"); same(VID, OUT); sys.exit(0)
    if picked: SONG = t if os.path.isabs(os.path.expanduser(t)) else next((x for x in (os.path.join(d, t) for d in (mdir, os.path.expanduser(cfg.get("music_dir") or prof.get("music_dir") or "")) if d) if os.path.isfile(x)), t)      # their pick plays, whatever the kit's folder
def starts(song, dur):
    r = subprocess.run([sys.executable, f"{HERE}/pick_start.py", song, "--length", f"{dur:.2f}"], capture_output=True, text=True)
    return float(r.stdout.strip()) if r.returncode == 0 and r.stdout.strip() else None
dur = float(subprocess.run(["ffprobe", "-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", VID], capture_output=True, text=True).stdout.strip() or 0)
if not dur: sys.exit("can't read " + VID)
start = opt("--start"); start = float(start) if start is not None else (float(sd["trackStart"]) if sd.get("trackStart") is not None and not opt("--song") else None)
if not SONG:
    pool = sorted(f for f in os.listdir(mdir) if f.lower().endswith(EXT) and not f.startswith(".")) if mdir and os.path.isdir(mdir) else []
    if not pool: print(f"MUSIC none: no songs in {mdir or (('the brand kit ' + str(FD['kit']) + ': it has no music folder, and their main folder is not used for it') if FD['kit'] else 'the music folder (config music_dir / creator setup)')}; say so in preview.json"); same(VID, OUT); sys.exit(0)
    h = int(hashlib.sha1(os.path.basename(P).encode()).hexdigest(), 16) % len(pool)
    for f in pool[h:] + pool[:h]:                                          # one song per video, the next one if it can't be read
        if (s := starts(os.path.join(mdir, f), dur)) is not None: SONG, start = os.path.join(mdir, f), (s if start is None else start); break      # an asked-for start stands
    if not SONG: sys.exit("none of the songs in " + mdir + " can be read")
SONG = os.path.expanduser(SONG)
if not os.path.isfile(SONG): sys.exit("no song at " + SONG)
if start is None: start = starts(SONG, dur)
if start is None: sys.exit(f"can't read {SONG}: pick another song")
SR = 48000
def pcm(f, ss=None, t=None):
    r = subprocess.run(["ffmpeg", "-nostdin", "-v", "error", *(["-ss", f"{ss:.3f}"] if ss else []), *(["-t", f"{t:.3f}"] if t else []), "-i", f, "-map", "0:a:0", "-ac", "2", "-ar", str(SR), "-f", "f32le", "-"], capture_output=True)
    return np.frombuffer(r.stdout, np.float32).reshape(-1, 2).astype(np.float64)
V = pcm(VID)
if not len(V): sys.exit("this render has no sound to put music under: " + VID)
N = len(V); M = pcm(SONG, start, dur + 0.1)
if not len(M): sys.exit(f"can't read {SONG} from {start} s")
if len(M) < N:                                                              # a short song: round again from its start, with a 40 ms join
    W = pcm(SONG); m = int(0.04 * SR); r = np.linspace(0, 1, m)[:, None]
    while len(M) < N: M = np.concatenate([M[:-m], M[-m:] * r[::-1] + W[:m] * r, W[m:]])
M = M[:N]
hop = int(0.02 * SR)                                                         # 20 ms frames of the voice's level
fr = np.sqrt(np.add.reduceat((V ** 2).mean(axis=1), np.arange(0, N, hop)) / hop) + 1e-9
db = 20 * np.log10(fr); gate = max(db.max() - 45, np.percentile(db, 95) - 30)     # talking = within 30 dB of its loud moments
talk = db > gate
vmean = 10 * np.log10(np.mean(fr[talk] ** 2)) if talk.any() else -30.0
mmean = 10 * np.log10(np.mean(M ** 2) + 1e-12)
under = float(opt("--under", 25)); duck = abs(num(mixv.get("duck"), float(opt("--duck", 6)))); vd = num(mixv.get("voice")) if "--voice-done" in a else 0.0; bed = vmean - vd - under + num(mixv.get("music")); gain = bed - mmean
# talking, held across gaps under 0.4 s, 60 ms down and 300 ms back up: the music rises only when they really stop
hold = int(0.4 / 0.02); k = np.convolve(talk.astype(float), np.ones(hold), "same") > 0
env = np.zeros(len(k)); down, up = 1 - np.exp(-0.02 / 0.06), 1 - np.exp(-0.02 / 0.3); x = float(k[0])
for i, v in enumerate(k): x += (float(v) - x) * (down if v else up); env[i] = x
curve = np.interp(np.arange(N), np.arange(len(env)) * hop + hop / 2, 10 ** ((gain + duck * (1 - env)) / 20))
fi, fo = int(0.4 * SR), int(1.5 * SR); curve[:fi] *= np.linspace(0, 1, fi); curve[-fo:] *= np.linspace(1, 0, fo)
mixd = V * 10 ** ((num(mixv.get("voice")) - vd) / 20) + M * curve[:, None]     # --voice-done: the template's own mix already moved the voice
peak = float(np.abs(mixd).max())
if peak > 0.97: mixd *= 0.97 / peak                                          # never over full scale: level_voice.py sets the real level after
tmp = f"{OUT}.mix.{os.getpid()}{os.path.splitext(OUT)[1] or '.mp4'}"
p = subprocess.Popen(["ffmpeg", "-nostdin", "-v", "error", "-y", "-i", VID, "-f", "f32le", "-ar", str(SR), "-ac", "2", "-i", "-", "-map", "0:v:0", "-map", "1:a:0", "-c:v", "copy", "-c:a", "aac", "-b:a", "256k", "-map_metadata", "0", "-movflags", "+faststart", tmp], stdin=subprocess.PIPE, stderr=subprocess.PIPE)
_, err = p.communicate(mixd.astype(np.float32).tobytes())
if p.returncode: sys.exit("ffmpeg stopped: " + err.decode(errors="replace")[-200:])
if "--keep-dry" in a: dry = os.path.splitext(OUT)[0] + " (no music).mp4"; same(VID, dry); print("no-music copy:", dry)
os.replace(tmp, OUT)
info = {"song": SONG, "name": os.path.splitext(os.path.basename(SONG))[0], "start": round(start, 2), "under": under - num(mixv.get("music")), "duck": duck, "gain": round(gain, 1), "voice": round(vmean, 1), "music": round(bed, 1)}
os.makedirs(f"{P}/review", exist_ok=True); json.dump(info, open(f"{P}/review/music.json", "w"), indent=1, ensure_ascii=False)
json.dump({"mix": {**(rd(f"{P}/review/mix_applied.json", {}) or {}).get("mix", {}), **{k: num(mixv.get(k)) for k in ("music", "duck")}}}, open(f"{P}/review/mix_applied.json", "w"))      # the receipt: studio_qa.py warns when a mix the creator chose never reached a mix step
print(json.dumps(info) if "--json" in a else f"MUSIC {info['name']}: from {info['start']} s, {info['under']:.0f} dB under the voice, up {duck:.0f} dB when they stop -> {OUT}")
