"""Burmese word tokens -> whole, syllable-safe phrase chunks (Phase 9; no Burmese is written here, only re-joined).

Why: every Studio style joins transcript words with a space and animates word by word. Burmese has no spaces between
words, only between phrases, so a token must be a whole phrase chunk:
  - Scribe returns letter pieces ("လု" + "ပ်") with no spacing item between pieces of one chunk: join them back into
    the chunk Scribe wrote (AURAi scripts/stt_scribe.py words_of(), copied, not imported).
  - a token that starts with a dependent mark (vowel sign, medial, asat...) can't stand alone (it draws as a dotted
    circle): glue it to the one before, and list it for a human read (the transcriber dropped a letter).
  - an on-device transcript often spaces every syllable ("ပြင်ဆင် ပါ လို့"): particles and postpositions that only
    ever follow a word are glued to the word before when the speaker didn't pause between them.
English tokens are never touched.
"""
import re

MY = "က-႟ꧠ-ꧾꩠ-ꩿ"
HAS_MY = re.compile(f"[{MY}]")
DEP = set()
for a, b in ((0x102B, 0x103E), (0x1056, 0x1059), (0x105E, 0x1060), (0x1062, 0x1064), (0x1067, 0x106D), (0x1071, 0x1074),
             (0x1082, 0x108D), (0x108F, 0x108F), (0x109A, 0x109D), (0xAA7B, 0xAA7D), (0xA9E5, 0xA9E5), (0x200C, 0x200D)):
    DEP.update(range(a, b + 1))
# particles / postpositions / verb endings that never start a phrase (closed list; a longer form first)
PARTICLES = sorted("""ရဲ့ ကို က မှာ မှ နဲ့ နှင့် တယ် ပါတယ် ပါ လို့ တော့ လည်း လဲ တွေ ပဲ ဘူး ပါဘူး မယ် တဲ့ ပြီ ပြီး ရင် ဆိုရင်
ချင်တယ် ချင် ခဲ့တယ် ခဲ့ တာ ဖို့ အတွက် ထဲ ပေမယ့် ပေမဲ့ ပေါ့ နော် လား ကြ ကြတယ် နေတယ် သလို ဆိုတာ ဆိုတဲ့ တို့ ကတော့
မှာပါ မှာလည်း ကိုလည်း နဲ့လည်း ပဲ ပါပြီ ရှိတယ်""".split(), key=len, reverse=True)
GLUE_GAP = 0.25   # seconds: a particle after a longer pause is left as its own token (the speaker paused there)


# Spoken fillers (a hesitation sound standing alone as its own chunk). the engine's studio_cut.py only knows English fillers
# ("um", "uh"...): a Burmese one would stay in the cut. So in our el.json a standalone filler chunk is written as "um"
# with the Burmese kept in "_my": his cut then drops it (or keeps it) exactly as the creator's fillers switch says.
# Closed list, exact whole-chunk matches only: "အင်း" (also "yes") and "ဟို" (also "that") are NOT here.
FILLERS = {"အမ်း", "အမ်", "အမ်မ်", "အမ်းမ်", "အာ", "အား", "အ", "အဲ့ဟို", "အူး"}


def mark_fillers(words):
    """Standalone Burmese filler chunks -> text "um", original in "_my" (idempotent). Returns how many were marked."""
    n = 0
    for w in words:
        t = str(w.get("text") or "").strip()
        if w.get("type", "word") == "word" and t in FILLERS and "_my" not in w:
            w["_my"] = t; w["text"] = "um"; n += 1
    return n


def is_my(t):
    return bool(HAS_MY.search(t or ""))


def scribe_join(words):
    """Scribe's word list (with 'spacing' items) -> tokens with letter pieces joined; other items kept in place."""
    out, glue = [], False
    for w in words:
        kind, t = w.get("type", "word"), str(w.get("text") or "")
        if kind != "word" or not t.strip():
            if kind != "spacing":
                out.append(dict(w))
            glue = False
            continue
        cur = dict(w, text=t.strip())
        prev = out[-1] if out and out[-1].get("type", "word") == "word" else None
        if glue and prev and (HAS_MY.search(prev["text"][-1:]) or HAS_MY.search(cur["text"][:1])):
            prev["text"] += cur["text"]; prev["end"] = cur["end"]
        else:
            out.append(cur)
        glue = True
    return out


def phrase_join(words, gap=GLUE_GAP):
    """Glue dependent-mark starts and trailing particles to the token before (Burmese only, no pause between)."""
    out = []
    for w in words:
        t = str(w.get("text") or "")
        prev = out[-1] if out and out[-1].get("type", "word") == "word" else None
        if w.get("type", "word") == "word" and prev and is_my(t) and is_my(prev["text"]) and (
                ord(t[0]) in DEP or (float(w["start"]) - float(prev["end"]) <= gap and is_particle_run(t))):
            # a dependent-mark start can never stand alone (it draws as a dotted circle), so it is glued even after a
            # pause; that is always a transcriber error (a dropped consonant) and is listed for a human read
            if ord(t[0]) in DEP:
                prev.setdefault("_review", []).append(f"dropped letter before '{t[:6]}' at {float(w['start']):.2f}s")
            prev["text"] += t; prev["end"] = w["end"]
        else:
            out.append(dict(w))
    return out


def is_particle_run(t):
    """t is made only of particles back to back ("ပါလို့", "ကိုလည်း")"""
    while t:
        p = next((p for p in PARTICLES if t.startswith(p)), None)
        if not p:
            return False
        t = t[len(p):]
    return True


def inner_syllable_spaces(text):
    """Spaces that split a syllable (a space followed by a dependent mark): always wrong in Burmese."""
    return [m.start() for m in re.finditer(r" (?=[ါ-ှၖ-ၙၞ-ၠၢ-ၤၧ-ၭၱ-ၴႂ-ႍ])", text)]
