/* Clyp: the colours a creator picks for one piece in the Edit tab (the owner 2026-11-16: "make it avaible on all template edit that we
   can select specific tab and change color"). One copy of this function: edits.js runs it live in the player, and
   tools/live_graphics.py writes it into the composition so Export renders the same colours.
   K = {"<key>": {els: [piece ids], t: "#RRGGBB" (text), a: "#RRGGBB" (accent)}}.
   Every element inside a piece is sorted once by the colours it was built with: plain text (white, black, grey) takes the Text
   colour; anything coloured (a highlighted word, a box, a line, an icon, a border) takes the Accent colour. Pictures and video are
   never touched. The picks are one marked stylesheet, so removing a pick brings the built colours straight back. */
function clypColours(doc, K) {
  var win = doc.defaultView, st = doc.getElementById("clyp-live-colours-css");
  if (!st) { st = doc.createElement("style"); st.id = "clyp-live-colours-css"; (doc.body || doc.documentElement).appendChild(st); }
  var HEX = /^#[0-9A-Fa-f]{6}$/, SKIP = /^(IMG|VIDEO|CANVAS|SCRIPT|STYLE|AUDIO|IFRAME|PICTURE|SOURCE|IMAGE|LINK|META)$/i;
  function kind(s) {                                                   // 0 none / see-through, 1 plain (white, black, grey), 2 a colour
    var m = /rgba?\(([^)]*)\)/.exec(s || ""); if (!m) return 0;
    var p = m[1].split(/[\s,\/]+/).filter(Boolean).map(parseFloat); if (p.length < 3) return 0;
    var a = p.length > 3 ? p[3] : 1; if (!(a >= 0.05)) return 0;
    return Math.max(p[0], p[1], p[2]) - Math.min(p[0], p[1], p[2]) > 40 ? 2 : 1;
  }
  [].forEach.call(doc.querySelectorAll("[data-clyp-k]"), function (e) { e.removeAttribute("data-clyp-k"); });
  var css = "", keys = Object.keys(K || {}).sort(function (x, y) { return (x === "captions" ? 0 : 1) - (y === "captions" ? 0 : 1) || (x < y ? -1 : 1); });
  keys.forEach(function (k) {                                          // "captions" (every caption) first, so one caption's own pick wins
    if (!/^[A-Za-z0-9_-]{1,60}$/.test(k)) return;
    var x = K[k] || {}, t = HEX.test(x.t || "") ? x.t : "", a = HEX.test(x.a || "") ? x.a : ""; if (!t && !a) return;
    (x.els || []).forEach(function (id) {
      var root = doc.getElementById(id); if (!root) return;
      [root].concat([].slice.call(root.querySelectorAll("*"))).forEach(function (e) {
        if (SKIP.test(e.tagName)) return;
        var o = e.getAttribute("data-clyp-k0");
        if (o == null) { var cs = win.getComputedStyle(e); o = [kind(cs.color), kind(cs.backgroundColor), kind(cs.fill), kind(cs.stroke), kind(cs.borderTopColor)].join(""); e.setAttribute("data-clyp-k0", o); }
        var svgText = /^(text|tspan|textPath)$/.test(e.tagName), tok = [];
        if (o[0] === "1" && t) tok.push("t"); if (o[0] === "2" && a) tok.push("ac");
        if (o[1] === "2" && a) tok.push("ab");
        if (o[2] === "2" && a) tok.push("af"); if (o[2] === "1" && svgText && t) tok.push("tf");
        if (o[3] === "2" && a) tok.push("as"); if (o[4] === "2" && a) tok.push("ad");
        if (!tok.length) return;
        var was = e.getAttribute("data-clyp-k");
        e.setAttribute("data-clyp-k", (was ? was + " " : "") + tok.map(function (q) { return k + ":" + q; }).join(" "));
      });
    });
    var s = function (q) { return '[data-clyp-k~="' + k + ":" + q + '"]'; };
    if (t) css += s("t") + "{color:" + t + " !important;-webkit-text-fill-color:" + t + " !important}" + s("tf") + "{fill:" + t + " !important}";
    if (a) css += s("ac") + "{color:" + a + " !important;-webkit-text-fill-color:" + a + " !important}" + s("ab") + "{background-color:" + a + " !important}"
      + s("af") + "{fill:" + a + " !important}" + s("as") + "{stroke:" + a + " !important}" + s("ad") + "{border-color:" + a + " !important}";
  });
  st.textContent = css;
}
