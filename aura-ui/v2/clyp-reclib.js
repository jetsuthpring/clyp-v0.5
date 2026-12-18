// Clyp: record your own voice in the editor (the owner 2026-12-05: "add the audio mic so that when they edit they can just click it and our
// editing system record, we can drop it on the time line then use. make sure the audio quality is loud and clear, able to adjust volume,
// maintain until export"). A Record tab on the left rail: pick the mic, press the red button, talk, stop. The raw take goes to the page
// server, which cleans it (rumble, noise, compression, de-ess, silence trimmed, -16 LUFS like the voice: live-sound-api.js) and lists it.
// Drag a take onto the timeline, or + puts it at the playhead; "while the video plays" records over the picture and lands where you began.
// Placing, moving, volume, fades and the live play go through edits.js (window.__clypRec); Export mixes it in (make_stems / sound_pairs).
(function () {
  "use strict";
  var R, A, Rl, takes = [], playing = "", dragTake = null, ghost = null, rec = null;
  var $ = function (s, r) { return (r || document).querySelector(s); };
  var ICON = '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5.5 11a6.5 6.5 0 0 0 13 0"/><path d="M12 17.5V21"/></svg>';
  var MIC = '<svg class="recMic" width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="9" y="3" width="6" height="11" rx="3" fill="currentColor"/><path d="M5.5 11a6.5 6.5 0 0 0 13 0"/><path d="M12 17.5V21"/></svg><i class="recStop"></i>';
  var PLAY = '<svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M7 4.5v15l12-7.5z"/></svg>';
  var STOP = '<svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><rect x="6" y="6" width="12" height="12" rx="1.5"/></svg>';
  var fmt = function (s) { s = Math.round(Math.max(0, s) * 10) / 10; var m = Math.floor(s / 60), r = s - m * 60; return m + ":" + (r < 10 ? "0" : "") + r.toFixed(1); };
  var store = function (k, v) { try { if (v === undefined) return localStorage.getItem(k); localStorage.setItem(k, v); } catch (e) {} return null; };

  function start() {
    R = window.__rv; A = window.__clypRec; Rl = window.__clypRail;
    if (!R || !A || !Rl || !Rl.ready() || !$("#tlScroll")) return setTimeout(start, 250);
    var T = Rl.T, esc = Rl.esc;
    Rl.tab({ id: "rec", panelId: "kfRec", label: T("Record"), title: T("Record your voice and drop it on the timeline"), icon: ICON, onShow: load,
      // minimal (the owner 2026-12-05: "make those minimalistic and clean, remove those subtext. and make the voice icon more premium and small")
      body: '<div class="recBar"><button type="button" class="recBtn" id="recBtn" title="' + esc(T("Record")) + '" aria-label="' + esc(T("Record")) + '">' + MIC + '</button>' +
        '<b id="recTime">0:00.0</b><div class="recMeter"><i id="recLevel"></i></div></div><p class="recHint" id="recHint"></p>' +
        '<div class="recSet"><select id="recMic" title="' + esc(T("Microphone")) + '"><option value="">' + esc(T("Default mic")) + '</option></select>' +
        '<label class="recOpt" title="' + esc(T("Plays the video while you record (use headphones). The take lands where you started.")) + '"><input type="checkbox" id="recWatch"><span>' + esc(T("With video")) + '</span></label></div>' +
        '<div class="sfxList" id="recList" role="list"></div>' });
    $("#recBtn").onclick = function () { rec ? stop() : begin(); };
    $("#recWatch").checked = store("clyp-rec-watch") === "1"; $("#recWatch").onchange = function () { store("clyp-rec-watch", this.checked ? "1" : "0"); };
    $("#recMic").onchange = function () { store("clyp-mic", this.value); };
    wireTimeline(); mics();
    if (document.querySelector('.kfLeft[data-view="rec"]')) load();
  }
  function load() { A.takes().then(function (t) { takes = t; paint(); }); }
  function mics() {
    if (!navigator.mediaDevices || !navigator.mediaDevices.enumerateDevices) return;
    navigator.mediaDevices.enumerateDevices().then(function (ds) {
      var sel = $("#recMic"), want = store("clyp-mic") || "", ins = ds.filter(function (d) { return d.kind === "audioinput" && d.deviceId && d.deviceId !== "default"; });
      sel.innerHTML = '<option value="">' + Rl.esc(Rl.T("Default mic")) + "</option>" + ins.map(function (d, i) { return '<option value="' + Rl.esc(d.deviceId) + '">' + Rl.esc(d.label || "Mic " + (i + 1)) + "</option>"; }).join("");
      sel.value = ins.some(function (d) { return d.deviceId === want; }) ? want : "";
    }).catch(function () {});
  }

  // ---------- recording: the mic as it is (no browser echo cancelling, noise suppression or auto gain: they smear a voice);
  // the page server does the clean-up, the same for every take
  function begin() {
    var T = Rl.T;
    if (!A.ready()) return R.toast(A.why(), 2600);
    if (!navigator.mediaDevices || !window.MediaRecorder) return R.toast(T("This browser can't record sound"), 3000);
    var dev = $("#recMic").value, c = { echoCancellation: false, noiseSuppression: false, autoGainControl: false, channelCount: 1, sampleRate: 48000 };
    if (dev) c.deviceId = { exact: dev };
    hint("");
    navigator.mediaDevices.getUserMedia({ audio: c }).then(function (stream) {
      mics();
      var type = ["audio/webm;codecs=opus", "audio/webm", "audio/mp4", "audio/ogg;codecs=opus"].filter(function (t) { return MediaRecorder.isTypeSupported && MediaRecorder.isTypeSupported(t); })[0];
      var mr = new MediaRecorder(stream, type ? { mimeType: type, audioBitsPerSecond: 256000 } : { audioBitsPerSecond: 256000 }), chunks = [];
      var ctx = new (window.AudioContext || window.webkitAudioContext)(), an = ctx.createAnalyser(); an.fftSize = 2048; ctx.createMediaStreamSource(stream).connect(an);
      var v = A.video(), watch = $("#recWatch").checked, t0 = A.now();
      rec = { mr: mr, stream: stream, ctx: ctx, an: an, chunks: chunks, began: performance.now(), watch: watch, t0: t0, quiet: 0, loud: 0 };
      mr.ondataavailable = function (e) { if (e.data && e.data.size) chunks.push(e.data); };
      mr.onstop = function () { finish(new Blob(chunks, { type: mr.mimeType || type || "audio/webm" }), watch, t0); };
      mr.start(250); $("#recBtn").classList.add("on"); $("#recBtn").setAttribute("aria-label", T("Stop"));
      if (watch && v) { v.play().catch(function () {}); }
      hint(""); tick();
    }).catch(function (e) {
      hint(e && e.name === "NotAllowedError" ? T("The microphone is blocked: allow it for this page in the browser's address bar, then try again") : T("No microphone found"));
      R.toast(e && e.name === "NotAllowedError" ? T("Allow the microphone for this page, then press record again") : T("No microphone found"), 3600);
    });
  }
  function tick() {
    if (!rec) return; var T = Rl.T, buf = new Float32Array(rec.an.fftSize); rec.an.getFloatTimeDomainData(buf);
    var pk = 0, sum = 0; for (var i = 0; i < buf.length; i++) { var a = Math.abs(buf[i]); if (a > pk) pk = a; sum += buf[i] * buf[i]; }
    var rms = Math.sqrt(sum / buf.length), db = 20 * Math.log10(rms + 1e-9), w = Math.max(0, Math.min(100, (db + 60) / 60 * 100));
    var lv = $("#recLevel"); lv.style.width = w + "%"; lv.classList.toggle("hot", pk > 0.97);
    rec.quiet = db < -50 ? rec.quiet + 1 : 0; if (pk > 0.97) rec.loud = 30; else if (rec.loud) rec.loud--;
    hint(rec.loud ? T("Too loud: move back a little") : rec.quiet > 90 ? T("Very quiet: move closer to the mic") : "");
    $("#recTime").textContent = fmt((performance.now() - rec.began) / 1000);
    requestAnimationFrame(tick);
  }
  function stop() {
    if (!rec) return; var r = rec; rec = null;
    try { r.mr.stop(); } catch (e) {} r.stream.getTracks().forEach(function (t) { t.stop(); }); try { r.ctx.close(); } catch (e) {}
    if (r.watch) { var v = A.video(); if (v) v.pause(); }
    $("#recBtn").classList.remove("on"); $("#recBtn").setAttribute("aria-label", Rl.T("Record")); $("#recLevel").style.width = "0%";
  }
  function finish(blob, watch, t0) {
    var T = Rl.T; if (!blob.size) return hint(T("Nothing was recorded"));
    hint(T("Cleaning up…")); $("#recBtn").disabled = true;
    A.upload(blob).then(function (take) {
      $("#recBtn").disabled = false; hint(""); $("#recTime").textContent = "0:00.0";
      takes = [take].concat(takes.filter(function (x) { return x.file !== take.file; })); paint();
      if (watch) A.drop(t0, take); else R.toast(T("{name} is ready: drag it onto the timeline", { name: take.name }), 2600);
    }).catch(function (e) { $("#recBtn").disabled = false; hint(e.message); R.toast(e.message, 4000); });
  }
  function hint(s) { var h = $("#recHint"); if (h && h.textContent !== s) h.textContent = s; }

  // ---------- the takes
  function paint() {
    var T = Rl.T, esc = Rl.esc, box = $("#recList"); if (!box) return; box.innerHTML = "";
    if (!takes.length) return;
    takes.forEach(function (tk) {
      var r = document.createElement("div"); r.className = "sfxRow recRow" + (playing === tk.file ? " on" : ""); r.setAttribute("role", "listitem"); r.draggable = true; r.dataset.file = tk.file;
      r.title = tk.name + " · " + T("click to hear, drag onto the timeline");
      r.innerHTML = '<button type="button" class="sfxPlay" aria-label="' + esc(T("Play")) + '">' + (playing === tk.file ? STOP : PLAY) + '</button><span class="sfxName">' + esc(tk.name) + '</span><small class="sfxKind">' + fmt(tk.dur) + '</small>' +
        '<button type="button" class="sfxAdd" title="' + esc(T("Put it at the playhead")) + '" aria-label="' + esc(T("Put it at the playhead")) + '">+</button><button type="button" class="sfxAdd recDel" title="' + esc(T("Take it off this list")) + '" aria-label="' + esc(T("Take it off this list")) + '">×</button>';
      r.onclick = function (e) {
        if (e.target.closest(".recDel")) { A.forget(tk.file).then(function (t) { takes = t; paint(); }); return; }
        if (e.target.closest(".sfxAdd")) { if (!A.ready()) return R.toast(A.why(), 2600); return A.drop(A.now(), tk); }
        if (playing === tk.file) { A.hear(""); playing = ""; } else { var au = A.hear(tk.file); playing = tk.file; if (au) au.onended = function () { if (playing === tk.file) { playing = ""; mark(); } }; }
        mark();
      };
      r.addEventListener("dragstart", function (e) {
        if (!A.ready()) { e.preventDefault(); return R.toast(A.why(), 2600); }
        dragTake = tk; e.dataTransfer.effectAllowed = "copy"; e.dataTransfer.setData("application/x-clyp-rec", tk.file); $("#tl").classList.add("sfxDragging");
      });
      r.addEventListener("dragend", clear);
      box.append(r);
    });
  }
  function mark() { [].forEach.call(document.querySelectorAll(".recRow"), function (r) { var on = r.dataset.file === playing; r.classList.toggle("on", on); r.querySelector(".sfxPlay").innerHTML = on ? STOP : PLAY; }); }

  // ---------- dropping a take on the timeline: where the pointer is, on the Sound effects row
  function clear() { dragTake = null; var tl = $("#tl"); if (tl) tl.classList.remove("sfxDragging"); if (ghost) { ghost.remove(); ghost = null; } }
  function wireTimeline() {
    var scroll = $("#tlScroll");
    var ours = function (e) { return [].indexOf.call((e.dataTransfer && e.dataTransfer.types) || [], "application/x-clyp-rec") >= 0; };
    var at = function (e) { var r = $("#lanes").getBoundingClientRect(); return Math.max(0, Math.min(A.dur() - 0.05, (e.clientX - r.left) / A.pps())); };
    scroll.addEventListener("dragover", function (e) {
      if (!ours(e) || !dragTake) return; e.preventDefault(); e.dataTransfer.dropEffect = "copy";
      var l = $('.lane[data-lane="sfx"]'), t = at(e); if (!l) return;
      if (!ghost) { ghost = document.createElement("div"); ghost.className = "trlGhost sfxGhost recGhost"; l.append(ghost); }
      ghost.style.left = t * A.pps() + "px"; ghost.style.width = Math.max(44, dragTake.dur * A.pps()) + "px"; ghost.textContent = dragTake.name;
    });
    scroll.addEventListener("dragleave", function (e) { if (ghost && !scroll.contains(e.relatedTarget)) { ghost.remove(); ghost = null; } });
    scroll.addEventListener("drop", function (e) {
      if (!ours(e) || !dragTake) return; e.preventDefault(); var tk = dragTake, t = at(e); clear();
      if (!A.ready()) return R.toast(A.why(), 2600);
      A.drop(Math.round(t * 100) / 100, tk);
    });
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", start); else start();
})();
