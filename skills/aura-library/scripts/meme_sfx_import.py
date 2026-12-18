#!/usr/bin/env python3
"""meme_sfx_import.py : the meme sound pack into Clyp's sound library (library/sfx), the way the Drive packs went in.

    python3 meme_sfx_import.py            download what is missing, trim, level, link and catalogue; say what was added by pool
    python3 meme_sfx_import.py --check    say what would happen, change nothing
    python3 meme_sfx_import.py --cue boom-drama 12.4    a ready sound-plan cue (whole sound, at its pool's loudness)

the owner 2026-11-29: "what we need in our clip is those meme sound effect, lets add them to our meme sound effect library so our
clyp editor can edit it and use it". 102 sounds: the 31 traceable ones of Clip Finder's SFX Library/meme (2026-11-27) plus 71
found by keyword on Freesound with the Creative Commons 0 filter. Each sound's page was read in the Clip Chrome profile on
2026-11-29 (licence says CC0, the description says the uploader made it). Dropped, with the reason, in meme_sfx_sources.json
"dropped": a film-melody remake, a news-broadcast rip, files the uploader did not make, a cut of a sound we could not trace.
Never Epidemic Sound (the owner 2026-11-27).

Licence: CC0 1.0, public domain dedication: commercial use OK, no credit needed. The search (library/brain ingest.py
SFX_LICENCE) marks the folder "cleared", so these may go in client and buyer videos.

Layout, same as the other packs:
  library/drive-downloads/meme-sfx-2026-11-29/<freesound id>.mp3   the Freesound HQ preview as downloaded (kept, never edited)
  library/sfx/Meme SFX 2026-11-29/meme-<name>.wav                   48 kHz 16-bit, lead-in silence trimmed so the hit is at 0 s,
                                                                    capped at the manifest's `max` seconds with a short fade,
                                                                    LOUDNESS-LEVELLED: loudest 400 ms at -14 LUFS, peak <= -1 dBFS
                                                                    (sounds under 0.4 s: peak to -1 dBFS)
  library/sfx/meme-<name>.wav                                       a hard link (the top level is what the Studio's sound picker,
                                                                    build_index.mjs and the mixer list; search "meme" there)
  library/sfx/sfx-roles.json                                        each file in its meme-* pool (the moment it is for, its level)
These pools are NOT in sound_pairs.py AUTO_POOLS: the automatic pick of other templates never plays a meme sound (each template
keeps its own sound style, the owner 2026-11-26). A meme sound plays when a plan or cue names its file, or a template's own playbook
picks from these pools. How viral clips use each sound, and how loud: ../../aurai-sound/references/meme-sfx.md.
Then: node build_index.mjs (library/index.json) and asset_search.sh index (the search), as the aura-library skill says.
"""
import json, os, re, shutil, subprocess, sys
from pathlib import Path

PKG = Path("@@CLYP_HOME@@")
HERE = Path(__file__).resolve().parent
SRCJ = HERE / "meme_sfx_sources.json"
RAW = PKG / "library/drive-downloads/meme-sfx-2026-11-29"
SFX = PKG / "library/sfx"
DEST = SFX / "Meme SFX 2026-11-29"
ROLES = SFX / "sfx-roles.json"
BAK = ".bak-2026-11-29-memesfx"
LIC = "CC0 1.0 (public domain dedication; commercial use OK, no credit needed)"
TARGET_LUFS, CEIL = -14.0, -1.0
# sound_pairs.py mix: gain = (voice mean dB - under) - sound peak dB. Its voice is loudnormed to -16 LUFS and its "voice mean"
# measured -2.4 dB from the voice's LUFS on the 2026-11-29 test mix (raw-yap-1). So for the sound to sit LU dB under the voice
# in loudness: under = LU + (sound LUFS - sound peak) - 2.4. Written on each file as `cue_under`; put it on the cue as "under".
VMEAN_MINUS_LUFS = -2.4

# pool: (what it is for: the moment on screen, LU under the voice (house rule 1-8, counted in LOUDNESS like Clip Finder's
# meme library: the sound's loudness sits this far under the voice's), rare)
POOLS = {
    "meme-reveal": ("MEME: the twist, reveal or punchline lands, or a cut to the shocked face / freeze-frame: one deep boom (vine boom) on that frame, the biggest sound of the clip, once or twice a video", 2, True),
    "meme-drama": ("MEME: someone realises it went wrong, a betrayal or a dark twist: a dramatic sting (dun dun dun, orchestral stab, gong) on the realisation", 3, True),
    "meme-tension": ("MEME: the build-up right before a fail or a reveal (walking into the trap, the bad idea): heartbeat, drum roll, falling whistle or alarm under the build, cut dead on the payoff", 8, True),
    "meme-scare": ("MEME: a jump scare or a monster/enemy lunges at the camera: jumpscare hit or scream on the frame it lunges", 2, True),
    "meme-fail": ("MEME: a fail, a loss, a wrong answer or a plan collapsing: sad trombone, buzzer, game-over tune, glass break, flush, tiny violin, on the frame it fails (or just after the line)", 3, True),
    "meme-hit": ("MEME: a real hit, fall or dumb move on screen (bonk, slap, punch, metal pipe, faceplant, whip): on the contact frame", 3, False),
    "meme-stop": ("MEME: everything stops (wait, what?): record scratch or needle skip as the picture freezes or the music cuts; camera snap on a freeze-frame; censor beep over a swear", 3, False),
    "meme-punchline": ("MEME: a corny joke or a one-liner just ended: rimshot / ba-dum-tss after the last word", 4, True),
    "meme-awkward": ("MEME: awkward silence, a joke that died, a cringe stare: crickets, awkward tag or a yawn in the pause", 8, True),
    "meme-laugh": ("MEME: a roast or a ridiculous moment the viewer should laugh at: a short laugh (sitcom, crowd, cartoon, evil for a villain plan) right after it, never over a line", 6, True),
    "meme-crowd": ("MEME: an imaginary audience reacts: cheer or roar for a win, ooh for a flex, aww for pity, boo for a bad take, gasp for shock", 6, True),
    "meme-voice": ("MEME: a one-word voice reaction that comments on the moment (bruh, oof, huh, what, nope, uh-oh, wow, yay): in the gap after the line, never over speech", 3, True),
    "meme-win": ("MEME: a win, a clutch, a flex or a glow-up: airhorn, tada, fanfare, jackpot, cha-ching, power-up, angel choir on the winning frame", 3, True),
    "meme-cartoon": ("MEME: cartoon physics on screen (a bounce, a slip, a zoom away, a pop-in, a honk at a dumb move, a sparkle on a flex): on that frame, short", 4, False),
    "meme-gross": ("MEME: a gross or toilet-humour moment the words or picture point at (fart, burp): once, short", 4, True),
}


def run(a, **k):
    return subprocess.run(a, capture_output=True, text=True, **k)


def measure(f):
    """dur, momentary-max LUFS (None when shorter than 0.4 s), true peak dBFS, mean dB (volumedetect, what sfx-roles lists)"""
    e = run(["ffmpeg", "-hide_banner", "-nostats", "-i", str(f), "-af", "ebur128=peak=true,volumedetect", "-f", "null", "-"]).stderr
    moms = [float(x) for x in re.findall(r"\bM:\s*(-?[\d.]+)", e) if float(x) > -70]
    pk = re.search(r"Peak:\s*(-?[\d.]+) dBFS", e[e.rfind("Summary:"):]) if "Summary:" in e else None
    mx = re.search(r"max_volume: (-?[\d.]+)", e); mn = re.search(r"mean_volume: (-?[\d.]+)", e)
    d = float(run(["ffprobe", "-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", str(f)]).stdout.strip() or 0)
    peak = float(pk[1]) if pk else (float(mx[1]) if mx else None)
    return round(d, 3), (round(max(moms), 1) if moms and d >= 0.4 else None), peak, (float(mn[1]) if mn else None)


def loud(f):
    """momentary-max LUFS, also for a sound under 0.4 s (padded with silence to one 400 ms window)"""
    d, lufs, pk, _ = measure(f)
    if lufs is not None: return lufs
    e = run(["ffmpeg", "-hide_banner", "-nostats", "-i", str(f), "-af", "apad=whole_dur=0.6,ebur128", "-f", "null", "-"]).stderr
    moms = [float(x) for x in re.findall(r"\bM:\s*(-?[\d.]+)", e) if float(x) > -70]
    return round(max(moms), 1) if moms else None


def convert(raw, out, mx):
    fade = min(0.15, mx / 4)
    ch = run(["ffprobe", "-v", "error", "-select_streams", "a:0", "-show_entries", "stream=channels", "-of", "csv=p=0", str(raw)]).stdout.strip().split(",")[0] or "2"
    af = (f"silenceremove=start_periods=1:start_threshold=-45dB:start_silence=0.005,atrim=0:{mx},afade=t=in:d=0.003,"
          f"afade=t=out:st={max(0, mx - fade)}:d={fade}")
    tmp = out.with_suffix(".tmp.wav")
    subprocess.run(["ffmpeg", "-v", "error", "-y", "-i", str(raw), "-vn", "-af", af, "-ar", "48000", "-ac", ch, "-c:a", "pcm_f32le", str(tmp)], check=True)
    d, lufs, pk, _ = measure(tmp)
    g = (TARGET_LUFS - lufs) if lufs is not None else (CEIL - pk)
    if pk is not None: g = min(g, CEIL - pk)                       # never above -1 dBFS
    subprocess.run(["ffmpeg", "-v", "error", "-y", "-i", str(tmp), "-af", f"volume={g:.2f}dB", "-ar", "48000", "-c:a", "pcm_s16le", str(out)], check=True)
    tmp.unlink()


def main(check):
    M = json.loads(SRCJ.read_text()); roles = json.loads(ROLES.read_text()); pools = roles.setdefault("pools", {})
    clash = [s["name"] for s in M["sounds"] if (SFX / f'meme-{s["name"]}.wav').exists() and not (DEST / f'meme-{s["name"]}.wav').exists()]
    if clash: sys.exit("a library sound already has this name: " + ", ".join(clash))
    by, added = {}, 0
    if not check:
        RAW.mkdir(parents=True, exist_ok=True); DEST.mkdir(exist_ok=True)
        if not Path(str(ROLES) + BAK).exists(): shutil.copy2(ROLES, str(ROLES) + BAK)
        for p, (what, under, rare) in POOLS.items():
            pools.setdefault(p, {"under_voice_db": under, "rare": rare, "what": what, "files": []})
    if not check:
        for p, (what, under, rare) in POOLS.items():                 # this script owns the meme pools: rebuilt every run
            pools[p] = {"under_voice_db": under, "level": "loudness", "rare": rare, "what": what, "files": []}
    have = set()
    for s in M["sounds"]:
        n, pool = f'meme-{s["name"]}', s["pool"]; by[pool] = by.get(pool, 0) + 1
        if check: print(f'{pool:15s} {n:28s} <- Freesound #{s["fs"]} "{s["title"]}" by {s["user"]}'); continue
        raw, out, top = RAW / f'{s["fs"]}.mp3', DEST / f"{n}.wav", SFX / f"{n}.wav"
        if not raw.exists():
            url = s["mp3"].replace("-lq.mp3", "-hq.mp3")
            r = run(["curl", "-sL", "--fail", "-A", "Mozilla/5.0", "-o", str(raw), url])
            if r.returncode or raw.stat().st_size < 1000: print(f"SKIP {n}: download failed ({url})"); raw.unlink(missing_ok=True); continue
        if not out.exists(): convert(raw, out, float(s.get("max", 3)))
        if not top.exists(): os.link(out, top)
        if f"{n}.wav" in have: continue
        d, _, pk, mn = measure(out); lufs = loud(out)
        cu = round(POOLS[pool][1] + (lufs - pk) + VMEAN_MINUS_LUFS, 1) if lufs is not None and pk is not None else POOLS[pool][1]
        pools[pool]["files"].append({"name": f"{n}.wav", "file": str(out), "dur": d, "peak_db": pk, "mean_db": mn, "lufs": lufs, "cue_under": cu,
                                     "tags": ["meme"] + s["tags"], "source": f'Freesound #{s["fs"]} "{s["title"]} by {s["user"]}',
                                     "licence": LIC, "url": f'https://freesound.org/s/{s["fs"]}/'})
        added += 1; print(f"{pool:15s} {n:28s} {d:5.2f}s  {lufs} LUFS  peak {pk}  cue_under {cu}")
    if not check:
        if "Meme SFX 2026-11-29" not in roles["about"]:
            roles["about"] = roles["about"].rstrip() + (" 2026-11-29: the meme pack (102 CC0 Freesound sounds, meme-*.wav in Meme SFX 2026-11-29,"
                " pools meme-*; not in the automatic pick) added by .claude/skills/aura-library/scripts/meme_sfx_import.py.")
        ROLES.write_text(json.dumps(roles, indent=1, ensure_ascii=False) + "\n")
    print(f'\n{len(M["sounds"])} sounds in the pack ({len(M["dropped"])} dropped for unclear origin), {added} newly catalogued' + (" (check only)" if check else ""))
    for p, k in sorted(by.items(), key=lambda x: -x[1]): print(f"  {p:15s} {k}")


def cue(name, t):
    """python3 meme_sfx_import.py --cue <name> <t>: a sound-plan cue that plays meme-<name> at t, whole, at its pool's loudness"""
    n = name if name.startswith("meme-") else f"meme-{name}"; n = n if n.endswith(".wav") else n + ".wav"
    for p, v in json.loads(ROLES.read_text())["pools"].items():
        for f in v.get("files", []) if p.startswith("meme-") else []:
            if f["name"] == n:
                print(json.dumps({"t": float(t), "kind": "payoff", "file": str(SFX / n), "heard": f["dur"], "under": f["cue_under"], "anchor": "start", "why": "<WRITE: what happens on screen at this frame>"}))
                return
    sys.exit(f"no meme sound {n}")


if __name__ == "__main__":
    if "--cue" in sys.argv: i = sys.argv.index("--cue"); cue(sys.argv[i + 1], sys.argv[i + 2]); sys.exit(0)
    main("--check" in sys.argv)
