#!/usr/bin/env python3
"""Slide a B-roll's footage under its block on the Edit timeline (a slip edit, as on a DaVinci Resolve timeline). the owner 2026-11-14:
"every b-roll we can adjust the place by our selves ... without ruining the train and cuts that AI has made".

The block keeps its place and its length, and every cut stays where Claude put it. Only the part of the clip that plays changes
(its in-point). Nothing is sent to Claude and nothing is rendered until Export: the Edit tab plays the composition over the video
at once, and the final render (made from that composition) has the new part.

Where a B-roll's footage comes from, for each <video> in the composition behind the preview (preview.json "video": its first
folder, as live_graphics.py) that starts after 0 and isn't the full-length camera:

  recut  the piece was cut from a longer clip by a line of the composition's cut log (*.sh: `cut_broll.py "<clip>" <in> <s> <piece>`).
         A slide edits the in-point in THAT line (the record Claude's later passes and rebuilds read), marks the line with
         `# clyp-slip: ...` (the creator's own choice: keep it), and runs the line again, so the new piece has exactly the
         same cut, colour filter and frame rate as Claude's. Only that one piece is cut again.
  file   the piece is longer than its block (or already starts inside the file): the slide is the video's data-media-start,
         written into index.html in one marked block of attributes and put back after a rebuild.

Every slide is also kept in the project's live-slip.json {"clips": {"<piece>": {...}}}, with "by": "creator", the AI's own
in-point (to reset to) and when it was made (a preview rendered after that already shows it).

    python3 aura-ui/tools/live_slip.py <project> list
    python3 aura-ui/tools/live_slip.py <project> proxy <element id>             a small copy of the clip around its part, to scrub
    python3 aura-ui/tools/live_slip.py <project> set <element id> <in seconds>
    python3 aura-ui/tools/live_slip.py <project> reset <element id>             back to Claude's in-point
    python3 aura-ui/tools/live_slip.py <project> edit <element id> '{"start":s,"dur":s,"in":s,"src":"uploads/x.mp4"}'   move / trim / swap
    python3 aura-ui/tools/live_slip.py <project> remove|restore <element id>    take a B-roll out / back to Claude's
    python3 aura-ui/tools/live_slip.py <project> add [<id>] '{"src":"uploads/x.mp4","start":s,"dur":s,"in":s}'   the creator's own clip
    python3 aura-ui/tools/live_slip.py <project> unadd <id>                     take the creator's clip off
    python3 aura-ui/tools/live_slip.py <project> split <element id | added id> <t>   split it at t: a second piece plays on from there
    python3 aura-ui/tools/live_slip.py <project> thumb <element id | added id>  a small still for the block
    python3 aura-ui/tools/live_slip.py <project> apply                          put the B-roll changes back into index.html (after a rebuild)
    python3 aura-ui/tools/live_slip.py <project> many '[{"el":id,"start":s,"dur":s,"in":s,"gone":bool}, ...]'   several at once (a ripple)
    python3 aura-ui/tools/live_slip.py <project> put '<snap>'                   back to an earlier state (undo / redo): the "snap" a list gave
Prints JSON. The footage is only read; footage is never flipped and its colour is left as the style's own cut makes it.
"""
import hashlib, json, os, re, shlex, shutil, subprocess, sys, time

PKG = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
STUDIO = os.environ.get("STUDIO_HOME") or os.path.join(PKG, ".studio-data")
SKILL_DIRS = [os.path.join(PKG, ".claude", "skills"), os.path.join(PKG, "skills")]
MARK = "# clyp-slip:"
ATTR = re.compile(r'(\w[\w-]*)="([^"]*)"')
VIDEO = re.compile(r"<video\b[^>]*>", re.I)
# a cut log line: cut_broll.py "<clip>" <in> <seconds> <piece> (the clip may be quoted or a $variable; the piece is relative to the composition)
# (the tool's own path may be quoted and hold a space: "@@CLYP_HOME@@/.../cut_broll.py", the owner 2026-11-22: shots wouldn't stretch)
CUT = re.compile(r'(?P<tool>"[^"]*cut_broll\.py"|\'[^\']*cut_broll\.py\'|\S*cut_broll\.py)\s+(?P<clip>"[^"]+"|\'[^\']+\'|\S+)\s+(?P<in>\d+(?:\.\d+)?)\s+(?P<secs>\d+(?:\.\d+)?)\s+(?P<out>"[^"]+"|\S+)')


def rd(f, d=None):
    try:
        with open(f, encoding="utf-8") as fh:
            return json.load(fh)
    except Exception:
        return d


def wr(f, o):
    tmp = f + ".tmp-slip"
    with open(tmp, "w", encoding="utf-8") as fh:
        json.dump(o, fh, indent=1)
    os.replace(tmp, f)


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
    pv = rd(os.path.join(P, "preview.json"), {}) or {}; v = pv.get("video") or ""
    first = v.split("/")[0] if "/" in v else ""
    d = os.path.join(P, first) if first and not first.startswith(".") else None
    vid = os.path.join(P, v) if v else None
    if d and os.path.exists(os.path.join(d, "index.html")):
        return d, vid
    # the page the style built it from outside the project (preview.json "build"), when it is this preview's (see live_graphics.py)
    b = pv.get("build") if isinstance(pv.get("build"), str) and os.path.isabs(pv.get("build") or "") else None
    if b and vid and os.path.exists(os.path.join(b, "index.html")) and os.path.exists(vid) and built_from(b, vid):
        return os.path.abspath(b), vid
    return None, vid


_LENS = {}


def probe_len(f):
    """A file's length in seconds, remembered by path, size and time (the list is asked for every few seconds)."""
    try:
        st = os.stat(f); k = "%s|%d|%d" % (f, st.st_size, int(st.st_mtime))
    except OSError:
        return 0.0
    if k in _LENS:
        return _LENS[k]
    _LENS[k] = _probe(f)
    return _LENS[k]


def _probe(f):
    try:
        return float(subprocess.run(["ffprobe", "-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", f],
                                    capture_output=True, text=True, timeout=20).stdout.strip() or 0)
    except Exception:
        return 0.0


def fps_of(d):
    try:
        a, b = (open(os.path.join(d, "fps.txt")).read().strip() + "/1").split("/")[:2]
        return float(a) / float(b or 1)
    except Exception:
        return 30.0


def unq(s):
    return s[1:-1] if len(s) > 1 and s[0] == s[-1] and s[0] in "\"'" else s


def videos(html, total):
    """The B-roll pieces: <video> with an id that starts after 0 (or carries data-slip="on") and isn't the full-length camera."""
    out = []
    for m in VIDEO.finditer(html):
        a = dict(ATTR.findall(m.group(0)))
        try:
            st, du = float(a.get("data-start", "0")), float(a.get("data-duration", "0"))
        except ValueError:
            continue
        if a.get("data-clyp"):                        # Clyp's own copy of a piece (a B-roll trimmed, moved or added on the timeline)
            continue
        slip_on = a.get("data-slip") == "on"         # a template marks its pieces: the first shot may start at 0 (montage)
        if not a.get("id") or not a.get("src") or (st <= 0.001 and not slip_on) or du <= 0 or (total and du >= total * 0.9):
            continue
        ms = a.get("data-media-start") or a.get("data-playback-start") or "0"
        try:
            ms = float(ms)
        except ValueError:
            ms = 0.0
        out.append({"el": a["id"], "src": a["src"], "start": st, "dur": du, "ms": ms})
    return out


def cut_lines(d):
    """Every cut_broll line in the composition's cut logs: piece (relative) -> {file, line no, clip, in, secs}."""
    found = {}
    for n in sorted(os.listdir(d)):
        if not n.endswith(".sh") or n.startswith("."):
            continue
        f = os.path.join(d, n)
        try:
            lines = open(f, encoding="utf-8").read().split("\n")
        except Exception:
            continue
        for i, ln in enumerate(lines):
            if ln.lstrip().startswith("#"):
                continue
            m = CUT.search(ln)
            if not m:
                continue
            out, clip = unq(m.group("out")), unq(m.group("clip"))
            if "$" in out or "$" in clip:                                  # a loop (a burst's pieces): not one line per piece
                continue
            ai = re.search(re.escape(MARK) + r".*?Claude's in-point (\d+(?:\.\d+)?)", ln)
            found[os.path.normpath(out)] = {"file": n, "line": i, "clip": clip, "in": float(m.group("in")), "secs": float(m.group("secs")),
                                            "ai": float(ai.group(1)) if ai else None}
    return found


def state(P):
    return rd(os.path.join(P, "live-slip.json"), {}) or {}


def resolve(P, heal=True):
    cf = os.path.join(P, "slip", "lens.json")
    if not _LENS:
        _LENS.update(rd(cf, {}) or {})
    n0 = len(_LENS)
    d, out = _resolve(P, heal)
    if len(_LENS) != n0:
        try:
            os.makedirs(os.path.dirname(cf), exist_ok=True); wr(cf, dict(list(_LENS.items())[-400:]))
        except Exception:
            pass
    return d, out


def _resolve(P, heal=True):
    d, video = comp_dir(P)
    if not d:
        return None, {"error": "no composition behind this preview"}
    html = strip_broll(open(os.path.join(d, "index.html"), encoding="utf-8").read())
    total = probe_len(video) if video and os.path.exists(video) else 0
    boxes = piece_boxes(html, total)
    cuts, S, fps = cut_lines(d), state(P), fps_of(d)
    vmt = os.path.getmtime(video) * 1000 if video and os.path.exists(video) else 0
    clips = []
    for v in videos(html, total):
        f = os.path.normpath(os.path.join(d, v["src"]))
        if not f.startswith(d + os.sep) or not os.path.exists(f):
            continue
        k = os.path.normpath(v["src"]); c = cuts.get(k); kept = (S.get("clips") or {}).get(v["el"]) or {}
        x = dict(v, fps=fps)
        flen = probe_len(f)
        if c and os.path.exists(c["clip"]):
            L = probe_len(c["clip"])
            x.update(mode="recut", clip=os.path.basename(c["clip"]), at=c["in"], len=round(L, 3), ai=c["ai"] if c["ai"] is not None else c["in"],
                     log="%s:%d" % (c["file"], c["line"] + 1))
        elif flen - v["dur"] > 0.25 or v["ms"] > 0.02:
            x.update(mode="file", clip=os.path.basename(f), at=round(v["ms"], 3), len=round(flen, 3), ai=kept.get("ai", v["ms"]))
        else:
            x.update(mode=None, why="a burst piece cut in a loop" if "burst" in v["src"] else "no longer footage behind this piece")
        x["by"] = "creator" if kept.get("by") == "creator" and x.get("at") is not None and abs((kept.get("in") or 0) - x["at"]) < 0.002 else "ai"
        x["live"] = x["by"] == "creator" and (kept.get("t") or 0) > vmt          # changed after the preview on screen was rendered
        x["t"] = kept.get("t", 0)
        x["box"] = boxes.get(v["el"], {}).get("id")
        x["src0"], x["in0"] = source_of(d, x)
        if x["src0"]:
            x["len"] = round(probe_len(x["src0"]), 3) or x.get("len")
        ed = (S.get("edits") or {}).get(v["el"])
        if ed:
            x["edit"] = {k: ed[k] for k in ("start", "dur", "in", "gone", "name", "t") if k in ed}
            if ed.get("src"):
                x["edit"]["swap"] = os.path.basename(ed["src"])
            x["live"] = x["live"] or (ed.get("t") or 0) > vmt
        clips.append(x)
    if heal:
        healed = heal_lost(P, d, cuts, clips, S)
        if healed:
            return resolve(P, heal=False)
    added = [dict({k: v for k, v in a.items() if k in ("start", "dur", "in", "name", "like", "t", "kind", "split", "under")}, id=k,
                  len=round(probe_len(a["src"]), 3) if a.get("kind") != "image" and os.path.exists(a.get("src") or "") else None,
                  live=(a.get("t") or 0) > vmt) for k, a in sorted((S.get("added") or {}).items(), key=lambda kv: kv[1].get("start", 0))]
    can_add = any(c.get("box") for c in clips)
    # the whole state in one piece, for the Edit tab's undo / redo (put takes it back): edits, added clips, slid in-points
    snap = {"edits": S.get("edits") or {}, "added": S.get("added") or {},
            "slides": {c["el"]: c["at"] for c in clips if c.get("mode") and c.get("at") is not None}}
    return d, {"comp": os.path.basename(d), "clips": clips, "added": added, "canAdd": can_add, "fps": fps, "rev": S.get("rev", 0), "snap": snap}


def heal_lost(P, d, cuts, clips, S):
    """A rebuild or a re-cut by Claude that wrote Claude's own in-point back over a slide the creator made: put the slide back,
    but only when it is the very same cut (same piece, same clip, same length, Claude's same in-point). Anything else is a new
    choice by Claude (another clip, another length) and wins."""
    n = 0
    for x in clips:
        k = (S.get("clips") or {}).get(x["el"])
        if not k or k.get("by") != "creator" or x.get("mode") != k.get("mode") or x.get("at") is None:
            continue
        if abs(x["at"] - k["in"]) < 0.002:
            continue
        if k.get("src") != x["src"] or k.get("clip") != x.get("clip") or abs(k.get("dur", -1) - x["dur"]) > 0.002 or abs(k.get("ai", -1) - x["at"]) > 0.002:
            continue
        try:
            apply_in(P, d, x, k["in"], k["ai"], keep_t=k.get("t"))
            n += 1
        except Exception:
            pass
    return n


def run_line(d, ln):
    """Run one cut log line in the composition folder, with the variables such lines use set ($PY, $S, $SK, $SP)."""
    env = dict(os.environ)
    es = os.path.join(PKG, ".claude", "skills", "edit-studio", "scripts")
    m = re.search(r"\$SK/scripts/(\w+\.py)", ln)
    # $SK = the project's own template first (its choices.json style), so a slide recuts with that template's cutter;
    # only then the first skill that has the script (alphabetical, which picked b-roll-voiceover's for every template)
    own = []
    try:
        st = json.load(open(os.path.join(os.path.dirname(d), "choices.json"))).get("style") or ""
        own = [os.path.join(b, st) for b in SKILL_DIRS if st and os.path.isdir(os.path.join(b, st))]
    except Exception:
        pass
    sk = next((x for x in own if m and os.path.exists(os.path.join(x, "scripts", m.group(1)))), "") or \
        next((os.path.join(b, s) for b in SKILL_DIRS if os.path.isdir(b) for s in sorted(os.listdir(b))
              if m and os.path.exists(os.path.join(b, s, "scripts", m.group(1)))), "")
    venv = os.path.join(STUDIO, ".venv", "bin", "python3")
    env.update({"PY": env.get("PY") or (venv if os.path.exists(venv) else "python3"), "S": env.get("S") or es, "SK": env.get("SK") or sk,
                "SP": env.get("SP") or os.path.dirname(d)})
    r = subprocess.run(["bash", "-c", "set -e\n" + ln], cwd=d, env=env, capture_output=True, text=True, timeout=300)
    if r.returncode:
        raise RuntimeError((r.stderr or r.stdout or "the cut failed").strip()[-400:])


def apply_in(P, d, x, t_in, ai, keep_t=None):
    if x["mode"] == "recut":
        cuts = cut_lines(d); c = cuts.get(os.path.normpath(x["src"]))
        if not c:
            raise RuntimeError("the cut line for this piece is gone")
        f = os.path.join(d, c["file"]); lines = open(f, encoding="utf-8").read().split("\n"); ln = lines[c["line"]]
        ln = re.sub(r"\s*" + re.escape(MARK) + r".*$", "", ln)
        m = CUT.search(ln)
        ln = ln[:m.start("in")] + ("%.3f" % t_in).rstrip("0").rstrip(".") + ln[m.end("in"):]
        if abs(t_in - ai) >= 0.0005:
            ln += "  %s the creator's own in-point, slid on the Clyp timeline (Claude's in-point %s). Keep it on a re-cut." % (MARK, ("%.3f" % ai).rstrip("0").rstrip("."))
        run_line(d, re.sub(r"\s*" + re.escape(MARK) + r".*$", "", ln))      # cut first: the log only changes once the piece is there
        lines[c["line"]] = ln
        tmp = f + ".tmp-slip"; open(tmp, "w", encoding="utf-8").write("\n".join(lines)); os.replace(tmp, f)
    else:
        write_media_starts(P, d, {x["el"]: t_in})
    S = state(P); S.setdefault("clips", {})
    now = int(time.time() * 1000)
    S["clips"][x["el"]] = {"by": "creator", "mode": x["mode"], "src": x["src"], "clip": x.get("clip"), "dur": x["dur"], "start": x["start"],
                           "in": round(t_in, 3), "ai": round(ai, 3), "t": keep_t or now}
    if abs(t_in - ai) < 0.0005:
        S["clips"].pop(x["el"], None)
    S["rev"] = now
    S["by"] = "Clyp slip edits: the creator's own in-points, slid on the Edit timeline (aura-ui/tools/live_slip.py)"
    wr(os.path.join(P, "live-slip.json"), S)


def write_media_starts(P, d, change):
    """file mode: the in-point as the video's own data-media-start in index.html (the render engine reads it)."""
    f = os.path.join(d, "index.html"); html = open(f, encoding="utf-8").read(); new = html
    for el, t in change.items():
        def fix(m):
            tag = m.group(0)
            if not re.search(r'\bid="%s"' % re.escape(el), tag):
                return tag
            tag = re.sub(r'\s+data-(media|playback)-start="[^"]*"', "", tag)
            return tag[:-1].rstrip("/").rstrip() + ' data-media-start="%s">' % (("%.3f" % t).rstrip("0").rstrip(".") or "0")
        new = VIDEO.sub(fix, new)
    if new != html:
        tmp = f + ".tmp-slip"; open(tmp, "w", encoding="utf-8").write(new); os.replace(tmp, f)


def proxy(P, d, x):
    """A small copy of the clip around its part (the whole clip when it is short), with the cut's own colour filter, for live
    scrubbing on the timeline. Kept in <project>/slip/."""
    if x["mode"] == "recut":
        c = cut_lines(d)[os.path.normpath(x["src"])]; src = c["clip"]
    else:
        src = os.path.join(d, x["src"])
    L = x["len"]; a, b = (0.0, L) if L <= 90 else (max(0.0, x["at"] - 30), min(L, x["at"] + x["dur"] + 30))
    key = hashlib.sha1(("%s|%s|%.2f|%.2f|%s" % (src, os.path.getmtime(src), a, b, 2)).encode()).hexdigest()[:12]
    od = os.path.join(P, "slip"); os.makedirs(od, exist_ok=True); out = os.path.join(od, "proxy-%s.mp4" % key)
    if not os.path.exists(out):
        vf = ""
        if x["mode"] == "recut":
            es = os.path.join(PKG, ".claude", "skills", "edit-studio", "scripts", "studio_media.py")
            venv = os.path.join(STUDIO, ".venv", "bin", "python3")
            try:
                vf = subprocess.run([venv if os.path.exists(venv) else "python3", es, "--sdr-vf", src], capture_output=True, text=True, timeout=60).stdout.strip()
            except Exception:
                vf = ""
        tmp = out + ".part.mp4"
        subprocess.run(["ffmpeg", "-v", "error", "-y", "-ss", "%.3f" % a, "-i", src, "-t", "%.3f" % (b - a), "-an", "-vf", (vf + "," if vf else "") + "scale=-2:360",
                        "-c:v", "libx264", "-preset", "veryfast", "-crf", "30", "-g", "6", "-pix_fmt", "yuv420p", "-movflags", "+faststart", tmp],
                       check=True, timeout=300)
        os.replace(tmp, out)
    return {"file": os.path.basename(out), "from": round(a, 3), "to": round(b, 3)}


# ---------------------------------------------------------------------------------------------------------------------------
# B-roll as clips on the timeline (the owner 2026-11-14: "all the b roll cut clip should be separated and show the trim ... switch my
# own preference time, or add my own"). Trim either end, move, swap, delete, or add his own clip, live: nothing goes to Claude.
#
# A piece the creator changed becomes Clyp's own copy of it: the piece's box (its outermost element that holds only that clip)
# is copied next to the original with "cx_<key>_" ids, its video points at a piece cut for the new times (assets/broll/
# clyp-<key>.mp4, cut with the composition's own cut line where there is one, so it has the same colour, crop and frame rate),
# and the original box is hidden. A deleted piece is only hidden. An added clip copies the look of the nearest B-roll box.
# All of it is one marked block in index.html (put back after every rebuild: live_graphics.py calls apply_broll), so the
# Edit tab plays it at once and the Export render has it. Claude's cuts and the cut log stay as Claude made them.
#
#   live-slip.json  "edits": {"<piece>": {start, dur, in, src?, gone?, piece, key, t}}   "added": {"<id>": {src, start, dur, in, like, name, piece, key, t}}
# ---------------------------------------------------------------------------------------------------------------------------
BA, BZ = "<!-- clyp-broll", "<!-- /clyp-broll -->"
BHEAD = re.compile(re.escape(BA) + r" rev=.*?" + re.escape(BZ) + r"\n?", re.S)
BCOPY = re.compile(r"<!-- clyp-broll:[\w-]+ -->.*?<!-- /clyp-broll:[\w-]+ -->", re.S)
TAG = re.compile(r"<(/?)([A-Za-z][\w-]*)((?:\s[^<>]*?)?)(/?)>", re.S)
VOID = {"area", "base", "br", "col", "embed", "hr", "img", "input", "link", "meta", "source", "track", "wbr"}
RAW = {"script", "style", "template"}
IMG = re.compile(r"\.(jpe?g|png|webp|heic|gif|bmp|tiff?)$", re.I)


GA, GZ = "<!-- clyp-broll-go", "<!-- /clyp-broll-go -->"
BGO = re.compile(re.escape(GA) + r" -->.*?" + re.escape(GZ) + r"\n?", re.S)


def strip_broll(html):
    return BGO.sub("", BCOPY.sub("", BHEAD.sub("", html)))


def tree(html):
    """The page's elements as dicts {name, start, oend, end, attrs, parent}, comments and script/style text skipped."""
    els, stack, i, n = [], [], 0, len(html)
    while i < n:
        c = html.find("<!--", i); m = TAG.search(html, i)
        if not m:
            break
        if 0 <= c < m.start():
            j = html.find("-->", c + 4); i = n if j < 0 else j + 3; continue
        close, name, rest, selfc = m.group(1), m.group(2).lower(), m.group(3) or "", m.group(4)
        if not close:
            el = {"name": name, "start": m.start(), "oend": m.end(), "end": None, "attrs": dict(ATTR.findall(rest)), "parent": stack[-1] if stack else None}
            els.append(el)
            if name in VOID or selfc:
                el["end"] = m.end()
            elif name in RAW:
                j = html.lower().find("</" + name, m.end()); k = html.find(">", j) if j >= 0 else -1
                el["end"] = n if k < 0 else k + 1; i = el["end"]; continue
            else:
                stack.append(len(els) - 1)
        else:
            for q in range(len(stack) - 1, -1, -1):
                if els[stack[q]]["name"] == name:
                    for z in stack[q:]:
                        els[z]["end"] = m.end()
                    del stack[q:]
                    break
        i = m.end()
    for e in els:
        if e["end"] is None:
            e["end"] = n
    return els


def piece_boxes(html, total):
    """Each B-roll piece's box: the outermost element around its video that holds no other piece and not the camera, and has
    an id (else the video itself). {piece id: {id, start, end, el index}}."""
    els = tree(html)
    vids = [(i, e) for i, e in enumerate(els) if e["name"] == "video" and e["attrs"].get("id")]
    pieces = {v["el"] for v in videos(html, total)}
    out = {}
    for vi, v in vids:
        pid = v["attrs"]["id"]
        if pid not in pieces:
            continue
        others = [e for j, e in vids if j != vi and e["attrs"]["id"] != pid]
        best, p = vi, v["parent"]
        while p is not None:
            e = els[p]
            if e["name"] in ("body", "html", "head") or "data-composition-id" in e["attrs"]:
                break
            if any(e["start"] <= o["start"] < e["end"] and (o["attrs"]["id"] in pieces or not o["attrs"].get("data-start", "").strip("0.") or
                                                           float(o["attrs"].get("data-duration") or 0) >= (total or 1e9) * 0.9) for o in others):
                break
            best, p = p, e["parent"]
        while best != vi and not els[best]["attrs"].get("id"):     # a box without an id can't be hidden on its own: go in to one with an id
            kids = [j for j in range(best + 1, len(els)) if els[j]["parent"] == best and els[j]["start"] <= v["start"] < els[j]["end"]]
            best = kids[0] if kids else vi
        b = els[best]
        out[pid] = {"id": b["attrs"]["id"], "start": b["start"], "end": b["end"], "i": best}
    return out


def source_of(d, x):
    """Where a piece's footage comes from: (the clip, its in-point there)."""
    if x.get("mode") == "recut":
        c = cut_lines(d).get(os.path.normpath(x["src"]))
        if c and os.path.exists(c["clip"]):
            return c["clip"], c["in"]
    f = os.path.join(d, x["src"])
    return (f, x.get("ms") or 0.0) if os.path.exists(f) else (None, 0.0)


def cutter(d):
    """A cut_broll.py to cut a creator's piece with: the one the composition's own cut log uses, else any template's."""
    for n in sorted(os.listdir(d)):
        if n.endswith(".sh") and not n.startswith("."):
            for ln in open(os.path.join(d, n), encoding="utf-8").read().split("\n"):
                m = CUT.search(ln)
                if m and not ln.lstrip().startswith("#") and "--work" not in ln:     # a montage's cutter needs its own --work / --slot
                    return m.group("tool")
    for b in SKILL_DIRS:
        for sk in ("modern-classic-talking-head", "b-roll-voiceover"):
            f = os.path.join(b, sk, "scripts", "cut_broll.py")
            if os.path.exists(f):
                return f
    return None


def q(s):
    return shlex.quote(s)


def frame_wh(d):
    """The composition's own frame (its root's data-width / data-height), else upright 1080x1920."""
    try:
        m = re.search(r'data-composition-id="[^"]*"[^>]*', open(os.path.join(d, "index.html"), encoding="utf-8").read())
        a = dict(ATTR.findall(m.group(0))) if m else {}
        return int(float(a.get("data-width", 1080))), int(float(a.get("data-height", 1920)))
    except Exception:
        return 1080, 1920


def clip_wh(f):
    """(width, height) as the clip shows (a 90 / 270 rotation swaps them), or None."""
    try:
        j = json.loads(subprocess.run(["ffprobe", "-v", "error", "-select_streams", "v:0", "-show_entries", "stream=width,height:stream_side_data=rotation:stream_tags=rotate",
                                       "-of", "json", f], capture_output=True, text=True, timeout=20).stdout or "{}")
        st = (j.get("streams") or [{}])[0]; w, h = int(st.get("width") or 0), int(st.get("height") or 0)
        rot = (st.get("tags") or {}).get("rotate") or next((x.get("rotation") for x in st.get("side_data_list") or [] if "rotation" in x), 0)
        if abs(int(float(rot or 0))) % 180 == 90:
            w, h = h, w
        return (w, h) if w and h else None
    except Exception:
        return None


def shape_of(w, h):
    r = w / float(h)
    return "w" if r > 1.1 else "v" if r < 1 / 1.1 else "s"


WORDS_SEL = re.compile(r"cap|caption|subtitle|cgrp|hook|\bhk|word", re.I)


def own_z(html):
    """The layer for a clip the creator dropped straight into the page: one above the highest z-index the page's styles give
    anything that isn't words (captions, hook text), and under the lowest one they give words."""
    pics, words = [0], []
    for sel, body in re.findall(r"([^{}]+)\{([^{}]*)\}", "".join(re.findall(r"<style[^>]*>(.*?)</style>", html, flags=re.S | re.I))):
        m = re.search(r"z-index\s*:\s*(-?\d+)", body)
        if m:
            (words if WORDS_SEL.search(sel) else pics).append(int(m.group(1)))
    z = max(pics) + 1
    return min(z, min(words) - 1) if words and min(words) - 1 > 0 else z


def cut_piece(P, d, x, src, t_in, dur, out_rel, own=False, focus=None):
    """Cut the creator's piece: the composition's own cut line for that clip with new times (same colour, crop, fps), else
    cut_broll.py, else (a picture) a still held for its time.
    own: a clip the creator put on the timeline by hand. When its shape isn't the edit's (a wide clip in an upright edit), it is
    never refused (the owner 2026-11-22: "uploading and dragging the footage to the timeline still not working"): it fills the frame,
    cropped around `focus` (x, y from 0 to 1, the middle unless given), never rotated, letterboxed or mirrored. Claude's own picks
    still keep the edit's shape (edit-studio shape.py)."""
    out_abs = os.path.join(d, out_rel); os.makedirs(os.path.dirname(out_abs), exist_ok=True)
    if own and not IMG.search(src):
        # same shape too: scaled to the edit's own frame and fps (a 4K clip in a 1080 edit), so it never needs a template's cutter
        W, H = frame_wh(d); cw = clip_wh(src)
        if cw:
            fx, fy = (focus or (0.5, 0.5))
            fx, fy = min(1.0, max(0.0, float(fx))), min(1.0, max(0.0, float(fy)))
            fps = open(os.path.join(d, "fps.txt")).read().strip() if os.path.exists(os.path.join(d, "fps.txt")) else "30"
            vf = "scale=%d:%d:force_original_aspect_ratio=increase:flags=lanczos,crop=%d:%d:(iw-%d)*%.3f:(ih-%d)*%.3f,setsar=1,format=yuv420p" % (W, H, W, H, W, fx, H, fy)
            subprocess.run(["ffmpeg", "-v", "error", "-y", "-ss", "%.3f" % t_in, "-i", src, "-t", "%.3f" % (dur + 0.15), "-an", "-r", fps, "-vf", vf,
                            "-c:v", "libx264", "-preset", "veryfast", "-crf", "17", "-movflags", "+faststart", out_abs], check=True, timeout=300)
            return
    if IMG.search(src):
        fps = open(os.path.join(d, "fps.txt")).read().strip() if os.path.exists(os.path.join(d, "fps.txt")) else "30"
        subprocess.run(["ffmpeg", "-v", "error", "-y", "-loop", "1", "-i", src, "-t", "%.3f" % (dur + 0.15), "-r", fps, "-vf",
                        "scale='min(1920,iw)':-2:flags=lanczos,setsar=1,format=yuv420p", "-c:v", "libx264", "-preset", "medium", "-crf", "18",
                        "-movflags", "+faststart", out_abs], check=True, timeout=300)
        return
    c = cut_lines(d).get(os.path.normpath(x["src"])) if x and x.get("mode") == "recut" else None
    if c:
        f = os.path.join(d, c["file"]); ln = open(f, encoding="utf-8").read().split("\n")[c["line"]]
        ln = re.sub(r"\s*" + re.escape(MARK) + r".*$", "", ln)
        m = CUT.search(ln)
        clip = m.group("clip") if os.path.abspath(src) == os.path.abspath(c["clip"]) else q(src)   # a swap: the same cut, the creator's clip
        ln = ln[:m.start("clip")] + clip + " " + "%.3f" % t_in + " " + "%.3f" % dur + " " + q(out_rel) + ln[m.end("out"):]
        run_line(d, ln); return
    tool = cutter(d)
    if tool and not ("$" in tool and not re.search(r"\$SK/scripts/", tool)):
        run_line(d, '"$PY" %s %s %.3f %.3f %s' % (tool if "$" in tool else q(tool), q(src), t_in, dur, q(out_rel))); return
    subprocess.run(["ffmpeg", "-v", "error", "-y", "-ss", "%.3f" % t_in, "-i", src, "-t", "%.3f" % (dur + 0.15), "-an", "-vf", "setsar=1,format=yuv420p",
                    "-c:v", "libx264", "-preset", "medium", "-crf", "17", "-movflags", "+faststart", out_abs], check=True, timeout=300)


def _key(*a):
    return hashlib.sha1("|".join(str(x) for x in a).encode()).hexdigest()[:10]


def save_state(P, S):
    S["rev"] = int(time.time() * 1000)
    S["by"] = "Clyp B-roll edits: slides, trims, moves, swaps, deletes and the creator's own clips, made on the Edit timeline (aura-ui/tools/live_slip.py)"
    wr(os.path.join(P, "live-slip.json"), S)


def broll_edit(P, d, info, el, start=None, dur=None, t_in=None, src=None, gone=None, restore=False, apply=True):
    """One change to a piece of Claude's: new times / in-point / clip, delete, or back to Claude's."""
    x = next((c for c in info["clips"] if c["el"] == el), None)
    if not x:
        raise RuntimeError("no such B-roll piece")
    S = state(P); E = S.setdefault("edits", {}); cur = dict(E.get(el) or {})
    if restore:
        E.pop(el, None); save_state(P, S); apply and apply_broll(P); return
    if gone is not None:
        if not x.get("box"):
            raise RuntimeError("this B-roll can't be taken out here")
        cur["gone"] = bool(gone)
        if not cur["gone"] and not any(k in cur for k in ("start", "dur", "in", "src")):
            E.pop(el, None)
        else:
            cur["t"] = int(time.time() * 1000); E[el] = cur
        save_state(P, S); apply and apply_broll(P); return
    if not x.get("box"):
        raise RuntimeError("this B-roll can't be changed here")
    src = os.path.abspath(src) if src else cur.get("src") or x["src0"]
    if not src or not os.path.exists(src):
        raise RuntimeError("the footage for this B-roll is gone")
    base_in = cur.get("in", x["in0"] if src == x["src0"] else 0.0)
    start = float(cur.get("start", x["start"]) if start is None else start)
    dur = float(cur.get("dur", x["dur"]) if dur is None else dur)
    t_in = float(base_in if t_in is None else t_in)
    L = probe_len(src) if not IMG.search(src) else 3600.0
    fps = x.get("fps") or 30.0
    dur = max(round(2 / fps, 3), dur); t_in = max(0.0, t_in)
    if L:                                                        # keep the length the creator set; a short clip starts earlier in itself first
        t_in = min(t_in, max(0.0, L - dur - 0.02)); dur = min(dur, max(0.1, L - t_in - 0.02))
    start = max(0.0, start)
    snap = lambda v, v0: v0 if abs(v - v0) < 0.5 / fps else round(round(v * fps) / fps, 3)     # Claude's own time exactly, else on a frame
    start, dur, t_in = snap(start, x["start"]), snap(dur, x["dur"]), round(t_in, 3)
    same = abs(start - x["start"]) < 0.002 and abs(dur - x["dur"]) < 0.002 and src == x["src0"] and abs(t_in - x["in0"]) < 0.002
    if same and not cur.get("gone"):
        E.pop(el, None); save_state(P, S); apply and apply_broll(P); return
    rel = "assets/broll/clyp-%s.mp4" % re.sub(r"[^\w-]", "", el)
    key = _key(src, t_in, dur, os.path.getmtime(src))
    if src == x["src0"] and abs(t_in - x["in0"]) < 0.002 and dur <= x["dur"] + 0.002 and (x.get("ms") or 0) < 0.02 \
            and os.path.exists(os.path.join(d, x["src"])):
        rel, key = x["src"], "own"                               # only moved or made shorter at its end (a ripple, a reorder, a split): Claude's own piece plays at its new time, nothing cut
    elif cur.get("key") != key or not os.path.exists(os.path.join(d, cur.get("piece") or rel)):
        cut_piece(P, d, x, src, t_in, dur, rel, own=os.path.normpath(src).startswith(os.path.normpath(P) + os.sep))
    cur.update(start=start, dur=dur, **{"in": t_in}, piece=rel, key=key, t=int(time.time() * 1000))
    if src != x["src0"]:
        cur["src"] = src
    else:
        cur.pop("src", None)
    cur.pop("gone", None)
    E[el] = cur; save_state(P, S); apply and apply_broll(P)


def suggested(P, f):
    """A clip from outside the project that this video's own suggestions name (the owner 2026-11-22: "when i click the specific b-roll on that
    side panel it should show me the suggestion/variation"): a Visuals option's clip, or a clip in the montage's pool. Anything else: no."""
    if not f:
        return None
    f = os.path.normpath(f)
    if not os.path.isfile(f):
        raise RuntimeError("that clip isn't there")
    ok = set()
    for s in (rd(os.path.join(P, "visuals.json"), {}) or {}).get("slots") or []:
        for o in (s or {}).get("options") or []:
            for k in ("clip", "src"):
                v = (o or {}).get(k)
                if isinstance(v, str) and v:
                    ok.add(os.path.normpath(v if os.path.isabs(v) else os.path.join(P, v)))
    pool = rd(os.path.join(os.path.dirname(os.path.dirname(P)), "montage", os.path.basename(os.path.normpath(P)), "clips", "clips.json"), {}) or {}
    for c in pool.get("clips") or []:
        if isinstance(c, dict) and isinstance(c.get("path"), str):
            ok.add(os.path.normpath(c["path"]))
    if f not in ok:
        raise RuntimeError("that clip isn't one of this video's suggestions")
    return f


def broll_many(P, d, info, items):
    """Several pieces at once, written into the composition once (the owner 2026-11-22, a video made only of B-roll: "i still cant adjust
    to the timeline that i want"): a stretched, deleted or moved shot and every shot after it that moves along (a ripple), or two
    shots swapped. items: [{el, start?, dur?, in?, gone?}]."""
    if not isinstance(items, list) or not items or len(items) > 400:
        raise RuntimeError("which B-roll?")
    for it in items:
        if not isinstance(it, dict) or not isinstance(it.get("el"), str):
            raise RuntimeError("which B-roll?")
        _, info = resolve(P, heal=False)
        if it.get("gone") is not None:
            broll_edit(P, d, info, it["el"], gone=bool(it["gone"]), apply=False)
        if not it.get("gone") and any(k in it for k in ("start", "dur", "in")):
            num = lambda k: float(it[k]) if isinstance(it.get(k), (int, float)) else None
            broll_edit(P, d, info, it["el"], start=num("start"), dur=num("dur"), t_in=num("in"), apply=False)
    apply_broll(P)


def broll_add(P, d, info, src, start, dur, t_in=0.0, name=None, aid=None, remove=False, split=None, apply=True):
    """The creator's own clip or picture on the B-roll row (a new clip), or a change to one already added.
    split: {like, under, ref} for the second half of a B-roll split at the playhead (broll_split): it keeps the look of the piece it
    came from (like, cut with that piece's own cut line), sits where that piece sits (under, not over the template's cards) and the
    style's moves stay at their times (ref: the style's moves run start - ref seconds later than built), so it plays on seamlessly."""
    S = state(P); A = S.setdefault("added", {})
    if remove:
        A.pop(aid, None); save_state(P, S); apply and apply_broll(P); return
    cur = dict(A.get(aid) or {}) if aid else {}
    reuse = None
    if split:
        cur.update(split=True, like=split["like"], under=bool(split.get("under")), ref=round(float(split["ref"]), 4))
        reuse = split.get("reuse")
    src = os.path.abspath(src) if src else cur.get("src")
    if not src or not os.path.exists(src):
        raise RuntimeError("that file isn't there")
    boxes = [c for c in info["clips"] if c.get("box")]
    if not boxes:
        raise RuntimeError("this style has no B-roll box to put your clip in")
    fps = (boxes[0].get("fps") or 30.0)
    still = bool(IMG.search(src)); L = 3600.0 if still else probe_len(src)
    start = max(0.0, float(cur.get("start", 0) if start is None else start))
    dur = float(cur.get("dur", min(3.0, L or 3.0)) if dur is None else dur)
    t_in = max(0.0, float(cur.get("in", 0.0) if t_in is None else t_in))
    if L and not still:
        t_in = min(t_in, max(0.0, L - dur - 0.02)); dur = min(dur, max(0.1, L - t_in - 0.02))
    dur = max(round(2 / fps, 3), dur)
    start, dur, t_in = round(round(start * fps) / fps, 3), round(round(dur * fps) / fps, 3), round(t_in, 3)
    lx = next((c for c in boxes if cur.get("split") and c["el"] == cur.get("like")), None)
    like = lx["el"] if lx else min(boxes, key=lambda c: abs(c["start"] - start))["el"]
    aid = aid or "a" + _key(src, time.time())[:8]
    rel = "assets/broll/clyp-%s.mp4" % aid
    key = _key(src, 0 if still else t_in, dur, os.path.getmtime(src))
    ms = cur.get("ms") if cur.get("key") == key and os.path.exists(os.path.join(d, rel)) else None
    if reuse and os.path.exists(reuse["file"]) and t_in >= reuse["in0"] - 0.002:
        # a split half, at once (the owner 2026-11-27: every change plays at once): the piece it came from, copied (an APFS clone: instant),
        # played from the split point. A later trim of its own cuts it fresh
        out = os.path.join(d, rel); os.makedirs(os.path.dirname(out), exist_ok=True)
        if os.path.abspath(reuse["file"]) != os.path.abspath(out):
            if subprocess.run(["cp", "-c", reuse["file"], out + ".tmp"], capture_output=True).returncode != 0:
                shutil.copyfile(reuse["file"], out + ".tmp")
            os.replace(out + ".tmp", out)
        ms = round(max(0.0, t_in - reuse["in0"]), 3)
    elif cur.get("key") != key or not os.path.exists(os.path.join(d, rel)):
        ms = None
        if lx:                                                   # a split half: cut like the piece it came from
            cut_piece(P, d, lx, src, t_in, dur, rel, own=os.path.normpath(src).startswith(os.path.normpath(P) + os.sep))
        else:
            cut_piece(P, d, None, src, t_in, dur, rel, own=True)
    cur.pop("ms", None)
    if ms:
        cur["ms"] = ms
    A[aid] = dict(cur, src=src, start=start, dur=dur, **{"in": t_in}, like=like, piece=rel, key=key, t=int(time.time() * 1000),
                  name=name or cur.get("name") or os.path.basename(src), kind="image" if still else "video")
    save_state(P, S); apply and apply_broll(P)
    return aid


def broll_split(P, d, info, el, t):
    """Split a B-roll at the playhead (the owner 2026-11-27, every track: "Split at the playhead"): the piece ends at t and a second piece,
    the same clip from the same point on, plays from t to where it ended, in the same look and place. Each half then moves, trims
    and deletes on its own. el: one of Claude's pieces or a clip already on the row (a split half, the creator's own clip)."""
    t = float(t); S = state(P); A = S.get("added") or {}; E = S.get("edits") or {}
    boxes = {c["el"]: c for c in info["clips"] if c.get("box")}
    if el in A:
        a = A[el]; start, dur = float(a["start"]), float(a["dur"]); src, t_in = a["src"], float(a.get("in") or 0)
        lb = boxes.get(a.get("like")); v0 = lb["start"] if lb else start
        shift = start - float(a["ref"]) if a.get("ref") is not None else start - v0
        split = {"like": a.get("like"), "under": bool(a.get("under")), "ref": t - shift}; name = a.get("name")
        if a.get("piece") and os.path.exists(os.path.join(d, a["piece"])) and a.get("kind") != "image":
            split["reuse"] = {"file": os.path.join(d, a["piece"]), "in0": t_in - float(a.get("ms") or 0)}
    else:
        x = boxes.get(el)
        if not x:
            raise RuntimeError("no such B-roll piece")
        cur = E.get(el) or {}
        if cur.get("gone"):
            raise RuntimeError("bring it back first to split it")
        src = cur.get("src") or x["src0"]
        if not src or not os.path.exists(src):
            raise RuntimeError("the footage for this B-roll is gone")
        start, dur = float(cur.get("start", x["start"])), float(cur.get("dur", x["dur"]))
        t_in = float(cur.get("in", x["in0"] if src == x["src0"] else 0.0))
        split = {"like": el, "under": True, "ref": t - (start - x["start"])}; name = x.get("clip") or os.path.basename(src)
        pc = cur.get("piece") or x.get("src")
        if pc and os.path.exists(os.path.join(d, pc)) and not IMG.search(src) and (pc != x.get("src") or (x.get("ms") or 0) < 0.02):
            split["reuse"] = {"file": os.path.join(d, pc), "in0": t_in}
    fps = next(iter(boxes.values())).get("fps") if boxes else 30.0
    if not (start + 2.0 / (fps or 30) <= t <= start + dur - 2.0 / (fps or 30)):
        raise RuntimeError("put the playhead inside the clip to split it")
    if el in A:
        broll_add(P, d, info, None, start, t - start, t_in, aid=el, apply=False)
    else:
        broll_edit(P, d, info, el, start=start, dur=t - start, t_in=t_in, apply=False)
    _, info = resolve(P, heal=False)
    nm = re.sub(r"\s*\(\d+\)$", "", str(name or "B-roll")) + " (2)"
    return broll_add(P, d, info, src, t, start + dur - t, t_in + (t - start), name=nm, split=split)


def put_state(P, d, info, want):
    """Undo / redo on the Edit tab (the owner 2026-11-16: "cant click undo ... sometimes the user can mistakenly click it"): the B-roll
    back to a state a list gave ("snap"). Only pieces whose cut differs from what is on disk are cut again; every file stays inside
    this project, and a piece's name is always its own."""
    S = state(P); E0, A0 = S.get("edits") or {}, S.get("added") or {}
    E, A = want.get("edits") or {}, want.get("added") or {}
    if not isinstance(E, dict) or not isinstance(A, dict):
        raise RuntimeError("not a B-roll state")
    clips = {c["el"]: c for c in info["clips"]}
    root = os.path.normpath(P) + os.sep

    def inside(f):
        if f and not os.path.normpath(f).startswith(root):
            try:
                suggested(P, f)                                  # a clip from this video's own suggestions (a swap from the side panel)
            except RuntimeError:
                raise RuntimeError("that file isn't in this video's media")

    def need(cur, e, piece):
        return not cur or cur.get("key") != e.get("key") or not os.path.exists(os.path.join(d, piece))
    for el, e in list(E.items()):
        x = clips.get(el)
        if not x or not x.get("box") or not isinstance(e, dict):
            E.pop(el); continue
        inside(e.get("src"))
        piece = e.get("piece")
        if piece:
            if piece != "assets/broll/clyp-%s.mp4" % re.sub(r"[^\w-]", "", el) and piece != x.get("src"):
                raise RuntimeError("not this B-roll's piece")
            if piece == x.get("src"):
                continue                                         # Claude's own piece: never cut over it
            if need(E0.get(el), e, piece):
                src = e.get("src") or x["src0"]
                if not src or not os.path.exists(src):
                    raise RuntimeError("the footage for this B-roll is gone")
                cut_piece(P, d, x, src, float(e.get("in", 0)), float(e["dur"]), piece)
    for aid, a in A.items():
        if not re.match(r"^a[0-9a-f]{6,12}$", aid) or not isinstance(a, dict):
            raise RuntimeError("which clip?")
        lx = clips.get(a.get("like")) if a.get("split") else None
        if not (lx and a.get("src") and os.path.normpath(a["src"]) in {os.path.normpath(c["src0"]) for c in clips.values() if c.get("src0")}):
            inside(a.get("src"))
        piece = "assets/broll/clyp-%s.mp4" % aid
        if a.get("piece") != piece:
            raise RuntimeError("not this clip's piece")
        if need(A0.get(aid), a, piece):
            if not a.get("src") or not os.path.exists(a["src"]):
                raise RuntimeError("that file isn't there")
            a.pop("ms", None)
            if lx:
                cut_piece(P, d, lx, a["src"], float(a.get("in") or 0), float(a["dur"]), piece, own=os.path.normpath(a["src"]).startswith(root))
            else:
                cut_piece(P, d, None, a["src"], float(a.get("in") or 0), float(a["dur"]), piece, own=True)
    for el, t in (want.get("slides") or {}).items():
        x = clips.get(el)
        if x and x.get("mode") and x.get("at") is not None and isinstance(t, (int, float)) and abs(float(t) - x["at"]) >= 0.0005:
            apply_in(P, d, x, max(0.0, float(t)), x["ai"])
    S = state(P); S["edits"] = E; S["added"] = A
    save_state(P, S); apply_broll(P)


def apply_broll(P, quiet=True):
    """Write the creator's B-roll changes into the composition (one marked block, put back after every rebuild)."""
    d, _ = comp_dir(P)
    if not d:
        return {"error": "no composition"}
    f = os.path.join(d, "index.html"); html0 = open(f, encoding="utf-8").read(); html = strip_broll(html0)
    S = state(P); E, A = S.get("edits") or {}, S.get("added") or {}
    _, video = comp_dir(P)
    total = probe_len(video) if video and os.path.exists(video) else 0
    boxes = piece_boxes(html, total)
    hide, wins, ins, used = [], [], [], []

    els = tree(html)

    def copy_of(pid, key, piece, start, dur, top=False, shift=None, ms=None):
        b = boxes.get(pid)
        if not b:
            return None
        pre = "cx_%s_" % key
        h = html[b["start"]:b["end"]]
        h = re.sub(r"<audio\b.*?</audio>", "", h, flags=re.S | re.I)
        h = re.sub(r'\bid="([^"]+)"', lambda m: 'id="%s%s"' % (pre, m.group(1)), h)

        def fixv(m):
            t = re.sub(r'\s+(?:src|data-start|data-duration|data-media-start|data-playback-start|data-slip|data-clyp)="[^"]*"', "", m.group(0))
            return t[:-1].rstrip("/").rstrip() + ' src="%s" data-start="%.4f" data-duration="%.4f"%s data-clyp="copy">' % (piece, start, dur, ' data-media-start="%.4f"' % ms if ms else "")
        h = VIDEO.sub(fixv, h)
        h = re.sub(r"^<([A-Za-z][\w-]*)", lambda m: '<%s data-clyp-box="1"' % m.group(1), h, count=1)
        v0 = next((v for v in videos(html, total) if v["el"] == pid), None)
        wins.append([pre + b["id"], round(start, 4), round(start + dur, 4), b["id"], round(v0["start"], 4) if v0 else round(start, 4),
                     round(v0["start"] + v0["dur"], 4) if v0 else round(start + dur, 4), pre] + ([round(shift, 4)] if shift is not None else []))
        end = b["end"]
        if top:
            # a clip the creator dropped in lies over the shots under it (a montage's shots each sit in their own stacked wrapper):
            # the same wrappers around it, without ids, after the outermost one, above every other (2026-11-23)
            chain, q = [], els[b["i"]]["parent"]
            while q is not None and els[q]["name"] not in ("body", "html", "head") and "data-composition-id" not in els[q]["attrs"]:
                chain.append(q); q = els[q]["parent"]
            if chain:
                opens = []
                for k, q in enumerate(reversed(chain)):
                    o = re.sub(r'\s+id="[^"]*"', "", html[els[q]["start"]:els[q]["oend"]])
                    if k == 0:
                        z = "z-index:2147483000"
                        o = (re.sub(r'(\bstyle="[^"]*?)z-index\s*:\s*[^;"]*', lambda m: m.group(1) + z, o) if re.search(r'\bstyle="[^"]*z-index', o)
                             else re.sub(r'\bstyle="', 'style="%s;' % z, o, count=1) if 'style="' in o else o[:-1].rstrip("/").rstrip() + ' style="%s">' % z)
                    opens.append(o)
                h = "".join(opens) + h + "".join("</%s>" % els[q]["name"] for q in chain)
                end = els[chain[-1]]["end"]
            else:
                # straight in the page (the owner 2026-11-27: "uploading the external b roll ... its not showing on the video"): above the
                # template's own full-frame cards and windows, under its captions and hook words
                z = "z-index:%d" % own_z(html)
                h = re.sub(r"^<[^>]*>", lambda m: (re.sub(r'(\bstyle="[^"]*?)z-index\s*:\s*[^;"]*', lambda n: n.group(1) + z, m.group(0))
                           if re.search(r'\bstyle="[^"]*z-index', m.group(0)) else re.sub(r'\bstyle="', 'style="%s;' % z, m.group(0), count=1)
                           if 'style="' in m.group(0) else m.group(0)[:-1].rstrip("/").rstrip() + ' style="%s">' % z), h, count=1)
        return end, "<!-- clyp-broll:%s -->%s<!-- /clyp-broll:%s -->" % (key, h, key)

    for el, e in sorted(E.items()):
        b = boxes.get(el)
        if not b:
            continue
        hide.append(b["id"])
        if e.get("gone"):
            used.append("%s deleted" % el); continue
        if not os.path.exists(os.path.join(d, e.get("piece") or "")):
            continue
        r = copy_of(el, re.sub(r"[^\w-]", "", el), e["piece"], e["start"], e["dur"])
        if r:
            ins.append(r); used.append("%s %.2f-%.2f" % (el, e["start"], e["start"] + e["dur"]))
    for aid, a in sorted(A.items(), key=lambda kv: kv[1].get("start", 0)):
        like = a.get("like") if a.get("like") in boxes else (min(boxes, key=lambda k: abs(boxes[k]["start"] - 0)) if boxes else None)
        if not like or not os.path.exists(os.path.join(d, a.get("piece") or "")):
            continue
        r = copy_of(like, aid, a["piece"], a["start"], a["dur"], top=not a.get("under"),
                    shift=float(a["start"]) - float(a["ref"]) if a.get("split") and isinstance(a.get("ref"), (int, float)) else None,
                    ms=float(a["ms"]) if isinstance(a.get("ms"), (int, float)) and a["ms"] > 0 else None)
        if r:
            ins.append(r); used.append("added %s %.2f-%.2f" % (a.get("name", aid), a["start"], a["start"] + a["dur"]))
    new = html
    for pos, h in sorted(ins, key=lambda z: -z[0]):
        new = new[:pos] + h + new[pos:]
    if hide or wins or E or A:
        css = "".join("#%s,#%s *{visibility:hidden!important}" % (i, i) for i in sorted(set(hide))) + "[data-clyp-box]{visibility:hidden}"
        # visible for its own time; and the style's own moves on the original box (zoom, fade, push) copied onto the copy, shifted to its time
        js = ("<script id=\"clyp-broll-js\">(function(){var W=%s,FPS=%s,seen=[];function go(){var tl=window.__timelines&&window.__timelines.main;if(!tl)return;"
              "function at(k){var t=k.startTime(),p=k.parent;while(p&&p!==tl){t+=p.startTime();p=p.parent;}return t;}"
              "var all=tl.getChildren(true,true,false);W.forEach(function(w){if(seen.indexOf(w[0])<0){tl.set(\"#\"+w[0],{visibility:\"visible\"},w[1]);tl.set(\"#\"+w[0],{visibility:\"hidden\"},w[2]);}"
              "var box=document.getElementById(w[3]),dt=w.length>7?w[7]:w[1]-w[4];if(!box)return;"
              "all.forEach(function(k){if(!k.targets||k.data===\"clyp\")return;var T=k.targets(),t0=at(k);if(t0<w[4]-0.06||t0>w[5]+0.06)return;"
              "var to=T.filter(function(e){return e&&e.id&&(e===box||box.contains(e));}).map(function(e){return document.getElementById(w[6]+e.id);}).filter(Boolean);"
              "if(!to.length||k.vars.visibility!=null)return;var v=Object.assign({},k.vars,{immediateRender:false,data:\"clyp\"});delete v.onUpdate;delete v.onStart;delete v.onComplete;tl.to(to,v,Math.max(0,t0+dt));});"
              "if(typeof CV!==\"undefined\"&&CV[w[3]]&&!CV[w[0]])CV[w[0]]=[CV[w[3]][0]+Math.round(dt*FPS),CV[w[3]][1]];"
              "if(seen.indexOf(w[0])<0)seen.push(w[0]);});}"
              # once, as soon as the timeline exists: the renderer reads the timeline before page events fire, so the
              # clyp-broll-go call at the end of <body> runs it right after the style's own script (2026-11-15)
              "var done=0;function run(){if(done||!(window.__timelines&&window.__timelines.main))return;done=1;go();}window.__clypBrollGo=run;"
              "document.addEventListener(\"DOMContentLoaded\",run);window.addEventListener(\"load\",run);})();</script>\n"
              % (json.dumps(wins), fps_of(d) or 30)) if wins else ""
        block = "%s rev=%s: B-roll changed on Clyp's Edit timeline (aura-ui/tools/live_slip.py) -->\n<style id=\"clyp-broll\">%s</style>\n%s%s\n" % (BA, S.get("rev", 0), css, js, BZ)
        new = new.replace("</head>", block + "</head>", 1) if "</head>" in new else block + new
        if js:
            go = GA + " -->" + '<script id="clyp-broll-go">window.__clypBrollGo&&window.__clypBrollGo();</script>' + GZ + "\n"
            k = new.rfind("</body>"); new = new[:k] + go + new[k:] if k >= 0 else new + go
    if new != html0:
        tmp = f + ".tmp-slip"; open(tmp, "w", encoding="utf-8").write(new); os.replace(tmp, f)
    if not quiet:
        print("live B-roll in %s: %s" % (os.path.relpath(f, P), ", ".join(used) or "none"))
    return {"used": used}


def thumb(P, d, src, at):
    """A small still of a clip at a moment, for its block on the timeline (kept in <project>/slip/)."""
    k = _key(src, os.path.getmtime(src), round(at, 2))
    od = os.path.join(P, "slip"); os.makedirs(od, exist_ok=True); out = os.path.join(od, "thumb-%s.jpg" % k)
    if not os.path.exists(out):
        tmp = out + ".part.jpg"
        args = ["ffmpeg", "-v", "error", "-y"] + ([] if IMG.search(src) else ["-ss", "%.3f" % max(0.0, at)]) + ["-i", src, "-frames:v", "1", "-vf", "scale=-2:112", "-q:v", "5", tmp]
        subprocess.run(args, check=True, timeout=60)
        os.replace(tmp, out)
    return os.path.basename(out)


def main():
    if len(sys.argv) < 3:
        sys.exit(__doc__)
    P, cmd = project_dir(sys.argv[1]), sys.argv[2]
    d, info = resolve(P)
    if not d:
        print(json.dumps(info)); return
    if cmd == "list":
        print(json.dumps(info)); return
    el = sys.argv[3] if len(sys.argv) > 3 else ""
    if cmd == "apply":
        print(json.dumps(apply_broll(P, quiet=True))); return
    if cmd == "put":
        try:
            put_state(P, d, info, json.loads(sys.argv[4] if len(sys.argv) > 4 else sys.stdin.read()))
        except (RuntimeError, subprocess.CalledProcessError, ValueError, KeyError, TypeError) as e:
            print(json.dumps({"error": str(e) if isinstance(e, RuntimeError) else "couldn't put the B-roll back"})); return
        _, info = resolve(P, heal=False)
        print(json.dumps(dict(info, el=""))); return
    if cmd == "many":
        try:
            broll_many(P, d, info, json.loads(sys.argv[4] if len(sys.argv) > 4 else sys.stdin.read()))
        except (RuntimeError, subprocess.CalledProcessError, ValueError, KeyError, TypeError) as e:
            print(json.dumps({"error": str(e) if isinstance(e, RuntimeError) else "couldn't change those B-rolls"})); return
        _, info = resolve(P, heal=False)
        print(json.dumps(dict(info, el=""))); return
    if cmd == "split":
        try:
            el = broll_split(P, d, info, el, float(sys.argv[4]))
        except (RuntimeError, subprocess.CalledProcessError, ValueError, KeyError, TypeError) as e:
            print(json.dumps({"error": str(e) if isinstance(e, RuntimeError) else "couldn't split that B-roll"})); return
        _, info = resolve(P, heal=False)
        print(json.dumps(dict(info, el=el))); return
    if cmd in ("edit", "remove", "unremove", "restore", "add", "unadd", "thumb"):
        arg = json.loads(sys.argv[4]) if len(sys.argv) > 4 and sys.argv[4].strip().startswith("{") else {}

        def own(rel):                                          # a file of this project (its uploads), never outside it
            if not rel:
                return None
            f = os.path.normpath(os.path.join(P, rel))
            if not f.startswith(os.path.normpath(P) + os.sep) or not os.path.isfile(f):
                raise RuntimeError("that file isn't in this video's media")
            return f
        try:
            if cmd == "thumb":
                a = next((v for k, v in (state(P).get("added") or {}).items() if k == el), None)
                c = next((c for c in info["clips"] if c["el"] == el), None)
                if a:
                    f, at = a["src"], (a.get("in") or 0) + (0 if IMG.search(a["src"]) else min(0.5, a["dur"] / 2))
                elif c and c.get("src0"):
                    ed = c.get("edit") or {}
                    sw = ((state(P).get("edits") or {}).get(el) or {}).get("src")
                    f = sw or c["src0"]; at = ed.get("in", c["in0"]) + min(0.5, ed.get("dur", c["dur"]) / 2)
                else:
                    raise RuntimeError("no picture for this clip")
                print(json.dumps({"thumb": thumb(P, d, f, at)})); return
            if cmd == "edit":
                broll_edit(P, d, info, el, start=arg.get("start"), dur=arg.get("dur"), t_in=arg.get("in"), src=own(arg.get("src")) or suggested(P, arg.get("lib")))
            elif cmd in ("remove", "unremove"):
                broll_edit(P, d, info, el, gone=cmd == "remove")
            elif cmd == "restore":
                broll_edit(P, d, info, el, restore=True)
            elif cmd == "add":
                el = broll_add(P, d, info, own(arg.get("src")), arg.get("start"), arg.get("dur"), arg.get("in"), name=arg.get("name"), aid=el or None)
            elif cmd == "unadd":
                broll_add(P, d, info, None, None, None, aid=el, remove=True)
        except (RuntimeError, subprocess.CalledProcessError, ValueError) as e:
            print(json.dumps({"error": str(e) if not isinstance(e, subprocess.CalledProcessError) else "the clip couldn't be cut"})); return
        _, info = resolve(P, heal=False)
        print(json.dumps(dict(info, el=el))); return
    x = next((c for c in info["clips"] if c["el"] == el), None)
    if not x or not x.get("mode"):
        print(json.dumps({"error": (x or {}).get("why") or "no such B-roll piece"})); return
    if cmd == "proxy":
        print(json.dumps(proxy(P, d, x))); return
    if cmd in ("set", "reset"):
        t = x["ai"] if cmd == "reset" else float(sys.argv[4])
        t = max(0.0, min(t, max(0.0, x["len"] - x["dur"] - 0.05)))
        if cmd == "set" and abs(t - x["ai"]) > 0.5 / x["fps"]:
            t = round(round(t * x["fps"]) / x["fps"], 3)                   # on a frame of the edit
        elif cmd == "set":
            t = x["ai"]                                                    # within half a frame of Claude's: Claude's exactly
        if abs(t - x["at"]) >= 0.0005:
            apply_in(P, d, x, t, x["ai"])
        _, info = resolve(P, heal=False)
        print(json.dumps(dict(info, el=el))); return
    sys.exit(__doc__)


if __name__ == "__main__":
    main()
