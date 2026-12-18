#!/usr/bin/env python3
"""hf_beats.py <beats.json> <out-dir> [--footage <video>] [--len S] [--accent #hex] [--lang en|my]

Writes the HyperFrames code for picked AURAi-library options, the same way a style build would put them in its
composition. beats.json = [{"id": "kit:counter", "t0": 3.0, "t1": 6.0, "fill": {...}, "layout": "full-face", "text": "..."}]
(times on the cut clock; `fill` / `text` = the option's fields after the creator's edits).

  * prints a JSON {head, body, script, files} block to stdout that a build can paste into its own index.html:
      head   = <script>/<style>/<link> lines (gsap, aura-motion.js, aura-kit.js, snippet styles)
      body   = the elements (one wrapper per beat, data-start / data-duration on each)
      script = timeline code: it expects `tl` (the composition's paused GSAP timeline) to exist already. It also shows each
               beat only inside its own slot (hidden before t0, faded out at t1), so the build adds no show/hide of its own.
  The block passes `hyperframes check` as it is (the owner 2026-11-09: the build was spending minutes fixing the same errors every
  time): the timed wrapper (.clip, data-start/duration) is never tweened; the slot's show/hide is on a layer inside it
  (#aura-bN-s, opacity, its hidden start set with gsap.set, not tl.set at 0), and the piece itself is inside that again
  (#aura-bN-in), so the piece's own animation never overlaps the slot fade.
      files  = runtime files copied into <out-dir>/aura-lib (reference them relatively)
  * with --footage it also writes a complete test project in <out-dir> (index.html with that video under the beats,
    hyperframes.json, package.json) that renders on its own: npx --yes hyperframes@0.8.140 render <out-dir>

kit:  mounted with AuraKit.gsapDriver(gsap, tl) on a transparent 1080x1920 stage (the same pieces as the Visuals page)
gfx:  the snippet's markup + its gfx.<name>(tl, el, {at, duration}) call
look: a text element styled with the look's CSS, popped in with GSAP (back.out) and faded out
vibe: {"id": "vibe:<id>", "layout": .., "piece": ..}: the kit piece mounted like kit: but in the vibe's world (AuraVibe.world:
      its cards, type, accent), on the vibe's board in a split layout's graphic half (as its Visuals page shows it)

Burmese (a Myanmar account): --lang my, or "lang": "my" on a beat, or Burmese in a beat's fill / text. A Burmese kit beat starts
from the piece's Burmese sample words (fillMy) under its own fill; a Burmese look beat uses css_my. Whenever any beat is Burmese
the block links the local Myanmar fonts (copied to <out-dir>/aura-lib/fonts-my: the faces under their own names + AURAi's twins
under each Latin name) instead of Google Fonts for those looks. A build with no Burmese beat prints exactly what it did before."""
import json, os, re, shutil, subprocess, sys, html as H

LIB = "@@CLYP_HOME@@/library"
a = sys.argv[1:]
if len(a) < 2 or a[0] in ("-h", "--help"): print(__doc__); sys.exit(0 if a and a[0] in ("-h", "--help") else 2)
opt = lambda k, d=None: a[a.index(k) + 1] if k in a and a.index(k) + 1 < len(a) else d
beats, OUT = json.load(open(a[0])), os.path.abspath(a[1]); ACC = opt("--accent", "#FF7A1A")
MY_RE = re.compile(r"[\u1000-\u109f]")
is_my = lambda b: (b.get("lang") or opt("--lang") or "") == "my" or bool(MY_RE.search(json.dumps(b.get("fill") or {}, ensure_ascii=False) + (b.get("text") or "")))
ANY_MY = any(is_my(b) for b in beats)
_fmy = {}
def fill_my(piece):   # the piece's Burmese sample words from the kit (gated with /burmese)
    if piece not in _fmy:
        _fmy[piece] = json.loads(subprocess.run(["node", "-e", f"globalThis.window=globalThis;require({json.dumps(LIB+'/motion/aura-motion.js')});require({json.dumps(LIB+'/motion/aura-kit.js')});const p=AuraKit.PIECES[{json.dumps(piece)}];console.log(JSON.stringify(p&&p.fillMy||{{}}))"], capture_output=True, text=True).stdout or "{}")
    return _fmy[piece]
idx = {e["id"]: e for e in json.load(open(f"{LIB}/index.json"))["items"]}
os.makedirs(f"{OUT}/aura-lib", exist_ok=True)
for f in ("vendor/gsap.min.js", "aura-motion.js", "aura-kit.js"): shutil.copy2(f"{LIB}/motion/{f}", f"{OUT}/aura-lib/{os.path.basename(f)}")
head = ['<script src="aura-lib/gsap.min.js"></script>', '<script src="aura-lib/aura-motion.js"></script>', '<script src="aura-lib/aura-kit.js"></script>',
        "<style>.aura-beat,.aura-beat-s,.aura-beat-in{position:absolute;left:0;top:0;width:1080px;height:1920px;pointer-events:none;overflow:hidden}</style>"]
if ANY_MY:   # the Myanmar fonts + a preload of the kit's twins and every Burmese look's family (window.__myFonts)
    sys.path.insert(0, os.path.dirname(os.path.abspath(__file__))); import my_fonts; my_fonts.install(f"{OUT}/aura-lib/fonts-my")
    look_fams = [re.search(r"font-family:'([^']+)'", idx[b["id"]]["css_my"]).group(1) for b in beats if b["id"].startswith("look:") and is_my(b) and b["id"] in idx]
    head.insert(3, my_fonts.links(families=look_fams))
def wrap(bid, t0, d, i, inner):   # the timed clip (never tweened) > the slot layer (show/hide) > the piece
    return (f'<div id="{bid}" class="aura-beat clip" data-start="{t0}" data-duration="{d}" data-track-index="{10+i}">'
            f'<div id="{bid}-s" class="aura-beat-s">{inner}</div></div>')
body, script, fonts = [], ["const AK_W = AuraKit.world({accent: %s}); const AK_D = AuraKit.gsapDriver(gsap, tl);" % json.dumps(ACC)], set()
VIBES = sorted({b["id"] for b in beats if b["id"].startswith("vibe:")})
if VIBES:   # a vibe beat: the kit piece in the vibe's world (only when there is one: a build without vibes prints what it did before)
    shutil.copy2(f"{LIB}/motion/aura-vibe.js", f"{OUT}/aura-lib/aura-vibe.js"); head.insert(3, '<script src="aura-lib/aura-vibe.js"></script>')
    VLAYS = json.loads(subprocess.run(["node", "-e", f"globalThis.window=globalThis;require({json.dumps(LIB+'/motion/aura-motion.js')});require({json.dumps(LIB+'/motion/aura-kit.js')});console.log(JSON.stringify(AuraKit.LAYOUTS))"], capture_output=True, text=True).stdout or "{}")
    for k, vid in enumerate(VIBES):
        script.append(f"const AK_V{k} = AuraVibe.world(AuraKit, {{accent: {json.dumps(ACC)}}}, {json.dumps(json.load(open(idx[vid]['vibe'], encoding='utf-8')), ensure_ascii=False)});")
for i, b in enumerate(beats, 1):
    E = idx.get(b["id"]); assert E, "no library item " + b["id"]
    t0, t1 = float(b["t0"]), float(b["t1"]); d = round(t1 - t0, 3); bid = f"aura-b{i}"
    if b["id"].startswith("kit:"):
        lay = b.get("layout") or "full-face"
        body.append(wrap(bid, t0, d, i, f'<div id="{bid}-in" class="aura-beat-in"></div>'))
        fill = {**(E.get("fill") or {}), **(fill_my(b["id"][4:]) if is_my(b) else {}), **(b.get("fill") or {})}
        script.append(f'AuraKit.mount(document.getElementById("{bid}-in"), {{layout: {json.dumps(lay)}, piece: {json.dumps(b["id"][4:])}, fill: {json.dumps(fill, ensure_ascii=False)}, at: {t0 + 0.2}, to: {t1}}}, AK_D, AK_W);')
    elif b["id"].startswith("vibe:"):
        lay = b.get("layout") or (E.get("layouts") or ["keyword"])[0]
        piece = b.get("piece") or (E.get("by_layout") or {}).get(lay)
        assert piece in (E.get("pieces") or []) and lay in (E.get("piece_layouts") or {}).get(piece, []), f"{b['id']}: piece {piece} doesn't go in {lay} in this vibe"
        V = json.load(open(E["vibe"], encoding="utf-8")); g = (V.get("world") or {}).get("bg") or (V.get("world") or {}).get("room")
        face = (VLAYS.get(lay) or {}).get("face")
        under = (f'<div style="position:absolute;left:0;top:0;width:1080px;height:960px;background:{g}"></div>' if g and isinstance(face, list) and face[1] > 0
                 else f'<div style="position:absolute;inset:0;background:{g}"></div>' if g and not face else "")
        body.append(wrap(bid, t0, d, i, f'{under}<div id="{bid}-in" class="aura-beat-in"></div>'))
        KE = idx[f"kit:{piece}"]; beat = next((x for x in V.get("demo") or [] if x.get("piece") == piece), {})
        fill = {**(KE.get("fill") or {}), **(fill_my(piece) if is_my(b) else {}), **((beat.get("fill_my") if is_my(b) else beat.get("fill")) or {}), **(b.get("fill") or {})}
        script.append(f'AuraKit.mount(document.getElementById("{bid}-in"), {{layout: {json.dumps(lay)}, piece: {json.dumps(piece)}, fill: {json.dumps(fill, ensure_ascii=False)}, at: {t0 + 0.2}, to: {t1}}}, AK_D, AK_V{VIBES.index(b["id"])});')
    elif b["id"].startswith("gfx:"):
        snip = open([f for f in E["files"] if f.endswith(".html")][0], encoding="utf-8").read()
        fn = re.search(r"window\.gfx\.(\w+)\s*=", snip).group(1)
        style = re.search(r"<style>[\s\S]*?</style>", snip).group(0); js = re.search(r"<script>([\s\S]*?)</script>", snip).group(1)
        clip = re.search(r"(<div class=\"clip[\s\S]*?</div>\s*)(?=<script>)", snip).group(1)
        n = [0]
        def leaf(m):
            if not m.group(1).strip(): return m.group(0)
            n[0] += 1; return ">" + H.escape((b.get("fill") or {}).get(f"t{n[0]}", H.unescape(m.group(1).strip()))) + "<"
        clip = re.sub(r">([^<>]+)<", leaf, clip)
        clip = re.sub(r'id="[^"]+"', f'id="{bid}-in"', clip, count=1)
        clip = re.sub(r'\s*data-(?:start|duration|track-index)="[^"]*"', "", clip)        # the timing lives on the wrapper
        vars_ = {"--gfx-accent": ACC, **(b.get("vars") or {})}
        clip = re.sub(r'(<div class="clip[^"]*")', r'\1 style="' + ";".join(f"{k}:{v}" for k, v in vars_.items()) + '"', clip, count=1)
        clip = re.sub(r'<div class="clip\b', '<div class="aura-beat-in gfx-root', clip, count=1)   # the piece is the inner layer, not a clip
        if style not in head: head.append(style.replace(".clip", ".gfx-root")); script.insert(0, js.strip())
        body.append(wrap(bid, t0, d, i, clip.strip())); script.append(f'window.gfx.{fn}(tl, document.getElementById("{bid}-in"), {{at: {t0}, duration: {d}}});')
    elif b["id"].startswith("look:"):
        my = is_my(b); text = b.get("text") or ("သင့် စကားလုံးတွေ ဒီမှာ" if my else "Your words here")
        css = E["css_my" if my else "css_en"]
        if not my: fonts.add(re.search(r"font-family:'([^']+)'", css).group(1))   # a Burmese look's faces come from the local my-fonts.css
        body.append(wrap(bid, t0, d, i, f'<div id="{bid}-in" class="aura-beat-in"><div style="position:absolute;left:60px;right:60px;top:560px;text-align:center;font-size:120px"><span id="{bid}w" style="display:inline-block;{H.escape(css, quote=True)}">{H.escape(text)}</span></div></div>'))
        script.append(f'gsap.set("#{bid}w", {{opacity: 0, scale: .6}}); tl.to("#{bid}w", {{opacity: 1, scale: 1, duration: .45, ease: "back.out(2)"}}, {t0 + 0.2});')
    else: sys.exit(f"{b['id']}: only kit:, gfx:, look: and vibe: items go into a build this way")
    # shown only in its own slot (a clip's timing alone doesn't hide it when the build nests it inside another layer)
    script.append(f'gsap.set("#{bid}-s", {{opacity: 0}}); tl.set("#{bid}-s", {{opacity: 1}}, {t0:.3f}); '
                  f'tl.to("#{bid}-s", {{opacity: 0, filter: "blur(10px)", duration: 0.25, ease: "power2.in"}}, {max(t0, t1 - 0.25):.3f});')
if fonts: head.append('<link rel="stylesheet" href="https://fonts.googleapis.com/css2?' + "&".join("family=" + f.replace(" ", "+") + ":wght@400;700;800;900" for f in sorted(fonts)) + '&display=block">')
block = {"head": "\n".join(head), "body": "\n".join(body), "script": "\n".join(script), "files": sorted(os.listdir(f"{OUT}/aura-lib"))}

if opt("--footage"):
    src = os.path.abspath(opt("--footage")); os.makedirs(f"{OUT}/assets", exist_ok=True); ext = os.path.splitext(src)[1]
    shutil.copy2(src, f"{OUT}/assets/footage{ext}")
    L = float(opt("--len") or max(float(b["t1"]) for b in beats))
    page = f"""<!doctype html>
<html lang="en" data-resolution="portrait"><head><meta charset="UTF-8" /><meta name="viewport" content="width=1080, height=1920" />
{block['head']}
<style>*{{margin:0;padding:0;box-sizing:border-box}}html,body{{width:1080px;height:1920px;background:#000;overflow:hidden}}#root{{position:relative;width:1080px;height:1920px;overflow:hidden}}.full{{position:absolute;left:0;top:0;width:1080px;height:1920px;object-fit:cover}}</style>
</head><body>
<div id="root" data-composition-id="main" data-start="0" data-duration="{L}" data-width="1080" data-height="1920">
<video id="bgv" class="full" src="assets/footage{ext}" muted playsinline data-start="0" data-media-start="0" data-duration="{L}" data-track-index="0"></video>
{block['body']}
</div>
<script>
const tl = gsap.timeline({{ paused: true }});
{block['script']}
tl.set({{}}, {{}}, {L});
window.__timelines = window.__timelines || {{}};
window.__timelines["main"] = tl;
</script>
</body></html>
"""
    open(f"{OUT}/index.html", "w", encoding="utf-8").write(page)
    json.dump({"$schema": "https://hyperframes.heygen.com/schema/hyperframes.json", "registry": "https://raw.githubusercontent.com/heygen-com/hyperframes/main/registry",
               "paths": {"blocks": "compositions", "components": "compositions/components", "assets": "assets"}, "media": {"autoProxy": True}}, open(f"{OUT}/hyperframes.json", "w"), indent=2)
    json.dump({"name": "aura-library-test", "private": True, "type": "module"}, open(f"{OUT}/package.json", "w"), indent=2)
print(json.dumps(block, ensure_ascii=False, indent=1))
