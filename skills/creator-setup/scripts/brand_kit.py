#!/usr/bin/env python3
"""The creator's visual brand kit: one designed page, and the brand kits behind it. Standard library only, so it works
for a buyer of the bundle with no Clyp.

    python3 scripts/brand_kit.py                    make the default kit's page -> ~/.claude/creator-profile/brand-kit.html
    python3 scripts/brand_kit.py --kit <id>         the same for another kit (brand-kits/<id>/brand-kit.html)
        --out <file>   write here instead       --stdout   print the page       --open   open it in the default browser
        --asset-url <prefix>   link pictures and fonts (<prefix><slot>) instead of embedding them (Clyp's live page)
    python3 scripts/brand_kit.py migrate            make or refresh the default kit from the profile (nothing to answer)
    python3 scripts/brand_kit.py list               every kit, JSON
    python3 scripts/brand_kit.py show <id>          one kit with its real file paths, JSON
    python3 scripts/brand_kit.py new "<name>" [--from <id>]    a new kit (a copy of default, or of --from), JSON
    python3 scripts/brand_kit.py set <id> '<json>'  change fields, JSON back. "-" reads the JSON from stdin
    python3 scripts/brand_kit.py asset <id> <slot> <file>      add or replace logo_light, logo_dark or avatar
    python3 scripts/brand_kit.py clear <id> <slot>             remove that picture
    python3 scripts/brand_kit.py delete <id>        remove a kit (never default)
    python3 scripts/brand_kit.py brief <id> [--project <folder>] [--skill <skill> ...]   the BRAND KIT lines of a brief
    python3 scripts/brand_kit.py for-video <project folder> --kit <id> --skill <skill> [--skill <skill> ...]
        A private copy of each style skill, filled with this kit, in <project>/work/brand-kit/. The installed skills and
        profile.json are never touched: that is how a client's kit reaches one video.

A kit is ~/.claude/creator-profile/brand-kits/<id>/kit.json plus its pictures and fonts. `default` mirrors profile.json:
every read of it comes from the profile, so nothing that already reads the profile changes, and editing it writes the
profile (run scripts/apply_all.py afterwards to re-fill the skills; Clyp does that for you).
"""
import base64, datetime, glob, html, json, os, re, shutil, subprocess, sys, time, unicodedata, zlib

PDIR = os.path.expanduser(os.environ.get("CREATOR_PROFILE_DIR", "~/.claude/creator-profile"))
PFILE = f"{PDIR}/profile.json"
KITS = f"{PDIR}/brand-kits"
SKILLS = os.path.expanduser(os.environ.get("CREATOR_SKILLS_DIR", "~/.claude/skills"))
HERE = os.path.dirname(os.path.abspath(__file__))
DEFAULT = "default"
COLOURS = {"accent": "#D9772B", "bg": "#050505", "paper": "#F2F0EC", "grey": "#9A928A"}
POSITIONS = ("top-left", "top-right", "bottom-left", "bottom-right")
SLOTS = ("logo_light", "logo_dark", "avatar")
IMAGE_EXT = (".png", ".jpg", ".jpeg", ".webp", ".svg")
FONT_EXT = (".ttf", ".otf", ".woff", ".woff2")
ACCENT_FONT = {"family": "Playfair Display Italic", "file": "PlayfairDisplay-Italic.ttf"}
TEXT = {"brandName": "brand_name", "creatorName": "creator_name", "handle": "handle", "platform": "platform", "website": "website",
        "tagline": "tagline", "voiceNote": "voice_note", "accentName": "accent_name", "niche": "niche"}
NEEDED = {"brandName": "your brand name", "creatorName": "your name", "handle": "your handle"}       # every template prints these: a blank one un-readies them
MAX_FONT_EMBED = 14 * 1024 * 1024


def die(msg, code=2):
    print(msg, file=sys.stderr)
    sys.exit(code)


def copy_file(src, dst):
    """A plain copy: never the source's flags or read-only mode. A system font copied with those can't be replaced later, and every skill's fill copies these files over."""
    if os.path.abspath(src) == os.path.abspath(dst):
        return
    if os.path.exists(dst):
        os.chmod(dst, 0o644)
    shutil.copyfile(src, dst)
    os.chmod(dst, 0o644)


def load_profile():
    """profile.json, waiting out a skill's fill writing it at this moment."""
    if not os.path.exists(PFILE):
        return {}
    for _ in range(30):
        try:
            with open(PFILE, encoding="utf-8") as f:
                p = json.load(f)
            return p if isinstance(p, dict) else {}
        except ValueError:
            time.sleep(0.1)
    die("Couldn't read your profile (" + PFILE + "): nothing was changed.")


def write_json(path, obj):
    os.makedirs(os.path.dirname(path), exist_ok=True)
    tmp = f"{path}.{os.getpid()}.tmp"
    with open(tmp, "w", encoding="utf-8") as f:
        json.dump(obj, f, indent=1, ensure_ascii=False)
    os.replace(tmp, path)


def read_json(path):
    try:
        with open(path, encoding="utf-8") as f:
            o = json.load(f)
        return o if isinstance(o, dict) else {}
    except (OSError, ValueError):
        return {}


def check_id(kid):
    if not isinstance(kid, str) or not re.fullmatch(r"[a-z0-9][a-z0-9-]{0,47}", kid):
        die("That isn't a brand kit's id.")
    return kid


def slug(s):
    s = unicodedata.normalize("NFKD", str(s)).encode("ascii", "ignore").decode().lower()
    return re.sub(r"[^a-z0-9]+", "-", s).strip("-")[:40] or "kit"


def kit_dir(kid):
    return f"{KITS}/{kid}"


def asset_dir(kid):
    return f"{PDIR}/assets" if kid == DEFAULT else kit_dir(kid)


def font_dir(kid):
    return f"{PDIR}/assets/fonts" if kid == DEFAULT else f"{kit_dir(kid)}/fonts"


def spec_of(v):
    """A font answer as the profile holds it: {"file": ...}, {"local": [...]}, or a plain path in older setups."""
    if isinstance(v, str) and v:
        return {"file": v}
    return dict(v) if isinstance(v, dict) and (v.get("file") or v.get("local")) else None


def font_entry(name, spec):
    s = spec_of(spec)
    if not s:
        return None
    e = {"family": str(name or "") or (s.get("local") or [""])[0] or os.path.splitext(os.path.basename(s.get("file", "")))[0]}
    if s.get("file"):
        e["file"] = s["file"]
    if s.get("local"):
        e["local"] = s["local"] if isinstance(s["local"], list) else [s["local"]]
    return e


def logo_sides(p):
    """(light, dark) file names. Once either key exists they are the answer, "" = none; before that, what an older setup left in assets/.
    logo.png is kept in step with these for the templates (sync_logo_png), so it must never read as a logo of its own afterwards."""
    a = f"{PDIR}/assets"
    have = lambda f: f if f and os.path.isfile(f"{a}/{f}") else None
    if "logo_light" in p or "logo_dark" in p:
        return have(p.get("logo_light")), have(p.get("logo_dark"))
    return have("logo.png"), have("wordmark.png") or have("logo.png")


def from_profile(p):
    """The default kit: always read from the profile. Pictures: what Settings saved, else what an older setup left in assets/."""
    old = read_json(f"{kit_dir(DEFAULT)}/kit.json")
    a = f"{PDIR}/assets"
    have = lambda f: f if f and os.path.isfile(f"{a}/{f}") else None
    light, dark = logo_sides(p)
    wm = old.get("watermark") if isinstance(old.get("watermark"), dict) else {}
    on = p.get("watermark_on") if isinstance(p.get("watermark_on"), bool) else bool(wm.get("on"))
    return norm({"id": DEFAULT, "name": old.get("name") or p.get("brand_name") or p.get("creator_name") or "My brand",
                 "brandName": p.get("brand_name"), "creatorName": p.get("creator_name"), "logo": {"light": light, "dark": dark},
                 "avatar": have("avatar.jpg"), "accent": p.get("accent"), "accentName": p.get("accent_name"), "bg": p.get("bg"),
                 "paper": p.get("paper"), "grey": p.get("grey"), "handle": p.get("handle"), "platform": p.get("platform"),
                 "website": p.get("website"), "tagline": p.get("tagline"), "voiceNote": p.get("voice_note"), "niche": p.get("niche"),
                 "fonts": {"main": font_entry(p.get("font_main_name"), p.get("font_main_bold")),
                           "accent": font_entry(p.get("font_accent_name"), p.get("font_accent")),
                           "caption": font_entry(p.get("font_caption_name"), p.get("font_caption"))},
                 "watermark": {"on": on, "position": p.get("watermark_position") or wm.get("position")},
                 "sfxDir": p.get("sfx_dir"), "musicDir": p.get("music_dir"), "updated": old.get("updated")})


def hex_or(v, d):
    return ok_hex(v) or d


def ok_hex(v):
    m = re.fullmatch(r"#?([0-9a-fA-F]{3}|[0-9a-fA-F]{6})", str(v or "").strip())
    if not m:
        return None
    h = m.group(1)
    return "#" + (h if len(h) == 6 else "".join(c * 2 for c in h)).upper()


def norm(k):
    """Every field there and of the right shape, whatever a file left out: a missing colour or font never stops anything."""
    k = dict(k)
    for c, d in COLOURS.items():
        k[c] = hex_or(k.get(c), d)
    for f in ("name", "brandName", "creatorName", "handle", "platform", "website", "tagline", "voiceNote", "accentName", "niche", "sfxDir", "musicDir"):
        k[f] = str(k.get(f) or "")
    k["accentName"] = k["accentName"] or "accent colour"
    lg = k.get("logo") if isinstance(k.get("logo"), dict) else {}
    k["logo"] = {"light": lg.get("light") or None, "dark": lg.get("dark") or None}
    k["avatar"] = k.get("avatar") or None
    wm = k.get("watermark") if isinstance(k.get("watermark"), dict) else {}
    k["watermark"] = {"on": bool(wm.get("on")), "position": wm.get("position") if wm.get("position") in POSITIONS else "bottom-right"}
    f = k.get("fonts") if isinstance(k.get("fonts"), dict) else {}
    k["fonts"] = {r: (dict(f[r]) if isinstance(f.get(r), dict) and (f[r].get("file") or f[r].get("local") or f[r].get("family")) else None)
                  for r in ("main", "accent", "caption")}
    return k


def default_kit(write=True):
    """The default kit from the profile; kit.json is its mirror, rewritten only when something changed."""
    k = from_profile(load_profile())
    f = f"{kit_dir(DEFAULT)}/kit.json"
    if write and os.path.exists(PFILE):
        old = read_json(f)
        strip = lambda x: {a: b for a, b in x.items() if a != "updated"}
        if strip(old) != strip(k):
            k["updated"] = now()
            write_json(f, k)
    return k


def now():
    return datetime.datetime.now().astimezone().isoformat(timespec="seconds")


def get_kit(kid):
    if kid == DEFAULT:
        return default_kit()
    check_id(kid)
    f = f"{kit_dir(kid)}/kit.json"
    if not os.path.exists(f):
        die("That brand kit isn't there any more.")
    return norm({**read_json(f), "id": kid})


def kit_ids():
    ids = sorted(d for d in os.listdir(KITS) if os.path.isfile(f"{KITS}/{d}/kit.json")) if os.path.isdir(KITS) else []
    return [DEFAULT] + [i for i in ids if i != DEFAULT]


def find_font(kid, name):
    """A font file by name: an absolute path, the kit's own fonts, the profile's fonts, then whatever the installed skills ship."""
    name = os.path.expanduser(str(name or ""))
    if os.path.isabs(name) and os.path.isfile(name):
        return name
    b = os.path.basename(name)
    if not b:
        return None
    for d in (font_dir(kid), f"{PDIR}/assets/fonts"):
        if os.path.isfile(f"{d}/{b}"):
            return f"{d}/{b}"
    hits = glob.glob(f"{glob.escape(SKILLS)}/*/assets/fonts/{glob.escape(b)}") + glob.glob(f"{glob.escape(SKILLS)}/edit-studio/app/public/fonts/{glob.escape(b)}")
    return hits[0] if hits else None


def font_view(k):
    """Each role as the page and the brief use it: the role's own font, or what stands in for it. {role: {family, path, local, same, missing}}"""
    out = {}
    main = k["fonts"]["main"]
    for r, fallback in (("main", None), ("accent", ACCENT_FONT), ("caption", main)):
        e, same = k["fonts"][r], False
        if not e:
            e, same = fallback, r == "caption"
        if not e:
            out[r] = {"family": "", "path": None, "local": [], "same": False, "missing": False, "set": False}
            continue
        p = find_font(k["id"], e.get("file")) if e.get("file") else None
        local = list(e.get("local") or [])
        out[r] = {"family": e.get("family") or "", "path": p, "local": local, "same": same, "set": bool(k["fonts"][r]),
                  "missing": bool(e.get("file")) and not p and not local}
    return out


def paths(k):
    a = asset_dir(k["id"])
    p = lambda f: f"{a}/{f}" if f and os.path.isfile(f"{a}/{f}") else None
    return {"logo_light": p(k["logo"]["light"]), "logo_dark": p(k["logo"]["dark"]), "avatar": p(k["avatar"])}


def view(k):
    fv = font_view(k)
    return {**k, "paths": paths(k), "fontView": fv, "default": k["id"] == DEFAULT}


# ---------- the page
def rgb(hexv):
    h = hexv.lstrip("#")
    return tuple(int(h[i:i + 2], 16) for i in (0, 2, 4))


def hexs(t):
    return "#%02X%02X%02X" % tuple(max(0, min(255, round(c))) for c in t)


def lum(t):
    f = lambda c: c / 3294.6 if c <= 10.31475 else ((c / 255 + 0.055) / 1.055) ** 2.4
    r, g, b = (f(c) for c in t)
    return 0.2126 * r + 0.7152 * g + 0.0722 * b


def contrast(a, b):
    x, y = sorted((lum(a), lum(b)), reverse=True)
    return (x + 0.05) / (y + 0.05)


def readable(fg, bg, need=3.0):
    """The accent, moved toward black or white just enough to read on this page colour."""
    a, base = rgb(fg), rgb(bg)
    to = (0, 0, 0) if lum(base) > 0.4 else (255, 255, 255)
    for i in range(0, 11):
        c = tuple(x + (y - x) * i / 10 for x, y in zip(a, to))
        if contrast(c, base) >= need:
            return hexs(c)
    return hexs(to)


def data_uri(path):
    ext = os.path.splitext(path)[1].lower()
    mime = {".png": "image/png", ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".webp": "image/webp", ".svg": "image/svg+xml",
            ".ttf": "font/ttf", ".otf": "font/otf", ".woff": "font/woff", ".woff2": "font/woff2"}.get(ext, "application/octet-stream")
    with open(path, "rb") as f:
        return f"data:{mime};base64," + base64.b64encode(f.read()).decode()


def stamp(path):
    return format(zlib.crc32(f"{path}|{int(os.path.getmtime(path))}".encode()) & 0xffffffff, "x")


def picture(path, slot, asset_url):
    if not path:
        return None
    return f"{asset_url}{slot}?v={stamp(path)}" if asset_url else data_uri(path)


def css_str(s):
    return str(s).replace("\\", "\\\\").replace('"', '\\"').replace("\n", " ").replace("<", "")


def face_css(name, slot, fv, asset_url, extra=""):
    """One @font-face. A file is embedded (or linked for the live page); an installed face is asked for by name."""
    src = ['local("%s")' % css_str(n) for n in fv["local"]]
    p = fv["path"]
    if p and os.path.splitext(p)[1].lower() in FONT_EXT:
        if asset_url:
            src.append(f'url("{asset_url}{slot}?v={stamp(p)}")')
        elif os.path.getsize(p) <= MAX_FONT_EMBED:
            src.append(f'url("{data_uri(p)}")')
        else:
            src.append('url("file://%s")' % css_str(p))
    return f'@font-face{{font-family:"{name}";src:{",".join(src)};font-display:swap;{extra}}}' if src else ""


def page(k, asset_url=None):
    e = lambda s: html.escape(str(s or ""), quote=True)
    fv = font_view(k)
    pics = paths(k)
    logo_l, logo_d = picture(pics["logo_light"] or pics["logo_dark"], "logo_light" if pics["logo_light"] else "logo_dark", asset_url), \
        picture(pics["logo_dark"] or pics["logo_light"], "logo_dark" if pics["logo_dark"] else "logo_light", asset_url)
    avatar = picture(pics["avatar"], "avatar", asset_url)
    ink, paper, grey, acc = k["bg"], k["paper"], k["grey"], k["accent"]
    dark = ink if lum(rgb(ink)) < 0.12 else "#0B0B0C"
    light = paper if lum(rgb(paper)) > 0.6 else "#F6F5F2"
    on_acc = "#120C08" if lum(rgb(acc)) > 0.18 else "#FFFFFF"
    acc_l, acc_d = readable(acc, light), readable(acc, dark)
    brand = k["brandName"] or k["creatorName"] or k["name"] or "Your brand"
    who = k["creatorName"] or brand
    faces = "".join([face_css("Kit Main", "font_main", fv["main"], asset_url, "font-weight:100 900;"),
                     face_css("Kit Accent", "font_accent", fv["accent"], asset_url, "font-weight:100 900;font-style:italic;"),
                     face_css("Kit Caption", "font_caption", fv["caption"], asset_url, "font-weight:100 900;")])
    swatches = [("Accent", acc, f"{k['accentName'].capitalize()}. The key word, the active element, the glow.", "big"),
                ("Background", ink, "Behind the graphics.", ""), ("Text", paper, "Words on dark.", ""), ("Grey", grey, "Quiet labels.", "")]
    sw = "".join(f'<div class="sw {c}"><div class="chip" style="background:{e(h)};color:{"#120C08" if lum(rgb(h)) > 0.18 else "#FFFFFF"}">Aa</div>'
                 f'<div class="swt"><b>{e(n)}</b><code>{e(h)}</code><small>{e(d)}</small></div></div>' for n, h, d, c in swatches)
    missing = lambda f: '<small class="warn">That font isn\'t on this computer, so a stand-in shows here.</small>' if f["missing"] else ""
    same = lambda f: " (your main font)" if f["same"] else ""
    rows = [("Main", "Hooks, labels and numbers", "kit-main", fv["main"], "Say it once. Say it clearly."),
            ("Emphasis", "The few words that change colour", "kit-accent", fv["accent"], "the words that matter most"),
            ("Captions", "What people read along with", "kit-caption", fv["caption"], "This is how your captions read")]
    fonts = "".join(f'<div class="fr"><div class="fl"><b>{e(n)}</b><span>{e(f["family"] or "Not set yet: each template uses its own")}{same(f)}</span><small>{e(d)}</small>{missing(f)}</div>'
                    f'<div class="fs {c}">{e(t)}<small class="abc {c}">Aa Bb Cc 0123456789</small></div></div>' for n, d, c, f, t in rows)
    footage = f'<img class="foot" src="{e(avatar)}" alt="">' if avatar else '<div class="fig" aria-hidden="true"><i></i><u></u></div>'
    mark = (f'<img src="{e(logo_d)}" alt="">' if logo_d else f"<span>{e(k['handle'] or brand)}</span>")
    wm = f'<div class="wm {k["watermark"]["position"]}">{mark}</div>' if k["watermark"]["on"] else ""
    tile = lambda src, cls, label: (f'<figure class="tile {cls}"><img src="{e(src)}" alt="{e(brand)} logo on {label}"><figcaption>On {label}</figcaption></figure>' if src else
                                    f'<figure class="tile {cls}"><div class="word kit-main">{e(brand)}</div><figcaption>On {label}. No logo yet, so this is your name in your main font</figcaption></figure>')
    who_av = f'<img class="av" src="{e(avatar)}" alt="{e(who)}">' if avatar else f'<div class="av none kit-main">{e(who[:1].upper())}</div>'
    links = " · ".join(e(x) for x in (k["handle"], k["platform"], re.sub(r"^https?://", "", k["website"]).rstrip("/")) if x)
    voice = f'<p class="voice"><b>How this brand sounds</b>{e(k["voiceNote"])}</p>' if k["voiceNote"] else ""
    tag = f'<p class="tag kit-accent">{e(k["tagline"])}</p>' if k["tagline"] else ""
    hero_l = f'<img class="hlogo" src="{e(logo_d)}" alt="{e(brand)} logo">' if logo_d else ""
    change = "Say “change my colours”, “new logo” or “new font” to Claude" + (", or open Settings in Clyp." if os.path.isdir(f"{SKILLS}/edit-studio") else ".")
    today = datetime.date.today().strftime("%-d %B %Y") if os.name != "nt" else datetime.date.today().isoformat()
    return f"""<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>{e(brand)} brand kit</title>
<style>
{faces}
:root{{--acc:{acc};--on:{on_acc};--ink:{ink};--paper:{paper};--grey:{grey};--dark:{dark};--light:{light};
--page:{light};--text:{dark};--soft:color-mix(in srgb,{dark} 66%,{light});--line:color-mix(in srgb,{dark} 14%,{light});--card:color-mix(in srgb,{dark} 4%,{light});--accT:{acc_l};color-scheme:light dark}}
@media (prefers-color-scheme:dark){{:root:not([data-theme="light"]){{--page:{dark};--text:{paper};--soft:color-mix(in srgb,{paper} 68%,{dark});--line:color-mix(in srgb,{paper} 15%,{dark});--card:color-mix(in srgb,{paper} 6%,{dark});--accT:{acc_d}}}}}
:root[data-theme="dark"]{{--page:{dark};--text:{paper};--soft:color-mix(in srgb,{paper} 68%,{dark});--line:color-mix(in srgb,{paper} 15%,{dark});--card:color-mix(in srgb,{paper} 6%,{dark});--accT:{acc_d}}}
*{{box-sizing:border-box}}
html{{-webkit-text-size-adjust:100%}}
body{{margin:0;background:var(--page);color:var(--text);font:400 16px/1.5 -apple-system,BlinkMacSystemFont,"Segoe UI",Helvetica,Arial,sans-serif;-webkit-font-smoothing:antialiased}}
.kit-main{{font-family:"Kit Main",-apple-system,BlinkMacSystemFont,"Segoe UI",Helvetica,Arial,sans-serif;font-weight:700}}
.kit-accent{{font-family:"Kit Accent",Georgia,"Times New Roman",serif;font-style:italic;font-weight:400}}
.kit-caption{{font-family:"Kit Caption","Kit Main",-apple-system,BlinkMacSystemFont,"Segoe UI",Helvetica,Arial,sans-serif;font-weight:700}}
.hero{{position:relative;overflow:hidden;background:var(--ink);color:var(--paper);padding:clamp(24px,5vw,56px) clamp(16px,5vw,64px) clamp(32px,6vw,72px)}}
.hero::after{{content:"";position:absolute;right:-26%;top:-40%;width:96%;aspect-ratio:1;border-radius:50%;background:radial-gradient(closest-side,color-mix(in srgb,var(--acc) 62%,transparent),color-mix(in srgb,var(--acc) 22%,transparent) 52%,transparent);pointer-events:none}}
.hero>*{{position:relative;z-index:1}}
.htop{{display:flex;align-items:center;justify-content:space-between;gap:16px;min-height:44px}}
.hlogo{{display:block;max-height:52px;max-width:min(240px,60%);object-fit:contain}}
.label{{font-size:12px;letter-spacing:.14em;text-transform:uppercase;color:color-mix(in srgb,var(--paper) 70%,var(--ink))}}
h1{{margin:clamp(36px,8vw,88px) 0 0;font:700 clamp(40px,9.5vw,104px)/1 "Kit Main",-apple-system,BlinkMacSystemFont,"Segoe UI",Helvetica,Arial,sans-serif;letter-spacing:-.03em;overflow-wrap:anywhere}}
.tag{{margin:14px 0 0;font-size:clamp(20px,3.4vw,34px);line-height:1.2;color:var(--acc);max-width:26em}}
.wrap{{max-width:1120px;margin:0 auto;padding:0 clamp(16px,5vw,64px) 56px}}
section{{padding:clamp(32px,5vw,56px) 0 0}}
h2{{margin:0 0 18px;padding-bottom:10px;border-bottom:1px solid var(--line);font:600 13px/1.3 -apple-system,BlinkMacSystemFont,"Segoe UI",Helvetica,Arial,sans-serif;letter-spacing:.12em;text-transform:uppercase;color:var(--soft)}}
.tiles{{display:grid;grid-template-columns:1fr 1fr;gap:14px}}
.tile{{margin:0;border-radius:14px;overflow:hidden;border:1px solid var(--line);display:flex;flex-direction:column;min-width:0}}
.tile img,.tile .word{{display:block;height:clamp(120px,20vw,200px);width:100%;padding:clamp(20px,4vw,40px);object-fit:contain}}
.tile .word{{display:grid;place-items:center;text-align:center;font-size:clamp(20px,3.6vw,36px);letter-spacing:-.02em;overflow-wrap:anywhere;line-height:1.05}}
.tile.l{{background:#fff;color:#111}} .tile.d{{background:var(--ink);color:var(--paper)}}
.tile figcaption{{padding:8px 14px 10px;font-size:12px;opacity:.72}}
.swatches{{display:grid;grid-template-columns:2fr 1fr 1fr 1fr;gap:14px}}
.sw{{min-width:0}} .chip{{height:clamp(96px,14vw,150px);border-radius:14px;border:1px solid var(--line);display:flex;align-items:flex-end;padding:10px 12px;font:700 18px/1 "Kit Main",-apple-system,sans-serif}}
.swt{{padding-top:9px;display:flex;flex-direction:column;gap:1px}} .swt b{{font-weight:600}} code{{font:500 14px/1.3 ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;color:var(--soft)}} .swt small{{color:var(--soft);font-size:12.5px;line-height:1.35}}
.fr{{display:grid;grid-template-columns:minmax(0,220px) minmax(0,1fr);gap:18px;align-items:center;padding:18px 0;border-bottom:1px solid var(--line)}} .fr:last-child{{border-bottom:0}}
.fl{{display:flex;flex-direction:column;gap:1px;min-width:0}} .fl b{{font-weight:600}} .fl span,.fl small{{color:var(--soft);font-size:13px;line-height:1.35}} .fl small.warn{{color:var(--accT);margin-top:4px}}
.fs{{font-size:clamp(25px,4.6vw,46px);line-height:1.08;letter-spacing:-.02em;overflow-wrap:anywhere;min-width:0}} .fs .abc{{display:block;margin-top:8px;font-size:clamp(13px,1.6vw,16px);letter-spacing:0;line-height:1.3;color:var(--soft);font-weight:400}}
.frames{{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:14px}}
.fw{{margin:0;min-width:0}} .fw figcaption{{padding-top:8px;font-size:13px;color:var(--soft)}}
.frame{{position:relative;aspect-ratio:9/16;border-radius:16px;overflow:hidden;background:color-mix(in srgb,var(--paper) 12%,var(--ink));box-shadow:0 0 0 1px var(--line);container-type:inline-size;color:#fff;isolation:isolate}}
.frame::before{{content:"";position:absolute;inset:0;z-index:1;background:linear-gradient(180deg,rgba(0,0,0,.34),rgba(0,0,0,.08) 42%,rgba(0,0,0,.5))}}
.foot{{position:absolute;inset:0;width:100%;height:100%;object-fit:cover;filter:saturate(.9) blur(1px)}}
.fig{{position:absolute;inset:0;background:radial-gradient(100% 70% at 50% 100%,color-mix(in srgb,var(--acc) 58%,transparent),transparent 74%);filter:blur(2.4cqw)}}
.fig i{{position:absolute;left:32%;top:31%;width:36%;aspect-ratio:1;border-radius:50%;background:color-mix(in srgb,var(--paper) 30%,var(--ink))}}
.fig u{{position:absolute;left:10%;right:10%;top:56%;bottom:-8%;border-radius:50% 50% 0 0;background:color-mix(in srgb,var(--paper) 26%,var(--ink))}}
.layer{{position:absolute;z-index:2;left:6cqw;right:6cqw;text-align:center}}
.hook{{top:13cqw;font:700 9.4cqw/1.14 "Kit Main",-apple-system,sans-serif;letter-spacing:-.02em}}
.hook b{{display:inline-block;margin-top:1.6cqw;padding:.9cqw 3cqw 1.4cqw;border-radius:2cqw;background:var(--acc);color:var(--on);font-weight:700}}
.cap{{top:112cqw;font:700 8.4cqw/1.16 "Kit Caption","Kit Main",-apple-system,sans-serif;letter-spacing:-.015em;text-shadow:0 .4cqw 2.4cqw rgba(0,0,0,.6)}}
.cap em{{font:italic 400 1.14em/1 "Kit Accent",Georgia,serif;color:var(--acc);letter-spacing:0}}
.lower{{left:5cqw;right:5cqw;bottom:13cqw;text-align:left;display:flex;align-items:center;gap:3.4cqw;padding:3.2cqw 4cqw 3.2cqw 3.2cqw;border-radius:4cqw;background:color-mix(in srgb,var(--ink) 84%,transparent);border-left:1.2cqw solid var(--acc)}}
.lower .av{{width:14cqw;height:14cqw;flex:none;border-radius:50%;object-fit:cover;background:var(--acc);color:var(--on);display:grid;place-items:center;font-size:6cqw}}
.lower div{{min-width:0}} .lower b{{display:block;font:700 5.6cqw/1.15 "Kit Main",-apple-system,sans-serif;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;color:var(--paper)}} .lower span{{display:block;font-size:4.2cqw;line-height:1.25;color:color-mix(in srgb,var(--paper) 74%,var(--ink));white-space:nowrap;overflow:hidden;text-overflow:ellipsis}}
.wm{{position:absolute;z-index:3;max-width:34cqw;opacity:.86;font:600 3.6cqw/1 "Kit Main",-apple-system,sans-serif}} .wm img{{display:block;max-width:100%;max-height:8cqw;object-fit:contain}}
.wm.top-left{{left:5cqw;top:5cqw}} .wm.top-right{{right:5cqw;top:5cqw}} .wm.bottom-left{{left:5cqw;bottom:5cqw}} .wm.bottom-right{{right:5cqw;bottom:5cqw}}
.me{{display:flex;gap:18px;align-items:center}} .me>.av{{width:84px;height:84px;flex:none;border-radius:50%;object-fit:cover}} .me>.av.none{{display:grid;place-items:center;background:var(--acc);color:var(--on);font-size:34px}}
.me b{{display:block;font-weight:600;font-size:19px;line-height:1.2}} .me span{{color:var(--soft);font-size:14px;overflow-wrap:anywhere}}
.voice{{margin:18px 0 0;padding:14px 16px;border-radius:12px;background:var(--card);color:var(--soft)}} .voice b{{display:block;color:var(--text);font-weight:600}}
footer{{margin-top:40px;padding-top:14px;border-top:1px solid var(--line);font-size:13px;color:var(--soft)}}
@media (max-width:720px){{
.swatches{{grid-template-columns:repeat(3,minmax(0,1fr));gap:10px}} .sw.big{{grid-column:1/-1}}
.fr{{grid-template-columns:1fr;gap:8px}}
.frames{{grid-template-columns:1fr 1fr}} .fw.w{{grid-column:1/-1}} .fw.w .frame{{aspect-ratio:16/9}} .fw.w .lower{{bottom:6cqw;left:4cqw;right:auto;width:62cqw;padding:2cqw 2.6cqw 2cqw 2cqw;gap:2.2cqw;border-radius:2.6cqw;border-left-width:.8cqw}} .fw.w .lower .av{{width:8cqw;height:8cqw;font-size:3.6cqw}} .fw.w .lower b{{font-size:3.2cqw}} .fw.w .lower span{{font-size:2.5cqw}} .fw.w .wm{{max-width:20cqw;font-size:2.4cqw}} .fw.w .wm img{{max-height:5cqw}}
}}
</style>
</head>
<body>
<header class="hero">
<div class="htop">{hero_l or '<span class="label">Brand kit</span>'}{'<span class="label">Brand kit</span>' if hero_l else ''}</div>
<h1>{e(brand)}</h1>
{tag}
</header>
<main class="wrap">
<section><h2>Logo</h2><div class="tiles">{tile(logo_l, "l", "light")}{tile(logo_d, "d", "dark")}</div></section>
<section><h2>Colours</h2><div class="swatches">{sw}</div></section>
<section><h2>Fonts</h2>{fonts}</section>
<section><h2>On screen</h2><div class="frames">
<figure class="fw"><div class="frame">{footage}<div class="layer hook">The one edit<br><b>that changes it</b></div>{wm}</div><figcaption>Your hook</figcaption></figure>
<figure class="fw"><div class="frame">{footage}<div class="layer cap">this is how your <em>captions</em> read</div>{wm}</div><figcaption>Your caption</figcaption></figure>
<figure class="fw w"><div class="frame">{footage}<div class="layer lower">{who_av if avatar else f'<div class="av kit-main">{e(who[:1].upper())}</div>'}<div><b>{e(who)}</b><span>{e(k["handle"] or brand)}</span></div></div>{wm}</div><figcaption>Your lower third</figcaption></figure>
</div></section>
<section><h2>You on screen</h2><div class="me">{who_av}<div><b>{e(who)}</b><span>{links or "Add your handle and website"}</span></div></div>{voice}</section>
<footer>{e(brand)} brand kit, {e(today)}. {e(change)}</footer>
</main>
</body>
</html>
"""


def page_file(kid):
    return f"{PDIR}/brand-kit.html" if kid == DEFAULT else f"{kit_dir(kid)}/brand-kit.html"


def make(kid, out=None, asset_url=None):
    k = get_kit(kid)
    s = page(k, asset_url)
    if out == "-":
        sys.stdout.write(s)
        return None
    f = out or page_file(kid)
    os.makedirs(os.path.dirname(os.path.abspath(f)), exist_ok=True)
    tmp = f"{f}.{os.getpid()}.tmp"
    with open(tmp, "w", encoding="utf-8") as fh:
        fh.write(s)
    os.replace(tmp, f)
    return f


# ---------- editing
def clean_text(v, field):
    if v is None:
        return ""
    if not isinstance(v, str):
        die(field + " must be text.")
    s = re.sub(r"[\x00-\x09\x0b-\x1f\x7f]", "", v).strip()
    return s[:600 if field == "voiceNote" else 160]


def install_face(kid, face, family, style):
    """A face from the font list to what a kit stores. A single file is copied to the kit's fonts (only ever on this computer,
    from the creator's own installed fonts); a face inside a .ttc collection has no file of its own, so it's asked for by name."""
    if not isinstance(face, dict) or not isinstance(face.get("file"), str):
        return None
    f = face["file"]
    names = [x for x in (str(face.get("ps") or ""), f"{family} {style}".strip()) if x]
    if not os.path.isfile(f):
        die("That font isn't on this computer any more.")
    if f.lower().endswith(".ttc") or int(face.get("index") or 0):
        return {"local": names}
    if not f.lower().endswith(FONT_EXT):
        die("That font file can't be used.")
    d = font_dir(kid)
    os.makedirs(d, exist_ok=True)
    copy_file(f, f"{d}/{os.path.basename(f)}")
    return {"file": os.path.basename(f)}


def apply_patch(k, patch, kid):
    """Validate a patch onto the kit. Returns the profile keys it changes (default kit), {key: value}; None = remove the key."""
    prof = {}
    for f, key in TEXT.items():
        if f in patch:
            v = clean_text(patch[f], f)
            if f == "handle" and v and " " not in v and not v.startswith("@"):
                v = "@" + v
            if kid == DEFAULT and not v and f in NEEDED and k.get(f):
                die(f"Every template prints {NEEDED[f]}, so it can't be empty here.")
            k[f] = v
            prof[key] = v or None
    for c in COLOURS:
        if c in patch:
            v = ok_hex(patch[c])
            if not v:
                die(f"{patch[c]!r} isn't a colour: use a hex code like #1E6BFF.")
            k[c] = v
            prof[c] = v
    if "name" in patch:
        v = clean_text(patch["name"], "name")
        if not v:
            die("Give the kit a name.")
        k["name"] = v
    if "watermark" in patch:
        w = patch["watermark"] if isinstance(patch["watermark"], dict) else {}
        on = bool(w.get("on", k["watermark"]["on"]))
        pos = w.get("position", k["watermark"]["position"])
        if pos not in POSITIONS:
            die("The watermark goes in one of the four corners.")
        k["watermark"] = {"on": on, "position": pos}
        word = f"on: small, {pos.replace('-', ' ')}" if on else "off"
        prof.update({"watermark_on": on, "watermark_position": pos, "watermark": word, "handle_watermark": word})
    for f, key in (("musicDir", "music_dir"), ("sfxDir", "sfx_dir")):
        if f in patch and kid != DEFAULT:                                # the default kit's folders stay under Settings > Folders, where they always were
            k[f] = clean_text(patch[f], f)
    fonts = patch.get("fonts")
    if isinstance(fonts, dict):
        keys = {"main": ("font_main_name", "font_main_bold", "font_main_regular"), "accent": ("font_accent_name", "font_accent", None),
                "caption": ("font_caption_name", "font_caption", None)}
        for role, v in fonts.items():
            if role not in keys:
                continue
            name_k, spec_k, reg_k = keys[role]
            if v is None:                                                # back to the fallback: captions in the main font, the shipped emphasis font
                if role == "main":
                    die("Your main font can't be empty: pick another one instead.")
                k["fonts"][role] = None
                prof[name_k] = None
                prof[spec_k] = None
                continue
            fam = clean_text(v.get("family"), "family") if isinstance(v, dict) else ""
            if not fam:
                die("Pick a font from the list.")
            style = "Italic" if role == "accent" else "Bold"
            spec = install_face(kid, v.get("face"), fam, style)
            if not spec:
                die("Pick a font from the list.")
            k["fonts"][role] = {"family": fam, **spec}
            prof[name_k] = fam
            prof[spec_k] = spec
            if reg_k:
                reg = install_face(kid, v.get("regular"), fam, "Regular") if v.get("regular") else None
                prof[reg_k] = reg or spec
                if reg:
                    k["fonts"][role]["regular"] = reg
    return prof


def write_profile(changes):
    p = load_profile()
    for key, v in changes.items():
        if v is None:
            p.pop(key, None)
        else:
            p[key] = v
    write_json(PFILE, p)


def do_set(kid, patch):
    if not isinstance(patch, dict):
        die("Expected the fields to change as a JSON object.")
    k = get_kit(kid)
    prof = apply_patch(k, patch, kid)
    if kid == DEFAULT:
        if prof:
            write_profile(prof)
        if "name" in patch:
            write_json(f"{kit_dir(DEFAULT)}/kit.json", {**read_json(f"{kit_dir(DEFAULT)}/kit.json"), "name": k["name"]})
        k = default_kit()
    else:
        k["updated"] = now()
        write_json(f"{kit_dir(kid)}/kit.json", k)
    return {**view(k), "refill": kid == DEFAULT and bool(prof)}


def new_kit(name, src=DEFAULT):
    name = clean_text(name, "name")
    if not name:
        die("Give the kit a name.")
    k = get_kit(src)
    base, n, kid = slug(name), 2, slug(name)
    if base == DEFAULT:
        base = kid = "default-copy"
    while os.path.exists(kit_dir(kid)):
        kid, n = f"{base}-{n}", n + 1
    os.makedirs(kit_dir(kid))
    out = {**k, "id": kid, "name": name, "updated": now()}
    if src == DEFAULT:                                                   # empty = this kit has no sound of its own: the main folders are the creator's, not a client's (SKILL.md "Brand kit")
        out["musicDir"] = out["sfxDir"] = ""
    fr = paths(k)
    for slot, field in (("logo_light", ("logo", "light")), ("logo_dark", ("logo", "dark"))):            # the copy stands alone: its pictures and fonts are its own
        if fr[slot]:
            f = os.path.basename(fr[slot])
            copy_file(fr[slot], f"{kit_dir(kid)}/{f}")
            out["logo"][field[1]] = f
    if fr["avatar"]:
        copy_file(fr["avatar"], f"{kit_dir(kid)}/avatar.jpg")
        out["avatar"] = "avatar.jpg"
    fv = font_view(k)
    for role in ("main", "accent", "caption"):
        e = out["fonts"].get(role)
        p = fv[role]["path"]
        if e and e.get("file") and p:
            os.makedirs(font_dir(kid), exist_ok=True)
            copy_file(p, f"{font_dir(kid)}/{os.path.basename(p)}")
            e["file"] = os.path.basename(p)
    write_json(f"{kit_dir(kid)}/kit.json", out)
    return view(norm(out))


def delete_kit(kid):
    if kid == DEFAULT:
        die("Your main brand can't be deleted: it's what every skill is filled from.")
    check_id(kid)
    if not os.path.isdir(kit_dir(kid)):
        die("That brand kit isn't there any more.")
    shutil.rmtree(kit_dir(kid))
    return {"ok": True, "id": kid}


def image_kind(path):
    with open(path, "rb") as f:
        head = f.read(512)
    if head[:8] == b"\x89PNG\r\n\x1a\n":
        return ".png"
    if head[:3] == b"\xff\xd8\xff":
        return ".jpg"
    if head[:4] == b"RIFF" and head[8:12] == b"WEBP":
        return ".webp"
    if b"<svg" in head.lower():
        return ".svg"
    return None


def to_jpeg(src, dst, square=False):
    """A picture as a JPEG (the skills read assets/avatar.jpg). ffmpeg ships with the pack's tools; sips is on every Mac."""
    vf = (["-vf", "crop=min(iw\\,ih):min(iw\\,ih),scale='min(1024,iw)':-2"] if square else [])
    tries = [["ffmpeg", "-y", "-v", "error", "-i", src, *vf, "-q:v", "2", dst]]
    tries.append(["sips", "-s", "format", "jpeg", src, "--out", dst])
    for c in tries:
        try:
            if subprocess.run(c, capture_output=True).returncode == 0 and os.path.getsize(dst) > 0:
                return True
        except OSError:
            continue
    return False


def to_png(src, dst):
    try:
        return subprocess.run(["ffmpeg", "-y", "-v", "error", "-i", src, dst], capture_output=True).returncode == 0
    except OSError:
        return False


def sync_logo_png(k):
    """The default kit: assets/logo.png is the file the templates' own logo option reads. Edits are mostly on dark, so the dark logo wins."""
    a = f"{PDIR}/assets"
    src = paths(k)["logo_dark"] or paths(k)["logo_light"]
    if not src:
        if os.path.isfile(f"{a}/logo.png"):
            os.remove(f"{a}/logo.png")
        return {"logo": None}
    if src.lower().endswith(".png"):
        if os.path.abspath(src) != os.path.abspath(f"{a}/logo.png"):
            copy_file(src, f"{a}/logo.png")
    elif not src.lower().endswith(".svg"):
        to_png(src, f"{a}/logo.png")
    return {"logo": "logo.png"} if os.path.isfile(f"{a}/logo.png") else {}


def add_asset(kid, slot, file):
    if slot not in SLOTS:
        die("That picture has no place in a brand kit.")
    k = get_kit(kid)
    if not os.path.isfile(file):
        die("That file isn't there.")
    ext = image_kind(file)
    if not ext:
        die("Use a picture: a PNG, JPG, WebP or SVG file.")
    d = asset_dir(kid)
    os.makedirs(d, exist_ok=True)
    if slot == "avatar":
        if ext == ".svg":
            die("A profile picture needs to be a photo: a PNG, JPG or WebP file.")
        tmp = f"{d}/.avatar.{os.getpid()}.jpg"
        if not to_jpeg(file, tmp, square=True):
            if ext != ".jpg":
                die("Couldn't convert that picture. Try a JPG.")
            copy_file(file, tmp)
        os.replace(tmp, f"{d}/avatar.jpg")
        k["avatar"] = "avatar.jpg"
    else:
        side = slot.split("_")[1]
        name = f"logo-{side}{ext}"
        for old in glob.glob(f"{glob.escape(d)}/logo-{side}.*"):
            if os.path.basename(old) != name:
                os.remove(old)
        tmp = f"{d}/.{name}.{os.getpid()}"
        copy_file(file, tmp)
        os.replace(tmp, f"{d}/{name}")
        k["logo"][side] = name
        if kid == DEFAULT:
            l, dk = logo_sides(load_profile())
            write_profile({"logo_light": l or "", "logo_dark": dk or "", f"logo_{side}": name})
            write_profile(sync_logo_png(from_profile(load_profile())))
    if kid == DEFAULT:
        k = default_kit()
    else:
        k["updated"] = now()
        write_json(f"{kit_dir(kid)}/kit.json", k)
    return {**view(k), "refill": kid == DEFAULT}


def clear_asset(kid, slot):
    if slot not in SLOTS:
        die("That picture has no place in a brand kit.")
    k = get_kit(kid)
    d = asset_dir(kid)
    if slot == "avatar":
        if k["avatar"] and os.path.isfile(f"{d}/{k['avatar']}"):
            os.remove(f"{d}/{k['avatar']}")
        k["avatar"] = None
    else:
        side = slot.split("_")[1]
        other_side = "light" if side == "dark" else "dark"
        name, other = k["logo"][side], k["logo"][other_side]
        if name and name != other and os.path.isfile(f"{d}/{name}"):
            os.remove(f"{d}/{name}")
        k["logo"][side] = None
        if kid == DEFAULT:
            write_profile({f"logo_{side}": "", f"logo_{other_side}": other or ""})
            write_profile(sync_logo_png(from_profile(load_profile())))
    if kid == DEFAULT:
        k = default_kit()
    else:
        k["updated"] = now()
        write_json(f"{kit_dir(kid)}/kit.json", k)
    return {**view(k), "refill": kid == DEFAULT}


def listing():
    out = []
    for i in kit_ids():
        k = default_kit() if i == DEFAULT else get_kit(i)
        out.append({"id": i, "name": k["name"], "accent": k["accent"], "bg": k["bg"], "brandName": k["brandName"], "default": i == DEFAULT,
                    "updated": k.get("updated")})
    return {"kits": out, "profile": os.path.exists(PFILE)}


# ---------- one video on another kit
def kit_profile(k, none=""):
    """profile.json as it would read with this kit as the brand, kept apart from the real one. A skill's own answer for a brand
    key (TikTok Style's caption font, say) stands unless the kit really differs there. none = the empty folder standing in for a sound folder this kit doesn't have."""
    base = load_profile()
    fv, fonts = font_view(k), k["fonts"]
    spec = lambda e: {x: e[x] for x in ("file", "local") if e and e.get(x)} or None
    new = {"brand_name": k["brandName"], "creator_name": k["creatorName"], "handle": k["handle"], "platform": k["platform"], "website": k["website"],
           "tagline": k["tagline"], "niche": k["niche"], "accent": k["accent"], "accent_name": k["accentName"], "bg": k["bg"], "paper": k["paper"], "grey": k["grey"]}
    new.update({"watermark": "off", "handle_watermark": "off"})          # a kit's watermark is add_watermark.py's, the same on every template: the engines' own stays off, or it would show twice
    for role, n, s, r in (("main", "font_main_name", "font_main_bold", "font_main_regular"), ("accent", "font_accent_name", "font_accent", None),
                          ("caption", "font_caption_name", "font_caption", None)):
        e = fonts.get(role)
        if e:
            new[n], new[s] = fv[role]["family"], spec(e)
            if r:
                new[r] = e.get("regular") or spec(e)
    if fonts.get("main") and spec(fonts["main"]) != base.get("font_main_bold"):         # a title font is a skill's own answer (Monoline, Big Type Stack): a kit with another main font replaces it
        new["font_title"], new["font_title_name"] = spec(fonts["main"]), fv["main"]["family"]
    new["music_dir"], new["sfx_dir"] = k["musicDir"] or none, k["sfxDir"] or none      # a kit with no folder gets an empty one: never the creator's own, so a template finds no song and says so
    new = {a: b for a, b in new.items() if b not in (None, "")}
    out = {**base, **new}
    differs = {a for a, b in new.items() if base.get(a) != b}
    out["skills"] = {s: {a: b for a, b in v.items() if a not in differs} for s, v in base.get("skills", {}).items() if isinstance(v, dict)}
    return out


KIT_OF = {**{s: "seven-phase-reel" for s in ("flip-cards", "glow-stack", "logo-spotlight", "lesson-steps")}, "split-screen-document-plus-animations": "educational-youtube-editor"}   # styles whose engine and sound live in another skill


def runs_on(s):
    """The skills this one's scripts run on: KIT_OF, and any it names in its own SKILL.md ("runs on `x`", or ED=~/.claude/skills/x/scripts), so a new template needs no entry here."""
    out = [KIT_OF[s]] if s in KIT_OF else []
    try:
        with open(f"{SKILLS}/{s}/SKILL.md", encoding="utf-8") as f:
            t = f.read()
    except OSError:
        return out
    out += re.findall(r"runs on `([a-z0-9-]+)`", t) + re.findall(r"\bED=~/\.claude/skills/([a-z0-9-]+)/", t)
    return [x for x in dict.fromkeys(out) if x != s and os.path.isfile(f"{SKILLS}/{x}/setup/apply_profile.py")]


def with_kit(skills):
    """The skills to copy: each style, and every skill it runs on, or the copy would still draw in the main brand (or not run at all: Minimal's scripts look for educational-youtube-editor beside them)."""
    out, todo = [], list(skills)
    while todo:
        s = todo.pop(0)
        if s and s not in out:
            out.append(s)
            todo += runs_on(s)
    return out


def for_video(proj, kid, skills):
    skills = with_kit(skills)
    proj = os.path.abspath(proj)
    if not os.path.isdir(proj):
        die("That project folder isn't there.")
    if kid == DEFAULT:
        die("The default kit is already in every skill: there is nothing to copy.")
    if not skills:
        die("Name the style skill: --skill <skill>.")
    k = get_kit(kid)
    root = f"{proj}/work/brand-kit"
    prof = f"{root}/.profile"
    shutil.rmtree(prof, ignore_errors=True)
    os.makedirs(f"{prof}/assets/fonts")
    fonts = f"{PDIR}/assets/fonts"
    for f in os.listdir(fonts) if os.path.isdir(fonts) else []:
        try:
            os.symlink(f"{fonts}/{f}", f"{prof}/assets/fonts/{f}")
        except OSError:
            copy_file(f"{fonts}/{f}", f"{prof}/assets/fonts/{f}")
    for f in ("avatar.jpg", "logo.png", "wordmark.png"):                 # the sound map and music favourites are the main brand's: never a kit's (below)
        if os.path.isfile(f"{PDIR}/assets/{f}"):
            copy_file(f"{PDIR}/assets/{f}", f"{prof}/assets/{f}")
    if os.path.isdir(f"{PDIR}/assets/reels"):
        shutil.copytree(f"{PDIR}/assets/reels", f"{prof}/assets/reels")
    pics = paths(k)
    if pics["avatar"]:
        copy_file(pics["avatar"], f"{prof}/assets/avatar.jpg")
    if pics["logo_dark"] or pics["logo_light"]:
        src = pics["logo_dark"] or pics["logo_light"]
        if src.lower().endswith(".png"):
            copy_file(src, f"{prof}/assets/logo.png")
    fv = font_view(k)
    for role in fv:
        p = fv[role]["path"]
        if p:
            dst = f"{prof}/assets/fonts/{os.path.basename(p)}"
            if os.path.lexists(dst):
                os.remove(dst)
            copy_file(p, dst)
    none = f"{prof}/no-sound-folder"
    os.makedirs(none, exist_ok=True)
    write_json(f"{prof}/profile.json", kit_profile(k, none))
    done = {}
    env = {**os.environ, "CREATOR_PROFILE_DIR": prof}
    if k["sfxDir"] and os.path.isdir(os.path.expanduser(k["sfxDir"])):   # the kit's own sounds, by role: the same map setup makes from a folder
        subprocess.run([sys.executable, f"{HERE}/sfx_probe.py", k["sfxDir"], "--write"], env=env, capture_output=True, text=True)
    for s in skills:
        src = f"{SKILLS}/{s}"
        if not os.path.isfile(f"{src}/setup/apply_profile.py"):
            die(f"{s} isn't a filled-in style skill on this computer, so a kit can't be copied into it.")
        dst = f"{root}/{s}"
        shutil.rmtree(dst, ignore_errors=True)
        shutil.copytree(os.path.realpath(src), dst, ignore=shutil.ignore_patterns("__pycache__", "node_modules", ".git"))
        for f in ("sfx_map.json", "music.json"):                         # the installed skill's copies are the main brand's; the fill below brings the kit's, if it has one
            if os.path.isfile(f"{dst}/assets/{f}"):
                os.remove(f"{dst}/assets/{f}")
        r = subprocess.run([sys.executable, f"{dst}/setup/apply_profile.py"], env=env, capture_output=True, text=True)
        if r.returncode:
            die(f"Couldn't fill the copy of {s} with this kit: {(r.stdout + r.stderr).strip()[-400:]}")
        done[s] = dst
    return {"kit": kid, "profile": prof, "skills": done, "env": {"CREATOR_PROFILE_DIR": prof}}


def brief(kid, proj=None, skills=()):
    """The BRAND KIT lines of a brief. Default: one line (the skills already hold it). Another kit: every value Claude needs."""
    ids = kit_ids() if os.path.exists(PFILE) or os.path.isdir(KITS) else [DEFAULT]
    gone = kid != DEFAULT and kid not in ids
    use = DEFAULT if gone else kid
    k = default_kit(write=False) if use == DEFAULT else get_kit(use)
    wm = k["watermark"]
    pics = paths(k)
    mark = pics["logo_dark"] or pics["logo_light"]
    wline = (f"on, {wm['position'].replace('-', ' ')}, small, the whole video: " + (f"the logo {mark}" if mark else f"the handle {k['handle'] or '(none set)'}") + "  (add_watermark.py on the render, before the music: it makes the handle picture and keeps it inside the safe zones. Nothing by hand)") if wm["on"] else "off"
    L = []
    if use == DEFAULT:
        L.append(f"BRAND KIT: {k['name']} [default], their main brand: already in every skill, nothing to do"
                 + (f"  (the kit {kid} was deleted after it was chosen: say so in preview.json)" if gone else ""))
        if wm["on"]:
            L.append(f"   watermark: {wline}")
        return L
    fv = font_view(k)
    fdesc = lambda f: ((f["family"] or "the template's own") + (f" (file {f['path']})" if f["path"] else f" (installed face {', '.join(f['local'])})" if f["local"] else "")
                       + ("  (FILE NOT FOUND: a stand-in is used, say so in preview.json)" if f["missing"] else ""))
    s = " ".join(f"--skill {x}" for x in with_kit(skills)) or "--skill <the STYLE skill, and each MIX skill>"
    cmd = f"python3 ~/.claude/skills/creator-setup/scripts/brand_kit.py for-video \"{proj or '<project>'}\" --kit {use} {s}"
    L.append(f"BRAND KIT: {k['name']} [{use}], for this video ONLY, not their main brand  (SKILL.md \"Brand kit\": never --set these, never run apply_all.py for them, never touch ~/.claude/skills)")
    L.append(f"   build from a private copy filled with this kit: {cmd}")
    L.append(f"   on screen: brand {k['brandName'] or '(none)'}, name {k['creatorName'] or '(none)'}, handle {k['handle'] or '(none)'}, platform {k['platform'] or '(none)'}"
             + (f", website {k['website']}" if k["website"] else "") + (f", tagline \"{k['tagline']}\"" if k["tagline"] else "") + (f", what it does: {k['niche']}" if k["niche"] else ""))
    L.append(f"   colours: accent {k['accent']} ({k['accentName']}), background {k['bg']}, text {k['paper']}, grey {k['grey']}")
    L.append(f"   fonts: main {fdesc(fv['main'])}; emphasis {fdesc(fv['accent'])}; captions {fdesc(fv['caption'])}")
    L.append(f"   pictures: logo for light backgrounds {pics['logo_light'] or '(none)'}; logo for dark backgrounds {pics['logo_dark'] or '(none)'}; profile picture {pics['avatar'] or '(none)'}")
    L.append(f"   watermark: {wline}")
    if k["voiceNote"]:
        L.append(f"   how this brand sounds: {k['voiceNote']}")
    L.append("   sound: " + (", ".join(x for x in (f"music from {k['musicDir']}" if k["musicDir"] else "no music folder", f"sound effects from {k['sfxDir']}" if k["sfxDir"] else "no sound-effects folder") if x))
             + "  (this kit's folders win over Settings and creator setup. A kit with none has none: their main folders are never used for it; only a song they picked on The look plays)")
    return L


def opt(a, name, many=False):
    vals = [a[i + 1] for i, x in enumerate(a[:-1]) if x == name]
    return vals if many else (vals[-1] if vals else None)


def main():
    a = sys.argv[1:]
    cmd = a[0] if a and not a[0].startswith("-") else None
    out = lambda o: print(json.dumps(o, indent=1, ensure_ascii=False))
    if cmd is None:
        kid = opt(a, "--kit") or DEFAULT
        if kid != DEFAULT:
            check_id(kid)
        f = make(kid, "-" if "--stdout" in a else opt(a, "--out"), opt(a, "--asset-url"))
        if f:
            print(f)
            if "--open" in a:
                for c in (["open", f], ["xdg-open", f], ["cmd", "/c", "start", "", f]):
                    try:
                        if subprocess.run(c, capture_output=True).returncode == 0:
                            break
                    except OSError:
                        continue
        return
    if cmd == "migrate":
        if not os.path.exists(PFILE):
            print("No profile yet: creator setup makes the first kit.")
            return
        default_kit()
        make(DEFAULT)
        print(page_file(DEFAULT))
    elif cmd == "list":
        out(listing())
    elif cmd == "show" and len(a) > 1:
        out(view(get_kit(a[1])))
    elif cmd == "new" and len(a) > 1:
        out(new_kit(a[1], opt(a, "--from") or DEFAULT))
    elif cmd == "set" and len(a) > 2:
        try:
            patch = json.loads(sys.stdin.read() if a[2] == "-" else a[2])
        except ValueError:
            die("Those fields weren't valid JSON.")
        out(do_set(a[1], patch))
    elif cmd == "asset" and len(a) > 3:
        out(add_asset(a[1], a[2], a[3]))
    elif cmd == "clear" and len(a) > 2:
        out(clear_asset(a[1], a[2]))
    elif cmd == "delete" and len(a) > 1:
        out(delete_kit(a[1]))
    elif cmd == "brief" and len(a) > 1:
        print("\n".join(brief(a[1], opt(a, "--project"), opt(a, "--skill", True))))
    elif cmd == "for-video" and len(a) > 1:
        out(for_video(a[1], opt(a, "--kit") or DEFAULT, opt(a, "--skill", True)))
    else:
        die(__doc__)


if __name__ == "__main__":
    try:
        main()
    except OSError as e:
        die(f"Couldn't do that: {e.strerror or e} ({e.filename or 'a file'}).")
