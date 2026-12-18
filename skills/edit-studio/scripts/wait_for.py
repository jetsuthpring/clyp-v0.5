#!/usr/bin/env python3
"""wait_for.py   Claude runs this in the BACKGROUND after handing a stage to the user. It uses nothing while it waits.

Blocks until the app hands work back (you pressed Next, sent notes, approved, added a video, asked for a carousel...),
then prints each new handoff with that project's brief and exits, which wakes Claude up.
While it waits it writes $STUDIO_HOME/listening.json so the app can show "Claude is connected".
Each press is delivered once: the cursor ($STUDIO_HOME/.cursor) is read and moved under a lock, so running it again, or in two
chats at once, never hands the same press to two sessions. The queue is split on "\\n" only (the app escapes U+2028, U+2029 and
U+0085 inside a line), and a line that isn't valid JSON is skipped with a note instead of jamming the queue. If handoff.jsonl
is emptied, edited or replaced, the presses after the last one delivered (remembered in .cursor.last) still come through.
  --any-time   also return immediately if there is unread work (the default)      --timeout <hours>  give up after (default 8)"""
import atexit, fcntl, hashlib, json, os, signal, subprocess, sys, time
HOME = os.path.expanduser(os.environ.get("STUDIO_HOME", "~/edit-studio")); Q = f"{HOME}/handoff.jsonl"; CUR = f"{HOME}/.cursor"
LOCK, LST, LAST = f"{HOME}/.cursor.lock", f"{HOME}/listening.json", f"{HOME}/.cursor.last"
HERE = os.path.dirname(os.path.abspath(__file__))
if any(a in ("-h", "--help") for a in sys.argv[1:]): print(__doc__ or "wait_for.py [--timeout HOURS]: waits for the creator's next press in Clyp"); sys.exit(0)
timeout = float(sys.argv[sys.argv.index("--timeout") + 1]) * 3600 if "--timeout" in sys.argv else 8 * 3600
os.makedirs(HOME, exist_ok=True)
try: sys.stdout.reconfigure(encoding="utf-8", errors="replace")      # emoji in a press must never crash the listener
except AttributeError: pass

def locked(fn):
    """Run fn while holding the queue lock (every listener uses it to read and move the cursor)."""
    with open(LOCK, "a") as lk:
        fcntl.flock(lk, fcntl.LOCK_EX)
        try: return fn()
        finally: fcntl.flock(lk, fcntl.LOCK_UN)
def lines():
    """The queue's finished lines, split on "\\n" only and counted the way the app counts them (empty lines dropped).
    A line still being written (no newline yet) waits for the next look."""
    try: data = open(Q, encoding="utf-8", errors="replace").read()
    except OSError: return []
    return [x for x in data[:data.rfind("\n") + 1].split("\n") if x]
def cursor():
    try: return int(open(CUR).read().strip() or 0)
    except (OSError, ValueError): return 0
sig = lambda x: hashlib.sha1(x.encode("utf-8", "replace")).hexdigest()[:16]
def start(L, seen):
    """Where the unread part of the queue L begins. Normally the cursor (.cursor: a line count, which the app reads too). If the
    queue was emptied, edited or replaced since, the line after the last press delivered (.cursor.last = "<count> <its fingerprint>"),
    or the whole queue when that press isn't in it any more. A cursor moved by anything else (an older wait_for, by hand) is trusted."""
    try: n, last = open(LAST).read().split()
    except (OSError, ValueError): n, last = "", ""
    if seen and n == str(seen) and not (seen <= len(L) and sig(L[seen - 1]) == last):
        at = [i for i, x in enumerate(L) if sig(x) == last]
        return min(at, key=lambda i: abs(i - seen)) + 1 if at else 0
    return seen if seen <= len(L) else 0
def claim():
    """Take every line no listener has taken yet and move the cursor past them (call under the lock)."""
    L, seen = lines(), cursor(); s = start(L, seen)
    if s < len(L) or len(L) != seen:
        open(CUR + ".tmp", "w").write(str(len(L))); os.replace(CUR + ".tmp", CUR)
        open(LAST + ".tmp", "w").write("%d %s" % (len(L), sig(L[-1]) if L else "-")); os.replace(LAST + ".tmp", LAST)
    return L[s:]
def pending():
    """A cheap look without the lock: anything new, or a queue that shrank (so the cursor is put right)?"""
    L, seen = lines(), cursor(); return start(L, seen) < len(L) or len(L) < seen

def alive(pid):
    try: os.kill(int(pid), 0); return True
    except PermissionError: return True
    except (OSError, ValueError, TypeError): return False
def listeners(change):
    """listening.json lists every live listener; "pid" is one of them (what the app checks)."""
    try: cur = json.load(open(LST))
    except (OSError, ValueError): cur = {}
    pids = [p for p in (cur.get("pids") or ([cur["pid"]] if cur.get("pid") else [])) if alive(p)]
    pids = change(pids)
    if pids: json.dump({"pid": pids[-1], "since": cur.get("since") if cur.get("pid") in pids else time.time(), "pids": pids}, open(LST + ".tmp", "w")); os.replace(LST + ".tmp", LST)
    elif os.path.exists(LST): os.remove(LST)
me = os.getpid()
locked(lambda: listeners(lambda p: [x for x in p if x != me] + [me]))
atexit.register(lambda: locked(lambda: listeners(lambda p: [x for x in p if x != me])))
for sg in (signal.SIGTERM, signal.SIGHUP): signal.signal(sg, lambda *a: sys.exit(143))   # stopped: still take our name off listening.json

t0 = time.time()
while True:
    if pending():
        time.sleep(1.5)                                     # let a burst of clicks (batch "Next" on several videos) arrive together
        new, bad = [], []
        for x in locked(claim):
            try: h = json.loads(x); (new if isinstance(h, dict) else bad).append(h if isinstance(h, dict) else x)
            except ValueError: bad.append(x)
        for x in bad: sys.stderr.write("skipped a line in handoff.jsonl that isn't a press: %r\n" % x[:200])
        if new:                                             # (if another listener took them first, keep waiting)
            print(f"{len(new)} handoff(s) from the Studio app:\n")
            for h in new: print(json.dumps(h, ensure_ascii=False))
            if bad: print(f"\n({len(bad)} unreadable line(s) in the queue were skipped)")
            for pid in dict.fromkeys(h["project"] for h in new if isinstance(h.get("project"), str) and h["project"]):
                print("\n" + subprocess.run([sys.executable, f"{HERE}/studio_state.py", pid, "brief"], capture_output=True, encoding="utf-8", errors="replace",
                                            env=dict(os.environ, PYTHONIOENCODING="utf-8")).stdout)
            sys.exit(0)
    if time.time() - t0 > timeout: print("timed out: nothing from the app"); sys.exit(3)
    time.sleep(1)
