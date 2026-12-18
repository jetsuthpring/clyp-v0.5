#!/usr/bin/env python3
"""lib_option.py <library-id> <out-dir> [--name N] [--fill JSON] [--len S] [--layout L] [--accent #hex] [--text "words"] [--lang en|my] [--wide] [--no-thumb] [--json]

Makes one AURAi-library alternative for a Visuals slot: an animation page (html, transparent, plays live in the Studio's
Visuals player) and its finished still (thumb, via the pack's own edit-studio/scripts/visual_thumb.py), then prints the
option to paste into visuals.json `options`.

  <library-id>  an id from @@CLYP_HOME@@/library/index.json whose `offer` is "visuals-option":
                kit:<piece>   (AURAi aura-kit piece; --layout picks its layout, default the piece's own / "keyword")
                gfx:<asset>   (HyperFrames graphics kit snippet, CC0)
                look:<id>     (AURAi text look; --text sets the words)
                vibe:<id>     (AURAi talking-head vibe: ONE kit piece in the vibe's world. --layout = one of the vibe's
                              layouts (default its first), --piece = one of its pieces (default the one it uses in that layout))
  <out-dir>     the project's visuals folder, e.g. <project>/visuals. The runtime files are copied into <out-dir>/aura-lib/
                so the page only uses relative paths inside the project (the Studio's /play serves it from there).
  --fill JSON   the piece's words / numbers (merged over its sample fill; for gfx:, {"t1": "...", "t2": "..."} = its text nodes)
  --len S       loop length in seconds (the slot's length; default 4.2)
  --accent      brand accent (default: the Studio's brand accent from /api/config, else #FF7A1A)
  --vars JSON   gfx: only, its CSS custom properties, e.g. {"--gfx-x": "120px", "--gfx-y": "300px"} (composition px)
  --lang my     a Burmese option (a Myanmar account). Also switched on by itself when --fill / --text holds Burmese.
                kit: pieces start from their Burmese sample words (the kit's fillMy, gated with /burmese), --fill on top;
                look: the look's css_my; every Burmese page links the Myanmar fonts copied into <out-dir>/aura-lib/fonts-my/
                (library/fonts/my: the Myanmar faces under their own names + AURAi's twins under each Latin name) and
                re-draws its still once they have loaded. An English page (the default) is byte-for-byte what it was.

The page plays itself (a 30 fps clock) when served over http (the Studio), and holds the finished still when opened as a file
(visual_thumb.py). Exit 0 and the option JSON on stdout; exit 2 on a bad id."""
import json, os, re, shutil, subprocess, sys, urllib.request, html as H

LIB = "@@CLYP_HOME@@/library"
PACK = "@@CLYP_HOME@@/.claude/skills"
a = sys.argv[1:]
if len(a) < 2 or a[0] in ("-h", "--help"): print(__doc__); sys.exit(0 if a and a[0] in ("-h", "--help") else 2)
opt = lambda k, d=None: a[a.index(k) + 1] if k in a and a.index(k) + 1 < len(a) else d
LID, OUT = a[0], os.path.abspath(a[1])
LEN = float(opt("--len", 4.2)); WIDE = "--wide" in a; W, Hh = (1920, 1080) if WIDE else (1080, 1920)
NAME = opt("--name") or re.sub(r"[^\w-]", "-", LID)
FILL = json.loads(opt("--fill", "{}"))
MY_RE = re.compile(r"[\u1000-\u109f]")
LANG = opt("--lang") or ("my" if MY_RE.search((opt("--fill") or "") + (opt("--text") or "")) else "en")
MYL = LANG == "my"
idx = {e["id"]: e for e in json.load(open(f"{LIB}/index.json"))["items"]}
E = idx.get(LID)
if not E: print(f"no library item {LID} (see {LIB}/index.json)"); sys.exit(2)
if E.get("offer") != "visuals-option": print(f"{LID} is offer={E.get('offer')}, not a Visuals option"); sys.exit(2)

def accent():
    if opt("--accent"): return opt("--accent")
    try: return json.load(urllib.request.urlopen("http://localhost:4191/api/config", timeout=2))["brand"]["accent"]
    except Exception: return "#FF7A1A"
ACC = accent()
os.makedirs(f"{OUT}/aura-lib", exist_ok=True)
for f in ("vendor/gsap.min.js", "aura-motion.js", "aura-kit.js"):
    dst = f"{OUT}/aura-lib/{os.path.basename(f)}"
    if not os.path.exists(dst) or os.path.getmtime(dst) < os.path.getmtime(f"{LIB}/motion/{f}"): shutil.copy2(f"{LIB}/motion/{f}", dst)
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__))); import my_fonts
if MYL: my_fonts.install(f"{OUT}/aura-lib/fonts-my")   # the Myanmar fonts, next to the runtime (a Burmese page only)
LOOK_FAM = []   # a Burmese look's own Myanmar family, preloaded with the kit's
if MYL and LID.startswith("look:"): LOOK_FAM = [re.search(r"font-family:'([^']+)'", E["css_my"]).group(1)]

HEAD = f"""<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width={W}, height={Hh}">
<!-- AURAi library item {LID} ({E['type']}), made by aura-library/scripts/lib_option.py -->
<style>html,body{{margin:0;width:{W}px;height:{Hh}px;background:transparent;overflow:hidden}}#stage{{position:absolute;left:0;top:0;width:{W}px;height:{Hh}px;overflow:hidden;background:transparent}}</style>
<script src="aura-lib/gsap.min.js"></script><script src="aura-lib/aura-motion.js"></script>"""
if MYL: HEAD += "\n" + my_fonts.links(families=LOOK_FAM)
# a Burmese still is drawn again once its Myanmar faces have loaded (the preloaded ones, then any other the frame asked for)
MY_REDRAW = lambda seek: (f'\ndocument.body.offsetHeight; Promise.resolve(window.__myFonts).then(()=>document.fonts&&document.fonts.ready).then(()=>{{ if(!LIVE) {seek}; }});' if MYL else "")
# one clock for every kind: live loop over http, the finished still from a file (visual_thumb.py)
CLOCK = f"""const LEN={LEN}, LIVE=location.protocol!=="file:"||/[?&]live/.test(location.search);
function run(seek, still){{ if(!LIVE){{ seek(still); return; }} const t0=performance.now(), loop=Math.max(LEN, 1.5)+0.8;
  setInterval(()=>seek(((performance.now()-t0)/1000)%loop), 1000/30); }}"""
# the graphic's box on a 9:16 split (stage px [x, y, w, h]): the top half 0-960 minus 120 px at the top and 100 px above the
# seam, so its middle (y 490) is the middle of the top half and nothing touches the head
SPLIT_ZONE = [60, 120, 960, 740]
# on a 16:9 split the camera is the right half (the Studio's wide split, Business Short Form's 16:9 port): the graphic's box is
# the left half 0-960 with margins, centred at (480, 540), so lf-aside / lf-push (drawn camera-left) and lf-card (whose box
# ran past the seam to x 1040) never land on the camera
SPLIT_ZONE_WIDE = [80, 150, 800, 780]
fields, place, overlay = [], {"x": 0.5, "y": 0.5, "w": 1, "h": 1, "cam": "full", "in": "none", "at": 0, "dur": 0}, True

VIBE, KE = None, E      # a vibe draws one kit piece (KE = that piece's index entry) in its own world
if LID.startswith("vibe:"):
    VIBE = json.load(open(E["vibe"], encoding="utf-8"))
    vlays = E.get("layouts") or []
    vlay = opt("--layout") or (vlays[0] if vlays else None)
    vpiece = opt("--piece") or (E.get("by_layout") or {}).get(vlay)
    if vlay not in vlays: print(f"{LID}: layout '{vlay}' is not one of this vibe's ({', '.join(vlays)})"); sys.exit(2)
    if vpiece not in (E.get("pieces") or []) or vlay not in (E.get("piece_layouts") or {}).get(vpiece, []):
        print(f"{LID}: piece '{vpiece}' doesn't go in '{vlay}' in this vibe (there: {', '.join(p for p, l in E['piece_layouts'].items() if vlay in l)})"); sys.exit(2)
    KE = idx[f"kit:{vpiece}"]
    shutil.copy2(f"{LIB}/motion/aura-vibe.js", f"{OUT}/aura-lib/aura-vibe.js")
    VBEAT = next((b for b in VIBE.get("demo") or [] if b.get("piece") == vpiece), {})   # the vibe's own words for that piece

if LID.startswith(("kit:", "vibe:")):
    piece = vpiece if VIBE else LID[4:]
    lays = KE.get("layouts") or []
    layout = vlay if VIBE else opt("--layout") or next((l for l in lays if l in ("keyword", "full-face")), None) or (lays[0] if lays else "keyword")
    vfill = (VBEAT.get("fill_my") if MYL else VBEAT.get("fill")) if VIBE else None     # Burmese: never the English sample words
    fill = {**(KE.get("fill") or {}), **(vfill or {}), **FILL}
    if MYL:   # the piece's Burmese sample words under the creator's own (style keys a fillMy leaves out stay from fill)
        fmy = json.loads(subprocess.run(["node", "-e", f"globalThis.window=globalThis;require({json.dumps(LIB+'/motion/aura-motion.js')});require({json.dumps(LIB+'/motion/aura-kit.js')});const p=AuraKit.PIECES[{json.dumps(piece)}];console.log(JSON.stringify(p&&p.fillMy||{{}}))"], capture_output=True, text=True).stdout or "{}")
        fill = {**(KE.get("fill") or {}), **fmy, **(vfill or {}), **FILL}
    for k, v in fill.items():
        if isinstance(v, str) and not v.startswith(("#", "http", "/")) and k not in ("style", "accent", "icon", "img", "src"):
            fields.append({"id": k, "label": k.capitalize(), "text": v, "max": max(40, len(v) + 10)})
    world = (f"AuraVibe.world(K, {{accent:{json.dumps(ACC)}}}, {json.dumps(VIBE, ensure_ascii=False)})" if VIBE else f"K.world({{accent:{json.dumps(ACC)}}})")
    body = f"""<script src="aura-lib/aura-kit.js"></script>{'<script src="aura-lib/aura-vibe.js"></script>' if VIBE else ''}</head><body><div id="stage"></div><script>
{CLOCK}
const K=AuraKit, w={world}, d=K.clockDriver({{unit:{W}/360, motionBlur:null}});
K.mount(document.getElementById("stage"), {{layout:{json.dumps(layout)}, piece:{json.dumps(piece)}, fill:{json.dumps(fill, ensure_ascii=False)}, at:0.35, to:LEN__ZONE__}}, d, w);
run((t)=>d.seek(t), Math.min(LEN*0.62, 2.6));__MYREDRAW__
</script></body></html>"""
    body = body.replace("__MYREDRAW__", MY_REDRAW("d.seek(Math.min(LEN*0.62, 2.6))"))
    lay = None
    try:
        lay = json.loads(subprocess.run(["node", "-e", f"globalThis.window=globalThis;require({json.dumps(LIB+'/motion/aura-motion.js')});require({json.dumps(LIB+'/motion/aura-kit.js')});console.log(JSON.stringify(AuraKit.LAYOUTS[{json.dumps(layout)}]||null))"], capture_output=True, text=True).stdout or "null")
    except Exception: pass
    if lay and isinstance(lay.get("face"), list):
        fx, fy, fw, fh = lay["face"]; place["cam"] = "split" if fy > 0 else "full"
    elif lay and not lay.get("face"): place["cam"] = "none"
    # the owner 2026-11-08 ("the motion graphic should be in the middle, rn its too close to my head ... in other motion graphic and
    # future edit"): on a split the Studio shows the camera in the bottom half (y 960-1920), so the graphic gets ONE box,
    # centred in the top half with a clear gap above the head, whatever the layout's own box (panel-bottom ran to y 1290,
    # split-top to y 940: both put the piece on the seam, against the head)
    zone = (SPLIT_ZONE_WIDE if WIDE else SPLIT_ZONE) if place["cam"] == "split" else None
    body = body.replace("__ZONE__", f", zone:{json.dumps(zone)}" if zone else "")
    g = VIBE and ((VIBE.get("world") or {}).get("bg") or (VIBE.get("world") or {}).get("room"))
    if g and place["cam"] == "none":      # the whole frame is the vibe's ground (fit.make_opaque leaves a page that has one)
        body = body.replace("</head>", f'<style data-aurai-ground>html,body{{background:{g}!important}}</style></head>', 1)
    elif g and place["cam"] == "split":   # the vibe's board fills the graphic's half; the camera half stays see-through
        board = "left:0;top:0;width:960px;height:1080px" if WIDE else "left:0;top:0;width:1080px;height:960px"
        body = body.replace('<body><div id="stage">', f'<body><div data-vibe-board style="position:absolute;{board};background:{g}"></div><div id="stage">', 1)
    place.update({"in": "rise", "at": 0.35, "dur": 0.5}); meta = {"layout": layout, **({"zone": zone} if zone else {}), **({"vibe": LID[5:], "piece": piece} if VIBE else {})}

elif LID.startswith("gfx:"):
    files = [f for f in E["files"] if f.endswith(".html") and "/graphics/" in f]
    snip = open(files[0], encoding="utf-8").read()
    fn = re.search(r"window\.gfx\.(\w+)\s*=", snip).group(1)
    n = [0]
    def leaf(m):
        txt = m.group(1)
        if not txt.strip(): return m.group(0)
        n[0] += 1; k = f"t{n[0]}"; new = FILL.get(k, H.unescape(txt.strip()))
        fields.append({"id": k, "label": f"Text {n[0]}", "text": new, "max": max(40, len(new) + 10)})
        return ">" + H.escape(new) + "<"
    tag = re.search(r"(<div class=\"clip[\s\S]*?</div>\s*)(?=<script>)", snip)
    clip = re.sub(r">([^<>]+)<", leaf, tag.group(1)) if tag else ""
    clip = re.sub(r'data-start="[^"]*"', 'data-start="0"', re.sub(r'data-duration="[^"]*"', f'data-duration="{LEN}"', clip))
    el_id = re.search(r'class="clip[^"]*"\s+id="([^"]+)"', clip).group(1)
    # the kit is laid out in 1920x1080 composition px: pull anything that would sit off a portrait frame back on it
    vars_ = {"--gfx-accent": ACC, **json.loads(opt("--vars", "{}"))}
    px = lambda k: (lambda m: float(m.group(1)) if m else None)(re.search(re.escape(k) + r":\s*(-?[\d.]+)px", snip))
    gx, gw, gy, gh = px("--gfx-x"), px("--gfx-w"), px("--gfx-y"), px("--gfx-h")
    if gx is not None and "--gfx-x" not in vars_ and gx + (gw or 0) > W: vars_["--gfx-x"] = f"{max(40, (W - (gw or 600)) / 2):.0f}px"
    if gy is not None and "--gfx-y" not in vars_ and gy + (gh or 0) > Hh: vars_["--gfx-y"] = f"{max(40, (Hh - (gh or 300)) / 2):.0f}px"
    clip = re.sub(r'(<div class="clip[^"]*")', r'\1 style="' + ";".join(f"{k}:{v}" for k, v in vars_.items()) + '"', clip, count=1)
    style = re.search(r"<style>[\s\S]*?</style>", snip).group(0); script = re.search(r"<script>[\s\S]*?</script>", snip).group(0)
    body = f"""{style}</head><body><div id="stage">{clip}</div>{script}<script>
{CLOCK}
const tl=gsap.timeline({{paused:true}}); window.gfx.{fn}(tl, document.getElementById({json.dumps(el_id)}), {{at:0.2, duration:LEN-0.2}}); tl.set({{}},{{}},LEN);
run((t)=>tl.seek(t,false), Math.min(1.6, LEN-0.5));__MYREDRAW__
</script></body></html>""".replace("__MYREDRAW__", MY_REDRAW("tl.seek(Math.min(1.6, LEN-0.5),false)"))
    place.update({"in": "fade", "at": 0.2, "dur": 0.35}); meta = {"call": E.get("call"), "vars": E.get("vars")}

elif LID.startswith("look:"):
    text = opt("--text") or FILL.get("text") or ("သင့် စကားလုံးတွေ ဒီမှာ" if MYL else "Your words here")
    my = MYL or bool(re.search(r"[က-႟]", text)); css = E["css_my" if my else "css_en"]
    fam = re.search(r"font-family:'([^']+)'", css).group(1)
    fields.append({"id": "text", "label": "Words", "text": text, "max": 60, "lines": 2})
    gf = "https://fonts.googleapis.com/css2?family=" + fam.replace(" ", "+") + ":wght@400;700;800;900&display=block"
    if my and not MYL:   # Burmese words on an English call: still the local Myanmar fonts, never Google's
        my_fonts.install(f"{OUT}/aura-lib/fonts-my"); HEAD += "\n" + my_fonts.links(families=[fam])
    fontlink = "" if my else f'<link rel="stylesheet" href="{gf}">'   # Burmese: the local my-fonts.css in HEAD
    body = f"""{fontlink}<style>.tl{{position:absolute;left:60px;right:60px;top:{int(Hh*0.30)}px;text-align:center;font-size:{120 if not WIDE else 110}px}}.tl span{{{css}}}</style></head>
<body><div id="stage"><div class="tl"><span id="w" data-in="pop" data-at="0.3" data-dur="0.45">{H.escape(text)}</span></div></div></body></html>"""
    place.update({"y": 0.33, "h": 0.2, "in": "pop", "at": 0.3, "dur": 0.45}); meta = {"font": fam}
else:
    print("only kit:, gfx:, look: and vibe: items make Visuals options"); sys.exit(2)

page = f"{OUT}/{NAME}.html"
open(page, "w", encoding="utf-8").write(HEAD + body)
opt_json = {"html": page, "motion": True, "overlay": True, "label": f"AURAi library: {E['name']}" + (f" ({KE['name']})" if VIBE else ""), "source": "AURAi library",
            "libraryId": LID, "place": place}
if VIBE: opt_json["piece"] = piece
if MYL: opt_json["lang"] = "my"
if fields: opt_json["fields"] = fields
if "--no-thumb" not in a:
    py = os.path.join(os.environ.get("STUDIO_HOME", os.path.expanduser("~/edit-studio")), ".venv/bin/python3")
    py = py if os.access(py, os.X_OK) else "python3"
    thumb = f"{OUT}/{NAME}.png"
    r = subprocess.run([py, f"{PACK}/edit-studio/scripts/visual_thumb.py", page, thumb, "--wait", "2500"] + (["--wide"] if WIDE else []), capture_output=True, text=True)
    if os.path.exists(thumb): opt_json["thumb"] = thumb
    if r.returncode == 1 and "NOT TRANSPARENT" in r.stdout:
        opt_json["overlay"] = False; opt_json["place"]["cam"] = "none"
    elif r.returncode: print("visual_thumb failed: " + (r.stdout + r.stderr).strip()[-300:], file=sys.stderr)
if "--meta" in a: opt_json["meta"] = meta   # for the build only; visuals.json doesn't need it
print(json.dumps(opt_json, ensure_ascii=False, indent=None if "--json" in a else 1))
