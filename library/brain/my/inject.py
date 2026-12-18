"""Burmese in a Studio style's own composition: one HTML fixer for every HyperFrames style (Part 2; the engine's files untouched).

    python3 -m my.inject <composition folder | index.html> [...] [--lh 1.62] [--wrap] [--no-fit] [--force]
    python3 -m my.inject --check <composition folder | index.html>       # report only, writes nothing

Run it AFTER a style writes its composition (its build/scaffold step rewrites index.html each time) and BEFORE the render
(`hyperframes render`, the style's render script). Ported from AURAi's scripts/my_fonts_inject.py + my_font_twins.py (read
only, copied, not imported), changed where the engine's pack differs from AURAi's engine:

  1. Fonts. A Myanmar face for each family the style uses, from local files (library/brain/my/fonts, copied from AURAi with
     their licences): Bebas/Oswald/Anton -> Myanmar Head One, Playfair/Newsreader -> Noto Serif Myanmar, Helvetica Neue,
     Arial, the kit aliases (KitBold, SFB...) and any sans -> Noto Sans Myanmar (variable 100-900, so every weight carries).
     AURAi declares the twin under the SAME family name. That is unsafe here: HyperFrames' compiler only fetches/captures a
     family (Helvetica Neue from the system, Google fonts) when the page declares no @font-face for it, so a same-name
     Myanmar-only face would quietly drop the Latin letters to the next font. Instead each twin has its own name
     ("AURAi MY Sans"...) and is set on the Burmese runs only (<my-t>, below): Latin text keeps exactly the style's font.
  2. Every run of Myanmar text is wrapped in <my-t> (an inline custom element no style's `span` rule catches), each
     space-separated chunk in a nowrap <my-w>, so a line breaks only at the spaces Burmese puts between phrases:
     letter-spacing 0 (a style's tracking tears the stacked marks apart), a line height that clears the marks above and
     below (--my-lh, default 1.62) and no synthetic bold/italic. Colour, size, case, motion and placement stay the style's.
     Text the style's script inserts later (captions built from a words list) is wrapped by a small runtime observer.
  3. Letter-by-letter animation. Spans that hold one code point each are regrouped into whole syllable clusters (a
     consonant with its vowel signs, medials, asat and stacked consonant; spans with ids stay, empty, so the timeline
     still finds them). Scripts that split text at runtime (`s.split("")`, `[...s]`, `Array.from(s)`) get clusters too:
     only for strings that hold Myanmar letters, so Latin text splits exactly as before.
  4. Fit. Burmese often runs wider than the Latin words a style was sized for: once the fonts are in, a block whose Burmese
     runs past its own box, or past the frame, is shrunk to fit (never enlarged). --no-fit turns this off for a style that
     bleeds text off the frame on purpose.
  --wrap: AURAi's behaviour of letting a one-line block of Burmese wrap (balanced) instead of shrinking it.
A page with no Myanmar text anywhere in its folder is left byte for byte as it was (English never changes); --force
injects anyway (the English-identical test uses it). Idempotent: a page that already carries the fixer is left alone.
"""
import argparse, html as _html, json, os, re, shutil, sys

HERE = os.path.dirname(os.path.abspath(__file__))
FONTS = f"{HERE}/fonts"
MARK = "data-aurai-my"
MY = "က-႟ꧠ-ꧾꩠ-ꩿ"
MY_RANGE = "U+1000-109F, U+A9E0-A9FE, U+AA60-AA7F"
HAS_MY = re.compile(f"[{MY}]")
RUN = re.compile(f"[{MY}​‌‍]+(?:[  ]+[{MY}​‌‍]+)*")
TEXT_EXT = (".html", ".htm", ".js", ".mjs", ".json", ".css", ".txt")
SKIP_DIRS = {"node_modules", ".git", "renders", "frames", "snapshots", ".thumbnails"}

# twin name -> [(weight lo, weight hi, file under my/fonts)]
TWIN_FILES = {
    "AURAi MY Sans": [(100, 900, "noto-sans-myanmar/noto-sans-myanmar-100-900-normal-myanmar.woff2")],
    "AURAi MY Serif": [(w, w, f"noto-serif-myanmar/noto-serif-myanmar-{w}-normal-myanmar.woff2") for w in range(100, 1000, 100)],
    "AURAi MY Head": [(100, 900, "myanmar-head-one/MyanmarHeadOne.ttf")],
    "AURAi MY Kuttar": [(100, 900, "myanmar-kuttar/MyanmarKuttar.ttf")],
    "AURAi MY Thuriya": [(100, 900, "myanmar-thuriya/MyanmarThuriya.ttf")],
    "AURAi MY Black": [(100, 900, "myanmar-black/MyanmarBlack.ttf")],
    "AURAi MY Ponenyet": [(100, 900, "myanmar-ponenyet/MyanmarPonenyet.ttf")],
    "AURAi MY Waso": [(100, 900, "myanmar-waso/MyanmarWaso.ttf")],
    "AURAi MY Pauklay": [(100, 900, "myanmar-pauklay/MyanmarPauklay.ttf")],
    "AURAi MY Njaun": [(100, 900, "myanmar-njaun/MyanmarNjaun.ttf")],
    "AURAi MY Phetsot": [(100, 900, "myanmar-phetsot/MyanmarPhetsot.ttf")],
    "AURAi MY Tagu": [(100, 900, "myanmar-tagu/MyanmarTagu.ttf")],
    "AURAi MY Gantgaw": [(100, 900, "myanmar-gantgaw/MyanmarGantgaw.ttf")],
    "AURAi MY Yinmar": [(100, 900, "myanmar-yinmar/MyanmarYinmar.ttf")],
    "AURAi MY Chatu": [(100, 900, "myanmar-chatu/MyanmarChatu.ttf")],
    "AURAi MY Round": [(100, 900, "myanmar-uni-round/MasterpieceUniRound.ttf")],
    "AURAi MY Pixel": [(100, 900, "myanmar-phiksel/MyanmarPhiksel.ttf")],
}
DEFAULT_TWIN = "AURAi MY Sans"
# Latin family (lower case, no spaces) -> twin. AURAi's my_font_twins.py TWINS, by feel; anything unlisted is a sans.
_T = {
    "AURAi MY Head": "bebasneue oswald anton barlowcondensed staatliches leaguegothic impact",
    "AURAi MY Kuttar": "francoisone", "AURAi MY Thuriya": "changaone",
    "AURAi MY Black": "archivoblack bowlbyone blackopsone bungee luckiestguy lilitaone titanone paytoneone russoone rubikmonoone",
    "AURAi MY Ponenyet": "goblinone", "AURAi MY Waso": "sigmarone bangers", "AURAi MY Pauklay": "comfortaa",
    "AURAi MY Njaun": "righteous", "AURAi MY Phetsot": "audiowide orbitron", "AURAi MY Tagu": "patuaone",
    "AURAi MY Gantgaw": "breeserif", "AURAi MY Yinmar": "limelight", "AURAi MY Chatu": "coda jetbrainsmono geistmono",
    "AURAi MY Round": "fredoka chewy caveat marckscript coveredbyyourgrace elsieswashcaps permanentmarker rocksalt pacifico "
                      "kaushanscript lobster",
    "AURAi MY Pixel": "pixelifysans vt323 pressstart2p silkscreen",
    "AURAi MY Serif": "instrumentserif playfairdisplay playfair newsreader dmserifdisplay abrilfatface ebgaramond georgia "
                      "times timesnewroman garamond baskerville didot bodoni ivy serif",
}
TWINS = {k: t for t, ks in _T.items() for k in ks.split()}

DEP = set()
for a, b in ((0x102B, 0x103E), (0x1056, 0x1059), (0x105E, 0x1060), (0x1062, 0x1064), (0x1067, 0x106D), (0x1071, 0x1074),
             (0x1082, 0x108D), (0x108F, 0x108F), (0x109A, 0x109D), (0xAA7B, 0xAA7D), (0xA9E5, 0xA9E5), (0x200C, 0x200D),
             (0xFE00, 0xFE0F)):
    DEP.update(range(a, b + 1))


def key(fam):
    return re.sub(r"[\s'\"_-]+", "", fam.lower())


def twin_for(name, src=""):
    """The twin for a Latin family, by its name, else by the font file/local name behind it (a kit alias like 'KitBold'
    whose src is Playfair...), else the sans twin."""
    k = key(name)
    if k in TWINS:
        return TWINS[k]
    s = key(src)
    for lat in sorted(TWINS, key=len, reverse=True):
        if len(lat) > 4 and lat in s:
            return TWINS[lat]
    return DEFAULT_TWIN


WEIGHTS = (("thin", 100), ("hairline", 100), ("extralight", 200), ("ultralight", 200), ("light", 300), ("book", 400),
           ("regular", 400), ("medium", 500), ("semibold", 600), ("demibold", 600), ("semi", 600), ("extrabold", 800),
           ("ultrabold", 800), ("heavy", 800), ("black", 900), ("bold", 700))


def implied_weight(name, src="", root=None):
    """The weight a family carries in its file (a kit alias 'KitSemi' -> 600, 'HelvB' or '...-Bold.ttf' -> 700), or None.
    The element's own font-weight stays 400 for such an alias, so the Myanmar face must be told."""
    for text in (key(name), key(os.path.basename(src.split()[0]) if src else "")):
        for w, n in WEIGHTS:
            if w in text:
                return n
        if re.search(r"(?:^|[^a-z])b$|bold$|bd$", text) or text.endswith("helvb") or text.endswith("sfb"):
            return 700
    return file_weight(src, root)


def file_weight(src, root=None):
    """usWeightClass of a local font file named in @font-face src (a renamed family: 'Caption' -> its Bold file), or None."""
    if not src or not root:
        return None
    for u in src.split():
        f = os.path.join(root, u.split("?")[0]) if not os.path.isabs(u) else u
        if os.path.isfile(f) and f.lower().endswith((".ttf", ".otf", ".woff", ".woff2")):
            try:
                from fontTools.ttLib import TTFont
                w = TTFont(f, lazy=True)["OS/2"].usWeightClass
                return w if w and w != 400 else None
            except Exception:
                return None
    return None


def clusters(s):
    out = []
    for i, ch in enumerate(s):
        if out and (ord(ch) in DEP or s[i - 1] == "္"):
            out[-1] += ch
        else:
            out.append(ch)
    return out


# ---------- static regrouping of letter-by-letter spans (AURAi's regroup, unchanged in substance)
# one letter in its own span, or in a span inside a span (balanced). A word span wrapping per-letter spans
# (<span w><span c>X</span>...<span c>Z</span></span>) gives single units for its first and last letters too.
_UNIT = re.compile(r"(<span\b[^>]*><span\b[^>]*>)([^<&\s]|&[a-z#0-9]+;)(</span></span>(?:<u\b[^>]*>_</u>)?)"
                   r"|(<span\b[^>]*>)([^<&\s]|&[a-z#0-9]+;)(</span>(?:<u\b[^>]*>_</u>)?)")


class _U:
    def __init__(self, m):
        self.m, self.k = m, (0 if m.group(1) is not None else 3)

    def group(self, i):
        return self.m.group(i + self.k)

    def start(self):
        return self.m.start()

    def end(self):
        return self.m.end()


class UNIT:
    @staticmethod
    def finditer(body):
        return (_U(m) for m in _UNIT.finditer(body))


def regroup(body):
    ms = list(UNIT.finditer(body))
    runs, cur = [], []
    for m in ms:
        if cur and m.start() == cur[-1].end():
            cur.append(m)
        else:
            if cur:
                runs.append(cur)
            cur = [m]
    if cur:
        runs.append(cur)
    edits = []
    for r in runs:
        chars = [_html.unescape(m.group(2)) for m in r]
        if not any(HAS_MY.match(c) for c in chars):
            continue
        text = "".join(chars)
        starts, k = set(), 0
        for c in clusters(text):
            starts.add(k); k += len(c)
        bounds = sorted(starts) + [len(text)]
        new = []
        for i, m in enumerate(r):
            if i in starts:
                nxt = bounds[bounds.index(i) + 1]
                new.append(m.group(1) + _html.escape(text[i:nxt], quote=False) + m.group(3))
            elif "id=" in m.group(1):
                new.append(m.group(1) + m.group(3))
            elif "<u" in m.group(3):
                new.append(m.group(3)[m.group(3).index("<u"):])
        edits.append((r[0].start(), r[-1].end(), "".join(new)))
    for a, b, s in reversed(edits):
        body = body[:a] + s + body[b:]
    return body, len(edits)


def wrap(body):
    """every Myanmar run in visible markup -> <my-t><my-w>chunk</my-w> ...</my-t> (scripts, styles, svg, textarea,
    title untouched)"""
    parts = re.split(r"(<[^>]+>)", body)
    skip, n = None, 0
    for i, p in enumerate(parts):
        if p.startswith("<"):
            t = p[1:].split()[0].lower().rstrip(">").rstrip("/") if len(p) > 2 else ""
            if t in ("script", "style", "svg", "textarea", "title", "template", "my-t") and not skip:
                skip = t
            elif skip and t == "/" + skip:
                skip = None
            continue
        if skip or not HAS_MY.search(p):
            continue
        parts[i], k = RUN.subn(lambda m: "<my-t>" + re.sub(r"([^  ]+)", r"<my-w>\1</my-w>", m.group(0)) + "</my-t>", p)
        n += k
    return "".join(parts), n


# ---------- the page's own faces (for kit aliases: which Latin font is behind 'KitBold')
def faces(css):
    out = {}
    for b in re.findall(r"@font-face\s*\{[^}]*\}", css):
        fam = re.search(r"font-family:\s*['\"]?([^;'\"]+)['\"]?\s*;", b)
        if not fam or re.search(r"unicode-range:[^;]*U\+1000", b, re.I):
            continue
        src = " ".join(re.findall(r"(?:url|local)\(\s*['\"]?([^'\")]+)", b))
        out.setdefault(fam.group(1).strip(), src)
    return out


def folder_files(root):
    for d, ds, fs in os.walk(root):
        ds[:] = [x for x in ds if x not in SKIP_DIRS and not x.startswith(".")]
        for f in fs:
            if f.lower().endswith(TEXT_EXT):
                yield os.path.join(d, f)


def _read(p):
    try:
        return open(p, encoding="utf-8", errors="replace").read()
    except OSError:
        return ""


def burmese_in(root):
    """Files in the composition folder that hold Myanmar text (the page, sub-compositions, words lists, scripts)."""
    return [p for p in folder_files(root) if HAS_MY.search(_read(p))]


def css_block(lh, wrap_lines):
    return f"""<style {MARK}>
/* library/brain/my/inject.py: Burmese in the style's own look (AURAi's my_fonts_inject.py, ported). */
my-w{{white-space:nowrap}}
my-t{{letter-spacing:0!important;word-spacing:normal;line-height:var(--my-lh,{lh});font-synthesis:none;font-kerning:normal}}
{'*:has(> my-t){white-space:normal!important;text-wrap:balance}' if wrap_lines else ''}
</style>
"""


def faces_block(used):
    rules = []
    for name in sorted(used):
        for lo, hi, f in TWIN_FILES[name]:
            fmt = "woff2" if f.endswith(".woff2") else "truetype"
            rules.append(f"@font-face{{font-family:'{name}';font-style:normal;font-weight:{lo}{'' if lo == hi else f' {hi}'};"
                         f"font-display:block;src:url('assets/fonts/aurai-my/{os.path.basename(f)}') format('{fmt}');"
                         f"unicode-range:{MY_RANGE}}}")
    return f"<style {MARK}-fonts>\n" + "\n".join(rules) + "\n</style>\n"


# Runtime (in <head>, before the style's own scripts): cluster-aware splitting, wrapping of text added later, the twin
# font on every Burmese run, and the fit pass. Plain ES5-ish so it runs in every engine the styles use.
RUNTIME = r"""<script data-aurai-my>(function(){
var CFG=__CFG__;var MY=/[က-႟ꧠ-ꧾꩠ-ꩿ]/;
var RUN=/[က-႟ꧠ-ꧾꩠ-ꩿ​‌‍]+(?:[  ]+[က-႟ꧠ-ꧾꩠ-ꩿ​‌‍]+)*/g;
function dep(c){var o=c.charCodeAt(0);return(o>=0x102B&&o<=0x103E)||(o>=0x1056&&o<=0x1059)||(o>=0x105E&&o<=0x1060)||(o>=0x1062&&o<=0x1064)||(o>=0x1067&&o<=0x106D)||(o>=0x1071&&o<=0x1074)||(o>=0x1082&&o<=0x108D)||o==0x108F||(o>=0x109A&&o<=0x109D)||(o>=0xAA7B&&o<=0xAA7D)||o==0xA9E5||o==0x200C||o==0x200D||(o>=0xFE00&&o<=0xFE0F)}
function cl(s){var o=[];for(var i=0;i<s.length;i++){var c=s[i];if(o.length&&(dep(c)||s[i-1]=="္"))o[o.length-1]+=c;else o.push(c)}return o}
window.__auraiMyClusters=cl;
/* 3. letter splitting -> syllable clusters, Myanmar strings only */
var sp=String.prototype.split;String.prototype.split=function(a,b){var s=String(this);if(a===""&&MY.test(s)){var r=cl(s);return b===undefined?r:r.slice(0,b)}return sp.apply(this,arguments)};
var it=String.prototype[Symbol.iterator];Object.defineProperty(String.prototype,Symbol.iterator,{configurable:true,writable:true,value:function(){var s=String(this);return MY.test(s)?cl(s)[Symbol.iterator]():it.call(s)}});
var af=Array.from;Array.from=function(x){if(typeof x==="string"&&MY.test(x)){var r=cl(x);return arguments.length>1?af.call(Array,r,arguments[1],arguments[2]):r}return af.apply(Array,arguments)};
/* 1. the twin face for a family */
function twin(fam){var f=(fam||"").split(",");for(var i=0;i<f.length;i++){var k=f[i].replace(/['"\s_-]/g,"").toLowerCase();if(k.indexOf("auraimy")==0)return null;if(CFG.map[k])return CFG.map[k];if(k&&k!="inherit")break}return CFG.def}
function first(ff){var f=(ff||"").split(",");for(var i=0;i<f.length;i++){var k=f[i].replace(/['"\s_-]/g,"").toLowerCase();if(k&&k!="inherit")return k}return""}
function dress(t){var p=t.parentElement;if(!p)return;var cs=getComputedStyle(p),ff=cs.fontFamily;var w=twin(ff);if(!w)return;t.style.fontFamily="'"+w+"',"+ff;
 var iw=CFG.wmap[first(ff)];if(iw&&(cs.fontWeight==="400"||cs.fontWeight==="normal"))t.style.fontWeight=String(iw)}
/* 2. wrap Burmese text added by the style's scripts */
var SKIP={SCRIPT:1,STYLE:1,TEXTAREA:1,TITLE:1,"MY-T":1,"MY-W":1,NOSCRIPT:1,TEMPLATE:1};
function inSvg(n){return n.namespaceURI==="http://www.w3.org/2000/svg"}
function wrapNode(tn){var p=tn.parentNode;if(!p||p.nodeType!==1||SKIP[p.nodeName.toUpperCase()]||inSvg(p))return;var s=tn.nodeValue;if(!s||!MY.test(s))return;
 for(var a=p;a&&a.nodeType===1;a=a.parentNode){if(a.nodeName.toUpperCase()==="MY-T")return}
 var fr=document.createDocumentFragment(),last=0,m;RUN.lastIndex=0;
 while((m=RUN.exec(s))){if(m.index>last)fr.appendChild(document.createTextNode(s.slice(last,m.index)));var t=document.createElement("my-t");
  m[0].split(/([  ]+)/).forEach(function(x){if(!x)return;if(/^[  ]+$/.test(x))t.appendChild(document.createTextNode(x));else{var w=document.createElement("my-w");w.textContent=x;t.appendChild(w)}});
  fr.appendChild(t);last=m.index+m[0].length}
 if(last<s.length)fr.appendChild(document.createTextNode(s.slice(last)));p.replaceChild(fr,tn)}
function svgText(el){if(el.__auraiMy)return;var ff=getComputedStyle(el).fontFamily,w=twin(ff);if(w){el.style.fontFamily="'"+w+"',"+ff;el.style.letterSpacing="0"}el.__auraiMy=1}
function sweep(root){if(!root)return;if(root.nodeType===3){wrapNode(root);return}if(root.nodeType!==1)return;
 var w=document.createTreeWalker(root,NodeFilter.SHOW_TEXT,null),a=[],n;while((n=w.nextNode()))if(MY.test(n.nodeValue))a.push(n);
 a.forEach(function(tn){if(tn.parentNode&&inSvg(tn.parentNode)){var e=tn.parentNode;while(e&&e.nodeName.toLowerCase()!=="text"&&e.parentNode&&inSvg(e.parentNode))e=e.parentNode;svgText(e)}else wrapNode(tn)});
 var ts=root.querySelectorAll?root.querySelectorAll("my-t"):[];for(var i=0;i<ts.length;i++)dress(ts[i]);if(root.nodeName&&root.nodeName.toUpperCase()==="MY-T")dress(root)}
var READY=false;
var mo=new MutationObserver(function(rs){var add=false;rs.forEach(function(r){if(r.type==="characterData"){wrapNode(r.target);add=true}else for(var i=0;i<r.addedNodes.length;i++){sweep(r.addedNodes[i]);add=true}});if(add&&READY)fit()});
mo.observe(document.documentElement,{childList:true,subtree:true,characterData:true});
/* 4. fit: never let Burmese run past its box or the frame (shrink only) */
function blk(e){while(e&&getComputedStyle(e).display.indexOf("inline")==0)e=e.parentElement;return e}
/* the text's own left edge and width inside block e, in layout px (the range's screen box divided by e's on-screen scale);
   null when e is scaled to nothing right now (an entrance at t=0) */
function inkW(e){var eb=e.getBoundingClientRect();if(!(e.offsetWidth>0)||eb.width<e.offsetWidth*.05)return null;var k=eb.width/e.offsetWidth,r=document.createRange();r.selectNodeContents(e);var b=r.getBoundingClientRect();if(!(b.width>0))return null;return {l:(b.left-eb.left)/k,w:b.width/k}}
function shrink(e,r){e.__myFit=e.offsetWidth;var z=[e].concat([].slice.call(e.querySelectorAll("*"))),v=z.map(function(x){return parseFloat(getComputedStyle(x).fontSize)*r});z.forEach(function(x,i){x.style.fontSize=v[i].toFixed(1)+"px"})}
function frame(){var r=document.querySelector("[data-composition-id]")||document.body;return{w:r.offsetWidth||innerWidth,el:r}}
/* the stylesheet's own translate of an element (CSS centring like translateX(-50%)), without the animation's inline transform */
function cssTx(n){var s=n.style.transform;if(s)n.style.transform="";var t=getComputedStyle(n).transform,x=0;if(t&&t!=="none"){var v=t.match(/-?[\d.e]+/g);if(v)x=+v[t.indexOf("matrix3d")==0?12:4]||0}if(s)n.style.transform=s;return x}
function fit(){if(!CFG.fit)return;var seen=[],F=frame();var ts=document.querySelectorAll("my-t");for(var i=0;i<ts.length;i++){var e=blk(ts[i].parentElement);if(!e||seen.indexOf(e)>=0)continue;seen.push(e);
  var cs=getComputedStyle(e);if(cs.display==="none")continue;var w=e.clientWidth,s=e.scrollWidth;
  if(w>0&&s>w+2&&cs.overflowX!=="auto"&&cs.overflowX!=="scroll"){shrink(e,w/s*.97);continue}
  var x=0,n=e;while(n&&n!==F.el){x+=n.offsetLeft+cssTx(n);n=n.offsetParent}if(n!==F.el)continue;var ow=e.offsetWidth,m=CFG.margin;
  if(!(ow>0)||ow>F.w*8)continue;var ink=inkW(e);if(ink){x+=ink.l;ow=ink.w}else if(e.__myFit===ow)continue;
  if(!(ow>0))continue;var cx=x+ow/2;
  if(Math.abs(cx-F.w/2)<F.w*.12&&(x<m-1||x+ow>F.w-m+1)){var rc=F.w-2*m;if(rc<ow)shrink(e,rc/ow*.97);continue}  /* centred: both sides */
  if(x>=-1&&(x+ow>F.w-m+1)){var room=Math.max(F.w-m-x,F.w*.3);if(room<ow)shrink(e,room/ow*.97)}}}
function ready(){sweep(document.body||document.documentElement);var F=document.fonts,L=[];if(F){CFG.faces.forEach(function(f){L.push(F.load("400 40px '"+f+"'","က").catch(function(){}))})}
 Promise.all(L).then(function(){return F?F.ready:0}).then(function(){fit();READY=true;window.__auraiMyReady=true})}
if(document.readyState==="loading")document.addEventListener("DOMContentLoaded",ready);else ready();
})();</script>
"""


def refresh(target):
    """A composition injected by an older fixer: swap its runtime for the current one (same settings). Returns True if changed."""
    p = target if not os.path.isdir(target) else os.path.join(target, "index.html")
    page = _read(p)
    m = re.search(r"<script data-aurai-my>\(function\(\)\{\nvar CFG=(.*?);var MY=.*?</script>", page, re.S)
    if not m:
        return False
    new = RUNTIME.replace("__CFG__", m.group(1))
    if new == m.group(0):
        return False
    open(p, "w", encoding="utf-8").write(page[:m.start()] + new + page[m.end():])
    return True


def inject(target, lh=1.62, wrap_lines=False, do_fit=True, force=False, margin=40, quiet=False, siblings=True):
    p = target if not os.path.isdir(target) else os.path.join(target, "index.html")
    if not os.path.isfile(p):
        raise SystemExit(f"no index.html at {target}")
    root = os.path.dirname(os.path.abspath(p))
    page = _read(p)
    say = (lambda *a: None) if quiet else print
    if MARK in page:
        say(f"OK    {os.path.basename(root)}: Burmese fixer already in"); return {"status": "already"}
    files = burmese_in(root)
    if not files and not force:
        say(f"SKIP  {os.path.basename(root)}: no Burmese text in the composition (left as it was)"); return {"status": "skip"}
    # every family the composition names, and the face behind each alias
    css = page
    for href in re.findall(r"<link\b[^>]*href=[\"']([^\"']+\.css)[\"']", page):
        if "://" not in href:
            css += _read(os.path.join(root, href.split("?")[0]))
    for f in folder_files(root):
        if f.endswith((".html", ".css")) and f != p:
            css += _read(f)
    alias = faces(css)
    named = set()
    for m in re.finditer(r"font-family\s*:\s*([^;{}<>]+)", css):
        for fam in m.group(1).split(","):
            fam = fam.strip().strip("'\"").replace("!important", "").strip()
            if fam and not fam.startswith(("var(", "$", "{")) and len(fam) < 60:
                named.add(fam)
    fmap = {key(f): twin_for(f, alias.get(f, "")) for f in named | set(alias)}
    fmap = {k: v for k, v in fmap.items() if k}
    wmap = {key(f): implied_weight(f, alias.get(f, ""), root) for f in named | set(alias)}
    wmap = {k: v for k, v in wmap.items() if k and v}
    used = set(fmap.values()) | {DEFAULT_TWIN}
    # fonts into the composition (self-contained for the renderer)
    dst = os.path.join(root, "assets", "fonts", "aurai-my")
    os.makedirs(dst, exist_ok=True)
    for name in used:
        for _, _, f in TWIN_FILES[name]:
            s, d = os.path.join(FONTS, f), os.path.join(dst, os.path.basename(f))
            if not os.path.exists(d) or os.path.getsize(d) != os.path.getsize(s):
                shutil.copyfile(s, d)
    cfg = {"map": fmap, "wmap": wmap, "def": DEFAULT_TWIN, "fit": bool(do_fit), "margin": margin, "faces": sorted(used)}
    head = faces_block(used) + css_block(lh, wrap_lines) + RUNTIME.replace("__CFG__", json.dumps(cfg, ensure_ascii=True))
    lo = page.lower()
    h = lo.find("<head")
    if h < 0:
        raise SystemExit(f"{p}: no <head>")
    h = lo.find(">", h) + 1
    page = page[:h] + "\n" + head + page[h:]       # first in <head>: the runtime must patch split() before any style script
    n_reg = n_wrap = 0
    b = page.lower().find("<body")
    if b >= 0:
        body, n_reg = regroup(page[b:])
        body, n_wrap = wrap(body)
        page = page[:b] + body
    tmp = p + ".tmp"
    open(tmp, "w", encoding="utf-8").write(page); os.replace(tmp, p)
    for f in (files if siblings else []):        # sub-compositions: their markup gets the same wrap/regroup
        if f != p and f.endswith((".html", ".htm")):
            s = _read(f); s2, a = regroup(s); s2, c = wrap(s2)
            if s2 != s:
                open(f, "w", encoding="utf-8").write(s2); n_reg += a; n_wrap += c
    say(f"OK    {os.path.basename(root)}: {len(used)} Myanmar faces ({', '.join(sorted(used))}) for {len(fmap)} families; "
        f"{n_wrap} runs wrapped in the markup" + (f", {n_reg} letter-by-letter runs regrouped" if n_reg else "")
        + ("" if files else " (forced: no Burmese in it)"))
    return {"status": "injected", "faces": sorted(used), "map": fmap, "wrapped": n_wrap, "regrouped": n_reg, "files": files}


# ---------- checks (no Chrome): what would draw wrong
def dotted_circle_risks(text):
    """Places where a Myanmar dependent mark has no letter before it in the same text run: Chrome draws a dotted circle
    there. A run ends at any tag, quote, space or non-Myanmar character."""
    out = []
    for m in re.finditer(f"(^|[^{MY}])([{''.join(chr(c) for c in sorted(DEP) if c > 0x1000)}])", text):
        ch = m.group(2)
        if ord(ch) in (0x200C, 0x200D) or 0xFE00 <= ord(ch) <= 0xFE0F:
            continue
        a = max(0, m.start() - 12)
        out.append(text[a:m.end() + 8].replace("\n", " "))
    return out


def missing_glyphs(text, faces_used=None):
    """Myanmar characters in text that a twin face the page uses has no glyph for: {twin: [chars]}."""
    from my.captions import missing_glyphs as mg
    chars = "".join(sorted({c for c in text if HAS_MY.match(c)}))
    out = {}
    for name in faces_used or [DEFAULT_TWIN]:
        f = os.path.join(FONTS, TWIN_FILES[name][0][2])
        miss = mg(chars, f)
        if miss:
            out[name] = miss
    return out


def check(target):
    p = target if not os.path.isdir(target) else os.path.join(target, "index.html")
    root = os.path.dirname(os.path.abspath(p))
    files = burmese_in(root)
    page = _read(p)
    fams = re.findall(r"font-family:'(AURAi MY [^']+)'", page)
    report = {"burmese_files": [os.path.relpath(f, root) for f in files], "injected": MARK in page,
              "faces": sorted(set(fams)), "dotted": [], "missing_glyphs": {}}
    text = ""
    for f in files:
        s = _read(f)
        if f.endswith((".html", ".htm")):
            s = re.sub(r"<(script|style) data-aurai-my[^>]*>.*?</\1>", "", s, flags=re.S)   # the fixer's own code isn't text
            s = re.sub(r"<[^>]+>", "\u0000", s)          # a tag ends a shaping run
        text += s + "\n"
        report["dotted"] += [f"{os.path.relpath(f, root)}: ...{r}..." for r in dotted_circle_risks(s)]
    report["missing_glyphs"] = missing_glyphs(text, report["faces"] or None)
    return report


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("targets", nargs="+")
    ap.add_argument("--lh", type=float, default=1.62); ap.add_argument("--wrap", action="store_true")
    ap.add_argument("--no-fit", action="store_true"); ap.add_argument("--force", action="store_true")
    ap.add_argument("--margin", type=int, default=40); ap.add_argument("--check", action="store_true")
    ap.add_argument("--no-siblings", action="store_true", help="leave the folder's other .html pages alone")
    a = ap.parse_args()
    bad = 0
    for t in a.targets:
        if a.check:
            r = check(t)
            print(json.dumps(r, ensure_ascii=False, indent=1))
            bad += bool(r["dotted"] or r["missing_glyphs"])
        else:
            inject(t, a.lh, a.wrap, not a.no_fit, a.force, a.margin, siblings=not a.no_siblings)
    sys.exit(1 if bad else 0)


if __name__ == "__main__":
    sys.path.insert(0, os.path.dirname(HERE))
    main()
