"""Context engine: what a moment of the video is about, for the meaning search.

The keyword search reads only the current line and the slot label (a word said earlier must not count as a hit). The meaning search reads
a weighted blend of embeddings, one per part, each normalised first so a long part can't drown a short one:

  line      the words under the slot                                    1.00
  purpose   the slot's label: what Claude wants to show there           1.20  (the strongest signal in the Phase 5
            probe; search also runs its words as their own keyword list)
  prev      the sentence before                                          0.25
  next      the sentence after                                           0.25
  topic     the whole video: a given topic, else the mean of every       0.35
            sentence of the transcript (computed once per transcript)

A project gives all of it: work/cut_words.json (the kept words on the cut clock, the same clock as visuals.json t0/t1)
and the slot's label. Burmese words that the transcriber split into letter pieces are re-joined here for search only;
captions are not touched (Burmese caption work is a separate release).
"""
import json, os, re

import numpy as np

from . import embed

WEIGHTS = {"line": 1.0, "purpose": 1.2, "prev": 0.25, "next": 0.25, "topic": 0.35}
MY = "က-႟ꩠ-ꩿꧠ-꧿"


def join_my(text):
    """Remove the spaces a transcriber puts between Burmese pieces (Burmese has no spaces inside a phrase)."""
    return re.sub(rf"(?<=[{MY}])\s+(?=[{MY}])", "", text or "").strip()


def sentences(words):
    """[{text, s, e}] from [{w, s, e}] words: a sentence ends on . ? ! or ။ (Burmese full stop)."""
    out, cur = [], []
    for w in words:
        cur.append(w)
        if re.search(r"[.?!။]$", w["w"].strip()):
            out.append(cur); cur = []
    if cur:
        out.append(cur)
    return [{"text": join_my(" ".join(x["w"] for x in ws)), "s": ws[0]["s"], "e": ws[-1]["e"]} for ws in out if ws]


def from_words(words, t0, t1, line=None, purpose=None, topic=None):
    """Context for the slot t0..t1 (cut clock). `line` overrides the words under the slot (a slot's own `line`)."""
    sents = sentences(words)
    under = join_my(" ".join(w["w"] for w in words if w["e"] > t0 and w["s"] < t1))
    mid = (t0 + t1) / 2
    i = next((n for n, s in enumerate(sents) if s["s"] <= mid <= s["e"] + 0.3), None)
    if i is None:  # slot between sentences: the sentence that starts closest after it
        i = min(range(len(sents)), key=lambda n: abs(sents[n]["s"] - mid)) if sents else None
    return build(line or under or (sents[i]["text"] if i is not None else ""),
                 prev=sents[i - 1]["text"] if i else None,
                 next=sents[i + 1]["text"] if i is not None and i + 1 < len(sents) else None,
                 purpose=purpose, topic=topic, transcript=[s["text"] for s in sents])


def from_project(project_dir, slot_id=None, t0=None, t1=None, topic=None):
    """Context for a visuals.json slot (by id) or a time range, from the project's own files (read only)."""
    words = json.load(open(f"{project_dir}/work/cut_words.json"))
    line = purpose = None
    if slot_id is not None:
        slots = json.load(open(f"{project_dir}/visuals.json")).get("slots", [])
        s = next((x for x in slots if x.get("id") == slot_id), None)
        if s is None:
            raise KeyError(f"no slot {slot_id} in {project_dir}/visuals.json")
        t0, t1, line, purpose = s["t0"], s["t1"], s.get("line"), s.get("label")
    return from_words(words, t0, t1, line=line, purpose=purpose, topic=topic)


def build(line, prev=None, next=None, purpose=None, topic=None, transcript=None):
    parts = {k: join_my(v) for k, v in (("line", line), ("purpose", purpose), ("prev", prev), ("next", next),
                                        ("topic", topic)) if v and join_my(v)}
    return {"line": parts.get("line", ""), "parts": parts, "transcript": transcript or []}


def vector(ctx, model, cache=None):
    """Weighted, normalised blend of the parts' query embeddings. Each piece is cached by its text."""
    e = embed.get(model)

    def q(text):
        key = f"q:{model}:{embed.text_hash(text)}"
        hit = cache.cache_get(key) if cache else None
        if hit is not None:
            return np.frombuffer(hit, dtype=np.float32)
        v = e.query(text).astype(np.float32)
        if cache: cache.cache_put(key, v.tobytes())
        return v

    total = None; used = {}
    for k, text in ctx["parts"].items():
        v = q(text); total = (np.zeros(len(v), np.float32) if total is None else total)
        total += WEIGHTS[k] * v; used[k] = WEIGHTS[k]
    if "topic" not in ctx["parts"] and len(ctx.get("transcript") or []) > 1:
        key = f"topic:{model}:{embed.text_hash(' | '.join(ctx['transcript']))}"
        hit = cache.cache_get(key) if cache else None
        if hit is not None:
            tv = np.frombuffer(hit, dtype=np.float32)
        else:
            tv = np.mean([q(s) for s in ctx["transcript"]], axis=0).astype(np.float32)
            tv /= np.linalg.norm(tv) or 1
            if cache: cache.cache_put(key, tv.tobytes())
        total = (np.zeros(len(tv), np.float32) if total is None else total)
        total += WEIGHTS["topic"] * tv; used["topic (whole video)"] = WEIGHTS["topic"]
    if total is None:                        # nothing to read: a zero vector of the model's own width
        total = np.zeros(len(q(" ")), np.float32)
    n = np.linalg.norm(total)
    return (total / n if n else total), used
