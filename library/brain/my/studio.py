"""The Studio side of Burmese (Part 2): what the aurai-burmese skill tells Claude to run at each hand-off.
Everything here is a layer beside the engine's pack: his scripts run unchanged, on inputs this writes.

    python3 -m my.studio lang                      my | en | auto...  (Studio config "language", else the profile's, else en)
    python3 -m my.studio prep <project> [--engine auto|scribe|omni]
          `videos added` on a Myanmar account, INSTEAD of studio_prep.py --quick: switches the project to Burmese, writes the
          Burmese work/el.json (ElevenLabs Scribe `my` first, the on-device Omnilingual model if Scribe can't), marks
          standalone fillers so the engine's cut treats them like "um", then runs the engine's studio_prep.py --quick unchanged.
          Lists the transcriber's dropped-letter spots (the review gate).
    python3 -m my.studio words <project>           after studio_cut.py --final: work/burmese/words.json (cut words with "။"
                                                   at pauses) for styles that take a words file
    python3 -m my.studio build <composition> [--style ID] [--at 1,3,6] [inject options]
          after the style writes its HyperFrames composition, before its render: my.inject, then my.qa; exit 1 if QA fails
    python3 -m my.studio pil -- <pack script> [args]   a Pillow-drawn style's script, unchanged, with Burmese shaping
    python3 -m my.studio gate <project>            the review gate before a final render: exit 1 while any spot is open
    python3 -m my.studio styles [ID]               how each style takes Burmese (inject / wrapper / pil / not yet), and why
"""
import argparse, json, os, subprocess, sys

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.dirname(HERE))
from brain import paths

STUDIO_HOME = os.path.expanduser(os.environ.get("STUDIO_HOME", "~/edit-studio"))
S = f"{paths.ROOT}/.claude/skills/edit-studio/scripts"

# How each catalog style takes Burmese. "inject": HyperFrames composition -> my.studio build. "pil": text drawn with
# Pillow -> run its script through my.studio pil (and inject too if it also writes a composition). "wrapper": a module in
# my/styles/. "captions": my.captions. A note says what the style needs beyond that. Kept in step with the pairs list
# (burmese-styles-progress.md in the shared notes).
STYLES_FILE = f"{HERE}/styles.json"


def styles():
    try:
        return json.load(open(STYLES_FILE, encoding="utf-8"))
    except (OSError, ValueError):
        return {}


def lang():
    def rd(f):
        try:
            return json.load(open(f, encoding="utf-8"))
        except (OSError, ValueError):
            return {}
    cfg = rd(f"{STUDIO_HOME}/config.json")
    prof = rd(os.path.expanduser("~/.claude/creator-profile/profile.json"))
    return str(cfg.get("language") or prof.get("language") or "en").lower()


def project(x):
    p = os.path.abspath(x)
    if os.path.isfile(f"{p}/project.json"):
        return p
    q = f"{STUDIO_HOME}/projects/{x}"
    if os.path.isfile(f"{q}/project.json"):
        return q
    raise SystemExit(f"no Studio project {x!r}")


def prep(proj, engine="auto"):
    from my import transcribe
    p = project(proj)
    transcribe.enable(p)
    J = transcribe.run(p, engine=engine, prep=True)
    spots = (J.get("_burmese") or {}).get("review") or []
    print(f"Burmese prep done: {sum(1 for w in J['words'] if w.get('type', 'word') == 'word')} chunks "
          f"({J.get('_engine')}), {(J.get('_burmese') or {}).get('fillers', 0)} filler(s) marked, {len(spots)} spot(s) to read")
    return J


def words(proj):
    from my import captions
    W = captions.burmese_words(project(proj))
    print(f"work/burmese/words.json: {len(W)} chunks, {sum(str(w['w']).endswith('။') for w in W)} sentence ends")
    return W


def build(comp, style=None, at=None, **kw):
    from my import inject, qa
    info = styles().get(style or "", {})
    opts = dict(info.get("inject") or {})
    opts.update({k: v for k, v in kw.items() if v is not None})
    r = inject.inject(comp, **opts)
    if r["status"] == "skip":
        return 0
    R = qa.run(comp, at or info.get("qa_at") or [0.5, 2.0, 4.0])
    print(qa.summary(R))
    return 0 if R["pass"] else 1


def gate(proj):
    from my import captions
    p = project(proj)
    items = captions.open_items(p)
    for i in items:
        print(f"READ {i['n']}: {i['what']}")
    print(f"{len(items)} transcriber spot(s) open" + (": read them, fix (a word edit) or mark them "
          "(python3 -m my.captions <project> --mark N --as fixed|ok) before the final" if items else ": the final can render"))
    return 1 if items else 0


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("cmd", choices=["lang", "prep", "words", "build", "pil", "gate", "styles"])
    ap.add_argument("target", nargs="?")
    ap.add_argument("--engine", default="auto"); ap.add_argument("--style"); ap.add_argument("--at")
    ap.add_argument("--lh", type=float); ap.add_argument("--wrap", action="store_true", default=None)
    ap.add_argument("--no-fit", dest="do_fit", action="store_false", default=None)
    argv = sys.argv[1:]
    if argv[:1] == ["pil"]:       # everything after `pil` (and an optional --) belongs to the pack script
        rest = argv[1:]
        rest = rest[1:] if rest[:1] == ["--"] else rest
        return subprocess.run([sys.executable, "-m", "my.run", *rest], cwd=os.path.dirname(HERE),
                              env=dict(os.environ, PYTHONPATH=os.path.dirname(HERE))).returncode
    a = ap.parse_args(argv)      # options may come before or after the target (an earlier version dropped those after it)
    if a.cmd == "lang":
        print(lang()); return 0
    if a.cmd == "styles":
        for k, v in sorted(styles().items()):
            if a.target and a.target != k:
                continue
            if not a.target:                       # the list: one line each
                print(f"{k:40s} {v.get('how', '?'):9s} {v.get('wrapper') or ''}")
                continue
            print(f"{k}: {'works in Burmese' if v.get('pass') else 'NOT YET'} (route {v.get('route')})")
            if v.get("command"): print(f"steps:   {v['command']}")
            if v.get("wrapper"): print(f"wrapper: {v['wrapper']}")
            if v.get("inject"): print(f"fixer options: {json.dumps(v['inject'])}")
            print(f"{'notes' if v.get('pass') else 'why not'}:   {v.get('note', '')}")
            if v.get("pair"): print(f"pair:    {v['pair']}")
        return 0
    if not a.target:
        raise SystemExit(f"{a.cmd} needs a project or composition")
    if a.cmd == "prep":
        prep(a.target, a.engine); return 0
    if a.cmd == "words":
        words(a.target); return 0
    if a.cmd == "gate":
        return gate(a.target)
    if a.cmd == "build":
        at = [float(x) for x in a.at.split(",")] if a.at else None
        return build(a.target, a.style, at, lh=a.lh, wrap_lines=a.wrap, do_fit=a.do_fit)


if __name__ == "__main__":
    sys.exit(main() or 0)
