#!/usr/bin/env python3
"""custom_scenes.py: an animation made for one line, in ANY template (the owner 2026-11-20: "it should have the ability to go and
search and use new painting / create new motion / animation base on the conxtext and also not just limited to a set library"
... "Yes, all templates").

A template's own scenes are a fixed set. When a line's meaning is a movement none of them can show (a jar filling as he says
"more", a clock running down, a path that splits), Claude writes the animation for that line and lists it in the project's
custom-scenes.json:

    {"scenes": [{"id": "cs1", "t0": 27.57, "t1": 30.15,
                 "means": "step back from the rush for a while",
                 "what":  "shows restless lines going still as he says 'slow down', then fading on 'away from the noise'",
                 "html": "custom/cs1.html", "js": "custom/cs1.js",
                 "box": [0, 0, 1, 1], "ground": "none", "z": 40}]}

  t0, t1   the stretch on the edit's clock (the composition's own seconds)
  means    what the line means in the whole video (the meaning brief, asset-search 0) - required
  what     what the motion shows for which words ("shows <what> for '<word>'") - required
  html/js  files in the project folder (or the code itself): the scene's elements and its GSAP moves on `tl`
  box      where it sits, as fractions of the frame [x, y, w, h] (default the whole frame)
  ground   none (default, over the footage) | a colour #rrggbb (a full ground under the drawing)
  z        stacking (default 40); lower it when the template's captions must sit on top

Tokens in html / js (filled here):
  $ID       the scene id: every element id starts with it ($ID-ball); other ids are refused
  $A $B $D  start, end, length in seconds;  @{word}  the time that word is said inside the stretch
  $W $H     the frame size in px;  {{asset:<path in the project>}}  a picture, copied next to the composition
  replaces the template's own pieces (element ids) this scene takes the place of: switched off for its stretch, so the
           scene is the line's one picture. Better still, drop the template's own visual for that line from its plan
           (the beat goes to the face) so the Studio's timeline shows the custom scene there.
  style_rules  the template's own rules this scene follows (required), read from its SKILL.md "The style" first
Style: it is still that template's edit (the owner 2026-11-20: "has to make sure its alling with the temaple style rule"). Its
fonts, its colours (the page's own, or the footage's palette.json), its way in and out, its caption place, its Never list.
The build reads the template's look from its own page and flags OFF-PALETTE, OFF-STYLE FONT, OFF-STYLE MOTION (bounce,
elastic, back, scale-pop), WORDS IN THE SCENE and NO STYLE RULES.
Rules: everything moves on the paused timeline only (no Math.random, Date, timers, requestAnimationFrame: the render seeks
frame by frame), nothing moves outside $A..$B, the template's captions stay the words (never write the line again),
colours come from the footage / the template's own palette, and text never covers the face.

    custom_scenes.py <project>                 put every scene into the composition behind the preview (live_graphics.py
                                               runs this after every build, and when the app opens the project)
    custom_scenes.py check <project>           the checks only
    custom_scenes.py page <project> <id> <out> a standalone page of one scene (its ground, the frame size), for templates
                                               with no HyperFrames page: render it (npx --yes hyperframes@0.8.140 render
                                               <out> -o <out>/scene.mp4) and cut it in as that line's clip
"""
import json, os, re, shutil, sys

HERE = os.path.dirname(os.path.abspath(__file__))
A0, Z0 = "<!-- clyp-custom-scenes", "<!-- /clyp-custom-scenes -->"
BLOCK = re.compile(re.escape(A0) + r".*?" + re.escape(Z0) + r"\n?", re.S)
UNSAFE = re.compile(r"Math\.random|Date\.now|new Date|setTimeout|setInterval|requestAnimationFrame|performance\.now|fetch\(")
OKID = re.compile(r"^[A-Za-z][A-Za-z0-9_-]{0,40}$")


def rd(f, d=None):
    try:
        with open(f, encoding="utf-8") as fh:
            return json.load(fh)
    except Exception:
        return d


def _norm(w):
    return re.sub(r"[^\w']", "", str(w).lower())


def words(P, d=None):
    """[(start, end, word)] on the edit's clock: the composition's own words.json, else the Studio cut's words"""
    for f in ([os.path.join(d, "words.json")] if d else []) + [os.path.join(P, "work", "cut_words.json")]:
        w = rd(f)
        if isinstance(w, list) and w:
            out = []
            for x in w:
                if isinstance(x, (list, tuple)) and len(x) >= 3:
                    out.append((float(x[0]), float(x[1]), str(x[2])))
                elif isinstance(x, dict) and "s" in x:
                    out.append((float(x["s"]), float(x.get("e", x["s"])), str(x.get("w", ""))))
            if out:
                return out
    return []


def frame(d):
    """the composition's size from its root element"""
    try:
        h = open(os.path.join(d, "index.html"), encoding="utf-8").read()
        m = re.search(r'data-composition-id="main"[^>]*', h)
        if m:
            w = re.search(r'data-width="(\d+)"', m.group(0)); hh = re.search(r'data-height="(\d+)"', m.group(0))
            if w and hh:
                return int(w.group(1)), int(hh.group(1))
    except OSError:
        pass
    return 1080, 1920


def code(P, v):
    if isinstance(v, str) and v.strip() and "\n" not in v and v.strip().endswith((".html", ".js")):
        f = os.path.join(P, v.strip())
        return (open(f, encoding="utf-8").read(), None) if os.path.exists(f) else ("", f"{v} is not in the project folder")
    return (v or "", None)


def fill(P, d, sc, W, H, WD, warn):
    sid, a, b = sc["id"], float(sc["t0"]), float(sc["t1"])

    def at(m):
        k = _norm(m.group(1))
        t = next((s for s, e, w in WD if a - 0.05 <= s < b and _norm(w) == k), None)
        if t is None:
            warn.append(f"{sid}: times a move on '{m.group(1)}', which is not said inside {a:.2f}-{b:.2f}")
            t = a
        return f"{t:.4f}"

    def asset(m):
        src = os.path.join(P, m.group(1).strip())
        if not os.path.exists(src):
            warn.append(f"{sid}: asset {m.group(1)} is not in the project folder"); return m.group(1)
        if not d:
            return __import__("pathlib").Path(src).resolve().as_uri()
        os.makedirs(os.path.join(d, "custom-assets"), exist_ok=True)
        dst = os.path.join(d, "custom-assets", os.path.basename(src))
        if not os.path.exists(dst) or os.path.getmtime(dst) < os.path.getmtime(src):
            shutil.copy2(src, dst)
        return "custom-assets/" + os.path.basename(src)

    out = []
    for key in ("html", "js"):
        s, err = code(P, sc.get(key))
        if err:
            warn.append(f"{sid}: {err}")
        s = re.sub(r"@\{([^}]+)\}", at, s)
        s = re.sub(r"\{\{asset:([^}]+)\}\}", asset, s)
        for k, v in (("$ID", sid), ("$A", f"{a:.4f}"), ("$B", f"{b:.4f}"), ("$D", f"{b - a:.4f}"), ("$W", str(W)), ("$H", str(H))):
            s = s.replace(k, v)
        out.append(s)
    return out


HEX = re.compile(r"#[0-9A-Fa-f]{6}\b")
FAM = re.compile(r"font-family\s*:\s*([^;\"}]+)", re.I)
OFF_EASE = re.compile(r"ease\s*:\s*['\"](bounce|elastic|back)[^'\"]*['\"]|\bscale\s*:\s*0(\.0*)?\s*[,}]", re.I)
GENERIC_FONT = {"sans-serif", "serif", "monospace", "system-ui", "inherit", "cursive"}


def look_of(P, d, page_html):
    """the template's own look, read from what it built: its colours (page + the footage's palette.json) and its fonts"""
    cols = {c.lower() for c in HEX.findall(page_html)}
    for f in [os.path.join(x, n) for x in (P, d) if x for n in ("palette.json", "colours.json")]:
        pj = rd(f)
        if isinstance(pj, dict):
            cols |= {c.lower() for c in HEX.findall(json.dumps(pj))}
    fams = set()
    for m in FAM.finditer(page_html):
        fams |= {x.strip().strip("'\"").lower() for x in m.group(1).split(",")}
    fams |= {m.lower() for m in re.findall(r"font-family\s*:\s*\"([^\"]+)\"", page_html)}
    return {"colours": cols, "fonts": fams - GENERIC_FONT}


def style_checks(sc, html, js, look, warn):
    """a scene made for a line still follows the template's style rules (the owner 2026-11-20: "has to make sure its alling
    with the temaple style rule"): its own fonts, its own colours (or the footage's), its kind of motion"""
    sid = sc.get("id", "?")
    if not sc.get("style_rules"):
        warn.append(f"NO STYLE RULES: {sid} must list the template's own rules it follows (read its SKILL.md 'The style': "
                    "fonts, colours, how things move in and out, caption place, its Never list)")
    if look:
        off = sorted({c.lower() for c in HEX.findall(html + js)} - look["colours"])
        if off:
            warn.append(f"OFF-PALETTE: {sid} uses {', '.join(off[:5])}, a colour this template's page and the footage's palette "
                        "don't use; take it from the page (its accent, grounds, caption colour) or palette.json")
        fams = set()
        for m in FAM.finditer(html + js):
            fams |= {x.strip().strip("'\"").lower() for x in m.group(1).split(",")}
        offf = sorted(fams - GENERIC_FONT - look["fonts"])
        if offf:
            warn.append(f"OFF-STYLE FONT: {sid} uses {', '.join(offf)}; this template's fonts are {', '.join(sorted(look['fonts'])[:6]) or 'none found'}")
    m = OFF_EASE.search(js)
    if m:
        warn.append(f"OFF-STYLE MOTION: {sid} uses '{m.group(0)}' (a bounce, elastic, back-ease or scale-pop): the templates move "
                    "with calm eases; use the template's own way in and out")
    txt = re.sub(r"<[^>]+>", " ", re.sub(r"<(script|style)[^>]*>.*?</\1>", " ", html, flags=re.S))
    if len(re.findall(r"[A-Za-z\u1000-\u109F]{2,}", txt)) > 3:
        warn.append(f"WORDS IN THE SCENE: {sid} writes words of its own; the template's captions are the words. A label "
                    "follows the template's text rules (its fonts, sizes, places) and never repeats the caption")


def checks(P, sc, html, js, raw_js, warn):
    sid = sc.get("id", "?")
    if not (sc.get("means") or "").strip():
        warn.append(f"NO MEANING: {sid} has no 'means'. Write what the line means in the whole video before animating it")
    if not (sc.get("what") or "").strip():
        warn.append(f"NO WHAT: {sid} must say what its motion shows for which words")
    elif re.search(r"\b(looks? (nice|good|cool)|for variety|variety|fill(s|ing)? (the )?(gap|space|time)|random|mood|vibe|aesthetic)\b", sc["what"], re.I):
        warn.append(f"WEAK REASON: {sid} says '{sc['what'][:60]}'. A mood, a gap or variety is not a reason: tie it to the words")
    m = UNSAFE.search(html + js)
    if m:
        warn.append(f"NOT FRAME-SAFE: {sid} uses {m.group(0)}; the render seeks frame by frame, move everything on tl")
    bad = [i for i in re.findall(r'\bid="([^"]+)"', html) if not i.startswith(sid)]
    if bad:
        warn.append(f"IDS: {sid} has ids that don't start with $ID ({', '.join(bad[:4])})")
    if raw_js.strip() and "$A" not in raw_js and "@{" not in raw_js:
        warn.append(f"TIMES: {sid} writes its times by hand; time every move from $A or @{{word}}")


def scenes(P):
    S = (rd(os.path.join(P, "custom-scenes.json"), {}) or {}).get("scenes") or []
    out, warn = [], []
    for sc in S:
        if not isinstance(sc, dict) or not OKID.match(str(sc.get("id", ""))):
            warn.append(f"a scene without a usable id: {str(sc)[:60]}"); continue
        try:
            a, b = float(sc["t0"]), float(sc["t1"])
        except (KeyError, TypeError, ValueError):
            warn.append(f"{sc['id']}: no t0 / t1"); continue
        if b - a < 0.2:
            warn.append(f"{sc['id']}: {b - a:.2f} s is too short to show anything"); continue
        out.append(sc)
    return out, warn


def layer(sc, html, js, W, H):
    sid, a, b = sc["id"], float(sc["t0"]), float(sc["t1"])
    x, y, w, h = (list(sc.get("box") or [0, 0, 1, 1]) + [0, 0, 1, 1])[:4]
    g = sc.get("ground") or "none"
    bg = f"background:{g};" if re.match(r"^#[0-9A-Fa-f]{6}$", str(g)) else ""
    z = int(sc.get("z", 40))
    div = (f'<div class="clip clyp-cs" id="{sid}" data-start="{a:.4f}" data-duration="{b - a:.4f}" data-track-index="{90 + z}" '
           f'style="position:absolute;left:{x * W:.0f}px;top:{y * H:.0f}px;width:{w * W:.0f}px;height:{h * H:.0f}px;overflow:hidden;z-index:{z};{bg}">'
           f'<div id="{sid}-in" style="position:absolute;inset:0">{html}</div></div>')
    off = "".join(f"tl.set('#{r}',{{display:'none'}},{a:.4f});tl.set('#{r}',{{clearProps:'display'}},{b:.4f});" for r in sc.get("_replaces") or [])
    vis = off + ((f"tl.set('#{sid}-in',{{visibility:'hidden'}},0);tl.set('#{sid}-in',{{visibility:'visible'}},{a:.4f});" if a > 0.001 else "")
           + f"tl.set('#{sid}-in',{{visibility:'hidden'}},{b:.4f});")
    return div, f"/* {sid}: {(sc.get('what') or '').replace('*/', '')} */\n{vis}\n{js}"


def apply(P, d, quiet=False):
    """put every custom scene into composition folder d (one marked block; replaced on every run)"""
    f = os.path.join(d, "index.html")
    if not os.path.exists(f):
        return None
    html0 = open(f, encoding="utf-8").read()
    new = BLOCK.sub("", html0)
    S, warn = scenes(P)
    W, H = frame(d); WD = words(P, d); look = look_of(P, d, new)
    divs, jss = [], []
    for sc in S:
        h, j = fill(P, d, sc, W, H, WD, warn)
        checks(P, sc, h, j, code(P, sc.get("js"))[0], warn)
        style_checks(sc, h, j, look, warn)
        rep = [r for r in sc.get("replaces") or [] if isinstance(r, str) and OKID.match(r)]
        miss = [r for r in rep if not re.search(r'\bid="%s"' % re.escape(r), new)]
        if miss:
            warn.append(f"REPLACES: {sc['id']} switches off {', '.join(miss)}, which this template's page doesn't have")
        sc = dict(sc, _replaces=[r for r in rep if r not in miss])
        dv, js = layer(sc, h, j, W, H)
        divs.append(dv); jss.append(js)
    if S:
        m = re.search(r'<[^>]+data-composition-id="main"[^>]*>', new)
        script = ("<script id=\"clyp-custom-js\">(function(){var tl=window.__timelines&&window.__timelines.main;if(!tl)return;\n"
                  + "\n".join(jss) + "\n})();</script>")
        body = f'{A0}: animations made for their lines (aura-ui/tools/custom_scenes.py) -->\n' + "\n".join(divs) + "\n" + Z0 + "\n"
        tail = f'{A0} js -->\n{script}\n{Z0}\n'
        if m:
            new = new[:m.end()] + "\n" + body + new[m.end():]
        else:
            warn.append("no main composition in index.html: the scenes were not added")
        k = new.rfind("</body>")
        new = new[:k] + tail + new[k:] if k >= 0 else new + tail
    if new != html0:
        tmp = f + ".tmp-cs"; open(tmp, "w", encoding="utf-8").write(new); os.replace(tmp, f)
    if not quiet:
        print(f"custom scenes in {os.path.relpath(f, P)}: {', '.join(s['id'] for s in S) or 'none'}")
        for w in warn:
            print("WARN", w)
    return {"scenes": [s["id"] for s in S], "warn": warn}


def page(P, sid, out, W=None, H=None):
    """one scene alone as a HyperFrames page (its ground, or black), for templates that have no page of their own"""
    S, warn = scenes(P)
    sc = next((s for s in S if s["id"] == sid), None)
    if not sc:
        sys.exit(f"no scene {sid} in custom-scenes.json")
    if not (W and H):
        m = rd(os.path.join(P, "media.json"), {}) or {}
        W, H = (1920, 1080) if m.get("aspect") == "16:9" else (1080, 1920)
    os.makedirs(out, exist_ok=True)
    a, b = float(sc["t0"]), float(sc["t1"]); D = b - a
    sc2 = dict(sc, t0=0.0, t1=D, box=[0, 0, 1, 1], ground=sc.get("ground") if str(sc.get("ground", "")).startswith("#") else "#111111")
    WD = [(s - a, e - a, w) for s, e, w in words(P) if a - 0.05 <= s < b]
    h, j = fill(P, out, sc2, W, H, WD, warn)
    checks(P, sc2, h, j, code(P, sc.get("js"))[0], warn)
    style_checks(sc2, h, j, None, warn)
    dv, js = layer(sc2, h, j, W, H)
    open(os.path.join(out, "index.html"), "w", encoding="utf-8").write(f"""<!doctype html>
<html><head><meta charset="UTF-8"/><meta name="viewport" content="width={W}, height={H}"/>
<script src="https://cdn.jsdelivr.net/npm/gsap@3.14.2/dist/gsap.min.js"></script>
<style>html,body{{margin:0;background:#000}}#root{{position:relative;width:{W}px;height:{H}px;overflow:hidden}}</style></head><body>
<div id="root" data-composition-id="main" data-start="0" data-width="{W}" data-height="{H}" data-duration="{D:.4f}" data-fps="30">
{dv}
</div>
<script>window.__timelines=window.__timelines||{{}};const tl=gsap.timeline({{paused:true}});
{js}
tl.set({{}},{{}},{D:.4f});window.__timelines["main"]=tl;</script>
</body></html>
""")
    print(f"{out}/index.html: {sid}, {W}x{H}, {D:.2f} s (render it, then cut it in from {a:.2f} s)")
    for w in warn:
        print("WARN", w)


def project_dir(a):
    sys.path.insert(0, HERE)
    import live_graphics
    return live_graphics.project_dir(a)


if __name__ == "__main__":
    a = sys.argv[1:]
    if not a:
        sys.exit(__doc__)
    if a[0] == "page" and len(a) >= 4:
        page(project_dir(a[1]), a[2], a[3])
    elif a[0] == "check" and len(a) >= 2:
        P = project_dir(a[1]); S, warn = scenes(P); WD = words(P)
        sys.path.insert(0, HERE)
        import live_graphics
        d = live_graphics.comp_dir(P)
        look = look_of(P, d, BLOCK.sub("", open(os.path.join(d, "index.html"), encoding="utf-8").read())) if d else None
        for sc in S:
            h, j = fill(P, None, sc, 1080, 1920, WD, warn); checks(P, sc, h, j, code(P, sc.get("js"))[0], warn)
            style_checks(sc, h, j, look, warn)
        print(f"{len(S)} custom scene(s)"); [print("WARN", w) for w in warn]
    else:
        sys.path.insert(0, HERE)
        import live_graphics
        P = project_dir(a[0]); d = live_graphics.comp_dir(P)
        if not d and os.path.exists("index.html"):
            d = os.getcwd()
        if not d:
            sys.exit("no composition behind this preview (preview.json): run it from the build folder, or use page")
        apply(P, d)
