/**
 * aura-presenter.js : the owner's own footage as the presenter in library previews (Clyp), instead of the kit's drawn avatar.
 *
 * Ported from AURAi web/src/TemplatePreview.tsx (attachFeed / Clip / AuraKit.presenter / AuraKit.clip), the demo-take case:
 * the same files (library/motion/presenter/, copied from AURAi web/public/preview), the same crops, the same draw. the owner
 * 2026-10-31: "we can use this as an avatar"; 2026-11-10: "use my footage". Load it after aura-kit.js; set
 * window.AURA_PRESENTER_BASE to the folder's URL first if the page is not next to it (default "presenter/").
 *
 *   room : demo-yap.mp4 (540x960, his room), drawn so he stands in the lower 82 % of the box, over a soft blurred fill;
 *          a box wider than 6:5 uses demo-yap-wide.mp4 (960x540) instead, never the vertical take blown up
 *   cut  : demo-yap-alpha.webm (the same take cut out, VP9 alpha), kept on the room's frame, bottom-centred
 *   clip : broll-day.mp4 (1080x1920, a 4x4 grid of 270x480 cells, one activity of his day each), one cell cover-fit
 * One shared <video> per file and one draw loop for every canvas (Chrome keeps only ~75 media players a page).
 */
(function (root) {
  "use strict";
  const K = root.AuraKit; if (!K) throw new Error("aura-presenter.js needs aura-kit.js loaded first");
  const BASE = root.AURA_PRESENTER_BASE || "presenter/";
  const SRC = { room: "demo-yap.mp4", cut: "demo-yap-alpha.webm", cutB: "demo-yap-alpha-b.webm", wide: "demo-yap-wide.mp4", day: "broll-day.mp4" };
  const CROP = { x: 0, y: 258, w: 540, h: 702 };          // the part of the 540x960 take that stands where the avatar stood (100:130)
  const WCROP = { x: 293, y: 40, w: 385, h: 500 };        // his chest-up in the 960x540 horizontal take
  const GRID = { day: { w: 270, h: 480, cols: 4, rows: 4 } };
  const vids = {}, feeds = new Set();
  let shelf = null, running = false;

  function vid(k) {
    if (vids[k]) return vids[k];
    if (!shelf) { shelf = document.createElement("div"); shelf.setAttribute("aria-hidden", "true");
      Object.assign(shelf.style, { position: "fixed", right: "0", bottom: "0", width: "2px", height: "2px", overflow: "hidden", opacity: "0.01", pointerEvents: "none", zIndex: "-1" });
      (document.body || document.documentElement).appendChild(shelf); }
    const v = Object.assign(document.createElement("video"), { src: BASE + SRC[k], muted: true, loop: true, playsInline: true, preload: "auto" });
    v.setAttribute("muted", ""); v.setAttribute("playsinline", ""); Object.assign(v.style, { width: "2px", height: "2px" });
    shelf.appendChild(v); v.play().catch(() => {}); vids[k] = v; return v;
  }
  const backing = (el) => { const dpr = Math.min(2, root.devicePixelRatio || 1); return [Math.max(1, Math.round(el.clientWidth * dpr)), Math.max(1, Math.round(el.clientHeight * dpr))]; };
  function size(el) { const [bw, bh] = backing(el); if (Math.abs(el.width - bw) > bw * .12 || Math.abs(el.height - bh) > bh * .12) { el.width = bw; el.height = bh; } }
  function loop() {
    running = true;
    for (const f of feeds) { if (!f.el.isConnected) { if (f.seen) feeds.delete(f); continue; } f.seen = true; try { f.draw(); } catch (e) {} }
    if (feeds.size) requestAnimationFrame(loop); else running = false;
  }
  const add = (f) => { feeds.add(f); if (!running) requestAnimationFrame(loop); };

  function feed(el, mode, fig) {
    const v = vid(mode), ctx = el.getContext("2d"), cutLike = mode === "cut" || mode === "cutB";
    add({ el, draw() {
      if (!el.clientWidth) return;
      const wideBox = mode === "room" && el.clientWidth >= 1.2 * Math.max(1, el.clientHeight);
      if (wideBox) { const wv = vid("wide"); if (wv.readyState >= 2) drawWide(wv); return; }
      if (v.readyState < 2) return;
      if (cutLike && vids.room && vids.room.readyState >= 2) {      // the matte is the same take: keep it on the room's frame
        const want = v.duration ? vids.room.currentTime % v.duration : vids.room.currentTime;
        if (Math.abs(v.currentTime - want) > .08) v.currentTime = want;
      }
      size(el);
      const W = el.width, H = el.height, sx = W / el.clientWidth, sy = H / el.clientHeight, dpr = Math.min(2, root.devicePixelRatio || 1);
      ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.clearRect(0, 0, W, H);
      const fb = mode === "room" && fig ? fig() : null, b = fb ? { x: fb.x * sx, y: fb.y * sy, w: fb.w * sx, h: fb.h * sy } : { x: 0, y: 0, w: W, h: H };
      const u = (v.videoWidth || 540) / 540;
      if (mode === "room") {          // the soft fill first: the frame cover-fit, blurred and a little darker
        const c = Math.max(W / 540, H / 960);
        ctx.filter = `blur(${Math.round(14 * dpr)}px) brightness(.72)`;
        ctx.drawImage(v, 0, 0, v.videoWidth, v.videoHeight, (W - 540 * c) / 2, (H - 960 * c) / 2, 540 * c, 960 * c);
      }
      ctx.filter = "none";
      if (b.w > 1 && b.h > 1) {
        const k = Math.min(b.w / CROP.w, b.h / CROP.h), dx = b.x + (b.w - CROP.w * k) / 2, dy = b.y + b.h - CROP.h * k;
        if (cutLike) ctx.drawImage(v, CROP.x * u, CROP.y * u, CROP.w * u, CROP.h * u, dx, dy, CROP.w * k, CROP.h * k);
        else ctx.drawImage(v, 0, 0, v.videoWidth, v.videoHeight, dx - CROP.x * k, dy - CROP.y * k, 540 * k, 960 * k);
      }
      function drawWide(wv) {
        size(el);
        const W = el.width, H = el.height, sx = W / el.clientWidth, sy = H / el.clientHeight, VW = wv.videoWidth || 960, VH = wv.videoHeight || 540;
        const fb = fig ? fig() : null, b = fb ? { x: fb.x * sx, y: fb.y * sy, w: fb.w * sx, h: fb.h * sy } : { x: 0, y: 0, w: W, h: H };
        const cover = Math.max(W / VW, H / VH), k = Math.max(cover, Math.min(b.w / WCROP.w, b.h / WCROP.h, cover * 1.3));
        const ox = Math.min(0, Math.max(W - VW * k, b.x + b.w / 2 - (WCROP.x + WCROP.w / 2) * k));
        const oy = Math.min(0, Math.max(H - VH * k, b.y + b.h - (WCROP.y + WCROP.h) * k));
        ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.clearRect(0, 0, W, H); ctx.filter = "none"; ctx.drawImage(wv, ox, oy, VW * k, VH * k);
      }
    } });
  }
  const fill = { position: "absolute", inset: "0", width: "100%", height: "100%", display: "block" };
  // the kit's preview() and window cards call these (aura-kit.js person() / takeEl / clip walls)
  K.presenter = (who, cutout) => {
    const el = document.createElement("canvas"); Object.assign(el.style, fill); el.dataset.feed = cutout ? "cut" : "room";
    feed(el, cutout ? "cut" : "room", () => ({ x: 0, y: el.clientHeight * .18, w: el.clientWidth, h: el.clientHeight * .82 }));
    return el;
  };
  K.clip = (src, cell) => {
    const el = document.createElement("canvas"); Object.assign(el.style, fill);
    const key = SRC[src] ? src : "day", v = vid(key), ctx = el.getContext("2d"), g = GRID[key];
    add({ el, draw() {
      if (v.readyState < 2 || !el.clientWidth) return; size(el);
      const W = el.width, H = el.height, nc = g ? g.cols * g.rows : 1, n = cell == null || !g ? -1 : ((cell % nc) + nc) % nc;
      const s = n < 0 ? { x: 0, y: 0, w: v.videoWidth, h: v.videoHeight } : { x: (n % g.cols) * g.w, y: Math.floor(n / g.cols) * g.h, w: g.w, h: g.h };
      const k = Math.max(W / s.w, H / s.h), cw = W / k, ch = H / k;
      ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.clearRect(0, 0, W, H);
      ctx.drawImage(v, s.x + (s.w - cw) * .5, s.y + (s.h - ch) / 2, cw, ch, 0, 0, W, H);
    } });
    return el;
  };
})(typeof window !== "undefined" ? window : globalThis);
