// Clyp: the Sound effects library on the left rail (the owner 2026-12-04: "rn i cant drop any sound effect i want either, make it so that
// i can pick and drag and drop"). Every sound we have (the creator's sound-effects folder, the meme pack and the creator packs: the
// Studio's /rv/api/sfx list): search, a kind to narrow it, click a row to hear it, drag it onto the timeline (or + to put it at the
// playhead). The drop is a sound added live through edits.js (window.__clypSfx): heard at once, undoable, its own panel opens
// (volume, fade in / out, delete), and Export mixes it in (make_stems.py / sound_pairs.py).
(function () {
  "use strict";
  var R, A, Rl, files = [], cat = "all", q = "", playing = "", dragFile = null, ghost = null;
  var $ = function (s, r) { return (r || document).querySelector(s); };
  var ICON = '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 9.5v5h3.5L12 18.5v-13L7.5 9.5z"/><path d="M15.5 9a4 4 0 0 1 0 6"/><path d="M18 6.5a7.5 7.5 0 0 1 0 11"/></svg>';
  var PLAY = '<svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M7 4.5v15l12-7.5z"/></svg>';
  var STOP = '<svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><rect x="6" y="6" width="12" height="12" rx="1.5"/></svg>';
  var MAX = 150;

  function start() {
    R = window.__rv; A = window.__clypSfx; Rl = window.__clypRail;
    if (!R || !A || !Rl || !Rl.ready() || !$("#tlScroll")) return setTimeout(start, 250);
    var T = Rl.T, esc = Rl.esc;
    Rl.tab({ id: "sfx", panelId: "kfSfx", label: T("Sound effects"), title: T("Sound effects: drag one onto the timeline"), icon: ICON, onShow: load,
      body: '<input type="search" class="sfxQ" id="sfxQ" placeholder="' + esc(T("Search sounds")) + '" aria-label="' + esc(T("Search sounds")) + '">' +
        '<div class="sfxCats" id="sfxCats"></div><div class="sfxList" id="sfxList" role="list"></div>' +
        '<p class="kfTip">' + esc(T("Click one to hear it. Drag it onto the timeline, or + puts it at the playhead.")) + "</p>" });
    $("#sfxQ").addEventListener("input", function () { q = this.value.trim().toLowerCase(); paint(); });
    wireTimeline();
    if (document.querySelector('.kfLeft[data-view="sfx"]')) load();
  }
  function load() { A.list().then(function (f) { files = f || []; paint(); }); }

  // ---------- the list
  function paint() {
    var T = Rl.T, esc = Rl.esc, box = $("#sfxList"), cb = $("#sfxCats"); if (!box) return;
    var kindOf = function (f) { return f._k || (f._k = A.kindOf(f)); };
    var counts = {}; files.forEach(function (f) { var k = kindOf(f); counts[k] = (counts[k] || 0) + 1; });
    var cats = [["all", T("All"), files.length]].concat(A.kinds().concat(["Other"]).filter(function (k) { return counts[k]; }).map(function (k) { return [k, T(k), counts[k]]; }));
    if (!cats.some(function (c) { return c[0] === cat; })) cat = "all";
    cb.innerHTML = cats.map(function (c) { return '<button type="button" class="sfxCat' + (c[0] === cat ? " on" : "") + '" data-c="' + esc(c[0]) + '">' + esc(c[1]) + " <small>" + c[2] + "</small></button>"; }).join("");
    [].forEach.call(cb.querySelectorAll(".sfxCat"), function (b) { b.onclick = function () { cat = b.dataset.c; paint(); }; });
    var words = q ? q.split(/\s+/) : [], hit = files.filter(function (f) {
      if (cat !== "all" && kindOf(f) !== cat) return false;
      var s = (f.name + " " + String(f.file).split("/").pop()).toLowerCase(); return words.every(function (w) { return s.indexOf(w) >= 0; });
    });
    box.innerHTML = "";
    if (!files.length) { box.innerHTML = '<p class="kfTip">' + esc(T("No sounds found yet. Pick your sound-effects folder in Settings.")) + "</p>"; return; }
    if (!hit.length) { box.innerHTML = '<p class="kfTip">' + esc(T("No sound matches that")) + "</p>"; return; }
    hit.slice(0, MAX).forEach(function (f) {
      var r = document.createElement("div"); r.className = "sfxRow" + (playing === f.file ? " on" : ""); r.setAttribute("role", "listitem"); r.draggable = true; r.dataset.file = f.file;
      r.title = f.name + " · " + T("click to hear, drag onto the timeline");
      r.innerHTML = '<button type="button" class="sfxPlay" aria-label="' + esc(T("Play")) + '">' + (playing === f.file ? STOP : PLAY) + '</button><span class="sfxName">' + esc(f.name) + '</span><small class="sfxKind">' + esc(T(kindOf(f))) + '</small><button type="button" class="sfxAdd" title="' + esc(T("Put it at the playhead")) + '" aria-label="' + esc(T("Put it at the playhead")) + '">+</button>';
      r.onclick = function (e) {
        if (e.target.closest(".sfxAdd")) { if (!A.ready()) return R.toast(A.why(), 2600); return A.add(f.file); }
        if (playing === f.file) { A.stop(); playing = ""; } else { A.hear(f.file); playing = f.file; setTimeout(function () { if (playing === f.file) { playing = ""; mark(); } }, 4000); }
        mark();
      };
      r.addEventListener("dragstart", function (e) {
        if (!A.ready()) { e.preventDefault(); return R.toast(A.why(), 2600); }
        dragFile = f; e.dataTransfer.effectAllowed = "copy"; e.dataTransfer.setData("application/x-clyp-sfx", f.file); $("#tl").classList.add("sfxDragging");
      });
      r.addEventListener("dragend", clear);
      box.append(r);
    });
    if (hit.length > MAX) box.insertAdjacentHTML("beforeend", '<p class="kfTip">' + esc(T("Showing {n} of {all}: search to find the rest", { n: MAX, all: hit.length })) + "</p>");
  }
  function mark() { [].forEach.call(document.querySelectorAll(".sfxRow"), function (r) { var on = r.dataset.file === playing; r.classList.toggle("on", on); r.querySelector(".sfxPlay").innerHTML = on ? STOP : PLAY; }); }

  // ---------- dropping on the timeline: where the pointer is, on the Sound effects row
  function clear() { dragFile = null; var tl = $("#tl"); if (tl) tl.classList.remove("sfxDragging"); if (ghost) { ghost.remove(); ghost = null; } }
  function wireTimeline() {
    var scroll = $("#tlScroll");
    var ours = function (e) { return [].indexOf.call((e.dataTransfer && e.dataTransfer.types) || [], "application/x-clyp-sfx") >= 0; };
    var at = function (e) { var r = $("#lanes").getBoundingClientRect(); return Math.max(0, Math.min(A.dur() - 0.05, (e.clientX - r.left) / A.pps())); };
    scroll.addEventListener("dragover", function (e) {
      if (!ours(e) || !dragFile) return; e.preventDefault(); e.dataTransfer.dropEffect = "copy";
      var l = $('.lane[data-lane="sfx"]'), t = at(e); if (!l) return;
      if (!ghost) { ghost = document.createElement("div"); ghost.className = "trlGhost sfxGhost"; l.append(ghost); }
      ghost.style.left = t * A.pps() + "px"; ghost.style.width = Math.max(44, 0.5 * A.pps()) + "px"; ghost.textContent = dragFile.name;
    });
    scroll.addEventListener("dragleave", function (e) { if (ghost && !scroll.contains(e.relatedTarget)) { ghost.remove(); ghost = null; } });
    scroll.addEventListener("drop", function (e) {
      if (!ours(e) || !dragFile) return; e.preventDefault(); var f = dragFile, t = at(e); clear();
      if (!A.ready()) return R.toast(A.why(), 2600);
      A.drop(Math.round(t * 100) / 100, f.file);
    });
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", start); else start();
})();
