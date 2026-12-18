#!/usr/bin/env python3
"""Full Visual: the caption words take the transcript's spelling, letter for letter.

the owner 2026-12-17: "make sure the AI uses the transcript that it shows me down below, because I check it and verify it, and
then I click Proceed ... I'm still noticing some caption errors." The captions are built from clean-cut-words.json (the cut's
timed words, from the transcriber), and the old respell step left them different from transcript.md in dozens of places
(81 on jesus-ressurection: "Talmud" captioned as "ထောက်မှတ်"). This lines the two texts up character by character and gives
every timed word the transcript's letters for its stretch, so the joined caption words ARE the transcript (spaces and
punctuation aside). A word the transcript dropped is removed; letters the transcript added go to the word before.

usage: fv_respell.py <clean-cut-words.json> <transcript.md>   (rewrites the words file; prints a one-line report)
"""
import difflib, json, re, sys, unicodedata

SKIP = re.compile(r"[\s၊။,.!?\"'“”‘’()\[\]\-—–:;#*_`~]")


def strip(s):
    return SKIP.sub("", unicodedata.normalize("NFC", s))


def strip_map(s):
    """the stripped text, and for each of its letters the index in s"""
    out, idx = [], []
    for i, ch in enumerate(s):
        if not SKIP.match(ch):
            out.append(ch); idx.append(i)
    return "".join(out), idx


def joins_back(ch):
    # a mark that belongs to the letter before it (vowel signs, tone marks, asat, medials): never start a word with one
    return unicodedata.category(ch) in ("Mn", "Mc") or ch in "်ျြွှ"


def main(words_f, tr_f):
    raw = json.load(open(words_f, encoding="utf-8"))
    words = raw if isinstance(raw, list) else raw.get("words", [])
    tr = open(tr_f, encoding="utf-8").read()
    tr = unicodedata.normalize("NFC", "\n".join(l for l in tr.splitlines() if not l.lstrip().startswith("#")))   # a markdown title is not spoken
    a, amap = strip_map(tr)
    ends_before = lambda i: i == 0 or bool(re.match(r"[\s\u104a\u104b.!?]", tr[amap[i] - 1] if amap[i] > 0 else " "))
    pieces = [strip(w.get("w", "")) for w in words]
    b = "".join(pieces)
    if not a or not b:
        print("respell: nothing to do"); return 0
    before = sum(1 for _ in [0] if a != b)
    # boundary k of b (0..len b) -> a position; later opcodes win, so letters only the transcript has join the word before
    pos = [0] * (len(b) + 1)
    sm = difflib.SequenceMatcher(None, a, b, autojunk=False)
    locked = -1                                # a boundary a sentence-start insert set: the next stretch can't move it
    for tag, i1, i2, j1, j2 in sm.get_opcodes():
        for k in range(j1, j2 + 1):
            if k == locked:
                continue
            if tag == "equal":
                pos[k] = i1 + (k - j1)
            elif j2 > j1:
                pos[k] = i1 + round((k - j1) * (i2 - i1) / (j2 - j1))
            else:   # words only the transcript has: they start the next sentence after a full stop, else end the word before
                if i1 < len(a) and ends_before(i1):
                    pos[k] = i1; locked = k
                else:
                    pos[k] = i2
    pos[0], pos[-1] = 0, len(a)
    for k in range(1, len(pos)):
        pos[k] = max(pos[k], pos[k - 1])
    out, k, changed = [], 0, 0
    bounds = []
    for p in pieces:
        bounds.append((k, k + len(p))); k += len(p)
    cuts = [pos[s] for s, _ in bounds] + [len(a)]
    for n in range(1, len(cuts) - 1):        # a word never starts on a mark or right after a stacking sign
        c = cuts[n]
        while c < len(a) and (joins_back(a[c]) or (c > 0 and a[c - 1] == "္")):
            c += 1
        cuts[n] = max(c, cuts[n - 1])
    for n in range(1, len(cuts)):
        cuts[n] = max(cuts[n], cuts[n - 1])
    orig = lambda c: amap[c] if c < len(a) else len(tr)
    for n, w in enumerate(words):
        lo = 0 if n == 0 else orig(cuts[n])
        hi = len(tr) if n == len(words) - 1 else orig(cuts[n + 1])
        t = " ".join(tr[lo:hi].split()) if cuts[n] < cuts[n + 1] else ""   # the transcript's own letters and punctuation
        if not t:
            changed += 1; continue           # the transcript dropped this word
        if t != w.get("w", ""):
            changed += 1
        out.append({**w, "w": t})
    assert strip("".join(x["w"] for x in out)) == a
    if isinstance(raw, list):
        raw = out
    else:
        raw["words"] = out
    json.dump(raw, open(words_f, "w", encoding="utf-8"), ensure_ascii=False)
    print(f"respell: {changed} of {len(words)} words took the transcript's spelling; captions = transcript" if before else "respell: already the transcript")
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1], sys.argv[2]))
