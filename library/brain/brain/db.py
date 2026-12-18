"""SQLite store: one shared global.db (the libraries every client may use) plus one client.db per client
(their own footage, pictures, preferences and feedback). A search opens global + ONE client db, never two clients.

Tables (same in both files):
  assets   one row per asset; `role` says how it can be used (index.json "offer": visuals-option, motion-of-an-option,
           layout-reference, build-only, reference, music-folder, sfx-folder); `text` is what keyword and meaning search read; `meta` keeps the source record;
           `licence` is the source's own wording, `licence_class` the class licence.py decides with (blank = unknown)
  fts_en   FTS5 unicode61 + porter: English keywords
  fts_my   FTS5 trigram: Burmese (no spaces between words) and any substring
  vectors  one embedding per (asset, model), keyed by text hash so unchanged text is never embedded again
  usage    which asset went into which project (freshness)
  feedback accepted / not chosen / replaced / rejected per project slot (client db only)
  cache    query-embedding and search-result cache
"""
import json, os, sqlite3, time

from . import paths

SCHEMA_VERSION = "3"   # 2: licence_class replaces the old commercial flag; 3: role (index.json "offer")

SCHEMA = """
CREATE TABLE IF NOT EXISTS assets (
  id TEXT PRIMARY KEY, type TEXT NOT NULL, subtype TEXT, role TEXT, scope TEXT NOT NULL, name TEXT, path TEXT, preview TEXT,
  thumb TEXT, duration REAL, orientation TEXT, w INTEGER, h INTEGER, licence TEXT, licence_class TEXT NOT NULL DEFAULT 'unknown',
  quality REAL, text TEXT NOT NULL, tags TEXT, meta TEXT, src_hash TEXT, text_hash TEXT, missing INTEGER DEFAULT 0,
  updated REAL
);
CREATE INDEX IF NOT EXISTS assets_type ON assets(type);
CREATE VIRTUAL TABLE IF NOT EXISTS fts_en USING fts5(id UNINDEXED, name, text, tags, tokenize='porter unicode61 remove_diacritics 2');
CREATE VIRTUAL TABLE IF NOT EXISTS fts_my USING fts5(id UNINDEXED, body, tokenize='trigram');
CREATE TABLE IF NOT EXISTS vectors (id TEXT, model TEXT, dim INTEGER, text_hash TEXT, vec BLOB, PRIMARY KEY (id, model));
CREATE TABLE IF NOT EXISTS usage (id TEXT, project TEXT, at REAL);
CREATE TABLE IF NOT EXISTS feedback (id TEXT, project TEXT, slot TEXT, style TEXT, line TEXT, outcome TEXT,
  source TEXT, at REAL, UNIQUE(project, slot, id));
CREATE TABLE IF NOT EXISTS cache (key TEXT PRIMARY KEY, value BLOB, at REAL);
CREATE TABLE IF NOT EXISTS meta (k TEXT PRIMARY KEY, v TEXT);
CREATE TABLE IF NOT EXISTS settings (k TEXT PRIMARY KEY, v TEXT);
CREATE TABLE IF NOT EXISTS exclusions (id TEXT PRIMARY KEY, why TEXT, at REAL);
"""


def connect(path: str, scope: str) -> sqlite3.Connection:
    """Every DB file belongs to exactly one scope ("global" or "client:<id>"), stamped on first open and checked on
    every open, so a client file can never be opened as another client's or as the global one."""
    os.makedirs(os.path.dirname(path), exist_ok=True)
    con = sqlite3.connect(path, factory=_Con)
    con.row_factory = sqlite3.Row
    con.execute("PRAGMA journal_mode=WAL")
    con.executescript(SCHEMA)
    cols = {r["name"] for r in con.execute("PRAGMA table_info(assets)")}
    if not {"licence_class", "role"} <= cols:   # a file from an older draft: rebuilding it is safe, every source is untouched
        con.close()
        raise RuntimeError(f"{path} uses an older schema: delete it and re-index")
    if con.execute("SELECT 1 FROM meta WHERE k='schema'").fetchone() is None:
        con.execute("INSERT INTO meta (k, v) VALUES ('schema', ?)", (SCHEMA_VERSION,)); con.commit()
    row = con.execute("SELECT v FROM meta WHERE k='scope'").fetchone()
    if row is None:
        con.execute("INSERT INTO meta (k, v) VALUES ('scope', ?)", (scope,)); con.commit()
    elif row["v"] != scope:
        raise PermissionError(f"{path} belongs to {row['v']}, not {scope}")
    con.scope = scope
    return con


class _Con(sqlite3.Connection):
    scope = None


def open_global():
    return connect(paths.GLOBAL_DB, "global")


def client_id(client: str) -> str:
    return os.path.basename(os.path.dirname(paths.client_db(client)))


def open_client(client: str):
    return connect(paths.client_db(client), f"client:{client_id(client)}")


def upsert(con, a: dict) -> str:
    """Insert or update one asset. Returns 'new', 'changed' or 'same' (same = text and file unchanged)."""
    if a["scope"] != con.scope:   # a client's asset can only be written to that client's file, a global one to global
        raise PermissionError(f"{a['id']} has scope {a['scope']}, this file is {con.scope}")
    row = con.execute("SELECT text_hash, src_hash FROM assets WHERE id=?", (a["id"],)).fetchone()
    status = "new" if row is None else ("same" if (row["text_hash"], row["src_hash"]) == (a["text_hash"], a.get("src_hash")) else "changed")
    cols = ["id", "type", "subtype", "role", "scope", "name", "path", "preview", "thumb", "duration", "orientation", "w", "h",
            "licence", "licence_class", "quality", "text", "tags", "meta", "src_hash", "text_hash"]
    vals = [a.get(c) for c in cols]
    vals[cols.index("licence_class")] = a.get("licence_class") or "unknown"     # never blank: blank fails closed
    vals[cols.index("tags")] = " ".join(a.get("tags") or [])
    vals[cols.index("meta")] = json.dumps(a.get("meta") or {}, ensure_ascii=False)
    con.execute(f"INSERT INTO assets ({','.join(cols)}, missing, updated) VALUES ({','.join('?' * len(cols))}, 0, ?) "
                f"ON CONFLICT(id) DO UPDATE SET {','.join(f'{c}=excluded.{c}' for c in cols[1:])}, missing=0, updated=excluded.updated",
                vals + [time.time()])
    if status != "same":
        con.execute("DELETE FROM fts_en WHERE id=?", (a["id"],))
        con.execute("DELETE FROM fts_my WHERE id=?", (a["id"],))
        con.execute("INSERT INTO fts_en (id, name, text, tags) VALUES (?,?,?,?)", (a["id"], a.get("name") or "", a["text"], vals[cols.index("tags")]))
        con.execute("INSERT INTO fts_my (id, body) VALUES (?,?)", (a["id"], f"{a.get('name') or ''} {a['text']} {vals[cols.index('tags')]}"))
    return status


def mark_missing(con, scope_types: list, seen: set):
    """Assets of these types that the last run did not see are kept but flagged missing (restored if they come back)."""
    q = f"SELECT id FROM assets WHERE type IN ({','.join('?' * len(scope_types))})"
    gone = [r["id"] for r in con.execute(q, scope_types) if r["id"] not in seen]
    con.executemany("UPDATE assets SET missing=1 WHERE id=?", [(g,) for g in gone])
    return len(gone)
