"""Burmese transcript for a Studio project, BEFORE the engine's prep (Phase 9, a separate release behind a switch).

    python3 -m my.transcribe <project> [--engine auto|scribe|omni] [--prep]

the engine's studio_prep.py skips every step whose output already exists. So this writes <project>/work/el.json itself, in the
exact Scribe shape his pipeline reads, and then (with --prep) runs studio_prep.py --quick UNCHANGED: the rough cut,
cut_words.json and every style's captions are then built from whole Burmese phrase chunks.
  - language "my" always (the creator profile's "en" would make Scribe hear Burmese as English);
  - engine auto (the default; the owner 2026-11-08: "use elevenlabs as first option") = ElevenLabs Scribe first, through
    the engine's own stt.py (the key from the environment or shell profile, about $0.22 an hour of audio), letter pieces
    joined; with no key, or if Scribe fails, the on-device Omnilingual model (~/.claude/skills/edit/tools/omni_asr.py,
    free) with a printed note. --engine omni = on device only;
  - tokens re-joined into phrase chunks (my/chunks.py); nothing is translated, corrected or invented.
The switch: <project>/work/burmese.json {"captions": true}. Without it this refuses (a project is English unless switched).
"""
import argparse, json, os, pwd, subprocess, sys, tempfile, time

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.dirname(HERE))
from brain import paths
from my import chunks

STUDIO_SCRIPTS = f"{paths.ROOT}/.claude/skills/edit-studio/scripts"
REAL_HOME = pwd.getpwuid(os.getuid()).pw_dir      # the Studio sets HOME to the package's .home; the model lives in the real one
OMNI = f"{REAL_HOME}/.claude/skills/edit/tools/omni_asr.py"
OMNI_PY = f"{REAL_HOME}/.venvs/burmese-asr/bin/python"


def switch(project):
    try:
        return bool(json.load(open(f"{project}/work/burmese.json")).get("captions"))
    except (OSError, ValueError):
        return False


def enable(project, on=True):
    os.makedirs(f"{project}/work", exist_ok=True)
    json.dump({"captions": bool(on), "at": time.strftime("%Y-%m-%dT%H:%M:%S")}, open(f"{project}/work/burmese.json", "w"), indent=1)


def _audio(project):
    """16 kHz mono audio for the Burmese model. the engine's own work/a16.wav when prep already made it; otherwise our own file
    (never a16.wav: prep makes a48.wav and a16.wav together and skips both when a16.wav exists)."""
    if os.path.exists(f"{project}/work/a16.wav"):
        return f"{project}/work/a16.wav"
    w = f"{project}/work/burmese-a16.wav"
    if not os.path.exists(w):
        P = json.load(open(f"{project}/project.json"))
        src = P["source"] if os.path.isabs(P["source"]) else f"{project}/{P['source']}"
        subprocess.run(["ffmpeg", "-v", "error", "-y", "-i", src, "-vn", "-ac", "1", "-ar", "16000", w], check=True)
    return w


def scribe(project):
    sys.path.insert(0, STUDIO_SCRIPTS)
    import stt   # the engine's, unchanged
    flac = f"{project}/work/burmese-a16.flac"
    if not os.path.exists(flac):
        subprocess.run(["ffmpeg", "-v", "error", "-y", "-i", _audio(project), "-c:a", "flac", flac], check=True)
    J = stt.transcribe(flac, language="my", events=True, use="elevenlabs")
    J["words"] = chunks.phrase_join(chunks.scribe_join(J.get("words", [])))
    return J, "elevenlabs"


def omni(project):
    if not (os.path.exists(OMNI) and os.path.exists(OMNI_PY)):
        raise RuntimeError("the on-device Burmese model isn't set up (~/.venvs/burmese-asr, omni_asr.py)")
    wav = _audio(project)
    with tempfile.TemporaryDirectory() as td:
        sil = f"{td}/silences.json"; out = f"{td}/out.json"
        r = subprocess.run(["ffmpeg", "-nostdin", "-i", wav, "-af", "silencedetect=noise=-35dB:d=0.25", "-f", "null", "-"], capture_output=True, text=True)
        S, s0 = [], None
        for l in r.stderr.splitlines():
            if "silence_start:" in l: s0 = float(l.split("silence_start:")[1].split()[0])
            if "silence_end:" in l and s0 is not None: S.append({"start": s0, "end": float(l.split("silence_end:")[1].split()[0])}); s0 = None
        json.dump(S, open(sil, "w"))
        subprocess.run([OMNI_PY, OMNI, "transcribe", wav, sil, out, "--model", "1b"], check=True, capture_output=True,
                       env=dict(os.environ, HOME=REAL_HOME))   # its cached model is under the real home
        O = json.load(open(out))
    words = [{"text": w["text"], "start": float(w["start"]), "end": float(w["end"]), "type": "word", "speaker_id": "speaker_0",
              "logprob": None, "score": w.get("score")} for w in O["words"] if str(w.get("text", "")).strip()]
    return {"words": chunks.phrase_join(words), "language_code": "mya"}, "omnilingual-1b (on device)"


def run(project, engine="auto", prep=False):
    project = os.path.abspath(project)
    if not switch(project):
        raise SystemExit(f"{project}: Burmese captions are off for this project (python3 -m my.transcribe --enable <project>)")
    if os.path.exists(f"{project}/work/el.json"):
        old = json.load(open(f"{project}/work/el.json"))
        if old.get("_burmese"):
            print("work/el.json is already the Burmese transcript"); J = old
            if "fillers" not in J["_burmese"]:          # made before filler marking: mark them now (idempotent)
                J["_burmese"]["fillers"] = chunks.mark_fillers(J["words"])
                J["text"] = " ".join(w["text"] for w in J["words"] if w.get("type", "word") == "word")
                t = f"{project}/work/el.json.tmp"; json.dump(J, open(t, "w"), ensure_ascii=False); os.replace(t, f"{project}/work/el.json")
                print(f"  {J['_burmese']['fillers']} Burmese filler(s) marked for the cut")
        else:
            raise SystemExit("work/el.json already exists (transcribed before the switch): move it aside to re-transcribe in Burmese")
    else:
        want = "omni" if engine == "omni" else "scribe"      # Scribe first unless on-device is asked for
        note = None
        try:
            J, used = scribe(project) if want == "scribe" else omni(project)
        except (Exception, SystemExit) as e:      # the engine's STTError (no key, quota, network) is a SystemExit
            if want != "scribe":
                raise
            note = f"Scribe failed ({(str(e).splitlines() or [type(e).__name__])[0][:120]}): used the on-device Burmese model instead"
            J, used = omni(project)
        J["_engine"] = used; J["_language"] = "my"
        J["_burmese"] = {"chunks": "my/chunks.py", "note": note, "at": time.strftime("%Y-%m-%dT%H:%M:%S")}
        J["_burmese"]["review"] = [r for w in J["words"] for r in w.pop("_review", [])]
        J["_burmese"]["fillers"] = chunks.mark_fillers(J["words"])
        J["text"] = " ".join(w["text"] for w in J["words"] if w.get("type", "word") == "word")
        t = f"{project}/work/el.json.tmp"; json.dump(J, open(t, "w"), ensure_ascii=False); os.replace(t, f"{project}/work/el.json")
        print(f"work/el.json: {sum(1 for w in J['words'] if w.get('type', 'word') == 'word')} Burmese chunks from {used}" + (f"  NOTE {note}" if note else ""))
        for r in J["_burmese"]["review"]:
            print("  READ", r)
    if prep:
        r = subprocess.run([sys.executable, f"{STUDIO_SCRIPTS}/studio_prep.py", project, "--quick"], text=True)
        if r.returncode:
            raise SystemExit(r.returncode)
    return J


if __name__ == "__main__":
    ap = argparse.ArgumentParser(); ap.add_argument("project"); ap.add_argument("--engine", default="auto", choices=["auto", "scribe", "omni"])
    ap.add_argument("--prep", action="store_true"); ap.add_argument("--enable", action="store_true"); ap.add_argument("--disable", action="store_true")
    a = ap.parse_args()
    if a.enable or a.disable:
        enable(a.project, a.enable); print(f"Burmese captions {'on' if a.enable else 'off'} for {a.project}")
    else:
        run(a.project, a.engine, a.prep)
