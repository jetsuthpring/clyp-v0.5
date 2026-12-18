"""A Mac's own python3 has no numpy, Pillow or soundfile: they live in Clyp's private Python (~/edit-studio/.venv, made by creator setup).
`import needs_py` at the top of a script runs it again there when one of them is missing. Without Clyp it stops with the one line that fixes it."""
import importlib.util, os, sys
missing = [m for m in ("numpy", "PIL", "soundfile") if importlib.util.find_spec(m) is None]
if missing:
    py = os.path.expanduser(os.environ.get("STUDIO_HOME", "~/edit-studio")) + "/.venv/bin/python3"
    if os.path.exists(py) and os.path.realpath(sys.prefix) != os.path.realpath(os.path.dirname(os.path.dirname(py))) and os.environ.get("NEEDS_PY_RERUN") != os.path.abspath(sys.argv[0]):
        os.environ["NEEDS_PY_RERUN"] = os.path.abspath(sys.argv[0])       # once per script: never loop if that Python lacks them too, and a script it starts still gets its own go
        sys.stdout.flush(); sys.stderr.flush(); os.execv(py, [py] + sys.argv)
    check = os.path.expanduser("~/.claude/skills/edit-studio/scripts/studio_check.py")
    fix = f"python3 {check} --fix" if os.path.exists(check) else f"{sys.executable} -m pip install --user " + " ".join({"PIL": "pillow"}.get(m, m) for m in missing)
    sys.exit(f"This step needs {', '.join(missing)}. Fix it once with: {fix}")
