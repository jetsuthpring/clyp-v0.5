/**
 * aura-vibe.js — talking-head VIBES on top of the piece library (research/talking-head-vibes.md).
 *
 * A template decides the beats (which layout, which piece, when). A vibe decides the world the same take wears:
 * ground, cards, type, the highlight colour, the captions, the punch-ins. Same vibe file in the app preview and in
 * the edit, so the edit looks like the card the owner picked.
 *
 *   In an edit:   const w = AuraVibe.world(AuraKit, BRAND, VIBE);              // VIBE = work/vibe.json
 *                 AuraKit.sequence(stage, PLAN_BEATS, d, { world: w, footage: "#take" });
 *                 AuraVibe.caption(el, VIBE, "en" | "my", "the words", "key word")   // one caption line, styled
 *                 AuraVibe.punches(VIBE, [t1, t2, t3])                        // stressed-word seconds → [{at, scale}]
 *   In the app:   AuraVibe.preview(div, VIBE, { brand })  → { seek(t), fit(), L }   (beats from VIBE.demo, hard cuts)
 *
 * Needs aura-motion.js and aura-kit.js loaded first.
 */
(function (root) {
  const K = () => root.AuraKit;
  if (!root.AuraMotion) throw new Error("aura-vibe.js needs aura-motion.js loaded first");

  /** the kit's world for this client, dressed in the vibe. accent "brand" keeps the client's accent;
   *  highlight is the caption keyword colour ("brand" = the accent). keepColours: the client's own ground too. */
  function world(Kit, brand, vibe, o) {
    Kit = Kit || K(); o = o || {};
    const base = Kit.world(brand || {}), v = (vibe && vibe.world) || {}, out = { ...base };
    for (const k of Object.keys(v)) if (v[k] != null && v[k] !== "brand") out[k] = v[k];
    if (v.accent === "brand" || !v.accent) out.accent = base.accent;
    out.highlight = !v.highlight || v.highlight === "brand" || o.keepColours ? out.accent : v.highlight;
    if (o.keepColours) { out.bg = base.bg; out.card = base.card; out.text = base.text; out.muted = base.muted; out.line = base.line; out.chip = base.chip; out.chipText = base.chipText; }
    const hex = /^#([0-9a-f]{6})$/i.exec(out.accent || "");
    if (hex) { const n = parseInt(hex[1], 16), c = [n >> 16, (n >> 8) & 255, n & 255].join(","); out.glow = `rgba(${c},.45)`; out.soft = `rgba(${c},.16)`; }
    return out;
  }

  /** stressed-word seconds → stacking punch steps from the vibe ([1.16, 1.30, 1.45] …), capped for a 1080 source */
  function punches(vibe, times, o) {
    o = o || {}; const p = (vibe && vibe.punch) || {}, sc = p.scales && p.scales.length ? p.scales : [1.12, 1.25, 1.4];
    const cap = o.native1080 && p.cap1080 ? p.cap1080 : Infinity;
    return (times || []).map((at, i) => ({ at, scale: Math.min(cap, sc[Math.min(i, sc.length - 1)]) }));
  }

  /** one caption line in the vibe's caption look; key = the word or phrase in the highlight colour */
  function caption(el, vibe, lang, text, key, w) {
    const spec = ((vibe && vibe.captions) || {})[lang === "my" ? "my" : "en"] || {}, hl = (w && w.highlight) || "#ffd43b";
    const pill = /pill/.test(String(spec.plate || ""));
    Object.assign(el.style, {
      fontFamily: lang === "my" ? '"Noto Sans Myanmar", "Myanmar Sangam MN", Padauk, sans-serif' : `${spec.font ? `"${spec.font}", ` : ""}Geist, "Helvetica Neue", Arial, sans-serif`,
      fontWeight: String(spec.weight || 700), fontSize: (spec.size || 72) + "px", color: spec.color || "#fff", lineHeight: lang === "my" ? "2" : "1.12",
      textShadow: pill ? "none" : spec.shadow || "0 8px 28px rgba(0,0,0,.55)", letterSpacing: lang === "my" ? "0" : "-0.01em",
      ...(pill ? { background: (String(spec.plate).match(/#[0-9a-f]{3,6}/i) || ["#141414"])[0], padding: "14px 34px", borderRadius: "999px", display: "inline-block" } : {}),
    });
    el.textContent = "";
    const s = String(text || ""), i = key ? s.toLowerCase().indexOf(String(key).toLowerCase()) : -1;
    if (i < 0) { el.textContent = s; return el; }
    const span = root.document.createElement("span"); span.style.color = pill ? (w && w.accent) || hl : hl; span.textContent = s.slice(i, i + key.length);
    el.append(s.slice(0, i), span, s.slice(i + key.length));
    return el;
  }

  /** the app's live card: the vibe's demo beats, one after another with hard cuts, on the kit's stand-in presenter */
  function preview(container, vibe, o) {
    o = o || {}; const Kit = K(), w = world(Kit, o.brand, vibe, o), beats = (vibe.demo && vibe.demo.length ? vibe.demo : [{ layout: "full-face", L: 3 }]);
    container.innerHTML = "";
    const shells = [], starts = []; let T = 0;
    // the preview language (AURAi pvLang.ts): a beat's *_my fields carry its Burmese twin, same timing and layout
    const lang = o.lang === "my" ? "my" : "en", my = (b, k) => (lang === "my" && b[k + "_my"] !== undefined ? b[k + "_my"] : b[k]);
    const capSpec = ((vibe.captions || {})[lang]) || ((vibe.captions || {}).en) || {};
    for (const b of beats) {
      const shell = root.document.createElement("div"); Object.assign(shell.style, { position: "absolute", inset: "0", visibility: "hidden" });
      container.append(shell);
      const p = Kit.preview(shell, { layout: b.layout, piece: b.piece, fill: my(b, "fill"), L: b.L || 3, world: w, punch: b.punch, who: b.who, noCaption: true, at: b.at });
      // the room: the face sits in the vibe's ground, not the kit's grey studio
      if (w.room) for (const el of p.stage.children) if (el.style.zIndex === "0" || el.style.zIndex === "") { if (/gradient/.test(el.style.background)) el.style.background = w.room; }
      const lay = (Kit.LAYOUTS[b.layout] || {}), SW = lay.aspect === "16:9" ? 1920 : 1080;
      let capY = lay.caption; if (lay.face === "full") capY = typeof capSpec.y === "number" ? capSpec.y : 1400;
      // "on the seam": between the graphic and a face card BELOW it (a face that overlaps the graphic keeps the layout's line)
      if (lay.face && lay.face !== "full" && lay.graphic && lay.face[1] >= lay.graphic[1] + lay.graphic[3] - 10 && /seam/.test(String(capSpec.y))) capY = Math.round((lay.graphic[1] + lay.graphic[3] + lay.face[1]) / 2) - 46;
      const caps = (my(b, "captions") || (b.caption ? [[0.2, b.caption]] : [])).map(([at, text]) => {
        const row = root.document.createElement("div"); Object.assign(row.style, { position: "absolute", left: "60px", width: SW - 120 + "px", top: (capY || 1250) + "px", textAlign: "center", zIndex: "6", visibility: "hidden" });
        const line = root.document.createElement("span"); caption(line, vibe, lang, text, my(b, "key"), w); row.append(line); p.stage.append(row);
        return { at, row, line };
      });
      shells.push({ shell, p, caps }); starts.push(T); T += p.L;
    }
    const L = T;
    const seek = (t) => {
      t = ((t % L) + L) % L;
      let i = starts.length - 1; while (i > 0 && t < starts[i]) i--;
      // opacity too, not only visibility: a child that sets visibility:visible (a piece, a caption row left on by an earlier pass)
      // shows through a hidden parent, which stacked every beat's words on top of each other (the owner 2026-11-01: "text overlap … hard rule")
      shells.forEach((s, j) => { const on = j === i; s.shell.style.visibility = on ? "visible" : "hidden"; s.shell.style.opacity = on ? "1" : "0";
        if (!on) s.caps.forEach((c) => { c.row.style.visibility = "hidden"; }); });
      const s = shells[i], lt = t - starts[i]; s.p.seek(lt);
      let on = -1; s.caps.forEach((c, j) => { if (lt >= c.at) on = j; });
      s.caps.forEach((c, j) => {
        c.row.style.visibility = j === on ? "visible" : "hidden";
        if (j === on) { const k = Math.min(1, (lt - c.at) / 0.14), e = 1 - Math.pow(1 - k, 3); c.line.style.display = c.line.style.display || "inline-block"; c.line.style.transform = `translateY(${(1 - e) * 18}px) scale(${0.9 + 0.1 * e})`; c.line.style.opacity = String(Math.min(1, k * 1.6)); }
      });
    };
    const fit = () => shells.forEach((s) => s.p.fit());
    seek(0);
    return { L, seek, fit };
  }

  /** what an edit should hit, as plain data (for the brief and the gate) */
  function targets(vibe) {
    return { layouts: (vibe.layouts || []).map((l) => ({ id: l.id, share: l.share })), changeEvery: (vibe.motion || {}).changeEvery || [2, 4], punch: vibe.punch || {} };
  }

  root.AuraVibe = { world, punches, caption, preview, targets };
})(typeof window !== "undefined" ? window : globalThis);
