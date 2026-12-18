/* Clyp: the "Colour grade" tile on The look › Filter (the owner 2026-11-27: "put the color grading skill icon here so if they
 * want to color grade they will click here"). One more tile at the end of the filter grid, in the same style. Picking it
 * runs the colour grade on this video (grade-api.js -> log_grade.py): camera log footage gets the camera's own LUT and the
 * approved look (the footage's own colour, balanced shot by shot, a gentle film layer, no added saturation); footage that
 * is already normal colour is left alone. The graded video then plays in the preview and the filter thumbnails, like the
 * other filters. Undo puts the original footage back.
 *
 * While it grades (the owner, same day: "show the grading process, percentage, the motion ... so i can see if its working or not,
 * and how much it left"):
 *  - on The look, over the preview: the preview frame as camera log, with the same frame GRADED sweeping across it. The
 *    sweep's edge sits where the render really is (its % of the video), so the motion is the progress itself; before the
 *    render starts (measuring the shots) a scan line runs over the frame. Under it: the step, the %, a bar, time left
 *    (from how fast the render is going) and time so far.
 *  - on every other step of that video (Visuals, Preview…): a small card with the same %, bar and time left; clicking it
 *    goes back to The look.
 * Front end only: nothing in studio.js changes; remove this file's <script> line in index.html to take it all away. */
(function () {
  "use strict";
  const $$ = (s, r) => Array.from((r || document).querySelectorAll(s));
  const projId = () => (/^#\/p\/([\w-]+)/.exec(location.hash) || [])[1];
  const onLook = () => /^#\/p\/[\w-]+\/look/.test(location.hash);
  const api = (id, body) => fetch("/aurai/grade/" + id, body ? { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) } : { cache: "no-store" })
    .then(r => r.json().then(j => { if (!r.ok) throw new Error(j.error || "Colour grade didn't start."); return j; }));
  const say = (m, ms) => { const t = document.getElementById("toast"); if (!t) return; t.textContent = m; t.classList.remove("hidden"); clearTimeout(say.t); say.t = setTimeout(() => t.classList.add("hidden"), ms || 4000); };
  // set a label only when OUR English changes: the page translator may have swapped it for the Myanmar line since
  const setText = (el, v) => { if (el && el._cgv !== v) { el._cgv = v; el.textContent = v; } };
  const mk = (cls, html, tag) => { const e = document.createElement(tag || "div"); e.className = cls; if (html) e.innerHTML = html; return e; };
  // the colour-grade icon: a colour wheel (the same mark as the color-grade skill)
  const ICON = '<svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true"><circle cx="12" cy="12" r="9" fill="none" stroke="currentColor" stroke-width="1.8"/><path d="M12 3a9 9 0 0 1 7.8 4.5L12 12Z" fill="#e8b04a"/><path d="M19.8 7.5a9 9 0 0 1 0 9L12 12Z" fill="#d9674c"/><path d="M19.8 16.5A9 9 0 0 1 12 21v-9Z" fill="#a85fb0"/><path d="M12 21a9 9 0 0 1-7.8-4.5L12 12Z" fill="#4f7fd1"/><path d="M4.2 16.5a9 9 0 0 1 0-9L12 12Z" fill="#3fa58a"/><path d="M4.2 7.5A9 9 0 0 1 12 3v9Z" fill="#9cc25a"/><circle cx="12" cy="12" r="2.6" fill="#fff"/></svg>';

  // S[id]: what this page knows of a video's grade. It outlives the Studio's redraws (it redraws when project.json
  // changes), so the finish message still shows and the media keep pointing at the right copy.
  const S = {};
  const get = id => S[id] || (S[id] = { s: {} });
  const grading = s => !!s.running && (s.status === "grading" || s.status === "checking");

  // ---- progress words ----
  const fmtLeft = sec => {
    if (sec < 50) return "About " + Math.max(5, Math.round(sec / 5) * 5) + " s left";
    let m = Math.floor(sec / 60), r = Math.round((sec % 60) / 10) * 10; if (r === 60) { m++; r = 0; }
    return m >= 60 ? "About " + (Math.round(m / 6) / 10) + " h left" : r ? "About " + m + " min " + r + " s left" : "About " + m + " min left";
  };
  function timeLeft(o) {
    const s = o.s;
    if (s.status === "checking" || s.pct == null || s.pct < 10) return "Working out the time left…";
    if (s.left == null) return s.pct >= 90 ? "Almost done…" : "Working out the time left…";
    const sec = s.left - (Date.now() - o.leftAt) / 1000;
    return sec <= 3 ? "Almost done…" : fmtLeft(sec);
  }
  const soFar = s => { if (!s.started) return ""; const t = Math.max(0, Date.now() / 1000 - s.started); return Math.floor(t / 60) + ":" + String(Math.floor(t % 60)).padStart(2, "0"); };
  const stepWords = s => s.status === "checking" ? "Checking the footage" : (s.step || "Colour grading");
  // how far the graded frame has swept across: the render's own share of the job (10% -> 90%)
  const sweep = s => s.pct == null ? 0 : s.pct >= 90 ? 1 : Math.max(0, Math.min(1, (s.pct - 10) / 80));

  // the graded (or restored) proxy and thumbnail have the same names as before: ask for that copy, not the cached one
  function refresh(id, key) {
    const q = "g=" + encodeURIComponent(key);
    $$("video").forEach(v => {
      const s = v.getAttribute("src") || ""; if (!s.includes("/media/" + id + "/") || s.includes(q)) return;
      const t = v.currentTime, play = !v.paused; const hash = s.includes("#") ? s.slice(s.indexOf("#")) : ""; v.src = s.split("#")[0].split("?")[0] + "?" + q + hash;
      v.addEventListener("loadedmetadata", () => { try { v.currentTime = t; if (play) v.play(); } catch {} }, { once: true });
    });
    $$(".ftile .fi").forEach(f => { const b = f.style.backgroundImage || ""; if (b.includes("/media/" + id + "/") && !b.includes(q)) f.style.backgroundImage = b.replace(/thumb\.jpg[^")]*/, "thumb.jpg?" + q); });
  }

  // ---- talking to the server ----
  function poll(id) {
    const o = get(id); clearTimeout(o.t);
    return api(id).then(s => {
      // until the job writes its first line (a few seconds on a busy Mac) grade.json still holds the last run's numbers
      if (o.clickAt && s.running && !(s.started >= o.clickAt / 1000 - 2))
        s = o.action === "undo" ? { ...s, started: null, left: null } : { ...s, status: "checking", step: null, pct: null, left: null, started: o.clickAt / 1000 };
      else if (o.clickAt && s.running && s.started > o.clickAt / 1000) s = { ...s, started: o.clickAt / 1000 };   // the clock runs from the click, not from when the job got going
      const was = grading(o.s) || o.s.running;
      // the time left is right as of the moment the grade last wrote it: count down from then
      if (s.left !== o.s.left || s.updated !== o.s.updated) { const u = Date.parse(s.updated || ""); o.leftAt = isNaN(u) ? Date.now() : Math.min(Date.now(), u); }
      o.s = s;
      if (s.graded || s.status === "undone") o.key = String(s.updated || s.at || "");
      if (s.running) o.t = setTimeout(() => poll(id), 1500);
      else if (was) finish(id, s);
      draw();
    }).catch(() => { o.t = setTimeout(() => poll(id), 4000); });
  }
  function finish(id, s) {
    const o = get(id); o.done = Date.now(); o.peekOk = false;
    if (s.graded) say("Colour graded. The preview now plays the graded video.");
    else if (s.status === "not-needed") say("No grade needed: this footage is already normal colour.", 6000);
    else if (s.status === "undone") say("The original footage is back.");
    else if (s.status === "failed") say(s.error || "The colour grade didn't finish.", 7000);
  }
  function start(id, action) {
    const o = get(id);
    o.clickAt = Date.now(); o.action = action;
    return api(id, { action }).then(s => { o.s = action === "undo" ? { ...s, running: true, started: null, left: null } : { ...s, running: true, status: "checking", step: null, pct: null, left: null, started: o.clickAt / 1000 }; o.leftAt = Date.now(); o.peekOk = false; o.done = 0; draw(); poll(id); });
  }

  // ---- the tile ----
  function label(s) {
    if (s.running) return s.status === "checking" ? "Checking…" : "Grading…";
    if (s.graded) return "Colour graded";
    if (s.status === "not-needed") return "No grade needed";
    if (s.status === "failed") return "Didn't grade";
    return "Colour grade";
  }
  function addTile(grid, id) {
    if (grid.querySelector(".cg-tile")) return;
    const first = grid.querySelector(".ftile .fi");
    const tile = mk("ftile cg-tile", '<div class="fi"><span class="cg-ico">' + ICON + '</span><button type="button" class="cg-undo hidden">Undo</button><i class="cg-tbar"></i></div><div><span class="cg-name">Colour grade</span><span class="cg-pct"></span></div>');
    if (first && first.style.backgroundImage) tile.querySelector(".fi").style.backgroundImage = first.style.backgroundImage;
    tile.addEventListener("click", e => {
      const o = get(id);
      if (e.target.closest(".cg-undo")) { e.stopPropagation(); if (!o.s.running) start(id, "undo").catch(err => say(err.message, 6000)); return; }
      if (o.s.running) return say("Colour grading is running. You can leave this page.");
      if (o.s.graded) return say("Already colour graded. Undo puts the original back.");
      // the grade goes into the video itself, so the preview shows it with no filter on top
      const orig = $$(".ftile", grid).find(t => t !== tile && /^original$/i.test((t.textContent || "").trim()));
      if (orig && !orig.classList.contains("on")) orig.click();
      $$(".ftile", grid).forEach(t => t.classList.toggle("on", t === tile));
      start(id, "start").then(() => say("Colour grading started. You can leave this page.")).catch(err => say(err.message, 6000));
    });
    // picking another filter takes the highlight off this tile (the grade itself stays until Undo)
    grid.addEventListener("click", e => { const t = e.target.closest(".ftile"); if (t && t !== tile) tile.classList.remove("on"); });
    grid.appendChild(tile);
  }
  function paintTile(id) {
    const s = get(id).s, g = grading(s);
    $$(".cg-tile").forEach(tile => {
      tile.classList.toggle("cg-busy", !!s.running);
      tile.classList.toggle("cg-done", !!s.graded);
      setText(tile.querySelector(".cg-name"), label(s));
      setText(tile.querySelector(".cg-pct"), g && s.status !== "checking" && s.pct != null ? " " + s.pct + "%" : "");
      tile.querySelector(".cg-tbar").style.width = g ? (s.pct || 2) + "%" : "0";
      tile.title = s.running ? stepWords(s)
        : s.graded ? "Graded from the camera's log footage. The original is kept; Undo puts it back."
        : s.status === "not-needed" ? "This footage is already normal colour, so nothing was changed."
        : s.status === "failed" ? (s.error || "The colour grade didn't finish.") + (s.fix ? " " + s.fix : "")
        : "Colour grade this video: flat camera log footage (DJI D-Log M, S-Log3…) gets the camera's colour and your look, shot by shot.";
      tile.querySelector(".cg-undo").classList.toggle("hidden", !s.graded || !!s.running);
    });
  }

  // ---- the progress over the preview (The look) ----
  const PANEL = '<div class="cg-row"><span class="cg-wheel">' + ICON + '</span><b class="cg-step"></b><b class="cg-big"></b></div>' +
    '<div class="cg-track"><i class="cg-fill"></i></div><div class="cg-row2"><span class="cg-left"></span><span class="cg-el"></span></div>';
  function previewVideo(id) {
    return $$("video").filter(v => (v.getAttribute("src") || "").includes("/media/" + id + "/proxy.mp4") && v.offsetWidth > 40)
      .sort((a, b) => b.offsetWidth * b.offsetHeight - a.offsetWidth * a.offsetHeight)[0];
  }
  function drawOverlay(id) {
    const o = get(id), s = o.s, v = previewVideo(id);
    const show = grading(s) || (o.done && Date.now() - o.done < 2600 && s.graded);
    let ov = document.querySelector(".cg-ov");
    if (!show || !v || !v.offsetParent) { if (ov) ov.remove(); return; }
    if (!ov || ov.parentElement !== v.offsetParent || ov.dataset.id !== id) {
      if (ov) ov.remove();
      ov = mk("cg-ov", '<img class="cg-b" alt=""><img class="cg-a" alt=""><i class="cg-edge"></i><i class="cg-scan"></i><div class="cg-panel">' + PANEL + '<small>You can leave this page. It keeps going.</small></div>');
      ov.dataset.id = id;
      const [b, a] = $$("img", ov);
      a.onload = () => { o.peekOk = true; ov.classList.add("cg-peek"); };
      b.onerror = a.onerror = () => { o.peekOk = false; ov.classList.remove("cg-peek"); };
      v.offsetParent.appendChild(ov);
      o.peekTry = 0;
    }
    // only the part of the video the phone frame really shows (the video box can run past its edges)
    const box = v.offsetParent, x0 = Math.max(0, v.offsetLeft), y0 = Math.max(0, v.offsetTop);
    const x1 = Math.min(box.clientWidth, v.offsetLeft + v.offsetWidth), y1 = Math.min(box.clientHeight, v.offsetTop + v.offsetHeight);
    Object.assign(ov.style, { left: x0 + "px", top: y0 + "px", width: Math.max(0, x1 - x0) + "px", height: Math.max(0, y1 - y0) + "px" });
    // the stills sit exactly where the video's own picture sits, so the sweep lines up with the frame under it
    const [b, a] = $$("img", ov), pos = getComputedStyle(v).objectPosition;
    for (const im of [b, a]) Object.assign(im.style, { left: (v.offsetLeft - x0) + "px", top: (v.offsetTop - y0) + "px", width: v.offsetWidth + "px", height: v.offsetHeight + "px", objectPosition: pos });
    // the two stills are made once the shots are measured (10%): ask for them until they are there
    if (!o.peekOk && (s.pct || 0) >= 10 && Date.now() - (o.peekTry || 0) > 2500) {
      o.peekTry = Date.now(); const r = "?r=" + (s.started || "") + "-" + o.peekTry;
      b.src = "/aurai/grade/" + id + "/peek-before.jpg" + r; a.src = "/aurai/grade/" + id + "/peek-after.jpg" + r;
    }
    const finished = !grading(s);
    const w = finished ? 1 : sweep(s);
    ov.classList.toggle("cg-peek", !!o.peekOk);
    ov.classList.toggle("cg-measuring", !finished && (s.status === "checking" || (s.pct || 0) < 10 || !o.peekOk));
    ov.classList.toggle("cg-out", finished && Date.now() - o.done > 1500);
    a.style.clipPath = "inset(0 " + ((1 - w) * 100).toFixed(2) + "% 0 0)";
    ov.querySelector(".cg-edge").style.left = (v.offsetLeft - x0 + w * v.offsetWidth).toFixed(1) + "px";
    ov.querySelector(".cg-edge").style.opacity = finished || w <= 0 || w >= 1 ? "0" : "1";
    fillPanel(ov, o, finished);
  }
  function fillPanel(root, o, finished) {
    const s = o.s;
    setText(root.querySelector(".cg-step"), finished ? "Colour graded" : stepWords(s));
    setText(root.querySelector(".cg-big"), finished ? "100%" : s.status === "checking" ? "" : (s.pct || 0) + "%");
    root.querySelector(".cg-fill").style.width = (finished ? 100 : Math.max(2, s.pct || 0)) + "%";
    setText(root.querySelector(".cg-left"), finished ? "" : timeLeft(o));
    setText(root.querySelector(".cg-el"), finished || !soFar(s) ? "" : "Running for " + soFar(s));
  }

  // ---- the small card on every other step of the video (Visuals, Preview…) ----
  function drawPill(id) {
    const o = get(id), s = o.s, g = grading(s);
    const recent = o.done && Date.now() - o.done < 6000 && (s.graded || s.status === "not-needed" || s.status === "failed");
    let p = document.querySelector(".cg-pill");
    if (!g && !recent) { if (p) p.remove(); return; }
    if (!p || p.dataset.id !== id) {
      if (p) p.remove();
      p = mk("cg-pill", PANEL); p.dataset.id = id; p.title = "Open The look";
      p.addEventListener("click", () => { location.hash = "#/p/" + id + "/look"; });
      document.body.appendChild(p);
    }
    p.classList.toggle("cg-ok", !g);
    if (g) fillPanel(p, o, false);
    else {
      setText(p.querySelector(".cg-step"), s.graded ? "Colour graded" : s.status === "not-needed" ? "No grade needed" : "Didn't grade");
      setText(p.querySelector(".cg-big"), s.graded ? "✓" : ""); p.querySelector(".cg-fill").style.width = s.graded ? "100%" : "0";
      setText(p.querySelector(".cg-left"), ""); setText(p.querySelector(".cg-el"), "");
    }
  }

  // ---- one draw for the whole page ----
  let seen = "";
  function draw() {
    const id = projId();
    if (!id) { $$(".cg-pill, .cg-ov").forEach(e => e.remove()); return; }
    const o = get(id);
    if (seen !== id) { seen = id; if (!o.s.status && !o.t) poll(id); }   // came to this video: is a grade running?
    if (o.key) refresh(id, o.key);
    if (onLook()) {
      $$(".filters").forEach(g => addTile(g, id)); paintTile(id); drawOverlay(id);
      const p = document.querySelector(".cg-pill"); if (p) p.remove();
    } else {
      const ov = document.querySelector(".cg-ov"); if (ov) ov.remove();
      drawPill(id);
    }
  }
  // the Studio redraws whole parts of the page; our own elements changing don't need a redraw
  const ours = n => n && n.nodeType === 1 ? !!n.closest(".cg-ov, .cg-pill, .cg-tile") : !!(n && n.parentElement && n.parentElement.closest(".cg-ov, .cg-pill, .cg-tile"));
  new MutationObserver(ms => { if (ms.some(m => !ours(m.target))) draw(); }).observe(document.documentElement, { childList: true, subtree: true });
  addEventListener("hashchange", draw);
  setInterval(() => { const id = projId(); if (id && (grading(get(id).s) || get(id).done)) draw(); }, 1000);   // the clock and the sweep move every second
  draw();

  const css = document.createElement("style");
  css.textContent =
    // the tile
    ".cg-tile{position:relative}" +
    ".cg-tile .fi{position:relative;display:flex;align-items:center;justify-content:center}" +
    ".cg-tile .fi::after{content:'';position:absolute;inset:0;background:rgba(0,0,0,.28)}" +
    ".cg-ico{position:relative;z-index:1;display:grid;place-items:center;width:34px;height:34px;border-radius:50%;background:rgba(255,255,255,.92);color:#222;box-shadow:0 1px 4px rgba(0,0,0,.35)}" +
    ".cg-tile.cg-busy .cg-ico{animation:cgspin 1.6s linear infinite}" +
    ".cg-tile.cg-done .fi::after{background:transparent}" +
    ".cg-tile.cg-done .cg-ico{width:22px;height:22px;position:absolute;right:5px;bottom:5px}" +
    ".cg-tile.cg-done .cg-ico svg{width:16px;height:16px}" +
    ".cg-tbar{position:absolute;left:0;bottom:0;height:4px;width:0;z-index:2;background:linear-gradient(90deg,#e8b04a,#d9674c,#a85fb0,#4f7fd1,#3fa58a);transition:width 1.4s linear}" +
    ".cg-undo{position:absolute;top:5px;right:5px;z-index:2;border:0;border-radius:6px;padding:2px 7px;font:700 10.5px inherit;background:rgba(0,0,0,.62);color:#fff;cursor:pointer}" +
    ".cg-undo.hidden{display:none}" +
    // the progress over the preview
    ".cg-ov{position:absolute;z-index:5;overflow:hidden;pointer-events:none;transition:opacity .9s ease}" +
    ".cg-ov.cg-out{opacity:0}" +
    ".cg-ov img{position:absolute;inset:0;width:100%;height:100%;object-fit:cover;opacity:0;transition:opacity .4s}" +
    ".cg-ov.cg-peek img{opacity:1}" +
    ".cg-ov .cg-a{transition:clip-path 1.5s linear,opacity .4s}" +
    ".cg-ov::before{content:'';position:absolute;inset:0;background:rgba(0,0,0,.18)}" +
    ".cg-ov.cg-peek::before{background:transparent}" +
    ".cg-edge{position:absolute;top:0;bottom:0;width:2px;margin-left:-1px;background:#fff;box-shadow:0 0 10px 3px rgba(255,255,255,.75),0 0 26px 8px rgba(232,176,74,.45);transition:left 1.5s linear,opacity .3s;animation:cgglow 1.2s ease-in-out infinite}" +
    ".cg-scan{position:absolute;top:0;bottom:0;width:38%;left:-40%;opacity:0;background:linear-gradient(90deg,transparent,rgba(255,255,255,.28),transparent)}" +
    ".cg-ov.cg-measuring .cg-scan{opacity:1;animation:cgscan 1.8s ease-in-out infinite}" +
    ".cg-panel{position:absolute;left:8px;right:8px;bottom:8px;padding:8px 9px 7px;border-radius:10px;background:rgba(14,14,16,.78);color:#fff;backdrop-filter:blur(6px);-webkit-backdrop-filter:blur(6px)}" +
    ".cg-panel small{display:block;margin-top:3px;font:600 9.5px/1.25 inherit;color:rgba(255,255,255,.62)}" +
    ".cg-row,.cg-row2{display:flex;align-items:center;gap:6px}" +
    ".cg-row2{justify-content:space-between;margin-top:4px;font:600 10.5px/1.2 inherit;color:rgba(255,255,255,.85)}" +
    ".cg-wheel{flex:none;display:grid;place-items:center;width:20px;height:20px;border-radius:50%;background:#fff;color:#222;animation:cgspin 1.6s linear infinite}" +
    ".cg-wheel svg{width:16px;height:16px}" +
    ".cg-step{flex:1;min-width:0;font:700 11px/1.2 inherit;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}" +
    ".cg-big{flex:none;font:800 18px/1 inherit;font-variant-numeric:tabular-nums}" +
    ".cg-track{position:relative;height:6px;margin-top:6px;border-radius:3px;overflow:hidden;background:rgba(255,255,255,.18)}" +
    ".cg-fill{position:absolute;left:0;top:0;bottom:0;width:0;border-radius:3px;background:linear-gradient(90deg,#e8b04a,#d9674c,#a85fb0,#4f7fd1,#3fa58a);transition:width 1.4s linear}" +
    ".cg-fill::after{content:'';position:absolute;inset:0;background:repeating-linear-gradient(115deg,rgba(255,255,255,.28) 0 6px,transparent 6px 12px);background-size:24px 100%;animation:cgstripe .8s linear infinite}" +
    // the card on the other steps
    ".cg-pill{position:fixed;left:16px;bottom:76px;z-index:60;width:236px;padding:9px 11px 8px;border-radius:12px;background:rgba(14,14,16,.88);color:#fff;cursor:pointer;box-shadow:0 6px 22px rgba(0,0,0,.28)}" +
    ".cg-pill.cg-ok .cg-wheel{animation:none}" +
    ".cg-pill.cg-ok .cg-fill::after{animation:none;background:none}" +
    "@keyframes cgspin{to{transform:rotate(360deg)}}" +
    "@keyframes cgscan{0%{left:-40%}100%{left:100%}}" +
    "@keyframes cgstripe{to{background-position:24px 0}}" +
    "@keyframes cgglow{50%{box-shadow:0 0 14px 5px rgba(255,255,255,.9),0 0 34px 12px rgba(232,176,74,.6)}}" +
    "@media (prefers-reduced-motion:reduce){.cg-wheel,.cg-tile.cg-busy .cg-ico,.cg-fill::after,.cg-edge,.cg-ov.cg-measuring .cg-scan{animation:none}}";
  document.head.appendChild(css);
})();
