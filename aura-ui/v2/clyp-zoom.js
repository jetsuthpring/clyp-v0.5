/* Clyp: zooms changed or placed on the timeline, on a composition's own GSAP timeline. Shared by the live player (edits.js
   lgZoomApply, injected into the live page) and Export (tools/live_graphics.py inlines this file), so both show the same zoom.
   Z: [{sel, t0, dur, a, b, ease?, ox?, oy?, ot0?, t1?, del?}]  a template's own zoom changed: its tween at ot0 (else t0) is taken
        off the timeline and this one plays instead (scale a -> b over dur from t0; ease smooth | snap, else as built "none")
      [{u: 1, kind, sel, t0, t1, amt, ease, ox, oy}]            a zoom the creator placed (the owner 2026-12-04, the Zooms panel):
        kind in (zoom in, ramps back out at the end), out (starts in, eases out), punch (a cut in, a cut back), push (slow push)
   Placed zooms move CSS "scale" (var --clyp-uz) on the camera, which multiplies with the template's own transform scale, so a
   template's zooms and transitions keep working under them. A focus point (ox, oy: % of the frame) holds that point still while
   the zoom grows: translate (var --clyp-ux / --clyp-uy) = (point - centre) x (1 - scale).
   Returns {undo()} that puts the template's own tweens back and takes these off. */
function clypZooms(doc, tl, Z) {
  var win = doc.defaultView, g = win && win.gsap, h = { off: [], add: [] };
  h.undo = function () {
    h.add.forEach(function (t) { try { if (t.parent) t.parent.remove(t); else t.kill(); } catch (e) {} });
    h.off.forEach(function (o) { try { o.p.add(o.k, o.at); } catch (e) {} }); h.add = []; h.off = [];
  };
  if (!g || !tl || !Z || !Z.length) return h;
  var glob = function (k) { var t = k.startTime(), p = k.parent; while (p && p !== tl) { t += p.startTime(); p = p.parent; } return t; };
  var mine = function (k) { for (var p = k; p && p !== tl; p = p.parent) if (p.data === "clypz") return true; return false; };
  // the point (o, % of the box) stays still when the box scales by s about its transform-origin (o0): translate = (o - o0)(1 - s)
  var O = {}, org = function (sel) {
    if (O[sel]) return O[sel]; var el = doc.querySelector(sel), cs = win.getComputedStyle(el), p = String(cs.transformOrigin || "").split(" "), w = el.offsetWidth || 1, hh = el.offsetHeight || 1;
    var f = function (v, n) { v = String(v || ""); return /%$/.test(v) ? parseFloat(v) : isNaN(parseFloat(v)) ? 50 : parseFloat(v) / n * 100; };
    return (O[sel] = [f(p[0], w), f(p[1], hh)]);
  };
  var pct = function (o, o0, s) { return Math.round((o - o0) * (1 - s) * 100) / 100 + "%"; };
  // tl.set / tl.fromTo hand back the timeline, not the tween: make each tween on its own and add it, so undo() can take it off
  var put = function (tw, at) { tl.add(tw, at); h.add.push(tw); };
  var setTw = function (sel, vars) { vars.duration = 0; vars.immediateRender = false; vars.data = "clypz"; return g.to(sel, vars); };
  var EASE = { smooth: "power2.inOut", snap: "expo.out" };
  var sels = {}; Z.forEach(function (z) { if (/^#[A-Za-z][A-Za-z0-9_-]{0,59}$/.test(z.sel || "") && doc.querySelector(z.sel)) sels[z.sel] = 1; });
  var all = tl.getChildren(true, true, false);
  // the boxes the template zooms together with this one (Depth UI zooms the full camera and the cut-out of the person in one tween):
  // a changed or placed zoom moves them all, or the cut-out stays at the old size over the camera and the head shows twice (the owner 2026-12-05)
  var M = {}, mates = function (sel) {
    if (M[sel]) return M[sel]; var el = doc.querySelector(sel), ids = [sel];
    all.forEach(function (k) { if (mine(k) || !k.vars || k.vars.scale == null || typeof k.targets !== "function") return; var T = k.targets(); if (T.indexOf(el) < 0) return;
      T.forEach(function (n) { if (n && n.id && /^[A-Za-z][A-Za-z0-9_-]{0,59}$/.test(n.id) && ids.indexOf("#" + n.id) < 0) ids.push("#" + n.id); }); });
    return (M[sel] = ids.join(","));
  };
  var css = doc.getElementById("clyp-zoom-css");
  if (!css) { css = doc.createElement("style"); css.id = "clyp-zoom-css"; (doc.head || doc.documentElement).appendChild(css); }
  css.textContent = Object.keys(sels).map(function (s) { return mates(s) + "{scale:var(--clyp-uz,1)!important;translate:var(--clyp-ux,0%) var(--clyp-uy,0%)!important}"; }).join("");
  // a template's own zooms, changed
  Z.forEach(function (z) {
    if (z.u || !sels[z.sel]) return; var at0 = z.ot0 != null ? z.ot0 : z.t0;
    all.forEach(function (k) {
      var e = !mine(k) && k.vars && k.vars.scale != null && typeof k.targets === "function" && k.targets().filter(function (n) { return n && "#" + n.id === z.sel; })[0];
      if (e && k.parent && Math.abs(glob(k) - at0) < 0.002 && !h.off.some(function (o) { return o.k === k; })) { h.off.push({ k: k, p: k.parent, at: k.startTime() }); k.parent.remove(k); }
    });
    var foc = z.ox != null || z.oy != null, o0 = org(z.sel), ox = z.ox != null ? z.ox : o0[0], oy = z.oy != null ? z.oy : o0[1];
    var v = function (s) { var o = { scale: s }; if (foc) { o["--clyp-ux"] = pct(ox, o0[0], s); o["--clyp-uy"] = pct(oy, o0[1], s); } return o; };
    var to = v(z.b);
    var grp = mates(z.sel);
    if (z.dur > 0) { to.duration = z.dur; to.ease = EASE[z.ease] || "none"; to.immediateRender = false; to.data = "clypz"; put(g.fromTo(grp, v(z.a), to), z.t0); }
    else put(setTw(grp, to), z.t0);
    // the focus lets go when the template's next zoom on this box takes over (a set holds until then), else at the block's end
    var nx = null; all.forEach(function (k) { var e = !mine(k) && k.parent && k.vars && k.vars.scale != null && typeof k.targets === "function" && k.targets().filter(function (n) { return n && "#" + n.id === z.sel; })[0], t = e && glob(k);
      if (e && t > z.t0 + Math.max(0.01, z.dur) && (nx == null || t < nx)) nx = t; });
    var end = nx != null ? nx : z.t1 > z.t0 ? z.t1 : null;
    if (foc && end != null) put(setTw(grp, { "--clyp-ux": "0%", "--clyp-uy": "0%" }), end);
  });
  // the zooms placed by the creator, on a timeline of their own
  var U = Z.filter(function (z) { return z.u && sels[z.sel] && z.t1 > z.t0; }).sort(function (a, b) { return a.t0 - b.t0; });
  if (U.length) {
    var s = g.timeline({ data: "clypz" }), first = {};
    U.forEach(function (z) {
      var A = Math.max(1, Math.min(3, +z.amt || 1.2)), t0 = z.t0, t1 = z.t1, d = Math.max(0.1, t1 - t0), snap = z.ease === "snap";
      var o0 = org(z.sel), ox = z.ox != null ? z.ox : o0[0], oy = z.oy != null ? z.oy : o0[1];
      var V = function (sc) { return { "--clyp-uz": sc, "--clyp-ux": pct(ox, o0[0], sc), "--clyp-uy": pct(oy, o0[1], sc) }; };
      var grp = mates(z.sel);
      if (!first[z.sel]) { first[z.sel] = 1; s.set(grp, V(1), 0); }
      var ft = function (a, b, dur, at, ease) { var to = V(b); to.duration = Math.max(0.02, dur); to.ease = ease; to.immediateRender = false; s.fromTo(grp, V(a), to, at); };
      var r = Math.min(snap ? 0.2 : 0.45, d / 3);
      if (z.kind === "out") { ft(A, 1, snap ? Math.min(0.35, d) : d, t0, snap ? "expo.out" : "power2.inOut"); }
      else if (z.kind === "punch") { s.set(grp, V(A), t0); s.set(grp, V(1), t1); }
      else if (z.kind === "push") { ft(1, A, d, t0, snap ? "power2.in" : "sine.inOut"); s.set(grp, V(1), t1); }
      else { ft(1, A, r, t0, snap ? "expo.out" : "power2.inOut"); ft(A, 1, r, t1 - r, snap ? "expo.in" : "power2.inOut"); }
    });
    tl.add(s, 0); h.add.push(s);
  }
  return h;
}
/* the camera a placed zoom moves: the element the template zooms itself (its scale tweens on a box with the video), else the box
   of the biggest video (one named "cam" first). Needs an id of its own (Export finds it by id); null when there is none */
function clypZoomCam(doc, tl) {
  var n = {}, root = doc.querySelector("[data-composition-id]") || doc.body;
  if (tl && tl.getChildren) tl.getChildren(true, true, false).forEach(function (k) {
    var e = k.data !== "clypz" && k.vars && k.vars.scale != null && typeof k.targets === "function" && k.targets()[0];
    if (e && e.id && e !== root && (e.tagName === "VIDEO" || (e.querySelector && e.querySelector("video")))) n[e.id] = (n[e.id] || 0) + 1;
  });
  var best = Object.keys(n).sort(function (a, b) { return n[b] - n[a]; })[0]; if (best) return "#" + best;
  var vids = [].slice.call(doc.querySelectorAll("video")), score = function (v) { var r = v.getBoundingClientRect(); return r.width * r.height * (/cam/i.test((v.id || "") + (v.currentSrc || v.getAttribute("src") || "")) ? 4 : 1); };
  vids.sort(function (a, b) { return score(b) - score(a); });
  for (var i = 0; i < vids.length; i++) { var el = vids[i]; while (el && !el.id) el = el.parentElement; if (el && el !== root && el !== doc.body && /^[A-Za-z][A-Za-z0-9_-]{0,59}$/.test(el.id)) return "#" + el.id; }
  return null;
}
if (typeof window !== "undefined") { window.clypZooms = clypZooms; window.clypZoomCam = clypZoomCam; }
