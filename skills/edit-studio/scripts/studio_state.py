#!/usr/bin/env python3
"""Claude's side of the Studio handshake.

  studio_state.py new <video> [<video> ...] [--title "T"]     add videos as Studio projects (several = one batch); prints the ids
  studio_state.py <project> set <stage> <status> [--message "..."] [--fix "..."] [--pct P] [--eta SECONDS] [--force]
        status: waiting | working | ready | done | chat | failed
        ready  = the user's move (the app shows the stage);  working = Claude is on it (the app shows a spinner + message;
                 --pct 0-100 and --eta seconds show a progress bar: state.json "progress", cleared when the stage stops working)
        chat   = Claude is asking the creator something in the Claude chat (the app says so on that stage)
        failed = it broke: --message says what happened in plain words, --fix one short thing the creator can do
        A stage becoming ready (or preview done, a question in the chat, a failure) posts a macOS notification (at most one
        per video every 45 s and one every 20 s overall; the preview, questions and failures always) unless config.json "notify" is false. Faces done automatically (faces.json "auto": one person on
        camera) stays done when set ready again, unless --force. Stage "-" changes only the message / progress.
  studio_state.py <project> history add [<video>] [--label vN] [--change "..."] ...   keep a preview version in preview.json
        "history" (the app shows v1, v2 ... and plays them). No <video>: copies the current preview to review/preview_<label>.mp4
        and takes its "changes". studio_state.py <project> history   lists them.
  studio_state.py <project> reply <note-id> [<note-id> ...] --reply "TEXT" [--status done|open]
        Claude's answer to a review note: sets its status (done unless --status open), "reply" and "repliedAt" (UTC, ms, Z),
        under <project>/notes.json.lock (the app's notes save takes the same lock). Never hand-edit notes.json; updatedAt
        is the creator's and is left alone.
  studio_state.py <project> edit-done <edit-id> [<edit-id> ...] --reply "TEXT" [--status done|failed] [--checked "TEXT"]
        Claude's answer to a direct edit (the brief's DIRECT EDITS): sets its status (done unless --status failed), "reply" and
        "repliedAt", under <project>/edits.json.lock (the app takes the same lock). Never hand-edit edits.json. A stretch or edit
        that can't be honoured gets --status failed with a plain reason in --reply; the creator sees it on that edit. An edit only partly done is --status failed too, saying what did land.
        Before done, edit_check.py compares a move, remove or caption-text with the render's own review/events.json. If they don't agree nothing is changed and it exits 3: look at the frames, finish the edit or answer it
        --status failed. Only when the frames prove the edit is there: --checked "what you looked at", kept on the edit.
  studio_state.py <project> brief      everything the user decided, in words, with defaults filled in (read this before each stage)
  studio_state.py <project> show       the raw state
  studio_state.py list                 every project and its stages
  studio_state.py keepalive [minutes]  run in the BACKGROUND during long builds: keeps the app showing "Claude is working"
<project> is an id or a path; it must be a Studio project (a folder with project.json). Stages: style cut hook look visuals faces preview more.
state.json is changed under <project>/state.json.lock, notes.json under <project>/notes.json.lock and edits.json under <project>/edits.json.lock (shared with the app). STUDIO_STATE_NO_BEAT=1 in the environment: a script's
change, so claude.json (Claude's heartbeat and current video) is left alone."""
import json, math, os, stat, sys, time, re, shutil, subprocess
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import edit_check, kit_sound
HOME = os.path.expanduser(os.environ.get("STUDIO_HOME", "~/edit-studio")); PROJ = f"{HOME}/projects"
CAT = json.load(open(os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "catalog", "catalog.json")))
_al = os.path.expanduser(os.environ.get("STUDIO_HOME", "~/edit-studio")) + "/aliases.json"   # optional: this computer's own skill names per style
try: _AD = json.load(open(_al)) if os.path.exists(_al) else {}
except (OSError, ValueError): _AD = {}
_AD = _AD if isinstance(_AD, dict) else {}
for _s in CAT["styles"]:
    _v = _AD.get(_s["id"], []); _s["aliases"] = (_s.get("aliases") or []) + ([_v] if isinstance(_v, str) else [x for x in _v if isinstance(x, str)] if isinstance(_v, list) else [])
STAGES = ["style", "cut", "hook", "look", "visuals", "faces", "preview", "more"]; STATUSES = ["waiting", "working", "ready", "done", "chat", "failed"]
PROFILE = os.path.expanduser("~/.claude/creator-profile/profile.json")
rd = lambda f, d=None: json.load(open(f, encoding="utf-8")) if os.path.exists(f) else d
def wr(f, o):
    t = f"{f}.{os.getpid()}.tmp"                                            # a temp name of our own: the app may be writing the same file
    with open(t, "w", encoding="utf-8") as h: json.dump(o, h, indent=1, ensure_ascii=False)
    os.replace(t, f)
def utc(t=None):
    """An ISO time in UTC with Z (what the app writes: new Date().toISOString())."""
    t = time.time() if t is None else t; return time.strftime("%Y-%m-%dT%H:%M:%S", time.gmtime(t)) + ".%03dZ" % (int(t * 1000) % 1000)
class Lock:
    """<file>.lock around a read-modify-write of <file> (state.json, notes.json: the app's server takes the same lock): made
    exclusively, holding "<pid> <unix seconds>"; retried every 25 ms for up to 2 s, then we go ahead anyway (never hang); our
    own lock is removed afterwards, and only ours: the one still holding exactly what we wrote (on exFAT a file's inode number
    changes once it is closed, so it can't tell). Stale (left by a writer that died): older than 5 s by the time in it or the
    file's own time, whichever is older, dated more than 5 s ahead, or not a plain file (a symlink); it is moved aside, checked
    again and removed (put back if a fresh one slipped in)."""
    def __init__(self, f): self.f, self.mine, self.token = f + ".lock", False, None
    @staticmethod
    def stale(s, f):
        if not stat.S_ISREG(s.st_mode): return True                                 # not a lock this rule makes
        born = s.st_mtime
        try:
            c = float(open(f).read().split()[1])
            if math.isfinite(c): born = min(born, c)                                # a time in ms (far ahead) or junk: the file's own time
        except (OSError, IndexError, ValueError): pass
        now = time.time(); return now - born > 5 or born - now > 5
    def __enter__(self):
        end = time.time() + 2
        while True:
            try:
                fd = os.open(self.f, os.O_CREAT | os.O_EXCL | os.O_WRONLY, 0o644)
                tok = "%d %d" % (os.getpid(), int(time.time()))
                with os.fdopen(fd, "w") as h: h.write(tok)
                self.mine, self.token = True, tok; return self
            except FileExistsError:
                try: s = os.lstat(self.f)
                except FileNotFoundError: continue                                  # it went away meanwhile: try again now
                except OSError: return self
                if stat.S_ISDIR(s.st_mode): return self                             # a folder in the way: no lock possible here, go ahead
                if Lock.stale(s, self.f):
                    aside = f"{self.f}.stale.{os.getpid()}"
                    try: os.rename(self.f, aside)                                   # only one writer can move it: no two clear the same lock
                    except FileNotFoundError: continue
                    except OSError: return self
                    try:
                        if not Lock.stale(os.lstat(aside), aside):                  # a fresh lock took its place first: put it back
                            try: os.link(aside, self.f)
                            except FileExistsError: pass
                            except OSError:                                         # no hard links here (exFAT): by name, if still free
                                if not os.path.lexists(self.f): os.rename(aside, self.f); continue
                    except OSError: pass
                    try: os.remove(aside)
                    except OSError: pass
                    continue
            except OSError: return self                                             # can't make a lock here at all: go ahead
            if time.time() >= end:                                                  # held too long: go ahead rather than hang
                print("lock still held after 2 s, going ahead: " + self.f, file=sys.stderr); return self
            time.sleep(0.025)
    def __exit__(self, *a):
        if self.mine:
            try:
                if stat.S_ISREG(os.lstat(self.f).st_mode) and open(self.f).read() == self.token: os.remove(self.f)   # only our own
            except OSError: pass
def pdir(x): return os.path.abspath(x) if os.path.isdir(x) else f"{PROJ}/{x}"
def beat(P=None, status=None, msg=None):
    """Heartbeat for the app's "Claude is working" light, plus which video Claude is on (the app shows the others as queued behind it).
    Off when STUDIO_STATE_NO_BEAT is set: a script (studio_prep.py) changing a stage is not Claude working."""
    if os.environ.get("STUDIO_STATE_NO_BEAT"): return
    os.makedirs(HOME, exist_ok=True); c = rd(f"{HOME}/claude.json", {}) or {}; out = {"at": time.time(), "pid": os.getppid()}
    if P and status == "working": out.update(project=os.path.basename(P), message=msg or "", since=time.time())
    elif c.get("project") and not (P and os.path.basename(P) == c["project"]): out.update({k: c[k] for k in ("project", "message", "since") if k in c})
    wr(f"{HOME}/claude.json", out)
def num(x, d=0.0):
    try: x = float(x); return x if math.isfinite(x) else d
    except (TypeError, ValueError): return d
def fmt(t): t = max(0, num(t)); return f"{int(t // 60)}:{t % 60:04.1f}"           # a missing or odd time reads 0:00.0, never a crash

def new(paths, title=None):
    paths = [os.path.abspath(os.path.expanduser(p)) for p in paths]
    gone = [p for p in paths if not os.path.isfile(p)]
    if gone: sys.exit("not found (no project made): " + ", ".join(gone))                 # every video checked before any project is made
    os.makedirs(PROJ, exist_ok=True); ids = []; batch = ("batch-" + hex(int(time.time()))[2:]) if len(paths) > 1 else None
    for src in paths:
        base = re.sub(r"[^a-z0-9]+", "-", (title if title and len(paths) == 1 else os.path.splitext(os.path.basename(src))[0]).lower()).strip("-")[:40] or "video"
        pid, n = base, 2
        while os.path.exists(f"{PROJ}/{pid}"): pid = f"{base}-{n}"; n += 1
        d = f"{PROJ}/{pid}"; os.makedirs(d)
        wr(f"{d}/project.json", {"id": pid, "title": title if title and len(paths) == 1 else os.path.splitext(os.path.basename(src))[0], "source": src, "batch": batch,
                                 "created": utc()})
        wr(f"{d}/state.json", {"stages": {s: "waiting" for s in STAGES}, "seq": 0, "turn": "claude", "message": "Claude is getting your video ready…"})
        wr(f"{d}/choices.json", {}); ids.append(pid)
    beat(); print("\n".join(ids)); return ids

NOTE = {"style": "is ready: pick a style", "cut": "Your rough cut is ready", "hook": "Your hook options are ready", "look": "The look is ready to check", "visuals": "Your B-roll and graphics are ready",
        "faces": "Faces are ready to check", "preview": "Your preview is ready", "more": "Your extras are ready"}
def notify(P, st, text, urgent=False):
    """A macOS notification (unless config notify is false); at most one per video every 45 s unless it is a question or a failure."""
    if (rd(f"{HOME}/config.json", {}) or {}).get("notify") is False or sys.platform != "darwin" or not shutil.which("osascript"): return
    pj = rd(f"{P}/project.json", {}) or {}
    now, g = time.time(), rd(f"{HOME}/notified.json", {}) or {}
    if pj.get("sample") or (not urgent and (now - st.get("notifiedAt", 0) < 45 or now - g.get("at", 0) < 20)): return   # a batch: one at a time
    st["notifiedAt"] = now; wr(f"{HOME}/notified.json", {"at": now}); q = lambda x: '"' + str(x).replace("\\", "\\\\").replace('"', '\\"') + '"'
    title = pj.get("title") or os.path.basename(P)
    if text.startswith("is ready"): text = "“%s” %s" % (title, text)
    try: subprocess.Popen(["osascript", "-e", "display notification %s with title %s subtitle %s" % (q(text), q("Clyp"), q(title))],
                          stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    except OSError: pass

def stamp_visuals_style(P):
    """Write which style visuals.json was planned for ("style"), when Claude left it out. The app's server reads it: a later
    style change sets a plan made for another style aside, so the old style's pictures never stay on Visuals (the owner 2026-11-19)."""
    f = f"{P}/visuals.json"
    try: vis = rd(f, None)
    except (OSError, ValueError): return
    if not isinstance(vis, dict) or vis.get("style"): return
    C, sug = obj(f"{P}/choices.json"), obj(f"{P}/suggest.json")
    style = C.get("style") or dct((lst(sug.get("recommended")) or [{}])[0]).get("style")
    if isinstance(style, str) and style: vis["style"] = style; wr(f, vis)

def setst(P, stage, status, msg=None, fix=None, pct=None, eta=None, force=False):
    if stage != "-" and stage not in STAGES: sys.exit("unknown stage %r: one of %s (or - for the message only)" % (stage, " ".join(STAGES)))
    if stage != "-" and status not in STATUSES: sys.exit("unknown status %r: one of %s" % (status, " | ".join(STATUSES)))
    with Lock(f"{P}/state.json"):                                          # the app writes state.json too: one read-modify-write at a time
        st = obj(f"{P}/state.json") or {"stages": {s: "waiting" for s in STAGES}, "seq": 0}
        if not isinstance(st.get("stages"), dict): st["stages"] = {s: "waiting" for s in STAGES}
        prev = st["stages"].get(stage)
        if stage == "faces" and status == "ready" and prev == "done" and not force and ((rd(f"{P}/faces.json", {}) or {}).get("auto")):
            status = "done"; print("faces stays done: only one person on camera (faces.json auto). --force to send it back to the creator.")
        if stage != "-": st["stages"][stage] = status
        if msg is not None: st["message"] = msg
        elif status == "ready": st["message"] = ""
        elif status == "chat": st["message"] = "Claude has a question for you in the Claude chat"
        elif status == "failed": st["message"] = "Something went wrong with this step."
        elif prev in ("failed", "chat") and not any(v in ("failed", "chat") for v in st["stages"].values()): st["message"] = ""   # the problem / question is over
        if fix is not None: st["fix"] = fix
        if "failed" not in st["stages"].values(): st.pop("fix", None)
        pg = st.get("progress") or {}
        if stage != "-" and status == "working" and (pct is not None or eta is not None or pg.get("stage") == stage):
            same = pg.get("stage") == stage
            st["progress"] = {"stage": stage, "pct": pct if pct is not None else (pg.get("pct") if same else None),
                              "eta_s": eta if eta is not None else (pg.get("eta_s") if same and pct is None else None), "label": st.get("message", ""), "at": time.time()}
        elif stage == "-" and pg and (pct is not None or eta is not None or msg is not None):
            if pct is not None and eta is None: pg.pop("eta_s", None)             # the old time left belonged to the old percentage
            pg.update({k: v for k, v in (("pct", pct), ("eta_s", eta)) if v is not None}); pg.update(label=st.get("message", ""))
            if pct is not None or eta is not None: pg["at"] = time.time()
            st["progress"] = pg
        if st.get("progress") and st["stages"].get(st["progress"].get("stage")) != "working": st.pop("progress")
        vals = list(st["stages"].values()); back = stage == "-" and msg == "" and pct is None and eta is None      # set - - --message "": Claude handing the turn back
        st["turn"] = "you" if "chat" in vals or (any(v in ("ready", "failed") for v in vals) and "working" not in vals) or (back and "working" not in vals) else "claude"
        if back and st["turn"] == "claude": print("turn stays with Claude: " + ", ".join(k for k, v in st["stages"].items() if v == "working") + " is still working. Set it ready or done first.")
        if stage != "-" and status != prev:
            if status == "ready": notify(P, st, NOTE.get(stage, "is ready"), urgent=stage == "preview")
            elif stage == "preview" and status == "done": notify(P, st, "Your finished video is ready", urgent=True)
            elif status == "chat": notify(P, st, "Claude has a question for you in the Claude chat", urgent=True)
            elif status == "failed": notify(P, st, "Something went wrong: " + st.get("message", "")[:120], urgent=True)
        wr(f"{P}/state.json", st)
    if stage == "visuals" and status in ("ready", "done"): stamp_visuals_style(P)
    beat(P, status, st.get("message"))
    print(os.path.basename(P), " ".join(f"{s}:{st['stages'].get(s)}" for s in STAGES), "| turn:", st["turn"]
          + (" | %s%%" % st["progress"]["pct"] if (st.get("progress") or {}).get("pct") is not None else ""))

def history(P, args):
    """preview.json "history": [{label, video, at, changes}] (contract 13)."""
    pv = obj(f"{P}/preview.json")
    if not isinstance(pv.get("history"), list): pv["history"] = []
    H = pv["history"]
    if not args or args[0] == "list":
        for h in H: print(f"{h.get('label')}: {h.get('video')}  ({h.get('at')})" + "".join("\n   - " + c for c in h.get("changes", [])))
        if not H: print("no earlier previews yet")
        return
    use = "history add [<video>] [--label vN] [--change \"...\"] ...   or   history"
    if args[0] != "add": sys.exit(use)
    rest, label, changes, video = args[1:], None, [], None
    i = 0
    while i < len(rest):
        if rest[i] in ("--label", "--change") and i + 1 >= len(rest): sys.exit(rest[i] + " needs a value: " + use)
        if rest[i] == "--label": label = rest[i + 1]; i += 2
        elif rest[i] == "--change": changes.append(rest[i + 1]); i += 2
        else: video = rest[i]; i += 1
    label = re.sub(r"[^\w.-]+", "-", label or "v%d" % (len(H) + 1))
    if video is None:                                        # keep the current preview before it is replaced
        cur = pv.get("video")
        if not cur: sys.exit("preview.json has no current video to keep: give the file, history add <video>")
        src = cur if os.path.isabs(cur) else os.path.join(P, cur)
        if not os.path.exists(src): sys.exit("the current preview isn't there: " + src)
        video = f"review/preview_{label}{os.path.splitext(src)[1] or '.mp4'}"; dst = os.path.join(P, video); os.makedirs(os.path.dirname(dst), exist_ok=True)
        if os.path.abspath(src) != os.path.abspath(dst):
            if os.path.exists(dst): os.remove(dst)
            if subprocess.run(["cp", "-c", src, dst], stderr=subprocess.DEVNULL).returncode != 0: shutil.copy2(src, dst)   # a clone on APFS, else a copy
        changes = changes or list(pv.get("changes") or [])
    else:
        full = os.path.abspath(video if os.path.isabs(video) else os.path.join(P, video))
        if not os.path.exists(full): print("note: the file isn't there yet: " + full)
        video = os.path.relpath(full, P) if full.startswith(os.path.abspath(P) + os.sep) else full
    entry = {"label": label, "video": video, "at": utc(), "changes": changes}
    H[:] = [h for h in H if h.get("label") != label] + [entry]
    wr(f"{P}/preview.json", pv); print(f"history {label}: {video}" + (f" ({len(changes)} change(s))" if changes else ""))

def reply(P, ids, text, status="done"):
    """Claude's answer to review notes (protocol.md, Notes): under <project>/notes.json.lock, the same lock the app's notes save
    takes, set each note's status (done, or open), reply and repliedAt (UTC with ms and Z, as the app writes times). updatedAt
    is the creator's (their last edit) and is never touched. notes.json may be a list, {"notes": [...]} or {id: note}; it is
    written back in the same shape. A file that can't be read is left as it is."""
    if status not in ("done", "open"): sys.exit("--status is done or open")
    f = f"{P}/notes.json"
    with Lock(f):
        try: nj = json.load(open(f, encoding="utf-8"))
        except FileNotFoundError: sys.exit("no notes yet: " + f)
        except (OSError, ValueError) as e: sys.exit(f"notes.json couldn't be read ({e}): nothing changed")
        if isinstance(nj, dict) and isinstance(nj.get("notes"), list): byid = {str(n.get("id")): n for n in nj["notes"] if isinstance(n, dict)}
        elif isinstance(nj, list): byid = {str(n.get("id")): n for n in nj if isinstance(n, dict)}
        elif isinstance(nj, dict): byid = {str(k): v for k, v in nj.items() if isinstance(v, dict)}
        else: sys.exit("notes.json isn't a list of notes: nothing changed")
        miss = [i for i in ids if i not in byid]
        if miss: sys.exit("no note with id " + ", ".join(miss) + " (the ids: " + (", ".join(byid) or "none") + "): nothing changed")
        at = utc()
        for i in ids: byid[i].update(status=status, reply=text, repliedAt=at)
        wr(f, nj)
    for i in ids: print(f"note {i}: {status}, reply saved ({at})")

def edit_done(P, ids, text, status="done", checked=None):
    """Claude's answer to direct edits (protocol.md, Direct edits): under <project>/edits.json.lock, the same lock the app takes, set each
    edit's status (done or failed), reply and repliedAt. Everything else is the creator's. An edit still pending hasn't been sent: it is
    theirs to change or take back, so it is refused. edits.json may be {"items": [...]} or a bare list; it is written back in the same shape."""
    if status not in ("done", "failed"): sys.exit("--status is done or failed")
    f = f"{P}/edits.json"
    with Lock(f):
        try: ej = json.load(open(f, encoding="utf-8"))
        except FileNotFoundError: sys.exit("no direct edits yet: " + f)
        except (OSError, ValueError) as e: sys.exit(f"edits.json couldn't be read ({e}): nothing changed")
        items = ej if isinstance(ej, list) else ej.get("items") if isinstance(ej, dict) else None
        if not isinstance(items, list): sys.exit("edits.json has no list of edits: nothing changed")
        byid = {str(x.get("id")): x for x in items if isinstance(x, dict)}
        miss = [i for i in ids if i not in byid]
        if miss: sys.exit("no edit with id " + ", ".join(miss) + " (the ids: " + (", ".join(byid) or "none") + "): nothing changed")
        wait = [i for i in ids if byid[i].get("status") == "pending"]
        if wait: sys.exit("not sent yet, so still the creator's to change: " + ", ".join(wait) + ": nothing changed")
        if status == "done":                                                  # "done" must be true: a move has two ends, and the render's own events say whether both landed
            res = [(i, *edit_check.check(P, byid[i])) for i in ids]
            for i, st, w in res:
                if st == "skip": print("not checked: " + w)
            bad = [w for i, st, w in res if st == "warn"]
            if bad and not (isinstance(checked, str) and checked.strip()):
                for w in bad: print("WARNING: " + w)
                print("NOT MARKED DONE, nothing changed. Look at the frames, then finish the edit, or answer it --status failed --reply \"what did land and what didn't\". Only if the frames prove it is there: the same command with --checked \"what you looked at\".")
                sys.exit(3)
        at = utc()
        for i in ids:
            byid[i].update(status=status, reply=text, repliedAt=at)
            if checked and status == "done": byid[i]["checked"] = checked
        wr(f, ej)
    for i in ids: print(f"edit {i}: {status}, reply saved ({at})")
    if status == "failed" and os.path.exists(f"{P}/review/timeline.json"):   # the timeline counted it as made while it was sent: take it back out
        subprocess.run([sys.executable, os.path.join(os.path.dirname(os.path.abspath(__file__)), "studio_timeline.py"), P], stdout=subprocess.DEVNULL)

def fmt2(t): t = max(0, num(t)); return f"{int(t // 60)}:{t % 60:05.2f}"          # exact times for direct edits (0:11.92)
def edit_words(x):
    """One direct edit in words, with exact times, for the brief. Every kind in protocol.md, Direct edits; an unknown one is printed raw, never dropped."""
    k, to, fr = x.get("kind"), x.get("to"), dct(x.get("from")); tt = to if isinstance(to, dict) else {}
    span = lambda: f"{fmt2(x.get('t'))}-{fmt2(x.get('t1'))}" if x.get("t1") is not None else fmt2(x.get("t"))
    what = (f"{fr.get('type') or 'element'} {fmt2(fr.get('t0'))}-{fmt2(fr.get('t1'))}" + (f" \"{str(fr.get('text') or '')[:80]}\"" if fr.get("text") else "")) if fr else f"element {x.get('target')}"
    tgt = f" [{x.get('target')}]" if x.get("target") else ""
    if k == "caption-text": return f"{what}{tgt}: change the words to \"{to}\""
    if k == "caption-emphasis": return f"{what}{tgt}: " + ("no emphasised words" if not to else "emphasise exactly these words: " + ", ".join(f'\"{w}\"' for w in lst(to)) + "; nothing else in this caption")
    if k == "caption-lines": return f"{what}{tgt}: break the lines like this: \"" + str(to).replace("\n", " / ") + "\""
    if k == "move": return f"{what}{tgt}: move and trim it to {fmt2(tt.get('t0'))}-{fmt2(tt.get('t1'))}"
    if k == "remove": return f"{what}{tgt}: remove it"
    if k == "layout": return f"{span()}: set this stretch to " + {"full": "full screen", "split": "split screen", "anim": "full-screen animation"}.get(to, str(to))
    if k == "hook-timing": return f"the hook: comes in over {tt.get('in')} s, holds {tt.get('hold')} s, goes out over {tt.get('out')} s"
    if k == "slot-add": return f"{span()}: add a {tt.get('kind') or 'visual'}" + (f" using {tt['src']}" if tt.get("src") else "") + (f": {tt['note']}" if tt.get("note") else "")
    if k == "slot-remove": return f"visual slot {x.get('target')}: remove it"
    if k == "slot-media": return f"visual slot {x.get('target')}: use {tt.get('src')}" + (f" from {tt['start']} s" if tt.get("start") is not None else "") + (f", crop {tt['crop']}" if tt.get("crop") else "")
    if k == "graphic-text": return f"graphic in slot {x.get('target')}: set its text: " + "; ".join(f'{a} = \"{b}\"' for a, b in tt.items())
    if k == "sfx-mute": return f"{what}{tgt}: mute this sound effect"
    if k == "sfx-add": return f"add a sound effect at {fmt2(x.get('t'))}: " + (tt.get("file") or "you pick the sound that fits")
    if k == "mix": return "the sound mix: " + ", ".join(f"{a} {b} dB" for a, b in tt.items())
    if k == "keep-version": return f"{span()}: keep this stretch from {x.get('version')} (they compared it with {x.get('from') or 'the current preview'})"
    return f"{k}: {json.dumps(x, ensure_ascii=False)[:200]}"
def direct_edits(P, L):
    """The brief's DIRECT EDITS: every edit sent and not yet answered, in time order."""
    try: ej = rd(f"{P}/edits.json", {})
    except (OSError, ValueError): L.append("DIRECT EDITS: edits.json couldn't be read just now: run the brief again"); return
    E = [x for x in (ej if isinstance(ej, list) else lst(dct(ej).get("items"))) if isinstance(x, dict)]
    sent = sorted([x for x in E if x.get("status") == "sent"], key=lambda x: num(x.get("t") if x.get("t") is not None else dct(x.get("from")).get("t0")))
    wait = sum(x.get("status") == "pending" for x in E)
    if sent:
        L.append(f"DIRECT EDITS ({len(sent)}). The creator made these on the timeline: apply each one exactly, in the style's own plan (never edit edits.json), then answer it by id: "
                 f"studio_state.py {os.path.basename(P)} edit-done <edit-id> --reply \"what you did\"  (one you can't honour, or only partly did: --status failed with what did land). A move has two ends, and edit-done checks both against the render's own events")
        tl = {e.get("id"): e for e in lst(obj(f"{P}/review/timeline.json").get("events")) if isinstance(e, dict)}
        for x in sent: L.append(f"   - edit {x.get('id')}" + (f" [version {x['version']}]" if x.get("version") and x.get("kind") != "keep-version" and x["version"] != "main" else "") + f" {edit_words(x)}"
                                + (f"  (the build's element and visual slot {tl[x['target']]['slot']} are one thing: change both)" if x.get("kind") in ("remove", "move") and tl.get(x.get("target"), {}).get("slot") else ""))
    if wait: L.append(f"DIRECT EDITS: {wait} more waiting in the app, not sent yet: leave them, they are still the creator's to change")

def earlier_changes(P, L):
    """The brief's EARLIER CHANGES: on a new version, what the creator changed by hand on the preview it came from (earlier.json, written by /version)."""
    e = obj(f"{P}/earlier.json")
    if not e or not (e.get("edits") or e.get("notes")): return
    L.append(f"EARLIER CHANGES ({len(e.get('edits') or []) + len(e.get('notes') or [])}), made on {e.get('from')}: this version is rebuilt from the choices, so make these again as you build, unless a choice here replaces them or the cut has moved them (then match them to the same words). Nothing to answer, they aren't in edits.json:")
    for x in e.get("edits") or []: L.append(f"   - {edit_words(x)}" + (f"  (done then: {x['reply']})" if x.get("reply") else ""))
    for x in e.get("notes") or []: L.append(f"   - note [{fmt(x.get('t'))}] {x.get('text')}" + (f"  (done then: {x['reply']})" if x.get("reply") else ""))

def last_press(P):
    """This project's latest handoff (the app's newest button press), or {}."""
    try: L = [x for x in open(f"{P}/handoff.jsonl", encoding="utf-8", errors="replace").read().split("\n") if x.strip()]
    except OSError: return {}
    for x in reversed(L):
        try: return json.loads(x)
        except ValueError: continue
    return {}

def obj(f):
    """A project file as a dict: {} when it is missing, unreadable or not an object (a hand edit never kills the brief)."""
    try: o = rd(f, {})
    except (OSError, ValueError): return {}
    return o if isinstance(o, dict) else {}
def dct(x): return x if isinstance(x, dict) else {}
def hook_visual(lk, sug, C):
    """The brief's HOOK VISUAL lines: what's on screen at the very start, how each part comes on and in what order (references/hooks.md)."""
    sv = dct(sug.get("hookVisual")); vid = lk.get("hookVisual") or sv.get("pick"); note = str(C.get("hookVisualNote") or "").strip(); L = []
    custom = [x for x in lst(sv.get("custom")) if isinstance(x, dict)]
    v = next((x for x in lst(CAT.get("hookVisuals")) + custom if x.get("id") == vid), None)
    if v:
        pk = next((o for o in lst(sug.get("hookOptions")) if isinstance(o, dict) and o.get("id") == C.get("hookPick")), None)
        pics = [p.get("src") for p in lst((pk or {}).get("images")) or lst(sv.get("images")) if isinstance(p, dict) and p.get("src")]
        img, txt = dct(v.get("images")), dct(v.get("text"))
        part = lambda d: ("on screen from the first frame" if d.get("in") == "none" else f"{d.get('in')} from {d.get('at')} s, {d.get('dur')} s each" + (f", {d.get('stagger')} s apart" if d.get("stagger") else ""))
        L.append(f"   HOOK VISUAL: {v['id']} \"{v['name']}\" ({'their pick' if lk.get('hookVisual') else 'your pick'} on the Hook stage): " + " > ".join(lst(v.get("steps"))) + ". "
                 + (f"Pictures {img.get('where') or 'at their spots'}: {part(img)}. " if img else "No pictures. ") + (f"Text {txt.get('where')}: {part(txt)}." if txt else "")
                 + (f"  Asked for: \"{v['asked']}\". Build what its card shows (suggest.json hookVisual.custom)." if v.get("asked") else "") + (f"  Its page: {v['html']}." if v.get("html") else "") + ("  Camera for this opening: the original framing (manifest cam_full_orig), then the moved camera from the next sentence, on a cut." if v.get("camera") == "original" else "")
                 + ("  Needs the creator cut out: the footage's cam_fg (or cam_fg_hook) on top." if v.get("behind") else "") + "  This replaces the style's own opening: references/hooks.md, The visual hook.")
        if pics and img: L.append("   hook pictures: " + ", ".join(pics[:4]))
    if note: L.append(f"   HOOK VISUAL NOTE: {note}  (typed but not sent: do this over the pick above)")
    words = str(C.get("hookWordsNote") or "").strip()
    if words: L.append(f"   HOOK WORDS NOTE: {words}  (typed but not sent: change the hook text this way before building)")
    return L

def lst(x): return x if isinstance(x, list) else []

def custom_look(S, style, lk):
    """The brief's TEMPLATE SETTINGS and PACING (app/public/custom.js). Only what the creator changed, and only on the template it was set on."""
    tid = dct(S.get("mine")).get("base") or style; sets = {x.get("id"): x for x in lst(S.get("settings")) if isinstance(x, dict)}; out = []
    if lk.get("tplFor") == tid:
        rows = []
        for k, v in dct(lk.get("tpl")).items():
            st = sets.get(k)
            if not st: continue
            nm = next((o.get("name") for o in lst(st.get("options")) if dct(o).get("id") == v), None) if st.get("type") == "seg" else ("on" if v is True else "off" if v is False else v)
            rows.append(f"   - {st.get('label')} [{k}]: {nm if nm is not None else v}  -> {st.get('to')}")
        if rows: out.extend(["TEMPLATE SETTINGS (the creator's picks on The look. Set each one where it says; the skill's In Clyp section has the detail. Anything not listed: the template's own default):"] + rows)
    pc = {k: v for k, v in dct(lk.get("pace")).items() if k in lst(S.get("pace")) and v in ("less", "more")}
    if pc: out.append("PACING: " + ", ".join(f"{ {'broll': 'B-roll'}.get(k, k)} {v}" for k, v in pc.items()) + "  (one step from the template's normal, inside its own rules" + (f": {S['paceNote']}" if S.get("paceNote") else "") + ")")
    return out
def custom_visuals(P, C, vis):
    """The brief's lines for the creator's own media, a graphic's words, added and removed moments, made on Visuals before a preview exists (afterwards they are direct edits)."""
    out = []; slots = {x.get("id"): x for x in lst(dct(vis).get("slots")) if isinstance(x, dict)}
    at = lambda sid: f" at {fmt(slots[sid].get('t0'))}-{fmt(slots[sid].get('t1'))}" if sid in slots else ""
    pathOf = lambda f: f if os.path.isabs(str(f)) else os.path.join(P, str(f))
    for sid, m in dct(C.get("slotMedia")).items():
        if not isinstance(m, dict) or m.get("off") or not m.get("src"): continue
        c = dct(m.get("crop"))
        out.append(f"YOUR MEDIA {sid}{at(sid)}: use the creator's own {m.get('kind') or 'file'} {pathOf(m['src'])}" + (f", from {m['start']} s into it" if m.get("start") else "") + (f", showing only x {c.get('x')} y {c.get('y')} w {c.get('w')} h {c.get('h')} of it (fractions of the file)" if c else "") + "  (it replaces the slot's pick; never swap it for something else)")
    for sid, by in dct(C.get("graphicText")).items():
        sl = slots.get(sid)
        if not sl or dct(dct(C.get("slotMedia")).get(sid)).get("src") and not dct(C["slotMedia"][sid]).get("off"): continue
        k = dct(C.get("visuals")).get(sid, sl.get("pick", 0)); o = dct((lst(sl.get("options")) + [{}] * (int(k) + 1 if isinstance(k, int) else 1))[k if isinstance(k, int) else 0]); got = dct(dct(by).get(str(k)))
        names = {x.get("id"): x.get("label") or x.get("id") for x in lst(o.get("fields")) if isinstance(x, dict)}
        if got: out.append(f"GRAPHIC TEXT {sid}{at(sid)}: " + "; ".join(f"{names.get(a, a)} [{a}] = \"{b}\"" for a, b in got.items()) + "  (the words in this graphic, as they typed them)")
    for sid in lst(C.get("slotsRemoved")): out.append(f"REMOVE MOMENT {sid}{at(sid)}: the creator took this visual out: the video stays on them there")
    for a in [x for x in lst(C.get("slotsAdded")) if isinstance(x, dict)]:
        out.append(f"ADD MOMENT {fmt(a.get('t0'))}-{fmt(a.get('t1'))} ({a.get('kind') or 'visual'}): " + (f"\"{a['note']}\"" if a.get("note") else "their own file") + (f", using their own file {pathOf(a['src'])}" if a.get("src") else "") + "  (a new moment on the cut clock: build it the template's way)")
    return out
def custom_frame(P, C, sug, style, S):
    """The brief's FRAMING, MOVE DOWN and THEIR RULES."""
    out = []; pid = os.path.basename(P); f = dct(C.get("framing"))
    if f.get("person"): out.append(f"FRAMING: keep {f['person']} in frame  (chosen on Faces. studio_media.py {pid} frames the camera layers on them: run it again now if they were made before this choice; it makes them again only if the framing moved)")
    if C.get("moveDown") is not None:
        d = int(num(C.get("moveDown"))); now = round(num(dct(sug.get("reframe")).get("dy")) * 1920)
        if abs(d - now) > 2: out.append(f"MOVE DOWN: {d} px  (chosen on The look. Before the build: move_down.py {pid} {d if d else '--undo'}; it starts from the recording, and captions under the chin go down with it)")
    try: R = lst(dct(rd(f"{os.path.dirname(PROJ)}/rules.json", {})).get("rules"))
    except (OSError, ValueError): R = []
    off = lst(C.get("rulesOff")); mine = [x for x in R if isinstance(x, dict) and x.get("style") == style and x.get("id") not in off]
    if mine: out.extend(["THEIR RULES for this style (they asked for these; each shows on The look with a switch. Do them unless a choice above says otherwise, and name them in preview.json changes):"] + [f"   - {x.get('text')}" + rule_to(style, x) for x in mine])
    return out
def rule_to(style, x):
    """A rule on a template setting says where it goes, as TEMPLATE SETTINGS does."""
    k = str(x.get("key") or ""); st = next((t for s in CAT["styles"] if s["id"] == style for t in lst(s.get("settings")) if k == "tpl." + str(t.get("id"))), None)
    return f"  (-> {st['id']} = {x.get('value')}: {st.get('to')})" if st and st.get("to") else ""
def where_things_stand(P, C, S, styles, stg, vis, pv, cfg, hp):
    """The brief's WHERE THINGS STAND: what has really been made, for a Claude picking this project up at any stage, and the CUT-OUT line when a build needs one that isn't there."""
    pid = os.path.basename(P); base = os.path.expanduser(str(cfg.get("media_dir") or "")); man = obj(os.path.join(base, pid, "manifest.json") if base else f"{P}/media/manifest.json"); job = obj(f"{P}/jobs/media.json")
    own = S.get("clone") or S.get("voiceNote") or S.get("overhead")          # these make their own footage from the cut (SKILL.md 1d, 1e, 1f)
    mine = dct(S.get("mine")); bs = styles.get(mine.get("base"), {}) if mine else S
    need = bool(bs.get("matte")) or any(dct(styles.get(m.get("style"))).get("matte") and set(lst(m.get("parts"))) & {"graphics", "backgrounds"} for m in lst(C.get("mix")) if isinstance(m, dict))
    locked = os.path.exists(f"{P}/work/edl.json"); slots = len(lst(dct(vis).get("slots"))); build = pv.get("build"); fg = man.get("cam_fg") and os.path.exists(str(man.get("cam_fg")))
    late = stg.get("cut") == "done" or stg.get("preview") not in (None, "waiting") or hp.get("build")   # before Rough cut is done none of this is expected yet
    if not late and not locked: return []
    made = ["cut locked" if locked else "cut NOT locked", "own footage (this style's skill)" if own else ("footage ready" if man.get("ready") else f"footage {job.get('status') or 'not started'}") + (", cut-out made" if fg else ", no cut-out" if need else ""),
            (f"{slots} visual slots planned" if os.path.exists(f"{P}/visuals.json") else "visuals not planned"), (f"build at {build}" if build else "no build yet"), f"preview {pv['video']}" if pv.get("video") else "no preview yet"]
    L = ["WHERE THINGS STAND: " + "; ".join(made)]
    if not locked: L.append(f"   BEFORE ANY BUILD: lock the cut: studio_cut.py {pid} --final, then studio_media.py {pid} in the background (SKILL.md, cut next)")
    elif not own and not man.get("ready"): L.append(f"   BEFORE ANY BUILD: the footage: wait for jobs/media.json, or run studio_media.py {pid} in the background if nothing is running")
    if need and not own and locked and not fg: L.append(f"CUT-OUT: this edit puts graphics behind the creator and the footage has no cam_fg: run studio_media.py {pid} --matte in the background before the build (it makes only what's missing, about 3 s for each second of video). Never build without it: the graphics would land in front of the head.")
    return L
def brand_kit_lines(P, C, sk, style, S, mix):
    """The brief's BRAND KIT lines, from creator-setup's scripts/brand_kit.py (SKILL.md "Brand kit"). choices.brandKit = the kit on Style; none = the default kit."""
    kid = C.get("brandKit") if isinstance(C.get("brandKit"), str) and C.get("brandKit") else "default"
    f = next((x for x in (f"{sk}/creator-setup/scripts/brand_kit.py", os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "..", "creator-setup", "scripts", "brand_kit.py")) if os.path.exists(x)), None)
    if not f: return [f"BRAND KIT: {kid}  (creator-setup's brand_kit.py isn't installed: ask them to update the pack)"] if kid != "default" else []
    base = dct(S.get("mine")).get("baseSkill") or next((n for n in [*lst(S.get("aliases")), style] if n and os.path.exists(f"{sk}/{n}/SKILL.md")), style)
    args = [sys.executable, f, "brief", kid, "--project", P]
    for s in [base, *[m.get("style") for m in mix if isinstance(m, dict)]]:
        if s: args += ["--skill", s]
    try:
        r = subprocess.run(args, capture_output=True, text=True, timeout=20)
        return (r.stdout.strip().splitlines() if r.returncode == 0 else [f"BRAND KIT: {kid}  (couldn't read that kit: {r.stderr.strip()[-200:]})"])
    except (OSError, subprocess.SubprocessError) as e:
        return [f"BRAND KIT: {kid}  (couldn't read that kit: {e})"]

def brief(P):
    if not os.path.exists(f"{P}/project.json"):
        return (f"# Studio: {os.path.basename(P)}\nREMOVED: this video isn't in the Studio any more (removed, so it is in the Trash, "
                "or the id is wrong): nothing to do for this press.")
    L = []
    try: _brief(P, L)
    except Exception as e:                                                       # a file of an unexpected shape: say so, keep what we have
        L.append(f"(the brief stopped early: {type(e).__name__}: {e}. A hand-edited file in {P} may have the wrong shape.)")
    return "\n".join(L)

def _brief(P, L):
    pj, st, C = obj(f"{P}/project.json"), obj(f"{P}/state.json"), obj(f"{P}/choices.json")
    sug, cut, vis, faces = obj(f"{P}/suggest.json"), obj(f"{P}/cut.json"), obj(f"{P}/visuals.json"), obj(f"{P}/faces.json")
    stg = dct(st.get("stages"))
    styles = {s["id"]: s for s in CAT["styles"]}
    sk = os.path.expanduser(os.environ.get("CLAUDE_SKILLS_DIR", "~/.claude/skills"))
    for d in (os.listdir(sk) if os.path.isdir(sk) else []):                     # the creator's saved styles (save_style.py)
        f = f"{sk}/{d}/studio-style.json"
        if os.path.exists(f):
            try: m = json.load(open(f))
            except (OSError, ValueError): continue
            if not isinstance(m, dict): continue
            b = styles.get(m.get("base"), {})
            styles[d] = {**b, "id": d, "name": m.get("name", d), "mine": m, "layouts": m.get("layouts") or b.get("layouts", ["full"]),
                         "caption": (m.get("look") or {}).get("caption", b.get("caption")), "hook": (m.get("look") or {}).get("hook", b.get("hook"))}
    rec = dct((lst(sug.get("recommended")) or [{}])[0]).get("style")
    style = C.get("style") or rec; S = styles.get(style, {}) if isinstance(style, str) else {}
    cfg, prof = obj(f"{HOME}/config.json"), obj(PROFILE)
    L += [f"# Studio: {pj.get('title') or os.path.basename(P)}  ({os.path.basename(P)})", f"source: {pj.get('source') or '(none: add the video again)'}",
          "stages: " + " ".join(f"{s}:{stg.get(s) or ('done' if s == 'hook' else 'waiting')}" for s in STAGES)]
    if st.get("message") and any(v in ("failed", "chat") for v in stg.values()): L.append(f"   message: {st['message']}" + (f"  (fix: {st['fix']})" if st.get("fix") else ""))
    lang = str(cfg.get("language") or prof.get("language") or "en")
    L.append("LANGUAGE: " + ("auto (detect it from the recording; captions, hook and words on screen in the language they speak)" if lang == "auto"
                             else lang + ("" if lang == "en" else "  (captions, hook and any words on screen in this language)")))
    hp = last_press(P)
    if hp.get("build") and stg.get("preview") == "working": L.append(f"BUILD NOW: the creator pressed “Build my preview” on {hp.get('stage')}: build the preview (as for faces next); every stage not done uses your own choice")
    if hp.get("skipped"): L.append("SKIPPED: the creator moved on without opening " + ", ".join(hp["skipped"]) + " (marked done): use your own choice there, as shown below")
    if isinstance(style, str) and style: L.extend(where_things_stand(P, C, S, styles, stg, vis, obj(f"{P}/preview.json"), cfg, hp))
    L.append("")
    if not style: L.append("STYLE: not chosen yet (prepare the video first: studio_prep.py, then suggest.json)")
    elif S.get("mine"): L.append(f"STYLE: {S.get('name', style)} [{style}]" + ("  (Claude's pick, user didn't change it)" if not C.get("style") else "  (user's pick)"))
    else:
        run = next((n for n in [*S.get("aliases", []), style] if os.path.exists(f"{sk}/{n}/SKILL.md")), style)
        L.append(f"STYLE: {S.get('name', style)} [{style}]" + (f" -> run the skill {run} (this computer's own; not the pack copy)" if run != style else "") + ("  (Claude's pick, user didn't change it)" if not C.get("style") else ("  (user's pick; Claude recommended " + rec + ")" if rec and rec != style else "")))
    try:                                                                   # AURAi (the owner 2026-11-08): horizontal footage on a wide-ready short-form template
        from edit_frame import wide_reel as _wide_reel
        if style and _wide_reel(P, style): L.append("   FRAME: 16:9. The footage is horizontal, so this edit is 1920x1080 like a long-form one: the camera layers are 16:9 (cam_full 1920x1080, cam_split 960x1080 for the right half), the build runs wide (the template's own 16:9 layout) and nothing goes on black bars. The hook and the template's other short-form parts stay.")
    except Exception: pass
    if S.get("mine"): L.append(f"   = THEIR SAVED STYLE: follow {sk}/{style}/SKILL.md (base skill {S['mine'].get('baseSkill')} + studio-style.json + rules.md; rules win over the base style)")
    for m in [m for m in lst(C.get("mix")) if isinstance(m, dict)]:            # borrowed parts from other styles
        T = styles.get(m.get("style"), {}); parts = lst(m.get("parts"))
        if not T or not parts or m.get("style") == style: continue
        alias = next((n for n in [*T.get("aliases", []), T["id"]] if os.path.exists(f"{sk}/{n}/SKILL.md")), T["id"])
        L.append(f"MIX: borrow {', '.join(parts)} from {T.get('name')} (skill {alias}): " + "; ".join(f"{p} = {T.get('lends', {}).get(p, '')}" for p in parts)
                 + "   (references/mixing.md)")
    L.extend(brand_kit_lines(P, C, sk, style if isinstance(style, str) else None, S, lst(C.get("mix"))))
    capT = S.get("kind") == "caption" or dct(styles.get(dct(S.get("mine")).get("base"), {})).get("kind") == "caption"
    clo = bool(S.get("clone"))
    if C.get("trialReels") and not capT and not (S.get("kind") == "long" or S.get("aspect") == "16:9"):
        hooks = {h["id"]: h for h in lst(sug.get("hooks")) if isinstance(h, dict) and "id" in h}; keep = lst(C.get("hooks")) or list(hooks)
        L.append(f"TRIAL REELS: on, {len(keep)} hook versions: " + "; ".join(f"{k} \"{hooks[k]['text']}\"" for k in keep if k in hooks))
    c = dct(C.get("cut")); words = [w for w in lst(cut.get("words")) if isinstance(w, dict)]
    def span(s, e): return " ".join(w["w"] for w in words if w["s"] >= s - 0.01 and w["e"] <= e + 0.01)
    L.append(f"CUT: speed {c.get('speed', 'fast')}, filler words {'removed' if c.get('fillers', True) else 'kept'}"
             + (f", {len(c.get('restore', []))} put back" if c.get("restore") else "") + (f", {len(c.get('remove', []))} taken out" if c.get("remove") else ""))
    for s, e in c.get("restore", []): L.append(f"   put back {fmt(s)}: \"{span(s, e)}\"")
    for s, e in c.get("remove", []): L.append(f"   take out {fmt(s)}: \"{span(s, e)}\"")
    if clo:
        cv, sc, lc = obj(f"{P}/clone.json"), dct(sug.get("clone")), dct(dct(C.get("look")).get("clone"))
        L.append("CLONE VERSUS: one recording, the left take then the right take" + (f" (the switch at {fmt(cv['switch'])}, clone.json)" if isinstance(cv.get("switch"), (int, float)) else
                 "  (clone.json NOT WRITTEN YET: write it at prep, SKILL.md \"Clone\")") + f"; {len(lst(cv.get('pairs')))} pairs" + (f", {len(lst(cv.get('closing')))} closing line(s)" if cv.get("closing") else ""))
        for sd in ("left", "right"):
            o, g = dct(lc.get(sd)), dct(sc.get(sd)); t, br = o.get("title", g.get("title", "")), o.get("bracket", g.get("bracket", ""))
            L.append(f"   {sd} title: \"{str(t).replace(chr(10), ' / ')}\"" + (f" + bracket line \"({br})\"" if br else " (no bracket line)") + ("  (typed by the creator)" if o else "  (Claude's, suggest.json clone)" if g else "  (NOT WRITTEN: write it from their lines)"))
        acc = lc.get("accent") or sc.get("accent") or "right"
        L.append(f"   better way = the {acc} side: its captions in the accent box, the other side's in the white box" + ("  (picked by the creator)" if lc.get("accent") else ""))
        pn = dct(C.get("cut")).get("pairsNote")
        if isinstance(pn, str) and pn.strip(): L.append(f"   PAIRS NOTE from the creator: \"{pn.strip()}\"  (re-pair clone.json before writing turns.json; say in preview.json what you changed)")
        L.append("   -> edit-studio SKILL.md \"Clone\": turns.json from clone.json + the kept words, measure, composite, the clone skill's graphics layer; no studio_media.py layers, no zooms, no layout switches")
    lk, dp = dct(C.get("look")), CAT["defaultPositions"]
    pos = dct(lk.get("pos"))
    lend = {p: styles.get(m.get("style"), {}) for m in lst(C.get("mix")) if isinstance(m, dict) for p in lst(m.get("parts"))}
    dcap = (lend.get("captions") or S).get("caption"); dhook = (lend.get("hook") or S).get("hook")
    if lend.get("layout"): S = {**S, "layouts": lend["layout"].get("layouts", S.get("layouts"))}
    own_lays = dct((lend.get("layout") or styles.get(dct(S.get("mine")).get("base")) or S).get("layoutNames"))     # a template's own word for a layout: `split` is Panel on the bottom-panel templates
    # the layout switches on The look: on/off per layout, for the template they were set on (look.layoutsFor); at least one stays on
    base_lays, lo = S.get("layouts", ["full"]), dct(lk.get("layoutsOn"))
    if lo and lk.get("layoutsFor") == style and S.get("kind") != "caption" and not S.get("screenInput"):   # Screen + Camera: SCREEN LAYOUTS instead
        lays = [l for l in ["full", "split", "anim"] if lo.get(l, l in base_lays)] or base_lays
        S = {**S, "layouts": lays}
        names = {**dct(CAT.get("layoutNames")), **own_lays}
        off = [names.get(l, l) for l in base_lays if l not in lays]; added = [names.get(l, l) for l in lays if l not in base_lays]
        L.append("LAYOUTS: " + ", ".join(names.get(l, l) for l in lays) + " only  (switched by the creator on The look"
                 + (f"; switched OFF: {', '.join(off)}: never use it" if off else "")
                 + (f"; switched ON though the template doesn't use it: {', '.join(added)}: add it where it fits, in the template's look" if added else "") + ")")
    LOP = dct(CAT.get("lookOptions"))
    def lname(g, k, v): return next((x["name"] + (f" ({x['hint']})" if x.get("hint") else "") for x in lst(dct(LOP.get(g)).get(k)) if x.get("id") == v), v)
    if S.get("screenInput"):        # Screen + Camera templates: the screen recording and the Tella-style layouts picked on The look
        got, so = dct(lk.get("screen")), dct(LOP.get("screen")); eff = {**dct(dct(S.get("lookDefaults")).get("screen")), **got}
        nm = {x.get("id"): x.get("name") for x in lst(so.get("layouts")) if isinstance(x, dict)}
        L.append("SCREEN LAYOUTS: " + ", ".join(f"{nm.get(i, i)} [{i}]" for i in lst(eff.get("layouts"))) + f"; camera side {eff.get('side', 'right')}; several layouts: {eff.get('switch', 'auto')}; background {eff.get('bg', 'dark')}"
                 + f"; between layouts: {'HARD CUT (render.py --move 0)' if eff.get('move') == 'cut' else 'smooth spring (render.py default)'}"
                 + ("  (set by the creator on The look)" if got else "  (the template's defaults)") + "  -> plan.py --layouts/--switch; render.py --side/--bg/--move"
                 + (f" --bg-color {dct(kit_sound.kit_of(C)).get('accent') or cfg.get('accent') or prof.get('accent') or '#D9772B'} (their accent)" if eff.get("bg") == "brand" else ""))
        scr = dct(C.get("screen"))
        L.append("SCREEN RECORDING: " + (f"Tella link {scr['tella']} (pull the camera and screen tracks: SKILL.md step 1)" if scr.get("tella") else scr.get("path") or "NOT GIVEN YET: ask the creator for it (a file, or a Tella link) before editing"))
    long = (S.get("kind") == "long" or S.get("aspect") == "16:9") and not capT
    fnt = lambda f: (f"their {f['brand']} font (config)" if f.get("brand") else f"{f.get('family')} ({f.get('file')}"   # a face inside a .ttc/.otc: open that one
                     + (f", face index {f['index']}" if str(f.get("index", "")).isdigit() else "") + (f", PostScript name {f['ps']}" if f.get("ps") else "") + ")") if f else None
    def lpick(g, k, v):      # one pick on The look, for the brief
        if k == "color": return f"text colour {v}"
        if k == "font": return f"font {fnt(v)}"
        if k == "size" and g != "images": return f"size x{v} of the template's own size"
        if k == "lines": return f"at most {v} line(s)"
        if k == "case": return {"upper": "ALL CAPITALS", "lower": "all lower case"}.get(v, "as written")
        if k == "align": return f"lines up {v}"
        if k == "hold": return f"stays on {v} s"
        if k == "shadow": return "soft shadow " + ("on" if v else "off")
        if k == "agendaMarker": return "agenda markers " + {"number": "1. 2. 3.", "bullet": "bullets"}.get(v, "none")
        if k == "endLine": return f"ending line \"{v}\""
        return f"{k} {lname(g, k, v)}"
    for g, title in (("text", "ON-SCREEN TEXT"), ("images", "PICTURES"), ("long", "LONG-FORM"), ("chapter", "CHAPTER CARDS")):
        got = dct(lk.get(g)) if long else {}     # text, pictures and long-form parts are YouTube-only picks: a short-form template does its own
        if got: L.append(f"{title}: " + "; ".join(lpick(g, k, v) for k, v in got.items())
                         + "  (chosen by the creator on The look; anything not listed: the template's own way)")
    # the parts the creator dragged on the big frame: look.pos[part], the part's centre as fractions of the frame
    placed = [(n, pos[k]) for k, n in (("text", "on-screen text"), ("chapter", "chapter title"), ("pictures", "pictures"), ("agenda", "agenda"), ("stay", "\"stay till the end\" line"), ("subscribe", "subscribe pop"), ("ending", "ending line"))
              if long and isinstance(pos.get(k), dict) and isinstance(pos[k].get("x"), (int, float)) and isinstance(pos[k].get("y"), (int, float))]
    if placed: L.append("PLACED ON THE VIDEO (dragged by the creator on The look): " + "; ".join(f"{n} centred at x {p['x']:.3f} y {p['y']:.3f} of the frame ({round(p['x'] * 1920)}, {round(p['y'] * 1080)} on 1920x1080)" for n, p in placed)
                        + "  -> use exactly these, as long as it stays off the face: if the speaker moves into it, nudge it the least you can and say so in preview.json")
    nyet = "not chosen yet (prepare the video first)"
    theirs = lambda k, d: "  (their pick)" if lk.get(k) not in (None, d) else "  (the template's default)" if d else ""
    L.append(f"LOOK: captions {lk.get('caption', dcap) or nyet}{theirs('caption', dcap)}, hook style {lk.get('hook', dhook) or nyet}{theirs('hook', dhook)}, filter {lk.get('filter', 'none')}")
    L.append("   who wins: what the creator set (their pick, a moved position, TEMPLATE SETTINGS, caption type) beats any default. A template's default here gives way to that template's own skill (word counts, case, spots): SKILL.md, Who wins")
    L.extend(custom_look(S, style, lk))
    noHook = long or capT or clo or S.get("kind") == "long" or S.get("aspect") == "16:9"; hs = lk.get("hook", dhook)
    if noHook:
        L.append("   no text hook in this template" + ("  (Clone: the two titles above are the header)" if clo else ""))
        pk = next((o for o in lst(sug.get("hookOptions")) if isinstance(o, dict) and o.get("id") == C.get("hookPick")), None) \
            or next((o for o in lst(sug.get("hookOptions")) if isinstance(o, dict) and o.get("openOnly")), None)   # an opening-only pick still moves the opening (Hook step, 2026-11-16); no pick = Claude's first
        if pk and dct(pk.get("open")) and not clo: L.append(f"   HOOK OPENING: they picked {pk['id']}, so the video opens on \"{pk['open'].get('text', '')}\" ({pk['open'].get('t0')}-{pk['open'].get('t1')} s, recording clock): move it to the front (SKILL.md, hook next)")
    else:
        pk = next((o for o in lst(sug.get("hookOptions")) if isinstance(o, dict) and o.get("id") == C.get("hookPick")), None)
        L.append(f"   hook text: \"{lk.get('hookText') or sug.get('hookText', '')}\"" + (("  (their pick on the Hook stage: " + pk["id"] + ")" if pk and (lk.get("hookText") or sug.get("hookText", "")).strip() == str(pk.get("text", "")).strip() else "  (edited by user)") if lk.get("hookText") else ""))
        if not pk and C.get("hookPick") is None: pk = next((o for o in lst(sug.get("hookOptions")) if isinstance(o, dict) and o.get("openOnly")), None)   # opening-only options on a hook-none style: Claude's first stands
        if pk and dct(pk.get("open")): L.append(f"   HOOK OPENING: they picked {pk['id']}, so the reel opens on \"{pk['open'].get('text', '')}\" ({pk['open'].get('t0')}-{pk['open'].get('t1')} s, recording clock): move it to the front (SKILL.md, hook next)")
        hv = hook_visual(lk, sug, C)
        if hv: L.extend(hv)
        ht = dct(lk.get("hookTiming"))
        if ht: L.append(f"   hook timing: comes in over {ht.get('in')} s, holds {ht.get('hold')} s, goes out over {ht.get('out')} s  (set by the creator on The look: the template's hook, these lengths)")
        if lk.get("hookBracket") and hs == "lower-box": L.append(f"   hook bracket line: \"({lk['hookBracket']})\"  (a third line in brackets under the hook, 40% smaller, in the opposite colours)")
        ho = {k: v for k, v in dct(lk.get("hookOpts")).items() if k in ("size", "fit") or (hs == "glass-pill" and k in ("tint", "shape", "blur")) or (hs == "lower-box" and k in ("box", "boxColor", "textColor"))}
        if ho: L.append("   hook options: " + ", ".join(f"{k} {v}" for k, v in ho.items()) + "  (size = scale on the style's default; fit = the size actually shown because a line hit the frame's width; glass tint/shape/blur px at 1080 wide; box = black, white, accent (brand) or custom with boxColor/textColor)")
        L.append("   hook lines never wrap: at most two lines, each at most 984 px wide; a longer line shrinks the hook rather than adding a line")
    if lk.get("safe"): L.append("SAFE ZONES: " + ", ".join(lk["safe"]) + "  (keep the hook, captions and graphics clear of these apps' buttons and caption areas)")
    cbl = lk.get("capByLayout") or {}
    for k in ([] if noHook else ["hook"]) + S.get("layouts", ["full"]):
        auto = (lk.get("autoPos") or {}).get(k); p = pos.get(k) or auto or dp.get(k)
        _cap = cbl.get(k) or lk.get("caption") or None; _own = _cap is None or _cap == dcap
        style_k = "" if k == "hook" else (f"captions {dcap or nyet}  (the template's own: nobody picked another)" if _own else
                   f"captions {_cap}  (PICKED by the creator on The look" + (" for this layout" if k in cbl else "") + f": build exactly this, NOT the template's own {dcap}. "
                   "Its captions OFF, the picked ones laid on: aura-ui/tools/caption_layer.py; studio_qa fails a render without them)") + ", "
        L.append(f"   {k}{f' ({own_lays[k]})' if k in own_lays else ''}: {style_k}" + (f"position x {p['x']:.2f} y {p['y']:.2f} of the frame (centre)  (moved by user: use exactly this, as long as it stays off the face)" if k in pos
                 else f"the template's own spot  (nobody moved it. The app showed it at x {p['x']:.2f} y {p['y']:.2f}, clear of the face: use that only on a template with no spot of its own)" if auto else "the template's own spot  (nobody moved it)"))
        ct = (lk.get("capType") or {}).get(k) or {}
        typ = [x for x in [f"font {fnt(ct.get('font'))}" if ct.get("font") else "", f"accent font {fnt(ct.get('emFont'))}" if ct.get("emFont") else "",
                           f"letter spacing {ct['spacing'] / 100:+.2f} em" if ct.get("spacing") else "", f"size x{ct['size']}" if ct.get("size") else "",
                           f"{ct['words']} word(s) per caption" if ct.get("words") else "", f"{ct['lines']} line(s)" if ct.get("lines") else "",
                           (("accent ON: the stressed word in " + (f"the accent colour {ct['accentColor']}" if ct.get("accentColor") else "their brand accent colour")
                             + (" and the accent font above" if ct.get("emFont") else "") + ", on every caption style, even one that has no emphasis of its own")
                            if ct["accent"] else "accent OFF: one font, one colour, no emphasis") if "accent" in ct else "",
                           f"captions animate: {ct['anim']}" if ct.get("anim") else "", f"stressed word: {ct['emAnim']}" if ct.get("emAnim") else "",
                           f"text colour {ct['color']}" if ct.get("color") else "", f"accent colour {ct['accentColor']}" if ct.get("accentColor") and "accent" not in ct else ""] if x]
        if k != "hook" and typ: L.append(f"      caption type: " + ", ".join(typ) + "  (spacing is added to the style's own; size scales the style's sizes)"
                                         + ("; open the font file at that face index (PIL ImageFont.truetype(file, size, index=N); in CSS/HyperFrames the face with that PostScript name)"
                                            if any((ct.get(x) or {}).get("index") or (ct.get(x) or {}).get("ps") for x in ("font", "emFont")) else ""))
    z = {} if capT or clo else lk.get("zoom") or {}
    if z:
        dr = z.get("drift") or {}; on = [l for l in S.get("layouts", ["full"]) if dr.get(l, l != "split")]
        pp = 0 if z.get("punch") is False else z.get("punchPct", 10)
        L.append("ZOOMS: slow zoom on " + (", ".join(on) or "no layout") + f" ({z.get('strength', 'subtle')}), " + (f"punch-ins {pp}% on sentence cuts" if pp else "no punch-ins")
                 + (f", intro: smooth zoom {z['intro']} {z.get('introPct', 30)}% around the eyes over {z.get('introDur', 2)} s, eased in and out, never below the original framing, no blur" if z.get("intro") and z["intro"] != "none" else "") + "  (references/effects.md)")
    sd = dct(C.get("sound")); trk = sd.get("track", "auto")
    FD = kit_sound.folders(C, cfg, prof); mdir, sdir = FD["music"], FD["sfx"]; KN = FD["kit"]    # a brand kit's own folders; otherwise the app's setting, else creator setup's
    mok = bool(mdir) and os.path.isdir(os.path.expanduser(mdir))
    sok = (bool(sdir) and os.path.isdir(os.path.expanduser(sdir))) or (not KN and os.path.exists(os.path.join(os.path.dirname(PROFILE), "assets", "sfx_map.json")))
    dflt = dct(S.get("soundDefaults"))                                            # a style with no music or sound-effect step starts with them off (catalog soundDefaults)
    music = sd.get("music", True if trk != "auto" and KN else dflt.get("music", mok)); sfx = sd.get("sfx", dflt.get("sfx", "key" if sok else "off"))      # no music / sound-effects folder: off unless the creator turned it on
    nofold = f"the brand kit {KN} has no music folder, and their main folder isn't used for it: a song picked on The look still plays" if KN else "no music folder yet: config music_dir / creator setup"
    if not music: snd = "SOUND: music off" + ("" if "music" in sd else f"  ({nofold})" if not mdir else f"  (their music folder isn't there: {mdir})" if not mok else "")
    elif trk != "auto": snd = f"SOUND: music on, track {trk}" + (f", starting {fmt(sd['trackStart'])} into the song (chosen by the creator)" if sd.get("trackStart") is not None else "")
    elif mok: snd = f"SOUND: music on, track auto (Claude picks the song from their music folder {mdir}, and where it starts)"
    else: snd = ("SOUND: music on, but no music folder" + (f" ({mdir} isn't there)" if mdir else f" (the brand kit {KN} has none, and their main folder isn't used for it)" if KN else " in config or creator setup")
                 + ": use the style skill's own music if it has some, otherwise none, and say so in preview.json")
    snd += f", sound effects {sfx}" + (("" if "sfx" in sd or sok else f"  (the brand kit {KN} has no sound-effects folder, and their main one isn't used for it)" if KN and not sdir else "  (no sound-effects folder yet: config sfx_dir / creator setup)" if not sdir
                                        else f"  (their sound-effects folder isn't there: {sdir})") if sfx == "off" else f" (from {sdir})" if sok and sdir else "" if sok
                                       else " (no sound-effects folder or sfx_map.json from setup: use the style skill's own sounds if it has some, otherwise none, and say so in preview.json)")
    if sfx != "off" and not capT: snd += "; " + (f"its cues here: {S['sfxCues']}" if S.get("sfxCues") else f"this style has no sound effects of its own: add_sfx.py after the render plays {'a soft pop on the hook, each layout switch and each graphic landing' if sfx == 'key' else 'a soft tick on each caption' if sfx == 'captions' else 'both pops and caption ticks'}")
    if music and S.get("addMusic"): snd += "; this style has no music step of its own: add_music.py after the render"
    mx = {k: v for k, v in dct(sd.get("mix")).items() if k in ("voice", "music", "sfx", "duck") and isinstance(v, (int, float)) and not isinstance(v, bool)}
    if mx: snd += "; the creator's mix: " + ", ".join({"voice": f"voice {mx.get('voice', 0):+g} dB", "music": f"music {mx.get('music', 0):+g} dB", "sfx": f"sound effects {mx.get('sfx', 0):+g} dB", "duck": f"music dips {mx.get('duck', 0):g} dB under speech"}[k] for k in mx) + "  (add_music.py reads sound.mix; a style with its own music step applies the same numbers to its own levels)"
    if sd.get("voiceRaw") is True: snd += "; VOICE LEFT AS RECORDED: no levelling (sound.voiceRaw: studio_finish.py skips level_voice.py)"
    L.append("SOUND: none: a caption template adds captions only (no music, no sound effects)" if capT else snd)
    if vis and dct(C.get("visuals")):
        for sl in [x for x in lst(vis.get("slots")) if isinstance(x, dict)]:
            k, ops = C["visuals"].get(sl.get("id")), lst(sl.get("options"))
            if k is not None and not (isinstance(k, int) and 0 <= k < len(ops)): L.append(f"VISUAL {sl.get('id')}: the creator's pick (option {k}) isn't in visuals.json any more ({len(ops)} options): use the slot's pick and keep their choice in mind"); continue
            if k is not None and k != sl.get("pick", 0) and isinstance(ops[k], dict): L.append(f"VISUAL {sl['id']} at {fmt(sl['t0'])}: swap to option {k + 1} of {len(sl['options'])}: {sl['options'][k].get('label', sl['options'][k].get('src'))}  (src: {sl['options'][k].get('src')})")
    if vis and dct(C.get("placement")):
        PN = {"cover": "covering (over most of the screen, face included)", "above": "above the creator (they slide down)", "below": "below the creator (under the chin)"}
        for sl in [x for x in lst(vis.get("slots")) if isinstance(x, dict)]:
            p = C["placement"].get(sl.get("id"))
            if p in PN and p != sl.get("placement"):
                L.append(f"PLACEMENT {sl['id']} at {fmt(sl['t0'])}: {PN[p]}" + (f", not {PN.get(sl.get('placement'), sl.get('placement'))}" if sl.get("placement") else "") + "  (move it as the style skill says, e.g. its studio_visuals.py from-studio)")
    L.extend(custom_visuals(P, C, vis))
    if lk.get("note"): L.append(f"LOOK NOTE from the creator: \"{lk['note'].strip()}\"  (build it in; say in preview.json what you did with it)")
    for sid, txt in dct(C.get("visualNotes")).items():
        sl = next((x for x in lst(vis.get("slots")) if isinstance(x, dict) and x.get("id") == sid), None)
        if isinstance(txt, str) and txt.strip(): L.append(f"VISUAL NOTE {sid}" + (f" at {fmt(sl['t0'])}" if sl else "") + f": \"{txt.strip()}\"  (none of the options as they are: make what it says, add it to that slot as a new option and use it)")
    fc = {k: v for k, v in dct(C.get("faces")).items() if v != "none"}
    if fc: L.append("FACES: " + ", ".join(f"{k} -> {v}" for k, v in fc.items()) + "   (scripts/faces.py apply: the camera layers' crops are found automatically)")
    elif (faces or {}).get("error"): L.append(f"FACES: face tracking failed ({faces['error']}): nothing can be hidden; if the creator needs a face hidden, fix that first")
    elif (faces or {}).get("auto"): L.append("FACES: only one person on camera, so Faces was done automatically: nothing to hide")
    L.extend(custom_frame(P, C, sug, style, S))
    def rdo(f, d):                                                              # a hand-edited file of the wrong shape never kills the brief
        try: o = rd(f, d)
        except (OSError, ValueError): return d
        return o if isinstance(o, type(d)) else d
    try: nj = rd(f"{P}/notes.json", [])                                         # a list; also {"notes": [...]} or {id: note} (as the app reads it)
    except (OSError, ValueError): nj = []
    nl = nj if isinstance(nj, list) else nj["notes"] if isinstance(nj, dict) and isinstance(nj.get("notes"), list) \
        else [{"id": k, **v} for k, v in nj.items() if isinstance(v, dict)] if isinstance(nj, dict) else []
    notes = [n for n in nl if isinstance(n, dict) and n.get("status") != "done"]
    if notes:
        L.append(f"REVIEW NOTES ({len(notes)} open). Answer each one by its id (never edit notes.json): "
                 f"studio_state.py {os.path.basename(P)} reply <note-id> --reply \"what you did\" [--status done|open]")
        # what was on screen: each note against its own version's timeline (preview.json versions[i].timeline, as the app shows it),
        # else review/timeline.json, which belongs to the first version
        pv = rdo(f"{P}/preview.json", {}); vs = pv.get("versions") if isinstance(pv.get("versions"), list) else []
        vers = [v for v in vs if isinstance(v, dict) and v.get("id") is not None] or [{"id": "main"}]
        def tl_events(v):
            f = v.get("timeline") if isinstance(v.get("timeline"), str) and v.get("timeline") else None
            f = (f if os.path.isabs(f) else os.path.join(P, f)) if f else (f"{P}/review/timeline.json" if v is vers[0] else None)
            E = rdo(f, {}).get("events") if f else None
            return {e["id"]: e for e in (E if isinstance(E, list) else []) if isinstance(e, dict) and "id" in e and isinstance(e["id"], (str, int, float))}
        evs_by = {}
        for n in sorted(notes, key=lambda n: num(n.get("t"))):
            v = next((x for x in vers if str(x["id"]) == str(n.get("version"))), vers[0])
            if id(v) not in evs_by: evs_by[id(v)] = tl_events(v)
            eid = n.get("eventId"); e = evs_by[id(v)].get(eid) if isinstance(eid, (str, int, float)) else None; on = f" on {e.get('type') or 'event'} {fmt(e.get('t0', 0))}-{fmt(e.get('t1', 0))} \"{str(e.get('text') or '')[:80]}\"" if e else ""
            tag = f" ({n['tag']})" if n.get("tag") and n["tag"] != "Other" else ""; ver = f" [version {n['version']}]" if n.get("version") and n["version"] != "main" else ""
            nid = n.get("id"); nid = str(nid) if nid is not None and str(nid).strip() else "(no id)"
            L.append(f"   - note {nid} [{fmt(n.get('t', 0))}" + (f"-{fmt(n['t1'])}" if n.get("t1") else "") + f"]{tag}{on}{ver} {n.get('text', '')}")
    direct_edits(P, L); earlier_changes(P, L)
    if C.get("export"): L.append("EXPORT: " + ", ".join(map(str, C["export"])) if isinstance(C["export"], list) else "EXPORT: " + str(C["export"]))
    if C.get("more"): L.append("MORE: " + json.dumps(C["more"], ensure_ascii=False))

TOP = {"new", "list", "keepalive"}                                                # commands without a project
OPTS = {"new": ({"--title"}, set()), "list": (set(), set()), "keepalive": (set(), set()),   # per command: options with a value, flags
        "set": ({"--message", "--fix", "--pct", "--eta"}, {"--force"}), "history": ({"--label", "--change"}, set()),
        "reply": ({"--reply", "--status"}, set()), "edit-done": ({"--reply", "--checked", "--status"}, set()), "brief": (set(), set()), "show": (set(), set())}
def usage(why=None):
    """-h / --help: the usage on stdout, exit 0. Anything wrong with the arguments: what, then the usage, on stderr, exit 2."""
    if why is None: print(__doc__); sys.exit(0)
    print("studio_state.py: " + why + "\n\n" + __doc__, file=sys.stderr); sys.exit(2)
def check_args(a):
    """Every argument checked before anything is read or written: -h / --help anywhere (not as an option's value), an unknown command or
    option, an option without its value, a number that isn't one, or the wrong count of arguments prints the usage and makes no file."""
    if not a: usage("no command given")
    if a[0] in ("-h", "--help", "help"): usage()
    if a[0] in TOP: cmd, rest = a[0], a[1:]
    elif a[0].startswith("-"): usage(f"unknown option {a[0]}")
    else:
        cmd, rest = (a[1] if len(a) > 1 else "show"), a[2:]
        if cmd in ("-h", "--help"): usage()
        if cmd not in OPTS or cmd in TOP: usage(f"unknown command {cmd!r} (for a project: set, history, reply, edit-done, brief, show)")
    valued, flags = OPTS[cmd]; pos, i = [], 0
    while i < len(rest):
        x = rest[i]
        if x in valued:
            if i + 1 >= len(rest): usage(f"{x} needs a value")
            if x in ("--pct", "--eta") and not math.isfinite(num(rest[i + 1], float("nan"))): usage(f"{x} takes a number, not {rest[i + 1]!r}")
            if x == "--status" and cmd == "reply" and rest[i + 1] not in ("done", "open"): usage("--status is done or open")
            if x == "--status" and cmd == "edit-done" and rest[i + 1] not in ("done", "failed"): usage("--status is done or failed")
            i += 2; continue
        if x in ("-h", "--help"): usage()
        if x in flags: i += 1; continue
        if x.startswith("-") and x != "-": usage(f"unknown option {x} for {cmd}")
        pos.append(x); i += 1
    n = len(pos)
    if cmd == "new" and not n: usage("new needs at least one video")
    if cmd in ("list", "brief", "show") and n: usage(f"{cmd} takes no other arguments (got {' '.join(pos)})")
    if cmd == "keepalive" and (n > 1 or (n and not num(pos[0], -1) > 0)): usage("keepalive takes one number of minutes")
    if cmd == "set" and n != 2: usage("set takes <stage> <status>")
    if cmd == "history" and not (n == 0 or (pos[0] == "list" and n == 1) or (pos[0] == "add" and n <= 2)): usage("history, or history add [<video>] [--label vN] [--change \"...\"]")
    if cmd == "reply" and (not n or "--reply" not in rest): usage('reply needs <note-id> ... --reply "TEXT"')
    if cmd == "edit-done" and (not n or "--reply" not in rest): usage('edit-done needs <edit-id> ... --reply "TEXT"')

if __name__ == "__main__":
    a = sys.argv[1:]
    check_args(a)
    try: sys.stdout.reconfigure(encoding="utf-8", errors="replace")      # emoji in choices never crash the brief
    except AttributeError: pass
    if a[0] == "keepalive":                    # during long builds/renders: keep the app's light on "Claude is working" (stops when wait_for.py starts)
        mins = float(a[1]) if len(a) > 1 else 90; t0 = time.time()
        while time.time() - t0 < mins * 60:
            l = rd(f"{HOME}/listening.json")
            if l and l.get("pid"):
                try: os.kill(l["pid"], 0); break
                except OSError: pass
            beat(); time.sleep(30)
        sys.exit(0)
    if a[0] == "new":
        args, t = a[1:], None
        if "--title" in args: i = args.index("--title"); t = args[i + 1]; del args[i:i + 2]
        new(args, t)
    elif a[0] == "list":
        for d in sorted(os.listdir(PROJ)) if os.path.isdir(PROJ) else []:
            st = obj(f"{PROJ}/{d}/state.json")
            if st: print(f"{d:40s}", " ".join(f"{s}:{dct(st.get('stages')).get(s)}" for s in STAGES), "| turn:", st.get("turn"))
    else:
        P = pdir(a[0]); cmd = a[1] if len(a) > 1 else "show"
        opt = lambda k: a[a.index(k) + 1] if k in a and a.index(k) + 1 < len(a) else None
        if cmd != "brief" and not os.path.exists(f"{P}/project.json"):     # never write into a folder that isn't a Studio project
            sys.exit(f"No Studio project at {P} (no project.json). Give a project id or folder (studio_state.py list shows them).")
        if cmd == "set":
            if len(a) < 4: sys.exit(__doc__)
            fnum = lambda k: float(opt(k)) if opt(k) is not None else None      # (checked above: a finite number)
            pct, eta = fnum("--pct"), fnum("--eta"); pct = None if pct is None else max(0, min(100, int(round(pct))))
            setst(P, a[2], a[3], opt("--message"), opt("--fix"), pct, None if eta is None else max(0, int(round(eta))), "--force" in a)
        elif cmd == "history": history(P, a[2:])
        elif cmd == "reply":
            ids, i = [], 2
            while i < len(a) and not a[i].startswith("--"): ids.append(a[i]); i += 1
            if not ids or opt("--reply") is None: sys.exit('usage: studio_state.py <project> reply <note-id> [<note-id> ...] --reply "TEXT" [--status done|open]')
            reply(P, ids, opt("--reply"), opt("--status") or "done")
        elif cmd == "edit-done":
            ids, i = [], 2
            while i < len(a) and not a[i].startswith("--"): ids.append(a[i]); i += 1
            if not ids or opt("--reply") is None: sys.exit('usage: studio_state.py <project> edit-done <edit-id> [<edit-id> ...] --reply "TEXT" [--status done|failed] [--checked "TEXT"]')
            edit_done(P, ids, opt("--reply"), opt("--status") or "done", opt("--checked"))
        elif cmd == "brief": print(brief(P))
        else: print(json.dumps(rd(f"{P}/state.json"), indent=1))
