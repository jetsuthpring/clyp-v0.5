#!/usr/bin/env python3
"""studio_timeline.py <project_dir> [--video review/preview_720.mp4] [--events review/events.json] [--out review/timeline.json]
Writes review/timeline.json for the Preview stage (the Review v2 player, timeline and notes inside the Studio): every cut, each
block's layout and graphic (from visuals.json + the creator's picks), and whatever the build listed in review/events.json
(captions, the hook, sound effects, music, punch-ins). Run it after every preview render, before `set preview ready`.
For a trial version with its own video and events: --video <its preview> --events <its events> --out review/timeline_<id>.json,
and put that path in preview.json versions[i].timeline.
A trial version with its OWN CUT (a swapped opening, a stretch taken out) also needs --words <its words on its clock> and --original <its
untouched 720p>: the main edit's cut marks, visual blocks and transcript are then left out, and its events must list its own "cut"s.

review/events.json (written by the build, all optional): [{"type": "caption"|"headline"|"sfx"|"music"|"zoom"|"graphic"|..., "t0", "t1", "text"}]
  (or {"events": [...]}). Types are Review v2's: caption headline bar cut graphic animation panel zoom image broll screenshot insert
  definition logo sfx music. Numbers may be strings; a record with no usable t0 is skipped with a warning; t1 defaults to t0 + 0.3.
  With no caption events, the fitted-stack captions (work/caps/review_events.json) are used.
review/original_720.mp4 (optional): the cut with nothing on it, on the same clock, for the Edit / Original switch.
A visual is one entry whichever file lists it: a build event on the same moment as a visuals.json slot (same start and end within a moment, or most of the same stretch, or the same words) joins that slot's entry, on any template. The entry
takes the build's times and words and carries "slot": <slot id>. Direct edits the video now carries (edits.json, sent or done: slot-remove, remove, move, slot-media, slot-add) and choices.slotsRemoved apply here by themselves, so the timeline
never shows a removed visual, whether or not visuals.json has caught up. But events.json written after an edit was sent is the render's own word and stands, so the timeline can't hide an edit that only half landed. An event with "seen": [a, b] shows there (a build's "when it is really on screen").
Event ids are stable across runs: made from the type, the start time (to 0.01 s) and the text (not a running number), so a note's
eventId still points at the same caption or graphic after a re-render, and at nothing (never at something else) if it changed.
Two alike (same type and text starting within 0.01 s) are told apart by their own times, and only exact repeats get -2, -3, so
removing one never hands its id to its neighbour.
The output also has "fps" (the preview's frame rate) for the player's frame step."""
import datetime, hashlib, json, os, re, subprocess, sys
if len(sys.argv) < 2 or sys.argv[1] in ("-h", "--help"): print(__doc__); sys.exit(0 if len(sys.argv) > 1 else 2)
P = os.path.abspath(sys.argv[1])
if not os.path.isfile(f"{P}/project.json"):                   # a project id works too; anything else is refused (nothing is written)
    _id = os.path.join(os.path.expanduser(os.environ.get("STUDIO_HOME", "~/edit-studio")), "projects", sys.argv[1])
    if not (re.fullmatch(r"[\w-]+", sys.argv[1]) and os.path.isfile(f"{_id}/project.json")): sys.exit("not a Studio project folder: " + P + " (give the project's folder or its id)")
    P = _id
R = f"{P}/review"; os.makedirs(R, exist_ok=True)
warn = lambda m: print("warning:", m, file=sys.stderr)
def rd(f, d=None):
    if not os.path.exists(f): return d
    try: return json.load(open(f))
    except Exception as e: warn(f"couldn't read {f} ({e}); using nothing from it"); return d
arg = lambda k, d=None: sys.argv[sys.argv.index(k) + 1] if k in sys.argv and sys.argv.index(k) + 1 < len(sys.argv) else d
inp = lambda f: f if os.path.isabs(f) else os.path.join(P, f)
obj = lambda f: (lambda d: d if isinstance(d, dict) else {})(rd(f, {}))
pv, vis, C, E = obj(f"{P}/preview.json"), obj(f"{P}/visuals.json"), obj(f"{P}/choices.json"), obj(f"{P}/work/edl.json")
video = arg("--video") or pv.get("video") or "review/preview_720.mp4"
vpath, OUT = inp(video), inp(arg("--out", "review/timeline.json"))
own = arg("--words")                                          # a trial version with its own cut: nothing on the main cut's clock applies to it
def num(x, d=None):
    try: v = float(x); return v if v == v and abs(v) != float("inf") else d
    except (TypeError, ValueError): return d
def rate(s):
    try: a, b = (str(s) + "/1").split("/")[:2]; v = float(a) / float(b); return v if 1 <= v <= 240 else None
    except (ValueError, ZeroDivisionError): return None
def probe(f):
    try: r = subprocess.run(["ffprobe", "-v", "error", "-select_streams", "v:0", "-show_entries", "stream=width,height,r_frame_rate,avg_frame_rate:format=duration", "-of", "json", f], capture_output=True, text=True)
    except OSError as e: warn(f"ffprobe didn't run ({e})"); return 720, 1280, 0.0, None
    j = json.loads(r.stdout or "{}"); s = (j.get("streams") or [{}])[0]
    return s.get("width", 720), s.get("height", 1280), num((j.get("format") or {}).get("duration"), 0.0), rate(s.get("avg_frame_rate")) or rate(s.get("r_frame_rate"))
W, H, DUR, FPS = probe(vpath) if os.path.exists(vpath) else (720, 1280, 0.0, None)
if not FPS:   # no video to probe (or no ffprobe): media.json keeps the rate as a fraction ("30000/1001") plus "fpsFloat"
    M = obj(f"{P}/media.json"); FPS = rate(M.get("fps")) or rate(M.get("fpsFloat")) or rate(E.get("fps")) or 30.0
ev = []
def add(t, t0, t1, text, src="", extra=None):
    t0, t1 = num(t0), num(t1)
    if t0 is None: warn(f"skipped {src or t} {text!r:.60}: no start time (t0)"); return
    if t1 is None: t1 = t0 + 0.3
    if t1 < t0: warn(f"{src or t} at {t0}: t1 {t1} is before t0, swapped"); t0, t1 = t1, t0
    t, text = str(t or "insert"), "" if text is None else str(text)
    a = round(max(0, t0), 3)
    ev.append({"type": t, "t0": a, "t1": round(min(DUR or t1, max(t1, t0 + 0.05)), 3), "text": text})
    for k in ("words", "emphasis", "slot"):                                     # the words on screen and the stressed ones: the Edit tab shows these (protocol.md, events.json). Never part of the id
        if extra and extra.get(k): ev[-1][k] = extra[k]
def ids():
    """Stable ids once every event is in: type + start (0.01 s) + a short hash of the text. Two alike are told apart by their own
    start and end (to 0.001 s); only exact repeats (same type, times and text) get -2, -3. None depends on another event being there."""
    groups = {}
    for e in ev: groups.setdefault(f"{e['type']}-{e['t0']:.2f}-{hashlib.sha1(e['text'].encode('utf-8')).hexdigest()[:6]}", []).append(e)
    for k, g in groups.items():
        same, n = len({(e["t0"], e["t1"]) for e in g}) == 1, {}
        for e in g:
            b = k if same else f"{k}-{e['t0']:.3f}-{e['t1']:.3f}"; n[b] = n.get(b, 0) + 1; e["id"] = b if n[b] == 1 else f"{b}-{n[b]}"

# cuts (on the cut clock)
if num(E.get("fps")) and not own:
    F = num(E["fps"]); acc = 0
    for k in (E.get("keeps") or [])[:-1]:
        try: acc += float(k[1]) - float(k[0])
        except (TypeError, ValueError, IndexError): warn(f"edl.json: odd keep {k!r}, skipped"); continue
        add("cut", acc / F - 0.04, acc / F + 0.04, "Cut")
# blocks: layout + the graphic picked for each
LAY = {"full": ("graphic", "Full screen"), "split": ("panel", "Split screen"), "anim": ("animation", "Full-screen animation")}
sections, picks, notes = [], C.get("visuals") or {}, C.get("visualNotes") or {}
picks, notes = picks if isinstance(picks, dict) else {}, notes if isinstance(notes, dict) else {}
# what the build listed: a list, or {"events": [...]}
built = rd(inp(arg("--events", "review/events.json")), []) or []
if isinstance(built, dict): built = built.get("events") or []
if not isinstance(built, list): warn("events.json isn't a list of events, ignored"); built = []
built = [dict(e) for e in built if isinstance(e, dict) or warn(f"events.json: {e!r:.60} isn't an event, skipped")]
for e in built:                                               # "seen" = when the build says it is really on screen (a close-up on top taken off): the timeline shows that, not the plan
    s_ = e.get("seen")
    if isinstance(s_, list) and len(s_) == 2: e["t0"], e["t1"] = s_
built = [e for e in built if not (e.get("type") == "cut" and num(E.get("fps")) and not own)]      # the cuts come from the edit list
NAMES = {v[1] for v in LAY.values()}; VISUAL = ("graphic", "animation", "panel", "image", "broll", "screenshot", "insert", "definition")
span = lambda x: (num(x.get("t0"), -9), num(x.get("t1"), num(x.get("t0"), -9) + 0.3))
def same_moment(e, sl):
    """A build event and a slot are one visual: the same start and end within a moment, most of the same stretch, or the same words at the same time. A short logo inside a long slot stays its own entry."""
    if e.get("type") not in VISUAL or (e.get("layout") in LAY and str(e.get("text", "")).strip() in NAMES): return False
    (a, b), (c, d) = span(e), span(sl); ov = min(b, d) - max(a, c); o = sl.get("options") or []; lab = {str(sl.get("label") or "")} | {str((x or {}).get("label") or "") for x in o if isinstance(x, dict)}
    return (abs(a - c) < 0.5 and (abs(b - d) < 1.0 or e.get("type") in ("image", "broll"))) or ov >= 0.7 * max(b - a, d - c, 0.01) or (ov > 0 and str(e.get("text") or "").strip() in lab - {""})
def live_slots():
    """visuals.json's slots with the direct edits applied (the same edits export_timeline.py applies), and the build events each slot's moment holds. Returns the slots; a removed slot takes its build events with it."""
    out = [dict(x) for x in (vis.get("slots") or []) if isinstance(x, dict) and x.get("id") not in (C.get("slotsRemoved") or [])] if not own else []
    if own: return out
    try: V0 = str(((obj(f"{P}/preview.json").get("versions") or [{}])[0] or {}).get("id") or "main")
    except (IndexError, AttributeError): V0 = "main"
    items = obj(f"{P}/edits.json").get("items"); items = items if isinstance(items, list) else []
    was = {e.get("id"): e for e in obj(f"{R}/timeline.json").get("events") or [] if isinstance(e, dict)}
    def slot_of(x):                                                   # the slot behind an edit's target: by id, by the last timeline's own link, else by type and time
        c = [z for z in out if z.get("id") == x.get("target") or z.get("id") == was.get(x.get("target"), {}).get("slot")]
        if c: return c[0]
        f = x.get("from") if isinstance(x.get("from"), dict) else {}; m = re.match(r"([a-z]+)-\d", str(x.get("target") or "")); ty = f.get("type") or (m and m[1]) or was.get(x.get("target"), {}).get("type")
        t = num(f.get("t0"), num(x.get("t")))
        if ty not in VISUAL or t is None: return None
        c = [z for z in out if abs(num(z.get("t0"), -9) - t) < 0.5]; return min(c, key=lambda z: abs(num(z.get("t0"), -9) - t)) if c else None
    def rendered(x):                                                  # the build wrote its events after this edit: they are the render's own word, so what they show stands, even where it disagrees with the edit. Older events can't know about it, so the edit is applied here
        try: ef = inp(arg("--events", "review/events.json")); return os.path.exists(ef) and os.path.getmtime(ef) > datetime.datetime.fromisoformat(str(x.get("sentAt") or x.get("at")).replace("Z", "+00:00")).timestamp()
        except (OSError, ValueError): return False
    for x in sorted([i for i in items if isinstance(i, dict) and i.get("status") in ("sent", "done") and str(i.get("version") or V0) == V0], key=lambda i: str(i.get("at") or "")):
        k, to = x.get("kind"), x.get("to")
        if k in ("slot-remove", "remove"):
            z = slot_of(x)
            if z:
                out.remove(z)
                if not rendered(x): built[:] = [e for e in built if not same_moment(e, z)]
            elif k == "remove" and was.get(x.get("target"), {}).get("type") in VISUAL and not rendered(x): built[:] = [e for e in built if not (e.get("type") == was[x["target"]]["type"] and abs(num(e.get("t0"), -9) - was[x["target"]]["t0"]) < 0.05)]
        elif k == "move" and isinstance(to, dict) and slot_of(x):
            z = slot_of(x); hits = [e for e in built if same_moment(e, z)]
            if not rendered(x):
                for e in hits: e.update(t0=to.get("t0"), t1=to.get("t1"))
            if not (rendered(x) and hits): z.update(t0=to.get("t0"), t1=to.get("t1"))
        elif k == "slot-media" and isinstance(to, dict) and to.get("src") and slot_of(x): slot_of(x)["ownName"] = to.get("name") or os.path.basename(str(to["src"]))
        elif k == "slot-add" and isinstance(to, dict) and not any(abs(num(z.get("t0"), -9) - num(x.get("t"), -99)) < 0.5 for z in out) and not any(e.get("type") in VISUAL and abs(num(e.get("t0"), -9) - num(x.get("t"), -99)) < 0.5 for e in built):
            out.append({"id": x.get("id"), "t0": x.get("t"), "t1": x.get("t1") or num(x.get("t"), 0) + 1, "kind": {"broll": "b-roll"}.get(to.get("kind"), to.get("kind") or "graphic"), "label": to.get("name") or to.get("note") or "Added"})
    return out
for sl in live_slots():
    if not isinstance(sl, dict) or num(sl.get("t0")) is None: warn(f"visuals.json: slot {sl!r:.60} has no t0, skipped"); continue
    hit = sorted([e for e in built if same_moment(e, sl)], key=lambda e: bool(e.get("layout")))      # the build lists this visual too: one entry, the build's times and words (the graphic's own record before a layout block's)
    built[:] = [e for e in built if not any(e is h for h in hit)]
    if hit: sl = {**sl, "t0": num(hit[0].get("t0"), num(sl["t0"])), "t1": hit[0].get("t1", sl.get("t1"))}
    opts = sl.get("options") or []
    try: k = int(picks.get(sl.get("id"), sl.get("pick", 0)) or 0)
    except (TypeError, ValueError): k = 0
    o = opts[max(0, min(k, len(opts) - 1))] if opts else {}
    o = o if isinstance(o, dict) else {}
    typ, name = LAY.get(sl.get("layout"), ("graphic", ""))
    nt = notes.get(sl.get("id"))
    label = nt and isinstance(nt, str) and nt.strip() and "From your note: " + nt.strip() or o.get("label") or sl.get("label", "")
    own_m = (C.get("slotMedia") or {}).get(sl.get("id")) if isinstance(C.get("slotMedia"), dict) else None
    if isinstance(own_m, dict) and not own_m.get("off"): label = "Yours: " + str(own_m.get("name") or "your file")      # their own file replaced Claude's pick
    if sl.get("ownName"): label = "Yours: " + str(sl["ownName"])
    pl = (C.get("placement") or {}).get(sl.get("id")) if isinstance(C.get("placement"), dict) else None
    pl = pl or sl.get("placement")
    if pl in ("cover", "above", "below"): label = f"{label} ({ {'cover': 'covering', 'above': 'above you', 'below': 'below you'}[pl] })"
    add(typ if sl.get("kind", "graphic") == "graphic" else {"b-roll": "broll", "image": "image"}.get(sl.get("kind"), "graphic"), sl["t0"], sl.get("t1"), label, "visual " + str(sl.get("id", "")), {"slot": sl.get("id"), **{k: hit[0][k] for k in ("words", "emphasis") if hit and hit[0].get(k)}})
    if name and num(sl.get("t1")) is not None: sections.append({"t0": num(sl["t0"]), "t1": num(sl["t1"]), "label": f"{name} · {sl.get('label', '')}".strip(" ·")})
def plain(t):
    """An engine's own label, in words a creator reads: "picture: i0 (left)" -> "Picture, left", "s04-mine" -> "Graphic"."""
    t = "" if t is None else str(t); m = re.fullmatch(r"(picture|frame|outline|quote|text): \S+ \((\w+)\)", t)
    if m: return {"picture": "Picture", "frame": "Picture", "outline": "List", "quote": "Quote", "text": "Text"}[m[1]] + {"full": ", full screen"}.get(m[2], ", " + m[2])
    return "Graphic" if re.fullmatch(r"s\d+-[\w-]+", t) else t
for e in built:
    if e.get("layout") in LAY and str(e.get("text", "")).strip() in NAMES:      # a record that only says which layout runs here belongs on the Layout row, not as a graphic
        if num(e.get("t0")) is not None and num(e.get("t1")) is not None and not any(abs(s["t0"] - num(e["t0"])) < 0.5 for s in sections): sections.append({"t0": num(e["t0"]), "t1": num(e["t1"]), "label": LAY[e["layout"]][1]})
        continue
    add(e.get("type") or "insert", e.get("t0"), e.get("t1"), plain(e.get("text", e.get("label", ""))), "events.json " + str(e.get("type") or "event"), e)
sections.sort(key=lambda s: s["t0"])
if not any(e.get("type") == "caption" for e in built):
    caps = rd(f"{P}/work/caps/review_events.json", []) or []
    for c in caps if isinstance(caps, list) else []:
        if isinstance(c, dict): add("caption", c.get("t0"), c.get("t1"), c.get("text", ""), "caption", c)
sd = C.get("sound") if isinstance(C.get("sound"), dict) else {}
_cfg = rd(os.path.join(os.path.expanduser(os.environ.get("STUDIO_HOME", "~/edit-studio")), "config.json"), {}) or {}
_mdir = (_cfg.get("music_dir") if isinstance(_cfg, dict) else None) or __import__("kit_sound").library("music")   # no setting: the library's own music
_capt = next((s.get("kind") == "caption" for s in json.load(open(os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "catalog", "catalog.json"))).get("styles", []) if s.get("id") == C.get("style")), False)
tr = sd.get("track"); tr = tr if isinstance(tr, str) and tr.strip() and tr != "auto" else None      # a picked file; "auto", null or anything else = the style's pick
if sd.get("music", bool(_mdir) and os.path.isdir(os.path.expanduser(str(_mdir)))) and not _capt and not any(e.get("type") == "music" for e in built) and (tr or pv.get("music")):
    add("music", 0, DUR or 1, "Music: " + (os.path.basename(tr).rsplit(".", 1)[0] if tr else str(pv.get("music"))))      # only music the build really used: named by the creator's pick or preview.json
# transcript lines on the cut clock
words = rd(inp(own) if own else f"{P}/work/cut_words.json", []) or []; lines, cur = [], []
words = [{"s": w[0], "e": w[1], "w": w[2]} if isinstance(w, list) and len(w) > 2 else w for w in words] if isinstance(words, list) else []
words = [w for w in words if isinstance(w, dict) and num(w.get("s")) is not None and w.get("w") is not None] if isinstance(words, list) else []
for w in words:
    cur.append(w)
    if re.search(r"[.?!]$", str(w["w"])) or len(cur) >= 14: lines.append({"t": round(num(cur[0]["s"]), 2), "text": " ".join(str(x["w"]) for x in cur)}); cur = []
if cur: lines.append({"t": round(num(cur[0]["s"]), 2), "text": " ".join(str(x["w"]) for x in cur)})
if sd.get("sfx") == "off": ev = [e for e in ev if e["type"] != "sfx"]    # sound effects off: a build's plan may still list them, but none play, so the timeline shows none
ev.sort(key=lambda e: (e["t0"], e["type"])); ids()
ev = [dict(id=e.pop("id"), **e) for e in ev]                  # id first, as before
out = {"duration": round(DUR, 3), "width": W, "height": H, "fps": round(FPS, 3), "events": ev, "sections": sections, "transcript": lines}
if own: out.update({"original": arg("--original")} if arg("--original") else {})
elif os.path.exists(f"{R}/original_720.mp4"): out["original"] = "review/original_720.mp4"
os.makedirs(os.path.dirname(OUT), exist_ok=True)
json.dump(out, open(OUT + ".tmp", "w"), indent=1); os.replace(OUT + ".tmp", OUT)
counts = {}
for e in ev: counts[e["type"]] = counts.get(e["type"], 0) + 1
print(f"{OUT}:", ", ".join(f"{v} {k}" for k, v in sorted(counts.items())), f"· {len(sections)} blocks · {len(lines)} transcript lines · {round(FPS, 3)} fps")
