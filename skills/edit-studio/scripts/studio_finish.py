#!/usr/bin/env python3
"""studio_finish.py <project> --video <render> [options]   Everything the Studio needs after a render, so no template hand-writes it.
Run it as the last step of every preview, whichever template made it (the render, and add_music.py when the style has no music step of its own, come first):
  1. brings the render into the project (a render outside it is copied to review/preview_720.mp4)
  2. levels the voice (level_voice.py) unless the style is catalog "voice": "raw" or sound.voiceRaw is on
  3. makes review/original_720.mp4, the cut with nothing on it, at the preview's size (from the manifest's camera + voice; skipped when it is newer than the cut)
  4. writes preview.json (video, label, changes, note, build, music), keeping history and versions
  5. runs studio_timeline.py (review/events.json if the build wrote one) and studio_qa.py (review/qa.json)
  6. writes review/look.jpg, a sheet of frames through the preview, and stops. The creator sees nothing yet: LOOK at the sheet, fix what's wrong, then studio_state.py <id> set preview ready.
Options:
  --events <f>       the build's events list, copied to review/events.json       --original <f>   the cut with nothing on it, for a style that makes its own cut
  --label <text>     default "Preview vN"                                         --change <text>  one line per change, repeat it (a note round)
  --note <text>      preview.json note, for this render only (no --note clears the last one)   --build <dir>    the HyperFrames project, for save_style.py
  --music <name>     the song used (default: review/music.json from add_music.py)  --no-level       skip level_voice.py
  --accept-qa        go on past a QA fail you have looked at and accept             --no-ready       stop before step 6, no sheet (a note round: you look at the stretch you changed)
  --ready            set preview ready here, with no look first: only for a run with nobody to look (a test)
  --version <id>     a trial version: review/timeline_<id>.json, review/qa_<id>.json, its entry in preview.json versions. With its own cut add --words <f> and --original <f>
  --final            a finished final, not a preview: level it and QA it (review/qa_final.json), nothing else. No preview.json, no stage change. Every other copy delivered with it
                     is levelled and checked the same way (stereo if the final is, the same level, no leftovers): files beside it with the same name up to the bracket and a (no music), (no SFX), (with music) or (phone) in it, and each --also <file>
A QA fail stops before step 6: exit code 3, the fails printed, the file and qa.json left in place. Fix it and run again, or --accept-qa when the QA is wrong about this video."""
import json, os, re, shutil, subprocess, sys, time
HERE = os.path.dirname(os.path.abspath(__file__)); HOME = os.path.expanduser(os.environ.get("STUDIO_HOME", "~/edit-studio"))
a = sys.argv[1:]
if not a or a[0] in ("-h", "--help") or "--video" not in a: print(__doc__); sys.exit(0 if a and a[0] in ("-h", "--help") else 2)
opt = lambda k, d=None: a[a.index(k) + 1] if k in a and a.index(k) + 1 < len(a) else d
many = lambda k: [a[i + 1] for i, x in enumerate(a[:-1]) if x == k]
P = os.path.abspath(a[0]) if os.path.isfile(os.path.join(a[0], "project.json")) else os.path.join(HOME, "projects", a[0])
if not os.path.isfile(f"{P}/project.json"): sys.exit("not a Studio project folder or id: " + a[0])
def rd(f, d=None):
    try: return json.load(open(os.path.expanduser(f), encoding="utf-8"))
    except (OSError, ValueError): return d
def wr(f, o): t = f"{f}.{os.getpid()}.tmp"; json.dump(o, open(t, "w", encoding="utf-8"), indent=1, ensure_ascii=False); os.replace(t, f)
def run(*c, ok=(0,)):
    r = subprocess.run([sys.executable, *c], capture_output=True, text=True); out = (r.stdout + r.stderr).strip()
    if out: print(out, flush=True)
    if r.returncode not in ok: sys.exit(f"FAILED: {os.path.basename(c[0])} stopped (exit {r.returncode})")
    return r.returncode
inp = lambda f: f if os.path.isabs(f) or os.path.exists(f) and not os.path.exists(f"{P}/{f}") else f"{P}/{f}"
VID = os.path.abspath(inp(opt("--video")))
if not os.path.isfile(VID): sys.exit("no render at " + VID)
os.makedirs(f"{P}/review", exist_ok=True); FINAL = "--final" in a; VER = opt("--version")
C = rd(f"{P}/choices.json", {}) or {}; sd = C.get("sound") if isinstance(C.get("sound"), dict) else {}; sug = rd(f"{P}/suggest.json", {}) or {}
sid = C.get("style") or ((sug.get("recommended") or [{}])[0].get("style")); sk = os.path.expanduser(os.environ.get("CLAUDE_SKILLS_DIR", "~/.claude/skills"))
mine = rd(f"{sk}/{sid}/studio-style.json") if sid else None; bid = (mine or {}).get("base") or sid
CAT = rd(os.path.join(HERE, "..", "catalog", "catalog.json"), {}); ST = next((s for s in CAT["styles"] if s["id"] == bid), {})
if not FINAL and not VER and not (VID == os.path.realpath(VID) and VID.startswith(os.path.realpath(P) + "/") or VID.startswith(P + "/")):
    dst = f"{P}/review/preview_720.mp4"; shutil.copy2(VID, dst); VID = dst; print("copied the render to review/preview_720.mp4")
# ---- the voice
raw = ST.get("voice") == "raw" or sd.get("voiceRaw") is True or "--no-level" in a; vm = None
if raw: print("voice left as it is (" + ("no levelling asked for" if "--no-level" in a else "sound.voiceRaw" if sd.get("voiceRaw") is True else "a caption template keeps the creator's sound") + ")")
else:                                                                       # the creator's voice setting moves the level itself, music or not (add_music.py has already moved the music against it)
    vm = (sd.get("mix") or {}).get("voice") if isinstance(sd.get("mix"), dict) else None
    for e_ in (rd(f"{P}/edits.json", {}) or {}).get("items", []) if isinstance(rd(f"{P}/edits.json", {}), dict) else []:      # a `mix` edit means the same as sound.mix
        if e_.get("kind") == "mix" and e_.get("status") in ("sent", "done") and "voice" in (e_.get("to") or {}): vm = e_["to"]["voice"]
    run(f"{HERE}/level_voice.py", VID, VID, *(["--target", f"{-16 + vm:g}"] if isinstance(vm, (int, float)) and not isinstance(vm, bool) and vm else []))
def copies():
    """A final's other delivered copies: same folder, same name up to its bracket, (no music), (no SFX), (with music) or (phone) in the name. "<final>.mp4" -> "<final> (phone).mp4"; "X (v1 - with music).mp4" -> "X (v1 - no music).mp4"."""
    d, n = os.path.split(VID); stem = re.sub(r"\s*\(.*$", "", os.path.splitext(n)[0]); out = []
    for o in sorted(os.listdir(d)):
        if o != n and o.lower().endswith(".mp4") and o.startswith(stem + " (") and re.search(r"\((?:[^)]*- )?(no music|no sfx|with music|phone)\b[^)]*\)", o, re.I): out.append(os.path.join(d, o))
        elif o != n and o == stem + os.path.splitext(n)[1]: out.append(os.path.join(d, o))      # finishing "(with music)": the plain final is its copy too
    return out + [os.path.abspath(inp(x)) for x in many("--also")]
if FINAL:
    if not raw:                                                             # every copy delivered sits at the level the final does (level_voice.py copies a file that's already there)
        for c in copies():
            print("delivered copy:", os.path.basename(c)); run(f"{HERE}/level_voice.py", c, c, *(["--target", f"{-16 + vm:g}"] if isinstance(vm, (int, float)) and not isinstance(vm, bool) and vm else []))
    ori = f"{P}/review/original_720.mp4"; flen = opt("--length") or (subprocess.run(["ffprobe", "-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", ori], capture_output=True, text=True).stdout.strip() if os.path.exists(ori) else "")      # the cut with nothing on it: a style with its own cut has its own length
    rc = run(f"{HERE}/studio_qa.py", P, "--video", VID, "--final", *(["--length", str(flen)] if flen else []), *[x for c in copies() for x in ("--copy", c)], ok=(0, 1)); sys.exit(3 if rc and "--accept-qa" not in a else 0)
rel = os.path.relpath(VID, P) if VID.startswith(P + "/") else VID
# ---- the cut with nothing on it
def size(f):
    s = subprocess.run(["ffprobe", "-v", "error", "-select_streams", "v:0", "-show_entries", "stream=width,height", "-of", "csv=p=0", f], capture_output=True, text=True).stdout.strip()
    return [int(x) for x in s.split(",")[:2]] if s else [0, 0]
W, H = size(VID)
def h264(i, out, vf):
    for enc in (["-c:v", "h264_videotoolbox", "-b:v", "5M"], ["-c:v", "libx264", "-preset", "veryfast", "-crf", "22"]):
        r = subprocess.run(["ffmpeg", "-nostdin", "-v", "error", "-y", *i, "-vf", vf, *enc, "-pix_fmt", "yuv420p", "-c:a", "aac", "-b:a", "160k", "-movflags", "+faststart", out], capture_output=True, text=True)
        if r.returncode == 0: return True
    print("warning: couldn't make the original copy:", (r.stderr.strip().splitlines() or [""])[-1][-160:]); return False
scale = f"scale={W}:{H}:flags=bicubic"; ow = f"{P}/review/original_720.mp4" if not VER else f"{P}/review/original_{VER}.mp4"; given = opt("--original")
if given:
    src = inp(given); tmp = ow + ".tmp.mp4"
    if os.path.realpath(src) != os.path.realpath(ow) and h264(["-i", src], tmp, scale): os.replace(tmp, ow)
elif not VER:
    cfg = rd(f"{HOME}/config.json", {}) or {}; base = os.path.expanduser(cfg.get("media_dir") or ""); pid = (rd(f"{P}/project.json", {}) or {}).get("id") or os.path.basename(P)
    man = rd(f"{os.path.join(base, pid) if base else P + '/media'}/manifest.json", {}) or {}
    cf, cm = man.get("cam_full"), man.get("cut_master"); newer = os.path.exists(ow) and os.path.getmtime(ow) >= max([os.path.getmtime(f) for f in (f"{P}/work/edl.json", man.get("cam_full") or "") if f and os.path.exists(f)] or [0])
    if not newer:
        cmw, cmh = size(cm) if cm and os.path.exists(cm) else (0, 0); tmp = ow + ".tmp.mp4"
        if H > W and cf and os.path.exists(cf) and cm and os.path.exists(cm): done = h264(["-i", cf, "-i", cm, "-map", "0:v:0", "-map", "1:a:0?"], tmp, scale)
        elif cmw and abs(cmw / cmh - W / H) < 0.02: done = h264(["-i", cm], tmp, scale)
        else: done = False; print("warning: no footage to make review/original_720.mp4 from: pass --original <the cut with nothing on it>")
        if done: os.replace(tmp, ow); print("made review/original_720.mp4")
ev = opt("--events")
if ev and not VER and os.path.realpath(inp(ev)) != os.path.realpath(f"{P}/review/events.json"): shutil.copy2(inp(ev), f"{P}/review/events.json")
if not VER and not ev and not os.path.exists(f"{P}/review/events.json") and not os.path.exists(f"{P}/work/caps/review_events.json"): print("warning: no review/events.json: the Preview timeline shows only the cuts and the visuals. Pass --events, or write it in the build.")
# ---- preview.json
pv = rd(f"{P}/preview.json", {}) or {}; pv = pv if isinstance(pv, dict) else {}
music = opt("--music"); mj = rd(f"{P}/review/music.json")
if not music and isinstance(mj, dict) and sd.get("music", True) is not False: music = mj.get("name")
if VER:
    vs = pv.get("versions") if isinstance(pv.get("versions"), list) else []
    if not vs and pv.get("video"): vs = [{"id": "a", "label": "A: the approved edit", "video": pv["video"]}]
    e = next((v for v in vs if isinstance(v, dict) and str(v.get("id")) == VER), None)
    if e is None: e = {"id": VER}; vs.append(e)
    e.update(label=opt("--label") or e.get("label") or f"Version {VER.upper()}", video=rel, timeline=f"review/timeline_{VER}.json"); pv["versions"] = vs
    wr(f"{P}/preview.json", pv)
    tl = [f"{HERE}/studio_timeline.py", P, "--video", rel, "--events", opt("--events") or f"review/events_{VER}.json", "--out", f"review/timeline_{VER}.json"]
    if opt("--words"): tl += ["--words", opt("--words"), "--original", opt("--original") or f"review/original_{VER}.mp4"]
    run(*tl)
    qa = [f"{HERE}/studio_qa.py", P, "--video", VID, "--out", f"{P}/review/qa_{VER}.json"] + (["--length", opt("--length")] if opt("--length") else ["--no-cut"])
    rc = run(*qa, ok=(0, 1)); sys.exit(3 if rc and "--accept-qa" not in a else 0)
hist = pv.get("history") if isinstance(pv.get("history"), list) else []
pv.update(video=rel, label=opt("--label") or f"Preview v{len(hist) + 1}", changes=many("--change"))
if opt("--note") is not None: pv["note"] = opt("--note")
elif pv.pop("note", None): print("the last preview's note was about that render, so it is cleared: say what still applies with --note")
if opt("--build"): pv["build"] = os.path.abspath(os.path.expanduser(opt("--build")))
if music: pv["music"] = music
pv.pop("error", None); wr(f"{P}/preview.json", pv)
# ---- timeline, QA, ready
run(f"{HERE}/studio_timeline.py", P)
# a style that makes its own cut (Clone, Voice Note, Overhead: --original) has its own length: that is the length to check, not the Rough cut's
olen = subprocess.run(["ffprobe", "-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", inp(opt("--original"))], capture_output=True, text=True).stdout.strip() if opt("--original") else ""
rc = run(f"{HERE}/studio_qa.py", P, *(["--length", opt("--length") or olen] if opt("--length") or olen else []), ok=(0, 1))
if rc and "--accept-qa" not in a:
    print("STOPPED: QA found a problem, so the creator hasn't been shown this preview. Fix it and run studio_finish.py again, or --accept-qa if you have looked and it is fine."); sys.exit(3)
def look_sheet():
    """review/look.jpg: frames evenly through the preview, for Claude to read before the creator sees it."""
    d = float(subprocess.run(["ffprobe", "-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", VID], capture_output=True, text=True).stdout.strip() or 0)
    if not d: return None
    n, cols = max(12, min(36, int(d / 4))), 6 if H > W else 4; cols = min(cols, n); sw = 270 if H > W else 400; rows = -(-n // cols); out = f"{P}/review/look.jpg"
    r = subprocess.run(["ffmpeg", "-nostdin", "-v", "error", "-y", "-i", VID, "-vf", f"fps={n / d:.5f},scale={sw}:-2,tile={cols}x{rows}:padding=4", "-frames:v", "1", "-q:v", "4", out], capture_output=True, text=True)
    return (out, n, d / n) if r.returncode == 0 and os.path.exists(out) else None
if "--ready" in a:
    run(f"{HERE}/studio_state.py", P, "set", "preview", "ready"); print("preview ready:", rel)
elif "--no-ready" in a: print("finished, not marked ready:", rel)
else:
    sh = look_sheet(); run(f"{HERE}/studio_state.py", P, "set", "-", "-", "--message", "Claude is checking your preview")
    print(f"NOT READY YET, the creator can't see it. Read {sh[0]} first ({sh[1]} frames, one every {sh[2]:.1f} s, left to right): faces clear, captions and graphics where they should be, no blank or broken frames. Then: studio_state.py {os.path.basename(P)} set preview ready" if sh else f"NOT READY YET: look at frames of {rel} first, then: studio_state.py {os.path.basename(P)} set preview ready")
