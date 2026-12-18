#!/usr/bin/env python3
"""Sound for a reel built with kit.py.   python3 mix.py "<OUT dir>" "<Title>" "<suffix stem, e.g. Final Style v1>" [music file] [music start s]
Reads sfx.json (written by kit.flush(): glide-in times + accents). Key moments only, quiet (TRIM -8.5 dB; whooshes peak ~-29.5 dBFS).
Writes, for the master and the phone copy: "... - no music" (sound effects only) and, if a music file is given, "... - with music"
(bed at MUSIC_MEAN, 0.4 s fade in, 1.5 s fade out, started at the given second so the beat is in from frame 1)."""
import subprocess, os, sys, json, re
# Sounds are played by ROLE from sfx_map.json (made at setup with scripts/sfx_probe.py from the creator's own sound-effects folder).
# Looked for in: the project folder, then ~/.claude/creator-profile/assets/. No map = the reel is delivered without sound effects.
FALLBACK = {"swish": "woosh", "swoosh": "woosh", "slide": "woosh", "swirl": "woosh", "bigwhoosh": "woosh", "whip": "woosh", "pops": "pop", "shine": "pop",
            "shine2": "shine", "accept": "pop", "access": "pop", "dtext": "pop", "data": "pop"}
def load_sfx():
    for p in ("sfx_map.json", os.path.expanduser(os.environ.get("CREATOR_PROFILE_DIR", "~/.claude/creator-profile")) + "/assets/sfx_map.json"):
        if os.path.exists(p):
            M = json.load(open(p)); root = os.path.expanduser(M.get("dir", "")); S = {}
            for name, v in M.get("sounds", {}).items():
                f = v["file"] if os.path.isabs(v["file"]) else os.path.join(root, v["file"])
                if os.path.exists(f): S[name] = (f, float(v.get("peak", 0.0)), float(v.get("max", 0.6)))
                else: print("sfx_map: missing file for", name, "->", f)
            return S
    print("NOTE no sfx_map.json: no sound effects will be added (run scripts/sfx_probe.py on a sound-effects folder to make one).")
    return {}
S = load_sfx()   # role: (path, measured peak dB, max seconds)
def role(n):
    if os.path.isabs(n) and os.path.exists(n):                              # a sound file of the creator's own (K.ac(t, "/path/sound.wav"))
        r = subprocess.run(["ffmpeg", "-hide_banner", "-i", n, "-af", "volumedetect", "-f", "null", "-"], capture_output=True, text=True).stderr
        m = re.search(r"max_volume: (-?[\d.]+)", r); S[n] = (n, float(m.group(1)) if m else 0.0, 0.8); return n
    seen = set()
    while n not in S and n in FALLBACK and n not in seen: seen.add(n); n = FALLBACK[n]
    return n if n in S else None
TRIM = -8.5; MUSIC_MEAN = float(os.environ.get("MUSIC_MEAN", -39.0))
OUT, TITLE, STEM = sys.argv[1:4]; MUSIC = sys.argv[4] if len(sys.argv) > 4 else None; MSTART = float(sys.argv[5]) if len(sys.argv) > 5 else 0.0
J = json.load(open("sfx.json")); DUR = J["dur"]
EV = [(t, ["woosh", "swish", "swoosh"][i % 3], -21) for i, t in enumerate(J["glides"]) if t > 0.05] + [tuple(x) for x in J["accents"]]
EV = [e for e in EV if not any(abs(e[0] - m) < 0.06 for m in J.get("mute", []))]      # K.mute(t)
# Clyp: STUDIO_PROJECT=<project folder> brings in the creator's mix (sound.mix and any `mix` edit; voice, music, sfx and duck in dB), "leave my voice as recorded" and sound effects off.
MIXV, RAW = {}, bool(os.environ.get("VOICE_RAW")); SP = os.environ.get("STUDIO_PROJECT")
if SP:
    rj = lambda f: json.load(open(f)) if os.path.exists(f) else {}
    sd = rj(f"{SP}/choices.json").get("sound") or {}; MIXV = dict(sd.get("mix") or {}); RAW = RAW or sd.get("voiceRaw") is True
    if sd.get("sfx") == "off": EV = []
    for e in rj(f"{SP}/edits.json").get("items", []):
        if e.get("kind") == "mix" and e.get("status") in ("sent", "done"): MIXV.update(e.get("to") or {})
    MIXV = {k: float(v) for k, v in MIXV.items() if isinstance(v, (int, float)) and not isinstance(v, bool)}
    os.makedirs(f"{SP}/review", exist_ok=True); json.dump({"mix": MIXV}, open(f"{SP}/review/mix_applied.json", "w"))      # the receipt: studio_qa.py warns when a mix the creator chose never reached a mix step
def mix(src, events, out):
    cmd = ["ffmpeg", "-v", "error", "-y", "-i", src]; fc = []; labs = ["[0:a]"]
    events = [(t, role(n), lv) for t, n, lv in sorted(events) if role(n)]
    if not events: subprocess.run(["ffmpeg", "-v", "error", "-y", "-i", src, "-c", "copy", "-movflags", "+faststart", out], check=True); print("0 sounds ->", out); return
    for k, (t, n, lv) in enumerate(events):
        path, peak, mx = S[n]; cmd += ["-i", path]; ms = int(round(t * 1000))
        fc.append(f"[{k + 1}:a]atrim=0:{mx},afade=t=out:st={max(0, mx - 0.12):.2f}:d=0.12,aresample=48000,aformat=channel_layouts=stereo,volume={lv - peak + TRIM + MIXV.get('sfx', 0):.1f}dB,adelay={ms}|{ms}[s{k}]"); labs.append(f"[s{k}]")
    fc.append("".join(labs) + f"amix=inputs={len(labs)}:normalize=0:duration=first[a]")
    cmd += ["-filter_complex", ";".join(fc), "-map", "0:v", "-map", "[a]", "-c:v", "copy", "-c:a", "aac", "-b:a", "256k", "-movflags", "+faststart", out]
    subprocess.run(cmd, check=True); print(len(events), "sounds ->", out)
def bed(src, out):
    r = subprocess.run(["ffmpeg", "-v", "info", "-ss", str(MSTART), "-t", str(DUR), "-i", MUSIC, "-af", "volumedetect", "-f", "null", "-"], capture_output=True, text=True).stderr
    g = MUSIC_MEAN - float(re.search(r"mean_volume: (-?[\d.]+)", r).group(1)) + MIXV.get("music", 0); gain = f"volume={g:.1f}dB"
    if MIXV.get("duck", 0) > 0:                                             # the music rises this many dB wherever they stop for 0.4 s or more (it is flat otherwise)
        mv = float(re.search(r"mean_volume: (-?[\d.]+)", subprocess.run(["ffmpeg", "-hide_banner", "-i", src, "-vn", "-af", "volumedetect", "-f", "null", "-"], capture_output=True, text=True).stderr).group(1))
        s = subprocess.run(["ffmpeg", "-hide_banner", "-i", src, "-af", f"silencedetect=n={mv - 14:.1f}dB:d=0.4", "-f", "null", "-"], capture_output=True, text=True).stderr
        gaps = list(zip(re.findall(r"silence_start: (-?[\d.]+)", s), re.findall(r"silence_end: ([\d.]+)", s)))
        e = "+".join(f"clip((t-{a})/0.3,0,1)*clip(({b}-t)/0.06,0,1)" for a, b in gaps) or "0"; gain = f"volume='pow(10,({g:.2f}+{MIXV['duck']}*min(1,{e}))/20)':eval=frame"
    subprocess.run(["ffmpeg", "-v", "error", "-y", "-i", src, "-i", MUSIC, "-filter_complex",
        f"[1:a]atrim={MSTART}:{MSTART + DUR},asetpts=PTS-STARTPTS,aresample=48000,aformat=channel_layouts=stereo,{gain},afade=t=in:st=0:d=0.4,afade=t=out:st={DUR - 1.5}:d=1.5[m];[0:a][m]amix=inputs=2:normalize=0:duration=first[a]",
        "-map", "0:v", "-map", "[a]", "-c:v", "copy", "-c:a", "aac", "-b:a", "256k", out], check=True)
def level(src, out):
    """The voice at about -16 LUFS, as in the rest of the pack: the sound and music levels here assume a voice at a normal level and a camera mic is often 10 dB under it. VOICE_RAW=1 if it is already levelled."""
    if RAW: return src
    subprocess.run(["ffmpeg", "-v", "error", "-y", "-i", src, "-map", "0:v", "-map", "0:a", "-c:v", "copy", "-af", "loudnorm=I=-16:TP=-1.5:LRA=11,aresample=48000", "-c:a", "aac", "-b:a", "256k", out], check=True); return out
os.makedirs("renders", exist_ok=True)
ASP = "16x9" if os.path.exists("index.html") and 'data-composition-id="main" data-start="0" data-width="1920"' in open("index.html").read() else "9x16"      # horizontal footage: 09_render.sh named the master "16x9 Reel"
for src, dst in ((f"{OUT}/{TITLE} - {ASP} Reel ({STEM} - no SFX).mp4", f"{OUT}/{TITLE} - {ASP} Reel ({STEM} - %s).mp4"), (f"renders/{TITLE} ({STEM} - no SFX) (phone).mp4", f"renders/{TITLE} ({STEM} - %s) (phone).mp4")):
    src = level(src, "renders/_voice.mp4")
    if MIXV.get("voice"): subprocess.run(["ffmpeg", "-v", "error", "-y", "-i", src, "-map", "0:v", "-map", "0:a", "-c:v", "copy", "-af", f"volume={MIXV['voice']}dB", "-c:a", "aac", "-b:a", "256k", "renders/_voice2.mp4"], check=True); src = "renders/_voice2.mp4"
    mix(src, EV, dst % "no music")
    if MUSIC: tmp = "renders/_bed.mp4"; bed(src, tmp); mix(tmp, EV, dst % "with music")
