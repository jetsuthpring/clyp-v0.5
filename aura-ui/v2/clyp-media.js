// Clyp: the Media panel on the left of Preview & export (2026-11-12, the owner: "add this media tab on that left side panel and where
// i can upload there, drag it on the timeline and use it"). Upload a clip or picture into this video (the Studio's own
// POST /api/projects/<id>/upload), see this video's uploads (Clyp's GET /aurai/media/<id>), drag one onto the timeline.
// A drop records the same edit as the Edit tab's "My own file" at a time (slot-add with the file), through edits.js's op():
// it can be moved, removed and undone, and goes to Claude with Send edits like every other edit. Nothing is rendered here.
(function () {
  "use strict";
  var R, K, list = [], q = "", sel = null;
  var $ = function (s, r) { return (r || document).querySelector(s); };
  var T = function (s, v) { return window.t ? window.t(s, v) : s.replace(/\{(\w+)\}/g, function (m, k) { return v && k in v ? v[k] : m; }); };
  var esc = function (s) { return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); };
  var mm = function (t) { t = Math.round(Math.max(0, t || 0) * 10) / 10; var m = Math.floor(t / 60), s = t - m * 60; return m + ":" + (s < 10 ? "0" : "") + s.toFixed(1); };   // rounded first: 9.96 is 0:10.0, never 0:010.0
  var media = function (rel) { return "/media/" + encodeURIComponent(R.S.id) + "/" + String(rel).split("/").map(encodeURIComponent).join("/"); };
  var ICON = {
    video: '<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="6" width="13" height="12" rx="2"/><path d="M16 10l5-3v10l-5-3z"/></svg>',
    audio: '<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 18V6l11-2v12"/><circle cx="6.5" cy="18" r="2.5"/><circle cx="17.5" cy="16" r="2.5"/></svg>',
    image: '<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="4" width="18" height="16" rx="2"/><path d="M3 17l5.5-5.5L14 17l2.5-2.5L21 19"/></svg>'
  };

  function start() {
    R = window.__rv; K = window.__kfEdits;
    if (!R || !R.S || !R.EX || !K) return setTimeout(start, 200);
    if (!R.S.id) return setTimeout(start, 300);
    wirePanel(); wireTimeline();
    // a row for added pictures and clips is always there to drop on ("Visuals")
    var lanes0 = R.EX.lanes; R.EX.lanes = function (have) { if (lanes0) lanes0(have); if (!K.D.noMedia && K.D.kinds.length && !have.has("broll")) have.add("image"); };   // with a B-roll row, clips go there
    var tl0 = R.EX.timeline; R.EX.timeline = function () { if (tl0) tl0.apply(this, arguments); paintAdds(); };
    try { R.buildLanes(); R.sizeTimeline && R.sizeTimeline(); R.renderTimeline(); } catch (e) {}
    load();
  }

  // ---------- the panel
  function wirePanel() {
    var left = $("#kfLeft"), btn = $("#kfMediaBtn");
    var setOpen = function (on) { left.classList.toggle("closed", !on); btn.classList.toggle("on", on); btn.setAttribute("aria-pressed", on ? "true" : "false"); try { localStorage.setItem("clyp-media-open", on ? "1" : "0"); } catch (e) {} if (R.fitStage) setTimeout(R.fitStage, 0); };
    var open0 = true; try { open0 = localStorage.getItem("clyp-media-open") !== "0"; } catch (e) {}
    setOpen(open0);
    btn.onclick = function () { setOpen(left.classList.contains("closed")); };
    $("#kfMediaClose").onclick = function () { setOpen(false); };
    $("#kfFind").addEventListener("input", function (e) { q = e.target.value.trim().toLowerCase(); paintTiles(); });
    $("#kfFind").addEventListener("keydown", function (e) { e.stopPropagation(); });
    $("#kfFile").addEventListener("change", function (e) { var f = [].slice.call(e.target.files || []); e.target.value = ""; uploadAll(f); });
    // drop files from the computer anywhere on the panel
    left.addEventListener("dragover", function (e) { if (hasFiles(e)) { e.preventDefault(); left.classList.add("over"); } });
    left.addEventListener("dragleave", function (e) { if (!left.contains(e.relatedTarget)) left.classList.remove("over"); });
    left.addEventListener("drop", function (e) { if (!hasFiles(e)) return; e.preventDefault(); left.classList.remove("over"); uploadAll([].slice.call(e.dataTransfer.files)); });
  }
  var hasFiles = function (e) { return e.dataTransfer && [].indexOf.call(e.dataTransfer.types || [], "Files") >= 0; };

  function load() {
    var id = R.S.id;
    fetch("/aurai/media/" + encodeURIComponent(id), { cache: "no-store" }).then(function (r) { return r.json(); }).then(function (j) {
      if (R.S.id !== id) return;
      var dur = {}; list.forEach(function (x) { if (x.duration) dur[x.src] = x.duration; });
      list = (j.files || []).filter(function (x) { return !/(^|\/)rec-[a-z0-9]+\.wav$/i.test(x.src || ""); })     // voice takes live in the Record tab (clyp-reclib.js)
        .map(function (x) { if (dur[x.src]) x.duration = dur[x.src]; return x; });
      paintTiles();
    }).catch(function () { paintTiles(); });
  }

  function paintTiles() {
    var box = $("#kfTiles"), shown = list.filter(function (x) { return !q || x.name.toLowerCase().indexOf(q) >= 0; });
    var em = $("#kfEmpty"); if (em) em.classList.toggle("hidden", list.length > 0);   // the empty line was taken out of the panel (2026-12-05)
    box.innerHTML = "";
    shown.forEach(function (x) {
      var b = document.createElement("button"); b.type = "button"; b.className = "kfTile" + (sel === x.src ? " on" : ""); b.draggable = true;
      b.title = x.name + " · " + T("Drag onto the timeline, or double-click to add it at the playhead");
      b.innerHTML = '<span class="kfArt">' + (x.thumb ? '<img src="' + esc(media(x.thumb)) + '" alt="" loading="lazy">' : "") + '<span class="kfKind">' + ICON[x.kind] + "</span>" + (x.duration ? '<span class="kfLen">' + mm(x.duration).replace(/\.\d$/, "") + "</span>" : "") + '</span><span class="kfName">' + esc(x.name) + "</span>";
      b.onclick = function () { sel = sel === x.src ? null : x.src; paintTiles(); };
      b.ondblclick = function () { if (x.kind === "audio") soundAt(x, R.video.currentTime, "sfx"); else addAt(x, R.video.currentTime); };
      b.addEventListener("dragstart", function (e) { sel = x.src; e.dataTransfer.effectAllowed = "copy"; e.dataTransfer.setData("application/x-clyp-media", x.src); e.dataTransfer.setData("text/plain", x.name); });
      box.append(b);
    });
  }

  function uploadAll(files) {
    files = files.filter(Boolean); if (!files.length) return;
    if (K.D.locked) return R.toast(T("This edit is finished. Make a new version to change it."), 3500);
    var ul = $("#kfUps"), done = [];
    return files.reduce(function (p, f) {
      return p.then(function () {
        var li = document.createElement("li"); li.innerHTML = "<span>" + esc(f.name) + "</span><em>" + esc(T("Uploading…")) + "</em>"; ul.append(li);
        var snd = /\.(wav|m4a|mp3|aac|aif|aiff|flac|ogg)$/i.test(f.name) || /^audio\//.test(f.type || "");
        return fetch((snd ? "/aurai/live/" + encodeURIComponent(R.S.id) + "/upload?name=" : "/api/projects/" + encodeURIComponent(R.S.id) + "/upload?name=") + encodeURIComponent(f.name), { method: "POST", body: f })
          .then(function (r) { return r.json().catch(function () { return {}; }).then(function (j) { if (!r.ok) throw new Error(j.error || "failed"); return j; }); })
          .then(function (j) { li.remove(); done.push(j); list.unshift({ src: j.src, name: j.name || f.name, kind: j.kind, duration: j.duration, file: j.file, thumb: j.kind === "video" ? (j.thumb ? j.src.replace(/[^/]+$/, j.thumb) : null) : j.kind === "audio" ? null : j.src }); paintTiles(); })
          .catch(function (e) { li.className = "bad"; li.querySelector("em").textContent = T("That file didn't upload: ") + e.message; setTimeout(function () { li.remove(); }, 6000); });
      });
    }, Promise.resolve()).then(function () { if (done.length) R.toast(done.length > 1 ? T("{n} files uploaded. Drag them onto the timeline.", { n: done.length }) : T("Uploaded. Drag it onto the timeline."), 3000); return done; });
  }

  // ---------- the timeline: drop a file, see it, move or remove it
  var addsOf = function () { return K.D.items.filter(function (x) { return x.kind === "slot-add" && x.to && x.to.src && x.to.kfMedia && x.status !== "done"; }); };
  var kindFor = function (x) { var k = K.D.kinds; return x.kind === "video" && k.indexOf("broll") >= 0 ? "broll" : k.indexOf("image") >= 0 ? "image" : k.indexOf("broll") >= 0 ? "broll" : k[0]; };

  // a sound from Media, live (2026-12-03): on the Music row it becomes the song, anywhere else a sound at that moment. Heard at once,
  // saved in live-sound.json, mixed into every preview and the export; one Undo step; moved on the Sound effects row like any sound
  function soundAt(x, t, lane) {
    if (K.D.locked) return R.toast(T("This edit is finished. Make a new version to change it."), 3500);
    if (!x.file) return R.toast(T("Upload that sound again, then drop it."), 3000);
    t = Math.max(0, Math.min(R.dur() - 0.1, t || 0));
    if (lane === "music") {
      K.op(function () { K.D.live.song = { path: x.file, name: x.name }; delete K.D.live.musicOff; });
      return R.toast(T("Music is now “{n}”. You hear it now.", { n: x.name }), 3000);
    }
    var id = K.uid(); K.op(function () { (K.D.live.add = K.D.live.add || []).push({ id: id, t: K.r2(t), file: x.file, name: x.name, kind: "upload", dur: x.duration || undefined, r: Date.now() }); });
    K.D.addSel = id; R.renderTimeline();
    R.toast(T("“{n}” added at {t}. You hear it now.", { n: x.name, t: mm(t) }), 3000);
  }

  function addAt(x, t) {
    if (K.D.locked) return R.toast(T("This edit is finished. Make a new version to change it."), 3500);
    if (R.EX.brollAdd && R.EX.brollAdd(x, t)) return;           // a style with B-roll pieces: the clip goes on the B-roll row live (clyp-slip.js)
    if (K.D.noMedia || !K.D.kinds.length) return R.toast(T("This style has no place for your own pictures or clips."), 4000);
    var D = R.dur(), len = x.kind === "video" ? Math.min(Math.max(x.duration || 3, 1), 6) : 3;
    t = Math.max(0, Math.min(D - 0.5, t || 0)); var t1 = Math.min(D, t + len);
    var item = { id: K.uid(), kind: "slot-add", t: K.r2(t), t1: K.r2(t1), to: { kind: kindFor(x), src: x.src, name: x.name, media: x.kind, kfMedia: 1, show: { thumb: x.thumb || null, duration: x.duration || null } }, status: "pending", at: K.iso() };
    K.op(function () { K.D.items.push(item); });
    K.D.kfSel = item.id; R.renderTimeline();
    R.toast(T("Added at {t}. Press Send edits when you're ready.", { t: mm(t) }), 3200);
  }

  function wireTimeline() {
    var tl = $("#tl"), scroll = $("#tlScroll"), land = null;
    var tAt = function (e) { var r = $("#lanes").getBoundingClientRect(); return Math.max(0, Math.min(R.dur(), (e.clientX - r.left) / R.S.pps)); };
    var clear = function () { tl.classList.remove("kfDropping"); if (land) { land.remove(); land = null; } };
    var ok = function (e) { var ty = [].slice.call((e.dataTransfer && e.dataTransfer.types) || []); return ty.indexOf("application/x-clyp-media") >= 0 || ty.indexOf("Files") >= 0; };
    scroll.addEventListener("dragover", function (e) {
      if (!ok(e)) return; e.preventDefault(); e.dataTransfer.dropEffect = "copy"; tl.classList.add("kfDropping");
      var t = tAt(e); if (!land) { land = document.createElement("div"); land.className = "kfLand"; land.innerHTML = "<span></span>"; $("#tlInner").append(land); }
      land.style.left = t * R.S.pps + "px"; land.firstChild.textContent = mm(t);
    });
    scroll.addEventListener("dragleave", function (e) { if (!scroll.contains(e.relatedTarget)) clear(); });
    scroll.addEventListener("drop", function (e) {
      if (!ok(e)) return; e.preventDefault(); var t = tAt(e); clear();
      var src = e.dataTransfer.getData("application/x-clyp-media");
      var under = document.elementFromPoint(e.clientX, e.clientY), row = under && under.closest && under.closest(".lane"), lane = row ? row.dataset.lane : "";
      if (src) { var x = list.filter(function (y) { return y.src === src; })[0]; if (x) { if (x.kind === "audio") soundAt(x, t, lane); else addAt(x, t); } return; }
      var files = [].slice.call(e.dataTransfer.files || []); if (!files.length) return;
      uploadAll(files).then(function (done) { (done || []).forEach(function (j, i) { if (j.kind === "audio") return soundAt({ src: j.src, name: j.name, kind: "audio", duration: j.duration, file: j.file }, t + i * 0.5, lane); addAt({ src: j.src, name: j.name, kind: j.kind, duration: j.duration, thumb: j.kind === "video" ? (j.thumb ? j.src.replace(/[^/]+$/, j.thumb) : null) : j.src }, t + i * 3); }); });
    });
    // Delete / Backspace removes a picked block (edits.js's own keys handle its own picks)
    document.addEventListener("keydown", function (e) {
      if (!K.D.kfSel || !(e.key === "Delete" || e.key === "Backspace")) return;
      var a = document.activeElement; if (a && /^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName)) return;
      var it = addsOf().filter(function (x) { return x.id === K.D.kfSel; })[0]; if (!it || it.status !== "pending") return;
      e.preventDefault(); e.stopImmediatePropagation(); remove(it);
    }, true);
    document.addEventListener("pointerdown", function (e) { if (K.D.kfSel && !e.target.closest(".kfAdd")) { K.D.kfSel = null; paintAdds(); } }, true);
  }
  var byId = function (id) { return K.D.items.filter(function (x) { return x.id === id; })[0]; };
  function remove(it) { K.op(function () { var cur = byId(it.id), i = K.D.items.indexOf(cur); if (i >= 0) K.D.items.splice(i, 1); }); K.D.kfSel = null; R.renderTimeline(); }

  function paintAdds() {
    var lane = $('#lanes .lane[data-lane="image"]') || $('#lanes .lane[data-lane="broll"]') || $('#lanes .lane[data-lane="picture"]'); if (!lane) return;
    [].slice.call(document.querySelectorAll("#lanes .kfAdd")).forEach(function (n) { n.remove(); });
    var pps = R.S.pps;
    addsOf().forEach(function (x) {
      var d = document.createElement("div"), w = Math.max(6, (x.t1 - x.t) * pps), sent = x.status !== "pending";
      d.className = "kfAdd" + (sent ? " sent" : "") + (K.D.kfSel === x.id ? " sel" : ""); d.dataset.kf = x.id;
      d.style.left = x.t * pps + "px"; d.style.width = w + "px";
      d.title = (x.to.name || "") + "  " + mm(x.t) + "–" + mm(x.t1) + (sent ? "  · " + T("With Claude") : "");
      var th = x.to.show && x.to.show.thumb;
      d.innerHTML = (th && w > 40 ? '<img src="' + esc(media(th)) + '" alt="">' : "") + (w > 60 ? esc(x.to.name || "") : "") + (sent ? "" : '<button type="button" title="' + esc(T("Remove")) + '" aria-label="' + esc(T("Remove")) + '">×</button>');
      lane.append(d);
      if (sent) return;
      d.querySelector("button").onpointerdown = function (e) { e.stopPropagation(); e.preventDefault(); remove(x); };
      d.onpointerdown = function (e) {
        if (e.button) return; e.preventDefault(); e.stopPropagation(); K.D.kfSel = x.id; d.classList.add("sel");
        var sx = e.clientX, t0 = x.t, len = x.t1 - x.t, moved = false;
        var mv = function (m) { var dx = m.clientX - sx; if (!moved && Math.abs(dx) < 3) return; moved = true; var nt = Math.max(0, Math.min(R.dur() - len, t0 + dx / pps)); d.style.left = nt * pps + "px"; d.dataset.nt = nt; };
        var up = function () { removeEventListener("pointermove", mv); removeEventListener("pointerup", up);
          if (!moved) { R.seek(x.t + 0.01); paintAdds(); return; }
          var nt = K.r2(+d.dataset.nt); K.op(function () { var cur = byId(x.id); if (cur) { cur.t = nt; cur.t1 = K.r2(nt + len); } }); R.renderTimeline(); };
        addEventListener("pointermove", mv); addEventListener("pointerup", up);
      };
    });
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", start); else start();
})();
