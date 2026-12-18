"""The pixel channel: find pictures and B-roll by what they SHOW, not by how they were described.

A clip whose text says "the owner in a hoodie on a train" can still be found for "a creator filming himself for his channel"
when the frames show a selfie angle. The local CLIP model (brain/judge.py, no API) embeds:
  image  the picture file
  broll  the 4 frames of its contact sheet (.broll/sheets/<id>.jpg: a 17 px header, then 4 frames side by side), averaged
Vectors are cached in library/brain/pixels_cache.npz by asset id + file size + mtime; `brain pixels` fills the cache, and a
search only reads it (an asset not cached yet just has no pixel score).
"""
import os

import numpy as np

from . import paths

CACHE = os.path.join(paths.BRAIN, "pixels_cache.npz")
TYPES = ("image", "broll")
_judge = None
_vecs = None


def judge():
    global _judge
    if _judge is None:
        from .judge import Judge, available
        if not available():
            return None
        _judge = Judge()
    return _judge


def _key(a):
    f = a.get("path") if a["type"] == "image" else a.get("thumb")
    try:
        st = os.stat(f)
        return f, f"{a['id']}|{st.st_size}|{int(st.st_mtime)}"
    except (OSError, TypeError):
        return None, None


def _load():
    global _vecs
    if _vecs is None:
        try:
            z = np.load(CACHE, allow_pickle=False); _vecs = dict(zip(z["keys"].tolist(), z["vecs"]))
        except Exception:
            _vecs = {}
    return _vecs


def _frames(a, f):
    from PIL import Image
    im = Image.open(f).convert("RGB")
    if a["type"] == "broll" and im.width >= 4 * 100 and im.width / max(1, im.height) > 4:   # a contact sheet
        top = min(20, im.height // 6); w = im.width // 4
        return [im.crop((n * w, top, (n + 1) * w, im.height)) for n in range(4)]
    return [im]


def build(assets, log=print):
    """Embed every image / B-roll asset not cached yet. Returns how many were added."""
    j = judge()
    if j is None:
        log("pixels: the picture judge model isn't downloaded"); return 0
    V = _load(); todo = []
    for a in assets:
        if a["type"] not in TYPES:
            continue
        f, k = _key(a)
        if k and k not in V:
            todo.append((a, f, k))
    for n, (a, f, k) in enumerate(todo):
        try:
            px = np.stack([j._pixels_pil(im) for im in _frames(a, f)])
            outs = dict(zip([o.name for o in j.vision.get_outputs()], j.vision.run(None, {"pixel_values": px})))
            v = j._norm(outs.get("image_embeds", list(outs.values())[0])).mean(0)
            V[k] = (v / (np.linalg.norm(v) or 1)).astype(np.float32)
        except Exception as e:
            log(f"  pixels: {a['id']}: {e}")
        if n % 50 == 49:
            log(f"  pixels: {n + 1}/{len(todo)}")
    if todo:
        np.savez(CACHE, keys=np.array(list(V)), vecs=np.stack(list(V.values())))
    return len(todo)


def scores(cands, show, nots=None):
    """{asset id: score} for cached image / B-roll candidates: best match over the show ideas, minus the literal trap
    (a picture closer to a `not` reading than to its best show idea loses half the gap). {} when nothing is cached."""
    if not show:
        return {}
    V = _load()
    have = [(a["id"], V[k]) for a in cands if a["type"] in TYPES for f, k in [_key(a)] if k in V]
    if not have:
        return {}
    j = judge()
    if j is None:
        return {}
    ids = [i for i, _ in have]; M = np.stack([v for _, v in have])
    T = j.texts([f"a photo of {x}" for x in show])
    best = (M @ T.T).max(1)
    if nots:
        N = (M @ j.texts([f"a photo of {x}" for x in nots]).T).max(1)
        best = best - 0.5 * np.maximum(0.0, N - best)
    return dict(zip(ids, best.tolist()))
