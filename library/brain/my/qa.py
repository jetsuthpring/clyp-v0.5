"""Burmese quality bar for one composition (Part 2): what a Myanmar viewer would see wrong, before anything is rendered.

    python3 -m my.qa <composition folder | index.html> [--at 1,2.5,6] [--shots DIR] [--json]

Runs the static check (my.inject --check: dotted-circle risks in the files, glyphs a face lacks) and then loads the page
in the same headless Chrome HyperFrames renders with (my/qa.mjs), seeking the composition's timeline to each time, and
lists for every Burmese run on screen:
  dotted      a dependent mark with no letter before it in its own text run (Chrome draws a dotted circle)
  unwrapped   Burmese the fixer didn't reach (no Myanmar face, the style's tracking)
  font        the run draws in something other than an AURAi MY face (or that face never loaded)
  tracking    letter-spacing isn't 0 on the run
  clipped     a box that clips (overflow / clip-path) cuts into the run's marks band
  off-frame   the run runs past the frame edge
PASS = none of those, and no missing glyphs. Exit 1 otherwise. --json prints the whole report; --shots saves a PNG per time.
"""
import argparse, glob, json, os, subprocess, sys

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.dirname(HERE))
from my import inject

HOME = "@@CLYP_HOME@@/.home"


def _find(pattern):
    hits = sorted(glob.glob(pattern))
    return hits[-1] if hits else None


def tools():
    pup = _find(f"{HOME}/.npm/_npx/*/node_modules/puppeteer-core")
    chrome = _find(f"{HOME}/.cache/hyperframes/chrome/chrome-headless-shell/*/chrome-headless-shell-*/chrome-headless-shell")
    if not (pup and chrome):
        raise SystemExit("no puppeteer-core / chrome-headless-shell under .home (run any HyperFrames render once)")
    return pup, chrome


def run(target, at=(0.5, 2.0, 4.0), shots=None):
    p = target if not os.path.isdir(target) else os.path.join(target, "index.html")
    p = os.path.abspath(p)
    static = inject.check(p)
    pup, chrome = tools()
    cmd = ["node", f"{HERE}/qa.mjs", pup, chrome, p, ",".join(str(t) for t in at)]
    if shots:
        os.makedirs(shots, exist_ok=True); cmd += ["--shots", os.path.abspath(shots)]
    r = subprocess.run(cmd, capture_output=True, text=True, timeout=300)
    try:
        dom = json.loads(r.stdout.strip().splitlines()[-1])
    except (ValueError, IndexError):
        raise SystemExit(f"qa.mjs failed: {(r.stderr or r.stdout)[-800:]}")
    problems = [dict(x, t=t["t"]) for t in dom["times"] for x in t["problems"]]
    warnings = [dict(x, t=t["t"]) for t in dom["times"] for x in t.get("warnings", [])]
    text = " ".join(run["text"] for t in dom["times"] for run in t["runs"])
    used = sorted({x["font"] for t in dom["times"] for x in t["runs"] if x["font"] in inject.TWIN_FILES})
    # the faces the runs really draw in (a page declares every twin its families map to, used or not)
    missing = inject.missing_glyphs(text, used) if used else static["missing_glyphs"]
    ok = not problems and not missing and not static["dotted"] and dom.get("injected")
    return {"pass": bool(ok), "injected": dom.get("injected"), "static": static, "missing_glyphs": missing,
            "problems": problems, "warnings": warnings, "runs": sum(len(t["runs"]) for t in dom["times"]), "errors": dom.get("errors", []),
            "times": dom["times"]}


def summary(R):
    lines = [f"{'PASS' if R['pass'] else 'FAIL'}  {R['runs']} Burmese runs on screen; injected={R['injected']}; "
             f"missing_glyphs={sum(len(v) for v in R['missing_glyphs'].values())}; dotted(files)={len(R['static']['dotted'])}; "
             f"problems={len(R['problems'])}; warnings={len(R.get('warnings', []))}"]
    seen = set()
    for x in R["problems"]:
        k = (x["kind"], x.get("text"))
        if k in seen:
            continue
        seen.add(k)
        lines.append(f"  {x['kind']:<10} t={x['t']}  {x.get('text', '')!r}  " + json.dumps({a: b for a, b in x.items() if a not in ('kind', 'text', 't')}, ensure_ascii=False))
    for x in R.get("warnings", [])[:8]:
        lines.append(f"  WARN {x['kind']} t={x['t']}  {x['text']!r} / {x['other']!r}  overlap {x['overlap']} px: look at this frame")
    for d in R["static"]["dotted"][:10]:
        lines.append(f"  dotted     {d}")
    for e in R["errors"][:5]:
        lines.append(f"  page error {e}")
    return "\n".join(lines)


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("target"); ap.add_argument("--at", default="0.5,2,4"); ap.add_argument("--shots"); ap.add_argument("--json", action="store_true")
    a = ap.parse_args()
    R = run(a.target, [float(x) for x in a.at.split(",")], a.shots)
    print(json.dumps(R, ensure_ascii=False, indent=1) if a.json else summary(R))
    sys.exit(0 if R["pass"] else 1)


if __name__ == "__main__":
    main()
