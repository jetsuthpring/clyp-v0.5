#!/usr/bin/env python3
"""One shared voice + word-timing tool for every AI animation template (the owner 2026-12-04: "the audio and the text are not
aligned. The text is late, and the audio is fast ... the animation is late as well ... and the audio has overlap, it's
repeating twice. Update ours, not this skill, and make sure all our animation skills get fixed").

What went wrong on "Keepers Who Changed the Rules" (Wanted Reel, Burmese, ElevenLabs eleven_v4 in ONE call):
  - the voice repeated whole lines (the 1912 FA line twice, more later): a 1,476-character script came back as 159 s;
  - ElevenLabs' own character timestamps did not include the repeats, so captions AND the scenes cued on them ran
    up to 16 s late;
  - the take was then sped up x1.15 with pauses squeezed: too fast for Burmese.

What this does instead:
  make   voice the script in short chunks (sentences grouped to ~160-260 characters, NO neighbouring text sent: eleven_v4
         read it aloud), hear every chunk back with Scribe and redo any chunk said twice or cut short, also redo chunks
         that run much longer or shorter than the others; join them with a short pause, speed only if asked (Burmese: 1.0), loudness -14 LUFS;
         then time every word on the FINAL audio with ElevenLabs forced alignment; then `check`.
  align  time the words of a known text on any audio (a recording, another TTS) with forced alignment.
  check  PASS / FAIL: every sentence end must land on a real pause in the voice, and the speaking rate must be even.
         A reel is never rendered while this FAILs.

Files (the Wanted Reel layout, read by its engine as is; other templates pass --words/--index paths):
  <project>/audio/vo.mp3 · <project>/build/words.json [{w,s,e}] · <project>/build/word_index.txt · <project>/vo_raw/voice_check.json

  python3 voice_build.py make  <project> --script <script.txt> [--lang my] [--speed 1.0] [--voice ID] [--model eleven_v4] [--fresh]
  python3 voice_build.py align <audio> <text.txt> --words <out.json> [--index <word_index.txt>]
  python3 voice_build.py check <audio> <words.json> [--text <script.txt>] [--lang my]
Fast and never stuck (the owner 2026-12-06: "make sure there's no stucking and work same as we do in Claude", then "make it work
the same in Clyp too"): chunks are read VOICE_JOBS at a time (default 4) instead of one after another, every finished take is
kept under a key of its words and voice so a stopped run picks up where it was (only a changed line is read again), a second
copy for the same project refuses to start, and every network call has a time limit. --fresh reads everything again; a take
that fails the check clears the kept takes itself. Shared helpers for the other voice tools: pmap, run_lock, take_key.
Needs the Bash sandbox off (network). Key: $ELEVENLABS_API_KEY or ~/.config/ai-video/elevenlabs.key (never printed).
"""
import atexit, hashlib, json, os, re, shutil, subprocess, sys, tempfile, time, urllib.error, urllib.request, uuid
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

HOME = Path(os.path.expanduser("~"))
CFG = HOME / ".config" / "ai-video"
SENT_END = re.compile(r"[။\.!?]$")
TAG = re.compile(r"^\[[^\]]*\]$")


def die(msg): print("voice_build: " + msg, file=sys.stderr); sys.exit(1)


# ---------------------------------------------------------------- fast and never stuck (2026-12-06): shared by every voice tool
def pmap(fn, items, jobs=None):
    """fn over items, `jobs` at a time (VOICE_JOBS, default 4), results in order. An error in one stops the run."""
    items = list(items)
    if not items: return []
    with ThreadPoolExecutor(max(1, min(len(items), int(jobs or os.environ.get("VOICE_JOBS", "4"))))) as ex:
        return list(ex.map(fn, items))


def run_lock(lock, what):
    """One run per project: a second copy exits at once instead of reading and writing the same chunks."""
    lock = Path(lock)
    try:
        pid = int(lock.read_text().split()[0]); os.kill(pid, 0)
        die(f"already voicing {what} (pid {pid}): wait for that run to finish, never start a second copy")
    except (FileNotFoundError, ValueError, ProcessLookupError, IndexError):
        pass
    except PermissionError:
        die(f"already voicing {what}: wait for that run to finish")
    lock.parent.mkdir(parents=True, exist_ok=True); lock.write_text(f"{os.getpid()}\n")
    atexit.register(lambda: lock.unlink(missing_ok=True))


def take_key(*parts):
    """A short key of a take's words + voice settings: the same line in the same voice is never read twice."""
    return hashlib.sha1(json.dumps(parts, ensure_ascii=False, default=str).encode()).hexdigest()[:10]


# ---------- Gemini: paid keys one after another (the owner 2026-12-07: "if the free limit hit, dont change the voice model. use the
# credit instead"). Google caps a voice model at 100 requests a day PER PROJECT, paid billing included, so each extra paid
# project's key (~/.config/ai-video/gemini.key, gemini.key.2, gemini.key.3 ...) adds 100 a day on the same model and voice.
# A key that hit today's cap is noted (by fingerprint, never the key) until the reset, midnight Pacific, so parallel chunks
# don't keep knocking on it. The free .env.local key is never used while a paid one exists. Keys are never printed.
GEMINI_SPENT = None
def _real_cfg():
    import pwd
    return Path(pwd.getpwuid(os.getuid()).pw_dir) / ".config" / "ai-video"
def _gem_fp(key): return hashlib.sha1(key.encode()).hexdigest()[:12]
def _pacific_day():
    from datetime import datetime
    from zoneinfo import ZoneInfo
    return datetime.now(ZoneInfo("America/Los_Angeles")).strftime("%Y-%m-%d")
def gemini_paid_keys():
    """Every paid key on file, in order: gemini.key, gemini.key.2, gemini.key.3 ..."""
    d = _real_cfg()
    fs = [f for f in d.glob("gemini.key*") if re.fullmatch(r"gemini\.key(\.\d+)?", f.name)]
    fs.sort(key=lambda f: int(f.name.split(".")[-1]) if f.name[-1].isdigit() else 1)
    out = []
    for f in fs:
        k = f.read_text().strip().strip("\"'")
        if k and k not in out: out.append(k)
    return out
def _spent_file(): return _real_cfg() / ".gemini-spent.json"
def _spent_read():
    try: return json.loads(_spent_file().read_text())
    except (OSError, ValueError): return {}
def gemini_spent(key, model):
    """Note that this key hit today's cap for this model."""
    import fcntl
    f = _spent_file(); f.parent.mkdir(parents=True, exist_ok=True)
    with open(str(f) + ".lock", "a") as lk:
        fcntl.flock(lk, fcntl.LOCK_EX)
        d = {k: v for k, v in _spent_read().items() if v == _pacific_day()}   # yesterday's notes go
        d[_gem_fp(key) + "|" + model] = _pacific_day()
        f.write_text(json.dumps(d))
def gemini_key_for(model, first=None):
    """The first key not at today's cap for this model: `first` (an environment key), then the paid keys. None when all are."""
    keys = ([first] if first else []) + [k for k in gemini_paid_keys() if k != first]
    spent, day = _spent_read(), _pacific_day()
    for k in keys:
        if spent.get(_gem_fp(k) + "|" + model) != day: return k
    return None
def gemini_key_number(key):
    """1-based place of a key among the paid keys (for messages; never the key itself)."""
    ks = gemini_paid_keys()
    return ks.index(key) + 1 if key in ks else 0
ALL_SPENT = ("every paid Gemini key is at today's daily limit for this voice model (100 requests a day per key's project). "
             "It resets at midnight Pacific (14:30 Myanmar). Add another paid project's key as ~/.config/ai-video/gemini.key.N for more.")


def prune_takes(folder, keys):
    """Drop kept takes whose line or voice is no longer in the script."""
    for f in Path(folder).iterdir():
        if f.is_file() and re.match(r"c\d\d", f.name) and not any(k in f.name for k in keys):
            f.unlink()


def key():
    k = os.environ.get("ELEVENLABS_API_KEY")
    if not k:
        for f in (CFG / "elevenlabs.key", HOME / ".config" / "elevenlabs" / "key"):
            if f.exists(): k = f.read_text().strip(); break
    return k or die("no ElevenLabs key: save it as one line in ~/.config/ai-video/elevenlabs.key")


def http(req, timeout=300):
    for i in range(6):
        try: return urllib.request.urlopen(req, timeout=timeout).read()
        except urllib.error.HTTPError as e:
            msg = e.read().decode(errors="replace")[:400]
            if e.code in (429, 500, 502, 503) and i < 5: time.sleep(min(30, 2 ** (i + 1))); continue
            die(f"ElevenLabs HTTP {e.code}: {msg}")
        except (urllib.error.URLError, ConnectionError, TimeoutError) as e:
            if i < 5: print(f"  network hiccup ({e}), retrying"); time.sleep(min(30, 2 ** (i + 1))); continue
            die(f"network: {e}")


def dur(f):
    out = subprocess.run(["ffprobe", "-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", str(f)], capture_output=True, text=True).stdout
    return float(out.strip() or 0)


def clean(w): return w.replace("“", "").replace("”", "").replace('"', "").replace("’", "'")


def words_of(text):
    """The caption words: the script split on whitespace, the same split the Wanted engine uses (so word cues keep their index)."""
    return [clean(w) for w in text.split() if clean(w) and not TAG.match(clean(w))]


# ---------------------------------------------------------------- forced alignment: the words, timed on the real audio
def align(audio, text):
    ws = words_of(text)
    b = "----" + uuid.uuid4().hex
    body = f'--{b}\r\nContent-Disposition: form-data; name="text"\r\n\r\n{" ".join(ws)}\r\n'.encode()
    body += f'--{b}\r\nContent-Disposition: form-data; name="file"; filename="{Path(audio).name}"\r\nContent-Type: audio/mpeg\r\n\r\n'.encode()
    body += Path(audio).read_bytes() + f"\r\n--{b}--\r\n".encode()
    req = urllib.request.Request("https://api.elevenlabs.io/v1/forced-alignment", data=body,
                                 headers={"xi-api-key": key(), "Content-Type": "multipart/form-data; boundary=" + b})
    try: r = json.loads(http(req))
    except SystemExit:
        die("forced alignment failed. If it says missing_permissions, tick 'Forced Alignment' on the ElevenLabs key.")
    chars = [c for c in r.get("characters", []) if c["text"].strip()]
    flat = "".join(c["text"] for c in chars)
    want = "".join(w.replace(" ", "") for w in ws)
    out, i = [], 0
    if flat == want:
        for w in ws:
            n = len(w.replace(" ", ""))
            seg = chars[i:i + n]; i += n
            out.append({"w": w, "s": round(seg[0]["start"], 3), "e": round(seg[-1]["end"], 3)})
    else:   # fall back to the aligner's own words, matched in order
        aw = [x for x in r.get("words", []) if x.get("text", "").strip()]
        j = 0
        for w in ws:
            tgt, got, s, e = w.replace(" ", ""), "", None, None
            while j < len(aw) and len(got) < len(tgt):
                if s is None: s = aw[j]["start"]
                got += aw[j]["text"].replace(" ", ""); e = aw[j]["end"]; j += 1
            out.append({"w": w, "s": round(s if s is not None else (out[-1]["e"] if out else 0), 3), "e": round(e if e is not None else (out[-1]["e"] if out else 0), 3)})
    for a, b2 in zip(out, out[1:]):   # never overlapping, never backwards
        if b2["s"] < a["s"]: b2["s"] = a["s"]
        if a["e"] > b2["s"]: a["e"] = b2["s"]
    return out, r.get("loss")


def write_words(W, words, index):
    Path(words).parent.mkdir(parents=True, exist_ok=True)
    Path(words).write_text(json.dumps(W, ensure_ascii=False, indent=0))
    if index: Path(index).write_text("\n".join(f"{i:4d} {x['s']:7.2f} {x['e']:7.2f}  {x['w']}" for i, x in enumerate(W)))


# ---------------------------------------------------------------- what was really said: repeats and dropped words
def heard(audio, lang):
    b = "----" + uuid.uuid4().hex; body = b""
    for k, v in (("model_id", "scribe_v1"), ("language_code", {"my": "mya"}.get(lang, lang or ""))):
        if v: body += f'--{b}\r\nContent-Disposition: form-data; name="{k}"\r\n\r\n{v}\r\n'.encode()
    body += f'--{b}\r\nContent-Disposition: form-data; name="file"; filename="a.mp3"\r\nContent-Type: audio/mpeg\r\n\r\n'.encode() + Path(audio).read_bytes() + f"\r\n--{b}--\r\n".encode()
    req = urllib.request.Request("https://api.elevenlabs.io/v1/speech-to-text", data=body, headers={"xi-api-key": key(), "Content-Type": "multipart/form-data; boundary=" + b})
    return json.loads(http(req)).get("text", "")


# ---------------------------------------------------------------- one voice, start to end: every chunk sounds like the rest
def voiceprint(audio):
    """(median pitch Hz, brightness Hz) of a take: the two things that make a chunk sound like "another character"
    (the owner 2026-12-05: "why does the audio quality change? seems like it's another character"). Pitch from autocorrelation
    on voiced frames, brightness = spectral centroid. numpy only."""
    import numpy as np
    raw = subprocess.run(["ffmpeg", "-v", "error", "-i", str(audio), "-ac", "1", "-ar", "16000", "-f", "s16le", "-"], capture_output=True).stdout
    x = np.frombuffer(raw, dtype=np.int16).astype(float) / 32768
    if len(x) < 8000: return (0.0, 0.0)
    f0, n, sr = [], 640, 16000
    for i in range(0, len(x) - n, 320):
        fr = x[i:i + n]
        if np.sqrt((fr ** 2).mean()) < 0.02: continue
        fr = fr - fr.mean(); ac = np.correlate(fr, fr, "full")[n - 1:]
        lo, hi = sr // 300, sr // 70; k = lo + int(np.argmax(ac[lo:hi]))
        if ac[k] > 0.35 * ac[0]: f0.append(sr / k)
    seg = x[: sr * 10]; spec = np.abs(np.fft.rfft(seg * np.hanning(len(seg)))); fq = np.fft.rfftfreq(len(seg), 1 / sr)
    return (float(np.median(f0)) if f0 else 0.0, float((spec * fq).sum() / max(spec.sum(), 1e-9)))


def odd_voices(prints, pitch_tol=0.07, bright_tol=0.18):
    """Indexes of chunks whose pitch or brightness is off the take's own median: re-read them (best of a few)."""
    ps = sorted(p for p, _ in prints if p); bs = sorted(b for _, b in prints if b)
    if len(ps) < 3: return []
    mp, mb = ps[len(ps) // 2], bs[len(bs) // 2]
    return [i for i, (p, b) in enumerate(prints) if p and (abs(p - mp) > pitch_tol * mp or abs(b - mb) > bright_tol * mb)]


def voice_distance(pr, prints):
    ps = sorted(p for p, _ in prints if p); bs = sorted(b for _, b in prints if b)
    mp, mb = ps[len(ps) // 2], bs[len(bs) // 2]
    return abs(pr[0] - mp) / mp + abs(pr[1] - mb) / mb


MY_DIGITS = str.maketrans("၀၁၂၃၄၅၆၇၈၉", "0123456789")


MY_UNITS = {"တစ်": 1, "နှစ်": 2, "သုံး": 3, "လေး": 4, "ငါး": 5, "ခြောက်": 6, "ခုနစ်": 7, "ရှစ်": 8, "ကိုး": 9}


def my_word_numbers(text):
    """Numbers a Burmese script says in words (ကိုးခု = 9, သုံးဆယ် = 30), as digits. Scribe often writes them as digits, and a
    voice text may spell a number out so the TTS reads it right (2026-12-05: ၁၀ was read as 100, so the voice text says ဆယ်):
    a number the script really says is never a wrong number."""
    out = set()
    for m in re.finditer(r"(တစ်|နှစ်|သုံး|လေး|ငါး|ခြောက်|ခုနစ်|ရှစ်|ကိုး)?(ဆယ်|ရာ|ထောင်)?", text or ""):
        u, t = m.group(1), m.group(2)
        if t in ("ရာ", "ထောင်") and not u:   # ရာ alone is ရာသီ (season), never "a hundred"
            continue
        if u or t:
            out.add(str((MY_UNITS[u] if u else 1) * {"ဆယ်": 10, "ရာ": 100, "ထောင်": 1000}.get(t, 1)))
    # compound numbers with the joining forms ထောင့် / ရာ့ / ဆယ့် (2026-12-07: ကိုးဆယ့်ကိုး = 99 was flagged as a wrong 99)
    U = "(တစ်|နှစ်|သုံး|လေး|ငါး|ခြောက်|ခုနစ်|ရှစ်|ကိုး)"
    for m in re.finditer(f"(?:{U}?(ထောင့်|ထောင်))?(?:{U}?(ရာ့|ရာ))?(?:{U}?(ဆယ့်|ဆယ်))?{U}?", text or ""):
        g = m.groups()
        if not any(x in ("ထောင့်", "ရာ့", "ဆယ့်") for x in g):
            continue
        n = sum((MY_UNITS[g[i]] if g[i] else 1) * mul for i, mul in ((0, 1000), (2, 100), (4, 10)) if g[i + 1]) + (MY_UNITS[g[6]] if g[6] else 0)
        out.add(str(n))
    return out


def wrong_numbers(said, text):
    """Numbers heard that the script never has (the owner 2026-12-05: the voice said "100 m" where the script says 10 m).
    Burmese digits count as digits. Only numbers the script lacks are flagged, so a number read out as words is fine."""
    nums = lambda x: re.findall(r"\d+(?:[.,]\d+)?", x.translate(MY_DIGITS).replace(",", ""))
    want = set(nums(text)) | my_word_numbers(text)
    return sorted({n for n in nums(said) if n not in want}, key=lambda n: float(n.replace(",", ".")))


def repeats(said, text, k=16):
    """Runs of k characters heard more often than the script has them = a line said twice (spaces and punctuation ignored)."""
    # case-blind (2026-12-07: Scribe heard "RainbowFlick" for a script's "rainbow flick" said twice on purpose, a false "said twice")
    # Burmese medials ya-yit (ြ) and ya-pin (ျ) fold together (2026-12-15, ai-llm: the script's ဖြစ်နိုင်ခြေ said twice on
    # purpose was heard as ဖြစ်နိုင်ချေ, a common spelling, and counted as a repeat the script never had)
    norm = lambda x: re.sub(r"[\s။၊\.,!?\-–—\"'“”]", "", x).casefold().replace("\u103c", "\u103b")
    h, t = norm(said), norm(text)
    from collections import Counter
    hc, tc = Counter(h[i:i + k] for i in range(len(h) - k)), Counter(t[i:i + k] for i in range(len(t) - k))
    hits = sorted({h.find(g) for g, c in hc.items() if c > 1 and c > tc.get(g, 0)})
    runs = []
    for i in hits:
        if runs and i - runs[-1][-1] <= 3: runs[-1].append(i)
        else: runs.append([i])
    return [h[r[0]:r[0] + k + len(r)][:40] for r in runs if len(r) >= 4], len(h) / max(1, len(t))


# ---------------------------------------------------------------- the check: sentence ends on real pauses, an even rate
def pauses(audio):
    log = subprocess.run(["ffmpeg", "-hide_banner", "-i", str(audio), "-af", "silencedetect=n=-35dB:d=0.15", "-f", "null", "-"], capture_output=True, text=True).stderr
    st = [float(x) for x in re.findall(r"silence_start: ([\d.]+)", log)]
    en = [float(x) for x in re.findall(r"silence_end: ([\d.]+)", log)]
    return list(zip(st, en + [st[-1] + 9] * (len(st) - len(en)))) if st else []


def check(audio, W, text=None, lang=None):
    P, D = pauses(audio), dur(audio)
    said = heard(audio, lang); txt = text or " ".join(x["w"] for x in W)
    rp = repeats(said, txt)[0]; wn = wrong_numbers(said, txt)
    ends = [x for x in W[:-1] if SENT_END.search(x["w"])]
    offs = []
    for x in ends:   # how far the sentence's last word ends from the closest pause start
        offs.append(min((abs(x["e"] - a) for a, _ in P), default=9.0))
    bad = [round(o, 2) for o in offs if o > 0.6]
    share = 1 - len(bad) / max(1, len(offs))
    last = W[-1]["e"] if W else 0
    chars = sum(len(x["w"]) for x in W)
    # an even rate: no stretch of 6 words said more than 2.2x faster or slower than the reel's own pace
    rate = chars / max(0.1, last - (W[0]["s"] if W else 0))
    uneven = []
    for k in range(0, max(0, len(W) - 6), 3):
        seg = W[k:k + 6]; span = seg[-1]["e"] - seg[0]["s"]
        if span <= 0: uneven.append(seg[0]["s"]); continue
        r = sum(len(x["w"]) for x in seg) / span
        if r > 2.2 * rate or r < rate / 2.6: uneven.append(round(seg[0]["s"], 1))
    ok = share >= 0.8 and abs(D - last) < 2.5 and len(uneven) <= max(1, len(W) // 40) and not rp and not wn
    res = {"pass": ok, "said_twice": rp[:6], "wrong_numbers": wn[:8], "sentences": len(offs), "on_pause_share": round(share, 2), "off_by": bad[:12], "audio_s": round(D, 2),
           "last_word_end_s": round(last, 2), "uneven_at_s": uneven[:12], "chars_per_s": round(rate, 1)}
    return res


# ---------------------------------------------------------------- make: chunked voice, repeats caught and redone
def chunks_of(text, limit=220):
    sents = [s for s in re.split(r"(?<=[။\.!?])\s+|\n+", text.strip()) if s.strip()]
    out, cur = [], ""
    for s in sents:
        s = s.strip()
        if cur and len(cur) + 1 + len(s) > limit: out.append(cur); cur = s
        else: cur = (cur + " " + s).strip()
    if cur: out.append(cur)
    return out


def tts(text, prev, nxt, o):
    body = {"text": text, "model_id": o["model"], "voice_settings": {"stability": o["stability"], "similarity_boost": o["similarity"], "style": o["style"], "use_speaker_boost": True}}
    if o.get("lang"): body["language_code"] = o["lang"]
    if o.get("context"):   # off by default: eleven_v4 spoke the neighbouring text aloud (repeats at chunk edges, 2026-12-04)
        if prev: body["previous_text"] = prev[-300:]
        if nxt: body["next_text"] = nxt[:300]
    req = urllib.request.Request(f"https://api.elevenlabs.io/v1/text-to-speech/{o['voice']}?output_format=mp3_44100_128",
                                 data=json.dumps(body).encode(), headers={"xi-api-key": key(), "Content-Type": "application/json"})
    return http(req)


def trim(src, dst):
    subprocess.run(["ffmpeg", "-v", "error", "-y", "-i", str(src), "-af",
                    "silenceremove=start_periods=1:start_threshold=-45dB:start_silence=0.05,areverse,silenceremove=start_periods=1:start_threshold=-45dB:start_silence=0.08,areverse",
                    "-ar", "44100", "-ac", "1", str(dst)], check=True)


def make(proj, script, o):
    proj = Path(proj); raw = proj / "vo_raw" / "chunks"
    run_lock(proj / "vo_raw" / "voice.lock", proj.name)
    if o.get("fresh") and raw.exists(): shutil.rmtree(raw)
    raw.mkdir(parents=True, exist_ok=True)
    (proj / "audio").mkdir(exist_ok=True); (proj / "build").mkdir(exist_ok=True)
    text = Path(script).read_text().strip()
    parts = chunks_of(text, 160 if o.get("lang") == "my" else 260)
    print(f"voice: {len(parts)} chunks, voice {o['voice']}, model {o['model']}, speed x{o['speed']}", flush=True)
    vk = [o["voice"], o["model"], o.get("lang"), o["stability"], o["similarity"], o["style"], bool(o.get("context"))]
    keyof = lambda t: take_key(vk, t)
    prune_takes(raw, {keyof(t) for t in parts})
    N = len(parts); done = []

    def take(i, n, ctx):
        """One take of chunk i (kept from an earlier run when the same line was read in the same voice)."""
        t = parts[i]; k = keyof(t); f = raw / f"c{i:02d}.{n}.{k}.mp3"; g = raw / f"c{i:02d}.{n}.{k}.trim.wav"; meta = raw / f"c{i:02d}.{n}.{k}.json"
        if meta.exists() and g.exists():
            return {**json.loads(meta.read_text()), "g": g, "kept": True}
        f.write_bytes(tts(t, parts[i - 1] if ctx and i else "", parts[i + 1] if ctx and i + 1 < len(parts) else "", o))
        trim(f, g); said = heard(g, o.get("lang")); rp, ratio = repeats(said, t)
        m = {"d": dur(g), "rp": rp, "ratio": ratio, "wn": wrong_numbers(said, t)}
        meta.write_text(json.dumps(m, ensure_ascii=False)); return {**m, "g": g}

    def first(i):
        t = parts[i]; x = take(i, "0", True); redo = 0
        for k in range(3):   # by ear: no line said twice, nothing dropped; else a new take (best of up to 4)
            if not x["rp"] and not x["wn"] and 0.7 <= x["ratio"] <= 1.3: break
            print(f"  chunk {i}: " + (f"said twice: {x['rp'][0]}" if x["rp"] else f"wrong number heard: {x['wn']}" if x["wn"] else f"heard {x['ratio']:.2f}x the text") + ", new take", flush=True)
            x = take(i, f"e{k + 1}", False); redo += 1
        done.append(i); print(f"  chunk {i} read ({len(done)}/{N})" + (" (kept from the last run)" if x.get("kept") else ""), flush=True)
        return [t, x["g"], x["d"], redo]
    takes = pmap(first, range(N))
    # every chunk's seconds per character, against the median of all chunks: a repeat runs long, a dropped line runs short
    for rnd in range(3):
        rates = sorted(d / max(1, len(t)) for t, _, d, _ in takes); med = rates[len(rates) // 2]
        odd = [i for i, (t, _, d, _) in enumerate(takes) if d / max(1, len(t)) > 1.35 * med or d / max(1, len(t)) < 0.6 * med]
        if not odd: break
        for i, x in zip(odd, pmap(lambda i: take(i, f"r{rnd + 1}", True), odd)):
            t = takes[i][0]; d = x["d"]
            old = abs(takes[i][2] / max(1, len(t)) - med); new = abs(d / max(1, len(t)) - med)
            print(f"  chunk {i}: {takes[i][2]:.1f}s looked off (median {med * len(t):.1f}s), new take {d:.1f}s" + (" kept" if new < old else " (old kept)"), flush=True)
            if new < old: takes[i] = [t, x["g"], d, takes[i][3] + 1]
    # one voice: chunks that sound like someone else are read again, the take closest to the others is kept
    for rnd in range(3):
        prints = [voiceprint(g) for _, g, _, _ in takes]; odd = odd_voices(prints)
        if not odd: break
        for i, x in zip(odd, pmap(lambda i: take(i, f"v{rnd + 1}", False), odd)):
            pr = voiceprint(x["g"]); better = voice_distance(pr, prints) < voice_distance(prints[i], prints)
            print(f"  chunk {i}: sounds different (pitch {prints[i][0]:.0f} Hz, tone {prints[i][1]:.0f} Hz), new take" + (" kept" if better else " (old kept)"), flush=True)
            if better: takes[i] = [takes[i][0], x["g"], x["d"], takes[i][3] + 1]
    print("  all chunks read; joining, timing and checking", flush=True)
    # join with a short pause, speed only if asked, -14 LUFS
    gap = o["gap"]; lst = Path(tempfile.mkdtemp()) / "list.txt"; sil = lst.parent / "gap.wav"
    subprocess.run(["ffmpeg", "-v", "error", "-y", "-f", "lavfi", "-i", f"anullsrc=r=44100:cl=mono", "-t", str(gap), str(sil)], check=True)
    lst.write_text("".join(f"file '{g}'\nfile '{sil}'\n" for _, g, _, _ in takes))
    af = (f"atempo={o['speed']}," if abs(o["speed"] - 1) > 0.01 else "") + "loudnorm=I=-14:TP=-1.5:LRA=11,aresample=44100"
    vo = proj / "audio" / "vo.mp3"
    subprocess.run(["ffmpeg", "-v", "error", "-y", "-f", "concat", "-safe", "0", "-i", str(lst), "-af", af, "-ar", "44100", "-b:a", "192k", str(vo)], check=True)
    W, loss = align(vo, text)
    write_words(W, proj / "build" / "words.json", proj / "build" / "word_index.txt")
    res = check(vo, W, text, o.get("lang")); res.update({"chunks": len(parts), "redone": sum(1 for x in takes if x[3]), "align_loss": loss, "speed": o["speed"], "model": o["model"]})
    (proj / "vo_raw" / "voice_check.json").write_text(json.dumps(res, indent=1))
    print(f"voice: audio/vo.mp3 {res['audio_s']} s, {len(W)} words -> build/words.json, build/word_index.txt")
    report(res)
    if not res["pass"]: shutil.rmtree(raw, ignore_errors=True)   # so running it again reads every chunk afresh
    return res


def report(res):
    print(("PASS" if res["pass"] else "FAIL") + f"  sentence ends on a pause: {int(res['on_pause_share'] * 100)}% of {res['sentences']}"
          + (f" (off at {res['off_by']})" if res["off_by"] else "") + f"  · last word {res['last_word_end_s']} s of {res['audio_s']} s"
          + (f"  · uneven pace near {res['uneven_at_s']} s" if res["uneven_at_s"] else "")
          + (f"  · SAID TWICE: {res['said_twice']}" if res.get("said_twice") else "")
          + (f"  · WRONG NUMBER SAID: {res['wrong_numbers']} (not in the script)" if res.get("wrong_numbers") else ""))


def opts(argv):
    c = {}
    try: c = json.loads((CFG / "config.json").read_text()).get("voice", {})
    except Exception: pass
    def a(n, d):
        return argv[argv.index("--" + n) + 1] if "--" + n in argv else d
    lang = a("lang", c.get("language", ""))
    return {"voice": a("voice", c.get("voice_id", "")) or die("no voice: pass --voice <id> (or pick one in ai-video voices.py)"),
            "model": a("model", c.get("model", "eleven_v4")), "lang": lang,
            "speed": float(a("speed", 1.0 if lang == "my" else c.get("speed", 1.1))), "gap": float(a("gap", 0.32 if lang == "my" else 0.26)),
            "stability": float(a("stability", 0.55)), "similarity": float(a("similarity", 0.8)), "style": float(a("style", 0.15)),
            "fresh": "--fresh" in argv}


def main():
    v = sys.argv[1:]
    if not v or v[0] not in ("make", "align", "check"): print(__doc__); sys.exit(2)
    if v[0] == "make":
        if len(v) < 2 or "--script" not in v: die("make <project> --script <script.txt>")
        res = make(v[1], v[v.index("--script") + 1], opts(v)); sys.exit(0 if res["pass"] else 3)
    if v[0] == "align":
        if len(v) < 3 or "--words" not in v: die("align <audio> <text.txt> --words <out.json> [--index <word_index.txt>]")
        W, loss = align(v[1], Path(v[2]).read_text())
        write_words(W, v[v.index("--words") + 1], v[v.index("--index") + 1] if "--index" in v else None)
        res = check(v[1], W, Path(v[2]).read_text(), v[v.index("--lang") + 1] if "--lang" in v else None); report(res); sys.exit(0 if res["pass"] else 3)
    if v[0] == "check":
        if len(v) < 3: die("check <audio> <words.json>")
        res = check(v[1], json.loads(Path(v[2]).read_text()), Path(v[v.index("--text") + 1]).read_text() if "--text" in v else None, v[v.index("--lang") + 1] if "--lang" in v else None); report(res); print(json.dumps(res)); sys.exit(0 if res["pass"] else 3)


if __name__ == "__main__":
    main()
