#!/usr/bin/env python3
"""Save extra paid Gemini keys for the voice, without the key ever being shown.

Run it, then click "Copy API key" on a PAID project's row in AI Studio (aistudio.google.com/api-keys).
Each copied key is checked (a free model-list call, no voice quota used), saved as the next
~/.config/ai-video/gemini.key.N (chmod 600), and the clipboard is cleared. It never prints a key.

Each paid project has its own 100 voice requests a day, so one key per paid project adds 100.
Keys from free projects and keys already saved are skipped. Stops when every paid project
has a key, or after --minutes (default 20).

voice_build.gemini_paid_keys() picks the new files up on the next voice run; nothing to restart.
"""
import json, os, re, subprocess, sys, time, urllib.request, urllib.error, pwd

CFG = os.path.join(pwd.getpwuid(os.getuid()).pw_dir, ".config", "ai-video")
ENDINGS = os.path.join(CFG, ".gemini-paid-endings.json")  # last 4 chars + project, as AI Studio lists them
KEY_RE = re.compile(r"^[0-9A-Za-z_\-.]{30,200}$")  # any key format; it must also end like a key AI Studio lists


def saved_keys():
    out = {}
    for f in os.listdir(CFG):
        m = re.fullmatch(r"gemini\.key(?:\.(\d+))?", f)
        if m:
            try:
                out[open(os.path.join(CFG, f)).read().strip()] = int(m.group(1) or 1)
            except OSError:
                pass
    return out


def project_of(key, endings):
    for e in endings:
        if e.get("suf") and key.endswith(e["suf"]):
            return e["proj"]
    return None


def works(key):
    """'' when Google accepts the key, else Google's reason (it never contains the key). A network blip is retried."""
    for attempt in range(4):
        why = _check(key)
        if not why.startswith(("URLError", "TimeoutError", "socket", "OSError", "RemoteDisconnected")):
            return why
        time.sleep(3)
    return why + " (no internet connection)"


def _check(key):
    req = urllib.request.Request("https://generativelanguage.googleapis.com/v1beta/models?pageSize=1",
                                 headers={"x-goog-api-key": key})
    try:
        with urllib.request.urlopen(req, timeout=20) as r:
            return "" if r.status == 200 else f"HTTP {r.status}"
    except urllib.error.HTTPError as e:
        try:
            err = json.loads(e.read().decode()).get("error", {})
            why = err.get("message") or err.get("status") or ""
        except Exception:
            why = ""
        return f"HTTP {e.code} {why}".strip()[:240]
    except Exception as e:
        return f"{type(e).__name__}: {str(e)[:160]}"


def main():
    minutes = float(sys.argv[sys.argv.index("--minutes") + 1]) if "--minutes" in sys.argv else 20
    endings = json.load(open(ENDINGS))
    paid = {e["proj"] for e in endings}
    have = {project_of(k, endings) for k in saved_keys()} - {None}
    print(f"paid projects: {', '.join(sorted(paid))}; already have a key for: {', '.join(sorted(have)) or 'none'}", flush=True)
    last, end = None, time.time() + minutes * 60
    while time.time() < end and not paid <= have:
        clip = subprocess.run(["pbpaste"], capture_output=True, text=True).stdout.strip()
        known = clip != last and KEY_RE.match(clip) and (clip.startswith("AIza") or project_of(clip, endings))
        if known:
            last = clip
            keys = saved_keys()
            proj = project_of(clip, endings)
            if clip in keys:
                print(f"that key is already saved (paid key {keys[clip]})", flush=True)
            elif not proj:
                print("that key is from a free project; skipped", flush=True)
            elif proj in have:
                print(f"already have a key for {proj}; pick another paid project", flush=True)
            elif (why := works(clip)):
                print(f"Google refused the {proj} key ({why}); not saved", flush=True)
            else:
                n = max(keys.values(), default=0) + 1
                path = os.path.join(CFG, f"gemini.key.{n}")
                fd = os.open(path, os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o600)
                with os.fdopen(fd, "w") as fh:
                    fh.write(clip + "\n")
                have.add(proj)
                print(f"saved as paid key {n} ({proj})", flush=True)
            subprocess.run(["pbcopy"], input="", text=True)  # clear the clipboard
        time.sleep(0.3)
    print("done: " + ("every paid project has a key" if paid <= have else "time up"), flush=True)


# ---------------------------------------------------------------- the paste page (--page)
# the owner 2026-12-07: the clipboard watch kept missing copies, so the key goes in a paste box on a page that only this Mac can
# open (127.0.0.1). The page answers per box: saved, or Google's reason. Keys are never printed or logged.
PAGE_PORT = 4799


import threading
_SAVE = threading.Lock()  # the page can get the same form twice at once; one save at a time, the second sees "already saved"


def save_key(key, endings):
    """(ok, message) for one pasted key."""
    with _SAVE:
        return _save_key(key, endings)


def _save_key(key, endings):
    key = key.strip()
    if not KEY_RE.match(key):
        return False, "That doesn't look like an API key."
    keys = saved_keys()
    if key in keys:
        return True, f"Already saved (paid key {keys[key]})."
    proj = project_of(key, endings)
    if not proj:
        return False, "This key isn't from one of your paid projects."
    why = works(key)
    if why:
        return False, f"Google refused it: {why}"
    n = max(keys.values(), default=0) + 1
    fd = os.open(os.path.join(CFG, f"gemini.key.{n}"), os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o600)
    with os.fdopen(fd, "w") as fh:
        fh.write(key + "\n")
    print(f"saved as paid key {n} ({proj})", flush=True)
    return True, f"Saved as paid key {n} ({proj})."


def serve_page(minutes):
    import html, http.server, urllib.parse
    endings = json.load(open(ENDINGS))
    paid = sorted({e["proj"] for e in endings})
    state = {"msg": {}, "until": time.time() + minutes * 60}

    def body():
        have = {project_of(k, endings) for k in saved_keys()} - {None}
        rows = ""
        for i, p in enumerate(paid):
            ok, m = state["msg"].get(p, (None, ""))
            if p in have:
                rows += f'<div class="row done"><b>{html.escape(p)}</b><span>✓ saved</span></div>'
                continue
            note = f'<div class="m {"ok" if ok else "bad"}">{html.escape(m)}</div>' if m else ""
            rows += (f'<div class="row"><b>{html.escape(p)}</b><input type="password" name="k{i}" autocomplete="off" '
                     f'spellcheck="false" placeholder="Paste the key from AI Studio">{note}</div>')
        left = [p for p in paid if p not in have]
        foot = ('<button>Save</button>' if left else '<p class="all">All paid projects have a key. You can close this page.</p>')
        return f"""<!doctype html><meta charset="utf-8"><title>Paid voice keys</title>
<style>body{{font:15px -apple-system,system-ui;max-width:560px;margin:48px auto;padding:0 20px;color:#111}}
h1{{font-size:22px;margin:0 0 6px}}p{{color:#555;margin:0 0 22px}}.row{{margin:0 0 16px}}.row b{{display:block;margin:0 0 6px}}
input{{width:100%;box-sizing:border-box;padding:10px 12px;border:1px solid #ccc;border-radius:10px;font:14px ui-monospace,monospace}}
.done{{display:flex;justify-content:space-between;padding:10px 12px;background:#eefbf0;border-radius:10px}}.done span{{color:#147a2e;font-weight:600}}
.m{{font-size:13px;margin-top:5px}}.ok{{color:#147a2e}}.bad{{color:#b3261e}}button{{padding:10px 22px;border:0;border-radius:999px;background:#111;color:#fff;font:600 15px system-ui;cursor:pointer}}
.all{{color:#147a2e;font-weight:600}}</style>
<h1>Paid voice keys</h1><p>In AI Studio, press Copy API key on a project's row, then paste it in the box with the same name. Saved keys stay on this Mac only.</p>
<form method="post">{rows}{foot}</form>"""

    class H(http.server.BaseHTTPRequestHandler):
        def log_message(self, *a):
            pass

        def _send(self, code=200):
            b = body().encode()
            self.send_response(code)
            self.send_header("Content-Type", "text/html; charset=utf-8")
            self.send_header("Cache-Control", "no-store")
            self.send_header("Content-Length", str(len(b)))
            self.end_headers()
            self.wfile.write(b)

        def do_GET(self):
            self._send()

        def do_POST(self):
            n = int(self.headers.get("Content-Length") or 0)
            form = urllib.parse.parse_qs(self.rfile.read(min(n, 20000)).decode(), keep_blank_values=False)
            for i, p in enumerate(paid):
                v = (form.get(f"k{i}") or [""])[0].strip()
                if v:
                    state["msg"][p] = save_key(v, endings)
            self.send_response(303)
            self.send_header("Location", "/")
            self.end_headers()

    import threading
    srv = http.server.ThreadingHTTPServer(("127.0.0.1", PAGE_PORT), H)  # Chrome opens spare connections; one at a time hangs
    srv.daemon_threads = True
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    print(f"page: http://127.0.0.1:{PAGE_PORT}/", flush=True)
    while time.time() < state["until"]:
        time.sleep(1)
        have = {project_of(k, endings) for k in saved_keys()} - {None}
        if set(paid) <= have:
            time.sleep(20)  # let the page show "all saved"
            print("done: every paid project has a key", flush=True)
            break
    else:
        print("done: time up", flush=True)
    srv.shutdown()


if __name__ == "__main__":
    if "--page" in sys.argv:
        serve_page(float(sys.argv[sys.argv.index("--minutes") + 1]) if "--minutes" in sys.argv else 60)
    else:
        main()
