"""HyperFrames registry blocks as Visuals options (the owner 2026-11-08: "should be using our motion library as well").

A block is a standalone HyperFrames composition (installed by tools/hf_blocks.sh into library/motion/hf-blocks/
compositions/<name>.html, MIT, from the HyperFrames registry). This makes a Visuals page from it the same way
aura-library's lib_option.py does for kit pieces: the composition sized to the 9:16 (or 16:9) frame, gsap served from the
project, its paused timeline (window.__timelines[id]) driven by a 30 fps clock when served over http (the Studio's live
loop), and held on one finished still when opened as a file (the pack's visual_thumb.py makes the thumb from it).

Only blocks that passed the 9:16 still test (library/brain/hf-status.json, written by tools/hf_test.py) are offered: the
index gives those the role visuals-option; every other hf: item stays build-only.
"""
import json, os, re, shutil, subprocess

from . import paths

BLOCKS = f"{paths.ROOT}/library/motion/hf-blocks/compositions"
GSAP = f"{paths.ROOT}/library/motion/vendor/gsap.min.js"
THUMB = f"{paths.ROOT}/.claude/skills/edit-studio/scripts/visual_thumb.py"
STATUS = os.path.join(paths.BRAIN, "hf-status.json")
CDN_GSAP = re.compile(r'<script[^>]+src="https://cdn\.jsdelivr\.net/npm/gsap@[^"]*/dist/gsap(?:\.min)?\.js"[^>]*></script>')


def status():
    try:
        return json.load(open(STATUS))
    except (OSError, ValueError):
        return {}


def block_file(name):
    """compositions/<name>.html, or compositions/<name>/<name>.html for a block that ships with its own folder of files."""
    for f in (f"{BLOCKS}/{name}.html", f"{BLOCKS}/{name}/{name}.html"):
        if os.path.isfile(f):
            return f
    return None


def names():
    """Every installed block."""
    out = [f[:-5] for f in os.listdir(BLOCKS) if f.endswith(".html")]
    out += [d for d in os.listdir(BLOCKS) if os.path.isfile(f"{BLOCKS}/{d}/{d}.html")]
    return sorted(set(out))


def source(name):
    f = block_file(name)
    return open(f, encoding="utf-8").read() if f else None


HF_ROOT = os.path.dirname(BLOCKS)
LOCAL_REF = [re.compile(r"""(?:src|href)\s*=\s*["']([^"'\s:#?$]+)["']"""),                 # <script src=..> <link href=..>
             re.compile(r"""url\(\s*["']?([^"')\s:#?$]+)"""),                           # CSS url(...)
             re.compile(r"""["'`](?:\./)?((?:assets|lib|models)/[^"'`)\s?#,$]+)""")]     # paths named in scripts


def copy_files(html, out_dir, name=None):
    """A block loads its icons, fonts, models and helper scripts by relative paths (assets/..., lib/..., models/...,
    or files next to it in its own folder). The page lives in <project>/visuals/, so every file it names is copied there
    at the same relative path (the Studio only serves files inside the project). Looked up next to the block first, then
    in compositions/, then in the HyperFrames project root. Returns the paths a block names but nobody has."""
    bases = ([f"{BLOCKS}/{name}"] if name and os.path.isdir(f"{BLOCKS}/{name}") else []) + [BLOCKS, HF_ROOT]
    refs = {m for rx in LOCAL_REF for m in rx.findall(html)}
    missing = []
    for rel in sorted(refs):
        rel = rel.lstrip("./") if rel.startswith("./") else rel
        if rel.startswith(("/", "..", "aura-lib/")) or rel.endswith(".html") or "." not in os.path.basename(rel):
            continue
        src = next((os.path.normpath(os.path.join(b, rel)) for b in bases if os.path.isfile(os.path.join(b, rel))), None)
        if not src or not src.startswith(HF_ROOT + os.sep):
            missing.append(rel); continue
        dst = os.path.join(out_dir, rel)
        if not os.path.exists(dst) or os.path.getmtime(dst) < os.path.getmtime(src):
            os.makedirs(os.path.dirname(dst), exist_ok=True); shutil.copy2(src, dst)
    return missing


BAND_SCALE, BAND_TOP = 1080 / 1920, 176   # a 16:9 block shown whole, as a 1080x608 band centred in the top half


def page(name, out_dir, page_name, wide=False, still=None, fit="fill"):
    """Write the Visuals page for block `name` into out_dir; returns (path, composition duration).
    fit "fill": laid out on the whole 9:16 frame (blocks sized in vmin / %); "band": the block at its own 1920x1080,
    scaled whole into the top half (like 16:9 B-roll on a split screen, the camera below)."""
    src = source(name)
    if src is None:
        raise ValueError(f"hf:{name} is not installed (run library/brain/tools/hf_blocks.sh)")
    W, H = (1920, 1080) if wide else (1080, 1920)
    root = re.search(r'data-composition-id="([^"]+)"', src)
    if not root:
        raise ValueError(f"hf:{name} has no composition root")
    cid = root.group(1)
    dur = float((re.search(r'data-composition-id="[^"]+"[^>]*?data-duration="([\d.]+)"', src, re.S) or
                 re.search(r'data-duration="([\d.]+)"', src) or [None, 4])[1])
    os.makedirs(f"{out_dir}/aura-lib", exist_ok=True)
    dst = f"{out_dir}/aura-lib/gsap.min.js"
    if not os.path.exists(dst):
        shutil.copy2(GSAP, dst)
    html = CDN_GSAP.sub('<script src="aura-lib/gsap.min.js"></script>', src)
    copy_files(html, out_dir, name)
    band = fit == "band" and not wide
    # the frame: the composition authored at 1920x1080 is laid out on the slot's frame (most blocks size in vmin / %)
    if not band:
      html = re.sub(r'(data-composition-id="[^"]+"[^>]*?)data-width="\d+"', rf'\1data-width="{W}"', html, count=1, flags=re.S)
      html = re.sub(r'(data-composition-id="[^"]+"[^>]*?)data-height="\d+"', rf'\1data-height="{H}"', html, count=1, flags=re.S)
    box = (f"left:0;top:{BAND_TOP}px;width:1920px!important;height:1080px!important;transform:scale({BAND_SCALE});transform-origin:0 0;overflow:hidden"
           if band else f"left:0;top:0;width:{W}px!important;height:{H}px!important")
    size = (f'<style>html,body{{width:{W}px!important;height:{H}px!important;margin:0;overflow:hidden;background:transparent}}'
            f'[data-composition-id="{cid}"]{{position:absolute;{box}}}</style>')
    st = still if still is not None else round(dur * 0.62, 2)
    clock = f"""<script>
(function(){{ const DUR={dur}, STILL={st}, LIVE=location.protocol!=="file:"||/[?&]live/.test(location.search);
  function go(){{ const tl=(window.__timelines||{{}})[{json.dumps(cid)}]; if(!tl){{ return setTimeout(go,50); }}
    if(tl.pause) tl.pause();
    if(!LIVE){{ tl.seek(STILL,false); document.title="ready"; return; }}
    const t0=performance.now(), loop=DUR+0.8; setInterval(()=>tl.seek(Math.min(DUR,((performance.now()-t0)/1000)%loop),false),1000/30); }}
  if(document.readyState==="complete") go(); else addEventListener("load",go); }})();
</script>"""
    html = html.replace("</head>", size + "</head>", 1).replace("</body>", clock + "</body>", 1)
    html = f"<!-- AURAi motion library: HyperFrames block hf:{name} (MIT), made by library/brain/brain/hfblock.py -->\n" + html
    p = f"{out_dir}/{page_name}.html"
    open(p, "w", encoding="utf-8").write(html)
    return p, dur


CHROME = next((c for c in ("/Applications/Google Chrome.app/Contents/MacOS/Google Chrome", os.environ.get("HYPERFRAMES_BROWSER_PATH") or "")
               if c and os.path.exists(c)), "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome")   # else Clyp's own headless Chrome (Windows)


def looks(png):
    """(share of the frame that isn't see-through, brightness spread over it): spread < 6 = one flat colour."""
    from PIL import Image, ImageStat
    im = Image.open(png).convert("RGBA")
    a = im.getchannel("A"); opaque = sum(a.histogram()[9:]) / (im.width * im.height)
    spread = ImageStat.Stat(im.convert("L"), mask=a.point(lambda v: 255 if v > 8 else 0)).stddev[0] if opaque else 0
    return round(opaque, 4), round(spread, 1)


def gpu_still(p, out_png, wide=False):
    """The still with WebGPU / WebGL switched on (software adapter). the engine's visual_thumb.py runs Chrome with the GPU off,
    so a shader block (aurora, plasma, mesh-gradient...) comes out one flat colour there; the Studio's own browser has the
    GPU and plays it. Returns True when it wrote out_png."""
    if not os.path.exists(CHROME):
        return False
    import tempfile
    ud = tempfile.mkdtemp(prefix="hf-gpu-")
    W, H = (1920, 1080) if wide else (1080, 1920)
    try:
        subprocess.run([CHROME, "--headless=new", "--enable-unsafe-webgpu", "--use-webgpu-adapter=swiftshader", "--enable-unsafe-swiftshader",
                        "--hide-scrollbars", "--no-first-run", "--use-mock-keychain", f"--user-data-dir={ud}", "--allow-file-access-from-files",
                        f"--window-size={W},{H}", "--force-device-scale-factor=1", "--default-background-color=00000000",
                        "--virtual-time-budget=5000", f"--screenshot={out_png}", __import__("pathlib").Path(os.path.abspath(p)).as_uri()],
                       capture_output=True, timeout=90)
    except subprocess.TimeoutExpired:
        return False
    finally:
        shutil.rmtree(ud, ignore_errors=True)
    return os.path.exists(out_png)


def thumb(p, out_png, wide=False):
    """visual_thumb.py: 0 = a transparent overlay, 1 + NOT TRANSPARENT = a full-frame picture (no camera under it).
    A flat or blank still is taken again with the GPU on (gpu_still) and kept when it shows more."""
    py = os.path.join(os.environ.get("STUDIO_HOME", os.path.expanduser("~/edit-studio")), ".venv/bin/python3")
    py = py if os.access(py, os.X_OK) else "python3"
    try:
        r = subprocess.run([py, THUMB, p, out_png, "--wait", "3000"] + (["--wide"] if wide else []), capture_output=True, text=True, timeout=150)
        msg, code = (r.stdout + r.stderr).strip()[-300:], r.returncode
    except subprocess.TimeoutExpired:
        msg, code = "visual_thumb.py timed out", -1
    full = code == 1 and "NOT TRANSPARENT" in msg
    have = os.path.exists(out_png)
    op, sp = looks(out_png) if have else (0, 0)
    if op < 0.003 or sp < 6:
        alt = out_png[:-4] + ".gpu.png"
        if gpu_still(p, alt, wide):
            op2, sp2 = looks(alt)
            if sp2 >= 6 and op2 >= 0.003:
                os.replace(alt, out_png); have, full = True, op2 > 0.98
                msg += " | still taken with the GPU on (shader block)"
        os.path.exists(alt) and os.remove(alt)
    return (out_png if have else None), full, msg


def option(asset, slot, project, pick):
    name = asset["id"][3:]
    key = re.sub(r"[^\w-]", "-", name)
    wide = bool(pick.get("wide"))
    if wide:   # a 16:9 video: the block plays on its own native frame, nothing to fit
        fit = "wide"
    else:
        fits = (status().get(name) or {}).get("fits") or ["band"]
        fit = pick.get("layout") or fits[0]
        if fit not in fits:
            raise ValueError(f"{asset['id']} can't be shown as '{fit}' (it can: {', '.join(fits)})")
    still = ((status().get(name) or {}).get(fit) or {}).get("still")   # tools/hf_test.py found a moment that shows more
    p, dur = page(name, f"{project}/visuals", f"{slot['id']}_brain_hf-{key}_{fit}", wide=wide, fit=fit, still=still)
    th, full, _ = thumb(p, p[:-5] + ".png", wide=wide)
    cam = "split" if fit == "band" else ("none" if full else "full")
    o = {"html": p, "motion": True, "overlay": not full, "label": pick.get("label") or f"Motion: {asset['name']}", "variant": fit,
         "place": {"x": 0.5, "y": 0.5, "w": 1, "h": 1, "cam": cam, "in": "fade", "at": 0.1, "dur": 0.3}}
    if th:
        o["thumb"] = th
    if wide:
        o["wide"] = True
    return o
