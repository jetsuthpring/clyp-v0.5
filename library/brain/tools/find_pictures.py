#!/usr/bin/env python3
"""find_pictures.py: AURAi's web picture search, in the owner's look (2026-11-09).

  find_pictures.py queries.txt OUTDIR [--n 5] [--look cinematic,vintage,philosophy] [--pins pins.txt] [--no-web] [--frame 1080x1920]

the owner: "i want our image search to use these tag when finding image ... cuz i dont like bad quality image being use. the
overall vibe i like on every image is - vintage, aesthetic, cinematic, philosophy. i like the way kai use the image on
his videos" (@kairubok). The looks and their words live in library/brain/looks.json (each word in one look only).

queries.txt: one "key|search words" per line, the words short and concrete ("hourglass", "rocket launch"), as for
the engine's fetch_images.py. A third field picks the looks for that line: "key|words|moody,light". The fourth is what the
line MEANS, as a sentence for the picture judge, and it is REQUIRED (a line without it is refused: meaning first, the owner
2026-11-09), unless --meaning W/meaning.json is given or --keywords for a named product, logo, app or person; a fifth "words-ok" turns off the words-on-it check for a subject made of words (a
billboard, a sign, a newspaper).

For each line it:
  1. searches the words alone, then the words plus ONE look word at a time ("hourglass vintage", "hourglass black and
     white", "hourglass painting"): the search needs every word to match, so stacking look words finds nothing.
     Openverse (large photos; paintings and statues too for the philosophy look) and Wikimedia Commons (full-size files);
     with --paintings (or a look marked "art") also the public-domain paintings of The Met, the Art Institute of Chicago
     and the Cleveland Museum of Art, searched by the scene alone.
     Free, no key. Stock, print-shop and render sites are skipped, as are 3D renders, vectors, icons and clipart.
  2. downloads the best candidates and MEASURES each file: a picture that would be enlarged more than 1.4x to fill the
     frame (--frame, 1080x1920 by default; 1080x960 for a split half), under 720 px on its short side, soft,
     over-compressed, film-bordered, with words written over it (Apple Vision, tools/text_box.swift) or a flat snapshot is dropped ("aesthetic" = the quality bar). With Pinterest pins
     (--pins, collected in Chrome with tools/pinterest_pins.js) and the picture judge (brain/judge.py, local CLIP), each
     picture must also SHOW the idea (4th field of the line: a short sentence) and not look like stock, clip art,
     a screenshot of text or a render.
  3. keeps only pictures whose title, tags or description carry the idea's own words (the subject first), then
     ranks them by the look: the look words in its title, tags and description, the look query that found it, and
     how the picture itself reads (contrast, low-key light, muted or monochrome colour, warmth, grain).
Writes OUTDIR/<key>_<i>.img + .thumb.jpg (best first), sheet_<n>.jpg (ranked, each tile labelled with its score),
sources.txt (file | title | page | licence | author | source) and scores.json. Then ALWAYS run the style's
check_images.py on the ones you pick: watermarks do not show at sheet size.
"""
import argparse, concurrent.futures as cf, io, json, os, re, subprocess, sys, urllib.parse, urllib.request

HERE = os.path.dirname(os.path.abspath(__file__)); BRAIN = os.path.dirname(HERE)
LOOKS = json.load(open(os.path.join(BRAIN, "looks.json"), encoding="utf-8"))
UA = "AURAi-picture-search/1.0 (local editing tool)"
FRAME = LOOKS["quality"].get("frame", [1080, 1920]); MAXUP = LOOKS["quality"].get("max_upscale", 1.25)
BAD_HOST = ("istock", "shutterstock", "alamy", "getty", "dreamstime", "123rf", "depositphotos", "stock.adobe", "ftcdn", "freepik",
            "vecteezy", "etsy", "redbubble", "society6", "amazon", "vectorstock", "pngtree", "bigstock", "canstock", "fineartamerica",
            "pixers", "stablediffusionweb", "lookaside", "zazzle", "teepublic", "stocksnap")
BAD_WORD = re.compile(r"\b(3d|render(ed|ing)?|vector|icon|clip ?art|illustration|png|mockup|logo|infographic|diagram|screenshot|"
                      r"cartoon|emoji|template|isolated|transparent|sticker|collage element|line art|hand drawn)\b", re.I)


def get_json(u, timeout=20):
    """Through curl, like the downloads: the system's certificates, whatever Python runs this."""
    r = subprocess.run(["curl", "-sL", "-m", str(timeout), "-A", UA, u], capture_output=True, text=True)
    if r.returncode:
        raise OSError(f"curl exit {r.returncode}")
    return json.loads(r.stdout)


def openverse(q, art=False):
    out = []
    for cat in ([None] + (["digitized_artwork"] if art else [])):          # many good Flickr photos carry no category: don't filter on it
        u = "https://api.openverse.org/v1/images/?" + urllib.parse.urlencode({"q": q, "page_size": 20, "size": "large", "mature": "false", **({"category": cat} if cat else {})})
        try:
            res = get_json(u).get("results", [])
        except Exception as e:
            print("  openverse:", e, flush=True); continue
        for r in res:
            out.append(dict(url=r["url"], title=r.get("title") or "", tags=[t.get("name", "") for t in r.get("tags") or []],
                            desc="", page=r.get("foreign_landing_url") or r["url"], licence=f"{r.get('license', '').upper()} {r.get('license_version') or ''}".strip(),
                            author=r.get("creator") or "", source=f"Openverse ({r.get('source')})", w=r.get("width") or 0, h=r.get("height") or 0))
    return out


import threading, time
_COMMONS = threading.Lock()          # Wikimedia refuses parallel searches: one at a time


def commons(q, minw):
    with _COMMONS:
        time.sleep(0.4); return _commons(q, minw)


def _commons(q, minw):
    u = "https://commons.wikimedia.org/w/api.php?" + urllib.parse.urlencode({"action": "query", "format": "json", "generator": "search",
        "gsrsearch": "filetype:bitmap " + q, "gsrnamespace": 6, "gsrlimit": 25, "prop": "imageinfo",
        "iiprop": "url|size|mime|extmetadata", "iiurlwidth": 2000, "iiextmetadatafilter": "LicenseShortName|Artist|ImageDescription|Categories"})
    try:
        pages = get_json(u).get("query", {}).get("pages", {})
    except Exception as e:
        print("  commons:", e, flush=True); return []
    out = []
    for p in sorted(pages.values(), key=lambda p: p.get("index", 0)):
        i = (p.get("imageinfo") or [{}])[0]; m = i.get("extmetadata") or {}
        if i.get("mime") not in ("image/jpeg", "image/png") or min(i.get("width", 0), i.get("height", 0)) < minw:
            continue
        txt = lambda k: re.sub(r"<[^>]+>", "", (m.get(k) or {}).get("value", ""))
        out.append(dict(url=i.get("thumburl") or i["url"], title=p.get("title", "").replace("File:", "").rsplit(".", 1)[0], tags=txt("Categories").split("|"),
                        desc=txt("ImageDescription")[:400], page=i.get("descriptionurl") or i["url"], licence=txt("LicenseShortName"),
                        author=txt("Artist")[:80], source="Wikimedia Commons", w=i.get("width", 0), h=i.get("height", 0)))
    return out


def museums(q, minw):
    """public-domain paintings from three museums' open-access collections, searched by the scene in plain words (the owner
    2026-11-20: "search and use new painting ... not just limited to a set library"). Free, no key: The Met (Open Access,
    paintings only), the Art Institute of Chicago (CC0) and the Cleveland Museum of Art (CC0). Each comes with its subject
    tags, so the meaning check can read what it shows."""
    out, qq = [], urllib.parse.quote(q)
    try:                                                                    # The Met: ids, then each object
        ids = (get_json(f"https://collectionapi.metmuseum.org/public/collection/v1.1/search?hasImages=true&isPublicDomain=true&medium=Paintings&q={qq}&limit=8").get("objectIDs") or [])[:8]
        for i in ids:
            o = get_json(f"https://collectionapi.metmuseum.org/public/collection/v1/objects/{i}")
            if o.get("isPublicDomain") and o.get("primaryImage"):
                out.append(dict(url=o["primaryImage"], title=o.get("title") or "", tags=[t.get("term", "") for t in o.get("tags") or []] + ["painting"],
                                desc=f"{o.get('medium', '')} {o.get('objectDate', '')} {o.get('culture', '')}".strip(), page=o.get("objectURL") or o["primaryImage"],
                                licence="Public domain (The Met Open Access)", author=o.get("artistDisplayName") or "", source="The Met", w=0, h=0))
    except Exception as e:
        print("  met:", e, flush=True)
    try:                                                                    # Art Institute of Chicago
        r = get_json(f"https://api.artic.edu/api/v1/artworks/search?q={qq}&limit=12&fields=id,title,image_id,artist_title,thumbnail,"
                     "term_titles,classification_titles,is_public_domain,date_display&query%5Bterm%5D%5Bis_public_domain%5D=true")
        for o in r.get("data") or []:
            cl = " ".join(o.get("classification_titles") or []).lower()
            if not (o.get("is_public_domain") and o.get("image_id") and "paint" in cl):
                continue
            th = o.get("thumbnail") or {}
            out.append(dict(url=f"https://www.artic.edu/iiif/2/{o['image_id']}/full/1686,/0/default.jpg", title=o.get("title") or "",
                            tags=(o.get("term_titles") or []) + ["painting"], desc=f"{(th.get('alt_text') or '')} {o.get('date_display') or ''}".strip(),
                            page=f"https://www.artic.edu/artworks/{o['id']}", licence="CC0 (Art Institute of Chicago)", author=o.get("artist_title") or "",
                            source="Art Institute of Chicago", w=1686, h=int(1686 * th["height"] / th["width"]) if th.get("width") else 0))
    except Exception as e:
        print("  artic:", e, flush=True)
    try:                                                                    # Cleveland Museum of Art
        r = get_json(f"https://openaccess-api.clevelandart.org/api/artworks/?q={qq}&cc0=1&has_image=1&type=Painting&limit=10", timeout=30)
        for o in r.get("data") or []:
            im = (o.get("images") or {}).get("print") or {}
            if not im.get("url"):
                continue
            out.append(dict(url=im["url"], title=o.get("title") or "", tags=[o.get("type") or "Painting"] + (o.get("technique") or "").split(),
                            desc=(o.get("description") or o.get("tombstone") or "")[:400], page=o.get("url") or im["url"], licence="CC0 (Cleveland Museum of Art)",
                            author=((o.get("creators") or [{}])[0].get("description") or "")[:80], source="Cleveland Museum of Art",
                            w=int(im.get("width") or 0), h=int(im.get("height") or 0)))
    except Exception as e:
        print("  cleveland:", e, flush=True)
    return out


PAINT = {"on": False}                # --paintings: search the museums too (a painting scene)


def pins_for(pins, key):
    """Pinterest pins collected in Chrome (tools/pinterest_pins.js) for this key: the original file first, the 736 px copy as
    a fallback. Pinterest records no licence: the creator decides what to publish (every pin is listed in sources.txt)."""
    out = []
    for p in pins.get(key, []):
        u = p.get("url", "")
        if "pinimg.com" not in u:
            continue
        orig = re.sub(r"/(\d+x|\d+x\d+)/", "/originals/", u)
        if orig.endswith(".heic"):                  # Pillow can't read HEIC: the 736 px JPEG copy (still often >= 1080 tall)
            orig = re.sub(r"\.heic$", ".jpg", re.sub(r"/originals/", "/736x/", orig))
        out.append(dict(url=orig, alt_url=re.sub(r"\.heic$", ".jpg", re.sub(r"/(\d+x|\d+x\d+|originals)/", "/736x/", u)), title=p.get("alt") or "", tags=[], desc=p.get("alt") or "",
                        page=p.get("link") or orig, licence="Pinterest pin (rights not recorded)", author="", source="Pinterest", w=0, h=0, via=p.get("look")))
    return out


CHROME = next((c for c in ("/Applications/Google Chrome.app/Contents/MacOS/Google Chrome", os.environ.get("HYPERFRAMES_BROWSER_PATH") or "")
               if c and os.path.exists(c)), "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome")   # else Clyp's own headless Chrome (Windows)
_PIN = threading.Semaphore(2)


def pinterest(q, look=None, limit=25, key=None):
    """All of Pinterest, the main picture library (the owner 2026-11-01: "Pinterest will be our main image find library"), with
    no account or key: the public search page read in headless Chrome, as AURAi's visuals.ts pinWeb does. Asked for
    "<idea> aesthetic <look word> 35mm film photo": logged-out Pinterest has no Less-AI filter and "35mm film photo"
    brings back real photographs. At most two at once; ~15-40 s each. [] when Chrome is missing or nothing loads."""
    if not os.path.exists(CHROME):
        return []
    import tempfile, shutil
    sq = f"{q} aesthetic {look + ' ' if look else ''}35mm film photo"
    page = "https://www.pinterest.com/search/pins/?q=" + urllib.parse.quote(sq)
    prof = tempfile.mkdtemp(prefix="pin-")
    try:
        with _PIN:
            r = subprocess.run([CHROME, "--headless=new", "--disable-gpu", "--mute-audio", "--no-first-run", "--no-default-browser-check",
                                f"--user-data-dir={prof}", "--window-size=1200,1600", "--virtual-time-budget=15000", "--dump-dom", page],
                               capture_output=True, text=True, timeout=70)
        html = r.stdout
    except Exception as e:
        print("  pinterest:", e, flush=True); return []
    finally:
        shutil.rmtree(prof, ignore_errors=True)
    out, seen = [], set()
    for m in re.finditer(r'<img[^>]*?(?:alt="([^"]*)")?[^>]*?src="https://i\.pinimg\.com/236x/([0-9a-f]{2}/[0-9a-f]{2}/[0-9a-f]{2}/[0-9a-f]{32})\.jpg"', html):
        h = m.group(2)
        if h in seen:
            continue
        seen.add(h); alt = (m.group(1) or "").replace("&amp;", "&").strip()
        alt = "" if alt in ("Pin", "Illustration.") else alt
        out.append(dict(url=f"https://i.pinimg.com/originals/{h}.jpg", alt_url=f"https://i.pinimg.com/736x/{h}.jpg", title=alt or q, tags=[], desc=alt,
                        page=page, licence="Pinterest pin (rights not recorded)", author="", source="Pinterest", w=0, h=0, via=key))
        if len(out) >= limit:
            break
    print(f"  pinterest: {len(out)} pins for '{sq}'", flush=True)
    return out


def look_words(looks):
    return {k: [w.lower() for w in LOOKS["looks"][k]["match"]] for k in looks}


STOP = {"a", "an", "the", "of", "and", "with", "on", "in", "for", "to", "at"}


def stem(w):
    return re.sub(r"(ies|es|s|ing|ed)$", "", w) if len(w) > 4 else w


def relevance(c, words):
    """0-1: how many of the idea's own words the picture's title, tags and description carry (the subject comes first)."""
    head = {stem(w) for w in re.findall(r"[a-z0-9]+", " ".join([c["title"], " ".join(c["tags"])]).lower())}
    body = {stem(w) for w in re.findall(r"[a-z0-9]+", c["desc"].lower())}
    need = [stem(w) for w in re.findall(r"[a-z0-9]+", words.lower()) if w not in STOP]
    if not any(w in head for w in need):            # a word buried in a long description is not what the picture shows
        return 0.0
    return sum(1 if w in head else 0.4 if w in body else 0 for w in need) / max(1, len(need))


def meta_score(c, words):
    """0-1 per look: how many of its words the title, tags and description carry."""
    text = " " + re.sub(r"[^a-z0-9 ]+", " ", " ".join([c["title"], " ".join(c["tags"]), c["desc"]]).lower()) + " "
    return {k: min(1.0, sum(1 for w in ws if f" {w} " in text) / 2) for k, ws in words.items()}


def measure(path):
    """What the file really is: size, sharpness, compression and how it reads (None when it can't be opened)."""
    import numpy as np
    from PIL import Image, ImageFilter
    try:
        im = Image.open(path); im.load(); W, H = im.size; im = im.convert("RGB")
    except Exception:
        return None
    s = im.copy(); s.thumbnail((640, 640)); a = np.asarray(s).astype(np.float32) / 255
    g = a @ np.array([0.299, 0.587, 0.114], np.float32)
    lap = np.asarray(s.convert("L").filter(ImageFilter.FIND_EDGES), np.float32)
    mx, mn = a.max(2), a.min(2); sat = np.where(mx > 0, (mx - mn) / np.maximum(mx, 1e-6), 0)
    p5, p50, p95 = np.percentile(g, [5, 50, 95])
    hp = g - np.asarray(Image.fromarray((g * 255).astype("uint8")).filter(ImageFilter.GaussianBlur(1.2)), np.float32) / 255
    e = max(4, round(min(g.shape) * 0.025)); strips = [g[:e], g[-e:], g[:, :e], g[:, -e:]]   # a scanned film border: flat dark or white edges
    framed = sum(1 for st in strips if st.std() < 0.04 and (st.mean() < 0.12 or st.mean() > 0.9) and abs(st.mean() - p50) > 0.2) >= 3
    t = np.asarray(s.convert("L").resize((9, 8)), np.int16); dh = int("".join("1" if v else "0" for v in (t[:, 1:] > t[:, :-1]).flatten()), 2)   # difference hash
    return dict(dh=dh, framed=framed, w=W, h=H, bpp=os.path.getsize(path) * 8 / (W * H), sharp=float(lap.var()), contrast=float(p95 - p5), median=float(p50),
                sat=float(np.median(sat)), warm=float((a[..., 0] - a[..., 2]).mean()), grain=float(np.abs(hp).mean()),
                mono=float(np.median(sat) < 0.08))


def pixel_look(m, looks):
    """0-1 per look from the picture itself (rough on purpose: the words and the eye decide the rest)."""
    c, med, sat, warm, grain, mono = m["contrast"], m["median"], m["sat"], m["warm"], m["grain"], m["mono"]
    clip = lambda x: max(0.0, min(1.0, x))
    f = {"cinematic": clip((c - 0.45) / 0.35) * 0.6 + clip((0.55 - med) / 0.3) * 0.4,                   # strong contrast, low-key light
         "vintage": max(mono, clip((0.35 - sat) / 0.25) * 0.5 + clip(warm / 0.08) * 0.3 + clip(grain / 0.025) * 0.2),
         "dreamy": clip((0.55 - c) / 0.3) * 0.5 + clip((med - 0.45) / 0.3) * 0.5,
         "moody": clip((0.4 - med) / 0.3) * 0.6 + clip((0.35 - sat) / 0.3) * 0.4,
         "romantic": clip(warm / 0.1) * 0.6 + clip((0.6 - c) / 0.3) * 0.4,
         "mysterious": clip((0.3 - sat) / 0.25) * 0.5 + clip((0.45 - med) / 0.3) * 0.5,
         "light": clip(warm / 0.1) * 0.6 + clip((med - 0.35) / 0.3) * 0.4,
         "philosophy": max(mono, clip((0.3 - sat) / 0.25)) * 0.6 + clip((c - 0.4) / 0.4) * 0.4,
         "editorial": clip((0.45 - sat) / 0.3) * 0.4 + clip(warm / 0.08) * 0.3 + clip((c - 0.4) / 0.4) * 0.3,   # natural light, muted, real
         "surreal": clip((0.35 - sat) / 0.3) * 0.5 + clip((0.6 - c) / 0.4) * 0.5}                             # muted teal and sand, soft
    return {k: f.get(k, 0.5) for k in looks}


def quality(m, minside):
    """(ok, reason, 0-1): the bar every picture must pass, then how clean it is."""
    FW, FH = FRAME; up = max(FW / m["w"], FH / m["h"])     # how much it is enlarged to cover the frame
    if min(m["w"], m["h"]) < minside or up > MAXUP:
        return False, f"small ({m['w']}x{m['h']})", 0
    if m.get("framed"):
        return False, "film border", 0
    if m["sharp"] < 60:
        return False, "soft", 0
    if m["w"] * m["h"] > 1.5e6 and m["bpp"] < (0.6 if m["w"] * m["h"] < 4e6 else 0.3):     # big files use fewer bits per pixel
        return False, "over-compressed", 0
    if m["sat"] > 0.55 and m["median"] > 0.6 and m["contrast"] < 0.5:
        return False, "flat bright snapshot", 0
    q = min(1.0, 1 / up) * 0.4 + min(1.0, m["sharp"] / 600) * 0.4 + min(1.0, m["bpp"] / 2.5) * 0.2
    return True, "", q


TEXT_BIN = os.path.join(BRAIN, "bin", "text_box")


def text_tool():
    """Apple Vision text finder (text_box.swift), compiled once; None off a Mac."""
    src = os.path.join(HERE, "text_box.swift")
    if not os.path.exists(TEXT_BIN) or os.path.getmtime(TEXT_BIN) < os.path.getmtime(src):
        os.makedirs(os.path.dirname(TEXT_BIN), exist_ok=True)
        if subprocess.run(["swiftc", "-O", src, "-o", TEXT_BIN], capture_output=True).returncode:
            return None
    return TEXT_BIN


SHORT_STOP = set("""a an the of in on at to for with and or but by from into onto over under near its their his her our your my
this that these those some any someone somebody person people showing shows show while very really just still even all
every each is are was being who which as like""".split())


def written_on(files):
    """Per file: why it fails for words written over it ("" = fine). A title or caption line (letters 3.5% of the
    picture's height or more, across a quarter of its width) or 4+ lines of text (a document, a sign) fail; small text
    that belongs to the scene stays."""
    tool = text_tool()
    if not tool or not files:
        return [""] * len(files)
    out = subprocess.run([tool] + files, capture_output=True, text=True).stdout.split("\n")
    res = []
    for line in out[:len(files)]:
        p = line.split(" ", 3)
        if len(p) < 3 or p[0] == "none":
            res.append(""); continue
        h, w, n = float(p[0]), float(p[1]), int(p[2])
        res.append(f"words on it ({p[3][:24]!r})" if (h >= 0.035 and w >= 0.25) or n >= 4 else "")
    return res + [""] * (len(files) - len(res))


def download(u, f):
    r = subprocess.run(["curl", "-sL", "-m", "25", "-A", UA, "-o", f, u])
    return r.returncode == 0 and os.path.exists(f) and os.path.getsize(f) > 20000


def short(idea, n=3):
    """The subject words of a show idea, for a keyword engine (every word must match, so only a few)."""
    w = [x for x in re.findall(r"[A-Za-z][A-Za-z'-]+", idea or "") if x.lower() not in SHORT_STOP]
    return " ".join(w[:n])


PROOF_OK = re.compile(r"\b(screenshot|infographic|diagram|png|dashboard)\b", re.I)   # a proof picture IS a screenshot


def run_key(key, words, looks, out, n, minside, keep, pins=None, judge=None, web=True, idea=None, words_ok=False,
            show=None, nots=None, proof=False):
    """show / nots: the slot's meaning brief (brain/meaning.py). Each show idea is searched on its own, the judge keeps
    a picture only when it shows one of them, and one closer to a `not` reading (the literal trap) is dropped.
    proof: the slot's mode is "proof" (a real screenshot: an ads dashboard, the study page, analytics), so screenshots,
    words on the picture and the look are allowed; it must still show the idea and not the trap."""
    words_ok = words_ok or proof
    lw = look_words(looks); arts = any(LOOKS["looks"][k].get("art") for k in looks)
    if show:
        qs = []
        for x in show:
            w = short(x)
            qs += [(w, None)] + [(f"{w} {LOOKS['looks'][k]['search'][0]}", k) for k in looks[:2]]
        words = words or " ".join(short(x) for x in show)
    else:
        qs = [(words, None)] + [(f"{words} {s}", k) for k in looks for s in LOOKS["looks"][k]["search"]]
    seen, cands = set(), []
    with cf.ThreadPoolExecutor(6) as ex:
        jobs = {ex.submit(openverse, q, arts and LOOKS["looks"].get(k or "", {}).get("art", False)): (q, k) for q, k in qs} if web else {}
        if web:
            jobs.update({ex.submit(commons, q, minside): (q, k) for q, k in qs})
            if PAINT["on"] or arts:                                       # paintings: the museums, by the scene alone (no look words)
                jobs.update({ex.submit(museums, q, minside): (q, k) for q, k in qs if k is None})
            # Pinterest first (the main library): each show idea once, with the slot's first look word
            for x in (show or [words]):
                k0 = looks[0] if looks else None
                jobs[ex.submit(pinterest, short(x, 5) if show else words, LOOKS["looks"][k0]["search"][0] if k0 else None, 25, k0)] = ("pin", k0)
        results = [(jobs[j], j.result()) for j in cf.as_completed(jobs)] + [((None, None), pins_for(pins or {}, key))]
        for (q, k), found in results:
            for c in found:
                host = urllib.parse.urlparse(c["url"]).netloc.lower()
                if c["url"] in seen or any(b in host or b in c["url"].lower() for b in BAD_HOST) or (BAD_WORD.search(PROOF_OK.sub("", c["title"] + " " + c["desc"][:120]) if proof else c["title"] + " " + c["desc"][:120])):
                    continue
                if c["w"] and c["h"] and (min(c["w"], c["h"]) < minside or max(FRAME[0] / c["w"], FRAME[1] / c["h"]) > MAXUP):
                    continue
                c["rel"] = max([relevance(c, words)] + [relevance(c, short(x)) for x in show or []])
                pin = c["source"] == "Pinterest"
                if c["rel"] < 0.5 and not (judge and (pin or show)):   # with the judge on, the pixels decide (titles are advisory)
                    continue
                seen.add(c["url"]); c["via"] = c.get("via") if pin else k; c["meta"] = meta_score(c, lw); cands.append(c)
    # download the likeliest first: the look words, a look query, then the size the source reports
    cands.sort(key=lambda c: (c["rel"] + sum(c["meta"].values()) + (0.5 if c["via"] else 0) + min(1, min(c["w"], c["h"]) / 3000)), reverse=True)
    pinc = [c for c in cands if c["source"] == "Pinterest"]; webc = [c for c in cands if c["source"] != "Pinterest"]
    cands = pinc[:30] + webc[:max(18, n * 5)]
    tmp = f"{out}/.cand"; os.makedirs(tmp, exist_ok=True)

    def fetch(i_c):
        i, c = i_c; f = f"{tmp}/{key}_{i}.img"
        if not download(c["url"], f) and not (c.get("alt_url") and download(c["alt_url"], f)):
            return None
        m = measure(f)
        if not m:
            return None
        ok, why, q = quality(m, minside)
        c.update(file=f, m=m, ok=ok, why=why, q=q)
        return c
    with cf.ThreadPoolExecutor(6) as ex:
        got = [c for c in ex.map(fetch, enumerate(cands)) if c]
    good = [c for c in got if c["ok"]]
    for c, why in zip(good, [""] * len(good) if words_ok else written_on([c["file"] for c in good])):   # a title, caption or document over the picture (not for a subject made of words: billboards, signs)
        if why:
            c["ok"], c["why"] = False, why
    good = [c for c in good if c["ok"]]
    if judge and good:                   # the picture judge looks at the pixels: does it show the idea, in the look, and not a bad kind?
        fs = [c["file"] for c in good]; vib, bad = judge.vibe(fs, looks)
        if show:
            sub, trap = judge.meaning(fs, show, nots or ())
        else:
            sub, trap = judge.subject(fs, idea or words), [False] * len(fs)
        for c, a, v, b, t in zip(good, sub, vib, bad, trap):
            c["subject"], c["vibe"], c["bad"], c["trap"] = round(float(a), 3), round(float(v), 3), round(float(b), 3), bool(t)
        for c in good:
            if c["trap"]:
                c["ok"], c["why"] = False, "shows the words, not the meaning (judge)"
            elif c["subject"] < 0.35:
                c["ok"], c["why"] = False, "doesn't show it (judge)"
            elif c["bad"] > 0.6 and not proof:
                c["ok"], c["why"] = False, "stock / clip art / text / render (judge)"
            elif c["vibe"] < 0.05 and not proof:     # looks like none of the looks: a line drawing, a sticker, a flat product shot
                c["ok"], c["why"] = False, "not in the look (judge)"
        good = [c for c in good if c["ok"]]
    for c in good:
        px = pixel_look(c["m"], looks)
        fit = max(0.6 * c["meta"][k] + 0.4 * px[k] + (0.2 if c["via"] == k else 0) for k in looks)
        c["look"] = round(min(1.0, fit), 3)
        if judge:
            c["score"] = round(0.45 * c["subject"] + 0.25 * c["vibe"] + 0.15 * c["q"] + 0.15 * c["look"] - (0 if proof else 0.2) * c["bad"], 3)
        else:
            c["score"] = round(0.3 * c["rel"] + 0.3 * c["q"] + 0.4 * c["look"], 3)
        c["best_look"] = max(looks, key=lambda k: 0.6 * c["meta"][k] + 0.4 * px[k] + (0.2 if c["via"] == k else 0))
    good.sort(key=lambda c: c["score"], reverse=True)
    uniq = []
    for c in good:                     # the same photo from two sources (or two sizes) counts once
        if all(bin(c["m"]["dh"] ^ u["m"]["dh"]).count("1") > 6 for u in uniq):
            uniq.append(c)
    good = uniq; kept = []
    for i, c in enumerate(good[:n]):
        f = f"{out}/{key}_{i}.img"; os.replace(c["file"], f); c["file"] = f
        subprocess.run(["ffmpeg", "-v", "error", "-y", "-i", f, "-vf", "scale=360:-2", "-frames:v", "1", f"{out}/{key}_{i}.thumb.jpg"], capture_output=True)
        kept.append(c)
    dropped = [f"{c['why']}" for c in got if not c["ok"]]
    if not keep:
        for c in got:
            if c not in kept and os.path.exists(c["file"]):
                os.remove(c["file"])
    print(f"{key}: {len(kept)} kept of {len(got)} measured ({len(cands)} found)" + (f"; dropped: {', '.join(sorted(set(dropped)))}" if dropped else "")
          + ("" if kept else "  <- nothing passed: try shorter, more concrete words, or another look"), flush=True)
    return kept


def sheets(out, rows):
    from PIL import Image, ImageDraw
    keys = list(rows)
    for part in range(0, len(keys), 8):
        ks = keys[part:part + 8]; n = max([len(rows[k]) for k in ks] + [1])
        sh = Image.new("RGB", (n * 236, len(ks) * 236), "black"); d = ImageDraw.Draw(sh)
        for r, k in enumerate(ks):
            for c, x in enumerate(rows[k]):
                t = Image.open(x["file"].replace(".img", ".thumb.jpg")); t.thumbnail((230, 230))
                sh.paste(t, (c * 236 + (236 - t.width) // 2, r * 236 + (236 - t.height) // 2))
                lab = f"{k}_{c} {x['score']:.2f} {x['best_look']} {x['m']['w']}x{x['m']['h']}" + (f" s{x['subject']:.1f}" if "subject" in x else "") + (" P" if x["source"] == "Pinterest" else "")
                d.rectangle((c * 236 + 3, r * 236 + 3, c * 236 + 233, r * 236 + 19), fill=(0, 0, 0)); d.text((c * 236 + 6, r * 236 + 5), lab, fill="yellow")
        o = f"{out}/sheet_{part // 8}.jpg"; sh.save(o, quality=88); print(o, "rows:", ks)


def main():
    ap = argparse.ArgumentParser(); ap.add_argument("queries"); ap.add_argument("out")
    ap.add_argument("--n", type=int, default=5); ap.add_argument("--look", default=",".join(LOOKS["default"]))
    ap.add_argument("--min", type=int, default=LOOKS["quality"].get("min_short_side", 720)); ap.add_argument("--keep", type=int, default=0)
    ap.add_argument("--pins", help="pins.txt (key|pin id|path|what it shows, from tools/pinterest_pins.js in Chrome) or pins.json {key: [{url, alt, link}]}")
    ap.add_argument("--no-web", action="store_true", help="Pinterest pins only, no Openverse / Commons")
    ap.add_argument("--no-judge", action="store_true")
    ap.add_argument("--paintings", action="store_true", help="a painting scene: also search public-domain paintings at The Met, "
                    "the Art Institute of Chicago and the Cleveland Museum of Art (free, no key), by the scene in plain words")
    ap.add_argument("--frame", help="the slot the pictures fill, WxH (default 1080x1920; 1080x960 for a split half)")
    ap.add_argument("--meaning", help="meaning.json (brain/meaning.py): search each slot's show ideas and judge by its meaning; "
                                      "then `queries` may be '-' (every slot) or a file of slot ids / query lines")
    ap.add_argument("--slots", help="with --meaning: only these slot ids (comma separated)")
    ap.add_argument("--keywords", action="store_true", help="allow query lines with no idea sentence: ONLY for a named product, logo, "
                                                            "app or person (the real one), never to show what a line means")
    a = ap.parse_args(); os.makedirs(a.out, exist_ok=True); PAINT["on"] = a.paintings
    global FRAME
    if a.frame:
        FRAME = [int(v) for v in a.frame.lower().split("x")]
    sys.path.insert(0, BRAIN)
    from brain import judge as J
    jd = None if a.no_judge or not J.available() else J.Judge()
    if not jd and not a.no_judge:
        print("NOTE: the picture judge is not downloaded: ranking by words and pixels only", flush=True)
    pins = {}
    if a.pins and a.pins.endswith(".json"):
        pins = json.load(open(a.pins, encoding="utf-8"))
    elif a.pins:                         # pins.txt: key|pin id|path under i.pinimg.com/originals/|what it shows (pinterest_pins.js lines)
        for line in open(a.pins, encoding="utf-8"):
            p = line.rstrip("\n").split("|")
            if len(p) >= 3 and p[2]:
                pins.setdefault(p[0], []).append({"url": "https://i.pinimg.com/originals/" + p[2], "alt": p[3] if len(p) > 3 else "",
                                                  "link": f"https://www.pinterest.com/pin/{p[1]}/" if p[1] else ""})
    base = [k.strip() for k in a.look.split(",") if k.strip()]
    bad = [k for k in base if k not in LOOKS["looks"]]
    if bad:
        sys.exit(f"unknown look {bad}: one of {', '.join(LOOKS['looks'])}")
    if not a.meaning and a.queries != "-" and not a.keywords:      # meaning first (the owner 2026-11-09): no keyword-only hunts
        bare = [l.split("|")[0].strip() for l in open(a.queries, encoding="utf-8") if "|" in l and not l.strip().startswith("#")
                and not (len(l.split("|")) > 3 and l.split("|")[3].strip())]
        if bare:
            sys.exit("these lines have no idea sentence (4th field), so they would search by keyword: " + ", ".join(bare[:8]) +
                     "\nWrite the meaning brief and pass --meaning W/meaning.json (brain meaning skeleton|check), or add what the "
                     "line MEANS as the 4th field. --keywords only for a named product, logo, app or person.")
    rows, src = {}, []
    if a.meaning:
        from brain import meaning as MB
        brief = MB.load(a.meaning)
        want = [x.strip() for x in a.slots.split(",")] if a.slots else list((brief or {}).get("slots", {}))
        probs = MB.check(dict(brief, slots={sid: (brief.get("slots") or {}).get(sid, {}) for sid in want}), need=want) if brief else [MB.HOW]   # the whole-video plan first, then these slots
        if probs:
            sys.exit("meaning brief not ready:\n  - " + "\n  - ".join(probs))
        for sid in want:
            sb = brief["slots"][sid]
            looks = [k for k in sb.get("looks", []) if k in LOOKS["looks"]] or base
            show = list(sb.get("show") or [])
            thing = (sb.get("thing") or "").strip()      # Keyframes (the owner 2026-11-13): the REAL thing the line is about is searched first
            if thing and sb.get("mode") in ("real", "proof") and not MB.VIDEO_CUE.search(thing) \
                    and thing.lower() not in [x.lower() for x in show]:      # a video thing is fetched by real_covers.py, not here
                show = [thing] + show
            rows[sid] = run_key(sid, "", looks, a.out, a.n, a.min, a.keep, pins, jd, not a.no_web, sb.get("understand") or sb.get("means"),
                                bool(sb.get("words_ok")), show=show, nots=sb.get("not"), proof=sb.get("mode") == "proof")
            src += [f"{os.path.basename(c['file'])} | {c['title']} | {c['page']} | {c['licence']} | {c['author']} | via {c['source']}" for c in rows[sid]]
    for line in (open(a.queries, encoding="utf-8") if a.queries != "-" else []):
        if "|" not in line or line.strip().startswith("#"):
            continue
        parts = [p.strip() for p in line.strip().split("|")]
        key, words = parts[0], parts[1]; idea = parts[3] if len(parts) > 3 and parts[3] else None; looks = [k for k in (parts[2].split(",") if len(parts) > 2 and parts[2] else base) if k in LOOKS["looks"]] or base
        words_ok = len(parts) > 4 and parts[4].lower() == "words-ok"      # 5th field: the subject IS words (a billboard, a sign)
        rows[key] = run_key(key, words, looks, a.out, a.n, a.min, a.keep, pins, jd, not a.no_web, idea, words_ok)
        src += [f"{os.path.basename(c['file'])} | {c['title']} | {c['page']} | {c['licence']} | {c['author']} | via {c['source']}" for c in rows[key]]
    sheets(a.out, rows)
    with open(f"{a.out}/sources.txt", "a", encoding="utf-8") as f:
        f.write("\n".join(src) + ("\n" if src else ""))
    json.dump({k: [{x: c[x] for x in ("file", "score", "rel", "look", "best_look", "q", "via", "title", "page", "licence", "source") if x in c} | {x: c[x] for x in ("subject", "vibe", "bad") if x in c} | {"size": f"{c['m']['w']}x{c['m']['h']}"} for c in v]
               for k, v in rows.items()}, open(f"{a.out}/scores.json", "w"), indent=1, ensure_ascii=False)


if __name__ == "__main__":
    main()
