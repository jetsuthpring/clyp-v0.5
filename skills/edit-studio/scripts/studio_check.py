#!/usr/bin/env python3
"""studio_check.py [--fix] [--json]   Is this Mac ready for Clyp?

Checks Python (3.9 or newer), the packages the Studio's scripts need (numpy, soundfile, pillow, requests), ffmpeg + ffprobe,
Node.js, and Apple's command line tools (swiftc: face tracking). The Python checked is the Studio's own ($STUDIO_HOME/.venv,
default ~/edit-studio/.venv) when it exists, else the one running this.
  (no flag)  a plain report, and what to do about anything missing
  --json     {"ok", "python", "python_path", "venv", "modules": {...}, "tools": {...}, "missing": [...], "optional": [...]}
             ok = nothing required is missing; "optional" names the missing items the Studio runs without.
  --fix      makes the Studio's own Python once (python3 -m venv $STUDIO_HOME/.venv) and installs requirements.txt into it,
             from Apple's Python (command line tools) when it is there, else this one; if pip fails, it tries the other.
             Nothing goes into the system's Python (Homebrew's refuses anyway). ffmpeg, Node.js and the command line tools are
             not installed here: the report says how.
start_studio.sh runs --fix when that Python is missing or broken, and starts the app with STUDIO_PY set to it.

In a script, before importing a package:
    import studio_check; studio_check.need("numpy", "soundfile")
re-runs the script with the Studio's Python when this one lacks a package, or exits saying how to fix it."""
import glob, json, os, shutil, subprocess, sys

HERE = os.path.dirname(os.path.abspath(__file__))
HOME = os.path.expanduser(os.environ.get("STUDIO_HOME", "~/edit-studio"))
VENV = os.path.join(HOME, ".venv"); VPY = os.path.join(VENV, "bin", "python3")
MODULES = [("numpy", "numpy"), ("soundfile", "soundfile"), ("PIL", "pillow"), ("requests", "requests")]     # import name, package
OPTIONAL = ["requests", "xcode-tools"]          # the Studio runs without these (requests: other skills in the pack; the tools: face tracking)
HOW = {"ffmpeg": "brew install ffmpeg  (Homebrew: https://brew.sh)", "ffprobe": "comes with ffmpeg: brew install ffmpeg",
       "node": "install Node.js 22 or newer: brew install node  (or from https://nodejs.org)",
       "xcode-tools": "xcode-select --install  (Apple's command line tools, for face tracking)"}


def need(*mods):
    """Make sure this script can import mods: if not, re-run it with the Studio's Python, or exit saying how to fix it."""
    missing = []
    for m in mods:
        try:
            __import__(m)
        except ImportError:
            missing.append(m)
    if not missing:
        return
    me = os.path.abspath(sys.argv[0])
    if os.path.exists(VPY) and os.path.realpath(sys.prefix) != os.path.realpath(VENV) and os.environ.get("STUDIO_PY_RERUN") != me:
        os.environ["STUDIO_PY_RERUN"] = me                               # once: never loop if the Studio's Python lacks it too
        sys.stdout.flush(); sys.stderr.flush()
        os.execv(VPY, [VPY] + sys.argv)
    names = ", ".join(dict(MODULES).get(m, m) for m in missing)
    sys.exit(f"Python package(s) missing: {names}. Fix it once with: python3 {os.path.join(HERE, 'studio_check.py')} --fix"
             f"  (makes the Studio's own Python in {VENV})")


def _path():
    ver = lambda p: [int(x) if x.isdigit() else 0 for x in os.path.basename(os.path.dirname(p)).lstrip("v").split(".")]
    extra = ["/opt/homebrew/bin", "/usr/local/bin", os.path.expanduser("~/.volta/bin"), os.path.expanduser("~/.local/bin")] + \
            sorted(glob.glob(os.path.expanduser("~/.nvm/versions/node/*/bin")), key=ver)[-1:]          # nvm's newest (v22 after v9)
    return os.pathsep.join([os.environ.get("PATH", "")] + extra)


def _python(py):
    """Version and which packages import, for the interpreter py (run separately, so a broken one can't crash this)."""
    code = ("import json, sys\nr = {}\nfor m in sys.argv[1:]:\n    try:\n        __import__(m); r[m] = True\n"
            "    except Exception:\n        r[m] = False\nprint(json.dumps({'version': '%d.%d.%d' % tuple(sys.version_info[:3]), 'modules': r}))")
    try:
        out = subprocess.run([py, "-c", code] + [m for m, _ in MODULES], stdout=subprocess.PIPE, stderr=subprocess.PIPE, text=True, timeout=120).stdout
        return json.loads(out.strip().splitlines()[-1])
    except Exception:
        return None


def check():
    venv = os.path.exists(VPY)
    py = VPY if venv else sys.executable
    info = _python(py) or {"version": None, "modules": {m: False for m, _ in MODULES}}
    pth = _path(); tools = {t: shutil.which(t, path=pth) for t in ("ffmpeg", "ffprobe", "node")}
    try:                                                                 # `xcode-select -p` never opens Apple's install window; swiftc would
        r = subprocess.run(["xcode-select", "-p"], stdout=subprocess.PIPE, stderr=subprocess.PIPE, text=True, timeout=10)
        xc = r.stdout.strip() if r.returncode == 0 and r.stdout.strip() else None
    except Exception:
        xc = None
    tools["swiftc"] = shutil.which("swiftc", path=pth) if xc else None
    tools["xcode-tools"] = xc or (os.path.join(os.environ["CLYP_RUNTIME"], "face-tools") if os.environ.get("CLYP_RUNTIME") and os.path.isdir(os.path.join(os.environ["CLYP_RUNTIME"], "face-tools")) else None)   # the runtime ships the face tools built
    v = info.get("version")
    py_ok = bool(v) and tuple(int(x) for x in v.split(".")[:2]) >= (3, 9)
    missing = ([] if py_ok else ["python"]) + [pkg for m, pkg in MODULES if not info["modules"].get(m)] + \
              [t for t in ("ffmpeg", "ffprobe", "node", "xcode-tools") if not tools[t]]
    return {"ok": not [m for m in missing if m not in OPTIONAL], "python": v, "python_path": py, "venv": VENV if venv else None,
            "modules": {pkg: bool(info["modules"].get(m)) for m, pkg in MODULES}, "tools": tools, "missing": missing,
            "optional": [m for m in missing if m in OPTIONAL]}


def _bases():
    """The Pythons the Studio's own can be made from, best first: Apple's (/usr/bin/python3, from the command line tools: numpy
    and Pillow always have ready-made wheels for it), then the one running this (often Homebrew's newest, which pip may have to
    compile numpy for). Only 3.9 or newer; Apple's only when the tools are installed (else /usr/bin/python3 opens an install window)."""
    out = []
    rt = os.environ.get("CLYP_RUNTIME")                                  # Clyp's bundled runtime: its Python already has every package
    if rt and os.access(os.path.join(rt, "bin", "python3"), os.X_OK):
        return [os.path.join(rt, "bin", "python3")]
    if sys.platform == "darwin" and os.path.exists("/usr/bin/python3"):
        try:
            if subprocess.run(["xcode-select", "-p"], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, timeout=10).returncode == 0:
                out.append("/usr/bin/python3")
        except Exception:
            pass
    if sys.executable:
        out.append(sys.executable)
    ok, seen = [], set()
    for py in out:                                                       # /usr/bin/python3 hands over to the tools' own: one Python
        try:
            r = subprocess.run([py, "-c", "import os, sys; print(int(sys.version_info >= (3, 9)), os.path.realpath(sys.executable))"],
                               stdout=subprocess.PIPE, stderr=subprocess.DEVNULL, text=True, timeout=60)
            good, real = r.stdout.strip().split(" ", 1)
        except Exception:
            continue
        if good == "1" and real not in seen:
            ok.append(py); seen.add(real)
    return ok


def _pip(log):
    pip = [VPY, "-m", "pip", "install", "--disable-pip-version-check", "-q", "-r", os.path.join(HERE, "requirements.txt")]
    if os.environ.get("CLYP_RUNTIME") and subprocess.run(pip[:-2] + ["--no-index"] + pip[-2:], stdout=log, stderr=log).returncode == 0:
        return True                                                      # the runtime's packages cover it: nothing downloaded
    r = subprocess.run(pip, stdout=log, stderr=log)
    if r.returncode:                                                     # an old pip can miss newer wheels: update it and try again
        subprocess.run([VPY, "-m", "pip", "install", "--disable-pip-version-check", "-q", "--upgrade", "pip"], stdout=log, stderr=log)
        r = subprocess.run(pip, stdout=log, stderr=log)
    return r.returncode == 0


def fix(log=sys.stdout):
    """Make the Studio's own Python and install the packages into it. True when it worked. An existing one is topped up first;
    when pip can't install into it (say, no wheels yet for a brand-new Python), it is made again from the next Python in _bases()."""
    bases = _bases()
    if not bases:
        print(f"This Python is {sys.version.split()[0]}; the Studio needs 3.9 or newer (Apple's command line tools have one: xcode-select --install).", file=log)
        return False
    if os.path.exists(VPY):
        print("Installing numpy, soundfile, pillow and requests into the Studio's own Python…", file=log, flush=True)
        if _pip(log):
            return True
        print("That didn't work with the Studio's current Python: making it again.", file=log, flush=True)
    for base in bases:
        print(f"Making the Studio's own Python in {VENV} from {base} (one time)…", file=log, flush=True)
        os.makedirs(HOME, exist_ok=True)
        r = subprocess.run([base, "-m", "venv"] + (["--clear"] if os.path.isdir(VENV) else []) + (["--system-site-packages"] if os.environ.get("CLYP_RUNTIME") else []) + [VENV], stdout=log, stderr=log)
        if r.returncode or not os.path.exists(VPY):
            print(f"Couldn't make it from {base} (python3 -m venv failed).", file=log)
            continue
        print("Installing numpy, soundfile, pillow and requests into it (about a minute the first time)…", file=log, flush=True)
        if _pip(log):
            return True
        print(f"pip couldn't install the packages with {base}" + (": trying the next Python." if base != bases[-1] else " (no internet connection?)."), file=log)
    return False


def report(c):
    yes = lambda b: "ok" if b else "MISSING"
    where = ("the Studio's own: " + c["venv"]) if c["venv"] else (c["python_path"] + ", no Studio Python yet")
    L = ["Clyp check", f"  Python {c['python'] or '?'}  ({where})  {yes('python' not in c['missing'])}"]
    for pkg, ok in c["modules"].items():
        L.append(f"  {pkg:12s}{yes(ok)}" + ("  (optional)" if pkg in OPTIONAL and not ok else ""))
    for t in ("ffmpeg", "ffprobe", "node"):
        L.append(f"  {t:12s}{yes(c['tools'][t])}")
    L.append(f"  {'xcode-tools':12s}{yes(c['tools']['xcode-tools'])}" + ("" if c["tools"]["xcode-tools"] else "  (optional: face tracking needs it)"))
    if not c["missing"]:
        L.append("All set.")
    else:
        pk = [m for m in c["missing"] if m in dict(MODULES).values()]
        if pk:
            L.append(f"Python packages: python3 {os.path.join(HERE, 'studio_check.py')} --fix  (installs {', '.join(pk)} into the Studio's own Python)")
        if "python" in c["missing"]:
            L.append("Python 3.9 or newer: xcode-select --install  (Apple's command line tools include it)")
        for m in c["missing"]:
            if m in HOW:
                L.append(f"{m}: {HOW[m]}")
        L.append("Ready to use (the optional items can wait)." if c["ok"] else "Not ready yet: fix the MISSING items above.")
    return "\n".join(L)


if __name__ == "__main__":
    as_json = "--json" in sys.argv
    if "--fix" in sys.argv:
        before = check()
        if [m for m in before["missing"] if m in dict(MODULES).values()] or not before["venv"]:
            fix(sys.stderr if as_json else sys.stdout)
    c = check()
    print(json.dumps(c, indent=1) if as_json else report(c))
    sys.exit(0 if c["ok"] else 1)
