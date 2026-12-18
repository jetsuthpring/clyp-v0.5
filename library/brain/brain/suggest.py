"""Studio integration. Retrieval and the creative decision stay apart:

  suggest(project)        reads the project (visuals.json, choices.json, work/cut_words.json; all read only) and writes
                          ONLY work/asset-suggestions.json: per slot, the real candidates search found, with why, and a
                          flag where a slot can't reach three options with real assets. visuals.json is not touched.
  apply(project, picks)   takes the asset ids CLAUDE chose and appends them as options AFTER the existing ones.
                          Each id is re-checked first (real, available to this client, licence-cleared, a type and role
                          this slot allows in this style, not already an option here or in a neighbouring slot); a
                          refused id is reported, never written. Existing options, their order and `pick` stay exactly
                          as they were (checked before writing); choices.json is never written. Nothing is invented to
                          reach the three-option minimum: a slot that stays under three is flagged.

Music: when the project's real sound state lets Claude pick the song ("track auto"), suggest lists real songs from the
project's music folder; Claude's pick is recorded with the exact add_music.py --song command (the build runs it on the
creator's press, never here). Sound effects stay with the engine's add_sfx.py and sfx_map.json.
"""
import copy, json, os, time

from . import meaning, context, fit, modes, options, paths, search, templates
from .store import Store

SLOT_TYPES = {"b-roll": ["broll", "image"], "image": ["image"], "graphic": ["graphic", "text"]}
MIN_OPTIONS = 3   # the engine's protocol: every slot needs at least three options
TARGET_OPTIONS = 4   # the owner 2026-11-08: "givng 4 proper option variation is enough, no need alot. keep 4 option max"
MAX_OPTIONS = 4      # apply never takes a slot past this (the style's own options count); never padded either
REPEAT_DEMOTE = 0.6  # a piece we already put in another slot of this video ranks lower (variety across the whole video)

# ---- motion families per template (the owner 2026-12-05: "use a variety of motion animation from our library that related to
# their style, and not only limit to a couple"). library/brain/style-families.json lists the New edit → Motion families
# that fit each template's look; each kit piece carries its families in index.json. Every graphic slot draws candidates
# from all of them, each family's best match gets a seat, and one video's picks spread across them. Meaning still decides:
# these are candidates and flags, never a rotation (Clyp CLAUDE.md: never "for variety").
STYLE_FAMILIES = f"{paths.BRAIN}/style-families.json"


def style_families(style):
    """(families that fit this template's look, the spread rules)."""
    d = _rd(STYLE_FAMILIES, {}) or {}
    return list((d.get("templates") or {}).get(style) or []), dict(d.get("rules") or {})


def motion_families(asset_id, store):
    """The New edit → Motion families a kit piece belongs to ([] for anything else or a piece in none)."""
    if not str(asset_id).startswith("kit:"):
        return []
    a = store.get(asset_id) or {}
    meta = a.get("meta") if isinstance(a.get("meta"), dict) else json.loads(a.get("meta") or "{}")
    return list(meta.get("families") or [])


def family_members(fam, store):
    """Every kit piece id in one motion family (from index.json, the store's source)."""
    if fam not in _MEMBERS:
        idx = _rd(paths.INDEX, {}) or {}
        for x in idx.get("items") or []:
            if x.get("id", "").startswith("kit:"):
                for f in x.get("families") or []:
                    _MEMBERS.setdefault(f, set()).add(x["id"])
        _MEMBERS.setdefault(fam, set())
    return _MEMBERS[fam]


_MEMBERS = {}


def look_family(asset_id, store, fams):
    """The first of this template's families the piece is in (None if it is in none of them)."""
    return next((f for f in motion_families(asset_id, store) if f in fams), None)


def slot_family(sl, store, fams):
    """The motion families of a slot's library options, the picked one first (B-roll, pictures, text looks carry none)."""
    opts = [o for o in sl.get("options") or [] if isinstance(o, dict)]
    pk = sl.get("pick", 0) if isinstance(sl.get("pick", 0), int) else 0
    if 0 <= pk < len(opts):
        opts = [opts[pk]] + opts[:pk] + opts[pk + 1:]
    out = []
    for o in opts:
        f = look_family(o.get("asset") or o.get("libraryId") or "", store, fams)
        if f:
            out.append(f)
    return out


def spread_flags(slots, store, fams, rules):
    """Video-wide spread checks over the slots' search-added options: families used, the same family too many slots in a
    row, and two transitions back to back. Flags only: Claude fixes them by picking the piece that fits the line better."""
    if not fams:
        return [], {}
    seq = [(sl.get("id"), slot_family(sl, store, fams)) for sl in slots if isinstance(sl, dict) and sl.get("kind") == "graphic"]
    used = sorted({f for _, fs in seq for f in fs})
    flags, mx, row = [], int(rules.get("max_same_family_in_a_row", 2)), 1
    firsts = [(sid, fs[0] if fs else None) for sid, fs in seq]
    for n in range(1, len(firsts)):
        same = firsts[n][1] and firsts[n][1] == firsts[n - 1][1]
        row = row + 1 if same else 1
        if same and row > mx:
            flags.append(f"{firsts[n][0]}: {row} graphic slots in a row lead with the {firsts[n][1]} family: pick the piece from "
                         f"another of this template's families that shows the line as well ({', '.join(fams)})")
        if firsts[n][1] == "transitions" and firsts[n - 1][1] == "transitions":
            flags.append(f"{firsts[n][0]}: two transitions back to back: keep the one whose move the line asks for")
    need, gate = int(rules.get("min_families_per_video", 3)), int(rules.get("min_graphic_slots_for_spread", 6))
    if len(seq) >= gate and sum(1 for _, fs in seq if fs) >= gate and len(used) < need:
        flags.append(f"only {len(used)} motion famil{'y' if len(used) == 1 else 'ies'} ({', '.join(used) or 'none'}) across "
                     f"{len(seq)} graphic slots: this template draws from {', '.join(fams)}; use at least {need}, each for its line")
    return flags, {"families": fams, "used": used, "by_slot": {sid: fs for sid, fs in seq}}
NUMBER_WORDS = {"two", "three", "four", "five", "six", "seven", "eight", "nine", "ten", "hundred", "thousand", "million",
                "percent", "zero"}


def _rd(f, d=None):
    try:
        return json.load(open(f, encoding="utf-8"))
    except (OSError, ValueError):
        return d


def _wr(f, o):
    """Atomic write with a temp name of our own (the same way the engine's studio_state.py writes)."""
    t = f"{f}.{os.getpid()}.tmp"
    with open(t, "w", encoding="utf-8") as h:
        json.dump(o, h, indent=1, ensure_ascii=False)
    os.replace(t, f)


def _project(project):
    if not os.path.isfile(f"{project}/project.json"):
        raise FileNotFoundError(f"not a Studio project folder: {project}")
    C = _rd(f"{project}/choices.json", {}) or {}
    return _rd(f"{project}/visuals.json", None), C, _rd(f"{project}/work/cut_words.json", []) or []


def frame(project, tpl):
    """The frame graphics are built for = the frame the Studio renders: the TEMPLATE's (templates.json `aspect`; a saved
    style carries its base template's). A 9:16 reel template renders 9:16 even from 16:9 footage (cut_video.py crops it),
    so 16:9 graphics there would break the render. the owner's "horizontal footage, horizontal edit" is met by picking a 16:9
    long-form template, or by the vertical fitted copy (tools/fit_horizontal.py): either way template and footage agree.
    The footage's shape (media.json) is only the fallback for a template with no frame."""
    t = (tpl or {}).get("aspect")
    # 2026-11-08 (the owner approved the pack change): horizontal footage on a short-form template marked "wideFootage" now
    # edits on a 16:9 canvas. the engine's scripts/edit_frame.py is the one rule the Studio uses; ask it first.
    try:
        import importlib.util
        spec = importlib.util.spec_from_file_location("edit_frame", os.path.join(os.path.dirname(paths.CATALOG), "..", "scripts", "edit_frame.py"))
        ef = importlib.util.module_from_spec(spec); spec.loader.exec_module(ef)
        if ef.frame(project) == "16:9":
            return "16:9"
    except Exception:
        pass
    if t in ("9:16", "16:9"):
        return t
    a = (_rd(f"{project}/media.json", {}) or {}).get("aspect")
    return a if a in ("9:16", "16:9") else "9:16"


def slot_types(tpl, kind):
    return [t for t in SLOT_TYPES.get(kind, []) if t in tpl["allowed"]]


def option_ids(slot, store, variants=False):
    """Asset ids already offered in a slot (our `asset` field, aura-library's `libraryId`, or a src that maps back).
    variants=True: id@layout for a kit piece offered in a chosen layout, so another layout of it still counts as new."""
    out = set()
    for o in slot.get("options") or []:
        if not isinstance(o, dict):
            continue
        i = o.get("asset") or o.get("libraryId")
        if not i:
            a = store.by_path(o.get("src"))
            i = a and a["id"]
        if i:
            out.add(options.variant_key(i, o.get("variant")) if variants else i)
    return out


def ours_elsewhere(slots, n, store):
    """Pieces AURAi asset search already put in OTHER slots of this video (the style's own options don't count)."""
    out = set()
    for j, sl in enumerate(slots):
        if j != n and isinstance(sl, dict):
            out |= {o.get("asset") for o in sl.get("options") or [] if isinstance(o, dict) and o.get("source") == options.SOURCE and o.get("asset")}
    return out


def placements_now(slot):
    return [o.get("placement") for o in slot.get("options") or [] if isinstance(o, dict) and o.get("placement")]


def cues(line):
    """What the line itself asks for: a number said (a counter, a stat), one short line (a keyword or big word)."""
    import re
    w = re.findall(r"[\w']+", (line or "").lower())
    out = []
    if any(x.isdigit() or x in NUMBER_WORDS for x in w) or re.search(r"\d", line or ""):
        out.append("a number is said: a counter, a stat or a big number fits")
    if 0 < len(w) <= 8:
        out.append("a short line: a keyword box, a big word or a title fits")
    return out


def _neighbour_ids(slots, n, store):
    return set().union(*[option_ids(slots[j], store) for j in (n - 1, n + 1) if 0 <= j < len(slots)]) if slots else set()


TOPUP = (("hf", "hf:"), ("gfx", "gfx:"))   # motion families given a seat when their best match fell below the pool


def family(asset_id, store):
    """What kind of visual an asset is, for variety: text card, moving graphic (kit), motion block (HyperFrames),
    graphics-kit snippet, text look, B-roll, picture."""
    pre = asset_id.split(":", 1)[0]
    if pre == "kit":
        a = store.get(asset_id) or {}
        meta = a.get("meta") if isinstance(a.get("meta"), dict) else json.loads(a.get("meta") or "{}")
        return "kit-text" if meta.get("kind") == "text" else "kit-graphic"
    return pre


def diversify(results, k, store, fams=None):
    """The best k, spread across families (the owner 2026-11-08: a large variety, not only text effects): round robin over the
    families, each family's best first and families ordered by their best score, so the strongest match still leads and
    no single family (text cards, say) fills the list. Nothing below the search's own floor is ever added."""
    fam = {}
    for x in results:   # a piece in one of the template's motion families competes as that family (2026-12-05)
        lf = look_family(x["id"], store, fams or [])
        fam.setdefault(f"kit:{lf}" if lf else family(x["id"], store), []).append(x)
    order = sorted(fam, key=lambda f: -fam[f][0]["score"])
    out = []
    while len(out) < k and any(fam.values()):
        for f in order:
            if fam[f] and len(out) < k:
                out.append(fam[f].pop(0) | {"family": f})
    return out


def suggest(project, client="default", style=None, k=10, mood=None, write=True, need_meaning=True):
    """need_meaning: every slot must have a passing meaning brief (meaning.json) first; without one this writes the
    skeleton and returns NEEDS_MEANING instead of keyword-matched candidates (the owner 2026-11-09)."""
    vis, C, words = _project(project)
    style = style or C.get("style")
    tpls = templates.load()
    if style not in tpls:
        raise KeyError(f"project has no known style (choices.json style = {style!r})")
    tpl, s = tpls[style], Store(client)
    slots = [x for x in (vis or {}).get("slots", []) if isinstance(x, dict)]
    fams, frules = style_families(style)
    out = {"project": project, "style": style, "client": s.client, "created": time.strftime("%Y-%m-%dT%H:%M:%S"),
           "note": "Candidates only: Claude judges them, then brain.cli apply appends the chosen ones after the style's options.",
           "frame": frame(project, tpl), "slots": [], "music": {}, "flags": []}
    if vis is None:
        out["flags"].append("visuals.json isn't planned yet: run this after the style skill writes it")
    elif not slots:
        out["flags"].append("this style has no swappable visuals (visuals.json has no slots): nothing to add" +
                            (f" ({vis.get('note')})" if vis.get("note") else ""))
    brief = meaning.load(project)
    if slots and need_meaning:
        probs = meaning.check(brief, need=[x.get("id") for x in slots if slot_types(tpl, x.get("kind"))])
        if probs:
            if brief is None and write:   # a skeleton to fill; never written on a dry run
                meaning.skeleton(project)
            out["status"] = "NEEDS_MEANING"
            out["flags"] = [meaning.HOW] + probs[:40]
            if write:
                os.makedirs(f"{project}/work", exist_ok=True)
                _wr(f"{project}/work/asset-suggestions.json", out)
            return out
    out["status"] = "OK"
    if slots and write:                # the style's own options first: pictures inside its graphics must be real, each its own
        try:
            from . import tiles
            tp = tiles.audit(project)
            if tp:
                out["flags"] += ["PICTURES INSIDE THE GRAPHICS (fix the style's own options before the creator sees them; "
                                 "brain tiles <project> re-checks): "] + tp[:30]
        except Exception as e:  # never break suggest on an odd page
            out["flags"].append(f"tiles audit skipped: {e}")
    for n, sl in enumerate(slots):
        types = slot_types(tpl, sl.get("kind"))
        mb = meaning.for_slot(brief, sl.get("id"))
        have = len(sl.get("options") or [])
        rec = {"id": sl.get("id"), "t0": sl.get("t0"), "t1": sl.get("t1"), "kind": sl.get("kind"), "label": sl.get("label"),
               "line": sl.get("line"), "options_now": have, "pick": sl.get("pick", 0),
               "creator_pick": (C.get("visuals") or {}).get(sl.get("id")), "types": types, "candidates": []}
        if not types:
            rec["status"], rec["reason"] = "NO_MATCH", f"{style} doesn't allow assets for a {sl.get('kind')} slot: " + \
                "; ".join(f"{t}: {tpl['blocked'].get(t, '')}" for t in SLOT_TYPES.get(sl.get("kind"), []))
        else:
            ctx = context.from_words(words, float(sl["t0"]), float(sl["t1"]), line=sl.get("line") or None, purpose=sl.get("label"))
            avoid = option_ids(sl, s) | _neighbour_ids(slots, n, s)
            cshape = "horizontal" if frame(project, tpl) == "16:9" else "vertical"   # B-roll keeps the edit's shape (the owner 2026-11-21)
            r = search.search(ctx["line"], style, client=s.client, types=types, slot_len=float(sl["t1"]) - float(sl["t0"]),
                              k=k * 3, choices=C, avoid=avoid, context=ctx, store=s, roles=[options.OPTION_ROLE], meaning=mb, clip_shape=cshape)
            # top-up: a family whose best match ranked below the pool (abstract lines favour the 171 kit pieces) still gets
            # its best candidate considered, above the same meaning floor; its score is put on the main run's scale
            have_fam = {family(x["id"], s) for x in r["results"]}
            top_sim = max([x.get("similarity") or 0 for x in r["results"]] or [0]) or 1
            for fam, pre in TOPUP:
                if fam in have_fam or not set(types) & {"graphic"}:
                    continue
                t2 = search.search(ctx["line"], style, client=s.client, types=types, slot_len=float(sl["t1"]) - float(sl["t0"]), k=2,
                                   choices=C, avoid=avoid, context=ctx, store=s, roles=[options.OPTION_ROLE], prefixes=(pre,), meaning=mb, clip_shape=cshape)
                for x in t2["results"] if t2["status"] == "OK" else []:
                    r["results"].append(x | {"score": round((x.get("similarity") or 0) / top_sim, 3), "why": (x.get("why") or "") + ", family top-up"})
            # every motion family that fits this template's look gets its best match considered (same meaning floor)
            if "graphic" in types and fams:
                have_lf = {look_family(x["id"], s, fams) for x in r["results"]}
                miss = [lf for lf in fams if lf not in have_lf]
                mem = set().union(*[family_members(lf, s) for lf in miss]) if miss else set()
                if mem:   # ONE search over the missing families' pieces, then each family's best (one search per family took minutes)
                    t3 = search.search(ctx["line"], style, client=s.client, types=types, slot_len=float(sl["t1"]) - float(sl["t0"]), k=len(mem),
                                       choices=C, avoid=avoid, context=ctx, store=s, roles=[options.OPTION_ROLE], only=mem, meaning=mb, clip_shape=cshape)
                    seen = {y["id"] for y in r["results"]}
                    for x in t3["results"] if t3["status"] == "OK" else []:
                        lf = look_family(x["id"], s, miss)
                        if lf and lf in miss and x["id"] not in seen:
                            miss.remove(lf); seen.add(x["id"])
                            r["results"].append(x | {"score": round((x.get("similarity") or 0) / top_sim, 3), "why": (x.get("why") or "") + f", {lf} family top-up"})
                boost = float(frules.get("family_boost", 1.08))
                prev = [f for f in (slot_family(slots[j], s, fams)[:1] for j in (n - 1, n - 2) if j >= 0) for f in f]
                for x in r["results"]:
                    lf = look_family(x["id"], s, fams)
                    if lf:
                        x["score"] = round(x["score"] * boost, 3); x["why"] = (x.get("why") or "") + f", fits {style}'s look ({lf})"
                        if len(prev) == 2 and prev[0] == prev[1] == lf:
                            x["score"] = round(x["score"] * 0.92, 3); x["why"] += f", the two slots before already lead with {lf}"
            asp = frame(project, tpl)
            # a kit effect with no working layout for this video's frame can't be built here: drop it before choosing
            elsewhere = ours_elsewhere(slots, n, s)
            for x in r["results"]:
                if x["id"] in elsewhere:
                    x["score"] = round(x["score"] * REPEAT_DEMOTE, 3); x["why"] = (x.get("why") or "") + ", already used elsewhere in this video"
            r["results"].sort(key=lambda x: -x["score"])
            t0, t1 = float(sl["t0"]), float(sl["t1"])
            zone = fit.face_zone(project, t0, t1)
            on = modes.look_modes(project, tpl)      # the formats this edit uses (The look's layouts): stage / split / overlay
            # apply's own face test, run here for this video's face (options.face_safe): a layout offered here passes apply
            fs = {}
            safe = lambda i: fs.setdefault(i, options.face_safe(s.get(i), project, t0, t1, asp, on=on))
            dropped = []
            def passes(x):
                if x["id"].startswith(("kit:", "vibe:")) and not safe(x["id"]):
                    dropped.append({"id": x["id"], "why": f"no layout of it clears the face on this {asp} video with the formats on ({', '.join(on)})"})
                    return False
                if x["id"].startswith("hf:") and not [l for l in options.layouts(s.get(x["id"]), aspect=asp) if (modes.mode(l) or "stage") in on]:
                    dropped.append({"id": x["id"], "why": f"its only layouts here are formats The look has off (on: {', '.join(on)})"})
                    return False
                if x["id"].startswith("look:") and not fit.look_place(zone, asp == "16:9")[1]:
                    dropped.append({"id": x["id"], "why": "a text look sits across the middle of the frame: it covers the face here"})
                    return False
                return True
            r["results"] = diversify([x for x in r["results"] if passes(x)], k, s, fams)
            if dropped:
                rec["dropped_for_face"] = dropped[:12]
            rec["status"], rec["reason"], rec["hidden"] = r["status"], r["reason"], r["hidden"]
            rec["context"] = r.get("context", {}).get("parts", {})
            for x in r["results"]:
                c = {k2: x.get(k2) for k2 in ("id", "type", "name", "family", "licence_class", "score", "similarity", "why", "text", "thumb", "duration")}
                lf = look_family(x["id"], s, fams)
                if lf:
                    c["motion_family"] = lf
                if x["type"] == "broll":
                    c["in"] = options.broll_in(s.get(x["id"]), float(sl["t1"]) - float(sl["t0"]))
                if x["id"].startswith(("kit:", "vibe:")):
                    every = options.layouts(s.get(x["id"]), aspect=asp)
                    c["layouts"] = list(safe(x["id"]))          # only layouts that pass apply's face checks here
                    c["placements"] = dict(safe(x["id"]))
                    c["modes"] = {l: modes.mode(l) for l in c["layouts"]}
                    if len(every) > len(c["layouts"]):
                        c["over_face"] = [l for l in every if l not in c["layouts"]]
                    if x["id"].startswith("vibe:"):          # pick the piece the line needs: "piece" in the pick (default = by_layout)
                        vm = options._meta(s.get(x["id"]))
                        c["by_layout"] = {l: p for l, p in (vm.get("by_layout") or {}).items() if l in c["layouts"]}
                        c["pieces"] = {p: [l for l in ls if l in c["layouts"]] for p, ls in (vm.get("piece_layouts") or {}).items() if any(l in c["layouts"] for l in ls)}
                elif x["id"].startswith("hf:"):
                    c["layouts"] = [l for l in options.layouts(s.get(x["id"]), aspect=asp) if (modes.mode(l) or "stage") in on]
                    c["modes"] = {l: modes.mode(l) for l in c["layouts"]}
                if x["id"] in elsewhere:
                    c["used_elsewhere"] = True
                rec["candidates"].append(c)
            cv = _covers(project, sl, mb, s, asp, on, types, avoid, elsewhere, safe)
            if cv:
                rec["covers"] = cv
            if sl.get("kind") == "graphic":
                m = search.search(ctx["line"], style, client=s.client, types=["motion"], k=3, choices=C, context=ctx, store=s,
                                  roles=["motion-of-an-option"], meaning=_motion_brief(mb))
                rec["motion_treatments"] = [{"id": x["id"], "name": x["name"], "text": x["text"][:160]} for x in m["results"]]
        rec["aim"] = max(0, TARGET_OPTIONS - have)
        rec["max_options"] = MAX_OPTIONS
        rec["placements_now"] = placements_now(sl)
        rec["modes_on"] = modes.look_modes(project, tpl)
        rec["modes_now"] = [modes.of_option(o) for o in sl.get("options") or [] if isinstance(o, dict) and o.get("source") == options.SOURCE]
        rec["cues"] = cues(sl.get("line") or "")
        if fams:
            rec["motion_families"] = fams
        if mb:   # judge every candidate against what the line MEANS, never against its words
            rec["meaning"] = {k2: mb.get(k2) for k2 in ("means", "role", "feeling", "show", "not", "named")}
            rec["cues"] = [f"it means: {mb.get('means')}", f"role: {mb.get('role')}; feeling: {mb.get('feeling')}",
                           "drop a candidate that only shows the words" + (f" (e.g. {'; '.join(mb['not'])})" if mb.get("not") else "")] + rec["cues"]
        need = max(0, MIN_OPTIONS - have)
        if need and len(rec["candidates"]) < need:
            out["flags"].append(f"{rec['id']}: {have} option(s), the protocol wants {MIN_OPTIONS}; only {len(rec['candidates'])} "
                                f"real candidate(s) fit. Don't pad it: say so in the notes or ask the creator.")
        out["slots"].append(rec)
    sf, spread = spread_flags(slots, s, fams, frules)
    if spread:
        out["spread"] = spread
        out["flags"] += sf
    out["music"] = music(project, client=s.client, style=style, mood=mood, choices=C, words=words, store=s, brief=brief)
    if write:
        os.makedirs(f"{project}/work", exist_ok=True)
        _wr(f"{project}/work/asset-suggestions.json", out)
    return out


def _covers(project, sl, mb, s, asp, on, types, avoid, elsewhere, safe):
    """A slot whose brief has `find` / `inside` (real videos, tools/real_covers.py) gets pieces that can SHOW those covers
    (options.COVER_PIECES: fill.items[].src) in a layout that passes on this video, with the fill and credit ready
    (gap found 2026-11-09: t2's covers were fetched, but every covers-capable piece failed placement in 16:9)."""
    if not mb or not (mb.get("find") or any(isinstance(x, dict) and x.get("find") for x in mb.get("inside") or [])):
        return None
    files = options.covers_for(project, sl.get("id"))
    out = {"files": files, "pieces": []}
    if not files:
        out["note"] = (f"no covers fetched yet: tools/real_covers.py --meaning {project}/meaning.json --slot {sl.get('id')}, "
                       "then suggest again")
        return out
    if "graphic" not in types:
        out["note"] = f"a {sl.get('kind')} slot takes no graphic here: the covers can only be shown as pictures"
        return out
    pick = files[:3]
    ex = bool(meaning.AS_EXAMPLES.search(mb.get("find_why") or ""))   # shown as plain examples: each card says so on screen
    for p in options.COVER_PIECES:
        i = f"kit:{p}"
        ok, _ = s.available(i)
        if not ok or i in avoid:
            continue
        lay = safe(i)
        if not lay:
            continue
        # the words stay few (at most 10 over the camera): the cards carry the views, the titles go in the credit
        item = (lambda c: {"src": c["file"], "title": "Example" if ex else "", "views": (c["views"] or "").replace(" views", "")}) \
            if p == "reel-cards" else (lambda c: {"src": c["file"], **({"caption": "Example"} if ex and p == "pictures" else {})})
        out["pieces"].append({"id": i, "layouts": list(lay), "placements": dict(lay), "modes": {l: modes.mode(l) for l in lay},
                              "used_elsewhere": i in elsewhere,
                              "pick": {"id": i, "layout": next(iter(lay)), "fill": {"items": [item(c) for c in pick]},
                                       "label": ("Examples: " if ex else "Real videos: ")
                                                + (mb.get("says") or sl.get("line") or "")[:40]}})
    if not out["pieces"]:
        out["note"] = (f"none of {', '.join(options.COVER_PIECES)} has a layout that clears the face on this {asp} video "
                       f"with the formats on ({', '.join(on)}): show the covers as pictures, or switch on another format in The look")
    out["credit"] = "apply writes each cover's title · views · url (covers.json) as the option's credit"
    return out


def _motion_brief(mb):
    """A motion treatment answers the moment's energy and role, not its subject."""
    if not mb:
        return None
    return {"means": f"{mb.get('feeling', '')} {mb.get('role', '')} moment: {mb.get('means', '')}",
            "show": [f"{mb.get('feeling', '')} motion for a {mb.get('role', '')}"], "topic": mb.get("topic", "")}


def music(project, client="default", style=None, mood=None, choices=None, words=None, store=None, k=5, brief=None):
    """Song candidates, only when the project's real sound state lets Claude pick the song."""
    s = store or Store(client)
    C = choices if choices is not None else (_rd(f"{project}/choices.json", {}) or {})
    style = style or C.get("style")
    tpl = templates.load()[style]
    snd = templates.sound_state(tpl, C)
    out = {"sound": {k2: snd[k2] for k2 in ("music", "sfx", "track", "music_dir", "search_music", "why")}, "candidates": []}
    if not snd["search_music"]:
        out["status"], out["reason"] = "NO_SEARCH", snd["why"] + ": no song to pick here"
        return out
    sents = context.sentences(words if words is not None else (_rd(f"{project}/work/cut_words.json", []) or []))
    feel = "; ".join(dict.fromkeys(x.get("feeling", "") for x in ((brief or {}).get("slots") or {}).values() if x.get("feeling")))
    if not mood and brief and (brief.get("topic") or feel):   # the song carries the video's feeling, not its first words
        line = f"music for a video about {brief.get('topic', '')}. Feeling: {feel}"
    else:
        line = mood or (" ".join(x["text"] for x in sents[:3]) or "background music under a talking video")
    ctx = context.build(line, transcript=[x["text"] for x in sents])
    r = search.search(line, style, client=s.client, types=["music"], k=k, choices=C, context=ctx, store=s)
    out["status"], out["reason"] = r["status"], r["reason"]
    out["candidates"] = [{k2: x[k2] for k2 in ("id", "name", "path", "duration", "licence_class", "score", "why", "text")} for x in r["results"]]
    out["how"] = (f"python3 {paths.ROOT}/.claude/skills/edit-studio/scripts/add_music.py <project> --video <render> --song \"<path>\""
                  " (or the style's own music step with that song); the build runs it on the creator's press")
    return out


def apply(project, picks, client="default", style=None):
    """picks = {"slots": {"s1": [{"id": "broll:..", "in": 2.5, "label": "..", "fill": {..}, "text": ".."}]}, "music": "music:.."}"""
    vis, C, words = _project(project)
    style = style or C.get("style")
    tpl, s = templates.load()[style], Store(client)
    if not vis or not isinstance(vis.get("slots"), list):
        raise ValueError("visuals.json has no slots to add to")
    before = copy.deepcopy(vis)
    asp = frame(project, tpl)
    on = modes.look_modes(project, tpl)
    slots = vis["slots"]; by_id = {x.get("id"): n for n, x in enumerate(slots) if isinstance(x, dict)}
    rep = {"added": [], "refused": [], "skipped": [], "flags": []}
    for sid, plist in (picks.get("slots") or {}).items():
        if sid not in by_id:
            rep["refused"] += [{"slot": sid, "id": p.get("id"), "why": "no such slot in visuals.json"} for p in plist]; continue
        n = by_id[sid]; sl = slots[n]; types = slot_types(tpl, sl.get("kind"))
        here, near = option_ids(sl, s, variants=True), _neighbour_ids(slots, n, s)
        elsewhere = ours_elsewhere(slots, n, s)
        for p in plist:
            p = {k2: v for k2, v in p.items() if k2 != "check"}    # the face and text checks can't be switched off from a pick
            i = p.get("id")
            ok, why = s.available(i) if i else (False, "no id")
            a = s.get(i) if ok else None
            if ok and a["type"] not in types:
                ok, why = False, f"a {a['type']} isn't allowed in this {sl.get('kind')} slot of {style}"
            if ok and a.get("role") != options.OPTION_ROLE:
                ok, why = False, f"a {a.get('role')} item can't be a Visuals option (suggest it instead)"
            if ok and i in near:
                ok, why = False, "already used in a neighbouring slot"
            if ok and i.startswith(("kit:", "hf:", "vibe:")):
                lay = p.get("layout")
                if lay and (modes.mode(lay) or "overlay") not in on and (i.startswith("hf:") or options.layout_aspect(lay) == asp):
                    ok, why = False, (f"layout '{lay}' is a {modes.mode(lay)} option and this edit's look has that format off "
                                      f"(on: {', '.join(on)})")
                elif not lay and i.startswith(("kit:", "vibe:")):
                    fits = [l for l in options.layouts(a, aspect=asp) if (modes.mode(l) or "overlay") in on]
                    lay = next(iter(options.face_safe(a, project, float(sl["t0"]), float(sl["t1"]), asp, on=on)), None) or (fits[0] if fits else None)
                    if lay:
                        p["layout"] = lay
            if ok and i in elsewhere and not p.get("repeat"):
                ok, why = False, "already used in another slot of this video: pick a different piece (variety), or say \"repeat\": true"
            if not ok:
                rep["refused"].append({"slot": sid, "id": i, "why": why}); continue
            vk = options.variant_key(i, p.get("layout") if i.startswith(("kit:", "hf:", "vibe:")) else None)
            if vk in here:
                rep["skipped"].append({"slot": sid, "id": i, "why": "already an option in this slot" + (f" in layout {p['layout']}" if p.get("layout") else "")}); continue
            if len(sl.get("options") or []) >= MAX_OPTIONS:
                rep["refused"].append({"slot": sid, "id": i, "why": f"this slot already has {len(sl.get('options') or [])} options "
                                       f"(at most {MAX_OPTIONS}: four proper ones are enough)"}); continue
            try:
                o = options.build(a, sl, project, p, aspect=asp)
            except ValueError as e:
                rep["refused"].append({"slot": sid, "id": i, "why": str(e)}); continue
            sl.setdefault("options", []).append(o); here.add(vk)
            pl = placements_now(sl)
            if o.get("placement") and pl.count(o["placement"]) > 1:
                rep["flags"].append(f"{sid}: two options sit {o['placement']}: vary where they go (above head, under chin, behind, split, full stage)")
            rep["added"].append({"slot": sid, "id": i, "option": len(sl["options"]) - 1, "label": o["label"]} | ({"layout": o["variant"]} if o.get("variant") else {}))
    # the guarantee: everything that was there is exactly as it was
    for old, new in zip(before["slots"], vis["slots"]):
        if not isinstance(old, dict):
            continue
        k0 = len(old.get("options") or [])
        if (new.get("options") or [])[:k0] != (old.get("options") or []) or {k2: v for k2, v in new.items() if k2 != "options"} != \
                {k2: v for k2, v in old.items() if k2 != "options"}:
            raise RuntimeError(f"refusing to write: slot {old.get('id')} would change beyond appended options")
    if {k2: v for k2, v in vis.items() if k2 != "slots"} != {k2: v for k2, v in before.items() if k2 != "slots"} or len(vis["slots"]) != len(before["slots"]):
        raise RuntimeError("refusing to write: visuals.json would change beyond appended options")
    for sl in slots:
        if isinstance(sl, dict) and len(sl.get("options") or []) < MIN_OPTIONS:
            rep["flags"].append(f"{sl.get('id')}: {len(sl.get('options') or [])} option(s), under the protocol's {MIN_OPTIONS}; "
                                f"not padded: say so in the notes or ask the creator")
    fams, frules = style_families(style)
    rep["flags"] += spread_flags(slots, s, fams, frules)[0]
    if rep["added"]:
        bak = f"{project}/work/visuals.before-asset-search.json"
        if not os.path.exists(bak):
            os.makedirs(f"{project}/work", exist_ok=True); _wr(bak, before)
        _wr(f"{project}/visuals.json", vis)
    if picks.get("music"):
        rep["music"] = _music_pick(project, picks["music"], s, tpl, C)
    sg = _rd(f"{project}/work/asset-suggestions.json", {}) or {}
    sg.setdefault("applied", []).append({"at": time.strftime("%Y-%m-%dT%H:%M:%S"), "client": s.client, **rep})
    os.makedirs(f"{project}/work", exist_ok=True); _wr(f"{project}/work/asset-suggestions.json", sg)
    return rep


def _music_pick(project, i, s, tpl, C):
    snd = templates.sound_state(tpl, C)
    if not snd["search_music"]:
        return {"id": i, "refused": snd["why"] + ": Claude doesn't pick the song here"}
    ok, why = s.available(i)
    a = s.get(i) if ok else None
    if ok and a["type"] != "music":
        ok, why = False, f"{i} is not a song"
    if ok and not os.path.realpath(a["path"]).startswith(os.path.realpath(os.path.expanduser(snd["music_dir"])) + os.sep):
        ok, why = False, "the song isn't in this project's music folder"
    if not ok:
        return {"id": i, "refused": why}
    return {"id": i, "song": a["path"], "name": a["name"],
            "command": f"python3 {paths.ROOT}/.claude/skills/edit-studio/scripts/add_music.py {project} --video <render> --song \"{a['path']}\""}
