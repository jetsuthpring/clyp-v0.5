#!/usr/bin/env python3
"""edit_check.py <project> [<edit-id> ...] [--json]    Does the render's own list of what is on screen show each direct edit?
For `move`, `remove` and `caption-text`: compares the edit with review/events.json, which the build wrote (a trial version: review/events_<id>.json). An edit counts only if the record is newer than the edit and shows it at both ends:
a move has two ends, so a graphic that arrives on time and still leaves early is not done. Times are "seen" when the build gives it (what is really on screen, a close-up on top taken off), else t0 and t1.
  ok    the render's events show it
  warn  they don't, or the render is older than the edit: look at the frames, finish it, or answer --status failed with what did land
  skip  nothing to compare it with (other kinds of edit, or this template doesn't list that thing): look at the frames yourself
studio_state.py edit-done runs this before it marks an edit done and refuses on a warn; studio_qa.py runs it on every sent edit, so the warning is in studio_finish.py's output. Exit 0 = no warn, 1 = at least one warn, 2 = couldn't run.
Needs only python3."""
import datetime, json, os, re, sys
HOME = os.path.expanduser(os.environ.get("STUDIO_HOME", "~/edit-studio"))
TOL = 0.2                                                                 # seconds: an end within this of the edit counts as on it (a frame snap, a word it landed on)
VISUAL = ("graphic", "animation", "panel", "image", "broll", "b-roll", "screenshot", "insert", "definition", "logo", "card", "headline", "hook", "section", "bar")
COVER = ("graphic", "animation", "broll", "b-roll", "screenshot", "card", "insert")      # full blocks: a later one drawn over a moved one can hide its end. Pictures sit side by side
WORDY = ("caption", "headline", "hook", "section", "bar", "card", "text", "graphic", "animation", "definition", "voice note")
def rd(f, d=None):
    try: return json.load(open(f, encoding="utf-8"))
    except (OSError, ValueError): return d
def num(x, d=None):
    try: v = float(x); return v if v == v else d
    except (TypeError, ValueError): return d
def stamp(s):
    try: return datetime.datetime.fromisoformat(str(s).replace("Z", "+00:00")).timestamp()
    except ValueError: return None
def mmss(t): t = max(0, num(t, 0)); return f"{int(t // 60)}:{t % 60:05.2f}"
def plain(s): return " ".join(re.sub(r"[^\w']+", " ", str(s or "").replace("\n", " ")).casefold().split())
def span(e):
    """When an event is on screen: "seen" when the build gives it. None = hidden the whole time."""
    s = e.get("seen")
    if isinstance(s, list): return (num(s[0], 0), num(s[1], 0)) if len(s) == 2 else None
    a = num(e.get("t0"))
    return None if a is None else (a, num(e.get("t1"), a + 0.3))
def events(P, version=None):
    """The render's events and when they were written."""
    f = f"{P}/review/events_{version}.json" if version and version != "main" else f"{P}/review/events.json"
    ev = rd(f); ev = ev.get("events") if isinstance(ev, dict) else ev
    return ([e for e in ev if isinstance(e, dict)], os.path.getmtime(f)) if isinstance(ev, list) else (None, 0)
def kind_of(x):
    f = x.get("from") if isinstance(x.get("from"), dict) else {}; m = re.match(r"([a-z][a-z -]*?)-\d", str(x.get("target") or ""))
    return f.get("type") or (m and m[1])
def was(x):
    f = x.get("from") if isinstance(x.get("from"), dict) else {}
    a = num(f.get("t0"), num(x.get("t"))); return a, num(f.get("t1"), num(x.get("t1")))
def check(P, x, EV=None):
    """(state, words) for one edit."""
    k = x.get("kind"); i = x.get("id")
    if k not in ("move", "remove", "caption-text"): return "skip", f"edit {i} ({k}): not something the events can show: look at the frames"
    ev, when = EV if EV else events(P, x.get("version"))
    if ev is None: return "skip", f"edit {i} ({k}): no review/events.json to check it against: look at the frames"
    sent = stamp(x.get("sentAt") or x.get("at"))
    if sent and when and when < sent: return "warn", f"edit {i} ({k}): review/events.json was written before this edit was sent, so nothing shows it landed. Build, copy the new events (studio_finish.py --events) and check again"
    ty = kind_of(x); t0, t1 = was(x)
    if k == "move":
        to = x.get("to") if isinstance(x.get("to"), dict) else {}; a, b = num(to.get("t0")), num(to.get("t1"))
        if a is None or b is None: return "skip", f"edit {i} (move): no new times in the edit"
        pool = [e for e in ev if e.get("type") == ty] or ([e for e in ev if e.get("type") in VISUAL] if ty in VISUAL or not ty else [])
        pool = [e for e in pool if e.get("layout") is None or e.get("type") == ty]
        if not pool: return "skip", f"edit {i} (move): this template's events don't list that thing: look at the frames"
        seen = [(e, span(e)) for e in pool]; vis = [(e, s) for e, s in seen if s]
        if not vis: return "warn", f"edit {i} (move): asked for {mmss(a)}-{mmss(b)}, but the render's events show it hidden the whole time"
        e, (c, d) = min(vis, key=lambda p: abs(p[1][0] - a) + abs(p[1][1] - b))
        if abs(c - a) <= TOL and abs(d - b) <= TOL:
            over = [o for o in ev if o is not e and o.get("type") in COVER and not o.get("layout") and span(o) and c + TOL < span(o)[0] < d - TOL]
            if over and e.get("type") in COVER: return "skip", f"edit {i} (move): {e.get('type')} {mmss(c)}-{mmss(d)} is in the render's events, but {over[0].get('type')} from {mmss(span(over[0])[0])} overlaps it, and a later block can draw on top: look at the frames at {mmss(span(over[0])[0])}"
            return "ok", f"edit {i} (move): {e.get('type')} {mmss(c)}-{mmss(d)}"
        off = ([f"the start is {abs(c - a):.2f} s {'late' if c > a else 'early'}"] if abs(c - a) > TOL else []) + ([f"the end is {abs(d - b):.2f} s {'late' if d > b else 'early'}"] if abs(d - b) > TOL else [])
        return "warn", f"edit {i} (move): asked for {mmss(a)}-{mmss(b)}, the render's events show {e.get('type')} {mmss(c)}-{mmss(d)}: {' and '.join(off)}. Something may cover it or set its end (a close-up on top, the next block)"
    if k == "remove":
        if t0 is None: return "skip", f"edit {i} (remove): no time in the edit"
        if ty and not any(e.get("type") == ty for e in ev): return "skip", f"edit {i} (remove): this template's events don't list that thing: look at the frames"
        hit = []
        for e in ev:
            if ty and e.get("type") != ty: continue
            a, b = num(e.get("t0"), -9), num(e.get("t1"), -9); o = min(b, t1 if t1 is not None else t0 + 0.3) - max(a, t0)
            if abs(a - t0) < 0.1 or o > 0.6 * max(b - a, (t1 or t0 + 0.3) - t0, 0.01): hit.append(e)
        if hit: return "warn", f"edit {i} (remove): the render's events still list {hit[0].get('type')} {mmss(hit[0].get('t0'))}-{mmss(hit[0].get('t1'))} \"{str(hit[0].get('text') or '')[:50]}\""
        return ("ok", f"edit {i} (remove): gone from the render's events") if ty else ("skip", f"edit {i} (remove): can't tell what was removed: look at the frames")
    want = plain(x.get("to"))
    if t0 is None or not want: return "skip", f"edit {i} (caption-text): nothing to compare"
    end = t1 if t1 is not None else t0 + 0.3
    near = [e for e in ev if e.get("type") in WORDY and num(e.get("t0"), -9) < end + 0.1 and num(e.get("t1"), -9) > t0 - 0.1 and (not ty or e.get("type") == ty)]
    if not near: return "skip", f"edit {i} (caption-text): this template's events don't list those words: look at the frames"
    got = plain(" ".join(str(e.get("words") or e.get("text") or "") for e in sorted(near, key=lambda e: num(e.get("t0"), 0))))
    if want in got: return "ok", f"edit {i} (caption-text): the render's events read \"{want}\""
    return "warn", f"edit {i} (caption-text): asked for \"{x.get('to')}\", the render's events read \"{got[:80]}\""
def items(P):
    ej = rd(f"{P}/edits.json", {}); L = ej if isinstance(ej, list) else ej.get("items") if isinstance(ej, dict) else []
    return [x for x in L if isinstance(x, dict)] if isinstance(L, list) else []
def check_all(P, ids=None, statuses=("sent",)):
    """[(id, state, words)] for the given ids, or every edit in those statuses. One already answered with --checked was looked at by hand: not raised again."""
    L = [x for x in items(P) if (str(x.get("id")) in ids if ids else x.get("status") in statuses and not x.get("checked"))]
    return [(x.get("id"), *check(P, x)) for x in L]
if __name__ == "__main__":
    a = sys.argv[1:]
    if not a or a[0] in ("-h", "--help"): print(__doc__); sys.exit(0 if a else 2)
    P = os.path.abspath(a[0]) if os.path.isfile(os.path.join(a[0], "project.json")) else os.path.join(HOME, "projects", a[0])
    if not os.path.isfile(f"{P}/project.json"): print("not a Studio project folder or id: " + a[0]); sys.exit(2)
    ids = [x for x in a[1:] if not x.startswith("--")]; R = check_all(P, ids or None, ("sent", "done"))
    if "--json" in a: print(json.dumps([{"id": i, "state": s, "detail": w} for i, s, w in R], indent=1))
    else:
        for i, s, w in R: print(f"{s.upper()}: {w}")
    sys.exit(1 if any(s == "warn" for _, s, _w in R) else 0)
