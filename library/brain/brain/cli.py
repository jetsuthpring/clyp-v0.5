"""Asset search command line. Run from library/brain with the private venv:
  .venv/bin/python -m brain.cli index  [--client default] [--broll <folder>]   index / refresh every library (incremental)
  .venv/bin/python -m brain.cli stats  [--client default]
  .venv/bin/python -m brain.cli search "<line>" --style <id> [--client default] [--types broll,image] [--len 3.5]
                                        [--k 5] [--project <dir>] [--avoid id,id] [--orientation vertical] [--keyword-only] [--json]
                                        context: [--prev ..] [--next ..] [--topic ..] [--purpose "slot label"]
                                        or from a project: --project <dir> (--slot s3 | --t0 3.2 --t1 6.0) [--purpose ..]
  .venv/bin/python -m brain.cli suggest <project> [--client default] [--k 6]   candidates per slot -> work/asset-suggestions.json
  .venv/bin/python -m brain.cli apply <project> --picks picks.json            append Claude's chosen ids after the style's options
  .venv/bin/python -m brain.cli music <project> [--mood ".."]                 song candidates when Claude picks the song
  .venv/bin/python -m brain.cli client <id> [--commercial-only true|false] [--exclude <asset-id> --why ".."]
  .venv/bin/python -m brain.cli hooks "<idea>" [--format "Who it's for"|Question|Number|How-to|"Word by word"|<angle>] [--short]
  .venv/bin/python -m brain.cli hookcheck <project>                          the Hook stage's text hook options vs AURAi's rules
Everything prints JSON with --json. Indexing never edits a source library.
"""
import argparse, json, os, sys, time

from . import db, embed, ingest, paths, templates
from .store import Store


def log(msg):
    os.makedirs(paths.LOGS, exist_ok=True)
    line = time.strftime("%Y-%m-%d %H:%M:%S ") + msg
    print(line)
    with open(f"{paths.LOGS}/index.log", "a") as f:
        f.write(line + "\n")


def embed_missing(con, model):
    """Embed assets whose text changed or were never embedded with this model. Unchanged text is never re-embedded."""
    todo = [dict(r) for r in con.execute(
        "SELECT a.id, a.text, a.text_hash FROM assets a LEFT JOIN vectors v ON v.id=a.id AND v.model=? "
        "WHERE a.missing=0 AND (v.id IS NULL OR v.text_hash != a.text_hash)", (model,))]
    if not todo:
        return 0
    e = embed.get(model)
    vecs = e.passages([t["text"] for t in todo])
    con.executemany("INSERT OR REPLACE INTO vectors (id, model, dim, text_hash, vec) VALUES (?,?,?,?,?)",
                    [(t["id"], model, vecs.shape[1], t["text_hash"], vecs[i].tobytes()) for i, t in enumerate(todo)])
    con.commit()
    return len(todo)


def cmd_index(a):
    """Shared libraries -> global.db; the owner's own footage and renders -> client default; a client's B-roll -> that client."""
    t0 = time.time()
    templates.build()
    g, d = db.open_global(), db.open_client("default")
    cons = {"global": g, "client:default": d}
    log(f"library (index.json, songs, sfx): {ingest.run(cons, ingest.library_items(), ingest.INDEX_TYPES, log)}")
    log(f"pictures (library/images): {ingest.run(cons, ingest.image_items(), ['image'], log)}")
    cid = db.client_id(a.client)
    c = d if cid == "default" else db.open_client(cid)
    # every own-B-roll folder in ONE run, so a folder indexed here never marks another one's clips missing:
    # the client's described folder (the owner's by default) plus what "Sort my footage" added (library/broll-sorted)
    folders = [f for f in [a.broll or (paths.JET_BROLL if cid == "default" else None), paths.SORTED_BROLL if cid == "default" else None, paths.LINKED_BROLL if cid == "default" else None] if f]
    have = [f for f in folders if os.path.exists(f"{f}/.broll/library.json")]
    for f in folders:
        if f not in have and f not in (paths.SORTED_BROLL, paths.LINKED_BROLL):
            log(f"no described b-roll in {f} (needs .broll/library.json from the b-roll describer)")
    if have:
        twins = ingest.drive_twins(have)
        items = (it for f in have for it in ingest.broll_items(f, cid, twins))
        log(f"b-roll for client {cid} ({', '.join(have)}): {ingest.run({f'client:{cid}': c}, items, ['broll'], log)}")
    for name, con in {"global": g, "default": d, cid: c}.items():
        t1 = time.time(); n = embed_missing(con, a.model)
        log(f"embedded {n} new/changed assets in {name} with {a.model} ({time.time() - t1:.1f} s)")
    from . import pixels
    t1 = time.time(); n = pixels.build(Store(cid).assets(list(pixels.TYPES)), log)
    log(f"pixels: embedded {n} new pictures / clips with CLIP ({time.time() - t1:.1f} s)")
    log(f"index done in {time.time() - t0:.1f} s")


def cmd_stats(a):
    s = Store(a.client)
    out = {}
    for con, name in ((s.g, "global"), (s.c, f"client:{s.client}")):
        out[name] = {}
        for r in con.execute("SELECT type, licence_class, COUNT(*) n, SUM(missing) gone FROM assets GROUP BY type, licence_class"):
            t = out[name].setdefault(r["type"], {"assets": 0, "missing": 0, "licence": {}})
            t["assets"] += r["n"]; t["missing"] += r["gone"] or 0; t["licence"][r["licence_class"]] = r["n"]
        out[name]["_vectors"] = {r["model"]: r["n"] for r in con.execute("SELECT model, COUNT(*) n FROM vectors GROUP BY model")}
    out["settings"] = s.settings()
    out["usable_here"] = sum(1 for _ in s.assets(usable=True))
    print(json.dumps(out, indent=1, ensure_ascii=False))


def _edit_shape(project):
    """With --project: the edit's shape, so B-roll of the other shape is hidden (the owner 2026-11-21: "dont mix up cuz it destroy the frame")."""
    if not project:
        return None
    try:
        import importlib.util
        from . import paths
        spec = importlib.util.spec_from_file_location("edit_frame", os.path.join(os.path.dirname(paths.CATALOG), "..", "scripts", "edit_frame.py"))
        ef = importlib.util.module_from_spec(spec); spec.loader.exec_module(ef)
        return "horizontal" if ef.frame(project) == "16:9" else "vertical"
    except Exception:
        return None


def cmd_search(a):
    from . import search
    choices = None
    if a.project and os.path.exists(f"{a.project}/choices.json"):
        choices = json.load(open(f"{a.project}/choices.json"))
    from . import context
    ctx = None
    if a.project and (a.slot or a.t0 is not None):
        ctx = context.from_project(a.project, slot_id=a.slot, t0=a.t0, t1=a.t1, topic=a.topic)
        if a.purpose: ctx["parts"]["purpose"] = a.purpose
    elif a.prev or a.next or a.topic or a.purpose:
        ctx = context.build(a.line, prev=a.prev, next=a.next, purpose=a.purpose, topic=a.topic)
    from . import meaning as meaningmod
    mb = None
    src = a.meaning or (a.project if a.project and a.slot else None)
    if src and a.slot:
        mb = meaningmod.for_slot(meaningmod.load(src), a.slot)
    res = search.search(a.line or "", style=a.style, client=a.client, types=a.types.split(",") if a.types else None,
                        slot_len=a.len, k=a.k, choices=choices, avoid=a.avoid.split(",") if a.avoid else None,
                        model=a.model, keyword_only=a.keyword_only, orientation=a.orientation, context=ctx, meaning=mb,
                        clip_shape=_edit_shape(a.project))
    if a.json:                       # pure JSON on stdout (the meaning is inside it)
        print(json.dumps(res, indent=1, ensure_ascii=False)); return
    if res.get("meaning"):
        print("meaning:", res["meaning"].get("means"), "| show:", "; ".join(res["meaning"].get("show") or []),
              "| not:", "; ".join(res["meaning"].get("not") or []))
    if res.get("context"):
        print("context:", "; ".join(f"{k} ({w}): {res['context']['parts'].get(k.split(' ')[0], 'the whole video')[:70]}" for k, w in res["context"]["weights"].items()))
    print(f"{res['status']}  ({res['ms']} ms)  allowed: {', '.join(res['allowed']) or 'nothing'}  "
          f"best meaning {res.get('best_similarity', '-')}  sound: {res['sound']['why']}")
    for t, why in res["blocked"].items():
        print(f"  blocked {t}: {why}")
    for w, n in res["hidden"].items():
        print(f"  hidden {n}: {w}")
    for r in res["results"]:
        print(f"  {r['score']:.3f}  {r['id']:<30} {r['type']:<7} {(r['name'] or '')[:38]:<38} {r['licence_class']:<14} {r['why']}")
    if res["status"] == "NO_MATCH":
        print("  NO_MATCH:", res["reason"])


def cmd_suggest(a):
    from . import suggest
    out = suggest.suggest(a.project, client=a.client, style=a.style, k=a.k, mood=a.mood, need_meaning=not a.no_meaning)
    if a.json:
        print(json.dumps(out, indent=1, ensure_ascii=False)); return
    if out.get("status") == "NEEDS_MEANING":
        print("NEEDS_MEANING: no search runs until every slot is briefed by meaning (meaning.json)")
        for f in out["flags"]:
            print("  -", f)
        sys.exit(2)
    print(f"wrote {a.project}/work/asset-suggestions.json  (style {out['style']}, client {out['client']})")
    for r in out["slots"]:
        print(f"  {r['id']} {r['t0']}-{r['t1']} {r['kind']} '{(r.get('label') or '')[:40]}': {r['status']}, "
              f"{len(r['candidates'])} candidates, {r['options_now']} options now" + (f"  ({r['reason'][:90]})" if r.get("reason") else ""))
        for c in r["candidates"][:a.show]:
            print(f"      {c['id']:<28} {c['type']:<6} {c['text'].split(':', 1)[-1][:70].strip()}")
    m = out["music"]
    print(f"  music: {m.get('status')} ({m['sound']['why']})" + "".join(f"\n      {c['id']}  {c['name']}" for c in m["candidates"][:a.show]))
    for f in out["flags"]:
        print("  FLAG", f)


def cmd_pixels(a):
    from . import pixels
    n = pixels.build(Store(a.client).assets(list(pixels.TYPES)), log)
    print(f"pixels: embedded {n} new pictures / clips")


def cmd_meaning(a):
    from . import meaning
    if a.action == "skeleton":
        out = meaning.skeleton(a.where)
        print(f"wrote {meaning.path_for(a.where)}: {len(out['slots'])} slots to fill (topic, means, role, feeling, show, not, named)")
        return
    probs = meaning.check(meaning.load(a.where))
    if a.json:
        print(json.dumps({"ok": not probs, "problems": probs}, indent=1, ensure_ascii=False))
    else:
        print("OK: every slot is briefed by meaning" if not probs else "\n".join(["NOT READY:"] + [f"  - {x}" for x in probs]))
    sys.exit(0 if not probs else 1)


def cmd_apply(a):
    from . import suggest
    rep = suggest.apply(a.project, json.load(open(a.picks)), client=a.client, style=a.style)
    print(json.dumps(rep, indent=1, ensure_ascii=False))


def cmd_music(a):
    from . import suggest
    print(json.dumps(suggest.music(a.project, client=a.client, mood=a.mood), indent=1, ensure_ascii=False))


def cmd_client(a):
    s = Store(a.id)
    if a.commercial_only is not None:
        s.set("commercial_only", a.commercial_only == "true")
    if a.exclude:
        s.exclude(a.exclude, a.why or "")
    print(json.dumps({"client": s.client, "settings": s.settings(), "exclusions": sorted(s.exclusions())}, indent=1))


def cmd_harvest(a):
    from . import feedback
    if a.all:
        reps = feedback.harvest_all(os.path.join(os.environ.get("STUDIO_HOME") or f"{paths.ROOT}/.studio-data", "projects"), dry_run=a.dry_run)
    elif a.project:
        reps = [feedback.harvest(a.project, client=a.client, dry_run=a.dry_run)]
    else:
        print(json.dumps(feedback.scores(a.client or "default"), indent=1)); return
    for r in reps:
        n = {}
        for x in r["rows"]: n[x["outcome"]] = n.get(x["outcome"], 0) + 1
        print(f"{r['project']} (video {r['video']}, client {r['client']}): {r['status']}"
              + (f"  {r.get('reason')}" if r.get("reason") else "") + "".join(f"  {k} {v}" for k, v in sorted(n.items()))
              + (" (dry run, nothing written)" if a.dry_run and r["rows"] else ""))
        for x in r["rows"] if a.show else []:
            print(f"    {x['slot']:<5} {x['outcome']:<10} {x['id']}")


def cmd_model(a):
    from huggingface_hub import hf_hub_download
    repo = {"multilingual-e5-small": "Xenova/multilingual-e5-small",
            "paraphrase-multilingual-MiniLM-L12-v2": "Xenova/paraphrase-multilingual-MiniLM-L12-v2",
            "bge-m3": "Xenova/bge-m3"}[a.name]
    for f in ("onnx/model_quantized.onnx", "tokenizer.json", "config.json"):
        print(hf_hub_download(repo, f, local_dir=f"{paths.MODELS}/{a.name}"))


def cmd_hooks(a):
    """Proven hook templates for an idea, by what they do (the text hook formats or a library angle). Retrieval only."""
    from . import hooks
    r = hooks.search(a.idea, a.format, k=a.k, short=a.short)
    if a.json:
        return print(json.dumps(r, indent=1, ensure_ascii=False))
    for x in r["results"]:
        v = f"{x['views']:,} views" if x.get("views") else ""
        print(f"{x['id']}  {x['template']}\n      e.g. {x['example'] or '-'}\n      {', '.join(x['angles'])}. {x['when']} {v}")


def cmd_tiles(a):
    from . import tiles
    probs = tiles.audit(a.project)
    print("OK: every picture inside the graphics is its own, real one" if not probs else
          "\n".join(["NOT READY: pictures inside the graphics"] + [f"  - {x}" for x in probs]))
    sys.exit(0 if not probs else 1)


def cmd_hookcheck(a):
    from . import hookcheck
    r = hookcheck.check(a.project)
    print(json.dumps(r, indent=1, ensure_ascii=False)) if a.json else hookcheck.show(r)
    sys.exit(0 if r["status"] != "FAIL" else 1)


def main():
    p = argparse.ArgumentParser(prog="brain")
    sub = p.add_subparsers(dest="cmd", required=True)
    for n in ("index", "stats", "search"):
        q = sub.add_parser(n); q.add_argument("--client", default="default"); q.add_argument("--model", default=paths.DEFAULT_MODEL)
        if n == "index": q.add_argument("--broll")
        if n == "search":
            q.add_argument("line", nargs="?"); q.add_argument("--style", required=True)
            q.add_argument("--prev"); q.add_argument("--next"); q.add_argument("--topic"); q.add_argument("--purpose")
            q.add_argument("--slot"); q.add_argument("--t0", type=float); q.add_argument("--t1", type=float); q.add_argument("--orientation", choices=["horizontal", "vertical", "square"])
            q.add_argument("--types"); q.add_argument("--len", type=float); q.add_argument("--k", type=int, default=5)
            q.add_argument("--project"); q.add_argument("--avoid"); q.add_argument("--json", action="store_true")
            q.add_argument("--keyword-only", action="store_true")
            q.add_argument("--meaning", help="meaning.json (with --slot): search by what the line means")
    for n in ("suggest", "apply", "music"):
        q = sub.add_parser(n); q.add_argument("project"); q.add_argument("--client", default="default"); q.add_argument("--style")
        if n == "suggest": q.add_argument("--k", type=int, default=10); q.add_argument("--show", type=int, default=3); q.add_argument("--json", action="store_true"); q.add_argument("--no-meaning", action="store_true", help="old keyword+context search (evaluation only)")
        if n in ("suggest", "music"): q.add_argument("--mood")
        if n == "apply": q.add_argument("--picks", required=True)
    q = sub.add_parser("pixels"); q.add_argument("--client", default="default")
    q = sub.add_parser("meaning"); q.add_argument("action", choices=["skeleton", "check"]); q.add_argument("where", help="project dir, W dir or meaning.json")
    q.add_argument("--json", action="store_true")
    q = sub.add_parser("client"); q.add_argument("id"); q.add_argument("--commercial-only", choices=["true", "false"]); q.add_argument("--exclude"); q.add_argument("--why")
    q = sub.add_parser("model"); q.add_argument("name")
    q = sub.add_parser("harvest"); q.add_argument("project", nargs="?"); q.add_argument("--client"); q.add_argument("--all", action="store_true")
    q.add_argument("--dry-run", action="store_true"); q.add_argument("--show", action="store_true")
    q = sub.add_parser("hooks"); q.add_argument("idea"); q.add_argument("--format"); q.add_argument("--k", type=int, default=8)
    q.add_argument("--short", action="store_true"); q.add_argument("--json", action="store_true")
    q = sub.add_parser("hookcheck"); q.add_argument("project"); q.add_argument("--json", action="store_true")
    q = sub.add_parser("tiles"); q.add_argument("project")
    a = p.parse_args()
    {"index": cmd_index, "stats": cmd_stats, "search": cmd_search, "client": cmd_client, "model": cmd_model,
     "suggest": cmd_suggest, "apply": cmd_apply, "music": cmd_music, "harvest": cmd_harvest,
     "hooks": cmd_hooks, "hookcheck": cmd_hookcheck, "meaning": cmd_meaning, "pixels": cmd_pixels, "tiles": cmd_tiles}[a.cmd](a)


if __name__ == "__main__":
    main()
