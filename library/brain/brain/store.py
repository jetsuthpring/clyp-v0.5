"""The storage interface search and feedback use. Today: SQLite (global.db + one client.db). A hosted AURAi can swap in a
Postgres/pgvector class with the same methods without touching search.py, ingest.py or the skill.

Isolation: a Store is opened for ONE client. It reads the global file and that client's file only. There is no
method that takes a second client id, so one client's assets, settings or feedback cannot be reached from another's.
"""
import json, os, time

import numpy as np

from . import db, licence

DEFAULT_SETTINGS = {
    # the owner's own brand may use everything; a client workspace starts commercial-only (the owner's licence policy, 2026-11-08)
    "commercial_only": None,       # None = decided by client id below
    "licence_grants": [],          # exact licence classes this client may use anyway, e.g. ["subscription:epidemic"]
    "fresh_days": 30,              # an asset used in the last N days ranks lower
}


class SQLiteStore:
    def __init__(self, client: str = "default"):
        self.client = db.client_id(client)
        self.g = db.open_global()
        self.c = db.open_client(self.client)
        self.cons = (self.g, self.c)
        self._settings = None

    # -- settings / exclusions (client file only)
    def settings(self) -> dict:
        if self._settings is not None:
            return self._settings
        s = dict(DEFAULT_SETTINGS)
        for r in self.c.execute("SELECT k, v FROM settings"):
            s[r["k"]] = json.loads(r["v"])
        if s["commercial_only"] is None:
            s["commercial_only"] = self.client != "default"
        self._settings = s
        return s

    def set(self, k, v):
        if k not in DEFAULT_SETTINGS:
            raise KeyError(f"unknown setting {k}: one of {', '.join(DEFAULT_SETTINGS)}")
        self.c.execute("INSERT INTO settings (k, v) VALUES (?, ?) ON CONFLICT(k) DO UPDATE SET v=excluded.v", (k, json.dumps(v)))
        self.c.commit(); self._settings = None

    def exclude(self, asset_id, why=""):
        self.c.execute("INSERT OR REPLACE INTO exclusions (id, why, at) VALUES (?, ?, ?)", (asset_id, why, time.time())); self.c.commit()

    def exclusions(self) -> set:
        return {r["id"] for r in self.c.execute("SELECT id FROM exclusions")}

    # -- licence and availability (the only two answers to "may this asset be suggested here?")
    def licence_ok(self, a: dict) -> tuple[bool, str]:
        s = self.settings()
        return licence.check(a.get("licence_class"), s["commercial_only"], s["licence_grants"])

    def available(self, asset_id: str) -> tuple[bool, str]:
        """Is this id a real asset this client may use right now? Every id Claude puts in visuals.json or
        asset-suggestions.json is checked here first, so nothing invented, missing, excluded or uncleared gets through."""
        a = self.get(asset_id)
        if a is None:
            return False, "no such asset in the shared library or this client's own library"
        if a["missing"]:
            return False, "its file is no longer on disk"
        if asset_id in self.exclusions():
            return False, "this client excluded it"
        return self.licence_ok(a)

    def check_ids(self, ids) -> dict:
        """{id: why} for every id that is NOT available; empty dict = all fine."""
        return {i: why for i in ids for ok, why in [self.available(i)] if not ok}

    # -- assets
    def assets(self, types=None, usable=False):
        """All present assets (optionally of some types). usable=True drops excluded and licence-blocked ones."""
        q, args = "SELECT * FROM assets WHERE missing=0", []
        if types:
            q += f" AND type IN ({','.join('?' * len(types))})"; args = list(types)
        ex = self.exclusions() if usable else set()
        for con in self.cons:
            for r in con.execute(q, args):
                a = dict(r)
                if usable and (a["id"] in ex or not self.licence_ok(a)[0]):
                    continue
                yield a

    def get(self, asset_id):
        """A live row first: an asset that moved scope (e.g. a still found to be the owner's own footage) leaves a row flagged
        missing in its old file, which must never shadow the live one."""
        rows = [dict(r) for con in self.cons for r in con.execute("SELECT * FROM assets WHERE id=?", (asset_id,))]
        return next((r for r in rows if not r["missing"]), rows[0] if rows else None)

    def by_path(self, path):
        """The asset whose file is `path` (how a visuals.json option's src maps back to the index), or None."""
        if not path:
            return None
        real = os.path.realpath(os.path.expanduser(path))
        rows = [dict(r) for con in self.cons for r in con.execute("SELECT * FROM assets WHERE path=? OR path=?", (path, real))]
        return next((r for r in rows if not r["missing"]), rows[0] if rows else None)

    def fts(self, table: str, match: str, limit: int = 200):
        """[(id, bm25 rank)] from both files; lower bm25 = better."""
        out = []
        for con in self.cons:
            try:
                out += [(r["id"], r["r"]) for r in con.execute(
                    f"SELECT id, bm25({table}) AS r FROM {table} WHERE {table} MATCH ? ORDER BY r LIMIT ?", (match, limit))]
            except Exception:
                pass   # an FTS syntax the query can't satisfy = no keyword hits, never an error for the caller
        return sorted(out, key=lambda x: x[1])[:limit]

    def vectors(self, model: str):
        ids, vecs = [], []
        for con in self.cons:
            for r in con.execute("SELECT v.id, v.vec FROM vectors v JOIN assets a ON a.id=v.id WHERE v.model=? AND a.missing=0", (model,)):
                ids.append(r["id"]); vecs.append(np.frombuffer(r["vec"], dtype=np.float32))
        return ids, (np.vstack(vecs) if vecs else np.zeros((0, 1), np.float32))

    # -- usage and feedback (client file only)
    def used_recently(self, days):
        t = time.time() - days * 86400
        return {r["id"]: r["n"] for r in self.c.execute("SELECT id, COUNT(*) n FROM usage WHERE at > ? GROUP BY id", (t,))}

    def record_use(self, asset_id, project):
        self.c.execute("INSERT INTO usage (id, project, at) VALUES (?, ?, ?)", (asset_id, project, time.time())); self.c.commit()

    def feedback_scores(self):
        """Per asset: accepted +1, replaced/rejected -1, not chosen -0.25 (a single rejection never excludes)."""
        w = {"accepted": 1.0, "replaced": -1.0, "rejected": -1.0, "not_chosen": -0.25}
        out = {}
        for r in self.c.execute("SELECT id, outcome FROM feedback"):
            out[r["id"]] = out.get(r["id"], 0) + w.get(r["outcome"], 0)
        return out

    def add_feedback(self, rows):
        self.c.executemany("INSERT OR REPLACE INTO feedback (id, project, slot, style, line, outcome, source, at) VALUES (?,?,?,?,?,?,?,?)",
                           [(r["id"], r["project"], r["slot"], r.get("style"), r.get("line"), r["outcome"], r.get("source"), time.time()) for r in rows])
        self.c.commit()

    def replace_feedback(self, video, rows):
        """One video's decisions, replacing whatever an earlier harvest (or an earlier version) recorded for it."""
        with self.c:
            self.c.execute("DELETE FROM feedback WHERE project=?", (video,))
            self.c.executemany("INSERT OR REPLACE INTO feedback (id, project, slot, style, line, outcome, source, at) VALUES (?,?,?,?,?,?,?,?)",
                               [(r["id"], video, r["slot"], r.get("style"), r.get("line"), r["outcome"], r.get("source"), time.time()) for r in rows])

    def set_usage(self, video, ids):
        """The assets this video ended up using (freshness), replacing an earlier harvest's."""
        with self.c:
            self.c.execute("DELETE FROM usage WHERE project=?", (video,))
            self.c.executemany("INSERT INTO usage (id, project, at) VALUES (?, ?, ?)", [(i, video, time.time()) for i in sorted(ids)])

    # -- cache
    def cache_get(self, key):
        r = self.c.execute("SELECT value FROM cache WHERE key=?", (key,)).fetchone()
        return r["value"] if r else None

    def cache_put(self, key, value):
        self.c.execute("INSERT OR REPLACE INTO cache (key, value, at) VALUES (?, ?, ?)", (key, value, time.time())); self.c.commit()


Store = SQLiteStore
