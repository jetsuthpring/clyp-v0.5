// Clyp: plays an animated option's page live in the browser, so Visuals can show the motion without a render.
// Claude marks what moves: data-in="rise|drop|left|right|pop|fade|wipe", data-at="0.4" (seconds), data-dur="0.7", data-count="1200"
// (ticks up to that number). CSS animations on the page loop with them. /play adds this file to the page; ?s= is the slot's length;
// ?g= the creator's words for the elements marked data-field="<field id>" (visual_variants.py marks them), so a typed word shows at once.
(() => {
  let cs = "dark"; try { if (window.frameElement) cs = getComputedStyle(window.frameElement).colorScheme || cs; } catch {}
  document.documentElement.style.colorScheme = cs;      // the same as the frame's in the app (AURAi 2026-11-09: the Clyp theme is light): a different colour scheme paints the frame solid instead of see-through, hiding the camera
  const FROM = { rise: "translateY(90px)", drop: "translateY(-90px)", left: "translateX(-140px)", right: "translateX(140px)", pop: "scale(.8)", fade: "" };
  const num = (v, d) => { const n = parseFloat(v); return Number.isFinite(n) ? n : d; };
  const ease = "cubic-bezier(.16,1,.3,1)", counts = [], runs = []; let end = 0;
  const tick = () => { const t0 = performance.now(); for (const c of counts) { const step = now => { const k = Math.min(1, Math.max(0, (now - t0) / 1000 - c.at) / c.dur); c.el.textContent = Math.round(c.to * (1 - (1 - k) ** 3)).toLocaleString("en-US"); if (k < 1) requestAnimationFrame(step); }; requestAnimationFrame(step); } };
  const words = () => {      // ?g={"id":"words"}: the creator's own words for this graphic (its visuals.json fields), shown live in every [data-field="id"]
    let g = null; try { g = JSON.parse(new URLSearchParams(location.search).get("g") || "null"); } catch {}
    if (g && typeof g === "object") for (const el of document.querySelectorAll("[data-field]")) if (Object.prototype.hasOwnProperty.call(g, el.dataset.field)) el.textContent = String(g[el.dataset.field]);
  };
  words();
  const start = () => {
    for (const el of document.querySelectorAll("[data-in]")) {
      const kind = el.dataset.in, at = num(el.dataset.at, 0), dur = num(el.dataset.dur, kind === "wipe" ? .8 : .6), base = getComputedStyle(el).transform, opts = { delay: at * 1000, duration: dur * 1000, easing: ease, fill: "backwards" };
      end = Math.max(end, at + dur);
      if (kind === "wipe") runs.push(el.animate([{ clipPath: "inset(0 100% 0 0)", offset: 0 }], opts));
      else if (kind in FROM) runs.push(el.animate([{ opacity: 0, transform: `${FROM[kind]} ${base === "none" ? "" : base}`.trim() || base, offset: 0 }], opts));
    }
    for (const el of document.querySelectorAll("[data-count]")) { const at = num(el.dataset.at, 0), dur = num(el.dataset.dur, 1.1); counts.push({ el, at, dur, to: num(el.dataset.count, 0) }); end = Math.max(end, at + dur); }
    tick();
    runs.push(...document.getAnimations().filter(a => !runs.includes(a)));      // the page's own CSS animations too: a finished one leaves this list, so keep them
    for (const a of runs) { const t = a.effect.getComputedTiming().endTime / 1000; if (Number.isFinite(t)) end = Math.max(end, t); }
    const loop = Math.max(end + 1.2, Math.min(8, num(new URLSearchParams(location.search).get("s"), 3)));     // long enough to see the last move, however long the moment is
    setInterval(() => { for (const a of runs) { a.cancel(); a.play(); } tick(); }, loop * 1000);
  };
  if (document.readyState === "complete") start(); else addEventListener("load", start);
})();
