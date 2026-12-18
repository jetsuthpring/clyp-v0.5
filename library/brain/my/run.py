"""Run one of the engine's pack scripts UNCHANGED with Burmese shaping in Pillow (my/pilshape.py), in it and in every Python it
starts (a pack shell script that calls python3 gets it too).

    python3 -m my.run [--soft-enc] <pack script.py | script.sh> [args ...]

--soft-enc: take the script's own no-VideoToolbox branch (this Mac has no HEVC hardware encoder), like
library/faces/work/_shared/soft_enc.py. English output is never affected: pilshape only acts on strings with Myanmar letters,
and nothing here runs unless this command is used.
"""
import os, runpy, subprocess, sys

HERE = os.path.dirname(os.path.abspath(__file__))
BRAIN = os.path.dirname(HERE)


def env():
    e = dict(os.environ, AURAI_MY_PIL="1", AURAI_MY_BRAIN=BRAIN)
    e["PYTHONPATH"] = os.pathsep.join([f"{HERE}/pyhook"] + [p for p in e.get("PYTHONPATH", "").split(os.pathsep) if p])
    return e


def main():
    a = sys.argv[1:]
    soft = a and a[0] == "--soft-enc"
    if soft:
        a = a[1:]
    if not a:
        raise SystemExit(__doc__)
    script = os.path.abspath(a[0])
    os.environ.update(env())
    if not script.endswith(".py"):
        sys.exit(subprocess.run(a, env=os.environ).returncode)
    sys.path.insert(0, BRAIN)
    from my import pilshape
    pilshape.install()
    sys.argv = a
    sys.path.insert(0, os.path.dirname(script))
    if soft:
        for m in ("numpy", "soundfile"):
            try:
                __import__(m)
            except Exception:
                pass
        sys.platform = "linux"
    runpy.run_path(script, run_name="__main__")


if __name__ == "__main__":
    main()
