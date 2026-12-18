"""Does an option really work where it sits on THIS video? (the owner 2026-11-08 review of raw yap 2)

  - face: a graphic over the camera never covers the face. It sits above the head, under the chin, beside, behind the head
    (the creator cut out on top: place.behind) or the camera moves (split / full stage). The face zone is the Studio's own
    headBox() formula (edit-studio/app/public/studio.js) on faces.json: hairline (y - 0.3h) to chin (y + 1.02h).
  - text: every word stays inside its own shape (a circle, a pill, a card), is never cut off, never leaves the frame, and
    an option doesn't carry a wall of words (WORDS_OVER_CAMERA / WORDS_ON_STAGE visible words at most).
  - full stage (cam "none"): the Studio hides the live camera, so the page gets an opaque ground; otherwise a frozen still
    shows through the motion ("the footage stops").
  - tile: the Studio paints #111 behind a full-frame option (studio.css .vpic), so the thumb is composited with the real
    frame of this moment (the engine's faces.py frame, called read only), the graphic where it really sits: the tile then looks
    like the AURAi Effects gallery. The live player still plays the page over the live camera.
"""
import html as H, json, os, re, shutil, subprocess, tempfile

from . import paths

FACES_PY = f"{paths.ROOT}/.claude/skills/edit-studio/scripts/faces.py"
VISUAL_THUMB = f"{paths.ROOT}/.claude/skills/edit-studio/scripts/visual_thumb.py"
KIT_JS, MOTION_JS = f"{paths.ROOT}/library/motion/aura-kit.js", f"{paths.ROOT}/library/motion/aura-motion.js"
GROUND = "radial-gradient(ellipse 90% 60% at 50% 32%, #2a1c14 0%, #121011 55%, #0b0a0b 100%)"   # the kit's dark glow ground
SPLIT_COVER_MAX = 0.08       # on a split: a card's edge may dip just under the middle, never onto the head
FACE_COVER_MAX = 0.03          # share of the face zone a graphic over the camera may touch (antialiasing, a glow's edge)
WORDS_OVER_CAMERA, WORDS_ON_STAGE = 10, 16
SPILL_PX = 3
# reviewed by eye 2026-11-08 (kit_test stills): the words are meant to run past the frame edge
RUNS_OFF_EDGE = {"brutal-ticker": "a ticker band: its words scroll edge to edge by design",
                 "card-rail": "a rail: the neighbour cards slide past the frame edge by design"}
_LAYOUTS = {}


def studio_py():
    py = os.path.join(os.environ.get("STUDIO_HOME", os.path.expanduser("~/edit-studio")), ".venv/bin/python3")
    return py if os.access(py, os.X_OK) else "python3"


def layouts():
    """aura-kit.js LAYOUTS (read only): {id: {aspect, face, graphic, layer, cutout}}."""
    if not _LAYOUTS:
        js = ('globalThis.window=globalThis;require(%s);require(%s);const L=AuraKit.LAYOUTS,o={};'
              'for(const k in L){const l=L[k];o[k]={aspect:l.aspect,face:l.face,graphic:l.graphic,layer:l.layer,cutout:!!l.cutout}}'
              'console.log(JSON.stringify(o))') % (json.dumps(MOTION_JS), json.dumps(KIT_JS))
        try:
            _LAYOUTS.update(json.loads(subprocess.run(["node", "-e", js], capture_output=True, text=True, timeout=30).stdout or "{}"))
        except (OSError, ValueError, subprocess.TimeoutExpired):
            pass
    return _LAYOUTS


def behind(layout):
    l = layouts().get(layout) or {}
    return l.get("layer") == "behind" or bool(l.get("cutout"))


# ---- the face -------------------------------------------------------------------------------------------------------
def face_zone(project, t0=None, t1=None):
    """{x0, x1, y0, y1} as fractions of the frame, or None when faces.json has nobody. Median box of the main person in the
    slot's window (all boxes when none fall in it), widened like the Studio's headBox()."""
    try:
        F = json.load(open(f"{project}/faces.json"))
    except (OSError, ValueError):
        return None
    people = [p for p in F.get("people") or [] if p.get("boxes")]
    if not people:
        return None
    B = max(people, key=lambda p: p.get("share") or 0)["boxes"]
    win = [b for b in B if t0 is not None and t1 is not None and t0 - 0.3 <= b[0] <= t1 + 0.3] or B
    med = lambda k: sorted(b[k] for b in win)[len(win) // 2]
    x, y, w, h = med(1), med(2), med(3), med(4)
    return {"x0": max(0, x - 0.05 * w), "x1": min(1, x + 1.05 * w), "y0": max(0.0, y - 0.3 * h), "y1": min(1.0, y + 1.02 * h)}


def _alpha(png):
    from PIL import Image
    im = Image.open(png).convert("RGBA")
    return im.getchannel("A"), im.size


def placement(thumb, place, layout, zone):
    """Where the graphic sits relative to the creator: full stage | split | behind head | above head | under chin | beside |
    over face, with the share of the face zone it covers."""
    cam = (place or {}).get("cam", "full")
    if cam == "none":
        return "full stage", 0.0
    if cam in ("split", "splitTop", "panel"):
        # the Studio puts the camera in the bottom half (studio.js: top 50 %, height 50 %); a graphic that reaches down
        # into it lands on the head (a tall panel-bottom card): measured over the head band just under the middle
        if not thumb or not os.path.exists(thumb):
            return "split", 0.0
        a, (W, Hh) = _alpha(thumb)
        if W > Hh:
            return "split", 0.0
        x0, x1 = (int(zone["x0"] * W), int(zone["x1"] * W)) if zone else (W // 4, 3 * W // 4)
        tot = hit = 0
        for yy in range(Hh // 2 + 12, Hh // 2 + int(Hh * 0.3), 6):
            for xx in range(x0, x1, 6):
                tot += 1; hit += a.getpixel((xx, yy)) > 60
        cover = round(hit / max(tot, 1), 3)
        return ("over face" if cover > SPLIT_COVER_MAX else "split"), cover
    if (place or {}).get("behind") or behind(layout):
        return "behind head", 0.0
    if not zone or not thumb or not os.path.exists(thumb):
        return "over the camera", 0.0
    a, (W, Hh) = _alpha(thumb)
    zx0, zx1, zy0, zy1 = int(zone["x0"] * W), int(zone["x1"] * W), int(zone["y0"] * Hh), int(zone["y1"] * Hh)
    step = 6
    tot = hit = 0
    for yy in range(zy0, zy1, step):
        for xx in range(zx0, zx1, step):
            tot += 1; hit += a.getpixel((xx, yy)) > 60
    cover = hit / max(tot, 1)
    bb = a.point(lambda v: 255 if v > 60 else 0).getbbox()
    if cover > FACE_COVER_MAX or not bb:
        return ("over face" if cover > FACE_COVER_MAX else "nothing visible"), round(cover, 3)
    x0, y0, x1, y1 = bb
    if y1 <= zy0 + 0.02 * Hh: return "above head", round(cover, 3)
    if y0 >= zy1 - 0.04 * Hh: return "under chin", round(cover, 3)
    if x0 >= zx1 - 0.02 * W or x1 <= zx0 + 0.02 * W: return "beside", round(cover, 3)
    return "around the face", round(cover, 3)


BOX_SPILL = 0.03    # share of the frame height a piece's soft edge reaches past its layout box (measured 2026-11-09: 30 px of 1080)
SAFE = ("full stage", "split", "behind head", "above head", "under chin", "beside")


_BBOX = {}


def drawn_box(piece, layout):
    """Where a piece really draws in a layout, [x0, y0, x1, y1] page px (tools/kit_test.py --bbox, sample words), or None."""
    if not _BBOX:
        try:
            _BBOX.update(json.load(open(f"{paths.BRAIN}/kit-bbox.json")) or {"": {}})
        except (OSError, ValueError):
            _BBOX[""] = {}
    b = (_BBOX.get(piece) or {}).get(layout)
    return b if b and len(b) == 4 else None


def layout_place(layout, zone, wide=False, piece=None):
    """A cheap pre-check, no page built: (placement, face_ok). With `piece`, where that piece really draws in the layout
    (drawn_box), measured by apply's own rule; otherwise the layout's graphic box in aura-kit.js plus BOX_SPILL."""
    l = layouts().get(layout)
    if not l:
        return "unknown", True
    if l.get("face") is None:
        return "full stage", True
    if behind(layout):
        return "behind head", True
    if l.get("face") != "full" and l["face"][1] > 0:
        return "split", True               # the camera moves down / aside into its own box (cam split)
    # face "full", or a face box at the top (lf-aside): lib_option.py keeps cam "full", so the graphic is over the camera
    W, Hh = (1920, 1080) if (wide or l.get("aspect") == "16:9") else (1080, 1920)
    g = l.get("graphic")
    if not g or not zone:
        return "over the camera", True
    if g[2] >= W * 0.95 and g[3] >= Hh * 0.95:
        return "marks on the frame", True      # frame-ui, two-up, lf-frame: where the marks go decides; build checks the pixels
    d = drawn_box(piece, layout) if piece else None
    if d:                                  # 8 px for the creator's own words running a little bigger than the sample's
        return box_place([(d[0] - 8) / W, (d[1] - 8) / Hh, (d[2] + 8) / W, (d[3] + 8) / Hh], zone)
    m = BOX_SPILL                     # pieces draw shadows and glows just past their box (lf-ears: 30 px under it)
    return box_place([g[0] / W - m * Hh / W, g[1] / Hh - m, (g[0] + g[2]) / W + m * Hh / W, (g[1] + g[3]) / Hh + m], zone)


def box_place(box, zone):
    """(placement, face_ok) for a graphic box [x0, y0, x1, y1] (frame fractions). face_ok uses apply's own rule
    (fit.placement: the graphic may touch at most FACE_COVER_MAX of the face zone), so suggest never offers a box that
    apply then refuses for the face: a box that only grazes the hairline is still named "above head" but fails."""
    x0, y0, x1, y1 = box
    ov = max(0, min(x1, zone["x1"]) - max(x0, zone["x0"])) * max(0, min(y1, zone["y1"]) - max(y0, zone["y0"]))
    ok = ov / max((zone["x1"] - zone["x0"]) * (zone["y1"] - zone["y0"]), 1e-6) <= FACE_COVER_MAX
    if y1 <= zone["y0"] + 0.02: return "above head", ok
    if y0 >= zone["y1"] - 0.04: return "under chin", ok
    if x0 >= zone["x1"] - 0.02 or x1 <= zone["x0"] + 0.02: return "beside", ok
    return ("around the face", True) if ok else ("over face", False)


def look_place(zone, wide=False):
    """A text look (look:*, aura-library lib_option.py) has no layout: its words sit centred across the frame from 30% of
    the height down (.tl: left/right 60 px, top 0.30 H, 110-120 px type, one line at least). (placement, face_ok)."""
    W, Hh = (1920, 1080) if wide else (1080, 1920)
    if not zone:
        return "over the camera", True
    fs = 110 if wide else 120
    return box_place([60 / W, 0.30, (W - 60) / W, 0.30 + 1.3 * fs / Hh], zone)


# ---- the words --------------------------------------------------------------------------------------------------------
QA_HEAD = """<script>window.__qa={errors:[]};addEventListener('error',e=>__qa.errors.push(String(e.message||e.type).slice(0,160)),true);
addEventListener('unhandledrejection',e=>__qa.errors.push('promise: '+String(e.reason).slice(0,160)));</script>"""
QA_TAIL = """<script>addEventListener('load',()=>setTimeout(()=>{const W=innerWidth,H=innerHeight,off=[],spill=[],cut=[],lines=[];let words=0,tn=0;
const vis=el=>{let v=el,op=1;while(v&&v.nodeType===1){const cs=getComputedStyle(v);if(cs.display==='none'||cs.visibility==='hidden')return 0;op*=+cs.opacity;v=v.parentElement;}return op;};
const shapeOf=el=>{for(let v=el;v&&v!==document.body;v=v.parentElement){const cs=getComputedStyle(v),r=v.getBoundingClientRect();
  if(r.width*r.height>W*H*0.6)return null;
  const bg=cs.backgroundColor.match(/[\\d.]+/g),hasBg=(bg&&(bg.length<4||+bg[3]>0.08))&&cs.backgroundColor!=='transparent',
        img=cs.backgroundImage!=='none',bd=parseFloat(cs.borderTopWidth)>0&&cs.borderTopStyle!=='none',rad=parseFloat(cs.borderTopLeftRadius)>0;
  if(hasBg||img||bd||(rad&&(hasBg||bd)))return v;}return null;};
const tw=document.createTreeWalker(document.body,NodeFilter.SHOW_TEXT);let n;
while((n=tw.nextNode())){const t=n.textContent.trim();if(!t)continue;const el=n.parentElement;if(!el||['SCRIPT','STYLE'].includes(el.tagName))continue;
  if(vis(el)<0.05)continue;const rg=document.createRange();rg.selectNodeContents(n);const r=rg.getBoundingClientRect();if(!r.width||!r.height)continue;
  words+=t.split(/\\s+/).length;const lab=t.slice(0,40);tn++;for(const L of rg.getClientRects()){if(L.width>2&&L.height>2)lines.push([Math.round(L.left),Math.round(L.top),Math.round(L.right),Math.round(L.bottom),tn,lab]);}
  if(r.left<-4||r.top<-4||r.right>W+4||r.bottom>H+4)off.push(lab);
  let clip=null;for(let v=el;v&&v!==document.body;v=v.parentElement){const cs=getComputedStyle(v);if(cs.overflow!=='visible'||cs.overflowX!=='visible'||cs.textOverflow==='ellipsis'){clip=v;break;}}
  if(clip){const c=clip.getBoundingClientRect();if(r.right<=c.left+1||r.left>=c.right-1||r.bottom<=c.top+1||r.top>=c.bottom-1){words-=t.split(/\\s+/).length;
    if(c.height>r.height*1.6&&c.width>r.width*0.5)cut.push(lab+' (hidden: no room in its box)');continue;}}
  const sh=shapeOf(el);if(sh){const s=sh.getBoundingClientRect(),P=SPILL,cs=getComputedStyle(sh),rr=cs.borderTopLeftRadius,rad=Math.min(rr.endsWith('%')?parseFloat(rr)/100*Math.min(s.width,s.height):parseFloat(rr)||0,s.width/2,s.height/2);
    const inside=(x,y)=>{if(x<s.left-P||x>s.right+P||y<s.top-P||y>s.bottom+P)return false;const cx=Math.min(Math.max(x,s.left+rad),s.right-rad),cy=Math.min(Math.max(y,s.top+rad),s.bottom-rad);return Math.hypot(x-cx,y-cy)<=rad+P;};
    let bad=false;for(const L of rg.getClientRects()){if(!L.width)continue;const iy=L.height*0.25,ix=Math.min(L.width*0.06,10),my=(L.top+L.bottom)/2;
      if(![[L.left+ix,L.top+iy],[L.right-ix,L.top+iy],[L.left+ix,L.bottom-iy],[L.right-ix,L.bottom-iy],[L.left+2,my],[L.right-2,my]].every(([x,y])=>inside(x,y)))bad=true;}
    if(bad)spill.push(lab);}
  if(clip){const cs=getComputedStyle(clip),s=clip.getBoundingClientRect(),vy=Math.max(2,r.height*0.22);
    if(r.right>s.right+2||r.left<s.left-2||r.bottom>s.bottom+vy||r.top<s.top-vy||cs.textOverflow==='ellipsis'&&clip.scrollWidth>clip.clientWidth+1)cut.push(lab);}}
lines.length=0;tn=0;for(const el of document.body.querySelectorAll('*')){const cs=getComputedStyle(el);if(cs.rotate&&cs.rotate!=='none')el.style.rotate='none';const m=cs.transform.match(/matrix\\(([^)]+)\\)/);if(m){const [a,b,c,d,e,f]=m[1].split(',').map(Number);if(Math.abs(b)>1e-3||Math.abs(c)>1e-3)el.style.transform=`matrix(${Math.hypot(a,b)},0,0,${Math.hypot(c,d)},${e},${f})`;}}{const tw2=document.createTreeWalker(document.body,NodeFilter.SHOW_TEXT);let n2;while((n2=tw2.nextNode())){const t=n2.textContent.trim();if(!t)continue;const el=n2.parentElement;if(!el||['SCRIPT','STYLE'].includes(el.tagName)||vis(el)<0.05)continue;const rg=document.createRange();rg.selectNodeContents(n2);tn++;for(const L of rg.getClientRects()){if(L.width>2&&L.height>2)lines.push([Math.round(L.left),Math.round(L.top),Math.round(L.right),Math.round(L.bottom),tn,t.slice(0,40)]);}}}
const boxed=[];{const fr=[...document.body.querySelectorAll('*')].filter(e=>{const c=getComputedStyle(e);return parseFloat(c.borderTopWidth)>0&&c.borderTopStyle!=='none'&&parseFloat(c.borderLeftWidth)>0&&vis(e)>0.05;}).map(e=>e.getBoundingClientRect()).filter(r=>r.width>40&&r.height>40&&r.width*r.height<W*H*0.6);for(const l of lines){const cx=(l[0]+l[2])/2,cy=(l[1]+l[3])/2,ih=(l[3]-l[1])*0.25;for(const r of fr){if(cx>r.left&&cx<r.right&&cy>r.top&&cy<r.bottom&&(l[0]<r.left-6||l[2]>r.right+6||l[1]+ih<r.top-4||l[3]-ih>r.bottom+4)){boxed.push(l[5]);break;}}}}
const pre=document.createElement('pre');pre.id='__qa_out';pre.textContent=JSON.stringify({errors:__qa.errors,off:off.slice(0,5),spill:spill.slice(0,5),cut:cut.slice(0,5),words,lines:lines.slice(0,400),boxed:boxed.slice(0,5)});document.body.appendChild(pre);},1500));</script>"""
STILL_RX = [re.compile(r"Math\.min\(LEN\*0\.62, 2\.6\)"), re.compile(r"(STILL=)[\d.]+")]


def chrome():
    import glob
    if os.path.isfile(os.environ.get("HYPERFRAMES_BROWSER_PATH") or ""):   # Clyp's own Chrome (Windows)
        return os.environ["HYPERFRAMES_BROWSER_PATH"]
    for f in sorted(glob.glob(os.path.expanduser("~/.cache/hyperframes/chrome/**/chrome-headless-shell"), recursive=True), reverse=True):
        if os.path.isfile(f):
            return f
    return "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"


def qa(page, wide=False, at=None):
    """Open the page as the thumb does (its still), or held at `at` seconds, with a checker: script errors, text off the
    frame, text spilling out of its shape, text cut off, and the number of visible words."""
    src = open(page, encoding="utf-8").read()
    if at is not None:
        src = STILL_RX[0].sub(str(float(at)), src, count=1)
        src = STILL_RX[1].sub(lambda m: m.group(1) + str(float(at)), src, count=1)
    src = re.sub(r"(<head[^>]*>)", lambda m: m.group(1) + QA_HEAD, src, count=1) if "<head" in src else QA_HEAD + src
    tail = QA_TAIL.replace("SPILL", str(SPILL_PX))
    src = src.replace("</body>", tail + "</body>") if "</body>" in src else src + tail
    q = page[:-5] + f"__qa{os.getpid()}.html"
    open(q, "w", encoding="utf-8").write(src)
    ud = tempfile.mkdtemp(prefix="fitqa-")
    ch = chrome()
    try:
        r = subprocess.run([ch, "--headless" if "headless-shell" in ch else "--headless=new", "--disable-gpu", "--no-first-run",
                            "--use-mock-keychain", f"--user-data-dir={ud}", "--allow-file-access-from-files",
                            "--window-size=1920,1080" if wide else "--window-size=1080,1920",
                            "--virtual-time-budget=4000", "--dump-dom", __import__("pathlib").Path(q).resolve().as_uri()], capture_output=True, text=True, timeout=90)
        m = re.search(r'<pre id="__qa_out">(.*?)</pre>', r.stdout, re.S)
        return json.loads(H.unescape(m.group(1))) if m else {"errors": ["checker never ran (page hung or broke before load)"],
                                                              "off": [], "spill": [], "cut": [], "words": 0}
    except subprocess.TimeoutExpired:
        return {"errors": ["page hung (90 s)"], "off": [], "spill": [], "cut": [], "words": 0}
    finally:
        shutil.rmtree(ud, ignore_errors=True)
        os.path.exists(q) and os.remove(q)


def overlaps(lines, share=0.2):
    """The first two pieces of text (different text runs) whose lines cover each other by more than `share` of the smaller
    line: words drawn on words (the owner 2026-11-08: "avoid those text overlap error")."""
    # a line box is the font's whole content area (ascenders to descenders): tight line spacing makes those touch while the
    # letters don't, so each line is judged on its middle (the x-height band, 22% trimmed off the top and the bottom)
    lines = [[l[0], l[1] + 0.22 * (l[3] - l[1]), l[2], l[3] - 0.22 * (l[3] - l[1]), l[4], l[5]] for l in lines]
    for i, a in enumerate(lines):
        for b in lines[i + 1:]:
            if a[4] == b[4]:
                continue
            w = min(a[2], b[2]) - max(a[0], b[0]); h = min(a[3], b[3]) - max(a[1], b[1])
            if w > 2 and h > 2 and w * h > share * min((a[2] - a[0]) * (a[3] - a[1]), (b[2] - b[0]) * (b[3] - b[1])):
                return a[5], b[5]
    return None


def in_zone(lines, z):
    """The first text line inside zone z {x0, y0, x1, y1} (px of the page), by more than a quarter of its height."""
    for l in lines:
        w = min(l[2], z["x1"]) - max(l[0], z["x0"]); h = min(l[3], z["y1"]) - max(l[1], z["y0"])
        if w > 4 and h > 0.25 * (l[3] - l[1]):
            return l[5]
    return None


def caption_zone(project, layout, wide):
    """Where the captions sit on this project for a slot of this layout, as a zone in page px: from the creator's look
    (choices.json look.pos / capByLayout, else the Studio's autoPos), with room for two lines of caption."""
    C = json.load(open(os.path.join(project, "choices.json"))) if os.path.exists(os.path.join(project, "choices.json")) else {}
    L = C.get("look") or {}
    key = "split" if layout == "split" else "full"
    cands = [(L.get("capByLayout") or {}).get(key), (L.get("pos") or {}).get(key), (L.get("autoPos") or {}).get(key)]
    pos = next((c for c in cands if isinstance(c, dict) and ("y" in c or "x" in c)), {})   # capByLayout may hold a caption style name
    W, H = (1920, 1080) if wide else (1080, 1920)
    x = float(pos.get("x", 0.25 if (wide and key == "split") else 0.5)); y = float(pos.get("y", 0.7 if wide else 0.62))
    half_w = (0.22 if (wide and key == "split") else (0.3 if wide else 0.42)) * W
    half_h = (0.075 if wide else 0.045) * H
    return {"x0": x * W - half_w, "x1": x * W + half_w, "y0": y * H - half_h, "y1": y * H + half_h, "why": f"{key} captions at y {y:.2f}"}


def text_problems(page, wide=False, length=4.2, cam="full", runs_off_edge=False, keep_clear=None):
    """Problems with the words. Script errors and words off the frame count at either moment (the still, the end of the
    animation); spilling and cut-off words are judged on the finished state, the moment that shows the most words (a word
    mid-roll or mid-reveal at the still isn't a fault; a piece that fades out at the end is judged at its still)."""
    qs = [qa(page, wide, None), qa(page, wide, max(0.5, length - 0.15))]
    fin = max(reversed(qs), key=lambda q: q.get("words") or 0)
    out, words = [], fin.get("words") or 0
    for q in qs:
        if q["errors"]:
            out.append("script error: " + q["errors"][0])
        if q.get("off") and not runs_off_edge:
            out.append(f"'{q['off'][0]}' runs off the frame")
    if fin.get("spill"):
        out.append(f"'{fin['spill'][0]}' spills out of its shape: shorten the words")
    if fin.get("cut") and not runs_off_edge:
        out.append(f"'{fin['cut'][0]}' is cut off: shorten the words")
    if fin.get("boxed"):
        out.append(f"'{fin['boxed'][0]}' runs over the edge of the frame drawn round it: shorten the words")
    ov = overlaps(fin.get("lines") or [])
    if ov:
        out.append(f"'{ov[0]}' and '{ov[1]}' sit on top of each other: move one or shorten the words")
    for z in keep_clear or []:
        hit = in_zone(fin.get("lines") or [], z)
        if hit:
            out.append(f"'{hit}' is where the captions go ({z.get('why', 'caption band')}): keep that band clear, move it up or shorten it")
            break
    limit = WORDS_OVER_CAMERA if cam == "full" else WORDS_ON_STAGE
    if words > limit:
        out.append(f"{words} words on screen (at most {limit} here): too much text, keep only the words that carry the line")
    return list(dict.fromkeys(out)), words


# ---- full stage and the tile -------------------------------------------------------------------------------------------
def make_opaque(page):
    """A full-stage page (cam "none") gets the kit's dark ground, so nothing frozen shows through it."""
    src = open(page, encoding="utf-8").read()
    if "data-aurai-ground" in src:
        return
    css = f'<style data-aurai-ground>html,body{{background:{GROUND}!important}}</style>'
    src = src.replace("</head>", css + "</head>", 1) if "</head>" in src else css + src
    open(page, "w", encoding="utf-8").write(src)


def snap(page, out_png, wide=False):
    """The page's finished still through the pack's visual_thumb.py (exit 1 = it painted over everything: fine here)."""
    r = subprocess.run([studio_py(), VISUAL_THUMB, page, out_png, "--wait", "2500"] + (["--wide"] if wide else []),
                       capture_output=True, text=True, timeout=150)
    return os.path.exists(out_png) and (r.returncode == 0 or "NOT TRANSPARENT" in r.stdout)


def cam_layer(wide=False):
    """The camera layer a graphic really sits over. A 9:16 edit: faces.py's 1080x1920 "full" layer. A 16:9 edit: "source",
    the cut's own 16:9 picture (the vertical face crop, cover-scaled to 1920x1080, blew the head up across the frame:
    behind-head graphics read as ~60% hidden and tiles put graphics on the forehead). faces.json boxes are fractions of
    the source picture too, so the face zone and this frame line up."""
    return "source" if wide else "full"


def frame(project, t, layer="full", fg=False):
    """A frame of this moment from the engine's faces.py (read only): layer "full" (1080x1920), "split" or "source" (the cut's
    own shape: what a 16:9 edit shows), cached per layer in <project>/visuals/brain/frames/."""
    d = f"{project}/visuals/brain/frames"
    os.makedirs(d, exist_ok=True)
    jpg = f"{d}/{layer}_{int(round(t * 1000))}.jpg"
    png = jpg[:-4] + "_fg.png"
    if not os.path.exists(jpg) or (fg and not os.path.exists(png)):
        subprocess.run([studio_py(), FACES_PY, "frame", project, f"{t:.3f}", jpg, "--layer", layer] + (["--fg", png] if fg else []),
                       capture_output=True, text=True, timeout=120)
    return (jpg if os.path.exists(jpg) else None), (png if fg and os.path.exists(png) else None)


HIDDEN_MAX = 0.35   # share of a behind-head graphic's worst line the creator's cut-out may hide (the depth is the point; unreadable isn't)


def hidden_share(project, t, thumb, wide=False):
    """How much of a behind-head graphic the person in front hides: the share of its visible pixels under the cut-out
    (the engine's faces.py frame --fg, read only). None when no cut-out could be made."""
    from PIL import Image
    if not thumb or not os.path.exists(thumb):
        return None
    return _hidden(project, t, Image.open(thumb).convert("RGBA").getchannel("A"), wide)


def _hidden(project, t, alpha, wide=False):
    """hidden_share on an alpha mask of the graphic (the built thumb, or a layout's box for suggest's pre-check)."""
    from PIL import Image
    _, fgp = frame(project, t, cam_layer(wide), fg=True)
    if not fgp:
        return None
    W, Hh = (1920, 1080) if wide else (1080, 1920)
    g = alpha.resize((W // 4, Hh // 4))
    fg = Image.open(fgp).convert("RGBA")
    s = max(W / fg.width, Hh / fg.height)
    fg = fg.resize((int(fg.width * s + 0.5), int(fg.height * s + 0.5)))
    fg = fg.crop(((fg.width - W) // 2, (fg.height - Hh) // 2, (fg.width - W) // 2 + W, (fg.height - Hh) // 2 + Hh)).resize((W // 4, Hh // 4)).getchannel("A")
    gp, fp = g.load(), fg.load()
    vis = [[gp[x, y] > 60 for x in range(g.width)] for y in range(g.height)]
    tot = sum(map(sum, vis))
    if not tot:
        return 0.0
    # the graphic's pieces: bands of rows with something in them (its lines), each cut into blocks where a column gap
    # splits it (two cards side by side). The worst-hidden block decides, so one word or one card lost behind the head
    # ("DIS...TE", the "Buyers" card of a stat pair) counts even when the rest of the graphic is clear
    worst, y = 0.0, 0
    while y < g.height:
        if not any(vis[y]):
            y += 1; continue
        y1 = y
        while y1 < g.height and any(vis[y1]):
            y1 += 1
        cols = [any(gp[x, yy] > 160 for yy in range(y, y1)) for x in range(g.width)]   # solid only: a soft shadow doesn't join two cards
        x = 0
        while x < g.width:
            if not cols[x]:
                x += 1; continue
            x1, gap = x, 0
            while x1 < g.width and gap < 4:          # a gap of 4+ empty columns (16 px) ends a block
                gap = 0 if cols[x1] else gap + 1; x1 += 1
            v = h = 0
            for yy in range(y, y1):
                for xx in range(x, x1):
                    if vis[yy][xx]:
                        v += 1; h += fp[xx, yy] > 128
            if v >= 0.04 * tot:
                worst = max(worst, h / v)
            x = x1
        y = y1
    return round(worst, 3)


KIT_MASKS = f"{paths.BRAIN}/kit-masks"   # <piece>__<layout>.png: what a piece draws in a behind layout (tools/kit_test.py)
HIDDEN_PRECHECK = 0.30                  # suggest's bar, under HIDDEN_MAX: the creator's real words run a little longer or shorter


WORD_HIDDEN_MAX = 0.4   # a line of words more than this much under the creator's cut-out is a word lost behind the head


def _fg_cover(project, t, wide):
    from PIL import Image
    _, fgp = frame(project, t, cam_layer(wide), fg=True)
    if not fgp:
        return None
    W, Hh = (1920, 1080) if wide else (1080, 1920)
    fg = Image.open(fgp).convert("RGBA")
    s = max(W / fg.width, Hh / fg.height)
    fg = fg.resize((int(fg.width * s + 0.5), int(fg.height * s + 0.5)))
    return fg.crop(((fg.width - W) // 2, (fg.height - Hh) // 2, (fg.width - W) // 2 + W, (fg.height - Hh) // 2 + Hh)).getchannel("A")


def words_hidden(project, t, lines, wide=False):
    """The first line of words (fit.qa lines, page px) the creator's cut-out hides by more than WORD_HIDDEN_MAX, as
    (words, share), or None. A behind-head graphic's panel may sit behind the head; its words may not."""
    fg = _fg_cover(project, t, wide) if lines else None
    if fg is None:
        return None
    for l in lines:
        x0, y0, x1, y1 = [int(v) for v in l[:4]]
        xs, ys = range(max(0, x0), min(fg.width, x1), 4), range(max(0, y0), min(fg.height, y1), 4)
        if not xs or not ys:
            continue
        col = [sum(fg.getpixel((x, y)) > 128 for y in ys) / len(ys) > 0.5 for x in xs]
        sh = sum(col) / len(col)
        # a whole word can vanish in a line that is mostly clear ("GOING TO P..T", 2026-11-10): the hidden stretch is
        # judged against the line's average word width too
        per_word = (x1 - x0) / max(1, len(str(l[5]).split()))
        if sh > WORD_HIDDEN_MAX or sum(col) * 4 >= 0.5 * per_word:
            return l[5], round(sh, 2)
    return None


def layout_hidden(project, t, layout, wide=False, piece=None):
    """suggest's pre-check for a behind-head layout, before any page is built: the same hidden_share measure apply runs,
    over this video's real cut-out at t, on what the piece draws there (its kit_test mask, sample words) or, without one,
    the layout's graphic box (aura-kit.js). None when it can't be measured."""
    from PIL import Image, ImageDraw
    W, Hh = (1920, 1080) if wide else (1080, 1920)
    mp = f"{KIT_MASKS}/{piece}__{layout}.png" if piece else None
    if mp and os.path.exists(mp):
        try:      # the piece's sample words: one lost behind this head fails the layout like apply would
            lines = json.load(open(mp[:-4] + ".json")).get("lines") or []
        except (OSError, ValueError):
            lines = []
        if words_hidden(project, t, lines, wide):
            return 1.0
        return _hidden(project, t, Image.open(mp).convert("L"), wide)
    g = (layouts().get(layout) or {}).get("graphic")
    if not g:
        return None
    a = Image.new("L", (W, Hh), 0)
    ImageDraw.Draw(a).rectangle([g[0], g[1], g[0] + g[2], g[1] + g[3]], fill=255)
    return _hidden(project, t, a, wide)


def save_mask(thumb, piece, layout, lines=None):
    """kit_test.py: keep what a piece draws in a behind layout (its alpha, a quarter size, and its word lines) for layout_hidden."""
    from PIL import Image
    os.makedirs(KIT_MASKS, exist_ok=True)
    json.dump({"lines": lines or []}, open(f"{KIT_MASKS}/{piece}__{layout}.json", "w"))
    a = Image.open(thumb).convert("RGBA").getchannel("A")
    a.resize((a.width // 4, a.height // 4)).save(f"{KIT_MASKS}/{piece}__{layout}.png", optimize=True)


def composite_tile(project, t, thumb, place, out_png, wide=False):
    """The tile the creator sees: the graphic over the real frame, where it really goes. Returns out_png or None."""
    from PIL import Image
    if not thumb or not os.path.exists(thumb):
        return None
    W, Hh = (1920, 1080) if wide else (1080, 1920)
    g = Image.open(thumb).convert("RGBA").resize((W, Hh))
    cam = (place or {}).get("cam", "full")

    def cover(path, w, h):
        im = Image.open(path).convert("RGBA"); s = max(w / im.width, h / im.height)
        im = im.resize((int(im.width * s + 0.5), int(im.height * s + 0.5)))
        return im.crop(((im.width - w) // 2, (im.height - h) // 2, (im.width - w) // 2 + w, (im.height - h) // 2 + h))

    base = Image.new("RGBA", (W, Hh), (14, 12, 13, 255))
    if cam == "full":
        jpg, fgp = frame(project, t, cam_layer(wide), fg=bool(place.get("behind")))
        if not jpg:
            return None
        base.alpha_composite(cover(jpg, W, Hh))
        base.alpha_composite(g)
        if fgp:
            base.alpha_composite(cover(fgp, W, Hh))
    elif cam in ("split", "splitTop", "panel") and wide:
        # a 16:9 split: the Studio's wide split puts the camera in the right half (lib_option.py SPLIT_ZONE_WIDE keeps the
        # graphic left), so the tile shows the real 16:9 picture cropped round the face in that half
        jpg, _ = frame(project, t, "source")
        if not jpg:
            return None
        im = Image.open(jpg).convert("RGBA"); z = face_zone(project, t, t)
        s = Hh / im.height; im = im.resize((int(im.width * s + 0.5), Hh))
        cx = int(((z["x0"] + z["x1"]) / 2 if z else 0.5) * im.width)
        x0 = max(0, min(im.width - W // 2, cx - W // 4))
        base.alpha_composite(im.crop((x0, 0, x0 + W // 2, Hh)), (W // 2, 0))
        base.alpha_composite(g)
    elif cam == "split" and not wide:
        jpg, _ = frame(project, t, "split")
        if not jpg:
            return None
        base.alpha_composite(cover(jpg, W, Hh // 2), (0, Hh // 2))
        base.alpha_composite(g)
    else:
        base.alpha_composite(g)
    base.convert("RGB").save(out_png, quality=90)
    return out_png
