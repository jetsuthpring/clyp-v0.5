#!/usr/bin/env python3
"""real_covers.py: REAL video covers and thumbnails for the pictures INSIDE a graphic (Clyp, 2026-11-09).

the owner on raw yap 2, "So if you have viral video, use this rephrasing method": the Instagram reels grid behind his head was
filled with a phone at sunset, a camera rig and a ring light, the same 12 stock photos in every graphic of the video.
"its not the viral video, its just using some random phone image" ... "our rag system should give us great sugestion
on motion grpahic, photo/image that suit best with context meaning".

A tile inside an interface IS something: a viral reel, three videos on the same idea, a channel full of videos. So it
gets the real one, found by what it means, with its real title and view count (the depth-UI style's own rule: real
thumbnails, names and figures only). Free, no key: YouTube's public search page through curl, thumbnails from i.ytimg.

  real_covers.py "<search>" OUTDIR [--shorts] [--min-views 1000000] [--max-views 20000] [--n 6] [--key viral]
  real_covers.py --meaning meaning.json --slot s4 OUTDIR      # the slot's `find` and every `inside` entry with `find`

`inside` in a meaning brief slot (brain/meaning.py) lists what each picture in the graphic is:
  {"is": "the viral reel", "show": "a real get-rich short with millions of views",
   "find": "get rich", "shorts": true, "min_views": 1000000, "n": 1}

Writes OUTDIR/<key>_<i>.jpg (vertical 9:16 cover for a short, 16:9 for a video), sources.txt
(file | title | views | channel | url) and covers.json, then sheet.jpg. Pick by MEANING from the sheet: the cover has
to show the thing the tile is (a get-rich short for "your viral video" in a get-rich example, not any short).
"""
import argparse, json, os, re, subprocess, sys, urllib.parse

UA = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124 Safari/537.36"


def curl(url, out=None):
    args = ["curl", "-sL", "-m", "25", "-A", UA, "-H", "Accept-Language: en-US,en", "-b", "CONSENT=YES+1"]
    if out:
        r = subprocess.run(args + ["-o", out, "-w", "%{http_code}", url], capture_output=True, text=True)
        return r.stdout.strip() == "200" and os.path.exists(out) and os.path.getsize(out) > 3000
    return subprocess.run(args + [url], capture_output=True, text=True).stdout


def views_n(text):
    """'2.9M views' / '1,291,392 views' / '820K views' -> int (0 when unknown)."""
    t = (text or "").replace(",", "").lower()
    m = re.search(r"([\d.]+)\s*([kmb]?)", t)
    if not m:
        return 0
    return int(float(m.group(1)) * {"": 1, "k": 1e3, "m": 1e6, "b": 1e9}[m.group(2)])


def _walk(o, out):
    if isinstance(o, dict):
        v = o.get("videoRenderer")
        if v:
            out.append({"kind": "video", "id": v.get("videoId"),
                        "title": "".join(r.get("text", "") for r in v.get("title", {}).get("runs", [])),
                        "views": (v.get("viewCountText") or {}).get("simpleText", ""),
                        "channel": ((v.get("ownerText") or {}).get("runs") or [{}])[0].get("text", "")})
        v = o.get("shortsLockupViewModel")
        if v:
            vid = v.get("onTap", {}).get("innertubeCommand", {}).get("reelWatchEndpoint", {}).get("videoId")
            md = v.get("overlayMetadata", {})
            out.append({"kind": "short", "id": vid, "title": md.get("primaryText", {}).get("content", ""),
                        "views": md.get("secondaryText", {}).get("content", ""), "channel": ""})
        for x in o.values():
            _walk(x, out)
    elif isinstance(o, list):
        for x in o:
            _walk(x, out)


def search(q, shorts=False):
    url = "https://www.youtube.com/results?search_query=" + urllib.parse.quote(q) + ("&sp=EgIYAQ%3D%3D" if shorts else "")
    html = curl(url)
    m = re.search(r"var ytInitialData = (\{.*?\});</script>", html)
    if not m:
        return []
    out, seen = [], set()
    _walk(json.loads(m.group(1)), out)
    res = []
    for r in out:
        if r["id"] and r["id"] not in seen and (r["kind"] == "short") == bool(shorts):
            seen.add(r["id"]); r["views_n"] = views_n(r["views"]); res.append(r)
    return res


def fetch(q, outdir, key, shorts=False, min_views=0, n=6, max_views=0):
    os.makedirs(outdir, exist_ok=True)
    cj = os.path.join(outdir, "covers.json")
    have = {r.get("id") for r in (json.load(open(cj)) if os.path.exists(cj) else [])}   # one video, one file
    got = []
    for r in search(q, shorts):
        if r["views_n"] < min_views or (max_views and r["views_n"] > max_views) or r["id"] in have:
            continue
        f = os.path.join(outdir, f"{key}_{len(got)}.jpg")
        for k in (("oar2", "oardefault") if shorts else ("maxresdefault", "hq720", "hqdefault")):
            if curl(f"https://i.ytimg.com/vi/{r['id']}/{k}.jpg", f):
                r.update(file=f, url=("https://www.youtube.com/shorts/" if shorts else "https://www.youtube.com/watch?v=") + r["id"], query=q, key=key)
                got.append(r)
                break
        if len(got) >= n:
            break
    return got


def sheet(items, path):
    from PIL import Image, ImageDraw
    if not items:
        return
    W, H, cols = 240, 427, 6
    rows = (len(items) + cols - 1) // cols
    sh = Image.new("RGB", (cols * W, rows * (H + 46)), "white"); d = ImageDraw.Draw(sh)
    for i, r in enumerate(items):
        im = Image.open(r["file"]).convert("RGB"); im.thumbnail((W - 6, H))
        x, y = (i % cols) * W, (i // cols) * (H + 46)
        sh.paste(im, (x + 3, y + 40))
        d.text((x + 4, y + 2), f"{os.path.basename(r['file'])}  {r['views']}", fill="black")
        d.text((x + 4, y + 18), r["title"][:38], fill="black")
    sh.save(path, quality=82)


def main():
    ap = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    ap.add_argument("query", nargs="?"); ap.add_argument("outdir")
    ap.add_argument("--shorts", action="store_true"); ap.add_argument("--min-views", type=int, default=0)
    ap.add_argument("--n", type=int, default=6); ap.add_argument("--max-views", type=int, default=0); ap.add_argument("--key", default="cover")
    ap.add_argument("--meaning"); ap.add_argument("--slot")
    a = ap.parse_args()
    jobs = []
    if a.meaning:
        brief = json.load(open(a.meaning, encoding="utf-8"))
        s = (brief.get("slots") or {}).get(a.slot) or {}
        for i, x in enumerate(s.get("inside") or []):
            if x.get("find"):
                jobs.append((x["find"], f"{a.slot}_{i}", bool(x.get("shorts")), int(x.get("min_views") or 0), int(x.get("n") or 4) + 3, int(x.get("max_views") or 0)))
        f = s.get("find")
        if isinstance(f, dict) and f.get("q"):
            jobs.append((f["q"], a.slot, bool(f.get("shorts")), int(f.get("min_views") or 0), int(f.get("n") or 4) + 3, int(f.get("max_views") or 0)))
        if not jobs:
            sys.exit(f"{a.slot}: no `inside` entry with `find` in {a.meaning}")
    elif a.query:
        jobs.append((a.query, a.key, a.shorts, a.min_views, a.n, a.max_views))
    else:
        sys.exit("give a search, or --meaning meaning.json --slot sN")
    items = []
    for q, key, sh, mv, n, xv in jobs:
        got = fetch(q, a.outdir, key, sh, mv, n, xv)
        print(f"{key}: '{q}'{' shorts' if sh else ''} -> {len(got)}")
        items += got
    with open(os.path.join(a.outdir, "sources.txt"), "a", encoding="utf-8") as f:
        for r in items:
            f.write(f"{os.path.basename(r['file'])} | {r['title']} | {r['views']} | {r['channel']} | {r['url']}\n")
    old = []
    cj = os.path.join(a.outdir, "covers.json")
    if os.path.exists(cj):
        old = [r for r in json.load(open(cj)) if r.get("file") not in {x["file"] for x in items}]
    json.dump(old + items, open(cj, "w"), indent=1, ensure_ascii=False)
    sheet(old + items, os.path.join(a.outdir, "sheet.jpg"))
    for r in items:
        print(f"  {os.path.basename(r['file'])}\t{r['views']}\t{r['title'][:70]}")


if __name__ == "__main__":
    main()
