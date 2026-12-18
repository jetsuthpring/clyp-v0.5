"""Client learning: what the creator did with the options asset search added, read back from the Studio's own files
(all read only) into THAT client's database. It nudges that client's rankings and nobody else's.

  harvest(project)   once the creator has pressed Next on Visuals (state.json stages.visuals == "done"), for every slot
                     that holds one of our options (`source: "AURAi asset search"`):
                       the option on screen is ours                -> accepted   (+1, and counted as used for freshness)
                       ...and the creator swapped in their own media -> replaced  (-1)
                       ...and the creator removed the slot         -> rejected   (-1)
                       every other option of ours in that slot     -> not_chosen (-0.25)
                     "On screen" = choices.visuals[slot], else the slot's pick. Own media = choices.slotMedia (not `off`)
                     or a sent/done `slot-media` edit; removed = choices.slotsRemoved or a sent/done `slot-remove` edit.
                     Pending edits are ignored: the creator can still undo them.

Rules:
- Only assets we offered get feedback; the style's own options are the style's business.
- A project's feedback goes to the client its options were checked for (recorded by apply), never another; a project
  applied under two clients is refused.
- A new version (`versionOf`) is the same video: its decisions replace the earlier version's, never add to them.
- Feedback only ever nudges ranking (search clamps the sum to +/-3, at most +/-10% of a score). It never hides an asset:
  only an explicit `client <id> --exclude` does.
"""
import json, os

from . import options
from .store import Store

WEIGHTS = {"accepted": 1.0, "replaced": -1.0, "rejected": -1.0, "not_chosen": -0.25}


def _rd(f, d=None):
    try:
        return json.load(open(f, encoding="utf-8"))
    except (OSError, ValueError):
        return d


def video_id(project):
    """The original video a project is a version of (follows versionOf through the projects folder)."""
    p = _rd(f"{project}/project.json", {}) or {}
    vid, seen, base = p.get("id") or os.path.basename(project.rstrip("/")), set(), os.path.dirname(project.rstrip("/"))
    while p.get("versionOf") and p["versionOf"] not in seen:
        seen.add(vid); vid = p["versionOf"]
        p = _rd(f"{base}/{vid}/project.json", {}) or {}
    return vid


def project_client(project):
    """The client(s) asset search checked this project's options for."""
    sg = _rd(f"{project}/work/asset-suggestions.json", {}) or {}
    cl = {r.get("client") for r in sg.get("applied") or [] if r.get("added")} - {None}
    return cl or ({sg["client"]} if sg.get("client") else set())


def decisions(project):
    """[(slot id, asset id, outcome)] from the project's files, or (None, reason) when it isn't ready."""
    st = _rd(f"{project}/state.json", {}) or {}
    if (st.get("stages") or {}).get("visuals") != "done":
        return None, f"visuals stage is '{(st.get('stages') or {}).get('visuals', 'missing')}', not done: the creator hasn't decided yet"
    vis = _rd(f"{project}/visuals.json", {}) or {}
    C = _rd(f"{project}/choices.json", {}) or {}
    edits = [e for e in (_rd(f"{project}/edits.json", {}) or {}).get("items") or [] if isinstance(e, dict) and e.get("status") in ("sent", "done")]
    removed = set(C.get("slotsRemoved") or []) | {e.get("target") for e in edits if e.get("kind") == "slot-remove"}
    own = {k for k, v in (C.get("slotMedia") or {}).items() if isinstance(v, dict) and not v.get("off")} | \
          {e.get("target") for e in edits if e.get("kind") == "slot-media"}
    out = []
    for sl in vis.get("slots") or []:
        if not isinstance(sl, dict):
            continue
        opts = sl.get("options") or []
        ours = [(n, o["asset"]) for n, o in enumerate(opts) if isinstance(o, dict) and o.get("source") == options.SOURCE and o.get("asset")]
        if not ours:
            continue
        sid = sl.get("id")
        shown = (C.get("visuals") or {}).get(sid, sl.get("pick", 0))
        shown = shown if isinstance(shown, int) and 0 <= shown < len(opts) else None
        on_screen = "rejected" if sid in removed else "replaced" if sid in own else "accepted"
        for n, i in ours:
            out.append((sid, i, on_screen if n == shown else "not_chosen"))
    return out, ""


def harvest(project, client=None, dry_run=False):
    project = os.path.abspath(project)
    rep = {"project": os.path.basename(project), "video": video_id(project), "client": None, "status": "", "rows": [], "skipped": []}
    cl = project_client(project)
    if not cl:
        rep["status"] = "NOTHING"; rep["reason"] = "asset search added nothing to this project"; return rep
    if len(cl) > 1:
        rep["status"] = "REFUSED"; rep["reason"] = f"options were added under more than one client ({', '.join(sorted(cl))})"; return rep
    rec = cl.pop()
    if client and client != rec:
        rep["status"] = "REFUSED"; rep["reason"] = f"this project's options were checked for client '{rec}', not '{client}'"; return rep
    rows, why = decisions(project)
    if rows is None:
        rep["status"] = "NOT_READY"; rep["reason"] = why; return rep
    s = Store(rec); rep["client"] = s.client
    style = (_rd(f"{project}/choices.json", {}) or {}).get("style")
    keep = []
    for sid, i, outcome in rows:
        if not s.get(i):   # gone from the index, or not visible to this client: never written
            rep["skipped"].append({"slot": sid, "id": i, "why": "not an asset this client can see"}); continue
        keep.append({"id": i, "project": rep["video"], "slot": sid, "style": style, "outcome": outcome, "source": f"harvest:{rep['project']}"})
    rep["rows"] = keep
    if not dry_run:
        s.replace_feedback(rep["video"], keep)
        s.set_usage(rep["video"], {r["id"] for r in keep if r["outcome"] == "accepted"})
    rep["status"] = "OK" if keep else "NOTHING"
    return rep


def harvest_all(projects_dir, dry_run=False):
    """Every project asset search touched, oldest first, so a later version's decisions win."""
    ps = [f"{projects_dir}/{d}" for d in os.listdir(projects_dir) if os.path.isfile(f"{projects_dir}/{d}/work/asset-suggestions.json")]
    meta = {p: _rd(f"{p}/project.json", {}) or {} for p in ps}
    ps.sort(key=lambda p: (meta[p].get("created") or "", 1 if meta[p].get("versionOf") else 0, p))
    return [harvest(p, dry_run=dry_run) for p in ps]


def scores(client="default"):
    s = Store(client)
    return {"client": s.client, "scores": dict(sorted(s.feedback_scores().items(), key=lambda x: -x[1]))}
