"""Hybrid asset retrieval. It only RETRIEVES real, allowed assets; Claude makes the creative choice from them.

Order (every step before ranking is a hard rule, never a score):
  1. template   the style's allowed types (templates.json, a copy of the engine's server.js:673 rule)
  2. sound      music / sfx only when the project's real sound state allows a search (templates.sound_state, same
                rule as the brief); songs only from the music folder that state names, sounds only from its sfx folder
  3. client     licence (commercial_only + licence_grants), exclusions, missing files (Store.assets(usable=True))
  4. slot       B-roll at least as long as the slot; ids in `avoid` (already used in neighbouring slots) dropped;
                optional orientation; optional `roles` (e.g. only items that can become a Visuals option)
  5. rank       English keywords (FTS5 bm25), Myanmar trigrams (FTS5 trigram, Burmese script only), meaning
                (multilingual embedding cosine, MiniLM by default) -> reciprocal rank fusion -> small priors (quality, client feedback, freshness)
  6. diversity  MMR on the embeddings; at most 2 clips from one B-roll folder in the top k; near-duplicates dropped
  7. NO_MATCH   when nothing passes the rules (the reason says which rule) or the best meaning score is below the
                floor (clear misses only; Claude judges relevance of everything above it)

With `context` (context.py: previous / next sentence, slot label, video topic) the meaning search reads that weighted
blend; the keyword searches always read the current line only.
"""
import os, re, time

import numpy as np

from . import context as ctxmod, embed, paths, templates
from .store import Store

RRF_K = 60
# Fusion weights. Phase 8 golden set (MiniLM): the spoken line's own keywords at 0.25 beat 1.0 / 0.5 / 0 on every English
# metric (hit@5 0.60 -> 0.75, nDCG 0.28 -> 0.32) and change nothing for Burmese; the slot label's keywords stay at 1.0
# (Phase 5: the label is the strongest signal; the golden lines carry no label, so it isn't re-tuned here).
RRF_W = {"label": 1.0, "keyword": 0.25, "myanmar": 1.0, "meaning": 1.0}   # line keywords halve again when a label exists
# With a meaning brief (the owner 2026-11-09: match by meaning, not keywords): the meaning list leads, keyword lists only help
# (show-idea words and the label at 0.4), a named person / brand keeps full weight. Tuned on tests/golden/meaning.json.
RRF_W_MEANING = {"label": 0.4, "show": 0.4, "named": 1.0, "myanmar": 0.5, "meaning": 1.0, "pixels": 1.0, "look": 0.4}
# "look": the brief's look tags (looks.json, the owner's keyword tags: "dont forget our keyword tag", 2026-11-09) re-rank the
# pictures and clips the other lists found by how many of that look's words their description carries. Never a recall
# source on its own: a cinematic picture of the wrong thing stays out.
MEANING_W = {"show": 1.0, "means": 0.6, "topic": 0.3, "line": 0.2}   # blend of the meaning score (show = best idea)
OWN_FOOTAGE_TYPES = ("broll", "image")   # the creator's own footage and frames cut from it; their caption effects are graphics
PIXELS = True            # the CLIP pixel channel (tests/run_meaning_eval.py switches it off to compare)
PIXEL_TYPES = ("image",)  # pictures only: on B-roll (4 averaged contact-sheet frames of the owner's own footage) it lowered nDCG@5 on
                          # every model in the meaning golden set (bge-m3 0.49 -> 0.37), so B-roll is matched by its text + meaning
TRAP = 0.5               # a candidate closer to a `not` reading than to its best show idea loses TRAP x the gap
POOL = 120               # candidates taken from each ranked list before fusion
MMR_LAMBDA = 0.75        # relevance vs. variety
NEAR_DUP = 0.97          # cosine above this between two results = the same thing twice
MAX_PER_FOLDER = 2       # B-roll clips from one folder in the top k
# NO_MATCH floor per model, from the Phase 8 golden set (40 real lines, AUDIT.md). For no model does one number separate
# lines that have a fitting asset from lines that don't (their best meaning scores overlap), so each floor sits just
# below the lowest line that DOES have one: the engine only refuses clear misses and never an answerable line; judging
# relevance above it is Claude's job (the asset-search skill makes it read every candidate and abstain).
#   MiniLM: answerable lines >= 0.185, unanswerable 0.142-0.413 -> 0.17 (refused 2 of 14 unanswerable, 0 of 26 answerable)
#   e5-small: answerable >= 0.783 -> 0.78 · bge-m3: answerable >= 0.341 -> 0.33
# A keyword hit doesn't lower it: one shared word (e.g. "filing" stemmed to "file" in a credit line) must not carry an
# unrelated line.
MIN_SIM = {"paraphrase-multilingual-MiniLM-L12-v2": 0.17, "multilingual-e5-small": 0.78, "bge-m3": 0.33}
STOP = set("""a an and are as at be been but by can could did do does doing for from had has have he her here him his how i if
in into is it its just like me more most my no not now of on one or our out so some such than that the their them then
there these they this those to too up us very was we were what when where which who why will with would you your yeah
okay ok really thing things gonna get got going go know actually literally same different each every just
all any both many much other only also still even ever want need make made way say said let put lot lots
""".split())  # "same": the B-roll describer opens continuity shots with it ("Same lakeside path...")
MY_RE = re.compile(r"[က-႟ꩠ-ꩿꧠ-꧿]+")


def _look_words(looks):
    """The words that mark a picture as that look (looks.json `match` + `search`)."""
    import json
    L = json.load(open(os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "looks.json"), encoding="utf-8"))["looks"]
    return sorted({w.lower() for k in looks if k in L for w in L[k].get("match", []) + L[k].get("search", [])})


def _en_query(text):
    """OR of the line's content words for FTS5 (quoted, so punctuation and FTS syntax in a line can't break it)."""
    words = [w for w in re.findall(r"[A-Za-z][A-Za-z0-9'-]{2,}", text or "") if w.lower() not in STOP]
    words = list(dict.fromkeys(w.lower().strip("'-") for w in words))[:24]
    return " OR ".join(f'"{w}"' for w in words if w)


def _my_query(text):
    """Burmese runs of 3+ characters for the trigram index (Burmese has no spaces between words)."""
    runs = [r for r in MY_RE.findall(text or "") if len(r) >= 3]
    return " OR ".join(f'"{r}"' for r in dict.fromkeys(runs))


def _rank(pairs):
    return {i: n for n, (i, _) in enumerate(pairs)}


_SHAPES = {}


def _clip_shape(a):
    """A B-roll clip's shape: B-roll keeps the edit's shape (the owner 2026-11-21: "if the footage is vertical, we gota do evertyign
    vertical, if its horizon, we gotta do that way. dont mix up cuz it destroy the frame"). Its stored orientation, else its file
    or thumbnail through edit-studio/scripts/shape.py (a clip linked from Drive has only a thumbnail). None = unknown, left out."""
    if a.get("orientation") in ("vertical", "horizontal", "square"):
        return a["orientation"]
    if a["id"] not in _SHAPES:
        sh = None
        here = os.path.dirname(os.path.abspath(__file__))
        for d in (os.path.join(here, "..", "..", "..", ".claude", "skills"), os.path.join(here, "..", "..", "..", "engine", "skills"),
                  os.environ.get("CLAUDE_SKILLS_DIR") or "", os.path.expanduser("~/.claude/skills")):
            p = os.path.join(d, "edit-studio", "scripts")
            if d and os.path.isfile(os.path.join(p, "shape.py")):
                import sys
                if p not in sys.path:
                    sys.path.insert(0, p)
                import shape
                sh = shape.clip_shape(path=a.get("path"), w=a.get("w"), h=a.get("h"), thumb=a.get("thumb") if a.get("thumb") != a.get("path") else None)
                break
        _SHAPES[a["id"]] = sh
    return _SHAPES[a["id"]]


def search(line, style, client="default", types=None, slot_len=None, k=5, choices=None, avoid=None,
           model=None, keyword_only=False, orientation=None, context=None, store=None, cfg=None, prof=None, roles=None,
           floor=None, meaning_only=False, prefixes=None, meaning=None, own=None, clip_shape=None, only=None):
    """own: the creator's own footage (B-roll clips and pictures cut from it, licence class "own") is hidden unless the
    line talks about it specifically: the slot's brief sets `own_footage` (the owner 2026-11-09: "dont use any of the b-roll of
    the user footage ... only when the context mention specifically"). own=True/False overrides the brief.
    prefixes: only ids starting with one of these (suggest's per-family top-up, e.g. ("hf:",)).
    only: a set of ids to search within (suggest's per-motion-family top-up: the pieces of one family).
    floor / meaning_only are for evaluation (tests/run_eval.py): floor overrides MIN_SIM (-1 = never NO_MATCH by
    meaning); meaning_only drops the keyword lists. Normal searches leave both alone."""
    t0 = time.time()
    model = model or paths.DEFAULT_MODEL
    floor = MIN_SIM.get(model, 0.0) if floor is None else floor
    if context is not None:
        line = context["line"] or line
    paths.studio_env()
    tpls = templates.load()
    if style not in tpls:
        raise KeyError(f"unknown style {style!r}: one of {', '.join(sorted(tpls))}")
    tpl = tpls[style]
    s = store or Store(client)
    snd = templates.sound_state(tpl, choices, cfg, prof)

    # 1-2. which types may be searched at all
    allowed = set(tpl["allowed"]); blocked = dict(tpl["blocked"])
    for t, ok, why in (("music", snd["search_music"], snd["why"]), ("sfx", snd["search_sfx"], snd["why"])):
        if ok:
            allowed.add(t)
        else:
            blocked[t] = why
    want = set(types) if types else allowed
    use = sorted(want & allowed)
    out = {"status": "OK", "line": line, "style": style, "client": s.client, "allowed": use,
           "blocked": {t: blocked[t] for t in sorted(want - allowed) if t in blocked}, "sound": snd,
           "results": [], "hidden": {}, "reason": ""}
    if not use:
        return _done(out, t0, "NO_MATCH", "this style doesn't allow " + (", ".join(sorted(want)) if types else "any asset type")
                     + ": " + "; ".join(f"{t}: {w}" for t, w in out["blocked"].items()))

    # 3-4. the candidates that pass every hard rule, with a count of what each rule hid
    own_ok = (bool((meaning or {}).get("own_footage")) or os.environ.get("AURAI_TEST_OWN_FOOTAGE") == "1") if own is None else bool(own)   # the env: retrieval tests only
    hidden = {}
    def hide(why): hidden[why] = hidden.get(why, 0) + 1
    ex = s.exclusions(); avoid = set(avoid or [])
    mdir = os.path.realpath(os.path.expanduser(snd["music_dir"])) if snd["music_dir"] else None
    sdir = os.path.realpath(os.path.expanduser(snd["sfx_dir"])) if snd["sfx_dir"] else None
    off_dirs = tuple(d + os.sep for d in paths.sorted_off())   # sorted folders switched off in Sort footage ("In use")
    cand = {}
    for a in s.assets(use):
        if a["id"] in ex: hide("excluded by this client"); continue
        ok, why = s.licence_ok(a)
        if not ok: hide("licence: " + why.split(";")[0]); continue
        if a["type"] in OWN_FOOTAGE_TYPES and (a["licence_class"] or "") == "own" and not own_ok:
            hide("the creator's own footage: only when the line talks about it (own_footage in the brief)"); continue
        if prefixes and not a["id"].startswith(tuple(prefixes)): continue
        if only is not None and a["id"] not in only: continue
        if a["id"] in avoid: hide("already used nearby"); continue
        if roles and a["role"] not in roles: hide("can't be used this way here (" + (a["role"] or "no role") + ")"); continue
        if a["type"] == "music" and not (mdir and a["path"] and os.path.realpath(a["path"]).startswith(mdir + os.sep)):
            hide("song not in this project's music folder"); continue
        if a["type"] == "sfx" and not (sdir and a["path"] and os.path.realpath(a["path"]).startswith(sdir + os.sep)):
            hide("sound not in this project's sound-effects folder"); continue
        if off_dirs and a["type"] in OWN_FOOTAGE_TYPES and a["path"] and os.path.realpath(a["path"]).startswith(off_dirs):
            hide("sorted folder switched off in Sort footage"); continue
        if a["type"] == "broll" and slot_len and (a["duration"] or 0) < slot_len:
            hide("clip shorter than the slot"); continue
        if orientation and a["type"] in ("broll", "image") and a["orientation"] and a["orientation"] != orientation:
            hide(f"not {orientation}"); continue
        if clip_shape and a["type"] == "broll" and _clip_shape(a) != clip_shape:
            hide(f"B-roll of another shape (the edit is {clip_shape})"); continue
        cand[a["id"]] = a
    out["hidden"] = hidden
    if not cand:
        return _done(out, t0, "NO_MATCH", "nothing passes this project's rules"
                     + (": " + ", ".join(f"{n} hidden ({w})" for w, n in sorted(hidden.items(), key=lambda x: -x[1])) if hidden else
                        ": there are no indexed assets of these types"))

    # 5. three ranked lists over the candidates
    lists = {}
    label = (context or {}).get("parts", {}).get("purpose")
    q_en, q_my, q_lab = _en_query(line), _my_query(ctxmod.join_my(line)), _en_query(label)
    out["queries"] = {"keyword": q_en, "label": q_lab, "myanmar": q_my}   # exactly what the keyword searches read
    q_show = q_named = ""
    if meaning:
        q_en = ""                                             # the line's own nouns are exactly the trap: off
        q_show = _en_query(" ".join(meaning.get("show") or []))
        q_named = _en_query(" ".join(meaning.get("named") or []))
        out["queries"].update(keyword="", show=q_show, named=q_named)
        out["meaning"] = {k: meaning.get(k) for k in ("means", "role", "feeling", "show", "not", "named", "says", "at", "looks", "mode", "own_footage")}
    if meaning_only:
        q_en = q_my = q_lab = q_show = q_named = ""
    if q_lab:   # the slot label is Claude's visual intent: its words are the strongest keywords
        lists["label"] = [(i, r) for i, r in s.fts("fts_en", q_lab, 1000) if i in cand][:POOL]
    if q_en:
        lists["keyword"] = [(i, r) for i, r in s.fts("fts_en", q_en, 1000) if i in cand][:POOL]
    if q_show:
        lists["show"] = [(i, r) for i, r in s.fts("fts_en", q_show, 1000) if i in cand][:POOL]
    if q_named:   # a real person / brand / place said: shown as itself
        lists["named"] = [(i, r) for i, r in s.fts("fts_en", q_named, 1000) if i in cand][:POOL]
    if q_my:
        lists["myanmar"] = [(i, r) for i, r in s.fts("fts_my", q_my, 1000) if i in cand][:POOL]
    ids, M = s.vectors(model)
    keep = [n for n, i in enumerate(ids) if i in cand]
    dim = M.shape[1] if getattr(M, "ndim", 0) == 2 and M.shape[1] else 384
    ids = [ids[n] for n in keep]; M = M[keep] if keep else np.zeros((0, dim), np.float32)
    if context is not None:
        qv, used_ctx = ctxmod.vector(context, model, s)
        out["context"] = {"weights": used_ctx, "parts": context["parts"]}
    else:
        qv = _query_vec(s, model, ctxmod.join_my(line))
    trap = {}
    if meaning and len(ids) and (meaning.get("show") or meaning.get("means")):
        sims, trap = _meaning_sims(s, model, M, ids, qv, meaning)
    else:
        sims = dict(zip(ids, (M @ qv).tolist())) if len(ids) else {}
    if not keyword_only and sims:
        lists["meaning"] = sorted(sims.items(), key=lambda x: -x[1])[:POOL]
    if PIXELS and meaning and not keyword_only and not meaning_only and (meaning.get("show")) and any(a["type"] in PIXEL_TYPES for a in cand.values()):
        from . import pixels    # what the picture / clip SHOWS, scored by the local CLIP model against the show ideas
        px = pixels.scores([a for a in cand.values() if a["type"] in PIXEL_TYPES], meaning.get("show"), meaning.get("not"))
        if px:
            lists["pixels"] = sorted(px.items(), key=lambda x: -x[1])[:POOL]
    ranks = {name: _rank(l) for name, l in lists.items() if l}
    pool = set().union(*[set(r) for r in ranks.values()]) if ranks else set()
    if meaning and meaning.get("looks") and not keyword_only and pool:
        lw = _look_words(meaning["looks"])
        hits = {i: sum(w in ((cand[i].get("text") or "") + " " + (cand[i].get("tags") or "")).lower() for w in lw)
                for i in pool if cand[i]["type"] in ("image", "broll")}
        look = sorted([(i, h) for i, h in hits.items() if h], key=lambda x: -x[1])
        if look:
            ranks["look"] = _rank(look)
    if not pool:
        return _done(out, t0, "NO_MATCH", "no keyword in the line or label matches any allowed asset" if keyword_only
                     else "nothing in the allowed library is close to this line")

    # fusion + priors
    fb, used = s.feedback_scores(), s.used_recently(s.settings()["fresh_days"])
    scored = {}
    for i in pool:
        W = RRF_W_MEANING if meaning else RRF_W
        rrf = sum(W.get(name, 1.0) * (0.5 if name == "keyword" and "label" in ranks else 1.0) / (RRF_K + r[i])
                  for name, r in ranks.items() if i in r)
        a = cand[i]
        q = a["quality"] if a["quality"] is not None else 0.6
        f = max(-3.0, min(3.0, fb.get(i, 0.0)))
        prior = 1 + 0.15 * (q - 0.6) + 0.10 * f / 3 - 0.20 * min(used.get(i, 0), 3) / 3
        scored[i] = rrf * prior

    # 7. NO_MATCH by meaning (keyword hits alone don't count when the meaning is far off)
    best_sim = max((sims.get(i, 0) for i in pool), default=0)
    if not keyword_only and best_sim < floor:
        out["best_similarity"] = round(best_sim, 3)
        return _done(out, t0, "NO_MATCH", f"nothing in the allowed library is close to this line (best meaning score "
                     f"{best_sim:.3f}, needs {floor:.2f}); better to keep the style's own option than force one")

    # 6. diversity: MMR + folder cap + near-duplicates
    vec = {i: M[n] for n, i in enumerate(ids)}
    order = sorted(scored, key=lambda i: -scored[i])
    top = order[0] and scored[order[0]]
    picked, folders = [], {}
    while order and len(picked) < k:
        best, best_val = None, -1e9
        for i in order[:60]:
            a = cand[i]
            if a["type"] == "broll" and folders.get(a["subtype"], 0) >= MAX_PER_FOLDER:
                continue
            red = max((float(vec[i] @ vec[j]) for j in picked if i in vec and j in vec), default=0.0)
            if red >= NEAR_DUP:
                continue
            val = MMR_LAMBDA * scored[i] / top - (1 - MMR_LAMBDA) * red
            if val > best_val:
                best, best_val = i, val
        if best is None:
            break
        picked.append(best); order.remove(best)
        if cand[best]["type"] == "broll":
            folders[cand[best]["subtype"]] = folders.get(cand[best]["subtype"], 0) + 1

    for i in picked:
        a = cand[i]
        why = [f"{name} #{ranks[name][i] + 1}" for name in ("label", "keyword", "show", "named", "myanmar", "meaning", "pixels", "look") if name in ranks and i in ranks[name]]
        if trap.get(i): why.append(f"literal trap -{trap[i]:.2f}")
        if fb.get(i): why.append(f"client feedback {fb[i]:+.2f}")
        if used.get(i): why.append(f"used {used[i]}x recently")
        out["results"].append({
            "id": i, "type": a["type"], "role": a["role"], "name": a["name"], "path": a["path"], "thumb": a["thumb"],
            "duration": a["duration"], "orientation": a["orientation"], "licence": a["licence"],
            "licence_class": a["licence_class"], "score": round(scored[i] / top, 3), "similarity": round(sims.get(i, 0), 3),
            "why": ", ".join(why), "text": a["text"][:300]})
    out["best_similarity"] = round(best_sim, 3)
    return _done(out, t0, "OK", "")


def _meaning_sims(s, model, M, ids, line_vec, meaning):
    """Per candidate: the weighted meaning score and its literal-trap penalty (both on the cosine scale)."""
    show = [x for x in meaning.get("show") or [] if str(x).strip()]
    tot = np.zeros(len(ids), np.float32); w = 0.0
    best = np.zeros(len(ids), np.float32)
    if show:
        S = np.stack([_query_vec(s, model, x) for x in show]) @ M.T          # (n_show, n_cand)
        best = S.max(axis=0); tot += MEANING_W["show"] * best; w += MEANING_W["show"]
    for k, text in (("means", meaning.get("means")), ("topic", meaning.get("topic"))):
        if text and str(text).strip():
            tot += MEANING_W[k] * (M @ _query_vec(s, model, text)); w += MEANING_W[k]
    tot += MEANING_W["line"] * (M @ line_vec); w += MEANING_W["line"]
    sim = tot / w
    pen = np.zeros(len(ids), np.float32)
    nots = [x for x in meaning.get("not") or [] if str(x).strip()]
    if nots and show:
        N = (np.stack([_query_vec(s, model, x) for x in nots]) @ M.T).max(axis=0)
        pen = TRAP * np.maximum(0.0, N - best)
    sim = sim - pen
    return dict(zip(ids, sim.tolist())), {i: float(p) for i, p in zip(ids, pen) if p > 0.005}


def _query_vec(s, model, text):
    key = f"q:{model}:{embed.text_hash(text)}"
    hit = s.cache_get(key)
    if hit is not None:
        return np.frombuffer(hit, dtype=np.float32)
    v = embed.get(model).query(text).astype(np.float32)
    s.cache_put(key, v.tobytes())
    return v


def _done(out, t0, status, reason):
    out["status"], out["reason"] = status, reason
    out["ms"] = int((time.time() - t0) * 1000)
    return out
