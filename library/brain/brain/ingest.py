"""Turn every library into asset rows, reusing the metadata that already exists. Every source is read only.
Re-running is incremental: an asset whose text and file stamp are unchanged is skipped (and never re-embedded).

Where each source goes:
  global.db (every client)   AURAi kit pieces, layouts, motion presets, text looks, graphics snippets, HyperFrames
                             registry items, songs, sound effects, the licensed library pictures
  client "default" (the owner)     the owner's B-roll, the stills of the owner's own footage, the creator-studio renders on the owner's footage
  client <id>                that client's own B-roll folder (--broll)

Licence classes come from each source's own record (licence.py); nothing is assumed cleared without one.
"""
import hashlib, json, os, re

from . import db, licence, paths
from .embed import text_hash

SFX_LICENCE = {   # by folder (library/sfx/<folder>)
    "cc0-editing-videos": "CC0",
    "Meme SFX 2026-11-29": "CC0 1.0 (Freesound, each page checked 2026-11-29: public domain dedication, commercial use OK, no credit needed)",
    "Creator packs 2026-11-07": "unknown: cut from other creators' reels",
    "epidemic": "Epidemic Sound (the owner's subscription; each user needs their own)",
    "Drive SFX 2026-11-26": "unknown: shared Drive folder SFX 2026-11-26, sources not recorded; not for buyers or clients",
    "Drive SFX 2026-11-21": "unknown: shared Drive pack 2026-11-21, sources mixed (stock-subscription files, Pixabay uploads, other creators' cuts); not for buyers or clients",
}
TYPE_OF = {   # index.json "type" -> asset type
    "aura-motion preset": "motion", "hyperframes registry component": "motion", "hyperframes registry block": "motion",
    "creator-studio effect (rendered on the owner)": "motion",
    "aura-kit piece": "graphic", "aura-kit vibe": "graphic", "aura-kit layout": "layout", "hyperframes graphics snippet": "graphic",
    "text look": "text", "creator-studio caption style (rendered on the owner)": "text",
    "song": "music", "sound effect": "sfx",
}
AURAI_OWN = "AURAi's own kit (the owner's code)"
HF_LICENCE = "Apache-2.0 (HyperFrames registry, github.com/heygen-com/hyperframes; no per-item override)"
# fonts with a known open licence. English: AURAi chose only Google Fonts (OFL / Apache, textLooks.ts:114).
OPEN_MY_FONTS = {"Noto Sans Myanmar", "Noto Serif Myanmar", "Padauk"}
INDEX_TYPES = ["motion", "graphic", "layout", "text", "music", "sfx"]


def _stamp(p):
    """size:mtime of a local file (cheap; changes when the file does). None when it isn't on disk."""
    try:
        st = os.stat(p); return f"{st.st_size}:{int(st.st_mtime)}"
    except (OSError, TypeError):
        return None


def _clean(s):
    return re.sub(r"\s+", " ", str(s or "")).strip()


def _finish(a):
    a["text"] = _clean(a["text"])
    a["tags"] = [_clean(t) for t in a.get("tags") or [] if isinstance(t, str) and t.strip()]   # coordinate lists etc. dropped
    a["licence_class"] = licence.classify(a.get("licence"), a.pop("_src", ""))
    a["text_hash"] = text_hash(a["text"] + "|" + " ".join(a["tags"]))
    return a


def _orientation(w, h):
    return None if not (w and h) else "vertical" if h > w else "horizontal" if w > h else "square"


# ---------------------------------------------------------------- library/index.json (+ music and sfx profiles)
def library_items(open_en_fonts=None):
    idx = json.load(open(paths.INDEX))
    # A buyer's Clyp ships no songs (licensed to the owner), so there may be no music profile: then no songs, not a crash.
    songs = {s["id"]: s for s in json.load(open(paths.MUSIC_PROFILE))["songs"]} if os.path.exists(paths.MUSIC_PROFILE) else {}
    roles = json.load(open(paths.SFX_ROLES)) if os.path.exists(paths.SFX_ROLES) else {}     # dev-side files: not in a buyer's Clyp
    pool_what = {k: v.get("what", "") for k, v in roles.get("pools", {}).items()}
    role_of_pool = {}
    for r, v in roles.get("roles", {}).items():
        role_of_pool.setdefault(v.get("pool"), []).append(r)
    sit_of_file = {}
    for k, v in (json.load(open(paths.SFX_KIT)) if os.path.exists(paths.SFX_KIT) else {}).get("situations", {}).items():
        for f in v.get("files", []):
            sit_of_file.setdefault(f["name"], []).append(f"{k}: {v.get('what', '')}")
    if open_en_fonts is None:
        tl = f"{paths.LIB}/text/text-looks.json"
        open_en_fonts = set(json.load(open(tl)).get("fonts", {}).get("en", [])) if os.path.exists(tl) else set()

    from . import hfblock
    hf_ok = hfblock.status()
    for it in idx["items"]:
        t = TYPE_OF.get(it["type"])
        if not t:
            continue
        files = it.get("files") or []
        path = files[0] if files else None
        if path and not os.path.exists(path):
            continue                                   # not on disk: left out, so the run flags it missing
        pre = it["id"].split(":", 1)[0]
        a = dict(id=it["id"], type=t, subtype=it["type"], role=it.get("offer"), scope="global", name=it.get("name"),
                 path=path, preview=it.get("preview"), thumb=it.get("thumb"), duration=it.get("duration") or None,
                 tags=list(it.get("tags") or []), meta=it, src_hash=_stamp(path) if t in ("music", "sfx") else None)
        desc = [f"{it['type']}: {it.get('name')}.", it.get("description", "")]
        if it.get("avoid"): desc.append(f"Avoid: {it['avoid']}")
        if it.get("note"): desc.append(it["note"])
        if it.get("layouts"): desc.append("Layouts: " + ", ".join(it["layouts"]))
        if it.get("sfx"): desc.append(f"Sound: {it['sfx']}")

        if pre in ("kit", "layout", "preset", "vibe"):
            a["licence"] = AURAI_OWN
            if pre == "vibe":                          # a vibe draws one of its kit pieces in its own world (lib_option.py vibe:)
                desc.append("A talking-head vibe: its pieces " + ", ".join(it.get("pieces") or []) + ". " + " ".join(it.get("uses") or []))
        elif pre == "gfx":
            a["licence"] = next((x for x in a["tags"] if isinstance(x, str) and re.match(r"CC0|MIT|Apache", x)), None)
        elif pre == "hf":
            m = re.search(r"\(([^()]*\bMIT)\)", it.get("description", ""))
            a["licence"] = f"MIT ({m.group(1)})" if m else HF_LICENCE
            st = hf_ok.get(it["id"][3:])
            if st and st.get("ok"):                    # installed and passed the 9:16 still test: a real Visuals option
                a["type"], a["role"] = "graphic", "visuals-option"
                a["meta"] = dict(it, layouts=st["fits"])
                desc.append("Moving graphic (HyperFrames block). Shows as: " + ", ".join(
                    {"fill": "the whole 9:16 frame", "band": "a 16:9 band on a split screen, the camera below"}[f] for f in st["fits"]) + ".")
        elif pre == "capfx":                           # finished renders on the owner's own footage: his, and reference only
            a["scope"], a["licence"] = "client:default", "the owner's own footage (render)"
        elif pre == "look":
            fonts = [x for x in a["tags"][1:] if isinstance(x, str) and x != "box"]
            closed = [f for f in fonts if f not in open_en_fonts and f not in OPEN_MY_FONTS]
            a["licence"] = (AURAI_OWN + "; open fonts (OFL / Apache)") if not closed else \
                           f"font licence not recorded: {', '.join(closed)}"
            a["_src"] = "myanmar-font" if closed else ""
            if it.get("css_my"): a["tags"].append("myanmar")
            desc.append("Fonts: " + ", ".join(fonts) + ".")

        if t == "music":
            s = songs.get(it["id"].split(":", 1)[1], {})
            desc = [f"Song '{it.get('name')}'" + (f" by {s['artist']}" if s.get("artist") else "") + ".",
                    "Vibes: " + ", ".join(s.get("vibes", [])) + ".", f"Energy {s.get('energy', '?')}.",
                    f"Tempo {round(s['tempo'])} bpm." if s.get("tempo") else "",
                    "Dynamic, builds and drops." if (s.get("dynamics_db") or 0) > 8 else "Steady level.",
                    "Busy rhythm." if (s.get("onsets_per_s") or 0) > 3 else "Sparse rhythm.",
                    "the owner's taste." if s.get("jet_taste") else "", s.get("note") or ""]
            a["meta"] = {**it, "profile": s}
            a["licence"], a["_src"] = None, "music-library"     # rights for AURAi's songs were never recorded
            a["quality"] = 1.0 if s.get("jet_taste") else 0.6
        if t == "sfx":
            pools = [x.split(":", 1)[1] for x in a["tags"] if isinstance(x, str) and x.startswith("pool:")]
            fname = os.path.basename(path or "")
            desc = [f"Sound effect {it.get('name')} ({it.get('duration') or '?'} s)."]
            for p in pools:
                desc.append(f"{pool_what.get(p, '')}. Role: {', '.join(role_of_pool.get(p, [p]))}.")
            desc += sit_of_file.get(fname, [])
            desc.append(f"Folder: {it.get('folder', '')}. " + " ".join(re.split(r"[_\-\s.]+", it.get("name", ""))))
            a["licence"] = SFX_LICENCE.get(it.get("folder"))
            a["_src"] = re.sub(r"[^a-z0-9]+", "-", (it.get("folder") or "sfx").lower()).strip("-")
        a["text"] = " ".join(x for x in desc if x)
        yield _finish(a)


# ---------------------------------------------------------------- library/images + SOURCES.md
LIC_RE = r"CC0|CC BY[-A-Z0-9. ]*|public domain|unsplash licen[cs]e[^|—]*|pexels licen[cs]e|pixabay licen[cs]e|own footage|licen[cs]e"


def _sources():
    """{filename: (title, licence, author, line)} from library/images/SOURCES.md. Four line formats live there
    (`a.jpg — title — url — licence — author`, `a.jpg | title | url | licence | author`, `a.jpg: url | licence | note`,
    `a.jpg | pinterest-url | "query" | family`). A file re-pulled later keeps its name, so the LAST line for a name
    describes the file on disk. A Pinterest pin records no licence: it stays unknown."""
    out, f = {}, f"{paths.IMAGES}/SOURCES.md"
    if not os.path.exists(f):
        return out
    for line in open(f, encoding="utf-8"):
        if not line.startswith("- "):
            continue
        body = line[2:].strip()
        m = re.match(r"([\w.,\- ]+?\.(?:jpe?g|png|webp)(?:\s*,\s*[\w.\-]+\.(?:jpe?g|png|webp))*)\s*(?::\s+|\s+[—|]\s+)(.*)", body, re.I)
        if not m:
            continue
        names = [n.strip() for n in m.group(1).split(",")]
        parts = [p.strip() for p in re.split(r"\s+[—|]\s+", m.group(2))]
        urls = [p for p in parts if p.startswith("http")]
        rest = [p for p in parts if not p.startswith("http")]
        lic = next((p for p in rest if re.search(LIC_RE, p, re.I)), "")
        if not lic and any("pinimg.com" in u or "pinterest" in u for u in urls):
            lic = "Pinterest pin (rights not recorded)"
        others = [p for p in rest if p != lic]
        title = others[0].strip('"') if others else names[0]
        author = others[1] if len(others) > 1 and not others[1].startswith('"') else ""
        for n in names:
            out[n] = (title, lic, author, line.strip())
    return out


def image_items():
    src = _sources()
    try:   # our own descriptions for pictures whose only description was a file name (library/images stays untouched)
        fix = json.load(open(f"{paths.BRAIN}/descriptions.json", encoding="utf-8")).get("pictures", {})
    except (OSError, ValueError):
        fix = {}
    from PIL import Image
    for f in sorted(os.listdir(paths.IMAGES)):
        if not re.search(r"\.(jpe?g|png|webp)$", f, re.I):
            continue
        p = f"{paths.IMAGES}/{f}"
        title, lic, author, line = src.get(f, (f, "", "", ""))
        if f in fix:
            title = fix[f]["text"]; lic = fix[f].get("licence") or lic
            author = author or ("the owner" if licence.classify(lic) == "own" else "")
        try:
            w, h = Image.open(p).size
        except Exception:
            w = h = None
        own = licence.classify(lic) == "own"
        yield _finish(dict(
            id="img:" + hashlib.sha1(f.encode()).hexdigest()[:12], type="image", subtype="still", role="visuals-option",
            scope="client:default" if own else "global",          # stills of the owner's own footage are his, not every client's
            name=f, path=p, preview=p, thumb=p, w=w, h=h, orientation=_orientation(w, h),
            licence=lic or None, _src="pinterest" if lic.startswith("Pinterest") else "library-images", tags=re.split(r"[-_.]", f.rsplit(".", 1)[0]),
            text=f"Picture: {title}. {re.sub('[-_]', ' ', f.rsplit('.', 1)[0])}." + (f" By {author}." if author else ""),
            meta={"source_line": line, "author": author}, src_hash=_stamp(p)))


# ---------------------------------------------------------------- a client's B-roll folder (already described)
def drive_twins(folders):
    """The same Drive file in two B-roll libraries (the owner 2026-11-26: "make sure our entire editing system grasp all well that
    has been sort out"): a Drive folder sorted from its link (library/broll-linked) whose files are also downloaded in a
    described folder on this Mac. {drive id: (folder, clip)} for every clip that carries a drive_id, so broll_items can
    index each clip ONCE: the copy on this Mac (it plays without a download), with the sort's place, words and tags added,
    and left out when the clip was removed in Sort footage."""
    out = {}
    for f in folders:
        try:
            lib = json.load(open(f"{f}/.broll/library.json"))
        except Exception:
            continue
        for c in lib.get("clips", {}).values():
            if c.get("drive_id"):
                out.setdefault(c["drive_id"], {})[f] = c
    return out


def broll_items(folder: str, client: str, twins=None):
    """<folder>/.broll/library.json from AURAi's describer. Duplicates, unusable and not-on-disk clips are left out.
    twins (drive_twins()): a linked clip whose file is downloaded in another described folder is left to that copy, and
    that copy carries the sort's words, or is left out when the sort removed it."""
    lib = json.load(open(f"{folder}/.broll/library.json"))
    linked = os.path.abspath(folder) == os.path.abspath(paths.LINKED_BROLL)
    for key, c in lib["clips"].items():
        if c.get("dup_of") or c.get("unusable"):
            continue
        p = os.path.join(folder, c["path"])
        if not os.path.exists(p) and not c.get("drive_id"):      # a linked Drive clip is remembered, not downloaded (remote.py)
            continue
        pair = (twins or {}).get(c.get("drive_id")) or {}
        if linked and any(f != folder and os.path.exists(os.path.join(f, o["path"])) for f, o in pair.items()):
            continue                                              # downloaded on this Mac: that copy stands for it
        sorted_as = None if linked else pair.get(paths.LINKED_BROLL)
        if sorted_as and sorted_as.get("unusable"):
            continue                                              # removed in Sort footage: the AI leaves it out everywhere
        w, h = c.get("w"), c.get("h")
        text = (f"B-roll: {c.get('what', '')}. Mood {c.get('mood', '')}. Camera motion {c.get('motion', '')}, "
                f"energy {c.get('energy', '')}/5. Shot {c.get('shot', '')}. Folder: {os.path.dirname(c['path'])}.")
        if sorted_as:
            text += f" Sorted as {os.path.dirname(sorted_as['path']).split('/')[-1]}: {sorted_as.get('what', '')}."
            c = dict(c, tags=list(dict.fromkeys(c.get("tags", []) + sorted_as.get("tags", []) + [os.path.dirname(sorted_as["path"]).split("/")[-1].lower()])))
        yield _finish(dict(
            id=f"broll:{key}", type="broll", subtype=os.path.dirname(c["path"]), role="visuals-option",
            scope=f"client:{client}", name=os.path.basename(c["path"]), path=p, preview=c.get("sheet"), thumb=c.get("sheet"),
            duration=c.get("duration"), w=w, h=h, orientation=_orientation(w, h), licence="client's own footage",
            tags=c.get("tags", []) + c.get("folder_words", []), text=text, quality=(c.get("energy") or 3) / 5,
            meta=c, src_hash=_stamp(p) if os.path.exists(p) else "drive:" + str(c.get("drive_id"))))


# ---------------------------------------------------------------- runner
_MEANINGS = None


def meanings():
    """{asset id: "Stands for: ..."} from library/brain/meanings/*.json (Claude-written: what each asset can stand for,
    the owner 2026-11-09 "match with context and meaning, not keyword"). Three shapes: a list of ideas; a picture's
    {"shows", "stands_for"}; a sound's {"sound", "use_for"}."""
    global _MEANINGS
    if _MEANINGS is None:
        _MEANINGS = {}
        d = os.path.join(paths.BRAIN, "meanings")
        for f in sorted(os.listdir(d)) if os.path.isdir(d) else []:
            if not f.endswith(".json"):
                continue
            for i, v in json.load(open(os.path.join(d, f), encoding="utf-8")).items():
                if isinstance(v, list):
                    t = "Stands for: " + ", ".join(v) + "."
                elif isinstance(v, dict) and "stands_for" in v:
                    t = f"Shows: {v.get('shows', '')}. Stands for: " + ", ".join(v["stands_for"]) + "."
                elif isinstance(v, dict) and "use_for" in v:
                    t = f"Sounds like: {v.get('sound', '')}. Use for: " + ", ".join(v["use_for"]) + "."
                else:
                    continue
                _MEANINGS[i] = _clean(t)
    return _MEANINGS


def with_meaning(a):
    """The asset's text plus what it stands for (re-hashed, so the embedding refreshes)."""
    m = meanings().get(a["id"])
    if m and m not in a["text"]:
        a["text"] = f"{a['text']} {m}"
        a["text_hash"] = text_hash(a["text"] + "|" + " ".join(a["tags"]))
    return a


def run(cons: dict, items, types, log=print):
    """Upsert items into the file their scope names (cons: {scope: connection}). An item whose scope has no open file
    is skipped, never written elsewhere. Afterwards, assets of `types` that this run didn't see are flagged missing."""
    seen = {s: set() for s in cons}
    counts = {"new": 0, "changed": 0, "same": 0, "error": 0, "skipped_scope": 0}
    for a in items:
        con = cons.get(a["scope"])
        if con is None:
            counts["skipped_scope"] += 1; continue
        try:
            a = with_meaning(a)
            counts[db.upsert(con, a)] += 1
            seen[a["scope"]].add(a["id"])
        except Exception as e:   # one bad asset never stops the run
            counts["error"] += 1
            log(f"  error {a.get('id')}: {e}")
    counts["missing"] = sum(db.mark_missing(con, types, seen[s]) for s, con in cons.items())
    for con in cons.values():
        con.commit()
    return {k: v for k, v in counts.items() if v}
