/* clypTrans(doc, tl, L): Clyp's transitions (the owner 2026-12-03: "add transition, myself just like we do on capcut").
   L = [[t, d, kind], ...]: a transition centred on t, lasting d seconds. Kinds: flash, black, white, zoom, blur, whip,
   and (2026-12-03, the Transitions library) zoomout, slide, slideup, spin, shake, glitch.
   One function for the live player (edits.js trApply) and the page Export renders (tools/live_graphics.py inlines this file),
   so the export shows exactly what the preview showed. It adds one child timeline to the composition's own timeline `tl`
   (replaced when called again) and moves only a full-frame layer it owns plus three CSS variables on the composition's root:
   the template's own pieces and tweens are never touched. */
function clypTrans(doc, tl, L) {
  var win = doc.defaultView, g = win && win.gsap;
  if (!g || !tl) return;
  var root = doc.querySelector("[data-composition-id]") || doc.body;
  if (!doc.getElementById("clyp-tr-css")) {
    var st = doc.createElement("style"); st.id = "clyp-tr-css";
    st.textContent = "[data-clyp-tr-root]{scale:var(--clyp-tz,1);translate:var(--clyp-tx,0px) var(--clyp-ty,0px);rotate:var(--clyp-tr,0deg);" +
      "filter:blur(var(--clyp-tb,0px)) hue-rotate(var(--clyp-th,0deg)) saturate(var(--clyp-ts,1));transform-origin:50% 50%}" +
      "[data-clyp-tr-off]{display:none!important}#clyp-tr-ov{position:absolute;left:0;top:0;width:100%;height:100%;pointer-events:none;z-index:2147483000;opacity:0;background:#000}";
    (doc.head || doc.documentElement).appendChild(st);
  }
  var ov = doc.getElementById("clyp-tr-ov");
  if (!ov) {
    ov = doc.createElement("div"); ov.id = "clyp-tr-ov"; ov.setAttribute("aria-hidden", "true");
    if (win.getComputedStyle(root).position === "static") root.style.position = "relative";
    root.appendChild(ov);
  }
  // the template's own transitions the creator removed (kind "off" at their time; the owner 2026-12-04 "show the transiton that u use ...
  // if i dont like it"): found before anything else changes the page, then switched off. Undoing one reloads the page.
  // the transitions laid on the last call go first: each pick of a kind replaced them before 2026-12-04 and then piled on top (the owner
  // 2026-12-05: clicking kinds left every earlier one playing at once)
  if (tl.__clypTrSub) { try { tl.remove(tl.__clypTrSub); tl.__clypTrSub.kill(); } catch (e) {} tl.__clypTrSub = null; }
  var found = clypTplFind(doc, tl), offs = (L || []).filter(function (x) { return x[2] === "off"; });
  doc.__clypTplOff = doc.__clypTplOff || {};
  offs.forEach(function (x) {
    var it = null; found.forEach(function (y) { if (Math.abs(y.t - x[0]) < 0.12 && (!it || Math.abs(y.t - x[0]) < Math.abs(it.t - x[0]))) it = y; });
    if (!it || doc.__clypTplOff[it.key]) return; doc.__clypTplOff[it.key] = 1;
    (it.els || []).forEach(function (el) { el.setAttribute("data-clyp-tr-off", ""); });
    (it.tws || []).forEach(function (tw) { var T = tw.targets ? tw.targets() : []; try { tw.kill(); } catch (e) {}
      T.forEach(function (el) { g.set(el, it.kind === "whip" ? { x: 0, filter: "none" } : it.kind === "soft" ? { opacity: 1, filter: "none" } : { filter: "none" }); }); });
  });
  L = (L || []).filter(function (x) { return x[2] !== "off"; });
  if (!L || !L.length) { root.removeAttribute("data-clyp-tr-root"); g.set(ov, { opacity: 0 }); return; }
  root.setAttribute("data-clyp-tr-root", "");
  var W = +(root.dataset && root.dataset.width) || root.offsetWidth || 1920, H = +(root.dataset && root.dataset.height) || root.offsetHeight || 1080;
  var s = g.timeline();
  s.set(ov, { opacity: 0 }, 0); s.set(root, { "--clyp-tz": 1, "--clyp-tx": "0px", "--clyp-ty": "0px", "--clyp-tr": "0deg", "--clyp-tb": "0px", "--clyp-th": "0deg", "--clyp-ts": 1 }, 0);
  L.forEach(function (x) {
    var t = +x[0], d = Math.max(0.1, +x[1] || 0.4), k = x[2], h = d / 2, a = Math.max(0, t - h);
    var no = { immediateRender: false };
    var to = function (el, from, end, dur, at, ease) { s.fromTo(el, from, Object.assign({ duration: dur, ease: ease || "power2.inOut" }, end, no), at); };
    if (k === "flash") {                                   // white burst: in fast, out slower
      s.set(ov, { backgroundColor: "#fff" }, a);
      to(ov, { opacity: 0 }, { opacity: 1 }, h * 0.6, t - h * 0.6, "power2.in"); to(ov, { opacity: 1 }, { opacity: 0 }, h * 1.4, t, "power2.out");
    } else if (k === "black" || k === "white") {           // a dip through black or white, the cut hidden at the bottom of it
      s.set(ov, { backgroundColor: k === "black" ? "#000" : "#fff" }, a);
      to(ov, { opacity: 0 }, { opacity: 1 }, h, a, "sine.in"); to(ov, { opacity: 1 }, { opacity: 0 }, h, t, "sine.out");
    } else if (k === "zoom") {                             // punch in to the cut, settle after it
      to(root, { "--clyp-tz": 1, "--clyp-tb": "0px" }, { "--clyp-tz": 1.22, "--clyp-tb": "4px" }, h, a, "power2.in");
      to(root, { "--clyp-tz": 1.22, "--clyp-tb": "4px" }, { "--clyp-tz": 1, "--clyp-tb": "0px" }, h, t, "power2.out");
    } else if (k === "blur") {
      to(root, { "--clyp-tb": "0px" }, { "--clyp-tb": "22px" }, h, a, "sine.in"); to(root, { "--clyp-tb": "22px" }, { "--clyp-tb": "0px" }, h, t, "sine.out");
    } else if (k === "whip") {                             // a fast pan: out to the left, in from the right, blurred while it moves
      var p = Math.round(W * 0.18) + "px";
      to(root, { "--clyp-tx": "0px", "--clyp-tb": "0px" }, { "--clyp-tx": "-" + p, "--clyp-tb": "18px" }, h, a, "power3.in");
      to(root, { "--clyp-tx": p, "--clyp-tb": "18px" }, { "--clyp-tx": "0px", "--clyp-tb": "0px" }, h, t, "power3.out");
    } else if (k === "zoomout") {                          // pull back to the cut, land on the next shot from wide
      to(root, { "--clyp-tz": 1, "--clyp-tb": "0px" }, { "--clyp-tz": 0.82, "--clyp-tb": "3px" }, h, a, "power2.in");
      to(root, { "--clyp-tz": 1.18, "--clyp-tb": "3px" }, { "--clyp-tz": 1, "--clyp-tb": "0px" }, h, t, "power2.out");
    } else if (k === "slide" || k === "slideup") {         // a clean push, no blur: the old shot leaves, the new one comes in behind it
      var ax = k === "slide" ? "--clyp-tx" : "--clyp-ty", far = Math.round((k === "slide" ? W : H) * 0.28) + "px", o1 = {}, o2 = {}, o3 = {}, o4 = {};
      o1[ax] = "0px"; o2[ax] = "-" + far; o3[ax] = far; o4[ax] = "0px";
      to(root, o1, o2, h, a, "power3.in"); to(root, o3, o4, h, t, "power3.out");
    } else if (k === "spin") {                             // a quarter turn out, a quarter turn in, blurred on the cut
      to(root, { "--clyp-tr": "0deg", "--clyp-tz": 1, "--clyp-tb": "0px" }, { "--clyp-tr": "90deg", "--clyp-tz": 1.25, "--clyp-tb": "10px" }, h, a, "power2.in");
      to(root, { "--clyp-tr": "-90deg", "--clyp-tz": 1.25, "--clyp-tb": "10px" }, { "--clyp-tr": "0deg", "--clyp-tz": 1, "--clyp-tb": "0px" }, h, t, "power2.out");
    } else if (k === "shake") {                            // a camera hit on the cut: a few hard jolts that die away
      var n = 6, st2 = d / n, amp = Math.round(W * 0.025);
      for (var i = 0; i < n; i++) { var f = 1 - i / n, v = {}; v["--clyp-tx"] = Math.round((i % 2 ? -1 : 1) * amp * f) + "px"; v["--clyp-ty"] = Math.round((i % 3 - 1) * amp * 0.6 * f) + "px"; v["--clyp-tz"] = 1 + 0.06 * f;
        s.to(root, Object.assign({ duration: st2, ease: "power1.inOut" }, v, no), a + i * st2); }
      s.to(root, Object.assign({ duration: 0.05, "--clyp-tx": "0px", "--clyp-ty": "0px", "--clyp-tz": 1 }, no), a + d);
    } else if (k === "glitch") {                           // colour-split flicker: hard frames, no easing
      var gN = 6, gs = d / gN, gx = Math.round(W * 0.03);
      for (var j = 0; j < gN; j++) { var on = j % 2 === 0, gv = {}; gv["--clyp-tx"] = (on ? (j % 4 ? -gx : gx) : 0) + "px"; gv["--clyp-th"] = (on ? (j % 4 ? 140 : -90) : 0) + "deg"; gv["--clyp-ts"] = on ? 2.4 : 1;
        s.set(root, gv, a + j * gs); }
      s.set(root, { "--clyp-tx": "0px", "--clyp-th": "0deg", "--clyp-ts": 1 }, a + d);
    }
  });
  tl.add(s, 0); tl.__clypTrSub = s;
}
if (typeof window !== "undefined" && !window.clypTrans) window.clypTrans = clypTrans;

/* clypTplFind(doc, tl): the transitions the TEMPLATE built into the page, read from its own tweens so the timeline can show them
   and the creator can remove or swap one (the owner 2026-12-04). Modern Classic's joins: flash in, light bar, white bloom, the end dip,
   block reveal, defocus, blur dissolve, negative flash, whip. Another template's transitions show here once it has a rule below.
   Read once per page, before anything is switched off. Each: {key, t, d, kind, els (elements it owns) | tws (tweens it adds)}. */
function clypTplFind(doc, tl) {
  if (doc.__clypTpl) return doc.__clypTpl;
  var L = [], negs = [], whips = [];
  if (!tl || !tl.getChildren) return (doc.__clypTpl = L);
  var cls = function (el) { return el && typeof el.className === "string" ? el.className : ""; };
  tl.getChildren(true, true, false).forEach(function (tw) {
    var T = tw.targets ? tw.targets() : []; if (!T.length || !T[0] || !T[0].nodeType) return;
    var el = T[0], c = cls(el), id = el.id || "", st = tw.startTime(), du = tw.duration(), v = tw.vars || {}, a = v.startAt || {};
    var f0 = String(a.filter || ""), f1 = String(v.filter || "");
    if (/\bvflash\b/.test(c) && +a.opacity > 0.5) L.push({ t: st, d: Math.max(du, 0.1), kind: "flash", els: [el] });
    else if (/\bvlbar\b/.test(c) && "x" in v && du > 0) L.push({ t: st + du / 2, d: du, kind: "bar", els: [el] });
    else if (/\bbwrap\b/.test(c) && /bl$/.test(id) && +v.opacity === 1 && du > 0) L.push({ t: st + du, d: du * 2.4, kind: "bloom", els: [el] });
    else if (id === "dpw" && +v.opacity === 1 && du > 0) L.push({ t: st, d: 0.3, kind: "dipout", els: [el, doc.getElementById("dpb")].filter(Boolean) });
    else if (/\bvblk2\b/.test(c) && +v.opacity === 1) L.push({ t: st, d: 0.33, kind: "blocks", els: [el] });
    else if (/blur\(22px\)/.test(f0) && du > 0) L.push({ t: st, d: du, kind: "defocus", tws: [tw] });
    else if (/blur\(14px\)/.test(f0) && +a.opacity === 0 && /\bbwrap\b/.test(c) && du > 0) L.push({ t: st, d: du, kind: "soft", tws: [tw] });
    else if (/blur\(1[68]px\)/.test(f0 + f1) && du > 0 && du < 0.2 && (id === "cam" || /\bbwrap\b/.test(c))) whips.push(tw);
    else if (/invert\(1\)/.test(f1) && !du) negs.push(tw);
  });
  var group = function (A, kind, d) {           // tweens a few frames apart are one transition
    A.sort(function (x, y) { return x.startTime() - y.startTime(); });
    var cur = null; A.forEach(function (tw) {
      if (cur && tw.startTime() - cur.last < 0.25) { cur.tws.push(tw); cur.last = tw.startTime(); if (kind === "whip") cur.t = tw.startTime(); return; }
      cur = { t: tw.startTime(), last: tw.startTime(), d: d, kind: kind, tws: [tw] }; L.push(cur);
    });
  };
  group(negs, "negative", 0.12); group(whips, "whip", 0.25);
  L.sort(function (x, y) { return x.t - y.t; });
  L.forEach(function (x) { x.t = Math.round(x.t * 100) / 100; x.d = Math.round(x.d * 100) / 100; x.key = x.kind + Math.round(x.t * 1000); delete x.last; });
  return (doc.__clypTpl = L);
}
if (typeof window !== "undefined" && !window.clypTplFind) window.clypTplFind = clypTplFind;
