// Clyp: the Phone page on the Mac (#/phone, 2026-11-13). Turn the phone remote on, connect a phone with a QR code,
// see and remove paired phones. The server side is remote.js; studio.js routes #/phone here through window.auraiPage.
(function () {
  "use strict";
  var T = function (s, v) { return window.t ? window.t(s, v) : s; };
  var gen = 0, poll = null;
  var ago = function (iso) {
    var s = (Date.now() - Date.parse(iso)) / 1000; if (!(s >= 0)) return "";
    if (s < 90) return T("Just now"); if (s < 3600) return T("{1} min ago", { 1: Math.round(s / 60) });
    if (s < 86400) return T("{1} h ago", { 1: Math.round(s / 3600) }); return T("{1} d ago", { 1: Math.round(s / 86400) });
  };
  var post = function (p, b) { return api("/aurai/remote/" + p, { method: "POST", body: b || {} }); };

  function draw(v, my) {
    var w = h("div", { class: "wrap rmPage" });
    var sw = h("button", { class: "rmSwitch", role: "switch", "aria-checked": "false", title: T("Phone remote on or off") }, h("i"));
    var line = h("div", { class: "rmLine" }), note = h("div", { class: "small muted rmNote" });
    var pairBox = h("div", { class: "rmPair hidden" }), list = h("div", { class: "rmList" });
    var pairB = h("button", { class: "btn primary rmBig" }, T("Connect a phone"));
    w.append(
      h("h1", {}, T("Phone")),
      h("p", { class: "sub" }, T("Edit from your phone, anywhere. This Mac does the work and keeps your videos.")),
      h("div", { class: "card rmCard" }, h("div", { class: "rmRow" }, h("div", { class: "rmTxt" }, h("b", {}, T("Phone remote")), line), sw), note),
      h("div", { class: "card rmCard" }, h("div", { class: "rmRow" }, h("div", { class: "rmTxt" }, h("b", {}, T("Connect a phone")), h("div", { class: "small muted" }, T("Scan a code with the phone's camera. Each code works once, for 10 minutes."))), pairB), pairBox),
      h("div", { class: "card rmCard" }, h("b", {}, T("Paired phones")), list),
      h("a", { class: "small rmTest", href: "#", onclick: function (e) { e.preventDefault(); post("pair", { local: true }).then(function (r) { window.open(r.link, "_blank"); }).catch(function (e) { toast(e.message, 6000); }); } }, T("Try the phone view on this Mac")));
    v.append(w);

    var S = null;
    function paint(s) {
      if (my !== gen) return; S = s;
      sw.setAttribute("aria-checked", s.on ? "true" : "false"); sw.classList.toggle("on", s.on);
      var st = !s.on ? ["off", T("Off. Phones can't reach this Mac.")] : s.tunnel === "up" ? ["ok", T("On. Your phones can reach this Mac from anywhere.")]
        : s.tunnel === "missing" ? ["bad", T("Clyp's connection helper (cloudflared) isn't installed on this Mac.")]
        : s.tunnel === "reconnecting" ? ["warn", T("Reconnecting… Check this Mac is online.")] : ["warn", T("Connecting…")];
      line.className = "rmLine small " + st[0]; line.textContent = st[1];
      note.textContent = s.on ? T("While it's on, this Mac stays awake. Keep a laptop plugged in with the lid open.") : "";
      pairB.disabled = !(s.on && s.tunnel === "up");
      list.innerHTML = "";
      if (!s.devices.length) list.append(h("div", { class: "small muted rmEmpty" }, T("No phones yet.")));
      s.devices.forEach(function (d) {
        var rm = h("button", { class: "btn sm quiet" }, T("Remove"));
        rm.onclick = function () { if (!pressAgainOk(rm)) return; post("revoke", { id: d.id }).then(paint).catch(function (e) { toast(e.message, 6000); }); };
        list.append(h("div", { class: "rmDev" }, h("div", { class: "rmTxt" }, h("b", {}, d.name), h("div", { class: "small muted" }, T("Last used {1}", { 1: ago(d.lastSeen) }))), rm));
      });
      if (s.otherAccount) list.append(h("div", { class: "small muted" }, T("{1} phones paired with another Clyp account can't connect.", { 1: s.otherAccount })));
    }
    function pressAgainOk(b) {           // a second press within 3 s removes
      if (b.dataset.sure) return true; b.dataset.sure = "1"; var was = b.textContent; b.textContent = T("Press again to remove");
      setTimeout(function () { delete b.dataset.sure; b.textContent = was; }, 3000); return false;
    }
    function load() { api("/aurai/remote/status").then(paint).catch(function () {}); }
    sw.onclick = function () { sw.disabled = true; post("on", { on: !(S && S.on) }).then(paint).catch(function (e) { toast(e.message, 6000); }).then(function () { sw.disabled = false; }); };
    pairB.onclick = function () {
      pairB.disabled = true;
      post("pair").then(function (r) {
        pairBox.classList.remove("hidden"); pairBox.innerHTML = "";
        var left = h("div", { class: "small muted rmLeft" });
        var qr = h("div", { class: "rmQr", html: r.svg });
        pairBox.append(qr, h("div", { class: "rmQrTxt" }, h("b", {}, T("Scan this with your phone's camera")), h("div", { class: "small muted" }, T("Then press Connect on the phone.")), left,
          h("button", { class: "btn sm", onclick: function (e) { navigator.clipboard.writeText(r.link).then(function () { toast(T("Link copied. Send it to your phone yourself, never to anyone else.")); }); } }, T("Copy the link instead"))));
        var tick = function () { var s = Math.round((r.expires - Date.now()) / 1000); if (s <= 0 || my !== gen) { pairBox.classList.add("hidden"); clearInterval(t); return; } left.textContent = T("Works for {1} more min", { 1: Math.ceil(s / 60) }); };
        var t = setInterval(tick, 1000); tick();
      }).catch(function (e) { toast(e.message, 6000); }).then(function () { pairB.disabled = !(S && S.on && S.tunnel === "up"); });
    };
    load(); clearInterval(poll); poll = setInterval(function () { if (my !== gen || !document.body.contains(w)) return clearInterval(poll); load(); }, 3000);
  }

  var before = window.auraiPage;
  window.auraiPage = function (page, v) {
    if (page !== "phone") { gen++; return before && before.apply(this, arguments); }
    var my = ++gen; v.innerHTML = ""; v.scrollTop = 0; v.dataset.k = "phone";
    draw(v, my);
  };
})();
