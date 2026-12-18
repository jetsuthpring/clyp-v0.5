#!/usr/bin/env python3
"""Clyp's live graphic sizes into the composition (the owner 2026-11-10: "make the size a bit small or big my self, no need claude
sent edit").

The Edit tab lets the creator make a motion graphic bigger or smaller on the video and see it at once (the player plays the
composition itself over the video). The sizes are saved in the project's live-graphics.json:

    {"rev": 1794..., "g": {"t5": {"s": 0.8, "d": [-120, 40], "o": [410, 460], "t0": 26.3}}}

  s   the size, 1 = as built
  d   where it was moved to on the video (dragged there), in the composition's own pixels; none = where it was built
  o   the point it grows from, in the composition's own pixels (the graphic's middle when it was first resized)
  t0  where that graphic started when it was resized (a rebuild that gives the id to another graphic leaves it alone)
  c   the crop: {piece id: [top, right, bottom, left]} in that piece's own pixels, cut off with clip-path (the owner 2026-11-10:
      "everything should be fixable live, crop, volume, cut, size")
  z   (top level, beside g) a zoom changed live: {"<zoom key>": {"sel": "#camwrap", "t0": 4.04, "dur": 0, "a": 1.1, "b": 1.1}}.
      It replaces the zoom built there: a set (dur 0) or a zoom over dur seconds from scale a to b ("a" = "b" = 1 is "no
      zoom"), optionally moved (ot0 = where it was built), eased (smooth | snap) or held on a focus point (ox, oy %). Zooms the
      creator placed: {"u": 1, "kind": "in|out|punch|push", "sel", "t0", "t1", "amt", "ease", "ox", "oy"}. v2/clyp-zoom.js"
  els the composition pieces it is, when they aren't simply its id: every caption chunk ("captions"), the hook pictures, a
      shared chapter marker ("chapters" -> car)

This puts them into the composition the preview on screen was made from (preview.json "video": its first folder, e.g. build/ or
depth-hf/), as one marked <style> block before </head>, so every later render (a new preview, the final) has them with no
other step. Re-run after anything rewrites that index.html (the style's build does): hf_beats.py calls it, and the page server
runs it when the app opens the project. Safe to run any time; it only writes when the block changes.
First it adds the caption the creator picked on The look when the template's own captions are off (caption_layer.py auto),
then the animations made for their lines (custom_scenes.py: the project's custom-scenes.json, any template).

    python3 aura-ui/tools/live_graphics.py <project id | project folder>
"""
import json, os, re, sys

PKG = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
STUDIO = os.environ.get("STUDIO_HOME") or os.path.join(PKG, ".studio-data")
A, Z = "<!-- clyp-live-graphics", "<!-- /clyp-live-graphics -->"
BLOCK = re.compile(re.escape(A) + r".*?" + re.escape(Z) + r"\n?", re.S)
GOB = re.compile(r"<!-- clyp-live-go -->.*?<!-- /clyp-live-go -->\n?", re.S)


def rd(f, d=None):
    try:
        with open(f, encoding="utf-8") as fh:
            return json.load(fh)
    except Exception:
        return d


def project_dir(a):
    return a if os.path.isdir(a) and os.path.exists(os.path.join(a, "project.json")) else os.path.join(STUDIO, "projects", a)




def built_from(b, video):
    """The page the style built this preview from outside the project (preview.json "build"), when it is this preview's: same shape,
    same length. Mirrors aura-ui/live-graphics-api.js builtFrom, so the player and this tool pick the same page."""
    import subprocess as _sp
    try:
        html = open(os.path.join(b, "index.html"), encoding="utf-8").read()
        r = re.search(r'<[^>]*data-composition-id="[^"]*"[^>]*>', html)
        if not r:
            return False
        a = lambda k: float((re.search(r'data-%s="([\d.]+)"' % k, r.group(0)) or [0, 0])[1] or 0)
        cw, ch, cd = a("width"), a("height"), a("duration")
        v = json.loads(_sp.run(["ffprobe", "-v", "error", "-show_entries", "format=duration:stream=width,height", "-select_streams", "v:0",
                                "-of", "json", video], capture_output=True, text=True, timeout=8).stdout or "{}")
        s = (v.get("streams") or [{}])[0]; vd = float((v.get("format") or {}).get("duration") or 0)
        return cw > 0 and ch > 0 and (s.get("width") or 0) > 0 and abs(cw / ch - s["width"] / s["height"]) < 0.02 and (not cd or abs(cd - vd) < 0.35)
    except Exception:
        return False


def comp_dir(P):
    """The composition behind the preview on screen: the first folder of preview.json's video, if it has an index.html, else the
    page it was built from outside the project (preview.json "build") when that page is this preview's."""
    pv = rd(os.path.join(P, "preview.json"), {}) or {}; v = pv.get("video") or ""
    first = v.split("/")[0] if "/" in v else ""
    d = os.path.join(P, first) if first else None
    if d and os.path.exists(os.path.join(d, "index.html")):
        return d
    b = pv.get("build") if isinstance(pv.get("build"), str) and os.path.isabs(pv.get("build") or "") else None
    if b and v and os.path.exists(os.path.join(b, "index.html")) and os.path.exists(os.path.join(P, v)) and built_from(b, os.path.join(P, v)):
        return os.path.abspath(b)
    return None


def el_id(html, i):
    """The element a timeline id names in the composition: the same id (Tips Breakdown: t5), else g + id (Depth: s1 -> gs1)."""
    for c in (i, "g" + i):
        if re.search(r'\bid="%s"' % re.escape(c), html):
            return c
    return None


def events(d):
    for f in ("review_events.json",):
        e = rd(os.path.join(d, f))
        if isinstance(e, list):
            return {x.get("id"): x for x in e if isinstance(x, dict)}
    return {}


def apply(P, quiet=False):
    d = comp_dir(P)
    if not d and os.path.exists("index.html") and os.path.abspath(os.getcwd()).startswith(os.path.abspath(P) + os.sep):
        d = os.getcwd()                                                    # a first build (no preview yet): the render script runs us from its build folder
    if not d:
        if not quiet: print("no composition behind this preview: nothing to do")
        return None
    try:                                                                   # the caption picked on The look, laid on when the template's own are off (caption_layer.py)
        sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
        import caption_layer
        caption_layer.auto(P, d, quiet=quiet)
    except SystemExit as e:
        if not quiet: print("WARNING: picked captions not added: %s" % e)
    except Exception as e:
        if not quiet: print("WARNING: picked captions not added: %s" % e)
    try:                                                                   # animations made for their lines (custom_scenes.py, any template)
        import custom_scenes
        custom_scenes.apply(P, d, quiet=quiet)
    except Exception as e:
        if not quiet: print("WARNING: custom scenes not added: %s" % e)
    f = os.path.join(d, "index.html"); html = open(f, encoding="utf-8").read()
    L = rd(os.path.join(P, "live-graphics.json"), {}) or {}
    ev, rules, used, FRONT = events(d), [], [], []
    for i, x in sorted((L.get("g") or {}).items()):
        if not isinstance(x, dict):
            continue
        s = float(x["s"]) if isinstance(x.get("s"), (int, float)) and abs(x["s"] - 1) >= 0.005 else 1.0
        dd = x.get("d") if isinstance(x.get("d"), list) and len(x["d"]) == 2 and all(isinstance(v, (int, float)) for v in x["d"]) and any(abs(v) >= 0.5 for v in x["d"]) else None
        cr = {k: [float(v) for v in q] for k, q in (x.get("c") or {}).items() if isinstance(x.get("c"), dict) and isinstance(k, str) and re.match(r"^[A-Za-z][A-Za-z0-9_-]{0,59}$", k)
              and isinstance(q, list) and len(q) == 4 and all(isinstance(v, (int, float)) for v in q) and re.search(r'\bid="%s"' % re.escape(k), html)}
        if s == 1.0 and not dd and not cr:
            continue
        e = ev.get(i)
        if e and isinstance(x.get("t0"), (int, float)) and abs(float(e.get("t0", 0)) - x["t0"]) > 1.5:
            continue                                                       # the id is another graphic now
        els = [v for v in (x.get("els") or []) if isinstance(v, str) and re.match(r"^[A-Za-z][A-Za-z0-9_-]{0,59}$", v) and re.search(r'\bid="%s"' % re.escape(v), html)]
        el = ",".join("#" + v for v in els) if els else ("#" + el_id(html, i) if el_id(html, i) else None)
        if not el:
            continue
        if len(els) > 1:
            x = dict(x); x.pop("o", None)                                  # several pieces: each grows from its own middle
        s = max(0.3, min(2.5, s)); o = x.get("o") if isinstance(x.get("o"), list) and len(x["o"]) == 2 else None
        if s != 1.0 or dd: rules.append("%s{scale:%s !important;%s%s}" % (el, round(s, 3), "translate:%spx %spx !important;" % (round(dd[0], 1), round(dd[1], 1)) if dd else "",
                                                       "transform-origin:%spx %spx !important" % (round(o[0], 1), round(o[1], 1)) if o else ""))
        for k, q in sorted(cr.items()):
            rules.append("#%s{clip-path:inset(%spx %spx %spx %spx) !important}" % ((k,) + tuple(round(v, 1) for v in q)))
        used.append("%s %d%%%s%s" % (i, round(s * 100), " moved %+d,%+d" % (round(dd[0]), round(dd[1])) if dd else "", " cropped" if cr else ""))
        if x.get("f") == 1:                                                # moved onto the person: drawn in front of the cut-out of them (below)
            FRONT += [v for v in (els or [el[1:]]) if v not in FRONT]; used[-1] += " in front"
    # zooms: a template's own changed (how far in, moved, eased, a focus point, deleted) and zooms the creator placed from the Zooms
    # panel (u: 1; the owner 2026-12-04). v2/clyp-zoom.js plays them on the composition's own timeline, the same function the live player
    # runs. The live player (?live=1) puts them on itself, so the page leaves them to it there
    # a graphic moved onto the person (the owner 2026-12-05: "i tried moving around the motion but it disappear when i move it"): a template
    # that draws it behind its cut-out of the person (Depth UI: fBehind, the .webm cut-out, fFront) hid it behind the body. Its pieces
    # go into the layer drawn above the cut-out, the same move the live player makes (aura-ui/v2/edits.js lgFrontLayer)
    fjs = ("<script id=\"clyp-live-front\">(function(){if(/[?&]live=1/.test(location.search))return;var F=%s,done=0;function z(n){return parseInt(getComputedStyle(n).zIndex)||0;}"
           "function go(){if(done)return;done=1;var V=[].slice.call(document.querySelectorAll(\"video\")).filter(function(v){return /\\.webm(\\?|#|$)/i.test(v.getAttribute(\"src\")||\"\");});"
           "F.forEach(function(i){var el=document.getElementById(i);if(!el)return;for(var j=0;j<V.length;j++){var v=V[j],a=el;while(a.parentElement&&!a.parentElement.contains(v))a=a.parentElement;var P=a.parentElement;if(!P||a.contains(v))continue;"
           "var b=v;while(b.parentElement!==P)b=b.parentElement;if(!(z(b)>z(a)||(z(b)===z(a)&&(a.compareDocumentPosition(b)&4))))continue;"
           "var ra=a.getBoundingClientRect(),zb=z(b),L=null;[].slice.call(P.children).forEach(function(n){if(L||n===a||n===b||n.tagName===\"VIDEO\"||n.querySelector(\"video\"))return;var r=n.getBoundingClientRect();"
           "if(z(n)>zb&&Math.abs(r.left-ra.left)<2&&Math.abs(r.top-ra.top)<2&&Math.abs(r.width-ra.width)<2&&Math.abs(r.height-ra.height)<2)L=n;});"
           "if(!L){L=a.cloneNode(false);L.id=\"clyp-front-\"+(a.id||\"l\");L.style.zIndex=String(zb+1);P.appendChild(L);}L.appendChild(el);break;}});}"
           "window.__clypFrontGo=go;document.addEventListener(\"DOMContentLoaded\",go);})();</script>\n" % json.dumps(FRONT)) if FRONT else ""
    zs = []; SEL = r"^#[A-Za-z][A-Za-z0-9_-]{0,59}$"
    for k, z in sorted((L.get("z") or {}).items()):
        try:
            if not (isinstance(z, dict) and re.match(SEL, z.get("sel", "")) and re.search(r'\bid="%s"' % re.escape(z["sel"][1:]), html)):
                continue
            ex = {q: max(0, min(100, round(float(z[q])))) for q in ("ox", "oy") if isinstance(z.get(q), (int, float))}
            if z.get("ease") in ("smooth", "snap"): ex["ease"] = z["ease"]
            if z.get("u"):
                if z.get("kind") not in ("in", "out", "punch", "push") or not float(z["t1"]) > float(z["t0"]): continue
                zs.append(dict(u=1, kind=z["kind"], sel=z["sel"], t0=round(float(z["t0"]), 3), t1=round(float(z["t1"]), 3), amt=max(1.0, min(3.0, float(z.get("amt") or 1.2))), **ex))
                used.append("%s %s zoom %d%% %.2f-%.2f" % (k, z["kind"], round(zs[-1]["amt"] * 100), zs[-1]["t0"], zs[-1]["t1"])); continue
            o = dict(sel=z["sel"], t0=round(float(z["t0"]), 3), dur=max(0.0, round(float(z.get("dur") or 0), 3)), a=max(0.5, min(3.0, float(z["a"]))), b=max(0.5, min(3.0, float(z["b"]))), **ex)
            for q in ("ot0", "t1"):
                if isinstance(z.get(q), (int, float)): o[q] = round(float(z[q]), 3)
            zs.append(o); used.append("%s zoom %d%%%s" % (k, round(max(o["a"], o["b"]) * 100), " moved" if "ot0" in o and abs(o["ot0"] - o["t0"]) > .004 else ""))
        except (KeyError, TypeError, ValueError):
            continue
    zjs = ""
    if zs:
        try:
            fn = open(os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "v2", "clyp-zoom.js"), encoding="utf-8").read()
            fn = re.sub(r"^\s*/\*.*?\*/\s*", "", fn, flags=re.S).replace("</", "<\\/")
            zjs = ("<script id=\"clyp-live-zooms\">(function(){if(/[?&]live=1/.test(location.search))return;var Z=%s;%s\nvar done=0;function go(){var tl=window.__timelines&&window.__timelines.main;"
                   "if(done||!tl)return;done=1;clypZooms(document,tl,Z);}window.__clypZoomGo=go;document.addEventListener(\"DOMContentLoaded\",go);window.addEventListener(\"load\",go);})();</script>\n" % (json.dumps(zs), fn))
        except OSError as e:
            if not quiet: print("WARNING: zooms not added: %s" % e)
    W = {k: x for k, x in (L.get("w") or {}).items() if isinstance(x, dict) and re.match(r"^[A-Za-z][A-Za-z0-9_-]{0,59}$", str(x.get("el", ""))) and isinstance(x.get("text"), str)
         and x["text"].strip() and re.search(r'\bid="%s"' % re.escape(x["el"]), html)}
    wjs = ("<script id=\"clyp-live-words\">(function(){var W=%s;function clypWords(box,text){var ws=String(text).split(/\\s+/).filter(Boolean),sp=[].slice.call(box.querySelectorAll(\"[id]\")).filter(function(n){return !n.querySelector(\"[id]\")&&n.textContent.trim();});if(!sp.length){box.textContent=text;return;}sp.forEach(function(n,i){var last=i===sp.length-1;n.textContent=i<ws.length?(last?ws.slice(i).join(\" \"):ws[i]):\"\";if(!last&&i<ws.length)n.textContent=ws[i];});}function go(){for(var k in W){var b=document.getElementById(W[k][0]);if(b)clypWords(b,W[k][1]);}}"
           "document.addEventListener(\"DOMContentLoaded\",go);})();</script>\n" % json.dumps({k: [x["el"], x["text"]] for k, x in sorted(W.items())}, ensure_ascii=False)) if W else ""
    used += ["words %s" % k for k in sorted(W)]
    # blocks moved or trimmed on the timeline: their own tweens and engine times follow the new start and end (in, hold, out, every word)
    TM = []
    for k, x in sorted((L.get("tm") or {}).items()):
        try:
            els = [v for v in x.get("els") or [] if isinstance(v, str) and re.match(r"^[A-Za-z][A-Za-z0-9_-]{0,59}$", v) and re.search(r'\bid="%s"' % re.escape(v), html)]
            w0, w1, t0, t1 = (float(x[q]) for q in ("w0", "w1", "t0", "t1"))
        except (KeyError, TypeError, ValueError):
            continue
        if els and w1 - w0 >= 0.02 and t1 - t0 >= 0.02:
            TM.append([els, round(w0, 4), round(w1, 4), round(t0, 4), round(t1, 4)]); used.append("%s %.2f-%.2f" % (k, t0, t1))
    tjs = ("<script id=\"clyp-live-times\">(function(){var R=%s;function clypRetime(tl,R){function at(k){var t=k.startTime(),p=k.parent;while(p&&p!==tl){t+=p.startTime();p=p.parent;}return t;}var all=tl.getChildren(true,true,false);R.forEach(function(x){var bx=x[0].map(function(i){return document.getElementById(i);}).filter(Boolean);if(!bx.length)return;var w0=x[1],w1=x[2],t0=x[3],t1=x[4],k=(t1-t0)/(w1-w0);var map=function(a){return a<w0?t0+(a-w0):a>w1?t1+(a-w1):t0+(a-w0)*k;};var inn=function(e){return e&&e.nodeType===1&&bx.some(function(b){return b===e||b.contains(e);});};all.forEach(function(tw){if(!tw.targets||tw.data===\"clyp-rt\")return;var T=tw.targets();if(!T.length||!T.every(inn))return;var a=at(tw);if(a<w0-0.1||a>w1+0.1)return;tw.startTime(tw.startTime()+(map(a)-a));tw.data=\"clyp-rt\";});bx.forEach(function(b){[b].concat([].slice.call(b.querySelectorAll(\"[data-start],[data-in]\"))).forEach(function(n){var d=n.dataset;if(d.start!=null){var s=+d.start,e=s+(+d.duration||0),ns=map(s);d.start=ns.toFixed(4);if(d.duration!=null)d.duration=Math.max(0.04,map(e)-ns).toFixed(4);}if(d[\"in\"]!=null){var i=+d[\"in\"];d[\"in\"]=map(i).toFixed(4);if(d.out!=null)d.out=map(+d.out).toFixed(4);}});});});}var done=0;function go(){var tl=window.__timelines&&window.__timelines.main;if(done||!tl)return;done=1;clypRetime(tl,R);}window.__clypRetimeGo=go;"
           "document.addEventListener(\"DOMContentLoaded\",go);window.addEventListener(\"load\",go);})();</script>\n" % json.dumps(TM)) if TM else ""
    # pieces deleted on the timeline (the owner 2026-11-27, Split and Delete on every track): hidden on the page's own timeline for their
    # stretch, after any retime (the stretches are mapped through the block's new times here), so every render has them
    OFF = []
    tmx = {k: x for k, x in (L.get("tm") or {}).items() if isinstance(x, dict)}
    for k, x in sorted((L.get("off") or {}).items()):
        if not isinstance(x, dict):
            continue
        els = [v for v in x.get("els") or [] if isinstance(v, str) and re.match(r"^[A-Za-z][A-Za-z0-9_-]{0,59}$", v) and re.search(r'\bid="%s"' % re.escape(v), html)]
        m = tmx.get(k)
        try:
            w0, w1, t0, t1 = (float(m[q]) for q in ("w0", "w1", "t0", "t1")) if m else (0.0, 1.0, 0.0, 1.0)
        except (KeyError, TypeError, ValueError):
            w0, w1, t0, t1 = 0.0, 1.0, 0.0, 1.0
        kk = (t1 - t0) / (w1 - w0) if w1 - w0 >= 0.02 else 1.0
        fw = (lambda a: t0 + (a - w0) if a < w0 else t1 + (a - w1) if a > w1 else t0 + (a - w0) * kk) if m else (lambda a: a)
        wins = []
        for w in x.get("wins") or []:
            if isinstance(w, list) and len(w) == 2 and all(isinstance(v, (int, float)) for v in w) and w[1] - w[0] >= 0.02:
                wins.append([round(max(0.0, fw(float(w[0]))), 4), round(fw(float(w[1])), 4)])
        if els and wins:
            OFF.append([els, wins]); used.append("%s off %s" % (k, ",".join("%.2f-%.2f" % tuple(w) for w in wins)))
    ojs = ("<style id=\"clyp-live-off-css\">[data-clyp-off=\"1\"]{opacity:0!important;visibility:hidden!important}</style>\n"
           "<script id=\"clyp-live-off\">(function(){if(/[?&]live=1/.test(location.search))return;var O=%s,done=0;function go(){var tl=window.__timelines&&window.__timelines.main;if(done||!tl)return;done=1;"
           "var D=tl.duration();O.forEach(function(x){var els=x[0].map(function(i){return document.getElementById(i);}).filter(Boolean);if(!els.length)return;"
           "els.forEach(function(e){e.setAttribute(\"data-clyp-off\",\"0\");});x[1].forEach(function(w){if(w[0]>=D)return;"
           "tl.set(els,{attr:{\"data-clyp-off\":1},immediateRender:false},Math.max(0,w[0]));if(w[1]<D-0.001)tl.set(els,{attr:{\"data-clyp-off\":0},immediateRender:false},w[1]);});});}"
           "window.__clypOffGo=go;document.addEventListener(\"DOMContentLoaded\",go);window.addEventListener(\"load\",go);})();</script>\n" % json.dumps(OFF)) if OFF else ""
    # the camera through the gaps (the owner 2026-11-27: "Export must match the preview"): a block trimmed shorter, moved, or a piece of it
    # deleted leaves a stretch where the template had hidden its camera under it (psf: #camFull opacity 0 for a scene's window), so the
    # export went black there while the player showed the face. In each such stretch the camera stays on: the one on right after the
    # block for a gap at its end (the next shot starts early, as the player shows it), else the one on before it
    GAPS = []
    for k, x in tmx.items():
        try:
            w0, w1, t0, t1 = (float(x[q]) for q in ("w0", "w1", "t0", "t1"))
        except (KeyError, TypeError, ValueError):
            continue
        if t0 > w0 + 0.02: GAPS.append([round(w0, 4), round(min(t0, w1), 4), round(w0, 4), round(w1, 4)])
        if t1 < w1 - 0.02: GAPS.append([round(max(t1, w0), 4), round(w1, 4), round(w0, 4), round(w1, 4)])
    for k, x in sorted((L.get("off") or {}).items()):                       # [from, to, the block's start, its end]: the camera on before it (else after it)
        e = ev.get(k) or {}
        for w in next((o[1] for o in OFF if o[0] == [v for v in x.get("els") or [] if v in o[0]]), []):
            a = float(e["t0"]) if isinstance(e.get("t0"), (int, float)) else w[0]; b = float(e["t1"]) if isinstance(e.get("t1"), (int, float)) else w[1]
            GAPS.append([w[0], w[1], round(min(a, w[0]), 4), round(max(b, w[1]), 4)])
    GAPS = sorted(g for g in GAPS if g[1] - g[0] >= 0.02)
    cjs = ("<style id=\"clyp-live-cam-css\">[data-clyp-cam=\"1\"]{opacity:1!important;visibility:visible!important}</style>\n"
           "<script id=\"clyp-live-cam\">(function(){if(/[?&]live=1/.test(location.search))return;var G=%s,done=0;function go(){var tl=window.__timelines&&window.__timelines.main;if(done||!tl)return;done=1;"
           "var root=document.querySelector(\"[data-composition-id]\")||document.body,D=+(root.dataset&&root.dataset.duration)||tl.duration();"
           "var C=[].slice.call(document.querySelectorAll(\"video\")).filter(function(v){return Math.abs(+v.dataset.start||0)<0.05&&(+v.dataset.duration||D)>=D*0.9&&!v.closest(\"[data-clyp-box]\");})"
           ".map(function(v){var ch=[];for(var y=v;y&&y!==root&&y!==document.body;y=y.parentElement)if(y.id)ch.push(y);return ch;}).filter(function(c){return c.length;});if(!C.length)return;"
           "var on=function(ch){return ch.every(function(n){var cs=getComputedStyle(n);return cs.display!==\"none\"&&cs.visibility!==\"hidden\"&&+cs.opacity>0.5;});},was=tl.time();"
           "G.forEach(function(g){var pick=null;(g[1]>=g[3]-0.01?[g[3]+0.05,g[2]-0.05]:[g[2]-0.05,g[3]+0.05]).forEach(function(r){if(pick)return;tl.seek(Math.max(0,r),false);C.forEach(function(ch){if(!pick&&on(ch))pick=ch;});});if(!pick)return;"
           "tl.seek((g[0]+g[1])/2,false);if(on(pick))return;pick.forEach(function(n){if(!n.hasAttribute(\"data-clyp-cam\"))n.setAttribute(\"data-clyp-cam\",\"0\");});"
           "tl.set(pick,{attr:{\"data-clyp-cam\":1},immediateRender:false},g[0]);if(g[1]<D-0.001)tl.set(pick,{attr:{\"data-clyp-cam\":0},immediateRender:false},g[1]);});tl.seek(was,false);}"
           "window.__clypCamGo=go;document.addEventListener(\"DOMContentLoaded\",go);window.addEventListener(\"load\",go);})();</script>\n" % json.dumps(GAPS)) if GAPS else ""
    if GAPS: used.append("camera kept on %s" % ",".join("%.2f-%.2f" % tuple(g[:2]) for g in GAPS))
    # colours picked for a piece in the Edit tab (the owner 2026-11-16): the same function the player runs (v2/clyp-colours.js), run once the page is built
    K = {}
    for k, x in sorted((L.get("k") or {}).items()):
        if not isinstance(x, dict) or not re.match(r"^[A-Za-z0-9_-]{1,60}$", str(k)):
            continue
        els = [v for v in x.get("els") or [] if isinstance(v, str) and re.match(r"^[A-Za-z][A-Za-z0-9_-]{0,59}$", v) and re.search(r'\bid="%s"' % re.escape(v), html)]
        col = {q: x[q] for q in ("t", "a") if isinstance(x.get(q), str) and re.match(r"^#[0-9A-Fa-f]{6}$", x[q])}
        if els and col:
            K[k] = dict(els=els, **col); used.append("%s colour %s" % (k, "/".join(col[q] for q in ("t", "a") if q in col)))
    kjs = ""
    if K:
        try:
            fn = open(os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "v2", "clyp-colours.js"), encoding="utf-8").read()
            fn = re.sub(r"^\s*/\*.*?\*/\s*", "", fn, flags=re.S).replace("</", "<\\/")
            kjs = ("<script id=\"clyp-live-colours\">(function(){var K=%s;%s\nfunction go(){clypColours(document,K);}"
                   "document.addEventListener(\"DOMContentLoaded\",go);window.addEventListener(\"load\",go);})();</script>\n" % (json.dumps(K), fn))
        except OSError as e:
            if not quiet: print("WARNING: colours not added: %s" % e)
    # transitions added on the timeline (the owner 2026-12-03, CapCut): the same function the player runs (v2/clyp-trans.js), on the
    # composition's own timeline. The live player (?live=1) puts them on itself, so the page leaves them to it there
    TR = []
    for k, x in sorted((L.get("tr") or {}).items()):
        try:
            if isinstance(x, dict) and x.get("kind") in ("flash", "black", "white", "zoom", "blur", "whip", "zoomout", "slide", "slideup", "spin", "shake", "glitch", "off"):
                TR.append([round(float(x["t"]), 3), round(max(0.1, min(3.0, float(x.get("d") or 0.4))), 3), x["kind"]])
        except (KeyError, TypeError, ValueError):
            continue
    TR.sort()
    rjs = ""
    if TR:
        try:
            fn = open(os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "v2", "clyp-trans.js"), encoding="utf-8").read()
            fn = re.sub(r"^\s*/\*.*?\*/\s*", "", fn, flags=re.S).replace("</", "<\\/")
            rjs = ("<script id=\"clyp-live-trans\">(function(){if(/[?&]live=1/.test(location.search))return;var L=%s;%s\nvar done=0;function go(){var tl=window.__timelines&&window.__timelines.main;"
                   "if(done||!tl)return;done=1;clypTrans(document,tl,L);}window.__clypTransGo=go;document.addEventListener(\"DOMContentLoaded\",go);window.addEventListener(\"load\",go);})();</script>\n" % (json.dumps(TR), fn))
            used += ["transition %s %.2f" % (x[2], x[0]) for x in TR]
        except OSError as e:
            if not quiet: print("WARNING: transitions not added: %s" % e)
    rev = L.get("rev", 0)
    block = "%s rev=%s: sizes set in Clyp's Edit tab (aura-ui/tools/live_graphics.py) -->\n<style id=\"clyp-live-graphics\">%s</style>\n%s%s%s%s%s%s\n" % (A, rev, "".join(rules), fjs + zjs, wjs, tjs, ojs + cjs, kjs + rjs, Z) if rules or zs or wjs or tjs or kjs or rjs or ojs or cjs else ""
    new = GOB.sub("", BLOCK.sub("", html))
    if block:
        new = new.replace("</head>", block + "</head>", 1) if "</head>" in new else block + new
    if tjs or ojs or cjs or rjs or zjs or fjs:                                                  # the renderer reads the timeline before page events fire: retime (then hide deleted pieces) right after the style's own script too
        go = '<!-- clyp-live-go --><script id="clyp-live-go">window.__clypFrontGo&&window.__clypFrontGo();window.__clypRetimeGo&&window.__clypRetimeGo();window.__clypOffGo&&window.__clypOffGo();window.__clypCamGo&&window.__clypCamGo();window.__clypZoomGo&&window.__clypZoomGo();window.__clypTransGo&&window.__clypTransGo();</script><!-- /clyp-live-go -->\n'
        k = new.rfind("</body>"); new = new[:k] + go + new[k:] if k >= 0 else new + go
    if new != html:
        tmp = f + ".tmp-live"; open(tmp, "w", encoding="utf-8").write(new); os.replace(tmp, f)
    try:                                                                   # the creator's B-roll moves, trims, swaps, deletes and own clips (live_slip.py)
        sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
        import live_slip
        br = live_slip.apply_broll(P, quiet=True) or {}
        used += ["B-roll " + u for u in br.get("used") or []]
    except Exception as e:
        if not quiet: print("WARNING: B-roll changes not applied: %s" % e)
    if not quiet: print("live graphic sizes in %s: %s" % (os.path.relpath(f, P), ", ".join(used) or "none"))
    return {"comp": os.path.basename(d), "used": used, "rev": rev}


if __name__ == "__main__":
    if len(sys.argv) < 2:
        sys.exit(__doc__)
    r = apply(project_dir(sys.argv[1]), quiet="--json" in sys.argv)
    if "--json" in sys.argv:
        print(json.dumps(r or {}))
