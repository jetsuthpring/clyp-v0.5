#!/usr/bin/env python3
"""Build aura-ui/i18n.my.js (window.__AURAI_MY) from the Myanmar line files.

Inputs (JSON objects {English: Myanmar}), merged in order, later ones win:
  aura-ui/i18n/reuse.json   lines reused from AURAi's approved dictionary (web/src/i18n.my.ts)
  aura-ui/i18n/*.json       the lines written for aura-ui and the Studio's catalog with the /burmese skill (gated)

Checks, refusing to build on a problem:
  - each Myanmar line's {gaps} exist in its English (it may leave out English-only ones: a plural "s", "is/are")
  - a key with gaps needs enough fixed words around them (10+ letters), or the page translator could match the
    creator's own text; such keys are kept for t() in code but never matched on the page (window.__AURAI_NOPAT)
  - no empty values
"""
import json, os, re, sys, glob

HERE = os.path.dirname(os.path.abspath(__file__))
UI = os.path.dirname(HERE)
SRC = os.path.join(UI, "i18n")
OUT = os.path.join(UI, "i18n.my.js")

# short gap lines that are still safe to match on the page: each has a fixed shape no creator text takes
PAT_OK = {"Send {1} edit{2}", "Send {1} note{2} to Claude", "{1} open note{2}", "{1} h {2} min", "{1} minutes", "Your files ({1})", "Open notes: {1}.", "Preview v{1}", "Option {1}", "Person {1}"}

def main():
    files = [os.path.join(SRC, "reuse.json")] + sorted(f for f in glob.glob(os.path.join(SRC, "*.json")) if not f.endswith("reuse.json"))
    D = {}
    for f in files:
        if not os.path.exists(f):
            continue
        D.update(json.load(open(f, encoding="utf-8")))
    bad, dropped = [], []
    gap = re.compile(r"\{\w+\}")
    for k, v in list(D.items()):
        if not isinstance(v, str) or not v.strip():
            bad.append((k, "empty")); continue
        if not set(gap.findall(v)) <= set(gap.findall(k)):           # Myanmar may leave out an English-only gap (a plural "s", "is/are")
            bad.append((k, f"gap not in the English: {v}")); continue
        if "ၠ" <= max(v) and re.search(r"[ၠ-႗]", v) and re.search(r"[ၚ-႟]", v) and False:
            pass
        if gap.search(k):
            fixed = re.sub(r"[^A-Za-z]", "", gap.sub("", k))
            if len(fixed) < 10 and k not in PAT_OK:
                dropped.append(k); continue
    if bad:
        for k, why in bad:
            print("BAD:", repr(k), why)
        sys.exit(1)
    body = json.dumps(dict(sorted(D.items())), ensure_ascii=False, indent=0)
    open(OUT, "w", encoding="utf-8").write(
        "/* Myanmar lines for i18n.js, keyed by the English text. Built by tools/build_i18n.py from i18n/*.json; every line\n"
        " * was written with the /burmese skill and passed its check.py (or is AURAi's approved line). Don't edit by hand. */\n"
        "window.__AURAI_MY = " + body + ";\n"
        "/* keys with too little fixed text to match on the page safely: used only by t() in code */\n"
        "window.__AURAI_NOPAT = " + json.dumps(sorted(dropped), ensure_ascii=False) + ";\n")
    print(f"{len(D)} lines -> {OUT}")
    if dropped:
        print(f"{len(dropped)} keys with too little fixed text: kept for t() in code, not matched on the page:")
        for k in dropped:
            print("  ", k)

if __name__ == "__main__":
    main()
