/**
 * aura-kit.js — Clyp's piece library: named LAYOUTS (how the screen is split, with when / why rules) and
 * parameterised PIECES (titles, lists, counters, notifications, terminals, cards…), built once in code and reused.
 * research/cc360-reelskit-study.md: "the AI never invents the look. It picks from things a human editor built and
 * tested, then fills them in." The Templates tab (web/src/KitPiece.tsx) and the edit jobs (a HyperFrames composition)
 * run THIS file, so a piece in an edit looks and moves exactly like its preview.
 *
 * Needs aura-motion.js loaded first (the motion numbers). Everything is drawn on a 1080×1920 stage (1920×1080 for
 * 16:9 layouts); the presets' x / y are design px on a 360-wide stage, so the kit scales them by stage width / 360.
 *
 *   In an edit:   <script src="aura-motion.js"></script><script src="aura-kit.js"></script>   (copy both next to index.html)
 *                 const d = AuraKit.proDriver(gsap, tl), world = AuraKit.world(BRAND);       // BRAND = work/brand.json
 *                 AuraKit.sequence(document.querySelector("#stage"), PLAN_BEATS, d, { world, footage: "#take", dur: REEL_SECONDS });
 *                 // proDriver = the preview's own clock on one proxy tween + real motion blur (2026-10-31); the older
 *                 // gsapDriver(gsap, tl) still works (one GSAP tween per preset, no motion blur)
 *                 // or one piece:  AuraKit.mount(stage, { layout: "split-top", piece: "counter", fill: {...}, at: 2.4, to: 4.6 }, d, world)
 *   In the app:   AuraKit.preview(div, { layout, piece, fill, L })  → { seek(t) }   (a clock driver, no GSAP)
 */
(function (root) {
  const M = root.AuraMotion;
  if (!M) throw new Error("aura-kit.js needs aura-motion.js loaded first");

  // ---- one design world per client (work/brand.json → tokens every piece reads) ------------------------------
  const hex = (h) => { const m = /^#?([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(String(h || "").trim()); if (!m) return null; let x = m[1]; if (x.length === 3) x = x.split("").map((c) => c + c).join(""); return [0, 2, 4].map((i) => parseInt(x.slice(i, i + 2), 16)); };
  const rgba = (h, a) => { const c = hex(h) || [255, 59, 36]; return `rgba(${c[0]},${c[1]},${c[2]},${a})`; };
  // tier boards always use the standard tier colours every viewer knows, dark letters (the owner 2026-10-31), never the brand accent
  const TIER = { S: "#ff7f7f", A: "#ffbf7f", B: "#ffdf7f", C: "#ffff7f", D: "#bfff7f", E: "#7fff7f", F: "#7fffff" };
  const lum = (h) => { const c = hex(h); if (!c) return 0; const f = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); }; return 0.2126 * f(c[0]) + 0.7152 * f(c[1]) + 0.0722 * f(c[2]); };
  /** a light tint of the accent (the serif emphasis word: the engine's measured #F4A27A over his #FE9A42) */
  const tint = (h0, k) => { const c = hex(h0) || [255, 59, 36]; return "#" + c.map((v) => Math.round(v + (255 - v) * k).toString(16).padStart(2, "0")).join(""); };
  /** THE GLOW (2026-11-08 the engine port, research/engine-motion-port-2026-11-07.md §6; the owner: "we can use the glow effect on motion as well.
   *  engine ones are so clean"). ONE place: every piece's halo comes from here. Behind or around the ONE active thing, switched on with
   *  its word (light-up, 0.25 s) and held; never on captions, labels or a whole panel, never pulsing, never on a light ground. */
  const GLOW = {
    card:  (w) => ({ border: `3px solid ${w.accent}`, boxShadow: `${GLOW.halo(w, 46, 0.5)}, inset ${GLOW.halo(w, 22, 0.16)}, 0 18px 50px rgba(0,0,0,.55)` }),
    icon:  (w) => ({ filter: `drop-shadow(${GLOW.halo(w, 34, 0.75)})` }),          // hero icon, ring, gem
    chip:  (w) => ({ background: w.accent, color: onAccent(w), boxShadow: `${GLOW.halo(w, 60, 0.9)}` }),  // a SMALL lit item only
    bad:   ()  => ({ background: "#E5372B", boxShadow: "0 0 50px rgba(229,55,43,.8)" }),
    line:  (w) => ({ stroke: rgba(w.accent, 0.7), strokeWidth: 3.5, strokeDasharray: "10 16", strokeLinecap: "round" }), // connectors, no glow
    word:  (w) => ({ textShadow: `0 6px 30px rgba(0,0,0,.8), ${GLOW.halo(w, 40, 0.35)}` }),  // serif emphasis word ONLY
    ground: (w, at = "50% 112%") => `radial-gradient(110% 62% at ${at}, ${rgba(w.accent, 0.62)} 0%, ${rgba(w.accent, 0.30)} 30%, ${rgba(w.accent, 0.09)} 58%, rgba(0,0,0,0) 80%), radial-gradient(70% 34% at 6% 0%, ${rgba(w.accent, 0.14)}, rgba(0,0,0,0) 70%), #0A0A0A`,
    /** the same halos as plain shadow strings, for the pieces that only set a boxShadow / textShadow */
    halo:  (w, px, a) => (lightWorld(w) ? "0 0 0 transparent" : `0 0 ${px || 46}px ${rgba(w.accent, a == null ? 0.5 : a)}`),
  };
  // G4 (no glow on a light ground) is enforced HERE: on a light world every halo above drops to nothing, the border / fill stays
  for (const kk of ["card", "icon", "chip", "bad", "word"]) { const f0 = GLOW[kk]; GLOW[kk] = (w) => { const r = f0(w || {}); if (w && lightWorld(w)) { delete r.boxShadow; delete r.filter; if (r.textShadow) r.textShadow = "0 6px 30px rgba(0,0,0,.25)"; } return r; }; }
  /** text on an accent fill: dark on a light accent (a yellow, a lime), white otherwise */
  const onAccent = (w) => (lum(w.accent) > 0.45 ? "#111111" : "#ffffff");
  /** the tokens: one card, one radius, one type pair, one accent. Pass the client's brand.json; defaults = Your Brand.
   *  o.look (or brand.look): "depth-dark" (DEFAULT since 2026-11-08: the engine's one dark world, study §2), "classic" (the tokens before the
   *  port, exactly) or "paper" (a light paper world, for a style whose original is light). An explicit look always wins; a vibe's own
   *  world keys (AuraVibe.world) are applied on top of these, so a vibe that sets its ground and cards keeps them. */
  function world(b, o) {
    b = b || {}; o = o || {};
    const look = o.look || b.look || "depth-dark";
    const accent = b.accent || "#ff3b24", own2 = hex(b.second) && lum(b.second) < 0.2 ? b.second : null, second = own2 || "#161616";
    const fontC = `${b.font ? `"${b.font}", ` : ""}Geist, "Helvetica Neue", Arial, sans-serif`, serif = b.serif ? `"${b.serif}", "Instrument Serif", Georgia, serif` : '"Instrument Serif", Georgia, serif';
    const classic = {
      accent, second, ink: b.ink || "#0a0a0a", bg: "#000000", text: "#ffffff", muted: "rgba(255,255,255,.62)", faint: "rgba(255,255,255,.14)",
      card: second, chip: b.chip || "#2a2a2a", chipText: b.chipText || "#ffffff", glass: "rgba(255,255,255,.07)", line: "rgba(255,255,255,.14)", glow: rgba(accent, 0.45), soft: rgba(accent, 0.16),
      radius: 36, font: fontC, display: '"Bricolage Grotesque", Geist, sans-serif', serif,
      shadow: "0 24px 60px rgba(0,0,0,.5)", look,
    };
    if (look === "classic") return classic;
    // the depth-dark tokens (his numbers at 1080×1920: BC:14-17, BC:32-33, DE:136-149, measured frames), the client's accent kept
    const depth = {
      ...classic, look: "depth-dark",
      bg: "#0A0A0A", ground: "#0A0A0A", groundGlow: GLOW.ground({ accent }), groundTop: GLOW.ground({ accent }, "50% -14%"),
      grain: { opacity: 0.07, blend: "overlay", baseFrequency: 1.7 },
      panel: "#0F0F0F", cardFill: own2 || "#1A1A1A", card: own2 || "#1A1A1A", cardDim: "rgba(26,26,26,.55)",
      hair: "rgba(255,255,255,.10)", line: "rgba(255,255,255,.10)", hairBar: "#262626", faint: "rgba(255,255,255,.12)",
      chip: b.chip || "#2A2A2A", shadow: "0 30px 80px rgba(0,0,0,.6)", shadowSm: "0 18px 50px rgba(0,0,0,.55)",
      glass: "rgba(255,255,255,.10)", glassBlur: 32, glassBorder: "2px solid rgba(255,255,255,.14)", glassRim: "inset 0 1px 0 rgba(255,255,255,.16)",
      good: "#2FA65A", bad: "#E5372B", text: "#FFFFFF", textSoft: "#D8D2CB", label: "#9A9A9A", muted: "#9A9A9A", dimText: "rgba(255,255,255,.35)",
      barTrack: "#2A2522", barBefore: "#807A76", accentTint: tint(accent, 0.45),
      radius: 30, r: { panel: 30, tile: 22, thumb: 12, input: 14, chip: 999, chest: 34 },
      space: { edge: 80, gap: 20, pad: 30, rowGap: 12 },
      // the type scale (study §1.8): five sizes + the caption, weights 500 / 600, 700 only on numbers; no display 800 in this world
      type: { label: 28, item: 36, title: 48, caption: 46, hero: 96, serif: 170, wLabel: 500, wTitle: 600, wNum: 700, track: "-0.035em", trackCap: "-0.055em" },
      display: fontC, icon: 92,
      accentOn: { border: `3px solid ${accent}`, glow: `0 0 46px ${rgba(accent, 0.5)}, inset 0 0 22px ${rgba(accent, 0.16)}` },
    };
    if (look !== "paper") return depth;
    // a light paper world (keynote / paper-cut originals): ink type on warm paper, the accent only on the one thing
    return { ...depth, look: "paper", bg: "#f3f1ec", ground: "#f3f1ec", groundGlow: "#f3f1ec", groundTop: "#f3f1ec", panel: "#ffffff", cardFill: "#ffffff", card: "#ffffff",
      cardDim: "rgba(255,255,255,.55)", hair: "rgba(20,20,20,.10)", line: "rgba(20,20,20,.10)", hairBar: "#e4e0d8", faint: "rgba(20,20,20,.10)", chip: "#ebe6df", chipText: "#141414",
      text: "#141414", textSoft: "#3a3632", label: "rgba(20,20,20,.58)", muted: "rgba(20,20,20,.58)", dimText: "rgba(20,20,20,.35)", barTrack: "#e4e0d8", barBefore: "#a59d95",
      glass: "rgba(255,255,255,.7)", glassBorder: "2px solid rgba(20,20,20,.08)", glassRim: "inset 0 1px 0 rgba(255,255,255,.6)", shadow: "0 24px 60px rgba(60,40,20,.14)", shadowSm: "0 12px 30px rgba(60,40,20,.12)" };
  }
  /** a world whose cards are light (a paper vibe, look "paper"): no glows there (GLOW rule G4), light placeholders */
  const lightWorld = (w) => (root.AuraMotion && root.AuraMotion.isLight ? root.AuraMotion.isLight(w.card) || root.AuraMotion.isLight(w.bg) : false);
  /** the big behind-head / split panel colour: the world's panel, unless a vibe re-coloured the cards (then follow the cards) */
  const PNL = (w) => (w.cardFill && w.card !== w.cardFill ? w.card : w.panel || w.card);

  // ---- named layouts (zones in stage px: [x, y, w, h]) --------------------------------------------------------
  // face: where the footage sits ("full" = the whole frame). graphic: the piece's box. caption: the caption line's y.
  // layer: "over" = graphic on top of the footage, "behind" = the speaker is cut out in front of it (roto), "stage" =
  // camera off, the graphic is the screen. Safe area on 9:16: x 60–940 for text near the right-side buttons, y 290–1480.
  const L = {
    "full-face":   { name: "Full face", aspect: "9:16", face: "full", graphic: null, caption: 1250, layer: "over",
      when: "The hook's first second, a feeling, a promise, a story beat: any line that lands on the person.", why: "The face is the trust. Nothing should compete with it; the punch-ins carry the energy.", pieces: [] },
    "hook-top":    { name: "Hook on top", aspect: "9:16", face: "full", graphic: [90, 290, 900, 360], caption: 1250, layer: "over",
      when: "The first 0–2.5 s, while the hook is said.", why: "The viewer reads the promise before the sound is on; the box sits above the head, never on the face.", pieces: ["hook-box", "title"] },
    "split-top":   { name: "Split: graphic on top", aspect: "9:16", face: [60, 1000, 960, 860], faceRadius: 36, graphic: [60, 150, 960, 790], caption: 970, layer: "stage",
      when: "A line that names a thing you can show: a post, a tool, a number, a result.", why: "The thing gets the big half; the speaker stays in a card underneath, captions sit on the seam.", pieces: ["counter", "reel-cards", "notifications", "comments", "growth", "terminal", "chat", "progress", "pictures", "checklist", "node-tree", "flow", "stat-pair", "card-row", "before-after", "stack-line", "clip-crop", "top-list", "column-grid", "t-chart", "profile-grid", "calendar"] },
    "panel-bottom": { name: "Canvas + face panel", aspect: "9:16", face: [60, 1360, 960, 500], faceRadius: 36, graphic: [60, 290, 960, 1000], caption: 1300, layer: "stage",
      when: "Explaining a process, a list or a framework over several lines.", why: "The canvas carries the idea across lines; the small face keeps the person in it.", pieces: ["steps", "pills", "document", "versus", "calendar", "ranking", "offer", "node-tree", "flow", "stat-pair", "card-row", "tier-drop", "checklist", "cycle", "before-after", "top-list", "column-grid", "t-chart", "title", "growth"] },
    // three-above / thing-above: the take fills the whole frame and the graphic sits above the brow (the owner 2026-11-07: "fix those
    // error, the black border on top": they used to shrink the take into a lower box with a black band and blurred sides)
    "three-above": { name: "Three above the head", aspect: "9:16", face: "full", graphic: [60, 270, 960, 230], caption: 1420, layer: "over",
      when: "The line lists two or three things.", why: "One item per spoken item, side by side above the head: the eye counts along with the voice.", pieces: ["pictures", "reel-cards", "pills", "card-row"] },
    // behind-head: the engine's depth layer (2026-11-08 port §1.2-1.3, DS:103, DE:136): one BIG graphic, 920 × 800 at x 80, y 150 (85 % of the
    // width), behind the cut-out for the whole 3–7 s block; footage → behind → cut-out → front → captions. Every full-face block carries one.
    "behind-head": { name: "Behind the head", aspect: "9:16", face: "full", cutout: true, graphic: [80, 150, 920, 800], caption: 1120, layer: "behind",
      when: "Any full-face block over 2 s: the thing the line is about, big, behind the speaker (an app window, tiles, a ring, a big number).", why: "The speaker in front of the idea reads as designed depth, not a sticker on top; a full-face block is never bare (the engine DS:66-69).", pieces: ["big-word", "counter", "title", "profile-grid", "stack-line", "stat-pair", "pictures"] },   // growth, checklist: off 2026-11-07 (face_lint: they cover his face here)
    // half-split: his split (BS:3.4, 7.1): the graphic owns the TOP HALF edge to edge on the glow ground, the face fills the bottom half
    // edge to edge (no inset card, no radius, no black margins), the caption sits on the seam. The default split since 2026-11-08.
    "half-split":  { name: "Half split (graphic over face)", aspect: "9:16", face: [0, 960, 1080, 960], faceRadius: 0, facePos: "50% 52%", ground: "top", graphic: [80, 150, 920, 760], caption: 960, layer: "stage",
      when: "A line that names a thing you can show while the speaker keeps talking: a post, a tool, a number, a result.", why: "The thing gets the whole top half on the dark glow ground; the face fills the bottom half edge to edge, so it never reads as a screen inside a screen.", pieces: [] },
    // chest: the end-card / CTA zone (DS:106): 780 wide at y 1270–1500, in front of the take, under the caption
    "chest":       { name: "Chest card", aspect: "9:16", face: "full", graphic: [150, 1270, 780, 230], caption: 1120, layer: "over",
      when: "The verdict or the call to action at the end: the app card on the chest with a button that presses itself.", why: "The ask sits where the eye already is (under the chin), small and clean, never over the face.", pieces: [] },
    "stage":       { name: "Full-screen graphic", aspect: "9:16", face: null, graphic: [60, 200, 960, 1300], caption: 1580, layer: "stage",
      when: "The thing IS the point and the face adds nothing: a demo, a result, a fast list. Keep it under 3 s.", why: "Camera off resets attention; coming back to the face lands harder.", pieces: ["terminal", "rapid-list", "document", "growth", "calendar", "versus", "strike", "chat", "flow", "card-row", "spotlight", "card-rail", "node-tree", "cycle", "top-list", "tier-drop", "stack-line", "before-after", "pills", "big-word", "pictures"] },
    "keyword":     { name: "Keyword box", aspect: "9:16", face: "full", graphic: [140, 1300, 800, 220], caption: null, layer: "over",
      when: "The one word the line hangs on (a number, a name, the turn).", why: "One boxed word on the chest is louder than a full caption line.", pieces: ["keyword-box", "strike", "toast", "stack-line", "card-cycle"] },
    "player":      { name: "Inside a player", aspect: "9:16", face: [0, 900, 1080, 1020], graphic: [60, 250, 960, 600], caption: 1420, layer: "over",
      when: "Showing a video, a reel or a clip the line talks about.", why: "A player frame tells the viewer 'this is the real thing' without a word.", pieces: ["pictures", "reel-cards", "progress", "clip-crop", "video-card"] },
    "thing-above": { name: "The thing above the head", aspect: "9:16", face: "full", graphic: [60, 200, 960, 300], caption: 1500, layer: "over",
      when: "Talking about something on a screen: a page, a post, a dashboard.", why: "The speaker points up at the thing like a presenter at a screen.", pieces: ["document", "comments", "growth", "card-row", "profile-grid", "checklist", "stat-pair", "reel-cards", "pictures"] },   // notifications, offer, video-card: off 2026-11-07 (face_lint / overlap_lint in the band above the brow)
    "grid-four":   { name: "Four-picture grid", aspect: "9:16", face: [190, 560, 700, 900], cutout: true, graphic: [60, 200, 960, 1280], caption: 1560, layer: "behind",
      when: "Four examples, four people, four results said in one breath.", why: "A wall of proof behind the speaker reads as 'a lot' in one glance.", pieces: ["pictures"] },
    "two-up":      { name: "Two takes side by side", aspect: "9:16", face: "full", two: true, graphic: [0, 0, 1080, 1920], caption: 1300, layer: "over",
      when: "A dialogue or a versus played by two people, or by the same person twice (left and right).", why: "Two takes side by side read as a conversation; lighting the speaker tells the eye who is talking.", pieces: ["role-labels"] },
    "stamp":       { name: "Corner stamp", aspect: "9:16", face: "full", graphic: [60, 170, 900, 110], caption: 1250, layer: "over",
      when: "Vlog moments: the day and the time of each scene.", why: "A small stamp in the corner keeps the story's clock without covering the scene.", pieces: ["timestamp"] },
    // long-form 16:9
    "lf-card":     { name: "Take in a card", aspect: "16:9", face: [1100, 150, 740, 780], faceRadius: 32, graphic: [80, 150, 960, 780], caption: 990, layer: "stage",
      when: "Long-form workhorse: any line with a thing to show next to the face.", why: "The take shrinks into a card so the thing and the person share the frame.", pieces: ["steps", "growth", "terminal", "reel-cards", "document", "counter", "comments", "chat", "stat-pair", "video-card", "checklist", "before-after", "flow", "profile-grid", "clip-crop"] },
    "lf-stage":    { name: "Full-screen graphic (16:9)", aspect: "16:9", face: null, graphic: [160, 110, 1600, 860], caption: 1000, layer: "stage",
      when: "A demo, a chart or a list that needs the whole screen.", why: "Long-form gives the graphic time; the face comes back on the next line.", pieces: ["versus", "steps", "growth", "calendar", "ranking", "document", "flow", "card-row", "waveform", "cycle", "card-rail", "spotlight", "node-tree", "tier-drop", "top-list", "t-chart", "column-grid", "before-after", "stat-pair"] },
    "lf-big-type": { name: "Big type over the take", aspect: "16:9", face: "full", blur: 14, graphic: [160, 300, 1600, 480], caption: null, layer: "over",
      when: "A chapter title or the one sentence of the video.", why: "Blurring the take keeps the room while the words take over.", pieces: ["title", "big-word", "stack-line"] },
    "lf-ears":     { name: "Words beside the head", aspect: "16:9", face: "full", graphic: [80, 200, 1760, 170], caption: null, layer: "over",
      when: "Calm long-form talking: the sentence appears either side of the head.", why: "The words sit at eye height without covering the face; the viewer reads and watches at once.", pieces: ["ear-words"] },
    "lf-caption":  { name: "Captions low (16:9)", aspect: "16:9", face: "full", graphic: [260, 800, 1400, 220], caption: null, layer: "over",
      when: "Spoken-word captions on a long-form take.", why: "The words sit low and centred, under the chin line, so the face stays clear.", pieces: ["serif-caption"] },
    "lf-side":     { name: "Notes beside the head", aspect: "16:9", face: "full", graphic: [1180, 140, 660, 640], caption: 960, layer: "over",
      when: "A short list, an example or a checklist while the speaker keeps talking.", why: "The notes take the empty side of the frame; the face stays in the shot.", pieces: ["rapid-list", "steps", "stack-line", "document", "checklist"] },
    // AURAi 2026-11-09: lf-side mirrored. A face right of centre (most 16:9 takes) leaves the LEFT side empty, and lf-side
    // (right) then covers the face: proof pieces (real covers, pictures) had no overlay layout that passed the face check
    "lf-side-left": { name: "Notes beside the head (left)", aspect: "16:9", face: "full", graphic: [80, 140, 660, 640], caption: 960, layer: "over",
      when: "Real covers, pictures or a short list beside the head when the speaker sits right of centre.", why: "The empty side of the frame holds the proof; the face stays in the shot.", pieces: ["reel-cards", "pictures", "photo-stack", "polaroids", "rapid-list", "steps", "stack-line", "document", "checklist"] },
    "lf-behind":   { name: "Word behind the body", aspect: "16:9", face: "full", cutout: true, graphic: [100, 120, 1720, 640], caption: 960, layer: "behind",
      when: "One big word or number the whole chapter is about.", why: "The word sits in the room, behind the speaker: depth without leaving the shot.", pieces: ["big-word", "counter"] },
  };

  // ---- tiny DOM helpers --------------------------------------------------------------------------------------
  const doc = () => root.document;
  function h(tag, style, kids) {
    const el = doc().createElement(tag);
    if (style) Object.assign(el.style, style);
    for (const k of [].concat(kids == null ? [] : kids)) el.append(k && k.nodeType ? k : doc().createTextNode(String(k)));
    return el;
  }
  const abs = (x, y, w, hh, s) => ({ position: "absolute", left: x + "px", top: y + "px", width: w + "px", ...(hh != null ? { height: hh + "px" } : {}), boxSizing: "border-box", ...s });
  /** the neutral chip (a tag, an un-highlighted header, an item in a lane): a light world sets w.chip / w.chipText */
  const CH = (w) => w.chip || "#2a2a2a", CT = (w) => w.chipText || "#ffffff";
  // the size rule (guardrails.ts SIZE; the owner 2026-11-07: "those text are so big… dont make it too big"): one display word is
  // at most ~110 px on the 1080 frame (the engine's big caption = 1.9x the 52 px one), a Burmese one ~2/3 of that
  const capPx = (px, s) => Math.min(px, /[\u1000-\u109f]/.test(String(s == null ? "" : s)) ? 74 : 110);
  // card / glass read the world (2026-11-08 port §1.1): depth-dark = #1A1A1A, a 2 px hairline, r 30, the big soft shadow; classic keeps 3 px
  const card = (w, s) => ({ background: w.card, border: `${w.hair ? 2 : 3}px solid ${w.line}`, borderRadius: w.radius + "px", boxShadow: w.shadow, color: w.text, ...s });
  const glass = (w, s) => ({ background: w.glass, border: w.glassBorder || `3px solid ${w.line}`, borderRadius: w.radius + "px", boxShadow: w.glassRim ? `${w.shadowSm || w.shadow}, ${w.glassRim}` : w.shadow, backdropFilter: `blur(${w.glassBlur || 18}px)`, color: w.text, ...s });
  /** the accent word inside a line: "Run it for 21 days" + "21" → spans */
  function withAccent(text, acc, w, big) {
    const s = String(text || ""); if (!acc || s.indexOf(acc) < 0) return [s];
    const i = s.indexOf(acc);
    return [s.slice(0, i), h("span", { fontFamily: w.display, fontWeight: 800, color: w.accent, fontSize: big ? big + "px" : "1.15em" }, acc), s.slice(i + acc.length)];
  }
  /** "3.1M" → [3.1, "M", 1 decimal] so view counts count up for real */
  function num(v) { const m = /^([^\d-]*)(-?[\d.,]+)(.*)$/.exec(String(v)); if (!m) return { pre: "", n: 0, post: String(v), dp: 0 }; const n = Number(m[2].replace(/,/g, "")); return { pre: m[1], n, post: m[3], dp: (m[2].split(".")[1] || "").length, comma: m[2].includes(",") }; }
  const fmtNum = (o) => (v) => { let s = v.toFixed(o.dp); if (o.comma) s = Number(s).toLocaleString("en-US", { minimumFractionDigits: o.dp, maximumFractionDigits: o.dp }); return o.pre + s + o.post; };
  /** when item i lands: the spoken word's time if the plan gives it, else evenly after the piece arrives */
  // 2026-11-08 port §1.6 (DS:88 "something new lands every 1-2 s, just ahead of the word"): with no fill.times, each part snaps to the
  // NEXT spoken word start inside [at, to] (k.words = words.json [{ text, start, end }], passed by sequence() / mount()), a word no
  // earlier part took, instead of even spacing; with no words it falls back to the old even spacing
  const wordStart = (x) => (typeof x === "number" ? x : x && (x.start ?? x.t0 ?? x.s ?? x.t));
  const when = (k, f, i, gap, off) => {
    if (f.times && f.times[i] != null) return f.times[i];
    const even = k.at + (off ?? 0.25) + i * (f.gap || gap);
    if (!k.words || !k.words.length) return even;
    const memo = k._snap || (k._snap = {}); if (memo[i] != null) return memo[i];
    const prev = i > 0 ? when(k, f, i - 1, gap, off) : -Infinity, end = k.to != null ? k.to - 0.3 : Infinity;
    let hit = null; for (const x of k.words) { const st = wordStart(x); if (st == null || st < even - 0.05 || st <= prev + 0.05 || st < k.at + 0.1 || st > end) continue; hit = st; break; }
    return (memo[i] = hit != null ? hit : Math.max(even, prev + (f.gap || gap)));
  };

  // ---- the pieces ---------------------------------------------------------------------------------------------
  // build(box, fill, k): box = the piece's root (already sized to the layout's graphic zone, W × H), k = { at, to, W, H, w (world), d (driver) }
  const P = {
    "hook-box": { name: "Hook box", kind: "title", sfx: "pop",
      when: "The hook line, first 0–2.5 s. fill.style: \"glass\" (the depth-dark default since 2026-11-08: the engine's hook pill, 48 px / 500 on frosted glass, focus-pulled in place), \"white\" (the white box, kept for originals that show one), \"black\".", fill: { text: "You post every day and still no leads.", accent: "leads." },
      build(b, f, k) { const w = k.w, style = f.style || (oldLook(w) && w.look !== "paper" ? "white" : "glass");
        if (style !== "white") {   // the engine's hook (study §2 "Hook"): a glass pill ~0.6–0.7 W, centre y ≈ 330–400, text 48 / 500, no second line under it
          const glassy = style === "glass", s0 = String(f.text || ""), ai = f.accent ? s0.indexOf(f.accent) : -1, my = isMy(s0);
          const pill = h("div", { ...(glassy ? glass(w, { background: lightWorld(w) ? w.glass : "rgba(255,255,255,.10)" }) : card(w, { background: lightWorld(w) ? w.card : "rgba(12,12,12,.9)" })), borderRadius: "40px", padding: "26px 44px", maxWidth: Math.min(k.W, 780) + "px", textAlign: "center",
            fontFamily: w.font, fontWeight: 500, fontSize: tsz(s0, f.size || 48) + "px", lineHeight: tlh(s0, 1.18), letterSpacing: my ? "0" : "-0.02em", textShadow: lightWorld(w) ? "none" : "0 2px 12px rgba(0,0,0,.35)" },
            ai < 0 ? s0 : [s0.slice(0, ai), h("span", { color: w.accent }, f.accent), s0.slice(ai + f.accent.length)]);
          Object.assign(b.style, { display: "flex", alignItems: "flex-start", justifyContent: "center" }); b.append(pill); k.d.add(pill, "focus-in", k.at); return; }
        const box = h("div", { background: "#fff", color: "#000", borderRadius: "28px", padding: "34px 44px", textAlign: "center", fontFamily: w.font, fontWeight: 700, fontSize: (f.size || 60) + "px", lineHeight: 1.12, boxShadow: w.shadow }, f.accent ? withAccent(f.text, f.accent, { ...w, accent: w.accent }) : f.text);
        Object.assign(b.style, { display: "flex", alignItems: "flex-start", justifyContent: "center" }); b.append(box); k.d.add(box, "card-in", k.at); } },

    "title": { name: "Title", kind: "title", sfx: "pop",
      when: "A chapter, a promise, the name of the thing.", fill: { text: "Hook, proof, offer.", accent: "offer.", kicker: "THE ONLY 3 STEPS" },
      build(b, f, k) { const w = k.w; Object.assign(b.style, { display: "flex", flexDirection: "column", justifyContent: "center", alignItems: "center", textAlign: "center", gap: "26px" });
        if (f.kicker) { const kk = h("div", { fontFamily: w.font, fontWeight: 600, fontSize: "40px", letterSpacing: ".14em", color: w.muted }, f.kicker); b.append(kk); k.d.add(kk, "fade", k.at); }
        const line = h("div", { fontFamily: w.display, fontWeight: 800, fontSize: (f.size || 140) + "px", lineHeight: 0.98, letterSpacing: "-.03em", color: w.text, textShadow: "0 8px 30px rgba(0,0,0,.5)" });
        spaceUnits(f.text).forEach((word, i, all) => { const acc = f.accent && (word === f.accent || (isMy(word) && String(f.accent).includes(word))), sp = h("span", { display: "inline-block", marginRight: i < all.length - 1 ? ".22em" : 0, color: acc ? w.accent : w.text }, word); line.append(sp); k.d.add(sp, acc ? "accent-pop" : "word-in", when(k, f, i, 0.14) - 0.15); });
        b.append(line); } },

    "keyword-box": { name: "Keyword box", kind: "title", sfx: "pop",
      when: "The one word the line hangs on.", fill: { word: "21 DAYS" },
      build(b, f, k) { const w = k.w; Object.assign(b.style, { display: "flex", alignItems: "center", justifyContent: "center" });
        const box = h("div", { background: w.accent, color: "#fff", borderRadius: "24px", padding: "18px 46px", fontFamily: w.display, fontWeight: 800, fontSize: capPx(f.size || 110, f.word) + "px", letterSpacing: "-.02em", boxShadow: `${GLOW.halo(w, 60, 0.45)}` }, f.word);
        b.append(box); k.d.add(box, "accent-pop", k.at, { from: { rotate: -2 }, to: { rotate: -2 } }); } },

    "big-word": { name: "Big word", kind: "title", sfx: "hit",
      when: "One word at a time, cinematic (over B-roll or behind the head).", fill: { words: ["NOT", "THE", "CAMERA."], accent: "CAMERA." },
      build(b, f, k) { const w = k.w, n = f.words.length, span = (k.to - k.at) / n;
        f.words.forEach((word, i) => { const t = f.times ? f.times[i] : k.at + i * span, t2 = f.times ? (f.times[i + 1] ?? k.to) : t + span;
          const el = h("div", abs(0, 0, k.W, k.H, { display: "flex", alignItems: "center", justifyContent: "center", fontFamily: w.display, fontWeight: 800, fontSize: capPx(f.size || Math.min(300, (k.W / Math.max(4, word.length)) * 1.5), word) + "px", letterSpacing: "-.04em", color: word === f.accent ? w.accent : w.text, textShadow: "0 10px 40px rgba(0,0,0,.45)" }), word);
          b.append(el); k.d.win(el, t, i === n - 1 ? k.to : t2); k.d.add(el, "cine-word", t); }); } },

    "steps": { name: "Numbered steps", kind: "list", sfx: "tick",
      when: "A process or framework: 3–5 steps, one per spoken step.", fill: { title: "The edit that books calls", items: ["Hook in one line", "Proof on screen", "One clear offer"] },
      build(b, f, k) { const w = k.w, n = f.items.length, rh = Math.min(170, (k.H - (f.title ? 130 : 0) - (n - 1) * 26) / n), y0 = Math.max(0, (k.H - ((f.title ? 130 : 0) + n * rh + (n - 1) * 26)) / 2), top = y0 + (f.title ? 130 : 0);
        if (f.title) { const t = h("div", abs(0, y0, k.W, 110, { fontFamily: w.display, fontWeight: 800, fontSize: "64px", color: w.text, letterSpacing: "-.02em" }), f.title); b.append(t); k.d.add(t, "word-in", k.at); }
        f.items.forEach((it, i) => { const t = when(k, f, i, 0.55), row = h("div", abs(0, top + i * (rh + 26), k.W, rh, card(w, { display: "flex", alignItems: "center", gap: "34px", padding: "0 40px", fontFamily: w.font, fontWeight: 650, fontSize: Math.min(54, rh * 0.36) + "px" })));
          const dot = h("div", { flex: "none", width: rh * 0.52 + "px", height: rh * 0.52 + "px", borderRadius: "50%", background: w.accent, color: "#fff", display: "grid", placeItems: "center", fontFamily: w.display, fontWeight: 800, fontSize: rh * 0.26 + "px", boxShadow: `${GLOW.halo(w, 34, 0.45)}` }, String(i + 1));
          row.append(dot, h("span", null, it)); b.append(row); k.d.add(row, "card-in", t); k.d.add(dot, "tick", t + 0.18); }); } },

    "rapid-list": { name: "Rapid list", kind: "list", sfx: "tick",
      when: "Many items said fast (5–10): names, tools, mistakes.", fill: { title: "What we fix first", items: ["The first second", "Dead air", "Captions on the face", "No proof", "Five offers", "No CTA"] },
      build(b, f, k) { const w = k.w, n = f.items.length, top = 170, rh = Math.min(120, (k.H - top) / n), dp = !oldLook(w), rs = dp ? (rh * 0.5 >= 48 ? 48 : 36) : Math.min(56, rh * 0.5);   // depth: the 5-size scale (study §1.8)
        const t0 = h("div", abs(0, 0, k.W, 130, { ...(oldLook(w) && w.look !== "paper" ? { background: "#fff", color: "#000" } : card(w)), borderRadius: "24px", display: "flex", alignItems: "center", justifyContent: "center", fontFamily: w.font, fontWeight: dp ? 600 : 800, fontSize: (dp ? tsz(f.title, 48) : 58) + "px" }), f.title); b.append(t0); k.d.add(t0, "card-in", k.at);
        f.items.forEach((it, i) => { const row = h("div", abs(10, top + i * rh, k.W - 10, rh, { display: "flex", alignItems: "center", gap: "26px", fontFamily: w.font, fontWeight: dp ? 600 : 700, fontSize: (dp ? tsz(it, rs) : rs) + "px", color: w.text, textShadow: "0 4px 16px rgba(0,0,0,.6)" }),
          [h("span", { fontFamily: w.display, fontWeight: dp ? 700 : 800, fontSize: rs + "px", color: w.accent, width: "1.4em" }, i + 1 + "."), it]); b.append(row); k.d.add(row, "list-in", when(k, f, i, 0.36), { group: "rapid-rows" }); }); } },

    "pills": { name: "Glowing pills", kind: "list", sfx: "pop",
      when: "Two to four short labels said in a row; each lights on its word.", fill: { items: ["Hook", "Proof", "Offer"] },
      build(b, f, k) { const w = k.w, n = f.items.length, ph = 132, gap = 34, y0 = (k.H - (n * ph + (n - 1) * gap)) / 2;
        f.items.forEach((it, i) => { const t = when(k, f, i, 0.5), el = h("div", abs(80, y0 + i * (ph + gap), k.W - 160, ph, glass(w, { borderRadius: ph / 2 + "px", display: "flex", alignItems: "center", gap: "30px", padding: "0 40px", fontFamily: w.font, fontWeight: oldLook(w) ? 700 : 600, fontSize: (oldLook(w) ? 54 : tsz(it, 48)) + "px", overflow: "hidden" })));
          const dot = h("div", { width: "70px", height: "70px", borderRadius: "50%", background: w.accent, color: onAccent(w), display: "grid", placeItems: "center", fontSize: "36px", fontWeight: oldLook(w) ? 800 : 600 }, "✓"), sh = h("div", abs(0, 0, (k.W - 160) * 0.5, ph, { background: "linear-gradient(100deg,transparent,rgba(255,255,255,.22),transparent)", transform: "translateX(-120%)" }));
          el.append(sh, dot, h("span", null, it)); b.append(el); k.d.add(el, "card-in", t - 0.25);
          k.d.fn(t, 0.5, "sine.inOut", (p) => { sh.style.transform = `translateX(${-120 + 330 * p}%)`; });
          lightUp(k, el, t, { group: "pills", shadow: w.shadowSm || w.shadow }); }); } },   // lit pills stay lit and add up: one build group (2026-11-08)

    "counter": { name: "Number count-up", kind: "number", sfx: "counter",
      when: "Any number the line says (followers, days, money, %). Real count, never a static number.", fill: { from: 0, to: "21", label: "days to the first booked call" },
      build(b, f, k) { const w = k.w, o = num(f.to); Object.assign(b.style, { display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", gap: "10px" });
        const n = h("div", { fontFamily: w.display, fontWeight: 800, fontSize: capPx(f.size || 300, f.pre || f.post) + "px", lineHeight: 1, letterSpacing: "-.04em", color: w.text, textShadow: `${GLOW.halo(w, 80, 0.16)}` }, fmtNum(o)(Number(f.from) || 0));
        b.append(n); k.d.add(n, "accent-pop", k.at); k.d.count(n, Number(f.from) || 0, o.n, k.at + 0.15, { fmt: fmtNum(o), accent: w.accent });
        if (f.label) { const l = h("div", { fontFamily: w.font, fontWeight: 600, fontSize: "50px", color: w.muted, textAlign: "center", maxWidth: k.W + "px" }, f.label); b.append(l); k.d.add(l, "word-in", k.at + 0.3); } } },

    "growth": { name: "Growth card", kind: "number", sfx: "counter",
      when: "A number that went up over time (a clean UI card, never a hand-drawn chart).", fill: { label: "Booked calls / month", from: 2, to: "31", points: [2, 3, 3, 6, 9, 16, 25, 31] },
      build(b, f, k) { const w = k.w, o = num(f.to), cw = k.W, ch = Math.min(k.H, 760), el = h("div", abs(0, (k.H - ch) / 2, cw, ch, card(w, { padding: "48px", overflow: "hidden" })));
        const lab = h("div", { fontFamily: w.font, fontWeight: 600, fontSize: "40px", color: w.muted }, f.label), val = h("div", { fontFamily: w.display, fontWeight: 800, fontSize: "150px", lineHeight: 1.05, color: w.text }, fmtNum(o)(Number(f.from) || 0));
        const gw = cw - 96, gh = ch - 330, pts = f.points || [0, 1, 2, 4, 7, 12], max = Math.max(...pts), min = Math.min(...pts);
        const xy = pts.map((v, i) => [(i / (pts.length - 1)) * gw, gh - ((v - min) / (max - min || 1)) * (gh - 20) - 10]);
        const d = "M" + xy.map((p, i) => { if (!i) return p.join(" "); const q = xy[i - 1], cx = (q[0] + p[0]) / 2; return `C${cx} ${q[1]} ${cx} ${p[1]} ${p[0]} ${p[1]}`; }).join(" ");
        const NS = "http://www.w3.org/2000/svg", svg = doc().createElementNS(NS, "svg"); svg.setAttribute("width", gw); svg.setAttribute("height", gh); svg.style.overflow = "visible"; svg.style.marginTop = "30px";
        for (let g = 0; g < 4; g++) { const ln = doc().createElementNS(NS, "line"); ln.setAttribute("x1", 0); ln.setAttribute("x2", gw); ln.setAttribute("y1", (g / 3) * gh); ln.setAttribute("y2", (g / 3) * gh); ln.setAttribute("stroke", w.faint); ln.setAttribute("stroke-width", 2); svg.append(ln); }
        const area = doc().createElementNS(NS, "path"); area.setAttribute("d", `${d} L${gw} ${gh} L0 ${gh}Z`); area.setAttribute("fill", w.soft); svg.append(area);
        const path = doc().createElementNS(NS, "path"); path.setAttribute("d", d); path.setAttribute("fill", "none"); path.setAttribute("stroke", w.accent); path.setAttribute("stroke-width", 9); path.setAttribute("stroke-linecap", "round"); svg.append(path);
        const dot = doc().createElementNS(NS, "circle"); dot.setAttribute("r", 16); dot.setAttribute("fill", "#fff"); dot.setAttribute("cx", 0); dot.setAttribute("cy", xy[0][1]); svg.append(dot);
        el.append(lab, val, svg); b.append(el); k.d.add(el, "card-in", k.at); k.d.draw(path, k.at + 0.3, { dot, dur: 1.1 }); k.d.add(area, "fade", k.at + 1.2, { dur: 0.4 }); k.d.count(val, Number(f.from) || 0, o.n, k.at + 0.3, { fmt: fmtNum(o), dur: 1.1, accent: w.accent }); } },

    "progress": { name: "Progress bar", kind: "number", sfx: "tick",
      when: "Something loading, rendering, filling up; a goal getting closer.", fill: { label: "Rendering your edit", to: 100 },
      build(b, f, k) { const w = k.w, ch = 300, el = h("div", abs(0, (k.H - ch) / 2, k.W, ch, card(w, { padding: "50px" })));
        const top = h("div", { display: "flex", justifyContent: "space-between", fontFamily: w.font, fontWeight: 650, fontSize: "46px" }), pct = h("span", { fontFamily: w.display, fontWeight: 800, color: w.accent }, "0%");
        top.append(h("span", null, f.label), pct); const track = h("div", { marginTop: "44px", height: "44px", borderRadius: "22px", background: w.faint, overflow: "hidden" }), bar = h("div", { height: "100%", width: "0%", borderRadius: "22px", background: w.accent, boxShadow: `${GLOW.halo(w, 30, 0.45)}` });
        track.append(bar); el.append(top, track); b.append(el); k.d.add(el, "card-in", k.at);
        const to = Number(f.to) || 100, dur = Math.max(0.6, (k.to - k.at) - 0.6); k.d.fn(k.at + 0.3, dur, "power2.inOut", (p) => { bar.style.width = p * to + "%"; pct.textContent = Math.round(p * to) + "%"; }); } },

    "calendar": { name: "Day grid", kind: "number", sfx: "tick",
      when: "Days, streaks, a challenge, consistency.", fill: { days: 30, done: 21, label: "21 of 30 days posted" },
      build(b, f, k) { const w = k.w, cols = 7, n = f.days || 30, gap = 18, s = Math.min((k.W - (cols - 1) * gap) / cols, (k.H - 170) / Math.ceil(n / cols) - gap);
        const lab = h("div", abs(0, 0, k.W, 120, { fontFamily: w.display, fontWeight: 800, fontSize: "68px", color: w.text, textAlign: "center" }), withAccent(f.label, String(f.done), w)); b.append(lab); k.d.add(lab, "word-in", k.at);
        const ox = (k.W - (cols * s + (cols - 1) * gap)) / 2;
        for (let i = 0; i < n; i++) { const on = i < (f.done || 0), c = h("div", abs(ox + (i % cols) * (s + gap), 160 + Math.floor(i / cols) * (s + gap), s, s, { borderRadius: "14px", background: on ? w.accent : w.faint, boxShadow: on ? `${GLOW.halo(w, 24, 0.45)}` : "none" })); b.append(c); if (on) k.d.add(c, "cell-fill", k.at + 0.3 + i * 0.03); } } },

    "notifications": { name: "Notification stack", kind: "proof", sfx: "ping",
      when: "Leads, sales, DMs, sign-ups arriving: proof that stacks up.", fill: { items: [{ app: "Calendly", text: "New call booked: Sarah, Tue 3 pm" }, { app: "Instagram", text: "@mike.fit sent you a message" }, { app: "Stripe", text: "Payment received: $1,500" }] },
      build(b, f, k) { const w = k.w, ch = 190, gap = 26, S = ch + gap, n = f.items.length;
        f.items.forEach((it, i) => { const t = when(k, f, i, 0.6), el = h("div", abs(0, 0, k.W, ch, glass(w, { display: "flex", alignItems: "center", gap: "30px", padding: "0 36px", fontFamily: w.font })));
          const ic = h("div", { flex: "none", width: "100px", height: "100px", borderRadius: "26px", background: w.accent, display: "grid", placeItems: "center", fontFamily: w.display, fontWeight: 800, fontSize: "48px" }, String(it.app || "•")[0]);
          el.append(ic, h("div", { minWidth: 0 }, [h("div", { fontSize: "34px", fontWeight: 600, color: w.muted, textTransform: "uppercase", letterSpacing: ".06em" }, it.app || ""), h("div", { fontSize: "44px", fontWeight: 650, lineHeight: 1.15, marginTop: "6px" }, it.text)]));
          b.append(el); el.style.zIndex = String(10 + i); k.d.add(el, "stack-push", t);
          for (let j = i + 1; j < n; j++) k.d.add(el, "slide-down", when(k, f, j, 0.6), { from: { y: (j - i - 1) * S / k.u }, to: { y: (j - i) * S / k.u } }); }); } },

    "comments": { name: "Comment thread", kind: "proof", sfx: "pop",
      when: "What people said: comments, replies, a review.", fill: { items: [{ user: "dana.coaches", text: "This is exactly what my reels are missing" }, { user: "yourbrand", text: "Comment EDIT and we'll send the breakdown", me: true }, { user: "ray.builds", text: "EDIT" }] },
      build(b, f, k) { const w = k.w, el = h("div", abs(0, 0, k.W, k.H, card(w, { padding: "44px", display: "flex", flexDirection: "column", gap: "40px", fontFamily: w.font, overflow: "hidden" }))); b.append(el); k.d.add(el, "card-in", k.at);
        f.items.forEach((it, i) => { const row = h("div", { display: "flex", gap: "28px", alignItems: "flex-start", paddingLeft: it.me ? "60px" : 0 });
          row.append(h("div", { flex: "none", width: "92px", height: "92px", borderRadius: "50%", background: it.me ? w.accent : CH(w), color: it.me ? "#fff" : CT(w), display: "grid", placeItems: "center", fontWeight: 800, fontSize: "42px" }, String(it.user)[0].toUpperCase()),
            h("div", null, [h("div", { fontSize: "36px", fontWeight: 700, color: w.muted }, it.user), h("div", { fontSize: "46px", fontWeight: 600, lineHeight: 1.2, marginTop: "6px" }, withAccent(it.text, it.accent, w))]));
          el.append(row); k.d.add(row, "card-in", when(k, f, i, 0.6)); }); } },

    "chat": { name: "Chat / DMs", kind: "proof", sfx: "ping",
      when: "A conversation: a DM, a client message, a question and its answer.", fill: { items: [{ text: "How fast can you turn a reel around?" }, { me: true, text: "48 hours. Hook to CTA." }, { text: "Let's book it" }] },
      build(b, f, k) { const w = k.w; Object.assign(b.style, { display: "flex", flexDirection: "column", justifyContent: "center", gap: "30px" });
        f.items.forEach((it, i) => { const el = h("div", { alignSelf: it.me ? "flex-end" : "flex-start", maxWidth: "78%", padding: "30px 40px", borderRadius: "44px", background: it.me ? w.accent : CH(w), color: it.me ? "#fff" : CT(w), fontFamily: w.font, fontWeight: 600, fontSize: "48px", lineHeight: 1.2 }, it.text);
          b.append(el); k.d.add(el, "stack-push", when(k, f, i, 0.6)); }); } },

    "terminal": { name: "Terminal that types", kind: "ui", sfx: "typing",
      when: "Showing a tool, a command, an automation running.", fill: { command: "edit --hook --captions --proof", output: ["✓ cut 6:24 → 0:58", "✓ 31 captions placed", "✓ render done"] },
      build(b, f, k) { const w = k.w, el = h("div", abs(0, 0, k.W, k.H, card(w, { background: "#0d0d0d", overflow: "hidden", fontFamily: '"Geist Mono", ui-monospace, Menlo, monospace' })));
        const bar = h("div", { height: "80px", display: "flex", alignItems: "center", gap: "18px", padding: "0 30px", borderBottom: `3px solid ${w.line}` }); ["#ff5f57", "#febc2e", "#28c840"].forEach((c) => bar.append(h("div", { width: "26px", height: "26px", borderRadius: "50%", background: c })));
        const body = h("div", { padding: "40px", fontSize: "44px", lineHeight: 1.5, color: "#e8e8e8" }), cmd = h("span", null, ""), caret = h("span", { display: "inline-block", width: "24px", height: "50px", background: w.accent, verticalAlign: "middle", marginLeft: "6px" });
        body.append(h("div", null, [h("span", { color: w.accent }, "$ "), cmd, caret])); el.append(bar, body); b.append(el); k.d.add(el, "card-in", k.at);
        const cps = f.cps || 20, t1 = k.at + 0.3 + f.command.length / cps; k.d.type(cmd, f.command, k.at + 0.3, cps);
        (f.output || []).forEach((o, i) => { const ln = h("div", { color: o.startsWith("✓") ? w.text : w.muted }, withAccent(o, o.startsWith("✓") ? "✓" : null, w)); body.append(ln); k.d.add(ln, "list-in", (f.times && f.times[i]) ?? t1 + 0.25 + i * 0.35); }); } },

    "reel-cards": { name: "Reel cards with views", kind: "proof", sfx: "counter",
      when: "Posts, videos, results with view counts: real proof from the client's own account.", fill: { items: [{ title: "The hook rule", views: "3.1M" }, { title: "Day 21", views: "842K" }, { title: "Why no leads", views: "1.4M" }] },
      build(b, f, k) { const w = k.w, n = f.items.length, gap = 30, cw = (k.W - (n - 1) * gap) / n, chh = Math.min(k.H, cw * 16 / 9);
        f.items.forEach((it, i) => { const t = when(k, f, i, 0.35), el = h("div", abs(i * (cw + gap), (k.H - chh) / 2, cw, chh, { borderRadius: "30px", overflow: "hidden", border: `3px solid ${w.line}`, boxShadow: w.shadow,
            background: it.src ? `center/cover url("${it.src}")` : `linear-gradient(160deg, ${["#3a3a3a", "#2a2a2a", "#333"][i % 3]}, #111)` }));
          const o = num(it.views), v = h("span", { fontFamily: w.display, fontWeight: 800, fontSize: cw * 0.17 + "px", color: "#fff" }, fmtNum(o)(0)),
            vrow = h("div", { position: "absolute", left: "22px", right: "16px", bottom: "22px", display: "flex", alignItems: "baseline", gap: "10px", textShadow: "0 3px 14px rgba(0,0,0,.7)", whiteSpace: "nowrap" }, [v, h("span", { fontFamily: w.font, fontWeight: 600, fontSize: cw * 0.075 + "px", color: "rgba(255,255,255,.8)" }, "views")]);
          el.append(h("div", { position: "absolute", left: "22px", top: "22px", right: "22px", fontFamily: w.font, fontWeight: 700, fontSize: cw * 0.1 + "px", color: "#fff", textShadow: "0 2px 10px rgba(0,0,0,.7)" }, it.title || ""), h("div", { position: "absolute", left: 0, right: 0, bottom: 0, height: "40%", background: "linear-gradient(transparent, rgba(0,0,0,.75))" }), vrow);
          b.append(el); k.d.add(el, "img-drop", t); k.d.count(v, 0, o.n, t + 0.15, { fmt: fmtNum(o), accent: w.accent }); }); } },

    "pictures": { name: "Picture drop", kind: "picture", sfx: "pop",
      when: "1–3 real pictures of what the line names (client media first, then a real photo; never stock filler).", fill: { items: [{ caption: "Before" }, { caption: "After" }] },
      build(b, f, k) { const w = k.w, n = f.items.length, gap = 34, pw = Math.min((k.W - (n - 1) * gap) / n, k.H * 0.8), ph = Math.min(k.H, pw * 1.15), ox = (k.W - (n * pw + (n - 1) * gap)) / 2;
        f.items.forEach((it, i) => { const rot = [-4, 3, -2][i % 3], el = h("div", abs(ox + i * (pw + gap), (k.H - ph) / 2, pw, ph, { borderRadius: "28px", overflow: "hidden", border: "8px solid #fff", boxShadow: w.shadow, transform: `rotate(${rot}deg)`,
            background: it.src ? `center/cover url("${it.src}")` : `linear-gradient(150deg, ${["#4a4a4a", "#3b3b3b", "#555"][i % 3]}, #1a1a1a)` }));
          if (it.caption) el.append(h("div", { position: "absolute", left: 0, right: 0, bottom: 0, padding: "18px", background: "rgba(0,0,0,.6)", fontFamily: w.font, fontWeight: 700, fontSize: "44px", color: "#fff", textAlign: "center" }, it.caption));
          b.append(el); k.d.add(el, "img-drop", when(k, f, i, 0.45), { from: { rotate: rot - 4 }, to: { rotate: rot } }); }); } },

    "versus": { name: "Old way vs new way", kind: "compare", sfx: "pop",
      when: "A contrast: before / after, them / us, old way / new way.", fill: { left: { title: "Old way", items: ["Post and pray", "Long intros", "No offer"] }, right: { title: "New way", items: ["Hook in 1 s", "Proof on screen", "One clear CTA"] } },
      build(b, f, k) { const w = k.w, cw = (k.W - 30) / 2, n = Math.max(f.left.items.length, f.right.items.length), rh = Math.min(150, (k.H - 170) / n - 22);
        [f.left, f.right].forEach((col, c) => { const x = c * (cw + 30), hd = h("div", abs(x, 0, cw, 130, { borderRadius: "26px", display: "flex", alignItems: "center", justifyContent: "center", fontFamily: w.display, fontWeight: 800, fontSize: "56px", background: c ? w.accent : CH(w), color: c ? "#fff" : CT(w) }), col.title);
          b.append(hd); k.d.add(hd, "card-in", k.at + c * 0.15);
          col.items.forEach((it, i) => { const t = when(k, f, i * 2 + c, 0.4), row = h("div", abs(x, 170 + i * (rh + 22), cw, rh, card(w, { display: "flex", alignItems: "center", padding: "0 30px", fontFamily: w.font, fontWeight: 650, fontSize: Math.min(44, rh * 0.34) + "px", color: c ? w.text : w.muted, overflow: "hidden" })), it);
            b.append(row); k.d.add(row, "drop-in", t);
            if (!c) { const s = h("div", abs(24, rh / 2 - 3, 0, 6, { background: w.accent, borderRadius: "3px" })); row.append(s); k.d.fn(t + 0.3, 0.3, "power3.out", (p) => { s.style.width = p * (cw - 48) + "px"; }); } }); }); } },

    "strike": { name: "Strike-through", kind: "compare", sfx: "error",
      when: "Killing a wrong idea, then the right one.", fill: { old: "Buy a better camera", new: "Fix the edit" },
      build(b, f, k) { const w = k.w; Object.assign(b.style, { display: "flex", flexDirection: "column", justifyContent: "center", alignItems: "center", gap: "50px", textAlign: "center" });
        const o = h("div", { position: "relative", fontFamily: w.font, fontWeight: 700, fontSize: "76px", color: w.muted }, f.old), s = h("div", { position: "absolute", left: "-3%", top: "50%", height: "10px", width: "0%", background: w.accent, borderRadius: "5px", transform: "rotate(-3deg)" });
        o.append(s); const n = h("div", { fontFamily: w.display, fontWeight: 800, fontSize: "120px", color: w.text, letterSpacing: "-.02em" }, withAccent(f.new, f.accent || spaceUnits(f.new).slice(-1)[0], w));
        b.append(o, n); const t = (f.times && f.times[0]) ?? k.at + 0.6; k.d.add(o, "word-in", k.at); k.d.fn(t, 0.28, "power3.out", (p) => { s.style.width = p * 106 + "%"; }); k.d.add(n, "accent-pop", (f.times && f.times[1]) ?? t + 0.5); } },

    "ranking": { name: "Tier ranking", kind: "compare", sfx: "pop",
      when: "Ranking things: best to worst, S/A/B tiers, top picks.", fill: { rows: [{ label: "S", items: ["Hooks"] }, { label: "A", items: ["Captions", "Proof"] }, { label: "C", items: ["Transitions"] }] },
      build(b, f, k) { const w = k.w, n = f.rows.length, rh = Math.min(200, (k.H - (n - 1) * 20) / n); let idx = 0;
        f.rows.forEach((r, i) => { const y = i * (rh + 20), lab = h("div", abs(0, y, rh, rh, { borderRadius: "24px", background: TIER[r.label] || rgba(w.accent, 1 - i * (0.7 / Math.max(1, n - 1))), display: "grid", placeItems: "center", fontFamily: w.display, fontWeight: 800, fontSize: rh * 0.45 + "px", color: TIER[r.label] ? "#1a1a1a" : "#fff" }), r.label);
          const lane = h("div", abs(rh + 20, y, k.W - rh - 20, rh, card(w, { display: "flex", alignItems: "center", gap: "20px", padding: "0 22px" }))); b.append(lab, lane); k.d.add(lab, "card-in", k.at + i * 0.08); k.d.add(lane, "fade", k.at + i * 0.08);
          r.items.forEach((it) => { const chip = h("div", { padding: "18px 30px", borderRadius: "20px", background: CH(w), fontFamily: w.font, fontWeight: 700, fontSize: Math.min(46, rh * 0.26) + "px", color: CT(w) }, it); lane.append(chip); k.d.add(chip, "drop-in", when(k, f, idx++, 0.45)); }); }); } },

    "document": { name: "Document + highlight", kind: "ui", sfx: "paper",
      when: "Reading from a page: a script, a contract, notes, a plan; the key line gets marked.", fill: { title: "Reel plan", lines: ["Hook: say the pain in one line", "Proof: show the result on screen", "Offer: one ask, one keyword"], mark: 1 },
      build(b, f, k) { const w = k.w, el = h("div", abs(0, 0, k.W, k.H, { background: "#fafafa", color: "#111", borderRadius: w.radius + "px", boxShadow: w.shadow, padding: "60px", fontFamily: w.font, overflow: "hidden" }));
        el.append(h("div", { fontFamily: w.display, fontWeight: 800, fontSize: "72px", marginBottom: "40px", letterSpacing: "-.02em" }, f.title));
        f.lines.forEach((ln, i) => { const row = h("div", { position: "relative", fontSize: "46px", fontWeight: 550, lineHeight: 1.35, margin: "0 0 34px", padding: "6px 10px" }), hl = h("div", { position: "absolute", left: 0, top: 0, bottom: 0, width: "0%", background: rgba(w.accent, 0.28), borderRadius: "8px" });
          row.append(hl, h("span", { position: "relative" }, ln)); el.append(row); k.d.add(row, "word-in", k.at + 0.3 + i * 0.12);
          if (i === f.mark) k.d.fn((f.times && f.times[0]) ?? k.at + 0.9, 0.5, "power2.inOut", (p) => { hl.style.width = p * 100 + "%"; }); });
        b.append(el); k.d.add(el, "panel-in", k.at); } },

    "offer": { name: "Offer card", kind: "ui", sfx: "ding",
      when: "The CTA beat: what they get, the price or the keyword.", fill: { title: "Done-for-you reels", price: "$1,500", per: "/ month", items: ["12 edited reels", "Hooks from our library", "48-hour turnaround"] },
      build(b, f, k) { const w = k.w, el = h("div", abs(0, 0, k.W, k.H, card(w, { padding: "56px", fontFamily: w.font, border: `3px solid ${w.accent}`, boxShadow: `${GLOW.halo(w, 80, 0.16)}, ${w.shadow}` })));
        const o = num(f.price), pr = h("span", { fontFamily: w.display, fontWeight: 800, fontSize: "140px", color: w.text }, fmtNum(o)(0));
        el.append(h("div", { fontSize: "50px", fontWeight: 700, color: w.muted }, f.title), h("div", { margin: "14px 0 30px" }, [pr, h("span", { fontSize: "44px", color: w.muted, marginLeft: "12px" }, f.per || "")]));
        b.append(el); k.d.add(el, "card-in", k.at); k.d.count(pr, 0, o.n, k.at + 0.25, { fmt: fmtNum(o), accent: w.accent });
        (f.items || []).forEach((it, i) => { const row = h("div", { display: "flex", alignItems: "center", gap: "24px", fontSize: "46px", fontWeight: 600, margin: "0 0 24px" }), tk = h("div", { width: "56px", height: "56px", borderRadius: "50%", background: w.accent, display: "grid", placeItems: "center", fontSize: "30px", fontWeight: 800 }, "✓");
          row.append(tk, it); el.append(row); const t = when(k, f, i, 0.4) + 0.5; k.d.add(row, "word-in", t); k.d.add(tk, "tick", t + 0.1); }); } },
  };

  // ---- pieces from the template study (research/engine-samples/BREAKDOWN.md): their structure, our look --------
  const NS = "http://www.w3.org/2000/svg";
  const svg = (tag, at) => { const el = doc().createElementNS(NS, tag); for (const a in at) el.setAttribute(a, at[a]); return el; };
  const layer = (W, H) => { const s = svg("svg", { width: W, height: H }); Object.assign(s.style, { position: "absolute", left: "0", top: "0", overflow: "visible" }); return s; };
  const clamp01 = (x) => (x < 0 ? 0 : x > 1 ? 1 : x);
  /** eased 0..1 of a move that starts at `a` and takes `dur`, at time t */
  const seg = (t, a, dur, e) => M.ease(e || "power3.inOut")(clamp01((t - a) / dur));
  /** one callback across the whole beat with the absolute time: for pieces whose parts move along a path
   *  (a cursor, a rail, a card dropping into its row). One writer per element keeps it seek-safe on both drivers. */
  const along = (k, cb) => k.d.fn(k.at, Math.max(0.05, k.to - k.at), "none", (p) => cb(k.at + p * (k.to - k.at)));
  const rnd = (i, s) => { const x = Math.sin(i * 12.9898 + (s || 1) * 78.233) * 43758.5453; return x - Math.floor(x); };
  const CURSOR = '<svg viewBox="0 0 24 28" width="100%" height="100%"><path d="M3 2 L3 22 L8.5 17 L12 25 L15.5 23.5 L12 16 L19 16 Z" fill="#111" stroke="#fff" stroke-width="1.6" stroke-linejoin="round"/></svg>';
  const tile = (w, txt, s, bg, fg) => h("div", { flex: "none", width: s + "px", height: s + "px", borderRadius: s * 0.26 + "px", background: bg || w.accent, display: "grid", placeItems: "center", fontFamily: w.display, fontWeight: 800, fontSize: s * 0.48 + "px", color: fg || "#fff" }, String(txt || "•")[0].toUpperCase());

  Object.assign(P, {
    "toast": { name: "Badge → notification", kind: "proof", sfx: "ping",
      when: "One lead, one DM, one sale in the line: a badge pops on the chest, then opens into the message.", fill: { count: 1, app: "Instagram", text: "\"How much for 12 reels a month?\"" },
      build(b, f, k) { const w = k.w, open = (f.times && f.times[0]) ?? k.at + 0.7, ch = Math.min(k.H, 200);
        const badge = h("div", abs(k.W / 2 - 60, (k.H - 120) / 2, 120, 120, { borderRadius: "50%", background: w.accent, display: "grid", placeItems: "center", fontFamily: w.display, fontWeight: 800, fontSize: "64px", color: "#fff", boxShadow: `${GLOW.halo(w, 50, 0.45)}` }), String(f.count ?? 1));
        const el = h("div", abs(0, (k.H - ch) / 2, k.W, ch, glass(w, { display: "flex", alignItems: "center", gap: "28px", padding: "0 34px", fontFamily: w.font, background: "rgba(20,20,20,.88)" })));
        el.append(tile(w, f.app, 96), h("div", { minWidth: 0 }, [h("div", { fontSize: "32px", fontWeight: 600, color: w.muted, textTransform: "uppercase", letterSpacing: ".06em" }, f.app || ""), h("div", { fontSize: "42px", fontWeight: 650, lineHeight: 1.15, marginTop: "6px" }, f.text)]));
        b.append(el, badge); k.d.win(badge, k.at, open); k.d.add(badge, "accent-pop", k.at); k.d.win(el, open); k.d.add(el, "card-in", open, { from: { scale: 0.6 } }); } },

    "checklist": { name: "Checklist a cursor ticks", kind: "ui", sfx: "tick",
      when: "A plan, a routine, a to-do: a cursor ticks each item as it is said.", fill: { title: "This week", items: ["Film 3 hooks", "Cut the dead air", "Post with one CTA"] },
      build(b, f, k) { const w = k.w, n = f.items.length, pad = 50, th = f.title ? 120 : 0, rh = Math.min(140, (k.H - 2 * pad - th) / n), ch = 2 * pad + th + n * rh, ys = [], ts = f.items.map((_, i) => when(k, f, i, 0.6) + 0.3);
        const el = h("div", abs(0, (k.H - ch) / 2, k.W, ch, { background: "#fafafa", color: "#111", borderRadius: w.radius + "px", boxShadow: w.shadow, fontFamily: w.font }));
        if (f.title) el.append(h("div", abs(pad, pad, k.W - 2 * pad, th, { fontFamily: w.display, fontWeight: 800, fontSize: "60px", letterSpacing: "-.02em" }), f.title));
        f.items.forEach((it, i) => { const y = pad + th + i * rh, bx = h("div", abs(pad, y + (rh - 72) / 2, 72, 72, { borderRadius: "18px", border: "5px solid #cfcfcf", display: "grid", placeItems: "center", color: "#fff", fontWeight: 800, fontSize: "42px" })), ck = h("span", { display: "inline-block" }, "✓");
          const tx = h("div", abs(pad + 104, y, k.W - 2 * pad - 104, rh, { display: "flex", alignItems: "center", fontSize: Math.min(50, rh * 0.38) + "px", fontWeight: 650 }), it);
          bx.append(ck); el.append(bx, tx); ys.push(y + rh / 2); k.d.add(tx, "word-in", k.at + 0.2 + i * 0.08);
          k.d.set(bx, { background: w.accent, borderColor: w.accent }, ts[i]); k.d.add(ck, "tick", ts[i]); });
        const cur = h("div", abs(k.W * 0.7, ys[n - 1] + 90, 64, 76, { zIndex: "2", filter: "drop-shadow(0 6px 10px rgba(0,0,0,.35))" })); cur.innerHTML = CURSOR; el.append(cur);
        b.append(el); k.d.add(el, "card-in", k.at);
        along(k, (t) => { let x = k.W * 0.7, y = ys[n - 1] + 90; ys.forEach((yy, i) => { const p = seg(t, ts[i] - 0.4, 0.35); if (p <= 0) return; const px = i ? pad + 30 : k.W * 0.7, py = i ? ys[i - 1] : ys[n - 1] + 90; x = px + (pad + 30 - px) * p; y = py + (yy - py) * p; });
          cur.style.left = x + "px"; cur.style.top = y + "px"; }); } },

    "node-tree": { name: "Node tree", kind: "compare", sfx: "pop",
      when: "Cause → effects → result: one thing splits into a few, and they all lead to one outcome.", fill: { root: "You", items: ["Day 1", "Day 2", "Day 3"], result: "0 new clients" },
      build(b, f, k) { const w = k.w, n = f.items.length, R = 80, y0 = R + 10, cw = Math.min(260, (k.W - (n - 1) * 30) / n), chh = 130, y1 = k.H * 0.5 - chh / 2, ry = k.H - 130, s = layer(k.W, k.H); b.append(s);
        const root = h("div", abs(k.W / 2 - R, y0 - R, 2 * R, 2 * R, { borderRadius: "50%", background: w.accent, display: "grid", placeItems: "center", fontFamily: w.display, fontWeight: 800, fontSize: "46px", color: "#fff", boxShadow: `${GLOW.halo(w, 50, 0.45)}` }), f.root);
        b.append(root); k.d.add(root, "accent-pop", k.at);
        const gap = n > 1 ? (k.W - n * cw) / (n - 1) : 0, xs = f.items.map((_, i) => (n === 1 ? k.W / 2 : cw / 2 + i * (cw + gap))), ts = f.items.map((_, i) => when(k, f, i, 0.45)), tr = (f.times && f.times[n]) ?? ts[n - 1] + 0.7;
        const link = (x0, ya, x1, yb, t) => { const p = svg("path", { d: `M${x0} ${ya} C${x0} ${(ya + yb) / 2} ${x1} ${(ya + yb) / 2} ${x1} ${yb}`, fill: "none", stroke: "rgba(255,255,255,.4)", "stroke-width": 6, "stroke-linecap": "round" }); s.append(p); k.d.draw(p, t, { dur: 0.3 }); };
        f.items.forEach((it, i) => { link(k.W / 2, y0 + R, xs[i], y1, ts[i] - 0.3); if (f.result) link(xs[i], y1 + chh, k.W / 2, ry, tr - 0.35);
          const c = h("div", abs(xs[i] - cw / 2, y1, cw, chh, card(w, { display: "grid", placeItems: "center", fontFamily: w.font, fontWeight: 700, fontSize: Math.min(46, cw * 0.18) + "px", textAlign: "center", padding: "0 14px" })), it);
          b.append(c); k.d.add(c, "card-in", ts[i]); });
        if (f.result) { const r = h("div", abs(k.W / 2 - 300, ry, 600, 120, { borderRadius: "60px", border: `4px solid ${w.accent}`, background: "rgba(0,0,0,.6)", display: "flex", alignItems: "baseline", justifyContent: "center", gap: ".25em", paddingTop: "22px", whiteSpace: "nowrap", fontFamily: w.display, fontWeight: 800, fontSize: "52px", color: w.text, boxShadow: `${GLOW.halo(w, 50, 0.16)}` }), withAccent(f.result, f.accent || spaceUnits(f.result)[0], w));
          b.append(r); k.d.add(r, "accent-pop", tr); } } },

    "flow": { name: "Flow with arrows", kind: "compare", sfx: "pop",
      when: "A → B (→ C): a process or a link between two things, with what sits in the middle named on the arrow.", fill: { items: ["Content", "Clients"], label: "the system" },
      build(b, f, k) { const w = k.w, n = f.items.length, nh = 130, gap = n === 2 ? Math.min(420, k.W * 0.4) : 90, nw = (k.W - (n - 1) * gap) / n, y = (k.H - nh) / 2 + (f.label ? 70 : 0), cy = y + nh / 2, s = layer(k.W, k.H); b.append(s);
        f.items.forEach((it, i) => { const t = when(k, f, i, 0.7), x = i * (nw + gap), last = i === n - 1;
          const el = h("div", abs(x, y, nw, nh, glass(w, { borderRadius: nh / 2 + "px", display: "flex", alignItems: "center", justifyContent: "center", textAlign: "center", padding: "0 20px", fontFamily: w.font, fontWeight: 750, fontSize: Math.min(54, nw * 0.17) + "px" })), it);
          b.append(el); k.d.add(el, "card-in", t); if (last && n > 1) k.d.set(el, { borderColor: w.accent, boxShadow: `${GLOW.halo(w, 50, 0.45)}` }, t + 0.2);
          if (!i) return; const x0 = x - gap + 16, x1 = x - 16, arc = n === 2 ? 190 : 0, dot = svg("circle", { r: 13, fill: w.accent, cx: x0, cy: arc ? cy - 24 : cy });
          const p = svg("path", { d: arc ? `M${x0} ${cy - 24} C${x0 + gap * 0.2} ${cy - arc} ${x1 - gap * 0.2} ${cy - arc} ${x1} ${cy - 24}` : `M${x0} ${cy} L${x1} ${cy}`, fill: "none", stroke: w.accent, "stroke-width": 7, "stroke-linecap": "round" });
          s.append(p, dot); k.d.draw(p, t - 0.45, { dot, dur: 0.4 });
          if (f.label && i === 1) { const lb = h("div", abs(x - gap - 80, cy - (arc ? arc * 0.75 + 110 : 110), gap + 160, 80, { textAlign: "center", fontFamily: w.display, fontWeight: 800, fontSize: "52px", color: w.accent }), f.label); b.append(lb); k.d.add(lb, "word-in", t - 0.2); } }); } },

    "stat-pair": { name: "Two stat cards", kind: "number", sfx: "counter",
      when: "Two numbers side by side that tell the story together (posts: 30, clients: 0).", fill: { items: [{ label: "Posts this month", to: "30" }, { label: "New clients", to: "0", bad: true }] },
      build(b, f, k) { const w = k.w, n = f.items.length, gap = 30, cw = (k.W - (n - 1) * gap) / n, ch = Math.min(k.H, 380);
        f.items.forEach((it, i) => { const t = when(k, f, i, 0.5), o = num(it.to), from = Number(it.from) || 0, el = h("div", abs(i * (cw + gap), (k.H - ch) / 2, cw, ch, card(w, { padding: "40px", display: "flex", flexDirection: "column", justifyContent: "space-between", ...(it.bad ? { borderColor: w.accent } : {}) })));
          const v = h("div", { fontFamily: w.display, fontWeight: 800, fontSize: Math.min(170, cw * 0.36) + "px", lineHeight: 1, color: it.bad ? w.accent : w.text }, fmtNum(o)(from));
          el.append(h("div", { fontFamily: w.font, fontWeight: 600, fontSize: "38px", color: w.muted }, it.label), v); b.append(el); k.d.add(el, "card-in", t);
          if (o.n !== from) k.d.count(v, from, o.n, t + 0.15, { fmt: fmtNum(o), accent: it.bad ? null : w.accent }); else k.d.add(v, "accent-pop", t + 0.3); }); } },

    "card-row": { name: "Card row", kind: "list", sfx: "pop",
      when: "Two to four parts of one idea (hook / story / offer): cards land in a row, or fan out from a stack.", fill: { items: [{ title: "Hook", body: "Say the pain in one line" }, { title: "Story", body: "Show it happened" }, { title: "Offer", body: "One clear ask", button: "Book a call" }], spread: true },
      build(b, f, k) { const w = k.w, n = f.items.length, gap = 26, cw = (k.W - (n - 1) * gap) / n, ch = Math.min(k.H, cw * (isMy(JSON.stringify(f.items)) ? 1.6 : 1.35)), y = (k.H - ch) / 2, els = [];   // Burmese: taller lines (tlh) need the taller card or the button drops out
        f.items.forEach((it, i) => { const el = h("div", abs(i * (cw + gap), y, cw, ch, card(w, { padding: "34px 28px", display: "flex", flexDirection: "column", gap: "18px", fontFamily: w.font, overflow: "hidden" })));
          el.append(tile(w, String(i + 1), 64, i === n - 1 ? w.accent : CH(w), i === n - 1 ? "#fff" : CT(w)), h("div", { fontFamily: w.display, fontWeight: 800, fontSize: Math.min(64, cw * 0.2) + "px", letterSpacing: "-.02em" }, it.title), h("div", { fontSize: Math.min(40, cw * 0.13) + "px", fontWeight: 550, color: w.muted, lineHeight: 1.25 }, it.body || ""));
          if (it.button) el.append(h("div", { marginTop: "auto", alignSelf: "flex-start", padding: "16px 26px", borderRadius: "999px", background: w.accent, fontWeight: 750, fontSize: Math.min(36, cw * 0.11) + "px", ...(isMy(it.button) ? { whiteSpace: "nowrap" } : {}) }, it.button));
          b.append(el); els.push(el); });
        if (!f.spread) { els.forEach((el, i) => k.d.add(el, "card-in", when(k, f, i, 0.45))); return; }
        const ts = f.items.map((_, i) => when(k, f, i, 0.45) + 0.2), cx = (k.W - cw) / 2;
        els.forEach((el, i) => { el.style.zIndex = String(n - i); k.d.add(el, "card-in", k.at + i * 0.06); });
        // a card's words show only while no card above it in the stack sits on it, so two cards' words never stack
        along(k, (t) => { const xs = ts.map((at, i) => cx + (i * (cw + gap) - cx) * seg(t, at - 0.1, 0.4)); els.forEach((el, i) => { const p = seg(t, ts[i] - 0.1, 0.4); el.style.left = xs[i] + "px"; el.style.rotate = (1 - p) * (i - (n - 1) / 2) * 5 + "deg";
          const show = xs.slice(0, i).every((x) => Math.abs(x - xs[i]) >= cw); for (const c of el.children) c.style.opacity = show ? "" : "0"; }); }); } },

    "before-after": { name: "Before / after", kind: "compare", sfx: "counter",
      when: "A result: where they were vs where they are now, both as real numbers.", fill: { before: { label: "Before", value: "0", note: "new clients" }, after: { label: "After 30 days", value: "12", note: "new clients" } },
      build(b, f, k) { const w = k.w, gap = 30, cw = (k.W - gap) / 2, ch = Math.min(k.H, 560), y = (k.H - ch) / 2;
        [f.before, f.after].forEach((c, i) => { const t = when(k, f, i, 0.9), o = num(c.value), el = h("div", abs(i * (cw + gap), y, cw, ch, card(w, { padding: "40px", fontFamily: w.font, overflow: "hidden", ...(i ? { borderColor: w.accent, boxShadow: `${GLOW.halo(w, 70, 0.16)}, ${w.shadow}` } : {}) })));
          const v = h("div", { fontFamily: w.display, fontWeight: 800, fontSize: Math.min(200, cw * 0.42) + "px", lineHeight: 1, margin: "22px 0 8px", color: i ? w.text : w.muted }, fmtNum(o)(0));
          el.append(h("div", { display: "inline-block", padding: "10px 22px", borderRadius: "999px", background: i ? w.accent : CH(w), color: i ? "#fff" : CT(w), fontWeight: 700, fontSize: "34px" }, c.label), v, h("div", { fontSize: "38px", fontWeight: 600, color: w.muted }, c.note || ""));
          if (i) { const gw = cw - 80, gh = Math.max(60, ch - 420), g = svg("svg", { width: gw, height: gh }), p = svg("path", { d: `M0 ${gh} C${gw * 0.45} ${gh} ${gw * 0.6} ${gh * 0.15} ${gw} 0`, fill: "none", stroke: w.accent, "stroke-width": 8, "stroke-linecap": "round" }), dt = svg("circle", { r: 13, fill: "#fff", cx: 0, cy: gh });
            Object.assign(g.style, { overflow: "visible", marginTop: "20px", display: "block" }); g.append(p, dt); el.append(g); k.d.draw(p, t + 0.3, { dot: dt, dur: 0.9 }); }
          b.append(el); k.d.add(el, "card-in", t); if (o.n) k.d.count(v, 0, o.n, t + 0.2, { fmt: fmtNum(o), accent: i ? w.accent : null }); }); } },

    "stack-line": { name: "Small line + big word", kind: "title", sfx: "pop",
      when: "The line's set-up in small type, the word it hangs on big and red under it.", fill: { small: "most people post every day and get", big: "no clients." },
      build(b, f, k) { const w = k.w, words = wordsOf(f.small), at = (i) => (f.times && f.times[i] != null ? f.times[i] : k.at + i * 0.12);
        Object.assign(b.style, { display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", textAlign: "center", gap: "4px" });
        const sm = h("div", { fontFamily: w.font, fontWeight: 600, fontSize: (f.smallSize || Math.min(56, k.H * 0.18)) + "px", color: w.text, textShadow: "0 4px 18px rgba(0,0,0,.55)", lineHeight: 1.15 });
        words.forEach((wd, i) => { const sp = h("span", { display: "inline-block", marginRight: i < words.length - 1 ? ".26em" : 0 }, wd); sm.append(sp); k.d.add(sp, "word-in", at(i)); });
        const bg = h("div", { fontFamily: w.display, fontWeight: 800, fontSize: (f.size || Math.min(150, k.H * 0.55, (k.W / Math.max(5, String(f.big).length)) * 1.7)) + "px", lineHeight: 1, letterSpacing: "-.03em", color: w.accent, textShadow: `${GLOW.halo(w, 60, 0.16)}` }, f.big);
        b.append(sm, bg); k.d.add(bg, "accent-pop", at(words.length) + (f.times ? 0 : 0.15)); } },

    "clip-crop": { name: "Long video → vertical clips", kind: "ui", sfx: "pop",
      when: "Turning a long video, a call or a podcast into short vertical clips.", fill: { title: "Podcast ep. 41", clips: ["0:42", "0:31", "0:55"] },
      build(b, f, k) { const w = k.w, pw = k.W, ph = Math.min(k.H, pw * 9 / 16), py = (k.H - ph) / 2, cw = ph * 9 / 16, tB = (f.times && f.times[0]) ?? k.at + 1.5;
        const pl = h("div", abs(0, py, pw, ph, { borderRadius: "28px", overflow: "hidden", background: "linear-gradient(135deg,#3a3a3a,#141414)", boxShadow: w.shadow, border: `3px solid ${w.line}` }));
        pl.append(h("div", abs(30, 26, pw - 60, 60, { fontFamily: w.font, fontWeight: 700, fontSize: "40px", color: "#fff" }), f.title || ""), h("div", abs(30, ph - 40, pw - 60, 10, { borderRadius: "5px", background: "rgba(255,255,255,.25)" })));
        const crop = h("div", abs(30, 0, cw, ph, { border: `7px solid ${w.accent}`, borderRadius: "18px", boxShadow: "0 0 0 2000px rgba(0,0,0,.5)" })); pl.append(crop);
        b.append(pl); k.d.win(pl, k.at, tB); k.d.add(pl, "card-in", k.at);
        along(k, (t) => { crop.style.left = 30 + (pw * 0.56 - 30) * seg(t, k.at + 0.35, 0.9) + "px"; });
        const n = (f.clips || []).length, gap = 30, vw = Math.min((k.W - (n - 1) * gap) / n, (k.H * 9) / 16), vh = vw * 16 / 9, ox = (k.W - (n * vw + (n - 1) * gap)) / 2;
        (f.clips || []).forEach((c, i) => { const el = h("div", abs(ox + i * (vw + gap), (k.H - vh) / 2, vw, vh, { borderRadius: "26px", overflow: "hidden", background: `linear-gradient(160deg, ${["#3a3a3a", "#2c2c2c", "#343434"][i % 3]}, #111)`, border: i ? `3px solid ${w.line}` : `5px solid ${w.accent}`, boxShadow: w.shadow }));
          el.append(h("div", abs(18, 18, vw - 36, null, { fontFamily: w.font, fontWeight: 700, fontSize: vw * 0.11 + "px", color: "#fff" }), "Clip " + (i + 1)), h("div", abs(18, vh - 18 - vw * 0.16, vw - 36, null, { fontFamily: w.display, fontWeight: 800, fontSize: vw * 0.14 + "px", color: "#fff" }), c));
          b.append(el); k.d.win(el, tB); k.d.add(el, "img-drop", tB + i * 0.2); }); } },

    "profile-grid": { name: "Profile grid", kind: "proof", sfx: "counter",
      when: "An account growing: the posts, the followers, the grid filling up.", fill: { handle: "@yourbrand", posts: "128", followers: "12.4K" },
      build(b, f, k) { const w = k.w, el = h("div", abs(0, 0, k.W, k.H, card(w, { padding: "40px", overflow: "hidden", fontFamily: w.font }))); b.append(el); k.d.add(el, "card-in", k.at);
        const av = h("div", { flex: "none", width: "150px", height: "150px", borderRadius: "50%", background: `conic-gradient(${w.accent}, #ffffff, ${w.accent})`, padding: "8px", boxSizing: "border-box" }, h("div", { width: "100%", height: "100%", borderRadius: "50%", background: "#2a2a2a", border: `6px solid ${w.card}`, boxSizing: "border-box" }));
        const stats = h("div", { display: "flex", gap: "50px", marginTop: "10px" });
        [["posts", f.posts], ["followers", f.followers]].forEach(([lab, val]) => { const o = num(val), v = h("div", { fontFamily: w.display, fontWeight: 800, fontSize: "64px", lineHeight: 1 }, fmtNum(o)(0)); stats.append(h("div", null, [v, h("div", { fontSize: "30px", color: w.muted, fontWeight: 600 }, lab)])); k.d.count(v, 0, o.n, k.at + 0.3, { fmt: fmtNum(o), dur: 1.4, accent: w.accent }); });
        el.append(h("div", { display: "flex", alignItems: "center", gap: "34px" }, [av, h("div", null, [h("div", { fontWeight: 750, fontSize: "46px" }, f.handle), stats])]));
        const gw = k.W - 80, cs = (gw - 20) / 3, rows = Math.max(1, Math.min(3, Math.floor((k.H - 290) / (cs * 1.25 + 10)))), top = 230;
        for (let i = 0; i < rows * 3; i++) { const c = h("div", abs(40 + (i % 3) * (cs + 10), top + Math.floor(i / 3) * (cs * 1.25 + 10), cs, cs * 1.25, { borderRadius: "10px", background: i % 4 === 0 ? `linear-gradient(160deg, ${w.accent}, #3a120c)` : `linear-gradient(160deg, ${["#4a4a4a", "#333", "#3d3d3d"][i % 3]}, #151515)` }));
          el.append(c); k.d.add(c, "cell-fill", k.at + 0.4 + i * 0.1); } } },

    "tier-drop": { name: "Tier drop", kind: "compare", sfx: "pop",
      when: "Ranking things one by one: each item shows big, then drops into its tier row.", fill: { tiers: ["S", "A", "B", "C"], items: [{ label: "Hooks", tier: 0 }, { label: "Captions", tier: 1 }, { label: "Transitions", tier: 3 }] },
      build(b, f, k) { const w = k.w, n = f.tiers.length, g = 16, rh = Math.min(130, (k.H * 0.6 - (n - 1) * g) / n), y0 = k.H - (n * rh + (n - 1) * g), used = f.tiers.map(() => 0), chH = rh * 0.64, chW = Math.min(300, (k.W - rh - 60) / 3), BIG = 2;
        f.tiers.forEach((tl, i) => { const y = y0 + i * (rh + g), lab = h("div", abs(0, y, rh, rh, { borderRadius: "22px", background: TIER[tl] || rgba(w.accent, 1 - i * (0.7 / Math.max(1, n - 1))), display: "grid", placeItems: "center", fontFamily: w.display, fontWeight: 800, fontSize: rh * 0.45 + "px", color: TIER[tl] ? "#1a1a1a" : "#fff" }), tl);
          const lane = h("div", abs(rh + 16, y, k.W - rh - 16, rh, card(w, { borderRadius: "22px" }))); b.append(lane, lab); k.d.add(lab, "card-in", k.at + i * 0.06); k.d.add(lane, "fade", k.at + i * 0.06); });
        f.items.forEach((it, i) => { const t = when(k, f, i, 0.9), r = Math.min(n - 1, it.tier || 0), sx = rh + 34 + used[r]++ * (chW + 14), sy = y0 + r * (rh + g) + (rh - chH) / 2, bx = (k.W - chW) / 2, by = (y0 - chH) / 2;
          const el = h("div", abs(bx, by, chW, chH, { display: "flex", alignItems: "center", gap: "14px", padding: "0 16px", borderRadius: "16px", background: CH(w), border: `3px solid ${w.line}`, fontFamily: w.font, fontWeight: 700, fontSize: Math.min(40, chH * 0.4) + "px", color: CT(w), whiteSpace: "nowrap", overflow: "hidden", zIndex: "2" }), [tile(w, it.label, chH * 0.62), it.label]);
          b.append(el); along(k, (tt) => { const p0 = seg(tt, t, 0.25, "back.out(1.6)"), p1 = seg(tt, t + 0.65, 0.35), sc = (BIG + (1 - BIG) * p1) * (0.6 + 0.4 * p0);
            el.style.opacity = tt >= t ? "1" : "0"; el.style.left = bx + (sx - bx) * p1 + "px"; el.style.top = by + (sy - by) * p1 + "px"; el.style.transform = `scale(${sc})`; }); }); } },

    "top-list": { name: "Top-N slots", kind: "compare", sfx: "pop",
      when: "A top 5 / top 10 said out of order ('this one is my number 3'): numbered slots fill as each rank is named.", fill: { title: "Ranking edit moves", items: [{ rank: 3, label: "Captions" }, { rank: 1, label: "Hook" }, { rank: 5, label: "Music" }, { rank: 2, label: "Proof" }, { rank: 4, label: "B-roll" }] },
      build(b, f, k) { const w = k.w, n = f.slots || Math.max(...f.items.map((x) => x.rank || 1)), th = f.title ? 110 : 0, g = 14, rh = Math.min(120, (k.H - th - (n - 1) * g) / n), nums = [];
        if (f.title) { const t0 = h("div", abs(0, 0, k.W, th - 20, { display: "grid", placeItems: "center", fontFamily: w.font, fontWeight: 750, fontSize: "50px", color: w.text }), f.title); b.append(t0); k.d.add(t0, "word-in", k.at); }
        for (let i = 0; i < n; i++) { const y = th + i * (rh + g), nb = h("div", abs(0, y, rh, rh, { borderRadius: "18px", background: CH(w), border: `3px solid ${w.line}`, display: "grid", placeItems: "center", fontFamily: w.display, fontWeight: 800, fontSize: rh * 0.42 + "px", color: CT(w) }), String(i + 1));
          const lane = h("div", abs(rh + 14, y, k.W - rh - 14, rh, { borderRadius: "18px", background: w.card, border: `3px solid ${w.line}` })); b.append(nb, lane); nums.push(nb); k.d.add(nb, "fade", k.at + i * 0.05); k.d.add(lane, "fade", k.at + i * 0.05); }
        f.items.forEach((it, j) => { const t = when(k, f, j, 0.9), r = Math.max(0, Math.min(n - 1, (it.rank || 1) - 1)), y = th + r * (rh + g);
          const chip = h("div", { position: "absolute", left: rh + 34 + "px", top: y + rh * 0.16 + "px", height: rh * 0.68 + "px", boxSizing: "border-box", display: "flex", alignItems: "center", gap: "18px", padding: "0 28px 0 10px", borderRadius: "16px", background: CH(w), fontFamily: w.font, fontWeight: 700, fontSize: Math.min(44, rh * 0.36) + "px", color: CT(w) }, [tile(w, it.label, rh * 0.5), it.label]);
          b.append(chip); k.d.add(chip, "drop-in", t); k.d.set(nums[r], { background: w.accent, borderColor: w.accent, color: "#fff" }, t); }); } },

    "card-cycle": { name: "Card cycle", kind: "list", sfx: "tick",
      when: "Flicking through many items fast (formats, tools, ideas): one card on the chest, a new one every half second.", fill: { start: 1, items: ["Tier list", "10 out of 10", "The iceberg", "This vs that", "Blind ranking", "1 vs 1"] },
      build(b, f, k) { const w = k.w, ch = Math.min(k.H, 300), cw = ch * 0.8, tones = [w.accent, "#f2f2f2", CH(w)], g = f.gap || 0.5, n = f.items.length;
        f.items.forEach((it, i) => { const t = when(k, f, i, g), t2 = i < n - 1 ? when(k, f, i + 1, g) : k.to, bg = tones[i % 3], fg = bg === "#f2f2f2" ? "#111" : bg === CH(w) ? CT(w) : "#fff";
          const el = h("div", abs((k.W - cw) / 2, (k.H - ch) / 2, cw, ch, { borderRadius: "24px", background: bg, color: fg, display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", gap: "8px", boxShadow: w.shadow, fontFamily: w.font, textAlign: "center", padding: "14px" }),
            [h("div", { fontFamily: w.display, fontWeight: 800, fontSize: ch * 0.36 + "px", lineHeight: 1 }, String((f.start ?? 1) + i)), h("div", { fontWeight: 700, fontSize: ch * 0.085 + "px", lineHeight: 1.1 }, it)]);
          b.append(el); k.d.win(el, t, t2); k.d.add(el, "accent-pop", t, { from: { scale: 0.9 } }); }); } },

    "role-labels": { name: "Two roles", kind: "compare", sfx: "pop",
      when: "A dialogue between two people, or two takes of one person: the speaking side is lit and its label turns red.", fill: { left: "BEGINNER", right: "EDITOR", turns: [0, 1, 0, 1] },
      build(b, f, k) { const w = k.w, half = k.W / 2, turns = f.turns || [0, 1], ts = turns.map((_, i) => (f.times && f.times[i] != null ? f.times[i] : k.at + i * (f.gap || (k.to - k.at) / turns.length)));
        [f.left, f.right].forEach((lab, s) => { const dim = h("div", abs(s * half, 0, half, k.H, { background: "rgba(0,0,0,.55)", opacity: "0" })), l = h("div", abs(s * half, f.labelY ?? 330, half, 80, { textAlign: "center", fontFamily: w.font, fontWeight: 750, fontSize: "44px", letterSpacing: ".12em", color: w.muted, textShadow: "0 4px 16px rgba(0,0,0,.6)" }), lab);
          b.append(dim, l); k.d.add(l, "fade", k.at);
          turns.forEach((side, i) => { const on = side === s; k.d.set(dim, { opacity: on ? "0" : "1" }, ts[i]); k.d.set(l, { color: on ? w.accent : w.muted }, ts[i]); }); }); } },

    "column-grid": { name: "If / then grid", kind: "compare", sfx: "tick",
      when: "A rule in steps (if this → then that → so → next): coloured columns that fill one cell per spoken step.", fill: { cols: ["Result first", "What you did", "The lesson", "Next step"], cells: [[0, "12 calls"], [1, "one hook"], [2, "pain first"], [3, "repeat it"]] },
      build(b, f, k) { const w = k.w, n = f.cols.length, g = 12, cw = (k.W - (n - 1) * g) / n, hh = 110, tones = [w.accent, "#f2f2f2", "#7a7a7a", rgba(w.accent, 0.55)], used = f.cols.map(() => 0), cells = f.cells || [], chh = Math.min(170, (k.H - hh - 30) / 3);
        f.cols.forEach((c, i) => { const x = i * (cw + g), hd = h("div", abs(x, 0, cw, hh, { borderRadius: "18px 18px 0 0", background: tones[i % 4], color: tones[i % 4] === "#f2f2f2" ? "#111" : "#fff", display: "grid", placeItems: "center", textAlign: "center", padding: "0 10px", fontFamily: w.font, fontWeight: 750, fontSize: Math.min(36, cw * 0.15) + "px" }), c);
          const col = h("div", abs(x, hh + 6, cw, k.H - hh - 6, { background: tones[i % 4], opacity: ".2", borderRadius: "0 0 18px 18px" })); b.append(col, hd); k.d.add(hd, "card-in", k.at + i * 0.08); k.d.add(col, "fade", k.at + i * 0.08); });
        cells.forEach(([ci, lab], j) => { const t = when(k, f, j, 0.6), nx = j < cells.length - 1 ? when(k, f, j + 1, 0.6) : k.to, x = ci * (cw + g), y = hh + 20 + used[ci]++ * (chh + 12), tone = tones[ci % 4];
          const el = h("div", abs(x + 10, y, cw - 20, chh, { borderRadius: "14px", background: tone, color: tone === "#f2f2f2" ? "#111" : "#fff", display: "grid", placeItems: "center", textAlign: "center", padding: "0 10px", fontFamily: w.display, fontWeight: 800, fontSize: Math.min(44, cw * 0.17) + "px", outline: "0px solid #fff" }), lab);
          b.append(el); k.d.add(el, "cell-fill", t); k.d.set(el, { outline: "6px solid #fff" }, t); k.d.set(el, { outline: "0px solid #fff" }, nx); }); } },

    "t-chart": { name: "T-chart", kind: "compare", sfx: "pop",
      when: "Always / never, do / don't: each item drops into its side as it is said.", fill: { left: "Always", right: "Never", items: [{ side: 0, text: "Hook first" }, { side: 1, text: "Long intros" }, { side: 0, text: "Captions" }, { side: 1, text: "Dead air" }] },
      build(b, f, k) { const w = k.w, top = 150, per = [0, 0], max = Math.max(1, ...[0, 1].map((s) => f.items.filter((x) => (x.side || 0) === s).length)), rh = Math.min(110, (k.H - top - 30) / max), half = k.W / 2, s = layer(k.W, k.H);
        const bg = h("div", abs(0, 0, k.W, k.H, glass(w, { background: "rgba(8,8,8,.78)" }))); b.append(bg, s); k.d.add(bg, "fade", k.at);
        [f.left, f.right].forEach((t, i) => { const el = h("div", abs(i * half, 24, half, 110, { display: "grid", placeItems: "center", fontFamily: w.display, fontWeight: 800, fontSize: "76px", color: i ? w.accent : w.text }), t); b.append(el); k.d.add(el, "word-in", k.at + i * 0.15); });
        const l1 = svg("path", { d: `M40 ${top - 10} L${k.W - 40} ${top - 10}`, stroke: "rgba(255,255,255,.35)", "stroke-width": 4 }), l2 = svg("path", { d: `M${half} ${top - 10} L${half} ${k.H - 30}`, stroke: "rgba(255,255,255,.35)", "stroke-width": 4 });
        s.append(l1, l2); k.d.draw(l1, k.at + 0.1, { dur: 0.35 }); k.d.draw(l2, k.at + 0.3, { dur: 0.35 });
        f.items.forEach((it, i) => { const sd = it.side ? 1 : 0, el = h("div", abs(sd * half + 40, top + 10 + per[sd]++ * rh, half - 80, rh, { display: "flex", alignItems: "center", justifyContent: "center", textAlign: "center", fontFamily: w.font, fontWeight: 650, fontSize: Math.min(48, rh * 0.42) + "px", color: sd ? w.muted : w.text }), it.text);
          b.append(el); k.d.add(el, "drop-in", when(k, f, i, 0.6)); }); } },

    "timestamp": { name: "Time stamp", kind: "title", sfx: "tick",
      when: "Vlogs and day-in-the-life: the day and time of each moment, top-left, changing with the scene.", fill: { items: ["DAY 1 · 07:42", "DAY 1 · 12:15", "DAY 2 · 20:03"] },
      build(b, f, k) { const w = k.w, n = f.items.length;
        f.items.forEach((it, i) => { const t = when(k, f, i, (k.to - k.at) / n), t2 = i < n - 1 ? when(k, f, i + 1, (k.to - k.at) / n) : k.to, tx = h("span", null, it);
          const el = h("div", abs(0, 0, k.W, k.H, { display: "flex", alignItems: "center", gap: "20px", fontFamily: '"Geist Mono", ui-monospace, Menlo, monospace', fontWeight: 600, fontSize: "46px", color: "#fff", textShadow: "0 3px 14px rgba(0,0,0,.6)", letterSpacing: ".04em" }), [h("span", { width: "22px", height: "22px", borderRadius: "50%", background: w.accent, boxShadow: `${GLOW.halo(w, 18, 0.45)}` }), tx]);
          b.append(el); k.d.win(el, t, t2); k.d.type(tx, it, t, 32); }); } },

    "waveform": { name: "Call → ranked clips", kind: "ui", sfx: "tick",
      when: "A long call, podcast or stream cut into its best moments: a playhead runs, the best parts get ranked.", fill: { title: "Full call in. Ranked clips out.", accent: "Ranked clips out.", clips: [{ pos: 0.22, label: "#2 The hook rule", len: "0:42" }, { pos: 0.55, label: "#1 Why no leads", len: "0:58" }, { pos: 0.8, label: "#3 One CTA", len: "0:31" }] },
      build(b, f, k) { const w = k.w, tt = h("div", abs(0, 0, k.W, 110, { textAlign: "center", fontFamily: w.display, fontWeight: 800, fontSize: Math.min(72, k.W / 22) + "px", letterSpacing: "-.02em", color: w.text }), withAccent(f.title, f.accent, w));
        b.append(tt); k.d.add(tt, "word-in", k.at);
        const ty = 150, th = Math.min(240, k.H * 0.3), tr = h("div", abs(0, ty, k.W, th, card(w, { overflow: "hidden" }))), N = 72, bw = (k.W - 60) / N, bars = []; b.append(tr); k.d.add(tr, "card-in", k.at);
        for (let i = 0; i < N; i++) { const bh = (0.25 + 0.75 * Math.abs(Math.sin(i * 0.7) * rnd(i, 3))) * (th - 60), br = h("div", abs(30 + i * bw + bw * 0.2, (th - bh) / 2, bw * 0.6, bh, { borderRadius: "4px", background: "rgba(255,255,255,.28)" })); tr.append(br); bars.push(br); k.d.add(br, "cell-fill", k.at + 0.15 + i * 0.008); }
        const ph = h("div", abs(30, ty - 14, 6, th + 28, { background: "#fff", borderRadius: "3px", boxShadow: lightWorld(w) ? "none" : "0 0 18px rgba(255,255,255,.6)", zIndex: "2" })); b.append(ph);
        const p0 = k.at + 0.6, pd = Math.max(1, k.to - k.at - 1.2), clips = f.clips || [], cw = Math.min(460, (k.W - (clips.length - 1) * 30) / Math.max(1, clips.length)), cy = ty + th + 50, cch = Math.min(170, k.H - cy);
        along(k, (t) => { const px = 30 + (k.W - 60) * clamp01((t - p0) / pd); ph.style.left = px + "px"; bars.forEach((br, i) => { br.style.background = 30 + i * bw < px ? "rgba(255,255,255,.85)" : "rgba(255,255,255,.28)"; }); });
        clips.forEach((c, i) => { const tc = p0 + c.pos * pd, x = 30 + (k.W - 60) * c.pos, pin = h("div", abs(x - 34, ty - 50, 68, 68, { borderRadius: "50%", background: w.accent, display: "grid", placeItems: "center", fontFamily: w.display, fontWeight: 800, fontSize: "32px", color: "#fff", boxShadow: `${GLOW.halo(w, 30, 0.45)}`, zIndex: "3" }), String(c.label || "").match(/#\d+/)?.[0] || String(i + 1));
          const cd = h("div", abs((k.W - (clips.length * cw + (clips.length - 1) * 30)) / 2 + i * (cw + 30), cy, cw, cch, card(w, { display: "flex", alignItems: "center", gap: "22px", padding: "0 24px", fontFamily: w.font })), [h("div", { flex: "none", width: cch * 0.45 + "px", height: cch * 0.7 + "px", borderRadius: "12px", background: "linear-gradient(160deg,#444,#161616)", border: `3px solid ${w.accent}` }), h("div", { minWidth: 0 }, [h("div", { fontWeight: 700, fontSize: Math.min(38, cw * 0.085) + "px", lineHeight: 1.15 }, String(c.label || "").replace(/#\d+\s*/, "")), h("div", { fontFamily: w.display, fontWeight: 800, color: w.accent, fontSize: "36px", marginTop: "6px" }, c.len || "")])]);
          b.append(pin, cd); k.d.add(pin, "accent-pop", tc); k.d.add(cd, "card-in", tc + 0.15); }); } },

    "video-card": { name: "Video with chapters", kind: "ui", sfx: "ding",
      when: "A long video and where it is going: the chapters fill, then the result arrives.", fill: { title: "How we book 12 calls a month", chapters: ["Hook", "Proof", "Offer"], toast: "New call booked · Tue 3 pm" },
      build(b, f, k) { const w = k.w, ch = f.chapters || [], vh = k.H - 190, el = h("div", abs(0, 0, k.W, vh, { borderRadius: w.radius + "px", overflow: "hidden", background: "linear-gradient(135deg,#3b3b3b,#121212)", border: `3px solid ${w.line}`, boxShadow: w.shadow }));
        el.append(h("div", abs(36, 30, k.W - 72, null, { fontFamily: w.font, fontWeight: 700, fontSize: "44px", color: "#fff" }), f.title || ""), h("div", abs(k.W / 2 - 70, vh / 2 - 70, 140, 140, { borderRadius: "50%", background: "rgba(255,255,255,.18)", display: "grid", placeItems: "center", fontSize: "60px", color: "#fff" }), "▶"));
        b.append(el); k.d.add(el, "card-in", k.at);
        const g = 14, sw = (k.W - (ch.length - 1) * g) / Math.max(1, ch.length), fills = [], s0 = k.at + 0.3, sd = Math.max(0.8, k.to - k.at - 1.3);
        ch.forEach((c, i) => { const x = i * (sw + g), tr = h("div", abs(x, vh + 40, sw, 18, { borderRadius: "9px", background: w.faint, overflow: "hidden" })), fl = h("div", { height: "100%", width: "0%", background: w.accent }), lb = h("div", abs(x, vh + 80, sw, 60, { fontFamily: w.font, fontWeight: 650, fontSize: "36px", color: w.muted }), c);
          tr.append(fl); b.append(tr, lb); fills.push([fl, lb]); k.d.add(tr, "fade", k.at + 0.1); k.d.add(lb, "fade", k.at + 0.1); });
        along(k, (t) => { const p = clamp01((t - s0) / sd) * ch.length; fills.forEach(([fl, lb], i) => { fl.style.width = clamp01(p - i) * 100 + "%"; lb.style.color = p > i && p <= i + 1 ? w.text : w.muted; }); });
        if (f.toast) { const tt = (f.times && f.times[0]) ?? k.to - 0.9, ts = h("div", abs(k.W - 640, vh - 160, 600, 120, glass(w, { background: "rgba(16,16,16,.9)", display: "flex", alignItems: "center", gap: "22px", padding: "0 26px", fontFamily: w.font, fontWeight: 650, fontSize: "38px" })), [tile(w, "✓", 72), f.toast]);
          b.append(ts); k.d.win(ts, tt); k.d.add(ts, "stack-push", tt); } } },

    "cycle": { name: "Cycle", kind: "compare", sfx: "pop",
      when: "A loop you repeat (post → read → fix → repeat): steps round a circle, the ring draws as they are said.", fill: { center: "30 days", items: ["Post", "Read the numbers", "Fix one thing", "Repeat"] },
      build(b, f, k) { const w = k.w, n = f.items.length, cx = k.W / 2, cy = k.H / 2, R = Math.min(k.W, k.H) / 2 - 110, nw = Math.min(360, k.W * 0.3), Rx = Math.max(R * 0.8, Math.min(k.W / 2 - nw / 2 - 10, R * 1.5)), s = layer(k.W, k.H), ring = svg("path", { d: `M${cx} ${cy - R} A${Rx} ${R} 0 1 1 ${cx} ${cy + R} A${Rx} ${R} 0 1 1 ${cx} ${cy - R}`, fill: "none", stroke: w.accent, "stroke-width": 8, "stroke-linecap": "round" });
        s.append(ring); b.append(s); const t1 = when(k, f, n - 1, 0.6); k.d.draw(ring, k.at + 0.1, { dur: Math.max(0.6, t1 - k.at) });
        const c = h("div", abs(cx - 260, cy - 80, 520, 160, { display: "grid", placeItems: "center", fontFamily: w.display, fontWeight: 800, fontSize: Math.min(88, Rx * 0.22) + "px", color: w.text, textAlign: "center" }), f.center || ""); b.append(c); k.d.add(c, "accent-pop", k.at);
        f.items.forEach((it, i) => { const a = -Math.PI / 2 + (i * 2 * Math.PI) / n, x = cx + Rx * Math.cos(a), y = cy + R * Math.sin(a);
          const el = h("div", abs(x - nw / 2, y - 55, nw, 110, glass(w, { background: "rgba(18,18,18,.92)", borderRadius: "55px", display: "grid", placeItems: "center", textAlign: "center", padding: "0 20px", fontFamily: w.font, fontWeight: 700, fontSize: "42px" })), it);
          b.append(el); k.d.add(el, "card-in", when(k, f, i, 0.6)); }); } },

    "card-rail": { name: "Tip rail", kind: "list", sfx: "tick",
      when: "Numbered tips or chapters: a rail of cards, the current one big and red, the rail slides on each new tip.", fill: { title: "5 TIPS", items: ["Hook first", "Cut the pauses", "Show proof", "One CTA", "Post daily"] },
      build(b, f, k) { const w = k.w, n = f.items.length, cw = Math.min(320, k.W / 4.2), chh = cw * 0.95, g = 34, cy = Math.max(150, (k.H - chh) / 2 + 50), ts = f.items.map((_, i) => when(k, f, i, 0.9)), els = [];
        const tt = h("div", abs(0, 0, k.W, 120, { textAlign: "center", fontFamily: w.display, fontWeight: 800, fontSize: "84px", color: w.accent }), f.title || ""); b.append(tt); k.d.add(tt, "word-in", k.at);
        f.items.forEach((it, i) => { const el = h("div", abs(0, cy, cw, chh, card(w, { padding: "26px", display: "flex", flexDirection: "column", justifyContent: "space-between", fontFamily: w.font, transformOrigin: "50% 50%" })));
          const nb = h("div", { fontFamily: w.display, fontWeight: 800, fontSize: cw * 0.34 + "px", lineHeight: 1, color: w.muted }, String(i + 1));
          el.append(nb, h("div", null, [h("div", { fontWeight: 700, fontSize: cw * 0.1 + "px", lineHeight: 1.15 }, it), h("div", { marginTop: "14px", height: "10px", width: "70%", borderRadius: "5px", background: w.faint })]));
          b.append(el); els.push([el, nb]); k.d.add(el, "fade", k.at + 0.1 + i * 0.05); });
        along(k, (t) => { let a = 0; for (let j = 1; j < n; j++) a += seg(t, ts[j] - 0.1, 0.4);
          els.forEach(([el, nb], i) => { const d = Math.abs(i - a), on = d < 0.5; el.style.left = k.W / 2 - cw / 2 + (i - a) * (cw + g) + "px"; el.style.scale = String(0.88 + 0.32 * clamp01(1 - d)); el.style.zIndex = String(10 - Math.round(d));
            el.style.borderColor = on ? w.accent : w.line; el.style.boxShadow = on ? `${GLOW.halo(w, 60, 0.16)}, ${w.shadow}` : w.shadow; nb.style.color = on ? w.accent : w.muted; }); }); } },

    "spotlight": { name: "One name lights up", kind: "title", sfx: "ding",
      when: "Standing out in a crowd: many grey pills, then one lights up with the name the line says.", fill: { title: "WHY THEY STOP SCROLLING", name: "YOUR NAME", n: 16 },
      build(b, f, k) { const w = k.w, n = f.n || 16, cx = k.W / 2, cy = k.H / 2 + 20, tOn = (f.times && f.times[0]) ?? k.at + 0.9, pills = [];
        const tt = h("div", abs(0, 0, k.W, 80, { textAlign: "center", fontFamily: w.font, fontWeight: 700, fontSize: "34px", letterSpacing: ".14em", color: w.accent }), f.title || ""); b.append(tt); k.d.add(tt, "fade", k.at);
        for (let i = 0; i < n; i++) { const pw = 130 + rnd(i, 2) * 170, x = 30 + rnd(i, 5) * (k.W - 60 - pw); let y = 110 + rnd(i, 9) * (k.H - 200); if (Math.abs(x + pw / 2 - cx) < 380 && Math.abs(y + 28 - cy) < 100) y = y < cy ? cy - 170 : cy + 110;
          const el = h("div", abs(x, y, pw, 56, { borderRadius: "28px", background: CH(w), opacity: ".75", filter: "blur(1.5px)" })); b.append(el); pills.push(el); k.d.add(el, "fade", k.at + 0.1 + i * 0.03); k.d.set(el, { opacity: ".3" }, tOn); }
        const nm = h("div", abs(cx - 300, cy - 60, 600, 120, { borderRadius: "60px", background: w.accent, display: "grid", placeItems: "center", fontFamily: w.display, fontWeight: 800, fontSize: "64px", color: "#fff", boxShadow: `${GLOW.halo(w, 90, 0.45)}` }), f.name);
        b.append(nm); k.d.add(nm, "accent-pop", tOn); } },

    "ear-words": { name: "Ear-to-ear words", kind: "title", sfx: "none",
      when: "Calm long-form talking: the sentence appears either side of the head, each word lit as it is said.", fill: { left: "There is a", right: "massive problem" },
      build(b, f, k) { const w = k.w, L = wordsOf(f.left), R = wordsOf(f.right), side = k.W * 0.4;
        const row = (x, just) => { const r = h("div", abs(x, 0, side, k.H, { display: "flex", alignItems: "center", justifyContent: just, gap: ".3em", flexWrap: "wrap", fontFamily: w.font, fontWeight: 650, fontSize: (f.size || 58) + "px", color: "#fff", textShadow: "0 4px 18px rgba(0,0,0,.55)" })); b.append(r); return r; };
        const lr = row(0, "flex-end"), rr = row(k.W - side, "flex-start");
        [...L, ...R].forEach((wd, i) => { const t = when(k, f, i, 0.3), sp = h("span", { color: "rgba(255,255,255,.4)" }, wd); (i < L.length ? lr : rr).append(sp); k.d.add(sp, "ear-word", t - 0.25); k.d.set(sp, { color: "#ffffff" }, t); }); } },
  });

  // ---- effects by niche + the process overlays (2026-11-01, data/refs/yanny/STUDY.md: a creator's 203-effect board
  // and her edited reels). Her ideas, AURAi's look: warm paper, warm black, the client accent, Geist / Bricolage, and
  // Instrument Serif italic for the ONE accent word (the owner: "learn, never copy designs"). Calm house motion: mask and
  // rise for type, settle-in / scale-in for cards, at most one overshoot a piece, never a whoosh.
  const SERIF = (w) => w.serif || '"Instrument Serif", Georgia, serif';
  const PAPER = "#f5efe6", INK = "#151312";
  // the paper / ink / beige the older pieces hard-wired, now read from the world (2026-11-08 port §1.1, §1.12): classic and paper keep
  // them; depth-dark swaps paper cards for the world's card + white type, and the beige stand-ins for DARK placeholder tiles (DE:149)
  const oldLook = (w) => !w || w.look === "classic" || w.look === "paper";
  const pap = (w) => (oldLook(w) ? (w && w.look === "paper" ? w.card : PAPER) : w.card);
  const ink = (w) => (oldLook(w) ? (w && w.look === "paper" ? w.text : INK) : w.text);
  const dk = (w, s) => ({ background: oldLook(w) && w.look !== "paper" ? "rgba(16,15,14,.86)" : (hex(w.card) ? rgba(w.card, 0.92) : w.card), border: `2px solid ${w.hair || "rgba(255,255,255,.12)"}`, borderRadius: "999px", boxShadow: w.shadowSm || "0 18px 48px rgba(0,0,0,.42)", color: w.look === "paper" ? w.text : "#fff", fontFamily: w.font, ...s });
  const ser = (w, txt, s) => h("span", { fontFamily: SERIF(w), fontStyle: "italic", fontWeight: 400, letterSpacing: "0", ...s }, txt);
  const caps = (w, txt, s) => h("div", { fontFamily: w.font, fontWeight: 700, fontSize: "26px", letterSpacing: ".16em", textTransform: "uppercase", ...s }, txt);
  const TONES = ["linear-gradient(155deg,#e2d6c6,#9b8670)", "linear-gradient(155deg,#cdbfb0,#5f5248)", "linear-gradient(155deg,#efe7dc,#b4a28e)", "linear-gradient(155deg,#bfae9c,#4a3f37)", "linear-gradient(155deg,#d8c9b6,#7a6655)", "linear-gradient(155deg,#e9dfd2,#8c7a69)"];
  const DARK_TONES = ["linear-gradient(135deg,#2a2a2a,#1b1b1b)", "linear-gradient(135deg,#262626,#171717)", "linear-gradient(135deg,#2e2c2a,#1c1b1a)", "linear-gradient(135deg,#242424,#141414)", "linear-gradient(135deg,#2b2a29,#191919)", "linear-gradient(135deg,#303030,#1d1d1d)"];
  /** the stand-in for a missing picture: dark in the default world, beige only in an explicit classic / paper look */
  const tones = (w) => (oldLook(w) ? TONES : DARK_TONES);
  const pic = (x, i, w) => (x && x.src ? `center/cover url("${x.src}")` : tones(w)[i % TONES.length]);
  // Burmese goes through capUnits (spaced phrases, a long one broken on syllable clusters); Latin keeps the exact old split
  const wordsOf = (s) => (isMy(s) ? capUnits(s) : String(s || "").split(" ").filter(Boolean));
  const accented = (wd, acc) => !!acc && [].concat(acc).some((a) => (isMy(wd) ? capUnits(a).includes(wd) || String(a).includes(wd) : String(a).split(" ").map((x) => x.toLowerCase()).includes(wd.replace(/[.,!?…:]+$/, "").toLowerCase())));
  const STAR = "M12 0C13 8 16 11 24 12C16 13 13 16 12 24C11 16 8 13 0 12C8 11 11 8 12 0Z";
  const star = (s, c) => { const g = svg("svg", { viewBox: "0 0 24 24", width: s, height: s }); g.append(svg("path", { d: STAR, fill: c })); g.style.position = "absolute"; g.style.overflow = "visible"; return g; };
  /** a line of words, each its own span, revealed one by one on its time (accent words in the italic serif) */
  function serifLine(b, w, f, k, o) {
    const line = h("div", { fontFamily: o.sans ? w.display : SERIF(w), fontStyle: o.sans ? "normal" : "italic", fontWeight: o.sans ? 800 : 400, fontSize: o.size + "px", lineHeight: o.lh || 1.02, letterSpacing: o.sans ? "-.03em" : "-.01em", color: o.color || w.text, textAlign: "center", textShadow: "0 8px 30px rgba(0,0,0,.45)" });
    o.words.forEach((wd, i, all) => { const acc = accented(wd, o.accent), sp = h("span", { display: "inline-block", marginRight: i < all.length - 1 ? ".22em" : 0, color: acc ? w.accent : undefined }, wd); line.append(sp); k.d.add(sp, o.move || "blur-reveal", (o.t0 ?? k.at) + (f.times && f.times[i] != null ? f.times[i] - k.at : i * (o.gap || 0.13))); });
    b.append(line); return line;
  }

  Object.assign(P, {
    // -- titles & captions ------------------------------------------------------------------------------------------
    "serif-title": { name: "Serif title + kicker", kind: "title", sfx: "none",
      when: "The opening title: a small kicker, then two lines in the italic serif, word by word, gone before the first point.", fill: { kicker: "EDITED BY AURAi", text: "Every reel in your own voice", accent: "voice" },
      build(b, f, k) { const w = k.w; Object.assign(b.style, { display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", gap: "18px" });
        const kk = caps(w, f.kicker || "", { color: "#fff", display: "flex", alignItems: "center", gap: "14px" }); kk.prepend(h("span", { width: "12px", height: "12px", borderRadius: "50%", background: w.accent })); b.append(kk); k.d.add(kk, "wipe-in", k.at);
        const ln = serifLine(b, w, f, k, { words: wordsOf(f.text), accent: f.accent, size: f.size || 124, t0: k.at + 0.2 }); ln.style.maxWidth = k.W + "px";
        k.d.add(b, "fade-out", Math.max(k.at + 1.2, k.to - 0.45)); } },

    "headline-pair": { name: "Bold line over serif", kind: "title", sfx: "none",
      when: "A list hook or a label: one bold line, the word it is about under it in the italic serif ('5 songs / worth saving').", fill: { top: "5 SONGS", bottom: "worth saving" },
      build(b, f, k) { const w = k.w; Object.assign(b.style, { display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center" });
        const t = h("div", { fontFamily: w.display, fontWeight: 800, fontSize: (f.size || 150) + "px", lineHeight: 0.95, letterSpacing: "-.035em", color: w.text, textShadow: "0 8px 30px rgba(0,0,0,.4)" }, f.top);
        const s = ser(w, f.bottom, { display: "block", fontSize: (f.size || 150) * 0.82 + "px", lineHeight: 0.95, color: w.accent, marginTop: "-6px", textShadow: "0 8px 30px rgba(0,0,0,.4)" });
        b.append(t, s); k.d.add(t, "mask-up", k.at); k.d.add(s, "word-rise", (f.times && f.times[0]) ?? k.at + 0.45); } },

    "signature-title": { name: "Signature title + swash", kind: "title", sfx: "none",
      when: "A series opener or a brand line: one big serif word, a pen swash drawn under it, a small line below.", fill: { kicker: "PART ONE", word: "Yours", line: "every reel looks like you" },
      build(b, f, k) { const w = k.w; Object.assign(b.style, { display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", gap: "6px" });
        const kk = caps(w, f.kicker || "", { color: w.muted, fontSize: "24px" }), wd = ser(w, f.word, { position: "relative", display: "inline-block", fontSize: (f.size || 230) + "px", lineHeight: 0.95, color: w.text, textShadow: "0 10px 40px rgba(0,0,0,.4)" });
        const ln = h("div", { fontFamily: w.font, fontWeight: 600, fontSize: "40px", color: w.text, opacity: ".9" }, f.line || "");
        b.append(kk, wd, ln); k.d.add(kk, "fade", k.at); k.d.add(wd, "mask-up", k.at + 0.15); k.d.add(ln, "word-rise", k.at + 0.6);
        // one pen stroke under the word (house rule: no sparkles or particles standing in for an idea)
        const sw = svg("svg", { viewBox: "0 0 300 30", preserveAspectRatio: "none" }); Object.assign(sw.style, { position: "absolute", left: "4%", bottom: "-4%", width: "92%", height: "0.16em", overflow: "visible" });
        const pth = svg("path", { d: "M6 22 C 70 6, 190 4, 294 14", fill: "none", stroke: w.accent, "stroke-width": 5, "stroke-linecap": "round" }); sw.append(pth); wd.append(sw);
        k.d.draw(pth, k.at + 0.55, { dur: 0.6 }); } },

    "serif-caption": { name: "Spoken-word captions", kind: "title", sfx: "none", accent: "#ff3b24",
      when: "Captions on the chest that keep time with the voice: each word appears the moment it is said, 2–3 words a phrase on a fixed line, one key word in the accent. (Old mode: f.words = one word at a time.)",
      fill: { phrases: [{ text: "A good first touch" }, { text: "makes the next step" }, { text: "easy" }], key: "touch" },
      fillMy: { phrases: [{ text: "ပထမ touch ကောင်းရင်" }, { text: "နောက်တစ်ဆင့်" }, { text: "လွယ်သွားပါတယ်" }], key: "touch" },
      recipe: { pattern: "spoken-word captions", from: "rossaxbt-3085b7 + samaote-5e2fc2 (each word types on the moment it is spoken; one accent word)",
        timing: "per-PHRASE word timing: the voice is split at pauses ≥ 100 ms and each word's time comes from its own phrase (f.times per unit, or phrases[i].times), so no word is late · each word CUTS on at its time (captions never fade or slide) · the phrase cuts off 0.04 s before the next phrase · hidden words keep their room, so a line never reflows",
        layers: "the take · one line per phrase", type: "Geist 700, 78 px; the key word in the italic serif ×1.16 (Burmese: heavier weight, ~2/3 size, line height ≥ 1.45)",
        colour: "white words with a soft shadow, the ONE key word in the accent", variations: ["2 or 3 words a phrase (f.per)", "key word: serif italic accent (default) or same face in the accent", "Burmese units: spaced phrases, a long one split on SYLLABLE CLUSTERS (AuraKit.mySyl), never on code points"] },
      build(b, f, k) { if (!f.words && (f.text || f.phrases)) return spokenCaption(b, f, k);
        const w = k.w, n = f.words.length, gap = f.gap || Math.min(0.42, (k.to - k.at) / (n + 1));
        f.words.forEach((wd, i) => { const t = f.times ? f.times[i] : k.at + i * gap, t2 = f.times ? (f.times[i + 1] ?? k.to) : i < n - 1 ? t + gap : k.to, acc = accented(wd, f.accent);
          const el = h("div", abs(0, 0, k.W, k.H, { display: "flex", alignItems: "center", justifyContent: "center", color: acc ? w.accent : "#fff", textShadow: acc ? `${GLOW.halo(w, 26, 0.35)}, 0 4px 18px rgba(0,0,0,.55)` : "0 4px 18px rgba(0,0,0,.55)" }),
            acc ? ser(w, wd, { fontSize: (f.size || 76) * 1.18 + "px" }) : h("span", { fontFamily: w.font, fontWeight: 600, fontSize: (f.size || 76) + "px", letterSpacing: "-.01em" }, wd));
          b.append(el); k.d.win(el, t, t2); k.d.add(el, acc ? "blur-reveal" : "word-in", t); }); } },

    // -- show the process ----------------------------------------------------------------------------------------------
    "zoom-frame": { name: "Zoom brackets", kind: "ui", sfx: "none",
      when: "A punch-in you want people to notice: four corner brackets close in and a small pill counts the zoom. Pair it with a camera push.", fill: { from: 1, to: 1.4 },
      build(b, f, k) { const w = k.w, A = 96, T = 8, br = [];
        [[0, 0], [1, 0], [0, 1], [1, 1]].forEach(([r, d]) => { const c = h("div", { position: "absolute", width: A + "px", height: A + "px", borderColor: "#fff", borderStyle: "solid", borderWidth: `${d ? 0 : T}px ${r ? T : 0}px ${d ? T : 0}px ${r ? 0 : T}px`, borderRadius: `${!r && !d ? 22 : 0}px ${r && !d ? 22 : 0}px ${r && d ? 22 : 0}px ${!r && d ? 22 : 0}px`, filter: "drop-shadow(0 2px 8px rgba(0,0,0,.35))" }); b.append(c); br.push([c, r, d]); k.d.add(c, "fade", k.at); });
        const pill = h("div", abs(k.W / 2 - 170, 150, 340, 84, dk(w, { display: "flex", alignItems: "center", justifyContent: "center", gap: "16px", fontWeight: 650, fontSize: "38px" })));
        const lens = svg("svg", { viewBox: "0 0 24 24", width: 34, height: 34 }); lens.append(svg("circle", { cx: 10, cy: 10, r: 6.5, fill: "none", stroke: "#fff", "stroke-width": 2.4 }), svg("path", { d: "M15 15 L21 21", stroke: "#fff", "stroke-width": 2.6, "stroke-linecap": "round" }));
        const v = h("span", { fontFamily: w.display, fontWeight: 800, color: w.accent }, "×" + Number(f.from || 1).toFixed(1)); pill.append(lens, h("span", null, "zoom"), v); b.append(pill); k.d.add(pill, "settle-in", k.at + 0.1);
        k.d.count(v, Number(f.from || 1), Number(f.to || 1.4), k.at + 0.35, { fmt: (x) => "×" + x.toFixed(1), dur: 0.9 });
        along(k, (t) => { const p = seg(t, k.at, 0.9, "power3.out"), m = 40 + 70 * p; br.forEach(([c, r, d]) => { c.style.left = (r ? k.W - A - m : m) + "px"; c.style.top = (d ? k.H - A - m * 1.6 - 120 : m * 1.6 + 60) + "px"; }); }); } },

    "label-box": { name: "Dashed label box", kind: "ui", sfx: "none", demoCaption: "every word on time",
      when: "Naming a part of the frame while you talk about it: a dashed box draws round the captions (or any zone) with a small tag.", fill: { label: "SUBTITLES", box: [90, 1110, 900, 250] },
      build(b, f, k) { const w = k.w, [x, y, bw, bh] = f.box || [90, 1110, 900, 250], s = layer(k.W, k.H); b.append(s);
        const r = svg("rect", { x: x + 2, y: y + 2, width: bw - 4, height: bh - 4, rx: 30, fill: "rgba(255,255,255,.04)", stroke: "rgba(255,255,255,.85)", "stroke-width": 4, "stroke-dasharray": "16 12" }); s.append(r);
        const wrap = h("div", abs(x, y, bw, bh, { overflow: "hidden" })); s.remove(); wrap.append(s); s.style.left = -x + "px"; s.style.top = -y + "px"; b.append(wrap); k.d.add(wrap, "wipe-in", k.at, { dur: 0.6 });
        const tg = caps(w, f.label, { position: "absolute", left: x + 28 + "px", top: y - 26 + "px", padding: "10px 18px", borderRadius: "12px", background: w.accent, color: "#fff", boxShadow: `0 8px 24px ${rgba(w.accent, 0.35)}` }); b.append(tg); k.d.add(tg, "drop-in", k.at + 0.25); } },

    "sound-pill": { name: "Sound pill", kind: "ui", sfx: "none",
      when: "Calling out a sound or the music: a slim pill at the bottom with a turning record and a live waveform.", fill: { label: "SOUND FX", y: 1330 },
      build(b, f, k) { const w = k.w, y = f.y ?? 1330, ph = 150, el = h("div", abs(60, y, k.W - 120, ph, dk(w, { borderRadius: "40px", display: "flex", alignItems: "center", gap: "34px", padding: "0 34px" })));
        const disc = h("div", { flex: "none", width: "96px", height: "96px", borderRadius: "50%", background: `radial-gradient(circle, ${w.accent} 0 17%, #111 18% 22%, transparent 23%), repeating-radial-gradient(circle, #1d1b1a 0 3px, #2a2725 3px 6px)`, border: "2px solid rgba(255,255,255,.2)" });
        const wave = h("div", { flex: "1", height: "84px", display: "flex", alignItems: "center", gap: "7px" }), bars = [];
        for (let i = 0; i < 40; i++) { const br = h("i", { flex: "1", borderRadius: "6px", background: i % 7 === 3 ? "#fff" : w.accent, height: "20%", opacity: ".9" }); wave.append(br); bars.push(br); }
        el.append(disc, wave); b.append(el); k.d.add(el, "settle-in", k.at);
        const tg = caps(w, f.label, { position: "absolute", right: "96px", top: y - 24 + "px", padding: "9px 16px", borderRadius: "12px", background: w.accent, color: "#fff", fontSize: "24px" }); b.append(tg); k.d.add(tg, "drop-in", k.at + 0.2);
        along(k, (t) => { const on = clamp01((t - k.at - 0.2) / 0.4); disc.style.rotate = (t - k.at) * 140 + "deg"; bars.forEach((br, i) => { br.style.height = 14 + on * 86 * Math.abs(Math.sin(i * 0.9 + t * 7) * (0.35 + 0.65 * rnd(i, 4))) + "%"; }); }); } },

    "timeline": { name: "Cut timeline", kind: "ui", sfx: "tick",
      when: "Showing the silences and slips being cut: clip blocks on a slim track, the bad parts hatch, then close up.", fill: { app: "AURAi", file: "raw_take.mov", clips: [1.1, 0.5, 1.3, 0.45, 0.9, 0.5, 1], cut: [1, 3, 5], saved: 4.2 },
      build(b, f, k) { const w = k.w, el = h("div", abs(0, 0, k.W, 168, dk(w, { borderRadius: "34px", padding: "24px 30px" }))), cl = f.clips || [1, 0.5, 1, 0.5, 1], cut = new Set(f.cut || [1, 3]);
        const sv = h("span", { fontFamily: w.display, fontWeight: 800, color: w.accent }, "−0.0 s");
        el.append(h("div", { display: "flex", alignItems: "center", gap: "14px", fontWeight: 600, fontSize: "30px" }, [h("span", { width: "22px", height: "22px", borderRadius: "6px", background: w.accent }), h("span", null, `${f.app || "AURAi"} · ${f.file || ""}`), h("span", { marginLeft: "auto" }, sv)]));
        const tr = h("div", { marginTop: "22px", height: "58px", display: "flex", gap: "8px" }), tot = cl.reduce((a, x) => a + x, 0), blocks = [];
        cl.forEach((x, i) => { const bad = cut.has(i), bl = h("div", { flex: "none", width: (x / tot) * 100 + "%", height: "100%", borderRadius: "12px", background: bad ? `repeating-linear-gradient(-45deg, ${rgba(w.accent, 0.5)} 0 8px, rgba(255,255,255,.08) 8px 16px)` : "rgba(255,255,255,.88)", border: bad ? "2px dashed rgba(255,255,255,.45)" : "none", boxSizing: "border-box" }); tr.append(bl); blocks.push([bl, x, bad]); });
        el.append(tr); b.append(el); k.d.add(el, "settle-in", k.at); blocks.forEach(([bl], i) => k.d.add(bl, "cell-fill", k.at + 0.2 + i * 0.05));
        const order = blocks.filter((x) => x[2]), t0 = (f.times && f.times[0]) ?? k.at + 0.9, gap = 0.4, per = Number(f.saved || 4) / Math.max(1, order.length);
        along(k, (t) => { let s = 0; order.forEach(([bl, x], j) => { const p = seg(t, t0 + j * gap, 0.35, "power3.inOut"); s += per * p; bl.style.width = (x / tot) * 100 * (1 - p) + "%"; bl.style.opacity = String(1 - p); bl.style.marginLeft = -8 * p + "px"; }); sv.textContent = "−" + s.toFixed(1) + " s"; }); } },

    "upload": { name: "Upload bar", kind: "ui", sfx: "tick",
      when: "Your raw take going in: a file card drops into a slim upload bar that fills to 100 % and ticks.", fill: { file: "raw_take.mov" },
      build(b, f, k) { const w = k.w, el = h("div", abs(0, 40, k.W, 132, dk(w, { borderRadius: "34px", padding: "26px 32px" }))), pct = h("span", { fontFamily: w.display, fontWeight: 800 }, "0%");
        const ic = h("span", { position: "relative", width: "36px", height: "36px", display: "inline-grid", placeItems: "center" }), arr = h("span", { fontSize: "34px", fontWeight: 800, lineHeight: 1 }, "↑"), ok = h("span", abs(0, 0, 36, 36, { borderRadius: "50%", background: w.accent, display: "grid", placeItems: "center", fontSize: "22px", fontWeight: 800 }), "✓"); ic.append(arr, ok);
        el.append(h("div", { display: "flex", alignItems: "center", gap: "16px", fontWeight: 650, fontSize: "34px" }, [ic, h("span", null, f.file || "raw_take.mov"), h("span", { marginLeft: "auto" }, pct)]));
        const track = h("div", { marginTop: "20px", height: "12px", borderRadius: "6px", background: "rgba(255,255,255,.14)", overflow: "hidden" }), bar = h("div", { width: "0%", height: "100%", borderRadius: "6px", background: w.accent }); track.append(bar); el.append(track);
        const th = h("div", abs(k.W - 190, 200, 112, 200, { borderRadius: "18px", border: "4px solid #fff", background: tones(w)[1], boxShadow: "0 18px 40px rgba(0,0,0,.45)" }), h("div", { position: "absolute", inset: "0", display: "grid", placeItems: "center", color: "#fff", fontSize: "42px" }, "▶"));
        b.append(el, th); k.d.add(el, "settle-in", k.at); const t0 = k.at + 0.5, dur = Math.max(1, k.to - k.at - 1.4), done = t0 + dur;
        along(k, (t) => { const a = seg(t, k.at + 0.1, 0.55, "power3.in"); th.style.translate = `${-40 * a}px ${-170 * a}px`; th.style.scale = String(1 - 0.75 * a); th.style.rotate = 6 - 14 * a + "deg"; th.style.opacity = String(t < k.at + 0.1 ? 0 : 1 - seg(t, k.at + 0.55, 0.12, "none")); });
        k.d.fn(t0, dur, "power2.inOut", (p) => { bar.style.width = p * 100 + "%"; pct.textContent = Math.round(p * 100) + "%"; });
        k.d.set(ok, { opacity: "0" }, 0); k.d.add(ok, "tick", done); k.d.set(arr, { opacity: "0" }, done); } },

    "time-saved": { name: "Hours → minutes bar", kind: "number", sfx: "counter",
      when: "Time saved: a full bar labelled in hours shrinks to a sliver in minutes ('one reel 6.0 h → 5 min').", fill: { label: "one reel", from: 6, unit: "h", to: "5 min" },
      build(b, f, k) { const w = k.w, el = h("div", abs(0, 40, k.W, 132, dk(w, { borderRadius: "34px", padding: "26px 32px" }))), v = h("span", { fontFamily: w.display, fontWeight: 800 }, `${Number(f.from).toFixed(1)} ${f.unit || "h"}`);
        el.append(h("div", { display: "flex", alignItems: "center", fontWeight: 650, fontSize: "34px" }, [h("span", null, f.label || ""), h("span", { marginLeft: "auto" }, v)]));
        const track = h("div", { marginTop: "20px", height: "12px", borderRadius: "6px", background: "rgba(255,255,255,.14)", overflow: "hidden" }), bar = h("div", { width: "100%", height: "100%", borderRadius: "6px", background: w.accent }); track.append(bar); el.append(track);
        b.append(el); k.d.add(el, "settle-in", k.at); const t0 = (f.times && f.times[0]) ?? k.at + 1;
        k.d.fn(t0, 0.9, "power3.inOut", (p) => { bar.style.width = 100 - 96 * p + "%"; v.textContent = p < 0.92 ? `${(Number(f.from) * (1 - p) + 0.1 * p).toFixed(1)} ${f.unit || "h"}` : f.to; v.style.color = p >= 0.92 ? w.accent : "#fff"; }); } },

    "fillers": { name: "Filler words struck out", kind: "ui", sfx: "none",
      when: "Showing the ums and uhs being removed: the filler words float up round the head, get struck through and fade.", fill: { words: ["um", "uh", "like", "so…"] },
      build(b, f, k) { const w = k.w, spots = [[0.04, 0.12], [0.8, 0.02], [0.4, 0.42], [0.86, 0.5], [0.12, 0.64], [0.6, 0.12]];
        f.words.forEach((wd, i) => { const [sx, sy] = spots[i % spots.length], t = when(k, f, i, 0.28), ts = (f.strike && f.strike[i]) ?? k.at + 1.3 + i * 0.22;
          const el = h("div", abs(sx * (k.W - 200), sy * (k.H - 90), null, 84, dk(w, { width: "auto", padding: "0 30px", display: "flex", alignItems: "center", fontWeight: 650, fontSize: "40px", whiteSpace: "nowrap" })));
          const tx = h("span", { position: "relative" }, wd), ln = h("span", { position: "absolute", left: "-6%", top: "52%", height: "5px", width: "0%", borderRadius: "3px", background: w.accent }); tx.append(ln); el.append(tx); b.append(el);
          k.d.add(el, "fade", t); k.d.add(el, "fade-out", ts + 0.55); k.d.fn(ts, 0.25, "power3.out", (p) => { ln.style.width = p * 112 + "%"; });
          along(k, (tt) => { el.style.translate = `0 ${-26 * clamp01((tt - t) / 2.4)}px`; }); }); } },

    "paper-note": { name: "Tilted paper note", kind: "title", sfx: "paper",
      when: "A side note on the edit or the idea ('kept that pause, it sets up the point'), on a small tilted paper card.", fill: { kicker: "KEPT ✓", text: "that pause, it sets up the", accent: "point" },
      build(b, f, k) { const w = k.w, nw = Math.min(k.W * 0.72, 680), el = h("div", abs(k.W - nw - 10, 20, nw, null, { background: PAPER, color: INK, borderRadius: "10px", padding: "28px 36px 32px", boxShadow: "0 22px 50px rgba(0,0,0,.4)", rotate: (f.tilt ?? 3) + "deg" }));
        const tape = h("div", abs(nw / 2 - 70, -18, 140, 38, { background: "rgba(255,255,255,.55)", rotate: "-4deg", borderRadius: "4px" })), acc = ser(w, f.accent || "", { color: w.accent });
        el.append(tape, caps(w, f.kicker || "", { fontSize: "22px", color: w.accent, marginBottom: "10px" }), h("div", { fontFamily: SERIF(w), fontStyle: "italic", fontSize: (f.size || 60) + "px", lineHeight: 1.04 }, [f.text + " ", acc]));
        b.append(el); k.d.add(el, "settle-in", k.at); k.d.add(acc, "ink-in", (f.times && f.times[0]) ?? k.at + 0.9); } },

    "pinned": { name: "Pinned comment", kind: "proof", sfx: "ping",
      when: "The end card: a pinned comment that tells people what to comment or where the full version is.", fill: { user: "yourname", text: "comment EDIT and I'll send the system ↓" },
      build(b, f, k) { const w = k.w, el = h("div", abs(0, 30, k.W, null, dk(w, { borderRadius: "34px", padding: "28px 32px", display: "flex", gap: "24px", alignItems: "flex-start" })));
        const av = h("div", { flex: "none", width: "92px", height: "92px", borderRadius: "50%", background: `linear-gradient(150deg, ${w.accent}, #2a1a16)`, display: "grid", placeItems: "center", fontFamily: w.display, fontWeight: 800, fontSize: "42px" }, String(f.user || "y")[0].toUpperCase());
        const heart = svg("svg", { viewBox: "0 0 24 24", width: 44, height: 44 }), hp = svg("path", { d: "M12 21s-7.5-4.6-9.3-9.2C1.4 8.4 3.6 5 7 5c2 0 3.6 1.1 5 3 1.4-1.9 3-3 5-3 3.4 0 5.6 3.4 4.3 6.8C19.5 16.4 12 21 12 21z", fill: "none", stroke: "#fff", "stroke-width": 1.8 }); heart.append(hp);
        el.append(av, h("div", { flex: "1", minWidth: 0 }, [h("div", { fontSize: "26px", fontWeight: 600, color: "rgba(255,255,255,.6)", marginBottom: "6px" }, [h("span", { color: w.accent }, "● "), `Pinned by ${f.user}`]), h("div", { fontSize: "40px", fontWeight: 500, lineHeight: 1.22 }, [h("b", { fontWeight: 750 }, f.user + " "), f.text])]), heart);
        b.append(el); k.d.add(el, "settle-in", k.at); k.d.set(hp, { fill: w.accent, stroke: w.accent }, k.at + 1); k.d.add(heart, "tick", k.at + 1); } },

    "status-pill": { name: "Status pill", kind: "ui", sfx: "none",
      when: "One short status while you talk ('handles the rest', 'rendering'): a small pill at the top with a turning mark.", fill: { text: "handles the rest" },
      build(b, f, k) { const w = k.w, el = h("div", abs(k.W / 2 - 260, 60, 520, 96, dk(w, { display: "flex", alignItems: "center", justifyContent: "center", gap: "18px", fontWeight: 650, fontSize: "38px" })));
        const mk = star(40, w.accent); mk.style.position = "relative"; el.append(mk, h("span", null, f.text)); b.append(el); k.d.add(el, "scale-in", k.at);
        along(k, (t) => { mk.style.rotate = (t - k.at) * 60 + "deg"; }); } },

    // -- coaches & experts ---------------------------------------------------------------------------------------------
    "framework": { name: "Framework diagram", kind: "compare", sfx: "pop",
      when: "Your method in 3–4 named parts: labelled boxes draw themselves and link up, one as you name it; the last one fills.", fill: { items: ["Attract", "Teach", "Trust", "Sell"] },
      build(b, f, k) { const w = k.w, n = Math.min(4, f.items.length), s = layer(k.W, k.H), bw = Math.min(380, k.W * 0.4), bh = Math.min(170, k.H * 0.28), gx = k.W - 2 * bw, gy = Math.max(60, k.H - 2 * bh - 40);
        const pos = [[0, 0], [bw + gx, 0], [bw + gx, bh + gy], [0, bh + gy]].map(([x, y]) => [x, y + (k.H - (2 * bh + gy)) / 2]); b.append(s);
        f.items.slice(0, n).forEach((it, i) => { const [x, y] = pos[i], t = when(k, f, i, 0.6), last = i === n - 1;
          const r = svg("rect", { x: x + 3, y: y + 3, width: bw - 6, height: bh - 6, rx: 26, fill: "none", stroke: last ? w.accent : "rgba(255,255,255,.85)", "stroke-width": 5 }); s.append(r); k.d.draw(r, t - 0.15, { dur: 0.45 });
          const lb = h("div", abs(x, y, bw, bh, { display: "grid", placeItems: "center", borderRadius: "26px", fontFamily: w.display, fontWeight: 800, fontSize: Math.min(54, bw * 0.15) + "px", letterSpacing: "-.01em", color: w.text })), tx = h("span", null, it); lb.append(tx); b.append(lb); k.d.add(tx, "word-rise", t + 0.1);
          if (last) k.d.set(lb, { background: w.accent }, t + 0.35);
          if (i) { const [px, py] = pos[i - 1], a = [px + bw / 2, py + bh / 2], c = [x + bw / 2, y + bh / 2], hz = py === y, p0 = hz ? [Math.min(a[0], c[0]) + bw / 2, y + bh / 2] : [x + bw / 2, Math.min(a[1], c[1]) + bh / 2], p1 = hz ? [Math.max(a[0], c[0]) - bw / 2, y + bh / 2] : [x + bw / 2, Math.max(a[1], c[1]) - bh / 2];
            const from = a[0] > c[0] || a[1] > c[1] ? p1 : p0, to = from === p1 ? p0 : p1, ln = svg("path", { d: `M${from[0]} ${from[1]} L${to[0]} ${to[1]}`, stroke: "rgba(255,255,255,.55)", "stroke-width": 5, "stroke-linecap": "round", fill: "none" }), dt = svg("circle", { r: 9, fill: w.accent, cx: from[0], cy: from[1] });
            s.append(ln, dt); k.d.draw(ln, t - 0.4, { dot: dt, dur: 0.3 }); } }); } },

    "step-ladder": { name: "Step ladder", kind: "list", sfx: "tick",
      when: "Levels or stages from bottom to top (audience → content → offer → sales): a dot climbs one rung as each is said.", fill: { items: ["Audience", "Content", "Offer", "Sales"] },
      build(b, f, k) { const w = k.w, n = f.items.length, s = layer(k.W, k.H), lx = 24, rx = lx + Math.min(150, k.W * 0.3), top = 40, bot = k.H - 40, gap = (bot - top) / n, ys = f.items.map((_, i) => bot - (i + 0.5) * gap); b.append(s);
        [lx, rx].forEach((x, j) => { const p = svg("path", { d: `M${x} ${bot} L${x} ${top}`, stroke: "rgba(255,255,255,.9)", "stroke-width": 7, "stroke-linecap": "round" }); s.append(p); k.d.draw(p, k.at + j * 0.1, { dur: 0.5 }); });
        const ts = f.items.map((_, i) => when(k, f, i, 0.55) + 0.2);
        f.items.forEach((it, i) => { const r = svg("path", { d: `M${lx} ${ys[i]} L${rx} ${ys[i]}`, stroke: "rgba(255,255,255,.75)", "stroke-width": 6, "stroke-linecap": "round" }); s.append(r); k.d.draw(r, k.at + 0.3 + i * 0.08, { dur: 0.3 });
          const lb = h("div", abs(rx + 26, ys[i] - 34, k.W - rx - 26, 68, { display: "flex", alignItems: "center", fontFamily: w.font, fontWeight: 650, fontSize: Math.min(48, gap * 0.4, (k.W - rx - 26) / 5) + "px", color: "rgba(255,255,255,.55)", textShadow: "0 3px 12px rgba(0,0,0,.6)", whiteSpace: "nowrap" }), it);
          b.append(lb); k.d.add(lb, "row-in", ts[i] - 0.1); k.d.set(lb, { color: "#ffffff" }, ts[i]); });
        const dot = svg("circle", { r: 18, fill: w.accent, cx: (lx + rx) / 2, cy: bot + 40 }); dot.style.filter = `drop-shadow(${GLOW.halo(w, 14, 0.45)})`; s.append(dot);
        along(k, (t) => { let y = bot + 30; ts.forEach((tt, i) => { const p = seg(t, tt - 0.35, 0.35, "power3.inOut"); if (p > 0) y = (i ? ys[i - 1] : bot + 30) + (ys[i] - (i ? ys[i - 1] : bot + 30)) * p; }); dot.setAttribute("cy", y); dot.style.opacity = t < ts[0] - 0.4 ? "0" : "1"; }); } },

    "credential": { name: "Credential badge", kind: "proof", sfx: "pop",
      when: "Who you are, once, early: a small badge with your name and one proof line, a second proof line slides in under it.", fill: { name: "Your Name", line: "Coach · 8 years", proof: ["2,000+ clients coached", "Certified trainer"] },
      build(b, f, k) { const w = k.w, el = h("div", abs(0, 0, null, null, dk(w, { width: "auto", display: "flex", alignItems: "center", gap: "22px", padding: "18px 36px 18px 18px" })));
        const av = h("div", { flex: "none", width: "92px", height: "92px", borderRadius: "50%", background: w.accent, display: "grid", placeItems: "center" }); const st = star(46, "#fff"); st.style.position = "relative"; av.append(st);
        el.append(av, h("div", null, [h("div", { fontFamily: w.display, fontWeight: 800, fontSize: "44px", lineHeight: 1.05 }, f.name), h("div", { fontWeight: 550, fontSize: "30px", color: "rgba(255,255,255,.66)", marginTop: "4px" }, f.line || "")]));
        b.append(el); k.d.add(el, "scale-in", k.at); k.d.add(av, "tick", k.at + 0.25);
        (f.proof || []).forEach((p, i) => { const r = h("div", abs(24, 150 + i * 70, null, 58, { width: "auto", display: "flex", alignItems: "center", gap: "14px", fontFamily: w.font, fontWeight: 650, fontSize: "34px", color: "#fff", textShadow: "0 3px 12px rgba(0,0,0,.6)", whiteSpace: "nowrap" }), [h("span", { width: "12px", height: "12px", borderRadius: "50%", background: w.accent }), p]); b.append(r); k.d.add(r, "row-in", when(k, f, i, 0.45) + 0.5); }); } },

    "testimonial": { name: "Testimonial card", kind: "proof", sfx: "pop",
      when: "A client's words: a clean card with the quote, their name and the result as a tag.", fill: { quote: "I landed 2 clients in my first month.", name: "Lisa M.", result: "+2 clients" },
      build(b, f, k) { const w = k.w, el = h("div", abs(0, 0, k.W, null, { background: pap(w), color: ink(w), borderRadius: "34px", padding: "40px 44px 36px", boxShadow: "0 24px 60px rgba(0,0,0,.42)", fontFamily: w.font }));
        const qm = svg("svg", { width: 66, height: 46, viewBox: "0 0 66 46" }); qm.style.display = "block"; qm.style.marginBottom = "14px";
        [0, 34].forEach((ox) => { qm.append(svg("circle", { cx: ox + 14, cy: 32, r: 13, fill: w.accent }), svg("path", { d: `M${ox + 3} 30 C${ox + 3} 15 ${ox + 12} 6 ${ox + 26} 3`, fill: "none", stroke: w.accent, "stroke-width": 7, "stroke-linecap": "round" })); });
        const q = h("div", { position: "relative", fontSize: (f.size || 52) + "px", fontWeight: 600, lineHeight: 1.18, letterSpacing: "-.01em" }, [qm, f.quote]);
        const chip = h("div", { marginLeft: "auto", padding: "12px 24px", borderRadius: "999px", background: w.accent, color: "#fff", fontWeight: 750, fontSize: "32px" }, f.result || "");
        el.append(q, h("div", { display: "flex", alignItems: "center", gap: "18px", marginTop: "28px" }, [h("div", { width: "64px", height: "64px", borderRadius: "50%", background: tones(w)[3] }), h("div", { fontWeight: 700, fontSize: "34px" }, f.name), chip]));
        b.append(el); k.d.add(el, "settle-in", k.at); k.d.add(chip, "land", (f.times && f.times[0]) ?? k.at + 0.8); } },

    "lesson-slide": { name: "Lesson slide", kind: "list", sfx: "paper",
      when: "Teaching one point: a clean slide fills the screen (lesson number, title, 2–3 bullets) and your face sits small in a circle.", fill: { kicker: "LESSON 2", title: "Price your offer", items: ["Show the value first", "Then the proof", "Then the price"] },
      build(b, f, k) { const w = k.w, el = h("div", abs(0, 0, k.W, k.H, { background: pap(w), color: ink(w), borderRadius: "40px", padding: "70px 64px", fontFamily: w.font, boxShadow: "0 24px 60px rgba(0,0,0,.4)" }));
        const dp = !oldLook(w), kk = caps(w, f.kicker || "", { color: w.accent, fontSize: dp ? "28px" : "30px", ...(dp ? { fontWeight: 600 } : {}) }), tt = h("div", { fontFamily: w.display, fontWeight: dp ? 600 : 800, fontSize: (f.size || (dp ? tsz(f.title, 96) : 104)) + "px", lineHeight: 1, letterSpacing: "-.035em", margin: "22px 0 18px" }, f.title), ul = h("div", { height: "8px", width: "180px", borderRadius: "4px", background: w.accent, marginBottom: "56px" });
        el.append(kk, tt, ul); b.append(el); k.d.add(el, "scale-in", k.at); k.d.add(kk, "cut", k.at + 0.2); k.d.add(tt, "mask-up", k.at + 0.3); k.d.add(ul, "wipe-in", k.at + 0.65);
        (f.items || []).forEach((it, i) => { const r = h("div", { display: "flex", alignItems: "center", gap: "26px", fontSize: (dp ? tsz(it, 48) : 54) + "px", fontWeight: 600, margin: "0 0 36px" }, [h("span", { flex: "none", width: "18px", height: "18px", borderRadius: "50%", background: w.accent }), it]); el.append(r); k.d.add(r, "row-in", when(k, f, i, 0.5) + 0.6); }); } },

    // -- fitness ---------------------------------------------------------------------------------------------------------
    "rep-counter": { name: "Rep counter", kind: "number", sfx: "tick",
      when: "Counting reps or sets on screen: a ring fills one step per rep and the number ticks up.", fill: { label: "SQUATS", to: 12 },
      build(b, f, k) { const w = k.w, D = Math.min(k.W - 20, 380), cx = k.W / 2, cy = Math.min(k.H / 2, D / 2 + 40), R = D / 2 - 14, s = layer(k.W, k.H), n = Number(f.to) || 10; b.append(s);
        const bg = svg("circle", { cx, cy, r: R, fill: "rgba(16,15,14,.72)", stroke: "rgba(255,255,255,.16)", "stroke-width": 16 }), arc = svg("circle", { cx, cy, r: R, fill: "none", stroke: w.accent, "stroke-width": 16, "stroke-linecap": "round", transform: `rotate(-90 ${cx} ${cy})` }); s.append(bg, arc);
        const C = 2 * Math.PI * R; arc.style.strokeDasharray = String(C); arc.style.strokeDashoffset = String(C);
        const nm = h("div", abs(cx - D / 2, cy - 110, D, 160, { display: "grid", placeItems: "center", fontFamily: w.display, fontWeight: 800, fontSize: D * 0.42 + "px", lineHeight: 1, color: "#fff" }), "0"), lb = caps(w, f.label, { position: "absolute", left: "0", width: k.W + "px", top: cy + 60 + "px", textAlign: "center", color: "rgba(255,255,255,.75)", fontSize: "28px" });
        b.append(nm, lb); k.d.add(s, "scale-in", k.at); k.d.add(nm, "fade", k.at); k.d.add(lb, "fade", k.at + 0.2);
        const per = Math.max(0.18, (k.to - k.at - 0.8) / n); along(k, (t) => { const r = Math.max(0, Math.min(n, Math.floor((t - k.at - 0.4) / per) + 1)), ph = clamp01(((t - k.at - 0.4) % per) / 0.18); arc.style.strokeDashoffset = String(C * (1 - (r - 1 + (r ? ph : 0)) / n)); nm.textContent = String(Math.max(0, r)); nm.style.scale = String(r ? 1 + 0.06 * (1 - ph) : 1); }); } },

    "round-timer": { name: "Round timer", kind: "number", sfx: "tick",
      when: "Intervals and rounds: work / rest, the round number and a time that counts down while the bar drains.", fill: { phase: "WORK", round: "ROUND 2 / 5", secs: 30 },
      build(b, f, k) { const w = k.w, el = h("div", abs(0, 40, k.W, 150, dk(w, { borderRadius: "34px", padding: "24px 30px" }))), tm = h("span", { marginLeft: "auto", fontFamily: '"Geist Mono", ui-monospace, monospace', fontWeight: 600, fontSize: "46px" }, "0:30");
        el.append(h("div", { display: "flex", alignItems: "center", gap: "22px" }, [h("span", { padding: "8px 18px", borderRadius: "12px", background: w.accent, fontWeight: 800, fontSize: "28px", letterSpacing: ".12em" }, f.phase || "WORK"), h("span", { fontWeight: 650, fontSize: "32px", color: "rgba(255,255,255,.75)", letterSpacing: ".06em" }, f.round || ""), tm]));
        const track = h("div", { marginTop: "18px", height: "14px", borderRadius: "7px", background: "rgba(255,255,255,.14)", overflow: "hidden" }), bar = h("div", { width: "100%", height: "100%", background: w.accent, borderRadius: "7px" }); track.append(bar); el.append(track);
        b.append(el); k.d.add(el, "settle-in", k.at); const S = Number(f.secs) || 30, sp = f.speed || Math.max(1, S / Math.max(1, k.to - k.at - 0.3));
        along(k, (t) => { const left = Math.max(0, S - Math.max(0, t - k.at - 0.3) * sp), s0 = Math.ceil(left); tm.textContent = `${Math.floor(s0 / 60)}:${String(s0 % 60).padStart(2, "0")}`; bar.style.width = (left / S) * 100 + "%"; tm.style.color = left <= 3 ? w.accent : "#fff"; }); } },

    "form-note": { name: "Form note + arrow", kind: "title", sfx: "none",
      when: "A coaching cue pointed at the body ('knees out', 'chest up'): a short note in the serif and a thin arrow drawn to the spot.", fill: { text: "knees out", point: [600, 1500], from: [150, 1180] },
      build(b, f, k) { const w = k.w, [px, py] = f.point || [600, 1500], [fx, fy] = f.from || [150, 1180], s = layer(k.W, k.H); b.append(s);
        const note = ser(w, f.text, { position: "absolute", left: fx + "px", top: fy - 110 + "px", fontSize: (f.size || 96) + "px", lineHeight: 1, color: "#fff", whiteSpace: "nowrap", textShadow: "0 4px 22px rgba(0,0,0,.6)" }); b.append(note); k.d.add(note, "word-rise", k.at);
        const sx = fx + 80, sy = fy + 10, mx = (sx + px) / 2 - 60, my = Math.max(sy, py) - 10, ang = Math.atan2(py - my, px - mx), ah = 26;
        const p = svg("path", { d: `M${sx} ${sy} Q${mx} ${my} ${px} ${py}`, fill: "none", stroke: w.accent, "stroke-width": 7, "stroke-linecap": "round" }), hd = svg("path", { d: `M${px - ah * Math.cos(ang - 0.5)} ${py - ah * Math.sin(ang - 0.5)} L${px} ${py} L${px - ah * Math.cos(ang + 0.5)} ${py - ah * Math.sin(ang + 0.5)}`, fill: "none", stroke: w.accent, "stroke-width": 7, "stroke-linecap": "round", "stroke-linejoin": "round" });
        s.append(p, hd); p.style.filter = hd.style.filter = "drop-shadow(0 2px 6px rgba(0,0,0,.4))"; k.d.draw(p, k.at + 0.35, { dur: 0.45 }); k.d.add(hd, "fade", k.at + 0.75, { dur: 0.12 }); } },

    // -- brands & UGC ----------------------------------------------------------------------------------------------------
    "callout": { name: "Product callout", kind: "ui", sfx: "none",
      when: "One feature of the product in your hand: a thin line runs from the product to a small label.", fill: { label: "no white cast", point: [430, 1240], at: [640, 900] },
      build(b, f, k) { const w = k.w, [px, py] = f.point || [430, 1240], [lx, ly] = f.at || [640, 900], s = layer(k.W, k.H); b.append(s);
        const dot = h("div", abs(px - 16, py - 16, 32, 32, { borderRadius: "50%", background: "#fff", boxShadow: `0 0 0 8px ${rgba(w.accent, 0.45)}` })); b.append(dot); k.d.add(dot, "scale-in", k.at);
        const ln = svg("path", { d: `M${px} ${py} L${lx} ${ly + 40}`, stroke: "#fff", "stroke-width": 4, "stroke-linecap": "round", fill: "none" }); ln.style.filter = "drop-shadow(0 2px 6px rgba(0,0,0,.45))"; s.append(ln); k.d.draw(ln, k.at + 0.2, { dur: 0.4 });
        const lb = h("div", abs(lx, ly, null, 80, { width: "auto", padding: "0 30px", borderRadius: "999px", background: pap(w), color: ink(w), display: "flex", alignItems: "center", fontFamily: w.font, fontWeight: 650, fontSize: "38px", whiteSpace: "nowrap", boxShadow: "0 14px 36px rgba(0,0,0,.35)" }), f.label);
        b.append(lb); k.d.add(lb, "settle-in", k.at + 0.55); } },

    "price-tag": { name: "Swinging price tag", kind: "ui", sfx: "ding",
      when: "The price: a tag on a string swings in and settles, the old price crossed out under the new one.", fill: { price: "$24", was: "$39", note: "launch week" },
      build(b, f, k) { const w = k.w, tw = Math.min(k.W - 40, 340), cx = k.W / 2, rig = h("div", abs(cx - tw / 2, 0, tw, 520, { transformOrigin: "50% 0" }));
        const str = h("div", abs(tw / 2 - 1.5, 0, 3, 150, { background: "rgba(255,255,255,.85)" })), tag = h("div", abs(0, 140, tw, 300, { background: w.accent, color: "#fff", borderRadius: "28px 28px 36px 36px", clipPath: "polygon(22% 0, 78% 0, 100% 16%, 100% 100%, 0 100%, 0 16%)", display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", fontFamily: w.font, boxShadow: "0 24px 50px rgba(0,0,0,.4)" }));
        const hole = h("div", { width: "26px", height: "26px", borderRadius: "50%", background: "rgba(0,0,0,.35)", marginBottom: "18px" }), was = h("span", { position: "relative", fontWeight: 600, fontSize: "40px", opacity: ".75" }, f.was || ""), cut = h("span", { position: "absolute", left: "-6%", top: "50%", height: "4px", width: "0%", background: "#fff" }); was.append(cut);
        tag.append(hole, h("div", { fontFamily: w.display, fontWeight: 800, fontSize: "120px", lineHeight: 1, letterSpacing: "-.03em" }, f.price), was, f.note ? caps(w, f.note, { fontSize: "22px", marginTop: "10px", opacity: ".85" }) : "");
        rig.append(str, tag); b.append(rig); k.d.add(rig, "fade", k.at, { dur: 0.15 }); k.d.fn(k.at + 0.9, 0.3, "power3.out", (p) => { cut.style.width = p * 112 + "%"; });
        along(k, (t) => { const u = Math.max(0, t - k.at); rig.style.rotate = 16 * Math.exp(-2.4 * u) * Math.cos(5.2 * u) + "deg"; rig.style.translate = `0 ${-60 * (1 - seg(t, k.at, 0.35, "power3.out"))}px`; }); } },

    "bubbles": { name: "Ingredient bubbles", kind: "list", sfx: "pop",
      when: "What is inside: soft glossy bubbles with the ingredient names float up beside you as you apply or show it.", fill: { items: ["Vitamin C", "Niacinamide", "Hyaluronic acid"] },
      build(b, f, k) { const w = k.w, n = f.items.length, D = Math.min(k.W * 0.62, 250);
        f.items.forEach((it, i) => { const t = when(k, f, i, 0.5), x = (i % 2 ? k.W - D - 10 : 10) + (i === 2 ? (k.W - D) / 2 - 10 : 0), y = k.H - D - 40 - i * (k.H - D - 40) / Math.max(1, n);
          const el = h("div", abs(x, y, D, D, { borderRadius: "50%", background: `radial-gradient(circle at 32% 28%, rgba(255,255,255,.75) 0 7%, rgba(255,255,255,.18) 18%, ${rgba(w.accent, 0.16)} 58%, ${rgba(w.accent, 0.38)} 100%)`, border: "2px solid rgba(255,255,255,.55)", boxShadow: `inset 0 -14px 30px ${rgba(w.accent, 0.25)}, 0 16px 40px rgba(0,0,0,.25)`, display: "grid", placeItems: "center", textAlign: "center", padding: "26px", fontFamily: w.font, fontWeight: 700, fontSize: Math.min(40, D * 0.16) + "px", color: "#fff", textShadow: "0 2px 10px rgba(0,0,0,.45)" }), it);
          b.append(el); k.d.add(el, "scale-in", t); along(k, (tt) => { const u = Math.max(0, tt - t); el.style.translate = `${10 * Math.sin(u * 1.6 + i)}px ${-22 * u}px`; }); }); } },

    "unbox": { name: "Unboxing reveal", kind: "ui", sfx: "ding",
      when: "Revealing a product: the lid lifts, a soft light opens and the product name rises out of the box.", fill: { kicker: "NEW", name: "The Daily Serum" },
      build(b, f, k) { const w = k.w, bw = Math.min(k.W * 0.62, 520), bh = bw * 0.62, x = (k.W - bw) / 2, y = k.H - bh - 30, open = (f.times && f.times[0]) ?? k.at + 0.7;
        const glow = h("div", abs(x - bw * 0.3, y - bh * 1.2, bw * 1.6, bh * 1.6, { borderRadius: "50%", background: `radial-gradient(closest-side, ${rgba(w.accent, 0.55)}, rgba(255,240,220,.18) 55%, transparent)`, opacity: "0" }));
        const box = h("div", abs(x, y, bw, bh, { borderRadius: "14px", background: "linear-gradient(180deg,#d9c3a2,#b39470)", boxShadow: "inset 0 -20px 40px rgba(0,0,0,.18), 0 24px 50px rgba(0,0,0,.35)" }), h("div", abs(bw / 2 - 36, 0, 72, bh, { background: "rgba(255,255,255,.28)" })));
        const lid = h("div", abs(x - 14, y - 46, bw + 28, 60, { borderRadius: "12px", background: "linear-gradient(180deg,#e4d0b0,#c4a57f)", boxShadow: "0 10px 24px rgba(0,0,0,.25)", transformOrigin: "10% 100%" }));
        const nm = h("div", abs(0, y - bh * 0.95 - 40, k.W, bh * 0.9, { display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "flex-end", textAlign: "center", gap: "8px" }), [caps(w, f.kicker || "", { color: w.accent, fontSize: "26px" }), h("div", { fontFamily: w.display, fontWeight: 800, fontSize: Math.min(84, k.W / 10) + "px", letterSpacing: "-.03em", color: "#fff", lineHeight: 1, textShadow: "0 6px 24px rgba(0,0,0,.4)" }, f.name)]);
        b.append(glow, box, nm, lid); k.d.add(box, "settle-in", k.at); k.d.add(lid, "settle-in", k.at); k.d.add(nm, "mask-up", open + 0.3);
        along(k, (t) => { const p = seg(t, open, 0.6, "power3.inOut"); lid.style.translate = `${40 * p}px ${-150 * p}px`; lid.style.rotate = -16 * p + "deg"; glow.style.opacity = String(0.9 * seg(t, open + 0.1, 0.6, "power2.out")); }); } },

    "try-on": { name: "Try-on with prices", kind: "list", sfx: "tick",
      when: "An outfit or a haul: a soft flash, then each piece with its price lands in a list and the total adds up.", fill: { items: [{ name: "Linen shirt", price: "$48" }, { name: "Wide trousers", price: "$62" }, { name: "Loafers", price: "$90" }] },
      build(b, f, k) { const w = k.w, n = f.items.length, el = h("div", abs(0, 0, k.W, null, { background: pap(w), color: ink(w), borderRadius: "30px", padding: "30px 30px 26px", fontFamily: w.font, boxShadow: "0 22px 50px rgba(0,0,0,.4)" })), flash = h("div", abs(-600, -600, k.W + 1200, k.H + 1200, { background: "#fff", opacity: "0", pointerEvents: "none" }));
        let sum = 0; const o0 = num(f.items[0] && f.items[0].price), tot = h("span", { fontFamily: w.display, fontWeight: 800, color: w.accent }, fmtNum(o0)(0));
        f.items.forEach((it, i) => { const o = num(it.price); sum += o.n; const r = h("div", { display: "flex", alignItems: "baseline", gap: "12px", padding: "14px 0", borderBottom: "2px solid rgba(0,0,0,.08)", fontSize: Math.min(38, k.W * 0.085) + "px", fontWeight: 600 }, [h("span", null, it.name), h("span", { marginLeft: "auto", fontWeight: 750 }, it.price)]); el.append(r); k.d.add(r, "row-in", when(k, f, i, 0.45) + 0.4); });
        const tr = h("div", { display: "flex", alignItems: "baseline", paddingTop: "16px", fontWeight: 800, fontSize: Math.min(42, k.W * 0.095) + "px" }, [h("span", null, "Total"), h("span", { marginLeft: "auto" }, tot)]); el.append(tr);
        b.append(el, flash); k.d.add(el, "settle-in", k.at + 0.15); k.d.fn(k.at, 0.35, "power2.out", (p) => { flash.style.opacity = String(0.55 * (1 - p) * (p > 0 ? 1 : 0)); });
        const tt = when(k, f, n - 1, 0.45) + 0.7; k.d.add(tr, "fade", tt); k.d.count(tot, 0, sum, tt, { fmt: fmtNum({ ...o0, n: sum }), dur: 0.6 }); } },

    "countdown": { name: "Sale countdown + code", kind: "number", sfx: "tick",
      when: "Urgency for an offer: a live countdown and the discount code as a chip people can remember.", fill: { label: "Offer ends in", secs: 8159, code: "AURA20" },
      build(b, f, k) { const w = k.w, el = h("div", abs(0, 20, k.W, null, dk(w, { borderRadius: "34px", padding: "26px 30px", display: "flex", alignItems: "center", gap: "20px", flexWrap: "wrap" }))), cells = [];
        el.append(h("span", { fontWeight: 650, fontSize: "32px", color: "rgba(255,255,255,.75)", marginRight: "auto" }, f.label || ""));
        [0, 1, 2].forEach((i) => { if (i) el.append(h("span", { fontFamily: w.display, fontWeight: 800, fontSize: "50px", color: "rgba(255,255,255,.5)" }, ":")); const c = h("span", { minWidth: "92px", textAlign: "center", padding: "8px 10px", borderRadius: "14px", background: "rgba(255,255,255,.1)", fontFamily: '"Geist Mono", ui-monospace, monospace', fontWeight: 600, fontSize: "50px" }, "00"); el.append(c); cells.push(c); });
        const code = h("div", abs(k.W / 2 - 200, 200, 400, 90, { borderRadius: "20px", border: `3px dashed ${w.accent}`, background: "rgba(16,15,14,.8)", display: "flex", alignItems: "center", justifyContent: "center", gap: "14px", fontFamily: w.display, fontWeight: 800, fontSize: "44px", letterSpacing: ".08em", color: "#fff" }), [h("span", { fontFamily: w.font, fontWeight: 600, fontSize: "26px", letterSpacing: ".1em", color: w.accent }, "CODE"), f.code || ""]);
        b.append(el, code); k.d.add(el, "settle-in", k.at); k.d.add(code, "land", (f.times && f.times[0]) ?? k.at + 0.7);
        along(k, (t) => { const s0 = Math.max(0, Math.floor((Number(f.secs) || 0) - Math.max(0, t - k.at))); [Math.floor(s0 / 3600), Math.floor(s0 / 60) % 60, s0 % 60].forEach((v, i) => { cells[i].textContent = String(v).padStart(2, "0"); }); }); } },

    // -- beauty ----------------------------------------------------------------------------------------------------------
    "swatches": { name: "Shade swatches", kind: "list", sfx: "tick",
      when: "Shades, colours or finishes: round colour chips with their names build down the side; the one you are wearing gets a ring.", fill: { items: [{ name: "Peach", c: "#f1b79c" }, { name: "Rose", c: "#d48a8a" }, { name: "Mocha", c: "#8a5a44" }, { name: "Ruby", c: "#9b1f2d" }], pick: 1 },
      build(b, f, k) { const w = k.w, n = f.items.length, rh = Math.min(150, k.H / n), S = rh * 0.62;
        f.items.forEach((it, i) => { const t = when(k, f, i, 0.35), y = (k.H - n * rh) / 2 + i * rh, ch = h("div", { flex: "none", width: S + "px", height: S + "px", borderRadius: "50%", background: it.c, border: "4px solid rgba(255,255,255,.9)", boxShadow: "0 10px 26px rgba(0,0,0,.35)" });
          const r = h("div", abs(0, y, k.W, rh, { display: "flex", alignItems: "center", gap: "24px", fontFamily: w.font, fontWeight: 650, fontSize: Math.min(44, rh * 0.32) + "px", color: "#fff", textShadow: "0 3px 12px rgba(0,0,0,.6)" }), [ch, it.name]);
          b.append(r); k.d.add(r, "drop-in", t); if (i === f.pick) k.d.set(ch, { boxShadow: `0 0 0 8px ${w.accent}, 0 10px 26px rgba(0,0,0,.35)` }, (f.times && f.times[n]) ?? when(k, f, n - 1, 0.35) + 0.6); }); } },

    "routine": { name: "Routine steps", kind: "list", sfx: "tick",
      when: "A routine in order (base · eyes · brows · lips): a row of steps, the current one lights, the done ones get a tick.", fill: { items: ["base", "eyes", "brows", "lips"] },
      build(b, f, k) { const w = k.w, n = f.items.length, g = 16, pw = (k.W - (n - 1) * g) / n, ts = f.items.map((_, i) => when(k, f, i, 0.6) + 0.3);
        f.items.forEach((it, i) => { const el = h("div", abs(i * (pw + g), 60, pw, 96, dk(w, { display: "flex", alignItems: "center", justifyContent: "center", gap: "10px", fontWeight: 650, fontSize: Math.min(38, pw * 0.17) + "px", color: "rgba(255,255,255,.7)" })));
          const tk = h("span", { display: "none", width: "34px", height: "34px", borderRadius: "50%", background: "#fff", color: INK, fontSize: "20px", fontWeight: 800, placeItems: "center" }, "✓"); el.append(tk, it); b.append(el); k.d.add(el, "fade", k.at + i * 0.07);
          k.d.set(el, { background: w.accent, borderColor: w.accent, color: "#ffffff" }, ts[i]); if (i < n - 1) { k.d.set(el, { background: "rgba(16,15,14,.86)", borderColor: "rgba(255,255,255,.12)", color: "rgba(255,255,255,.9)" }, ts[i + 1]); k.d.set(tk, { display: "grid" }, ts[i + 1]); } }); } },

    // -- travel ----------------------------------------------------------------------------------------------------------
    "location-pin": { name: "Location pin", kind: "ui", sfx: "pop",
      when: "Where you are: a map pin drops and a small card opens with the place and the region.", fill: { place: "Positano", region: "Amalfi Coast, Italy" },
      build(b, f, k) { const w = k.w, px = 70, py = 30, pin = svg("svg", { viewBox: "0 0 40 52", width: 92, height: 120 }); pin.append(svg("path", { d: "M20 51C20 51 3 31 3 19A17 17 0 0 1 37 19C37 31 20 51 20 51Z", fill: w.accent, stroke: "#fff", "stroke-width": 2.5 }), svg("circle", { cx: 20, cy: 19, r: 6.5, fill: "#fff" }));
        const pw = h("div", abs(px, py, 92, 120, { filter: "drop-shadow(0 12px 18px rgba(0,0,0,.4))" }), pin), sh = h("div", abs(px + 26, py + 112, 40, 14, { borderRadius: "50%", background: "rgba(0,0,0,.35)" }));
        const card = h("div", abs(px + 120, py + 6, null, null, { width: "auto", background: pap(w), color: ink(w), borderRadius: "26px", padding: "20px 30px", fontFamily: w.font, boxShadow: "0 18px 40px rgba(0,0,0,.35)" }), [h("div", { fontFamily: w.display, fontWeight: 800, fontSize: "56px", letterSpacing: "-.02em", lineHeight: 1.05 }, f.place), h("div", { fontWeight: 550, fontSize: "30px", color: "rgba(0,0,0,.55)", marginTop: "4px" }, f.region || "")]);
        b.append(sh, pw, card); k.d.add(card, "glide-in", k.at + 0.45, { from: { x: -24 }, dur: 0.55 });
        along(k, (t) => { const p = seg(t, k.at, 0.42, "power3.out"); pw.style.translate = `0 ${-260 * (1 - p)}px`; pw.style.opacity = String(t >= k.at ? 1 : 0); sh.style.scale = String(0.3 + 0.7 * p); sh.style.opacity = String(p); }); } },

    "receipt": { name: "Trip receipt", kind: "number", sfx: "paper",
      when: "What a trip, a day or a project cost: a receipt prints line by line and ends on the total.", fill: { title: "TRIP TOTAL", items: [["Flights", "$420"], ["Hotel · 4 nights", "$560"], ["Food", "$180"], ["Ferry", "$40"]], total: "$1,200" },
      build(b, f, k) { const w = k.w, mono = '"Geist Mono", ui-monospace, Menlo, monospace', n = f.items.length, el = h("div", abs(0, 0, k.W, null, { background: "#fbf8f2", color: INK, padding: "34px 30px 54px", fontFamily: mono, fontSize: Math.min(32, k.W * 0.07) + "px", boxShadow: "0 22px 50px rgba(0,0,0,.4)", clipPath: "polygon(0 0,100% 0,100% calc(100% - 18px),95% 100%,90% calc(100% - 18px),85% 100%,80% calc(100% - 18px),75% 100%,70% calc(100% - 18px),65% 100%,60% calc(100% - 18px),55% 100%,50% calc(100% - 18px),45% 100%,40% calc(100% - 18px),35% 100%,30% calc(100% - 18px),25% 100%,20% calc(100% - 18px),15% 100%,10% calc(100% - 18px),5% 100%,0 calc(100% - 18px))" }));
        el.append(h("div", { textAlign: "center", fontWeight: 600, letterSpacing: ".18em", paddingBottom: "18px", borderBottom: "3px dashed rgba(0,0,0,.25)", marginBottom: "16px" }, f.title || ""));
        const ts = f.items.map((_, i) => when(k, f, i, 0.32) + 0.3); f.items.forEach(([a, p], i) => { const r = h("div", { display: "flex", padding: "8px 0" }, [h("span", null, a), h("span", { marginLeft: "auto" }, p)]); el.append(r); k.d.add(r, "fade", ts[i], { dur: 0.15 }); });
        const o = num(f.total), tv = h("span", { marginLeft: "auto", color: w.accent }, fmtNum(o)(0)), tr = h("div", { display: "flex", paddingTop: "16px", marginTop: "10px", borderTop: "3px dashed rgba(0,0,0,.25)", fontWeight: 700, fontSize: "1.15em" }, [h("span", null, "TOTAL"), tv]); el.append(tr);
        const pr = h("div", abs(0, 0, k.W, k.H, { overflow: "hidden" }), el); b.append(pr); const tT = ts[n - 1] + 0.4; k.d.add(tr, "fade", tT, { dur: 0.15 }); k.d.count(tv, 0, o.n, tT, { fmt: fmtNum(o), dur: 0.6 });
        along(k, (t) => { const H = el.offsetHeight || 600, p = clamp01((t - k.at) / Math.max(0.3, tT + 0.3 - k.at)); el.style.translate = `0 ${-(1 - p) * H}px`; }); } },

    "day-tabs": { name: "Day-by-day tabs", kind: "list", sfx: "tick",
      when: "An itinerary or a plan by day: tabs Day 1 / Day 2 / Day 3, each one opens its short list as you get to it.", fill: { days: [{ tab: "Day 1", items: ["Café by the harbour", "Old town walk"] }, { tab: "Day 2", items: ["Boat to the caves", "Sunset dinner"] }, { tab: "Day 3", items: ["Market", "Train home"] }] },
      build(b, f, k) { const w = k.w, n = f.days.length, el = h("div", abs(0, 0, k.W, k.H, { background: pap(w), color: ink(w), borderRadius: "32px", fontFamily: w.font, overflow: "hidden", boxShadow: "0 22px 50px rgba(0,0,0,.4)" })), tw = k.W / n, ts = f.days.map((_, i) => (f.times && f.times[i] != null ? f.times[i] : k.at + 0.3 + i * Math.max(0.9, (k.to - k.at - 0.6) / n)));
        const inkBar = h("div", abs(0, 92, tw, 6, { background: w.accent, borderRadius: "3px" })), tabs = [];
        f.days.forEach((d, i) => { const tb = h("div", abs(i * tw, 0, tw, 98, { display: "grid", placeItems: "center", fontWeight: 700, fontSize: "36px", color: oldLook(w) ? "rgba(0,0,0,.4)" : w.dimText }), d.tab); el.append(tb); tabs.push(tb); k.d.set(tb, { color: ink(w) }, ts[i]); if (i < n - 1) k.d.set(tb, { color: oldLook(w) ? "rgba(0,0,0,.4)" : w.dimText }, ts[i + 1]);
          const list = h("div", abs(40, 130, k.W - 80, k.H - 150, { display: "flex", flexDirection: "column", gap: "18px" })); d.items.forEach((x, j) => { const r = h("div", { display: "flex", alignItems: "center", gap: "18px", fontSize: "40px", fontWeight: 600 }, [h("span", { width: "14px", height: "14px", borderRadius: "50%", background: w.accent }), x]); list.append(r); k.d.add(r, "row-in", ts[i] + 0.1 + j * 0.08); });
          el.append(list); k.d.win(list, ts[i], i < n - 1 ? ts[i + 1] : null); });
        el.append(h("div", abs(0, 97, k.W, 2, { background: oldLook(w) ? "rgba(0,0,0,.08)" : w.line })), inkBar); b.append(el); k.d.add(el, "settle-in", k.at);
        along(k, (t) => { let x = 0; ts.forEach((tt, i) => { if (i) x += seg(t, tt - 0.05, 0.35, "power3.inOut"); }); inkBar.style.left = x * tw + "px"; }); } },

    // -- money & home ----------------------------------------------------------------------------------------------------
    "candles": { name: "Candlestick chart", kind: "number", sfx: "counter",
      when: "Markets and trading: candles build one by one on a dark chart and the price at the top counts to the last close.", fill: { label: "BTC · 1D", change: "+12.4%", closes: [42, 44, 43, 47, 46, 50, 49, 53, 57, 55, 60] },
      build(b, f, k) { const w = k.w, el = h("div", abs(0, 0, k.W, k.H, { background: "#0f0e0d", border: "2px solid rgba(255,255,255,.1)", borderRadius: "32px", fontFamily: w.font, overflow: "hidden", boxShadow: w.shadow })), up = "#22c58b", down = w.accent;
        const cs = f.closes || [1, 2, 3], n = cs.length, mx = Math.max(...cs) * 1.04, mn = Math.min(...cs) * 0.94, top = 150, ch = k.H - top - 50, cw = (k.W - 80) / n, Y = (v) => top + ch - ((v - mn) / (mx - mn)) * ch, pv = h("span", { fontFamily: w.display, fontWeight: 800, fontSize: "64px" }, String(cs[0]));
        el.append(h("div", abs(40, 34, k.W - 80, 90, { display: "flex", alignItems: "baseline", gap: "20px" }), [h("span", { fontWeight: 650, fontSize: "32px", color: "rgba(255,255,255,.6)" }, f.label || ""), pv, h("span", { marginLeft: "auto", fontWeight: 750, fontSize: "34px", color: up }, f.change || "")]));
        for (let g = 0; g < 4; g++) el.append(h("div", abs(40, top + (g / 3) * ch, k.W - 80, 2, { background: "rgba(255,255,255,.06)" })));
        cs.forEach((c, i) => { const o = i ? cs[i - 1] : c * 0.98, hi = Math.max(o, c) + (mx - mn) * 0.04 * (1 + rnd(i, 2)), lo = Math.min(o, c) - (mx - mn) * 0.04 * (1 + rnd(i, 6)), col = c >= o ? up : down, x = 40 + i * cw;
          const cd = h("div", abs(x, Y(hi), cw, Y(lo) - Y(hi), { transformOrigin: "50% 50%" }), [h("div", abs(cw / 2 - 2, 0, 4, Y(lo) - Y(hi), { background: col, opacity: ".8" })), h("div", abs(cw * 0.2, Y(Math.max(o, c)) - Y(hi), cw * 0.6, Math.max(6, Math.abs(Y(o) - Y(c))), { background: col, borderRadius: "4px" }))]);
          el.append(cd); k.d.add(cd, "pill-grow", k.at + 0.3 + i * Math.min(0.16, (k.to - k.at - 1) / n), { from: { y: 0 } }); });
        b.append(el); k.d.add(el, "settle-in", k.at); const o = num(cs[n - 1]); k.d.count(pv, cs[0], o.n, k.at + 0.3, { fmt: fmtNum(o), dur: Math.min(0.16, (k.to - k.at - 1) / n) * n }); } },

    "floor-plan": { name: "Floor-plan room tour", kind: "ui", sfx: "tick",
      when: "A home or space tour: the plan draws itself and a 'you are here' dot moves room to room as you walk and name them.", fill: { rooms: ["Living", "Kitchen", "Bedroom", "Bath"] },
      build(b, f, k) { const w = k.w, el = h("div", abs(0, 0, k.W, k.H, { background: PAPER, borderRadius: "32px", overflow: "hidden", boxShadow: "0 22px 50px rgba(0,0,0,.4)" })), s = layer(k.W, k.H), m = 60, W = k.W - 2 * m, H = k.H - 2 * m, cx = m + W * 0.56, cy = m + H * 0.5;
        const R = [[m, m, cx - m, cy - m], [cx, m, m + W - cx, cy - m], [m, cy, cx - m, m + H - cy], [cx, cy, m + W - cx, m + H - cy]], walls = [`M${m} ${m} H${m + W} V${m + H} H${m} Z`, `M${cx} ${m} V${cy - 60} M${cx} ${cy + 60} V${m + H}`, `M${m} ${cy} H${cx - 120} M${cx + 100} ${cy} H${m + W}`];
        el.append(s); walls.forEach((d, i) => { const p = svg("path", { d, fill: "none", stroke: INK, "stroke-width": i ? 8 : 12, "stroke-linecap": "round" }); s.append(p); k.d.draw(p, k.at + 0.1 + i * 0.25, { dur: 0.6 }); });
        const rs = (f.rooms || []).slice(0, 4), ts = rs.map((_, i) => when(k, f, i, 0.7) + 0.8), labs = rs.map((r, i) => { const [x, y, ww, hh] = R[i], l = h("div", abs(x, y + hh - 90, ww, 70, { display: "grid", placeItems: "center", fontFamily: w.font, fontWeight: 700, fontSize: "36px", color: "rgba(0,0,0,.35)" }), r); el.append(l); k.d.add(l, "fade", k.at + 0.6 + i * 0.08); k.d.set(l, { color: INK }, ts[i]); return l; });
        void labs; const dot = h("div", abs(0, 0, 44, 44, { borderRadius: "50%", background: w.accent, boxShadow: `0 0 0 12px ${rgba(w.accent, 0.22)}` })); el.append(dot); b.append(el); k.d.add(el, "settle-in", k.at);
        const C = R.map(([x, y, ww, hh]) => [x + ww / 2 - 22, y + hh / 2 - 40]); along(k, (t) => { let [x, y] = C[0]; ts.forEach((tt, i) => { if (!i) return; const p = seg(t, tt - 0.5, 0.5, "power3.inOut"); if (p > 0) { x = C[i - 1][0] + (C[i][0] - C[i - 1][0]) * p; y = C[i - 1][1] + (C[i][1] - C[i - 1][1]) * p; } }); dot.style.left = x + "px"; dot.style.top = y + "px"; dot.style.opacity = t < ts[0] - 0.3 ? "0" : "1"; }); } },

    // -- YouTube 16:9 ----------------------------------------------------------------------------------------------------
    "aside-panel": { name: "Panel beside you (16:9)", kind: "list", sfx: "tick",
      when: "Long-form: you sit in the left part of the frame and a clean panel on the right fills with your points as you say them.", fill: { title: "3 things I changed", items: ["I post less", "I batch on Sunday", "One clear call to action"] },
      build(b, f, k) { const w = k.w, el = h("div", abs(0, 0, k.W, k.H, { background: pap(w), color: ink(w), borderRadius: "36px", padding: "70px 70px", fontFamily: w.font, boxShadow: "0 30px 70px rgba(0,0,0,.45)" }));
        const tt = h("div", { fontFamily: w.display, fontWeight: 800, fontSize: (f.size || 84) + "px", letterSpacing: "-.035em", lineHeight: 1.02, marginBottom: "50px" }, f.title); el.append(tt); b.append(el); k.d.add(el, "slide-in", k.at); k.d.add(tt, "mask-up", k.at + 0.3);
        (f.items || []).forEach((it, i) => { const r = h("div", { display: "flex", alignItems: "center", gap: "26px", fontSize: "54px", fontWeight: 600, margin: "0 0 34px" }, [h("span", { flex: "none", width: "20px", height: "20px", borderRadius: "50%", background: w.accent }), it]); el.append(r); k.d.add(r, "row-in", when(k, f, i, 0.55) + 0.6); }); } },

    "push-word": { name: "Frame pushed aside (16:9)", kind: "title", sfx: "none",
      when: "Long-form: your frame shrinks into a card on the left and the one big idea fills the right, the key words in the serif.", fill: { lines: ["Consistency", "beats", "talent."], accent: ["beats", "talent."] },
      build(b, f, k) { const w = k.w; Object.assign(b.style, { display: "flex", flexDirection: "column", justifyContent: "center", gap: "4px" });
        f.lines.forEach((ln, i) => { const acc = accented(ln, f.accent), el = acc ? ser(w, ln, { display: "block", fontSize: (f.size || 150) * 1.06 + "px", lineHeight: 1, color: w.accent }) : h("div", { fontFamily: w.display, fontWeight: 800, fontSize: (f.size || 150) + "px", lineHeight: 1, letterSpacing: "-.04em", color: "#fff" }, ln);
          b.append(el); k.d.add(el, acc ? "word-rise" : "mask-up", when(k, f, i, 0.3)); }); } },

    // -- photos around you -----------------------------------------------------------------------------------------------
    "orbit": { name: "Cards orbit around you", kind: "picture", sfx: "none",
      when: "Your work, your trips, your clients: photo cards circle slowly round your head (behind you), front cards bigger.", fill: { items: [{}, {}, {}, {}, {}, {}] },
      build(b, f, k) { const w = k.w, n = f.items.length, cx = k.W / 2, cy = k.H * 0.5, rx = k.W * 0.42, ry = k.H * 0.16, cw = 190, chh = 240;
        const els = f.items.map((it, i) => { const el = h("div", abs(0, 0, cw, chh, { borderRadius: "16px", border: "8px solid #fff", background: pic(it, i, w), boxShadow: "0 14px 34px rgba(0,0,0,.35)" })); b.append(el); k.d.add(el, "fade", k.at + i * 0.08); return el; });
        along(k, (t) => { const a0 = (t - k.at) * 0.55; els.forEach((el, i) => { const a = a0 + (i * 2 * Math.PI) / n, z = Math.sin(a), sc = 0.72 + 0.28 * (z + 1) / 2; el.style.left = cx + rx * Math.cos(a) - cw / 2 + "px"; el.style.top = cy + ry * z - chh / 2 + "px"; el.style.scale = String(sc); el.style.zIndex = String(Math.round(10 + z * 10)); el.style.rotate = Math.cos(a) * -10 + "deg"; el.style.filter = `brightness(${0.75 + 0.25 * (z + 1) / 2})`; }); }); } },

    "text-ring": { name: "Text ring around you", kind: "title", sfx: "none",
      when: "One phrase on repeat as a ring of words turning round your head: a brand line, a series name, a call to action.", fill: { text: "SAVE THIS FOR LATER · " },
      // one SVG text on an ellipse round the head (the front arc reads left to right); the path starts at the back (hidden by the head in "behind-head") and the
      // text is long enough to cover the ring plus the whole drift, so it never jumps or wraps in view (seek-safe)
      build(b, f, k) { const w = k.w, unit = String(f.text || "SAVE THIS · "), fs = f.size || 58, cx = k.W / 2, cy = k.H * (f.y ?? 0.6), rx = k.W * 0.47, ry = k.H * 0.1;
        const circ = Math.PI * (3 * (rx + ry) - Math.sqrt((3 * rx + ry) * (rx + 3 * ry))), speed = 70, travel = speed * Math.max(1, k.to - k.at + 0.5);
        const reps = Math.max(2, Math.ceil((circ + travel) / Math.max(1, unit.length * fs * 0.62)) + 1), sv = layer(k.W, k.H); b.append(sv);
        const id = "ring-" + Math.random().toString(36).slice(2, 9), path = svg("path", { id, fill: "none", d: `M${cx} ${cy - ry} A${rx} ${ry} 0 1 0 ${cx} ${cy + ry} A${rx} ${ry} 0 1 0 ${cx} ${cy - ry}` });
        const txt = svg("text", { "font-family": w.display, "font-weight": 800, "font-size": fs, fill: "#fff", "letter-spacing": "2" }); txt.style.filter = "drop-shadow(0 3px 10px rgba(0,0,0,.45))";
        const tp = svg("textPath", { href: "#" + id, startOffset: "0" }); tp.setAttributeNS("http://www.w3.org/1999/xlink", "xlink:href", "#" + id);
        for (let r = 0; r < reps; r++) unit.split("·").forEach((part, j, all) => { const a = svg("tspan", {}); a.textContent = part; tp.append(a); if (j < all.length - 1) { const d = svg("tspan", { fill: w.accent }); d.textContent = "·"; tp.append(d); } });
        txt.append(tp); sv.append(path, txt); k.d.add(sv, "fade", k.at, { dur: 0.5 });
        along(k, (t) => { tp.setAttribute("startOffset", String(-speed * Math.max(0, t - k.at))); }); } },

    "photo-stack": { name: "Photo stack", kind: "picture", sfx: "pop",
      when: "Two or three photos of what you are talking about land one on top of the other above your head, each a little tilted.", fill: { items: [{}, {}, {}] },
      build(b, f, k) { const w = k.w, n = f.items.length, pw = Math.min(k.H * 0.8, 300), ph = pw * 1.18;
        f.items.forEach((it, i) => { const rot = [-7, 5, -2, 8][i % 4], el = h("div", abs(k.W / 2 - pw / 2 + (i - (n - 1) / 2) * 34, (k.H - ph) / 2 + i * 6, pw, ph, { borderRadius: "18px", border: "10px solid #fff", background: pic(it, i + 1), boxShadow: "0 18px 40px rgba(0,0,0,.4)", rotate: rot + "deg" }));
          b.append(el); k.d.add(el, "img-drop", when(k, f, i, 0.5)); }); } },

    "polaroids": { name: "Polaroids fall in", kind: "picture", sfx: "paper",
      when: "Memories or a before / after: polaroids with a handwritten-style caption drop in beside you and settle at a tilt.", fill: { items: [{ caption: "day one" }, { caption: "day ninety" }] },
      build(b, f, k) { const w = k.w, n = f.items.length, pw = Math.min(k.W * 0.8, 330);
        f.items.forEach((it, i) => { const t = when(k, f, i, 0.6), rot = i % 2 ? 7 : -6, y = 40 + i * Math.min(360, (k.H - pw * 1.2) / Math.max(1, n - 1)), x = (k.W - pw) / 2 + (i % 2 ? 30 : -30);
          const el = h("div", abs(x, y, pw, null, { background: "#fbf8f2", padding: "16px 16px 0", borderRadius: "6px", boxShadow: "0 18px 40px rgba(0,0,0,.4)" }), [h("div", { height: pw * 0.92 + "px", background: pic(it, i + 2), borderRadius: "2px" }), ser(w, it.caption || "", { display: "block", textAlign: "center", fontSize: "44px", color: INK, padding: "10px 0 16px" })]);
          b.append(el); along(k, (tt) => { const p = seg(tt, t, 0.7, "power3.out"); el.style.opacity = tt >= t ? "1" : "0"; el.style.translate = `0 ${-700 * (1 - p)}px`; el.style.rotate = rot + (1 - p) * (i % 2 ? -24 : 24) + "deg"; }); }); } },

    "camera-roll": { name: "Camera-roll grid", kind: "picture", sfx: "tick",
      when: "'I took 400 photos': a phone-style grid fills tile by tile, then a few get picked with a tick.", fill: { n: 15, picks: [2, 7, 11], label: "3 picked" },
      build(b, f, k) { const w = k.w, cols = 3, n = f.n || 12, g = 8, cs = (k.W - (cols - 1) * g) / cols, rows = Math.ceil(n / cols), ch = Math.min(cs * 1.1, (k.H - 110 - (rows - 1) * g) / rows), picks = new Set(f.picks || []), tp = (f.times && f.times[0]) ?? k.at + 0.4 + n * 0.06 + 0.3;
        for (let i = 0; i < n; i++) { const el = h("div", abs((i % cols) * (cs + g), Math.floor(i / cols) * (ch + g), cs, ch, { background: tones(w)[(i * 5) % TONES.length], borderRadius: "6px" })); b.append(el); k.d.add(el, "cell-fill", k.at + 0.2 + i * 0.06);
          if (picks.has(i)) { const tk = h("div", abs(cs - 62, 12, 50, 50, { borderRadius: "50%", background: w.accent, border: "3px solid #fff", display: "grid", placeItems: "center", color: "#fff", fontSize: "26px", fontWeight: 800 }), "✓"); el.append(tk); k.d.add(tk, "tick", tp + [...picks].indexOf(i) * 0.2); k.d.set(el, { outline: `6px solid ${w.accent}`, outlineOffset: "-6px" }, tp + [...picks].indexOf(i) * 0.2); } }
        const lb = h("div", abs(k.W / 2 - 150, rows * (ch + g) + 20, 300, 80, dk(w, { display: "grid", placeItems: "center", fontWeight: 700, fontSize: "36px" })), f.label || ""); b.append(lb); k.d.add(lb, "settle-in", tp + picks.size * 0.2 + 0.1); } },
  });

  // where each new piece can sit (first = its preview), and the shelf it lives on in the Effects library
  Object.assign(L, {
    "top-strip":  { name: "Strip above the head", aspect: "9:16", face: "full", graphic: [60, 170, 960, 330], caption: 1250, layer: "over",
      when: "A small UI moment while you keep talking: an upload, a timer, a note, a pinned comment.", why: "The band above the head is empty; a slim panel there reads as the app at work and never covers the face.", pieces: [] },
    "frame-ui":   { name: "Marks on the frame", aspect: "9:16", face: "full", graphic: [0, 0, 1080, 1920], caption: 1150, layer: "over",
      when: "Pointing at the frame itself: a zoom, the caption zone, a sound, a part of the body or the product.", why: "Brackets, dashed boxes and thin lines on the real frame show the edit happening without hiding the take.", pieces: [] },
    "top-third": { name: "Card in the top third", aspect: "9:16", face: "full", graphic: [100, 140, 880, 470], caption: 1250, layer: "over",
      when: "A proof card while you talk: a window, notifications, messages, an offer. One card at a time, two at most.", why: "Above the head the card is read with the face, never over it (Yanny's proof cards).", pieces: [] },
    "side-right": { name: "Beside the body", aspect: "9:16", face: "full", graphic: [770, 430, 290, 900], caption: 1420, layer: "over",
      when: "A short list, a product detail, a count or swatches that sit next to you.", why: "The empty side of the frame holds the detail; the face and hands stay clear.", pieces: [] },
    "slide-face": { name: "Slide + face in a circle", aspect: "9:16", face: [690, 1430, 330, 330], faceRadius: 165, graphic: [60, 220, 960, 1150], caption: null, layer: "stage",
      when: "A lesson point that needs a clean slide: a title and two or three bullets.", why: "A real slide reads as a class; the small round face keeps it personal.", pieces: [] },
    "lf-aside":   { name: "Slide aside + panel", aspect: "16:9", face: [0, 0, 800, 1080], graphic: [860, 110, 990, 860], caption: null, layer: "stage",
      when: "Long-form: a list or a plan while you keep talking; you move to the left part of the frame, a panel opens on the right.", why: "Your face stays big and in the shot; the panel gets the rest of the frame for real reading.", pieces: [] },
    "lf-push":    { name: "Frame pushed aside", aspect: "16:9", face: [100, 200, 860, 680], faceRadius: 30, graphic: [1030, 160, 820, 760], caption: null, layer: "stage",
      when: "Long-form: the one sentence of a chapter; your frame shrinks into a card and the words fill the right.", why: "The push says 'this matters' without leaving you; the big type carries the line.", pieces: [] },
  });
  // ---- the owner 2026-11-01: the Motion step's style categories (Kinetic type, Brutal, Glass, Isometric, Camera zoom, Paper cut,
  // Panel text, Text mask, Growing chart) and the proof cards from Yanny's Instagram (data/refs/yanny/STUDY.md "Her
  // Instagram"). AURAi's own look: our red, Geist / Bricolage / Instrument Serif, house presets, never on the face.
  const COND = (w) => w.cond || '"Bricolage Grotesque", "Arial Narrow", Geist, sans-serif';
  /** condensed caps; txt = the words it will hold: Burmese gets tracking 0 and a line tall enough for its stacked marks (tlh) */
  const condS = (w, s, txt) => ({ fontFamily: COND(w), fontStretch: "75%", fontWeight: 800, textTransform: "uppercase", letterSpacing: isMy(txt) ? "0" : "-.01em", lineHeight: tlh(txt, 0.86), whiteSpace: "nowrap", ...s });
  // Glass is the owner's own pick for this category (2026-11-01), so it lifts the "no glass" rule for these pieces only
  const frost = (w, s) => ({ background: "linear-gradient(160deg, rgba(28,26,24,.42), rgba(28,26,24,.22))", backdropFilter: "blur(28px)", WebkitBackdropFilter: "blur(28px)", border: "2px solid rgba(255,255,255,.3)",
    borderRadius: "34px", boxShadow: "0 24px 60px rgba(0,0,0,.26), inset 0 1px 0 rgba(255,255,255,.35)", textShadow: "0 2px 10px rgba(0,0,0,.25)", color: "#fff", fontFamily: w.font, ...s });
  const shade = (c, k) => { const m = /^#?([0-9a-f]{6})$/i.exec(String(c)); if (!m) return c; const n = parseInt(m[1], 16); return `rgb(${Math.round(((n >> 16) & 255) * k)},${Math.round(((n >> 8) & 255) * k)},${Math.round((n & 255) * k)})`; };
  const C30 = Math.cos(Math.PI / 6);
  /** isometric projection: plane (x, y), height z, all in units of s px, around the origin (ox, oy) */
  const isoP = (ox, oy, s) => (x, y, z) => [ox + (x - y) * C30 * s, oy + (x + y) * 0.5 * s - z * s];
  const pts = (a) => a.map((p) => p[0].toFixed(1) + "," + p[1].toFixed(1)).join(" ");
  /** a box seen from above: top, the +y face (left) and the +x face (right); set(ht) moves its height (seek-safe) */
  function prism(g, pr, x, y, wd, dp, col, line) {
    const f = ["top", "l", "r"].map((n, i) => { const p = svg("polygon", { fill: i ? shade(col, i === 1 ? 0.72 : 0.5) : col, stroke: line || "none", "stroke-width": line ? 1.5 : 0, "stroke-linejoin": "round" }); g.append(p); return p; });
    const set = (ht) => { const z = Math.max(0.001, ht);
      f[0].setAttribute("points", pts([pr(x, y, z), pr(x + wd, y, z), pr(x + wd, y + dp, z), pr(x, y + dp, z)]));
      f[1].setAttribute("points", pts([pr(x, y + dp, 0), pr(x + wd, y + dp, 0), pr(x + wd, y + dp, z), pr(x, y + dp, z)]));
      f[2].setAttribute("points", pts([pr(x + wd, y, 0), pr(x + wd, y + dp, 0), pr(x + wd, y + dp, z), pr(x + wd, y, z)])); };
    set(0.001); return { set, faces: f };
  }
  /** the take inside a piece (a window card): fill.src + fill.from in an edit; the app's presenter (the user's clip, else the owner's) in a preview */
  function takeEl(f, k) {
    const s = { position: "absolute", left: "0", top: "0", width: "100%", height: "100%", objectFit: "cover" };
    if (f.src) { const v = h("video", s); v.src = f.src; v.muted = true; v.playsInline = true; v.preload = "auto";
      along(k, (t) => { const want = (f.from || 0) + Math.max(0, t - k.at); if (v.readyState >= 1 && Math.abs(v.currentTime - want) > 0.06) { try { v.currentTime = want; } catch (e) { /* not seekable yet */ } } }); return v; }
    const real = root.AuraKit && root.AuraKit.presenter; if (real) { const c = real(0, false); Object.assign(c.style, s); return c; }
    return h("div", { ...s, background: tones(k && k.w)[3] });
  }
  const fitCond = (txt, W, H, max) => Math.min(max || H, W / Math.max(1.6, String(txt).length * 0.52));
  /** the condensed width is a guess until the font is in: once laid out, a word wider than maxW shrinks to fit (idempotent, seek-safe) */
  const shrinkFit = (k, el, maxW) => along(k, () => { const sw = el.scrollWidth; if (sw > maxW + 1) el.style.fontSize = (parseFloat(el.style.fontSize) * maxW) / sw + "px"; });
  const tick = (c) => { const s = svg("svg", { viewBox: "0 0 24 24", width: 30, height: 30 }); s.append(svg("path", { d: "M5 12.5 L10 17.5 L19 7", fill: "none", stroke: c || "#fff", "stroke-width": 3.2, "stroke-linecap": "round", "stroke-linejoin": "round" })); return s; };

  Object.assign(P, {
    // -- Kinetic type -------------------------------------------------------------------------------------------------
    "kinetic-stack": { name: "Kinetic word stack", kind: "title", sfx: "none",
      when: "A punchy line set as a stack: every row sized to the full width, rows landing one by one on their words. One row in the accent.", fill: { rows: ["stop", "posting", "every day"], accent: 2 },
      build(b, f, k) { const w = k.w, rows = f.rows || [], n = rows.length, gap = 14, rh = (k.H - gap * (n - 1)) / n;
        rows.forEach((r, i) => { const fs = Math.min(rh * 1.12, fitCond(r, k.W, rh * 1.12)), t = when(k, f, i, 0.32), acc = i === f.accent;
          const el = h("div", abs(0, i * (rh + gap), k.W, rh, { display: "flex", alignItems: "center", justifyContent: "center", overflow: "visible" }), h("span", condS(w, { fontSize: fs + "px", color: acc ? w.accent : "#fff", textShadow: "0 8px 30px rgba(0,0,0,.35)" }, r), r));
          b.append(el); shrinkFit(k, el.firstChild, k.W); k.d.add(el, i % 2 ? "blur-reveal" : "cut", t); if (acc) k.d.add(el.firstChild, "word-stamp", t); }); } },

    // -- Brutal -------------------------------------------------------------------------------------------------------
    "brutal-word": { name: "Brutal word blocks", kind: "title", sfx: "none",
      when: "The line hard-cut one word at a time: each word giant, condensed, on a black block; the key word on red. No easing, no blur.", fill: { text: "No more excuses", accent: "excuses" },
      build(b, f, k) { const w = k.w, ws = wordsOf(f.text), n = ws.length, gap = f.gap || Math.min(0.42, (k.to - k.at) / (n + 0.5));
        ws.forEach((wd, i) => { const t = f.times ? f.times[i] : k.at + i * gap, t2 = i < n - 1 ? (f.times ? f.times[i + 1] : t + gap) : k.to, acc = accented(wd, f.accent);
          const el = h("div", abs(0, 0, k.W, k.H, { background: acc ? w.accent : "#0b0b0b", display: "grid", placeItems: "center", overflow: "hidden" }), h("span", condS(w, { fontSize: fitCond(wd, k.W * 0.9, k.H * 0.92) + "px", color: "#fff" }, wd), wd));
          b.append(el); shrinkFit(k, el.firstChild, k.W * 0.92); k.d.win(el, t, t2); k.d.add(el, "cut", t); }); } },
    "brutal-stack": { name: "Brutal bars", kind: "title", sfx: "none",
      when: "Two to four short lines as hard black and white bars behind your head, cut in on their words; one bar red.", fill: { rows: ["make it", "simple", "or skip it"], accent: 1 },
      build(b, f, k) { const w = k.w, rows = f.rows || [], n = rows.length, rh = Math.min(210, (k.H - 40) / n);
        rows.forEach((r, i) => { const acc = i === f.accent, bg = acc ? w.accent : i % 2 ? "#fff" : "#0b0b0b", fg = acc ? "#fff" : i % 2 ? "#0b0b0b" : "#fff", t = when(k, f, i, 0.3);
          const el = h("div", abs(i % 2 ? 40 : 0, 20 + i * rh, k.W - 40, rh - 10, { background: bg, display: "flex", alignItems: "center", padding: "0 34px", overflow: "hidden" }), h("span", condS(w, { fontSize: Math.min(rh * 0.92, fitCond(r, k.W - 110, rh)) + "px", color: fg }, r), r));
          b.append(el); shrinkFit(k, el.firstChild, k.W - 110); k.d.add(el, "cut", t); }); } },
    "brutal-label": { name: "Brutal number label", kind: "title", sfx: "none",
      when: "A numbered point as a hard label on the chest: a black number square and a red block of condensed caps, cut in on the word.", fill: { n: "01", text: "the hook" },
      build(b, f, k) { const w = k.w, hh = Math.min(k.H, 200), y = (k.H - hh) / 2, el = h("div", abs(0, y, k.W, hh, { display: "flex" }));
        const nb = h("div", { flex: "none", width: hh + "px", height: "100%", background: "#0b0b0b", display: "grid", placeItems: "center" }, h("span", condS(w, { fontSize: hh * 0.78 + "px", color: "#fff" }, f.n), f.n || ""));
        const tb = h("div", { flex: "1", background: w.accent, display: "flex", alignItems: "center", padding: "0 30px", overflow: "hidden" }, h("span", condS(w, { fontSize: Math.min(hh * 0.8, fitCond(f.text, k.W - hh - 60, hh)) + "px", color: "#fff" }, f.text), f.text || ""));
        el.append(nb, tb); b.append(el); shrinkFit(k, tb.firstChild, k.W - hh - 60); k.d.add(nb, "cut", k.at); k.d.add(tb, "cut", k.at + 0.12); } },
    "brutal-ticker": { name: "Brutal ticker", kind: "title", sfx: "none",
      when: "A series name or a warning running across a black band at the top, hard cut in, red squares between the words.", fill: { text: "no fluff" },
      build(b, f, k) { const w = k.w, bh = Math.min(150, k.H * 0.5), band = h("div", abs(-60, (k.H - bh) / 2, k.W + 120, bh, { background: "#0b0b0b", overflow: "hidden", rotate: "-3deg", display: "flex", alignItems: "center" }));
        const row = h("div", { display: "flex", alignItems: "center", gap: "34px", whiteSpace: "nowrap", paddingLeft: "40px" });
        for (let i = 0; i < 12; i++) row.append(h("span", condS(w, { fontSize: bh * 0.7 + "px", color: "#fff" }, f.text), f.text || ""), h("i", { flex: "none", width: bh * 0.22 + "px", height: bh * 0.22 + "px", background: w.accent }));
        band.append(row); b.append(band); k.d.add(band, "cut", k.at); along(k, (t) => { row.style.translate = `${-90 * Math.max(0, t - k.at)}px 0`; }); } },

    // -- Glass (frosted panels over the take) ------------------------------------------------------------------------
    "glass-card": { name: "Frosted title card", kind: "title", sfx: "none",
      when: "A frosted panel above your head: a small kicker, a title with one serif word, a short line. The take stays visible through it.", fill: { kicker: "STEP ONE", title: "Find your", accent: "angle", line: "the one thing only you can say" },
      build(b, f, k) { const w = k.w, el = h("div", abs(0, 0, k.W, k.H, frost(w, { padding: "34px 44px", display: "flex", flexDirection: "column", justifyContent: "center", gap: "10px" })));
        const tt = h("div", { fontFamily: w.font, fontWeight: 700, fontSize: Math.min(92, k.H * 0.28) + "px", lineHeight: 1, letterSpacing: "-.02em" }, [f.title + " ", ser(w, f.accent || "", { color: "#fff" })]);
        el.append(caps(w, f.kicker || "", { fontSize: "24px", color: "rgba(255,255,255,.8)" }), tt, h("div", { fontSize: "34px", fontWeight: 500, color: "rgba(255,255,255,.86)" }, f.line || ""));
        b.append(el); k.d.add(el, "blur-reveal", k.at); k.d.add(tt, "word-rise", k.at + 0.2); } },
    "glass-stat": { name: "Frosted stat", kind: "number", sfx: "counter",
      when: "One number on a frosted card with a small line that draws as it counts.", fill: { label: "watch time", from: 0, to: 312, suffix: "%" },
      build(b, f, k) { const w = k.w, el = h("div", abs(0, 0, k.W, k.H, frost(w, { padding: "28px 40px", display: "flex", alignItems: "center", gap: "34px" })));
        const v = h("span", { fontFamily: w.display, fontWeight: 800, fontSize: Math.min(150, k.H * 0.5) + "px", letterSpacing: "-.03em", lineHeight: 1 }, "0");
        const left = h("div", { flex: "none" }, [caps(w, f.label || "", { fontSize: "24px", color: "rgba(255,255,255,.8)" }), v]);
        const sv = svg("svg", { viewBox: "0 0 300 120", preserveAspectRatio: "none" }); Object.assign(sv.style, { flex: "1", height: "70%", overflow: "visible" });
        const ln = svg("path", { d: "M4 110 C 60 104, 90 90, 130 76 S 220 40, 296 8", fill: "none", stroke: w.accent, "stroke-width": 7, "stroke-linecap": "round" }); sv.append(ln);
        el.append(left, sv); b.append(el); k.d.add(el, "blur-reveal", k.at);
        k.d.count(v, Number(f.from || 0), Number(f.to || 0), k.at + 0.3, { fmt: (x) => Math.round(x) + (f.suffix || ""), dur: 1.1 }); k.d.draw(ln, k.at + 0.3, { dur: 1.1 }); } },
    "glass-list": { name: "Frosted checklist", kind: "list", sfx: "tick",
      when: "Two to four short items on one frosted panel; each ticks as you say it.", fill: { items: ["Hook in 2 s", "One idea", "Clear ask"] },
      build(b, f, k) { const w = k.w, n = f.items.length, el = h("div", abs(0, 0, k.W, k.H, frost(w, { padding: "26px 40px", display: "flex", flexDirection: "column", justifyContent: "center", gap: "8px" })));
        const rh = Math.min(96, (k.H - 52) / n);
        f.items.forEach((it, i) => { const t = when(k, f, i, 0.45), dot = h("span", { flex: "none", width: rh * 0.56 + "px", height: rh * 0.56 + "px", borderRadius: "50%", border: "3px solid rgba(255,255,255,.6)", display: "grid", placeItems: "center" });
          const tk = tick("#fff"); dot.append(tk); const row = h("div", { height: rh + "px", display: "flex", alignItems: "center", gap: "22px", fontSize: Math.min(46, rh * 0.5) + "px", fontWeight: 600 }, [dot, it]);
          el.append(row); k.d.add(row, "row-in", t - 0.15); k.d.set(dot, { background: w.accent, borderColor: w.accent }, t); k.d.set(tk, { opacity: "0" }, 0); k.d.add(tk, "tick", t); });
        b.append(el); k.d.add(el, "blur-reveal", k.at); } },
    "glass-quote": { name: "Frosted quote", kind: "title", sfx: "none",
      when: "Something a client or a friend said, on a frosted card in a serif italic, with their name under it.", fill: { quote: "I finally post without overthinking it.", name: "Mia, client" },
      build(b, f, k) { const w = k.w, el = h("div", abs(0, 0, k.W, k.H, frost(w, { padding: "30px 46px", display: "flex", flexDirection: "column", justifyContent: "center", gap: "14px" })));
        const q = h("div", { fontFamily: SERIF(w), fontStyle: "italic", fontSize: Math.min(70, k.H * 0.2) + "px", lineHeight: 1.08 }, "“" + (f.quote || "") + "”");
        el.append(q, h("div", { fontSize: "28px", fontWeight: 600, color: "rgba(255,255,255,.8)" }, "— " + (f.name || ""))); b.append(el); k.d.add(el, "blur-reveal", k.at); k.d.add(q, "word-rise", k.at + 0.2); } },

    // -- Isometric ----------------------------------------------------------------------------------------------------
    "iso-bars": { name: "Isometric bars", kind: "number", sfx: "counter",
      when: "Growth over time as 3D columns in an isometric view: each column rises on its word, the last one in the accent.", fill: { items: [{ label: "Jan", v: 12 }, { label: "Feb", v: 30 }, { label: "Mar", v: 54 }, { label: "Apr", v: 100 }], suffix: "K" },
      build(b, f, k) { const w = k.w, it = f.items, n = it.length, max = Math.max(...it.map((x) => Number(x.v) || 0), 1), s = Math.min(k.W / ((n * 1.6 + 1.6) * C30 * 1.15), 80);
        const pr = isoP(k.W / 2 - ((n * 1.6 - 1.6) / 2) * C30 * s * 0.5, k.H * 0.86 - (n * 1.6 + 2.2) * 0.5 * s * 0.5, s), sv = layer(k.W, k.H); b.append(sv);
        const base = svg("polygon", { points: pts([pr(-0.6, -0.6, 0), pr(n * 1.6, -0.6, 0), pr(n * 1.6, 1.8, 0), pr(-0.6, 1.8, 0)]), fill: "rgba(255,255,255,.07)", stroke: "rgba(255,255,255,.18)", "stroke-width": 2 }); sv.append(base);
        const hmax = (k.H * 0.62) / s;
        it.forEach((x, i) => { const g = svg("g", {}); sv.append(g); const p = prism(g, pr, i * 1.6, 0, 1, 1.2, i === n - 1 ? w.accent : "#e9e4dc"), ht = (Number(x.v) / max) * hmax, t = when(k, f, i, 0.35);
          const top = pr(i * 1.6 + 0.5, 0.6, 0), lb = h("div", abs(top[0] - 90, top[1] + 0.9 * s, 180, 40, { textAlign: "center", fontSize: "28px", fontWeight: 600, color: "rgba(255,255,255,.7)" }), x.label || "");
          const val = h("div", abs(0, 0, 200, 60, { textAlign: "center", fontFamily: w.display, fontWeight: 800, fontSize: "44px", color: i === n - 1 ? w.accent : "#fff" }), "0");
          b.append(lb, val); k.d.add(lb, "fade", t);
          k.d.fn(t, 0.8, "power3.out", (q) => { p.set(ht * q); const c = pr(i * 1.6 + 0.5, 0.6, ht * q); val.style.left = c[0] - 100 + "px"; val.style.top = c[1] - 72 + "px"; val.textContent = Math.round(Number(x.v) * q) + (f.suffix || ""); val.style.opacity = q > 0.02 ? "1" : "0"; }); }); } },
    "iso-stack": { name: "Isometric layers", kind: "list", sfx: "pop",
      when: "A system built in layers (audience, content, offer): slabs drop onto the stack one by one in an isometric view, each labelled.", fill: { items: ["Audience", "Content", "Offer"] },
      build(b, f, k) { const w = k.w, it = f.items, n = it.length, s = Math.min(k.W / 7.2, 120), th = 0.42, pr = isoP(k.W * 0.36, k.H * 0.5 + n * th * s * 0.5 - 0.2 * s, s), sv = layer(k.W, k.H); b.append(sv);
        it.forEach((x, i) => { const g = svg("g", {}); sv.append(g); const t = when(k, f, i, 0.45), z0 = i * (th + 0.08), col = i === n - 1 ? w.accent : ["#efe9df", "#d9d1c4", "#c3b9aa"][i % 3];
          const pz = isoP(k.W * 0.36, k.H * 0.5 + n * th * s * 0.5 - 0.2 * s - z0 * s, s), p = prism(g, pz, -1.3, -1.3, 2.6, 2.6, col); p.set(th);
          const c = pz(1.3, -0.2, th * 0.5), lb = h("div", abs(c[0] + 30, c[1] - 26, k.W - c[0] - 30, 56, { display: "flex", alignItems: "center", gap: "14px", fontSize: "40px", fontWeight: 700 }), [h("i", { width: "40px", height: "3px", background: "rgba(255,255,255,.6)" }), x]);
          b.append(lb); k.d.add(lb, "row-in", t + 0.2);
          k.d.fn(t, 0.55, "power3.out", (q) => { g.setAttribute("transform", `translate(0 ${(-(1 - q) * k.H * 0.4).toFixed(1)})`); g.style.opacity = q > 0 ? String(Math.min(1, q * 3)) : "0"; }); });
        void pr; } },
    "iso-grid": { name: "Isometric habit grid", kind: "number", sfx: "tick",
      when: "Days or tasks done as an isometric grid: tiles rise one after another, the done ones lit in the accent.", fill: { cols: 6, rows: 5, done: 21, label: "21 days in a row" },
      build(b, f, k) { const w = k.w, C = f.cols || 6, R = f.rows || 5, s = Math.min(k.W / ((C + R) * C30 * 1.12), 70), pr = isoP(k.W / 2 + (R - C) * C30 * s * 0.5, k.H * 0.2, s), sv = layer(k.W, k.H); b.append(sv);
        const N = C * R, done = Math.min(N, Number(f.done || 0)), t0 = k.at + 0.3, span = Math.max(0.8, Math.min(1.8, k.to - k.at - 1));
        for (let i = 0; i < N; i++) { const x = i % C, y = Math.floor(i / C), g = svg("g", {}); sv.append(g); const on = i < done, p = prism(g, pr, x * 1.15, y * 1.15, 1, 1, on ? w.accent : "#3a3735"); p.set(0.12);
          if (on) k.d.fn(t0 + (i / Math.max(1, done)) * span, 0.35, "power3.out", (q) => p.set(0.12 + 0.5 * q)); }
        const lb = h("div", abs(0, k.H - 70, k.W, 60, { textAlign: "center", fontFamily: w.display, fontWeight: 800, fontSize: "46px" }), f.label || ""); b.append(lb); k.d.add(lb, "word-rise", t0 + span); } },
    "iso-card": { name: "Isometric card", kind: "number", sfx: "none",
      when: "One stat on a card lying in an isometric view, floating over its shadow: a result, a price, a score.", fill: { kicker: "revenue", value: "$12,400", line: "this month" },
      build(b, f, k) { const w = k.w, s = Math.min(k.W / 6, k.H / 4.2), pr = isoP(k.W / 2, k.H * 0.34, s), sv = layer(k.W, k.H); b.append(sv);
        const shadow = svg("polygon", { points: pts([pr(-1.6, -1.1, 0), pr(1.6, -1.1, 0), pr(1.6, 1.1, 0), pr(-1.6, 1.1, 0)]), fill: "rgba(0,0,0,.35)" }); shadow.style.filter = "blur(10px)"; sv.append(shadow);
        const g = svg("g", {}); sv.append(g); const p = prism(g, pr, -1.6, -1.1, 3.2, 2.2, PAPER); p.set(0.16);
        // the type lies on the card's top face (an affine map of the iso plane)
        const o = pr(-1.6, -1.1, 0.16), tg = svg("g", { transform: `matrix(${C30 * s / 100} ${0.5 * s / 100} ${-C30 * s / 100} ${0.5 * s / 100} ${o[0]} ${o[1]})` }); g.append(tg);
        const tx = (y, txt, sz, col, wt, fam) => { const e = svg("text", { x: 22, y, "font-size": sz, fill: col, "font-weight": wt, "font-family": fam }); e.textContent = txt; tg.append(e); return e; };
        tx(48, String(f.kicker || "").toUpperCase(), 16, w.accent, 700, w.font); tx(118, f.value || "", 56, INK, 800, w.display); tx(160, f.line || "", 20, "rgba(0,0,0,.55)", 600, w.font);
        k.d.add(sv, "blur-reveal", k.at); along(k, (t) => { const y = -10 - 8 * Math.sin((t - k.at) * 1.6); g.setAttribute("transform", `translate(0 ${y.toFixed(1)})`); shadow.style.opacity = String(0.75 + 0.2 * Math.sin((t - k.at) * 1.6)); }); } },

    // -- Text mask (the take seen through the letters: the zone blends with the take under it) ------------------------
    "mask-word": { name: "Word cut from black", kind: "title", sfx: "none",
      when: "A black page with one giant word, your take showing through the letters. A cutaway beat (under 2 s): the word, then back to you.", fill: { word: "focus" },
      build(b, f, k) { const w = k.w; b.style.mixBlendMode = "multiply";
        const el = h("div", abs(0, 0, k.W, k.H, { background: "#000", display: "grid", placeItems: "center", overflow: "hidden" })), sp = h("span", condS(w, { fontSize: fitCond(f.word, k.W * 0.94, k.H * 0.6) + "px", color: "#fff" }, f.word), f.word || "");
        el.append(sp); b.append(el); shrinkFit(k, sp, k.W * 0.94); k.d.add(el, "cut", k.at); k.d.add(sp, "blur-reveal", k.at);
        along(k, (t) => { sp.style.scale = String(1 + 0.05 * clamp01((t - k.at) / Math.max(0.5, k.to - k.at))); }); } },
    "mask-open": { name: "Word opens into the take", kind: "title", sfx: "none",
      when: "A transition: one word on black with the take inside it, then the word rushes toward the camera until the take fills the frame.", fill: { word: "watch" },
      build(b, f, k) { const w = k.w; b.style.mixBlendMode = "multiply";
        const el = h("div", abs(0, 0, k.W, k.H, { background: "#000", overflow: "hidden" })), fs = fitCond(f.word, k.W * 0.9, k.H * 0.5);
        const sp = h("div", abs(0, 0, k.W, k.H, { display: "grid", placeItems: "center", transformOrigin: "50% 50%" }), h("span", condS(w, { fontSize: fs + "px", color: "#fff" }, f.word), f.word || ""));
        el.append(sp); b.append(el); shrinkFit(k, sp.firstChild, k.W * 0.9); k.d.add(sp, "blur-reveal", k.at); const t1 = f.open ?? Math.max(k.at + 0.9, k.to - 0.8);
        // the open: scale through the word (expo in), then the black is gone
        k.d.fn(t1, 0.6, "expo.in", (q) => { sp.style.scale = String(1 + 34 * q); el.style.background = q > 0.85 ? `rgba(0,0,0,${(1 - (q - 0.85) / 0.15).toFixed(3)})` : "#000"; });
        k.d.fn(t1 + 0.6, 0.05, "none", (q) => { el.style.opacity = String(1 - q); }); } },
    "mask-cut": { name: "Word cut from paper", kind: "title", sfx: "none",
      when: "A light paper strip above your head with the word cut out of it: the room shows through the letters.", fill: { word: "simple", kicker: "keep it" },
      build(b, f, k) { const w = k.w; b.style.mixBlendMode = "screen";
        const el = h("div", abs(0, 0, k.W, k.H, { background: PAPER, borderRadius: "18px", rotate: "-2deg", display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", overflow: "hidden" }));
        const sp = h("span", condS(w, { fontSize: fitCond(f.word, k.W * 0.9, k.H * 0.78) + "px", color: "#000" }, f.word), f.word || "");
        el.append(caps(w, f.kicker || "", { fontSize: "26px", color: "#000", marginBottom: "6px" }), sp); b.append(el); shrinkFit(k, sp, k.W * 0.9); k.d.add(el, "settle-in", k.at); k.d.add(sp, "mask-up", k.at + 0.2); } },

    // -- Paper cut ----------------------------------------------------------------------------------------------------
    "paper-words": { name: "Cut-out paper words", kind: "title", sfx: "paper",
      when: "The line as torn paper scraps, one word per scrap in mixed type, each landing a little tilted on its word.", fill: { text: "this changed everything", accent: "everything" },
      build(b, f, k) { const w = k.w, ws = wordsOf(f.text), n = ws.length, row = h("div", abs(0, 0, k.W, k.H, { display: "flex", flexWrap: "wrap", alignContent: "center", justifyContent: "center", gap: "14px 18px" }));
        const tones = [PAPER, "#e9dfcf", "#ffffff", "#d8cdbd"], fs = Math.min(96, k.H / (n > 3 ? 2.6 : 1.8));
        ws.forEach((wd, i) => { const acc = accented(wd, f.accent), r = (rnd(i, 3) - 0.5) * 9, t = when(k, f, i, 0.28);
          const clip = `polygon(${[0, 1, 2, 3, 4, 5, 6].map((j) => `${(j / 6) * 100}% ${(rnd(i * 7 + j, 5) * 7).toFixed(1)}%`).join(",")}, ${[6, 5, 4, 3, 2, 1, 0].map((j) => `${(j / 6) * 100}% ${(93 + rnd(i * 7 + j, 9) * 7).toFixed(1)}%`).join(",")})`;
          const sc = h("span", { display: "inline-block", padding: "14px 24px 18px", background: acc ? w.accent : tones[i % tones.length], color: acc ? "#fff" : INK, clipPath: clip, rotate: r.toFixed(1) + "deg",
            fontFamily: i % 3 === 1 ? SERIF(w) : i % 3 === 2 ? COND(w) : w.display, fontStyle: i % 3 === 1 ? "italic" : "normal", fontStretch: i % 3 === 2 ? "75%" : "100%", fontWeight: i % 3 === 1 ? 400 : 800, fontSize: fs * (i % 3 === 1 ? 1.12 : 1) + "px", lineHeight: 1, filter: "drop-shadow(0 8px 14px rgba(0,0,0,.35))" }, wd);
          row.append(sc); k.d.add(sc, "img-drop", t); });
        b.append(row); } },

    // -- Social proof (Yanny's Instagram cards, in our look) --------------------------------------------------------
    "mac-window": { name: "App window playing a clip", kind: "picture", sfx: "none",
      when: "A screen recording or a clip in a desktop app window above your head, with the title bar and the app's name. In an edit pass fill.src (the clip) and fill.from.", fill: { app: "AURAi", title: "sorting my footage" },
      build(b, f, k) { const w = k.w, el = h("div", abs(0, 0, k.W, k.H, { borderRadius: "22px", overflow: "hidden", background: "#f4f1ec", boxShadow: "0 30px 70px rgba(0,0,0,.4)", border: "1px solid rgba(0,0,0,.12)" }));
        const bar = h("div", abs(0, 0, k.W, 54, { display: "flex", alignItems: "center", gap: "10px", padding: "0 20px", background: "#ebe6df", borderBottom: "1px solid rgba(0,0,0,.08)", color: "rgba(0,0,0,.6)", fontFamily: w.font, fontSize: "24px", fontWeight: 600 }));
        ["#ff5f57", "#febc2e", "#28c840"].forEach((c) => bar.append(h("i", { flex: "none", width: "16px", height: "16px", borderRadius: "50%", background: c })));
        bar.append(h("span", { marginLeft: "14px", color: INK }, f.app || ""), h("span", null, " · " + (f.title || "")));
        const view = h("div", abs(0, 54, k.W, k.H - 54, { overflow: "hidden", background: "#111" })); view.append(takeEl(f, k));
        el.append(bar, view); b.append(el); k.d.add(el, "blur-reveal", k.at); } },
    "ig-notifs": { name: "Notification stack", kind: "ui", sfx: "pop",
      when: "Proof landing: notifications stack up above your head one by one (new comments, follows, orders), the newest on top.", fill: { items: [{ text: "1,204 new likes", when: "2m" }, { text: "312 new followers", when: "1m" }, { text: "7,173 new comments", when: "now" }] },
      build(b, f, k) { const w = k.w, it = f.items, n = it.length, ch = Math.min(118, k.H / 2.4), gap = 16, cards = [];
        it.forEach((x, i) => { const t = when(k, f, i, 0.5), el = h("div", abs(0, 0, k.W, ch, { background: "rgba(250,248,245,.96)", borderRadius: "28px", display: "flex", alignItems: "center", gap: "22px", padding: "0 28px", color: INK, fontFamily: w.font, boxShadow: "0 18px 40px rgba(0,0,0,.28)" }));
          const ic = h("span", { flex: "none", width: ch * 0.56 + "px", height: ch * 0.56 + "px", borderRadius: "16px", background: w.accent, display: "grid", placeItems: "center" }); const hs = svg("svg", { viewBox: "0 0 24 24", width: ch * 0.3, height: ch * 0.3 }); hs.append(svg("path", { d: "M12 20 C 5 15, 2 11.5, 2 8 A 4.6 4.6 0 0 1 12 5.6 A 4.6 4.6 0 0 1 22 8 C 22 11.5, 19 15, 12 20 Z", fill: "#fff" })); ic.append(hs);
          el.append(ic, h("div", { flex: "1", fontSize: Math.min(38, ch * 0.32) + "px", fontWeight: 700 }, x.text), h("span", { fontSize: "24px", color: "rgba(0,0,0,.45)", fontWeight: 600 }, x.when || ""));
          b.append(el); cards.push([el, t]); k.d.add(el, "blur-reveal", t); });
        // the newest lands on top, the older ones slide down a row (one writer per card: translate)
        along(k, (tt) => cards.forEach(([el, t], i) => { let y = 0; for (let j = i + 1; j < n; j++) y += (ch + gap) * seg(tt, cards[j][1], 0.45, "power3.inOut"); el.style.translate = `0 ${y.toFixed(1)}px`; el.style.zIndex = String(i); })); } },
    "follower-stat": { name: "Followers stat card", kind: "number", sfx: "counter",
      when: "A result in one card: '+7,000 new followers', the number counting up, a small arrow.", fill: { label: "new followers", to: 7000, prefix: "+" },
      build(b, f, k) { const w = k.w, cw = Math.min(k.W, 520), el = h("div", abs((k.W - cw) / 2, 0, cw, Math.min(k.H, 190), dk(w, { borderRadius: "30px", padding: "24px 34px", display: "flex", flexDirection: "column", justifyContent: "center" })));
        const v = h("span", { fontFamily: w.display, fontWeight: 800, fontSize: "88px", lineHeight: 1, letterSpacing: "-.02em" }, (f.prefix || "") + "0");
        const ar = svg("svg", { viewBox: "0 0 24 24", width: 44, height: 44 }); ar.append(svg("path", { d: "M5 17 L12 8 L19 17", fill: "none", stroke: w.accent, "stroke-width": 3.4, "stroke-linecap": "round", "stroke-linejoin": "round" }));
        el.append(caps(w, f.label || "", { fontSize: "22px", color: "rgba(255,255,255,.7)" }), h("div", { display: "flex", alignItems: "center", gap: "14px" }, [v, ar]));
        b.append(el); k.d.add(el, "blur-reveal", k.at); k.d.count(v, 0, Number(f.to || 0), k.at + 0.3, { fmt: (x) => (f.prefix || "") + Math.round(x).toLocaleString("en-US"), dur: 1.2 }); } },
    "dm-stack": { name: "DM bubbles", kind: "ui", sfx: "pop",
      when: "Messages people sent you, as chat bubbles arriving one by one above your head ('link pls').", fill: { items: ["how do I get the sorting one?", "link pls", "need this for my page"] },
      build(b, f, k) { const w = k.w, it = f.items, n = it.length, bh = Math.min(92, k.H / (n + 0.6)), gap = 14;
        it.forEach((x, i) => { const t = when(k, f, i, 0.5), y = i * (bh + gap), av = h("span", abs(0, y + bh - 56, 56, 56, { borderRadius: "50%", background: tones(w)[i % TONES.length], border: "3px solid rgba(255,255,255,.8)" }));
          const bu = h("div", abs(74, y, null, bh, { width: "auto", maxWidth: k.W - 90 + "px", display: "flex", alignItems: "center", padding: "0 30px", borderRadius: "34px 34px 34px 10px", background: oldLook(w) ? "rgba(248,246,242,.96)" : w.card, border: oldLook(w) ? "none" : `2px solid ${w.line}`, color: ink(w), fontFamily: w.font, fontSize: Math.min(36, bh * 0.4) + "px", fontWeight: 600, whiteSpace: "nowrap", boxShadow: "0 14px 32px rgba(0,0,0,.25)" }), x);
          b.append(av, bu); k.d.add(av, "fade", t); k.d.add(bu, "blur-reveal", t); }); } },
    "auto-reply": { name: "Auto-reply on + sent", kind: "ui", sfx: "tick",
      when: "Showing a system at work: an 'Auto-reply' switch turns on, then 'link sent ✓' pills drop under it.", fill: { label: "Auto-reply", pills: ["link sent", "link sent", "link sent"] },
      build(b, f, k) { const w = k.w, rh = Math.min(110, k.H * 0.36), cw = Math.min(k.W, 620), x0 = (k.W - cw) / 2, el = h("div", abs(x0, 0, cw, rh, dk(w, { borderRadius: "30px", display: "flex", alignItems: "center", padding: "0 30px", fontSize: "38px", fontWeight: 700 })));
        const track = h("span", { marginLeft: "auto", width: "104px", height: "58px", borderRadius: "29px", background: "rgba(255,255,255,.2)", position: "relative", flex: "none" }), knob = h("i", abs(5, 5, 48, 48, { borderRadius: "50%", background: "#fff", boxShadow: "0 3px 8px rgba(0,0,0,.3)" }));
        track.append(knob); el.append(h("span", null, f.label || ""), track); b.append(el); k.d.add(el, "blur-reveal", k.at);
        const ton = k.at + 0.55; k.d.fn(ton, 0.3, "power3.inOut", (q) => { knob.style.left = 5 + 46 * q + "px"; track.style.background = q > 0.5 ? w.accent : "rgba(255,255,255,.2)"; });
        (f.pills || []).forEach((p, i) => { const t = (f.times && f.times[i]) ?? ton + 0.45 + i * 0.35, pl = h("div", abs(x0 + 20 + (i % 2) * 70, rh + 18 + i * 64, null, 54, { width: "auto", display: "flex", alignItems: "center", gap: "8px", padding: "0 20px", borderRadius: "27px", background: rgba(w.accent, 0.92), color: "#fff", fontFamily: w.font, fontSize: "26px", fontWeight: 700, whiteSpace: "nowrap", rotate: (i % 2 ? 2 : -2) + "deg" }), [p, tick("#fff")]);
          pl.lastChild.setAttribute("width", "24"); pl.lastChild.setAttribute("height", "24"); b.append(pl); k.d.add(pl, "drop-in", t); }); } },
    "file-chips": { name: "File chips", kind: "ui", sfx: "pop",
      when: "Raw files coming in: chips like 'IMG_4821.MOV' drop in one by one above your head.", fill: { items: ["IMG_4821.MOV", "IMG_4822.MOV", "IMG_4825.MOV"] },
      build(b, f, k) { const w = k.w, it = f.items, n = it.length, ch = 74;
        it.forEach((x, i) => { const t = when(k, f, i, 0.32), cw = 380, px = (k.W - cw) / 2 + (i - (n - 1) / 2) * 120, py = (k.H - ch) / 2 + (i % 2 ? 30 : -30) * (n > 1 ? 1 : 0);
          const ic = svg("svg", { viewBox: "0 0 24 24", width: 30, height: 30 }); ic.append(svg("rect", { x: 3, y: 5, width: 18, height: 14, rx: 3, fill: "none", stroke: w.accent, "stroke-width": 2.4 }), svg("path", { d: "M10 9.5 L15 12 L10 14.5 Z", fill: w.accent }));
          const el = h("div", abs(px, py, cw, ch, dk(w, { display: "flex", alignItems: "center", gap: "12px", padding: "0 24px", fontFamily: '"Geist Mono", ui-monospace, monospace', fontSize: "28px", fontWeight: 500, rotate: ((rnd(i, 2) - 0.5) * 8).toFixed(1) + "deg" })), [ic, x]);
          b.append(el); k.d.add(el, "img-drop", t); }); } },
    "time-chip": { name: "Time chip", kind: "ui", sfx: "none",
      when: "A small chip with the time of the moment ('2:07 AM'), for a late-night or early-morning beat.", fill: { time: "2:07 AM" },
      build(b, f, k) { const w = k.w, el = h("div", abs(0, (k.H - 76) / 2, null, 76, dk(w, { width: "auto", display: "inline-flex", alignItems: "center", gap: "14px", padding: "0 28px 0 22px", fontSize: "34px", fontWeight: 650 })));
        const moon = svg("svg", { viewBox: "0 0 24 24", width: 32, height: 32 }); moon.append(svg("path", { d: "M20 14.5 A 8.5 8.5 0 1 1 9.5 4 A 6.8 6.8 0 0 0 20 14.5 Z", fill: w.accent }));
        el.append(moon, h("span", null, f.time || "")); b.append(el); k.d.add(el, "blur-reveal", k.at); } },
    "offer-ticket": { name: "Offer ticket", kind: "title", sfx: "paper",
      when: "Your offer as a tilted ticket above your head (a small kicker, the name in a serif) with a pill under it ('available now ✓').", fill: { kicker: "a lesson on its own", title: "Sorting", sub: "lesson", pill: "available now" },
      build(b, f, k) { const w = k.w, tw = Math.min(k.W * 0.78, 640), th = Math.min(k.H * 0.62, 250), x0 = (k.W - tw) / 2;
        const notch = "radial-gradient(circle 26px at 0 50%, #0000 97%, #000) left/51% 100% no-repeat, radial-gradient(circle 26px at 100% 50%, #0000 97%, #000) right/51% 100% no-repeat";
        const el = h("div", abs(x0, 0, tw, th, { background: PAPER, color: INK, borderRadius: "18px", rotate: "-4deg", display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", WebkitMask: notch, mask: notch, fontFamily: w.font }));
        el.append(h("div", { position: "absolute", left: "34px", right: "34px", top: "16px", bottom: "16px", border: `2px dashed ${rgba(w.accent, 0.5)}`, borderRadius: "10px" }), h("div", { fontSize: "26px", fontWeight: 600, color: "rgba(0,0,0,.55)" }, f.kicker || ""),
          h("div", { display: "flex", alignItems: "baseline", gap: "14px" }, [ser(w, f.title || "", { fontSize: th * 0.42 + "px", color: w.accent, lineHeight: 1 }), h("span", { fontSize: th * 0.17 + "px", fontWeight: 700 }, f.sub || "")]));
        const sh = h("div", abs(x0, 0, tw, th, { rotate: "-4deg", borderRadius: "18px", boxShadow: "0 26px 60px rgba(0,0,0,.4)" }));
        const pl = h("div", abs(k.W / 2 - 160, th + 20, 320, 66, { display: "flex", alignItems: "center", justifyContent: "center", gap: "10px", borderRadius: "33px", background: w.accent, color: "#fff", fontFamily: w.font, fontSize: "30px", fontWeight: 700, rotate: "2deg", boxShadow: `0 12px 30px ${rgba(w.accent, 0.4)}` }), [f.pill || "", tick("#fff")]);
        b.append(sh, el, pl); k.d.add(sh, "fade", k.at + 0.1); k.d.add(el, "settle-in", k.at); if (f.pill) k.d.add(pl, "drop-in", (f.times && f.times[0]) ?? k.at + 0.7); else pl.remove(); } },
    "reaction-pill": { name: "Reaction stickers", kind: "ui", sfx: "pop",
      when: "Small pill stickers that react to what you just said ('got the answer ✓', 'still waiting ••'), one at a time near your head.", fill: { items: [{ text: "got the answer", mark: "✓" }, { text: "still waiting", mark: "••" }] },
      build(b, f, k) { const w = k.w, it = f.items, n = it.length, spots = [[0.58, 0.18], [0.04, 0.5], [0.5, 0.62], [0.08, 0.1]];
        it.forEach((x, i) => { const t = when(k, f, i, Math.max(0.6, (k.to - k.at - 0.4) / n)), t2 = i < n - 1 ? when(k, f, i + 1, Math.max(0.6, (k.to - k.at - 0.4) / n)) : k.to, [sx, sy] = spots[i % spots.length];
          const el = h("div", abs(sx * k.W * 0.7, sy * (k.H - 64), null, 64, { width: "auto", display: "inline-flex", alignItems: "center", gap: "10px", padding: "0 24px", borderRadius: "32px", background: i % 2 ? pap(w) : w.accent, color: i % 2 ? ink(w) : "#fff", fontFamily: w.font, fontSize: "28px", fontWeight: 700, whiteSpace: "nowrap", rotate: (i % 2 ? 3 : -3) + "deg", boxShadow: "0 12px 28px rgba(0,0,0,.3)" }), [x.text, h("span", { color: i % 2 ? w.accent : "#fff" }, x.mark || "")]);
          b.append(el); k.d.win(el, t, t2); k.d.add(el, "blur-reveal", t); }); } },
  });

  // ---- PROMPT-MOTION PATTERNS (2026-11-06, research/prompt-motion-study-2026-11-06.md) -------------------------------
  // Patterns learned from prompt-motion.com (videos + prompts belong to their creators; robots: use=reference, ai-train=no,
  // so these are our own builds of the PATTERN, never a copy of a frame or a prompt). Each piece carries `recipe` (what it
  // is made of, timed in seconds, its variations) and `fillMy` (the Burmese twin, gated with /burmese check.py).
  // Every move obeys AuraMotion.RULES: no CSS blur on anything that travels, no loops, ≤ 2 overshoots, exits ease in,
  // one thread object that never teleports, one accent. Every value is a pure function of time (seek-safe).
  const isMy = (s) => /[က-႟]/.test(String(s || ""));
  /** Burmese display words sit ~2/3 the Latin size and need taller lines (feedback_bilingual_styles) */
  const tsz = (s, px) => (isMy(s) ? Math.round(px * 0.68) : px), tlh = (s, lh) => (isMy(s) ? Math.max(1.45, lh) : lh);
  const myDigits = (s) => String(s).replace(/\d/g, (d) => "၀၁၂၃၄၅၆၇၈၉"[Number(d)]);
  const lerp = (a, b, p) => a + (b - a) * p;
  /** a damped spring as DATA (the curve a graph draws): rises, overshoots ~18 %, settles by x = 0.62 */
  const springCurve = (x) => { if (x <= 0) return 0; const t = Math.min(1, x / 0.62) * 9.2; return 1 - Math.exp(-0.55 * t) * Math.cos(1.05 * t) * (x >= 0.62 ? Math.max(0, 1 - (x - 0.62) * 8) : 1); };
  Object.assign(P, {
    "spring-graph": { name: "Spring graph + number", kind: "number", sfx: "counter", accent: "#ff3b24",
      when: "One result that went up: a dot climbs a line, overshoots the old level, settles on it, and the number lands at the peak.",
      fill: { label: "Shots on target", sub: "this week", value: "+22%", look: "card" },
      fillMy: { label: "ဂိုးပေါက်ထဲ ကန်တဲ့ shot", sub: "တစ်ပတ်မှာ", value: "+၂၂%" },
      recipe: { pattern: "one thread + data spring", from: "ultimaxbt-bbebf5 (dot rides a spring graph to a % label)",
        timing: "card 0 s (settle-in) · label writes on 0.15 s while the axes draw 0.15–0.5 s · target line wipes 0.55 s · dot + line climb 0.8–2.1 s on power2.out (the climb is seen, the settle is long) · value chip lands at the overshoot peak (~1.1 s) · hold",
        layers: "card · faint axes · dashed target line · accent curve revealed by a moving mask · accent dot riding the SAME curve · white chip",
        type: "label 38 px Geist 600 muted, value 64 px display 800 in a white chip", colour: "one accent (curve + dot); everything else white / grey",
        variations: ["look: card (on a dark card) or bare (lines straight on the take)", "points: a real series instead of the spring shape", "value placed at the peak or at the end of the line"] },
      build(b, f, k) { const w = k.w, bare = f.look === "bare", W = k.W, H = Math.min(k.H, 760), y0 = (k.H - H) / 2;
        const el = h("div", abs(0, y0, W, H, bare ? {} : card(w, { overflow: "hidden" }))); b.append(el); k.d.add(el, bare ? "cut" : "settle-in", k.at);
        const pad = 56, lab = h("div", abs(pad, 44, W - pad * 2, null, { fontFamily: w.font, fontWeight: 600, fontSize: tsz(f.label, 38) + "px", lineHeight: tlh(f.label, 1.2), color: w.muted, whiteSpace: "nowrap" }), [h("span", { color: w.text }, f.label), f.sub ? "  ·  " + f.sub : ""]);
        el.append(lab); k.d.add(lab, "write-on", k.at + 0.15);
        const gx = pad + 10, gy = 170, gw = W - pad * 2 - 20, gh = H - gy - 70, lay = layer(W, H); el.append(lay);
        const ax = svg("path", { d: `M${gx} ${gy} L${gx} ${gy + gh} L${gx + gw} ${gy + gh}`, fill: "none", stroke: "rgba(255,255,255,.35)", "stroke-width": 4, "stroke-linecap": "round" }); lay.append(ax); k.d.draw(ax, k.at + 0.15, { dur: 0.35, ease: "e.out" });
        const lvl = gy + gh * 0.42, tgt = h("div", abs(gx, lvl - 1, gw, 0, { borderTop: "3px dashed rgba(255,255,255,.28)" })); el.append(tgt); k.d.add(tgt, "wipe-in", k.at + 0.55);
        const yAt = (x) => gy + gh - springCurve(x) * (gy + gh - lvl), N = 90, pts = Array.from({ length: N + 1 }, (_, i) => [gx + (i / N) * gw, yAt(i / N)]);
        const cl = svg("path", { d: "M" + pts.map((p) => p.map((v) => v.toFixed(1)).join(" ")).join(" L"), fill: "none", stroke: w.accent, "stroke-width": 7, "stroke-linecap": "round", "stroke-linejoin": "round" });
        const cw = h("div", abs(0, 0, W, H, { overflow: "visible" })), cs = layer(W, H); cs.append(cl); cw.append(cs); el.append(cw);
        const dot = h("div", abs(0, 0, 34, 34, { borderRadius: "50%", background: w.accent, boxShadow: `0 0 0 8px ${w.soft}` })); el.append(dot);
        const t0 = k.at + 0.8, dur = 1.3, peakX = (() => { let bx = 0, by = 1e9; for (let i = 0; i <= N; i++) { const y = yAt(i / N); if (y < by) { by = y; bx = i / N; } } return bx; })();
        k.d.fn(t0, dur, "power2.out", (p) => { const x = gx + p * gw; cw.style.clipPath = `inset(0 ${W - x - 4}px 0 0)`; dot.style.left = x - 17 + "px"; dot.style.top = yAt(p) - 17 + "px"; dot.style.visibility = p <= 0 ? "hidden" : "visible"; });
        // the chip lands on the frame the dot passes the peak (e.out inverted: when does progress reach peakX?)
        let tp = 0; { const e = M.ease("power2.out"); for (let q = 0; q <= 1; q += 0.005) if (e(q) >= peakX) { tp = q; break; } }
        const chip = h("div", abs(gx + peakX * gw - 30, yAt(peakX) - 118, null, 84, { width: "auto", padding: "0 26px", borderRadius: "22px", background: "#fff", color: "#0a0a0a", display: "flex", alignItems: "center", fontFamily: w.display, fontWeight: 800, fontSize: tsz(f.value, 58) + "px", whiteSpace: "nowrap" }), f.value);
        el.append(chip); k.d.add(chip, "chip-pop", t0 + tp * dur - 0.05); } },

    "slider-count": { name: "Slider that counts", kind: "number", sfx: "tick", accent: "#ff3b24",
      when: "A number you built up to (reps, touches, hours, days): a knob slides along a track while its bubble counts, then a small 'done' chip.",
      fill: { label: "Daily touches", to: 500, end: "Done" },
      fillMy: { label: "တစ်နေ့ touch အရေအတွက်", to: 500, end: "ပြီးပါပြီ", digits: "my" },
      recipe: { pattern: "value rides the object", from: "rossaxbt-94583b (a slider whose bubble counts to 100)",
        timing: "panel 0 s (settle-in) · label writes on 0.1 s · knob travels 0.5–2.1 s on power2.inOut, bubble = round(progress × to) every frame · passed ticks turn accent · done chip 2.25 s",
        layers: "dark pill panel · track · accent fill · 11 ticks · white knob · bubble with the number · done chip", type: "label 36 px Geist 650, bubble 40 px display 800, chip 32 px",
        colour: "accent fill and passed ticks only", variations: ["to: any number (with %, k, h)", "end chip off (end: '')", "two sliders that settle on a before / after"] },
      build(b, f, k) { const w = k.w, W = k.W, H = Math.min(k.H, 300), el = h("div", abs(0, (k.H - H) / 2, W, H, dk(w, { borderRadius: "44px" }))); b.append(el); k.d.add(el, "settle-in", k.at);
        const lab = h("div", abs(48, 34, W - 340, null, { fontWeight: 650, fontSize: tsz(f.label, 38) + "px", lineHeight: tlh(f.label, 1.2), whiteSpace: "nowrap" }), f.label); el.append(lab); k.d.add(lab, "write-on", k.at + 0.1);
        const tx = 60, tw = W - 120, ty = H - 92, tr = h("div", abs(tx, ty, tw, 10, { borderRadius: "5px", background: "rgba(255,255,255,.14)" })), fl = h("div", abs(tx, ty, 0, 10, { borderRadius: "5px", background: w.accent }));
        const ticks = Array.from({ length: 11 }, (_, i) => { const t = h("div", abs(tx + (i / 10) * tw - 2, ty + 26, 4, 14, { borderRadius: "2px", background: "rgba(255,255,255,.25)" })); el.append(t); return t; });
        const knob = h("div", abs(tx - 28, ty - 23, 56, 56, { borderRadius: "50%", background: "#fff", boxShadow: "0 6px 18px rgba(0,0,0,.45)" })), bub = h("div", abs(0, ty - 104, 120, 64, { borderRadius: "16px", background: "#2a2a2a", display: "grid", placeItems: "center", fontFamily: w.display, fontWeight: 800, fontSize: "40px", color: "#fff" }), "0");
        el.append(tr, fl, knob, bub); [tr, fl, knob, bub].forEach((x) => k.d.add(x, "cut", k.at + 0.25));
        const to = Number(f.to) || 100, fmt = (v) => (f.digits === "my" ? myDigits(v) : String(v)), t0 = (f.times && f.times[0]) ?? k.at + 0.5;
        k.d.fn(t0, 1.6, "power2.inOut", (p) => { const x = tx + p * tw; knob.style.left = x - 28 + "px"; fl.style.width = p * tw + "px"; bub.style.left = x - 60 + "px"; bub.textContent = fmt(Math.round(p * to));
          ticks.forEach((t, i) => { t.style.background = i / 10 <= p + 1e-6 && p > 0 ? w.accent : "rgba(255,255,255,.25)"; }); });
        if (f.end) { const c = h("div", abs(W - 270, 30, 230, 70, { borderRadius: "35px", background: "#fff", color: "#0a0a0a", display: "flex", alignItems: "center", justifyContent: "center", gap: "10px", fontWeight: 750, fontSize: tsz(f.end, 32) + "px", lineHeight: tlh(f.end, 1.1), whiteSpace: "nowrap" }), [tick("#0a0a0a"), f.end]);
          el.append(c); k.d.add(c, "cut", t0 + 1.75); } } },

    "fill-steps": { name: "Steps fill the glass", kind: "list", sfx: "tick", accent: "#ff3b24",
      when: "3–5 things that add up to one result: each named step pours a layer into a glass, the list beside it builds, the glass ends full.",
      fill: { title: "What builds a player", steps: ["Sleep", "Food", "Training", "Recovery"] },
      fillMy: { title: "ကစားသမား တစ်ယောက် ဖြစ်လာဖို့", steps: ["အိပ်ရေး", "အစားအသောက်", "Training", "Recovery"] },
      recipe: { pattern: "container fills step by step", from: "ror-fly-9950f1 + sarut0bisasuke-cefa43 (a glass fills ingredient by ingredient)",
        timing: "title writes on 0 s · glass outline draws 0.1–0.55 s · step i at 0.75 + 0.7 i s: its layer rises 0.4 s (e.out) and its row cuts on (the pour is the one move); the last row stays white, earlier rows grey · hold full",
        layers: "title · glass outline (one stroke) · layers clipped inside the glass · numbered list", type: "title 52 px display 800, rows 44 px Geist 650, numbers 28 px",
        colour: "layers are the accent at falling strength (100 / 72 / 50 / 34 %), list white → grey", variations: ["container: glass, jar, battery, bar", "steps 3–5", "word-timed (times[i]) on the voice"] },
      build(b, f, k) { const w = k.w, W = k.W, H = k.H, steps = (f.steps || []).slice(0, 5), n = Math.max(1, steps.length);
        const tt = h("div", abs(0, 0, W, null, { fontFamily: w.display, fontWeight: 800, fontSize: tsz(f.title, 54) + "px", lineHeight: tlh(f.title, 1.05), letterSpacing: isMy(f.title) ? "0" : "-.02em", whiteSpace: "nowrap" }), f.title || "");
        b.append(tt); k.d.add(tt, "write-on", k.at); shrinkFit(k, tt, W);
        const gx = 30, gyT = 150, gw = 330, gh = Math.min(H - gyT - 30, 580), inset = 26, lay = layer(W, H); b.append(lay);
        const shape = `M${gx} ${gyT} L${gx + gw} ${gyT} L${gx + gw - inset} ${gyT + gh - 18} Q${gx + gw - inset} ${gyT + gh} ${gx + gw - inset - 18} ${gyT + gh} L${gx + inset + 18} ${gyT + gh} Q${gx + inset} ${gyT + gh} ${gx + inset} ${gyT + gh - 18} Z`;
        const cid = "pmglass" + Math.round(rnd(W + H + n, 3) * 1e6), defs = svg("defs", {}), cp = svg("clipPath", { id: cid }); cp.append(svg("path", { d: shape })); defs.append(cp); lay.append(defs);
        const g = svg("g", { "clip-path": `url(#${cid})` }); lay.append(g);
        const outline = svg("path", { d: shape, fill: "none", stroke: "rgba(255,255,255,.7)", "stroke-width": 5, "stroke-linejoin": "round" }); lay.append(outline); k.d.draw(outline, k.at + 0.1, { dur: 0.45, ease: "e.out" });
        const top = gyT + 40, lh = (gyT + gh - top) / n, alpha = [1, 0.72, 0.5, 0.34, 0.24], rowY0 = gyT + 10, rowH = Math.min(118, (gh - 10) / n);
        steps.forEach((s, i) => { const t = (f.times && f.times[i] != null ? f.times[i] : k.at + 0.75 + i * 0.7);
          const yb = gyT + gh - i * lh, r = svg("rect", { x: gx - 10, y: yb, width: gw + 20, height: 0, fill: w.accent, opacity: alpha[i] }); g.append(r);
          const ln = svg("line", { x1: gx, x2: gx + gw, y1: yb - lh, y2: yb - lh, stroke: "rgba(0,0,0,.35)", "stroke-width": 3, opacity: 0 }); g.append(ln);
          k.d.fn(t, 0.4, "e.out", (p) => { r.setAttribute("y", yb - p * lh); r.setAttribute("height", p > 0 ? p * lh + 1 : 0); ln.setAttribute("opacity", p >= 1 && i < n - 1 ? 1 : 0); });
          const row = h("div", abs(gw + 90, rowY0 + i * rowH, W - gw - 90, rowH, { display: "flex", alignItems: "center", gap: "22px" }));
          const num = h("div", { flex: "none", width: "54px", height: "54px", borderRadius: "50%", border: `3px solid ${w.accent}`, display: "grid", placeItems: "center", fontFamily: w.display, fontWeight: 800, fontSize: "28px", color: "#fff" }, isMy(f.title) ? myDigits(i + 1) : String(i + 1));
          const tx = h("div", { fontWeight: 650, fontSize: tsz(s, 46) + "px", lineHeight: tlh(s, 1.1), whiteSpace: "nowrap" }, s);
          row.append(num, tx); b.append(row); k.d.add(row, "cut", t);   // the row just appears on its word: the pour is the motion
          if (i < n - 1) k.d.set(tx, { color: "rgba(255,255,255,.45)" }, (f.times && f.times[i + 1] != null ? f.times[i + 1] : k.at + 0.75 + (i + 1) * 0.7)); }); } },

    "strike-swap": { name: "Strike, then underline", kind: "compare", sfx: "error", accent: "#ff3b24",
      when: "Correct a common belief: the red line strikes the wrong idea, then slides down and underlines the right one.",
      fill: { old: "Train longer", new: "Train right", accent: "right" },
      fillMy: { old: "ပိုကြာကြာ လေ့ကျင့်", new: "မှန်မှန်ကန်ကန် လေ့ကျင့်", accent: "မှန်မှန်ကန်ကန်" },
      recipe: { pattern: "one line, two jobs (shared element)", from: "techhalla-90b8ec (a typed line struck through) + daniel-haida-8691d4 (shared-element handoffs)",
        timing: "old line focus-in 0 s · strike draws 0.6–0.88 s (e.out) · old dims 1.4 s · the SAME bar travels down and re-sizes 1.4–1.85 s (power3.inOut) · the new line masks up at 1.6 s, after the bar has passed its letters · hold",
        layers: "old line (grey) · new line (white, accent word) · one accent bar", type: "old 80 px Geist 700, new 116 px display 800",
        colour: "accent bar + accent word only", variations: ["bar slides to underline (default) or to a box around the new line", "times[0..1] on the words", "three beliefs struck in turn, one survives"] },
      build(b, f, k) { const w = k.w, W = k.W, H = k.H;
        const oL = h("div", abs(0, H * 0.24, W, null, { textAlign: "center" })), o = h("span", { display: "inline-block", fontFamily: w.font, fontWeight: 700, fontSize: tsz(f.old, 80) + "px", lineHeight: tlh(f.old, 1.15), color: "rgba(255,255,255,.78)", whiteSpace: "nowrap" }, f.old); oL.append(o);
        const nL = h("div", abs(0, H * 0.54, W, null, { textAlign: "center" })), n = h("span", { display: "inline-block", fontFamily: w.display, fontWeight: 800, fontSize: tsz(f.new, 84) + "px", lineHeight: tlh(f.new, 1.05), letterSpacing: isMy(f.new) ? "0" : "-.02em", color: w.text, whiteSpace: "nowrap" }, withAccent(f.new, f.accent, w)); nL.append(n);
        const bar = h("div", abs(0, 0, 0, 12, { borderRadius: "6px", background: w.accent })); b.append(oL, nL, bar);
        shrinkFit(k, n, W - 20); shrinkFit(k, o, W - 20);
        const t1 = (f.times && f.times[0]) ?? k.at + 0.6, t2 = (f.times && f.times[1]) ?? t1 + 0.8;
        k.d.add(oL, "focus-in", k.at); k.d.add(nL, "mask-up", t2 + 0.2);   // the new line rises once the bar has passed it
        k.d.set(o, { color: "rgba(255,255,255,.4)" }, t2);
        const box = (sp, ln, under) => ({ x: ln.offsetLeft + sp.offsetLeft - 10, y: ln.offsetTop + sp.offsetTop + (under ? sp.offsetHeight + 4 : sp.offsetHeight * 0.52), w: sp.offsetWidth + 20 });
        k.d.fn(t1, 0.28, "e.out", (p) => { if (p <= 0) { bar.style.visibility = "hidden"; return; } bar.style.visibility = "visible"; const a = box(o, oL); bar.style.left = a.x + "px"; bar.style.top = a.y - 6 + "px"; bar.style.width = a.w * p + "px"; });
        k.d.fn(t2, 0.45, "power3.inOut", (p) => { if (p <= 0) return; const a = box(o, oL), c = box(n, nL, true); bar.style.left = lerp(a.x, c.x, p) + "px"; bar.style.top = lerp(a.y, c.y, p) - 6 + "px"; bar.style.width = lerp(a.w, c.w, p) + "px"; }); } },

    "copy-keyword": { name: "Copy → comment keyword", kind: "proof", sfx: "pop", accent: "#ff3b24",
      when: "The CTA for a comment-to-DM offer: a Copy button turns to Copied, grows into the keyword, and the line says what to comment.",
      fill: { keyword: "PLAN", line: "Comment PLAN", sub: "and I'll send you the plan" },
      fillMy: { keyword: "PLAN", line: "Comment မှာ PLAN လို့ ရေးပါ", sub: "plan ကို ကျွန်တော် ပို့ပေးပါမယ်" },
      recipe: { pattern: "button state morph → CTA", from: "antonio-kodheli-490109 (Copy turns to Copied) + twoclipping-5cba86 (one shape, many states)",
        timing: "Copy pill scales in 0 s · Copied ✓ cuts on 0.7 s · the SAME pill grows into the accent keyword 1.15–1.55 s (e.out); old text leaves before the keyword arrives (1.4 s) · line writes on 1.85 s · sub cuts on 2.3 s",
        layers: "one pill (3 states) · line · sub", type: "pill 40 px Geist 700 → keyword 92 px display 800, line 48 px, sub 34 px",
        colour: "dark → white → accent (one state at a time)", variations: ["keyword any word (PLAN, GUIDE, EDIT)", "end on a link pill instead of a keyword", "on the take (top-third) or on its own card"] },
      build(b, f, k) { const w = k.w, W = k.W, cx = W / 2, s0 = [250, 92], s1 = [Math.min(W, 120 + String(f.keyword).length * 66), 150], y = 20;
        const pill = h("div", abs(cx - s0[0] / 2, y, s0[0], s0[1], { borderRadius: "999px", background: "rgba(16,15,14,.9)", border: "2px solid rgba(255,255,255,.16)", boxShadow: "0 18px 48px rgba(0,0,0,.42)", overflow: "hidden" }));
        const ic = svg("svg", { viewBox: "0 0 24 24", width: 34, height: 34 }); ic.append(svg("rect", { x: 8, y: 8, width: 12, height: 12, rx: 2.5, fill: "none", stroke: "#fff", "stroke-width": 2 }), svg("path", { d: "M5 15 V5.5 A1.5 1.5 0 0 1 6.5 4 H15", fill: "none", stroke: "#fff", "stroke-width": 2, "stroke-linecap": "round" }));
        const a = h("div", abs(0, 0, s0[0], s0[1], { display: "flex", alignItems: "center", justifyContent: "center", gap: "14px", fontWeight: 700, fontSize: "40px", color: "#fff" }), [ic, "Copy"]);
        const bt = h("div", abs(0, 0, s0[0], s0[1], { display: "flex", alignItems: "center", justifyContent: "center", gap: "10px", fontWeight: 700, fontSize: "40px", color: "#0a0a0a", visibility: "hidden" }), [tick("#0a0a0a"), "Copied"]);
        const kw = h("div", abs(0, 0, s1[0], s1[1], { display: "flex", alignItems: "center", justifyContent: "center", fontFamily: w.display, fontWeight: 800, fontSize: "92px", letterSpacing: "-.01em", color: "#fff", visibility: "hidden" }), f.keyword);
        pill.append(a, bt, kw); b.append(pill); k.d.add(pill, "scale-in", k.at);
        const tC = k.at + 0.7, tG = k.at + 1.15; k.d.set(a, { visibility: "hidden" }, tC); k.d.set(bt, { visibility: "visible" }, tC); k.d.set(pill, { background: "#ffffff" }, tC);
        k.d.set(bt, { visibility: "hidden" }, tG); k.d.set(pill, { background: w.accent, border: "2px solid " + w.accent }, tG);
        k.d.fn(tG, 0.4, "e.out", (p) => { const ww = lerp(s0[0], s1[0], p), hh = lerp(s0[1], s1[1], p); pill.style.left = cx - ww / 2 + "px"; pill.style.width = ww + "px"; pill.style.height = hh + "px"; pill.style.top = y + "px"; });
        k.d.set(kw, { visibility: "visible" }, tG + 0.25); k.d.add(kw, "focus-in", tG + 0.25);
        const ly = y + s1[1] + 40, ln = h("div", abs(0, ly, W, null, { textAlign: "center", fontWeight: 750, fontSize: tsz(f.line, 52) + "px", lineHeight: tlh(f.line, 1.15), color: "#fff", textShadow: "0 4px 18px rgba(0,0,0,.6)", whiteSpace: "nowrap" }), f.line);
        const sb = h("div", abs(0, ly + (isMy(f.line) ? 92 : 74), W, null, { textAlign: "center", fontWeight: 550, fontSize: tsz(f.sub, 36) + "px", lineHeight: tlh(f.sub, 1.2), color: "rgba(255,255,255,.8)", textShadow: "0 3px 14px rgba(0,0,0,.6)", whiteSpace: "nowrap" }), f.sub || "");
        b.append(ln, sb); shrinkFit(k, ln, W); shrinkFit(k, sb, W); k.d.add(ln, "write-on", tG + 0.7); k.d.add(sb, "cut", tG + 1.15); } },

    "dot-thread": { name: "One dot, three points", kind: "list", sfx: "tick", accent: "#ff3b24",
      when: "A 3-part method said as a journey: one red dot travels a drawn path and lights each word as you say it. It never jumps.",
      fill: { items: ["Watch", "Try", "Repeat"] },
      fillMy: { items: ["ကြည့်", "စမ်း", "ထပ်လုပ်"] },
      recipe: { pattern: "one thread links every point", from: "ultimaxbt-bbebf5 (one dot through every scene) + ik-builds-b8bdcf (a ball that never teleports)",
        timing: "path draws 0–0.6 s (faint) · dot cuts on at stop 1 at 0.35 s · each hop 0.55 s on power3.inOut along the SAME path · word i writes on as the dot lands (0.4, 1.35, 2.3 s) · the last word stays white, earlier ones grey",
        layers: "faint path · 3 rings · dot · numbers · words", type: "words 76 px display 800, numbers 26 px Geist 600 muted",
        colour: "accent dot + the current ring; path white 22 %", variations: ["path: zigzag (default) or line (a straight rail)", "3–4 points", "times[i] on the spoken word"] },
      build(b, f, k) { const w = k.w, W = k.W, H = k.H, it = (f.items || []).slice(0, 4), n = Math.max(2, it.length), line = f.path === "line";
        const st = it.map((_, i) => line ? [90, 90 + (i * (H - 180)) / (n - 1)] : [i % 2 ? W - 150 : 150, 110 + (i * (H - 220)) / (n - 1)]);
        let d = `M${st[0][0]} ${st[0][1]}`; const segs = [];
        for (let i = 1; i < n; i++) { const [x0, y0] = st[i - 1], [x1, y1] = st[i], my = (y0 + y1) / 2, s = line ? ` L${x1} ${y1}` : ` C${x0} ${my} ${x1} ${my} ${x1} ${y1}`; d += s; segs.push(`M${x0} ${y0}` + s); }
        const lay = layer(W, H); b.append(lay); const path = svg("path", { d, fill: "none", stroke: "rgba(255,255,255,.22)", "stroke-width": 4, "stroke-dasharray": "0", "stroke-linecap": "round" }); lay.append(path); k.d.draw(path, k.at, { dur: 0.6, ease: "e.out" });
        const lens = segs.map((s) => { const p = svg("path", { d: s }); lay.append(p); const L = p.getTotalLength ? p.getTotalLength() : 300; p.remove(); return L; }), cum = lens.reduce((a, L, i) => (a.push(a[i] + L), a), [0]);
        const dot = h("div", abs(st[0][0] - 20, st[0][1] - 20, 40, 40, { borderRadius: "50%", background: w.accent, zIndex: "2" })); b.append(dot); k.d.add(dot, "cut", k.at + 0.35);
        const tAt = (i) => (f.times && f.times[i] != null ? f.times[i] : k.at + 0.4 + i * 0.95);
        st.forEach(([x, y], i) => { const ring = h("div", abs(x - 34, y - 34, 68, 68, { borderRadius: "50%", border: "3px solid rgba(255,255,255,.3)" })); b.append(ring); k.d.add(ring, "cut", k.at + 0.1);
          k.d.set(ring, { borderColor: w.accent }, tAt(i)); if (i < n - 1) k.d.set(ring, { borderColor: "rgba(255,255,255,.3)" }, tAt(i + 1));
          const left = line || x < W / 2, lab = h("div", abs(left ? x + 70 : 0, y - 64, left ? W - x - 80 : x - 70, null, { textAlign: left ? "left" : "right" }));
          const nm = h("div", { fontWeight: 600, fontSize: "26px", color: w.muted, letterSpacing: ".1em" }, "0" + (i + 1)), wd = h("div", { fontFamily: w.display, fontWeight: 800, fontSize: tsz(it[i], 76) + "px", lineHeight: tlh(it[i], 1.0), whiteSpace: "nowrap" }, it[i] || "");
          lab.append(nm, wd); b.append(lab); k.d.add(lab, "write-on", tAt(i) - 0.05); if (i < n - 1) k.d.set(wd, { color: "rgba(255,255,255,.4)" }, tAt(i + 1));
        });
        // ONE writer for the dot over the whole window (two fn callbacks writing one style break seeking): its place on the
        // SAME path the line draws, hop i easing power3.inOut and landing on its word
        const io = M.ease("power3.inOut");
        along(k, (t) => { let pos = 0; for (let i = 1; i < n; i++) { const t1 = tAt(i), t0 = t1 - 0.55; if (t >= t1) pos = cum[i]; else { if (t > t0) pos = cum[i - 1] + io((t - t0) / 0.55) * lens[i - 1]; break; } }
          const P = path.getPointAtLength ? path.getPointAtLength(pos) : { x: st[0][0], y: st[0][1] }; dot.style.left = P.x - 20 + "px"; dot.style.top = P.y - 20 + "px"; }); } },

    "play-line": { name: "Play diagram: the key line", kind: "compare", sfx: "pop", accent: "#ff3b24",
      when: "A football (or any field-sport) point from above: the pitch draws, players appear, ONE red line shows the idea, then the run happens along a drawn arrow.",
      fill: { title: "Time your run", line: "Offside line", run: "Go on the pass" },
      fillMy: { title: "အပြေးကို အချိန်ကိုက်ပါ", line: "Offside line", run: "ပေးတာနဲ့ ပြေး" },
      recipe: { pattern: "diagram with one key line", from: "blueoctopusai-dd17bd (the TV first-down line, one coloured line carries the idea)",
        timing: "title writes on 0 s · pitch lines draw 0.1–0.6 s · players focus in as one group 0.55 s · the red line wipes across the back four 1.0 s, its tag cuts on 1.3 s · pass + run start together 2.0 s: arrow draws 0.5 s, the runner rides the SAME arrow · run label writes on 2.15 s",
        layers: "title · tactics board (near-black, white lines 30 %) · defenders (white) · attackers (rings) · ball · accent line + runner", type: "title 52 px display 800, tags 30 px Geist 700",
        colour: "board neutral; accent = the key line and the runner only", variations: ["line: offside line, passing lane, pressing trigger", "half pitch (default) or a full pitch strip for 16:9", "pause on the line, then play the move (times)"] },
      build(b, f, k) { const w = k.w, W = k.W, H = k.H;
        const tt = h("div", abs(0, 0, W, null, { fontFamily: w.display, fontWeight: 800, fontSize: tsz(f.title, 54) + "px", lineHeight: tlh(f.title, 1.05), letterSpacing: isMy(f.title) ? "0" : "-.02em", whiteSpace: "nowrap" }), f.title || ""); b.append(tt); k.d.add(tt, "write-on", k.at); shrinkFit(k, tt, W);
        const px = 0, py = 120, pw = W, ph = H - 130, pitch = h("div", abs(px, py, pw, ph, { borderRadius: "28px", background: "#141414", border: "2px solid rgba(255,255,255,.1)", overflow: "hidden" })); b.append(pitch); k.d.add(pitch, "cut", k.at);
        const lay = layer(pw, ph); pitch.append(lay); const L = (d) => { const p = svg("path", { d, fill: "none", stroke: "rgba(255,255,255,.32)", "stroke-width": 4 }); lay.append(p); k.d.draw(p, k.at + 0.1, { dur: 0.5, ease: "e.out" }); return p; };
        const bw = pw * 0.56, bx = (pw - bw) / 2, bh = ph * 0.26; L(`M${bx} 0 L${bx} ${bh} L${bx + bw} ${bh} L${bx + bw} 0`); L(`M${pw * 0.38} 0 L${pw * 0.38} ${bh * 0.42} L${pw * 0.62} ${bh * 0.42} L${pw * 0.62} 0`); L(`M${pw * 0.36} ${bh} A ${pw * 0.14} ${pw * 0.09} 0 0 0 ${pw * 0.64} ${bh}`);
        const dy = ph * 0.47, defs = [0.17, 0.39, 0.61, 0.83].map((x, i) => [pw * x, dy + (i === 1 ? 10 : i === 2 ? -6 : 0)]);
        const grp = h("div", abs(0, 0, pw, ph)); pitch.append(grp); k.d.add(grp, "focus-in", k.at + 0.55);
        const dotP = (x, y, s) => { const e = h("div", abs(x - 22, y - 22, 44, 44, { borderRadius: "50%", ...s })); grp.append(e); return e; };
        defs.forEach(([x, y]) => dotP(x, y, { background: "#fff" }));
        const car = [pw * 0.3, ph * 0.84], mate = [pw * 0.8, ph * 0.66], run0 = [pw * 0.5, dy + 26], run1 = [pw * 0.58, ph * 0.2];
        dotP(car[0], car[1], { border: "5px solid #fff" }); dotP(mate[0], mate[1], { border: "5px solid #fff" });
        const ball = h("div", abs(car[0] + 16, car[1] - 34, 22, 22, { borderRadius: "50%", background: "#fff", boxShadow: "0 0 0 3px #141414" })); grp.append(ball);
        const oy = dy + 4, ol = h("div", abs(0, oy - 4, pw, 0, { borderTop: `8px solid ${w.accent}` })); pitch.append(ol); k.d.add(ol, "wipe-in", k.at + 1.0);
        const tag = h("div", abs(24, oy + 18, null, 54, { width: "auto", padding: "0 20px", borderRadius: "12px", background: w.accent, color: "#fff", display: "flex", alignItems: "center", fontWeight: 700, fontSize: "30px", whiteSpace: "nowrap" }), f.line || ""); pitch.append(tag); k.d.add(tag, "cut", k.at + 1.3);
        const runner = h("div", abs(run0[0] - 24, run0[1] - 24, 48, 48, { borderRadius: "50%", background: w.accent, border: "4px solid #fff", zIndex: "2" })); pitch.append(runner); k.d.add(runner, "cut", k.at + 0.55);
        const arr = svg("path", { d: `M${run0[0]} ${run0[1]} C${run0[0] + 10} ${run0[1] - 120} ${run1[0] - 40} ${run1[1] + 160} ${run1[0]} ${run1[1]}`, fill: "none", stroke: w.accent, "stroke-width": 6, "stroke-dasharray": "0", "stroke-linecap": "round" }); lay.append(arr);
        const tR = (f.times && f.times[0]) ?? k.at + 2.0; k.d.draw(arr, tR, { dur: 0.5, ease: "e.out" });
        k.d.fn(tR, 0.6, "power2.inOut", (p) => { const P = arr.getPointAtLength ? arr.getPointAtLength(p * arr.getTotalLength()) : { x: run0[0], y: run0[1] }; runner.style.left = P.x - 24 + "px"; runner.style.top = P.y - 24 + "px";
          ball.style.left = lerp(car[0] + 16, run1[0] + 20, p) + "px"; ball.style.top = lerp(car[1] - 34, run1[1] - 30, p) + "px"; });
        const rl = h("div", abs(run1[0] + 50, run1[1] - 30, pw - run1[0] - 70, null, { fontWeight: 700, fontSize: tsz(f.run, 36) + "px", lineHeight: tlh(f.run, 1.15), color: "#fff" }), f.run || ""); pitch.append(rl); k.d.add(rl, "write-on", tR + 0.15); } },

    "flood-title": { name: "Colour flood chapter", kind: "title", sfx: "none", accent: "#ff3b24",
      when: "A chapter change over your take: a red dot floods the whole frame in a third of a second, the chapter name rises, then it drains back into the dot and you are back.",
      fill: { kicker: "Part 2", word: "The first touch", shape: "circle" },
      fillMy: { kicker: "အပိုင်း ၂", word: "ပထမ touch" },
      recipe: { pattern: "colour flood transition", from: "twoclipping-221cab + ultimaxbt-2ddf1e (a flood that scales past all four corners in ~0.3 s)",
        timing: "dot cuts on 0 s · flood grows past every corner 0.05–0.37 s (power2.inOut, 0.32 s: faster reads as a flash, slower changes half the frame on one frame) · kicker writes on 0.42 s · word masks up 0.55 s · hold · word tucks out 0.3 s (e.exit) · flood drains back to the dot 0.3 s (power2.in) and cuts off",
        layers: "the take · one accent shape · kicker · word", type: "kicker 38 px Geist 650 .14em, word 150 px display 800 (Burmese ~2/3)",
        colour: "accent flood, white type: the one accent moment of the video", variations: ["shape: circle (from a dot) or bar (a band rises from the bottom edge)", "drain back (default) or hard cut to the next beat", "16:9 on lf-stage"] },
      build(b, f, k) { const w = k.w, W = k.W, H = k.H, cx = W / 2, cy = H * 0.44, R = Math.hypot(Math.max(cx, W - cx), Math.max(cy, H - cy)) + 20, bar = f.shape === "bar";
        const fl = h("div", bar ? abs(0, 0, W, H, { background: w.accent }) : abs(cx - R, cy - R, R * 2, R * 2, { borderRadius: "50%", background: w.accent })); b.append(fl); k.d.add(fl, "cut", k.at);
        const tOut = Math.max(k.at + 1.6, k.to - 0.8), r0 = 20 / R;
        const shapeAt = (s) => { if (bar) { fl.style.clipPath = `inset(${(1 - s) * 100}% 0 0 0)`; fl.style.scale = "1"; } else fl.style.scale = String(Math.max(r0, s)); };
        k.d.fn(k.at + 0.05, 0.32, "power2.inOut", (p) => shapeAt(lerp(r0, 1, p)));
        k.d.fn(tOut + 0.25, 0.3, "power2.in", (p) => { if (p > 0) shapeAt(lerp(1, r0, p)); });
        k.d.set(fl, { visibility: "hidden" }, tOut + 0.58);
        const kk = h("div", abs(0, cy - 150, W, null, { textAlign: "center", fontWeight: 650, fontSize: tsz(f.kicker, 40) + "px", lineHeight: tlh(f.kicker, 1.2), letterSpacing: isMy(f.kicker) ? "0" : ".14em", textTransform: "uppercase", color: "rgba(255,255,255,.85)" }), f.kicker || "");
        const wd = h("div", abs(0, cy - 70, W, null, { textAlign: "center" })), sp = h("span", { display: "inline-block", fontFamily: w.display, fontWeight: 800, fontSize: capPx(tsz(f.word, 150), f.word) + "px", lineHeight: tlh(f.word, 1.0), letterSpacing: isMy(f.word) ? "0" : "-.03em", color: "#fff", whiteSpace: "nowrap" }, f.word || ""); wd.append(sp);
        b.append(kk, wd); shrinkFit(k, sp, W * (k.H > k.W ? 0.7 : 0.86)); k.d.add(kk, "write-on", k.at + 0.42); k.d.add(wd, "mask-up", k.at + 0.55);
        k.d.add(kk, "tuck-out", tOut); k.d.add(wd, "tuck-out", tOut); } },
  });

  // ---- PROMPT-MOTION BATCH 1 (2026-11-06, research/prompt-motion-2026-11-06/method.md part d #1 #2 #7 #11 #17 #32; the owner:
  // "Start batch 1"). Same contract as the block above: patterns only, `recipe` + `fillMy` on every piece, AuraMotion.RULES.
  /** Burmese split by SYLLABLE CLUSTER, never by code point: a syllable starts at a consonant / independent vowel / digit
   *  run that is not stacked under a virama (္) and not killed by an asat (်), so medials, vowel signs, tone marks and
   *  stacked consonants stay with their syllable ("ကျွန်တော်" → ကျွန် · တော်). Latin passes through whole. */
  function mySyl(s) { const cs = [...String(s || "")], out = []; let cur = "";
    cs.forEach((c, i) => { const n = cs[i + 1], p = cs[i - 1] || "", base = /[က-ဪဿ၌-၏]/.test(c), dig = /[၀-၉]/.test(c) && !/[၀-၉]/.test(p);
      if (cur && isMy(c) && (dig || (base && p !== "္" && n !== "်" && n !== "္"))) { out.push(cur); cur = ""; } cur += c; });
    if (cur) out.push(cur); return out; }
  /** caption units: Latin = words; Burmese = its spaced phrases, a long one (> 5 syllables) broken on syllable clusters into
   *  ~3-syllable units (never a lone last syllable) */
  const capUnits = (text) => String(text || "").split(/\s+/).filter(Boolean).flatMap((tk) => { if (!isMy(tk)) return [tk]; const sy = mySyl(tk); if (sy.length <= 5) return [tk];
    const out = []; for (let i = 0; i < sy.length; i += 3) out.push(sy.slice(i, i + 3).join("")); if (out.length > 1 && mySyl(out[out.length - 1]).length === 1) { const l = out.pop(); out[out.length - 1] += l; } return out; });
  /** Burmese caption units, else the exact old space split (so English output does not change) */
  const spaceUnits = (s) => (isMy(s) ? capUnits(s) : String(s).split(" "));
  /** the pieces written before the Burmese helpers existed (2026-11-09 Myanmar pass, Clyp plan Part 3): their
   *  sizes and line heights are Latin numbers, so mount() fits them for Burmese after they are built (myFit) */
  const MY_AUTO = new Set("title steps growth progress calendar notifications comments chat terminal reel-cards pictures versus strike ranking document offer toast checklist node-tree flow stat-pair before-after stack-line clip-crop profile-grid tier-drop top-list card-cycle role-labels column-grid t-chart timestamp waveform video-card cycle card-rail spotlight ear-words serif-title headline-pair signature-title zoom-frame label-box sound-pill timeline upload time-saved fillers paper-note pinned status-pill framework step-ladder credential testimonial rep-counter round-timer form-note callout price-tag bubbles unbox try-on countdown swatches routine location-pin receipt day-tabs candles floor-plan aside-panel push-word orbit text-ring photo-stack polaroids camera-roll kinetic-stack brutal-word brutal-stack brutal-label brutal-ticker glass-card glass-stat glass-list glass-quote iso-bars iso-stack iso-grid iso-card mask-word mask-open mask-cut paper-words ig-notifs follower-stat dm-stack auto-reply file-chips time-chip offer-ticket reaction-pill grid-gem".split(" "));
  /** a piece built with Burmese words (mount() calls it only then, so a Latin piece is never touched): tracking 0 everywhere
   *  (tracking tears the stacked marks apart); on the older pieces (MY_AUTO) a Burmese line at least 1.45 tall and a Burmese
   *  display size ~2/3 of the Latin one (tsz), the house rule for Burmese display type */
  function myFit(box, auto) {
    for (const e of [box, ...box.querySelectorAll("*")]) {
      const st = e.style; if (!st) continue;
      if (st.letterSpacing && !/^(0|0px|0em|normal)$/.test(st.letterSpacing)) st.letterSpacing = "0";
      if (!auto || !isMy(e.textContent)) continue;
      if (/^[\d.]+$/.test(st.lineHeight || "") && +st.lineHeight < 1.45) st.lineHeight = "1.45";
      const fs = /^([\d.]+)px$/.exec(st.fontSize || ""); if (fs && +fs[1] >= 60) st.fontSize = tsz("က", +fs[1]) + "px";
    }
  }
  /** [start, end) index ranges of 2–3 units (RULES.captionWords), never a lone last unit */
  const chunk = (n, size) => { const s = size || 3, out = []; for (let i = 0; i < n; i += s) out.push([i, Math.min(n, i + s)]);
    if (out.length > 1 && out[out.length - 1][1] - out[out.length - 1][0] === 1 && s > 2) { const a = out[out.length - 2]; a[1] -= 1; out[out.length - 1][0] -= 1; } return out; };
  const bare = (s) => String(s || "").replace(/[.,!?…:;"“”'’။၊]+/g, "").toLowerCase();
  /** spoken-word captions (serif-caption with f.text / f.phrases): each unit cuts on at the moment it is said, on a FIXED line
   *  (hidden units keep their room, so nothing reflows), the phrase cuts off when the next one starts; one key word in the
   *  accent (the italic serif for Latin, heavier weight for Burmese). Times: f.times (one per unit, from the voice) or
   *  ph.times per phrase; else an even read. */
  function spokenCaption(b, f, k) { const w = k.w, fs = f.size || Math.round(78 * Math.max(1, k.W / 1100)), key = [].concat(f.key || f.accent || []).map(bare).filter(Boolean), units = [], times = [], phrases = [];
    if (f.phrases) f.phrases.forEach((ph) => { const us = ph.words || capUnits(ph.text), st = units.length; us.forEach((u, j) => { units.push(u); times.push(ph.times ? ph.times[j] : null); }); phrases.push([st, units.length]); });
    else { capUnits(f.text).forEach((u, i) => { units.push(u); times.push(f.times ? f.times[i] : null); }); chunk(units.length, f.per).forEach((r) => phrases.push(r)); }
    const gap = Math.min(0.42, Math.max(0.22, (k.to - k.at - 0.7) / Math.max(1, units.length)));
    units.forEach((_, i) => { if (times[i] == null) times[i] = k.at + 0.15 + i * gap + phrases.findIndex(([a, z]) => i >= a && i < z) * 0.12; });
    phrases.forEach(([a, z], pi) => { const t1 = pi < phrases.length - 1 ? times[phrases[pi + 1][0]] - 0.04 : k.to;
      const line = h("div", abs(0, 0, k.W, k.H, { display: "flex", flexWrap: "wrap", alignContent: "center", justifyContent: "center", columnGap: Math.round(fs * 0.3) + "px", padding: "0 24px", textAlign: "center" }));
      for (let i = a; i < z; i++) { const u = units[i], my = isMy(u), acc = key.some((x) => bare(u) === x || (my && bare(u).includes(x))), px = tsz(u, fs);
        const sp = h("span", { display: "inline-block", fontFamily: acc && !my ? SERIF(w) : w.font, fontStyle: acc && !my ? "italic" : "normal", fontWeight: acc ? (my ? 800 : 400) : 700, fontSize: (acc && !my ? Math.round(px * 1.16) : px) + "px", lineHeight: tlh(u, 1.12), letterSpacing: my ? "0" : "-.01em", color: acc ? w.accent : "#fff", textShadow: "0 4px 18px rgba(0,0,0,.6)", whiteSpace: "nowrap" }, u);
        line.append(sp); k.d.win(sp, times[i], t1); }
      b.append(line); });
  }
  /** the [x, y] fit of a wall of 9:16 tiles in a W × H box: the most screen covered with 8–16 tiles */
  const wallFit = (W, H, g) => { let best = null; for (let c = 3; c <= 8; c++) for (let r = 2; r <= 4; r++) { if (c * r < 8 || c * r > 16) continue; const cw = (W - (c - 1) * g) / c, ch = cw * 1.6;
    if (r * ch + (r - 1) * g > H) continue; const s = c * r * cw * ch; if (!best || s > best.s) best = { c, r, cw, ch, s }; }
    return best || { c: 4, r: 2, cw: (W - 3 * g) / 4, ch: Math.min((H - g) / 2, ((W - 3 * g) / 4) * 1.6) }; };

  Object.assign(P, {
    "beat-hook": { name: "Beat-timed hook", kind: "title", sfx: "none", accent: "#ff3b24",
      when: "The opening hook on the music: one word lands on each beat, the key word in the accent; then every word but the key word tucks away and it carries into the next shot.",
      fill: { words: ["Stop", "training", "like", "everyone", "else"], key: "everyone", bpm: 112, look: "line" },
      fillMy: { words: ["လူတိုင်း", "လုပ်နေတဲ့", "training ကို", "ရပ်လိုက်တော့"], key: "လူတိုင်း" },
      recipe: { pattern: "beat-locked type", from: "twoclipping-6dd14e + techhalla-90b8ec (one word per beat; the hook hands one word on to the next scene)",
        timing: "word i cuts on at beat i (f.times from the music's beat grid, else 60 / bpm apart, 112 bpm = 0.54 s) · words sit on fixed lines, so nothing reflows · hold ≥ 0.6 s after the last word · the other words tuck out (0.3 s, e.exit) · the key word stays to the cut",
        layers: "the take · one block of words", type: "display 800, 128 px a line (stack: one huge word a line, Burmese ~2/3 and taller lines)", colour: "white words, the key word in the accent",
        variations: ["look: line (wrapped lines) or stack (one word a line, left aligned)", "times: the beat grid (music) or the voice's own word times", "keep the key word, or let all words tuck out on the cut"] },
      build(b, f, k) { const w = k.w, stack = f.look === "stack", words = f.words || capUnits(f.text), n = words.length, beat = 60 / (f.bpm || 112), key = [].concat(f.key || []).map(bare);
        const T = words.map((_, i) => (f.times && f.times[i] != null ? f.times[i] : k.at + 0.1 + i * beat)), tEnd = Math.max(T[n - 1] + 0.6, k.to - 0.55);
        const base = f.size || (stack ? Math.min(170, (k.H / n) * 0.9) : Math.min(128, Math.round(k.H * 0.36)));
        const box = h("div", abs(0, 0, k.W, k.H, stack ? { display: "flex", flexDirection: "column", justifyContent: "center", alignItems: "flex-start", padding: "0 40px" } : { display: "flex", flexWrap: "wrap", alignContent: "center", justifyContent: "center", columnGap: Math.round(tsz(words.join(""), base) * 0.26) + "px", padding: "0 30px", textAlign: "center" }));
        b.append(box);
        words.forEach((wd, i) => { const acc = key.includes(bare(wd)), sp = h("span", { display: "inline-block", fontFamily: w.display, fontWeight: 800, fontSize: tsz(wd, base) + "px", lineHeight: tlh(wd, stack ? 0.98 : 1.04), letterSpacing: isMy(wd) ? "0" : "-.035em", color: acc ? w.accent : "#fff", textShadow: "0 8px 30px rgba(0,0,0,.45)", whiteSpace: "nowrap" }, wd);
          box.append(sp); k.d.win(sp, T[i], k.to); k.d.add(sp, "cut", T[i]); if (!acc) k.d.add(sp, "tuck-out", tEnd); });
        if (stack) [...box.children].forEach((sp) => shrinkFit(k, sp, k.W - 80)); } },

    "highlight-sweep": { name: "Highlighter sweep", kind: "title", sfx: "none", accent: "#ff3b24",
      when: "A quote or one line you want read: big type straight on the take, then a solid accent marker sweeps across the one phrase that matters, word by word in reading order, and the rest of the line steps back.",
      fill: { text: "Most players train hard. The ones who make it train on purpose.", mark: "train on purpose", by: "COACH AUNG", look: "marker" },
      fillMy: { text: "ကစားသမား အများစုက ပင်ပင်ပန်းပန်း လေ့ကျင့်ကြပါတယ်။ အောင်မြင်သွားတဲ့သူတွေကတော့ ရည်ရွယ်ချက်နဲ့ လေ့ကျင့်ကြပါတယ်။", mark: "ရည်ရွယ်ချက်နဲ့ လေ့ကျင့်ကြပါတယ်", by: "COACH AUNG" },
      recipe: { pattern: "highlighter sweep", from: "antonio-kodheli-490109 (a solid accent bar sweeps one phrase of a quote)",
        timing: "quote writes on 0 s (0.42 s) · hold so it is read · the marker sweeps the phrase 0.75 s on, 0.45–0.8 s by its length (power2.inOut), crossing the gaps between words, line by line · the other words fall to 55 % as it sweeps · byline cuts on 0.3 s after",
        layers: "the take · quote (one span per word) · the marker is each marked word's own background, so it follows the line breaks", type: "display 700, 82 px, tight leading (Burmese ~2/3, line height ≥ 1.45)",
        colour: "white quote on the take; ONE solid accent marker with white words on it (not the soft tint of Document + highlight)",
        variations: ["look: marker (rounded, sits low like a real pen) or bar (square, full line height)", "sweep on the voice: f.times[0] = the word that starts the phrase", "byline or none"] },
      build(b, f, k) { const w = k.w, units = capUnits(f.text), mk = capUnits(f.mark).map(bare), bar = f.look === "bar";
        let m0 = -1; for (let i = 0; i + mk.length <= units.length && m0 < 0; i++) if (mk.every((x, j) => bare(units[i + j]) === x)) m0 = i;
        const isM = (i) => m0 >= 0 && i >= m0 && i < m0 + mk.length;
        const q = h("div", abs(0, 0, k.W, null, { padding: "0 10px", fontFamily: w.display, fontWeight: 700, fontSize: tsz(f.text, f.size || 82) + "px", lineHeight: tlh(f.text, 1.12), letterSpacing: isMy(f.text) ? "0" : "-.02em", color: "#fff", textShadow: "0 6px 26px rgba(0,0,0,.5)" }));
        const sps = units.map((u, i) => { const m = isM(i), last = i === m0 + mk.length - 1, first = i === m0;
          // a marked word carries the space after it, so the marker crosses the gap; every other word is followed by a plain space
          // each word stays whole (a Burmese word never splits across lines); a marked word's right padding covers the gap to the
          // next marked word so the marker is one stroke, and a <wbr> after it keeps the line free to break there
          const sp = h("span", { display: "inline", whiteSpace: "nowrap", padding: m ? `0 ${last ? ".12em" : ".28em"} 0 ${first ? ".12em" : "0"}` : "0", marginLeft: m && first ? "-.12em" : "0",
            background: m ? `linear-gradient(${w.accent}, ${w.accent}) no-repeat 0 ${bar ? "50%" : "78%"} / 0% ${bar ? "100%" : "62%"}` : "none", borderRadius: bar ? "0" : "10px", boxDecorationBreak: "clone", WebkitBoxDecorationBreak: "clone" }, u);
          q.append(sp); if (m && !last) q.append(doc().createElement("wbr")); else q.append(" "); return sp; });
        b.append(q); k.d.add(q, "write-on", k.at);
        const tS = (f.times && f.times[0]) ?? k.at + 0.75, wt = sps.map((sp, i) => (isM(i) ? units[i].length + 1 : 0)), tot = wt.reduce((a, x) => a + x, 0) || 1, dur = Math.min(0.8, Math.max(0.45, 0.25 + tot * 0.025));
        along(k, (t) => { const p = seg(t, tS, dur, "power2.inOut"); let acc = 0;
          sps.forEach((sp, i) => { if (isM(i)) { const a = acc / tot, z = (acc + wt[i]) / tot, lp = clamp01((p - a) / (z - a || 1)); acc += wt[i]; sp.style.backgroundSize = `${(lp * 100).toFixed(1)}% ${bar ? "100%" : "62%"}`; }
            else sp.style.color = `rgba(255,255,255,${(1 - 0.45 * p).toFixed(3)})`; }); });
        if (f.by) { const by = h("div", { marginTop: "26px", fontFamily: w.font, fontWeight: 700, fontSize: tsz(f.by, 28) + "px", letterSpacing: ".16em", color: "rgba(255,255,255,.75)" }, f.by); q.append(by); k.d.add(by, "cut", tS + dur + 0.3); k.d.win(by, tS + dur + 0.3); }
        q.style.top = "50%"; q.style.translate = "0 -50%"; } },

    "stat-push": { name: "Stat push cuts", kind: "number", sfx: "tick", accent: "#ff3b24",
      when: "Three numbers in a row: each big number pushes the last one off the side on the beat, its label riding with it.",
      fill: { stats: [{ v: "3×", l: "more touches a session" }, { v: "40%", l: "fewer bad passes" }, { v: "12", l: "weeks to the first team" }] },
      fillMy: { stats: [{ v: "၃ ဆ", l: "touch ပိုရလာတယ်" }, { v: "၄၀%", l: "pass လွဲတာ လျော့သွားတယ်" }, { v: "၁၂ ပတ်", l: "first team ထဲ ရောက်ဖို့" }] },
      recipe: { pattern: "push cuts on the downbeat", from: "twoclipping-6dd14e (big numbers that push each other off on the beat)",
        timing: "first number masks up 0 s, its label writes on 0.15 s · each next stat starts its push 0.2 s before its beat (f.times = the downbeats, else even): the old one leaves and the new one arrives in ONE move, 0.4 s power3.inOut, both edges joined · every stat holds ≥ 0.6 s",
        layers: "the take · one group per stat (number + label), all on one rail", type: "number display 800 ~300 px (Burmese ~2/3), label 46 px Geist 650",
        colour: "numbers in the accent, labels white", variations: ["direction: push left (default) or push up", "2–4 stats", "on the music's downbeats or on the words that say each number"] },
      build(b, f, k) { const w = k.w, S = f.stats || [], n = S.length, up = f.dir === "up", D = (up ? k.H : k.W) + 60;
        const step = Math.max(0.9, Math.min(1.4, (k.to - k.at - 0.8) / Math.max(1, n))), T = S.map((_, i) => (f.times && f.times[i] != null ? f.times[i] : k.at + i * step));
        const clip = h("div", abs(0, 0, k.W, k.H, { overflow: "hidden" })); b.append(clip);
        const gs = S.map((s, i) => { const g = h("div", abs(0, 0, k.W, k.H, { display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", gap: "14px", textAlign: "center" }));
          const v = h("div", { fontFamily: w.display, fontWeight: 800, fontSize: capPx(tsz(s.v, Math.min(f.size || 300, k.H * 0.56)), s.v) + "px", lineHeight: tlh(s.v, 1.02), letterSpacing: isMy(s.v) ? "0" : "-.04em", color: w.accent, whiteSpace: "nowrap", textShadow: "0 10px 40px rgba(0,0,0,.35)" }, s.v);
          const l = h("div", { fontFamily: w.font, fontWeight: 650, fontSize: tsz(s.l, 54) + "px", lineHeight: tlh(s.l, 1.2), color: "#fff", textShadow: "0 4px 18px rgba(0,0,0,.55)", whiteSpace: "nowrap" }, s.l);
          g.append(v, l); clip.append(g); shrinkFit(k, v, k.W * 0.9); shrinkFit(k, l, k.W * 0.92);
          if (i === 0) { k.d.add(v, "mask-up", T[0]); k.d.add(l, "write-on", T[0] + 0.15); } return g; });
        along(k, (t) => gs.forEach((g, i) => { const pin = i === 0 ? 1 : seg(t, T[i] - 0.2, 0.4, "power3.inOut"), pout = i < n - 1 ? seg(t, T[i + 1] - 0.2, 0.4, "power3.inOut") : 0, x = (1 - pin) * D - pout * D;
          g.style.translate = up ? `0 ${x.toFixed(1)}px` : `${x.toFixed(1)}px 0`; g.style.visibility = (i > 0 && pin <= 0) || pout >= 1 ? "hidden" : "visible"; })); } },

    "timeline-rail": { name: "Timeline rail", kind: "list", sfx: "tick", accent: "#ff3b24",
      when: "A journey in steps (week 1 → week 12, a career, a season): the dates ride past on a rail, the camera rides along, and each moment gets its own card at the red dot. Leave ≥ 1.4 s between stops so every card is read.",
      fill: { items: [{ d: "Week 1", t: "First-touch drills" }, { d: "Week 6", t: "Weak foot works" }, { d: "Week 12", t: "Team captain" }] },
      fillMy: { items: [{ d: "ပထမ ပတ်", t: "First touch လေ့ကျင့်ခန်း" }, { d: "၆ ပတ်မြောက်", t: "ခြေအားနည်းဘက် ကောင်းလာပြီ" }, { d: "၁၂ ပတ်မြောက်", t: "အသင်းခေါင်းဆောင် ဖြစ်လာ" }] },
      recipe: { pattern: "rail + riding camera", from: "kloss-xyz-fe0c31 + triglyceee-bd5b08 (dates slide past, the camera rides along, one card per moment)",
        timing: "rail draws 0 s (0.5 s) · red dot cuts on at the focus point and never moves · the next date writes on one stop ahead · the rail slides one stop in 0.5 s (power3.inOut) ending ON the moment's word (f.times) · its card settles in as the slide lands · the old card and date fade as they pass the left edge (never cut off) · last card holds",
        layers: "the take or a dark stage · one rail track (line, ticks, dates, cards) moved by one writer · the fixed accent dot", type: "date 30 px caps Geist 700, card 46 px Geist 650 (Burmese ~2/3)",
        colour: "white rail at 40 %, grey ticks, the dot and the active date in the accent", variations: ["3–6 stops", "card above the rail (default) or below", "dates as weeks, years or match days"] },
      build(b, f, k) { const w = k.w, I = f.items || [], n = I.length, W = k.W, H = k.H, fx = W * 0.26, S = W * 0.5, ry = H * 0.66, z = Math.max(1, W / 1000);
        const step = Math.max(1.4, Math.min(1.8, (k.to - k.at - 1.5) / Math.max(1, n - 1))), T = I.map((_, i) => (f.times && f.times[i] != null ? f.times[i] : k.at + 0.35 + i * step));
        const clip = h("div", abs(0, 0, W, H, { overflow: "hidden" })), tr = h("div", abs(0, 0, W, H)); clip.append(tr); b.append(clip);
        const lay = layer(W + S * n, H); tr.append(lay);
        const rail = svg("path", { d: `M0 ${ry} L${fx + S * (n - 1) + W} ${ry}`, stroke: "rgba(255,255,255,.4)", "stroke-width": 4, fill: "none", "stroke-linecap": "round" }); lay.append(rail); k.d.draw(rail, k.at, { dur: 0.5, ease: "e.out" });
        const parts = I.map((it, i) => { const x = fx + i * S; lay.append(svg("circle", { cx: x, cy: ry, r: 9, fill: "rgba(255,255,255,.55)" }));
          const dw = h("div", abs(x - S * 0.45, ry + 34, S * 0.9, null, { textAlign: "center" })), dl = h("div", { display: "inline-block", fontFamily: w.font, fontWeight: 700, fontSize: tsz(it.d, Math.round(32 * z)) + "px", lineHeight: tlh(it.d, 1.2), letterSpacing: isMy(it.d) ? "0" : ".14em", textTransform: "uppercase", color: "rgba(255,255,255,.7)", whiteSpace: "nowrap" }, it.d);
          dw.append(dl); tr.append(dw); k.d.add(dl, "write-on", i === 0 ? k.at + 0.15 : T[i - 1] + 0.1); k.d.set(dl, { color: w.accent }, T[i]); if (i < n - 1) k.d.set(dl, { color: "rgba(255,255,255,.7)" }, T[i + 1] - 0.2);
          const cw = h("div", abs(x - 34, 0, S * 0.86, ry - 46, { display: "flex", alignItems: "flex-end" })), cd = h("div", dk(w, { borderRadius: "26px", padding: "26px 30px", fontWeight: 650, fontSize: tsz(it.t, Math.round(52 * z)) + "px", lineHeight: tlh(it.t, 1.18) }), it.t);
          cw.append(cd); tr.append(cw); k.d.add(cd, "settle-in", T[i]); return { x, dw, cw }; });
        const dr = Math.round(17 * z), dot = h("div", abs(fx - dr, ry - dr, dr * 2, dr * 2, { borderRadius: "50%", background: w.accent, boxShadow: `0 0 0 8px ${rgba(w.accent, 0.25)}` })); clip.append(dot); k.d.add(dot, "cut", k.at + 0.25);
        along(k, (t) => { let off = 0; for (let i = 1; i < n; i++) off += seg(t, T[i] - 0.5, 0.5, "power3.inOut") * S; tr.style.translate = `${(-off).toFixed(1)}px 0`;
          parts.forEach((p) => { const left = p.x - 34 - off, dl = p.x - S * 0.45 - off; p.cw.style.opacity = String(clamp01(left / (fx - 34)).toFixed(3)); p.dw.style.opacity = String(clamp01((dl + S * 0.2) / (fx - S * 0.25)).toFixed(3)); }); }); } },

    "clip-wall": { name: "Clip wall with winners", kind: "proof", sfx: "tick", accent: "#ff3b24",
      when: "Your best posts out of all of them: a wall of your own clips, a scan line passes, everything dims except the three winners, which light up with their views.",
      fill: { kicker: "Your top 3 this month", winners: [{ cell: 1, v: "1.2M views" }, { cell: 6, v: "640K views" }, { cell: 13, v: "410K views" }] },
      fillMy: { kicker: "ဒီလ အကောင်းဆုံး ၃ ခု", winners: [{ cell: 1, v: "၁.၂M views" }, { cell: 6, v: "၆၄၀K views" }, { cell: 13, v: "၄၁၀K views" }] },
      recipe: { pattern: "wall + scan + winners", from: "twoclipping-6dd14e (a wall of real clips, a scan line, the winners light up)",
        timing: "wall focuses in 0 s (0.45 s) · kicker writes on 0.1 s · the scan line crosses the wall 0.55–1.85 s at a steady speed (a scanner never eases) · each tile dims as the line passes it · a winner keeps its light, takes an accent frame and its views chip scales in the moment the line reaches it · hold",
        layers: "the take or a dark stage · 8–16 tiles of the creator's OWN clips (fill.items[i].src in an edit; the preview plays the owner's day, one shared player) · scan line with a soft trail · accent frames · white chips",
        type: "kicker 30 px caps Geist 700, chip ~26 px Geist 750 (Burmese ~2/3)", colour: "dimmed tiles at 38 % brightness, winners full colour with an accent frame",
        variations: ["scan down (9:16) or across (16:9): it runs along the longer side of the wall", "3 winners (default) or 1 hero winner", "chips: views, likes, or the hook that won"] },
      build(b, f, k) { const w = k.w, g = 12, top = f.kicker ? 64 : 0, fit = wallFit(k.W, k.H - top, g), N = fit.c * fit.r, gw = fit.c * fit.cw + (fit.c - 1) * g, gh = fit.r * fit.ch + (fit.r - 1) * g;
        const ox = (k.W - gw) / 2, oy = top + (k.H - top - gh) / 2, across = fit.c > fit.r * 2, wall = h("div", abs(ox, oy, gw, gh)); b.append(wall); k.d.add(wall, "focus-in", k.at);
        if (f.kicker) { const kk = h("div", abs(0, Math.max(0, oy - 64), k.W, null, { textAlign: "center", fontFamily: w.font, fontWeight: 700, fontSize: tsz(f.kicker, 30) + "px", lineHeight: tlh(f.kicker, 1.2), letterSpacing: isMy(f.kicker) ? "0" : ".14em", textTransform: "uppercase", color: "#fff", textShadow: "0 4px 18px rgba(0,0,0,.55)" }), f.kicker); b.append(kk); k.d.add(kk, "write-on", k.at + 0.1); }
        const wins = new Map(); (f.winners || []).forEach((x, j) => { let c = ((x.cell ?? j * 5 + 1) % N + N) % N; while (wins.has(c)) c = (c + 1) % N; wins.set(c, x); });
        const tS = k.at + 0.55, dur = 1.3, ext = across ? gw : gh;
        const tiles = Array.from({ length: N }, (_, i) => { const cx = (i % fit.c) * (fit.cw + g), cy = Math.floor(i / fit.c) * (fit.ch + g), it = (f.items || [])[i];
          const el = h("div", abs(cx, cy, fit.cw, fit.ch, { borderRadius: "14px", overflow: "hidden", background: tones(w)[i % TONES.length] }));
          if (it && it.src) el.append(takeEl({ src: it.src, from: it.from || 0 }, k)); else if (root.AuraKit && root.AuraKit.clip) el.append(root.AuraKit.clip("day", i % 16));
          wall.append(el); const mid = across ? cx + fit.cw / 2 : cy + fit.ch / 2; return { el, mid, win: wins.get(i), cx, cy }; });
        tiles.forEach((tl) => { if (!tl.win) return; const tw = tS + dur * (tl.mid / ext), fs = Math.max(18, Math.min(30, fit.cw * 0.13));
          const chip = h("div", abs(tl.cx - 20, tl.cy + fit.ch - fs * 2.6, fit.cw + 40, null, { display: "flex", justifyContent: "center", zIndex: "3" })), c = h("div", { background: "#fff", color: INK, fontFamily: w.font, fontWeight: 750, fontSize: tsz(tl.win.v, fs) + "px", lineHeight: tlh(tl.win.v, 1.2), padding: ".28em .7em", borderRadius: "999px", boxShadow: "0 10px 26px rgba(0,0,0,.35)", whiteSpace: "nowrap" }, tl.win.v);
          chip.append(c); wall.append(chip); k.d.add(c, "scale-in", tw, { dur: 0.3 }); k.d.win(chip, tw); tl.tw = tw; });
        const scan = h("div", across ? abs(0, -10, 4, gh + 20, { background: w.accent, boxShadow: `${GLOW.halo(w, 18, 0.6)}`, zIndex: "4" }) : abs(-10, 0, gw + 20, 4, { background: w.accent, boxShadow: `${GLOW.halo(w, 18, 0.6)}`, zIndex: "4" }));
        const trail = h("div", across ? abs(-90, -10, 90, gh + 20, { background: `linear-gradient(90deg, transparent, ${rgba(w.accent, 0.22)})`, zIndex: "4" }) : abs(-10, -90, gw + 20, 90, { background: `linear-gradient(180deg, transparent, ${rgba(w.accent, 0.22)})`, zIndex: "4" }));
        wall.append(trail, scan);
        along(k, (t) => { const p = clamp01((t - tS) / dur), pos = p * ext, on = t >= tS && p < 1;
          [scan, trail].forEach((el, j) => { el.style.visibility = on ? "visible" : "hidden"; el.style.translate = across ? `${(pos - (j ? 0 : 2)).toFixed(1)}px 0` : `0 ${(pos - (j ? 0 : 2)).toFixed(1)}px`; });
          tiles.forEach((tl) => { const passed = clamp01((pos - tl.mid) / 60);
            if (tl.win) tl.el.style.boxShadow = t >= tl.tw ? `0 0 0 5px ${w.accent}, 0 18px 40px rgba(0,0,0,.45)` : "none";
            else tl.el.style.filter = passed > 0 ? `brightness(${(1 - 0.62 * passed).toFixed(3)}) saturate(${(1 - 0.5 * passed).toFixed(3)})` : "none"; }); }); } },
  });

  // ---- PROMPT-MOTION BATCH 2 (2026-11-07, method.md part d #12 #13 #22 #23 #24 #26 #33 #36 #37 #40 + Yanny Studio's Looks tab;
  // the owner: "keep desging new motion graphic, animation … not just designing text style"). Graphics, app screens, numbers,
  // pictures and transitions: patterns learned, nothing copied. Every 9:16 spot keeps the placement rule (guardrails.ts
  // PLACEMENT, web/src/head.ts): never on the face, nothing in the top 15 % / bottom 20 % / the right rail, real sizes.
  Object.assign(L, {
    "safe-band":  { name: "Band above the head", aspect: "9:16", face: "full", graphic: [90, 290, 900, 220], caption: 1500, layer: "over",
      when: "A small graphic while you keep talking: a badge, a chip, a short UI moment.", why: "It sits between the app tabs (top 15 %) and your head: read with your face, never on it.", pieces: [] },
    "safe-split": { name: "Split in the safe area", aspect: "9:16", face: [60, 1010, 860, 520], faceRadius: 36, graphic: [60, 290, 860, 660], caption: 980, layer: "stage",
      when: "A line with a thing to show: a chart, a chat, a search, a booking.", why: "The graphic gets the top half under the app tabs, you stay in a card under it, the caption sits on the seam.", pieces: [] },
    "safe-stage": { name: "Full-screen graphic (safe)", aspect: "9:16", face: null, graphic: [60, 290, 870, 1240], caption: null, layer: "stage",
      when: "The thing IS the point for 2–3 s: a phone screen, an end card.", why: "Camera off resets attention; everything stays inside the app's safe area.", pieces: [] },
    "grid-stage": { name: "Your clip in its grid", aspect: "9:16", face: null, graphic: [0, 0, 1080, 1920], caption: null, layer: "stage",
      when: "Showing that this clip is one of many: your take shrinks back into its place in a grid of your clips.", why: "The take leaves full screen and becomes one tile: 'this is one of a system' without a word.", pieces: [] },
    "lf-grid-stage": { name: "Your clip in its grid (16:9)", aspect: "16:9", face: null, graphic: [0, 0, 1920, 1080], caption: null, layer: "stage",
      when: "Long-form: the take shrinks into a wall of your clips.", why: "One shot becomes one tile of many.", pieces: [] },
    "lf-frame":   { name: "On the whole frame (16:9)", aspect: "16:9", face: "full", graphic: [0, 0, 1920, 1080], caption: null, layer: "over",
      when: "Long-form transitions that act on the whole frame (an iris, a wipe).", why: "The move belongs to the frame, not to a card.", pieces: [] },
  });
  let B2N = 0;
  /** a smooth line through points (Catmull-Rom → cubic Bézier) */
  const smoothPath = (p) => p.reduce((d, q, i) => { if (!i) return `M${q[0].toFixed(1)} ${q[1].toFixed(1)}`; const a = p[i - 2] || p[i - 1], b0 = p[i - 1], n = p[i + 1] || q;
    return d + ` C${(b0[0] + (q[0] - a[0]) / 6).toFixed(1)} ${(b0[1] + (q[1] - a[1]) / 6).toFixed(1)} ${(q[0] - (n[0] - b0[0]) / 6).toFixed(1)} ${(q[1] - (n[1] - b0[1]) / 6).toFixed(1)} ${q[0].toFixed(1)} ${q[1].toFixed(1)}`; }, "");
  const mixHex = (a, b, p) => { const x = hex(a) || [255, 59, 36], y = hex(b) || [0, 0, 0]; return `rgb(${x.map((v, i) => Math.round(lerp(v, y[i], p))).join(",")})`; };
  /** typing that never splits a Burmese syllable: Latin types a letter at a time, Burmese a syllable cluster at a time */
  const typeUnits = (s) => (isMy(s) ? mySyl(s) : [...String(s || "")]);
  const typeIn = (k, el, text, t0, dur, caret) => { const u = typeUnits(text), n = u.length;
    along(k, (t) => { const c = Math.max(0, Math.min(n, Math.round(((t - t0) / dur) * n))); el.textContent = u.slice(0, c).join("");
      if (caret) caret.style.opacity = t >= t0 - 0.3 && (c < n || Math.floor(t * 2.4) % 2 === 0) ? "1" : "0"; }); return t0 + dur; };
  const B2 = "#ff3b24", PANEL = "#151413";

  Object.assign(P, {
    "hero-chart": { name: "Hero number + chart", kind: "number", sfx: "counter", accent: B2,
      when: "One result with its story: the big number comes into focus, its line chart draws in under it, and two small numbers settle a beat later.",
      fill: { value: "1,284", label: "New followers this month", series: [12, 18, 15, 26, 31, 29, 44, 58], stats: [{ v: "+38%", l: "vs last month" }, { v: "4.1K", l: "profile visits" }] },
      fillMy: { value: "၁,၂၈၄", label: "ဒီလ follower အသစ်", series: [12, 18, 15, 26, 31, 29, 44, 58], stats: [{ v: "+၃၈%", l: "ပြီးခဲ့တဲ့လထက်" }, { v: "၄.၁K", l: "profile ဝင်ကြည့်တာ" }] },
      recipe: { pattern: "hero number + chart, depth by delay", from: "daniel-haida-8691d4 (one big number goes sharp, a chart draws in, small numbers settle a beat later)",
        timing: "card cuts on 0 s · the number focuses in 0 s (0.45 s, in place) · label writes on 0.15 s · the line draws 0.45–1.25 s (e.out) with the area under it fading up behind it · end dot pops 1.22 s · the small numbers row in 1.45 s, 0.12 s apart · hold",
        layers: "dark card · label · hero number · faint grid · accent line + soft area + end dot · 0–3 small numbers", type: "hero number display 800 ~150 px, label 36 px Geist 600 muted, small numbers 44 / 26 px (Burmese ~2/3)",
        colour: "one accent: the line, its area, the dot and the first small number; the rest white and grey", variations: ["series: the creator's real numbers (6–12 points)", "0–3 small numbers", "on a card (default) or on the stage"] },
      build(b, f, k) { const w = k.w, W = k.W, H = k.H, z = Math.min(W / 960, H / 660), pad = Math.round(44 * z), S = f.series || [12, 18, 15, 26, 31, 29, 44, 58], st = f.stats || [];
        const el = h("div", abs(0, 0, W, H, card(w, { overflow: "hidden" }))); b.append(el); k.d.add(el, "cut", k.at);
        const lf = Math.round(36 * z), vf = Math.round(Math.min(150 * z, H * 0.22)), sh = st.length ? Math.round(86 * z) : 0;
        const lab = h("div", abs(pad, pad, W - pad * 2, null, { fontFamily: w.font, fontWeight: 600, fontSize: tsz(f.label, lf) + "px", lineHeight: tlh(f.label, 1.2), color: w.muted, whiteSpace: "nowrap" }), f.label);
        const vy = pad + tsz(f.label, lf) * tlh(f.label, 1.2) + 6 * z, val = h("div", abs(pad - 4, vy, W - pad * 2, null, { fontFamily: w.display, fontWeight: 800, fontSize: capPx(tsz(f.value, vf), f.value) + "px", lineHeight: tlh(f.value, 1), letterSpacing: isMy(f.value) ? "0" : "-.04em", color: w.text, whiteSpace: "nowrap" }), f.value);
        el.append(lab, val); k.d.add(val, "focus-in", k.at); k.d.add(lab, "write-on", k.at + 0.15);
        const gy = vy + capPx(tsz(f.value, vf), f.value) * tlh(f.value, 1) + 22 * z, gx = pad, gw = W - pad * 2, gh = Math.max(60, H - pad - sh - (sh ? 18 * z : 0) - gy), lo = Math.min(...S), hi = Math.max(...S);
        const pts2 = S.map((v, i) => [gx + (i / Math.max(1, S.length - 1)) * gw, gy + gh * 0.94 - ((v - lo) / (hi - lo || 1)) * gh * 0.86]), lay = layer(W, H); el.append(lay);
        [0.06, 0.37, 0.68, 0.98].forEach((q) => lay.append(svg("line", { x1: gx, x2: gx + gw, y1: gy + gh * q, y2: gy + gh * q, stroke: "rgba(255,255,255,.08)", "stroke-width": 2 })));
        const gid = "b2g" + B2N++, defs = svg("defs", {}), lg = svg("linearGradient", { id: gid, x1: 0, y1: 0, x2: 0, y2: 1 });
        lg.append(svg("stop", { offset: "0", "stop-color": w.accent, "stop-opacity": 0.34 }), svg("stop", { offset: "1", "stop-color": w.accent, "stop-opacity": 0 })); defs.append(lg); lay.append(defs);
        const dP = smoothPath(pts2), ar = svg("path", { d: `${dP} L${gx + gw} ${gy + gh} L${gx} ${gy + gh} Z`, fill: `url(#${gid})` }), ln = svg("path", { d: dP, fill: "none", stroke: w.accent, "stroke-width": Math.max(4, Math.round(6 * z)), "stroke-linecap": "round", "stroke-linejoin": "round" });
        lay.append(ar, ln); k.d.draw(ln, k.at + 0.45, { dur: 0.8, ease: "e.out" }); k.d.fn(k.at + 0.6, 0.7, "power2.out", (p) => { ar.style.opacity = String(p); });
        const [ex, ey] = pts2[pts2.length - 1], dr = Math.round(12 * z), dot = h("div", abs(ex - dr, ey - dr, dr * 2, dr * 2, { borderRadius: "50%", background: w.accent, boxShadow: `0 0 0 ${Math.round(7 * z)}px ${rgba(w.accent, 0.25)}` }));
        el.append(dot); k.d.add(dot, "chip-pop", k.at + 1.22);
        st.forEach((s, i) => { const cw = gw / st.length, g = h("div", abs(pad + i * cw, H - pad - sh, cw - 12, sh, { display: "flex", flexDirection: "column", justifyContent: "flex-end", whiteSpace: "nowrap" }));
          g.append(h("div", { fontFamily: w.display, fontWeight: 800, fontSize: tsz(s.v, Math.round(44 * z)) + "px", lineHeight: tlh(s.v, 1.08), letterSpacing: isMy(s.v) ? "0" : "-.02em", color: i === 0 ? w.accent : w.text }, s.v),
            h("div", { fontFamily: w.font, fontWeight: 600, fontSize: tsz(s.l, Math.round(26 * z)) + "px", lineHeight: tlh(s.l, 1.25), color: w.muted }, s.l));
          el.append(g); k.d.add(g, "row-in", k.at + 1.45 + i * 0.12); }); } },

    "milestone-card": { name: "Milestone → thank-you card", kind: "number", sfx: "counter", accent: B2,
      when: "A milestone (100 students, 1M views): the number counts up inside a ring that fills with it, then it all settles into a small thank-you card.",
      fill: { n: 100, unit: "players coached", thanks: "Thank you for training with us", tag: "MILESTONE" },
      fillMy: { n: 100, unit: "ယောက် လေ့ကျင့်ပေးခဲ့ပြီ", thanks: "ကျွန်တော်တို့နဲ့ လေ့ကျင့်ခဲ့တဲ့အတွက် ကျေးဇူးတင်ပါတယ်", tag: "MILESTONE" },
      recipe: { pattern: "count → settle into a card", from: "sudiyasa-f48ac9 + viktoroddy-98c1d8 + deebeeeff-50fcd0 (a milestone counts up, then becomes a thank-you card)",
        timing: "ring track focuses in 0 s · the number cuts on 0.1 s and counts for 1.1 s (power2.out) while the accent ring fills with it · unit writes on 0.3 s · 0.25 s hold on the full ring · the ring and number shrink up and a card grows out of the ring 1.45 s (0.55 s, power3.inOut) · thank-you line masks up as it lands · MILESTONE chip pops · hold",
        layers: "dark card (grows from the ring) · ring track + accent arc · number · unit · thank-you line · chip", type: "number display 800 (≈ 0.62 × ring radius), unit 36 px Geist 650, thanks 40 px Geist 650, chip 24 px caps (Burmese ~2/3)",
        colour: "accent arc and chip, white type, card the house dark", variations: ["n: any count (followers, students, sessions)", "thanks line or a next step", "no card: the ring alone on the take"] },
      build(b, f, k) { const w = k.w, W = k.W, H = k.H, m = Math.min(W, H), my = isMy(f.unit) || isMy(f.thanks), fmt = (x) => { const s = Math.round(x).toLocaleString("en-US"); return my ? myDigits(s) : s; };
        const R0 = m * 0.33, uf = Math.round(m * 0.055), uh = tsz(f.unit, uf) * tlh(f.unit, 1.2), cx = W / 2, cy0 = H / 2 - (uh + 14) / 2, tC = k.at + 0.1, cdur = 1.1, tM = tC + cdur + 0.25, md = 0.55;
        const cH = Math.min(H, m * 0.9), cW = Math.min(W, cH * 1.25), cT = (H - cH) / 2, cL = (W - cW) / 2, pad = cH * 0.08, s1 = 0.5, R1 = R0 * s1, tagH = Math.round(m * 0.065), y1 = cT + pad + tagH + 16 + R1;
        const crd = h("div", abs(cL, cT, cW, cH, card(w, {}))); b.append(crd);
        const G = h("div", abs(cx - R0, cy0 - R0, R0 * 2, R0 * 2, { transformOrigin: "50% 50%" })), ring = layer(R0 * 2, R0 * 2), sw = Math.max(6, R0 * 0.07);
        ring.append(svg("circle", { cx: R0, cy: R0, r: R0 - sw, fill: "none", stroke: "rgba(255,255,255,.16)", "stroke-width": sw }));
        const arc = svg("circle", { cx: R0, cy: R0, r: R0 - sw, fill: "none", stroke: w.accent, "stroke-width": sw, "stroke-linecap": "round", pathLength: 1, "stroke-dasharray": 1, "stroke-dashoffset": 1, transform: `rotate(-90 ${R0} ${R0})` }); ring.append(arc);
        const num = h("div", abs(0, 0, R0 * 2, R0 * 2, { display: "grid", placeItems: "center", fontFamily: w.display, fontWeight: 800, fontSize: capPx(tsz(fmt(f.n), Math.round(R0 * 0.62)), fmt(f.n)) + "px", lineHeight: tlh(fmt(f.n), 1), letterSpacing: my ? "0" : "-.04em", color: "#fff", textShadow: "0 8px 30px rgba(0,0,0,.35)" }), fmt(0));
        G.append(ring, num); b.append(G); k.d.add(ring, "focus-in", k.at); k.d.add(num, "cut", tC); k.d.win(num, tC);
        k.d.fn(tC, cdur, "power2.out", (p) => { num.textContent = fmt((f.n || 0) * p); arc.setAttribute("stroke-dashoffset", String(1 - p)); });
        const unit = h("div", abs(0, cy0 + R0 + 14, W, null, { textAlign: "center", fontFamily: w.font, fontWeight: 650, fontSize: tsz(f.unit, uf) + "px", lineHeight: tlh(f.unit, 1.2), color: "#fff", textShadow: "0 4px 18px rgba(0,0,0,.5)", whiteSpace: "nowrap" }), f.unit);
        b.append(unit); k.d.add(unit, "write-on", tC + 0.2);
        const uy1 = y1 + R1 + 14, th = h("div", abs(cL + pad, uy1 + uh + 18, cW - pad * 2, null, { textAlign: "center", fontFamily: w.font, fontWeight: 650, fontSize: tsz(f.thanks, Math.round(m * 0.06)) + "px", lineHeight: tlh(f.thanks, 1.22), color: w.muted }), f.thanks);
        const tag = h("div", abs(cL + pad, cT + pad, cW - pad * 2, tagH, { display: "flex", justifyContent: "center" })), chip = h("div", { background: w.accent, color: "#fff", fontFamily: w.font, fontWeight: 750, fontSize: tsz(f.tag, Math.round(tagH * 0.5)) + "px", lineHeight: tagH + "px", letterSpacing: isMy(f.tag) ? "0" : ".16em", padding: "0 .9em", borderRadius: "999px" }, f.tag);
        tag.append(chip); b.append(th, tag); k.d.add(th, "mask-up", tM + md - 0.1); k.d.win(th, tM + md - 0.1); k.d.add(chip, "chip-pop", tM + md + 0.15); k.d.win(tag, tM + md + 0.15);
        along(k, (t) => { const p = seg(t, tM, md, "power3.inOut"), s = lerp(1, s1, p), y = lerp(cy0, y1, p);
          G.style.transform = `translateY(${(y - cy0).toFixed(1)}px) scale(${s.toFixed(4)})`; unit.style.transform = `translateY(${(lerp(cy0 + R0 + 14, uy1, p) - (cy0 + R0 + 14)).toFixed(1)}px)`;
          const iT = lerp(cy0 - R0 - cT, 0, p), iB = lerp(cT + cH - (cy0 + R0), 0, p), iX = lerp((cW - R0 * 2) / 2, 0, p);
          crd.style.clipPath = `inset(${Math.max(0, iT).toFixed(1)}px ${iX.toFixed(1)}px ${Math.max(0, iB).toFixed(1)}px ${iX.toFixed(1)}px round ${lerp(R0, 40, p).toFixed(1)}px)`; crd.style.visibility = p > 0 ? "visible" : "hidden"; }); } },

    "chat-send": { name: "Chat: type, send, reply", kind: "ui", sfx: "tick", accent: B2,
      when: "A real message moment: the question types itself into the box, sends with a ripple, the 'typing' dots show, and the reply rises in.",
      fill: { name: "Coach the owner", status: "online", msg: "Can you check my first touch?", reply: "Send me a 10-second clip" },
      fillMy: { name: "Coach the owner", status: "online", msg: "ကျွန်တော့် first touch ကို ကြည့်ပေးလို့ရမလား", reply: "၁၀ စက္ကန့် clip လေး ပို့ပေးပါ" },
      recipe: { pattern: "type → send → ripple → reply", from: "ultimaxbt-2ddf1e (a typed message sends, ripples into a bubble, a reply rises in)",
        timing: "panel settles in 0 s · header writes on 0.15 s · the message types into the box 0.35 s (≈ 0.9 s; Burmese a syllable at a time) · send 0.15 s after: the button dips, a ring ripples out, the box clears and the bubble scales in from the button · typing dots 0.55 s later · the reply rows in 1.1 s after the send · hold",
        layers: "dark panel · header (avatar, name, status) · sent bubble (accent) · typing dots / reply (same slot, so nothing reflows) · input box + send button", type: "bubbles 42 px Geist 600, name 36 px, status 22 px (Burmese ~2/3)",
        colour: "sent bubble in the accent, reply on grey, the rest the house dark", variations: ["one exchange (default) or two", "DM look (avatar) or SMS look", "reply from the creator or from a client"] },
      build(b, f, k) { const w = k.w, W = k.W, H = k.H, z = Math.min(W / 960, H / 660), pad = Math.round(30 * z), hh = Math.round(104 * z), ih = Math.round(86 * z);
        const pn = h("div", abs(0, 0, W, H, { background: PANEL, border: "2px solid rgba(255,255,255,.1)", borderRadius: Math.round(36 * z) + "px", boxShadow: "0 24px 60px rgba(0,0,0,.45)", overflow: "hidden", fontFamily: w.font })); b.append(pn); k.d.add(pn, "settle-in", k.at);
        const hd = h("div", abs(pad, 0, W - pad * 2, hh, { display: "flex", alignItems: "center", gap: Math.round(18 * z) + "px", borderBottom: "2px solid rgba(255,255,255,.07)" })), av = Math.round(58 * z);
        hd.append(h("div", { width: av + "px", height: av + "px", flex: "none", borderRadius: "50%", background: `linear-gradient(140deg, ${w.accent}, #8a1d10)`, color: "#fff", display: "grid", placeItems: "center", fontWeight: 800, fontSize: Math.round(av * 0.44) + "px" }, (f.name || "J").replace(/^coach\s+/i, "")[0]),
          h("div", { display: "flex", flexDirection: "column" }, [h("div", { fontWeight: 700, fontSize: tsz(f.name, Math.round(36 * z)) + "px", lineHeight: tlh(f.name, 1.15), color: "#fff", whiteSpace: "nowrap" }, f.name), h("div", { fontWeight: 600, fontSize: Math.round(22 * z) + "px", lineHeight: 1.2, color: "#3ccf6e" }, f.status || "online")]));
        pn.append(hd); k.d.add(hd, "write-on", k.at + 0.15);
        const bub = (txt, mine) => h("div", { maxWidth: "74%", alignSelf: mine ? "flex-end" : "flex-start", background: mine ? w.accent : "#2c2a28", color: "#fff", fontWeight: 600, fontSize: tsz(txt, Math.round(42 * z)) + "px", lineHeight: tlh(txt, 1.25), padding: `${Math.round(16 * z)}px ${Math.round(24 * z)}px`, borderRadius: Math.round(28 * z) + "px", [mine ? "borderBottomRightRadius" : "borderBottomLeftRadius"]: Math.round(8 * z) + "px", gridArea: "1 / 1" }, txt);
        const msgs = h("div", abs(pad, hh + Math.round(26 * z), W - pad * 2, H - hh - ih - Math.round(70 * z), { display: "flex", flexDirection: "column", gap: Math.round(16 * z) + "px" }));
        const sent = bub(f.msg, true), slot = h("div", { display: "grid", alignSelf: "flex-start", maxWidth: "74%" }), rep = bub(f.reply, false), dots = h("div", { gridArea: "1 / 1", alignSelf: "start", display: "flex", gap: Math.round(8 * z) + "px", background: "#2c2a28", padding: `${Math.round(20 * z)}px ${Math.round(24 * z)}px`, borderRadius: Math.round(28 * z) + "px", width: "max-content" });
        rep.style.maxWidth = "none"; const ds = [0, 1, 2].map(() => h("div", { width: Math.round(12 * z) + "px", height: Math.round(12 * z) + "px", borderRadius: "50%", background: "rgba(255,255,255,.6)" })); dots.append(...ds); slot.append(dots, rep); msgs.append(sent, slot); pn.append(msgs);
        const ib = h("div", abs(pad, H - ih - Math.round(24 * z), W - pad * 2, ih, { display: "flex", alignItems: "center", gap: Math.round(16 * z) + "px" })), box = h("div", { flex: "1", minWidth: "0", height: "100%", borderRadius: "999px", background: "#252321", border: "2px solid rgba(255,255,255,.08)", display: "flex", alignItems: "center", padding: `0 ${Math.round(28 * z)}px`, overflow: "hidden" });
        const ty = h("span", { fontWeight: 600, fontSize: tsz(f.msg, Math.round(36 * z)) + "px", lineHeight: tlh(f.msg, 1.2), color: "#fff", whiteSpace: "nowrap" }), caret = h("span", { display: "inline-block", width: Math.max(2, Math.round(3 * z)) + "px", height: Math.round(34 * z) + "px", marginLeft: "3px", background: w.accent, opacity: "0" });
        const ph0 = h("span", { position: "absolute", fontWeight: 600, fontSize: Math.round(30 * z) + "px", color: "rgba(255,255,255,.35)", fontSize: Math.round(36 * z) + "px" }, "Message…"); box.style.position = "relative"; box.append(ph0, ty, caret);
        const send = h("div", { width: ih + "px", height: ih + "px", flex: "none", borderRadius: "50%", background: w.accent, display: "grid", placeItems: "center", position: "relative" }), arw = svg("svg", { viewBox: "0 0 24 24", width: Math.round(ih * 0.46), height: Math.round(ih * 0.46) });
        arw.append(svg("path", { d: "M4 12 L20 12 M13 5 L20 12 L13 19", fill: "none", stroke: "#fff", "stroke-width": 2.8, "stroke-linecap": "round", "stroke-linejoin": "round" })); send.append(arw);
        const rip = h("div", { position: "absolute", inset: "0", borderRadius: "50%", border: `3px solid ${w.accent}`, opacity: "0" }); send.append(rip); ib.append(box, send); pn.append(ib);
        const n = typeUnits(f.msg).length, tT0 = k.at + 0.4, tT1 = typeIn(k, ty, f.msg, tT0, Math.min(1, Math.max(0.6, n / 34)), caret), tS = tT1 + 0.15, tR = tS + 1.1;
        k.d.win(ph0, k.at, tT0); k.d.win(ty, tT0, tS); k.d.win(caret, k.at, tS);
        sent.style.transformOrigin = "100% 100%"; k.d.add(sent, "scale-in", tS); k.d.win(sent, tS); k.d.add(dots, "fade", tS + 0.55); k.d.win(dots, tS + 0.55, tR); k.d.add(rep, "row-in", tR); k.d.win(rep, tR);
        along(k, (t) => { const q = seg(t, tS - 0.08, 0.2, "none"); send.style.transform = `scale(${(1 - 0.1 * Math.sin(Math.PI * q)).toFixed(3)})`; const r = clamp01((t - tS) / 0.5);
          rip.style.opacity = r > 0 && r < 1 ? String((0.7 * (1 - r)).toFixed(3)) : "0"; rip.style.transform = `scale(${(1 + 1.3 * r).toFixed(3)})`;
          ds.forEach((d, i) => { d.style.transform = `translateY(${(-Math.max(0, Math.sin((t - tS) * 9 - i * 0.9)) * 7 * z).toFixed(1)}px)`; }); }); } },

    "typed-search": { name: "Search types, one result", kind: "ui", sfx: "tick", accent: B2,
      when: "The question your viewer would type: the search bar types it, enter, and ONE result slides up under it (your video, your page, your answer).",
      fill: { q: "how to improve first touch", site: "yourbrand.com", title: "The 10-minute first-touch routine", tag: "Top result" },
      fillMy: { q: "first touch ကောင်းလာအောင် ဘယ်လို လေ့ကျင့်ရမလဲ", site: "yourbrand.com", title: "၁၀ မိနစ် first touch လေ့ကျင့်ခန်း", tag: "ထိပ်ဆုံး result" },
      recipe: { pattern: "typed query → one answer", from: "brainextends-e19ac3 + notdwd-c2037d (a search box types the question, one result slides in)",
        timing: "search bar grows 0 s · the question types 0.3 s (≈ 1 s; Burmese a syllable at a time) · enter 0.2 s after: the bar rings in the accent · the result card settles in under the bar 0.15 s later (in place: it never crosses the face) · tag chip pops · the snippet lines wipe on · hold",
        layers: "white search pill (icon, typed text, caret) · dark result card (site, title, snippet lines, tag)", type: "query 40 px Geist 600 ink, title 48 px Geist 700, site 28 px (Burmese ~2/3)",
        colour: "white bar, dark card, accent caret + ring + tag", variations: ["one result (default) or a short list of three", "web look or YouTube look (thumbnail left)", "the question from a real comment"] },
      build(b, f, k) { const w = k.w, W = k.W, H = k.H, z = Math.min(W / 960, H / 660), ph = Math.round(104 * z), r = Math.round(30 * z);
        const bar = h("div", abs(0, 0, W, ph, { display: "flex", alignItems: "center", gap: Math.round(20 * z) + "px", padding: `0 ${Math.round(34 * z)}px`, background: "#fff", borderRadius: "999px", boxShadow: "0 18px 44px rgba(0,0,0,.35)", fontFamily: w.font, overflow: "hidden" }));
        const ic = svg("svg", { viewBox: "0 0 24 24", width: Math.round(38 * z), height: Math.round(38 * z) }); ic.append(svg("circle", { cx: 10.5, cy: 10.5, r: 6.5, fill: "none", stroke: "#8a8580", "stroke-width": 2.6 }), svg("path", { d: "M15.5 15.5 L21 21", stroke: "#8a8580", "stroke-width": 2.6, "stroke-linecap": "round" }));
        const ty = h("span", { fontWeight: 600, fontSize: tsz(f.q, Math.round(40 * z)) + "px", lineHeight: tlh(f.q, 1.2), color: INK, whiteSpace: "nowrap" }), caret = h("span", { display: "inline-block", width: Math.max(2, Math.round(3 * z)) + "px", height: Math.round(40 * z) + "px", background: w.accent, marginLeft: "-14px", opacity: "0", flex: "none" });
        bar.append(ic, ty, caret); b.append(bar); k.d.add(bar, "pill-grow", k.at);
        const n = typeUnits(f.q).length, tE = typeIn(k, ty, f.q, k.at + 0.3, Math.min(1.1, Math.max(0.6, n / 30)), caret) + 0.2;
        k.d.set(bar, { boxShadow: `0 0 0 ${Math.round(5 * z)}px ${w.accent}, 0 18px 44px rgba(0,0,0,.35)` }, tE);
        const cy = ph + Math.round(26 * z), cd = h("div", abs(0, cy, W, null, { background: PANEL, border: "2px solid rgba(255,255,255,.1)", borderRadius: r + "px", boxShadow: "0 24px 60px rgba(0,0,0,.45)", padding: `${Math.round(34 * z)}px ${Math.round(38 * z)}px`, fontFamily: w.font, display: "flex", flexDirection: "column", gap: Math.round(16 * z) + "px" }));
        const top = h("div", { display: "flex", alignItems: "center", justifyContent: "space-between", gap: "12px" }), site = h("div", { display: "flex", alignItems: "center", gap: Math.round(12 * z) + "px", fontWeight: 600, fontSize: Math.round(28 * z) + "px", color: "rgba(255,255,255,.6)", whiteSpace: "nowrap" }, [h("span", { width: Math.round(30 * z) + "px", height: Math.round(30 * z) + "px", borderRadius: "50%", background: w.accent, flex: "none" }), f.site]);
        const tg = h("div", { background: rgba(w.accent, 0.16), color: w.accent, fontWeight: 750, fontSize: tsz(f.tag, Math.round(22 * z)) + "px", lineHeight: tlh(f.tag, 1.3), padding: ".3em .8em", borderRadius: "999px", whiteSpace: "nowrap" }, f.tag);
        top.append(site, tg); const tt = h("div", { fontWeight: 700, fontSize: tsz(f.title, Math.round(48 * z)) + "px", lineHeight: tlh(f.title, 1.2), color: "#fff" }, f.title);
        const lines = [1, 0.92, 0.6].map((x) => h("div", { width: x * 100 + "%", height: Math.round(14 * z) + "px", borderRadius: "8px", background: "rgba(255,255,255,.13)", flex: "none" }));
        cd.append(top, tt, ...lines); b.append(cd); k.d.add(cd, "settle-in", tE + 0.15); k.d.win(cd, tE + 0.15); k.d.add(tg, "chip-pop", tE + 0.55);
        lines.forEach((l, i) => k.d.add(l, "wipe-in", tE + 0.75 + i * 0.08)); } },

    "phone-pullback": { name: "Phone pull-back", kind: "proof", sfx: "none", accent: B2,
      when: "Proof on a screen: start close on the one number that matters, then the camera pulls back and the phone grows around it.",
      fill: { handle: "yourbrand.com", name: "Your Brand", bio: "Football training for young players", stats: [{ v: "86", l: "posts" }, { v: "1,284", l: "followers" }, { v: "312", l: "following" }], focus: 1, badge: "+1,284 this month" },
      fillMy: { handle: "yourbrand.com", name: "Your Brand", bio: "လူငယ်ကစားသမားတွေအတွက် ဘောလုံး လေ့ကျင့်ရေး", stats: [{ v: "86", l: "posts" }, { v: "1,284", l: "followers" }, { v: "312", l: "following" }], focus: 1, badge: "ဒီလ +၁,၂၈၄" },
      recipe: { pattern: "detail → pull back → device", from: "ultimaxbt-2ddf1e + twoclipping-221cab (start close on one screen detail, pull back, the phone grows around it)",
        timing: "starts close and already moving (no still first frame) · ONE camera move 0.1–1.6 s (power2.inOut, scale on a log curve so the pull feels even) · the rest of the screen and the phone body come up as the camera leaves the detail · the accent frame scales in round the number 1.65 s · the chip pops 1.9 s · hold",
        layers: "one camera on the phone (screen rebuilt as parts, never a flat screenshot) · status bar, handle, avatar, 3 stats, name, bio, buttons, a grid of posts · accent frame · chip", type: "screen in iOS sizes × the phone's scale (stats 20 / 14 pt), chip 15 pt (Burmese ~2/3)",
        colour: "dark screen, white type, the accent on the avatar ring, the frame and the chip", variations: ["focus: any stat, a comment, a sale, a booking", "profile (default), a DM, a dashboard", "pull back from the detail or push in to it"] },
      build(b, f, k) { const w = k.w, W = k.W, H = k.H, phH = Math.min(H * 0.9, W * 0.92 * 2.05), phW = phH * 0.49, u = phW / 390, X0 = (W - phW) / 2, Y0 = (H - phH) / 2;
        const clip = h("div", abs(0, 0, W, H, { overflow: "hidden", borderRadius: "28px" })), cam = h("div", abs(0, 0, W, H, { transformOrigin: "0 0" })); clip.append(cam); b.append(clip);
        const ph = h("div", abs(X0, Y0, phW, phH, { borderRadius: 54 * u + "px", background: "#050505", boxShadow: `0 0 0 ${2 * u}px #3a3836, 0 30px 80px rgba(0,0,0,.5)` })); cam.append(ph);
        const sc = h("div", abs(X0 + 12 * u, Y0 + 12 * u, phW - 24 * u, phH - 24 * u, { borderRadius: 44 * u + "px", background: "#0f0f10", overflow: "hidden", fontFamily: w.font, color: "#fff" })); cam.append(sc);
        const SW = phW - 24 * u, T = (s, px, st) => h("div", { fontSize: tsz(s, px * u) + "px", lineHeight: tlh(s, 1.2), whiteSpace: "nowrap", ...st }, s), rest = [];
        const put = (el, x, y, wd, keep) => { Object.assign(el.style, { position: "absolute", left: x + "px", top: y + "px", ...(wd ? { width: wd + "px" } : {}) }); sc.append(el); if (!keep) rest.push(el); return el; };
        put(T("9:41", 15, { fontWeight: 650 }), 30 * u, 16 * u); put(T(f.handle, 19, { fontWeight: 750 }), 20 * u, 56 * u);
        const av = put(h("div", { width: 84 * u + "px", height: 84 * u + "px", borderRadius: "50%", background: `conic-gradient(${w.accent}, #ffb36b, ${w.accent})`, padding: 3 * u + "px", boxSizing: "border-box" }, h("div", { width: "100%", height: "100%", borderRadius: "50%", background: "linear-gradient(155deg,#e2d6c6,#9b8670)", border: `${3 * u}px solid #0f0f10`, boxSizing: "border-box" })), 18 * u, 100 * u);
        const st = f.stats || [], cw = (SW - 120 * u) / Math.max(1, st.length), fi = f.focus ?? 1; let fr = null;
        st.forEach((s, i) => { const c = h("div", { display: "flex", flexDirection: "column", alignItems: "center" }, [T(s.v, 20, { fontWeight: 750 }), T(s.l, 14, { color: "rgba(255,255,255,.75)" })]); put(c, 116 * u + i * cw, 112 * u, cw, i === fi); if (i === fi) fr = { x: 116 * u + i * cw, y: 104 * u, w: cw, h: 62 * u }; });
        put(T(f.name, 15, { fontWeight: 700 }), 20 * u, 198 * u); put(T(f.bio, 14, { color: "rgba(255,255,255,.8)", whiteSpace: "normal" }), 20 * u, 222 * u, SW - 40 * u);
        const btn = (s, x, wd) => put(h("div", { background: "#262626", borderRadius: 10 * u + "px", height: 34 * u + "px", display: "grid", placeItems: "center", fontWeight: 650, fontSize: 14 * u + "px" }, s), x, 290 * u, wd);
        btn("Following", 20 * u, (SW - 48 * u) / 2); btn("Message", 28 * u + (SW - 48 * u) / 2, (SW - 48 * u) / 2);
        const gy = 340 * u, tw = (SW - 4 * u) / 3, tH = tw * 1.33; for (let i = 0; i < 9 && gy + Math.floor(i / 3) * (tH + 2 * u) < phH; i++) put(h("div", { width: tw + "px", height: tH + "px", background: tones(w)[(i * 3) % TONES.length] }), (i % 3) * (tw + 2 * u), gy + Math.floor(i / 3) * (tH + 2 * u));
        const ring = h("div", abs(X0 + 12 * u + fr.x - 4 * u, Y0 + 12 * u + fr.y - 4 * u, fr.w + 8 * u, fr.h + 8 * u, { border: `${Math.max(3, 3 * u)}px solid ${w.accent}`, borderRadius: 14 * u + "px" })); cam.append(ring);
        const bd = h("div", abs(X0 + 12 * u, Y0 + 12 * u + fr.y - 38 * u, fr.x + fr.w + 6 * u, 30 * u, { display: "flex", justifyContent: "flex-end" })), bc = h("div", { background: w.accent, color: "#fff", fontFamily: w.font, fontWeight: 750, fontSize: tsz(f.badge, 15 * u) + "px", lineHeight: tlh(f.badge, 1.35), padding: `${3 * u}px ${12 * u}px`, borderRadius: "999px", whiteSpace: "nowrap" }, f.badge);
        bd.append(bc); cam.append(bd); k.d.add(ring, "scale-in", k.at + 1.65); k.d.win(ring, k.at + 1.65); k.d.add(bc, "chip-pop", k.at + 1.9); k.d.win(bd, k.at + 1.9);
        // the camera: the detail (stat centre) starts at the box centre at S0, ends where it sits on the phone at 1
        const fx = X0 + 12 * u + fr.x + fr.w / 2, fy = Y0 + 12 * u + fr.y + fr.h / 2, S0 = Math.min(3.6, (W * 0.62) / fr.w);
        along(k, (t) => { const p = seg(t, k.at + 0.1, 1.5, "power2.inOut"), s = 1 + (S0 - 1) * Math.pow(1 - p, 3), px = lerp(W / 2, fx, p), py = lerp(H / 2, fy, p);
          cam.style.transform = `translate(${(px - s * fx).toFixed(1)}px, ${(py - s * fy).toFixed(1)}px) scale(${s.toFixed(4)})`; const o = clamp01((p - 0.35) / 0.5).toFixed(3);
          rest.forEach((el) => { el.style.opacity = o; }); ph.style.opacity = clamp01((p - 0.45) / 0.45).toFixed(3); clip.style.visibility = t >= k.at ? "visible" : "hidden"; }); } },

    "badge-earned": { name: "Badge earned (coin tilt)", kind: "proof", sfx: "none", accent: B2,
      when: "A student win or a streak: a coin badge tilts in like a real coin, a light runs across it, and the name of the win lands beside it.",
      fill: { mark: "10", kicker: "BADGE EARNED", title: "Weak-foot challenge", sub: "10 sessions in a row" },
      fillMy: { mark: "၁၀", kicker: "BADGE ရပြီ", title: "ခြေအားနည်းဘက် challenge", sub: "ဆက်တိုက် ၁၀ ခါ လေ့ကျင့်ခဲ့ပြီ" },
      recipe: { pattern: "3D coin tilt + light sweep", from: "bthreeagency-b9b8d9 (a badge tilts in like a real coin)",
        timing: "the coin turns in from edge-on 0 s (a damped spring on rotateY, ≈ 0.7 s; real thickness from stacked layers) · the glass pill grows behind it 0.2 s · kicker chip pops 0.35 s · title writes on 0.5 s · line masks up 0.75 s (nothing rises through the title) · one light sweep across the coin 0.85 s (0.5 s) · hold",
        layers: "glass pill · coin (6 stacked discs for the edge, face with an inner ring and the mark, a light band) · kicker chip · title · line", type: "mark display 800 ≈ 0.36 × coin, kicker 22 px caps, title 46 px Geist 750, line 28 px (Burmese ~2/3)",
        colour: "accent coin with a white mark, white type on a dark pill", variations: ["row beside the head (default) or stacked in a side panel", "mark: a number, a star, a short word", "gold or the accent"] },
      build(b, f, k) { const w = k.w, W = k.W, H = k.H, row = W / H > 2, z = row ? H / 220 : Math.min(W / 660, H / 640), D = row ? H * 0.92 : Math.min(W * 0.46, H * 0.44);
        const cx = row ? D / 2 : W / 2, cyy = row ? H / 2 : D / 2 + 6, tx = row ? D + 30 * z : 30 * z, tw = row ? W - D - 50 * z : W - 60 * z;
        const pill = h("div", row ? abs(D * 0.5, H * 0.08, W - D * 0.5, H * 0.84, { ...dk(w, {}), borderRadius: "999px" }) : abs(0, D * 0.62, W, H - D * 0.62, { ...dk(w, {}), borderRadius: Math.round(34 * z) + "px" }));
        b.append(pill); k.d.add(pill, "pill-grow", k.at + 0.2);
        const wrap = h("div", abs(cx - D / 2, cyy - D / 2, D, D, { perspective: D * 4 + "px" })), coin = h("div", { position: "absolute", inset: "0", transformStyle: "preserve-3d" }); wrap.append(coin); b.append(wrap); k.d.win(wrap, k.at);
        for (let i = 6; i >= 1; i--) coin.append(h("div", { position: "absolute", inset: "0", borderRadius: "50%", background: shade(w.accent, 0.55), transform: `translateZ(${-i * D * 0.012}px)` }));
        const face = h("div", { position: "absolute", inset: "0", borderRadius: "50%", overflow: "hidden", background: `radial-gradient(circle at 32% 28%, ${mixHex(w.accent, "#ffffff", 0.35)}, ${w.accent} 55%, ${shade(w.accent, 0.72)})`, boxShadow: `inset 0 0 0 ${D * 0.04}px ${shade(w.accent, 0.8)}` });
        face.append(h("div", { position: "absolute", inset: "12%", borderRadius: "50%", border: `${Math.max(3, D * 0.022)}px solid rgba(255,255,255,.55)` }), h("div", { position: "absolute", inset: "0", display: "grid", placeItems: "center", fontFamily: w.display, fontWeight: 800, fontSize: tsz(f.mark, D * 0.36) + "px", lineHeight: 1, color: "#fff", textShadow: `0 ${D * 0.02}px 0 ${shade(w.accent, 0.6)}` }, f.mark));
        const shine = h("div", { position: "absolute", top: "-20%", bottom: "-20%", width: "28%", left: "0", background: "linear-gradient(90deg, transparent, rgba(255,255,255,.55), transparent)", transform: "rotate(20deg)" }); face.append(shine); coin.append(face);
        const tb = h("div", abs(tx, row ? 0 : D + 26 * z, tw, row ? H : null, { display: "flex", flexDirection: "column", justifyContent: "center", alignItems: row ? "flex-start" : "center", textAlign: row ? "left" : "center", gap: Math.round(6 * z) + "px", fontFamily: w.font }));
        const kc = h("div", { background: w.accent, color: "#fff", fontWeight: 750, fontSize: tsz(f.kicker, Math.round(20 * z)) + "px", lineHeight: tlh(f.kicker, 1.35), letterSpacing: isMy(f.kicker) ? "0" : ".14em", padding: ".2em .75em", borderRadius: "999px", whiteSpace: "nowrap" }, f.kicker);
        const tt = h("div", { fontWeight: 750, fontSize: tsz(f.title, Math.round(46 * z)) + "px", lineHeight: tlh(f.title, 1.12), color: "#fff", whiteSpace: "nowrap" }, f.title), sb = h("div", { fontWeight: 600, fontSize: tsz(f.sub, Math.round(28 * z)) + "px", lineHeight: tlh(f.sub, 1.25), color: "rgba(255,255,255,.72)", whiteSpace: "nowrap" }, f.sub);
        tb.append(kc, tt, sb); b.append(tb); [tt, sb].forEach((el) => shrinkFit(k, el, tw)); k.d.add(kc, "chip-pop", k.at + 0.35); k.d.add(tt, "write-on", k.at + 0.5); k.d.add(sb, "mask-up", k.at + 0.75);
        along(k, (t) => { const q = Math.max(0, t - k.at), ang = q >= 0.95 ? 0 : 92 * Math.exp(-5.6 * q) * Math.cos(8.2 * q); coin.style.transform = `rotateY(${ang.toFixed(2)}deg)`;
          const s = seg(t, k.at + 0.85, 0.5, "power2.inOut"); shine.style.left = (-40 + 150 * s).toFixed(1) + "%"; shine.style.opacity = s > 0 && s < 1 ? "1" : "0"; }); } },

    "button-handoff": { name: "Button → next screen", kind: "ui", sfx: "tick", accent: B2,
      when: "A call to action that keeps going: the button is pressed, grows into the booking card, its label riding along as the card's title, and a time gets picked.",
      fill: { button: "Book a free call", title: "Pick a time", slots: ["Mon · 10:00", "Tue · 14:30", "Thu · 18:00"], pick: 1, done: "Booked" },
      fillMy: { button: "Free call book လုပ်မယ်", title: "အချိန် ရွေးပါ", slots: ["တနင်္လာ · ၁၀:၀၀", "အင်္ဂါ · ၁၄:၃၀", "ကြာသပတေး · ၁၈:၀၀"], pick: 1, done: "Book ပြီးပြီ" },
      recipe: { pattern: "shared-element handoff", from: "ultimaxbt-2ddf1e + daniel-haida-8691d4 (a button carries its label into the next screen)",
        timing: "button grows 0 s · press 0.75 s (a 0.18 s dip and a tap ring) · the button becomes the card 1.0 s (0.55 s, power3.inOut: size, corners and colour in ONE move) while its label rides to the card's header · 'pick a time' writes on 1.5 s · the slots row in 1.6 s, 0.1 s apart · one slot fills with the accent 2.3 s, its tick scales in · 'Booked' chip pops 2.75 s · hold",
        layers: "one shared element (button → card) · its label (the same node, it only travels) · line · 3 slots · tick · chip", type: "label 40 px Geist 750, slots 34 px Geist 600, chip 24 px (Burmese ~2/3)",
        colour: "accent button → house-dark card, the picked slot in the accent", variations: ["book a call (default), join the waitlist, get the guide", "slots, a form, or a checkout", "the label rides to the header or into the first field"] },
      build(b, f, k) { const w = k.w, W = k.W, H = k.H, z = Math.min(W / 960, H / 660), bh = Math.round(116 * z), bw = Math.min(W * 0.78, Math.max(W * 0.5, tsz(f.button, 40 * z) * String(f.button).length * 0.62 + 140 * z)), pad = Math.round(40 * z);
        const B0 = { x: (W - bw) / 2, y: (H - bh) / 2, w: bw, h: bh, r: bh / 2 }, B1 = { x: 0, y: 0, w: W, h: H, r: 36 * z }, tP = k.at + 1.0, md = 0.55;
        const sh = h("div", abs(B0.x, B0.y, B0.w, B0.h, { background: w.accent, borderRadius: B0.r + "px", boxShadow: "0 22px 54px rgba(0,0,0,.42)", transformOrigin: "50% 50%" })); b.append(sh); k.d.add(sh, "pill-grow", k.at);
        const lf = tsz(f.button, Math.round(40 * z)), lb = h("div", abs(0, 0, W, null, { fontFamily: w.font, fontWeight: 750, fontSize: lf + "px", lineHeight: tlh(f.button, 1.2), color: "#fff", whiteSpace: "nowrap", width: "max-content" }), f.button); b.append(lb); k.d.win(lb, k.at + 0.12);
        const tap = h("div", abs(W / 2 - 40 * z, H / 2 - 40 * z, 80 * z, 80 * z, { borderRadius: "50%", background: "rgba(255,255,255,.45)", opacity: "0" })); b.append(tap);
        const ln = h("div", abs(pad, pad + lf * 1.25 + 10 * z, W - pad * 2, null, { fontFamily: w.font, fontWeight: 600, fontSize: tsz(f.title, Math.round(28 * z)) + "px", lineHeight: tlh(f.title, 1.2), color: "rgba(255,255,255,.6)" }), f.title); b.append(ln); k.d.add(ln, "write-on", tP + 0.5); k.d.win(ln, tP + 0.5);
        const ry = pad + lf * 1.25 + 64 * z, rh = Math.round(Math.min(92 * z, (H - ry - pad - 70 * z) / 3 - 14 * z)), pick = f.pick ?? 1, tK = tP + 1.3;
        (f.slots || []).forEach((s, i) => { const r = h("div", abs(pad, ry + i * (rh + 14 * z), W - pad * 2, rh, { display: "flex", alignItems: "center", justifyContent: "space-between", padding: `0 ${Math.round(28 * z)}px`, borderRadius: Math.round(20 * z) + "px", border: "2px solid rgba(255,255,255,.14)", background: "rgba(255,255,255,.04)", fontFamily: w.font, fontWeight: 600, fontSize: tsz(s, Math.round(34 * z)) + "px", lineHeight: tlh(s, 1.2), color: "#fff", whiteSpace: "nowrap" }), s);
          b.append(r); k.d.add(r, "row-in", tP + 0.6 + i * 0.1); k.d.win(r, tP + 0.6 + i * 0.1);
          if (i === pick) { k.d.set(r, { background: w.accent, borderColor: w.accent }, tK); const tk = h("div", { width: Math.round(rh * 0.56) + "px", height: Math.round(rh * 0.56) + "px", borderRadius: "50%", background: "#fff", display: "grid", placeItems: "center", flex: "none" }, tick(w.accent)); r.append(tk); k.d.add(tk, "scale-in", tK + 0.05); k.d.win(tk, tK + 0.05); } });
        const dn = h("div", abs(pad, H - pad - 50 * z, W - pad * 2, 50 * z, { display: "flex", justifyContent: "flex-end" })), dc = h("div", { background: "#fff", color: INK, fontFamily: w.font, fontWeight: 750, fontSize: tsz(f.done, Math.round(24 * z)) + "px", lineHeight: 50 * z + "px", padding: "0 1em", borderRadius: "999px", whiteSpace: "nowrap" }, "✓ " + f.done);
        dn.append(dc); b.append(dn); k.d.add(dc, "chip-pop", tK + 0.45); k.d.win(dn, tK + 0.45);
        along(k, (t) => { const p = seg(t, tP, md, "power3.inOut"), q = seg(t, k.at + 0.72, 0.18, "none"), dip = 1 - 0.05 * Math.sin(Math.PI * q);
          const R = { x: lerp(B0.x, B1.x, p), y: lerp(B0.y, B1.y, p), w: lerp(B0.w, B1.w, p), h: lerp(B0.h, B1.h, p), r: lerp(B0.r, B1.r, p) };
          Object.assign(sh.style, { left: R.x + "px", top: R.y + "px", width: R.w + "px", height: R.h + "px", borderRadius: R.r + "px", background: p <= 0 ? w.accent : mixHex(w.accent, PANEL, Math.min(1, p * 1.25)), transform: `scale(${p > 0 ? 1 : dip})` });
          const lw = lb.offsetWidth || bw * 0.6, x0 = W / 2 - lw / 2, y0 = H / 2 - (lf * 1.2) / 2; lb.style.transform = `translate(${lerp(x0, pad, p).toFixed(1)}px, ${lerp(y0, pad, p).toFixed(1)}px) scale(${(p > 0 ? 1 : dip).toFixed(3)})`;
          const r = clamp01((t - (k.at + 0.75)) / 0.4); tap.style.opacity = r > 0 && r < 1 ? (0.6 * (1 - r)).toFixed(3) : "0"; tap.style.transform = `scale(${(0.4 + 1.4 * r).toFixed(3)})`; }); } },

    "grid-match": { name: "Clip shrinks into its grid", kind: "picture", sfx: "none", accent: B2,
      when: "Showing one clip is part of a system: your full-screen take shrinks back into its tile in a grid of your clips, corners rounding as it goes.",
      fill: { kicker: "One shoot → 12 clips", chip: "Today's post", cell: 5 },
      fillMy: { kicker: "တစ်ခါ shoot → clip ၁၂ ခု", chip: "ဒီနေ့ တင်မယ့် post", cell: 5 },
      recipe: { pattern: "grid match cut", from: "antonio-kodheli-490109 (a full-screen clip shrinks back into its tile in a grid; corners round as it shrinks)",
        timing: "full-screen take 0 s (it never starts still: a slow push) · it shrinks into its tile 0.45–1.2 s (power3.inOut): size, place and corner radius in ONE move · the other tiles are already there under it · the tile takes an accent frame as it lands · kicker writes on 1.25 s · chip pops 1.45 s · hold",
        layers: "the take (one rect that moves) · 8–16 tiles of the creator's OWN clips (fill.items[i].src in an edit; the preview plays the owner's day) · accent frame · kicker · chip", type: "kicker 30 px caps Geist 700, chip 24 px Geist 750 (Burmese ~2/3)",
        colour: "every tile in its own colour (footage is never regraded), the take framed in the accent", variations: ["shrink into the grid (default) or grow out of it (reverse, as an opener)", "which tile: the centre or the one the line names", "kicker: a count, a date, nothing"] },
      build(b, f, k) { const w = k.w, W = k.W, H = k.H, tall = H > W, g = 12, top = tall ? H * 0.15 + 80 : H * 0.1 + 66, bot = tall ? H * 0.8 : H * 0.94, ax = tall ? 60 : W * 0.06, fit = wallFit(W - ax * 2, bot - top, g), N = fit.c * fit.r;
        const gw = fit.c * fit.cw + (fit.c - 1) * g, gh = fit.r * fit.ch + (fit.r - 1) * g, ox = (W - gw) / 2, oy = top + (bot - top - gh) / 2, ti = Math.min(N - 1, f.cell ?? fit.c + 1), tr = { x: ox + (ti % fit.c) * (fit.cw + g), y: oy + Math.floor(ti / fit.c) * (fit.ch + g) };
        for (let i = 0; i < N; i++) { if (i === ti) continue; const it = (f.items || [])[i], el = h("div", abs(ox + (i % fit.c) * (fit.cw + g), oy + Math.floor(i / fit.c) * (fit.ch + g), fit.cw, fit.ch, { borderRadius: "14px", overflow: "hidden", background: tones(w)[i % TONES.length] }));
          if (it && it.src) el.append(takeEl({ src: it.src, from: it.from || 0 }, k)); else if (root.AuraKit && root.AuraKit.clip) el.append(root.AuraKit.clip("day", i % 16)); b.append(el); }
        const big = h("div", abs(0, 0, W, H, { overflow: "hidden", zIndex: "2" })), tk = takeEl(f.take || {}, k); big.append(tk); b.append(big);
        const tS = k.at + 0.45, dur = 0.75;
        along(k, (t) => { const p = seg(t, tS, dur, "power3.inOut"), push = 1.06 - 0.06 * clamp01((t - k.at) / 0.45);
          Object.assign(big.style, { left: lerp(0, tr.x, p) + "px", top: lerp(0, tr.y, p) + "px", width: lerp(W, fit.cw, p) + "px", height: lerp(H, fit.ch, p) + "px", borderRadius: lerp(0, 14, p).toFixed(1) + "px", boxShadow: p >= 1 ? `0 0 0 5px ${w.accent}, 0 18px 40px rgba(0,0,0,.45)` : "none" });
          tk.style.transform = p > 0 ? "none" : `scale(${push.toFixed(4)})`; });
        if (f.kicker) { const kk = h("div", abs(0, top - 66, W, null, { textAlign: "center", fontFamily: w.font, fontWeight: 700, fontSize: tsz(f.kicker, 30) + "px", lineHeight: tlh(f.kicker, 1.2), letterSpacing: isMy(f.kicker) ? "0" : ".14em", textTransform: "uppercase", color: "#fff", zIndex: "3" }), f.kicker); b.append(kk); k.d.add(kk, "write-on", tS + dur + 0.05); k.d.win(kk, tS + dur + 0.05); }
        if (f.chip) { const cs = Math.max(18, Math.min(26, fit.cw * 0.11)), cp = h("div", abs(tr.x - 30, tr.y + fit.ch - cs * 2.8, fit.cw + 60, null, { display: "flex", justifyContent: "center", zIndex: "3" })), c = h("div", { background: "#fff", color: INK, fontFamily: w.font, fontWeight: 750, fontSize: tsz(f.chip, cs) + "px", lineHeight: tlh(f.chip, 1.25), padding: ".28em .75em", borderRadius: "999px", whiteSpace: "nowrap", boxShadow: "0 10px 26px rgba(0,0,0,.35)" }, f.chip);
          cp.append(c); b.append(cp); k.d.add(c, "chip-pop", tS + dur + 0.25); k.d.win(cp, tS + dur + 0.25); } } },

    "iris-open": { name: "Iris close → open", kind: "picture", sfx: "none", accent: B2,
      when: "A clean cut to the next shot or chapter: six blades close over the take like a camera's aperture and snap open on the next shot.",
      fill: {}, fillMy: {},
      recipe: { pattern: "aperture transition", from: "twoclipping-221cab (six blades close, then snap open on the next clip)",
        timing: "the blades close 0.2 s (0.38 s, power2.in: they speed up into the cut) turning 60° · closed for 0.1 s: the next shot swaps in under them · they open 0.5 s (power3.out: they burst open and settle) turning on · the iris is centred on the head, so the face is the first thing the eye finds again",
        layers: "the outgoing take · the next shot (fill.next in an edit; the preview punches in on the same take) · the blade layer: a hexagonal hole cut from a dark plate + six blade seams + a thin accent edge", type: "no type",
        colour: "near-black blades, white seams at 14 %, one accent edge", variations: ["six blades (default) or eight", "centre on the face (default) or on the thing the line names", "close on a word, open on the next shot's first word"] },
      build(b, f, k) { const w = k.w, W = k.W, H = k.H, cx = W / 2, cy = H > W ? H * 0.42 : H * 0.45, Rm = Math.hypot(Math.max(cx, W - cx), Math.max(cy, H - cy)) * 1.16;
        const nx = h("div", abs(0, 0, W, H, { overflow: "hidden" })), tk = takeEl(f.next || {}, k); if (!f.next) Object.assign(tk.style, { transform: "scale(1.16)", transformOrigin: `50% ${((cy / H) * 100).toFixed(0)}%` }); nx.append(tk); b.append(nx);
        const s = layer(W, H), plate = svg("path", { fill: "#0c0b0a", "fill-rule": "evenodd" }), seams = svg("path", { fill: "none", stroke: "rgba(255,255,255,.14)", "stroke-width": 2.5 }), edge = svg("path", { fill: "none", stroke: w.accent, "stroke-width": 4, "stroke-linejoin": "round" });
        s.append(plate, seams, edge); b.append(s);
        const tC = k.at + 0.2, cdur = 0.38, tO = tC + cdur + 0.1, odur = 0.5; k.d.win(nx, tC + cdur);
        along(k, (t) => { const pc = seg(t, tC, cdur, "power2.in"), po = seg(t, tO, odur, "power3.out"), r = t < tO ? Rm * (1 - pc) : Rm * po, th = (Math.PI / 3) * (pc + po);
          s.style.visibility = t >= tC && r < Rm * 0.999 ? "visible" : "hidden"; if (s.style.visibility === "hidden") return;
          const v = Array.from({ length: 6 }, (_, i) => { const a = th + (i * Math.PI) / 3 - Math.PI / 2; return [cx + r * Math.cos(a), cy + r * Math.sin(a)]; }), hx = "M" + v.map((p) => p[0].toFixed(1) + " " + p[1].toFixed(1)).join(" L") + " Z";
          plate.setAttribute("d", `M-10 -10 L${W + 10} -10 L${W + 10} ${H + 10} L-10 ${H + 10} Z ${hx}`); edge.setAttribute("d", r > 0.5 ? hx : "");
          seams.setAttribute("d", v.map((p, i) => { const q = v[(i + 5) % 6], dx = p[0] - q[0], dy = p[1] - q[1], L2 = Math.hypot(dx, dy) || 1; return `M${p[0].toFixed(1)} ${p[1].toFixed(1)} L${(p[0] + (dx / L2) * Rm * 2).toFixed(1)} ${(p[1] + (dy / L2) * Rm * 2).toFixed(1)}`; }).join(" ")); }); } },

    "end-loop": { name: "End card that loops", kind: "title", sfx: "none", accent: B2,
      when: "The last 2–3 s: four pieces build your mark, your name slides out from behind it, the follow line lands, then it all packs away so the last frame matches the first and the reel loops.",
      fill: { name: "YOUR BRAND", cta: "Follow for the 10-minute plan", handle: "@yourbrand.com" },
      fillMy: { name: "YOUR BRAND", cta: "၁၀ မိနစ် plan လိုချင်ရင် follow လုပ်ထားပါ", handle: "@yourbrand.com" },
      recipe: { pattern: "assemble → name from behind → loop back", from: "tdinh-me-815acb + ultimaxbt-2ddf1e + twoclipping-5cba86 (pieces build the logo, the name wipes out from behind it, the last frame matches the first)",
        timing: "four pieces fly in from the corners 0 s (0.5 s each, 0.06 s apart, power3.out) and lock into the mark · the mark slides left as the name comes out from behind it 0.75 s (0.55 s, power3.inOut) · the follow line writes on 1.4 s · the handle masks up 1.7 s · hold · 0.7 s before the end it all packs away (exits ease in, 0.3 s): back to an empty first frame, so the loop is seamless",
        layers: "mark (4 rounded squares, one in the accent) · name revealed by its own clip from the mark's edge (a mask, like write-on) · follow line · handle", type: "name display 800 caps ≈ 0.62 × the mark, follow line 44 px Geist 650, handle 30 px (Burmese ~2/3)",
        colour: "white pieces with one accent piece, white name, grey handle", variations: ["mark: 4 squares (default), 4 quarter circles, the creator's own logo parts", "CTA: follow, comment a keyword, book a call", "loop back (default) or hold to the end"] },
      build(b, f, k) { const w = k.w, W = k.W, H = k.H, D = Math.round(Math.min(W * 0.19, H * 0.2, 170)), gap = Math.round(D * 0.16), nf = Math.round(Math.min(D * 0.62, (W - D - gap - 40) / Math.max(4, String(f.name).length * 0.6))), ly = H * 0.4 - D / 2, tEx = k.to - 0.7;
        const mark = h("div", abs(0, ly, D, D)), cell = (D - D * 0.08) / 2, pcs = [[0, 0, -1, -1], [1, 0, 1, -1], [0, 1, -1, 1], [1, 1, 1, 1]].map(([i, j, sx, sy], n) => { const el = h("div", abs(i * (cell + D * 0.08), j * (cell + D * 0.08), cell, cell, { borderRadius: cell * 0.28 + "px", background: n === 1 ? w.accent : "#fff" })); mark.append(el); return { el, sx, sy, n }; });
        const nw = h("div", abs(0, ly, W, D, { display: "flex", alignItems: "center" })), nm = h("div", { fontFamily: w.display, fontWeight: 800, fontSize: tsz(f.name, nf) + "px", lineHeight: tlh(f.name, 1), letterSpacing: isMy(f.name) ? "0" : "-.02em", textTransform: "uppercase", color: "#fff", whiteSpace: "nowrap" }, f.name);
        nw.append(nm); b.append(nw, mark);
        const cta = h("div", abs(40, ly + D + 54, W - 80, null, { textAlign: "center", fontFamily: w.font, fontWeight: 650, fontSize: tsz(f.cta, 44) + "px", lineHeight: tlh(f.cta, 1.22), color: "#fff" }), f.cta), hd = h("div", abs(40, 0, W - 80, null, { textAlign: "center", fontFamily: w.font, fontWeight: 600, fontSize: tsz(f.handle, 30) + "px", lineHeight: tlh(f.handle, 1.2), color: "rgba(255,255,255,.6)" }), f.handle);
        const outro = h("div", abs(0, 0, W, H)); outro.append(cta, hd); b.append(outro);
        k.d.add(cta, "write-on", k.at + 1.4); k.d.win(cta, k.at + 1.4); k.d.add(cta, "tuck-out", tEx); k.d.add(hd, "mask-up", k.at + 1.7); k.d.win(hd, k.at + 1.7); k.d.add(hd, "tuck-out", tEx + 0.05);
        along(k, (t) => { const nwid = nm.offsetWidth || W * 0.5, tot = D + gap + nwid, x1 = (W - tot) / 2, x0 = (W - D) / 2, out = seg(t, tEx + 0.15, 0.3, "power2.in"), pn = seg(t, k.at + 0.75, 0.55, "power3.inOut") * (1 - seg(t, tEx, 0.3, "power2.in"));
          hd.style.top = ly + D + 54 + cta.offsetHeight + 16 + "px"; const oo = 1 - seg(t, tEx, 0.36, "power2.in"); outro.style.opacity = oo.toFixed(3); outro.style.visibility = oo > 0.002 ? "visible" : "hidden"; const mx = lerp(x0, x1, pn); mark.style.left = mx + "px";
          pcs.forEach((p) => { const a = seg(t, k.at + p.n * 0.06, 0.5, "power3.out"), e = 1 - a + out, off = D * 1.6 * e; p.el.style.transform = `translate(${(p.sx * off).toFixed(1)}px, ${(p.sy * off).toFixed(1)}px) rotate(${(90 * e * p.sx).toFixed(1)}deg)`; p.el.style.opacity = a <= 0 || out >= 1 ? "0" : "1"; });
          nw.style.left = mx + D + gap + "px"; nw.style.width = Math.max(0, nwid + 4) + "px"; const hid = (nwid + 4) * (1 - pn); nm.style.transform = `translateX(${(-hid).toFixed(1)}px)`; nm.style.clipPath = `inset(-20% -4px -20% ${hid.toFixed(1)}px)`; nw.style.visibility = pn > 0.02 ? "visible" : "hidden"; }); } },
  });

  // ---- PROMPT-MOTION PRODUCT UI (2026-11-07, prompt-motion.com/?tag=product-ui, 105 entries, research/prompt-motion-2026-11-06/entries.json;
  // the owner: "we can use these type of motion style to our edit as well, not just half motion with talking head … on our horizontal vid. and a mix"
  // + "edit not only talking head but also commercial or techy vibe edit"). FULL-FRAME product / app motion: each piece owns the whole frame
  // (pr-full 16:9, pr-full-v 9:16) or sits in a card next to the speaker (lf-card, safe-split) for a mix. Patterns learned, designs our own:
  // Your Brand red on black (or one paper page), the creator's own footage inside the UI, display words through capPx (≤ 110 px, Burmese ≤ 74).
  Object.assign(L, {
    "pr-full":   { name: "Full-frame motion (16:9)", aspect: "16:9", face: null, graphic: [0, 0, 1920, 1080], caption: null, layer: "stage",
      when: "A commercial / product beat that owns the whole screen: a launch number, a price, an app moment, a feature card.", why: "Product films cut between full-screen UI beats; the speaker (if any) comes back on the next line.", pieces: [] },
    "pr-full-v": { name: "Full-frame motion (9:16)", aspect: "9:16", face: null, graphic: [0, 0, 1080, 1920], caption: null, layer: "stage",
      when: "The same product beat on a vertical edit: the canvas fills the frame, the words stay inside the app's safe area.", why: "Full-bleed colour reads as a designed ad; the UI keeps clear of the app's tabs, buttons and caption bar.", pieces: [] },
  });
  const PR = { bg: "#0b0b0c", ui: "#161617", ui2: "#202022", line: "rgba(255,255,255,.09)", text: "#f5f5f4", mute: "rgba(245,245,244,.56)", paper: "#f3f1ec", ink: "#141414", inkMute: "rgba(20,20,20,.55)" };
  const prFull = (k) => (k.H > k.W && k.H >= 1700) || (k.W >= 1800 && k.H >= 1000);
  /** where words may sit: a full 9:16 frame keeps Mino's safe area (y 16–79 %, x 60–930: clear of the tabs, the caption bar and the
   *  right rail), a full 16:9 frame a 7 % / 9 % margin, a card zone a 6 % / 7 % margin */
  const prSafe = (k) => { const W = k.W, H = k.H; if (H > W && H >= 1700) return { x: 60, y: Math.round(H * 0.16), w: 870, h: Math.round(H * 0.63) };
    if (W >= 1800 && H >= 1000) return { x: Math.round(W * 0.07), y: Math.round(H * 0.09), w: Math.round(W * 0.86), h: Math.round(H * 0.82) };
    return { x: Math.round(W * 0.06), y: Math.round(H * 0.07), w: Math.round(W * 0.88), h: Math.round(H * 0.86) }; };
  /** the canvas: full bleed when the piece owns the frame, a rounded card when it sits next to the speaker */
  const prCanvas = (b, k, paper) => { const full = prFull(k), c = h("div", abs(0, 0, k.W, k.H, { background: paper ? PR.paper : PR.bg, borderRadius: full ? "0" : "36px", overflow: "hidden",
      backgroundImage: paper ? "none" : "radial-gradient(rgba(255,255,255,.075) 1.6px, transparent 1.8px)", backgroundSize: "34px 34px", border: full || paper ? "none" : "3px solid rgba(255,255,255,.08)" }));
    b.append(c); k.d.add(c, "cut", k.at); return c; };
  const prNum = (x, my) => { const s = Math.round(x).toLocaleString("en-US"); return my ? myDigits(s) : s; };
  const prClip = (i) => (root.AuraKit && root.AuraKit.clip ? root.AuraKit.clip("day", i % 16) : h("div", { position: "absolute", inset: "0", background: TONES[i % TONES.length] }));
  const prFill = (el) => { Object.assign(el.style, { position: "absolute", left: "0", top: "0", width: "100%", height: "100%", objectFit: "cover" }); return el; };

  Object.assign(P, {
    "launch-counter": { name: "Launch counter over a globe", kind: "number", sfx: "counter", accent: B2,
      when: "A big launch or reach number (views, sign-ups, players): it counts up over a slowly turning globe of dots while arcs draw between places.",
      fill: { n: 1284000, kicker: "Views this month", chip: "+212% vs last month" },
      fillMy: { n: 1284000, kicker: "ဒီလ views", chip: "ပြီးခဲ့တဲ့လထက် +၂၁၂%" },
      recipe: { pattern: "counter over a world", from: "prompt-motion product-ui: launch films where a count climbs over a dark dotted globe (reach as geography)",
        timing: "canvas cuts on 0 s · the globe (a horizon planet under the number) focuses in 0 s and turns slowly the whole window (0.18 rad/s, one writer) · kicker writes on 0.15 s · the number cuts on 0.6 s and counts 1.4 s (power3.out), tabular so it never jitters · three accent arcs fan out from one home point 0.75 / 1.1 / 1.45 s (0.5 s each), fading as they turn away · chip pops 2.2 s · hold",
        layers: "black canvas + dot grid · dot globe (front dots bright, back dots faint) · accent arcs + end dots · kicker · number · chip", type: "number display 800 capped 110 px (Burmese 74), kicker 34 px Geist 650 caps, chip 28 px",
        colour: "white dots and number, red arcs and chip; nothing else", variations: ["n: any count; the kicker names it", "no chip", "on a card next to the speaker (lf-card / safe-split)"] },
      build(b, f, k) { const w = k.w, c = prCanvas(b, k), s = prSafe(k), my = isMy(f.kicker) || isMy(f.chip), z = Math.min(s.w / 1000, s.h / 760), cx = s.x + s.w / 2, R = Math.min(s.w * (k.H > k.W ? 0.62 : 0.42), s.h * 0.78), gcy = s.y + s.h + R * 0.22, gtop = gcy - R, cy = s.y + (gtop - s.y) * 0.55;
        const G = layer(k.W, k.H); c.append(G); k.d.add(G, "focus-in", k.at);
        const N = 900, pts = []; for (let i = 0; i < N; i++) { const y = 1 - (2 * (i + 0.5)) / N, r = Math.sqrt(1 - y * y), th = i * 2.399963; pts.push([Math.cos(th) * r, y, Math.sin(th) * r]); }
        const dr = Math.max(2.4, 3.2 * z), dots = pts.map(() => { const d = svg("circle", { r: dr, fill: "#fff" }); G.append(d); return d; }), tilt = 0.38, ct = Math.cos(tilt), st = Math.sin(tilt);
        const proj = (p, a) => { const x = p[0] * Math.cos(a) + p[2] * Math.sin(a), zz0 = -p[0] * Math.sin(a) + p[2] * Math.cos(a), y = p[1] * ct - zz0 * st, zz = p[1] * st + zz0 * ct; return [cx + x * R, gcy - y * R, zz]; };
        const sph = (la, lo) => [Math.cos(la) * Math.sin(lo), Math.sin(la), Math.cos(la) * Math.cos(lo)];
        const hub = [0.82, -0.45], pairs = [[hub, [0.5, -1.15]], [hub, [1.18, 0.05]], [hub, [0.42, 0.2]]], aT = [0.75, 1.1, 1.45];
        const arcs = pairs.map(() => { const a = svg("path", { fill: "none", stroke: w.accent, "stroke-width": Math.max(3, 4 * z), "stroke-linecap": "round", pathLength: 1, "stroke-dasharray": 1, "stroke-dashoffset": 1 }), e = svg("circle", { r: Math.max(4, 6 * z), fill: w.accent, opacity: 0 }); G.append(a, e); return [a, e]; });
        along(k, (t) => { const a = (t - k.at) * 0.18;
          pts.forEach((p, i) => { const q = proj(p, a); dots[i].setAttribute("cx", q[0].toFixed(1)); dots[i].setAttribute("cy", q[1].toFixed(1)); dots[i].setAttribute("opacity", (q[2] > 0 ? 0.22 + 0.62 * q[2] : 0.04).toFixed(2)); });
          pairs.forEach(([p0, p1], i) => { const A = sph(...p0), B = sph(...p1), M0 = [(A[0] + B[0]) / 2, (A[1] + B[1]) / 2, (A[2] + B[2]) / 2], m = Math.hypot(...M0) || 1, Mq = M0.map((v) => (v / m) * 1.14);
            const qa = proj(A, a), qb = proj(B, a), qm = proj(Mq, a), [path, end] = arcs[i], p = seg(t, k.at + aT[i], 0.5, "power2.out");
            path.setAttribute("d", `M${qa[0].toFixed(1)} ${qa[1].toFixed(1)} Q${(2 * qm[0] - (qa[0] + qb[0]) / 2).toFixed(1)} ${(2 * qm[1] - (qa[1] + qb[1]) / 2).toFixed(1)} ${qb[0].toFixed(1)} ${qb[1].toFixed(1)}`);
            path.setAttribute("stroke-dashoffset", (1 - p).toFixed(3)); const vis = clamp01((qa[2] + qb[2]) * 2.5); path.setAttribute("opacity", vis.toFixed(2)); end.setAttribute("fill-opacity", vis.toFixed(2)); end.setAttribute("cx", qb[0].toFixed(1)); end.setAttribute("cy", qb[1].toFixed(1)); end.setAttribute("opacity", p >= 1 ? "1" : "0"); }); });
        const kf = Math.round(34 * z), nf = capPx(tsz(prNum(f.n, my), Math.round(150 * z)), prNum(f.n, my)), cf = Math.round(28 * z), kh = tsz(f.kicker, kf) * tlh(f.kicker, 1.2), ch = f.chip ? tsz(f.chip, cf) * tlh(f.chip, 1.2) + 28 * z : 0;
        const tot = kh + 16 * z + nf * 1.05 + (ch ? 28 * z + ch : 0), y0 = cy - tot / 2, sh = "0 4px 24px rgba(0,0,0,.85)";
        const kk = h("div", abs(s.x, y0, s.w, null, { textAlign: "center", fontFamily: w.font, fontWeight: 650, fontSize: tsz(f.kicker, kf) + "px", lineHeight: tlh(f.kicker, 1.2), letterSpacing: isMy(f.kicker) ? "0" : ".14em", textTransform: "uppercase", color: PR.text, textShadow: sh, whiteSpace: "nowrap" }), f.kicker || "");
        const num = h("div", abs(s.x, y0 + kh + 16 * z, s.w, null, { textAlign: "center", fontFamily: w.display, fontWeight: 800, fontSize: nf + "px", lineHeight: 1.05, letterSpacing: my ? "0" : "-.04em", fontVariantNumeric: "tabular-nums", color: "#fff", textShadow: sh, whiteSpace: "nowrap" }), prNum(0, my));
        c.append(kk, num); k.d.add(kk, "write-on", k.at + 0.15); k.d.add(num, "cut", k.at + 0.6); k.d.win(num, k.at + 0.6);
        k.d.fn(k.at + 0.6, 1.4, "power3.out", (p) => { num.textContent = prNum((Number(f.n) || 0) * p, my); });
        if (f.chip) { const cp = h("div", abs(s.x, y0 + kh + 16 * z + nf * 1.05 + 28 * z, s.w, null, { display: "flex", justifyContent: "center" })), cc = h("div", { background: w.accent, color: "#fff", fontFamily: w.font, fontWeight: 750, fontSize: tsz(f.chip, cf) + "px", lineHeight: tlh(f.chip, 1.2), padding: `${Math.round(14 * z)}px ${Math.round(26 * z)}px`, borderRadius: "999px", whiteSpace: "nowrap" }, f.chip);
          cp.append(cc); c.append(cp); k.d.add(cc, "chip-pop", k.at + 2.2); k.d.win(cp, k.at + 2.2); } } },

    "price-swap": { name: "Price card swap", kind: "number", sfx: "counter", accent: B2,
      when: "An offer or a discount: the price on a plan card rolls digit by digit to the new price, the old one lands struck through, the saving pops and the button fills.",
      fill: { plan: "Coaching plan", cur: "$", old: "149", new: "99", per: "/month", rows: ["Weekly video review", "Drills made for you", "Chat with your coach"], chip: "Save 33%", cta: "Start today" },
      fillMy: { plan: "Coaching plan", cur: "ကျပ်", after: true, old: "149,000", new: "99,000", per: "/ တစ်လ", rows: ["အပတ်တိုင်း video review", "သင့်အတွက် drill တွေ", "Coach နဲ့ တိုက်ရိုက် chat"], chip: "၃၃% သက်သာ", cta: "ဒီနေ့ စလိုက်ပါ" },
      recipe: { pattern: "odometer price swap", from: "prompt-motion product-ui: pricing promos where the old price rolls to the new one digit by digit (the 15,60 → 13,17 card)",
        timing: "canvas cuts on 0 s · card settles in 0 s · plan label writes on 0.3 s · the three rows row in 0.5 s, 0.1 s apart · 1.0 s: each digit column rolls to the new price (0.7 s, power3.inOut, 0.05 s apart right to left), a digit the new price drops slides out · the old price writes on struck through 1.75 s · chip pops 2.05 s · button fills 2.3 s · hold",
        layers: "black canvas · plan card · plan label + chip · price (currency + odometer columns + per) · old price + strike · rows with ticks · button", type: "price display 800 capped 110 px (Burmese 74), plan 30 px, rows 32 px Geist 600, button 32 px 750 (Burmese ~2/3)",
        colour: "white type on the house dark card, red ticks, chip and filled button; the old price grey", variations: ["any currency before or after (after: true)", "2–4 rows", "on a card next to the speaker"] },
      build(b, f, k) { const w = k.w, c = prCanvas(b, k), s = prSafe(k), my = isMy(f.plan) || isMy(f.cta) || isMy(f.cur), z = Math.min(s.w / 700, s.h / 820), cw = Math.min(s.w, 720 * z), pad = Math.round(48 * z);
        const D = (x) => (my ? myDigits(x) : String(x)), oS = D(f.old), nS = D(f.new), pf = capPx(tsz(nS, Math.round(124 * z)), nS + (my ? "က" : "")), lf = Math.round(30 * z), rf = Math.round(32 * z), rows = f.rows || [];
        const rowH = tsz(rows[0] || "", rf) * tlh(rows[0] || "", 1.3) + 22 * z, chH = cw * 0.0 + (tsz(f.plan, lf) * tlh(f.plan, 1.2)), btnH = Math.round(96 * z);
        const chh = pad + chH + 26 * z + pf * 1.1 + 12 * z + tsz(oS, Math.round(30 * z)) * 1.3 + 30 * z + rows.length * rowH + 30 * z + btnH + pad, cx = s.x + (s.w - cw) / 2, cy = s.y + (s.h - chh) / 2;
        const crd = h("div", abs(cx, cy, cw, chh, { background: PR.ui, border: `2px solid ${PR.line}`, borderRadius: Math.round(40 * z) + "px", boxShadow: "0 30px 80px rgba(0,0,0,.6)" })); c.append(crd); k.d.add(crd, "settle-in", k.at);
        const pl = h("div", abs(pad, pad, cw - pad * 2, null, { fontFamily: w.font, fontWeight: 650, fontSize: tsz(f.plan, lf) + "px", lineHeight: tlh(f.plan, 1.2), color: PR.mute, whiteSpace: "nowrap" }), f.plan); crd.append(pl); k.d.add(pl, "write-on", k.at + 0.3);
        if (f.chip) { const cp = h("div", abs(pad, pad - 6 * z, cw - pad * 2, null, { display: "flex", justifyContent: "flex-end" })), cc = h("div", { background: w.accent, color: "#fff", fontFamily: w.font, fontWeight: 750, fontSize: tsz(f.chip, Math.round(26 * z)) + "px", lineHeight: tlh(f.chip, 1.2), padding: `${Math.round(8 * z)}px ${Math.round(18 * z)}px`, borderRadius: "999px", whiteSpace: "nowrap" }, f.chip);
          cp.append(cc); crd.append(cp); k.d.add(cc, "chip-pop", k.at + 2.05); k.d.win(cp, k.at + 2.05); }
        // the price: currency, one column per character (right-aligned, so 149 → 99 drops its first column), per
        const py = pad + chH + 26 * z, pr = h("div", abs(pad, py, cw - pad * 2, pf * 1.1, { display: "flex", alignItems: "flex-end", gap: Math.round(10 * z) + "px", whiteSpace: "nowrap" }));
        const big = { fontFamily: w.display, fontWeight: 800, fontSize: pf + "px", lineHeight: 1, letterSpacing: "0", color: "#fff" }, curEl = h("div", { ...big, fontSize: Math.round(pf * (my ? 0.42 : 0.6)) + "px", paddingBottom: Math.round(pf * 0.08) + "px", color: PR.text }, f.cur || "");
        const odo = h("div", { display: "flex", height: pf * 1.02 + "px" }), L0 = Math.max(oS.length, nS.length), oP = oS.padStart(L0, " "), nP = nS.padStart(L0, " "), DIG = my ? "၀၁၂၃၄၅၆၇၈၉" : "0123456789";
        // slot widths from the rendered glyphs (in em of the price size): Burmese digits fall back to a wider Myanmar face, so
        // fixed English-digit slots drew ၉ over the comma; the widest digit sets every digit slot so the columns stay even
        const isD = (ch) => DIG.includes(ch), cols = [], em = (ch) => b3Wid(ch, pf, w.display, 800) / pf, dW = Math.max(0.62, ...[...DIG].map(em)) + 0.03, oW = {};
        for (let i = 0; i < L0; i++) { const a = oP[i], bb = nP[i], wd = (ch) => (ch === " " ? 0 : isD(ch) ? dW : (oW[ch] ??= Math.max(0.3, em(ch) + 0.04))), slot = h("div", { position: "relative", width: wd(a) + "em", height: "1.02em", clipPath: "inset(0)", ...big });
          if (isD(a) && isD(bb)) { const gs = { position: "absolute", left: "0", top: "0", width: "100%", textAlign: "center", lineHeight: "1.02em" }, g1 = h("div", gs, a), g2 = h("div", { ...gs, visibility: "hidden" }, a); slot.append(g1, g2); cols.push({ i, slot, g1, g2, a: DIG.indexOf(a), b: DIG.indexOf(bb), wa: wd(a), wb: wd(bb) }); }
          else { const g = h("div", { position: "absolute", left: "0", top: "0", width: "100%", textAlign: "center", lineHeight: "1.02em" }, a === " " ? bb : a); slot.append(g); cols.push({ i, slot, g, a, b: bb, wa: wd(a), wb: wd(bb) }); }
          odo.append(slot); }
        const perEl = h("div", { fontFamily: w.font, fontWeight: 600, fontSize: tsz(f.per, Math.round(30 * z)) + "px", lineHeight: tlh(f.per, 1.2), color: PR.mute, paddingBottom: Math.round(pf * 0.1) + "px" }, f.per || "");
        // one DOM order in both languages (the gates pair the twins by position); a currency written after the number moves by CSS order
        // the price row goes last in the card and its digit columns last in the row: the Burmese price has more columns than the English one,
        // and the twin gates pair the two languages by text order. CSS order keeps the look (a currency written after the number moves by order too)
        pr.append(curEl, perEl, odo); odo.style.order = "1"; curEl.style.order = f.after ? "2" : "0"; perEl.style.order = "3";
        const tR = k.at + 1.0;
        along(k, (t) => { cols.forEach((q) => { const p = seg(t, tR + (L0 - 1 - q.i) * 0.05, 0.7, "power3.inOut");
          if (q.g1) { const v = lerp(q.a, q.b, p), lo = Math.min(9, Math.floor(v + 1e-6)), fr = v - lo; q.g1.textContent = DIG[lo]; q.g1.style.transform = `translateY(${(-fr * 1.02).toFixed(3)}em)`;
            q.g2.textContent = DIG[(lo + 1) % 10]; q.g2.style.transform = `translateY(${((1 - fr) * 1.02).toFixed(3)}em)`; q.g2.style.visibility = fr > 0.002 ? "visible" : "hidden"; }
          else { q.g.textContent = p < 0.5 ? (q.a === " " ? q.b : q.a) : q.b === " " ? q.a : q.b; q.g.style.opacity = q.a === " " ? String(p) : q.b === " " ? String(1 - p) : "1"; }
          q.slot.style.width = lerp(q.wa, q.wb, p).toFixed(3) + "em"; }); });
        const of = Math.round(30 * z), oy = py + pf * 1.1 + 12 * z, ol = h("div", abs(pad, oy, cw - pad * 2, null, { whiteSpace: "nowrap" })), ot = h("span", { position: "relative", display: "inline-block", fontFamily: w.display, fontWeight: 700, fontSize: tsz(oS, of) + "px", lineHeight: 1.3, color: PR.mute }, (f.after ? oS + " " + (f.cur || "") : (f.cur || "") + oS));
        const strike = h("div", { position: "absolute", left: "-4%", top: "52%", height: Math.max(3, 3 * z) + "px", width: "0", background: w.accent }); ot.append(strike); ol.append(ot); crd.append(ol);
        k.d.add(ol, "write-on", k.at + 1.75); k.d.win(ol, k.at + 1.75); k.d.fn(k.at + 1.95, 0.3, "power2.out", (p) => { strike.style.width = (108 * p).toFixed(1) + "%"; });
        const ry = oy + tsz(oS, of) * 1.3 + 30 * z, tk = Math.round(30 * z);
        rows.forEach((r, i) => { const row = h("div", abs(pad, ry + i * rowH, cw - pad * 2, rowH, { display: "flex", alignItems: "center", gap: Math.round(16 * z) + "px", borderTop: i ? `1px solid ${PR.line}` : "none" }));
          row.append(h("div", { width: tk + "px", height: tk + "px", flex: "none", borderRadius: "50%", background: rgba(w.accent, 0.16), color: w.accent, display: "grid", placeItems: "center", fontSize: Math.round(tk * 0.62) + "px", fontWeight: 800, fontFamily: w.font }, "✓"),
            h("div", { fontFamily: w.font, fontWeight: 600, fontSize: tsz(r, rf) + "px", lineHeight: tlh(r, 1.3), color: PR.text, whiteSpace: "nowrap" }, r));
          crd.append(row); k.d.add(row, "row-in", k.at + 0.5 + i * 0.1); });
        const btn = h("div", abs(pad, chh - pad - btnH, cw - pad * 2, btnH, { display: "grid", placeItems: "center", borderRadius: "999px", border: `3px solid ${w.accent}`, color: "#fff", fontFamily: w.font, fontWeight: 750, fontSize: tsz(f.cta, rf) + "px", lineHeight: tlh(f.cta, 1.2), whiteSpace: "nowrap" }), f.cta || "");
        crd.append(btn); k.d.add(btn, "fade", k.at + 0.85); k.d.set(btn, { background: w.accent }, k.at + 2.3); crd.append(pr); } },

    "command-palette": { name: "Command palette → result", kind: "ui", sfx: "type", accent: B2,
      when: "Showing what the product does in one move: a command bar opens, the request types, the list narrows to one row, enter, and that row opens into the result (the creator's own clip).",
      fill: { hint: "What do you want to do?", rows: ["Open last edit", "Find my best clip", "Add captions", "Export as 9:16", "Share to Instagram"], pick: 1, result: "Best clip · 0:42" },
      fillMy: { hint: "ဘာလုပ်ချင်လဲ", rows: ["နောက်ဆုံး edit ကို ဖွင့်မယ်", "အကောင်းဆုံး clip ကို ရှာမယ်", "Caption ထည့်မယ်", "9:16 နဲ့ export လုပ်မယ်", "Instagram မှာ share မယ်"], pick: 1, result: "အကောင်းဆုံး clip · 0:42" },
      recipe: { pattern: "type → narrow → open", from: "prompt-motion product-ui: launch films where a prompt / command box types and its answer page opens out of it (button → page, one continuous take)",
        timing: "canvas cuts on 0 s · the palette scales in 0 s · its rows row in 0.25 s, 0.07 s apart · the request types 0.75–1.6 s (Burmese a syllable at a time) · 1.7 s the other rows fold away (0.4 s) and the highlight rides to the match · enter 2.25 s: the row fills red · 2.45 s the row grows into a window with the clip (0.6 s, power3.inOut) while the palette fades · the window title writes on 3.1 s · hold",
        layers: "black canvas · palette (search row + ⌘K chip, rows with icon squares) · highlight · the result window (title bar + the creator's clip)", type: "query 36 px Geist 600, rows 32 px, chip 24 px, window title 28 px (Burmese ~2/3)",
        colour: "house dark UI, white type, one red: the caret, the enter flash and the window's dot", variations: ["any 3–6 commands; pick = the one typed", "the result: the creator's clip, a screen recording or a picture", "on a card next to the speaker"] },
      build(b, f, k) { const w = k.w, c = prCanvas(b, k), s = prSafe(k), z = Math.min(s.w / 880, s.h / 700), rows = f.rows || [], pick = Math.min(rows.length - 1, f.pick ?? 1), q = rows[pick] || "";
        const pw = Math.min(s.w, 900 * z), sh = Math.round(100 * z), rh = Math.round(80 * z), ph = sh + rows.length * rh + 22 * z, px = s.x + (s.w - pw) / 2, py = s.y + (s.h - ph) / 2, qf = Math.round(36 * z), rf = Math.round(32 * z);
        const pal = h("div", abs(px, py, pw, ph, { background: PR.ui, border: `2px solid ${PR.line}`, borderRadius: Math.round(30 * z) + "px", boxShadow: "0 30px 90px rgba(0,0,0,.65)", overflow: "hidden" })); c.append(pal); k.d.add(pal, "scale-in", k.at);
        const sr = h("div", abs(0, 0, pw, sh, { display: "flex", alignItems: "center", gap: Math.round(18 * z) + "px", padding: `0 ${Math.round(30 * z)}px`, boxSizing: "border-box", borderBottom: `2px solid ${PR.line}` }));
        const lens = h("div", { width: Math.round(30 * z) + "px", height: Math.round(30 * z) + "px", flex: "none", borderRadius: "50%", border: `${Math.max(3, 4 * z)}px solid ${PR.mute}`, boxSizing: "border-box" });
        const inp = h("div", { position: "relative", flex: "1", minWidth: "0", fontFamily: w.font, fontWeight: 600, fontSize: tsz(q, qf) + "px", lineHeight: tlh(q, 1.25), color: PR.text, whiteSpace: "nowrap", overflow: "hidden" }), typed = h("span", {}, ""), caret = h("span", { display: "inline-block", width: Math.max(3, 3 * z) + "px", height: "1em", marginLeft: "2px", verticalAlign: "-0.12em", background: w.accent }), hint = h("span", { position: "absolute", left: "0", top: "0", color: PR.mute }, f.hint || "");
        inp.append(hint, typed, caret); const kbd = h("div", { flex: "none", fontFamily: w.font, fontWeight: 700, fontSize: Math.round(24 * z) + "px", color: PR.mute, border: `2px solid ${PR.line}`, borderRadius: Math.round(10 * z) + "px", padding: `${Math.round(4 * z)}px ${Math.round(12 * z)}px` }, "⌘K");
        sr.append(lens, inp, kbd); pal.append(sr);
        const tT = k.at + 0.75, tTe = typeIn(k, typed, q, tT, 0.85, caret); along(k, (t) => { hint.style.opacity = t < tT ? "1" : "0"; });
        const hl = h("div", abs(Math.round(10 * z), sh + 11 * z, pw - 20 * z, rh, { borderRadius: Math.round(18 * z) + "px", background: PR.ui2 })); pal.append(hl);
        const els = rows.map((r, i) => { const row = h("div", abs(0, sh + 11 * z + i * rh, pw, rh, { display: "flex", alignItems: "center", gap: Math.round(20 * z) + "px", padding: `0 ${Math.round(32 * z)}px`, boxSizing: "border-box", overflow: "hidden" }));
          row.append(h("div", { width: Math.round(40 * z) + "px", height: Math.round(40 * z) + "px", flex: "none", borderRadius: Math.round(11 * z) + "px", background: i === pick ? w.accent : "#2c2c2f" }),
            h("div", { flex: "1", minWidth: "0", fontFamily: w.font, fontWeight: 600, fontSize: tsz(r, rf) + "px", lineHeight: tlh(r, 1.25), color: PR.text, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }, r));
          pal.append(row); k.d.add(row, "row-in", k.at + 0.25 + i * 0.07); return row; });
        const tF = tTe + 0.1, tE = k.at + 2.25, tM = k.at + 2.45, md = 0.6;
        along(k, (t) => { const p = seg(t, tF, 0.4, "power3.inOut"); let y = sh + 11 * z;
          els.forEach((row, i) => { const keep = i === pick, hh = keep ? rh : rh * (1 - p); row.style.top = y + "px"; row.style.height = hh + "px"; row.style.opacity = keep ? "1" : String(1 - p); if (keep) { hl.style.top = lerp(sh + 11 * z, y, p) + "px"; } y += hh; });
          hl.style.background = t >= tE ? w.accent : PR.ui2; pal.style.height = lerp(ph, sh + rh + 22 * z, p) + "px"; pal.style.opacity = String(1 - seg(t, tM, 0.22, "power2.out")); });
        // the row opens into the result window (shared element: the row's rect → the whole box)
        const pR = { x: px + 10 * z, y: py + sh + 11 * z, w: pw - 20 * z, h: rh }, wb = h("div", abs(pR.x, pR.y, pR.w, pR.h, { background: PR.ui, borderRadius: Math.round(18 * z) + "px", overflow: "hidden", border: `2px solid ${PR.line}`, boxShadow: "0 30px 90px rgba(0,0,0,.65)" }));
        const tb = Math.round(64 * z), bar = h("div", abs(0, 0, null, tb, { left: "0", right: "0", width: "auto", display: "flex", alignItems: "center", gap: Math.round(12 * z) + "px", padding: `0 ${Math.round(26 * z)}px`, boxSizing: "border-box", background: PR.ui }));
        [w.accent, "#3a3a3d", "#3a3a3d"].forEach((col) => bar.append(h("div", { width: Math.round(16 * z) + "px", height: Math.round(16 * z) + "px", borderRadius: "50%", background: col, flex: "none" })));
        const ttl = h("div", { marginLeft: Math.round(14 * z) + "px", fontFamily: w.font, fontWeight: 650, fontSize: tsz(f.result, Math.round(28 * z)) + "px", lineHeight: tlh(f.result, 1.2), color: PR.text, whiteSpace: "nowrap" }, f.result || ""); bar.append(ttl);
        const vid = h("div", { position: "absolute", left: "0", right: "0", top: tb + "px", bottom: "0", overflow: "hidden", background: "#000" }); vid.append(takeEl(f.take || {}, k)); wb.append(vid, bar); c.append(wb); k.d.win(wb, tM);
        const tgt = { x: s.x, y: s.y, w: s.w, h: s.h };
        along(k, (t) => { const p = seg(t, tM, md, "power3.inOut"); Object.assign(wb.style, { left: lerp(pR.x, tgt.x, p) + "px", top: lerp(pR.y, tgt.y, p) + "px", width: lerp(pR.w, tgt.w, p) + "px", height: lerp(pR.h, tgt.h, p) + "px", borderRadius: lerp(18 * z, 30 * z, p) + "px", background: p < 0.35 ? w.accent : PR.ui }); vid.style.opacity = String(seg(t, tM + 0.15, 0.3, "power2.out")); });
        k.d.add(ttl, "write-on", tM + md + 0.05); } },

    "notif-stack": { name: "Notification stack", kind: "ui", sfx: "pop", accent: B2,
      when: "Proof arriving: three notifications (a follower, a payment, a booking) drop onto a lock screen one per beat, the older ones step down, then the stack settles into a pile.",
      fill: { time: "9:41", date: "Saturday, November 7", items: [{ app: "Followers", title: "New follower", body: "Coach Min followed you" }, { app: "Payments", title: "Payment received", body: "$99 · Coaching plan" }, { app: "Bookings", title: "Call booked", body: "Thu 10:00 · Free call" }] },
      fillMy: { time: "9:41", date: "စနေနေ့၊ နိုဝင်ဘာ ၇", items: [{ app: "Followers", title: "Follower အသစ်", body: "Coach Min က သင့်ကို follow လုပ်လိုက်ပါတယ်" }, { app: "Payments", title: "ငွေ ရောက်ပါပြီ", body: "$99 · Coaching plan" }, { app: "Bookings", title: "Call တစ်ခု book ထားပါတယ်", body: "ကြာသပတေး ၁၀:၀၀ · Free call" }] },
      recipe: { pattern: "stack on the beat, then gravity", from: "prompt-motion product-ui: UI loops where dark notification cards arrive one per beat and fall into a stack (the Slider / Gravity / Messages cards)",
        timing: "canvas cuts on 0 s · the clock focuses in 0 s, the date writes on 0.2 s · a card arrives on each beat 0.55 / 1.1 / 1.65 s: the cards below step down first (0.45 s, power3.out), the new one drops 24 px into the top slot 0.12 s later · 2.6 s gravity: the older cards slide under the newest and shrink to its edges (0.5 s), their words fade · hold",
        layers: "black canvas · clock + date · cards (app icon, app name + now, title, body, a thumbnail from the creator's clips)", type: "clock display 800 capped 110 px, date 30 px, app 22 px caps, title 32 px 700, body 28 px (Burmese ~2/3)",
        colour: "house dark cards, white type, red app squares; the thumbnails are the creator's own clips, never regraded", variations: ["2–4 cards; each one its own beat (≥ 0.35 s apart)", "no pile: the list stays open", "on a card next to the speaker"] },
      build(b, f, k) { const w = k.w, c = prCanvas(b, k), s = prSafe(k), z = Math.min(s.w / 820, s.h / 900), it = (f.items || []).slice(0, 4), cw = Math.min(s.w, 820 * z), ch = Math.round(158 * z), gap = Math.round(18 * z);
        const tf = capPx(Math.round(120 * z), f.time), df = Math.round(30 * z), dh = tsz(f.date, df) * tlh(f.date, 1.2), stackH = it.length * ch + (it.length - 1) * gap, tot = tf * 1.05 + 8 * z + dh + 44 * z + stackH, y0 = s.y + Math.max(0, (s.h - tot) / 2), cx = s.x + (s.w - cw) / 2;
        const clk = h("div", abs(s.x, y0, s.w, null, { textAlign: "center", fontFamily: w.display, fontWeight: 800, fontSize: tf + "px", lineHeight: 1.05, letterSpacing: "-.03em", color: PR.text }), f.time || ""), dt = h("div", abs(s.x, y0 + tf * 1.05 + 8 * z, s.w, null, { textAlign: "center", fontFamily: w.font, fontWeight: 600, fontSize: tsz(f.date, df) + "px", lineHeight: tlh(f.date, 1.2), color: PR.mute, whiteSpace: "nowrap" }), f.date || "");
        c.append(clk, dt); k.d.add(clk, "focus-in", k.at); k.d.add(dt, "write-on", k.at + 0.2);
        const top = y0 + tf * 1.05 + 8 * z + dh + 44 * z, tA = it.map((_, i) => k.at + 0.55 + i * 0.55), tG = k.at + 2.6, n = it.length;
        const cards = it.map((x, i) => { const cd = h("div", abs(cx, top, cw, ch, { background: "#1c1c1e", border: `2px solid ${PR.line}`, borderRadius: Math.round(34 * z) + "px", boxShadow: "0 18px 50px rgba(0,0,0,.55)", transformOrigin: "50% 0%" })), inner = h("div", abs(0, 0, cw, ch, { display: "flex", alignItems: "center", gap: Math.round(22 * z) + "px", padding: `0 ${Math.round(26 * z)}px`, boxSizing: "border-box" }));
          const ic = h("div", { width: Math.round(68 * z) + "px", height: Math.round(68 * z) + "px", flex: "none", borderRadius: Math.round(17 * z) + "px", background: w.accent, color: "#fff", display: "grid", placeItems: "center", fontFamily: w.display, fontWeight: 800, fontSize: Math.round(32 * z) + "px" }, String(x.app || "?")[0]);
          const tx = h("div", { flex: "1", minWidth: "0", display: "flex", flexDirection: "column", gap: Math.round(2 * z) + "px" }), hd = h("div", { display: "flex", justifyContent: "space-between", fontFamily: w.font, fontWeight: 650, fontSize: Math.round(22 * z) + "px", letterSpacing: ".08em", textTransform: "uppercase", color: PR.mute }, [h("span", {}, x.app || ""), h("span", { letterSpacing: "0", textTransform: "none" }, "now")]);
          tx.append(hd, h("div", { fontFamily: w.font, fontWeight: 700, fontSize: tsz(x.title, Math.round(32 * z)) + "px", lineHeight: tlh(x.title, 1.2), color: PR.text, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }, x.title || ""),
            h("div", { fontFamily: w.font, fontWeight: 500, fontSize: tsz(x.body, Math.round(28 * z)) + "px", lineHeight: tlh(x.body, 1.25), color: PR.mute, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }, x.body || ""));
          const th = h("div", { width: Math.round(92 * z) + "px", height: Math.round(92 * z) + "px", flex: "none", position: "relative", borderRadius: Math.round(16 * z) + "px", overflow: "hidden" }); th.append(prFill(prClip(i + 2)));
          inner.append(ic, tx, th); cd.append(inner); c.append(cd); k.d.win(cd, tA[i]); return { cd, inner }; });
        // one writer for the whole stack: slot j = how many cards arrived after card i; gravity tucks the older ones under the newest
        along(k, (t) => { const g = seg(t, tG, 0.5, "power3.inOut");
          cards.forEach(({ cd, inner }, i) => { let slot = 0; for (let j = i + 1; j < n; j++) slot += seg(t, tA[j], 0.45, "power3.out");
            const enter = clamp01((t - tA[i] - 0.12) / 0.3), drop = (1 - M.ease("power3.out")(clamp01((t - tA[i] - 0.12) / 0.45))) * -24 * z;
            const openY = top + slot * (ch + gap) + drop, pileY = top + Math.min(slot, 2) * 30 * z, sc = 1 - Math.min(slot, 2) * 0.06 * g;
            cd.style.top = lerp(openY, pileY, g) + "px"; cd.style.transform = `scale(${sc.toFixed(4)})`; cd.style.opacity = String(enter * (1 - Math.min(slot, 2) * 0.25 * g)); cd.style.zIndex = String(10 + i);
            inner.style.opacity = slot > 0.5 ? String(1 - g) : "1"; }); }); } },

    "editorial-page": { name: "Editorial page + highlights", kind: "text", sfx: "none", accent: B2,
      when: "A calm, premium explainer beat: a serif page (title, one line from you, three sentences) sets in line by line, and the phrase that matters in each sentence gets a red highlight.",
      fill: { kicker: "Chapter 2", title: "The first touch", lede: "The first thing I tell every player.", lines: [{ t: "Most players watch only the ball and ", hl: "forget the space", e: "." }, { t: "So before it arrives, ", hl: "check over your shoulder", e: " once." }, { t: "Then your first touch ", hl: "goes where you already looked", e: "." }] },
      fillMy: { kicker: "Chapter 2", title: "ပထမဆုံး touch", lede: "ကျွန်တော် ကစားသမားတိုင်းကို အရင်ဆုံး ပြောပြတဲ့ အချက်ပါ။", lines: [{ t: "ကစားသမား အများစုက ဘောလုံးကိုပဲ ကြည့်နေပြီး ", hl: "နေရာလွတ်ကို မေ့သွားကြပါတယ်", e: "။" }, { t: "ဒါကြောင့် ဘောလုံး မရောက်ခင် ", hl: "ပခုံးပေါ်ကနေ တစ်ချက် လှည့်ကြည့်ပါနော်", e: "။" }, { t: "ဒါဆိုရင်တော့ သင့်ရဲ့ ပထမ touch က ", hl: "ကြည့်ထားပြီးသား နေရာကို ရောက်သွားပါလိမ့်မယ်", e: "။" }] },
      recipe: { pattern: "editorial page, highlight on the word", from: "prompt-motion product-ui / kinetic-type: serif editorial pages where key words get marked as they are read (the Water Cycle page)",
        timing: "paper cuts on 0 s · kicker writes on 0.1 s · title masks up 0.3 s · the lede writes on 0.7 s · each sentence rows in on its own beat 1.1 / 1.55 / 2.0 s and its phrase is highlighted 0.35 s later (0.45 s sweep) · the page drifts up 2 % the whole window · hold",
        layers: "paper · kicker · serif title · lede · three sentences with a red highlight under the phrase", type: "title Instrument Serif capped 110 px (Burmese 74), body serif 46 px, kicker 26 px Geist caps (Burmese body ~2/3)",
        colour: "ink on paper, red kicker and a 28 % red highlight; no other colour", variations: ["2–4 sentences, each its own spoken beat", "no lede", "on a card next to the speaker"] },
      build(b, f, k) { const w = k.w, c = prCanvas(b, k, true), s = prSafe(k), z = Math.min(s.w / 1000, s.h / 760), cwid = Math.min(s.w, 1180 * z), serif = SERIF(w), lines = f.lines || [];
        const col = h("div", abs(s.x + (s.w - cwid) / 2, s.y, cwid, s.h, { display: "flex", flexDirection: "column", justifyContent: "center", gap: Math.round(20 * z) + "px", color: PR.ink })); c.append(col);
        const kk = h("div", { fontFamily: w.font, fontWeight: 700, fontSize: tsz(f.kicker, Math.round(26 * z)) + "px", lineHeight: tlh(f.kicker, 1.2), letterSpacing: isMy(f.kicker) ? "0" : ".16em", textTransform: "uppercase", color: w.accent }, f.kicker || "");
        const tt = h("div", { fontFamily: serif, fontWeight: 400, fontSize: capPx(tsz(f.title, Math.round(104 * z)), f.title) + "px", lineHeight: tlh(f.title, 1.05), letterSpacing: isMy(f.title) ? "0" : "-.02em" }, f.title || "");
        col.append(kk, tt); k.d.add(kk, "write-on", k.at + 0.1); k.d.add(tt, "mask-up", k.at + 0.3);
        const bf = Math.round(50 * z);
        if (f.lede) { const ld = h("div", { fontFamily: serif, fontStyle: "italic", fontSize: tsz(f.lede, bf) + "px", lineHeight: tlh(f.lede, 1.35), color: PR.inkMute, marginBottom: Math.round(10 * z) + "px" }, f.lede); col.append(ld); k.d.add(ld, "write-on", k.at + 0.7); k.d.set(ld, { visibility: "hidden" }, k.at); k.d.set(ld, { visibility: "visible" }, k.at + 0.7); }
        lines.forEach((ln, i) => { const p = h("div", { fontFamily: serif, fontSize: tsz(ln.t + ln.hl, bf) + "px", lineHeight: tlh(ln.t + ln.hl, 1.4) }), mk = h("span", { backgroundImage: `linear-gradient(${rgba(w.accent, 0.28)}, ${rgba(w.accent, 0.28)})`, backgroundRepeat: "no-repeat", backgroundSize: "0% 100%", boxDecorationBreak: "clone", WebkitBoxDecorationBreak: "clone", padding: "0 .08em" }, ln.hl || "");
          p.append(doc().createTextNode(ln.t || ""), mk, doc().createTextNode(ln.e || "")); col.append(p); const tI = k.at + 1.1 + i * 0.45; k.d.add(p, "row-in", tI); k.d.set(p, { visibility: "hidden" }, k.at); k.d.set(p, { visibility: "visible" }, tI);
          k.d.fn(tI + 0.35, 0.45, "power2.inOut", (q) => { mk.style.backgroundSize = (q * 100).toFixed(1) + "% 100%"; }); });
        along(k, (t) => { col.style.transform = `translateY(${(-0.02 * s.h * clamp01((t - k.at) / Math.max(1, k.to - k.at))).toFixed(1)}px)`; }); } },

    "editor-word": { name: "Editor: type, select, style", kind: "text", sfx: "type", accent: B2,
      when: "One word the whole video hangs on, shown like it is being written: it types in a serif on a paper page, gets selected, a small toolbar pops up and a click turns it red italic.",
      fill: { word: "Show up", note: "Day 1 of 90" },
      fillMy: { word: "ဆက်လုပ်", note: "ရက် ၉၀ ထဲက ပထမနေ့" },
      recipe: { pattern: "type → select → style", from: "prompt-motion product-ui / kinetic-type: one big serif word on cream, set like a text editor (caret, selection, toolbar)",
        timing: "paper cuts on 0 s · the caret blinks, the word types 0.2–0.9 s (Burmese a syllable at a time) · the note writes on 1.0 s · the selection sweeps across the word 1.25 s (0.3 s) · the toolbar pops 1.5 s · the cursor glides to I 1.65–2.1 s (power3.inOut) and clicks 2.15 s · 2.2 s the word turns red italic · selection and toolbar fade 2.5 s · hold",
        layers: "paper · word + caret · selection · toolbar (B I U Aa) · cursor · note", type: "word Instrument Serif capped 110 px (Burmese 74), note 30 px Geist 600, toolbar 30 px",
        colour: "ink on paper; red caret, selection tint and the styled word", variations: ["any one word or two", "the click picks bold or a colour instead", "on a card next to the speaker"] },
      build(b, f, k) { const w = k.w, c = prCanvas(b, k, true), s = prSafe(k), z = Math.min(s.w / 1000, s.h / 760), serif = SERIF(w), word = f.word || "", wf = capPx(tsz(word, Math.round(130 * z)), word), nf = Math.round(30 * z);
        const cy = s.y + s.h / 2, row = h("div", abs(s.x, cy - wf * 0.65, s.w, null, { textAlign: "center", whiteSpace: "nowrap" })), wrap = h("span", { position: "relative", display: "inline-block" });
        const sel = h("div", { position: "absolute", left: "-.04em", top: "8%", height: "88%", width: "0", background: rgba(w.accent, 0.2), borderRadius: "6px" }), tx = h("span", { position: "relative", fontFamily: serif, fontSize: wf + "px", lineHeight: tlh(word, 1.2), color: PR.ink, letterSpacing: isMy(word) ? "0" : "-.02em" }, "");
        const caret = h("span", { position: "relative", display: "inline-block", width: Math.max(4, 5 * z) + "px", height: wf * 0.92 + "px", marginLeft: Math.round(6 * z) + "px", verticalAlign: "-0.14em", background: w.accent });
        wrap.append(sel, tx); row.append(wrap, caret); c.append(row); const tTe = typeIn(k, tx, word, k.at + 0.2, 0.7, caret);
        const nt = h("div", abs(s.x, cy + wf * 0.75, s.w, null, { textAlign: "center", fontFamily: w.font, fontWeight: 600, fontSize: tsz(f.note, nf) + "px", lineHeight: tlh(f.note, 1.2), color: PR.inkMute, whiteSpace: "nowrap" }), f.note || ""); c.append(nt); k.d.add(nt, "write-on", tTe + 0.1);
        const tS = k.at + 1.25, tB = k.at + 1.5, tC = k.at + 2.15, tSt = k.at + 2.2, tO = k.at + 2.5, bs = Math.round(62 * z);
        const bar = h("div", abs(s.x, cy - wf * 0.65 - bs - 30 * z, s.w, bs, { display: "flex", justifyContent: "center" })), pill = h("div", { display: "flex", gap: Math.round(4 * z) + "px", padding: Math.round(6 * z) + "px", borderRadius: Math.round(16 * z) + "px", background: PR.ink, boxShadow: "0 14px 34px rgba(0,0,0,.25)" });
        const btns = ["B", "I", "U", "Aa"].map((g, i) => { const bt = h("div", { width: (g === "Aa" ? 1.3 : 1) * (bs - 12 * z) + "px", height: bs - 12 * z + "px", display: "grid", placeItems: "center", borderRadius: Math.round(11 * z) + "px", color: "#fff", fontFamily: i === 1 ? serif : w.font, fontStyle: i === 1 ? "italic" : "normal", fontWeight: i === 0 ? 800 : 600, textDecoration: i === 2 ? "underline" : "none", fontSize: Math.round(30 * z) + "px" }, g); pill.append(bt); return bt; });
        bar.append(pill); c.append(bar); k.d.add(pill, "chip-pop", tB); k.d.win(bar, tB, tO + 0.3); k.d.set(btns[1], { background: w.accent }, tC);
        const cur = layer(Math.round(40 * z), Math.round(52 * z)); cur.append(svg("path", { d: `M2 2 L2 ${44 * z} L${13 * z} ${33 * z} L${21 * z} ${50 * z} L${28 * z} ${47 * z} L${20 * z} ${30 * z} L${36 * z} ${30 * z} Z`, fill: PR.ink, stroke: "#fff", "stroke-width": 2.5, "stroke-linejoin": "round" }));
        const cb = h("div", abs(0, 0, Math.round(40 * z), Math.round(52 * z), { zIndex: "5" })); cb.append(cur); c.append(cb); k.d.win(cb, k.at + 1.65, tO + 0.3);
        along(k, (t) => { const ww = tx.offsetWidth || 0; sel.style.width = (ww * seg(t, tS, 0.3, "power2.inOut") + (t >= tS ? 6 : 0)) + "px"; sel.style.opacity = String(1 - seg(t, tO, 0.3, "power2.out"));
          pill.style.opacity = String(1 - seg(t, tO, 0.3, "power2.out")); const styled = t >= tSt; tx.style.fontStyle = styled && !isMy(word) ? "italic" : "normal"; tx.style.color = styled ? w.accent : PR.ink; caret.style.visibility = t >= tS ? "hidden" : "visible";
          const r = btns[1].getBoundingClientRect(), r0 = c.getBoundingClientRect(), sc = r0.width ? k.W / r0.width : 1, ex = (r.left - r0.left + r.width * 0.5) * sc, ey = (r.top - r0.top + r.height * 0.55) * sc, p = seg(t, k.at + 1.65, 0.45, "power3.inOut"), dip = t >= tC && t < tC + 0.12 ? 0.86 : 1;
          cb.style.left = lerp(s.x + s.w * 0.82, ex, p) + "px"; cb.style.top = lerp(cy + wf * 1.4, ey, p) + "px"; cb.style.transform = `scale(${dip})`; cb.style.opacity = String(1 - seg(t, tO, 0.3, "power2.out")); }); } },

    "saas-focus": { name: "Dashboard focus pull + push-in", kind: "ui", sfx: "none", accent: B2,
      when: "The product's dashboard as proof: the page pulls into focus, the bars grow, then the camera pushes into the one number that matters and a tooltip lands on it.",
      fill: { brand: "AURAi", nav: ["Home", "Edits", "Clips", "Results", "Settings"], title: "Results", video: "Latest reel", stats: [{ l: "Views", v: "48.2K" }, { l: "Watch time", v: "71%" }, { l: "New leads", v: "126" }], focus: 2, tip: "+38 this week", bars: [22, 30, 26, 38, 35, 44, 41, 52, 58, 55, 66, 74] },
      fillMy: { brand: "AURAi", nav: ["Home", "Edit တွေ", "Clip တွေ", "Result တွေ", "Settings"], title: "Result တွေ", video: "နောက်ဆုံး reel", stats: [{ l: "Views", v: "၄၈.၂K" }, { l: "ကြည့်ချိန်", v: "၇၁%" }, { l: "Lead အသစ်", v: "၁၂၆" }], focus: 2, tip: "ဒီအပတ် +၃၈", bars: [22, 30, 26, 38, 35, 44, 41, 52, 58, 55, 66, 74] },
      recipe: { pattern: "focus pull, then push to the number", from: "prompt-motion product-ui: SaaS launch films where the page blurs into focus and the camera flies into one card (log-space zoom through one world)",
        timing: "canvas cuts on 0 s · the page focuses in 0 s (in place) · the bars grow 0.45 s, 0.04 s apart · 1.4 s the camera pushes into the focus card (0.8 s, power3.inOut, log-space zoom ×1.7) · its number counts 1.6 s (0.7 s) · the tooltip pops 2.35 s · hold",
        layers: "black canvas · browser window (chrome, sidebar, header, the creator's clip in a video card, three number cards, a bar chart) · tooltip", type: "card numbers 50 px display 800, labels 26 px, nav 26 px, title 40 px (Burmese ~2/3); at full zoom nothing over 110 px",
        colour: "house dark UI, white type, red: the active nav, the focus card's edge, the last bar and the tooltip", variations: ["focus: any card (0–2)", "no push: the focus pull and the bars only", "on a card next to the speaker"] },
      build(b, f, k) { const w = k.w, c = prCanvas(b, k), s = prSafe(k), tall = s.h > s.w * 1.1, z = tall ? Math.min(s.w / 760, s.h / 1100) : Math.min(s.w / 1500, s.h / 860), st = f.stats || [], fi = Math.min(st.length - 1, f.focus ?? 2), my = isMy(f.title) || isMy(f.tip);
        const clip = h("div", abs(s.x, s.y, s.w, s.h, { overflow: "hidden", borderRadius: Math.round(26 * z) + "px", border: `2px solid ${PR.line}`, background: PR.ui })); c.append(clip);
        const page = h("div", abs(0, 0, s.w, s.h, { transformOrigin: "0 0" })); clip.append(page); k.d.add(page, "focus-in", k.at);
        const cb = Math.round(56 * z), chrome = h("div", abs(0, 0, s.w, cb, { display: "flex", alignItems: "center", gap: Math.round(10 * z) + "px", padding: `0 ${Math.round(22 * z)}px`, boxSizing: "border-box", borderBottom: `2px solid ${PR.line}` }));
        ["#3a3a3d", "#3a3a3d", "#3a3a3d"].forEach((col) => chrome.append(h("div", { width: Math.round(14 * z) + "px", height: Math.round(14 * z) + "px", borderRadius: "50%", background: col })));
        chrome.append(h("div", { marginLeft: Math.round(16 * z) + "px", flex: "1", height: Math.round(30 * z) + "px", maxWidth: Math.round(520 * z) + "px", borderRadius: "999px", background: PR.ui2 })); page.append(chrome);
        const sbw = tall ? 0 : Math.round(s.w * 0.19), nf = Math.round(26 * z), pd = Math.round(30 * z);
        if (!tall) { const sb = h("div", abs(0, cb, sbw, s.h - cb, { borderRight: `2px solid ${PR.line}`, padding: `${pd}px ${Math.round(22 * z)}px`, boxSizing: "border-box", display: "flex", flexDirection: "column", gap: Math.round(10 * z) + "px" }));
          sb.append(h("div", { display: "flex", alignItems: "center", gap: Math.round(12 * z) + "px", marginBottom: Math.round(18 * z) + "px", fontFamily: w.display, fontWeight: 800, fontSize: Math.round(30 * z) + "px", color: PR.text }, [h("div", { width: Math.round(34 * z) + "px", height: Math.round(34 * z) + "px", borderRadius: Math.round(9 * z) + "px", background: w.accent }), f.brand || ""]));
          (f.nav || []).forEach((n, i) => sb.append(h("div", { fontFamily: w.font, fontWeight: 600, fontSize: tsz(n, nf) + "px", lineHeight: tlh(n, 1.2), padding: `${Math.round(10 * z)}px ${Math.round(14 * z)}px`, borderRadius: Math.round(12 * z) + "px", color: i === 3 ? "#fff" : PR.mute, background: i === 3 ? rgba(w.accent, 0.18) : "transparent", whiteSpace: "nowrap" }, n)));
          page.append(sb); }
        const mx = sbw + pd, mw = s.w - sbw - pd * 2, tf = Math.round(40 * z), th = tsz(f.title, tf) * tlh(f.title, 1.2);
        page.append(h("div", abs(mx, cb + pd, mw, null, { fontFamily: w.display, fontWeight: 800, fontSize: tsz(f.title, tf) + "px", lineHeight: tlh(f.title, 1.2), color: PR.text, whiteSpace: "nowrap" }), f.title || ""));
        const gy = cb + pd + th + Math.round(22 * z), gh = (s.h - gy - pd) , g = Math.round(20 * z), vidW = tall ? mw : Math.round(mw * 0.6), vidH = tall ? Math.round(gh * 0.36) : Math.round(gh * 0.56), lbH = Math.round(44 * z);
        const vc = h("div", abs(mx, gy, vidW, vidH, { borderRadius: Math.round(20 * z) + "px", overflow: "hidden", background: "#000" })); vc.append(takeEl(f.take || {}, k)); page.append(vc);
        page.append(h("div", abs(mx, gy + vidH + Math.round(10 * z), vidW, lbH, { fontFamily: w.font, fontWeight: 600, fontSize: tsz(f.video, nf) + "px", lineHeight: tlh(f.video, 1.3), color: PR.mute, whiteSpace: "nowrap" }), f.video || ""));
        const tiles = []; const tw = tall ? (mw - g * 2) / 3 : mw - vidW - g, tH = tall ? Math.round(gh * 0.2) : (vidH - g * 2) / 3;
        st.forEach((x, i) => { const tx = tall ? mx + i * (tw + g) : mx + vidW + g, ty = tall ? gy + vidH + lbH + Math.round(20 * z) : gy + i * (tH + g);
          const tl = h("div", abs(tx, ty, tw, tH, { borderRadius: Math.round(20 * z) + "px", background: PR.ui2, border: `2px solid ${i === fi ? w.accent : PR.line}`, padding: `${Math.round(18 * z)}px ${Math.round(22 * z)}px`, boxSizing: "border-box", display: "flex", flexDirection: "column", justifyContent: "center", gap: Math.round(6 * z) + "px" }));
          const v = h("div", { fontFamily: w.display, fontWeight: 800, fontSize: tsz(x.v, Math.round(50 * z)) + "px", lineHeight: tlh(x.v, 1.05), letterSpacing: isMy(x.v) ? "0" : "-.02em", color: PR.text, whiteSpace: "nowrap" }, x.v);
          tl.append(h("div", { fontFamily: w.font, fontWeight: 600, fontSize: tsz(x.l, nf) + "px", lineHeight: tlh(x.l, 1.2), color: PR.mute, whiteSpace: "nowrap" }, x.l), v); page.append(tl); tiles.push({ tx, ty, tl, v }); });
        const by = tall ? gy + vidH + lbH + Math.round(20 * z) + tH + g : gy + vidH + lbH + Math.round(16 * z), bh = gy + gh - by, B = f.bars || [], bw = (mw - (B.length - 1) * Math.round(10 * z)) / Math.max(1, B.length), bmax = Math.max(...B, 1);
        const bars = B.map((v, i) => { const br = h("div", abs(mx + i * (bw + Math.round(10 * z)), by + bh, bw, 0, { borderRadius: Math.round(8 * z) + "px", background: i === B.length - 1 ? w.accent : "#34343a" })); page.append(br); return [br, (v / bmax) * bh * 0.94]; });
        along(k, (t) => bars.forEach(([br, hh], i) => { const p = seg(t, k.at + 0.45 + i * 0.04, 0.5, "power3.out"); br.style.top = by + bh - hh * p + "px"; br.style.height = hh * p + "px"; }));
        // the camera: one log-space push from the whole page into the focus card (its centre comes to the window's centre)
        const T = tiles[fi], tP = k.at + 1.4, Z = tall ? 1.55 : 1.7;
        if (T) { const fx = T.tx + tw / 2, fy = T.ty + tH / 2, tx1 = s.w / 2 - fx * Z, ty1 = s.h / 2 - fy * Z, vS = T.v.textContent;
          const keep = new Set([T.tl]); let tpEl = null;
          // the words the push crops out fade as it starts, so nothing reads cut in half; the focus card and its tooltip stay
          along(k, (t) => { const p = seg(t, tP, 0.8, "power3.inOut"), sc = Math.exp(Math.log(Z) * p), q = (sc - 1) / (Z - 1); page.style.transform = `translate(${(tx1 * q).toFixed(1)}px, ${(ty1 * q).toFixed(1)}px) scale(${sc.toFixed(4)})`;
            const o = String(1 - seg(t, tP, 0.3, "power2.out")); for (const el of page.children) if (!keep.has(el) && el !== tpEl && el.textContent.trim()) el.style.opacity = o; });
          const m = String(vS).match(/^([^\d၀-၉]*)([\d၀-၉.,]+)(.*)$/);
          if (m) { const toN = (x) => Number(String(x).replace(/[၀-၉]/g, (d) => "၀၁၂၃၄၅၆၇၈၉".indexOf(d)).replace(/,/g, "")), N1 = toN(m[2]), dec = (m[2].split(".")[1] || "").length;
            k.d.fn(tP + 0.2, 0.7, "power2.out", (p) => { let x = (N1 * p).toFixed(dec); if (my || /[၀-၉]/.test(vS)) x = myDigits(x); T.v.textContent = m[1] + x + m[3]; }); }
          if (f.tip) { const tf2 = Math.round(24 * z), tp = h("div", tall ? abs(T.tx, T.ty - Math.round(54 * z), tw, null, { display: "flex", justifyContent: "center", zIndex: "3" }) : abs(T.tx, T.ty, tw - Math.round(22 * z), tH, { display: "flex", justifyContent: "flex-end", alignItems: "center", zIndex: "3" })), tc = h("div", { background: w.accent, color: "#fff", fontFamily: w.font, fontWeight: 750, fontSize: tsz(f.tip, tf2) + "px", lineHeight: tlh(f.tip, 1.2), padding: `${Math.round(7 * z)}px ${Math.round(16 * z)}px`, borderRadius: "999px", whiteSpace: "nowrap" }, f.tip);
            tp.append(tc); page.append(tp); tpEl = tp; k.d.add(tc, "chip-pop", tP + 0.95); k.d.win(tp, tP + 0.95); } } } },

    "stack-swap": { name: "Feature cards: stack + swap", kind: "ui", sfx: "none", accent: B2,
      when: "Two features one after the other: a big feature card with its title and a live visual, a second card waiting behind it; the front card drops back and the second comes forward.",
      fill: { cards: [{ t: "Auto captions", s: "Your words, timed to your voice", cap: "first touch" }, { t: "Your B-roll", s: "Your own clips, matched to each line" }] },
      fillMy: { cards: [{ t: "Auto caption", s: "သင့်အသံနဲ့ ချိန်ကိုက်ထားတဲ့ စာတန်းတွေ", cap: "ပထမ touch" }, { t: "သင့် B-roll", s: "ကျွန်တော်တို့က စာကြောင်းတိုင်းနဲ့ ကိုက်တဲ့ သင့် clip တွေကို ရွေးပေးပါတယ်" }] },
      recipe: { pattern: "stacked cards, front drops behind", from: "prompt-motion product-ui: launch films with two stacked feature cards with giant titles that trade places (blur-dissolve → card stack)",
        timing: "canvas cuts on 0 s · the front card settles in 0 s, the back card fades up behind it 0.15 s · title writes on 0.35 s · the line masks up 0.6 s · 1.7 s swap (0.7 s, power3.inOut): the front card dips down and back while the second rises to the front; the words of the card going back fade first, the new card's words fade in after the half · hold",
        layers: "black canvas · back card · front card (a visual: the creator's clip with a caption chip, or a grid of their clips · title · line)", type: "titles display 800 capped 110 px (Burmese 74), lines 32 px Geist 600, caption chip 30 px",
        colour: "house dark cards, white type, red caption chip and card edge", variations: ["2–3 cards (each swap on its own beat)", "the visual: a clip, a grid of clips, a screen recording", "on a card next to the speaker"] },
      build(b, f, k) { const w = k.w, c = prCanvas(b, k), s = prSafe(k), z = Math.min(s.w / 1000, s.h / 820), cs = (f.cards || []).slice(0, 2), cw = Math.min(s.w, 840 * z), chh = Math.min(s.h * 0.86, cw * (s.h > s.w ? 1.2 : 0.86)), cx = s.x + (s.w - cw) / 2, cy = s.y + (s.h - chh) / 2 + 22 * z;
        const pad = Math.round(30 * z), vh = Math.round(chh * 0.58), tf = Math.round(84 * z), sf = Math.round(32 * z), tS = k.at + 1.7, sd = 0.7;
        const mk = (x, i) => { const cd = h("div", abs(cx, cy, cw, chh, { background: "#18181a", border: `2px solid ${i ? PR.line : rgba(w.accent, 0.55)}`, borderRadius: Math.round(40 * z) + "px", boxShadow: "0 30px 80px rgba(0,0,0,.6)", overflow: "hidden", transformOrigin: "50% 0%" }));
          const vis = h("div", abs(pad, pad, cw - pad * 2, vh, { borderRadius: Math.round(26 * z) + "px", overflow: "hidden", background: "#000" }));
          if (i === 0) { vis.append(takeEl(f.take || {}, k)); if (x.cap) { const cp = h("div", abs(0, vh * 0.8, cw - pad * 2, null, { display: "flex", justifyContent: "center" })); cp.append(h("div", { background: w.accent, color: "#fff", fontFamily: w.font, fontWeight: 750, fontSize: tsz(x.cap, Math.round(30 * z)) + "px", lineHeight: tlh(x.cap, 1.2), padding: `${Math.round(8 * z)}px ${Math.round(18 * z)}px`, borderRadius: Math.round(12 * z) + "px", whiteSpace: "nowrap" }, x.cap)); vis.append(cp); } }
          else { const gc = 3, gr = 2, gg = Math.round(8 * z), gw = (cw - pad * 2 - (gc - 1) * gg) / gc, ghh = (vh - (gr - 1) * gg) / gr; for (let j = 0; j < gc * gr; j++) { const tl = h("div", abs((j % gc) * (gw + gg), Math.floor(j / gc) * (ghh + gg), gw, ghh, { borderRadius: Math.round(12 * z) + "px", overflow: "hidden" })); tl.append(prFill(prClip(j + 5))); vis.append(tl); } }
          const words = h("div", abs(pad, pad + vh + Math.round(24 * z), cw - pad * 2, null, { display: "flex", flexDirection: "column", gap: Math.round(10 * z) + "px" }));
          const tt = h("div", { fontFamily: w.display, fontWeight: 800, fontSize: capPx(tsz(x.t, tf), x.t) + "px", lineHeight: tlh(x.t, 1.05), letterSpacing: isMy(x.t) ? "0" : "-.03em", color: PR.text, whiteSpace: "nowrap" }, x.t || ""), sb = h("div", { fontFamily: w.font, fontWeight: 600, fontSize: tsz(x.s, sf) + "px", lineHeight: tlh(x.s, 1.3), color: PR.mute }, x.s || "");
          words.append(tt, sb); cd.append(vis, words); return { cd, words, tt, sb, vis }; };
        const C = cs.map(mk); if (C[1]) c.append(C[1].cd); if (C[0]) c.append(C[0].cd);
        if (C[0]) { k.d.add(C[0].cd, "settle-in", k.at); k.d.add(C[0].tt, "write-on", k.at + 0.35); k.d.add(C[0].sb, "mask-up", k.at + 0.6); }
        const back = { y: -44 * z, sc: 0.92 };
        along(k, (t) => { const p = cs.length > 1 ? seg(t, tS, sd, "power3.inOut") : 0, f0 = C[0], f1 = C[1];
          if (f0) { const y = Math.sin(Math.PI * p) * chh * 0.45 + back.y * p, sc = lerp(1, back.sc, p); f0.cd.style.transform = `translateY(${y.toFixed(1)}px) scale(${sc.toFixed(4)})`; f0.cd.style.zIndex = p < 0.5 ? "3" : "1"; f0.words.style.opacity = String(1 - clamp01(p / 0.3)); f0.vis.style.opacity = String(1 - 0.55 * p); }
          if (f1) { const y = lerp(back.y, 0, p), sc = lerp(back.sc, 1, p); f1.cd.style.transform = `translateY(${y.toFixed(1)}px) scale(${sc.toFixed(4)})`; f1.cd.style.zIndex = p < 0.5 ? "1" : "3"; f1.cd.style.opacity = String(seg(t, k.at + 0.15, 0.4, "power2.out") * (0.55 + 0.45 * p)); f1.words.style.opacity = String(clamp01((p - 0.6) / 0.4)); f1.vis.style.opacity = String(0.45 + 0.55 * p); } }); } },
  });

  // ---- WORD MORPH (2026-11-07, the owner: the Word Morph card "should be on the motion preference choosing category"). The look of
  // the word-morph-reel style (the engine's creator pack, studied in web/src/scenes/pack-new-a.tsx) as ONE library piece: the words
  // he says become objects in grey glass boxes above the head, corner brackets lighting in the accent one by one.
  // Same contract as the prompt-motion pieces: `recipe` + `fillMy`, AuraMotion.RULES, every value a pure function of time.
  Object.assign(P, {
    "word-morph": { name: "Word → object box", kind: "list", sfx: "pop",
      when: "A spoken word becomes a thing above your head: a year that ticks over, a price tag, a funnel. Glass boxes whose corners light up one by one.",
      fill: { items: [{ icon: "year", from: "2026", to: "2027", word: "NEXT YEAR" }, { icon: "price", text: "$49", word: "PRICE" }, { icon: "funnel", word: "FUNNEL" }] },
      fillMy: { items: [{ icon: "year", from: "၂၀၂၆", to: "၂၀၂၇", word: "နှစ်သစ်" }, { icon: "price", text: "ဒေါ်လာ ၄၉", word: "ဈေးနှုန်း" }, { icon: "funnel", word: "FUNNEL" }] },
      recipe: { pattern: "word → object in a bracketed glass box", from: "engine word-morph-reel (key words become objects inside accent corner brackets)",
        timing: "box i settles in on its word (settle-in 0.62 s, 0.7 s apart unless the plan gives times) · its label cuts on with it · brackets turn accent 0.18 s after · a year box ticks from → to 0.6 s after (0.25 s, power3.inOut, a hard window, no blur)",
        layers: "1–4 glass boxes in a row · 4 corner brackets each · one object each (year window, price tag, funnel, eye, number, word) · a label under each",
        type: "object 72 px display 800 (Burmese ~2/3), label 38 px 750 caps .06em", colour: "grey glass (rgba 36 36 36 .74), white objects, accent brackets + one accent detail",
        variations: ["numbered: true puts 01 02 03 in the corners (a count)", "icons: year, price, funnel, eye, count, word", "on three-above (default), under the thing, or next to the speaker"] },
      build(b, f, k) { const w = k.w, W = k.W, H = k.H, items = (f.items || []).slice(0, 4), n = Math.max(1, items.length), gap = 36, LBL = 64;
        const s = Math.min(280, (W - (n - 1) * gap) / n, H - LBL - 24), x0 = (W - (n * s + (n - 1) * gap)) / 2, y0 = Math.max(0, (H - s - LBL - 18) / 2);
        const DIM = "rgba(255,255,255,.4)", my = items.some((it) => isMy(it.word) || isMy(it.text) || isMy(it.from));
        const big = (txt, px) => h("div", { fontFamily: w.display, fontWeight: 800, fontSize: tsz(txt, px) + "px", lineHeight: tlh(txt, 1.1), letterSpacing: isMy(txt) ? "0" : "-.01em", color: "#fff", whiteSpace: "nowrap" }, txt);
        const icon = (it) => {
          if (it.icon === "funnel") { const g = svg("svg", { viewBox: "0 0 38 38", width: s * 0.5, height: s * 0.5 }); g.append(svg("path", { d: "M4 7 H34 L22 21 V32 L16 35 V21Z", fill: "none", stroke: "#fff", "stroke-width": 2.2, "stroke-linejoin": "round" }), svg("path", { d: "M9 11 H29", stroke: w.accent, "stroke-width": 2.2 })); return g; }
          if (it.icon === "eye") { const g = svg("svg", { viewBox: "0 0 40 26", width: s * 0.56, height: s * 0.36 }); g.append(svg("path", { d: "M2 13 C9 2 31 2 38 13 C31 24 9 24 2 13Z", fill: "none", stroke: "#fff", "stroke-width": 2 }), svg("circle", { cx: 20, cy: 13, r: 6, fill: w.accent }), svg("circle", { cx: 20, cy: 13, r: 2.4, fill: "#111" })); return g; }
          if (it.icon === "price") { const txt = String(it.text || "$49"), tw = s * 0.78, th = s * 0.42, tag = h("div", { position: "relative", width: tw + "px", height: th + "px", display: "grid", placeItems: "center" });
            const g = svg("svg", { viewBox: "0 0 100 54", width: tw, height: th, preserveAspectRatio: "none" }); Object.assign(g.style, { position: "absolute", left: "0", top: "0" });
            g.append(svg("path", { d: "M14 2 H96 A2 2 0 0 1 98 4 V50 A2 2 0 0 1 96 52 H14 L2 27Z", fill: "none", stroke: "#fff", "stroke-width": 2.4, "stroke-linejoin": "round", "vector-effect": "non-scaling-stroke" }), svg("circle", { cx: 15, cy: 27, r: 3.6, fill: w.accent }));
            tag.append(g, h("div", { position: "relative", paddingLeft: tw * 0.12 + "px", fontFamily: w.display, fontWeight: 800, fontSize: Math.min(tsz(txt, 60), (tw * 0.8) / Math.max(2, txt.length) * 1.7) + "px", lineHeight: tlh(txt, 1.1), color: "#fff", whiteSpace: "nowrap" }, txt)); return tag; }
          if (it.icon === "year") { const win = h("div", { position: "relative", width: s * 0.86 + "px", height: Math.round(tsz(it.from, 72) * (isMy(it.from) ? 1.9 : 1.35)) + "px", overflow: "hidden" });   // headroom: Burmese ink runs past its line box
            const ys = [it.from, it.to].map((y) => { const el = h("div", { position: "absolute", left: "0", right: "0", top: "0", bottom: "0", display: "grid", placeItems: "center" }, [big(String(y), 72)]); win.append(el); return el; });
            ys[1].style.transform = "translateY(100%)"; return { el: win, ys }; }
          return big(String(it.text ?? it.word ?? ""), it.icon === "count" ? 110 : 64); };
        items.forEach((it, i) => { const t = when(k, f, i, 0.7), x = x0 + i * (s + gap);
          const bx = h("div", abs(x, y0, s, s, { borderRadius: Math.round(s * 0.13) + "px", background: "rgba(36,36,36,.74)", border: "3px solid rgba(255,255,255,.16)", backdropFilter: "blur(12px)", display: "grid", placeItems: "center" }));
          const br = ["tl", "tr", "bl", "br"].map((c) => { const l = c[1] === "l", tp = c[0] === "t", e = h("div", { position: "absolute", width: s * 0.17 + "px", height: s * 0.17 + "px", [l ? "left" : "right"]: "-6px", [tp ? "top" : "bottom"]: "-6px",
            borderStyle: "solid", borderColor: DIM, borderWidth: `${tp ? 7 : 0}px ${l ? 0 : 7}px ${tp ? 0 : 7}px ${l ? 7 : 0}px`, borderRadius: "8px" }); bx.append(e); return e; });
          const ic = icon(it); bx.append(ic.el || ic);
          if (f.numbered) bx.append(h("div", { position: "absolute", left: s * 0.08 + "px", top: s * 0.05 + "px", fontFamily: w.font, fontWeight: 800, fontSize: Math.round(s * 0.1) + "px", color: w.accent }, my ? myDigits(String(i + 1).padStart(2, "0")) : String(i + 1).padStart(2, "0")));
          const word = String(it.word || ""), lb = h("div", abs(x - gap / 2, y0 + s + 18, s + gap, LBL, { textAlign: "center", fontFamily: w.font, fontWeight: 750, fontSize: Math.min(tsz(word, 38), ((s + gap) / Math.max(4, word.length)) * 1.6) + "px", lineHeight: tlh(word, 1.2), letterSpacing: isMy(word) ? "0" : ".06em", textTransform: "uppercase", color: "#fff", textShadow: "0 3px 14px rgba(0,0,0,.6)", whiteSpace: "nowrap" }), word);
          b.append(bx, lb); k.d.add(bx, "settle-in", t); k.d.add(lb, "cut", t);
          br.forEach((e) => k.d.set(e, { borderColor: w.accent }, t + 0.18));
          if (ic.ys) k.d.fn(t + 0.6, 0.25, "power3.inOut", (p) => { ic.ys[0].style.transform = `translateY(${(-p * 100).toFixed(2)}%)`; ic.ys[1].style.transform = `translateY(${((1 - p) * 100).toFixed(2)}%)`; }); }); } },
  });

  // ---- MOTION STYLES BATCH 3 (2026-11-07, research/motion-styles-batch3-2026-11-07.md; the owner: "implement a new motion style
  // into our motion library so that the user has different variations and different styles … that they can hand pick from …
  // pair with our modern talking head" + "motionfab.app/gallery study the motion from here as well"). Four style FAMILIES, each
  // its own pick in New edit → Motion (STYLES fold / linework / keynote / paint): Fold & morph (one red sheet that folds and
  // turns into the next thing), Linework (one pen line draws the idea), Keynote (warm paper, words rising off a line, a cursor
  // that clicks and the camera follows), Paint (bold words on brush swashes, your clips painted in). Patterns learned from both
  // galleries (reference only: prompt-motion says ai-train=no, motionfab's terms grant no licence), nothing copied: our code,
  // Your Brand red on warm black or on warm paper, Geist + Bricolage. Every piece sits in a safe spot next to the speaker
  // (safe-split / safe-band / lf-card) AND owns a full frame (pr-full-v 9:16, pr-full 16:9): words stay in prSafe there.
  const B3 = { bg: "#0e0d0c", card: "#1b1918", paper: "#f3f1ec", white: "#fffdf9", ink: "#141414", mute: "rgba(20,20,20,.58)", faint: "rgba(20,20,20,.1)" };
  /** where words may sit: Mino's safe area on a full frame, the whole box in a card / band zone */
  const b3Safe = (k) => (prFull(k) ? prSafe(k) : { x: 0, y: 0, w: k.W, h: k.H });
  const b3z = (s) => Math.min(s.w / 960, s.h / 660);
  /** the ground: "dark" warm black or "paper" warm off-white, full bleed on a full frame, a rounded card in a zone; "none" = over the take */
  const b3Ground = (b, k, tone) => { if (tone === "none") return b; const full = prFull(k), paper = tone === "paper";
    const c = h("div", abs(0, 0, k.W, k.H, { background: paper ? B3.paper : B3.bg, borderRadius: full ? "0" : Math.round(Math.min(k.W, k.H) * 0.055) + "px", overflow: "hidden",
      border: full || paper ? "none" : "2px solid rgba(255,255,255,.08)", boxShadow: full ? "none" : "0 24px 60px rgba(0,0,0,.42)" }));
    b.append(c); k.d.add(c, "cut", k.at); return c; };
  /** one display line that never overflows or crops: inline-block, shrunk every frame to its box (Burmese ~2/3 via tsz, capPx caps it) */
  const b3Word = (k, txt, px, s, maxW) => { const sp = h("span", { display: "inline-block", whiteSpace: "nowrap", fontSize: capPx(tsz(txt, px), txt) + "px", lineHeight: tlh(txt, 1.06), ...s }, txt); shrinkFit(k, sp, maxW); return sp; };
  /** a supporting line: wraps (balanced, ≤ 2 lines) instead of shrinking, so it stays readable next to the speaker */
  const b3Text = (x, y, wd, txt, px, s) => h("div", abs(x, y, wd, null, { textAlign: "center", textWrap: "balance", fontSize: tsz(txt, px) + "px", lineHeight: tlh(txt, 1.25), ...s }), txt);
  const b3Row = (x, y, wd, s) => h("div", abs(x, y, wd, null, { textAlign: "center", whiteSpace: "nowrap", ...s }));
  /** the key words of a line in the accent, the rest as it is */
  const b3Key = (txt, key, col) => { const t = String(txt || ""), i = key ? t.indexOf(key) : -1; return i < 0 ? [t] : [t.slice(0, i), h("span", { color: col }, key), t.slice(i + key.length)]; };
  /** a pen line: the path draws from t0 while a pen tip rides its end (one writer: the length is read from the path itself) */
  const b3Pen = (k, lay, d, t0, dur, o) => { const p = svg("path", { d, fill: "none", stroke: o.color, "stroke-width": o.sw, "stroke-linecap": "round", "stroke-linejoin": "round", opacity: 0 }),
      tip = svg("circle", { r: (o.sw * 1.5).toFixed(1), fill: "#fff", stroke: o.color, "stroke-width": Math.max(2, o.sw * 0.7).toFixed(1), opacity: 0 });
    lay.append(p, tip);
    k.d.fn(t0, dur, o.ease || "power2.inOut", (q) => { const L = (p.getTotalLength && p.getTotalLength()) || 1000;
      p.setAttribute("stroke-dasharray", `${L.toFixed(1)} ${(L + 40).toFixed(1)}`); p.setAttribute("stroke-dashoffset", (L * (1 - q)).toFixed(1)); p.setAttribute("opacity", q > 0 ? "1" : "0");
      const pt = q > 0 && q < 1 && p.getPointAtLength ? p.getPointAtLength(L * q) : null; tip.setAttribute("opacity", pt ? "1" : "0");
      if (pt) { tip.setAttribute("cx", pt.x.toFixed(1)); tip.setAttribute("cy", pt.y.toFixed(1)); } if (o.on) o.on(q, pt); });
    return p; };
  /** a painted brush swash: a filled stroke that presses down, swells and tapers, ragged edges, dry-brush streaks; reveal(p) paints it left → right */
  // the width a word will take (canvas measure, the loaded web font), so a swash is cut to its word instead of a fixed bar
  let b3Cv = null;
  const b3Wid = (txt, px, fam, wt) => { try { b3Cv = b3Cv || document.createElement("canvas").getContext("2d"); b3Cv.font = `${wt || 800} ${px}px ${fam}`; return b3Cv.measureText(String(txt)).width; } catch (e) { return String(txt).length * px * 0.62; } };
  const b3Swash = (x, y, len, th, seed, col) => { const box = h("div", abs(x, y - th, len, th * 2, { visibility: "hidden" })), s = layer(len, th * 2), N = 28;
    let r = (Math.abs(seed | 0) * 7919 + 13) % 233280; const rnd = () => (r = (r * 9301 + 49297) % 233280) / 233280;
    const top = [], bot = []; for (let i = 0; i <= N; i++) { const u = i / N, half = th * 0.5 * (0.7 + 0.3 * Math.sin(Math.PI * Math.min(1, u * 1.1))) * (u > 0.88 ? 0.25 + 0.75 * (1 - u) / 0.12 : 1), wob = Math.sin(u * 4.2 + seed) * th * 0.07;
      top.push([u * len, th + wob - half * (0.9 + rnd() * 0.2)]); bot.push([u * len, th + wob + half * (0.9 + rnd() * 0.2)]); }
    const pt = (q) => q[0].toFixed(1) + " " + q[1].toFixed(1);
    s.append(svg("path", { d: "M" + top.map(pt).join(" L") + " L" + bot.reverse().map(pt).join(" L") + " Z", fill: col }));
    [-0.24, 0.04, 0.26].forEach((o, i) => s.append(svg("path", { d: `M${(len * 0.05).toFixed(1)} ${(th + o * th).toFixed(1)} L${(len * (0.68 + 0.08 * i)).toFixed(1)} ${(th + o * th + (i - 1) * 3).toFixed(1)}`, fill: "none", stroke: "rgba(255,255,255,.2)", "stroke-width": Math.max(1.5, th * 0.03).toFixed(1),
      "stroke-dasharray": `${Math.round(len * 0.13)} ${Math.round(len * 0.05)} ${Math.round(len * 0.21)} ${Math.round(len * 0.04)}` })));
    box.append(s);
    return { box, reveal: (p) => { box.style.clipPath = `inset(-30% ${((1 - p) * 100).toFixed(2)}% -30% -3%)`; box.style.visibility = p > 0 ? "visible" : "hidden"; } }; };
  /** shapes for the morph, as outlines seen from the centre: the distance to the edge at an angle */
  const b3Ray = (poly, a) => { const dx = Math.cos(a), dy = Math.sin(a); let best = 1e9;
    for (let i = 0; i < poly.length; i++) { const [x1, y1] = poly[i], [x2, y2] = poly[(i + 1) % poly.length], ex = x2 - x1, ey = y2 - y1, det = ex * dy - dx * ey; if (Math.abs(det) < 1e-9) continue;
      const t = (ex * y1 - x1 * ey) / det, u = (dx * y1 - dy * x1) / det; if (t > 0 && u >= -1e-9 && u <= 1 + 1e-9) best = Math.min(best, t); }
    return best > 1e8 ? 1 : best; };
  const B3SQ = [[-1, -1], [1, -1], [1, 1], [-1, 1]], B3TRI = [[0, -1.12], [1.05, 0.74], [-1.05, 0.74]];
  const B3PILL = [...Array.from({ length: 24 }, (_, i) => { const a = (i / 23) * Math.PI - Math.PI / 2; return [0.62 + 0.52 * Math.cos(a), 0.52 * Math.sin(a)]; }),
    ...Array.from({ length: 24 }, (_, i) => { const a = (i / 23) * Math.PI + Math.PI / 2; return [-0.62 + 0.52 * Math.cos(a), 0.52 * Math.sin(a)]; })];
  /** line icons (24-unit grid), drawn stroke by stroke */
  const B3ICON = { camera: ["M3 8 H7 L9 5 H15 L17 8 H21 V19 H3 Z", "M12 9.8 A3.7 3.7 0 1 1 11.99 9.8 Z"], send: ["M3 11.5 L21 3 L14 21 L11 13 Z", "M11 13 L21 3"],
    chat: ["M4 5 H20 V16 H10 L5 20 V16 H4 Z", "M8 10.5 H16"], check: ["M12 3 A9 9 0 1 1 11.99 3 Z", "M7.5 12.5 L10.5 15.5 L16.5 8.5"], chart: ["M4 4 V20 H20", "M7.5 15 L11 11 L14 14 L19 8"],
    ball: ["M12 3 A9 9 0 1 1 11.99 3 Z", "M12 8.4 L15.2 10.7 L14 14.5 H10 L8.8 10.7 Z"], clock: ["M12 3 A9 9 0 1 1 11.99 3 Z", "M12 7 V12 L15.5 14"], cut: ["M6 3.5 A2.6 2.6 0 1 1 5.99 3.5 Z", "M6 15.5 A2.6 2.6 0 1 1 5.99 15.5 Z", "M8.2 7.4 L20 18", "M8.2 16.6 L20 6"] };
  const b3Clip = (f, i, k) => prFill(f && f.src ? takeEl({ src: f.src, from: f.from || 0 }, k) : prClip(i));

  Object.assign(P, {
    // ---- Fold & morph: one red sheet on warm black that folds, turns and packs (motionfab "One folding sheet showreel, no cuts")
    "fold-open": { name: "Sheet folds open to the word", kind: "title", sfx: "paper", accent: B2,
      when: "One word the line hangs on: a folded red sheet snaps open and the word is printed across it; a short line writes on under it.",
      fill: { word: "EVERY DAY", sub: "Ten minutes beats one long session" },
      fillMy: { word: "နေ့တိုင်း", sub: "အကြာကြီး တစ်ခါကျင့်တာထက် ၁၀ မိနစ်က ပိုကောင်းပါတယ်" },
      recipe: { pattern: "fold open → the word", from: "motionfab.app/gallery “One folding sheet showreel, no cuts” (one red sheet never leaves the screen, every beat is a fold, snap springs with no bounce)",
        timing: "the folded sheet (half height, its darker back showing) cuts on 0 s · it snaps open 0.2 s (0.45 s, power4.out): the top flap turns 180° on the crease and the crease shadow lifts as it flattens · the word is printed across both halves, so it reads the moment the flap lies flat · the sub line writes on 0.8 s · hold, no ambient move",
        layers: "warm-black ground · lower half of the sheet + crease shadow · top flap (front: the word's top half, back: darker red) · sub line", type: "word display 800 caps ≈ 0.5 × the sheet, capped 110 px (Burmese 74), sub 44 px Geist 600 (Burmese ~2/3, wraps, balanced)",
        colour: "one red sheet, white word, grey sub; the flap's back a darker red", variations: ["one word (default) or a two-word line", "fold down (default) or sideways", "chain: fold shut and open again on the next word"] },
      build(b, f, k) { const w = k.w, c = b3Ground(b, k, "dark"), s = b3Safe(k), z = b3z(s), my = isMy(f.word);
        const sw = Math.round(Math.min(s.w * 0.88, s.h * 1.7)), sh = Math.round(Math.min(s.h * 0.5, sw * 0.4)), sx = s.x + (s.w - sw) / 2, sy = s.y + s.h * 0.42 - sh / 2, rad = Math.round(12 * z) + "px";
        const grp = h("div", abs(sx, sy, sw, sh, { perspective: Math.round(sw * 2.4) + "px" })); c.append(grp); k.d.add(grp, "cut", k.at);
        const face = (top) => { const el = h("div", abs(0, top, sw, sh, { background: w.accent, display: "flex", alignItems: "center", justifyContent: "center" }));
          el.append(b3Word(k, f.word, Math.round(sh * 0.52), { fontFamily: w.display, fontWeight: 800, letterSpacing: my ? "0" : "-.03em", textTransform: "uppercase", color: "#fff" }, sw * 0.86)); return el; };
        const lo = h("div", abs(0, sh / 2, sw, sh / 2, { clipPath: `inset(0 round 0 0 ${rad} ${rad})`, borderRadius: `0 0 ${rad} ${rad}` })), shade = h("div", { position: "absolute", inset: "0", background: "linear-gradient(180deg, rgba(0,0,0,.55), rgba(0,0,0,0) 70%)" });
        lo.append(face(-sh / 2), shade);
        const fl = h("div", abs(0, 0, sw, sh / 2, { transformOrigin: "50% 100%", transformStyle: "preserve-3d" })), fr = h("div", abs(0, 0, sw, sh / 2, { clipPath: `inset(0 round ${rad} ${rad} 0 0)`, backfaceVisibility: "hidden", borderRadius: `${rad} ${rad} 0 0` }));
        const flat = face(0); flat.style.borderRadius = rad; flat.style.visibility = "hidden"; fr.append(face(0)); fl.append(fr, h("div", abs(0, 0, sw, sh / 2, { background: mixHex(w.accent, "#000000", 0.3), backfaceVisibility: "hidden", transform: "rotateX(180deg)", borderRadius: `0 0 ${rad} ${rad}` }))); grp.append(lo, fl, flat);
        // once flat, one whole sheet takes over from the two halves, so no hairline is left on the crease
        k.d.fn(k.at + 0.2, 0.45, "power4.out", (p) => { const done = p >= 0.999; fl.style.transform = `rotateX(${(180 * (1 - p)).toFixed(2)}deg)`; shade.style.opacity = (1 - p).toFixed(3);
          flat.style.visibility = done ? "visible" : "hidden"; fl.style.visibility = lo.style.visibility = done ? "hidden" : "visible"; });
        if (f.sub) { const sb = b3Text(s.x + s.w * 0.06, sy + sh + 34 * z, s.w * 0.88, f.sub, Math.round(44 * z), { fontFamily: w.font, fontWeight: 600, color: "rgba(255,255,255,.75)" }); c.append(sb); k.d.add(sb, "write-on", k.at + 0.8); } } },

    "shape-steps": { name: "One shape, a step per beat", kind: "diagram", sfx: "tick", accent: B2,
      when: "A short loop or method (3–4 steps): one red shape turns into the next on each step you say (circle, square, triangle, pill) and the step's name sits under it.",
      fill: { kicker: "The daily loop", steps: ["Film", "Edit", "Post"] },
      fillMy: { kicker: "နေ့တိုင်း လုပ်ရမယ့် loop", steps: ["ရိုက်မယ်", "Edit လုပ်မယ်", "တင်မယ်"] },
      recipe: { pattern: "one shape morphs, a step per beat", from: "motionfab.app/gallery “One shape morphs into 10 UI elements to the beat” + “One line turns into a form” (one object that never leaves, circle → square → triangle → capsule on the beat, an elastic stretch on each change)",
        timing: "kicker writes on 0 s · the shape scales in 0 s (0.6 s, e.out) as a circle · each next step: the outline morphs in 0.32 s (power3.inOut) with a small turn and stretch that settle back · the step name and the 01 / 03 counter cut over halfway through the morph · steps are 0.95–1.6 s apart (the window split evenly), so every name is read · hold on the last",
        layers: "warm-black ground · kicker · counter · one accent shape (an outline sampled at 96 angles, so any two shapes morph point to point) · step name", type: "step name display 800 ~84 px (Burmese ~2/3), kicker 34 px Geist 650 caps, counter 32 px tabular",
        colour: "one red shape, white names, grey kicker and counter", variations: ["3 steps (default) or 4 (adds the pill)", "names under the shape (default) or inside it", "a UI chain instead of shapes: button → toggle → slider"] },
      build(b, f, k) { const w = k.w, c = b3Ground(b, k, "dark"), s = b3Safe(k), z = b3z(s), st = (f.steps || []).slice(0, 4), n = Math.max(1, st.length), my = st.some(isMy) || isMy(f.kicker);
        const R = Math.min(s.w, s.h) * 0.22, cx = s.x + s.w / 2, cy = s.y + s.h * 0.44, NP = 96, A = Array.from({ length: NP }, (_, i) => (i / NP) * Math.PI * 2 - Math.PI / 2);
        const SH = [A.map(() => 1), A.map((a) => 0.9 * b3Ray(B3SQ, a)), A.map((a) => b3Ray(B3TRI, a)), A.map((a) => 1.25 * b3Ray(B3PILL, a))];
        const gap = Math.min(1.6, Math.max(0.95, (k.to - k.at - 1) / n)), tS = st.map((_, i) => k.at + 0.3 + i * gap), md = 0.32, o = R * 1.7;
        const gw = h("div", abs(cx - o, cy - o, o * 2, o * 2)), lay = layer(o * 2, o * 2), path = svg("path", { fill: w.accent }); lay.append(path); gw.append(lay); c.append(gw); k.d.add(gw, "scale-in", k.at, { role: "hero" });
        along(k, (t) => { let j = 0; for (let i = 1; i < n; i++) if (t >= tS[i]) j = i; const p = j ? seg(t, tS[j], md, "power3.inOut") : 1, a0 = SH[(j ? j - 1 : 0) % 4], a1 = SH[j % 4], wob = j ? Math.sin(Math.PI * p) : 0;
          const rot = 0.42 * wob, sx = 1 + 0.12 * wob, sy = 1 - 0.08 * wob;
          path.setAttribute("d", "M" + A.map((a, i) => { const r = R * lerp(a0[i], a1[i], p); return (o + Math.cos(a + rot) * r * sx).toFixed(1) + " " + (o + Math.sin(a + rot) * r * sy).toFixed(1); }).join(" L") + " Z"); });
        const ly = cy + R * 1.35 + 18 * z, cnt = (i) => { const x = `0${i + 1} / 0${n}`; return my ? myDigits(x) : x; };
        st.forEach((txt, i) => { const t0 = i ? tS[i] + md * 0.5 : k.at + 0.3, t1 = i < n - 1 ? tS[i + 1] + md * 0.5 : null;
          const row = b3Row(s.x, ly, s.w, { fontFamily: w.display, fontWeight: 800, color: "#fff", letterSpacing: isMy(txt) ? "0" : "-.02em" }); row.append(b3Word(k, txt, Math.round(84 * z), {}, s.w * 0.9)); c.append(row); k.d.win(row, t0, t1); k.d.add(row, "cut", t0);
          const cn = h("div", abs(s.x + 34 * z, s.y + 30 * z, s.w * 0.3, null, { fontFamily: w.font, fontWeight: 650, fontSize: Math.round(32 * z) + "px", lineHeight: 1.45, letterSpacing: ".06em", color: "rgba(255,255,255,.5)", fontVariantNumeric: "tabular-nums", whiteSpace: "nowrap" }), cnt(i));
          c.append(cn); k.d.win(cn, t0, t1); k.d.add(cn, "cut", t0); });
        if (f.kicker) { const kk = h("div", abs(s.x + s.w * 0.3, s.y + 30 * z, s.w * 0.7 - 34 * z, null, { textAlign: "right", whiteSpace: "nowrap", fontFamily: w.font, fontWeight: 650, color: "rgba(255,255,255,.62)", letterSpacing: isMy(f.kicker) ? "0" : ".12em", textTransform: "uppercase" }));
          kk.append(b3Word(k, f.kicker, Math.round(34 * z), {}, s.w * 0.62)); c.append(kk); k.d.add(kk, "write-on", k.at); } } },

    "strip-word": { name: "Strips snap into one word", kind: "title", sfx: "tick", accent: B2,
      when: "A short promise or rule as one big word: five strips fly in from both sides and lock into it, then a short line writes on under it.",
      fill: { word: "SHOW UP", sub: "Even on the days you don't feel like it" },
      fillMy: { word: "ပျက်မကွက်", sub: "စိတ်မပါတဲ့ နေ့တွေမှာလည်း ကွင်းထဲ ရောက်အောင် လာပါ" },
      recipe: { pattern: "accordion strips → one word", from: "motionfab.app/gallery “One folding sheet showreel, no cuts” (the bars become accordion strips that snap into a full-frame giant word)",
        timing: "five strips slide in from alternating sides 0 s (0.42 s each, 0.05 s apart, power4.out: fast in, a hard stop, no bounce) and lock into the word by 0.67 s · a red rule draws under it 0.6 s (0.35 s) · the sub line writes on 0.85 s · hold",
        layers: "warm-black ground · five copies of the word, each clip-pathed to its own strip (only while they fly in; one whole word takes over when they lock) · red rule · sub line", type: "word display 800 caps ~150 px capped 110 (Burmese 74, line height 1.45 so no strip cuts a mark), sub 44 px Geist 600 (Burmese ~2/3, wraps, balanced)",
        colour: "white word, one red rule, grey sub", variations: ["5 strips (default) or 3 for a long word", "strips from the sides (default) or from above and below", "the last strip in the accent"] },
      build(b, f, k) { const w = k.w, c = b3Ground(b, k, "dark"), s = b3Safe(k), z = b3z(s), my = isMy(f.word), N = 5;
        const fs = capPx(tsz(f.word, Math.round(150 * z)), f.word), bh = Math.round(fs * tlh(f.word, 1.02) * 1.1), by = Math.round(s.y + s.h * 0.4 - bh / 2);
        const grp = h("div", abs(0, 0, k.W, k.H)); c.append(grp); k.d.add(grp, "cut", k.at);
        for (let i = 0; i < N; i++) { const y0 = Math.round((bh * i) / N), y1 = Math.round((bh * (i + 1)) / N), inner = h("div", abs(s.x, by, s.w, bh, { display: "flex", alignItems: "center", justifyContent: "center", clipPath: `inset(${y0}px -50% ${bh - y1}px -50%)` }));
          inner.append(b3Word(k, f.word, Math.round(150 * z), { fontFamily: w.display, fontWeight: 800, color: "#fff", textTransform: "uppercase", letterSpacing: my ? "0" : "-.03em" }, s.w * 0.9)); grp.append(inner);
          const dir = i % 2 ? 1 : -1; k.d.fn(k.at + i * 0.05, 0.42, "power4.out", (p) => { inner.style.transform = `translateX(${(dir * k.W * (1 - p)).toFixed(1)}px)`; }); }
        // once the strips lock (0.67 s) one whole word takes over on the same frame, so the word is read (and counted) once
        const tLock = k.at + (N - 1) * 0.05 + 0.42, whole = h("div", abs(s.x, by, s.w, bh, { display: "flex", alignItems: "center", justifyContent: "center" }));
        whole.append(b3Word(k, f.word, Math.round(150 * z), { fontFamily: w.display, fontWeight: 800, color: "#fff", textTransform: "uppercase", letterSpacing: my ? "0" : "-.03em" }, s.w * 0.9)); c.append(whole);
        k.d.win(grp, k.at, tLock); k.d.win(whole, tLock);
        const rw = Math.round(s.w * 0.22), rule = h("div", abs(s.x + (s.w - rw) / 2, by + bh + 14 * z, rw, Math.max(4, Math.round(7 * z)), { background: w.accent, borderRadius: "99px", transformOrigin: "50% 50%" })); c.append(rule);
        k.d.fn(k.at + 0.6, 0.35, "power3.out", (p) => { rule.style.transform = `scaleX(${p.toFixed(4)})`; });
        if (f.sub) { const sb = b3Text(s.x + s.w * 0.06, by + bh + 52 * z, s.w * 0.88, f.sub, Math.round(44 * z), { fontFamily: w.font, fontWeight: 600, color: "rgba(255,255,255,.75)" }); c.append(sb); k.d.win(sb, k.at + 0.85); k.d.add(sb, "write-on", k.at + 0.85); } } },

    "box-fold": { name: "Folds up into a box", kind: "diagram", sfx: "paper", accent: B2,
      when: "Packaging an offer or a plan: a flat red cross folds up into a box, the lid closes, and the name of what's inside writes on under it.",
      fill: { label: "ONE OFFER", sub: "Coaching, plan and check-ins in one box" },
      fillMy: { label: "Offer တစ်ခုတည်း", sub: "Coaching၊ plan နဲ့ check-in တွေကို တစ်ထုပ်တည်း ထည့်ပေးထားပါတယ်" },
      recipe: { pattern: "flat net → box → name", from: "motionfab.app/gallery “One folding sheet showreel, no cuts” (a cube net folds into a 3D cube and its lid opens: the sheet becomes the next object without a cut)",
        timing: "the flat cross cuts on 0 s, seen from above at an angle · its four walls fold up 0.25 s (0.4 s each, 0.08 s apart, power3.inOut) · the lid swings shut 0.97 s (0.36 s) · the box turns 8° in the ground plane over the whole window (one slow move) · the name writes on 1.25 s, the sub line 1.6 s · hold",
        layers: "warm-black ground · CSS 3D box: base, four walls in three reds (light from one side), lid hinged on the back wall · name · sub line", type: "name display 800 ~64 px caps (Burmese ~2/3), sub 40 px Geist 600 (wraps, balanced)",
        colour: "the box in three shades of the accent (front light, sides mid, base dark), white name, grey sub", variations: ["closes (default) or stays open with a small chip inside", "the name on the front wall instead of under it", "packs the last step of a list: the list items drop into it"] },
      build(b, f, k) { const w = k.w, c = b3Ground(b, k, "dark"), s = b3Safe(k), z = b3z(s), D = Math.round(Math.min(s.w * 0.15, s.h * 0.17)), cx = s.x + s.w / 2, cy = s.y + s.h * 0.43;
        const scn = h("div", abs(cx - D / 2, cy - D / 2, D, D, { perspective: Math.round(D * 9) + "px" })), cube = h("div", abs(0, 0, D, D, { transformStyle: "preserve-3d" })); scn.append(cube); c.append(scn); k.d.add(scn, "cut", k.at);
        const face = (x, y, bg, o) => h("div", abs(x, y, D, D, { background: bg, transformOrigin: o, transformStyle: "preserve-3d", border: "2px solid rgba(0,0,0,.2)", borderRadius: Math.round(D * 0.04) + "px" }));
        const dark = mixHex(w.accent, "#000000", 0.42), mid = mixHex(w.accent, "#000000", 0.18), base = face(0, 0, dark, "50% 50%"), fF = face(0, D, w.accent, "50% 0%"), fB = face(0, -D, mid, "50% 100%"), fR = face(D, 0, mid, "0% 50%"), fL = face(-D, 0, w.accent, "100% 50%"), lid = face(0, -D, w.accent, "50% 100%");
        fB.append(lid); cube.append(base, fF, fB, fR, fL);
        const tF = k.at + 0.25, fd = 0.4, tL = tF + 0.24 + fd + 0.08;
        along(k, (t) => { const q = [0, 1, 2, 3].map((i) => seg(t, tF + i * 0.08, fd, "power3.inOut") * 90), spin = -40 + 8 * clamp01((t - k.at) / Math.max(1, k.to - k.at));
          cube.style.transform = `rotateX(56deg) rotateZ(${spin.toFixed(2)}deg)`; fF.style.transform = `rotateX(${q[0].toFixed(2)}deg)`; fB.style.transform = `rotateX(${(-q[1]).toFixed(2)}deg)`;
          fR.style.transform = `rotateY(${(-q[2]).toFixed(2)}deg)`; fL.style.transform = `rotateY(${q[3].toFixed(2)}deg)`; lid.style.transform = `rotateX(${(-90 * seg(t, tL, 0.36, "power3.inOut")).toFixed(2)}deg)`; });
        const ly = cy + D * 1.75, lb = b3Row(s.x, ly, s.w, { fontFamily: w.display, fontWeight: 800, color: "#fff", textTransform: "uppercase", letterSpacing: isMy(f.label) ? "0" : "-.01em" });
        lb.append(b3Word(k, f.label, Math.round(64 * z), {}, s.w * 0.9)); c.append(lb); k.d.add(lb, "write-on", k.at + 1.25);
        if (f.sub) { const sb = b3Text(s.x + s.w * 0.06, ly + capPx(tsz(f.label, Math.round(64 * z)), f.label) * tlh(f.label, 1.06) + 12 * z, s.w * 0.88, f.sub, Math.round(40 * z), { fontFamily: w.font, fontWeight: 600, color: "rgba(255,255,255,.75)" }); c.append(sb); k.d.add(sb, "write-on", k.at + 1.6); } } },

    "tri-fold": { name: "Leaflet unfolds, a step a panel", kind: "diagram", sfx: "paper", accent: B2,
      when: "Three steps said one by one: a folded leaflet opens a panel on each step, the number and the name printed on it.",
      fill: { kicker: "3-step warm-up", panels: [{ n: "01", t: "Touch" }, { n: "02", t: "Turn" }, { n: "03", t: "Pass" }] },
      fillMy: { kicker: "အဆင့် ၃ ဆင့် warm-up", panels: [{ n: "၀၁", t: "Touch" }, { n: "၀၂", t: "Turn" }, { n: "၀၃", t: "Pass" }] },
      recipe: { pattern: "fold out, a panel per step", from: "motionfab.app/gallery “One folding sheet showreel, no cuts” (every scene unfolds out of the last; the paper never cuts away)",
        timing: "panel one cuts on 0 s with the kicker writing on 0.1 s · panel two swings open on its crease 0.75 s (0.45 s, power3.out: from edge-on to flat, its fold shadow lifting) · panel three 1.5 s, the same · the leaflet slides so it stays centred as it widens · hold",
        layers: "warm-black ground · kicker · three dark panels, each a door hinged on the last one's edge (rotateY with its own perspective) + a fold shadow · number + name on each", type: "number display 800 ~66 px in the accent, name display 800 ~60 px white (Burmese ~2/3), one box per panel, kicker 36 px caps",
        colour: "dark panels with a hairline edge, red numbers, white names", variations: ["3 panels (default) or 2", "open on each spoken step (default) or all at once on one word", "a light leaflet on the paper ground (Keynote)"] },
      build(b, f, k) { const w = k.w, c = b3Ground(b, k, "dark"), s = b3Safe(k), z = b3z(s), PN = (f.panels || []).slice(0, 3);
        const pw = Math.round(Math.min((s.w * 0.92) / 3, s.h * 0.6)), ph = Math.round(Math.min(s.h * 0.6, pw * 1.35)), x0 = s.x + (s.w - pw * 3) / 2, y0 = s.y + s.h * 0.58 - ph / 2;
        const tO = [k.at, k.at + 0.75, k.at + 1.5], pan = PN.map((it, i) => { const el = h("div", abs(0, y0, pw, ph, { transformOrigin: "0% 50%" })), fc = h("div", abs(0, 0, pw, ph, { background: i % 2 ? "#222020" : B3.card, border: "2px solid rgba(255,255,255,.1)", borderRadius: Math.round(10 * z) + "px", overflow: "hidden" }));
          // the number and the name are one box (a flex column), so a panel reads as one piece of text
          const bx = h("div", abs(26 * z, 22 * z, pw - 52 * z, ph - 48 * z, { display: "flex", flexDirection: "column", justifyContent: "space-between", fontFamily: w.display, fontWeight: 800 }));
          bx.append(h("div", { fontSize: capPx(Math.round(66 * z), it.n) + "px", lineHeight: 1.2, color: w.accent, fontVariantNumeric: "tabular-nums" }, it.n));
          const nm = h("div", { whiteSpace: "nowrap", color: "#fff" }); nm.append(b3Word(k, it.t, Math.round(60 * z), {}, pw - 52 * z)); bx.append(nm); fc.append(bx); const sh = h("div", { position: "absolute", inset: "0", background: "rgba(0,0,0,.6)" }); fc.append(sh); el.append(fc); c.append(el); return { el, sh }; });
        if (pan[0]) k.d.add(pan[0].el, "cut", k.at);
        along(k, (t) => { const u = PN.map((_, i) => (i ? seg(t, tO[i], 0.45, "power3.out") : 1)), wd = u.map((q, i) => (i ? pw * Math.cos(((1 - q) * Math.PI) / 2) : pw)), tot = wd.reduce((a, q) => a + q, 0);
          let x = x0 + (pw * PN.length - tot) / 2; pan.forEach((p, i) => { p.el.style.left = x.toFixed(1) + "px"; p.el.style.transform = i ? `perspective(${Math.round(pw * 5)}px) rotateY(${(-90 * (1 - u[i])).toFixed(2)}deg)` : "none";
            p.el.style.visibility = u[i] > 0.01 ? "visible" : "hidden"; p.sh.style.opacity = (0.6 * (1 - u[i])).toFixed(3); x += wd[i]; }); });
        if (f.kicker) { const kk = b3Row(s.x, Math.max(s.y + 24 * z, y0 - 78 * z), s.w, { fontFamily: w.font, fontWeight: 650, color: "rgba(255,255,255,.66)", letterSpacing: isMy(f.kicker) ? "0" : ".12em", textTransform: "uppercase" });
          kk.append(b3Word(k, f.kicker, Math.round(36 * z), {}, s.w * 0.9)); c.append(kk); k.d.add(kk, "write-on", k.at + 0.1); } } },

    // ---- Linework: one thin red line led by a pen tip draws the idea (motionfab "Brand film in a single golden line",
    //      "Motion designer showreel: one line, five techniques", "One line turns into a form")
    "line-underline": { name: "The pen writes the line", kind: "title", sfx: "none", accent: B2,
      when: "The one sentence to remember: a pen line sweeps under it from left to right and the words appear as the pen passes them, the key words in red.",
      fill: { line: "Show up for 30 days", key: "30 days" },
      fillMy: { line: "ရက် ၃၀ ဆက်တိုက် ကျင့်ကြည့်ပါ", key: "ရက် ၃၀" },
      recipe: { pattern: "the pen reveals the words", from: "motionfab.app/gallery “Brand film in a single golden line” + “One line turns into a form” (one continuous line led by a pen tip; the words come out of the line)",
        timing: "the line cuts on 0 s, empty · the pen draws a gentle wave under it 0.2 s (1.0 s, power2.inOut) and the words are uncovered right behind the pen tip, so they read in time with it · the tip disappears when the line ends · hold on the finished line",
        layers: "warm-black ground · one sentence (key words in the accent) revealed by a clip that follows the pen · the pen line + its tip", type: "line display 800 ~88 px (Burmese ~2/3), one line, shrunk to fit",
        colour: "white words, red key words, red line, white pen tip with a red ring", variations: ["a wave (default) or a straight rule", "the pen loops once around the key words", "on paper with an ink line (Keynote ground)"] },
      build(b, f, k) { const w = k.w, c = b3Ground(b, k, "dark"), s = b3Safe(k), z = b3z(s), my = isMy(f.line), fs = Math.round(88 * z), lh = capPx(tsz(f.line, fs), f.line) * tlh(f.line, 1.06), ty = s.y + s.h * 0.42 - lh / 2;
        const row = b3Row(s.x, ty, s.w, { fontFamily: w.display, fontWeight: 800, color: "#fff", letterSpacing: my ? "0" : "-.02em", clipPath: "inset(-40% 100% -40% -10px)" });
        const sp = b3Word(k, f.line, fs, {}, s.w * 0.9); sp.textContent = ""; sp.append(...b3Key(f.line, f.key, w.accent)); row.append(sp); c.append(row); k.d.add(row, "cut", k.at);
        const lay = layer(k.W, k.H); c.append(lay); const x0 = s.x + s.w * 0.07, x1 = s.x + s.w * 0.93, yl = ty + lh + 24 * z, L = x1 - x0;
        b3Pen(k, lay, smoothPath([[x0, yl + 26 * z], [x0 + L * 0.22, yl - 16 * z], [x0 + L * 0.5, yl + 10 * z], [x0 + L * 0.76, yl - 6 * z], [x1, yl]]), k.at + 0.2, 1.0,
          { color: w.accent, sw: Math.max(4, Math.round(6 * z)), on: (q, pt) => { const X = q >= 1 ? s.x + s.w + 40 : pt ? pt.x + 8 * z : s.x - 20; row.style.clipPath = `inset(-40% ${Math.max(0, s.x + s.w - X).toFixed(1)}px -40% -10px)`; } }); } },

    "line-slash": { name: "A line cuts the headline open", kind: "title", sfx: "hit", accent: B2,
      when: "Turning a word around: the word lands big, a red line slashes through it, the two halves part and the truth about it writes on in the gap.",
      fill: { word: "MOTIVATION", reveal: "fades by week two" },
      fillMy: { word: "စိတ်အား", reveal: "ဒုတိယပတ်ဆို ကျသွားတတ်ပါတယ်" },
      recipe: { pattern: "slash → split → the line inside", from: "motionfab.app/gallery “Motion designer showreel: one line, five techniques” (a red line cuts the headline and the halves slide apart into the next scene)",
        timing: "the word cuts on 0 s · the red line slashes across its middle 0.45 s (0.22 s, power2.in: it speeds up into the cut) · the halves part 0.69 s (0.42 s, power3.out) while the line fades · the reveal line writes on in the gap 0.81 s · hold",
        layers: "warm-black ground · the word as two copies, top half and bottom half (clip-path) · the slash · the reveal line", type: "word display 800 caps ~150 px capped 110 (Burmese 74), reveal 48 px Geist 650 in the accent (Burmese ~2/3)",
        colour: "white word, red slash, red reveal line", variations: ["split up/down (default) or a diagonal slash", "the reveal names the real reason", "close back up on the next word"] },
      build(b, f, k) { const w = k.w, c = b3Ground(b, k, "dark"), s = b3Safe(k), z = b3z(s), my = isMy(f.word), fs = capPx(tsz(f.word, Math.round(150 * z)), f.word), wh = fs * tlh(f.word, 1.02);
        const rf = Math.round(48 * z), rh = capPx(tsz(f.reveal, rf), f.reveal) * tlh(f.reveal, 1.06), gap = rh + 120 * z, cy = s.y + s.h * 0.45;
        const half = (top) => { const el = h("div", abs(s.x, cy - wh / 2, s.w, wh, { display: "flex", alignItems: "center", justifyContent: "center", clipPath: top ? "inset(-40% -5% 50% -5%)" : "inset(50% -5% -40% -5%)" }));
          el.append(b3Word(k, f.word, Math.round(150 * z), { fontFamily: w.display, fontWeight: 800, color: "#fff", textTransform: "uppercase", letterSpacing: my ? "0" : "-.03em" }, s.w * 0.9)); return el; };
        const top = half(true), bot = half(false), grp = h("div", abs(0, 0, k.W, k.H)); grp.append(top, bot); c.append(grp); k.d.add(grp, "cut", k.at);
        const lay = layer(k.W, k.H), ln = svg("line", { x1: s.x - 20, y1: cy, x2: s.x + s.w + 20, y2: cy, stroke: w.accent, "stroke-width": Math.max(4, Math.round(7 * z)), "stroke-linecap": "round", pathLength: 1, "stroke-dasharray": 1, "stroke-dashoffset": 1 }); lay.append(ln); c.append(lay);
        const tC = k.at + 0.45, tS = tC + 0.24;
        k.d.fn(tC, 0.22, "power2.in", (p) => { ln.setAttribute("stroke-dashoffset", (1 - p).toFixed(4)); });
        k.d.fn(tS, 0.42, "power3.out", (p) => { top.style.transform = `translateY(${((-gap / 2) * p).toFixed(1)}px)`; bot.style.transform = `translateY(${((gap / 2) * p).toFixed(1)}px)`; ln.setAttribute("opacity", (1 - p).toFixed(3)); });
        const rv = b3Row(s.x, cy - rh / 2, s.w, { fontFamily: w.font, fontWeight: 650, color: w.accent }); rv.append(b3Word(k, f.reveal, rf, {}, s.w * 0.9)); c.append(rv); k.d.win(rv, tS + 0.12); k.d.add(rv, "write-on", tS + 0.12); } },

    "line-grow": { name: "One line grows into the result", kind: "number", sfx: "counter", accent: B2,
      when: "A result and the climb to it: one red line climbs a staircase from the bottom corner, loops into a ring, the ring fills and the number lands inside.",
      fill: { n: "10K", label: "Subscribers in one year" },
      fillMy: { n: "၁၀K", label: "တစ်နှစ်အတွင်း ရလာတဲ့ subscriber" },
      recipe: { pattern: "one line: climb → ring → number", from: "motionfab.app/gallery “Brand film in a single golden line” (one continuous line led by a pen tip draws seed → sprout → tower → a ring that fills with gold around the mark)",
        timing: "the label writes on 0.15 s · the pen climbs four steps from the bottom-left 0.35 s and runs on round the ring (1.4 s in all, power1.inOut: an even hand) · the ring fills from the centre 1.75 s (0.3 s, power3.out) · the number cuts on inside 1.85 s · hold",
        layers: "warm-black ground · label (top left) · one pen path: stairs + ring · the accent disc · the number", type: "number display 800 ≈ 0.7 × the ring radius, capped 110 px (Burmese 74), label 42 px Geist 650",
        colour: "red line and disc, white number and label", variations: ["4 steps (default) or 3–6", "a ring (default) or a flag at the top", "the line keeps going into the next beat"] },
      build(b, f, k) { const w = k.w, c = b3Ground(b, k, "dark"), s = b3Safe(k), z = b3z(s);
        const R = Math.min(s.w * 0.2, s.h * 0.24), ex = s.x + s.w * 0.68, cyR = s.y + s.h * 0.4, ey = cyR + R, x0 = s.x + s.w * 0.08, y0 = s.y + s.h * 0.9, NS = 4, dx = (ex - x0) / NS, dy = (y0 - ey) / NS;
        let d = `M${x0.toFixed(1)} ${y0.toFixed(1)}`; for (let i = 0; i < NS; i++) d += ` H${(x0 + dx * (i + 1)).toFixed(1)} V${(y0 - dy * (i + 1)).toFixed(1)}`;
        d += ` A${R.toFixed(1)} ${R.toFixed(1)} 0 1 1 ${ex.toFixed(1)} ${(ey - 2 * R).toFixed(1)} A${R.toFixed(1)} ${R.toFixed(1)} 0 1 1 ${ex.toFixed(1)} ${ey.toFixed(1)}`;
        const lay = layer(k.W, k.H); c.append(lay); const sw = Math.max(4, Math.round(6 * z)), disc = svg("circle", { cx: ex, cy: cyR, r: (R - sw / 2).toFixed(1), fill: w.accent, opacity: 0 }); lay.append(disc);
        const tP = k.at + 0.35, tE = tP + 1.4; b3Pen(k, lay, d, tP, 1.4, { color: w.accent, sw, ease: "power1.inOut" });
        k.d.fn(tE, 0.3, "power3.out", (p) => { disc.setAttribute("opacity", p > 0 ? "1" : "0"); disc.setAttribute("r", ((R - sw / 2) * (0.2 + 0.8 * p)).toFixed(1)); });
        const nb = h("div", abs(ex - R, cyR - R, R * 2, R * 2, { display: "flex", alignItems: "center", justifyContent: "center", fontFamily: w.display, fontWeight: 800, color: "#fff", letterSpacing: isMy(f.n) ? "0" : "-.03em" }));
        nb.append(b3Word(k, f.n, Math.round(R * 0.7), {}, R * 1.7)); c.append(nb); k.d.win(nb, tE + 0.1); k.d.add(nb, "cut", tE + 0.1);
        const lb = h("div", abs(s.x + 36 * z, s.y + 34 * z, s.w * 0.44, null, { fontFamily: w.font, fontWeight: 650, fontSize: tsz(f.label, Math.round(42 * z)) + "px", lineHeight: tlh(f.label, 1.25), color: "rgba(255,255,255,.85)" }), f.label);
        c.append(lb); k.d.add(lb, "write-on", k.at + 0.15); } },

    "line-frame": { name: "The line becomes the frame", kind: "title", sfx: "none", accent: B2,
      when: "A rule or a chapter: the pen traces a frame around the space, and as it closes the title rises inside it with its small label.",
      fill: { kicker: "RULE 01", title: "Post before you feel ready" },
      fillMy: { kicker: "Rule ၀၁", title: "အဆင်သင့် မဖြစ်သေးလည်း တင်လိုက်ပါ" },
      recipe: { pattern: "the pen draws the frame, the title fills it", from: "motionfab.app/gallery “One line turns into a form” + “Motion designer showreel: one line, five techniques” (a single white line becomes the shape that holds the words)",
        timing: "the pen traces the rounded frame clockwise from the top-left 0.1 s (1.1 s, power2.inOut) · the label writes on 0.3 s · the title masks up inside 0.9 s, as the frame closes · the tip disappears where it started · hold",
        layers: "warm-black ground · the frame line + pen tip · label (top left inside) · title (centred, up to 3 lines)", type: "title display 800 ~76 px (Burmese ~2/3, wraps), label 36 px Geist 700 caps in the accent",
        colour: "red frame and label, white title", variations: ["a rounded frame (default) or a circle", "frame the speaker's side of a split instead", "the frame stays and the next rule replaces the title"] },
      build(b, f, k) { const w = k.w, c = b3Ground(b, k, "dark"), s = b3Safe(k), z = b3z(s), m = Math.round(Math.min(s.w, s.h) * 0.08), x0 = s.x + m, y0 = s.y + m, x1 = s.x + s.w - m, y1 = s.y + s.h - m, r = Math.round(28 * z);
        const d = `M${x0 + r} ${y0} H${x1 - r} Q${x1} ${y0} ${x1} ${y0 + r} V${y1 - r} Q${x1} ${y1} ${x1 - r} ${y1} H${x0 + r} Q${x0} ${y1} ${x0} ${y1 - r} V${y0 + r} Q${x0} ${y0} ${x0 + r} ${y0}`;
        const lay = layer(k.W, k.H); c.append(lay); b3Pen(k, lay, d, k.at + 0.1, 1.1, { color: w.accent, sw: Math.max(4, Math.round(5 * z)) });
        const kk = h("div", abs(x0 + 34 * z, y0 + 30 * z, x1 - x0 - 68 * z, null, { whiteSpace: "nowrap", fontFamily: w.font, fontWeight: 700, color: w.accent, letterSpacing: isMy(f.kicker) ? "0" : ".14em", textTransform: "uppercase" }));
        kk.append(b3Word(k, f.kicker, Math.round(36 * z), {}, x1 - x0 - 68 * z)); c.append(kk); k.d.add(kk, "write-on", k.at + 0.3);
        const box = h("div", abs(x0 + 50 * z, y0 + 96 * z, x1 - x0 - 100 * z, y1 - y0 - 150 * z, { display: "flex", alignItems: "center", justifyContent: "center" })), tt = h("div", { textAlign: "center", textWrap: "balance", fontFamily: w.display, fontWeight: 800, color: "#fff",
          fontSize: capPx(tsz(f.title, Math.round(76 * z)), f.title) + "px", lineHeight: tlh(f.title, 1.08), letterSpacing: isMy(f.title) ? "0" : "-.02em" }, f.title);
        box.append(tt); c.append(box); k.d.add(tt, "mask-up", k.at + 0.9, { role: "hero" }); } },

    "line-arrow": { name: "A line points to the next step", kind: "cta", sfx: "none", accent: B2,
      when: "The call to action: the line writes on, then a red pen line swings down from it and ends as an arrow pointing at you (or at the button).",
      fill: { text: "Comment PLAN", key: "PLAN", sub: "I'll send you the 10-minute routine" },
      fillMy: { text: "PLAN လို့ comment ရေးပါ", key: "PLAN", sub: "၁၀ မိနစ် routine ကို ကျွန်တော် ပို့ပေးပါမယ်" },
      recipe: { pattern: "words → a line → an arrow", from: "motionfab.app/gallery “Website showreel with one object running through every scene” + “Brand film in a single golden line” (one through-line object that carries the eye to the next thing)",
        timing: "the ask writes on 0 s · the sub line writes on 0.4 s · the pen swings an S-curve down from under the words 0.7 s (0.7 s, power2.inOut) · the arrowhead draws at the end 1.4 s (0.18 s) · hold (the arrow points down to the speaker in a split)",
        layers: "warm-black ground · the ask (key word in the accent) · sub line · pen line + tip · arrowhead", type: "ask display 800 ~78 px (Burmese ~2/3), sub 40 px Geist 600",
        colour: "white words, red key word, red line and arrowhead", variations: ["points down at the speaker (default) or at a button", "a straight drop or an S-curve (default)", "a comment keyword, a link in bio or book a call"] },
      build(b, f, k) { const w = k.w, c = b3Ground(b, k, "dark"), s = b3Safe(k), z = b3z(s), cx = s.x + s.w / 2, fs = Math.round(78 * z), th = capPx(tsz(f.text, fs), f.text) * tlh(f.text, 1.06), ty = s.y + s.h * 0.1;
        const tx = b3Row(s.x, ty, s.w, { fontFamily: w.display, fontWeight: 800, color: "#fff", letterSpacing: isMy(f.text) ? "0" : "-.02em" }), sp = b3Word(k, f.text, fs, {}, s.w * 0.9); sp.textContent = ""; sp.append(...b3Key(f.text, f.key, w.accent)); tx.append(sp); c.append(tx); k.d.add(tx, "write-on", k.at);
        const sy = ty + th + 14 * z, sh = f.sub ? capPx(tsz(f.sub, Math.round(40 * z)), f.sub) * tlh(f.sub, 1.06) : 0;
        if (f.sub) { const sb = b3Row(s.x, sy, s.w); sb.append(b3Word(k, f.sub, Math.round(40 * z), { fontFamily: w.font, fontWeight: 600, color: "rgba(255,255,255,.75)" }, s.w * 0.9)); c.append(sb); k.d.add(sb, "write-on", k.at + 0.4); }
        const yS = sy + sh + 36 * z, yE = s.y + s.h - 36 * z, H2 = yE - yS, a = Math.round(26 * z), lay = layer(k.W, k.H), sw = Math.max(4, Math.round(6 * z)); c.append(lay);
        b3Pen(k, lay, smoothPath([[cx - s.w * 0.24, yS], [cx + s.w * 0.16, yS + H2 * 0.32], [cx + s.w * 0.05, yS + H2 * 0.72], [cx, yE]]), k.at + 0.7, 0.7, { color: w.accent, sw });
        const hd = svg("path", { d: `M${cx - a} ${yE - a} L${cx} ${yE} L${cx + a} ${yE - a}`, fill: "none", stroke: w.accent, "stroke-width": sw, "stroke-linecap": "round", "stroke-linejoin": "round", pathLength: 1, "stroke-dasharray": 1, "stroke-dashoffset": 1 }); lay.append(hd);
        k.d.fn(k.at + 1.4, 0.18, "power2.out", (p) => { hd.setAttribute("stroke-dashoffset", (1 - p).toFixed(4)); }); } },

    // ---- Keynote: warm paper, black type, red accent, one continuous shot (motionfab "Keynote-style product launch in one
    //      continuous shot": text rises from a mask line, icons pop, strokes draw themselves, cursor clicks + a zoom)
    "rise-title": { name: "Title rises off a line", kind: "title", sfx: "none", accent: B2,
      when: "A chapter or a big promise said calmly: a thin black line draws across warm paper and the title rises up out of it; the label and one short line follow.",
      fill: { kicker: "CHAPTER 2", title: "The 10-minute routine", sub: "Three drills, no gear" },
      fillMy: { kicker: "အပိုင်း ၂", title: "၁၀ မိနစ် routine", sub: "Drill ၃ ခု၊ ပစ္စည်း ဘာမှ မလိုပါဘူး" },
      recipe: { pattern: "a line draws, the title rises out of it", from: "motionfab.app/gallery “Keynote-style product launch in one continuous shot” (text rises from a mask line; warm off-white ground, black type)",
        timing: "the rule draws out from the centre 0.1 s (0.4 s, power3.out) · the title rises up out of it 0.35 s (0.55 s, e.out; it is masked at the line, so it seems to come out of the paper) · the label writes on 0.55 s · the sub line writes on 0.9 s, under the line · hold",
        layers: "warm paper ground · label · title in a mask whose floor is the line · the ink rule · sub line", type: "title display 800 ~92 px ink (Burmese ~2/3, line height 1.45 inside the mask), label 36 px Geist 700 caps red, sub 44 px Geist 600 grey (wraps, balanced)",
        colour: "warm paper #f3f1ec, ink #141414, the accent on the label only", variations: ["paper (default) or warm black with a white line", "rises up (default) or drops down from the line", "the line stays and becomes the next title's floor"] },
      build(b, f, k) { const w = k.w, c = b3Ground(b, k, "paper"), s = b3Safe(k), z = b3z(s), my = isMy(f.title), fs = capPx(tsz(f.title, Math.round(92 * z)), f.title), th = fs * tlh(f.title, 1.06), ry = Math.round(s.y + s.h * 0.52), rw = s.w * 0.78;
        const rule = h("div", abs(s.x + (s.w - rw) / 2, ry, rw, Math.max(2, Math.round(3 * z)), { background: B3.ink, transform: "scaleX(0)" })); c.append(rule);
        k.d.fn(k.at + 0.1, 0.4, "power3.out", (p) => { rule.style.transform = `scaleX(${p.toFixed(4)})`; });
        const pad = Math.round(18 * z), mask = h("div", abs(s.x, ry - th - pad, s.w, th + pad, { clipPath: "inset(-60% -10% 0 -10%)" })), tt = h("div", abs(0, pad, s.w, th, { textAlign: "center", whiteSpace: "nowrap" }));
        tt.append(b3Word(k, f.title, Math.round(92 * z), { fontFamily: w.display, fontWeight: 800, color: B3.ink, letterSpacing: my ? "0" : "-.03em" }, s.w * 0.9)); mask.append(tt); c.append(mask);
        k.d.fn(k.at + 0.35, 0.55, "e.out", (p) => { tt.style.transform = `translateY(${((1 - p) * (th + pad + 6)).toFixed(1)}px)`; });
        if (f.kicker) { const kk = b3Row(s.x, ry - th - pad - 64 * z, s.w, { fontFamily: w.font, fontWeight: 700, color: w.accent, letterSpacing: isMy(f.kicker) ? "0" : ".16em", textTransform: "uppercase" }); kk.append(b3Word(k, f.kicker, Math.round(36 * z), {}, s.w * 0.9)); c.append(kk); k.d.add(kk, "write-on", k.at + 0.55); }
        if (f.sub) { const sb = b3Text(s.x + s.w * 0.06, ry + 30 * z, s.w * 0.88, f.sub, Math.round(44 * z), { fontFamily: w.font, fontWeight: 600, color: B3.mute }); c.append(sb); k.d.win(sb, k.at + 0.9); k.d.add(sb, "write-on", k.at + 0.9); } } },

    "keynote-bars": { name: "Before / after, keynote bars", kind: "number", sfx: "counter", accent: B2,
      when: "A change you can measure: the big result comes into focus on warm paper, then two bars fill one after the other, the old number in grey and the new one in red.",
      fill: { value: "3×", label: "More replies after the change", bars: [{ l: "Before", v: 40 }, { l: "After", v: 120 }] },
      fillMy: { value: "၃ ဆ", label: "ပြောင်းလိုက်ပြီးနောက် reply ပိုရလာတယ်", bars: [{ l: "အရင်", v: 40 }, { l: "အခု", v: 120 }] },
      recipe: { pattern: "the result, then the two bars that prove it", from: "motionfab.app/gallery “Keynote-style product launch in one continuous shot” (a dashboard beat on warm paper: one number, bars that grow, nothing else)",
        timing: "the result focuses in 0 s (0.45 s, in place) · its label writes on 0.2 s · the before row comes in 0.6 s and its grey bar fills 0.75 s (0.55 s, power3.out) · the after row 1.05 s, its red bar fills 1.2 s (0.6 s) · each row's number cuts on at the right end of its name line as its bar stops · hold",
        layers: "warm paper ground · result · label · two rows: one line (name left, number right), track, fill", type: "result display 800 ~140 px capped 110 (Burmese 74), label 46 px Geist 600 grey (wraps to 2 lines), row names 48 px Geist 650, numbers 48 px 700 tabular",
        colour: "ink type, grey before bar, red after bar, faint tracks", variations: ["two bars (default) or three", "horizontal (default) or vertical bars", "the numbers count while the bars fill"] },
      build(b, f, k) { const w = k.w, c = b3Ground(b, k, "paper"), s = b3Safe(k), z = b3z(s), my = isMy(f.label) || (f.bars || []).some((x) => isMy(x.l)), px = s.x + 50 * z, pw = s.w - 100 * z, BR = (f.bars || []).slice(0, 3);
        const vf = capPx(tsz(f.value, Math.round(140 * z)), f.value), lf0 = Math.round(46 * z), lpx0 = tsz(f.label, lf0), lln0 = Math.min(2, Math.ceil((String(f.label).length * lpx0 * (isMy(f.label) ? 0.62 : 0.52)) / pw)), rH0 = Math.round(48 * z) * (my ? 1.45 : 1.25) + 10 * z + Math.round(46 * z);
        // the block sits in the middle of a tall frame (9:16 full frame) instead of hugging the top
        const blk = vf * tlh(f.value, 1.06) + 4 * z + lln0 * lpx0 * tlh(f.label, 1.25) + 40 * z + BR.length * rH0 + Math.max(0, BR.length - 1) * 40 * z, vy = s.y + Math.max(s.h * 0.08, (s.h - blk) / 2), val = h("div", abs(px, vy, pw, null, { whiteSpace: "nowrap", fontFamily: w.display, fontWeight: 800, color: B3.ink, letterSpacing: isMy(f.value) ? "0" : "-.04em" }));
        val.append(b3Word(k, f.value, Math.round(140 * z), {}, pw)); c.append(val); k.d.add(val, "focus-in", k.at);
        const ly = vy + vf * tlh(f.value, 1.06) + 4 * z, lf = Math.round(46 * z), lb = b3Text(px, ly, pw, f.label, lf, { textAlign: "left", fontFamily: w.font, fontWeight: 600, color: B3.mute }), lpx = tsz(f.label, lf), lln = Math.min(2, Math.ceil((String(f.label).length * lpx * (isMy(f.label) ? 0.62 : 0.52)) / pw)); c.append(lb); k.d.add(lb, "write-on", k.at + 0.2);
        const mx = Math.max(1, ...BR.map((x) => +x.v || 0)), nf = Math.round(48 * z), bh = Math.round(46 * z), rowH = nf * (my ? 1.45 : 1.25) + 10 * z + bh, y0 = ly + lln * lpx * tlh(f.label, 1.25) + 40 * z, gp = Math.max(18 * z, Math.min(40 * z, (s.y + s.h - 30 * z - y0 - rowH * BR.length) / Math.max(1, BR.length - 1)));
        BR.forEach((it, i) => { const t0 = k.at + 0.6 + i * 0.45, last = i === BR.length - 1, row = h("div", abs(px, y0 + i * (rowH + gp), pw, rowH)), fw = pw * ((+it.v || 0) / mx);
          // the row's name and its number share one line in the row's flow (name left, number at the right end), so a row reads as one piece
          const nmL = h("div", { display: "flex", justifyContent: "space-between", alignItems: "baseline", whiteSpace: "nowrap", fontFamily: w.font, lineHeight: my ? 1.45 : 1.25 }); nmL.append(h("span", { fontWeight: 650, fontSize: tsz(it.l, nf) + "px", color: B3.ink }, it.l)); row.append(nmL);
          const tr = h("div", abs(0, rowH - bh, pw, bh, { background: B3.faint, borderRadius: "999px", overflow: "hidden" })), fl = h("div", abs(0, 0, fw, bh, { background: last ? w.accent : "#9b958c", borderRadius: "999px", transformOrigin: "0 50%", transform: "scaleX(0)" }));
          tr.append(fl); row.append(tr); const nv = h("span", { fontWeight: 700, fontSize: nf + "px", color: last ? w.accent : B3.ink, fontVariantNumeric: "tabular-nums" }, my ? myDigits(String(it.v)) : String(it.v));
          nmL.append(nv); c.append(row); k.d.add(row, "row-in", t0); const fd = last ? 0.6 : 0.55; k.d.fn(t0 + 0.15, fd, "power3.out", (p) => { fl.style.transform = `scaleX(${p.toFixed(4)})`; }); k.d.win(nv, t0 + 0.15 + fd); k.d.add(nv, "cut", t0 + 0.15 + fd); }); } },

    "icon-trio": { name: "Three icons drop in", kind: "diagram", sfx: "pop", accent: B2,
      when: "How something works in three steps: three white tiles come in one per spoken step, each icon draws itself, and a small red bar moves to the step you're on.",
      fill: { kicker: "How coaching works", items: [{ icon: "camera", l: "Film it" }, { icon: "send", l: "Send it" }, { icon: "chat", l: "Get notes" }] },
      fillMy: { kicker: "Coaching ဘယ်လို လုပ်လဲ", items: [{ icon: "camera", l: "ရိုက်ထားပါ" }, { icon: "send", l: "ပို့ပေးပါ" }, { icon: "chat", l: "Feedback ယူပါ" }] },
      recipe: { pattern: "tiles in on the words, icons draw, one bar travels", from: "motionfab.app/gallery “Keynote-style product launch in one continuous shot” (icons pop from zero, strokes draw themselves) + “Website showreel with one object running through every scene” (one object carries the eye)",
        timing: "kicker writes on 0 s · tile 1 scales in 0.3 s (0.6 s, e.out), its icon draws 0.4 s (0.45 s) and its name writes on 0.5 s · tiles 2 and 3 the same, 0.5 s apart (each on its word) · the red bar slides under the newest name (0.35 s, power3.inOut) · hold",
        layers: "warm paper ground · kicker · three white tiles with line icons (camera, send, chat, check, chart, ball, clock, cut) · names · one red bar", type: "names display 800 ~44 px ink (Burmese ~2/3), kicker 36 px Geist 650 caps grey",
        colour: "ink icons and names on white tiles, one red bar", variations: ["3 tiles (default) or 2 / 4", "icons: camera, send, chat, check, chart, ball, clock, cut", "dark ground with white tiles"] },
      build(b, f, k) { const w = k.w, c = b3Ground(b, k, "paper"), s = b3Safe(k), z = b3z(s), IT = (f.items || []).slice(0, 4), n = Math.max(1, IT.length);
        const T = Math.round(Math.min((s.w * 0.84) / n - 30 * z, s.h * 0.36)), gp = (s.w - T * n) / (n + 1), ty = s.y + s.h * 0.44 - T / 2, nf = Math.round(44 * z), ly = ty + T + 26 * z, slot = T + gp * 0.9;
        const bar = h("div", abs(0, 0, Math.round(T * 0.42), Math.max(4, Math.round(7 * z)), { background: w.accent, borderRadius: "99px", visibility: "hidden" })); c.append(bar);
        const tT = IT.map((_, i) => k.at + 0.3 + i * 0.5), xs = IT.map((_, i) => s.x + gp * (i + 1) + T * i), lhs = IT.map((it) => capPx(tsz(it.l, nf), it.l) * tlh(it.l, 1.06));
        IT.forEach((it, i) => { const tl = h("div", abs(xs[i], ty, T, T, { background: B3.white, borderRadius: Math.round(T * 0.22) + "px", boxShadow: "0 14px 34px rgba(20,20,20,.08)", display: "grid", placeItems: "center" }));
          const ic = svg("svg", { viewBox: "0 0 24 24", width: Math.round(T * 0.46), height: Math.round(T * 0.46) }); Object.assign(ic.style, { overflow: "visible" });
          const ps = (B3ICON[it.icon] || B3ICON.check).map((dd) => svg("path", { d: dd, fill: "none", stroke: B3.ink, "stroke-width": 1.9, "stroke-linecap": "round", "stroke-linejoin": "round", pathLength: 1, "stroke-dasharray": 1, "stroke-dashoffset": 1 }));
          ic.append(...ps); tl.append(ic); c.append(tl); k.d.add(tl, "scale-in", tT[i]); k.d.fn(tT[i] + 0.1, 0.45, "power2.out", (p) => ps.forEach((q) => q.setAttribute("stroke-dashoffset", (1 - p).toFixed(4))));
          const lb = h("div", abs(xs[i] + T / 2 - slot / 2, ly, slot, null, { textAlign: "center", whiteSpace: "nowrap", fontFamily: w.display, fontWeight: 800, color: B3.ink, letterSpacing: isMy(it.l) ? "0" : "-.01em" }));
          lb.append(b3Word(k, it.l, nf, {}, slot)); c.append(lb); k.d.add(lb, "write-on", tT[i] + 0.2); });
        along(k, (t) => { let j = -1; IT.forEach((_, i) => { if (t >= tT[i] + 0.2) j = i; }); bar.style.visibility = j >= 0 ? "visible" : "hidden"; if (j < 0) return;
          const p = j ? seg(t, tT[j] + 0.2, 0.35, "power3.inOut") : 1, bx = lerp(xs[Math.max(0, j - 1)], xs[j], p) + T / 2 - T * 0.21, by = ly + lerp(lhs[Math.max(0, j - 1)], lhs[j], p) + 10 * z;
          bar.style.left = bx.toFixed(1) + "px"; bar.style.top = by.toFixed(1) + "px"; });
        if (f.kicker) { const kk = b3Row(s.x, Math.max(s.y + 26 * z, ty - 86 * z), s.w, { fontFamily: w.font, fontWeight: 650, color: B3.mute, letterSpacing: isMy(f.kicker) ? "0" : ".12em", textTransform: "uppercase" }); kk.append(b3Word(k, f.kicker, Math.round(36 * z), {}, s.w * 0.9)); c.append(kk); k.d.add(kk, "write-on", k.at); } } },

    "cursor-click": { name: "Cursor clicks, the camera follows", kind: "ui", sfx: "tick", accent: B2,
      when: "The booking or sign-up moment: a clean card on warm paper, the cursor glides to the button and clicks, the camera pushes in on it, and it turns red with 'Booked'.",
      fill: { title: "Free strategy call", line: "20 minutes on Zoom", btn: "Book a call", done: "Booked" },
      fillMy: { title: "အခမဲ့ strategy call", line: "Zoom ပေါ်မှာ ၂၀ မိနစ်လောက် စကားပြောကြမယ်", btn: "Book လုပ်မယ်", done: "Book ပြီးပါပြီ" },
      recipe: { pattern: "cursor → click → camera push", from: "motionfab.app/gallery “Keynote-style product launch in one continuous shot” (a cursor clicks with a Screen Studio–style zoom) + “Website showreel with one object running through every scene” (an auto cursor, a push-in camera)",
        timing: "the card settles in 0 s · the title writes on 0.2 s · the cursor glides in from the lower right 0.55 s (0.65 s, power3.inOut) and stops on the button · click 1.25 s: the button dips, a ring ripples out · the camera pushes 1 → 1.22× onto the button 1.1 s (0.6 s, power3.inOut) · the button turns red with the done label 1.33 s · hold",
        layers: "warm paper ground · the camera layer: white card (window dots, title, line, button) + cursor + ripple", type: "title 60 px Geist 700 ink, line 40 px grey (wraps), button 42 px Geist 700 (Burmese ~2/3); the cursor stops at the button's right end so it never covers the label",
        colour: "white card, ink button that turns red, black cursor with a white edge", variations: ["book a call (default), join, buy, subscribe", "zoom on the click (default) or stay wide", "the card is the creator's real page (a screenshot)"] },
      build(b, f, k) { const w = k.w, c = b3Ground(b, k, "paper"), s = b3Safe(k), z = b3z(s), cw = Math.min(s.w * 0.84, s.h * 1.3), chh = Math.min(s.h * 0.66, cw * 0.66), cx0 = s.x + (s.w - cw) / 2, cy0 = s.y + (s.h - chh) / 2, pad = 44 * z;
        const scn = h("div", abs(0, 0, k.W, k.H)); c.append(scn);
        const crd = h("div", abs(cx0, cy0, cw, chh, { background: B3.white, borderRadius: Math.round(30 * z) + "px", boxShadow: "0 30px 70px rgba(20,20,20,.14)", fontFamily: w.font, color: B3.ink })); scn.append(crd); k.d.add(crd, "settle-in", k.at);
        const dots = h("div", abs(pad, pad * 0.7, 120 * z, 16 * z, { display: "flex", gap: Math.round(10 * z) + "px" })); ["#e8e4dc", "#e8e4dc", "#e8e4dc"].forEach((cl) => dots.append(h("div", { width: Math.round(14 * z) + "px", height: Math.round(14 * z) + "px", borderRadius: "50%", background: cl }))); crd.append(dots);
        const tt = h("div", abs(pad, pad + 40 * z, cw - pad * 2, null, { whiteSpace: "nowrap", fontWeight: 700 })); tt.append(b3Word(k, f.title, Math.round(60 * z), { letterSpacing: isMy(f.title) ? "0" : "-.02em" }, cw - pad * 2)); crd.append(tt); k.d.add(tt, "write-on", k.at + 0.2);
        const ln = b3Text(pad, pad + 40 * z + capPx(tsz(f.title, Math.round(60 * z)), f.title) * tlh(f.title, 1.06) + 10 * z, cw - pad * 2, f.line, Math.round(40 * z), { textAlign: "left", fontWeight: 600, color: B3.mute }); crd.append(ln); k.d.add(ln, "write-on", k.at + 0.35);
        const bw = Math.min(cw - pad * 2, 480 * z), bh = 108 * z, bx0 = pad, by0 = chh - pad - bh, btn = h("div", abs(bx0, by0, bw, bh, { borderRadius: "999px", background: B3.ink, overflow: "hidden" }));
        const lab = (txt, bg) => { const el = h("div", { position: "absolute", inset: "0", display: "flex", alignItems: "center", justifyContent: "center", background: bg, color: "#fff", fontWeight: 700, whiteSpace: "nowrap" }); el.append(b3Word(k, txt, Math.round(42 * z), {}, bw - 40 * z)); return el; };
        const l0 = lab(f.btn, "transparent"), l1 = lab(f.done || "", w.accent); btn.append(l0, l1); crd.append(btn);
        // the tick is drawn, not typed, so the done label stays one short phrase
        const tk = svg("svg", { viewBox: "0 0 24 24", width: Math.round(34 * z), height: Math.round(34 * z) }); tk.append(svg("path", { d: "M4 12.5 L9.5 18 L20 6.5", fill: "none", stroke: "#fff", "stroke-width": 3, "stroke-linecap": "round", "stroke-linejoin": "round" })); Object.assign(tk.style, { marginLeft: Math.round(12 * z) + "px", flex: "none" }); l1.append(tk);
        const bx = cx0 + bx0 + bw / 2, by = cy0 + by0 + bh / 2, tM = k.at + 0.55, tC = tM + 0.7;
        k.d.win(l0, k.at, tC + 0.08); k.d.win(l1, tC + 0.08); k.d.add(l1, "cut", tC + 0.08);
        const rip = h("div", abs(bx - bh / 2, by - bh / 2, bh, bh, { borderRadius: "50%", border: `${Math.max(3, Math.round(4 * z))}px solid ${w.accent}`, opacity: "0" })); scn.append(rip);
        const cs = Math.round(44 * z), cur = svg("svg", { viewBox: "0 0 22 32", width: cs, height: Math.round(cs * 1.45) }); cur.append(svg("path", { d: "M1 1 L1 25 L7 19.5 L11.5 30 L16 28 L11.5 17.5 L20 17.5 Z", fill: B3.ink, stroke: "#fff", "stroke-width": 1.6, "stroke-linejoin": "round" }));
        const cw2 = h("div", abs(0, 0, cs, cs * 1.45)); cw2.append(cur); scn.append(cw2); scn.style.transformOrigin = `${bx.toFixed(1)}px ${by.toFixed(1)}px`;
        const sx0 = cx0 + cw * 0.96, sy0 = cy0 + chh * 1.08;
        along(k, (t) => { const p = seg(t, tM, 0.65, "power3.inOut"), x = lerp(sx0, bx + bw * 0.43, p), y = lerp(sy0, by + bh * 0.08, p); cw2.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px)`; cw2.style.visibility = t >= tM - 0.05 ? "visible" : "hidden";
          const q = seg(t, tC - 0.06, 0.18, "none"); btn.style.transform = `scale(${(1 - 0.06 * Math.sin(Math.PI * q)).toFixed(4)})`; const r = clamp01((t - tC) / 0.5);
          rip.style.opacity = r > 0 && r < 1 ? (0.6 * (1 - r)).toFixed(3) : "0"; rip.style.transform = `scale(${(0.6 + 1.8 * r).toFixed(3)})`;
          scn.style.transform = `scale(${(1 + 0.22 * seg(t, tC - 0.15, 0.6, "power3.inOut")).toFixed(4)})`; }); } },

    "card-track": { name: "Cards slide past, one in focus", kind: "diagram", sfx: "tick", accent: B2,
      when: "A plan in parts (warm up, ball work, finish): white cards ride along a track on warm paper, one part in focus at a time, the others stepping back.",
      fill: { cards: [{ n: "01", t: "Warm up" }, { n: "02", t: "Ball work" }, { n: "03", t: "Finish" }] },
      fillMy: { cards: [{ n: "၀၁", t: "Warm up" }, { n: "၀၂", t: "ဘောနဲ့ ကျင့်" }, { n: "၀၃", t: "Finishing" }] },
      recipe: { pattern: "a track of cards, one in focus", from: "motionfab.app/gallery “Keynote-style product launch in one continuous shot” (pages slide in one continuous shot, no cuts)",
        timing: "the track cuts on 0 s with card 1 in focus · every 0.95–1.5 s (the window split evenly) the track slides one card left (0.45 s, power3.inOut) · the card in focus is full size and on top, its neighbours 82 %, tucked half behind it inside the frame with their words hidden (never a half-cut card at the edge), all from one position value (one writer) · the progress dots stretch to the card in focus · hold on the last",
        layers: "warm paper ground · the deck: white cards (red number, ink name), the one in focus on top · progress dots", type: "number display 800 ~64 px red, name display 800 ~54 px ink (Burmese ~2/3)",
        colour: "white cards, red numbers, ink names, grey dots with the active one red", variations: ["3 cards (default) or 4–5", "slide left (default) or up on 9:16", "a picture of the creator's clip on each card"] },
      build(b, f, k) { const w = k.w, c = b3Ground(b, k, "paper"), s = b3Safe(k), z = b3z(s), CD = (f.cards || []).slice(0, 5), n = Math.max(1, CD.length);
        const cw = Math.round(Math.min(s.w * 0.46, s.h * 0.62)), ch = Math.round(Math.min(s.h * 0.66, cw * 1.12)), off = cw * 0.56, cy = s.y + s.h * 0.45, cx = s.x + s.w / 2, pad = 38 * z;
        const g = Math.min(1.5, Math.max(0.95, (k.to - k.at - 0.9) / n)), tS = CD.map((_, i) => k.at + 0.35 + i * g), trk = h("div", abs(0, cy - ch / 2, k.W, ch)); c.append(trk); k.d.add(trk, "cut", k.at);
        const ins = [], cards = CD.map((it) => { const el = h("div", abs(0, 0, cw, ch, { background: B3.white, borderRadius: Math.round(34 * z) + "px", boxShadow: "0 20px 50px rgba(20,20,20,.1)", transformOrigin: "50% 50%" })), inn = h("div", abs(0, 0, cw, ch)); el.append(inn); ins.push(inn);
          inn.append(h("div", abs(pad, pad * 0.8, cw - pad * 2, null, { fontFamily: w.display, fontWeight: 800, fontSize: capPx(Math.round(64 * z), it.n) + "px", lineHeight: 1.2, color: w.accent, fontVariantNumeric: "tabular-nums" }), it.n));
          const nm = h("div", abs(pad, ch - pad - capPx(tsz(it.t, Math.round(54 * z)), it.t) * tlh(it.t, 1.06), cw - pad * 2, null, { whiteSpace: "nowrap", fontFamily: w.display, fontWeight: 800, color: B3.ink, letterSpacing: isMy(it.t) ? "0" : "-.02em" }));
          nm.append(b3Word(k, it.t, Math.round(54 * z), {}, cw - pad * 2)); inn.append(nm); trk.append(el); return el; });
        const dr = Math.round(10 * z), dotsY = cy + ch / 2 + 34 * z, dts = CD.map(() => { const d = h("div", abs(0, dotsY, dr * 2, dr * 2, { borderRadius: "99px", background: "rgba(20,20,20,.18)" })); c.append(d); return d; });
        along(k, (t) => { let pos = 0; for (let i = 1; i < n; i++) pos += seg(t, tS[i], 0.45, "power3.inOut");
          // a deck: the card in focus on top, its neighbours tucked half behind it (inside the frame, words hidden), the rest gone
          cards.forEach((el, i) => { const a = Math.abs(i - pos), dd = Math.min(1, a), sd = Math.max(-1.4, Math.min(1.4, i - pos)); el.style.left = (cx - cw / 2 + sd * off).toFixed(1) + "px"; el.style.transform = `scale(${(1 - 0.18 * dd).toFixed(4)})`;
            el.style.opacity = Math.max(0, 1 - 0.45 * dd - 1.2 * Math.max(0, a - 1)).toFixed(3); el.style.zIndex = String(50 - Math.round(a * 10)); ins[i].style.opacity = Math.max(0, 1 - 1.6 * dd).toFixed(3); });
          let x = cx - (n * dr * 2 + (n - 1) * dr * 1.4 + dr * 2.4) / 2; dts.forEach((d, i) => { const a = Math.max(0, 1 - Math.abs(i - pos)), wd = dr * 2 + dr * 2.4 * a; d.style.left = x.toFixed(1) + "px"; d.style.width = wd.toFixed(1) + "px"; d.style.background = a > 0.5 ? w.accent : "rgba(20,20,20,.18)"; x += wd + dr * 1.4; }); }); } },

    // ---- Paint: bold words on red brush swashes, the creator's clips painted in (motionfab "Quick light-mode art video for a brand")
    "paint-word": { name: "A paint stroke, a bold word", kind: "title", sfx: "paper", accent: B2,
      when: "One word to stamp, over your take or on paper: a fat red brush stroke swipes across and the word lands on the paint, a small ink stroke under it.",
      fill: { word: "KEEP GOING" },
      fillMy: { word: "ဆက်လုပ်" },
      recipe: { pattern: "a brush swash, the word on the paint", from: "motionfab.app/gallery “Quick light-mode art video for a brand” (hand-drawn paint strokes, one word per beat in large bold type)",
        timing: "the swash paints on left to right 0 s (0.32 s, power2.out) · the word cuts on halfway through the stroke 0.16 s, so it lands on wet paint · a thin second stroke paints under it 0.5 s (0.25 s) · hold",
        layers: "over the take (a band zone) or warm paper · the swash: a filled stroke that presses, swells and tapers, ragged edges, dry-brush streaks · the word · the small under-stroke", type: "word display 800 caps ~110 px (Burmese 74); the swash is cut to the word (its measured width + a brush end each side)",
        colour: "red swash, white word, an ink (or white over the take) under-stroke", variations: ["over the take in the band above the head (default) or on paper", "red (default) or ink swash", "a slight tilt on each word"] },
      build(b, f, k) { const w = k.w, tone = f.ground || (k.H < k.W * 0.45 ? "none" : "paper"), c = b3Ground(b, k, tone), s = b3Safe(k), my = isMy(f.word);
        const base = Math.round(Math.min(s.h * 0.55, s.w * 0.12)), fs = capPx(tsz(f.word, base), f.word), th = fs * (my ? 1.7 : 1.45), len = Math.min(s.w * 0.92, Math.max(s.w * 0.42, b3Wid(my ? f.word : String(f.word).toUpperCase(), fs, w.display) * 1.08 + th * 1.3)), x = s.x + (s.w - len) / 2, y = s.y + s.h * (tone === "none" ? 0.5 : 0.45);
        const sw = b3Swash(x, y, len, th, hash(f.word) % 97, w.accent); if (tone === "none") sw.box.style.filter = "drop-shadow(0 10px 24px rgba(0,0,0,.35))"; c.append(sw.box); k.d.fn(k.at, 0.32, "power2.out", sw.reveal);
        const row = h("div", abs(x, y - th / 2, len, th, { display: "flex", alignItems: "center", justifyContent: "center", transform: "rotate(-2deg)" })); row.append(b3Word(k, f.word, base, { fontFamily: w.display, fontWeight: 800, color: "#fff", textTransform: "uppercase", letterSpacing: my ? "0" : "-.02em" }, len * 0.84));
        c.append(row); k.d.win(row, k.at + 0.16); k.d.add(row, "cut", k.at + 0.16);
        const u = b3Swash(x + len * 0.52, y + th * 0.62, len * 0.4, th * 0.16, 7, tone === "none" ? "#ffffff" : B3.ink); c.append(u.box); k.d.fn(k.at + 0.5, 0.25, "power2.out", u.reveal); } },

    "paint-beats": { name: "One painted word per beat", kind: "title", sfx: "paper", accent: B2,
      when: "A three-word line on the music (wake up, train, repeat): each word gets its own brush stroke, red then ink then red, one at a time, each held long enough to read.",
      fill: { words: ["WAKE UP", "TRAIN", "REPEAT"] },
      fillMy: { words: ["အိပ်ရာထ", "လေ့ကျင့်", "ပြန်လုပ်"] },
      recipe: { pattern: "one word per beat, a new swash each", from: "motionfab.app/gallery “Quick light-mode art video for a brand” (one word per beat, bold type, a fast hand-painted change between them)",
        timing: "every 1.0–1.6 s (the window split evenly) a new swash paints on (0.28 s, power2.out) at a slightly different angle and the word cuts on halfway through it; the old word and swash go on the same frame · the last word holds",
        layers: "warm paper (or over the take in a band) · one swash + one word at a time", type: "words display 800 caps ~110 px (Burmese 74); each swash cut to its own word",
        colour: "swashes alternate red and ink, words white", variations: ["3 words (default) or 2–4", "alternate colours (default) or all red", "over the take above the head"] },
      build(b, f, k) { const w = k.w, tone = f.ground || (k.H < k.W * 0.45 ? "none" : "paper"), c = b3Ground(b, k, tone), s = b3Safe(k), WD = (f.words || []).slice(0, 4), n = Math.max(1, WD.length);
        const g = Math.min(1.6, Math.max(1.0, (k.to - k.at - 0.6) / n)), L = s.w * 0.9, y = s.y + s.h * (tone === "none" ? 0.5 : 0.45), tilt = [-3, 2, -1.5, 2.5];
        WD.forEach((word, i) => { const t0 = k.at + i * g, t1 = i < n - 1 ? k.at + (i + 1) * g : null, base = Math.round(Math.min(s.h * 0.55, s.w * 0.12)), wm = isMy(word), fs = capPx(tsz(word, base), word), th = fs * (wm ? 1.7 : 1.45), len = Math.min(L, Math.max(s.w * 0.42, b3Wid(wm ? word : String(word).toUpperCase(), fs, w.display) * 1.08 + th * 1.3)), x = s.x + (s.w - len) / 2;
          const hold = h("div", abs(0, 0, k.W, k.H, { transform: `rotate(${tilt[i % 4]}deg)`, transformOrigin: `${(x + len / 2).toFixed(0)}px ${y.toFixed(0)}px` })), sw = b3Swash(x, y, len, th, i * 31 + 5, i % 2 ? B3.ink : w.accent);
          hold.append(sw.box); k.d.fn(t0, 0.28, "power2.out", sw.reveal);
          const row = h("div", abs(x, y - th / 2, len, th, { display: "flex", alignItems: "center", justifyContent: "center" })); row.append(b3Word(k, word, base, { fontFamily: w.display, fontWeight: 800, color: "#fff", textTransform: "uppercase", letterSpacing: isMy(word) ? "0" : "-.02em" }, len * 0.84));
          hold.append(row); c.append(hold); along(k, (t) => { hold.style.display = t >= t0 && (t1 == null || t < t1) ? "" : "none"; }); k.d.win(row, t0 + 0.14, t1); k.d.add(row, "cut", t0 + 0.14); }); } },

    "ray-burst": { name: "Your mark bursts into your clips", kind: "number", sfx: "pop", accent: B2,
      when: "A result with faces behind it (12 players made the squad): a red mark spins in with the number, rays shoot out and eight of your own clips land at their ends.",
      fill: { n: "12", sub: "Players made the squad this season", clips: [] },
      fillMy: { n: "၁၂", sub: "ဒီ season မှာ squad ထဲ ရောက်သွားခဲ့တဲ့ ကစားသမား", clips: [] },
      recipe: { pattern: "mark → rays → your clips at the ends", from: "motionfab.app/gallery “Quick light-mode art video for a brand” (the brand mark spins and bursts into rays, small photos pop at the ray ends)",
        timing: "the red mark spins in with its number 0 s (0.45 s, power3.out: from a quarter turn and nothing to full size) · eight rays draw out 0.42 s (0.28 s, power2.out) · the eight clip tiles focus in at the ray ends 0.55 s (0.04 s apart, 0.28 s for the group) · the sub line writes on 1.05 s · hold",
        layers: "warm paper ground · ink rays · eight round tiles of the creator's own clips (fill.clips [{src, from}], else the app's day clips) with a white edge · red mark + number · sub line", type: "number display 800 ≈ 0.9 × the mark radius, capped 110 px (Burmese 74), sub 44 px Geist 650 ink (wraps, balanced)",
        colour: "red mark, white number, ink rays, the clips in their own colour (never regraded)", variations: ["8 tiles (default) or 6", "number in the mark (default) or the creator's logo", "dark ground"] },
      build(b, f, k) { const w = k.w, c = b3Ground(b, k, "paper"), s = b3Safe(k), z = b3z(s), R1 = Math.min(s.w, s.h * 0.8) * 0.4, T = R1 * 0.22, R0 = R1 * 0.44, ccx = s.x + s.w / 2, ccy = s.y + s.h * 0.42;
        const lay = layer(k.W, k.H); c.append(lay); const AN = Array.from({ length: 8 }, (_, i) => (i / 8) * Math.PI * 2 - Math.PI / 2 + Math.PI / 8);
        const rays = AN.map((a) => { const l = svg("line", { x1: (ccx + Math.cos(a) * R0 * 1.14).toFixed(1), y1: (ccy + Math.sin(a) * R0 * 1.14).toFixed(1), x2: (ccx + Math.cos(a) * (R1 - T * 1.15)).toFixed(1), y2: (ccy + Math.sin(a) * (R1 - T * 1.15)).toFixed(1), stroke: B3.ink, "stroke-width": Math.max(3, Math.round(4 * z)), "stroke-linecap": "round", pathLength: 1, "stroke-dasharray": 1, "stroke-dashoffset": 1 }); lay.append(l); return l; });
        k.d.fn(k.at + 0.42, 0.28, "power2.out", (p) => rays.forEach((l) => l.setAttribute("stroke-dashoffset", (1 - p).toFixed(4))));
        AN.forEach((a, i) => { const tl = h("div", abs(ccx + Math.cos(a) * R1 - T, ccy + Math.sin(a) * R1 - T, T * 2, T * 2, { borderRadius: "50%", overflow: "hidden", border: `${Math.max(3, Math.round(5 * z))}px solid #fff`, boxShadow: "0 8px 20px rgba(20,20,20,.16)", background: "#d8d2c8" }));
          tl.append(b3Clip((f.clips || [])[i], i, k)); c.append(tl); k.d.add(tl, "focus-in", k.at + 0.55 + i * 0.04); });
        const mk = h("div", abs(ccx - R0, ccy - R0, R0 * 2, R0 * 2)), inr = h("div", abs(0, 0, R0 * 2, R0 * 2, { borderRadius: "50%", background: w.accent, display: "flex", alignItems: "center", justifyContent: "center", color: "#fff", fontFamily: w.display, fontWeight: 800, letterSpacing: isMy(f.n) ? "0" : "-.04em" }));
        inr.append(b3Word(k, f.n, Math.round(R0 * 0.9), {}, R0 * 1.6)); mk.append(inr); c.append(mk); k.d.add(mk, "cut", k.at);
        k.d.fn(k.at, 0.45, "power3.out", (p) => { inr.style.transform = `rotate(${(-90 * (1 - p)).toFixed(2)}deg) scale(${p.toFixed(4)})`; });
        if (f.sub) { const sb = b3Text(s.x + s.w * 0.06, ccy + R1 + T + 22 * z, s.w * 0.88, f.sub, Math.round(44 * z), { fontFamily: w.font, fontWeight: 650, color: B3.ink }); c.append(sb); k.d.add(sb, "write-on", k.at + 1.05); } } },

    "paint-reveal": { name: "Your clip, painted in", kind: "photo", sfx: "paper", accent: B2,
      when: "Showing a moment from your day (a session, a client, a place): a red brush paints across the frame in three strokes and your clip appears where it has been, then its name lands on a red stroke.",
      fill: { label: "Saturday session", clip: null },
      fillMy: { label: "စနေနေ့ session", clip: null },
      recipe: { pattern: "the brush paints the picture in", from: "motionfab.app/gallery “Quick light-mode art video for a brand” (bold light-mode art: hand-drawn paint strokes over photos)",
        timing: "the frame is empty paper 0 s · the brush paints three rows 0.15 s (0.34 s a row, power1.inOut; left → right, right → left, left → right) and the clip shows wherever it has passed, a red brush head on the wet edge · a red swash paints under the corner 1.2 s (0.3 s) and the name cuts on it 1.32 s · hold (the clip keeps playing, never regraded)",
        layers: "warm paper ground · the creator's clip (fill.clip {src, from}, else the app's day clip) clipped to the painted rows · the brush head · the name swash + name", type: "name display 800 ~60 px white (Burmese ~2/3), the swash cut to the name",
        colour: "the clip in its own colour, a red brush head and name swash", variations: ["3 rows (default) or 2", "a picture or a screenshot instead of a clip", "dark ground"] },
      build(b, f, k) { const w = k.w, c = b3Ground(b, k, "paper"), s = b3Safe(k), z = b3z(s), fw = Math.round(Math.min(s.w * 0.86, s.h * 1.15)), fh = Math.round(Math.min(s.h * 0.72, fw * 0.66)), fx = s.x + (s.w - fw) / 2, fy = s.y + s.h * 0.08, RW = 3, rh = fh / RW, tP = k.at + 0.15, rd = 0.34;
        const fr = h("div", abs(fx, fy, fw, fh, { overflow: "hidden", borderRadius: Math.round(14 * z) + "px", clipPath: "polygon(0 0, 0 0, 0 0)" })); fr.append(b3Clip(f.clip, 3, k)); c.append(fr); k.d.add(fr, "cut", k.at);
        const brush = h("div", abs(0, 0, rh * 0.5, rh * 1.12, { borderRadius: "48%", background: w.accent, visibility: "hidden" })); c.append(brush);
        along(k, (t) => { const r = Math.min(RW - 1, Math.max(0, Math.floor((t - tP) / rd))), u = seg(t, tP + r * rd, rd, "power1.inOut"), done = t >= tP + RW * rd;
          if (t < tP) { fr.style.clipPath = "polygon(0 0, 0 0, 0 0)"; brush.style.visibility = "hidden"; return; }
          if (done) { fr.style.clipPath = "none"; brush.style.visibility = "hidden"; return; }
          const lr = r % 2 === 0, x = lr ? u * fw : fw - u * fw, y0 = r * rh, y1 = (r + 1) * rh + 1, px = (q) => q.map((v) => v.toFixed(1) + "px").join(" ");
          const pts = lr ? [[0, 0], [fw, 0], [fw, y0], [x, y0], [x, y1], [0, y1]] : [[0, 0], [fw, 0], [fw, y1], [x, y1], [x, y0], [0, y0]];
          fr.style.clipPath = `polygon(${pts.map(px).join(", ")})`; brush.style.visibility = "visible"; brush.style.left = (fx + x - rh * 0.25).toFixed(1) + "px"; brush.style.top = (fy + y0 + rh * 0.5 - rh * 0.56).toFixed(1) + "px"; });
        const lm = isMy(f.label), nf = capPx(tsz(f.label, Math.round(60 * z)), f.label), th = nf * (lm ? 1.7 : 1.45), len = Math.min(fw * 0.8, b3Wid(f.label, nf, w.display) * 1.08 + th * 1.3), sx = fx - 10 * z, sy = fy + fh;
        const sw = b3Swash(sx, sy, len, th, 23, w.accent); c.append(sw.box); k.d.fn(k.at + 1.2, 0.3, "power2.out", sw.reveal);
        const row = h("div", abs(sx, sy - th / 2, len, th, { display: "flex", alignItems: "center", justifyContent: "center" })); row.append(b3Word(k, f.label, Math.round(60 * z), { fontFamily: w.display, fontWeight: 800, color: "#fff", letterSpacing: lm ? "0" : "-.01em" }, len * 0.9));
        c.append(row); k.d.win(row, k.at + 1.32); k.d.add(row, "cut", k.at + 1.32); } },

    "paint-circle": { name: "A painted ring round the number", kind: "number", sfx: "none", accent: B2,
      when: "The one number to remember: it comes into focus big and black on paper, a red brush ring is painted round it by hand, and what it counts writes on under it.",
      fill: { value: "21", label: "Days to build the habit" },
      fillMy: { value: "၂၁", label: "အကျင့်ဖြစ်လာဖို့ လိုတဲ့ ရက်" },
      recipe: { pattern: "number → a hand-painted ring → its label", from: "motionfab.app/gallery “Quick light-mode art video for a brand” (bold black type, a bright hand-painted mark over it)",
        timing: "the number focuses in 0 s (0.45 s, in place) · the ring is painted round it 0.35 s (0.55 s, power2.inOut; a bit more than one turn, so the ends cross like a real brush) · a thinner second stroke follows the first · the label writes on 0.95 s · hold",
        layers: "warm paper ground · number · two red ring strokes (a wide one + a thin offset one for the brush edge) · label", type: "number display 800 ~150 px capped 110 (Burmese 74), label 46 px Geist 650 ink",
        colour: "ink number and label, red ring", variations: ["a ring (default), an underline or a tick", "on paper (default) or over the take", "two numbers, the old one crossed out"] },
      build(b, f, k) { const w = k.w, c = b3Ground(b, k, "paper"), s = b3Safe(k), z = b3z(s), fs = capPx(tsz(f.value, Math.round(150 * z)), f.value), ncy = s.y + s.h * 0.42, ccx = s.x + s.w / 2;
        const nb = b3Row(s.x, ncy - (fs * tlh(f.value, 1.06)) / 2, s.w, { fontFamily: w.display, fontWeight: 800, color: B3.ink, letterSpacing: isMy(f.value) ? "0" : "-.04em" }); nb.append(b3Word(k, f.value, Math.round(150 * z), {}, s.w * 0.7)); c.append(nb); k.d.add(nb, "focus-in", k.at);
        const rx = Math.min(s.w * 0.42, fs * 0.34 * String(f.value).length + fs * 0.8), ry = Math.min(s.h * 0.3, fs * 0.92), lay = layer(k.W, k.H); c.append(lay);
        const ring = (sc, off) => smoothPath(Array.from({ length: 44 }, (_, i) => { const u = i / 43, a = -2.1 + u * Math.PI * 2 * 1.12, gr = 1 + 0.07 * u; return [ccx + Math.cos(a) * rx * gr * sc * (1 + 0.035 * Math.sin(3 * a + off)), ncy + Math.sin(a) * ry * gr * sc * (1 + 0.05 * Math.cos(2 * a + off))]; }));
        const r1 = svg("path", { d: ring(1, 0), fill: "none", stroke: w.accent, "stroke-width": Math.max(8, Math.round(13 * z)), "stroke-linecap": "round", pathLength: 1, "stroke-dasharray": 1, "stroke-dashoffset": 1 }),
          r2 = svg("path", { d: ring(1.04, 1.3), fill: "none", stroke: w.accent, "stroke-width": Math.max(3, Math.round(4 * z)), "stroke-linecap": "round", opacity: 0.7, pathLength: 1, "stroke-dasharray": 1, "stroke-dashoffset": 1 }); lay.append(r1, r2);
        k.d.fn(k.at + 0.35, 0.55, "power2.inOut", (p) => r1.setAttribute("stroke-dashoffset", (1 - p).toFixed(4))); k.d.fn(k.at + 0.45, 0.55, "power2.inOut", (p) => r2.setAttribute("stroke-dashoffset", (1 - p).toFixed(4)));
        const lb = b3Row(s.x, ncy + ry * 1.12 + 26 * z, s.w, { fontFamily: w.font, fontWeight: 650, color: B3.ink }); lb.append(b3Word(k, f.label, Math.round(46 * z), {}, s.w * 0.9)); c.append(lb); k.d.add(lb, "write-on", k.at + 0.95); } },
  });

  // ==== DEPTH PIECES (2026-11-08, research/engine-motion-port-2026-11-07.md §4 / §5.9; the owner: "study their motion and copy them") ======
  // His sample's graphics rebuilt on the depth-dark world: BIG (≥ 75 % of the frame width), one kind of item, short labels on his type
  // scale (28 / 36 / 48, weight 500–600, 700 only on numbers), a focus pull on the cut, then each part lands on the word that names it
  // and STAYS (lit tiles add up). The client's accent is the accent; glows come from GLOW and are skipped on a light world.
  const TY = (w) => w.type || { label: 28, item: 36, title: 48, caption: 46, hero: 96, serif: 170, wLabel: 500, wTitle: 600, wNum: 700, track: "-0.035em" };
  const RD = (w) => w.r || { panel: 30, tile: 22, thumb: 12, input: 14, chip: 999, chest: 34 };
  /** tiles, rows, inputs: the world's card fill, unless a vibe re-coloured the cards */
  const CF = (w) => (w.cardFill && w.card !== w.cardFill ? w.card : w.cardFill || w.card);
  const LBL = (w) => w.label || w.muted;
  /** the big window / panel behind the head (DE:136 .panel): r 30, hairline, the big soft shadow */
  const dpanel = (w, s) => ({ background: PNL(w), border: `2px solid ${w.line}`, borderRadius: RD(w).panel + "px", boxShadow: w.shadow, color: w.text, fontFamily: w.font, overflow: "hidden", ...s });
  /** missing pictures / icons, listed for the owner (study §1.12: "a missing image becomes a dark tile, listed in placeholders"); a build can
   *  write AuraKit.placeholders() to work/placeholders.json */
  const PH = new Map();
  /** a real app icon (fill item { src, name }); a missing one is a dark tile with its initial, never a beige stand-in */
  const appIcon = (w, it, s, piece, i) => {
    it = it || {}; const r = Math.round(s * 0.24), nm = String(it.name || it.app || "").trim();
    if (it.src) return h("div", { flex: "none", width: s + "px", height: s + "px", borderRadius: r + "px", background: `center/cover url("${it.src}")`, boxShadow: "0 8px 22px rgba(0,0,0,.45)" });
    PH.set(piece + "#" + i, { piece, slot: i, name: nm });
    return h("div", { flex: "none", width: s + "px", height: s + "px", borderRadius: r + "px", background: oldLook(w) && w.look !== "paper" ? TONES[i % TONES.length] : lightWorld(w) ? "linear-gradient(135deg,#ebe6df,#d9d3ca)" : "linear-gradient(135deg,#2a2a2a,#1b1b1b)",
      border: `2px solid ${w.line}`, boxSizing: "border-box", display: "grid", placeItems: "center", fontFamily: w.font, fontWeight: 600, fontSize: (s >= 150 ? TY(w).title : s >= 80 ? TY(w).item : TY(w).label) + "px", color: w.textSoft || w.text }, isMy(nm) ? "•" : (nm[0] || "•").toUpperCase());
  };
  /** LIGHT-UP (AM preset "light-up", study §6): on its word, 0.25 s power3.out, the hairline goes accent and the GLOW halo comes on,
   *  then it STAYS lit. kind "card" (tiles, rows, windows: never scales), "icon" (drop-shadow halo + light-pop), "chip" (a small item
   *  fills accent + light-pop). o.group: items of one build share a group, so RULES.glowGroup counts them as one glow. */
  function lightUp(k, el, at, o) {
    o = o || {}; const w = k.w, kind = o.kind || "card", light = lightWorld(w), dur = (M.PRESETS["light-up"] || {}).dur || 0.25, sh = o.shadow || w.shadowSm || "0 18px 50px rgba(0,0,0,.55)";
    el.dataset.glow = o.group || "1"; k.d.add(el, "light-up", at, { group: o.group || null });
    const g = kind === "card" ? GLOW.card(w) : kind === "chip" ? GLOW.chip(w) : GLOW.icon(w);
    k.d.fn(at, dur, (M.PRESETS["light-up"] || {}).ease || "power3.out", (p) => {
      if (kind === "card") {
        el.style.borderColor = p <= 0.001 ? o.base || w.line : p >= 0.999 ? w.accent : rgba(w.accent, 0.25 + 0.75 * p);
        el.style.boxShadow = p <= 0.001 || light ? sh : p >= 0.999 ? g.boxShadow : `0 0 46px ${rgba(w.accent, 0.5 * p)}, inset 0 0 22px ${rgba(w.accent, 0.16 * p)}, ${sh}`;
      } else if (kind === "chip") {
        el.style.background = p < 0.5 ? o.bg || CF(w) : g.background; el.style.color = p < 0.5 ? o.fg || w.text : g.color;
        el.style.boxShadow = p <= 0.001 || light ? "none" : `0 0 60px ${rgba(w.accent, 0.9 * p)}`;
      } else el.style.filter = p <= 0.001 || light ? "none" : p >= 0.999 ? g.filter : `drop-shadow(0 0 34px ${rgba(w.accent, 0.75 * p)})`;
    });
    if (kind !== "card" && !o.noPop) k.d.add(el, "light-pop", at, { group: o.group || null });
  }
  /** pseudo-random but fixed bar heights for a waveform (louder in the middle, like a voice) */
  const waveH = (n, seed) => Array.from({ length: n }, (_, i) => { const env = Math.sin(Math.PI * (i + 0.5) / n); return 0.28 + 0.72 * env * (0.55 + 0.45 * rnd(i, seed || 4)); });

  Object.assign(P, {
    "tile-grid": { name: "Tiles that light in turn", kind: "diagram", sfx: "pop", shelf: "coaches",
      when: "Parts / kinds / steps of one idea said in a row (optimisation, work, creation, development): 4 or 6 tiles, each a real icon + one word, lighting on the word that names it and staying lit.",
      fill: { items: [{ name: "Optimization" }, { name: "Work" }, { name: "Creation" }, { name: "Development" }] },
      fillMy: { items: [{ name: "Optimization" }, { name: "အလုပ်" }, { name: "Content" }, { name: "Development" }] },
      recipe: { pattern: "2×2 tiles lighting in turn", from: "the engine sample s5 (study §4): dark tiles 428 × 320, gap 20, icon 92 + label 36 / 500",
        timing: "the grid focus-pulls in on the cut (0.5 s, settled 0.3 s) · holds · each tile lights on its word (light-up 0.25 s, ~0.1 s visible) and stays lit · first light 1–2 s after the grid lands",
        layers: "the grid · per tile: real app icon (dark placeholder if missing) + one word", type: "label 36 / 500 (Burmese ~2/3)", colour: "#1A1A1A tiles, 2 px hairline, r 22; lit = 3 px accent border + 46 px halo (GLOW.card)", variations: ["n = 4 (2 × 2) or 6 (3 × 2)", "behind the head, in the half split or full screen"] },
      build(b, f, k) { const w = k.w, it = (f.items || []).slice(0, 6), n = it.length || 1, cols = n > 4 ? 3 : 2, rows = Math.ceil(n / cols), gap = 20;
        const gw = Math.round(k.W * 0.952), tw = (gw - (cols - 1) * gap) / cols, th = Math.min((k.H - (rows - 1) * gap) / rows, tw * (cols === 2 ? 0.75 : 0.95)), gh = rows * th + (rows - 1) * gap;
        const grid = h("div", abs((k.W - gw) / 2, (k.H - gh) / 2, gw, gh, {})); b.append(grid); k.d.add(grid, "focus-in", k.at);
        const ic = Math.min(92, Math.round(th * 0.36));
        it.forEach((x, i) => { const el = h("div", abs((i % cols) * (tw + gap), Math.floor(i / cols) * (th + gap), tw, th, { background: CF(w), border: `3px solid ${w.line}`, borderRadius: RD(w).tile + "px", boxShadow: w.shadowSm || w.shadow,
            display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", gap: Math.round(th * 0.08) + "px", padding: "0 18px", color: w.text, fontFamily: w.font }));
          el.append(appIcon(w, x, ic, "tile-grid", i), h("div", { fontWeight: TY(w).wLabel || 500, fontSize: tsz(x.name, TY(w).item) + "px", lineHeight: tlh(x.name, 1.15), letterSpacing: isMy(x.name) ? "0" : TY(w).track, textAlign: "center", whiteSpace: "nowrap" }, x.name || ""));
          grid.append(el); lightUp(k, el, when(k, f, i, 0.5, 1.2), { group: "tile-grid" }); }); } },

    "cta-pill": { name: "Chest card with a button", kind: "cta", sfx: "tap", shelf: "brands",
      when: "The verdict and the ask at the end (\"it's worth it, check it out\"): the app's card on the chest, a green ✓, and a button that presses itself.",
      fill: { name: "AURAi", verdict: "Worth it", button: "Check it out" },
      fillMy: { name: "AURAi", verdict: "တန်တယ်", button: "ကြည့်လိုက်ပါ" },
      recipe: { pattern: "chest glass pill + self-pressing button", from: "the engine sample s9 (study §4): glass r 34, 780 × ~190 at y 1270–1500, icon 92, name, ✓ in green, a white pill button",
        timing: "the pill focus-pulls in on the cut (settled ~0.33 s) · the ✓ line cuts on 0.35 s later · the button presses itself on its word (0.14 s dip to 96 %, a flash, back)",
        layers: "glass pill · real icon · name + ✓ verdict · white button", type: "name 48 / 600, verdict 28 / 600 green, button 28 / 600 on white (Burmese ~2/3)", colour: "glass (white 10 %, blur 32, hairline 14 %); green #2FA65A only for the ✓; no glow", variations: ["no button: the verdict alone", "the button label from the CTA line"] },
      build(b, f, k) { const w = k.w, H = Math.min(k.H, 200), y = (k.H - H) / 2, gl = h("div", abs(0, y, k.W, H, glass(w, { background: lightWorld(w) ? w.glass : "rgba(16,16,16,.62)", borderRadius: RD(w).chest + "px", display: "flex", alignItems: "center", gap: "26px", padding: "0 30px", fontFamily: w.font })));
        const txt = h("div", { flex: "1", minWidth: "0", display: "flex", flexDirection: "column", gap: "6px" }), ok = h("div", { color: w.good || "#2FA65A", fontWeight: 600, fontSize: tsz(f.verdict, TY(w).label) + "px", lineHeight: tlh(f.verdict, 1.2), whiteSpace: "nowrap" }, "✓ " + (f.verdict || ""));
        txt.append(h("div", { fontWeight: TY(w).wTitle || 600, fontSize: tsz(f.name, TY(w).title) + "px", lineHeight: tlh(f.name, 1.1), letterSpacing: isMy(f.name) ? "0" : TY(w).track, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }, f.name || ""), ok);
        gl.append(appIcon(w, f.icon || { name: f.name }, 92, "cta-pill", 0), txt);
        let btn = null; if (f.button) { btn = h("div", { flex: "none", padding: "0 30px", height: "72px", display: "grid", placeItems: "center", borderRadius: "999px", background: lightWorld(w) ? w.text : "#ffffff", color: lightWorld(w) ? w.card : "#111111", fontWeight: 600, fontSize: tsz(f.button, TY(w).label) + "px", whiteSpace: "nowrap", transformOrigin: "50% 50%" }, f.button); gl.append(btn); }
        b.append(gl); k.d.add(gl, "focus-in", k.at); k.d.add(ok, "cut", k.at + 0.35);
        if (btn) { const tp = when(k, f, 0, 0.5, 1.1); k.d.fn(tp, 0.3, "none", (p) => { const dip = p <= 0 || p >= 1 ? 1 : p < 0.45 ? 1 - 0.04 * (p / 0.45) : 0.96 + 0.04 * ((p - 0.45) / 0.55); btn.style.transform = `scale(${dip.toFixed(4)})`; btn.style.filter = p > 0 && p < 0.5 ? "brightness(.86)" : "none"; }); } } },

    "progress-window": { name: "App window: link → progress", kind: "ui", sfx: "data", shelf: "process",
      when: "An app doing its job (downloading, exporting, uploading): its window behind the head with a link field, a thumbnail and a bar filling. No percentage.",
      fill: { app: "Downie", field: "Paste a video link", status: "Downloading video…" },
      fillMy: { app: "Downie", field: "Video link ကို paste လုပ်ပါ", status: "Video ဒေါင်းနေပါတယ်…" },
      recipe: { pattern: "app window with a progress bar", from: "the engine sample s7 (study §4): window 860 wide r 30, header icon + name, input row, thumbnail 220 × 120, a 16 px accent bar over the status line",
        timing: "the window focus-pulls in on the cut · the link types in on its word · the thumbnail cuts on · the bar fills over the rest of the block (power2.inOut), no number",
        layers: "window · header (icon + name, hairline) · input row · thumbnail · status label · 16 px bar on #2A2522", type: "name 36 / 600, field + status 28 / 500 grey", colour: "#0F0F0F window, #1A1A1A field + thumbnail, accent fill only on the bar; no glow", variations: ["fill.src = a real thumbnail", "export / upload wording"] },
      build(b, f, k) { const w = k.w, ww = Math.min(k.W, 860 * Math.max(1, k.W / 920)), wh = Math.min(k.H, 408) /* header + field + thumbnail row + pad: no dead panel */, x0 = (k.W - ww) / 2, y0 = (k.H - wh) / 2, pad = 40;
        const win = h("div", abs(x0, y0, ww, wh, dpanel(w))); b.append(win);
        const hd = h("div", abs(0, 0, ww, 92, { display: "flex", alignItems: "center", gap: "18px", padding: `0 ${pad}px`, borderBottom: `2px solid ${w.hairBar || w.line}` }));
        hd.append(appIcon(w, f.icon || { name: f.app }, 48, "progress-window", 0), h("div", { fontWeight: 600, fontSize: tsz(f.app, TY(w).item) + "px", letterSpacing: isMy(f.app) ? "0" : TY(w).track, whiteSpace: "nowrap" }, f.app || ""));
        const field = h("div", abs(pad, 128, ww - pad * 2, 84, { background: CF(w), borderRadius: RD(w).input + "px", border: `2px solid ${w.line}`, display: "flex", alignItems: "center", padding: "0 26px", color: LBL(w), fontWeight: 500, fontSize: tsz(f.field, TY(w).label) + "px", whiteSpace: "nowrap", overflow: "hidden" }));
        const ftx = h("span", null, ""); field.append(ftx);
        const th = h("div", abs(pad, 244, 220, 124, { borderRadius: RD(w).thumb + "px", overflow: "hidden", background: f.src ? `center/cover url("${f.src}")` : CF(w), border: `2px solid ${w.line}` }));
        const st = h("div", abs(pad + 248, 262, ww - pad * 2 - 248, null, { color: LBL(w), fontWeight: 500, fontSize: tsz(f.status, TY(w).label) + "px", lineHeight: tlh(f.status, 1.25), whiteSpace: "nowrap" }), f.status || "");
        const track = h("div", abs(pad + 248, 326, ww - pad * 2 - 248, 16, { borderRadius: "8px", background: w.barTrack || w.faint, overflow: "hidden" })), bar = h("div", { width: "0%", height: "100%", borderRadius: "8px", background: w.accent });
        track.append(bar); win.append(hd, field, th, st, track); k.d.add(win, "focus-in", k.at);
        const tType = when(k, f, 0, 0.5, 0.7); k.d.type(ftx, f.field || "", tType, 40); k.d.add(th, "cut", tType + 0.5); k.d.add(st, "cut", tType + 0.5);
        const tb = tType + 0.6; k.d.fn(tb, Math.max(0.8, k.to - tb - 0.3), "power2.inOut", (p) => { bar.style.width = (p * 100).toFixed(2) + "%"; }); } },

    "waveform-bars": { name: "Before / after bars + waveform", kind: "number", sfx: "slide", shelf: "numbers",
      when: "Something got smaller / bigger (a file, a cost, a time) and then turned into something (an MP3, a clip): a before bar, a shorter after bar at the real ratio, then a green waveform on the word.",
      fill: { app: "Compresto", before: "Before", after: "After", ratio: 0.38, wave: "MP3" },
      fillMy: { app: "Compresto", before: "အရင်", after: "အခု", ratio: 0.38, wave: "MP3" },
      recipe: { pattern: "before / after bars, then a waveform", from: "the engine sample s8 (study §4): bars 840 wide, 48 px tall, r 8; ~24 green waveform bars 8 px wide, left-to-right over 0.6 s",
        timing: "header + bars focus-pull in on the cut · the after fill grows to its ratio on its word (0.6 s power3.out) · the waveform starts on its word, each bar scaling up left to right over 0.6 s total",
        layers: "header (icon + name) · Before label + full bar · After label + track with the accent fill · waveform + its label", type: "name 48 / 600, labels 28 / 500 grey, wave label 48 / 600 green", colour: "before bar #807A76 on the glow ground, accent after fill, green #2FA65A waveform (meaning: a win); no glow", variations: ["no waveform (bars only)", "ratio from the real numbers"] },
      ground: "bottom",
      build(b, f, k) { const w = k.w, bw = Math.min(k.W, 840 * Math.max(1, k.W / 960)), x0 = (k.W - bw) / 2, ratio = Math.max(0.04, Math.min(1, Number(f.ratio) || 0.38));
        const blockH = 96 + 70 + 2 * (44 + 48 + 48) + (f.wave ? 70 + 220 : 0), y0 = Math.max(0, (k.H - blockH) / 2);
        const hd = h("div", abs(x0, y0, bw, 96, { display: "flex", alignItems: "center", gap: "22px" })); hd.append(appIcon(w, f.icon || { name: f.app }, 92, "waveform-bars", 0), h("div", { fontWeight: 600, fontSize: tsz(f.app, TY(w).title) + "px", letterSpacing: isMy(f.app) ? "0" : TY(w).track, whiteSpace: "nowrap" }, f.app || ""));
        const lab = (y, s) => h("div", abs(x0, y, bw, 44, { color: LBL(w), fontWeight: 500, fontSize: tsz(s, TY(w).label) + "px", lineHeight: tlh(s, 1.2), whiteSpace: "nowrap" }), s || "");
        const yB = y0 + 96 + 70, l1 = lab(yB, f.before), b1 = h("div", abs(x0, yB + 48, bw, 48, { borderRadius: "8px", background: w.barBefore || "#807A76" }));
        const yA = yB + 48 + 48 + 48, l2 = lab(yA, f.after), tr = h("div", abs(x0, yA + 48, bw, 48, { borderRadius: "8px", background: w.barTrack || w.faint, overflow: "hidden" })), fa = h("div", { width: "0%", height: "100%", borderRadius: "8px", background: w.accent });
        tr.append(fa); const top = h("div", abs(0, 0, k.W, k.H, {})); top.append(hd, l1, b1, l2, tr); b.append(top); k.d.add(top, "focus-in", k.at);
        const tA = when(k, f, 0, 0.5, 0.9); k.d.fn(tA, 0.6, "power3.out", (p) => { fa.style.width = (p * ratio * 100).toFixed(2) + "%"; });
        if (!f.wave) return;
        const yW = yA + 48 + 48 + 70, n = 24, bwid = 8, wv = h("div", abs(x0, yW, bw, 220, {})), hs = waveH(n, 4), span = Math.min(bw - 240, n * 26), gx = (span - n * bwid) / (n - 1), tW = when(k, f, 1, 0.9, 0.9);
        hs.forEach((hh, j) => { const br = h("div", abs(j * (bwid + gx), 110 - (hh * 200) / 2, bwid, hh * 200, { borderRadius: "4px", background: w.good || "#2FA65A", transform: "scaleY(0)", transformOrigin: "50% 50%" })); wv.append(br);
          const t0 = tW + (j * (0.6 - 0.25)) / (n - 1); k.d.fn(t0, 0.25, "power3.out", (p) => { br.style.transform = `scaleY(${p.toFixed(4)})`; }); });
        const wl = h("div", abs(span + 40, 110 - 32, bw - span - 40, 64, { color: w.good || "#2FA65A", fontWeight: 600, fontSize: tsz(f.wave, TY(w).title) + "px", lineHeight: "64px", whiteSpace: "nowrap" }), f.wave);
        wv.append(wl); top.append(wv); k.d.add(wl, "cut", tW); } },

    "grid-gem": { name: "One gem in a grey grid", kind: "picture", sfx: "pop", shelf: "titles",
      when: "\"A lot of X, one stands out\": a wall of nameless grey tiles cascades in, then one turns into a glowing accent gem on the word. No words on it.",
      fill: { cols: 6, rows: 6, gem: 21 },
      recipe: { pattern: "dark grid, one glowing gem", from: "the engine sample s3 (study §4): a 6 × 6 grid of #2A2A2A squares, rows cascading over 0.53 s, one cell turns into an accent diamond with a halo",
        timing: "rows focus-pull in top to bottom, 0.067 s apart (whole grid 0.53 s) · holds · the gem cell rotates 45° into an accent diamond on its word (light-up + light-pop) and stays",
        layers: "the grid · the one gem", type: "none", colour: "#2A2A2A cells on the glow ground; the gem = the accent + GLOW.icon halo", variations: ["5 × 5 to 7 × 7", "gem = the client's logo tile"] },
      ground: "bottom",
      build(b, f, k) { const w = k.w, cols = Math.max(3, Math.min(8, f.cols || 6)), rows = Math.max(3, Math.min(8, f.rows || 6)), gw = Math.min(k.W, 864 * Math.max(1, k.W / 960)), cell = gw / (cols + (cols - 1) * 0.32), gap = cell * 0.32, gh = rows * cell + (rows - 1) * gap;
        const ox = (k.W - gw) / 2, oy = Math.max(0, (k.H - gh) / 2), gi = Math.max(0, Math.min(cols * rows - 1, f.gem ?? Math.floor(rows / 2) * cols + Math.floor(cols / 2) - 1)); let gemEl = null;
        for (let r = 0; r < rows; r++) { const row = h("div", abs(ox, oy + r * (cell + gap), gw, cell, {})); b.append(row); k.d.add(row, "focus-in", k.at + r * 0.067);
          for (let c = 0; c < cols; c++) { const i = r * cols + c, el = h("div", abs(c * (cell + gap), 0, cell, cell, { borderRadius: Math.round(cell * 0.2) + "px", background: lightWorld(w) ? "#dcd6cd" : "#2A2A2A", transformOrigin: "50% 50%" })); row.append(el); if (i === gi) gemEl = el; } }
        if (!gemEl) return; const tG = when(k, f, 0, 0.5, 1.3);
        k.d.fn(tG, 0.3, "power3.out", (p) => { gemEl.style.rotate = (45 * p).toFixed(2) + "deg"; gemEl.style.borderRadius = Math.round(cell * (0.2 - 0.1 * p)) + "px"; gemEl.style.background = p <= 0.001 ? (lightWorld(w) ? "#dcd6cd" : "#2A2A2A") : mixHex(lightWorld(w) ? "#dcd6cd" : "#2A2A2A", w.accent, p); });
        lightUp(k, gemEl, tG, { kind: "icon", group: "grid-gem" }); } },

    "ring": { name: "App scan ring", kind: "number", sfx: "shine", shelf: "process",
      when: "An app scanning, checking or loading behind the head (\"I use CleanMyMac\"): its window with a ring drawing round and one status line.",
      fill: { app: "CleanMyMac", label: "Scan", to: 0.78 },
      fillMy: { app: "CleanMyMac", label: "Scan", status: "Scan လုပ်နေပါတယ်…", to: 0.78 },
      recipe: { pattern: "a clean scan ring", from: "the engine sample s6 + depth_engine ring (DE:110-113): a circle, 10 px stroke, track white 16 %, an accent arc drawing on, drop-shadow 34 px",
        timing: "the window focus-pulls in on the cut · the arc draws on from its word over ~1.4 s (power2.inOut) · the halo is on while it draws and holds; nothing loops",
        layers: "window (header icon + name) · ring track + accent arc · the label in the ring · one status line", type: "name 36 / 600, ring label 48 / 600, status 28 / 500 grey", colour: "#0F0F0F window; the arc = the accent with GLOW.icon; the track 16 % white", variations: ["the ring alone, no window", "to = the real share done"] },
      build(b, f, k) { const w = k.w, ww = Math.min(k.W, 860 * Math.max(1, k.W / 920)), wh = Math.min(k.H, 760), x0 = (k.W - ww) / 2, y0 = (k.H - wh) / 2, win = h("div", abs(x0, y0, ww, wh, dpanel(w)));
        const hd = h("div", abs(0, 0, ww, 92, { display: "flex", alignItems: "center", gap: "18px", padding: "0 40px", borderBottom: `2px solid ${w.hairBar || w.line}` }));
        hd.append(appIcon(w, f.icon || { name: f.app }, 48, "ring", 0), h("div", { fontWeight: 600, fontSize: tsz(f.app, TY(w).item) + "px", letterSpacing: isMy(f.app) ? "0" : TY(w).track, whiteSpace: "nowrap" }, f.app || ""));
        const D = Math.min(300, wh - 92 - 120), R = (D - 12) / 2, cx = ww / 2, cy = 92 + 36 + D / 2, ringBox = h("div", abs(cx - D / 2, cy - D / 2, D, D, {})), lay = layer(D, D);
        const track = svg("circle", { cx: D / 2, cy: D / 2, r: R, fill: "none", stroke: lightWorld(w) ? "rgba(20,20,20,.12)" : "rgba(255,255,255,.16)", "stroke-width": 10 });
        const arc = svg("circle", { cx: D / 2, cy: D / 2, r: R, fill: "none", stroke: w.accent, "stroke-width": 10, "stroke-linecap": "round", pathLength: 1, "stroke-dasharray": 1, "stroke-dashoffset": 1, transform: `rotate(-90 ${D / 2} ${D / 2})` });
        const arcBox = h("div", abs(0, 0, D, D, {})), lay2 = layer(D, D); lay2.append(arc); arcBox.append(lay2); lay.append(track); ringBox.append(lay, arcBox);
        const lb = h("div", abs(0, D / 2 - 34, D, 68, { textAlign: "center", fontWeight: 600, fontSize: tsz(f.label, TY(w).title) + "px", lineHeight: "68px", whiteSpace: "nowrap" }), f.label || "");
        ringBox.append(lb); const st = f.status ? h("div", abs(ww / 2, 26, ww / 2 - 40, 40, { textAlign: "right", color: LBL(w), fontWeight: 500, fontSize: tsz(f.status, TY(w).label) + "px", lineHeight: tlh(f.status, 1.3), whiteSpace: "nowrap" }), f.status) : null;
        win.append(hd, ringBox); if (st) hd.append(st); b.append(win); k.d.add(win, "focus-in", k.at);
        const tR = when(k, f, 0, 0.5, 0.8), to = Math.max(0.05, Math.min(1, Number(f.to) || 0.78));
        k.d.fn(tR, 1.4, "power2.inOut", (p) => arc.setAttribute("stroke-dashoffset", (1 - p * to).toFixed(4)));
        lightUp(k, arcBox, tR, { kind: "icon", group: "ring", noPop: true }); if (st) k.d.add(st, "cut", tR); } },
  });
  // the two reworked ones keep their old ids, fills and looks and gain a depth mode (the owner's projects already call them)
  {
    const orbit0 = P.orbit.build;
    P.orbit.fill = { ...P.orbit.fill };
    P.orbit.when += " fill.mode \"fan\" (2026-11-08, the engine s4): the hub app over the head, six real icons in two columns either side, dashed accent lines fanning out, one icon per word.";
    P.orbit.build = function (b, f, k) {
      if (f.mode !== "fan") return orbit0.call(this, b, f, k);
      const w = k.w, SX = (k.SW || 1080) / 1080, zx = (x) => x * SX - (k.W >= 900 ? 80 * SX : 0), hubS = Math.round(170 * Math.min(1, k.W / 920)), cx = k.W / 2, hy = Math.round(80 * Math.min(1, k.H / 800));
      const it = (f.items || []).slice(0, 6), icS = Math.round(84 * Math.min(1, k.W / 920)), ys = [250, 470, 690].map((y) => y * Math.min(1, k.H / 800));
      const pos = it.map((_, i) => { const left = i % 2 === 0, row = Math.floor(i / 2); return [left ? Math.max(0, zx(100) + (row === 1 ? 0 : 40)) : Math.min(k.W - icS, zx(900) - (row === 1 ? 0 : 40)), ys[row % 3]]; });
      const lay = layer(k.W, k.H); b.append(lay);
      const hub = h("div", abs(cx - hubS / 2, hy, hubS, hubS, { zIndex: "2" })); hub.append(appIcon(w, f.hub || { name: f.app || "AURAi" }, hubS, "orbit", 0)); hub.firstChild.style.borderRadius = Math.round(hubS * 0.22) + "px"; b.append(hub);
      const tH = when(k, f, 0, 0.5, 0.6); k.d.add(hub, "icon-pop", tH); lightUp(k, hub, tH, { kind: "icon", group: "orbit-fan", noPop: true });
      const hc = [cx, hy + hubS / 2], GL = GLOW.line(w);
      pos.forEach(([x, y], i) => { const ic = h("div", abs(x, y, icS, icS, { zIndex: "2" })); ic.append(appIcon(w, it[i], icS, "orbit", i + 1)); b.append(ic);
        const ln = svg("line", { x1: hc[0], y1: hc[1], x2: hc[0], y2: hc[1], stroke: GL.stroke, "stroke-width": GL.strokeWidth, "stroke-dasharray": GL.strokeDasharray, "stroke-linecap": GL.strokeLinecap }); lay.append(ln);
        const ec = [x + icS / 2, y + icS / 2], tl = tH + 0.15 + i * 0.05; k.d.fn(tl, 0.4, "power3.out", (p) => { ln.setAttribute("x2", lerp(hc[0], ec[0], p).toFixed(1)); ln.setAttribute("y2", lerp(hc[1], ec[1], p).toFixed(1)); ln.style.opacity = p > 0 ? "1" : "0"; });
        k.d.add(ic, "icon-pop", when(k, f, i + 1, 0.4, 0.6), { group: "orbit-fan" }); });
    };
    P.orbit.fillFan = { mode: "fan", app: "AURAi", items: [{ name: "Notion" }, { name: "Figma" }, { name: "Slack" }, { name: "Canva" }, { name: "Drive" }, { name: "Zoom" }] };

    const mac0 = P["mac-window"].build;
    P["mac-window"].when += " Depth (2026-11-08, the engine s1): on the dark world it is his window, #0F0F0F, r 30, an 84 px header (app 36 px, a grey sub-label), and fill.icons [{ src, name }] puts 92 px real icons on a 3-column grid, each popping on its word (fill.times).";
    P["mac-window"].build = function (b, f, k) {
      const w = k.w; if (oldLook(w) && w.look !== "paper") return mac0.call(this, b, f, k);
      const el = h("div", abs(0, 0, k.W, k.H, dpanel(w))), HB = 84;
      const bar = h("div", abs(0, 0, k.W, HB, { display: "flex", alignItems: "center", gap: "12px", padding: "0 30px", borderBottom: `2px solid ${w.hairBar || w.line}`, fontFamily: w.font }));
      ["#ff5f57", "#febc2e", "#28c840"].forEach((c) => bar.append(h("i", { flex: "none", width: "16px", height: "16px", borderRadius: "50%", background: c, opacity: ".85" })));
      bar.append(h("span", { marginLeft: "18px", color: w.text, fontWeight: 500, fontSize: tsz(f.app, TY(w).item) + "px", whiteSpace: "nowrap" }, f.app || ""), h("span", { color: LBL(w), fontWeight: 500, fontSize: tsz(f.title, TY(w).label) + "px", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }, f.title ? "· " + f.title : ""));
      el.append(bar); b.append(el); k.d.add(el, "focus-in", k.at);
      if (f.icons && f.icons.length) {
        // behind the head the lower half of the window is covered: the icons go in ONE row across the top (≤ 6), never under the head
        const ics = f.icons.slice(0, 12), behind = k.layout === "behind-head", cols = behind ? Math.min(6, ics.length) : 3, S = Math.min(92, Math.round(k.W * 0.1)), cw = (k.W - 120) / cols, rh = Math.min(behind ? 170 : 200, (k.H - HB - 60) / Math.ceil(ics.length / cols));
        ics.forEach((x, i) => { const c = h("div", abs(60 + (i % cols) * cw, HB + 40 + Math.floor(i / cols) * rh, cw, rh, { display: "flex", flexDirection: "column", alignItems: "center", gap: "14px" }));
          c.append(appIcon(w, x, S, "mac-window", i)); if (x.name) c.append(h("div", { color: w.textSoft || w.text, fontWeight: 500, fontSize: tsz(x.name, TY(w).label) + "px", whiteSpace: "nowrap" }, x.name));
          el.append(c); k.d.add(c, "icon-pop", when(k, f, i, 0.4, 0.6), { group: "mac-icons" }); });
        return;
      }
      const view = h("div", abs(0, HB, k.W, k.H - HB, { overflow: "hidden", background: "#111" })); view.append(takeEl(f, k)); el.append(view);
    };
    P["mac-window"].fillDepth = { app: "Setapp", title: "My apps", icons: [{ name: "Notion" }, { name: "Figma" }, { name: "Slack" }, { name: "Canva" }, { name: "Drive" }, { name: "Zoom" }] };

    // card-row fill.current (the engine s2, the series shelf): past cards dim (no border, dim labels), the current one lit (GLOW.card)
    const row0 = P["card-row"].build;
    P["card-row"].when += " fill.current = the index of the one that is NOW (a series shelf: Ep 1 dim, Ep 2 lit; 2026-11-08 the engine s2), fill.title = the shelf name.";
    P["card-row"].build = function (b, f, k) {
      if (f.current == null) return row0.call(this, b, f, k);
      const w = k.w, it = (f.items || []).slice(0, 3), n = it.length || 1, gap = 24, ty = f.title ? 70 : 0, cw = (k.W - (n - 1) * gap) / n, ch = Math.min(k.H - ty, cw * 1.1), y = ty + (k.H - ty - ch) / 2, cur = Math.max(0, Math.min(n - 1, f.current));
      if (f.title) { const tt = h("div", abs(0, Math.max(0, y - 70), k.W, 50, { fontWeight: 500, fontSize: tsz(f.title, TY(w).item) + "px", lineHeight: tlh(f.title, 1.2), color: w.textSoft || w.text, whiteSpace: "nowrap" }), f.title); b.append(tt); k.d.add(tt, "cut", k.at); }
      const shelf = h("div", abs(0, y, k.W, ch, {})); b.append(shelf); k.d.add(shelf, "focus-in", k.at);
      it.forEach((x, i) => { const past = i < cur, now = i === cur, el = h("div", abs(i * (cw + gap), 0, cw, ch, { background: past ? w.cardDim || CF(w) : CF(w), border: `3px solid ${past ? "transparent" : w.line}`, borderRadius: RD(w).tile + "px",
          boxShadow: past ? "none" : w.shadowSm || w.shadow, display: "flex", flexDirection: "column", justifyContent: "flex-end", gap: "14px", padding: "34px", color: past ? w.dimText || w.muted : w.text, fontFamily: w.font }));
        const ic = appIcon(w, x.icon || { name: x.title }, 92, "card-row", i); if (past) ic.style.opacity = ".45";
        el.append(ic);
        if (x.kicker) el.append(h("div", { color: now ? w.accent : w.dimText || w.muted, fontWeight: 500, fontSize: tsz(x.kicker, TY(w).label) + "px", whiteSpace: "nowrap" }, x.kicker));
        el.append(h("div", { fontWeight: 600, fontSize: tsz(x.title, TY(w).title) + "px", lineHeight: tlh(x.title, 1.1), letterSpacing: isMy(x.title) ? "0" : TY(w).track, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }, x.title || ""));
        shelf.append(el); if (now) lightUp(k, el, when(k, f, 0, 0.5, 1.0), { group: "card-row" }); });
    };
    P["card-row"].fillShelf = { title: "Software Gem series", current: 1, items: [{ kicker: "Episode 1", title: "Tella" }, { kicker: "Episode 2", title: "Setapp" }] };
  }

  const MORE = {
    // the engine depth pieces (2026-11-08): behind the head / the half split / full screen first; the CTA on the chest
    "tile-grid": ["coaches", ["half-split", "stage", "lf-stage"]], "cta-pill": ["brands", ["chest"]],
    "progress-window": ["process", ["half-split", "behind-head", "stage", "lf-card"]], "waveform-bars": ["numbers", ["stage", "half-split", "lf-stage"]],
    "grid-gem": ["titles", ["stage", "behind-head", "lf-stage"]], "ring": ["process", ["behind-head", "half-split", "stage", "lf-card"]],
    "hero-chart": ["numbers", ["safe-split", "lf-card", "lf-stage"]], "milestone-card": ["numbers", ["safe-split", "lf-stage"]],
    "chat-send": ["social", ["safe-split", "lf-card"]], "typed-search": ["social", ["safe-split", "lf-card"]], "phone-pullback": ["social", ["safe-stage", "lf-stage"]],
    "badge-earned": ["coaches", ["safe-band", "lf-side"]], "button-handoff": ["coaches", ["safe-split", "lf-card"]],
    "grid-match": ["photos", ["grid-stage", "lf-grid-stage"]], "iris-open": ["photos", ["frame-ui", "lf-frame"]], "end-loop": ["titles", ["safe-stage", "lf-stage"]],
    // product UI (2026-11-07): full frame first (16:9 then 9:16), then the mix spots next to the speaker
    "launch-counter": ["product", ["pr-full", "pr-full-v", "lf-card", "safe-split"]], "price-swap": ["product", ["pr-full", "pr-full-v", "lf-card"]],
    "command-palette": ["product", ["pr-full", "pr-full-v", "lf-card"]], "notif-stack": ["product", ["pr-full-v", "pr-full", "lf-card"]],
    "editorial-page": ["product", ["pr-full", "pr-full-v", "lf-card"]], "editor-word": ["product", ["pr-full", "pr-full-v", "safe-split"]],
    "saas-focus": ["product", ["pr-full", "pr-full-v", "lf-card"]], "stack-swap": ["product", ["pr-full", "pr-full-v", "lf-card"]],
    // motion styles batch 3 (2026-11-07): next to the speaker first (safe-split / safe-band), then the full frame (9:16, 16:9), then long-form
    "fold-open": ["titles", ["safe-split", "pr-full-v", "pr-full", "lf-card"]], "shape-steps": ["coaches", ["safe-split", "pr-full-v", "pr-full", "lf-card"]], "strip-word": ["titles", ["safe-split", "pr-full-v", "pr-full", "lf-card"]], "box-fold": ["brands", ["safe-split", "pr-full-v", "pr-full", "lf-card"]], "tri-fold": ["coaches", ["safe-split", "pr-full-v", "pr-full", "lf-card"]],
    "line-underline": ["titles", ["safe-split", "pr-full-v", "pr-full", "lf-card"]], "line-slash": ["titles", ["safe-split", "pr-full-v", "pr-full", "lf-card"]], "line-grow": ["numbers", ["safe-split", "pr-full-v", "pr-full", "lf-card"]], "line-frame": ["titles", ["safe-split", "pr-full-v", "pr-full", "lf-card"]], "line-arrow": ["social", ["safe-split", "pr-full-v", "pr-full", "lf-card"]],
    "rise-title": ["titles", ["safe-split", "pr-full-v", "pr-full", "lf-card"]], "keynote-bars": ["numbers", ["safe-split", "pr-full-v", "pr-full", "lf-card"]], "icon-trio": ["coaches", ["safe-split", "pr-full-v", "pr-full", "lf-card"]], "cursor-click": ["brands", ["safe-split", "pr-full-v", "pr-full", "lf-card"]], "card-track": ["coaches", ["safe-split", "pr-full-v", "pr-full", "lf-card"]],
    "paint-word": ["titles", ["safe-band", "safe-split", "pr-full-v", "pr-full", "lf-big-type"]], "paint-beats": ["titles", ["safe-band", "safe-split", "pr-full-v", "pr-full", "lf-big-type"]], "ray-burst": ["photos", ["safe-split", "pr-full-v", "pr-full", "lf-card"]], "paint-reveal": ["photos", ["safe-split", "pr-full-v", "pr-full", "lf-card"]], "paint-circle": ["numbers", ["safe-split", "pr-full-v", "pr-full", "lf-card"]],
    "serif-title": ["titles", ["hook-top", "lf-big-type"]], "headline-pair": ["titles", ["hook-top", "behind-head", "lf-big-type"]], "signature-title": ["titles", ["hook-top", "behind-head", "stage"]], "serif-caption": ["titles", ["keyword", "lf-caption"]],
    "zoom-frame": ["process", ["frame-ui"]], "label-box": ["process", ["frame-ui"]], "sound-pill": ["process", ["frame-ui"]], "timeline": ["process", ["top-strip"]], "upload": ["process", ["top-strip"]],
    "time-saved": ["process", ["top-strip"]], "fillers": ["process", ["top-strip"]], "paper-note": ["process", ["top-strip"]], "pinned": ["process", ["top-strip"]], "status-pill": ["process", ["top-strip"]],
    "framework": ["coaches", ["split-top", "panel-bottom", "stage", "lf-stage", "lf-card"]], "step-ladder": ["coaches", ["side-right", "panel-bottom", "stage"]], "credential": ["coaches", ["keyword", "top-strip"]],
    "testimonial": ["coaches", ["hook-top", "split-top", "thing-above", "lf-side"]], "lesson-slide": ["coaches", ["slide-face", "stage"]],
    "rep-counter": ["fitness", ["side-right", "behind-head"]], "round-timer": ["fitness", ["top-strip"]], "form-note": ["fitness", ["frame-ui"]],
    "callout": ["brands", ["frame-ui"]], "price-tag": ["brands", ["side-right"]], "bubbles": ["brands", ["side-right"]], "unbox": ["brands", ["split-top", "stage", "side-right"]], "try-on": ["brands", ["side-right", "lf-side"]], "countdown": ["brands", ["top-strip"]],
    "swatches": ["beauty", ["side-right"]], "routine": ["beauty", ["top-strip"]],
    "location-pin": ["travel", ["top-strip", "hook-top"]], "receipt": ["travel", ["side-right", "split-top", "lf-side"]], "day-tabs": ["travel", ["hook-top", "split-top", "lf-side"]],
    "candles": ["money", ["split-top", "stage", "lf-stage", "lf-card"]], "floor-plan": ["money", ["split-top", "stage", "lf-card"]],
    "aside-panel": ["youtube", ["lf-aside"]], "push-word": ["youtube", ["lf-push"]],
    "kinetic-stack": ["titles", ["hook-top", "behind-head", "stage", "lf-big-type"]],
    "brutal-word": ["titles", ["hook-top", "stage", "lf-big-type"]], "brutal-stack": ["titles", ["behind-head", "stage"]], "brutal-label": ["titles", ["keyword", "hook-top"]], "brutal-ticker": ["titles", ["top-strip", "hook-top"]],
    "glass-card": ["titles", ["hook-top", "lf-big-type"]], "glass-stat": ["numbers", ["top-strip", "hook-top"]], "glass-list": ["coaches", ["hook-top", "top-third"]], "glass-quote": ["coaches", ["hook-top", "top-third"]],
    "iso-bars": ["numbers", ["split-top", "stage", "lf-stage", "lf-card"]], "iso-stack": ["coaches", ["split-top", "stage", "lf-card"]], "iso-grid": ["fitness", ["split-top", "stage", "lf-card"]], "iso-card": ["money", ["split-top", "stage", "lf-card"]],
    "mask-word": ["titles", ["frame-ui"]], "mask-open": ["titles", ["frame-ui"]], "mask-cut": ["titles", ["hook-top", "top-strip"]], "paper-words": ["titles", ["hook-top", "behind-head"]],
    "mac-window": ["social", ["top-third", "split-top", "behind-head", "half-split", "lf-card"]], "ig-notifs": ["social", ["top-third", "hook-top"]], "follower-stat": ["social", ["top-strip", "hook-top"]], "dm-stack": ["social", ["top-third", "hook-top"]],
    "auto-reply": ["social", ["top-third"]], "file-chips": ["social", ["top-strip", "hook-top"]], "time-chip": ["social", ["top-strip", "stamp"]], "offer-ticket": ["social", ["top-third", "hook-top"]], "reaction-pill": ["social", ["top-third", "top-strip"]],
    "spring-graph": ["numbers", ["safe-split", "safe-stage", "lf-card"]], "slider-count": ["numbers", ["safe-split", "lf-side"]], "fill-steps": ["coaches", ["safe-split", "safe-stage", "lf-card"]],
    "strike-swap": ["coaches", ["safe-split", "lf-big-type"]], "copy-keyword": ["social", ["safe-split", "lf-side"]], "dot-thread": ["coaches", ["safe-split", "safe-stage", "lf-stage"]],
    "play-line": ["coaches", ["safe-split", "safe-stage", "lf-card"]], "flood-title": ["titles", ["frame-ui", "lf-stage"]],
    "beat-hook": ["titles", ["safe-band", "lf-big-type"]], "highlight-sweep": ["titles", ["safe-split", "lf-big-type"]], "stat-push": ["numbers", ["safe-band", "safe-split", "lf-big-type"]],
    "timeline-rail": ["coaches", ["safe-split", "safe-stage", "lf-stage"]], "clip-wall": ["social", ["safe-stage", "safe-split", "lf-stage"]],
    "word-morph": ["titles", ["three-above", "thing-above", "safe-split"]],
    "orbit": ["photos", ["behind-head", "half-split"]], "text-ring": ["photos", ["behind-head"]], "photo-stack": ["photos", ["hook-top", "three-above", "behind-head"]], "polaroids": ["photos", ["side-right", "behind-head"]], "camera-roll": ["photos", ["split-top", "stage"]],
  };
  for (const id in MORE) { P[id].shelf = MORE[id][0]; P[id].lay = MORE[id][1][0]; for (const l of MORE[id][1]) if (L[l] && !L[l].pieces.includes(id)) L[l].pieces.push(id); }

  // ---- STUDIO BATCH 4 (2026-12-05): koussayedits.com's 30 kit stills + the final reel of his "edit a talking head with Claude"
  // video, studied for their PATTERNS only (the owner: "check out those and lets add those animation to our clyp motion animation
  // library ... and add those new transition effects as well"). Study: library/template-studies/koussay-kit-2026-12-05/STUDY.md.
  // Nothing is copied: no file, asset or code from the paid kit was used (only the public preview stills and the public video
  // were looked at), every piece is our own code, in the client's world (accent, Geist + Instrument Serif), the creator's own
  // clips in every picture slot. Three families: STUDIO (a full frame of warm paper, an italic serif kicker over a heavy tight
  // headline, ONE object that does the line: an hourglass, a slate, a funnel, a camera), APP UI REBUILT (the real screen the line
  // names, rebuilt so it moves), CHEST GLASS (a small dark glass card under the chin), plus FIVE TRANSITIONS from his final reel
  // (a dot that grows into the next scene, a blur swap on a held ground, a defocus cross back to the face, full frame folding
  // into a split, a word that holds while the picture cuts under it).
  // Every studio / UI piece is designed on a 960 × 1000 canvas (1600 × 700 for the wide wave) scaled into the safe area, so the
  // same piece fits a 9:16 full frame (pr-full-v), a 16:9 full frame (pr-full), the split (safe-split) and a long-form card.
  Object.assign(L, {
    "chest-card": { name: "Glass card on the chest", aspect: "9:16", face: "full", graphic: [170, 1170, 740, 360], caption: 1090, layer: "over",
      when: "A number, a result or a comparison said while the face stays the point: a small dark glass card under the chin.", why: "The face keeps the trust, the card proves the line; the caption sits above it on the chest, both clear of the face and of the app's bottom bar.", pieces: [] },
  });
  const S4 = { paper: "#f2f0eb", ink: "#141414", mute: "rgba(20,20,20,.56)", faint: "rgba(20,20,20,.085)", card: "#ffffff", line: "rgba(20,20,20,.12)" };
  /** the ground + the scaled design canvas. tone "paper" (default), "dark", or "none" (straight over the take) */
  function s4Stage(b, k, f, dw, dh) {
    dw = dw || 960; dh = dh || 1000; const tone = f.tone === "dark" ? "dark" : f.tone === "none" ? "none" : "paper", g = b3Ground(b, k, tone);
    if (tone === "paper") Object.assign(g.style, { background: S4.paper, backgroundImage: `radial-gradient(circle at 84% 4%, rgba(255,255,255,.95), rgba(255,255,255,0) 40%), radial-gradient(circle at 6% 98%, rgba(255,255,255,.7), rgba(255,255,255,0) 30%), radial-gradient(${S4.faint} 1.6px, transparent 1.9px)`, backgroundSize: "100% 100%, 100% 100%, 34px 34px" });
    const s = b3Safe(k), z = Math.min(s.w / dw, s.h / dh), c = h("div", abs(s.x + (s.w - dw * z) / 2, s.y + (s.h - dh * z) / 2, dw, dh, { transform: `scale(${z.toFixed(4)})`, transformOrigin: "0 0" }));
    b.append(c); const lite = tone === "paper";
    return { c, z, tone, lite, ink: lite ? S4.ink : "#ffffff", mute: lite ? S4.mute : "rgba(255,255,255,.62)", card: lite ? S4.card : "#1b1a19", line: lite ? S4.line : "rgba(255,255,255,.12)",
      shadow: lite ? "0 22px 50px rgba(40,30,20,.16)" : "0 24px 60px rgba(0,0,0,.5)", tsh: tone === "none" ? "0 6px 26px rgba(0,0,0,.55)" : "none" };
  }
  /** the italic serif kicker (the soft half of the pair) */
  const s4Kick = (S, k, x, y, wd, txt, px, at) => { if (!txt) return null; const el = h("div", abs(x, y, wd, null, { textAlign: "center", fontFamily: SERIF(k.w), fontStyle: "italic", fontWeight: 400, fontSize: tsz(txt, px) + "px", lineHeight: tlh(txt, 1.15), color: S.mute, textShadow: S.tsh }), txt);
    S.c.append(el); k.d.add(el, "write-on", at); return el; };
  /** the heavy tight headline (the loud half): one line, shrunk to its width, the key word in the accent */
  const s4Head = (S, k, x, y, wd, txt, px, at, key, s) => { if (!txt) return null; const wrap = h("div", abs(x, y, wd, null, { textAlign: "center" })), my = isMy(txt);
    const sp = h("span", { display: "inline-block", whiteSpace: "nowrap", fontFamily: k.w.font, fontWeight: 800, fontSize: capPx(tsz(txt, px), txt) + "px", lineHeight: tlh(txt, 1.04), letterSpacing: my ? "0" : "-.045em", color: S.ink, textShadow: S.tsh, ...s }, b3Key(txt, key, k.w.accent));
    wrap.append(sp); S.c.append(wrap); shrinkFit(k, sp, wd); k.d.add(wrap, "mask-up", at); return wrap; };
  /** the accent label: heavy words on an accent block (the one red thing on the page) */
  const s4Label = (S, k, x, y, wd, txt, px, at) => { if (!txt) return null; const wrap = h("div", abs(x, y, wd, null, { textAlign: "center" })), w = k.w;
    const sp = h("span", { display: "inline-block", whiteSpace: "nowrap", background: w.accent, color: onAccent(w), fontFamily: w.font, fontWeight: 800, fontSize: tsz(txt, px) + "px", lineHeight: tlh(txt, 1.1), letterSpacing: isMy(txt) ? "0" : "-.03em", padding: ".1em .34em .14em", borderRadius: "10px", boxShadow: S.lite ? "0 10px 24px rgba(40,30,20,.18)" : "0 10px 26px rgba(0,0,0,.4)" }, txt);
    wrap.append(sp); S.c.append(wrap); shrinkFit(k, sp, wd - 20); k.d.add(sp, "chip-pop", at); return wrap; };
  /** a picture slot: the creator's own clip (src), a still (img), else the app's stand-in clip, else a tone */
  const s4Shot = (k, it, i) => { it = it || {}; const box = h("div", { position: "absolute", inset: "0", overflow: "hidden", background: tones(k.w)[(i || 0) % TONES.length] });
    if (it.img) box.style.background = `center/cover url("${it.img}")`; else if (it.src) box.append(takeEl({ src: it.src, from: it.from || 0 }, k)); else if (root.AuraKit && root.AuraKit.clip) { const c = root.AuraKit.clip("day", (i || 0) % 16); Object.assign(c.style, { position: "absolute", inset: "0", width: "100%", height: "100%" }); box.append(c); }
    return box; };
  /** a hand-drawn ellipse around a box (cx, cy, rx, ry): starts low left, goes round once and overshoots, like a marker */
  const s4Ring = (cx, cy, rx, ry) => { const p = []; for (let i = 0; i <= 44; i++) { const a = Math.PI * 0.82 + (i / 40) * Math.PI * 2, wob = 1 + Math.sin(i * 1.7) * 0.025 + (i > 40 ? 0.06 : 0); p.push([cx + Math.cos(a) * rx * wob, cy + Math.sin(a) * ry * wob - (i / 44) * ry * 0.12]); }
    return "M" + p.map((q) => q[0].toFixed(1) + " " + q[1].toFixed(1)).join(" L"); };
  const s4Caps = (txt, px, col, s) => h("div", { fontFamily: "inherit", fontWeight: 700, fontSize: tsz(txt, px) + "px", lineHeight: tlh(txt, 1.2), letterSpacing: isMy(txt) ? "0" : ".14em", textTransform: "uppercase", color: col, ...s }, txt);
  const kfrom = (txt) => `koussayedits.com kit preview "${txt}" (public still, pattern only; our own design and code)`;

  Object.assign(P, {
    // -- STUDIO: a full frame of paper, a serif kicker over a heavy headline, one object that does the line -----------------------
    "hourglass-notes": { name: "Hourglass with notes rising", kind: "diagram", sfx: "tick", accent: B2,
      when: "Time spent before the result: 'hours of ideas, scripts and filming just to post one video'. The sand runs out while each task pins up beside it.",
      fill: { notes: [{ top: "come up with", main: "ideas" }, { top: "write new", main: "scripts" }, { top: "spend hours", main: "filming" }], line: "just to post", big: "One video" },
      recipe: { pattern: "object + pinned notes + payoff", from: kfrom("An hourglass with notes rising"),
        timing: "rings + hourglass focus in 0.1 s · the sand runs top → bottom over the whole beat (linear: time never eases) · each note pins up on its word (settle-in 0.62 s, 0.35 s apart, each tilted) · the payoff line masks up after the last note, the serif word in the accent writes on 0.15 s later",
        layers: "warm paper + dot grid · 3 faint rings · the hourglass (ink frame, glass outline, accent sand, a falling thread) · 2–4 sticky notes with a pin · line + serif payoff", type: "note: 22 px serif italic + 34 px Geist 800; line 46 px Geist 800; payoff 120 px Instrument Serif in the accent",
        colour: "ink on paper, sand + payoff in the accent, notes a pale paper yellow (an object, not the palette)", variations: ["2–4 notes", "payoff: one word or a short phrase", "tone dark: white hourglass on warm black"] },
      build(b, f, k) { const S = s4Stage(b, k, f), w = k.w, C = S.c, cx = 480, top = 190, hh = 400, hw = 230;
        const rings = layer(960, 1000); [150, 230, 310].forEach((r) => rings.append(svg("circle", { cx, cy: top + hh / 2, r, fill: "none", stroke: S.lite ? "rgba(20,20,20,.07)" : "rgba(255,255,255,.08)", "stroke-width": 2 }))); C.append(rings); k.d.add(rings, "focus-in", k.at + 0.05);
        const g = layer(960, 1000), y0 = top + 18, y1 = top + hh - 18, ym = top + hh / 2, gx = hw / 2 - 18, neck = 9;
        const glassD = `M${cx - gx} ${y0} C${cx - gx} ${ym - 60} ${cx - neck} ${ym - 22} ${cx - neck} ${ym} C${cx - neck} ${ym + 22} ${cx - gx} ${ym + 60} ${cx - gx} ${y1} L${cx + gx} ${y1} C${cx + gx} ${ym + 60} ${cx + neck} ${ym + 22} ${cx + neck} ${ym} C${cx + neck} ${ym - 22} ${cx + gx} ${ym - 60} ${cx + gx} ${y0} Z`;
        const sandT = svg("path", { fill: w.accent }), sandB = svg("path", { fill: w.accent }), thread = svg("line", { x1: cx, x2: cx, y1: ym, y2: y1, stroke: w.accent, "stroke-width": 3 });
        g.append(svg("path", { d: glassD, fill: S.lite ? "rgba(255,255,255,.55)" : "rgba(255,255,255,.06)" }), sandT, sandB, thread, svg("path", { d: glassD, fill: "none", stroke: S.lite ? "rgba(20,20,20,.35)" : "rgba(255,255,255,.4)", "stroke-width": 3 }));
        [top, top + hh - 22].forEach((yy) => g.append(svg("rect", { x: cx - hw / 2, y: yy, width: hw, height: 22, rx: 8, fill: S.ink })));
        [-1, 1].forEach((sx) => g.append(svg("rect", { x: cx + sx * (hw / 2 - 14) - 5, y: top + 18, width: 10, height: hh - 36, rx: 5, fill: S.ink })));
        C.append(g); k.d.add(g, "focus-in", k.at + 0.1);
        const tS = k.at + 0.35, tE = Math.max(tS + 1, k.to - 0.25);
        along(k, (t) => { const p = clamp01((t - tS) / (tE - tS)), ht = (ym - y0 - 30) * (1 - p), hb = (y1 - ym - 40) * p, wT = gx * 0.92, wB = gx * 0.94;
          sandT.setAttribute("d", ht > 1 ? `M${cx - wT * (ht / (ym - y0 - 30)) * 0.95} ${ym - 24 - ht} Q${cx} ${ym - 24 - ht - 6} ${cx + wT * (ht / (ym - y0 - 30)) * 0.95} ${ym - 24 - ht} L${cx + 6} ${ym - 16} L${cx - 6} ${ym - 16} Z` : "");
          sandB.setAttribute("d", hb > 1 ? `M${cx - wB} ${y1} L${cx + wB} ${y1} Q${cx + wB * 0.4} ${y1 - hb * 0.55} ${cx} ${y1 - hb} Q${cx - wB * 0.4} ${y1 - hb * 0.55} ${cx - wB} ${y1} Z` : "");
          thread.setAttribute("opacity", p > 0 && p < 1 ? "1" : "0"); });
        const spots = [[70, 210, -7], [700, 180, 6], [96, 470, -4], [710, 440, 5]], notes = (f.notes || []).slice(0, 4);
        notes.forEach((n, i) => { const [x, y, r] = spots[i], wrap = h("div", abs(x, y, 200, 150)), nt = h("div", abs(0, 0, 200, 150, { background: "#f3e7b0", borderRadius: "6px", boxShadow: "0 14px 26px rgba(60,40,10,.22)", transform: `rotate(${r}deg)`, padding: "30px 18px 14px", color: "#1a1712" }));
          nt.append(h("div", abs(88, -10, 24, 24, { borderRadius: "50%", background: w.accent, boxShadow: "0 3px 6px rgba(0,0,0,.3)" })), h("div", { fontFamily: SERIF(w), fontStyle: "italic", fontSize: tsz(n.top, 24) + "px", lineHeight: tlh(n.top, 1.1), opacity: 0.7 }, n.top || ""), h("div", { fontFamily: w.font, fontWeight: 800, fontSize: tsz(n.main, 36) + "px", lineHeight: tlh(n.main, 1.05), letterSpacing: isMy(n.main) ? "0" : "-.03em" }, n.main || ""));
          wrap.append(nt); C.append(wrap); k.d.add(wrap, "settle-in", when(k, f, i, 0.35, 0.35)); });
        const tL = when(k, f, notes.length, 0.35, 0.35) + 0.1;
        s4Head(S, k, 60, 650, 840, f.line, 46, tL);
        const big = h("div", abs(40, 712, 880, null, { textAlign: "center", fontFamily: SERIF(w), fontWeight: 400, fontSize: capPx(tsz(f.big, 130), f.big) + "px", lineHeight: tlh(f.big, 1.05), color: w.accent }), f.big || "");
        C.append(big); k.d.add(big, "write-on", tL + 0.15); } },

    "clapper-slate": { name: "Clapperboard: day one, nothing filmed", kind: "diagram", sfx: "pop", accent: B2,
      when: "Starting from zero: 'most people think posting every day is filming from scratch'. A slate claps shut on the word, its fields say Day 1 and nothing filmed yet.",
      fill: { kicker: "Most people think", head: "posting every day", line: "is filming", label: "from scratch", scene: "001", take: "1", day: "Day 1", footage: "none" },
      recipe: { pattern: "slate claps on the word", from: kfrom("Clapperboard: Day 1, footage none"),
        timing: "kicker writes on 0 s, headline masks up 0.15 s · the slate focus-pulls in 0.35 s with its arm open 24° · the arm claps shut at 0.95 s (0.16 s power4.in: it speeds into the hit) — the sound lands here · line writes on 1.3 s · the accent label pops 1.55 s",
        layers: "paper + a faint cutting-mat grid in a soft spotlight · the slate (ink board, four fields with small caps labels, a striped hinged arm) · line + accent label", type: "fields 72 px Geist 800 with 18 px caps labels; head 84 px; label 60 px Geist 800 on the accent",
        colour: "ink slate with white type, the label is the one accent", variations: ["fields: scene / take / day / footage, or any four facts", "arm claps on the word 'start', 'day one', 'from scratch'"] },
      build(b, f, k) { const S = s4Stage(b, k, f), w = k.w, C = S.c;
        s4Kick(S, k, 60, 80, 840, f.kicker, 46, k.at); s4Head(S, k, 40, 138, 880, f.head, 84, k.at + 0.15);
        const mat = h("div", abs(130, 280, 700, 520, { backgroundImage: `linear-gradient(${S.lite ? "rgba(20,20,20,.07)" : "rgba(255,255,255,.06)"} 2px, transparent 2px), linear-gradient(90deg, ${S.lite ? "rgba(20,20,20,.07)" : "rgba(255,255,255,.06)"} 2px, transparent 2px)`, backgroundSize: "52px 52px", WebkitMaskImage: "radial-gradient(closest-side, #000 40%, transparent 100%)", maskImage: "radial-gradient(closest-side, #000 40%, transparent 100%)" }));
        C.append(mat); k.d.add(mat, "focus-in", k.at + 0.2);
        const sl = h("div", abs(225, 360, 510, 330)), board = h("div", abs(0, 70, 510, 260, { background: "#151515", borderRadius: "16px", boxShadow: "0 30px 60px rgba(0,0,0,.35)", display: "grid", gridTemplateColumns: "1fr 1fr", gridTemplateRows: "1fr 1fr", overflow: "hidden" }));
        [["Scene", f.scene], ["Take", f.take], ["Date", f.day], ["Footage", f.footage]].forEach(([lb, v], i) => { const cell = h("div", { padding: "16px 22px", borderRight: i % 2 ? "none" : "2px solid rgba(255,255,255,.18)", borderTop: i > 1 ? "2px solid rgba(255,255,255,.18)" : "none", color: "#fff", fontFamily: w.font });
          cell.append(s4Caps(lb, 17, "rgba(255,255,255,.5)"), h("div", { fontWeight: 800, fontSize: tsz(v, i < 2 ? 72 : 52) + "px", lineHeight: tlh(v, 1.05), letterSpacing: isMy(v) ? "0" : "-.03em", marginTop: "4px" }, v || "")); board.append(cell); });
        const arm = h("div", abs(0, 0, 510, 66, { borderRadius: "12px 12px 4px 4px", background: "repeating-linear-gradient(118deg, #151515 0 46px, #f4f4f4 46px 92px)", boxShadow: "0 8px 18px rgba(0,0,0,.25)", transformOrigin: "14px 62px" }));
        sl.append(board, arm); C.append(sl); k.d.add(sl, "focus-in", k.at + 0.35);
        const tC = k.at + 0.95; k.d.fn(k.at, Math.max(0.05, tC + 0.16 - k.at), "none", (p) => { const t = k.at + p * (tC + 0.16 - k.at), q = seg(t, tC, 0.16, "power4.in"); arm.style.transform = `rotate(${(-24 * (1 - q)).toFixed(2)}deg)`; });
        s4Kick(S, k, 60, 725, 840, f.line, 50, tC + 0.35); s4Label(S, k, 60, 790, 840, f.label, 62, tC + 0.6); } },

    "photo-number": { name: "A number made of your thumbnails", kind: "number", sfx: "tick", accent: B2,
      when: "A count of things you made: '30 days of content from one long video'. The number lands grey, then fills with your own thumbnails one by one.",
      fill: { kicker: "All the videos you've already recorded", num: "30", line: "days of content", sub: "on Instagram" },
      recipe: { pattern: "number as a window onto your clips", from: kfrom("A number made of your thumbnails"),
        timing: "kicker writes on 0 s · the number masks up grey 0.15 s · your thumbnails cut on inside the digits 0.6–1.5 s in a scattered order (0.1 s fades) · the line masks up 1.4 s · the sub writes on with a hand-drawn accent underline 1.65 s",
        layers: "paper · the number's shape (a mask) twice: a grey fill, then a 6 × 4 wall of the creator's own clips · kicker, line, serif sub + underline", type: "number ~460 px heavy; line 64 px Geist 800; sub 44 px serif italic",
        colour: "grey fill → full-colour clips, the underline in the accent", variations: ["any 1–3 digit number", "clips: the creator's own videos (fill.items), never stock"] },
      build(b, f, k) { const S = s4Stage(b, k, f), w = k.w, C = S.c, num = String(f.num || "30"), len = Math.max(1, num.length), fs = Math.min(520, 900 / (len * 0.62 + 0.1));
        s4Kick(S, k, 40, 120, 880, f.kicker, 40, k.at);
        const mk = `url("data:image/svg+xml;utf8,${encodeURIComponent(`<svg xmlns='http://www.w3.org/2000/svg' width='940' height='520'><text x='470' y='${Math.round(260 + fs * 0.36)}' text-anchor='middle' font-family='Arial Black, Helvetica Neue, Arial, sans-serif' font-weight='900' font-size='${Math.round(fs)}' letter-spacing='${Math.round(-fs * 0.06)}'>${num.replace(/[<&>'"]/g, "")}</text></svg>`)}")`;
        const mask = { WebkitMaskImage: mk, maskImage: mk, WebkitMaskSize: "100% 100%", maskSize: "100% 100%", WebkitMaskRepeat: "no-repeat", maskRepeat: "no-repeat" };
        const box = h("div", abs(10, 190, 940, 520)), base = h("div", abs(0, 0, 940, 520, { background: S.lite ? "#cfccc6" : "#3a3836", ...mask })), wall = h("div", abs(0, 0, 940, 520, { ...mask }));
        const cols = 6, rows = 4, cw = 940 / cols, ch = 520 / rows, order = Array.from({ length: cols * rows }, (_, i) => i).sort((a, c) => rnd(a, 3) - rnd(c, 3));
        order.forEach((cell, n) => { const t = h("div", abs((cell % cols) * cw, Math.floor(cell / cols) * ch, cw + 1, ch + 1, { overflow: "hidden" })); t.append(s4Shot(k, (f.items || [])[cell], cell)); wall.append(t); k.d.add(t, "fade", k.at + 0.6 + (n / (cols * rows)) * 0.9); });
        box.append(base, wall); C.append(box); k.d.add(box, "mask-up", k.at + 0.15);
        s4Head(S, k, 60, 720, 840, f.line, 66, k.at + 1.4);
        if (f.sub) { const sb = h("div", abs(60, 800, 840, null, { textAlign: "center" })), sp = h("span", { position: "relative", display: "inline-block", fontFamily: SERIF(w), fontStyle: "italic", fontSize: tsz(f.sub, 46) + "px", lineHeight: tlh(f.sub, 1.15), color: S.ink }, f.sub), ul = h("div", { position: "absolute", left: "-4%", right: "-4%", bottom: "-6px", height: "5px", borderRadius: "3px", background: w.accent });
          sp.append(ul); sb.append(sp); C.append(sb); k.d.add(sb, "write-on", k.at + 1.65); k.d.add(ul, "wipe-in", k.at + 1.95); } } },

    "social-count": { name: "Follower count across platforms", kind: "number", sfx: "tick", accent: B2,
      when: "One big audience number: '44 million followers across his socials'. The number counts up, its unit in the accent, the platforms drop in under it.",
      fill: { to: 44, suffix: "M", line: "followers", foot: "across every platform", apps: [{ name: "Instagram" }, { name: "YouTube" }, { name: "TikTok" }, { name: "LinkedIn" }, { name: "X" }, { name: "Facebook" }] },
      recipe: { pattern: "count-up + unit + platform row", from: kfrom("Follower count-up"),
        timing: "the number masks up 0.1 s and counts 0 → n (the preset counter) · the unit cuts on in the accent as the count lands · the serif line writes on 0.9 s · the platform tiles drop in 1.2 s, 0.07 s apart · the foot line in small caps 1.7 s",
        layers: "paper with soft light · number + unit · serif line · a row of real platform icons (fill.apps[i].src; a missing one is a dark tile with its initial) · small caps foot", type: "number 230 px Geist 900 tight; line 64 px serif italic; tiles 86 px",
        colour: "ink number, unit in the accent", variations: ["any number + unit (K, M, %, x)", "2–6 platforms", "no platforms: the line alone"] },
      build(b, f, k) { const S = s4Stage(b, k, f), w = k.w, C = S.c, row = h("div", abs(40, 250, 880, null, { textAlign: "center", whiteSpace: "nowrap" }));
        const n = h("span", { fontFamily: w.font, fontWeight: 900, fontSize: "230px", lineHeight: "1", letterSpacing: "-.06em", color: S.ink }, "0"), u = h("span", { fontFamily: w.font, fontWeight: 900, fontSize: "230px", lineHeight: "1", letterSpacing: "-.06em", color: w.accent }, f.suffix || "");
        row.append(n, u); C.append(row); k.d.add(row, "mask-up", k.at + 0.1); const o = num(f.to); k.d.count(n, 0, o.n, k.at + 0.25, { fmt: fmtNum(o) }); k.d.win(u, k.at + 0.25 + (M.PRESETS.counter.dur || 1));
        s4Kick(S, k, 60, 500, 840, f.line, 64, k.at + 0.9);
        const apps = (f.apps || []).slice(0, 6), sz = 86, gap = 22, rw = apps.length * sz + (apps.length - 1) * gap, ar = h("div", abs((960 - rw) / 2, 610, rw, sz, { display: "flex", gap: gap + "px" }));
        apps.forEach((a, i) => { const ic = appIcon(w, a, sz, "social-count", i); ar.append(ic); k.d.add(ic, "drop-in", k.at + 1.2 + i * 0.07); }); C.append(ar);
        if (f.foot) { const ft = h("div", abs(60, 740, 840, null, { textAlign: "center", fontFamily: w.font })); ft.append(s4Caps(f.foot, 22, S.mute)); C.append(ft); k.d.add(ft, "write-on", k.at + 1.7); } } },

    "camera-frame": { name: "Camera with your footage inside", kind: "diagram", sfx: "pop", accent: B2,
      when: "Being always on camera / filming everything: 'he never sits down — his meetings, his talks, his shows'. A camera on a tripod shows your take on its screen while the list stacks up under it.",
      fill: { kicker: "Step one", head: "He never sits down", rows: [{ soft: "his", main: "meetings" }, { soft: "his", main: "talks" }, { soft: "his", main: "shows" }] },
      recipe: { pattern: "device frame + stacked serif/bold list", from: kfrom("A 3D camera with your footage inside"),
        timing: "kicker + headline 0 / 0.15 s · camera and tripod focus-pull in 0.3 s, the REC dot lights 0.7 s and the timecode runs from there · each row masks up on its word, 0.45 s apart",
        layers: "paper · camera body (ink, a viewfinder hump, a red record button) with the creator's own take on its screen + a REC chip and timecode · tripod lines · stacked rows (serif italic small word + heavy word)", type: "rows: 34 px serif italic + 50 px Geist 800",
        colour: "ink body, the REC dot is the one accent", variations: ["2–4 rows", "screen: the take (default) or fill.src B-roll"] },
      build(b, f, k) { const S = s4Stage(b, k, f), w = k.w, C = S.c;
        s4Kick(S, k, 60, 70, 840, f.kicker, 44, k.at); s4Head(S, k, 40, 124, 880, f.head, 80, k.at + 0.15);
        const cam = h("div", abs(255, 250, 450, 470)), hump = h("div", abs(60, 0, 130, 46, { background: "#1d1d1d", borderRadius: "14px 14px 0 0" })), body = h("div", abs(0, 38, 450, 290, { background: "linear-gradient(160deg,#2a2a2a,#151515)", borderRadius: "26px", boxShadow: "0 30px 60px rgba(0,0,0,.32), inset 0 2px 0 rgba(255,255,255,.08)" }));
        const scr = h("div", abs(22, 22, 340, 246, { borderRadius: "12px", overflow: "hidden", background: "#000" })); scr.append(s4Shot(k, f.src ? { src: f.src, from: f.from } : f.img ? { img: f.img } : {}, 0));
        const rec = h("div", abs(12, 10, 120, 28, { display: "flex", alignItems: "center", gap: "6px", fontFamily: w.font, fontWeight: 700, fontSize: "15px", color: "#fff", letterSpacing: ".1em" })), dot = h("div", { width: "12px", height: "12px", borderRadius: "50%", background: w.accent });
        rec.append(dot, "REC"); const tc = h("div", abs(220, 10, 110, 28, { textAlign: "right", fontFamily: "ui-monospace, Menlo, monospace", fontSize: "15px", color: "#fff" }), "00:00:00"); scr.append(rec, tc);
        body.append(scr, h("div", abs(384, 36, 44, 44, { borderRadius: "50%", background: w.accent, boxShadow: "inset 0 -3px 0 rgba(0,0,0,.25)" })), h("div", abs(380, 110, 52, 52, { borderRadius: "50%", border: "5px solid #3a3a3a" })));
        const tri = layer(450, 470); [[225, 330, 120, 470], [225, 330, 330, 470], [225, 330, 225, 455]].forEach(([x1, y1, x2, y2]) => tri.append(svg("line", { x1, y1, x2, y2, stroke: S.ink, "stroke-width": 7, "stroke-linecap": "round" })));
        tri.append(svg("rect", { x: 200, y: 322, width: 50, height: 22, rx: 6, fill: S.ink })); cam.append(tri, hump, body); C.append(cam); k.d.add(cam, "focus-in", k.at + 0.3);
        k.d.win(rec, k.at + 0.7); along(k, (t) => { const s0 = Math.max(0, t - (k.at + 0.7)), fr = Math.floor((s0 % 1) * 30); tc.textContent = `00:${String(Math.floor(s0 / 60)).padStart(2, "0")}:${String(Math.floor(s0 % 60)).padStart(2, "0")}:${String(fr).padStart(2, "0")}`.slice(3); });
        (f.rows || []).slice(0, 4).forEach((r, i) => { const el = h("div", abs(60, 740 + i * 62, 840, null, { textAlign: "center", whiteSpace: "nowrap", color: S.ink }));
          el.append(h("span", { fontFamily: SERIF(w), fontStyle: "italic", fontSize: tsz(r.soft, 34) + "px", color: S.mute, marginRight: "10px" }, r.soft || ""), h("span", { fontFamily: w.font, fontWeight: 800, fontSize: tsz(r.main, 50) + "px", lineHeight: tlh(r.main, 1.1), letterSpacing: isMy(r.main) ? "0" : "-.035em" }, r.main || ""));
          C.append(el); k.d.add(el, "mask-up", when(k, f, i, 0.45, 1.0)); }); } },

    "wave-path": { name: "Steps on a drawn path", kind: "diagram", sfx: "tick", accent: B2,
      when: "A process in 3–5 steps, or a chapter recap ('trained it, planned the video, it built the animations, sound design'): one line draws through the steps and each one lights as the pen reaches it.",
      fill: { title: "Content strategy", steps: [{ label: "Come up with ideas" }, { label: "Write a script" }, { label: "Speak to a camera" }] },
      recipe: { pattern: "one pen line through numbered stops", from: kfrom("A three-step path, drawn in") + " + the chapter wave that opens his final reel",
        timing: "title masks up 0 s · the pen draws the path at an even speed from 0.3 s to the beat's last third (ease none: a hand moving steadily) · each stop's dot rings on as the pen reaches it, its pill focus-pulls in 0.05 s later, its number writes on beside it · on 16:9 the path runs left → right as a wave, labels above and below in turn",
        layers: "paper (or tone dark: warm black, white line, glowing accent dots) · the path (ink 3 px with a pen tip) · per stop: ring + dot, a white pill with the label, a big serif number", type: "pill 30 px Geist 700; number 72 px Instrument Serif italic; wave labels 44 px Geist 600 + 26 px soft sub",
        colour: "ink line, accent dots, white pills (paper) / white line + accent dots + white labels (dark)", variations: ["3–5 stops", "vertical S (9:16 default) or wave (16:9, or fill.wave true)", "fill.steps[i].sub: a soft second line"] },
      build(b, f, k) { const wide = f.wave != null ? !!f.wave : k.W > k.H * 1.2, st = (f.steps || []).slice(0, 5), n = Math.max(1, st.length), w = k.w;
        const S = s4Stage(b, k, f, wide ? 1600 : 960, wide ? 700 : 1000), C = S.c, lay = layer(wide ? 1600 : 960, wide ? 700 : 1000); C.append(lay);
        if (f.title) s4Head(S, k, 40, wide ? 30 : 60, wide ? 1520 : 880, f.title, wide ? 70 : 76, k.at);
        const pts = st.map((_, i) => wide ? [140 + (i + 0.5) * (1320 / n), i % 2 ? 470 : 300] : [i % 2 ? 300 : 660, 260 + (i + 0.5) * (640 / n)]);
        const P0 = wide ? [20, 420] : [480, 190], P1 = wide ? [1580, pts.length % 2 ? 380 : 420] : [480, 960];
        const all = [P0, ...pts, P1]; let d = `M${P0[0]} ${P0[1]}`; for (let i = 1; i < all.length; i++) { const a = all[i - 1], c = all[i]; d += wide ? ` C${(a[0] + c[0]) / 2} ${a[1]} ${(a[0] + c[0]) / 2} ${c[1]} ${c[0]} ${c[1]}` : ` C${a[0]} ${(a[1] + c[1]) / 2} ${c[0]} ${(a[1] + c[1]) / 2} ${c[0]} ${c[1]}`; }
        const t0 = k.at + 0.3, dur = Math.min(2.2, Math.max(1.2, (k.to - k.at) * 0.45)), segs = all.length - 1;
        b3Pen(k, lay, d, t0, dur, { color: S.lite ? "rgba(20,20,20,.55)" : "rgba(255,255,255,.85)", sw: 3, ease: "none" });
        pts.forEach((p, i) => { const tt = t0 + dur * ((i + 1) / segs) - 0.02, ring = h("div", abs(p[0] - 17, p[1] - 17, 34, 34, { borderRadius: "50%", border: `3px solid ${w.accent}`, background: S.lite ? "#fff" : "#0e0d0c", display: "grid", placeItems: "center", boxShadow: S.lite ? "none" : GLOW.halo(w, 30, 0.7) }));
          ring.append(h("div", { width: "14px", height: "14px", borderRadius: "50%", background: w.accent })); C.append(ring); k.d.add(ring, "chip-pop", tt);
          const s = st[i] || {}; if (wide) { const up = i % 2 === 0, lb = h("div", abs(p[0] - 260, up ? p[1] - 120 : p[1] + 34, 520, null, { textAlign: "center", color: S.ink }));
            lb.append(h("div", { fontFamily: w.font, fontWeight: 600, fontSize: tsz(s.label, 44) + "px", lineHeight: tlh(s.label, 1.1), letterSpacing: isMy(s.label) ? "0" : "-.03em" }, s.label || ""));
            if (s.sub) lb.append(h("div", { fontFamily: w.font, fontSize: tsz(s.sub, 26) + "px", color: S.mute, marginTop: "4px" }, s.sub)); if (up && s.sub) lb.style.top = p[1] - 150 + "px";
            C.append(lb); k.d.add(lb, "focus-in", tt + 0.05); return; }
          const left = p[0] > 480, pill = h("div", abs(left ? p[0] - 440 : p[0] + 34, p[1] - 38, 400, 76, { display: "flex", alignItems: "center", justifyContent: "center", background: S.card, borderRadius: "999px", boxShadow: S.shadow, fontFamily: w.font, fontWeight: 700, fontSize: tsz(s.label, 30) + "px", lineHeight: tlh(s.label, 1.1), color: S.ink, padding: "0 26px", textAlign: "center" }), s.label || "");
          const nb = h("div", abs(left ? p[0] + 34 : p[0] - 150, p[1] - 46, 116, null, { textAlign: left ? "left" : "right", fontFamily: SERIF(w), fontStyle: "italic", fontSize: "72px", lineHeight: "1", color: S.ink }), s.n || String(i + 1).padStart(2, "0"));
          C.append(pill, nb); k.d.add(pill, "focus-in", tt + 0.05); k.d.add(nb, "write-on", tt + 0.12); }); } },

    "funnel-3d": { name: "A funnel built in 3D", kind: "diagram", sfx: "tick", accent: B2,
      when: "A path from many to few, worked backwards: 'we work backwards from the offer — a really clear customer journey'. The funnel builds layer by layer, the last one in the accent.",
      fill: { kicker: "we work backwards", head: "from the offer", layers: ["Audience", "Content", "Offer"], line: "a really clear", big: "customer journey" },
      recipe: { pattern: "stacked 3D layers + side arrow", from: kfrom("A funnel, built in 3D"),
        timing: "kicker + head 0 / 0.15 s · each layer settles in top → bottom, 0.22 s apart, from 0.35 s · the side arrow draws down beside them as they land · the bottom line + big words mask up after the last layer",
        layers: "paper · 3–4 frustum layers (light grey gradients with a white rim; the last in the accent) · a thin arrow on the right · labels on each layer", type: "layer labels 34 px Geist 800; head 82 px; big 72 px",
        colour: "pale greys with white rims, the last layer + its white label in the accent", variations: ["3–4 layers", "arrow down (default) or up for 'work backwards'"] },
      build(b, f, k) { const S = s4Stage(b, k, f), w = k.w, C = S.c, ly = (f.layers || []).slice(0, 4), n = Math.max(1, ly.length), lay = layer(960, 1000);
        s4Kick(S, k, 60, 70, 840, f.kicker, 46, k.at); s4Head(S, k, 40, 126, 880, f.head, 82, k.at + 0.15); C.append(lay);
        const topY = 290, hgt = 110, gapY = 18, w0 = 560, wN = 200, cx = 480;
        ly.forEach((lb, i) => { const y = topY + i * (hgt + gapY), wt = w0 - (w0 - wN) * (i / n), wb = w0 - (w0 - wN) * ((i + 1) / n), last = i === n - 1, g = layer(960, 1000), ry = 18;
          const fillTop = last ? tint(w.accent, 0.25) : "#ffffff", side = last ? w.accent : S.lite ? "#d9d5ce" : "#3a3836";
          g.append(svg("path", { d: `M${cx - wt / 2} ${y} L${cx - wb / 2} ${y + hgt} A${wb / 2} ${ry * 0.8} 0 0 0 ${cx + wb / 2} ${y + hgt} L${cx + wt / 2} ${y} Z`, fill: side }), svg("ellipse", { cx, cy: y, rx: wt / 2, ry, fill: fillTop, stroke: "rgba(255,255,255,.9)", "stroke-width": 2 }));
          const wrap = h("div", abs(0, 0, 960, 1000)); wrap.append(g); const tx = h("div", abs(cx - wb / 2, y + hgt * 0.32, wb, null, { textAlign: "center", fontFamily: w.font, fontWeight: 800, fontSize: tsz(lb, 34) + "px", lineHeight: tlh(lb, 1.1), letterSpacing: isMy(lb) ? "0" : "-.02em", color: last ? onAccent(w) : S.ink }), lb);
          wrap.append(tx); C.append(wrap); k.d.add(wrap, "settle-in", k.at + 0.35 + i * 0.22); });
        const yA = topY - 10, yB = topY + n * (hgt + gapY) - gapY; b3Pen(k, lay, `M${cx + w0 / 2 + 50} ${yA} L${cx + w0 / 2 + 50} ${yB} M${cx + w0 / 2 + 38} ${yB - 14} L${cx + w0 / 2 + 50} ${yB} L${cx + w0 / 2 + 62} ${yB - 14}`, k.at + 0.4, 0.22 * n + 0.3, { color: S.lite ? "rgba(20,20,20,.45)" : "rgba(255,255,255,.6)", sw: 3 });
        const tL = k.at + 0.4 + n * 0.22 + 0.3; s4Kick(S, k, 60, yB + 50, 840, f.line, 44, tL); s4Head(S, k, 40, yB + 104, 880, f.big, 72, tL + 0.2); } },

    "magazine-cover": { name: "A magazine cover of the person", kind: "picture", sfx: "pop", accent: B2,
      when: "A person known for the thing the line says: 'he's winning with his personal brand'. Their cover lands with a masthead of their name; the accent label says what they're known for.",
      fill: { kicker: "is winning with his", label: "personal brand", mast: "THE NAME", issue: "The personal brand issue", vol: "Vol. 01" },
      recipe: { pattern: "cover = credibility", from: kfrom("A GARYVEE magazine cover"),
        timing: "kicker writes on 0 s, the label pops 0.2 s · the cover settles in 0.35 s · the masthead masks up across it 0.55 s · issue line writes on 0.8 s",
        layers: "paper + one pen squiggle · kicker + accent label · a white cover with a shadow: masthead (heavy, the full width), a hairline + issue / volume caps, the person's picture (fill.img / fill.src: a real, licensed picture of the person the line names; never a look-alike)", type: "masthead heavy ~110 px fitted to the cover; issue 14 px caps",
        colour: "white cover, ink masthead, the label is the one accent", variations: ["masthead: the person's name or the topic", "picture: still (img) or clip (src)"] },
      build(b, f, k) { const S = s4Stage(b, k, f), w = k.w, C = S.c, lay = layer(960, 1000);
        lay.append(svg("path", { d: "M70 880 C140 800 200 940 150 900 C110 870 160 820 230 860", fill: "none", stroke: S.lite ? "rgba(20,20,20,.35)" : "rgba(255,255,255,.3)", "stroke-width": 3, "stroke-linecap": "round" })); C.append(lay); k.d.add(lay, "fade", k.at + 0.4);
        s4Kick(S, k, 60, 60, 840, f.kicker, 44, k.at); s4Label(S, k, 60, 116, 840, f.label, 58, k.at + 0.2);
        const cv = h("div", abs(225, 230, 510, 680, { background: "#fbfaf8", boxShadow: "0 30px 70px rgba(30,20,10,.28)", borderRadius: "4px", overflow: "hidden" })); C.append(cv); k.d.add(cv, "settle-in", k.at + 0.35);
        const mw = h("div", abs(18, 14, 474, null, { textAlign: "center" })), ms = h("span", { display: "inline-block", whiteSpace: "nowrap", fontFamily: w.font, fontWeight: 900, fontSize: "112px", lineHeight: "1", letterSpacing: isMy(f.mast) ? "0" : "-.06em", color: "#111" }, f.mast || "");
        mw.append(ms); cv.append(mw); shrinkFit(k, ms, 474); k.d.add(mw, "mask-up", k.at + 0.55);
        const il = h("div", abs(18, 134, 474, 22, { display: "flex", justifyContent: "space-between", borderTop: "2px solid #111", paddingTop: "4px", fontFamily: w.font, fontWeight: 700, fontSize: "13px", letterSpacing: ".14em", textTransform: "uppercase", color: "#111" }));
        il.append(h("span", {}, f.issue || ""), h("span", {}, f.vol || "")); cv.append(il); k.d.add(il, "write-on", k.at + 0.8);
        const ph = h("div", abs(18, 168, 474, 494, { overflow: "hidden", background: "#ddd" })); ph.append(s4Shot(k, f.img ? { img: f.img } : f.src ? { src: f.src, from: f.from } : {}, 2)); cv.append(ph); } },

    "pen-circle-stack": { name: "Stacked headline with a pen circle", kind: "title", sfx: "pop", accent: B2,
      when: "A claim in three beats with a soft payoff: 'new ideas, new scripts, hitting record — every single time'. Three heavy rows stack, the serif payoff gets circled by a pen.",
      fill: { rows: ["New ideas", "New scripts", "Hitting record"], serif: "every single time", note: "Script #12" },
      recipe: { pattern: "stack + circled payoff", from: kfrom("Stacked headline with a pen circle"),
        timing: "each row masks up on its word (0.22 s apart) · the serif payoff writes on after the last row · the accent ring draws round it in 0.55 s (power2.inOut) with a pen tip, overshooting its start like a marker · the paper note settles in bottom-left 0.3 s later",
        layers: "paper · 2–4 heavy uppercase rows · serif payoff · hand-drawn accent ellipse · a tilted paper note with a serif title and three accent lines", type: "rows ~104 px Geist 900 uppercase, line height .9; payoff 78 px Instrument Serif italic",
        colour: "ink rows, the ring + note lines in the accent", variations: ["2–4 rows", "no note"] },
      build(b, f, k) { const S = s4Stage(b, k, f), w = k.w, C = S.c, rows = (f.rows || []).slice(0, 4), lay = layer(960, 1000), y0 = 300 - rows.length * 20;
        rows.forEach((r, i) => { const el = h("div", abs(40, y0 + i * 96, 880, null, { textAlign: "center" })), sp = h("span", { display: "inline-block", whiteSpace: "nowrap", fontFamily: w.font, fontWeight: 900, fontSize: capPx(tsz(r, 104), r) + "px", lineHeight: tlh(r, 0.92), letterSpacing: isMy(r) ? "0" : "-.05em", textTransform: isMy(r) ? "none" : "uppercase", color: S.ink }, r);
          el.append(sp); C.append(el); shrinkFit(k, sp, 860); k.d.add(el, "mask-up", when(k, f, i, 0.22, 0.1)); });
        const yS = y0 + rows.length * 96 + 20, tS = when(k, f, rows.length, 0.22, 0.1) + 0.1, px = tsz(f.serif, 78), wd = Math.min(820, b3Wid(f.serif, px, SERIF(w), 400) * 1.05 + 20);
        const se = h("div", abs(40, yS, 880, null, { textAlign: "center", fontFamily: SERIF(w), fontStyle: "italic", fontSize: px + "px", lineHeight: tlh(f.serif, 1.15), color: S.ink }), f.serif || ""); C.append(se); k.d.add(se, "write-on", tS);
        C.append(lay); b3Pen(k, lay, s4Ring(480, yS + px * 0.6, wd / 2 + 26, px * 0.62), tS + 0.35, 0.55, { color: w.accent, sw: 5 });
        if (f.note) { const nt = h("div", abs(60, yS + 170, 300, 210, { background: "#fbfaf6", boxShadow: "0 18px 40px rgba(40,30,20,.18)", transform: "rotate(-9deg)", padding: "22px 24px", borderRadius: "4px" }));
          nt.append(h("div", { fontFamily: SERIF(w), fontStyle: "italic", fontSize: tsz(f.note, 32) + "px", color: "#222", marginBottom: "18px" }, f.note), ...[0.9, 0.7, 0.8].map((x) => h("div", { width: x * 100 + "%", height: "7px", borderRadius: "4px", background: tint(w.accent, 0.15), margin: "0 0 14px" })));
          C.append(nt); k.d.add(nt, "settle-in", tS + 0.7); } } },

    "select-box": { name: "Selection box on the key words", kind: "title", sfx: "click", accent: B2,
      when: "Naming who and what it's really about: 'you're helping a real person with a real problem'. A design-tool selection box drags round the key words while a cursor pulls its corner.",
      fill: { kicker: "you're helping", head: "a real person", line: "with", big: "a real problem" },
      recipe: { pattern: "editor selection = 'this, exactly'", from: kfrom("Selection box on the key words"),
        timing: "kicker + head 0 / 0.15 s · the bust in its dashed circle focus-pulls in 0.35 s · the soft line writes on, the big words mask up · the cursor drags a selection box from their top-left to bottom-right in 0.5 s (power2.inOut) · the four handles cut on as it lets go",
        layers: "paper · a soft grey bust in a dashed circle · kicker / head / line / big words · a hairline selection box with four square handles + the cursor", type: "head 80 px, big 76 px Geist 800; kicker 48 px serif",
        colour: "ink, an accent hairline box with white handles", variations: ["box round the head instead (fill.on 'head')", "no bust: just the words"] },
      build(b, f, k) { const S = s4Stage(b, k, f), w = k.w, C = S.c;
        s4Kick(S, k, 60, 70, 840, f.kicker, 48, k.at); s4Head(S, k, 40, 126, 880, f.head, 80, k.at + 0.15);
        const bust = h("div", abs(330, 250, 300, 300, { borderRadius: "50%", border: `3px dashed ${S.lite ? "rgba(20,20,20,.3)" : "rgba(255,255,255,.35)"}`, overflow: "hidden" })), bs = layer(300, 300);
        bs.append(svg("circle", { cx: 150, cy: 120, r: 54, fill: S.lite ? "#cfcbc5" : "#4a4744" }), svg("path", { d: "M50 300 C55 210 100 185 150 185 C200 185 245 210 250 300 Z", fill: S.lite ? "#bdb8b1" : "#3e3b38" })); bust.append(bs); C.append(bust); k.d.add(bust, "focus-in", k.at + 0.35);
        const tW = k.at + 0.8; s4Kick(S, k, 60, 600, 840, f.line, 44, tW); const bigPx = capPx(tsz(f.big, 76), f.big), big = s4Head(S, k, 40, 656, 880, f.big, 76, tW + 0.2);
        const bw = Math.min(860, b3Wid(f.big, bigPx, w.font, 800) * 0.93) + 40, bh = bigPx * 1.2 + 16, bx = 480 - bw / 2, by = 652, box = h("div", abs(bx, by, bw, bh, { border: `2.5px solid ${w.accent}`, transformOrigin: "0 0" })), cur = h("div", abs(0, 0, 34, 40, { zIndex: "4" }));
        cur.innerHTML = CURSOR; const hs = [[0, 0], [1, 0], [0, 1], [1, 1]].map(([x, y]) => { const q = h("div", abs(bx + x * bw - 8, by + y * bh - 8, 16, 16, { background: "#fff", border: `2.5px solid ${w.accent}` })); C.append(q); k.d.win(q, tW + 1.0); return q; });
        C.append(box, cur); const tD = tW + 0.45;
        along(k, (t) => { const p = seg(t, tD, 0.5, "power2.inOut"), pre = seg(t, tD - 0.35, 0.35, "power3.out"); box.style.visibility = t >= tD ? "visible" : "hidden"; box.style.width = Math.max(2, bw * p) + "px"; box.style.height = Math.max(2, bh * p) + "px";
          const cx = t < tD ? lerp(bx + bw + 120, bx, pre) : bx + bw * p, cy = t < tD ? lerp(by + bh + 160, by, pre) : by + bh * p; cur.style.left = (cx - 4).toFixed(1) + "px"; cur.style.top = (cy - 3).toFixed(1) + "px"; cur.style.visibility = t >= tD - 0.35 && t < tW + 1.6 ? "visible" : "hidden"; });
        void hs; void big; } },

    "folders-phone": { name: "Folders that fly into one phone", kind: "diagram", sfx: "pop", accent: B2,
      when: "Everything you already have becomes short-form: 'you already have the footage — YouTube videos, coaching calls, masterminds'. The folders open with your clips peeking out, then fly into one phone.",
      fill: { kicker: "You already have", head: "the footage", folders: [{ label: "YouTube videos" }, { label: "Coaching calls" }, { label: "Masterminds" }] },
      recipe: { pattern: "many sources → one screen", from: kfrom("Folders that fly into one phone"),
        timing: "kicker + head 0 / 0.15 s · each folder drops in on its word (0.35 s apart) with three of your clips peeking out · at the beat's last 40 % they fly on an arc into the phone (0.6 s power3.inOut, 0.08 s apart), shrinking as they go in · the phone screen lights with your clip as the last one lands",
        layers: "paper · 2–4 folders (back tab + front pocket in light greys) with the creator's own clips as cards · labels · a phone outline (faint until it fills)", type: "labels 26 px Geist 700",
        colour: "pale grey folders, ink labels, the phone fills with the clip", variations: ["2–4 folders", "phone or a laptop (fill.into 'laptop')"] },
      build(b, f, k) { const S = s4Stage(b, k, f), w = k.w, C = S.c, fs = (f.folders || []).slice(0, 4), n = Math.max(1, fs.length), fw = Math.min(250, 860 / n - 30), gap = (900 - n * fw) / (n + 1);
        s4Kick(S, k, 60, 90, 840, f.kicker, 46, k.at); s4Head(S, k, 40, 146, 880, f.head, 84, k.at + 0.15);
        const ph = h("div", abs(370, 560, 220, 400, { borderRadius: "34px", border: `4px solid ${S.lite ? "rgba(20,20,20,.16)" : "rgba(255,255,255,.18)"}`, overflow: "hidden" })), scr = h("div", abs(8, 8, 196, 376, { borderRadius: "26px", overflow: "hidden" }));
        scr.append(s4Shot(k, (f.items || [])[0], 0)); ph.append(scr); C.append(ph); k.d.add(ph, "fade", k.at + 0.3);
        const tF = k.at + Math.max(1.6, (k.to - k.at) * 0.58); k.d.win(scr, tF + 0.6 + (n - 1) * 0.08);
        fs.forEach((fo, i) => { const x0 = 30 + gap + i * (fw + gap), y0 = 300, outer = h("div", abs(x0, y0, fw, fw * 0.9 + 50)), inner = h("div", abs(0, 0, fw, fw * 0.9 + 50, { transformOrigin: "50% 50%" }));
          const back = h("div", abs(0, 0, fw, fw * 0.75, { background: "linear-gradient(180deg,#d4d1cb,#c2beb7)", borderRadius: "14px" })), tab = h("div", abs(14, -16, fw * 0.4, 24, { background: "#d4d1cb", borderRadius: "10px 10px 0 0" }));
          const cards = [0, 1, 2].map((j) => { const cd = h("div", abs(fw * 0.1 + j * fw * 0.24, 12 - j * 3, fw * 0.4, fw * 0.32, { borderRadius: "8px", overflow: "hidden", transform: `rotate(${(j - 1) * 6}deg)`, boxShadow: "0 6px 14px rgba(0,0,0,.25)" })); cd.append(s4Shot(k, (f.items || [])[i * 3 + j + 1], i * 3 + j + 1)); return cd; });
          const front = h("div", abs(0, fw * 0.24, fw, fw * 0.56, { background: "linear-gradient(180deg,#e6e3de,#cfcbc4)", borderRadius: "14px", boxShadow: "inset 0 2px 0 rgba(255,255,255,.7), 0 14px 26px rgba(40,30,20,.18)" }));
          const lb = h("div", abs(-20, fw * 0.84, fw + 40, null, { textAlign: "center", fontFamily: w.font, fontWeight: 700, fontSize: tsz(fo.label, 26) + "px", lineHeight: tlh(fo.label, 1.15), color: S.ink }), fo.label || "");
          inner.append(tab, back, ...cards, front, lb); outer.append(inner); C.append(outer); k.d.add(outer, "drop-in", when(k, f, i, 0.35, 0.45));
          const tx = 480 - (x0 + fw / 2), ty = 760 - (y0 + fw * 0.45);
          along(k, (t) => { const p = seg(t, tF + i * 0.08, 0.6, "power3.inOut"), arc = Math.sin(Math.PI * p) * -90; inner.style.transform = p > 0 ? `translate(${(tx * p).toFixed(1)}px, ${(ty * p + arc).toFixed(1)}px) scale(${(1 - 0.78 * p).toFixed(3)})` : "none";
            inner.style.opacity = (p < 0.85 ? 1 : 1 - (p - 0.85) / 0.15).toFixed(3); lb.style.opacity = (1 - clamp01(p * 3)).toFixed(3); }); }); } },

    "two-phones": { name: "Old clip, new clip on two phones", kind: "compare", sfx: "pop", accent: B2,
      when: "A before → after of a clip or a post: 'cut each moment into its own reel — the old clip, the new clip'. Two phones, joined by one hand-drawn line.",
      fill: { kicker: "Step three", head: "", left: { label: "Old clip", title: "Stop creating content" }, right: { label: "New clip", title: "Post what you filmed" } },
      recipe: { pattern: "two screens joined by a pen line", from: kfrom("Old clip, new clip on two phones"),
        timing: "kicker 0 s · the left phone focus-pulls in 0.15 s, its pill 0.35 s · the pen draws a looping line from it to the right 0.7 s (0.7 s) · the right phone focus-pulls in as the line arrives, its pill with the accent dot 0.2 s later",
        layers: "paper · two phone frames with the creator's own clips + a white title bar at the top of each screen · a looping pen line between them · pills (grey dot = old, accent dot = new)", type: "screen title 20 px Geist 800; pills 26 px Geist 700",
        colour: "ink line and frames, the new pill's dot in the accent", variations: ["labels: old/new, before/after, theirs/yours", "a third phone (no)"] },
      build(b, f, k) { const S = s4Stage(b, k, f), w = k.w, C = S.c, lay = layer(960, 1000);
        s4Kick(S, k, 60, 120, 840, f.kicker, 50, k.at); if (f.head) s4Head(S, k, 40, 176, 880, f.head, 72, k.at + 0.15); C.append(lay);
        const phone = (x, side, i, t) => { const it = f[side] || {}, fr = h("div", abs(x, 310, 270, 480, { borderRadius: "34px", background: "#141414", padding: "9px", boxShadow: S.shadow }));
          const sc = h("div", { position: "relative", width: "100%", height: "100%", borderRadius: "26px", overflow: "hidden" }); sc.append(s4Shot(k, it.src ? { src: it.src, from: it.from } : it.img ? { img: it.img } : {}, i + 4));
          if (it.title) sc.append(h("div", abs(12, 14, 228, null, { background: "#fff", borderRadius: "8px", padding: "8px 10px", fontFamily: w.font, fontWeight: 800, fontSize: tsz(it.title, 20) + "px", lineHeight: tlh(it.title, 1.15), color: "#111", boxShadow: "0 6px 14px rgba(0,0,0,.25)" }), it.title));
          fr.append(sc); C.append(fr); k.d.add(fr, "focus-in", t);
          const pl = h("div", abs(x + 35, 815, 200, 56, { display: "flex", alignItems: "center", justifyContent: "center", gap: "10px", background: S.card, borderRadius: "999px", boxShadow: S.shadow, fontFamily: w.font, fontWeight: 700, fontSize: tsz(it.label, 26) + "px", color: S.ink }));
          pl.append(h("div", { width: "12px", height: "12px", borderRadius: "50%", background: side === "right" ? w.accent : S.lite ? "#9a958e" : "#777" }), it.label || ""); C.append(pl); k.d.add(pl, "drop-in", t + 0.2); };
        phone(110, "left", 0, k.at + 0.15); b3Pen(k, lay, "M385 520 C450 470 470 610 430 600 C390 590 420 500 480 520 C530 535 540 560 575 540", k.at + 0.7, 0.7, { color: S.lite ? "rgba(20,20,20,.7)" : "rgba(255,255,255,.8)", sw: 3.5 });
        phone(580, "right", 1, k.at + 1.35); } },

    // -- APP UI REBUILT: the real screen the line names, rebuilt so it moves -------------------------------------------------------
    "replay-graph": { name: "Most-replayed graph on a video", kind: "ui", sfx: "tick", accent: B2,
      when: "Where people rewatch a video: 'this is the part everyone replays'. A video player with your clip, the replay curve sweeps across the scrubber and its peak gets a tag.",
      fill: { title: "Stop filming more and start capturing", channel: "Your channel", tag: "Most replayed", time: "21:12 / 31:08", peak: 0.62, tone: "dark" },
      recipe: { pattern: "player + heat curve + peak tag", from: kfrom("YouTube’s “most replayed” graph"),
        timing: "the player focus-pulls in 0 s · the curve sweeps left → right over the scrubber 0.4–1.6 s (power2.inOut) while the progress fills behind it · the peak's dot + tag pop as the sweep passes it · title / channel row write on 0.3 s / 0.5 s under the player",
        layers: "dark page (or paper) · a player with the creator's own clip, a time chip, a scrubber with a soft white heat curve and an accent progress line · peak dot + tag · title, avatar + channel + subscribe pill, three action chips", type: "title 36 px Geist 700; channel 24 px; tag 20 px",
        colour: "white UI on near-black, the progress + peak in the accent (no platform logos)", variations: ["peak anywhere (fill.peak 0–1)", "tone paper: a light player page"] },
      build(b, f, k) { const S = s4Stage(b, k, { tone: f.tone || "dark" }), w = k.w, C = S.c, pk = clamp01(f.peak == null ? 0.62 : f.peak);
        const pl = h("div", abs(20, 160, 920, 518, { borderRadius: "18px", overflow: "hidden", background: "#000", boxShadow: S.shadow })); pl.append(s4Shot(k, f.src ? { src: f.src, from: f.from } : {}, 3)); C.append(pl); k.d.add(pl, "focus-in", k.at);
        const shade = h("div", abs(0, 330, 920, 188, { background: "linear-gradient(180deg, rgba(0,0,0,0), rgba(0,0,0,.75))" })); pl.append(shade);
        const gW = 860, gx = 30, gy = 470, cv = layer(920, 518), ptsA = []; for (let i = 0; i <= 60; i++) { const u = i / 60, v = 0.18 + 0.12 * Math.sin(u * 11) * Math.sin(u * 3.1) + 0.9 * Math.exp(-Math.pow((u - pk) / 0.045, 2)); ptsA.push([gx + u * gW, gy - Math.max(0.05, v) * 70]); }
        const area = svg("path", { d: `M${gx} ${gy} ` + ptsA.map((q) => "L" + q[0].toFixed(1) + " " + q[1].toFixed(1)).join(" ") + ` L${gx + gW} ${gy} Z`, fill: "rgba(255,255,255,.28)" }), track = svg("rect", { x: gx, y: gy, width: gW, height: 5, rx: 2.5, fill: "rgba(255,255,255,.3)" }), prog = svg("rect", { x: gx, y: gy, width: 0, height: 5, rx: 2.5, fill: w.accent });
        const pkx = gx + pk * gW, pky = Math.min(...ptsA.map((q) => q[1])), dot = svg("circle", { cx: pkx, cy: pky, r: 7, fill: "#fff", stroke: w.accent, "stroke-width": 3 });
        cv.append(area, track, prog, dot); pl.append(cv);
        const tag = h("div", abs(pkx - 90, pky - 52, 180, 36, { display: "flex", alignItems: "center", justifyContent: "center", background: "rgba(20,20,20,.85)", borderRadius: "8px", fontFamily: w.font, fontWeight: 600, fontSize: tsz(f.tag, 20) + "px", color: "#fff" }), f.tag || ""); pl.append(tag);
        const tm = h("div", abs(gx, gy + 14, 220, 24, { fontFamily: w.font, fontSize: "18px", color: "rgba(255,255,255,.85)" }), f.time || ""); pl.append(tm);
        const tS = k.at + 0.4, tP = tS + 1.2 * pk; k.d.add(tag, "chip-pop", tP); k.d.win(dot, tP);
        along(k, (t) => { const p = seg(t, tS, 1.2, "power2.inOut"); area.style.clipPath = `inset(0 ${((1 - p) * 100).toFixed(2)}% 0 0)`; prog.setAttribute("width", (gW * Math.min(p, pk)).toFixed(1)); });
        const ti = h("div", abs(20, 700, 920, null, { fontFamily: w.font, fontWeight: 700, fontSize: tsz(f.title, 36) + "px", lineHeight: tlh(f.title, 1.2), color: S.ink }), f.title || ""); C.append(ti); k.d.add(ti, "write-on", k.at + 0.3);
        const ch = h("div", abs(20, 770, 920, 56, { display: "flex", alignItems: "center", gap: "14px", fontFamily: w.font, fontSize: tsz(f.channel, 24) + "px", fontWeight: 600, color: S.ink })), av = h("div", { width: "50px", height: "50px", borderRadius: "50%", overflow: "hidden", position: "relative", flex: "none" });
        av.append(s4Shot(k, {}, 5)); ch.append(av, h("span", { flex: "1" }, f.channel || ""), h("span", { background: S.lite ? "#141414" : "#fff", color: S.lite ? "#fff" : "#111", borderRadius: "999px", padding: "10px 22px", fontWeight: 700, fontSize: "20px" }, "Subscribe")); C.append(ch); k.d.add(ch, "write-on", k.at + 0.5);
        const acts = h("div", abs(20, 846, 920, 48, { display: "flex", gap: "12px", fontFamily: w.font, fontSize: "18px", fontWeight: 600 })); ["♡  2.4K", "↗  Share", "↓  Save"].forEach((a) => acts.append(h("span", { background: S.lite ? "rgba(20,20,20,.07)" : "rgba(255,255,255,.1)", color: S.ink, borderRadius: "999px", padding: "12px 20px" }, a)));
        C.append(acts); k.d.add(acts, "fade", k.at + 0.7); } },

    "sort-top": { name: "Sort by popular → your top 5", kind: "ui", sfx: "click", accent: B2,
      when: "Picking your proven winners: 'step one — sort by popular, take your top five'. A grid of your videos, the cursor clicks Popular, the cards reshuffle into a ranked list with their views.",
      fill: { kicker: "Step one", tabs: ["Latest", "Popular", "Oldest"], title: "Sort by popular", top: "Your top 5", rows: [{ t: "1 video → 30 reels", v: "184K" }, { t: "Why you don't need new content", v: "92K" }, { t: "How I'd post every day", v: "61K" }, { t: "The clip method, explained", v: "38K" }, { t: "Stop filming from scratch", v: "27K" }] },
      recipe: { pattern: "grid → click → reshuffle into a ranked list", from: kfrom("Sort by popular: your top 5") + " + the card reshuffle in his final reel",
        timing: "kicker + tabs + six cards focus-pull in 0 s (cards 0.05 s apart) · the cursor glides to the second tab 0.5 s and clicks 0.95 s (the tab fills ink) · the title writes on · at the beat's middle the tabs and title focus out and the cards fly into the ranked rows (0.55 s power3.inOut, 0.06 s apart, the sixth drops away) · rank numbers, titles and views cut on per row · 'Your top 5' writes on and the accent pen rings it",
        layers: "paper · tabs · 2 × 3 cards of the creator's own clips (bar + views) · cursor · ranked rows (serif rank, thumb, title, views in the accent) · heading + ring", type: "rows 22 px Geist 700 + 26 px views; heading 64 px Geist 800; ranks 52 px serif italic",
        colour: "white cards on paper, the views + the ring in the accent", variations: ["3–5 rows", "tabs: any sort names"] },
      build(b, f, k) { const S = s4Stage(b, k, f), w = k.w, C = S.c, rows = (f.rows || []).slice(0, 5), tB = k.at + Math.max(1.3, Math.min(2.4, (k.to - k.at) * 0.35)), lay = layer(960, 1000);
        const kk = s4Kick(S, k, 60, 70, 840, f.kicker, 40, k.at); if (kk) k.d.add(kk, "focus-out", tB);
        const tabs = h("div", abs(230, 200, 500, 56, { display: "flex", justifyContent: "center", gap: "12px", fontFamily: w.font, fontWeight: 600, fontSize: "24px" })), tb = (f.tabs || []).slice(0, 3).map((x, i) => { const e = h("span", { padding: "10px 24px", borderRadius: "999px", background: i === 0 ? S.ink : S.lite ? "rgba(20,20,20,.07)" : "rgba(255,255,255,.1)", color: i === 0 ? (S.lite ? "#fff" : "#111") : S.ink }, x); tabs.append(e); return e; });
        C.append(tabs); k.d.add(tabs, "focus-in", k.at + 0.05); k.d.add(tabs, "focus-out", tB);
        const tClick = k.at + 0.95; if (tb[1]) { k.d.set(tb[1], { background: S.ink, color: S.lite ? "#fff" : "#111" }, tClick); k.d.set(tb[0], { background: S.lite ? "rgba(20,20,20,.07)" : "rgba(255,255,255,.1)", color: S.ink }, tClick); }
        const ti = s4Head(S, k, 40, 120, 880, f.title, 60, tClick + 0.1); if (ti) k.d.add(ti, "focus-out", tB);
        const gw = 400, gh = 225, grid = (i) => [70 + (i % 2) * (gw + 20), 290 + Math.floor(i / 2) * (gh + 20)], rowY = (i) => 290 + i * 118, thW = 170, thH = 96;
        for (let i = 0; i < 6; i++) { const [x, y] = grid(i), oc = h("div", abs(x, y, gw, gh)), cd = h("div", abs(0, 0, gw, gh, { borderRadius: "14px", overflow: "hidden", background: "#222", boxShadow: S.shadow, transformOrigin: "0 0" }));
          cd.append(s4Shot(k, (f.items || [])[i], i + 6)); oc.append(cd); C.append(oc); k.d.add(oc, "focus-in", k.at + 0.1 + i * 0.05);
          const ty = i < rows.length ? rowY(i) : y + 260, tx = i < rows.length ? 150 : x;
          along(k, (t) => { const p = seg(t, tB + 0.15 + i * 0.05, 0.45, "power3.inOut"), sx = lerp(1, thW / gw, i < rows.length ? p : 0), sy = lerp(1, thH / gh, i < rows.length ? p : 0);
            cd.style.transform = p > 0 ? `translate(${((tx - x) * p).toFixed(1)}px, ${((ty - y) * p).toFixed(1)}px) scale(${sx.toFixed(4)}, ${sy.toFixed(4)})` : "none"; cd.style.opacity = i < rows.length ? "1" : (1 - p).toFixed(3); }); }
        const cur = h("div", abs(0, 0, 34, 40, { zIndex: "5" })); cur.innerHTML = CURSOR; C.append(cur);
        along(k, (t) => { const p = seg(t, k.at + 0.5, 0.45, "power3.out"), press = t >= tClick && t < tClick + 0.12 ? 0.86 : 1; cur.style.left = lerp(760, 470, p) + "px"; cur.style.top = lerp(640, 230, p) + "px"; cur.style.transform = `scale(${press})`; cur.style.visibility = t >= k.at + 0.4 && t < tB ? "visible" : "hidden"; });
        const hd = s4Head(S, k, 40, 160, 880, f.top, 64, tB + 0.35); C.append(lay); const tw = Math.min(700, b3Wid(f.top, capPx(tsz(f.top, 64), f.top), w.font, 800) * 0.92) + 40; b3Pen(k, lay, s4Ring(480, 196, tw / 2 + 10, 50), tB + 0.6, 0.5, { color: w.accent, sw: 4.5 }); void hd;
        rows.forEach((r, i) => { const y = rowY(i), tR = tB + 0.6 + i * 0.07, rk = h("div", abs(60, y + 16, 80, null, { fontFamily: SERIF(w), fontStyle: "italic", fontSize: "52px", lineHeight: "1", color: S.ink, textAlign: "center" }), String(i + 1));
          const rw = h("div", abs(140, y, 760, thH + 8, { background: S.card, borderRadius: "14px", boxShadow: S.shadow, zIndex: "-1" })), tt = h("div", abs(340, y + 18, 400, null, { fontFamily: w.font, fontWeight: 700, fontSize: tsz(r.t, 22) + "px", lineHeight: tlh(r.t, 1.2), color: S.ink }), r.t || ""), vv = h("div", abs(760, y + 22, 120, null, { textAlign: "right", fontFamily: w.font, fontWeight: 800, fontSize: "28px", color: w.accent }), r.v || "");
          C.insertBefore(rw, C.firstChild); C.append(rk, tt, vv); k.d.add(rw, "fade", tR - 0.2); [rk, tt, vv].forEach((e, j) => k.d.add(e, "cut", tR + j * 0.04)); }); } },

    "source-cards": { name: "Video, podcast and call cards", kind: "ui", sfx: "pop", accent: B2,
      when: "The places your footage already lives: 'you've recorded YouTube videos, podcasts, coaching calls'. Three real-looking app cards stack up, numbered, each with your clip inside.",
      fill: { kicker: "", head: "you've recorded", items: [{ label: "YouTube video", title: "Stop filming more. Start capturing.", meta: "2 years ago", kind: "video" }, { label: "Podcast", title: "Stop creating content, start capturing it", meta: "EP 47", kind: "audio" }, { label: "Coaching call", title: "Coaching call", meta: "4 participants", kind: "call" }] },
      recipe: { pattern: "numbered stack of source screens", from: kfrom("YouTube, podcast and call cards"),
        timing: "head masks up 0 s · each card settles in on its word (0.55 s apart): its number + label cut on, the card rises, its live bit moves (the progress bar fills, the call timer runs)",
        layers: "paper · per source: a number dot + label, a card (video = white card with a REC chip; audio = dark card with play + progress; call = dark card with participant tiles + an accent End pill), the creator's own clip as the thumbnail", type: "label 22 px Geist 700; card title 26 px Geist 800; meta 18 px",
        colour: "white and near-black cards, the REC / progress / End in the accent (no platform logos)", variations: ["2–3 cards", "kinds: video, audio, call, doc"] },
      build(b, f, k) { const S = s4Stage(b, k, f), w = k.w, C = S.c, its = (f.items || []).slice(0, 3);
        s4Kick(S, k, 60, 70, 840, f.kicker, 40, k.at); s4Head(S, k, 40, f.kicker ? 120 : 80, 880, f.head, 70, k.at);
        its.forEach((it, i) => { const y = 220 + i * 255, t = when(k, f, i, 0.55, 0.35), dark = it.kind !== "video", wrap = h("div", abs(60, y, 840, 240));
          const lb = h("div", abs(0, 0, 840, 36, { display: "flex", alignItems: "center", gap: "12px", fontFamily: w.font, fontWeight: 700, fontSize: tsz(it.label, 22) + "px", color: S.ink }));
          lb.append(h("div", { width: "32px", height: "32px", borderRadius: "50%", background: S.ink, color: S.lite ? "#fff" : "#111", display: "grid", placeItems: "center", fontSize: "18px" }, String(i + 1)), it.label || "");
          const cd = h("div", abs(30, 46, 780, 186, { borderRadius: "20px", background: dark ? "#161616" : "#fff", boxShadow: S.shadow, display: "flex", gap: "20px", padding: "14px", color: dark ? "#fff" : "#111", fontFamily: w.font }));
          const th = h("div", { position: "relative", width: "280px", flex: "none", borderRadius: "12px", overflow: "hidden" }); th.append(s4Shot(k, it.src ? { src: it.src, from: it.from } : {}, i + 9));
          const tx = h("div", { flex: "1", display: "flex", flexDirection: "column", justifyContent: "center", gap: "10px", position: "relative" });
          const chip = h("span", { alignSelf: "flex-start", background: w.accent, color: onAccent(w), borderRadius: "6px", padding: "3px 10px", fontSize: "15px", fontWeight: 800, letterSpacing: ".08em" }, it.kind === "call" ? "LIVE" : it.kind === "audio" ? "NOW PLAYING" : "REC");
          tx.append(chip, h("div", { fontWeight: 800, fontSize: tsz(it.title, 26) + "px", lineHeight: tlh(it.title, 1.15) }, it.title || ""), h("div", { fontSize: "18px", opacity: 0.6 }, it.meta || ""));
          if (it.kind === "audio") { const bar = h("div", { height: "6px", borderRadius: "3px", background: "rgba(255,255,255,.2)", position: "relative", overflow: "hidden" }), fl = h("div", { position: "absolute", left: "0", top: "0", bottom: "0", width: "0%", background: w.accent }); bar.append(fl); tx.append(bar);
            along(k, (tt) => { fl.style.width = (8 + 60 * seg(tt, t + 0.3, Math.max(0.6, k.to - t - 0.4), "none")).toFixed(1) + "%"; }); }
          if (it.kind === "call") { const tm = h("span", { position: "absolute", right: "4px", top: "4px", fontSize: "18px", fontWeight: 700, color: w.accent }, "58:03"), end = h("span", { alignSelf: "flex-end", background: w.accent, color: onAccent(w), borderRadius: "999px", padding: "6px 18px", fontWeight: 800, fontSize: "16px" }, "End");
            tx.append(tm, end); along(k, (tt) => { const s0 = 3483 + Math.max(0, Math.floor(tt - t)); tm.textContent = `${Math.floor(s0 / 60)}:${String(s0 % 60).padStart(2, "0")}`; }); }
          cd.append(th, tx); wrap.append(lb, cd); C.append(wrap); k.d.add(wrap, "settle-in", t); }); } },

    "profile-circle": { name: "Profile with a pen circle", kind: "ui", sfx: "pop", accent: B2,
      when: "Proof on someone's own profile: 'look at his followers'. A phone with the profile page, a pen rings the number that matters.",
      fill: { app: "Profile", handle: "yourname", stats: [{ v: "11K", l: "posts" }, { v: "12.1M", l: "followers" }, { v: "7,647", l: "following" }], circle: 1, bio: ["Founder @yourbrand", "Investor · Speaker · Author"] },
      recipe: { pattern: "real profile + the one number ringed", from: kfrom("Instagram profile with a pen circle"),
        timing: "the app name masks up 0 s · the phone focus-pulls in 0.15 s · the accent pen rings the chosen stat 0.9 s (0.5 s) · the stat turns accent as the ring closes",
        layers: "paper · app name · a dark phone with a profile: handle row, avatar (the creator's own picture) in an accent ring, three stats, bio lines, three buttons, a strip of the creator's clips · hand-drawn accent ring", type: "stats 30 px Geist 800 + 18 px labels; handle 26 px",
        colour: "dark phone UI, the ring + the ringed number in the accent (no platform logos)", variations: ["ring any stat (fill.circle 0–2)", "app name: Instagram, TikTok, YouTube (written, never a logo)"] },
      build(b, f, k) { const S = s4Stage(b, k, f), w = k.w, C = S.c, lay = layer(960, 1000); s4Head(S, k, 40, 50, 880, f.app, 52, k.at);
        const ph = h("div", abs(210, 140, 540, 860, { borderRadius: "54px", background: "#0f0f0f", border: "10px solid #1f1f1f", boxShadow: S.shadow, overflow: "hidden", color: "#fff", fontFamily: w.font })); C.append(ph); k.d.add(ph, "focus-in", k.at + 0.15);
        ph.append(h("div", abs(36, 22, 200, 30, { fontWeight: 700, fontSize: "20px" }), "9:41"), h("div", abs(36, 70, 440, 34, { fontWeight: 700, fontSize: tsz(f.handle, 26) + "px" }), "‹   " + (f.handle || "")));
        const av = h("div", abs(36, 130, 120, 120, { borderRadius: "50%", padding: "5px", background: w.accent })), avi = h("div", { position: "relative", width: "100%", height: "100%", borderRadius: "50%", overflow: "hidden", border: "4px solid #0f0f0f" }); avi.append(s4Shot(k, f.img ? { img: f.img } : {}, 1)); av.append(avi); ph.append(av);
        const sts = (f.stats || []).slice(0, 3), stEls = sts.map((s, i) => { const col = h("div", abs(176 + i * 112, 150, 108, 80, { textAlign: "center" })), v = h("div", { fontWeight: 800, fontSize: tsz(s.v, 30) + "px" }, s.v || ""); col.append(v, h("div", { fontSize: "18px", opacity: 0.7 }, s.l || "")); ph.append(col); return v; });
        (f.bio || []).slice(0, 3).forEach((ln, i) => ph.append(h("div", abs(36, 270 + i * 32, 460, 30, { fontSize: tsz(ln, 20) + "px", opacity: i ? 0.75 : 1, fontWeight: i ? 400 : 600 }), ln)));
        const btn = h("div", abs(36, 390, 448, 50, { display: "flex", gap: "10px" })); ["Follow", "Message", "Contact"].forEach((x, i) => btn.append(h("div", { flex: "1", display: "grid", placeItems: "center", borderRadius: "12px", background: i ? "#262626" : w.accent, color: i ? "#fff" : onAccent(w), fontWeight: 700, fontSize: "19px" }, x))); ph.append(btn);
        for (let i = 0; i < 6; i++) { const t = h("div", abs(i % 3 * 174, 470 + Math.floor(i / 3) * 176, 172, 174, { overflow: "hidden" })); t.append(s4Shot(k, (f.items || [])[i], i + 2)); ph.append(t); }
        const ci = Math.max(0, Math.min(sts.length - 1, f.circle == null ? 1 : f.circle)), cx = 210 + 10 + 176 + ci * 112 + 54, cy = 140 + 10 + 150 + 40; C.append(lay);
        b3Pen(k, lay, s4Ring(cx, cy, 70, 44), k.at + 0.9, 0.5, { color: w.accent, sw: 5 }); if (stEls[ci]) k.d.set(stEls[ci], { color: w.accent }, k.at + 1.4); } },

    // -- CHEST GLASS: a small dark glass card under the chin, the face stays the point -------------------------------------------
    "glass-flop": { name: "Glass card that turns red", kind: "number", sfx: "hit", accent: B2,
      when: "A result that crashed: 'and it flops — 214 views'. A dark glass views card: the line climbs, then drops; the card cracks red and the low number counts in.",
      fill: { label: "Views", range: "Last 48h", value: 214, note: "98% vs your average" },
      recipe: { pattern: "climb → crash → card turns red", from: kfrom("Glass card that turns red"),
        timing: "the card focus-pulls in 0 s · the line draws up 0.2–0.8 s, then falls off a cliff 0.8–1.0 s (power4.in) · on the drop the card's tint and rim go red (0.25 s) and thin crack lines shoot from the impact (0.2 s) · the number counts up in red from 0.95 s, the note chip cuts on as it lands",
        layers: "the take · a dark glass card (label + range chip, the line chart, crack lines, the red number, the note)", type: "number 84 px Geist 800; label 22 px; note 18 px",
        colour: "white line on dark glass, then everything that failed in red #E5372B (the 'bad' colour, never the brand accent)", variations: ["any metric: views, sales, sign-ups", "chest-card (default) or the split / long-form side"] },
      build(b, f, k) { const w = k.w, W = k.W, H = k.H, cd = h("div", abs(0, 0, W, H, { borderRadius: "28px", background: "rgba(18,18,18,.72)", border: "2px solid rgba(255,255,255,.14)", backdropFilter: "blur(28px)", boxShadow: "0 24px 60px rgba(0,0,0,.5)", overflow: "hidden", fontFamily: w.font, color: "#fff" }));
        b.append(cd); k.d.add(cd, "focus-in", k.at); const tint0 = h("div", abs(0, 0, W, H, { background: "radial-gradient(120% 90% at 60% 60%, rgba(229,55,43,.55), rgba(229,55,43,.18) 60%, rgba(229,55,43,.1))", opacity: 0 })); cd.append(tint0);
        const hd = h("div", abs(26, 20, W - 52, 34, { display: "flex", justifyContent: "space-between", alignItems: "center", fontSize: tsz(f.label, 22) + "px", fontWeight: 600 })); hd.append(h("span", {}, f.label || ""), h("span", { fontSize: "16px", padding: "4px 12px", borderRadius: "999px", background: "rgba(255,255,255,.12)" }, f.range || "")); cd.append(hd);
        const gx = 26, gy = 70, gw = W - 52, gh = H * 0.42, lay = layer(W, H), ix = gx + gw * 0.72, iy = gy + gh * 0.08, ly = gy + gh;
        const pts = [[gx, gy + gh * 0.82], [gx + gw * 0.2, gy + gh * 0.66], [gx + gw * 0.38, gy + gh * 0.5], [gx + gw * 0.55, gy + gh * 0.3], [ix, iy]];
        const up = svg("path", { d: "M" + pts.map((q) => q[0].toFixed(1) + " " + q[1].toFixed(1)).join(" L"), fill: "none", stroke: "#fff", "stroke-width": 4, "stroke-linejoin": "round", "stroke-linecap": "round" }), dn = svg("path", { d: `M${ix} ${iy} L${ix + gw * 0.12} ${ly}`, fill: "none", stroke: "#E5372B", "stroke-width": 4.5, "stroke-linecap": "round" });
        const cracks = svg("g", { stroke: "rgba(255,120,110,.85)", "stroke-width": 1.6, fill: "none" }); for (let i = 0; i < 9; i++) { const a = (i / 9) * Math.PI * 2 + rnd(i, 4), r1 = 30 + rnd(i, 7) * 90; cracks.append(svg("path", { d: `M${ix + gw * 0.12} ${ly} L${ix + gw * 0.12 + Math.cos(a) * r1 * 0.5 + 6} ${ly + Math.sin(a) * r1 * 0.5} L${ix + gw * 0.12 + Math.cos(a + 0.2) * r1} ${ly + Math.sin(a + 0.2) * r1}` })); }
        lay.append(up, dn, cracks); cd.append(lay); k.d.draw(up, k.at + 0.2, { dur: 0.6, ease: "power2.out" }); k.d.draw(dn, k.at + 0.8, { dur: 0.2, ease: "power4.in" });
        const tD = k.at + 1.0; k.d.win(cracks, tD); k.d.fn(tD, 0.25, "power3.out", (p) => { tint0.style.opacity = p.toFixed(3); cd.style.borderColor = p > 0.5 ? "rgba(229,55,43,.9)" : "rgba(255,255,255,.14)"; });
        const nb = h("div", abs(26, H - 132, W - 52, null, { fontWeight: 800, fontSize: "84px", lineHeight: "1", letterSpacing: "-.04em", color: "#ff5a4e", textAlign: "center" }), "0"); cd.append(nb); k.d.win(nb, tD - 0.05); const o = num(f.value); k.d.count(nb, 0, o.n, tD - 0.05, { fmt: fmtNum(o), dur: 0.6 });
        const nt = h("div", abs(26, H - 40, W - 52, null, { textAlign: "center", fontSize: tsz(f.note, 18) + "px", color: "#ff8a80", fontWeight: 600 }), "↓ " + (f.note || "")); cd.append(nt); k.d.add(nt, "cut", tD + 0.6); } },

    "reach-bars": { name: "Shares vs likes, as bars", kind: "compare", sfx: "tick", accent: B2,
      when: "One metric beats another: 'shares get you five times the reach of likes'. A small glass card, two bars fill to their ratio, the winner in the accent.",
      fill: { kicker: "Reach", rows: [{ label: "Shares", v: 5, mark: "5×" }, { label: "Likes", v: 1, mark: "1×" }] },
      recipe: { pattern: "two bars, one winner", from: kfrom("Shares vs likes, as bars"),
        timing: "the card focus-pulls in 0 s · each row's label cuts on, its bar fills to its ratio on its word (0.6 s power3.out, 0.25 s apart) · the marks count in at the bar ends",
        layers: "the take · a dark glass card: kicker, 2–3 rows (icon dot, label, a track + fill, the mark)", type: "label 26 px Geist 650; marks 24 px Geist 800",
        colour: "the winning bar in the accent, the rest light grey", variations: ["2–3 rows", "marks: ×, %, plain numbers"] },
      build(b, f, k) { const w = k.w, W = k.W, H = k.H, rs = (f.rows || []).slice(0, 3), mx = Math.max(...rs.map((r) => +r.v || 0), 1);
        const cd = h("div", abs(0, Math.max(0, H - (90 + rs.length * 84)), W, 90 + rs.length * 84, { borderRadius: "26px", background: "rgba(18,18,18,.72)", border: "2px solid rgba(255,255,255,.14)", backdropFilter: "blur(28px)", boxShadow: "0 24px 60px rgba(0,0,0,.5)", fontFamily: w.font, color: "#fff", padding: "22px 28px" }));
        b.append(cd); k.d.add(cd, "focus-in", k.at); cd.append(h("div", { fontSize: tsz(f.kicker, 20) + "px", fontWeight: 600, opacity: 0.6, marginBottom: "12px" }, f.kicker || ""));
        rs.forEach((r, i) => { const t = when(k, f, i, 0.25, 0.3), best = +r.v === mx, row = h("div", { position: "relative", height: "76px" }), lb = h("div", abs(0, 0, W - 160, 34, { fontSize: tsz(r.label, 26) + "px", fontWeight: 650 }), r.label || "");
          const trk = h("div", abs(0, 44, W - 140, 12, { borderRadius: "6px", background: "rgba(255,255,255,.12)", overflow: "hidden" })), fl = h("div", { width: "100%", height: "100%", borderRadius: "6px", background: best ? w.accent : "rgba(255,255,255,.55)", transformOrigin: "0 50%" }), mk = h("div", abs(W - 128, 30, 72, 40, { textAlign: "right", fontWeight: 800, fontSize: "24px", color: best ? w.accent : "#fff" }), r.mark || String(r.v));
          trk.append(fl); row.append(lb, trk, mk); cd.append(row); k.d.add(lb, "cut", t); k.d.fn(t + 0.05, 0.6, "power3.out", (p) => { fl.style.transform = `scaleX(${(p * ((+r.v || 0) / mx)).toFixed(4)})`; }); k.d.add(mk, "fade", t + 0.45); }); } },

    // -- TRANSITIONS from his final reel: whole-frame moves that carry one shot into the next ------------------------------------
    "dot-iris": { name: "Dot that grows into the next scene", kind: "transition", sfx: "pop", accent: B2,
      when: "From the face into a full-screen graphic (or back): a small dot appears on the thing the line points at and grows until the next scene fills the frame. Use when the next scene answers what was just said.",
      fill: { x: 0.5, y: 0.58, bubble: false },
      recipe: { pattern: "dot → circle → full frame", from: "his final reel, 0:05 / 0:14 / 0:21 / 0:35 (face → white page with a slate, a player, a grid, 'Step three')",
        timing: "a small dot cuts on at the point (12 px, 0.08 s) · it grows into a circle that covers the frame in 0.38 s (power2.in: it speeds up into the new scene) · with bubble: true the next scene is already readable inside the dot from its first frame",
        layers: "the outgoing take (under the piece) · the next shot inside a growing circle (fill.next: { src, from } or { color } for a page; the preview shows a white page)", type: "no type",
        colour: "the next scene's own colours; a white page by default", variations: ["origin: the hand, the word, the centre (fill.x / fill.y 0–1)", "bubble: the next scene's hero object visible inside the small dot"] },
      build(b, f, k) { const W = k.W, H = k.H, cx = W * (f.x == null ? 0.5 : f.x), cy = H * (f.y == null ? 0.58 : f.y), R = Math.hypot(Math.max(cx, W - cx), Math.max(cy, H - cy)) + 4, nx = f.next || {};
        const nxt = h("div", abs(0, 0, W, H, { overflow: "hidden", background: nx.color || (nx.src || nx.img ? "#000" : "#f7f6f3") })); if (nx.src || nx.img) nxt.append(s4Shot(k, nx, 0)); b.append(nxt);
        const t0 = k.at + 0.05, dot = f.bubble ? 60 : 12;
        along(k, (t) => { const p = seg(t, t0 + 0.08, 0.38, "power2.in"), r = t < t0 ? 0 : dot + (R - dot) * p; nxt.style.visibility = t >= t0 ? "visible" : "hidden"; nxt.style.clipPath = r >= R - 1 ? "none" : `circle(${r.toFixed(1)}px at ${cx.toFixed(1)}px ${cy.toFixed(1)}px)`; }); } },

    "blur-swap": { name: "Blur swap on a held ground", kind: "transition", sfx: "none", accent: B2,
      when: "One full-screen graphic turns into the next on the same ground: the old one blurs away, the new one focuses in, the page never changes. Use between two beats of the same idea.",
      fill: { a: { kicker: "Most people think", head: "posting every day" }, b: { kicker: "it takes hours", head: "just to post one" } },
      recipe: { pattern: "ground holds, content swaps through focus", from: "his final reel, 0:08 (slate → hourglass on the same paper) and 0:23 (grid → ranked list)",
        timing: "the old content focus-outs (0.25 s power2.in, blurring 8 px) · 0.05 s of bare ground · the new content focus-ins (0.5 s power3.out) · the ground never moves (AuraMotion SEAMS.blur gives the same pair to any two graphic beats)",
        layers: "the held ground (paper or dark) · content A · content B", type: "kicker 48 px serif italic + head 84 px Geist 800 (the demo words)",
        colour: "the page's own", variations: ["as a seam between any two graphic beats: seam 'blur'", "content B can arrive with its own entry (mask-up) instead"] },
      build(b, f, k) { const S = s4Stage(b, k, f), mid = k.at + Math.max(0.8, Math.min(1.5, (k.to - k.at) * 0.4)), A = f.a || {}, B = f.b || {};
        const ka = s4Kick(S, k, 60, 380, 840, A.kicker, 48, k.at), ha = s4Head(S, k, 40, 440, 880, A.head, 84, k.at + 0.1); [ka, ha].forEach((e) => e && k.d.add(e, "focus-out", mid));
        const kb = h("div", abs(60, 380, 840, null, { textAlign: "center", fontFamily: SERIF(k.w), fontStyle: "italic", fontSize: tsz(B.kicker, 48) + "px", lineHeight: tlh(B.kicker, 1.15), color: S.mute }), B.kicker || ""), hb = h("div", abs(40, 440, 880, null, { textAlign: "center" })), sp = h("span", { display: "inline-block", whiteSpace: "nowrap", fontFamily: k.w.font, fontWeight: 800, fontSize: capPx(tsz(B.head, 84), B.head) + "px", lineHeight: tlh(B.head, 1.04), letterSpacing: isMy(B.head) ? "0" : "-.045em", color: S.ink }, B.head || "");
        hb.append(sp); S.c.append(kb, hb); shrinkFit(k, sp, 880); k.d.add(kb, "focus-in", mid + 0.3); k.d.add(hb, "focus-in", mid + 0.36); } },

    "defocus-cross": { name: "Defocus cross back to the face", kind: "transition", sfx: "none", accent: B2,
      when: "Leaving a graphic (or one shot) for the face: the picture goes soft, the next shot comes in out of focus and sharpens. Softer than a cut, for a breath between ideas.",
      fill: {},
      recipe: { pattern: "lens defocus out → in", from: "his final reel, 0:12 (hourglass → face) and the long-form recaps (face → page, page → face)",
        timing: "the frame defocuses to 22 px in 0.22 s (power2.in) · the next shot fades in at 22 px over it and sharpens to 0 in 0.4 s (power3.out) · total ≈ 0.6 s; never on a turn word (a turn gets a hard cut)",
        layers: "a backdrop blur over the outgoing take · the next shot (fill.next { src, from }; the preview punches into the same take)", type: "no type",
        colour: "no colour of its own", variations: ["blur depth 14–28 px (fill.blur)", "fade through the page colour (fill.via '#f2f0eb')"] },
      build(b, f, k) { const W = k.W, H = k.H, bl = f.blur || 22, t0 = k.at + 0.05, veil = h("div", abs(0, 0, W, H, { pointerEvents: "none" })), nx = h("div", abs(0, 0, W, H, { overflow: "hidden" }));
        const tk = f.next && (f.next.src || f.next.img) ? s4Shot(k, f.next, 0) : takeEl({}, k); if (!f.next) Object.assign(tk.style, { transform: "scale(1.12)" }); nx.append(tk); if (f.via) veil.style.background = f.via; b.append(veil, nx);
        along(k, (t) => { const a = seg(t, t0, 0.22, "power2.in"), c = seg(t, t0 + 0.22, 0.4, "power3.out"); veil.style.backdropFilter = `blur(${(bl * a).toFixed(2)}px)`; veil.style.visibility = t >= t0 && c < 1 ? "visible" : "hidden"; if (f.via) veil.style.opacity = (a * (1 - c)).toFixed(3);
          nx.style.visibility = t >= t0 + 0.22 ? "visible" : "hidden"; nx.style.opacity = Math.min(1, c * 1.6).toFixed(3); nx.style.filter = c < 1 ? `blur(${(bl * (1 - c)).toFixed(2)}px)` : "none"; }); } },

    "split-rise": { name: "Full screen folds into a split", kind: "transition", sfx: "none", accent: B2,
      when: "A full-screen page that keeps going while the speaker comes back: the page's bottom edge rises to the middle and the face appears under it (mode 'in'); later the page lifts away and the face fills the frame again (mode 'out').",
      fill: { mode: "in", kicker: "Step three", head: "Cut each moment" },
      recipe: { pattern: "full → top half (and back)", from: "his final reel, 0:36 ('Step three' page → split over the face) and 0:43 (the top panel lifts off, the face fills)",
        timing: "in: the page holds full for its first 0.5 s, then its bottom edge rises to 50 % in 0.55 s (power3.inOut) while the face card rises with it · out: the page's bottom edge lifts to the top in 0.45 s (power3.in) and the face grows back to full frame · the page's words ride with the page's centre",
        layers: "the take (a copy framed on the face: fill.take { src, from }) · the page (paper or dark, kicker + head; any piece can sit on it in the edit)", type: "kicker 48 px serif italic, head 84 px Geist 800",
        colour: "the page's own", variations: ["mode in / out", "split at 50 % (default) or fill.at 0.4–0.6"] },
      build(b, f, k) { const W = k.W, H = k.H, sp = f.at || 0.5, out = f.mode === "out", tk = h("div", abs(0, 0, W, H, { overflow: "hidden" })), tv = takeEl(f.take || {}, k); Object.assign(tv.style, { objectPosition: "50% 30%" }); tk.append(tv); b.append(tk);
        const pg = h("div", abs(0, 0, W, H, { overflow: "hidden", boxShadow: "0 18px 40px rgba(0,0,0,.35)" })), inner = h("div", abs(0, 0, W, H)); pg.append(inner); b.append(pg);
        const S = s4Stage(inner, { ...k, W, H }, f); s4Kick(S, k, 60, 400, 840, f.kicker, 48, out ? k.at - 1 : k.at); s4Head(S, k, 40, 460, 880, f.head, 84, out ? k.at - 1 : k.at + 0.1);
        const tM = out ? k.at + 0.1 : k.at + 0.5, dur = out ? 0.45 : 0.55;
        along(k, (t) => { const p = seg(t, tM, dur, out ? "power3.in" : "power3.inOut"), e = out ? sp * (1 - p) : 1 - (1 - sp) * p, ph = Math.max(0, H * e);
          pg.style.height = ph.toFixed(1) + "px"; pg.style.visibility = ph > 0.5 ? "visible" : "hidden"; inner.style.transform = `translateY(${((ph - H) / 2).toFixed(1)}px)`;
          const fy = ph, fh = H - ph; tk.style.top = fy.toFixed(1) + "px"; tk.style.height = Math.max(0, fh).toFixed(1) + "px"; tk.style.visibility = fh > 0.5 ? "visible" : "hidden"; }); } },

    "word-hold-cut": { name: "Word holds while the picture cuts", kind: "transition", sfx: "none", accent: B2,
      when: "A match cut into B-roll: one word stays exactly where it is while the picture under it cuts from the face to the B-roll of that word ('… the actual work'). The word carries the eye across the cut.",
      fill: { word: "actual work", cut: 0.7 },
      recipe: { pattern: "the word is the bridge", from: kfrom("Match cut into b-roll") + " + his final reel's word-led cuts",
        timing: "the word masks up on the take 0 s · on its stressed syllable (fill.cut s after the start) the picture hard-cuts to the B-roll, which settles from 106 % to 100 % in 0.5 s (e.dolly) · the word never moves or changes",
        layers: "the take · the next shot (fill.next { src, from }: the B-roll OF the word) · the word (white, heavy, a soft shadow) at the same spot on both", type: "word 88 px Geist 800",
        colour: "white word, no box", variations: ["the word at chest height (default) or above the head (fill.y)", "cut on the word's first frame or its stress"] },
      build(b, f, k) { const W = k.W, H = k.H, tC = k.at + (f.cut == null ? 0.7 : f.cut), nx = h("div", abs(0, 0, W, H, { overflow: "hidden" })), inner = h("div", abs(0, 0, W, H));
        inner.append(f.next && (f.next.src || f.next.img) ? s4Shot(k, f.next, 0) : s4Shot(k, {}, 7)); nx.append(inner); b.append(nx); k.d.win(nx, tC);
        along(k, (t) => { const p = seg(t, tC, 0.5, "power2.out"); inner.style.transform = `scale(${(1.06 - 0.06 * p).toFixed(4)})`; });
        const y = H * (f.y == null ? (H > W ? 0.6 : 0.62) : f.y), wrap = h("div", abs(40, y, W - 80, null, { textAlign: "center", zIndex: "3" })), px = capPx(tsz(f.word, H > W ? 88 : 96), f.word);
        const sp = h("span", { display: "inline-block", whiteSpace: "nowrap", fontFamily: k.w.font, fontWeight: 800, fontSize: px + "px", lineHeight: tlh(f.word, 1.05), letterSpacing: isMy(f.word) ? "0" : "-.04em", color: "#fff", textShadow: "0 6px 30px rgba(0,0,0,.6)" }, f.word || "");
        wrap.append(sp); b.append(wrap); shrinkFit(k, sp, W - 80); k.d.add(wrap, "mask-up", k.at); } },
  });
  // where they sit (shelf, layouts: the first is the piece's own) — full frame first, then the split and long-form spots
  const MORE4 = {
    "hourglass-notes": "coaches", "clapper-slate": "coaches", "photo-number": "numbers", "social-count": "numbers", "camera-frame": "coaches", "wave-path": "coaches",
    "funnel-3d": "coaches", "magazine-cover": "social", "pen-circle-stack": "titles", "select-box": "titles", "folders-phone": "process", "two-phones": "process",
    "replay-graph": "youtube", "sort-top": "social", "source-cards": "process", "profile-circle": "social",
  };
  for (const id in MORE4) { P[id].shelf = MORE4[id]; P[id].lay = "pr-full-v"; for (const l of ["pr-full-v", "pr-full", "safe-split", "safe-stage", "lf-card", "lf-stage"]) if (L[l] && !L[l].pieces.includes(id)) L[l].pieces.push(id); }
  for (const id of ["glass-flop", "reach-bars"]) { P[id].shelf = "numbers"; P[id].lay = "chest-card"; for (const l of ["chest-card", "lf-side"]) if (!L[l].pieces.includes(id)) L[l].pieces.push(id); }
  for (const id of ["dot-iris", "defocus-cross", "split-rise", "word-hold-cut"]) { P[id].shelf = "transitions"; P[id].lay = "frame-ui"; for (const l of ["frame-ui", "lf-frame"]) if (!L[l].pieces.includes(id)) L[l].pieces.push(id); }
  P["blur-swap"].shelf = "transitions"; P["blur-swap"].lay = "pr-full-v"; for (const l of ["pr-full-v", "pr-full", "safe-stage", "lf-stage"]) if (!L[l].pieces.includes("blur-swap")) L[l].pieces.push("blur-swap");
  // the older pieces on the same shelves, so the library can be browsed by who it is for
  const OLD_SHELF = { "hook-box": "titles", title: "titles", "keyword-box": "titles", "big-word": "titles", "stack-line": "titles", spotlight: "titles", "ear-words": "youtube", timestamp: "travel",
    steps: "coaches", "node-tree": "coaches", flow: "coaches", cycle: "coaches", checklist: "coaches", document: "coaches", versus: "coaches", "t-chart": "coaches", "column-grid": "coaches", "card-row": "coaches", "before-after": "coaches", strike: "coaches",
    offer: "brands", "reel-cards": "brands", notifications: "brands", toast: "brands", comments: "brands", chat: "brands", "profile-grid": "brands",
    waveform: "youtube", "video-card": "youtube", "clip-crop": "youtube", "card-rail": "youtube", terminal: "process", progress: "process", pictures: "photos",
    counter: "numbers", growth: "numbers", "stat-pair": "numbers", calendar: "fitness", ranking: "numbers", "tier-drop": "numbers", "top-list": "numbers", "card-cycle": "numbers", "pills": "coaches", "rapid-list": "coaches", "role-labels": "titles" };
  for (const id in OLD_SHELF) if (P[id] && !P[id].shelf) P[id].shelf = OLD_SHELF[id];
  // every piece also has a full-frame spot (the owner 2026-11-07: "make the whole motion only style as well so that if its not a
  // split screen vid… rn if we dont do that everything will be in split screen format"): a piece that only had a split spot
  // in a ratio also gets that ratio's full-screen graphic layout (safe-stage / lf-stage), so a non-split style can use it
  // half-split (2026-11-08) takes every piece the old inset split takes, so it can be the default split everywhere
  for (const id of L["split-top"].pieces) if (!L["half-split"].pieces.includes(id)) L["half-split"].pieces.push(id);
  const SPLITS = ["split-top", "half-split", "panel-bottom", "safe-split", "slide-face", "player", "lf-card", "lf-aside", "lf-push"];
  for (const id in P) for (const [ar, full] of [["9:16", "safe-stage"], ["16:9", "lf-stage"]]) {
    const ls = Object.keys(L).filter((k) => L[k].aspect === ar && (P[id].lay === k || L[k].pieces.includes(id)));
    if (ls.length && ls.every((k) => SPLITS.includes(k)) && !L[full].pieces.includes(id)) L[full].pieces.push(id);
  }
  /** the shelves, in the order the Effects library shows them */
  const SHELVES = [["titles", "Titles & captions"], ["coaches", "For coaches & experts"], ["brands", "For brands & UGC"], ["youtube", "For YouTube (16:9)"], ["fitness", "Fitness"], ["beauty", "Beauty"], ["travel", "Travel"], ["money", "Money & home"], ["photos", "Photos around you"], ["process", "Show the process"], ["social", "Social proof"], ["numbers", "Numbers & rankings"], ["product", "Product & app promo"], ["transitions", "Transitions"]];
  /** New edit's Motion step: the style categories (the owner 2026-11-01, after a motion creator's "9 motion video" list: "in motion
   *  selection, make category like this"). Each option is a move ("move:<aura-motion preset>") or a piece ("piece:<id>").
   *  A picked category reaches the brief as MOTION STYLE (jobs.ts videoPicksLine). */
  const STYLES = [
    { id: "kinetic", name: "Kinetic type", line: "Words that move with your voice: stamped, typed, stacked to the full width.",
      items: ["piece:kinetic-stack", "move:word-stamp", "move:cine-word", "move:accent-pop", "move:type-on", "piece:big-word", "piece:headline-pair", "move:blur-reveal"] },
    { id: "brutal", name: "Brutal", line: "Heavy black and white blocks, giant condensed type, hard cuts. Red is the only colour.",
      items: ["piece:brutal-word", "piece:brutal-stack", "piece:brutal-label", "piece:brutal-ticker", "move:cut", "move:bw-hit"] },
    { id: "glass", name: "Glass", line: "Frosted panels over your take: titles, numbers and lists you can see the room through.",
      items: ["piece:glass-card", "piece:glass-stat", "piece:glass-list", "piece:glass-quote", "move:panel-in"] },
    { id: "isometric", name: "Isometric", line: "Numbers and systems as 3D blocks seen from above: bars, layers, grids, a floating card.",
      items: ["piece:iso-bars", "piece:iso-stack", "piece:iso-grid", "piece:iso-card"] },
    { id: "patterns", name: "Motion patterns", line: "One thread through the point: a dot that climbs a graph, a line that strikes then underlines, a glass that fills, a red flood for a new chapter.",
      items: ["piece:play-line", "piece:serif-caption", "piece:beat-hook", "piece:highlight-sweep", "piece:stat-push", "piece:fill-steps", "piece:timeline-rail", "piece:flood-title", "piece:clip-wall", "piece:copy-keyword", "piece:spring-graph", "piece:slider-count", "piece:strike-swap", "piece:dot-thread"] },
    { id: "graphics", name: "Motion graphics", line: "The point as a moving graphic, not just words: a chart that draws, an app screen that types and sends, a coin badge, your clip in its grid, an iris cut, an end card that loops.",
      items: ["piece:hero-chart", "piece:milestone-card", "piece:chat-send", "piece:typed-search", "piece:phone-pullback", "piece:badge-earned", "piece:button-handoff", "piece:grid-match", "piece:iris-open", "piece:end-loop"] },
    { id: "product", name: "Product UI", line: "Commercial and techy edits: full-screen app moments that own the frame (a launch number over a globe, a price that rolls, a command bar that opens your clip, notifications on the beat, an editorial page, a dashboard push-in), in 16:9 and 9:16, alone or cut between you.",
      items: ["piece:launch-counter", "piece:price-swap", "piece:command-palette", "piece:notif-stack", "piece:editorial-page", "piece:editor-word", "piece:saas-focus", "piece:stack-swap"] },
    // motion styles batch 3 (2026-11-07, research/motion-styles-batch3-2026-11-07.md): four families to pick between; `look` reaches the brief
    { id: "fold", name: "Fold & morph", line: "One red sheet that folds open, turns into the next shape and packs into a box. Snappy folds, no bounce.",
      look: "warm black ground, ONE red sheet or shape that never leaves: every beat is a fold, a flip or a morph of the last thing (power4.out / power3.inOut, no bounce, no crossfades, no glow), white display words printed on the sheet",
      items: ["piece:fold-open", "piece:shape-steps", "piece:strip-word", "piece:box-fold", "piece:tri-fold"] },
    { id: "linework", name: "Linework", line: "One thin red line, led by a pen tip, that writes your words, cuts a headline open, grows into the result and points at the next step.",
      look: "warm black ground, ONE continuous thin red line led by a white pen tip draws every idea (the words appear as the pen passes, the line becomes the frame, the arrow, the ring); an even hand (power1/2.inOut), nothing else moves",
      items: ["piece:line-underline", "piece:line-slash", "piece:line-grow", "piece:line-frame", "piece:line-arrow"] },
    { id: "keynote", name: "Keynote", line: "Warm paper and black type, like a launch keynote: titles rise off a line, icons drop in, a cursor clicks and the camera follows.",
      look: "warm paper #f3f1ec, ink #141414 type, the red only on the one thing that matters; titles rise out of a drawn line, white cards and tiles with soft shadows, one continuous shot (a track that slides, a camera that pushes on a click), calm e.out curves",
      items: ["piece:rise-title", "piece:keynote-bars", "piece:icon-trio", "piece:cursor-click", "piece:card-track"] },
    { id: "paint", name: "Paint", line: "Bold words on red brush strokes, your own clips painted in, a painted ring round the number. Bright and hand-made.",
      look: "warm paper (or straight on the take above the head), hand-painted red and ink brush swashes with dry-brush streaks, bold white display words landing on wet paint, one word per beat; the creator's own clips (never AI pictures, never regraded)",
      items: ["piece:paint-word", "piece:paint-beats", "piece:ray-burst", "piece:paint-reveal", "piece:paint-circle"] },
    { id: "zoom", name: "Camera zoom", line: "The camera does the work: punch-ins on the point, slow pushes, snaps.",
      items: ["move:punch", "move:push", "move:zoom-snap", "move:ramp-push", "move:creep", "move:corner-zoom", "move:tilt-zoom", "piece:zoom-frame"] },
    { id: "paper", name: "Paper cut", line: "Torn paper words, notes, polaroids and tickets that land a little tilted.",
      items: ["piece:paper-words", "piece:paper-note", "piece:polaroids", "piece:photo-stack", "piece:offer-ticket"] },
    { id: "panel", name: "Panel text", line: "Text on a clean panel next to you or above you: slides, lists, documents.",
      items: ["move:panel-in", "piece:lesson-slide", "piece:aside-panel", "piece:document", "piece:checklist", "piece:glass-card"] },
    { id: "mask", name: "Text mask", line: "Big words with your take showing through the letters.",
      items: ["piece:mask-word", "piece:mask-open", "piece:mask-cut", "move:mask-up"] },
    { id: "morph", name: "Word morph", line: "The words you say turn into things above your head: a year that ticks over, a price tag, a funnel, numbered boxes.",
      items: ["piece:word-morph", "piece:card-row", "piece:progress", "move:pop-in", "move:cut"] },
    { id: "chart", name: "Growing chart", line: "Numbers that grow on screen: lines that draw, bars that fill, counters.",
      items: ["move:draw", "move:bar-fill", "move:counter", "piece:growth", "piece:candles", "piece:iso-bars", "piece:time-saved", "piece:glass-stat"] },
  ];
  // batch 4 (2026-12-05, koussayedits.com study): three families + the transitions, each a pick in New edit → Motion
  STYLES.push(
    { id: "studio", name: "Studio paper", line: "A full frame of warm paper: an italic serif line over a heavy headline, and one object that acts out the point (an hourglass, a slate, a camera, a funnel).",
      look: "warm paper #f2f0eb with a faint dot grid and soft light, ink #141414; an italic Instrument Serif kicker over a heavy tight Geist 800 headline; ONE object per beat that does the line (it claps, drains, fills, flies); the accent only on the one label or payoff; calm power3 moves, a pen line where something is pointed at",
      items: ["piece:hourglass-notes", "piece:clapper-slate", "piece:photo-number", "piece:social-count", "piece:camera-frame", "piece:wave-path", "piece:funnel-3d", "piece:magazine-cover", "piece:pen-circle-stack", "piece:select-box", "piece:folders-phone", "piece:two-phones"] },
    { id: "app-ui", name: "App UI rebuilt", line: "The real screen the line names, rebuilt so it moves: a player whose replay graph peaks, a grid that sorts into your top 5, your sources stacked, a profile with its number ringed.",
      look: "the screen as the viewer knows it (no logos), the creator's own clips in every thumbnail, a cursor or a pen does the one action, the accent only on what the line points at",
      items: ["piece:replay-graph", "piece:sort-top", "piece:source-cards", "piece:profile-circle", "piece:typed-search", "piece:chat-send", "piece:clip-wall"] },
    { id: "chest-glass", name: "Chest glass", line: "Small dark glass cards under your chin while you talk: a result that crashes red, two bars that race.",
      items: ["piece:glass-flop", "piece:reach-bars", "piece:glass-stat", "piece:glass-list"] },
    { id: "transitions", name: "Transitions", line: "How one shot becomes the next: a dot that grows into the scene, a blur swap on the same page, a defocus back to the face, full screen folding into a split, a word that holds while the picture cuts.",
      items: ["piece:dot-iris", "piece:blur-swap", "piece:defocus-cross", "piece:split-rise", "piece:word-hold-cut", "piece:iris-open", "move:whip-out", "move:whip-in", "move:zoom-snap", "move:white-flash"]  },
    { id: "titles-hooks", name: "Titles & hooks", line: "The words themselves: the hook, a chapter title, the one key word, a serif opener, a name that lights up in a crowd.",
      items: ["piece:hook-box", "piece:title", "piece:keyword-box", "piece:stack-line", "piece:serif-title", "piece:signature-title", "piece:spotlight", "piece:ear-words", "piece:push-word", "piece:text-ring", "piece:role-labels", "piece:grid-gem"] },
    { id: "lists-steps", name: "Lists & steps", line: "Things said in order: numbered steps, a fast list, pills that light on their word, cards that flick by, a ladder you climb.",
      items: ["piece:steps", "piece:rapid-list", "piece:pills", "piece:card-cycle", "piece:card-rail", "piece:step-ladder", "piece:tile-grid"] },
    { id: "diagrams", name: "Diagrams & compares", line: "How ideas connect: old way vs new, a strike-through, cause → effect trees, flows, cycles, T-charts, tiers and top-N slots.",
      items: ["piece:versus", "piece:strike", "piece:node-tree", "piece:flow", "piece:before-after", "piece:column-grid", "piece:t-chart", "piece:cycle", "piece:framework", "piece:ranking", "piece:tier-drop", "piece:top-list"] },
    { id: "numbers", name: "Numbers", line: "A number the line says, counted for real: a count-up, two stats side by side, a follower card, before / after bars.",
      items: ["piece:counter", "piece:stat-pair", "piece:follower-stat", "piece:waveform-bars"] },
    { id: "social-proof", name: "Social proof", line: "Proof from real people: notifications, comments, DMs, reel views, a testimonial, a credential, the offer and the ask.",
      items: ["piece:notifications", "piece:comments", "piece:chat", "piece:reel-cards", "piece:toast", "piece:profile-grid", "piece:testimonial", "piece:credential", "piece:pinned", "piece:ig-notifs", "piece:dm-stack", "piece:reaction-pill", "piece:auto-reply", "piece:offer", "piece:cta-pill"] },
    { id: "creator-tools", name: "Creator workflow", line: "The making of the video: an upload bar, a cut timeline, fillers struck out, long video → clips, an app window doing its job.",
      items: ["piece:terminal", "piece:clip-crop", "piece:waveform", "piece:video-card", "piece:label-box", "piece:sound-pill", "piece:timeline", "piece:upload", "piece:fillers", "piece:status-pill", "piece:file-chips", "piece:time-chip", "piece:progress-window", "piece:ring", "piece:mac-window"] },
    { id: "photos", name: "Photos around you", line: "Your own pictures, shown as pictures: a drop of 1–3 real photos, cards orbiting your head, a camera roll that fills.",
      items: ["piece:pictures", "piece:orbit", "piece:camera-roll"] },
    { id: "shop", name: "Products & shop", line: "A product in your hand: a callout line, a swinging price tag, an unboxing, ingredients, shades, a try-on haul, a sale countdown.",
      items: ["piece:callout", "piece:price-tag", "piece:unbox", "piece:bubbles", "piece:try-on", "piece:swatches", "piece:routine", "piece:countdown"] },
    { id: "fitness", name: "Coaching the body", line: "Training on screen: reps that fill a ring, a round timer, a form cue pointed at the body, a streak of days.",
      items: ["piece:rep-counter", "piece:round-timer", "piece:form-note", "piece:calendar"] },
    { id: "places", name: "Places & days", line: "Where and when: a map pin, a room-by-room floor plan, day-by-day tabs, a trip receipt, the time of each moment.",
      items: ["piece:location-pin", "piece:floor-plan", "piece:day-tabs", "piece:receipt", "piece:timestamp"] } );
  // the 10 families above (2026-12-05) group the 85 older pieces that sat in no family, so search can offer a template
  // its whole range (library/brain/style-families.json)

  // ---- drivers: the same piece code runs on a GSAP timeline (edits) or on a clock (the app preview) ---------
  /** GSAP: every move goes on the composition's paused timeline, so HyperFrames can seek it frame by frame */
  function gsapDriver(gsap, tl, o) {
    const u = (o && o.unit) || 3, seen = new Set();
    const first = (el, name, op) => { if (seen.has(el)) return; seen.add(el); tl.set(el, M.fromState(name, { ...op, unit: u }), 0); };
    return { u,
      add(el, name, at, op) { first(el, name, op); M.gsap(gsap, tl, el, name, at, { ...op, unit: u }); },
      count(el, a, b, at, op) { M.counter(gsap, tl, el, a, b, at, { format: op && op.fmt, dur: op && op.dur, accent: op && op.accent }); },
      type(el, text, at, cps) { el.textContent = ""; const st = { n: 0 };
        if (isMy(text)) { const u = typeUnits(text); el.style.letterSpacing = "0"; tl.to(st, { n: u.length, duration: text.length / (cps || 20), ease: "none", onUpdate: () => { el.textContent = u.slice(0, Math.round(st.n)).join(""); } }, at); return; }
        tl.to(st, { n: text.length, duration: text.length / (cps || 20), ease: "none", onUpdate: () => { el.textContent = text.slice(0, Math.round(st.n)); } }, at); },
      draw(path, at, op) { M.draw(gsap, tl, path, at, op); },
      fn(at, dur, ease, cb) { cb(0); const st = { k: 0 }; tl.to(st, { k: 1, duration: dur, ease, onUpdate: () => cb(st.k) }, at); },
      set(el, style, at) { tl.set(el, style, at); },
      win(el, at, to) { tl.set(el, { visibility: "hidden" }, 0); tl.set(el, { visibility: "visible" }, at); if (to != null) tl.set(el, { visibility: "hidden" }, to); },
    };
  }
  /** a clock: records the same calls, then seek(t) paints the frame at t from the same presets */
  function clockDriver(o) {
    const u = (o && o.unit) || 3, tracks = new Map(), jobs = [];
    const track = (el) => { let t = tracks.get(el); if (!t) tracks.set(el, (t = { list: [], sets: [], base: null })); return t; };
    const d = { u,
      add(el, name, at, op) { track(el).list.push([name, at, op]); },
      count(el, a, b, at, op) { const dur = (op && op.dur) || M.PRESETS.counter.dur, fmt = (op && op.fmt) || ((x) => String(Math.round(x))), base = el.style.color;
        jobs.push((t) => { const k = M.progress("counter", t, at, { dur }); el.textContent = fmt(a + (b - a) * k); el.style.color = t >= at + dur + 0.05 && op && op.accent ? op.accent : base; }); },
      type(el, text, at, cps) {
        if (isMy(text)) { const u = typeUnits(text), dur = text.length / (cps || 20); el.style.letterSpacing = "0"; jobs.push((t) => { el.textContent = u.slice(0, Math.max(0, Math.min(u.length, Math.round(((t - at) / dur) * u.length)))).join(""); }); return; }
        jobs.push((t) => { el.textContent = text.slice(0, Math.max(0, Math.min(text.length, Math.round((t - at) * (cps || 20))))); }); },
      draw(path, at, op) { const dur = (op && op.dur) || M.PRESETS.draw.dur; let L = 0;
        jobs.push((t) => { if (!L) { L = path.getTotalLength ? path.getTotalLength() || 1000 : 1000; path.style.strokeDasharray = String(L); } const k = M.progress("draw", t, at, { dur, ease: op && op.ease }); path.style.strokeDashoffset = String(L * (1 - k)); if (op && op.dot && path.getPointAtLength) { const p = path.getPointAtLength(L * k); op.dot.setAttribute("cx", p.x); op.dot.setAttribute("cy", p.y); } }); },
      fn(at, dur, ease, cb) { jobs.push((t) => cb(M.ease(ease)(Math.max(0, Math.min(1, (t - at) / dur))))); },
      set(el, style, at) { const tr = track(el), st = cssOf(style); tr.base = tr.base || {}; for (const key in st) if (!(key in tr.base)) tr.base[key] = el.style[key]; tr.sets.push([at, st]); tr.sets.sort((a, b) => a[0] - b[0]); },
      win(el, at, to) { jobs.push((t) => { el.style.visibility = t >= at && (to == null || t < to) ? "visible" : "hidden"; }); },
      seek(t) {
        tracks.forEach((tr, el) => {
          if (tr.list.length) {
            const list = tr.sorted || (tr.sorted = tr.list.slice().sort((a, b) => a[1] - b[1])), v = M.stack(list, t), st = M.css(v, u);
            Object.assign(el.style, st);
            if (mb) {   // real motion blur: speed from the same pure preset maths a frame either side
              const h = 1 / 240, a = M.stack(list, t - h), b = M.stack(list, t + h), px = u * (mb.scale || 1);
              let vx = (((b.x || 0) - (a.x || 0)) / (2 * h)) * px, vy = (((b.y || 0) - (a.y || 0)) / (2 * h)) * px;
              const ds = ((b.scale ?? 1) - (a.scale ?? 1)) / (2 * h);   // a zoom smears outward: half the size times the scale speed
              if (ds) { const r = Math.abs(ds) * (el.offsetWidth || 300) * 0.5; vx = Math.hypot(vx, r); vy = Math.hypot(vy, r); }
              M.motionBlur(el, vx, vy, st.filter, mb);
            }
          }
          if (tr.sets.length) { Object.assign(el.style, tr.base); for (const [at, st] of tr.sets) if (t >= at) Object.assign(el.style, st); }
        });
        jobs.forEach((j) => j(t));
      },
    };
    const mb = o && o.motionBlur ? { ...(typeof o.motionBlur === "object" ? o.motionBlur : {}) } : null;
    const add0 = d.add; d.add = (el, name, at, op) => { add0(el, name, at, op); const tr = tracks.get(el); if (tr) tr.sorted = null; };
    return d;
  }
  /** THE PRO DRIVER for edits (2026-10-31, research/pro-motion-study-2026-10-31.md): the same clock the app preview
   *  paints, played by ONE proxy tween on the composition's paused timeline (talking-head-editor's MK.drive, MIT), so
   *  an edit moves exactly like its preview, every preset is a pure function of time (seek-safe) and every moving thing
   *  gets real motion blur from its speed. Call d.finish(<reel seconds>) once after building (sequence() does). */
  function proDriver(gsap, tl, o) {
    o = o || {}; const d = clockDriver({ unit: o.unit || 3, motionBlur: o.motionBlur === false ? null : { fps: o.fps || 30, ...(typeof o.motionBlur === "object" ? o.motionBlur : {}) } });
    let done = false;
    d.finish = (dur) => { if (done) return; done = true; const px = { p: 0 }; tl.to(px, { p: 1, duration: Math.max(0.05, dur), ease: "none", onUpdate: () => d.seek(tl.time()) }, 0); d.seek(0); };
    d.pro = true;
    return d;
  }
  const cssOf = (st) => { const s = { ...st }; if ("scale" in s) { s.transform = `scale(${s.scale})`; delete s.scale; } if ("autoAlpha" in s) { s.opacity = String(s.autoAlpha); delete s.autoAlpha; } return s; };

  // ---- mounting -----------------------------------------------------------------------------------------------
  const size = (lay) => ((lay && lay.aspect) === "16:9" ? [1920, 1080] : [1080, 1920]);
  /** one piece in one layout's graphic zone, shown from `at` to `to` (hard in, hard out) */
  function mount(stage, beat, d, w) {
    w = w || world(); const lay = L[beat.layout] || L["half-split"], pc = P[beat.piece]; if (!pc) throw new Error("AuraKit: no piece " + beat.piece);
    // a face-only layout (full-face) has no graphic zone of its own: the piece sits over the face in the keyword spot
    // (20 styles ask for a piece on full-face; throwing here blanked the whole New edit page, 2026-11-07)
    const z = beat.zone || lay.graphic || (lay.face === "full" ? L.keyword.graphic : null);
    if (!z) throw new Error(`AuraKit: layout ${beat.layout} has no graphic zone; use "keyword" or another layout for ${beat.piece}`);
    const [SW, SH] = size(lay), at = beat.at ?? beat.t0 ?? 0, to = beat.to ?? beat.t1 ?? at + 3;
    const box = h("div", abs(z[0], z[1], z[2], z[3], { zIndex: lay.layer === "behind" ? "1" : "3", fontFamily: w.font, color: w.text }));
    box.dataset.piece = beat.piece; stage.append(box); d.win(box, at, to);
    // the split's glow ground (half-split): the graphic's half of the frame sits in the accent light, not on bare black (BC:45)
    // a full-screen piece that asks for it (pc.ground "bottom": waveform-bars, grid-gem) sits on the stage glow ground (BC:14-15)
    const gnd = lay.ground || (!lay.face ? pc.ground : null);
    if (gnd && (gnd === "top" ? w.groundTop : w.groundGlow) && !lightWorld(w)) { const gr = h("div", abs(0, 0, SW, gnd === "top" && Array.isArray(lay.face) ? lay.face[1] : SH, { zIndex: "0", background: gnd === "top" ? w.groundTop : w.groundGlow, pointerEvents: "none" })); gr.dataset.ground = "1"; if (stage.insertBefore) stage.insertBefore(gr, stage.firstChild); else stage.append(gr); d.win(gr, at, to); }
    const fl = { ...pc.fill, ...(beat.fill || {}) };
    pc.build(box, fl, { at, to, W: z[2], H: z[3], w, d, u: d.u || 3, words: beat.words || null, layout: beat.layout, SW, SH });
    if (isMy(JSON.stringify(fl))) myFit(box, MY_AUTO.has(beat.piece));   // Burmese words only: a Latin piece is left exactly as built
    return box;
  }
  /** where the footage goes in a layout (absolute CSS for the video element on the stage) */
  function frame(layoutId) {
    const lay = L[layoutId] || L["full-face"], [SW, SH] = size(lay);
    if (!lay.face) return { visibility: "hidden" };
    const f = lay.face === "full" ? [0, 0, SW, SH] : lay.face;
    return { visibility: "visible", left: f[0] + "px", top: f[1] + "px", width: f[2] + "px", height: f[3] + "px", borderRadius: (lay.faceRadius || 0) + "px", objectPosition: lay.facePos || "", filter: lay.blur ? `blur(${lay.blur}px) brightness(.6)` : "" };   // "" = the page's own grade on the footage: "none" wiped it while the cut-outs kept it, so the face changed shade at every cut-out (the owner 2026-11-07, qna: "my footage color is not consistent")
  }
  /** a whole beat list (work/edit-plan.json beats with layout / piece / fill / t0 / t1 / punch):
   *  hard cuts between layouts, the footage moves into each layout's face zone, punch-ins stack on the words */
  //   Pro options per beat (2026-10-31, research/pro-motion-study-2026-10-31.md), all off by default so the measured
  //   hard-cut grammar of talking-head templates stays as it is:
  //   "seam": "cut" | "zoom" | "slide" | "mask" | "flow"  how this graphic beat takes over from the graphic beat before it
  //            (AuraMotion.SEAMS: the old one leaves on the exit preset, ending on its cut; this one arrives on the entry)
  //   "flow": "down" | "up" | "left" | "right"  with seam "flow": the way both travel (the old one leaves that way, the
  //            new one comes in from the opposite side, starting half a move early so the two overlap)
  //   "drift": true  the graphic pushes 1 → 1.03 through its hold on e.dolly, so a long hold never goes dead
  //   With the pro driver, sequence() also calls d.finish(<reel end>) so the one proxy tween covers the whole reel.
  function sequence(stage, beats, d, o) {
    o = o || {}; const w = o.world || world(), foot = typeof o.footage === "string" ? stage.querySelector(o.footage) : o.footage;
    let prev = null, end = 0;
    beats.forEach((b) => {
      if (foot && b.layout) d.set(foot, frame(b.layout), b.t0);
      if (foot && b.punch) punch(d, o.punchTarget || foot, b.punch, b.t1, { stack: !!(o.punchStack || b.punchStack) });
      end = Math.max(end, Number(b.t1) || 0);
      if (!b.piece) return;
      const seam = M.SEAMS[b.seam] || M.SEAMS.cut, inDur = seam.enter ? M.PRESETS[seam.enter].dur : 0;
      // flow: the new beat starts while the old one is still leaving (Joseph: "start this keyframe almost at the point at
      // which it ends"), and both travel the same way, so the move never stops between them
      const dir = seam.overlap ? M.FLOW[b.flow] || M.FLOW.down : null, enter = dir ? dir.enter : seam.enter, exit = dir ? dir.exit : seam.exit;
      const lap = dir && prev && prev.to != null ? seam.overlap * inDur : 0;
      // lead (2026-11-08 port §1.6): a graphic starts RULES.lead (0.15 s) ahead of its block so it has landed on the cut / word; b.lead: 0 = on t0
      const at = b.at ?? Math.max(0, (b.t0 ?? 0) - (b.lead ?? M.RULES.lead ?? 0) - lap), to = b.t1, box = mount(stage, { ...b, at, to, words: b.words || o.words || null }, d, w);
      if (enter) d.add(box, enter, at);
      if (exit && prev && prev.to != null) d.add(prev.box, exit, prev.to - M.PRESETS[exit].dur, prev.drift && exit === "zt-out" ? { from: { scale: 1.03 } } : undefined);
      if (b.drift && to - at - inDur > 0.8) d.add(box, "dolly", at + inDur, { dur: to - at - inDur });
      prev = { box, to, drift: !!b.drift };
    });
    if (d.finish) d.finish(o.dur || end + 0.5);
    return stage;
  }
  /** punch-ins: HARD scale steps on the words, held, back to 1 at `end`. [{ at, scale }]. Keep the eyes on the same spot.
   *  2026-11-08 port §1.11 (the engine's camera: only 1.00 and 1.08): every step is capped to RULES.punchScale[1] (1.09) and steps never
   *  STACK: a step that would go in again from an already punched frame goes back to 1.0 instead, so the camera alternates
   *  1.00 ↔ ~1.08 on sentence cuts. o.stack: true keeps the old stacking (1.12 → 1.25 → 1.40) for an explicit look that asks for it. */
  function punch(d, el, steps, end, o) {
    const ps = (M.RULES && M.RULES.punchScale) || [1.04, 1.09], hi = o && o.stack ? Infinity : ps[1];
    let cur = 1;
    steps.forEach((s) => {
      let sc = Math.min(hi, Number(s.scale) || 1);
      if (!(o && o.stack) && sc > 1.0001 && cur > 1.0001) sc = 1;   // no stacking: alternate back to the wide frame
      cur = sc; d.set(el, { scale: sc, transformOrigin: s.origin || "50% 32%" }, s.at);
    });
    if (end != null) d.set(el, { scale: 1 }, end);
  }


  // ---- the stand-in cast (template previews only; a real edit shows the client), flat and faceless, in the brand's
  // black / white / accent. the owner 2026-10-31: "make one or two of our avatars … keep it consistent instead of randomly
  // putting different characters. Make those characters our own app's main avatar". So every preview shows the SAME
  // host: CAST[0] Min (the main avatar) and CAST[1] Thiri (the second, for a skit partner, an asker, a guest).
  // The rest stay for old callers only; nothing new should pick them.
  const CAST = [
    { id: "min",   skin: "#c48d63", hair: "#0f0c0b", style: "quiff", top: "#ff3b24", wear: "hoodie", mic: true },
    { id: "thiri", skin: "#d9a982", hair: "#120d0b", style: "long",  top: "#141414", wear: "blazer", mic: true },
    { id: "maya", skin: "#8d5a3b", hair: "#1b1210", style: "curly", top: "#ff3b24", wear: "tee", mic: true },
    { id: "ken",  skin: "#e8c4a0", hair: "#2a2420", style: "short", top: "#1e1e1e", wear: "hoodie", glasses: true },
    { id: "aye",  skin: "#c99a72", hair: "#0e0c0b", style: "long",  top: "#efefef", wear: "shirt" },
    { id: "leo",  skin: "#5a3825", hair: "#0d0a09", style: "buzz",  top: "#2b2b2b", wear: "blazer", beard: true, mic: true },
    { id: "nora", skin: "#f1d3bd", hair: "#b5793f", style: "bun",   top: "#3a3a3a", wear: "tee", headphones: true },
    { id: "sam",  skin: "#a87452", hair: "#151515", style: "cap",   top: "#ff3b24", wear: "hoodie" },
    { id: "zara", skin: "#7b4a30", hair: "#2a2a2a", style: "wrap",  top: "#d9d9d9", wear: "shirt", wrap: "#4a4a4a" },
    { id: "tom",  skin: "#d9a98a", hair: "#8a8a8a", style: "short", top: "#4a4a4a", wear: "shirt", glasses: true, beard: true },
    { id: "ines", skin: "#e3b48f", hair: "#5b2e1a", style: "long",  top: "#1a1a1a", wear: "blazer", headphones: true },
    { id: "kofi", skin: "#4a2c1d", hair: "#0b0908", style: "curly", top: "#f4f4f4", wear: "hoodie", glasses: true },
  ];
  /** a flat, faceless head-and-shoulders presenter in a 100×130 box (bottom-aligned) */
  function personSVG(who) {
    const c = typeof who === "number" ? CAST[((who % CAST.length) + CAST.length) % CAST.length] : who || CAST[0], sk = c.skin, hr = c.hair, tp = c.top;
    const dark = lum(tp) < 0.3, trim = dark ? "rgba(255,255,255,.18)" : "rgba(0,0,0,.18)", o = [];
    if (c.style === "long") o.push(`<path d="M29 32 C28 6 72 6 71 32 L74 74 C64 80 36 80 26 74Z" fill="${hr}"/>`);
    if (c.wear === "hoodie") o.push(`<path d="M28 84 C30 70 70 70 72 84 L64 92 C58 82 42 82 36 92Z" fill="${tp}"/><path d="M28 84 C30 70 70 70 72 84" fill="none" stroke="${trim}" stroke-width="2"/>`);
    o.push(`<path d="M6 130 C6 94 24 77 50 77 C76 77 94 94 94 130Z" fill="${tp}"/>`);
    o.push(`<rect x="43" y="52" width="14" height="28" rx="6" fill="${sk}"/><path d="M43 70 C46 76 54 76 57 70 L57 78 L43 78Z" fill="rgba(0,0,0,.12)"/>`);
    if (c.wear === "tee") o.push(`<path d="M38 78 C42 88 58 88 62 78" fill="${sk}"/><path d="M38 78 C42 88 58 88 62 78" fill="none" stroke="${trim}" stroke-width="2.5"/>`);
    if (c.wear === "shirt") o.push(`<path d="M40 77 L50 92 L45 96 L36 80Z M60 77 L50 92 L55 96 L64 80Z" fill="${dark ? "#e9e9e9" : "#ffffff"}" stroke="${trim}" stroke-width="1"/><path d="M50 92 L50 130" stroke="${trim}" stroke-width="1.5"/>`);
    if (c.wear === "blazer") o.push(`<path d="M41 78 L50 104 L59 78 C56 80 44 80 41 78Z" fill="#f2f2f2"/><path d="M38 78 L50 108 L44 130 L22 130 C24 100 30 86 38 78Z M62 78 L50 108 L56 130 L78 130 C76 100 70 86 62 78Z" fill="${trim}"/>`);
    if (c.wear === "hoodie") o.push(`<path d="M45 86 L44 104 M55 86 L56 104" stroke="${dark ? "#cfcfcf" : "#333"}" stroke-width="1.6" stroke-linecap="round"/>`);
    if (c.style === "wrap") o.push(`<path d="M27 36 C24 4 76 4 73 36 C74 56 70 70 62 80 L38 80 C30 70 26 56 27 36Z" fill="${c.wrap}"/>`);
    o.push(`<ellipse cx="33" cy="37" rx="3.4" ry="5" fill="${sk}"/><ellipse cx="67" cy="37" rx="3.4" ry="5" fill="${sk}"/>`);
    o.push(`<ellipse cx="50" cy="35" rx="17" ry="21" fill="${sk}"/><ellipse cx="44" cy="44" rx="9" ry="7" fill="rgba(255,255,255,.07)"/>`);
    if (c.beard) o.push(`<path d="M34 40 C35 58 44 57 50 57 C56 57 65 58 66 40 C63 50 58 52 50 52 C42 52 37 50 34 40Z" fill="${hr}"/>`);
    if (c.style === "short") o.push(`<path d="M32 32 C30 10 70 10 68 32 C66 24 60 19 50 19 C40 19 34 24 32 32Z" fill="${hr}"/>`);
    if (c.style === "quiff") o.push(`<path d="M31 34 C28 12 44 6 56 8 C66 9 72 16 70 34 C67 25 62 21 54 22 C46 18 37 22 31 34Z" fill="${hr}"/><path d="M44 10 C52 4 64 6 68 14 C60 10 52 10 46 14Z" fill="${hr}"/>`);
    if (c.style === "buzz") o.push(`<path d="M33 30 C32 13 68 13 67 30 C62 21 38 21 33 30Z" fill="${hr}" opacity=".85"/>`);
    if (c.style === "long") o.push(`<path d="M32 36 C29 10 71 10 68 36 C64 24 58 20 46 22 C40 24 35 28 32 36Z" fill="${hr}"/>`);
    if (c.style === "bun") o.push(`<circle cx="50" cy="11" r="8.5" fill="${hr}"/><path d="M32 33 C30 12 70 12 68 33 C64 22 36 22 32 33Z" fill="${hr}"/>`);
    if (c.style === "curly") o.push([[36, 22, 8], [44, 16, 8.5], [53, 15, 8.5], [62, 20, 8], [67, 28, 6.5], [33, 30, 6.5]].map(([x, y, r]) => `<circle cx="${x}" cy="${y}" r="${r}" fill="${hr}"/>`).join(""));
    if (c.style === "cap") o.push(`<path d="M32 30 C31 10 69 10 68 30Z" fill="${tp === "#ff3b24" ? "#161616" : "#ff3b24"}"/><path d="M60 28 C70 27 80 29 84 32 C76 33 66 32 60 31Z" fill="${tp === "#ff3b24" ? "#161616" : "#ff3b24"}"/>`);
    if (c.style === "wrap") o.push(`<path d="M32 30 C32 10 68 10 68 30 C64 20 36 20 32 30Z" fill="${c.wrap}"/>`);
    if (c.glasses) o.push(`<g fill="none" stroke="#111" stroke-width="1.8"><rect x="37" y="31" width="11" height="8" rx="3"/><rect x="52" y="31" width="11" height="8" rx="3"/><path d="M48 35 L52 35"/></g>`);
    if (c.headphones) o.push(`<path d="M30 36 C30 6 70 6 70 36" fill="none" stroke="#111" stroke-width="3.2"/><rect x="26" y="31" width="7" height="13" rx="3" fill="#111"/><rect x="67" y="31" width="7" height="13" rx="3" fill="#111"/>`);
    if (c.mic) o.push(`<circle cx="58" cy="95" r="2.6" fill="#0c0c0c"/><path d="M58 97 L58 103" stroke="#0c0c0c" stroke-width="1"/>`);
    return `<svg viewBox="0 0 100 130" preserveAspectRatio="xMidYMax meet" width="100%" height="100%" aria-hidden="true">${o.join("")}</svg>`;
  }
  const hash = (s) => { let x = 7; for (const ch of String(s)) x = (x * 31 + ch.charCodeAt(0)) >>> 0; return x; };

  // ---- the app preview (no GSAP): a stand-in presenter in the layout, the piece on a clock --------------------
  function person(SW, SH, lay, who) {
    const f = lay.face === "full" ? [0, 0, SW, SH] : lay.face, wrap = h("div", abs(f[0], f[1], f[2], f[3], { overflow: "hidden", borderRadius: (lay.faceRadius || 0) + "px", zIndex: lay.cutout ? "2" : "0",
      background: lay.cutout ? "transparent" : "linear-gradient(180deg,#3a3a3c,#151516)", filter: lay.blur ? `blur(${lay.blur / 2}px) brightness(.6)` : "none" }));
    const inner = h("div", abs(0, 0, f[2], f[3], { transformOrigin: "50% 32%" }));
    // the app sets AuraKit.presenter (web/src/TemplatePreview.tsx: the owner's own footage); without it, the drawn avatar
    const real = root.AuraKit && root.AuraKit.presenter;
    if (real) { inner.append(real(who, !!lay.cutout)); if (!lay.cutout) wrap.style.background = "#111"; }
    else {
      inner.innerHTML = personSVG(who);
      const svg = inner.firstChild; Object.assign(svg.style, { position: "absolute", left: 0, bottom: 0, height: (lay.cutout ? 100 : 82) + "%" });
    }
    wrap.append(inner); return { wrap, inner };
  }
  /** opts: { layout, piece, fill, at = 0.35, L = loop seconds, world, punch: [{at, scale}], who: a CAST index } → { stage, seek(t), L } */
  function preview(container, o) {
    const lay = L[o.layout] || L[(P[o.piece] && (P[o.piece].lay || Object.keys(L).find((id) => L[id].pieces.includes(o.piece)))) || "split-top"], [SW, SH] = size(lay), w = o.world || world(), d = clockDriver({ unit: SW / 360, motionBlur: o.motionBlur === false ? null : { fps: 30 } });
    const stage = h("div", { position: "absolute", left: 0, top: 0, width: SW + "px", height: SH + "px", background: w.bg, overflow: "hidden", transformOrigin: "0 0", fontFamily: w.font });
    const id = Object.keys(L).find((k) => L[k] === lay), loop = o.L || 4.2, at = o.at ?? 0.35;
    const pw = o.who ?? 0;   // the main avatar, always (the owner 2026-10-31)
    if (lay.two) [0, 1].forEach((i) => stage.append(person(SW, SH, { ...lay, face: [i * SW / 2, 0, SW / 2, SH] }, pw).wrap));
    else if (lay.face) { const p = person(SW, SH, lay, pw); stage.append(p.wrap); if (o.punch) punch(d, p.inner, o.punch, loop); }
    // the Burmese twin of a piece's sample words (o.lang "my"; every fillMy line is gated with /burmese check.py)
    const fill = o.fill || (o.lang === "my" && P[o.piece] && P[o.piece].fillMy) || undefined;
    if (o.piece) mount(stage, { layout: id, piece: o.piece, fill, at, to: loop }, d, w);
    // a piece that frames the captions (the dashed label box) shows a sample line in its preview, never in an edit
    const cap = o.caption ?? (P[o.piece] && P[o.piece].demoCaption);
    if (lay.caption && !o.noCaption) { const c = h("div", abs(60, lay.caption, SW - 120, null, { textAlign: "center", fontFamily: w.font, fontWeight: 650, fontSize: (SW > SH ? 54 : 66) + "px", color: "#fff", textShadow: "0 6px 24px rgba(0,0,0,.6)", zIndex: "4" }), cap || "");
      if (cap) { stage.append(c); d.add(c, "word-in", at); } }
    container.innerHTML = ""; container.append(stage);
    const fit = () => { const k = container.clientWidth / SW; stage.style.transform = `scale(${k})`; };
    fit(); d.seek(0);
    return { stage, L: loop, fit, seek: (t) => d.seek(t), aspect: lay.aspect };
  }

  /** the library as plain data (for the brief, the gate and the app's lists) */
  function catalog() {
    return {
      layouts: Object.entries(L).map(([id, l]) => ({ id, name: l.name, aspect: l.aspect, layer: l.layer, cutout: !!l.cutout, two: !!l.two, when: l.when, why: l.why, pieces: l.pieces, graphic: l.graphic, face: l.face, caption: l.caption })),
      pieces: Object.entries(P).map(([id, p]) => ({ id, name: p.name, kind: p.kind, sfx: p.sfx, when: p.when, fill: p.fill, fillMy: p.fillMy || null, recipe: p.recipe || null, accent: p.accent || null, shelf: p.shelf || null, layouts: (p.lay ? [p.lay] : []).concat(Object.keys(L).filter((k) => k !== p.lay && L[k].pieces.includes(id))) })),
      shelves: SHELVES,
      styles: STYLES,
    };
  }

  // ---- the Burmese twin of every older piece's sample words (2026-11-09 Myanmar pass, Clyp plan Part 3).
  // Composed with the /burmese skill (not translated) and gated with its check.py, piece by piece; app names, handles, file
  // names, codes and the numbers a piece counts up stay as they are. A piece that already carries its own fillMy keeps it.
  const FILL_MY = {
    "hook-box": {"text": "သင် နေ့တိုင်း post တင်နေတာတောင် lead တစ်ယောက်မှ မရသေးဘူး။", "accent": "lead တစ်ယောက်မှ"},
    "title": {"text": "Hook၊ proof၊ offer", "accent": "offer", "kicker": "ဒီ ၃ ဆင့်ပဲ လိုတယ်"},
    "keyword-box": {"word": "၂၁ ရက်"},
    "big-word": {"words": ["ကင်မရာ", "ကြောင့်", "မဟုတ်ဘူး"], "accent": "ကင်မရာ"},
    "steps": {"title": "Call တွေ book ဖြစ်လာစေတဲ့ edit", "items": ["Hook ကို တစ်ကြောင်းတည်းနဲ့ ပြော", "Proof ကို screen ပေါ်မှာ ပြ", "ရှင်းတဲ့ offer တစ်ခုတည်း"]},
    "rapid-list": {"title": "ကျွန်တော်တို့ အရင်ဆုံး ပြင်တာတွေ", "items": ["ပထမ တစ်စက္ကန့်", "အသံတိတ်နေတဲ့ အချိန်", "မျက်နှာပေါ် ရောက်နေတဲ့ caption", "Proof မပါတာ", "Offer ၅ ခု", "CTA မပါတာ"]},
    "pills": {"items": ["Hook ချိတ်", "Proof ပြ", "Offer ပေး"]},
    "counter": {"from": 0, "to": "21", "label": "ပထမဆုံး call book ဖြစ်ဖို့ ကြာခဲ့တဲ့ ရက်"},
    "growth": {"label": "တစ်လမှာ book ဖြစ်တဲ့ call", "from": 2, "to": "31", "points": [2, 3, 3, 6, 9, 16, 25, 31]},
    "progress": {"label": "သင့် edit ကို render လုပ်နေတယ်", "to": 100},
    "calendar": {"days": 30, "done": 21, "label": "ရက် ၃၀ ထဲက ၂၁ ရက် post တင်ပြီးပြီ"},
    "notifications": {"items": [{"app": "Calendly", "text": "Call အသစ် book ဖြစ်ပြီ · မသီရိ၊ အင်္ဂါ ညနေ ၃ နာရီ"}, {"app": "Instagram", "text": "@mike.fit က သင့်ဆီ message ပို့ထားတယ်"}, {"app": "Stripe", "text": "$1,500 ရောက်ပါပြီ"}]},
    "comments": {"items": [{"user": "dana.coaches", "text": "ကျွန်တော့် reel တွေမှာ လိုနေတာ ဒါပဲ"}, {"user": "yourbrand", "text": "EDIT လို့ comment ရေးထားပါ၊ breakdown ကို ပို့ပေးပါမယ်", "me": true}, {"user": "ray.builds", "text": "EDIT"}]},
    "chat": {"items": [{"text": "Reel တစ်ခုကို ဘယ်လောက် မြန်မြန် ပြီးအောင် လုပ်ပေးနိုင်လဲ"}, {"me": true, "text": "၄၈ နာရီပါ။ Hook ကနေ CTA အထိ ပြီးပါတယ်။"}, {"text": "ဒါဆို book လိုက်မယ်"}]},
    "terminal": {"command": "edit --hook --captions --proof", "output": ["✓ 6:24 → 0:58 ဖြတ်ပြီး", "✓ caption ၃၁ ခု ထည့်ပြီး", "✓ render ပြီးပါပြီ"]},
    "reel-cards": {"items": [{"title": "Hook စည်းမျဉ်း", "views": "3.1M"}, {"title": "၂၁ ရက်မြောက်နေ့", "views": "842K"}, {"title": "Lead ဘာလို့ မရတာလဲ", "views": "1.4M"}]},
    "pictures": {"items": [{"caption": "အရင်က"}, {"caption": "အခု"}]},
    "versus": {"left": {"title": "အရင်နည်း", "items": ["တင်ပြီး ကံစမ်း", "Intro အရှည်ကြီး", "Offer မပါ"]}, "right": {"title": "နည်းအသစ်", "items": ["၁ စက္ကန့်အတွင်း hook", "Screen ပေါ်မှာ proof", "ရှင်းတဲ့ CTA တစ်ခု"]}},
    "strike": {"old": "ကင်မရာ ပိုကောင်းတာ ဝယ်", "new": "Edit ကို ပြင်လိုက်", "accent": "Edit"},
    "ranking": {"rows": [{"label": "S", "items": ["Hook"]}, {"label": "A", "items": ["စာတန်း", "Proof"]}, {"label": "C", "items": ["Transition"]}]},
    "document": {"title": "Reel အစီအစဉ်", "lines": ["Hook: သူတို့ ပြဿနာကို တစ်ကြောင်းတည်းနဲ့ ပြော", "Proof: ရလဒ်ကို screen ပေါ်မှာ ပြ", "Offer: တောင်းဆိုချက် တစ်ခု၊ keyword တစ်ခု"], "mark": 1},
    "offer": {"title": "ကျွန်တော်တို့ လုပ်ပေးမယ့် reel တွေ", "price": "$1,500", "per": "/ တစ်လ", "items": ["Edit ပြီးသား reel ၁၂ ခု", "ကျွန်တော်တို့ library ထဲက hook တွေ", "၄၈ နာရီအတွင်း ပြီး"]},
    "toast": {"count": 1, "app": "Instagram", "text": "“တစ်လကို reel ၁၂ ခုဆို ဘယ်လောက်ကျလဲ”"},
    "checklist": {"title": "ဒီအပတ်", "items": ["Hook ၃ ခု ရိုက်", "အသံတိတ်နေတဲ့ နေရာတွေ ဖြတ်", "CTA တစ်ခုနဲ့ post တင်"]},
    "node-tree": {"root": "သင်", "items": ["ပထမနေ့", "ဒုတိယနေ့", "တတိယနေ့"], "result": "Client အသစ် ၀"},
    "flow": {"items": ["Content", "Client တွေ"], "label": "ကြားက system"},
    "stat-pair": {"items": [{"label": "ဒီလ post", "to": "30"}, {"label": "Client အသစ်", "to": "0", "bad": true}]},
    "card-row": {"items": [{"title": "Hook", "body": "ပြဿနာကို တစ်ကြောင်းနဲ့"}, {"title": "Story", "body": "ဖြစ်ခဲ့တာကို ပြ"}, {"title": "Offer", "body": "တစ်ခုပဲ တောင်းပါ", "button": "Book လုပ်မယ်"}], "spread": true},
    "before-after": {"before": {"label": "အရင်က", "value": "0", "note": "client အသစ်"}, "after": {"label": "ရက် ၃၀ ကြာပြီး", "value": "12", "note": "client အသစ်"}},
    "stack-line": {"small": "လူအများစု နေ့တိုင်း post တင်ကြတယ်၊ ဒါပေမဲ့", "big": "client မရကြဘူး။"},
    "clip-crop": {"title": "Podcast အပိုင်း ၄၁", "clips": ["0:42", "0:31", "0:55"]},
    "profile-grid": {"handle": "@yourbrand", "posts": "128", "followers": "12.4K"},
    "tier-drop": {"tiers": ["S", "A", "B", "C"], "items": [{"label": "Hook", "tier": 0}, {"label": "စာတန်း", "tier": 1}, {"label": "Transition", "tier": 3}]},
    "top-list": {"title": "Edit နည်းတွေကို အဆင့်စဉ်ကြည့်မယ်", "items": [{"rank": 3, "label": "Caption"}, {"rank": 1, "label": "Hook"}, {"rank": 5, "label": "သီချင်း"}, {"rank": 2, "label": "Proof"}, {"rank": 4, "label": "B-roll"}]},
    "card-cycle": {"start": 1, "items": ["Tier list", "၁၀ မှတ်ပြည့်", "ရေခဲတောင်", "ဒါ vs ဟိုဟာ", "မျက်စိမှိတ် အဆင့်ပေး", "တစ်ယောက်ချင်း"]},
    "role-labels": {"left": "စလုပ်ခါစ", "right": "Editor", "turns": [0, 1, 0, 1]},
    "column-grid": {"cols": ["ရလဒ်", "လုပ်ခဲ့တာ", "သင်ခန်းစာ", "နောက် တစ်ဆင့်"], "cells": [[0, "call ၁၂ ခု"], [1, "hook ၁ ခု"], [2, "ပြဿနာ အရင်"], [3, "ထပ်လုပ်"]]},
    "t-chart": {"left": "အမြဲလုပ်", "right": "ဘယ်တော့မှ မလုပ်နဲ့", "items": [{"side": 0, "text": "Hook အရင်"}, {"side": 1, "text": "Intro အရှည်"}, {"side": 0, "text": "Caption"}, {"side": 1, "text": "အသံတိတ်နေတာ"}]},
    "timestamp": {"items": ["နေ့ ၁ · ၀၇:၄၂", "နေ့ ၁ · ၁၂:၁၅", "နေ့ ၂ · ၂၀:၀၃"]},
    "waveform": {"title": "Call ထည့်လိုက်၊ clip ကောင်းတွေ ရမယ်", "accent": "clip ကောင်းတွေ ရမယ်", "clips": [{"pos": 0.22, "label": "#2 Hook စည်းမျဉ်း", "len": "0:42"}, {"pos": 0.55, "label": "#1 Lead ဘာလို့ မရတာလဲ", "len": "0:58"}, {"pos": 0.8, "label": "#3 CTA တစ်ခု", "len": "0:31"}]},
    "video-card": {"title": "တစ်လကို call ၁၂ ခု book ဖြစ်အောင် ကျွန်တော်တို့ လုပ်ခဲ့ပုံ", "chapters": ["Hook", "Proof", "Offer"], "toast": "Call အသစ် book ဖြစ်ပြီ · အင်္ဂါ ညနေ ၃ နာရီ"},
    "cycle": {"center": "ရက် ၃၀", "items": ["Post တင်", "Number တွေ ဖတ်", "တစ်ခု ပြင်", "ထပ်လုပ်"]},
    "card-rail": {"title": "Tip ၅ ခု", "items": ["Hook အရင်", "ရပ်နေတာတွေ ဖြတ်", "Proof ပြ", "CTA တစ်ခုတည်း", "နေ့တိုင်း တင်"]},
    "spotlight": {"title": "သူတို့ scroll ရပ်သွားရတဲ့ အကြောင်း", "name": "သင့်နာမည်", "n": 16},
    "ear-words": {"left": "ပြဿနာ အကြီးကြီး", "right": "တစ်ခု ရှိနေတယ်"},
    "serif-title": {"kicker": "AURAi နဲ့ edit လုပ်ထားတယ်", "text": "Reel တိုင်း သင့်ကိုယ်ပိုင် အသံနဲ့", "accent": "အသံနဲ့"},
    "headline-pair": {"top": "သီချင်း ၅ ပုဒ်", "bottom": "သိမ်းထားသင့်တယ်"},
    "signature-title": {"kicker": "အပိုင်း ၁", "word": "သင့်ပုံစံ", "line": "Reel တိုင်း သင်နဲ့ တူနေမယ်"},
    "zoom-frame": {"from": 1, "to": 1.4},
    "label-box": {"label": "စာတန်း", "box": [90, 1110, 900, 250]},
    "sound-pill": {"label": "အသံ effect", "y": 1330},
    "timeline": {"app": "AURAi", "file": "raw_take.mov", "clips": [1.1, 0.5, 1.3, 0.45, 0.9, 0.5, 1], "cut": [1, 3, 5], "saved": 4.2},
    "upload": {"file": "raw_take.mov"},
    "time-saved": {"label": "Reel တစ်ခု", "from": 6, "unit": "နာရီ", "to": "5 မိနစ်"},
    "fillers": {"words": ["အဲ", "အင်း", "ဟို", "ဆိုတော့…"]},
    "paper-note": {"kicker": "ထားလိုက်တယ် ✓", "text": "အဲဒီ ခဏရပ်တာက နောက်က", "accent": "အချက်ကို ပြင်ပေးတယ်"},
    "pinned": {"user": "yourname", "text": "EDIT လို့ comment ရေးထားပါ၊ system ကို ပို့ပေးပါမယ် ↓"},
    "status-pill": {"text": "ကျန်တာ သူ လုပ်ပေးတယ်"},
    "framework": {"items": ["ဆွဲဆောင်", "သင်ပြ", "ယုံကြည်", "ရောင်း"]},
    "step-ladder": {"items": ["Audience", "Content", "Offer", "အရောင်း"]},
    "credential": {"name": "သင့်နာမည်", "line": "Coach · ၈ နှစ်", "proof": ["Client ၂,၀၀၀ ကျော်", "အသိအမှတ်ပြု trainer"]},
    "testimonial": {"quote": "ပထမလထဲမှာပဲ client ၂ ယောက် ရခဲ့တယ်။", "name": "မသီတာ", "result": "+၂ client"},
    "lesson-slide": {"kicker": "သင်ခန်းစာ ၂", "title": "Offer ကို ဈေးသတ်မှတ်ပါ", "items": ["တန်ဖိုးကို အရင်ပြ", "ပြီးမှ proof", "နောက်ဆုံးမှ ဈေး"]},
    "rep-counter": {"label": "ထိုင်ထ", "to": 12},
    "round-timer": {"phase": "လုပ်", "round": "အကျော့ ၂ / ၅", "secs": 30},
    "form-note": {"text": "ဒူးကို အပြင်ဘက်", "point": [600, 1500], "from": [150, 1180]},
    "callout": {"label": "အဖြူ မကျန်ဘူး", "point": [430, 1240], "at": [640, 900]},
    "price-tag": {"price": "$24", "was": "$39", "note": "Launch အပတ်"},
    "bubbles": {"items": ["Vitamin C", "Niacinamide", "Hyaluronic acid"]},
    "unbox": {"kicker": "အသစ်", "name": "The Daily Serum"},
    "try-on": {"items": [{"name": "Linen ရှပ်အင်္ကျီ", "price": "$48"}, {"name": "ဘောင်းဘီ အကျယ်", "price": "$62"}, {"name": "Loafer ဖိနပ်", "price": "$90"}]},
    "countdown": {"label": "Offer ကုန်ဖို့ ကျန်ချိန်", "secs": 8159, "code": "AURA20"},
    "swatches": {"items": [{"name": "မက်မွန်", "c": "#f1b79c"}, {"name": "နှင်းဆီ", "c": "#d48a8a"}, {"name": "Mocha", "c": "#8a5a44"}, {"name": "ပတ္တမြား", "c": "#9b1f2d"}], "pick": 1},
    "routine": {"items": ["Base", "မျက်လုံး", "မျက်ခုံး", "နှုတ်ခမ်း"]},
    "location-pin": {"place": "ပုဂံ", "region": "မန္တလေးတိုင်း၊ မြန်မာ"},
    "receipt": {"title": "ခရီးစရိတ် စုစုပေါင်း", "items": [["လေယာဉ်", "$420"], ["ဟိုတယ် · ၄ ည", "$560"], ["အစားအသောက်", "$180"], ["သင်္ဘော", "$40"]], "total": "$1,200"},
    "day-tabs": {"days": [{"tab": "နေ့ ၁", "items": ["ဆိပ်ကမ်းနား ကော်ဖီဆိုင်", "မြို့ဟောင်းထဲ လမ်းလျှောက်"]}, {"tab": "နေ့ ၂", "items": ["ဂူတွေဆီ လှေစီး", "နေဝင်ချိန် ညစာ"]}, {"tab": "နေ့ ၃", "items": ["ဈေး", "ရထားနဲ့ အိမ်ပြန်"]}]},
    "candles": {"label": "BTC · 1D", "change": "+12.4%", "closes": [42, 44, 43, 47, 46, 50, 49, 53, 57, 55, 60]},
    "floor-plan": {"rooms": ["ဧည့်ခန်း", "မီးဖိုချောင်", "အိပ်ခန်း", "ရေချိုးခန်း"]},
    "aside-panel": {"title": "ကျွန်တော် ပြောင်းလိုက်တဲ့ အချက် ၃ ခု", "items": ["Post နည်းနည်းပဲ တင်တယ်", "တနင်္ဂနွေမှာ တစ်ခါတည်း စုရိုက်", "ရှင်းတဲ့ CTA တစ်ခုတည်း"]},
    "push-word": {"lines": ["ဆက်တိုက်လုပ်တာက", "ပါရမီကို", "နိုင်တယ်။"], "accent": ["ပါရမီကို", "နိုင်တယ်။"]},
    "orbit": {"items": [{}, {}, {}, {}, {}, {}]},
    "text-ring": {"text": "နောက်မှ ကြည့်ဖို့ save ထားပါ · "},
    "photo-stack": {"items": [{}, {}, {}]},
    "polaroids": {"items": [{"caption": "ပထမနေ့"}, {"caption": "ရက် ၉၀"}]},
    "camera-roll": {"n": 15, "picks": [2, 7, 11], "label": "၃ ပုံ ရွေးပြီး"},
    "kinetic-stack": {"rows": ["နေ့တိုင်း", "post တင်တာ", "ရပ်လိုက်"], "accent": 2},
    "brutal-word": {"text": "ဆင်ခြေ မပေးနဲ့တော့", "accent": "ဆင်ခြေ"},
    "brutal-stack": {"rows": ["ရိုးရှင်းအောင် လုပ်", "ဒါမှမဟုတ်", "လုံးဝ မလုပ်နဲ့"], "accent": 0},
    "brutal-label": {"n": "၀၁", "text": "Hook အပိုင်း"},
    "brutal-ticker": {"text": "အပိုစကား မပါ"},
    "glass-card": {"kicker": "အဆင့် ၁", "title": "သင့်ကိုယ်ပိုင်", "accent": "ရှုထောင့်", "line": "သင်တစ်ယောက်ပဲ ပြောနိုင်တဲ့ အရာ"},
    "glass-stat": {"label": "ကြည့်ချိန်", "from": 0, "to": 312, "suffix": "%"},
    "glass-list": {"items": ["၂ စက္ကန့်အတွင်း hook", "Idea တစ်ခုတည်း", "ရှင်းတဲ့ တောင်းဆိုချက်"]},
    "glass-quote": {"quote": "အခုတော့ အများကြီး မတွေးတော့ဘဲ post တင်နိုင်ပြီ။", "name": "မမြတ်၊ client"},
    "iso-bars": {"items": [{"label": "ဇန်", "v": 12}, {"label": "ဖေ", "v": 30}, {"label": "မတ်", "v": 54}, {"label": "ဧပြီ", "v": 100}], "suffix": "K"},
    "iso-stack": {"items": ["ကြည့်သူ", "Content", "Offer"]},
    "iso-grid": {"cols": 6, "rows": 5, "done": 21, "label": "ဆက်တိုက် ၂၁ ရက်"},
    "iso-card": {"kicker": "ဝင်ငွေ", "value": "$12,400", "line": "ဒီလ"},
    "mask-word": {"word": "အာရုံ"},
    "mask-open": {"word": "ကြည့်"},
    "mask-cut": {"word": "ရိုးရှင်း", "kicker": "အမြဲတမ်း"},
    "paper-words": {"text": "ဒီတစ်ခုက အကုန် ပြောင်းသွားစေခဲ့တယ်", "accent": "အကုန်"},
    "mac-window": {"app": "AURAi", "title": "ကျွန်တော့် footage တွေကို ခွဲနေတယ်"},
    "ig-notifs": {"items": [{"text": "Like အသစ် ၁,၂၀၄ ခု", "when": "၂ မိနစ်"}, {"text": "Follower အသစ် ၃၁၂ ယောက်", "when": "၁ မိနစ်"}, {"text": "Comment အသစ် ၇,၁၇၃ ခု", "when": "အခု"}]},
    "follower-stat": {"label": "Follower အသစ်", "to": 7000, "prefix": "+"},
    "dm-stack": {"items": ["Sorting အကြောင်းကို ဘယ်လို ရနိုင်လဲ", "Link လေး ပို့ပေးပါ", "ကျွန်တော့် page အတွက် လိုချင်တယ်"]},
    "auto-reply": {"label": "Auto-reply", "pills": ["Link ပို့ပြီး", "Link ပို့ပြီး", "Link ပို့ပြီး"]},
    "file-chips": {"items": ["IMG_4821.MOV", "IMG_4822.MOV", "IMG_4825.MOV"]},
    "time-chip": {"time": "မနက် ၂:၀၇"},
    "offer-ticket": {"kicker": "သီးသန့် သင်ခန်းစာ တစ်ခု", "title": "Sorting", "sub": "သင်ခန်းစာ", "pill": "အခု ရပါပြီ"},
    "reaction-pill": {"items": [{"text": "အဖြေ ရပြီ", "mark": "✓"}, {"text": "စောင့်နေတုန်း", "mark": "••"}]},
    "grid-gem": {"cols": 6, "rows": 6, "gem": 21},
    // koussay kit batch (2026-12-05): composed with /burmese, gated with check.py,
    "hourglass-notes": {"notes": [{"top": "Idea အသစ်", "main": "ရှာ"}, {"top": "Script အသစ်", "main": "ရေး"}, {"top": "နာရီချီပြီး", "main": "ရိုက်"}], "line": "ဒါတွေ အကုန် လုပ်ရတာ", "big": "Video တစ်ပုဒ်အတွက်ပဲ"},
    "clapper-slate": {"kicker": "လူအများစု ထင်တာက", "head": "နေ့တိုင်း post တင်ရင်", "line": "အမြဲ", "label": "အစကနေ ပြန်ရိုက်ရမယ်", "scene": "001", "take": "1", "day": "ရက် ၁", "footage": "မရှိ"},
    "photo-number": {"kicker": "သင် ရိုက်ထားပြီးသား video တွေနဲ့တင်", "num": "30", "line": "ရက်စာ content", "sub": "Instagram အတွက်"},
    "social-count": {"to": 44, "suffix": "M", "line": "followers", "foot": "Platform အားလုံး ပေါင်းလိုက်ရင်", "apps": [{"name": "Instagram"}, {"name": "YouTube"}, {"name": "TikTok"}, {"name": "LinkedIn"}, {"name": "X"}, {"name": "Facebook"}]},
    "camera-frame": {"kicker": "ပထမ အဆင့်", "head": "သူ သီးသန့် ထိုင်မရိုက်ဘူး", "rows": [{"soft": "သူ့", "main": "Meeting တွေ"}, {"soft": "သူ့", "main": "ဟောပြောပွဲတွေ"}, {"soft": "သူ့", "main": "Show တွေ"}]},
    "wave-path": {"title": "Content strategy", "steps": [{"label": "Idea ရှာ"}, {"label": "Script ရေး"}, {"label": "ကင်မရာရှေ့မှာ ပြော"}]},
    "funnel-3d": {"kicker": "ကျွန်တော်တို့က", "head": "Offer ကနေ နောက်ပြန်တွက်တယ်", "layers": ["Audience", "Content", "Offer"], "line": "ဒါကြောင့်", "big": "ဝယ်မယ့်သူရဲ့ လမ်းကြောင်း ရှင်းတယ်"},
    "magazine-cover": {"kicker": "သူ နိုင်နေတာ", "label": "Personal brand ကြောင့်ပါ", "mast": "THE NAME", "issue": "Personal brand အထူးထုတ်", "vol": "Vol. 01"},
    "pen-circle-stack": {"rows": ["Idea အသစ်", "Script အသစ်", "ပြန်ရိုက်"], "serif": "အကြိမ်တိုင်း", "note": "Script #12"},
    "select-box": {"kicker": "သင် ကူညီနေတာ", "head": "လူအစစ် တစ်ယောက်ကိုပါ", "line": "သူ့မှာ", "big": "ပြဿနာ အစစ် ရှိတယ်"},
    "folders-phone": {"kicker": "သင့်မှာ ရှိပြီးသား", "head": "Footage တွေ", "folders": [{"label": "YouTube video တွေ"}, {"label": "Coaching call တွေ"}, {"label": "Mastermind တွေ"}]},
    "two-phones": {"kicker": "တတိယ အဆင့်", "head": "", "left": {"label": "Clip အဟောင်း", "title": "Content အသစ် ထပ်မလုပ်နဲ့တော့"}, "right": {"label": "Clip အသစ်", "title": "ရိုက်ထားပြီးသားကို တင်လိုက်"}},
    "replay-graph": {"title": "ထပ်ရိုက်နေတာ ရပ်ပြီး ရှိပြီးသားကို ယူသုံးပါ", "channel": "သင့် channel", "tag": "အများဆုံး ပြန်ကြည့်တဲ့နေရာ", "time": "21:12 / 31:08", "peak": 0.62, "tone": "dark"},
    "sort-top": {"kicker": "ပထမ အဆင့်", "tabs": ["နောက်ဆုံး", "လူကြိုက်များ", "အဟောင်း"], "title": "လူကြိုက်အများဆုံးနဲ့ စီလိုက်ပါ", "top": "သင့် top 5", "rows": [{"t": "Video ၁ ပုဒ် → reel ၃၀", "v": "184K"}, {"t": "Content အသစ် ဘာလို့ မလိုတာလဲ", "v": "92K"}, {"t": "ကျွန်တော်ဆို နေ့တိုင်း ဒီလိုတင်မယ်", "v": "61K"}, {"t": "Clip method ကို ရှင်းပြထားတယ်", "v": "38K"}, {"t": "အစကနေ ပြန်ရိုက်တာ ရပ်လိုက်ပါ", "v": "27K"}]},
    "source-cards": {"kicker": "", "head": "သင် ရိုက်ထားပြီးသားတွေ", "items": [{"label": "YouTube video", "title": "ထပ်ရိုက်နေတာ ရပ်ပြီး ရှိတာကို ယူသုံးပါ", "meta": "လွန်ခဲ့တဲ့ ၂ နှစ်", "kind": "video"}, {"label": "Podcast", "title": "Content ဖန်တီးတာထက် ရှိပြီးသားကို ဖမ်းယူပါ", "meta": "EP 47", "kind": "audio"}, {"label": "Coaching call", "title": "Coaching call", "meta": "လူ ၄ ယောက်", "kind": "call"}]},
    "profile-circle": {"app": "Profile", "handle": "yourname", "stats": [{"v": "11K", "l": "posts"}, {"v": "12.1M", "l": "followers"}, {"v": "7,647", "l": "following"}], "circle": 1, "bio": ["Founder @yourbrand", "Investor · ဟောပြောသူ · စာရေးဆရာ"]},
    "glass-flop": {"label": "Views", "range": "နောက်ဆုံး ၄၈ နာရီ", "value": 214, "note": "သင့် ပျမ်းမျှထက် ၉၈% နည်းတယ်"},
    "reach-bars": {"kicker": "Reach", "rows": [{"label": "Share တွေ", "v": 5, "mark": "5×"}, {"label": "Like တွေ", "v": 1, "mark": "1×"}]},
    "dot-iris": {"x": 0.5, "y": 0.58, "bubble": false},
    "blur-swap": {"a": {"kicker": "လူအများစု ထင်တာက", "head": "နေ့တိုင်း post တင်ဖို့"}, "b": {"kicker": "Post တစ်ခု တင်ဖို့တောင်", "head": "နာရီချီ ကြာတယ်"}},
    "defocus-cross": {},
    "split-rise": {"mode": "in", "kicker": "တတိယ အဆင့်", "head": "Moment တစ်ခုချင်းစီကို ဖြတ်ထုတ်"},
    "word-hold-cut": {"word": "အလုပ်အစစ်", "cut": 0.7}
  };
  for (const [id, f] of Object.entries(FILL_MY)) if (P[id] && !P[id].fillMy) P[id].fillMy = f;

  root.AuraKit = { LAYOUTS: L, PIECES: P, SHELVES, STYLES, CAST, personSVG, hash, world, mount, sequence, frame, punch, preview, catalog, gsapDriver, clockDriver, proDriver, mySyl, capUnits, typeUnits, isMy,
    /** the engine port (2026-11-08): the one glow helper, the light-up state and the missing-picture list */
    GLOW, lightUp, placeholders: () => [...PH.values()] };
})(typeof globalThis !== "undefined" ? globalThis : window);
