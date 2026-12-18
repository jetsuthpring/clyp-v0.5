// Clyp: plays an animated option's page live in the browser, so Visuals can show the motion without a render.
// Claude marks what moves: data-in="rise|drop|left|right|pop|fade|wipe", data-at="0.4" (seconds), data-dur="0.7", data-count="1200"
// (ticks up to that number). CSS animations on the page loop with them. /play adds this file to the page; ?s= is the slot's length.
(() => {
  document.documentElement.style.colorScheme = "dark";      // the same as the app's: a frame with a different colour scheme paints white instead of staying see-through
  const FROM = { rise: "translateY(90px)", drop: "translateY(-90px)", left: "translateX(-140px)", right: "translateX(140px)", pop: "scale(.8)", fade: "" };
  const num = (v, d) => { const n = parseFloat(v); return Number.isFinite(n) ? n : d; };
  const ease = "cubic-bezier(.16,1,.3,1)", counts = [], runs = []; let end = 0;
  const tick = () => { const t0 = performance.now(); for (const c of counts) { const step = now => { const k = Math.min(1, Math.max(0, (now - t0) / 1000 - c.at) / c.dur); c.el.textContent = Math.round(c.to * (1 - (1 - k) ** 3)).toLocaleString("en-US"); if (k < 1) requestAnimationFrame(step); }; requestAnimationFrame(step); } };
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
