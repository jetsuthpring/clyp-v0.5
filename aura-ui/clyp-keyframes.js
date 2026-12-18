/* Clyp: the two Keyframes templates (Full Visual, Split Explainer), 2026-11-12. the owner: "just carry that 2 template editing
   system we have and put it on template, all the frontend gonna use clyp style".
   1. On Style, Full Visual at the front of AI animation › Short-form, Split Explainer at the front of Short-form templates. Picking one sends the video to that template.
   2. A video on a Keyframes template opens at #/kf/<id>: Clyp's own step bar, cut to that template's steps, and one panel
      per step. Every press goes to Claude on Clyp's queue (keyframes-api.js); the work runs in the Keyframes folder with
      its own skills and checks, so the result is the same as there.
   Undo: remove this file's <script> line and clyp-keyframes.css from index.html. */
(function () {
  "use strict";
  var API = "/aurai/kf", info = null, owned = {}, st = null, timer = null, gen = 0;
  var esc = function (s) { return String(s == null ? "" : s).replace(/[&<>"]/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]; }); };
  var $ = function (s, r) { return (r || document).querySelector(s); };
  var tick = '<svg viewBox="0 0 16 16" width="12" height="12" aria-hidden="true"><path d="M3.5 8.4l3 3 6-6.6" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/></svg>';

  function toast(t) { var el = $("#toast"); if (!el) return; el.textContent = t; el.classList.remove("hidden"); clearTimeout(el._kf); el._kf = setTimeout(function () { el.classList.add("hidden"); }, 2600); }
  function get(u) { return fetch(u, { cache: "no-store" }).then(function (r) { return r.json(); }); }
  function post(id, body) {
    return fetch(API + "/v/" + id, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) })
      .then(function (r) { return r.json().then(function (j) { if (!r.ok) throw new Error(j.error || "Couldn't send that."); return j; }); });
  }
  function load() { return get(API).then(function (j) { info = j; owned = j.videos || {}; return j; }).catch(function () { info = info || { templates: [] }; }); }
  function kfRoute() { var m = location.hash.match(/^#\/kf\/([\w-]+)(?:\/(\w+))?/); return m ? { id: m[1], step: m[2] || null } : null; }

  // a video on a Keyframes template always opens on its own page
  // The list is read again when a video isn't on it (the owner 2026-12-07: a Full Visual started from the chat after the page loaded
  // opened on the talking-head Rough cut page, "its not showing its true process"). Once per video per page load.
  var asked = {};
  function redirect() {
    if (document.documentElement.classList.contains("embedCut")) return false;   // the Rough cut framed inside the Transcript step stays the Rough cut
    var m = location.hash.match(/^#\/p\/([\w-]+)/);
    if (m && owned[m[1]]) { location.replace("#/kf/" + m[1]); return true; }
    if (m && !asked[m[1]]) {
      var id = m[1]; asked[id] = true;
      load().then(function () { var n = location.hash.match(/^#\/p\/([\w-]+)/); if (n && n[1] === id && owned[id]) location.replace("#/kf/" + id); });
    }
    return false;
  }

  // ---------------------------------------------------------------- 1. the cards on Style
  function cards() {
    var m = location.hash.match(/^#\/p\/([\w-]+)\/style/); if (!m || !info || !info.templates || !info.templates.length) return;
    var h3 = Array.prototype.filter.call(document.querySelectorAll("#view h3"), function (e) { return /short-form templates/i.test(e.textContent); })[0];
    var shortGrid = h3 && h3.nextElementSibling && h3.nextElementSibling.classList.contains("styleGrid") ? h3.nextElementSibling : null;
    var id = m[1];
    info.templates.slice().reverse().forEach(function (t) {
      // Full Visual lives on the AI animation tab (2026-12-03); Split Explainer (the creator on half the screen) stays in Short-form
      var grid = t.id === "full-visual" ? document.querySelector('#view .styleGrid[data-anim="sf"]') : shortGrid;
      if (!grid || grid.querySelector('.kfCard[data-kf="' + t.id + '"]')) return;
      var c = document.createElement("div");
      c.className = "scard kfCard"; c.tabIndex = 0; c.setAttribute("role", "button"); c.dataset.kf = t.id;
      c.innerHTML = '<div class="art"' + (t.art ? ' style="background-image:url(' + esc(t.art) + ')"' : "") + '></div><span class="badge kfBadge">New</span>' +
        '<div class="sb"><div class="sn">' + esc(t.name) + '</div><div class="sd">' + esc(t.what) + '</div><div class="lays">' + (t.tags || []).map(function (x) { return "<i>" + esc(x) + "</i>"; }).join("") + "</div></div>";
      var go = function () {
        // a video that already has a Clyp edit is never taken over by a misclick: ask first, and say how to get it back
        var stg = typeof P !== "undefined" && P && P.state && P.state.stages || {};
        var edited = Object.keys(stg).some(function (k) { return k !== "style" && stg[k] === "done"; });
        if (edited && !confirm("This video already has a Clyp edit. Put it on " + t.name + " instead?\n\nYour Clyp edit is kept. \"Back to my Clyp edit\" on the next page brings it back.")) return;
        c.classList.add("on");
        post(id, { action: "use", template: t.id }).then(function () { owned[id] = { template: t.id }; location.hash = "#/kf/" + id; })
          .catch(function (e) { c.classList.remove("on"); toast(e.message); });
      };
      if (t.video && typeof playClip === "function") { c.addEventListener("mouseenter", function () { playClip(c, t.video); }); c.addEventListener("mouseleave", function () { if (typeof stopClip === "function") stopClip(); }); }   // the same hover clip as Clyp's own cards
      c.addEventListener("click", go); c.addEventListener("keydown", function (e) { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); go(); } });
      grid.insertBefore(c, grid.firstChild);
    });
  }

  // ---------------------------------------------------------------- 2. a Keyframes video's page
  function stageBar(r) {
    var nav = $("#stages"); if (!nav || !st || !st.steps) return;
    var showing = r.step || st.current || st.steps[st.steps.length - 1].id;
    nav.classList.remove("hidden"); nav.dataset.at = "kf/" + st.id;
    nav.innerHTML = st.steps.map(function (s, i) {
      var cls = "s-" + (s.status === "ready" && st.sent && !sentFor(s.id) ? "ready" : s.status === "ready" && st.sent ? "working" : s.status) + (s.id === showing ? " cur" : "");
      return '<a href="#/kf/' + esc(st.id) + "/" + s.id + '" class="' + cls + '"><b>' + (s.status === "done" && s.id !== showing ? "✓" : i + 1) + "</b>" + esc(s.label) + "</a>";
    }).join("");
    var pt = $("#pickTitle"); if (pt && st.title) { pt.dataset.t = st.title; pt.innerHTML = '<span class="vtm">' + esc(st.title) + "</span>"; }
    ["#nextBtn", "#skipBtn"].forEach(function (s) { var b = $(s); if (b) b.classList.add("hidden"); });
  }
  // the last press was for this step (or the build that leads to it), so Claude has it
  function sentFor(step) {
    var s = st.sent; if (!s) return false;
    if (st.cutCheck) return false;   // waiting on the creator's cut check: Claude has finished and holds nothing (2026-12-17)
    // picking the template starts the whole run: Full Visual goes on to the hook clips, Split Explainer to its delivery
    if (s.action === "use" || s.action === "mode") return st.template === "full-visual" ? step !== "video" : true;
    if (s.action === "hook") return step === "video";
    return s.step === step;
  }

  function title(word, rest) { return '<h1><span class="fr-hi kfHi" aria-hidden="true">' + (st.template === "full-visual" ? "▶" : "◧") + "</span>" + esc(rest) + " <em>" + esc(word) + "</em></h1>"; }
  function noteBox(step, label) {
    return '<div class="kfNote"><textarea data-kf-note="' + step + '" rows="3" placeholder="' + esc(label || "Anything to change? Tell Claude in your own words.") + '"></textarea>' +
      '<button type="button" class="btn quiet" data-kf="note:' + step + '">Send to Claude</button></div>';
  }
  function waiting(text) { return '<div class="banner kfWait"><span class="kfSpin" aria-hidden="true"></span><div class="grow small"><b>Claude has this. </b>' + esc(text) + "</div></div>"; }
  function docs(step) {
    // Full Visual: the transcript is yours to fix (the owner 2026-12-15: "make it so that I can fix or make some changes to the transcript
    // ... the AI picks up and then doesn't mess up the caption"). Saving rewrites transcript.md; Clyp respells the Rough cut and
    // the voice's timed words from it, and Claude keeps it word for word.
    if (step === "transcript" && st.template === "full-visual") {
      var td = (st.docs || []).filter(function (d) { return d.step === "transcript" && /transcript\.md$/.test(d.name); })[0];
      var rest = (st.docs || []).filter(function (d) { return d.step === step && d !== td; });
      return (td ? '<div class="kfTxEdit card" data-src="' + esc(td.url) + '"><div class="kfTxHead"><b>Transcript</b><span class="small muted">' +
        (st.txEdited ? "Your corrected version. " : "") + 'Fix any word here, then save. The cut\'s words, the voice timing and the captions follow it.</span></div>' +
        '<textarea class="kfTxArea notranslate" translate="no" rows="12" spellcheck="false"></textarea>' +
        '<div class="kfActs"><button type="button" class="btn primary" data-kf="txsave">Save transcript</button></div></div>' : "") +
        rest.map(function (d) { return '<details class="kfDoc" data-src="' + esc(d.url) + '"><summary>' + esc(d.name.replace(/\.md$/, "")) + '</summary><pre class="kfPre notranslate" translate="no"></pre></details>'; }).join("");
    }
    return (st.docs || []).filter(function (d) { return d.step === step; }).map(function (d) { return '<details class="kfDoc" data-src="' + esc(d.url) + '"><summary>' + esc(d.name.replace(/\.md$/, "")) + '</summary><pre class="kfPre notranslate" translate="no">Loading…</pre></details>'; }).join("");
  }

  function panel(step) {
    var s = st.steps.filter(function (x) { return x.id === step; })[0], label = s ? s.label : "";
    var done = s && s.status === "done", has = sentFor(step), fv = st.template === "full-visual";
    var html = "";
    if (step === "hooks" || (!fv && step === "deliver" && st.hooks.length)) {
      html += title("hook", "Pick your");
      if (!st.hooks.length) {
        html += '<p class="sub">Claude builds the video once, then shows each opening as a short clip. Only the one you pick is rendered.</p>';
        html += has ? waiting("It's building the scenes and the five openings.") : '<div class="kfActs"><button type="button" class="btn primary" data-kf="next:hooks">Build it and show me the openings</button><button type="button" class="btn quiet" data-kf="all:hooks" title="Claude uses its own pick for the opening and makes the finished video">Build my video</button></div>';
      } else {
        html += '<p class="sub">Each clip is the opening and the first second after it. Hover to hear it.</p><div class="kfVars">' + st.hooks.map(function (h) {
          var mine = h.n === st.recommended, picked = st.sent && st.sent.action === "hook" && st.sent.hook === h.n;
          return '<figure class="kfVar' + (mine ? " rec" : "") + (picked ? " on" : "") + '"><div class="kfMedia">' + (h.clip ? '<video src="' + esc(h.clip) + '"' + (h.still ? ' poster="' + esc(h.still) + '"' : "") + ' muted loop playsinline autoplay preload="metadata"></video>' : "") +
            '<span class="badge">' + (mine ? "Claude's pick" : "Hook " + h.n) + "</span>" + (picked ? '<span class="kfOk">' + tick + "</span>" : "") + "</div>" +
            "<figcaption><b>" + esc(h.title) + "</b>" + (h.what ? "<span>" + esc(h.what) + "</span>" : "") + "</figcaption>" +
            '<button type="button" class="btn ' + (mine || picked ? "primary" : "quiet") + '" data-kf="hook:' + h.n + '"' + (fixing() ? ' disabled title="Wait: Claude is fixing your note"' : "") + '>' + (picked ? "Picked" : "Use this hook") + "</button></figure>";
        }).join("") + (function () {      // the owner 2026-11-26 "add the option of No hook": no opening at all, straight into the video
          var off = st.sent && st.sent.action === "hook" && st.sent.hook === 0;
          return '<figure class="kfVar kfNoHook' + (off ? " on" : "") + '"><div class="kfMedia" style="display:flex;align-items:center;justify-content:center;text-align:center;padding:16px"><span class="small muted">No opening added. The video starts straight on the first line.</span>' + (off ? '<span class="kfOk">' + tick + "</span>" : "") + "</div>" +
            "<figcaption><b>No hook</b><span>No hook text, no hook pictures, no opening animation.</span></figcaption>" +
            '<button type="button" class="btn ' + (off ? "primary" : "quiet") + '" data-kf="hook:0"' + (fixing() ? ' disabled title="Wait: Claude is fixing your note"' : "") + '>' + (off ? "Picked" : "Use no hook") + "</button></figure>";
        })() + "</div>";
        // notes on the openings (the owner 2026-12-05: "I want to have a note session on the hook as well. If something is wrong, I'm
        // going to say it"): Claude fixes what is said, re-renders only the clips it touches, then waits here again
        html += noteBox("hooks", "Something wrong in an opening? Say which one and what (\"Hook 2 says 100 m, it should be 10 m\").");
        if (st.sent && st.sent.action === "hook" && !st.complete) html += waiting(st.sent.hook === 0 ? "It's rendering the video with no hook. The video lands on the Video step." : "It's rendering hook " + st.sent.hook + ". The video lands on the Video step.");
      }
      if (!fv && st.video) html += videoBlock();
      return html;
    }
    if (step === "video" || (!fv && step === "deliver")) {
      html += title("video", "Your");
      // his pick is still rendering: say so above the earlier video, so it never looks like the pick was ignored (2026-12-17)
      var js = window.clypJob && window.clypJob.state(st.id), pickRun = st.sent && st.sent.action === "hook" && (js === "working" || js === "queued");
      if (st.video && pickRun) html += waiting("It's rendering the video with " + (st.sent.hook ? "Hook " + st.sent.hook : "no hook") + ", the one you picked. The video below is the earlier version until it's done.");
      if (st.video) html += videoBlock();
      else html += has ? waiting("It's rendering the video you picked and checking it.") : '<p class="sub">This step opens once a hook is picked.</p>';
      return html;
    }
    var intro = {
      research: ["research", "The", "Claude checks the facts behind what you say, each with its link."],
      transcript: ["transcript", "The", "The words of your video, starting with the hook. Read them, then say go or tell Claude what to change."],
      prepare: ["cut", "The", "Claude cleans up the recording: retakes, pauses and filler words out."],
      plan: ["plan", "The visual", "What appears on the drawn half, line by line."],
      build: ["captions", "Visuals and", "Claude builds each picture and the captions."],
      render: ["render", "The", "Claude renders the video and checks it frame by frame."],
    }[step] || [label.toLowerCase(), "", ""];
    html += title(intro[0], intro[1]) + '<p class="sub">' + esc(intro[2]) + "</p>";
    // your own voice: check the cut before anything is drawn (the owner 2026-12-15: "it should show like this so i can either cut on
    // timeline or check the transcript like this. use the process we already have"). The Studio's own Rough cut editor, in a
    // frame with the app's bars hidden (?embed=cut); what's changed there is this video's voice (keyframes-api makeCut)
    if (step === "transcript" && fv && st.roughCut) html += '<iframe class="kfRough" title="Rough cut" src="/?embed=cut' + (new URLSearchParams(location.search).get("cfClient") ? "&cfClient=" + encodeURIComponent(new URLSearchParams(location.search).get("cfClient")) : "") + "#/p/" + encodeURIComponent(st.id) + '/cut"></iframe>';
    else if (step === "transcript" && fv && st.cut) html += '<div class="kfCut"><b>Your clean cut</b><audio controls preload="metadata" src="' + esc(st.cut) + '"></audio></div>';
    html += docs(step);
    if (done) {
      var nxt = st.steps[st.steps.map(function (x) { return x.id; }).indexOf(step) + 1];
      html += '<div class="banner kfDone"><span class="kfOk">' + tick + '</span><div class="grow small"><b>Done.</b></div>' + (nxt ? '<a class="btn primary" href="#/kf/' + esc(st.id) + "/" + nxt.id + '">Next: ' + esc(nxt.label) + "</a>" : "") + "</div>";
      if (step === "transcript" && fv && !st.hooks.length && !has) html = html.replace(/<a class="btn primary"[^>]*>[^<]*<\/a>/, '<button type="button" class="btn primary" data-kf="next:hooks" title="Builds the scenes and the five openings, then waits for your pick">Looks good, build it</button><button type="button" class="btn quiet" data-kf="all:hooks" title="Claude uses its own pick for the opening and makes the finished video">Build my video</button>'); // two ways, like the talking-head reel (the owner 2026-12-17)
      html += noteBox(step);
    } else if (has) html += waiting("Claude is on " + label.toLowerCase() + " now. This page fills in as it goes.");
    else if (!st.started && step === st.steps[0].id) html += '<div class="kfActs"><button type="button" class="btn primary" data-kf="next:' + step + '">Start</button></div>';
    else html += '<div class="kfActs"><button type="button" class="btn primary" data-kf="next:' + step + '">Continue</button></div>' + noteBox(step);
    return html;
  }
  function videoBlock() {
    return '<div class="kfVideo"><video src="' + esc(st.video.url) + '" controls playsinline preload="metadata"></video><div class="kfSide">' +
      (st.caption ? '<h3>Caption</h3><pre class="kfPre notranslate" translate="no">' + esc(st.caption) + '</pre><button type="button" class="btn quiet" data-kf="copy">Copy caption</button>' : "") +
      '<a class="btn quiet" href="' + esc(st.video.url) + '" download>Download video</a>' + (st.video.sfx ? '<a class="btn quiet" href="' + esc(st.video.sfx) + '" download>Download with sound</a>' : "") +
      noteBox("video", "A change to this video? Say it here.") + "</div></div>";
  }

  // the percent bar and Claude's latest notes, redrawn in place on every poll so the page under it never jumps
  function progressHtml() {
    var p = st.progress || { pct: 0, notes: [] }, pct = Math.max(0, Math.min(100, p.pct || 0));
    // a note on a finished video is live work too (the owner 2026-12-12: "i sent notes/revison but its not showing the fix progess loop")
    var notes = (p.notes || []).slice(0, 4), live = (!st.complete && !(st.video && pct >= 100)) || fixing();
    var head = notes[0] ? notes[0].text : st.transcribing ? "Transcribing your footage" : st.complete ? "Done" : st.started ? "Claude is getting started" : "Waiting to start";
    var turn = yourTurn(), spin = live && !turn;
    if (fixing() && !(notes[0] && notes[0].at && Date.parse(notes[0].at) > Date.parse(st.sent.at))) head = "Fixing your note";   // the newest note is from before it
    return '<div class="kfProgHead"><span class="kfPct">' + pct + '%</span><span class="kfNow">' + (spin ? '<span class="kfSpin" aria-hidden="true"></span>' : "") + esc(head) + "</span>" +
      (st.language === "my" ? '<span class="kfLang">Burmese</span>' : "") + '</div><div class="kfBar" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="' + pct + '"><i style="width:' + pct + '%"></i></div>' +
      liveLine(p, live, turn) +
      (notes.length > 1 ? '<ul class="kfNotes">' + notes.slice(1).map(function (n) { return "<li>" + esc(n.text) + "</li>"; }).join("") + "</ul>" : "");
  }
  // the creator decides from this (the owner 2026-12-03: "make sure all the progress show correctly since the user decide on that"):
  // whose turn it is, and when the work last changed, so a bar standing still is never mistaken for work going on
  // a note is being fixed (the owner 2026-12-05: "show if it has been working on the fix"): never "your turn" meanwhile
  function fixing() { var s = window.clypJob && window.clypJob.state(st.id); return !!(st.sent && st.sent.action === "note" && (s === "working" || s === "queued")); }
  // the pick buttons wait while a note is being fixed (the page body isn't redrawn on every poll, so set them here)
  function syncPick(view) {
    var f = fixing();
    view.querySelectorAll('[data-kf^="hook:"]').forEach(function (b) { b.disabled = f; if (f) b.title = "Wait: Claude is fixing your note"; else if (b.title === "Wait: Claude is fixing your note") b.removeAttribute("title"); });
  }
  function yourTurn() { return st.template === "full-visual" && st.hooks.length > 0 && !st.video && !(st.sent && st.sent.action === "hook") && !fixing(); }
  function liveLine(p, live, turn) {
    if (!live) return window.clypJob ? window.clypJob.slot(st.id) : "";        // finished: still says if a run stopped (+ Retry)
    // the status slot is always on the page (hidden while empty), so clyp-job.js keeps asking about this video: that answer
    // is what tells a note being fixed apart from "your turn"
    if (turn) return '<p class="kfLive turn">Your turn: pick an opening below.</p>' + (window.clypJob ? window.clypJob.slot(st.id) : "");
    if (fixing()) return '<p class="kfLive">Claude is fixing your note' + (st.sent.note ? ': \u201c' + esc(st.sent.note.length > 110 ? st.sent.note.slice(0, 110) + "\u2026" : st.sent.note) + '\u201d' : "") + '. The openings update when it\'s done.</p>' + (window.clypJob ? window.clypJob.slot(st.id) : "");
    if (window.clypJob) return window.clypJob.slot(st.id);      // working / waiting / stuck / stopped + retry, and the time left (clyp-job.js)
    if (typeof CLAUDE !== "undefined" && CLAUDE && !CLAUDE.on && !CLAUDE.working) return '<p class="kfLive warn">Claude isn\'t connected, so nothing moves until it is.</p>';
    if (p.idle == null) return "";
    var m = Math.floor(p.idle / 60), dur = m < 60 ? m + " min" : Math.floor(m / 60) + " h " + (m % 60) + " min";
    if (m < 10) return '<p class="kfLive">Working · last change ' + (m < 1 ? "just now" : dur + " ago") + "</p>";
    return '<p class="kfLive warn">No change for ' + dur + (m >= 30 ? ". Claude may be stuck: ask in the chat." : "") + "</p>";
  }
  // Full Visual only: two choices side by side, the creator's own footage or Claude's script read by a voice
  function voiceHtml() {
    if (st.template !== "full-visual" || st.video) return "";
    if (st.mode === "script") return '<span class="small muted kfVoiceSub">Your pasted script, word for word, read by an AI voice.</span>';
    var foot = st.mode !== "voiceover";
    return '<div class="seg kfVoice" role="radiogroup" aria-label="Voice">' +
      '<button type="button" role="radio" aria-checked="' + foot + '" class="' + (foot ? "on" : "") + '" data-kf-voice="footage">Use your footage</button>' +
      '<button type="button" role="radio" aria-checked="' + !foot + '" class="' + (foot ? "" : "on") + '" data-kf-voice="voiceover">Use script and voiceover</button></div>' +
      '<span class="small muted kfVoiceSub">' + (foot ? "Your own voice and words, as you recorded them." : "Claude writes the script from your footage and an AI voice reads it.") + "</span>";
  }
  // Claude's question (scripts/clyp-ask.mjs, the owner 2026-12-15: "it has to come back with a text explanation and feedback for me ... so maybe
  // I can redirect him or upload the image in the chat"): what it couldn't do, a reply box and files to attach
  var askFiles = [];
  function askHtml() {
    if (!st.ask) return "";
    return '<div class="kfAsk card" role="alert"><div class="kfAskHead"><span class="kfAskDot" aria-hidden="true"></span><b>Claude needs you</b></div>' +
      '<p class="kfAskText">' + esc(st.ask.text) + '</p>' +
      '<textarea data-kf-ask rows="3" placeholder="Answer here, or tell Claude where to find it."></textarea>' +
      '<div class="kfAskFiles">' + askFiles.map(function (f, i) { return '<span class="kfAskFile">' + esc(f.name) + '<button type="button" data-kf-askx="' + i + '" aria-label="Remove">✕</button></span>'; }).join("") + "</div>" +
      '<div class="kfAskActs"><label class="btn quiet">Attach a file<input type="file" data-kf-askfile multiple hidden accept="image/*,.svg,.pdf,video/*,audio/*,.ttf,.otf"></label>' +
      '<button type="button" class="btn primary" data-kf-asksend>Send to Claude</button></div></div>';
  }
  function paintAsk(view) {
    var slot = view.querySelector(".kfAskSlot"); if (!slot) return;
    var key = st.ask ? st.ask.at + "|" + st.ask.text + "|" + askFiles.length : "";
    if (slot.dataset.k === key) return;
    var ta = slot.querySelector("[data-kf-ask]"), keep = ta ? ta.value : "", focus = ta && ta === document.activeElement;   // what is typed survives a repaint
    slot.dataset.k = key; slot.innerHTML = askHtml();
    var nta = slot.querySelector("[data-kf-ask]"); if (nta) { if (keep) nta.value = keep; if (focus) nta.focus(); }
  }
  function paintProgress(view) { paintAsk(view); var b = view.querySelector(".kfProg"); if (b) b.innerHTML = progressHtml(); var v = view.querySelector(".kfVoiceRow"); if (v && !v.contains(document.activeElement)) v.innerHTML = voiceHtml(); }

  function draw(view) {
    var r = kfRoute(); if (!r || !st || st.id !== r.id) return;
    if (!st.template) { view.innerHTML = '<div class="wrap"><p class="muted">This video isn\'t on a Keyframes template. <a href="#/p/' + esc(r.id) + '/style">Pick a style</a></p></div>'; return; }
    var a = document.activeElement; if (a && a.tagName === "TEXTAREA" && view.contains(a) && a.value) { paintProgress(view); return; }   // don't wipe a note being typed
    if (a && a.tagName === "IFRAME" && view.contains(a)) { paintProgress(view); return; }   // nor the Rough cut being edited
    if (view.querySelector(".kfTxArea[data-dirty='1']")) { paintProgress(view); return; }  // nor an unsaved transcript fix
    var playing = view.querySelector(".kfVideo video"); if (playing && !playing.paused) { paintProgress(view); return; }
    stageBar(r);
    var step = r.step || st.current || st.steps[st.steps.length - 1].id, key = JSON.stringify([step, st.steps, st.sent, st.hooks.length, !!st.video, st.docs.length, st.recommended, window.clypJob && window.clypJob.state(st.id)]);
    if (view.dataset.kfk === key && view.dataset.k === "kf/" + st.id) { paintProgress(view); return; }
    var open = Array.prototype.map.call(view.querySelectorAll("details.kfDoc[open]"), function (d) { return d.dataset.src; });
    view.dataset.k = "kf/" + st.id; view.dataset.kfk = key;
    view.innerHTML = '<div class="wrap kfWrap"><div class="kfAskSlot"></div><div class="kfProg card">' + progressHtml() + '</div><div class="kfVoiceRow">' + voiceHtml() + "</div>" + panel(step) + '<p class="kfFoot small muted">' + esc(st.name) + " template" + (st.mode === "script" ? " · from your script" : ' · <a href="#" data-kf="leave">' + (st.clypEdit ? "Back to my Clyp edit" : "Use a different style") + "</a>") + "</p></div>";
    paintAsk(view);
    view.querySelectorAll("details.kfDoc").forEach(function (d) {
      var fill = function () { if (d._done) return; d._done = true; fetch(d.dataset.src, { cache: "no-store" }).then(function (x) { return x.text(); }).then(function (t) { d.querySelector("pre").textContent = t; }); };
      d.addEventListener("toggle", function () { if (d.open) fill(); });
      if (open.indexOf(d.dataset.src) >= 0 || (step === "transcript" && /transcript/.test(d.dataset.src))) { d.open = true; fill(); }
    });
    view.querySelectorAll(".kfTxEdit").forEach(function (box) {
      var ta = box.querySelector("textarea");
      fetch(box.dataset.src, { cache: "no-store" }).then(function (x) { return x.text(); }).then(function (t) { if (!ta.dataset.dirty) { ta.value = t; ta.dataset.orig = t; } });
      ta.addEventListener("input", function () { ta.dataset.dirty = ta.value !== ta.dataset.orig ? "1" : ""; });
    });
    view.querySelectorAll(".kfVar video").forEach(function (v) {
      v.parentElement.addEventListener("mouseenter", function () { view.querySelectorAll(".kfVar video").forEach(function (o) { o.muted = o !== v; }); v.currentTime = 0; v.play(); });
      v.parentElement.addEventListener("mouseleave", function () { v.muted = true; });
    });
  }

  function refresh(view, force) {
    var r = kfRoute(); if (!r) return;
    var my = ++gen;
    get(API + "/v/" + r.id).then(function (j) {
      if (my !== gen || !kfRoute() || kfRoute().id !== r.id) return;
      return get("/api/projects/" + r.id).then(function (p) { j.title = p && p.project && p.project.title; }, function () {}).then(function () {
        if (force) view.dataset.kfk = "";
        st = j; draw(view); syncPick(view);
      });
    }).catch(function () { view.innerHTML = '<div class="wrap"><div class="banner bad"><div class="grow small"><b>Couldn\'t read this video. </b>Reload the page.</div></div></div>'; });
  }

  window.clypKeyframes = function (view) {
    clearInterval(timer);
    view.dataset.k = ""; view.dataset.kfk = ""; view.innerHTML = '<div class="wrap"><p class="muted">Loading…</p></div>';
    refresh(view, true);
    timer = setInterval(function () { if (kfRoute()) refresh(view); else clearInterval(timer); }, 4000);
  };

  // the panel's buttons
  document.addEventListener("click", function (e) {
    var b = e.target.closest("[data-kf]"); if (!b || !st) return;
    var r = kfRoute(); if (!r) return;
    e.preventDefault();
    var a = b.dataset.kf.split(":"), act = a[0], arg = a[1], view = $("#view");
    if (act === "copy") { navigator.clipboard.writeText(st.caption || "").then(function () { toast("Caption copied."); }); return; }
    if (act === "txsave") {
      var tx = view.querySelector(".kfTxArea"); if (!tx || !tx.value.trim()) { toast("The transcript is empty."); return; }
      b.disabled = true; b.textContent = "Saving…";
      post(r.id, { action: "transcript", text: tx.value }).then(function (j) {
        toast("Saved. The cut's words and the captions use it now."); tx.dataset.dirty = ""; tx.dataset.orig = tx.value;
        j.title = st.title; st = j; view.dataset.kfk = ""; draw(view);
      }).catch(function (err) { b.disabled = false; b.textContent = "Save transcript"; toast(err.message); });
      return;
    }
    if (act === "leave") { var back = st.clypEdit; post(r.id, { action: "leave" }).then(function () { delete owned[r.id]; location.hash = "#/p/" + r.id + (back ? "" : "/style"); }); return; }
    var body = act === "hook" ? { action: "hook", n: +arg } : act === "note" ? { action: "note", step: arg, note: (view.querySelector('[data-kf-note="' + arg + '"]') || {}).value || "" } : act === "all" ? { action: "next", step: arg, all: true } : { action: "next", step: arg };
    if (act === "note" && !body.note.trim()) { toast("Write the change first."); return; }
    b.disabled = true;
    // every edit reaches the next step (the owner 2026-12-16: "make sure all the changes I make on the transcript and also on the
    // timeline ... get picked up if I click Next"): the rough cut's last change (it saves 0.35 s after each edit, inside its
    // frame) and transcript text typed but not saved go in before the press
    var pre = Promise.resolve(), fr = view.querySelector("iframe.kfRough"), tx0 = view.querySelector(".kfTxArea[data-dirty='1']");
    try { if (fr && fr.contentWindow && typeof fr.contentWindow.flushSave === "function") pre = Promise.resolve(fr.contentWindow.flushSave()); } catch (x) {}
    if (act === "next" && tx0 && tx0.value.trim()) pre = pre.then(function () { return post(r.id, { action: "transcript", text: tx0.value }).then(function () { tx0.dataset.dirty = ""; tx0.dataset.orig = tx0.value; }); });
    pre.then(function () { return post(r.id, body); }).then(function (j) {
      toast(act === "hook" ? (+arg === 0 ? "Sent. Claude renders it with no hook." : "Sent. Claude renders hook " + arg + ".") : act === "note" ? "Sent to Claude." : "Sent. Claude is on it.");
      var ta = view.querySelector('[data-kf-note="' + arg + '"]'); if (ta) ta.value = "";
      j.title = st.title; st = j; view.dataset.kfk = ""; if (document.activeElement) document.activeElement.blur(); draw(view);
    }).catch(function (err) { b.disabled = false; toast(err.message); });
  });
  // the "Claude needs you" box: attach, remove, send
  document.addEventListener("change", function (e) {
    var inp = e.target.closest && e.target.closest("[data-kf-askfile]"); if (!inp || !st) return;
    var r = kfRoute(); if (!r) return;
    var files = Array.prototype.slice.call(inp.files || []); inp.value = "";
    files.forEach(function (f) {
      toast("Attaching " + f.name + "…");
      fetch(API + "/upload/" + r.id + "?name=" + encodeURIComponent(f.name), { method: "POST", body: f })
        .then(function (x) { return x.json().then(function (j) { if (!x.ok) throw new Error(j.error || "Couldn't attach that."); return j; }); })
        .then(function (j) { askFiles.push({ path: j.path, name: j.name }); toast("Attached " + j.name + "."); paintAsk($("#view")); })
        .catch(function (err) { toast(err.message); });
    });
  });
  document.addEventListener("click", function (e) {
    var x = e.target.closest("[data-kf-askx]"); if (x) { askFiles.splice(+x.dataset.kfAskx, 1); paintAsk($("#view")); return; }
    var b = e.target.closest("[data-kf-asksend]"); if (!b || !st) return;
    var r = kfRoute(); if (!r) return;
    var view = $("#view"), ta = view.querySelector("[data-kf-ask]"), text = ta ? ta.value.trim() : "";
    if (!text && !askFiles.length) { toast("Write an answer or attach a file first."); return; }
    b.disabled = true;
    fetch(API + "/answer/" + r.id, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ stage: "keyframes", text: text, files: askFiles.map(function (f) { return f.path; }) }) })
      .then(function (x) { return x.json().then(function (j) { if (!x.ok) throw new Error(j.error || "Couldn't send that."); return j; }); })
      .then(function () { askFiles = []; if (ta) ta.value = ""; toast("Sent to Claude."); st.ask = null; view.dataset.kfk = ""; if (document.activeElement) document.activeElement.blur(); refresh(view, true); })
      .catch(function (err) { b.disabled = false; toast(err.message); });
  });
  document.addEventListener("click", function (e) {
    var c = e.target.closest("[data-kf-voice]"); if (!c || !st) return;
    var r = kfRoute(); if (!r) return;
    var mode = c.dataset.kfVoice; if (mode === (st.mode || "footage")) return;
    c.disabled = true;
    post(r.id, { action: "mode", mode: mode }).then(function (j) {
      toast(mode === "footage" ? "Using your footage. Claude switches over." : "Script and voiceover. Claude writes it from your footage.");
      j.title = st.title; st = j; var v = $("#view"); v.dataset.kfk = ""; draw(v);
    }).catch(function (err) { c.disabled = false; toast(err.message); });
  });
  window.addEventListener("hashchange", function () {
    if (redirect()) return;
    var r = kfRoute(), v = $("#view");
    if (r && st && st.id === r.id) { v.dataset.kfk = ""; draw(v); refresh(v); }
    else if (r) refresh(v, true);
  });
  new MutationObserver(function () { cards(); }).observe(document.getElementById("view") || document.body, { childList: true, subtree: true });
  load().then(function () { if (!redirect()) cards(); });
})();
