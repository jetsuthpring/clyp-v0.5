#!/usr/bin/env python3
"""make_lib_previews.py [--only kit:x,look:y] [--force] [--jobs 4] [--lang en|my|all]

Full-screen previews for the library panel (Visuals → Add yours → Choose from our library). For every library item that can
be a Visuals option (kit:, gfx:, look:), in both frames:
  aura-ui/.libprev/<name>-v.html / -v.jpg   9:16, the piece on its own full-screen layout (stage / safe-stage / pr-full-v)
  aura-ui/.libprev/<name>-w.html / -w.jpg   16:9 (lf-stage / pr-full)
The page is made by aura-library's own lib_option.py (so it is the same thing a pick becomes), on the dark AURAi ground,
and plays itself over http. The jpg is its finished still, shot with HyperFrames' chrome-headless-shell. the owner 2026-11-08:
"make it full screen style. it adapt base on the format".

--lang my (or all) also makes the Burmese twins for a Myanmar account (plan Part 3, 2026-11-09):
  aura-ui/.libprev/<name>-v-my.html / .jpg and <name>-w-my.html / .jpg
kit: pieces show their Burmese sample words (fillMy, gated with /burmese); look: the look's css_my on a Burmese line. Both
link the local Myanmar fonts (aura-lib/fonts-my). gfx: snippets carry no Burmese words, so they have no -my twin and
library-api.js serves their English preview. The default (--lang en) makes exactly what it made before.
"""
import json, os, re, subprocess, sys, glob
from concurrent.futures import ThreadPoolExecutor

PKG = "@@CLYP_HOME@@"
OUT = f"{PKG}/aura-ui/.libprev"
LIBOPT = f"{PKG}/.claude/skills/aura-library/scripts/lib_option.py"
CHROME = (glob.glob("@@REAL_HOME@@/.cache/hyperframes/chrome/chrome-headless-shell/*/chrome-headless-shell-mac-arm64/chrome-headless-shell") or [None])[0]
a = sys.argv[1:]
opt = lambda k, d=None: a[a.index(k) + 1] if k in a and a.index(k) + 1 < len(a) else d
ONLY = set(filter(None, (opt("--only") or "").split(","))); FORCE = "--force" in a; JOBS = int(opt("--jobs", 4))
LANGS = {"en": ["en"], "my": ["my"], "all": ["en", "my"]}[opt("--lang", "en")]
MY_TEXT = "သင့် စကားလုံးတွေ ဒီမှာ"      # a look's sample line in Burmese (gated with /burmese check.py)
ACCENT = "#FF7A1A"
GROUND = {"v": "radial-gradient(ellipse 90% 60% at 50% 42%, #2a1c14 0%, #121011 55%, #0b0a0b 100%)",
          "w": "radial-gradient(ellipse 70% 80% at 50% 45%, #2a1c14 0%, #121011 55%, #0b0a0b 100%)"}
FULL = {"v": ("stage", "safe-stage", "pr-full-v"), "w": ("lf-stage", "pr-full")}
# checked 2026-11-10 by playing every page through 0.2-4.1 s: these drew NOTHING in the default full layout.
# brutal-ticker draws only in its own band layout; the frame-ui pieces are 9:16 only (AURAi shows them vertical only),
# so they get no wide page and a wide video shows their still instead of an empty live tile.
OWN_LAYOUT = {"kit:brutal-ticker": {"v": "top-strip"}}
NO_FIT = {"kit:brutal-ticker"}   # a band that already spans the frame; its endless row of words fools the fit (it slid the band off screen)
NO_WIDE = {"kit:form-note", "kit:label-box", "kit:mask-open", "kit:mask-word", "kit:sound-pill", "kit:callout"}

items = [i for i in json.load(open(f"{PKG}/library/index.json"))["items"] if i.get("offer") == "visuals-option" and i["id"].split(":")[0] in ("kit", "gfx", "look")]
if ONLY: items = [i for i in items if i["id"] in ONLY]
os.makedirs(OUT, exist_ok=True)
name = lambda lid: re.sub(r"[^\w-]", "-", lid)

def one(it, f, lang="en"):
    lid, n = it["id"], name(it["id"]) + "-" + f + ("-my" if lang == "my" else "")
    page, jpg = f"{OUT}/{n}.html", f"{OUT}/{n}.jpg"
    if not FORCE and os.path.exists(page) and os.path.exists(jpg): return lid, f, "kept"
    args = ["python3", LIBOPT, lid, OUT, "--name", n, "--no-thumb", "--len", "4.2", "--accent", ACCENT, "--json"]
    if f == "w": args.append("--wide")
    if lang == "my": args += ["--lang", "my"]
    if lid.startswith("kit:"):
        lays = it.get("layouts") or []
        args += ["--layout", OWN_LAYOUT.get(lid, {}).get(f) or next((l for l in lays if l in FULL[f]), FULL[f][0])]
    if lid.startswith("look:"): args += ["--text", MY_TEXT if lang == "my" else "Your words here"]
    r = subprocess.run(args, capture_output=True, text=True)
    if r.returncode or not os.path.exists(page): return lid, f, "page failed: " + (r.stdout + r.stderr).strip()[-200:]
    s = open(page, encoding="utf-8").read()
    if "data-aurai-ground" not in s:
        s = s.replace("</head>", f'<style data-aurai-ground>html,body{{background:{GROUND[f]}!important}}</style></head>', 1)
    if lid.startswith("look:"): s = re.sub(r"(\.tl\{[^}]*?)top:\d+px", r"\1top:44%", s, count=1)       # a text look sits in the middle, full-screen style
    elif "data-aurai-fit" not in s and lid not in NO_FIT:
        # a piece made for a corner of the frame is small on its own: measure it at its finished moment and scale it to fill the frame
        W_, H_ = (1920, 1080) if f == "w" else (1080, 1920)
        fit = f"""<script data-aurai-fit>(()=>{{const S=document.getElementById("stage"); if(!S) return;
const seek=typeof d!=="undefined"?t=>d.seek(t):typeof tl!=="undefined"?t=>tl.seek(t,false):null, T=Math.min(4.2*0.62,2.6); if(seek) seek(T);
let x0=1e9,y0=1e9,x1=-1e9,y1=-1e9; for(const e of S.querySelectorAll("*")){{const r=e.getBoundingClientRect(), cs=getComputedStyle(e);
 if(r.width<2||r.height<2||cs.visibility==="hidden"||+cs.opacity===0) continue; if(r.width>={W_}*.97&&r.height>={H_}*.97) continue;
 const boxed=(cs.backgroundColor!=="rgba(0, 0, 0, 0)"||cs.borderStyle!=="none")&&r.width*r.height<{W_}*{H_}*.7; if((!e.children.length&&(e.textContent.trim()||cs.backgroundColor!=="rgba(0, 0, 0, 0)"))||boxed||e.tagName==="svg"||e.tagName==="IMG"){{x0=Math.min(x0,r.left);y0=Math.min(y0,r.top);x1=Math.max(x1,r.right);y1=Math.max(y1,r.bottom);}}}}
if(x1<=x0) return; const bw=x1-x0, bh=y1-y0; let k=Math.min({W_}*.84/bw, {H_}*.6/bh, 2.6); if(k<1.12) k=1;
if(k===1&&Math.abs((y0+bh/2)-{H_}/2)<{H_}*.05&&Math.abs((x0+bw/2)-{W_}/2)<{W_}*.05) return;      // already big enough and in the middle
S.style.transformOrigin="0 0"; S.style.transform=`translate(${{{W_}/2-(x0+bw/2)*k}}px,${{{H_}/2-(y0+bh/2)*k}}px) scale(${{k}})`; if(seek&&location.protocol==="file:") seek(T);}})();</script>"""
        if lang == "my":   # measure once the Myanmar faces have loaded (a Burmese line is taller and narrower than its fallback)
            fit = fit.replace("<script data-aurai-fit>(()=>{", "<script data-aurai-fit>(document.fonts?document.fonts.ready:Promise.resolve()).then(()=>{", 1).replace("})();</script>", "});</script>")
        s = s.replace("</body>", fit + "</body>", 1)
    open(page, "w", encoding="utf-8").write(s)
    W, H = (1920, 1080) if f == "w" else (1080, 1920)
    png = jpg[:-4] + ".png"
    try: subprocess.run([CHROME, "--headless", "--disable-gpu", "--hide-scrollbars", "--force-device-scale-factor=1", f"--window-size={W},{H}",
                    "--virtual-time-budget=2500", "--run-all-compositor-stages-before-draw", f"--screenshot={png}", "file://" + page],
                   capture_output=True, text=True, timeout=40)
    except subprocess.TimeoutExpired: return lid, f, "still timed out"
    if not os.path.exists(png): return lid, f, "still failed"
    subprocess.run(["sips", "-s", "format", "jpeg", "-s", "formatOptions", "78", "-Z", "640", png, "--out", jpg], capture_output=True)
    os.remove(png)
    return lid, f, "made" if os.path.exists(jpg) else "jpg failed"

jobs = [(it, f, lg) for lg in LANGS for it in items for f in ("v", "w") if not (lg == "my" and it["id"].startswith("gfx:")) and not (f == "w" and it["id"] in NO_WIDE)]
bad = 0
with ThreadPoolExecutor(JOBS) as ex:
    for k, (lid, f, st) in enumerate(ex.map(lambda x: one(*x), jobs), 1):
        if st not in ("made", "kept"): bad += 1; print(f"{lid} {f}{'-my' if jobs[k-1][2] == 'my' else ''}: {st}", flush=True)
        if k % 50 == 0: print(f"{k}/{len(jobs)}", flush=True)
print(f"done: {len(jobs)} previews, {bad} failed")
