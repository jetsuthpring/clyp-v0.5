#!/usr/bin/env python3
"""render_segment.py <hyperframes_project> <from_s> <to_s> --base <previous full render.mp4> --out <new full render.mp4> [--fps 30000/1001] [--quality draft]

Re-renders ONLY the stretch a review note touched and splices it into the previous render, instead of rendering the whole
video again. A 3-second fix renders in seconds, not minutes.
How: it writes index_segment.html next to index.html with the root duration set to the stretch, every video/clip shifted by
`from` (videos get data-media-start, so the footage stays in sync), and the GSAP timeline played from `from` to `to`
(tl.tweenFromTo). HyperFrames renders that file, then the stretch replaces the same frames of the previous render.
Scenes (sub-compositions, data-composition-src) that began before `from` keep their own clock: their registered timeline is
wrapped so it plays from where it was at `from`, not from its entrance, and the clips inside a scene (Personal's B-roll) follow it in a temporary copy of that scene. A scene outside the stretch is left out. It stops (render in full instead) when such a scene's
timeline key can't be found, when two hosts use the same scene id (they share one timeline key, so one clock can't be kept for
both), or when the render shows a scene's timeline never came through its key to be wrapped.
Rules: the change must be INSIDE [from, to]; give it ~0.3 s either side so nothing that animates across the edge is cut.
Pass the same --quality as the full render; --fps defaults to the base's own rate. The result has exactly the base's frames, and the base's sound track copied across (nothing re-encoded), so mix.py and
the other finishing steps work on it as on a full render: give a base with the voice only when music or effects are added afterwards. A stretch that came back short is held on its last frame to its full length, and it says so."""
import json, math, os, re, subprocess, sys
D = os.path.abspath(sys.argv[1]); A, B = float(sys.argv[2]), float(sys.argv[3]); args = sys.argv[4:]
opt = lambda k, d=None: args[args.index(k) + 1] if k in args else d
BASE, OUT = os.path.abspath(opt("--base")), os.path.abspath(opt("--out")); Q = opt("--quality", "draft")
probe = lambda *x, f=BASE: subprocess.run(["ffprobe", "-v", "error", *x, "-of", "csv=p=0", f], capture_output=True, text=True).stdout.strip()
FPS = opt("--fps") or probe("-select_streams", "v:0", "-show_entries", "stream=r_frame_rate").strip(",") or "30000/1001"      # the base's own clock, so frames line up one for one
n, d = (FPS.split("/") + ["1"])[:2]; fps = int(n) / int(d)
fa, fb = math.floor(A * fps), math.ceil(B * fps); A, B = fa / fps, fb / fps        # snap to whole frames
html = open(f"{D}/index.html").read()
ROOT_ID = "root" if 'id="root"' in html else "stage"                 # the long-form engine's page calls its root #stage and registers its timeline under the composition id
root_dur = float(re.search(rf'id="{ROOT_ID}"[^>]*data-duration="([\d.]+)"', html).group(1))
fb = min(fb, math.floor(root_dur * fps)); B = fb / fps

offs = {}                                                           # scene timeline key -> seconds it had already played at `from`
def comp_id(tag):
    """The key a scene host's timeline registers under: its data-composition-id, else the one inside its data-composition-src."""
    cid = re.search(r'data-composition-id="([^"]+)"', tag); src = re.search(r'data-composition-src="([^"]+)"', tag)
    if not cid and src and os.path.exists(os.path.join(D, src.group(1))):
        cid = re.search(r'data-composition-id="([^"]+)"', open(os.path.join(D, src.group(1))).read())
    return cid.group(1) if cid else None
SCENES = []                                                         # temporary copies of the scenes with clips of their own
def scene_clips(src, a, b):
    """A scene's own videos, cut to the stretch on the scene's clock (a to b), in a copy of the scene: HyperFrames checks every video it can see, and the scene's clock starts at a in this render. The copy's path, or None when the scene has no clips."""
    f = os.path.join(D, src)
    if not os.path.exists(f): return None
    def one(m):
        tag = m.group(0); st = re.search(r'data-start="([\d.]+)"', tag); du = re.search(r'data-duration="([\d.]+)"', tag)
        if not st or not du: return tag
        S, Du = float(st.group(1)), float(du.group(1)); ns, ne = max(S, a), min(S + Du, b)
        if ne <= ns: return ""
        tag = tag.replace(st.group(0), f'data-start="{ns - a:.4f}"', 1).replace(du.group(0), f'data-duration="{ne - ns:.4f}"', 1)
        ms = re.search(r'data-media-start="([\d.]+)"', tag); off = (float(ms.group(1)) if ms else 0) + (ns - S)
        return tag.replace(ms.group(0), f'data-media-start="{off:.4f}"') if ms else tag.replace(" data-start=", f' data-media-start="{off:.4f}" data-start=', 1)
    t = open(f).read(); new, n = re.subn(r"<(video|audio)\b[^>]*data-start=[^>]*>(?:\s*</\1>)?", one, t)
    if not n: return None
    q = os.path.join(os.path.dirname(src), "_segment_" + os.path.basename(src)); open(os.path.join(D, q), "w").write(new); SCENES.append(os.path.join(D, q)); return q
def shift(m):
    tag = m.group(0); s = re.search(r'data-start="([\d.]+)"', tag); du = re.search(r'data-duration="([\d.]+)"', tag)
    if not s or not du or f'id="{ROOT_ID}"' in tag: return tag
    S, Du = float(s.group(1)), float(du.group(1)); ns, ne = max(S, A), min(S + Du, B)
    if ne <= ns: return tag.replace(f'data-start="{s.group(1)}"', f'data-start="{B - A + 60:.4f}"', 1).replace(f'data-duration="{du.group(1)}"', 'data-duration="0.01"', 1)   # outside the stretch: past its end, so it never shows (a duration of 0 alone shows it from its old start)
    if "data-composition-src" in tag and S < A:                    # a scene already playing at `from`: keep its clock (patch below)
        cid = comp_id(tag); src = re.search(r'data-composition-src="([^"]+)"', tag)
        if not cid: sys.exit(f"can't re-render {A:.2f}-{B:.2f}s on its own: the scene {src.group(1) if src else tag[:80]} started before it and has no timeline id. Render in full.")
        offs[cid] = A - S
    src_ = re.search(r'data-composition-src="([^"]+)"', tag)
    if src_:
        q = scene_clips(src_.group(1), ns - S, ne - S)
        if q: tag = tag.replace(src_.group(0), f'data-composition-src="{q}"', 1)
    tag = tag.replace(f'data-start="{s.group(1)}"', f'data-start="{ns - A:.4f}"', 1).replace(f'data-duration="{du.group(1)}"', f'data-duration="{ne - ns:.4f}"', 1)
    if tag.startswith(("<video", "<audio")):
        ms = re.search(r'data-media-start="([\d.]+)"', tag); off = (float(ms.group(1)) if ms else 0) + (ns - S)
        tag = tag.replace(ms.group(0), f'data-media-start="{off:.4f}"') if ms else tag.replace(" data-start=", f' data-media-start="{off:.4f}" data-start=', 1)
    return tag
seg = re.sub(r"<(?:video|audio|div|img|section)\b[^>]*data-start=[^>]*>", shift, html)
seg = re.sub(rf'<(video|audio)\b[^>]*data-start="{B - A + 60:.4f}"[^>]*>\s*</\1>', "", seg)   # a clip parked outside the stretch: HyperFrames stops on a video with no frames to capture
seg = re.sub(rf'<div\b(?=[^>]*data-composition-src=)[^>]*data-start="{B - A + 60:.4f}"[^>]*>\s*</div>', "", seg)     # a scene outside the stretch, with whatever clips are in it
seg = re.sub(rf'(id="{ROOT_ID}"[^>]*data-duration=")[\d.]+(")', lambda m: f"{m.group(1)}{B - A:.4f}{m.group(2)}", seg, count=1)
hosts = {}                                                          # scene key -> how many hosts use it (every scene host, at any time)
for t in re.findall(r"<[a-zA-Z][\w-]*\b[^>]*\bdata-composition-(?:src|id)=[^>]*>", html):
    if f'id="{ROOT_ID}"' in t or not ("data-composition-src" in t or "data-start=" in t): continue
    k = comp_id(t); hosts[k] = hosts.get(k, 0) + (1 if k else 0)
for k in sorted(offs):                                              # one key, several clocks: the wrap can only keep one of them
    if hosts.get(k, 0) > 1: sys.exit(f"can't re-render {A:.2f}-{B:.2f}s on its own: the scene \"{k}\" is used by {hosts[k]} hosts, which share one timeline,"
                                     " so the one that started before the stretch would restart from its entrance. Render in full.")
if offs:                                                            # wrap each such scene's timeline the moment it registers: it plays on from `off`
    patch = ("<script>/* render_segment: scenes that began before the stretch keep their own clock */(function(){var O=" + json.dumps(offs) +
             ";var T=window.__timelines=window.__timelines||{};function wrap(tl,off,k){if(!tl||tl.__seg)return tl;var d=tl.duration(),o=Math.min(off,d),"
             "w=gsap.timeline({paused:true});w.add(tl.tweenFromTo(o,Math.max(o,d),{ease:'none'}),0);w.__seg=1;"
             "console.log('[render_segment] kept '+JSON.stringify(k)+' at '+o);return w;}"
             "Object.keys(O).forEach(function(k){var v=T[k]?wrap(T[k],O[k],k):undefined;Object.defineProperty(T,k,{configurable:true,enumerable:true,"
             "get:function(){return v;},set:function(x){v=wrap(x,O[k],k);}});});})();</script>")
    i = seg.find("<script"); seg = seg[:i] + patch + seg[i:] if i >= 0 else seg
cid_ = re.search(rf'id="{ROOT_ID}"[^>]*data-composition-id="([^"]+)"', html); key = "main" if ROOT_ID == "root" else cid_.group(1); tl_ = "tl" if ROOT_ID == "root" else "root"
hook = f'window.__timelines["{key}"] = {tl_};'
seg, n_ = re.subn(r'window\.__timelines\["' + re.escape(key) + r'"\]\s*=\s*' + re.escape(tl_) + ';', lambda m: hook, seg)     # with or without spaces round the =
assert n_, f"the timeline must be registered as {hook}"
seg = seg.replace(hook, f'{tl_}.pause(); const __seg = gsap.timeline({{ paused: true }}); __seg.add({tl_}.tweenFromTo({A:.4f}, {B:.4f}, {{ ease: "none" }}), 0); window.__timelines["{key}"] = __seg;')
open(f"{D}/index_segment.html", "w").write(seg)
tmp = f"{D}/work/_segment.mp4"; os.makedirs(f"{D}/work", exist_ok=True)
r = subprocess.run(["npx", "--yes", "hyperframes@0.8.140", "render", "-c", "index_segment.html", "-o", tmp, "--fps", FPS, "-q", Q], cwd=D, capture_output=True, text=True)
for f_ in [f"{D}/index_segment.html", *SCENES]:                         # left beside index.html it is a second root page: lint fails and a full render may find two
    try: os.remove(f_)
    except OSError: pass
if r.returncode != 0 or not os.path.exists(tmp): sys.exit("segment render failed:\n" + (r.stderr or r.stdout)[-1500:])
kept = set(json.loads(k) for k in re.findall(r'\[render_segment\] kept ("(?:[^"\\]|\\.)*")', (r.stdout or "") + (r.stderr or "")))
lost = sorted(set(offs) - kept)                                     # the page's log: every scene that began before `from` was wrapped
if lost: sys.exit(f"can't use this re-render of {A:.2f}-{B:.2f}s: the scene \"{lost[0]}\" never registered its timeline under that id, so it would"
                  f" restart from its entrance. {OUT} was not written. Render in full.")
frames = lambda f: int(probe("-count_packets", "-select_streams", "v:0", "-show_entries", "stream=nb_read_packets", f=f).strip(",") or 0)
total, got = frames(BASE), frames(tmp)
segn = min(fb - fa, total - fa); short = max(0, segn - got)
if short: print(f"note: the stretch came back {short} frame(s) short, so its last frame holds for them")
fc = (f"[0:v]trim=end_frame={fa},setpts=PTS-STARTPTS[a];[1:v]trim=end_frame={segn},setpts=PTS-STARTPTS" + (f",tpad=stop_mode=clone:stop={short}" if short else "") + "[s];"
      + (f"[0:v]trim=start_frame={fa + segn},setpts=PTS-STARTPTS[c];[a][s][c]concat=n=3:v=1:a=0,format=yuv420p[v]" if fa + segn < total else "[a][s]concat=n=2:v=1:a=0,format=yuv420p[v]"))
subprocess.run(["ffmpeg", "-v", "error", "-y", "-i", BASE, "-i", tmp, "-filter_complex", fc, "-map", "[v]", "-map", "0:a:0?", "-r", FPS, "-c:v", "libx264", "-preset", "fast", "-crf", "16", "-c:a", "copy", "-movflags", "+faststart", OUT], check=True)
now = frames(OUT)
if now != total: sys.exit(f"the spliced file has {now} frames, the base {total}: {OUT} is wrong, render in full")
print(f"re-rendered {A:.2f}-{B:.2f}s ({segn} frames of {total}) and spliced, sound copied from the base -> {OUT}")
