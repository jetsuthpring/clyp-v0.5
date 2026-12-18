"""Burmese wrapper for the Business Short Form Reels engine (reel_engine.py + kit.py), shared by business-short-form-reels and
personal-short-form-reels. The style's build.py runs UNCHANGED (it writes index.html + compositions/*.html); run this on the
project AFTER build.py and BEFORE `my.studio build` (and again after every rebuild). It touches only the generated pages, never
the pack, and only when the project holds Burmese (an English project is left byte for byte as it was):

  1. `window.__timelines = window.__timelines || {};` before the page's own script. The engine's pages register their GSAP
     timeline with `window.__timelines["main"] = tl`, relying on the HyperFrames runtime to have created the object first.
     my.qa loads the page without that runtime, so the script threw ("Cannot set properties of undefined") and every QA shot
     was black with nothing to check. With `||` the line is a no-op under the real runtime (the render is unchanged).
     The page's #root is `width:100%;height:100%` of a body with no height (the runtime sizes it), so outside the runtime it
     is 0 px tall and the shots stay black: the body gets the composition's own size (data-width x data-height), which is
     the viewport HyperFrames renders at anyway.
  2. The handwriting font "Hand" (Caveat) is dropped when nothing in the reel uses it (no `de-note` hand-drawn note, no
     "Hand" outside its own @font-face). The engine declares it on every page and in the project's assets/brand.css copy
     (with the `.de-note` rule). The fixer then declares a Myanmar twin for it (AURAi MY Round) and the static glyph check,
     which reads the page's text including the fixer's own script, reports the regex range ends written in that script
     (U+109F, U+A9E0, U+A9FE, U+AA60, U+AA7F) as "missing glyphs" of that twin: a false FAIL that blocks the render. A font
     nothing draws with changes nothing on screen. A reel that does use a hand note keeps it (and then needs the generic
     fix: the glyph check should skip the fixer's own <script>).

  3. The FACE hook: line 1 (.hk1, top 204) and the white pill under it (.hk2w, top 300) are placed for an 84 px Latin line.
     A Burmese line 1 is taller (the fixer's line box, medials like ျ / ွ hanging below), so its lowest marks reached the
     pill's top edge and the pill covered the tip of the ျ tail (seen 2026-11-09 re-render). On a Burmese page line 1 moves
     16 px up (the pill and everything else stay where the English puts them), leaving a clear gap like the English one.
     Line 1 is also kept to one line (white-space:nowrap): a Burmese hook wider than the frame then overflows its box and the
     fixer's fit pass shrinks it to fit, as the style's single hook line expects. Without it the line wraps and its second
     half lands under the pill (seen with the fixer runtime of 2026-11-09 03:20, which measures the text, not the box).

    python3 my/styles/business-short-form-reels.py <project dir>
"""
import os, re, sys

MY = re.compile(r"[က-႟]")
INIT = "<script>window.__timelines = window.__timelines || {};</script>"


def _pages(proj):
    out = [os.path.join(proj, "index.html")]
    cd = os.path.join(proj, "compositions")
    if os.path.isdir(cd):
        out += [os.path.join(cd, f) for f in sorted(os.listdir(cd)) if f.endswith(".html")]
    return [p for p in out if os.path.isfile(p)]


HAND_FACE = re.compile(r"@font-face\s*\{[^}]*font-family:\s*\"Hand\"[^}]*\}\s*")
HAND_RULE = re.compile(r"\.de-note\s*\{[^}]*\}\s*")


def _hand_unused(texts):
    body = "\n".join(HAND_FACE.sub("", t) for t in texts)
    return "de-note" not in re.sub(r"\.de-note\s*\{", "", body) and '"Hand"' not in body


def fix(proj):
    pages = _pages(proj)
    texts = {p: open(p, encoding="utf-8").read() for p in pages}
    if not any(MY.search(t) for t in texts.values()):
        print("business-short-form-reels wrapper: no Burmese in", proj, "- left as is"); return
    css = os.path.join(proj, "assets", "brand.css")
    hand_off = _hand_unused(list(texts.values()))
    if hand_off and os.path.isfile(css):
        c = open(css, encoding="utf-8").read(); c2 = HAND_RULE.sub("", HAND_FACE.sub("", c))
        if c2 != c:
            open(css, "w", encoding="utf-8").write(c2); print("business-short-form-reels wrapper: assets/brand.css: unused Hand font dropped")
    for p, t in texts.items():
        s = HAND_FACE.sub("", t) if hand_off else t
        if p.endswith("index.html") and "/*aurai-my-size*/" not in s:
            m = re.search(r'data-composition-id="main"[^>]*?data-width="(\d+)" data-height="(\d+)"', s)
            if m: s = s.replace("</head>", "<style>/*aurai-my-size*/html, body { width: %spx; height: %spx; }</style></head>" % m.groups(), 1)
        if p.endswith("index.html") and "/*aurai-my-hook*/" not in s and 'class="hk1"' in s and ".hk2w{" in s:
            m = re.search(r"\.hk1\{[^}]*?top:(\d+)px", s)
            if m: s = s.replace("</head>", "<style>/*aurai-my-hook*/.hk1{top:%dpx;white-space:nowrap}</style></head>" % (int(m.group(1)) - 16), 1)
        if INIT not in s:
            s = s.replace("<script src=\"https://cdn.jsdelivr.net/npm/gsap", INIT + "\n    <script src=\"https://cdn.jsdelivr.net/npm/gsap", 1) if "cdn.jsdelivr.net/npm/gsap" in s else s.replace("</head>", INIT + "</head>", 1)
        if s != t:
            open(p, "w", encoding="utf-8").write(s)
            print("business-short-form-reels wrapper:", os.path.relpath(p, proj), "fixed")


if __name__ == "__main__":
    for d in sys.argv[1:] or ["."]:
        fix(os.path.abspath(d))
