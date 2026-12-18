/**
 * aura-motion.js — Clyp's one motion library (research/engine-study.md, 2026-10-31).
 *
 * The Templates tab previews and the AI edits use THESE numbers, so an edit made from a template moves like its
 * preview. A preset is plain data: from-state, to-state, duration (s) and a GSAP ease name, or KEYFRAMES
 * (keys: [{ k, ...state, ease }]) for moves that overshoot, rebound and settle.
 *
 *   In the app (web/src/TemplatePreview.tsx):  import "../../motion/aura-motion.js"; const M = globalThis.AuraMotion;
 *                                              M.style("card-in", t, at)  → { opacity, transform, filter } for time t
 *   In an edit (a HyperFrames composition):    <script src="aura-motion.js"></script>   (copy this file next to index.html)
 *                                              AuraMotion.gsap(gsap, tl, "#card1", "card-in", 2.4)
 *                                              AuraMotion.gsap(gsap, tl, ".row", "word-in", 3.0, { stagger: 0.1 })
 *                                              AuraMotion.counter(gsap, tl, "#n", 0, 21, 6.6)   // the measured count-up
 *                                              AuraMotion.draw(gsap, tl, "#line", 7.0)          // a path drawing itself
 *
 * Transform props are x / y (px at 1080-wide reel scale = the design px × 3), scale, rotate (deg), blur (px).
 * The ease maths below are GSAP's own formulas, so the app preview and the GSAP render match frame for frame.
 */
(function (root) {
  // ---- GSAP's eases ------------------------------------------------------------------------------------------
  const pw = (p) => ({ in: (t) => Math.pow(t, p), out: (t) => 1 - Math.pow(1 - t, p), inOut: (t) => (t < 0.5 ? Math.pow(2 * t, p) / 2 : 1 - Math.pow(2 * (1 - t), p) / 2) });
  const EASE = {
    none: (t) => t, linear: (t) => t,
    power1: pw(2), power2: pw(3), power3: pw(4), power4: pw(5),
    sine: { in: (t) => 1 - Math.cos((t * Math.PI) / 2), out: (t) => Math.sin((t * Math.PI) / 2), inOut: (t) => -(Math.cos(Math.PI * t) - 1) / 2 },
    expo: { in: (t) => (t === 0 ? 0 : Math.pow(2, 10 * t - 10)), out: (t) => (t === 1 ? 1 : 1 - Math.pow(2, -10 * t)), inOut: (t) => (t === 0 ? 0 : t === 1 ? 1 : t < 0.5 ? Math.pow(2, 20 * t - 10) / 2 : (2 - Math.pow(2, -20 * t + 10)) / 2) },
  };
  const back = (s, kind) => kind === "in" ? (t) => t * t * ((s + 1) * t - s) : kind === "inOut" ? (t) => { const s2 = s * 1.525; return t < 0.5 ? (Math.pow(2 * t, 2) * ((s2 + 1) * 2 * t - s2)) / 2 : (Math.pow(2 * t - 2, 2) * ((s2 + 1) * (t * 2 - 2) + s2) + 2) / 2; } : (t) => 1 + (s + 1) * Math.pow(t - 1, 3) + s * Math.pow(t - 1, 2);
  // ---- the pro layer (2026-10-31, research/pro-motion-study-2026-10-31.md): named curves and real springs, ported
  // from Leonxlnx/cinetic (MIT, skills/cinetic/references/motion-tokens.md) and griffinwooldridge/talking-head-editor
  // (MIT, mg/kit/motion-kit.js). Copies + licences in vendor/motion-oss/. A film uses ~3 of these most of the time
  // (e.out arrivals, e.cam camera, e.in exits); ad-hoc curves are what read as generated.
  /** a CSS cubic-bezier as a function of progress (Newton's method, the same curve CSS and AE draw) */
  function bezier(x1, y1, x2, y2) {
    const cx = 3 * x1, bx = 3 * (x2 - x1) - cx, ax = 1 - cx - bx, cy = 3 * y1, by = 3 * (y2 - y1) - cy, ay = 1 - cy - by;
    const sx = (t) => ((ax * t + bx) * t + cx) * t, sy = (t) => ((ay * t + by) * t + cy) * t, dx = (t) => (3 * ax * t + 2 * bx) * t + cx;
    return (x) => { if (x <= 0) return 0; if (x >= 1) return 1; let t = x;
      for (let i = 0; i < 8; i++) { const e = sx(t) - x; if (Math.abs(e) < 1e-6) break; const d = dx(t); if (Math.abs(d) < 1e-6) break; t -= e / d; }
      if (Math.abs(sx(t) - x) > 1e-4) { let lo = 0, hi = 1; t = x; for (let i = 0; i < 30; i++) { if (sx(t) < x) lo = t; else hi = t; t = (lo + hi) / 2; } }
      return sy(Math.max(0, Math.min(1, t))); };
  }
  /** cinetic's easing tokens: "e.<name>". Entrances decay (e.out), exits accelerate (e.in / e.exit), only the camera
   *  eases both ways (e.cam). Fades run on e.smooth, never on e.out (it pops to 55% in one frame). */
  const TOKENS = {
    "e.out": [0.16, 1, 0.3, 1],          // arrivals, reveals, word entrances
    "e.outSoft": [0.22, 1, 0.36, 1],     // gentle settles, secondary arrivals, type
    "e.in": [0.7, 0, 0.84, 0],           // implosions, hard snaps out
    "e.exit": [0.55, 0.055, 0.675, 0.19],// exits into a cut: fastest on the cut frame
    "e.inOut": [0.87, 0, 0.13, 1],       // whips, slides, morphs
    "e.smooth": [0.65, 0, 0.35, 1],      // fades, drifts, holds
    "e.ui": [0.4, 0, 0.2, 1],            // small UI changes: toggles, chips, rows
    "e.cam": [0.48, 0.1, 0, 0.9],        // camera pushes: slow start, early peak, long settle
    "e.glide": [0.47, 0.2, 0.15, 1],     // 150–350 px element moves with a soft landing
    "e.rest": [0.45, 0, 0.1, 1],         // any move that must end at rest; chaining after another move
    "e.contact": [0.55, 0, 0.9, 0.55],   // accelerating into an impact
    "e.whip": [0.6, 0, 0.15, 1],         // feature-to-feature whips
    "e.dolly": [0.35, 0, 0.65, 1],       // a slow push through a hold
    "e.split": [0.33, 0, 0.1, 1], "e.close": [0.55, 0, 0.15, 1], "e.pull": [0.5, 0, 0.12, 1],
    "e.iris": [0.4, 0, 0.7, 0.92], "e.shutter": [0.2, 0.7, 0.2, 1], "e.hop": [0.35, 0, 0.7, 0.85],
    // the owner's editors' own Premiere presets (2026-11-01, vendor/editor-presets/: Devin Jatho, Joseph's Ultimate, ve.io,
    // Character Pop up). Each is the keyframes' speed + influence turned into a bezier by parsed/curves.json, not a guess.
    "d.pop": [0.167, 0.167, 0.173, 0.969],   // Devin pop in: leaves at full speed, 83% ease into the stop
    "d.flash": [0.167, 0.167, 0.162, 1],     // Devin camera flash: the exposure falls back the same way
    "j.land": [0.167, 0.167, 0, 1],          // character pop / camera flick: full speed, 100% ease into the stop
    "j.tilt": [0.52, 0.05, 0.2, 0.84],       // character pop: the tilt unwinds a little after the slide lands
    "j.inFast": [0.136, 0, 0, 1], "j.in": [0.271, 0, 0.21, 1], "j.inSlow": [0.446, 0, 0.337, 1],     // Joseph slide from…
    "j.outFast": [1, 0, 0.908, 1], "j.out": [0.745, 0, 0.833, 1], "j.outSlow": [0.448, 0, 0.833, 1], // Joseph slide to…
    "j.zoom": [0.711, 0, 0.253, 1],          // Joseph zoom (rapid / long rapid): slow start, fast middle, long stop
    "j.swing": [0.577, -0.045, 0.359, 1],    // Joseph 3D movement: winds back a hair, swings, settles
    "v.popA": [0.485, 0.438, 0.797, 0.892], "v.popB": [0.167, 0.253, 0.478, 1],   // ve.io smooth pop: grow past, settle
    "v.upA": [0.32, 0.109, 0, 0.832], "v.upB": [0.167, 0, 0.888, 0.962],          // ve.io text pop up (mogrt)
    // Essential Motion v2.0 (April 2023), the preset pack Joseph's "seamless animations" lesson works from
    "m.in": [0.272, 0, 0.429, 1],            // move from…: quick start, long soft stop (0.84 s)
    "m.out": [0.7, 0, 0.845, 1],             // move to…: holds, then accelerates off frame (0.83 s)
    "m.slight": [0.504, 0.012, 0.038, 0.978], "m.slightOut": [0.356, 0.023, 0.147, 0.973],
    "m.rapid": [0.825, 0.012, 0.284, 1], "m.rapidOut": [0.671, 0.073, 0.474, 0.996],
    "m.clip": [0.449, 0.007, 0.496, 0.981],  // the 7% clip zoom across a whole shot
    "m.corner": [0.493, 0.003, 0.322, 0.98], // the 200% zooms
    "m.reveal": [0.429, 0.916, 0.846, 0.967],// blurry reveal's scale settle
    "m.dream": [0.149, 0.087, 0.699, 0.988], "m.tilt": [0.466, 0.007, 0.552, 0.988], "m.tiltOut": [0.43, 0.003, 0.581, 1],
    "m.focus": [0.167, 0.167, 0.667, 1], "m.wig": [0.333, 0, 0.667, 1],
  };
  /** cinetic's springs [damping, stiffness, mass] as "s.<name>". Critically damped unless it is a TRUE landing; type
   *  only ever uses s.calm (no overshoot). Overshoot (s.snap / s.pop / s.land) at most twice a video. */
  const SPRINGS = {
    "s.snap": [18, 260, 0.7],   // locks into place, 6% overshoot: impacts
    "s.pop": [11, 180, 0.6],    // a small object landing in its slot, 14%: a true landing only
    "s.land": [14.5, 200, 1],   // a real bounce on a true landing, 15%
    "s.micro": [30, 500, 0.6],  // chips, badges, UI micro-states
    "s.firm": [24, 140, 1],     // the critically damped workhorse: UI arrivals
    "s.soft": [26, 120, 1],     // weighty: panels, cards, large type
    "s.heavy": [30, 90, 1.4],   // slow and massive: full-frame surfaces
    "s.calm": [16, 64, 1],      // words, lines and labels: the only spring for type
    "s.impact": [23, 320, 1], "s.detent": [24, 380, 0.6], "s.check": [12, 220, 0.5], "s.tile": [15, 150, 0.7],
  };
  /** the spring's position (0 → 1) dt seconds after it starts: closed-form damped oscillator, pure, seek-safe */
  function springAt(cfg, dt) {
    if (dt <= 0) return 0;
    const [c, k, m] = cfg, w0 = Math.sqrt(k / m), z = c / (2 * Math.sqrt(k * m));
    if (z < 0.999) { const wd = w0 * Math.sqrt(1 - z * z); return 1 - Math.exp(-z * w0 * dt) * (Math.cos(wd * dt) + ((z * w0) / wd) * Math.sin(wd * dt)); }
    if (z <= 1.001) return 1 - (1 + w0 * dt) * Math.exp(-w0 * dt);
    const q = Math.sqrt(z * z - 1), r1 = -w0 * (z - q), r2 = -w0 * (z + q);
    return 1 - (r2 * Math.exp(r1 * dt) - r1 * Math.exp(r2 * dt)) / (r2 - r1);
  }
  const settleCache = {};
  /** seconds until a spring stays within 0.005 of rest (cinetic's measureSpring) */
  function springDur(name) {
    if (settleCache[name]) return settleCache[name];
    const cfg = SPRINGS[name]; let last = 0;
    for (let t = 0; t < 6; t += 1 / 240) if (Math.abs(1 - springAt(cfg, t)) > 0.005) last = t;
    return (settleCache[name] = Math.ceil((last + 1 / 240) * 60) / 60);
  }
  /** cinetic's hitPulse: one attack-decay envelope for every punch, tick and beat pulse (0 → 1 → 0), t in seconds */
  function hitPulse(t, attack, tau) {
    const a = (attack == null ? 2 : attack) / 60, ta = (tau == null ? 5 : tau) / 60;
    return t <= 0 || t > a + 6 * ta ? 0 : t < a ? Math.sin((t / a) * (Math.PI / 2)) : Math.exp(-(t - a) / ta);
  }
  /** scale and zoom interpolate in log space, so a 1 → 4 zoom feels like constant speed */
  const lmix = (a, b, k) => (a > 0 && b > 0 ? Math.exp(Math.log(a) + (Math.log(b) - Math.log(a)) * k) : a + (b - a) * k);

  const cache = {};
  function ease(name) {
    if (!name) name = "power3.out";
    if (typeof name === "function") return name;
    if (cache[name]) return cache[name];
    if (TOKENS[name]) return (cache[name] = bezier(...TOKENS[name]));
    if (SPRINGS[name]) { const T = springDur(name), cfg = SPRINGS[name]; return (cache[name] = (p) => (p >= 1 ? 1 : springAt(cfg, p * T))); }
    const m = /^(\w+)(?:\.(in|out|inOut))?(?:\(([\d.]+)\))?$/.exec(name) || [];
    const fam = m[1], kind = m[2] || "out";
    let f = fam === "back" ? back(m[3] ? Number(m[3]) : 1.7, kind) : typeof EASE[fam] === "function" ? EASE[fam] : EASE[fam] && EASE[fam][kind];
    return (cache[name] = f || EASE.power3.out);
  }

  // ---- the presets ------------------------------------------------------------------------------------------
  // Re-measured 2026-10-31 from 121 real editors' videos (research/motion-study-2026-10-31.md). What they do:
  //   • most text CUTS on (0 ms) on its word; what does move lands in 100–300 ms; NOTHING bounces (no overshoot, no rebound)
  //   • the camera hard-punches and holds; calm formats barely zoom (0.1–0.8 %/s); premium = grade + letterbox + hard text
  //   • effects (flash, B&W, whip) are one-per-video hits on the beat, silent: no whoosh under any of them
  // kind: text | graphic | camera | effect | exit (the Motion tab groups by it). x / y / blur are design px (÷3 of 1080).
  const P = {
    // text
    "cut":         { kind: "text", from: { opacity: 0 }, to: { opacity: 1 }, dur: 0, ease: "none", why: "on in one frame, on its word: how real editors bring in most captions and keywords" },
    "word-in":     { kind: "text", from: { opacity: 0 }, to: { opacity: 1 }, dur: 0, ease: "none", why: "a caption word CUTS on, on its word (2026-11-06 motion rules D1, Mino Lee: captions hard-cut on/off; was a 3-frame blur sharpen)" },
    "word-focus":  { kind: "text", keys: [{ k: 0, opacity: 0.3, blur: 5 }, { k: 1, opacity: 1, blur: 0, ease: "expo.out" }], dur: 0.18, why: "the line waits faint; each word comes into focus as it is said" },
    "ink-in":      { kind: "text", from: { opacity: 0.25 }, to: { opacity: 1 }, dur: 0.17, ease: "power2.out", why: "a word lands pale grey and fills to full in 4 frames" },
    "blur-rise":   { kind: "text", keys: [{ k: 0, opacity: 0.2, blur: 5 }, { k: 1, opacity: 1, blur: 0, ease: "expo.out" }], dur: 0.3, why: "a headline sharpens out of a heavy blur IN PLACE (2026-11-06 rules: was a blurred rise; no blur while travelling)" },
    "blur-pop":    { kind: "text", keys: [{ k: 0, opacity: 0, scale: 0.9, blur: 4 }, { k: 1, opacity: 1, scale: 1, blur: 0, ease: "expo.out" }], dur: 0.13, why: "a sticker or keyword sharpens in from 90 % in 4 frames, no bounce (2026-11-06 rules: was 62 % with blur, a blurred mover)" },
    "word-stamp":  { kind: "text", keys: [{ k: 0, scale: 0.7 }, { k: 0.5, scale: 1.25, ease: "power3.out" }, { k: 1, scale: 1, ease: "sine.out" }], dur: 0.13, why: "one big word stamps down, one word at a time" },
    "type-on":     { kind: "text", from: { chars: 0 }, to: { chars: 1 }, dur: 0.6, ease: "none", why: "letters type on with a cursor (title 0.024 s a letter, typed UI 0.13 s)" },
    "accent-flip": { kind: "text", from: { color: "#ffffff" }, to: { color: "#ff3b24" }, dur: 0.04, ease: "none", why: "the key word or number turns accent on the frame it lands" },
    "tint-in":     { kind: "text", from: { opacity: 0.25 }, to: { opacity: 1 }, dur: 0.6, ease: "sine.inOut", why: "an item waits pale and fills to full colour as it is named" },
    "dim-down":    { kind: "text", from: { opacity: 1 }, to: { opacity: 0.3 }, dur: 0.3, ease: "power2.out", why: "the last point steps back to grey when the next one starts" },
    "ear-word":    { kind: "text", keys: [{ k: 0, opacity: 0, blur: 2 }, { k: 1, opacity: 1, blur: 0, ease: "power2.out" }], dur: 0.16, why: "a word fades up beside the head, no travel (calm long-form)" },
    "cine-word":   { kind: "text", keys: [{ k: 0, opacity: 0, scale: 1.08, blur: 6 }, { k: 0.38, opacity: 1, scale: 1.02, blur: 0, ease: "expo.out" }, { k: 1, opacity: 1, scale: 1, blur: 0, ease: "power2.out" }], dur: 0.6, why: "a huge word lands a touch wide from a blur and settles to size in place, no undershoot (2026-11-06 rules: 118 % → 108 %, a focus pull, not a blurred zoom)" },
    "accent-pop":  { kind: "text", keys: [{ k: 0, opacity: 0, scale: 0.9, blur: 3 }, { k: 1, opacity: 1, scale: 1, blur: 0, ease: "power3.out" }], dur: 0.22, why: "the key word sharpens in from 90 %, no bounce (2026-11-06 rules: the old 60→110 % bounce was the vibe-coded tell; a caption chunk cuts instead)" },
    // graphics
    "snap":        { kind: "graphic", from: { scale: 0.35 }, to: { scale: 1 }, dur: 0.066, ease: "none", why: "a card or badge grows from its corner in 2 frames" },
    "zoom-up":     { kind: "graphic", from: { opacity: 0, scale: 0.61 }, to: { opacity: 1, scale: 1 }, dur: 0.33, ease: "power3.out", why: "a graphic grows up to size, no rise, no bounce" },
    "zoom-down-in":{ kind: "graphic", keys: [{ k: 0, opacity: 0, scale: 1.1, blur: 2.7 }, { k: 0.5, opacity: 1, scale: 1.015, blur: 0, ease: "expo.out" }, { k: 1, opacity: 1, scale: 1, blur: 0, ease: "power2.out" }], dur: 0.6, why: "a UI panel comes down to size out of a blur" },
    "card-in":     { kind: "graphic", keys: [{ k: 0, opacity: 0, y: 16 }, { k: 1, opacity: 1, y: 0, ease: "power3.out" }], dur: 0.3, why: "a card rises 16 px and fades in, no blur, no overshoot; stagger tiles 0.06–0.12 s (2026-11-06 rules: the blur came off)" },
    "ghost-in":    { kind: "graphic", keys: [{ k: 0, opacity: 0.08, y: 18 }, { k: 0.35, opacity: 0.7, y: 6, ease: "power3.out" }, { k: 1, opacity: 1, y: 0, ease: "sine.out" }], dur: 0.5, why: "an item ghosts in pale, rises and turns solid, no blur (2026-11-06 rules)" },
    "pill-grow":   { kind: "graphic", keys: [{ k: 0, opacity: 0, sx: 0.05, sy: 0.2, y: -20 }, { k: 1, opacity: 1, sx: 1, sy: 1, y: 0, ease: "expo.out" }], dur: 0.3, why: "a profile pill grows out from a dot; fade its contents in from halfway" },
    "unfold":      { kind: "graphic", from: { opacity: 0.5, sx: 0.15 }, to: { opacity: 1, sx: 1 }, dur: 0.1, ease: "none", why: "a bar or card opens sideways in 3 frames" },
    "card-fan-in": { kind: "graphic", from: { opacity: 0, x: 33, rotate: 20 }, to: { opacity: 1, x: 0, rotate: 8 }, dur: 0.38, ease: "power3.out", why: "a photo card swings in and keeps a slight tilt" },
    "slide-drift": { kind: "graphic", keys: [{ k: 0, opacity: 0, x: 200 }, { k: 0.25, opacity: 1, x: 12, ease: "expo.out" }, { k: 1, opacity: 1, x: -40, ease: "none" }], dur: 1.33, why: "a big graphic slides in fast, then keeps drifting so it never sits dead" },
    "ring-pulse":  { kind: "graphic", from: { opacity: 1, scale: 1 }, to: { opacity: 0, scale: 1.25 }, dur: 0.42, ease: "expo.out", why: "a ring pulses out once from a dot or button" },
    "stack-push":  { kind: "graphic", keys: [{ k: 0, opacity: 0, y: -16 }, { k: 1, opacity: 1, y: 0, ease: "power3.out" }], dur: 0.3, why: "a new notification drops in on top, no blur (2026-11-06 rules)" },
    "slide-down":  { kind: "graphic", from: { y: 0 }, to: { y: 1 }, dur: 0.24, ease: "power3.out", why: "older stack items move down one slot (y in slots × the card height)" },
    "tick":        { kind: "graphic", keys: [{ k: 0, opacity: 0, scale: 0.5 }, { k: 1, opacity: 1, scale: 1, ease: "expo.out" }], dur: 0.16, why: "a checklist row is done: the tick snaps in" },
    "cell-fill":   { kind: "graphic", from: { opacity: 0 }, to: { opacity: 1 }, dur: 0.18, ease: "power2.out", why: "one cell of a grid fades in; stagger 0.15–0.2 s and dim earlier cells to 0.4" },
    "slot-drop":   { kind: "graphic", from: { scale: 1 }, to: { scale: 0.4 }, dur: 0.4, ease: "power2.inOut", why: "an item pops in, holds 0.3 s, then flies into its row or cell (move x/y with it)" },
    "img-drop":    { kind: "graphic", keys: [{ k: 0, opacity: 0, scale: 0.94, rotate: -4, y: -10 }, { k: 1, opacity: 1, scale: 1, rotate: 0, y: 0, ease: "power3.out" }], dur: 0.36, why: "a picture lands in the cluster with a small turn, no rebound, no blur (2026-11-06 rules)" },
    "drop-in":     { kind: "graphic", keys: [{ k: 0, opacity: 0, y: -16 }, { k: 1, opacity: 1, y: 0, ease: "power3.out" }], dur: 0.3, why: "an item drops into its column or row, no bounce, no blur (2026-11-06 rules)" },
    "list-in":     { kind: "graphic", keys: [{ k: 0, opacity: 0, x: -14 }, { k: 1, opacity: 1, x: 0, ease: "power3.out" }], dur: 0.22, why: "a list item slides in from the left, no blur (long slide: from x −187, 0.35 s)" },
    "panel-in":    { kind: "graphic", keys: [{ k: 0, opacity: 0, y: 24 }, { k: 1, opacity: 1, y: 0, ease: "power3.out" }], dur: 0.4, why: "a panel or document slides up, no blur (2026-11-06 rules: was out of a 6 px blur)" },
    "fade":        { kind: "graphic", from: { opacity: 0, blur: 2.3 }, to: { opacity: 1, blur: 0 }, dur: 0.3, ease: "power2.out", why: "a soft appearance out of a light blur" },
    "scroll":      { kind: "graphic", from: { y: 0 }, to: { y: -1 }, dur: 0.8, ease: "power2.inOut", why: "a document scrolls to the next section (y in px, pass to.y)" },
    "slide-x":     { kind: "graphic", from: { x: 0 }, to: { x: -1 }, dur: 0.4, ease: "power3.inOut", why: "a chapter carousel moves one card (x in px, pass to.x)" },
    "sheen":       { kind: "graphic", from: { x: -120 }, to: { x: 120 }, dur: 0.5, ease: "sine.inOut", why: "a light sweep across a glass card (x in %)" },
    "counter":     { kind: "graphic", from: { value: 0 }, to: { value: 1 }, dur: 1, ease: "none", why: "a number counts up steadily for as long as the line that says it" },
    "draw":        { kind: "graphic", from: { draw: 0 }, to: { draw: 1 }, dur: 0.5, ease: "sine.inOut", why: "a line draws itself from a dot (graphs: as long as the line, ease none)" },
    "bar-fill":    { kind: "graphic", from: { fill: 0 }, to: { fill: 1 }, dur: 1, ease: "none", why: "a progress bar fills across the whole beat" },
    // camera (on the footage)
    "punch":       { kind: "camera", from: { scale: 1 }, to: { scale: 1.08 }, dur: 0, ease: "none", why: "a hard punch-in on the cut that holds (3–9 %; up to 1.25 on 4K)" },
    "settle":      { kind: "camera", from: { scale: 1.05 }, to: { scale: 1 }, dur: 0.3, ease: "expo.out", why: "a cut lands a touch tight and eases to frame. Off in talking heads: they hard-cut" },
    "crash-out":   { kind: "camera", from: { scale: 1.5, blur: 1.3 }, to: { scale: 1, blur: 0 }, dur: 0.2, ease: "expo.out", why: "a new shot lands big and snaps back to frame (montage)" },
    "push":        { kind: "camera", from: { scale: 1 }, to: { scale: 1.04 }, dur: 3, ease: "sine.inOut", why: "a slow push over one beat. Calm formats stay locked instead" },
    "creep":       { kind: "camera", from: { scale: 1 }, to: { scale: 1.07 }, dur: 0.6, ease: "power2.out", why: "a quick creep across one short shot; alternate in and out" },
    "ramp-push":   { kind: "camera", from: { scale: 1 }, to: { scale: 1.2 }, dur: 0.45, ease: "power2.in", why: "a push that speeds up into the cut, fastest on the cut frame" },
    "zoom-snap":   { kind: "camera", from: { scale: 1 }, to: { scale: 1.25 }, dur: 0.2, ease: "power2.out", why: "a fast zoom on the beat that holds" },
    "spin-settle": { kind: "camera", from: { rotate: -21.6, scale: 1.25 }, to: { rotate: 0, scale: 1.25 }, dur: 0.21, ease: "expo.out", why: "the shot spins in a quarter turn and settles. Once a video" },
    "whip-out":    { kind: "camera", from: { x: 0, blur: 0 }, to: { x: 288, blur: 20 }, dur: 0.125, ease: "power2.in", why: "the shot whips away in a sideways blur, silent (pair with whip-in)" },
    "whip-in":     { kind: "camera", from: { x: -108, blur: 20 }, to: { x: 0, blur: 0 }, dur: 0.17, ease: "expo.out", why: "the next shot whips in and clears its blur" },
    "fly-to":      { kind: "camera", from: { scale: 2.2, x: -100 }, to: { scale: 1, x: 0 }, dur: 1.15, ease: "power3.out", why: "the camera flies across one diagram to the next part" },
    "screen-handoff": { kind: "camera", from: { scale: 1, y: 0 }, to: { scale: 0.45, y: 87 }, dur: 0.15, ease: "power2.in", why: "the shot shrinks into the laptop or phone the next shot shows" },
    // effects (one hit, on the beat, no sound effect)
    "white-flash": { kind: "effect", keys: [{ k: 0, bright: 1 }, { k: 0.05, bright: 5, ease: "none" }, { k: 0.7, bright: 5, ease: "none" }, { k: 1, bright: 1, ease: "power2.out" }], dur: 0.12, why: "one white frame on a real music hit. 1–2 a video" },
    "bw-hit":      { kind: "effect", keys: [{ k: 0, sat: 1 }, { k: 0.02, sat: 0, ease: "none" }, { k: 0.98, sat: 0, ease: "none" }, { k: 1, sat: 1, ease: "none" }], dur: 0.2, why: "the picture drops to black and white for 5 frames on the drop" },
    "lights-off":  { kind: "effect", from: { bright: 1 }, to: { bright: 0.22 }, dur: 0.083, ease: "power2.out", why: "the footage goes dark, the words stay lit; back on the next cut" },
    "dim":         { kind: "effect", from: { bright: 1 }, to: { bright: 0.52 }, dur: 0.15, ease: "none", why: "the shot dims behind a CTA rising in" },
    "defocus-back":{ kind: "effect", from: { blur: 0, bright: 1, scale: 1 }, to: { blur: 8.3, bright: 0.5, scale: 0.95 }, dur: 0.42, ease: "power2.inOut", why: "the old graphic falls back out of focus; the next line writes on top" },
    "veil":        { kind: "effect", from: { blur: 0, bright: 1 }, to: { blur: 3, bright: 1.1 }, dur: 0.14, ease: "power2.out", why: "the background softens behind a new card" },
    // exits
    "blur-out":    { kind: "exit", from: { opacity: 1, blur: 0 }, to: { opacity: 0, blur: 3.3 }, dur: 0.13, ease: "none", why: "leaves into a blur, ending one frame before the cut" },
    "sink-out":    { kind: "exit", from: { opacity: 1, scale: 1, blur: 0 }, to: { opacity: 0, scale: 0.88, blur: 1.5 }, dur: 0.3, ease: "power2.in", why: "shrinks back and fades while the next thing comes in" },
    "fade-out":    { kind: "exit", from: { opacity: 1, blur: 0 }, to: { opacity: 0, blur: 2.3 }, dur: 0.4, ease: "power2.in", why: "a card fades out the way it faded in" },

    // ---- PRO presets (2026-10-31, research/pro-motion-study-2026-10-31.md; numbers from cinetic transitions.md +
    // motion-tokens.md and the talking-head-editor kit, MIT). No CSS blur standing in for motion: the drivers add
    // real directional motion blur from each element's speed. Each group of things gets its OWN entrance, so
    // "everything fades up the same way" (tell #1) never happens: hero = mask or scale, labels = wipe, rows = rise.
    // the engine's panel / glass explainer vocabulary (the panel engine's panel_engine.py fin / fout /
    // wipe / draw, SKILL.md "Motion vocabulary"): a focus pull IN PLACE (no travel), headings that write on, exits that accelerate away.
    // Start them RULES.lead (0.15 s) before the word that names the thing. x / y / blur here are design px (÷3 of his 1080 px).
    // 2026-11-08 the engine motion port (research/engine-motion-port-2026-11-07.md §1.5, DE:39 blur_in, BS:114): his focus pull lands from
    // LARGER (1.06 → 1, a pop from small read as cheap), out of a 26 px blur, rising ≤ 42 px, 0.5 s power3.out (settled by ~0.3 s)
    "focus-in":    { kind: "graphic", engine: "depth_engine blur_in() / panel_engine fin()", keys: [{ k: 0, opacity: 0, scale: 1.06, blur: 8.7, y: 14 }, { k: 1, opacity: 1, scale: 1, blur: 0, y: 0, ease: "power3.out" }], dur: 0.5, why: "the engine's focus pull: the graphic lands from 106 % out of a 26 px blur with a 42 px rise, 0.5 s power3.out (visibly settled by 0.3 s); his ONE entrance for panels and diagram parts" },
    "icon-pop":    { kind: "graphic", engine: "depth_engine pop()", keys: [{ k: 0, opacity: 0, scale: 0.55 }, { k: 1, opacity: 1, scale: 1, ease: "expo.out" }], dur: 0.3, why: "a SMALL item (an app icon, a badge) pops in on the word that names it, landing in ~3 frames; no overshoot, never on cards or pills (DE:41 minus the back(), which RULES.overshootMax keeps for true landings)" },
    // light-up: the glow IS the state (study §6). Border hair → accent + the GLOW.card halo, on the word, 0.25 s, and it STAYS lit; no
    // scale on cards. The kit paints it (AuraKit lightUp()); this entry is the timing every driver and lint reads. kind "state": not an entrance.
    "light-up":    { kind: "state", engine: "depth_engine light_up() / .de-hot", from: { glow: 0 }, to: { glow: 1 }, dur: 0.25, ease: "power3.out", why: "a card or tile lights on its word: 3 px accent border + 46 px halo in 0.25 s, no scale, and it stays lit (a build's lit tiles add up)" },
    "light-pop":   { kind: "graphic", engine: "depth_engine light_up() small item", keys: [{ k: 0, scale: 1 }, { k: 1, scale: 1.12, ease: "back.out(2)" }], dur: 0.25, why: "a lit CHIP or ICON grows 1 → 1.12 as it lights (cards never scale). Counts toward the 2 overshoots a video" },
    "focus-out":   { kind: "exit", engine: "panel_engine fout()", from: { opacity: 1, blur: 0 }, to: { opacity: 0, blur: 2.7 }, dur: 0.25, ease: "power2.in", why: "the engine's exit: fades into an 8 px blur in 0.25 s, accelerating away (exits are faster than entrances)" },
    "write-on":    { kind: "text", engine: "panel_engine wipe()", keys: [{ k: 0, clipR: 100 }, { k: 1, clipR: 0, ease: "power2.out" }], dur: 0.42, why: "the engine's heading: writes on from the left in 0.42 s (line two starts 0.28 s later, 0.45 s)" },
    "chip-pop":    { kind: "graphic", engine: "split-reel back() on chips and stamps", keys: [{ k: 0, opacity: 0, scale: 0.6 }, { k: 1, opacity: 1, scale: 1, ease: "back.out(1.7)" }], dur: 0.26, why: "a chip or stamp pops with a small overshoot: the ONE place the engine allows back(); counts toward the 2 overshoots a video" },
    "mask-up":     { kind: "text", pro: true, keys: [{ k: 0, clipT: 100, y: 10 }, { k: 1, clipT: 0, y: 0, ease: "e.out" }], dur: 0.55, why: "a headline is revealed from below by a mask, not faded: the hero word's entrance" },
    "wipe-in":     { kind: "text", pro: true, keys: [{ k: 0, clipR: 100 }, { k: 1, clipR: 0, ease: "e.out" }], dur: 0.5, why: "a label or line is wiped on left to right (a marker, an underline, a short line)" },
    "word-rise":   { kind: "text", pro: true, keys: [{ k: 0, opacity: 0, y: 6 }, { k: 1, opacity: 1, y: 0, ease: "e.outSoft" }], dur: 0.5, why: "a word rises 18 px into place and settles, no blur, no overshoot (cinetic type)" },
    "type-calm":   { kind: "text", pro: true, keys: [{ k: 0, opacity: 0, y: 8 }, { k: 1, opacity: 1, y: 0, ease: "s.calm" }], dur: 0.9, why: "a line settles on the calm spring: the only spring allowed on type" },
    "scale-in":    { kind: "graphic", pro: true, log: true, keys: [{ k: 0, opacity: 0, scale: 0.92 }, { k: 1, opacity: 1, scale: 1, ease: "e.out" }], dur: 0.6, why: "the hero object grows from 92% and settles: a weighty arrival without a bounce" },
    "settle-in":   { kind: "graphic", pro: true, keys: [{ k: 0, opacity: 0, y: 14 }, { k: 1, opacity: 1, y: 0, ease: "s.firm" }], dur: 0.62, why: "a panel or card arrives on the critically damped spring: lands and stops dead" },
    "glide-in":    { kind: "graphic", pro: true, keys: [{ k: 0, opacity: 0, x: -70 }, { k: 1, opacity: 1, x: 0, ease: "e.glide" }], dur: 0.7, why: "an object travels in from the side with a soft landing (motion blur shows on the way)" },
    "land":        { kind: "graphic", pro: true, keys: [{ k: 0, scale: 0.6, opacity: 0 }, { k: 1, scale: 1, opacity: 1, ease: "s.snap" }], dur: 0.37, why: "a TRUE landing with a 6% overshoot (a badge clicks into its slot). At most twice a video, never on text" },
    "row-in":      { kind: "graphic", pro: true, keys: [{ k: 0, opacity: 0, x: -10 }, { k: 1, opacity: 1, x: 0, ease: "e.ui" }], dur: 0.35, why: "a list row slides 30 px in; stagger rows 60–100 ms, at most 0.5 s per group" },
    "zt-in":       { kind: "graphic", pro: true, log: true, keys: [{ k: 0, scale: 0.75, opacity: 0 }, { k: 1, scale: 1, opacity: 1, ease: "e.out" }], dur: 0.5, why: "ZOOM-THROUGH, the entry: the next beat arrives from 75% already moving (pair with zt-out on the beat before)" },
    "slide-in":    { kind: "graphic", pro: true, keys: [{ k: 0, x: 77, opacity: 0 }, { k: 1, x: 0, opacity: 1, ease: "e.out" }], dur: 0.4, why: "PARTIAL SLIDE, the entry: 230 px from the right, same distance and time as slide-out" },
    "cam-push":    { kind: "camera", pro: true, log: true, from: { scale: 1 }, to: { scale: 1.06 }, dur: 1.2, ease: "e.cam", why: "a camera push onto the graphic: slow start, early peak, long settle" },
    "dolly":       { kind: "camera", pro: true, log: true, from: { scale: 1 }, to: { scale: 1.03 }, dur: 3, ease: "e.dolly", why: "a slow push through a hold so the frame never goes dead (graphics, never the take)" },
    "zt-out":      { kind: "exit", pro: true, log: true, keys: [{ k: 0, scale: 1, blur: 0 }, { k: 1, scale: 1.2, blur: 3.3, ease: "e.in" }], dur: 0.2, why: "ZOOM-THROUGH, the exit: the beat accelerates toward the viewer into the cut (0.2 s, fastest on the cut)" },
    "slide-out":   { kind: "exit", pro: true, keys: [{ k: 0, x: 0, opacity: 1 }, { k: 0.3, x: -23, opacity: 0, ease: "e.in" }, { k: 1, x: -77, opacity: 0, ease: "e.in" }], dur: 0.4, why: "PARTIAL SLIDE, the exit: leaves left and is gone by 30% of its travel (no double exposure)" },
    "tuck-out":    { kind: "exit", pro: true, keys: [{ k: 0, clipB: 0, y: 0 }, { k: 1, clipB: 100, y: -6, ease: "e.exit" }], dur: 0.3, why: "an exit that reverses a mask entrance: the words tuck back behind their edge" },
    // ---- HOUSE EDITORS' PRESETS (2026-11-01; the Premiere .prfpset / .mogrt files the owner sent, kept in vendor/editor-presets/,
    // keyframes in parsed/*.json). Exact values and timings; x / y in design px (a 9:16 frame is 360 × 640). Premiere's
    // 360° shutter on these = the pro driver's motion blur, so none of them fake it with CSS blur except blur-reveal.
    "pop-in":      { kind: "text", ref: "Devin Jatho · pop in (text)", keys: [{ k: 0, scale: 0.25 }, { k: 1, scale: 1, ease: "d.pop" }], dur: 0.333, why: "Devin's caption pop: the word is on at 25% and grows to size in 10 frames, no fade, no overshoot" },
    "blur-reveal": { kind: "text", ref: "Devin Jatho · blur opacity reveal (text)", keys: [{ k: 0, opacity: 0, blur: 3.3 }, { k: 0.914, opacity: 1, blur: 0.3, ease: "none" }, { k: 1, opacity: 1, blur: 0, ease: "none" }], dur: 0.267, why: "Devin's soft reveal: fades up while a 10 px blur clears, both straight-line, 8 frames" },
    "pop-up":      { kind: "text", ref: "ve.io · text pop up (mogrt)", keys: [{ k: 0, scale: 0.675 }, { k: 0.4615, scale: 1.068, ease: "v.upA" }, { k: 1, scale: 1, ease: "v.upB" }], dur: 0.217, why: "ve.io caption pop: grows from 68% just past size (7%) and settles, 6 frames. Counts as an overshoot" },
    "pop-smooth":  { kind: "text", ref: "ve.io · smooth text pop up", keys: [{ k: 0, scale: 0.5 }, { k: 0.57, scale: 1.1, ease: "v.popA" }, { k: 1, scale: 1, ease: "v.popB" }], dur: 0.234, why: "ve.io smooth pop: from half size to 110% and back to 100% in 7 frames. Counts as an overshoot" },
    "pop-down":    { kind: "text", ref: "ve.io · text pop down big to small", keys: [{ k: 0, scale: 1.333 }, { k: 0.57, scale: 0.889, ease: "v.popA" }, { k: 1, scale: 1, ease: "v.popB" }], dur: 0.234, why: "ve.io pop down: lands big, dips under size and settles, 7 frames: a heavy word slammed down" },
    "slide-from":  { kind: "graphic", ref: "Joseph · slide from (medium)", keys: [{ k: 0, x: -711 }, { k: 1, x: 0, ease: "j.in" }], dur: 0.567, why: "Joseph's slide in from off-frame, 17 frames. Other sides: slide-from-right / -top / -bottom" },
    "slide-from-fast": { kind: "graphic", ref: "Joseph · slide from (fast)", keys: [{ k: 0, x: -711 }, { k: 1, x: 0, ease: "j.inFast" }], dur: 0.567, why: "Joseph's fast slide in: most of the trip in the first frames, a long 100% stop (also -right / -top / -bottom, e.g. slide-from-top-fast)" },
    "slide-from-slow": { kind: "graphic", ref: "Joseph · slide from (slow)", keys: [{ k: 0, x: -711 }, { k: 1, x: 0, ease: "j.inSlow" }], dur: 0.567, why: "Joseph's slow slide in: eases out and in, an S-curve (also -right / -top / -bottom, e.g. slide-from-top-fast)" },
    "slide-to":    { kind: "exit", ref: "Joseph · slide to (medium)", keys: [{ k: 0, x: 0 }, { k: 1, x: -547, ease: "j.out" }], dur: 0.567, why: "Joseph's slide out of frame, accelerating into the cut. Other sides: slide-to-right / -top / -bottom" },
    "slide-to-fast": { kind: "exit", ref: "Joseph · slide to (fast)", keys: [{ k: 0, x: 0 }, { k: 1, x: -547, ease: "j.outFast" }], dur: 0.5, why: "Joseph's fast slide out: holds, then snaps away on the last frames (also -right / -top / -bottom, e.g. slide-to-top-fast)" },
    "slide-to-slow": { kind: "exit", ref: "Joseph · slide to (slow)", keys: [{ k: 0, x: 0 }, { k: 1, x: -547, ease: "j.outSlow" }], dur: 0.533, why: "Joseph's slow slide out (also -right / -top / -bottom, e.g. slide-to-top-fast)" },
    "zoom-rapid":  { kind: "camera", ref: "Joseph · zoom in (rapid)", log: true, from: { scale: 1 }, to: { scale: 1.4 }, dur: 0.833, ease: "j.zoom", why: "Joseph's rapid zoom: 40% in 25 frames, slow start, long stop. B-roll and graphics, not the talking head. Reverse with from/to for zoom out" },
    "zoom-long":   { kind: "camera", ref: "Joseph · zoom in (long rapid)", log: true, from: { scale: 1 }, to: { scale: 1.4 }, dur: 2.933, ease: "j.zoom", why: "Joseph's long zoom: the same curve over a whole 3 s shot (reverse for zoom out)" },
    "zoom-slow":   { kind: "camera", ref: "Joseph · zoom in (slow)", log: true, from: { scale: 1 }, to: { scale: 1.3 }, dur: 2.9, ease: "none", why: "Joseph's steady zoom: 30% at an even speed over a 3 s B-roll shot (reverse for zoom out)" },
    "swing-3d":    { kind: "graphic", ref: "Joseph · 3D movement", keys: [{ k: 0, ry: -20 }, { k: 1, ry: 20, ease: "j.swing" }], dur: 1.233, why: "Joseph's 3D turn: a screenshot or card swivels 40° across the shot. Up/down: rx instead of ry; diagonals: both" },
    "turn-settle": { kind: "graphic", ref: "ve.io · 3d rotation", keys: [{ k: 0, ry: 15, rx: -10 }, { k: 1, ry: 0, rx: 0, ease: "none" }], dur: 4.167, why: "ve.io's slow 3D drift: a tilted screenshot turns flat over 4 s, at an even speed (a hold that never goes dead)" },
    "char-pop":    { kind: "graphic", ref: "Character Pop up (bottom)", keys: [{ k: 0, y: 593, rotate: 12 }, { k: 0.59, y: 0, rotate: 2.47, ease: "j.land" }, { k: 1, y: 0, rotate: 0, ease: "e.outSoft" }], dur: 1.3, why: "a cut-out person or object pops up from below the frame tilted 12° and straightens. From the side: char-pop-left / char-pop-right" },
    "char-pop-left":  { kind: "graphic", ref: "Character Pop up (left)", keys: [{ k: 0, x: -521, rotate: -5 }, { k: 0.72, x: 0, rotate: -0.52, ease: "j.land" }, { k: 1, x: 0, rotate: 0, ease: "e.outSoft" }], dur: 1.067, why: "the cut-out slides in from the left, tilted 5°, and straightens" },
    "char-pop-right": { kind: "graphic", ref: "Character Pop up (right)", keys: [{ k: 0, x: 493, rotate: -5 }, { k: 0.72, x: 0, rotate: -0.52, ease: "j.land" }, { k: 1, x: 0, rotate: 0, ease: "e.outSoft" }], dur: 1.067, why: "the cut-out slides in from the right, tilted 5°, and straightens" },
    "cam-flick":   { kind: "camera", ref: "ve.io · camera flick", keys: [{ k: 0, x: 18, scale: 1.1 }, { k: 1, x: 0, scale: 1.1, ease: "j.land" }], dur: 1.059, why: "ve.io camera flick: the shot sits 10% in and flicks 18 px sideways into place, like a handheld settle" },
    "cam-flash":   { kind: "effect", ref: "Devin Jatho · camera flash", keys: [{ k: 0, bright: 1 }, { k: 0.08, bright: 4, ease: "none" }, { k: 1, bright: 1, ease: "d.flash" }], dur: 0.433, why: "Devin's camera flash: the picture blows out (+7 stops) and falls back over 12 frames. 1–2 a video, on a hit, silent" },
    // ---- ESSENTIAL MOTION v2.0 (2026-11-01, vendor/editor-presets/essential-motion/, 32 Premiere presets). Moves are in design
    // px of a 9:16 frame (360 × 640); the "move" pair is what Joseph's seamless lesson chains (see SEAMS.flow).
    "move-from":   { kind: "graphic", ref: "Essential Motion · move from bottom", keys: [{ k: 0, y: 1920, opacity: 0 }, { k: 0.095, y: 1048, opacity: 1, ease: "m.in" }, { k: 1, y: 0, opacity: 1, ease: "m.in" }], dur: 0.84, why: "a picture or card travels in from 3 frames below and slows to a long soft stop. Other sides: move-from-top / -left / -right" },
    "move-to":     { kind: "exit", ref: "Essential Motion · move to bottom", keys: [{ k: 0, y: 0, opacity: 1 }, { k: 0.9, y: 1386, opacity: 1, ease: "m.out" }, { k: 1, y: 1920, opacity: 0, ease: "m.out" }], dur: 0.834, why: "the matching exit: holds, then accelerates off frame, fading only in its last 2 frames. Other sides: move-to-top / -left / -right" },
    "zoom-slight": { kind: "camera", ref: "Essential Motion · zoom in slightly", log: true, from: { scale: 1 }, to: { scale: 1.2 }, dur: 2.4, ease: "m.slight", why: "a 20% push that eases in and lands softly over 2.4 s (zoom out: 1.32 → 1 on m.slightOut)" },
    "zoom-flash":  { kind: "camera", ref: "Essential Motion · rapid zoom in", log: true, from: { scale: 1 }, to: { scale: 1.4 }, dur: 0.24, ease: "m.rapid", why: "a 40% zoom in 7 frames, slow start then a snap: a hit on the word (out: 1.4 → 1 in 0.32 s on m.rapidOut)" },
    "clip-zoom":   { kind: "camera", ref: "Essential Motion · clip zoom in 7%", log: true, from: { scale: 1 }, to: { scale: 1.07 }, dur: 10, ease: "m.clip", why: "7% across a whole 10 s shot, eased at both ends: B-roll that breathes (pass dur = the shot)" },
    "creep-in":    { kind: "camera", ref: "Essential Motion · zoom in / slow / fast", log: true, from: { scale: 1 }, to: { scale: 1.1 }, dur: 10, ease: "none", why: "a steady 1%/s creep (slow 0.6%/s → to 1.06, fast 5%/s → to 1.5) for as long as the shot" },
    "corner-zoom": { kind: "camera", ref: "Essential Motion · zoom in 200% (center / corners)", log: true, from: { scale: 1 }, to: { scale: 2 }, dur: 1.96, ease: "m.corner", why: "a 2× zoom into a detail of a screenshot or photo; set transform-origin on the element to the corner (0% 100%, 100% 0%…)" },
    "blurry-reveal": { kind: "graphic", ref: "Essential Motion · blurry reveal", keys: [{ k: 0, scale: 1.02, blur: 6 }, { k: 1, scale: 1, blur: 0, ease: "m.reveal" }], dur: 0.24, why: "a shot or picture arrives out of an 18 px blur in 7 frames, settling from 102%" },
    "glitch-reveal": { kind: "graphic", ref: "Essential Motion · glitch reveal (without the VR glitch)", keys: [{ k: 0, scale: 1.06, blur: 6 }, { k: 0.64, scale: 1.012, blur: 0, ease: "m.reveal" }, { k: 1, scale: 1, blur: 0, ease: "m.reveal" }], dur: 0.56, why: "a heavier reveal: the blur clears in 0.36 s while the frame settles from 106% over 0.56 s" },
    "cam-wiggle":  { kind: "camera", ref: "Essential Motion · camera wiggle", keys: [{k: 0.0, x: 0.0, y: 0.0, scale: 1.04}, {k: 0.0864, x: 5.0, y: 0.0, scale: 1.0372, ease: "m.wig"}, {k: 0.1561, x: -1.4, y: -8.3, scale: 1.035, ease: "m.wig"}, {k: 0.2392, x: -3.2, y: -9.6, scale: 1.0408, ease: "m.wig"}, {k: 0.4186, x: -5.8, y: 5.8, scale: 1.0376, ease: "m.wig"}, {k: 0.5249, x: 5.0, y: 9.6, scale: 1.0432, ease: "m.wig"}, {k: 0.6611, x: -6.8, y: -2.6, scale: 1.0514, ease: "m.wig"}, {k: 0.7874, x: 7.9, y: 13.4, scale: 1.0496, ease: "m.wig"}, {k: 1.0, x: 0.0, y: 0.0, scale: 1.044, ease: "m.wig"}], dur: 12.04, why: "a handheld float over a still or screen recording: ±8 px and 103.5–105% on soft S-curves, one 12 s loop" },
    "focus-pull":  { kind: "effect", ref: "Essential Motion · zooming in & out of focus", keys: [{ k: 0, scale: 1, blur: 7.3 }, { k: 0.172, scale: 1.04, blur: 0, ease: "m.focus" }, { k: 1, scale: 1.18, blur: 14.7, ease: "m.focus" }], dur: 10, why: "a B-roll shot racks into focus, pushes 18% and drifts back out of focus: an intro or outro, not a talking head" },
    "dreamy-turn": { kind: "camera", ref: "Essential Motion · dreamy rotation (stills)", keys: [{ k: 0, scale: 1.06, rotate: -2 }, { k: 1, scale: 1.1, rotate: 3, ease: "m.dream" }], dur: 20, why: "a still photo turns 5° and grows 4% over 20 s, so a picture held on screen never sits dead" },
    "tilt-zoom":   { kind: "camera", ref: "Essential Motion · tilt camera zoom in (stills)", keys: [{ k: 0, scale: 1.06, rx: 0 }, { k: 1, scale: 1.16, rx: -19, ease: "m.tilt" }], dur: 9.96, why: "a still photo tilts back 19° in 3D while pushing 10%: a slow camera move over a picture (reverse for tilt zoom out)" },
  };
  /** the beat-to-beat seams aura-kit's sequence() can draw between two graphic beats ("seam" on the beat that enters).
   *  cinetic: 6–8 kinds per film, each at most twice; talking-head templates mostly CUT (the 121-editor study). */
  const SEAMS = {
    cut:   { exit: null, enter: null, why: "a hard cut on the word: the default in talking-head templates" },
    zoom:  { exit: "zt-out", enter: "zt-in", why: "zoom-through: the old beat flies at the viewer, the new one arrives already moving" },
    slide: { exit: "slide-out", enter: "slide-in", why: "partial slide: equal distance and time on both sides, no double exposure" },
    mask:  { exit: "tuck-out", enter: "mask-up", why: "the old words tuck behind their edge, the new ones rise out of theirs" },
    // Joseph's seamless animations (YouTube "creating seamless animations", 2026-11-01): the next thing CONTINUES the old
    // one's direction of travel (it drops out the bottom → the new one comes from the top), both at the same speed, and the
    // new one starts while the old one is still leaving, so the speeds make one wave instead of stop-start.
    blur:  { exit: "focus-out", enter: "focus-in", why: "the ground holds and the content swaps through focus: the old one blurs away (0.25 s, accelerating), the new one focus-pulls in (koussayedits final reel, 2026-12-05; piece blur-swap)" },
    flow:  { exit: "move-to", enter: "move-from", overlap: 0.5, why: "the old picture travels off one side as the new one travels in from the opposite side, overlapping by half a move" },
  };
  /** looks held over a whole shot (not moves): the measured premium layers */
  /** "flow" seam directions: where the old beat goes and where the new one comes from, so the travel is one way */
  const FLOW = {
    down:  { exit: "move-to-bottom", enter: "move-from-top" },
    up:    { exit: "move-to-top", enter: "move-from-bottom" },
    right: { exit: "move-to-right", enter: "move-from-left" },
    left:  { exit: "move-to-left", enter: "move-from-right" },
  };
  const LOOKS = {
    "film-grade": { filter: "contrast(0.82) brightness(0.9) sepia(0.15) saturate(0.9)", why: "faded film: whites stop near 210/255 and go cream, blacks lift to about 20" },
    "letterbox":  { band: 608 / 1920, why: "a fixed 16:9 band on the 9:16 frame (bars 656 px top and bottom); small text sits on the band" },
    "bw-drama":   { filter: "saturate(0) contrast(1.1)", vignette: 0.6, why: "one black-and-white beat a video, with a slow 1 → 1.04 push" },
    "edge-vignette": { vignette: 0.5, edgeBlur: 5, ref: "ve.io · vignette preset", why: "ve.io vignette: the edges darken 50% and soften (15 px blur) behind a very soft 485 px feather" },
    "round-window":  { scale: 0.51, radius: 0.049, feather: 3, ref: "ve.io · round edge (scale 51)", why: "ve.io round edge: the clip shrinks to 51% with soft rounded corners, a window over the background" },
  };

  // ---- keyframes (the owner 2026-10-31: "make our animation style very good… has to be key"): a preset may carry
  // keys [{ k: 0..1 of dur, ...state, ease }] instead of one from → to. The ease on a key is the ease INTO it, so a move
  // can overshoot, rebound and settle (and shed a motion blur) the way a hand-keyed After Effects layer does.
  // from / to are filled from the first / last key, so everything that reads them keeps working.
  // every side of the one-sided travel presets, from the same keys: the travel on the base preset's axis is scaled onto
  // the new side's own off-frame distance (the source presets' measured values), so a middle key keeps its proportion.
  // Names: <base>-<side>[-fast|-slow], e.g. slide-from-top-fast, move-to-left. (A from / to override cannot do this:
  // it only moves the first / last key.)
  const SIDES = {
    "slide-from": { left: -711, right: 582, top: -1141, bottom: 856 },
    "slide-to":   { left: -547, right: 323, top: -1141, bottom: 856 },
    "move-from":  { left: -581, right: 595, top: -1920, bottom: 1920 },
    "move-to":    { left: -581, right: 595, top: -1920, bottom: 1920 },
  };
  for (const base in SIDES) for (const sfx of ["", "-fast", "-slow"]) {
    const p = P[base + sfx]; if (!p || !p.keys) continue;
    const axis = p.keys.some((k) => k.x) ? "x" : "y", far = p.keys.reduce((m, k) => (Math.abs(k[axis] || 0) > Math.abs(m) ? k[axis] : m), 0);
    for (const side in SIDES[base]) {
      const ax = side === "left" || side === "right" ? "x" : "y", D = SIDES[base][side], name = `${base}-${side}${sfx}`;
      if (P[name]) continue;
      const keys = p.keys.map((k) => { const q = { ...k }, r = (k[axis] || 0) / far; delete q.x; delete q.y; q[ax] = +(r * D).toFixed(1); return q; });
      P[name] = { ...p, keys, why: `${p.why.split(/[.:]/)[0]}, ${base.endsWith("from") ? "from the" : "to the"} ${side}` };
    }
  }
  const strip = (q) => { const r = { ...q }; delete r.k; delete r.ease; return r; };
  for (const name in P) if (P[name].keys) { const ks = P[name].keys; P[name].from = strip(ks[0]); P[name].to = strip(ks[ks.length - 1]); P[name].ease = ks[1].ease || "power3.out"; }
  /** the keys with a call's from / to overrides: from replaces the first key; to replaces the last and shifts the middle
   *  keys by the same amount (so a picture told to land at rotate 3 still overshoots around 3). Every key gets every prop. */
  function keysOf(p, o) {
    const n = p.keys.length, last = strip(p.keys[n - 1]), fo = (o && o.from) || {}, to = (o && o.to) || {};
    const ks = p.keys.map((q, i) => { const st = strip(q);
      if (i === 0) Object.assign(st, fo);
      else { for (const a in to) if (typeof to[a] === "number" && typeof last[a] === "number" && typeof st[a] === "number") st[a] += to[a] - last[a]; if (i === n - 1) Object.assign(st, to); }
      return { k: q.k, ease: q.ease, s: st }; });
    const props = new Set(ks.flatMap((q) => Object.keys(q.s)));
    for (const a of props) { let v = ks.find((q) => a in q.s).s[a]; for (const q of ks) if (a in q.s) v = q.s[a]; else q.s[a] = v; }
    return ks;
  }
  const clamp = (x) => (x < 0 ? 0 : x > 1 ? 1 : x);
  const lerp = (a, b, p) => a + (b - a) * p;
  /** progress 0..1 of a preset started at `at`, at time t (before = 0, after = 1) */
  // o.fps steps time like stop motion (12 = on twos at 24 fps); a dur of 0 is a hard cut
  const qt = (t, at, o) => (o && o.fps ? at + Math.floor((t - at) * o.fps) / o.fps : t);
  const ratio = (t, at, dur) => (dur > 0 ? clamp((t - at) / dur) : t >= at ? 1 : 0);
  function progress(name, t, at, o) {
    const p = P[name] || P.fade, dur = o && o.dur != null ? o.dur : p.dur;
    return ease((o && o.ease) || p.ease)(ratio(qt(t, at, o), at, dur));
  }
  /** the raw values of a preset at time t (numbers interpolated; colours switch at the half) */
  function values(name, t, at, o) {
    const p0 = P[name] || P.fade;
    if (p0.keys) { const ks = keysOf(p0, o), r = ratio(qt(t, at, o), at, o && o.dur != null ? o.dur : p0.dur); let j = 0; while (j < ks.length - 2 && r > ks[j + 1].k) j++;
      const A = ks[j], B = ks[j + 1], k = ease(B.ease || "power2.out")(clamp((r - A.k) / ((B.k - A.k) || 1))), out = {};
      for (const key in B.s) out[key] = typeof B.s[key] === "number" ? (p0.log && key === "scale" ? lmix : lerp)(A.s[key] ?? 0, B.s[key], k) : k < 0.5 ? A.s[key] : B.s[key];
      return out; }
    const p = p0, from = { ...p.from, ...(o && o.from) }, to = { ...p.to, ...(o && o.to) }, k = progress(name, t, at, o), out = {};
    for (const key in to) out[key] = typeof to[key] === "number" ? (p.log && key === "scale" ? lmix : lerp)(from[key] ?? 0, to[key], k) : k < 0.5 ? from[key] : to[key];
    return out;
  }
  const CLIP = ["clipT", "clipR", "clipB", "clipL"];
  /** clipT / clipR / clipB / clipL (% of the element) → one clip-path inset, the mask that reveals without a fade */
  const clipOf = (v) => (CLIP.some((c) => c in v) ? `inset(${CLIP.map((c) => (v[c] || 0).toFixed(3) + "%").join(" ")})` : null);
  const filterOf = (v, u) => [v.blur > 0.05 ? `blur(${v.blur * (u || 1)}px)` : "", v.bright !== undefined && v.bright !== 1 ? `brightness(${v.bright})` : "", v.sat !== undefined && v.sat !== 1 ? `saturate(${v.sat})` : ""].filter(Boolean).join(" ");
  /** CSS for a DOM element from a merged value set */
  function css(v, unit) {
    const u = unit || 1, tf = [];
    if (v.x || v.y) tf.push(`translate(${(v.x || 0) * u}px, ${(v.y || 0) * u}px)`);
    if (v.rotate) tf.push(`rotate(${v.rotate}deg)`);
    if (v.rx || v.ry) tf.unshift(`perspective(1200px) rotateX(${v.rx || 0}deg) rotateY(${v.ry || 0}deg)`);
    const sc = v.scale ?? 1, sx = sc * (v.sx ?? 1), sy = sc * (v.sy ?? 1);
    if (sx !== 1 || sy !== 1) tf.push(sx === sy ? `scale(${sx})` : `scale(${sx}, ${sy})`);
    const s = {};
    if ("x" in v || "y" in v || "rotate" in v || "rx" in v || "ry" in v || "scale" in v || "sx" in v || "sy" in v) s.transform = tf.join(" ") || "none";
    if (v.opacity !== undefined) s.opacity = String(v.opacity);
    if (v.blur !== undefined || v.bright !== undefined || v.sat !== undefined) s.filter = filterOf(v, u) || "none";
    if (v.color !== undefined) s.color = v.color;
    const cl = clipOf(v); if (cl) s.clipPath = cl;
    return s;
  }
  /** several presets on one element: [[name, at, opts?], …] in time order; before the first it shows the first's from-state */
  function stack(list, t) {
    const v = {};
    list.forEach(([name, at, o], i) => {
      if (t < at && i > 0) return;
      Object.assign(v, values(name, t, at, o));
    });
    return v;
  }

  // ---- GSAP side (HyperFrames compositions) ------------------------------------------------------------------
  const toGsap = (o) => { const r = { ...o };
    if ("blur" in r || "bright" in r || "sat" in r) { r.filter = `blur(${r.blur || 0}px) brightness(${r.bright ?? 1}) saturate(${r.sat ?? 1})`; delete r.blur; delete r.bright; delete r.sat; }
    if ("sx" in r) { r.scaleX = r.sx; delete r.sx; } if ("sy" in r) { r.scaleY = r.sy; delete r.sy; }
    if ("rx" in r || "ry" in r) { if ("rx" in r) r.rotationX = r.rx; if ("ry" in r) r.rotationY = r.ry; r.transformPerspective = 1200; delete r.rx; delete r.ry; }
    const cl = clipOf(r); if (cl) { r.clipPath = cl; CLIP.forEach((c) => delete r[c]); }
    delete r.value; delete r.draw; delete r.fill; delete r.chars; return r; };
  /** what GSAP gets for an ease: our named curves and springs become functions; GSAP's own names pass through.
   *  A scale-only move on a `log` preset gets its ease re-mapped so GSAP's linear lerp lands on the log-space value. */
  const gEase = (n) => (typeof n === "string" && (TOKENS[n] || SPRINGS[n]) ? ease(n) : n);
  function logEase(e, a, b) { const f = ease(e); if (!(a > 0 && b > 0) || a === b) return gEase(e); return (p) => (lmix(a, b, f(p)) - a) / (b - a); }
  const onlyScale = (A, B) => Object.keys(B).every((k) => k === "scale") && Object.keys(A).every((k) => k === "scale");
  const scaled = (v, u) => { if (u && u !== 1) for (const k of ["x", "y", "blur"]) if (typeof v[k] === "number") v[k] *= u; return v; };
  /** add one preset to a GSAP timeline at second `at`. opts: { dur, ease, from, to, stagger, unit }.
   *  unit: the presets' x / y / blur are design px on a 360-wide stage, so a 1080-wide reel passes { unit: 3 } */
  function gsapAdd(gsap, tl, target, name, at, o) {
    const p = P[name]; if (!p) throw new Error("AuraMotion: no preset " + name);
    const u = name === "sheen" ? 1 : o && o.unit;
    if (p.keys) { const ks = keysOf(p, o), dur = (o && o.dur) || p.dur;   // one fromTo per key segment: seek-safe both ways
      for (let j = 0; j < ks.length - 1; j++) { const e = ks[j + 1].ease || "power2.out", sa = ks[j].s.scale, sb = ks[j + 1].s.scale;
        tl.fromTo(target, toGsap(scaled({ ...ks[j].s }, u)), { ...toGsap(scaled({ ...ks[j + 1].s }, u)), duration: Math.max(0.001, (ks[j + 1].k - ks[j].k) * dur), ease: p.log && sa !== sb && onlyScale(ks[j].s, ks[j + 1].s) ? logEase(e, sa, sb) : gEase(e), stagger: o && o.stagger, immediateRender: false }, at + ks[j].k * dur); }
      return tl; }
    const pf = { ...p.from, ...(o && o.from) }, pt = { ...p.to, ...(o && o.to) }, from = toGsap(scaled({ ...pf }, u)), to = toGsap(scaled({ ...pt }, u)), e0 = (o && o.ease) || p.ease;
    if (name === "sheen") for (const v of [from, to]) { v.xPercent = v.x; delete v.x; }   // the sweep is in % of its own width
    return tl.fromTo(target, from, { ...to, duration: o && o.dur != null ? o.dur : p.dur, ease: p.log && onlyScale(pf, pt) ? logEase(e0, pf.scale, pt.scale) : gEase(e0), stagger: o && o.stagger, immediateRender: false }, at);
  }
  /** the measured count-up on an element's text */
  function gsapCounter(gsap, tl, target, a, b, at, o) {
    const el = typeof target === "string" ? document.querySelector(target) : target, st = { v: a }, fmt = (o && o.format) || ((n) => String(Math.round(n)));
    tl.to(st, { v: b, duration: (o && o.dur) || P.counter.dur, ease: gEase((o && o.ease) || P.counter.ease), onUpdate: () => { el.textContent = fmt(st.v); } }, at);
    if (!(o && o.noFlip)) gsapAdd(gsap, tl, el, "accent-flip", at + ((o && o.dur) || P.counter.dur) + 0.05, o && o.accent ? { to: { color: o.accent } } : undefined);
    return tl;
  }
  /** an SVG path drawing itself (stroke-dashoffset), optional dot riding its tip */
  function gsapDraw(gsap, tl, path, at, o) {
    const el = typeof path === "string" ? document.querySelector(path) : path, L = el.getTotalLength(), dot = o && o.dot && (typeof o.dot === "string" ? document.querySelector(o.dot) : o.dot), st = { k: 0 };
    el.style.strokeDasharray = String(L); el.style.strokeDashoffset = String(L);
    tl.to(st, { k: 1, duration: (o && o.dur) || P.draw.dur, ease: gEase((o && o.ease) || P.draw.ease), onUpdate: () => {
      el.style.strokeDashoffset = String(L * (1 - st.k));
      if (dot) { const pt = el.getPointAtLength(L * st.k); dot.setAttribute("cx", pt.x); dot.setAttribute("cy", pt.y); }
    } }, at);
    return tl;
  }

  /** the GSAP props of a preset's from-state (what an element shows before its first move) */
  function fromState(name, o) { const p = P[name] || P.fade; return toGsap(scaled(p.keys ? { ...keysOf(p, o)[0].s } : { ...p.from, ...(o && o.from) }, name === "sheen" ? 1 : o && o.unit)); }

  // ---- real motion blur (2026-10-31): a directional SVG blur whose length follows each element's speed, the way a
  // camera shutter smears a moving thing along its path (talking-head-editor MK.motionBlur, MIT; cinetic finishing.md:
  // blur only what moves faster than ~12 px a frame at 60 fps, never text being read, never a whole scene).
  // CSS blur() is round and stays on still things, which is the tell; this is zero when the thing stops.
  // shutter: 180° (half a frame of travel), fps: the reel's frame rate. Pure per frame, so it is seek-safe.
  const MB = { shutter: 180, fps: 30, minSmear: 4, cap: 22 };
  let mbSvg = null, mbN = 0;
  function mbFilter(el) {
    if (el.__amb) return el.__amb;
    if (!mbSvg) { mbSvg = document.createElementNS("http://www.w3.org/2000/svg", "svg"); mbSvg.setAttribute("width", "0"); mbSvg.setAttribute("height", "0");
      mbSvg.setAttribute("aria-hidden", "true"); mbSvg.style.cssText = "position:absolute;width:0;height:0;overflow:hidden"; mbSvg.appendChild(document.createElementNS("http://www.w3.org/2000/svg", "defs")); document.body.appendChild(mbSvg); }
    const id = "amb-" + ++mbN, f = document.createElementNS("http://www.w3.org/2000/svg", "filter"), g = document.createElementNS("http://www.w3.org/2000/svg", "feGaussianBlur");
    f.setAttribute("id", id); f.setAttribute("x", "-40%"); f.setAttribute("y", "-40%"); f.setAttribute("width", "180%"); f.setAttribute("height", "180%"); f.setAttribute("color-interpolation-filters", "sRGB");
    g.setAttribute("stdDeviation", "0 0"); f.appendChild(g); mbSvg.firstChild.appendChild(f);
    return (el.__amb = { id, g });
  }
  /** how much smear (px, along x and y) a move of vx / vy px a second leaves in one frame */
  function smear(vx, vy, o) { const s = ((o && o.shutter) || MB.shutter) / 360 / ((o && o.fps) || MB.fps); return [Math.abs(vx) * s, Math.abs(vy) * s]; }
  /** paint the motion blur on an element: `base` is the filter the element has anyway (a focus blur, a grade) */
  function motionBlur(el, vx, vy, base, o) {
    const [sx, sy] = smear(vx, vy, o), min = (o && o.minSmear) || MB.minSmear, cap = (o && o.cap) || MB.cap;
    if (Math.max(sx, sy) < min) { el.style.filter = base || "none"; return 0; }
    const f = mbFilter(el), dx = Math.min(cap, sx * 0.42), dy = Math.min(cap, sy * 0.42);   // σ ≈ 0.42 × the smear length
    f.g.setAttribute("stdDeviation", `${dx < 0.3 ? 0 : dx.toFixed(2)} ${dy < 0.3 ? 0 : dy.toFixed(2)}`);
    el.style.filter = `url(#${f.id})${base && base !== "none" ? " " + base : ""}`;
    return Math.max(dx, dy);
  }

  /** register every house curve and spring as a GSAP ease name, so ANY code in a composition (the graphics pack in
   *  motion/graphics, a hand-written tween) can say ease: "e.out" / "e.cam" / "s.firm" and move like the presets.
   *  Runs by itself when GSAP is loaded before this file. */
  function registerGsap(gsap) {
    if (!gsap || !gsap.registerEase || gsap.__auraEases) return gsap; gsap.__auraEases = true;
    for (const n in TOKENS) gsap.registerEase(n, ease(n));
    for (const n in SPRINGS) gsap.registerEase(n, ease(n));
    return gsap;
  }
  if (root.gsap) registerGsap(root.gsap);

  // ---- THE MOTION RULES (2026-11-06, research/motion-rules-2026-11-06.md). the owner: "rn our motion still look like vibe coded,
  // study from mino lee and engine on how they make rules." Every number here has a source in that doc (Mino Lee's
  // storytelling-reel-editor + his 18-rule check, the Clyp engine pack + its HyperFrames motion principles).
  // ONE source: the Templates previews (scripts/motion_rules_lint.cjs), the edit brief (jobs.ts rulesBrief) and the
  // render gate (scripts/motion_lint.py) all read THIS object, so a number changed here changes all three.
  const RULES = {
    fps: 30,
    entranceMax: 0.6,        // a text / graphic entrance lands in ≤ 0.6 s (the engine: nothing over 0.8 s but counts; HF "medium" 0.3–0.5)
    heroMax: 0.8,            // the one hero object may take up to 0.8 s
    staggerTotal: 0.6,       // a quick group's whole stagger ≤ 0.6 s (HF motion-principles "under 500ms"; the engine's notifications 4 × 0.18 s)
    wordTimedGap: 0.35,      // items ≥ 0.35 s apart are a build on the voice (one item per spoken item), not a stagger
    holdMin: 0.5,            // every landed state sits ≥ 0.5 s before its window ends (the engine cine.py WARN HOLD, monoline, word-swap)
    lead: 0.15,              // a graphic starts 0.15 s before its word so it has landed ON the word (the engine EARLY = 0.15)
    captionLead: 0.22,       // a word-by-word caption starts 0.22 s early (the engine effects.md); a cut caption: −0.04 s (Mino)
    focusScale: 0.1,         // blur is allowed on a FOCUS PULL: scale change ≤ 10 % (the engine blur_in(): blur 26 → 0, 1.06 → 1)
    blurTravelMax: 60,       // … and a rise / drift of ≤ 60 px at 1080 (the engine's Compresto graphic rose ~48 px while sharpening; 2026-11-08 port §1.5)
    sameEntranceShare: 0.65, // the most-used moving entrance ≤ 65 % of the video's entrance GROUPS (a staggered run = 1). HF: "don't
                             //   enter everything the same way"; the engine keeps ONE move per element kind (focus pull for diagram parts,
                             //   write-on for headings, draw for lines, tick for numbers), so the tell is one move across kinds
    sameEntranceMin: 5,      //   … judged once there are 5+ groups
    concurrent: 2,           // ≤ 2 separate groups entering at the same moment (Joseph / Mino: one thing at a time)
    overshootMax: 2,         // ≤ 2 overshoots (back / spring / pop past size) a video, never on a caption chunk
    blurTravel: false,       // a card or graphic that TRAVELS (x / y / rotate / >10 % scale) never carries CSS blur: blur is for focus pulls
    exitRatio: 0.7,          // an animated exit is ≤ 0.7 × its entrance and eases IN (HF asymmetry: 0.4 in, 0.25 out)
    captionsCut: true,       // caption chunks cut on / off on their word; only the stressed word may move (Mino, the engine)
    captionWords: [2, 3],    // Mino SLC: 2–3 words a chunk
    punchPerMin: 4,          // the engine (2026-11-07 study): 1–2 punches + 2–3 word-steps a reel, ~1.5 a minute long form (was Mino's 8: too busy for the owner)
    punchScale: [1.04, 1.09],// the engine's sample camera: only 1.00 and 1.08, alternating on sentence cuts, never stacking (2026-11-08 port §1.11; was Mino's 1.05–1.3)
    ambientPerHold: 1,       // a held graphic gets ONE slow ambient move (≤ 3 % push or ≤ 6 px drift) or none; never a loop
    ambientMaxScale: 1.06,
    glowMax: 1,              // ≤ 1 glow (text-shadow / box-shadow halo) on screen at once, behind the hero only …
    glowGroup: true,         // … where ONE build-in-turn group counts as one glow: the engine's 2×2 tiles stay lit and add up (study §6)
    appearFrames: 2,         // a pop-up over the TAKE appears on its frame: settled in ≤ 2 frames (Mino 09: 3+ WARN, 5+ FAIL)
    firstGraphicGap: 0.6,    // a graphic lands ≤ 0.6 s from the word that names it (agent-video-editor; the engine: on the word)
    beat: [3, 5],            // the engine business reels: blocks of 3–5 s, "no 1–2 s blocks just to follow every cut" (was 1.5–3.5; the owner: "so fast… messy")
    /** the older moves that break a rule, and what to play instead (templates.json still names them): an edit plays the twin */
    twin: { "card-in": "focus-in", "drop-in": "focus-in", "ghost-in": "focus-in", "img-drop": "settle-in", "panel-in": "settle-in",
      "stack-push": "settle-in from above ({ from: { y: -14 } })", "list-in": "row-in", "blur-rise": "mask-up", "blur-pop": "cut (a pop-up over the take) or chip-pop (a chip)",
      "accent-pop": "cut + the accent colour on the stressed word (a caption), chip-pop (a chip)", "word-in": "cut (a caption chunk)", "pop-up": "cut", "pop-smooth": "cut", "pop-down": "cut" },
  };
  /** what a preset does, read from its data: how long, whether it travels, blurs, overshoots, and which way it eases */
  function traits(name, o) {
    const p = P[name]; if (!p) return null;
    const ks = p.keys ? keysOf(p, o).map((q) => ({ ...q.s, ease: q.ease })) : [{ ...p.from, ...(o && o.from) }, { ...p.to, ...(o && o.to), ease: (o && o.ease) || p.ease }];
    const first = ks[0], last = ks[ks.length - 1], dur0 = o && o.dur != null ? o.dur : p.dur;
    // a spring "lands" when it is 95 % of the way (the rest is an invisible settle), so judge its length there
    const sp = SPRINGS[last.ease], dur = sp ? (() => { const T = springDur(last.ease); for (let x = 0; x <= T; x += 1 / 240) if (springAt(sp, x) >= 0.95) return +(dur0 * x / T).toFixed(3); return dur0; })() : dur0;
    const moved = (a, d) => ks.some((q) => Math.abs((q[a] ?? d) - (first[a] ?? d)) > 0.001);
    const travel = moved("x", 0) || moved("y", 0) || moved("scale", 1) || moved("rotate", 0) || moved("sx", 1) || moved("sy", 1) || moved("rx", 0) || moved("ry", 0);
    const span = (a, d) => Math.max(...ks.map((q) => q[a] ?? d)) - Math.min(...ks.map((q) => q[a] ?? d));
    // a focus pull may rise / drift a little while it sharpens (≤ RULES.blurTravelMax px at 1080 = ÷3 design px); more is travel
    const far = Math.max(span("x", 0), span("y", 0)) * 3 > (RULES.blurTravelMax || 0) + 1e-6;
    const shifts = far || moved("rotate", 0) || moved("rx", 0) || moved("ry", 0) || span("scale", 1) > RULES.focusScale + 1e-6;
    const blur = ks.some((q) => (q.blur || 0) > 0.05);
    const fin = last.scale ?? 1, eases = ks.map((q) => String(q.ease || ""));
    const overshoot = ks.slice(1, -1).some((q) => q.scale != null && Math.abs(q.scale - 1) > 0.02 && (q.scale - fin) * ((first.scale ?? fin) - fin) < 0)
      || eases.some((e) => /^back|^elastic|^bounce|^s\.(snap|pop|land|check)/.test(e)) || /^(pop-up|pop-smooth|pop-down|land)$/.test(name);   // accent-pop lost its bounce on 2026-11-06
    return { name, kind: p.kind, dur, travel, shifts, blur, overshoot, cut: dur === 0, eases, focusOnly: blur && !shifts };
  }
  /** audit one video's moves against RULES. moves: [{ at, name, o?, role? }], role: "cap" (a caption chunk), "acc" (the
   *  stressed word), "hero", "pop" (a pop-up over the take), "cam", "bg". Returns [{ rule, at, msg, level: "fail"|"warn" }]. */
  function audit(moves, opt) {
    const R = { ...RULES, ...(opt || {}) }, out = [], hit = (rule, at, msg, level) => out.push({ rule, at, msg, level: level || "fail" });
    const ms = moves.map((m) => ({ ...m, t: traits(m.name, m.o) })).filter((m) => m.t);
    const ent = ms.filter((m) => (m.t.kind === "text" || m.t.kind === "graphic") && !/^(counter|draw|bar-fill|sheen|scroll|slide-x|slide-down|accent-flip|tint-in|dim-down|type-on|cell-fill)$/.test(m.name));
    for (const m of ent) {
      const max = m.role === "hero" ? R.heroMax : R.entranceMax;
      if (m.t.dur > max + 1e-6 && !/^(char-pop|move-from|slide-drift|turn-settle|swing-3d|type-calm|cine-word)/.test(m.name)) hit("T1 entrance length", m.at, `${m.name} takes ${m.t.dur.toFixed(2)} s (≤ ${max} s)`);
      if (m.t.shifts && m.t.blur && !R.blurTravel && m.role !== "cap" && m.role !== "acc") hit("C1 blur on a mover", m.at, `${m.name} travels AND blurs: CSS blur is not motion blur. Use a focus pull in place (focus-in) or a clean move (settle-in, scale-in, row-in) and let proDriver add real blur`);
      if (m.role !== "cap" && m.role !== "acc" && m.to != null && m.to - (m.at + m.t.dur) < R.holdMin - 1e-6 && m.to - m.at > 0.05) hit("H1 hold", m.at, `${m.name} lands at ${(m.at + m.t.dur).toFixed(2)} s and its window ends at ${m.to.toFixed(2)} s: a landed state sits ≥ ${R.holdMin} s (bring it in earlier or cut it)`, "warn");
      if (R.captionsCut && m.role === "cap" && !m.t.cut) hit("D1 captions cut", m.at, `caption chunk enters with ${m.name}: chunks cut on their word, only the stressed word may move`);
      if (m.role === "pop" && m.t.dur > R.appearFrames / R.fps + 1e-6) hit("M9 just appear", m.at, `pop-up over the take ${m.name} takes ${Math.round(m.t.dur * R.fps)} frames (≤ ${R.appearFrames})`, m.t.dur * R.fps >= 5 ? "fail" : "warn");
    }
    const over = ent.filter((m) => m.t.overshoot);
    over.filter((m) => m.role === "cap").forEach((m) => hit("E2 overshoot on a caption", m.at, `${m.name} overshoots a caption chunk`));
    if (over.length > R.overshootMax) hit("E2 overshoot count", over[R.overshootMax].at, `${over.length} overshooting entrances (${[...new Set(over.map((m) => m.name))].join(", ")}): at most ${R.overshootMax} a video, on a true landing`);
    const moving = ent.filter((m) => !m.t.cut && m.role !== "cap");
    // groups: the same move started in a run (each next one < wordTimedGap later) is ONE choice of entrance
    // … and one BUILD (moves sharing o.group: the icons of one fan, the tiles of one grid, each on its own word) is one choice too
    // (2026-11-08 the engine port: "one graphic made of 4–8 items of one kind", one move per element kind)
    const groups = [], built = new Set(); [...moving].sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : a.at - b.at)).forEach((m) => { const g = groups[groups.length - 1];
      const bg = m.o && m.o.group != null ? m.name + "|" + m.o.group : null; if (bg) { if (built.has(bg)) return; built.add(bg); groups.push({ name: m.name, last: m.at }); return; }
      if (g && g.name === m.name && m.at - g.last < R.wordTimedGap) g.last = m.at; else groups.push({ name: m.name, last: m.at }); });
    if (groups.length >= R.sameEntranceMin) { const c = {}; groups.forEach((g) => { c[g.name] = (c[g.name] || 0) + 1; }); const [top, n] = Object.entries(c).sort((a, b) => b[1] - a[1])[0];
      if (n / groups.length > R.sameEntranceShare) hit("C2 one entrance on everything", null, `${n} of ${groups.length} entrance groups are "${top}": give each kind of thing its own move (hero scale-in / mask-up, headings write-on, rows row-in, cards settle-in / focus-in, pop-ups cut)`); }
    // groups: the same preset started in a run with an even gap
    const byName = {}; moving.forEach((m) => (byName[m.name] = byName[m.name] || []).push(m.at));
    for (const n in byName) { const ts = byName[n].sort((a, b) => a - b); let run = [ts[0]];
      const close = () => { if (run.length >= 3) { const gap = (run[run.length - 1] - run[0]) / (run.length - 1);
        if (gap < R.wordTimedGap && run[run.length - 1] - run[0] > R.staggerTotal + 1e-6) hit("T3 stagger", run[0], `${run.length} × ${n} staggered ${gap.toFixed(2)} s apart over ${(run[run.length - 1] - run[0]).toFixed(2)} s: a quick group ends within ${R.staggerTotal} s, or time each item to its word (≥ ${R.wordTimedGap} s apart)`); } };
      for (let i = 1; i < ts.length; i++) { if (ts[i] - ts[i - 1] < R.wordTimedGap) run.push(ts[i]); else { close(); run = [ts[i]]; } } close(); }
    // separate groups entering at once
    const starts = moving.map((m) => ({ at: m.at, end: m.at + m.t.dur, n: m.name })).sort((a, b) => a.at - b.at);
    for (const s of starts) { const live = new Set(starts.filter((q) => q.at <= s.at + 1e-6 && q.end > s.at + 1e-6).map((q) => q.n)); if (live.size > R.concurrent) { hit("C3 too much at once", s.at, `${live.size} different moves running at ${s.at.toFixed(2)} s (${[...live].join(", ")}): one thing at a time, ≤ ${R.concurrent}`); break; } }
    // exits
    for (const m of ms.filter((q) => q.t.kind === "exit")) { if (m.t.eases.some((e) => /\.out$|^e\.out/.test(e))) hit("C6 exit ease", m.at, `${m.name} exits on an out-ease: exits accelerate away (.in / e.exit)`, "warn"); }
    // camera
    const punches = ms.filter((m) => m.t.kind === "camera" && (m.name === "punch" || m.name === "zoom-snap"));
    if (opt && opt.length && punches.length / (opt.length / 60) > R.punchPerMin && opt.length >= 20) hit("P1 punch-ins", null, `${punches.length} punch-ins in ${opt.length} s (≤ ${R.punchPerMin} a minute)`, "warn");
    return out;
  }

  /** is a colour a LIGHT ground (paper, cream, white)? a glow only reads on #0A0A0A–#1A1A1A; on a light ground it is a smear */
  function isLight(c) {
    const s = String(c || "").trim(); let r, g, b;
    let m = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(s);
    if (m) { let x = m[1]; if (x.length === 3) x = x.split("").map((q) => q + q).join(""); [r, g, b] = [0, 2, 4].map((i) => parseInt(x.slice(i, i + 2), 16)); }
    else if ((m = /rgba?\(\s*(\d+)[ ,]+(\d+)[ ,]+(\d+)/i.exec(s))) [r, g, b] = [m[1], m[2], m[3]].map(Number);
    else return false;
    return 0.2126 * r + 0.7152 * g + 0.0722 * b > 150;
  }
  /** THE GLOW RULES (2026-11-08 port §6). glows: [{ at, to, group?, role?, repeat?, ground? }]
   *   G1 ≤ RULES.glowMax halos at once, one build group (same `group`) counting as one when RULES.glowGroup
   *   G2 never on a caption chunk (role "cap"); the serif emphasis word's faint halo is role "acc" and allowed
   *   G3 never repeats / yoyos / pulses (the glow is the state: on with the word, held, gone with the graphic)
   *   G4 never on a light ground (ground = the colour the glowing thing sits on) */
  function auditGlow(glows, opt) {
    const R = { ...RULES, ...(opt || {}) }, out = [], hit = (rule, at, msg) => out.push({ rule, at, msg, level: "fail" });
    const gs = (glows || []).filter(Boolean);
    const key = (g, i) => (R.glowGroup && g.group != null ? "g:" + g.group : "i:" + i);
    const edges = gs.flatMap((g, i) => [[g.at ?? 0, 1, key(g, i)], [g.to ?? Infinity, -1, key(g, i)]]).sort((a, b) => a[0] - b[0] || a[1] - b[1]);
    const live = new Map(); let peak = 0, at = null;
    for (const [t, d, kk] of edges) { live.set(kk, (live.get(kk) || 0) + d); if (live.get(kk) <= 0) live.delete(kk); if (live.size > peak) { peak = live.size; at = t; } }
    if (peak > R.glowMax) hit("G1 glow", at, `${peak} separate glows on screen at once (≤ ${R.glowMax}; one build-in-turn group counts as one)`);
    gs.forEach((g) => {
      if (g.role === "cap") hit("G2 glow on a caption", g.at, "a caption chunk carries a glow: captions get a dark shadow only (the serif emphasis word may take GLOW.word)");
      if (g.repeat) hit("G3 looping glow", g.at, "a glow that repeats / yoyos / pulses: the glow is the state, on with its word and held, never breathing");
      if (g.ground && isLight(g.ground)) hit("G4 glow on a light ground", g.at, `a glow on a light ground (${g.ground}) reads as a dirty smear: glows only on the dark world`);
    });
    return out;
  }

  root.AuraMotion = { PRESETS: P, LOOKS, SEAMS, FLOW, TOKENS, SPRINGS, MB, RULES, traits, audit, auditGlow, isLight, ease, bezier, springAt, springDur, hitPulse, lmix, motionBlur, smear, registerGsap,
    progress, values, css, stack, gsap: gsapAdd, counter: gsapCounter, draw: gsapDraw, fromState, ACCENT: "#ff3b24" };
})(typeof globalThis !== "undefined" ? globalThis : window);
