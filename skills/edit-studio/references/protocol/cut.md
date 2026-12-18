## cut.json

```json
{"duration": 112.6,
 "words": [{"i": 0, "w": "Never", "s": 5.24, "e": 5.5, "f": 0}],            // f = 1 for a filler word (um, uh, erm...)
 "mistakes": [{"s": 13.0, "e": 24.5, "reason": "retake", "note": "..."}],
 "variants": {"fast|1": {"keeps": [[5.1, 7.6], ...], "dur": 50.8}, "slow|0": {...}},   // speed|fillers removed
 "default": {"speed": "fast", "fillers": true}, "claudeReviewed": true,
 "levels": {"floor": -62.0, "silence": -46.0, "sustained": -40.0, "breath": -30.0}}   // dBFS, measured on this recording
```
Speeds (catalog `speeds`, ids unchanged, names as the app shows them): `slow` "Keep pauses" gap 0.45 s · `normal` "Short
pauses" 0.25 · **`fast` "Tight" 0.12 (the default)** · `fastest` "Tightest" 0.06, each with its own air after/before words and
breath rule. "Silence" starts 9 dB above the measured noise floor in a noisy room (never below -46 or above -30 dBFS), so every
speed still finds the pauses. On-device transcripts get their word edges trimmed to the audible part. `studio_cut.py --final`
applies the creator's choice plus their put-backs and take-outs (and `work/moves.json`).
