// Clyp: the Transitions library on the left rail (the owner 2026-12-03: "on that side panel, I want a transiton effect libary, so that
// i can cut and drag and drop my own instead of putting that plus option").
// A Transitions tab beside Media: one tile per transition with a small looping preview (CSS only, nothing loads). Drag a tile
// onto the timeline: it snaps to the nearest cut (or a transition already there, which it replaces); click a tile to change the
// picked transition, or to put it on the cut nearest the playhead. Adding, replacing and the live play all go through edits.js
// (window.__clypTr), so undo, the live preview and Export (clyp-trans.js) work as before.
(function () {
  "use strict";
  var R, A, kind = null, ghost = null, ticks = [];
  var $ = function (s, r) { return (r || document).querySelector(s); };
  var T = function (s, v) { return window.t ? window.t(s, v) : s.replace(/\{(\w+)\}/g, function (m, k) { return v && k in v ? v[k] : m; }); };
  var esc = function (s) { return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); };
  var ICON = '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round" aria-hidden="true"><rect x="2.5" y="6" width="10" height="12" rx="1.5"/><rect x="11.5" y="6" width="10" height="12" rx="1.5" fill="currentColor" fill-opacity=".18"/><path d="M12 4v16" stroke-dasharray="2 2"/></svg>';

  // ---------- the left rail's library tabs (Transitions here; Sound effects clyp-sfxlib.js, Zooms clyp-zmlib.js): one view switcher
  // for all of them. Media's own button switches back to Media when another tab is showing, instead of closing the panel
  var RAIL = { tabs: [] };
  function railInit(left, rail, mBtn) {
    if (RAIL.left) return; RAIL.left = left; RAIL.rail = rail; RAIL.mBtn = mBtn;
    try { RAIL.v0 = localStorage.getItem("clyp-left-view"); } catch (e) {}
    if (!left.dataset.view) left.dataset.view = "media";
    mBtn.addEventListener("click", function (e) { if (left.dataset.view !== "media") { e.stopImmediatePropagation(); RAIL.view("media"); } }, true);
  }
  RAIL.view = function (v) {
    var left = RAIL.left; left.dataset.view = v; left.classList.remove("closed");
    RAIL.tabs.forEach(function (x) { x.btn.classList.toggle("on", x.id === v); x.btn.setAttribute("aria-pressed", x.id === v ? "true" : "false"); });
    RAIL.mBtn.classList.toggle("on", v === "media"); RAIL.mBtn.setAttribute("aria-pressed", v === "media" ? "true" : "false");
    try { localStorage.setItem("clyp-left-view", v); localStorage.setItem("clyp-media-open", "1"); } catch (e) {}
    if (R && R.fitStage) setTimeout(R.fitStage, 0);
    RAIL.tabs.forEach(function (x) { if (x.id === v && x.onShow) x.onShow(); });
  };
  RAIL.close = function () {
    RAIL.left.classList.add("closed"); RAIL.tabs.forEach(function (x) { x.btn.classList.remove("on"); }); RAIL.mBtn.classList.remove("on");
    try { localStorage.setItem("clyp-media-open", "0"); } catch (e) {} if (R && R.fitStage) setTimeout(R.fitStage, 0);
  };
  // a tab: {id, label, title, icon, body (the panel's inner HTML), onShow} -> {btn, panel}
  RAIL.tab = function (o) {
    var left = RAIL.left, btn = document.createElement("button"); btn.type = "button"; btn.className = "kfRailBtn"; btn.id = "kfTab-" + o.id; btn.setAttribute("aria-pressed", "false");
    btn.title = o.title || o.label; btn.innerHTML = o.icon + "<span>" + esc(o.label) + "</span>"; RAIL.rail.append(btn);
    var panel = document.createElement("section"); panel.className = "kfPanel clypLib"; panel.id = o.panelId; panel.setAttribute("aria-label", o.label);
    panel.innerHTML = '<div class="kfPanelTop"><h2>' + esc(o.label) + '</h2><button type="button" class="kfIco" data-close title="' + esc(T("Hide the panel")) + '" aria-label="' + esc(T("Hide the panel")) + '">' +
      '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" aria-hidden="true"><rect x="3.5" y="4.5" width="17" height="15" rx="1.5"/><path d="M9 4.5v15"/></svg></button></div>' +
      '<div class="kfPanelScroll">' + o.body + "</div>";
    left.append(panel); var t = { id: o.id, btn: btn, panel: panel, onShow: o.onShow }; RAIL.tabs.push(t);
    btn.onclick = function () { if (left.dataset.view === o.id && !left.classList.contains("closed")) RAIL.close(); else RAIL.view(o.id); };
    panel.querySelector("[data-close]").onclick = RAIL.close;
    if (RAIL.v0 === o.id && !left.classList.contains("closed")) RAIL.view(o.id);
    return t;
  };
  // the other tabs wait for this: window.__clypRail.ready() is true once the rail is set up
  window.__clypRail = { ready: function () { return !!RAIL.left; }, tab: function (o) { return RAIL.tab(o); }, view: function (v) { RAIL.view(v); }, esc: esc, T: T };

  function start() {
    R = window.__rv; A = window.__clypTr;
    var left = $("#kfLeft"), rail = left && $(".kfRail", left), mBtn = $("#kfMediaBtn");
    if (!R || !A || !rail || !mBtn || !$("#tlScroll")) return setTimeout(start, 250);
    railInit(left, rail, mBtn);
    RAIL.tab({ id: "trans", panelId: "kfTrans", label: T("Transitions"), title: T("Transitions: drag one onto a cut"), icon: ICON,
      body: '<div class="trlTiles" id="trlTiles"></div><p class="kfTip">' + esc(T("Drag one onto a cut on the timeline. Click one to change the picked transition.")) + "</p>" });
    paint(); wireTimeline();
    var tl0 = R.EX.timeline; R.EX.timeline = function () { if (tl0) tl0.apply(this, arguments); mark(); };
  }

  // ---------- the tiles
  function paint() {
    var box = $("#trlTiles"); box.innerHTML = "";
    A.kinds().forEach(function (k) {
      var b = document.createElement("button"); b.type = "button"; b.className = "trlTile"; b.draggable = true; b.dataset.kind = k.id;
      b.title = k.name + " · " + T("drag onto a cut");
      b.innerHTML = '<span class="trlArt" data-k="' + esc(k.id) + '"><span class="trlCam"><i class="trlA"></i><i class="trlB"></i></span><i class="trlOv"></i></span><span class="kfName">' + esc(k.name) + "</span>";
      b.onclick = function () { if (!A.ready()) return R.toast(A.why(), 2600); A.use(k.id); mark(); };
      b.addEventListener("dragstart", function (e) {
        if (!A.ready()) { e.preventDefault(); return R.toast(A.why(), 2600); }
        kind = k.id; e.dataTransfer.effectAllowed = "copy"; e.dataTransfer.setData("application/x-clyp-tr", k.id);
        $("#tl").classList.add("trlDragging"); drawTicks();
      });
      b.addEventListener("dragend", clear);
      box.append(b);
    });
    mark();
  }
  function mark() { var on = A.sel(); [].forEach.call(document.querySelectorAll(".trlTile"), function (b) { b.classList.toggle("on", !!on && b.dataset.kind === on); }); }

  // ---------- dropping on the timeline
  var lane = function () { return $('.lane[data-lane="trans"]'); };
  function drawTicks() {
    var l = lane(); if (!l) return; var at = Object.create(null);
    (A.joins ? A.joins() : []).forEach(function (t) { var d = document.createElement("i"); d.className = "trlJoin"; d.style.left = t * A.pps() + "px"; l.append(d); ticks.push(d); at[t] = 1; });
  }
  function clear() {
    kind = null; var tl = $("#tl"); if (tl) tl.classList.remove("trlDragging");
    if (ghost) { ghost.remove(); ghost = null; } ticks.forEach(function (d) { d.remove(); }); ticks = [];
  }
  function wireTimeline() {
    var scroll = $("#tlScroll");
    var ours = function (e) { return [].indexOf.call((e.dataTransfer && e.dataTransfer.types) || [], "application/x-clyp-tr") >= 0; };
    var where = function (e) {
      var r = $("#lanes").getBoundingClientRect(), t = Math.max(0.1, Math.min(A.dur() - 0.1, (e.clientX - r.left) / A.pps()));
      var j = A.snap(t, 40); return { t: j == null ? t : j, onCut: j != null };
    };
    scroll.addEventListener("dragover", function (e) {
      if (!ours(e) || !kind) return; e.preventDefault(); e.dataTransfer.dropEffect = "copy";
      var w = where(e), l = lane(); if (!l) return;
      if (!ghost) { ghost = document.createElement("div"); ghost.className = "trlGhost"; l.append(ghost); }
      var name = (A.kinds().filter(function (k) { return k.id === kind; })[0] || {}).name || kind, rep = A.has(w.t), px = Math.max(44, 0.4 * A.pps());
      ghost.style.left = w.t * A.pps() - px / 2 + "px"; ghost.style.width = px + "px"; ghost.classList.toggle("free", !w.onCut);
      ghost.textContent = rep ? T("Replace: {name}", { name: name }) : name;
    });
    scroll.addEventListener("dragleave", function (e) { if (ghost && !scroll.contains(e.relatedTarget)) { ghost.remove(); ghost = null; } });
    scroll.addEventListener("drop", function (e) {
      if (!ours(e) || !kind) return; e.preventDefault(); var k = kind, w = where(e); clear();
      if (!A.ready()) return R.toast(A.why(), 2600);
      A.drop(Math.round(w.t * 100) / 100, k); mark();
    });
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", start); else start();
})();
