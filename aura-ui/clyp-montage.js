/* Clyp: the Montage template, 2026-11-14. the owner: "the user gonna paste the referecne video link so make it availble to paste".
   1. On Style, a Montage card at the front of Short-form templates. Picking it sends the video to its own page.
   2. #/mt/<id>/<step>: four steps, one on screen at a time, like every Clyp edit (the owner 2026-11-21: "make it like step by step
      style like we are doing for other template cuz rn i gotta scroll down alot and abit confusing"):
        ref    Reference         paste the montage's link, choose the clips, Make
        plan   Plan & spin       the vibe Clyp read, what it does differently and why, the reference playing; notes to Claude
        clips  Clips             every shot down the page, one card each like a Visuals moment: its reason, then Reference,
                                 In use, other versions and More (any clip of this montage or the B-roll library); click to
                                 watch it in the player on the right, use it, approve, scroll on. Choose the part plays live.
        final  Preview & export  the video, side by side, make the final, download, the Edit timeline
      The steps sit in the Studio's own stage bar (#stages), the way the Keyframes templates use it. The server downloads and
      reads the reference, makes a first draft, then hands it to Claude (montage-api.js), who matches every shot by meaning.
   Built on Clyp's own classes (.wrap, h1 em, .opt/.opts like Visuals, .banner, .btn) and the Keyframes page's kf* classes.
   Undo: remove this file's <script> line and clyp-montage.css from index.html. */
(function () {
  "use strict";
  var API = "/aurai/mt", info = null, owned = {}, st = null, timer = null, gen = 0;
  // shot by shot (the owner 2026-11-14): pick from suggestions per shot, approve, drag which part of a clip plays
  var sel = null, trim = null, seekTo = null, dragging = false, lastClick = null;
  // the Clips step's swap (2026-11-21): other versions per shot (server: shots.py cands), and the one being tried before it's used
  var cands = {}, pend = null, candsSig = "", lastTry = null;
  var STEPS = [["ref", "Reference"], ["plan", "Plan & spin"], ["clips", "Clips"], ["final", "Preview & export"]];
  var esc = function (s) { return String(s == null ? "" : s).replace(/[&<>"]/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]; }); };
  var $ = function (s, r) { return (r || document).querySelector(s); };
  var tick = '<svg viewBox="0 0 16 16" width="12" height="12" aria-hidden="true"><path d="M3.5 8.4l3 3 6-6.6" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/></svg>';

  function toast(t) { var el = $("#toast"); if (!el) return; el.textContent = t; el.classList.remove("hidden"); clearTimeout(el._mt); el._mt = setTimeout(function () { el.classList.add("hidden"); }, 2800); }
  function get(u) { return fetch(u, { cache: "no-store" }).then(function (r) { return r.json(); }); }
  function post(id, body) {
    return fetch(API + "/v/" + id, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) })
      .then(function (r) { return r.json().then(function (j) { if (!r.ok) throw new Error(j.error || "Couldn't send that."); return j; }); });
  }
  function load() { return get(API).then(function (j) { info = j; owned = j.videos || {}; return j; }).catch(function () { info = info || {}; }); }
  function mtRoute() { var m = location.hash.match(/^#\/mt\/([\w-]+)(?:\/(\w+))?/); return m ? { id: m[1], step: STEPS.some(function (s) { return s[0] === m[2]; }) ? m[2] : null } : null; }
  function redirect() {
    var m = location.hash.match(/^#\/p\/([\w-]+)(\/preview)?/);
    if (m && m[2]) return false;   // the Edit timeline: every shot, the text and the song fixable there (06_studio.py), never sent back here
    if (m && owned[m[1]]) { location.replace("#/mt/" + m[1]); return true; }
    return false;
  }

  // ---------------------------------------------------------------- 1. the card on Style
  function card() {
    var m = location.hash.match(/^#\/p\/([\w-]+)\/style/); if (!m || !info || !info.installed) return;
    var h3 = Array.prototype.filter.call(document.querySelectorAll("#view h3"), function (e) { return /short-form templates/i.test(e.textContent); })[0];
    var grid = h3 && h3.nextElementSibling; if (!grid || !grid.classList.contains("styleGrid") || grid.querySelector(".mtCard")) return;
    var id = m[1], s = info.sample || {};
    var c = document.createElement("div");
    c.className = "scard mtCard"; c.tabIndex = 0; c.setAttribute("role", "button");
    c.innerHTML = '<div class="art"' + (s.art ? ' style="background-image:url(' + esc(s.art) + ')"' : "") + '></div><span class="badge mtBadge">New</span>' +
      '<div class="sb"><div class="sn">Montage</div><div class="sd">Paste a montage you love. Clyp copies every cut, flash and word on its own song, with your clips.</div>' +
      '<div class="lays"><i>Paste a link</i><i>Same song, same beats</i><i>Your clips</i></div></div>';
    var go = function () {
      var stg = typeof P !== "undefined" && P && P.state && P.state.stages || {};
      var edited = ["cut", "hook", "look", "visuals", "preview"].some(function (k) { return stg[k] === "done"; });   // prep marks "faces" done on every new video: only a real edit step counts (2026-11-16)
      if (edited && !confirm("This video already has a Clyp edit. Make a montage from it instead?\n\nYour Clyp edit is kept. \"Use a different style\" on the next page brings it back.")) return;
      c.classList.add("on");
      post(id, { action: "use" }).then(function () { owned[id] = { on: true }; location.hash = "#/mt/" + id; }).catch(function (e) { c.classList.remove("on"); toast(e.message); });
    };
    if (s.video && typeof playClip === "function") { c.addEventListener("mouseenter", function () { playClip(c, s.video); }); c.addEventListener("mouseleave", function () { if (typeof stopClip === "function") stopClip(); }); }
    c.addEventListener("click", go); c.addEventListener("keydown", function (e) { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); go(); } });
    grid.insertBefore(c, grid.firstChild);
  }

  // ---------------------------------------------------------------- 2. the Montage page: which step, and the stage bar
  function busy() { return st && (st.running || (st.sent && st.sent.by === "claude" && !(st.progress && st.progress.pct >= 100))); }
  function planned() { return !!(st && st.timeline && st.timeline.shots && st.timeline.shots.length); }
  // no step in the address: where the montage is up to (still to make = Reference, a draft or your changes = Clips, the final = Preview)
  function stepNow() {
    var r = mtRoute(); if (r && r.step) return r.step;
    if (!planned() || (busy() && !st.video)) return "ref";
    return st.video && st.video.final ? "final" : "clips";
  }
  function stepStatus(k) {
    var made = !!(st.video && st.video.final);
    if (k === "ref") return st.running ? "working" : st.ref ? "done" : "ready";
    if (k === "plan") return planned() ? "done" : "next";
    if (k === "clips") return !planned() ? "next" : made || st.timeline.shots.every(function (s) { return s.ok; }) ? "done" : "ready";
    return made ? "done" : st.video ? "ready" : "next";
  }
  function stageBar() {
    var nav = $("#stages"), now = stepNow(); if (!nav) return;
    nav.classList.remove("hidden"); nav.dataset.at = "mt/" + st.id + "/" + now;
    nav.innerHTML = STEPS.map(function (s, i) {
      var k = stepStatus(s[0]);
      return '<a href="#/mt/' + esc(st.id) + "/" + s[0] + '" class="s-' + k + (s[0] === now ? " cur" : "") + '"><b>' + (k === "done" && s[0] !== now ? "✓" : i + 1) + "</b>" + esc(s[1]) + "</a>";
    }).join("");
    var pt = $("#pickTitle"); if (pt && st.title) { pt.dataset.t = st.title; pt.innerHTML = '<span class="vtm">' + esc(st.title) + "</span>"; }
    ["#nextBtn", "#skipBtn"].forEach(function (s) { var b = $(s); if (b) b.classList.add("hidden"); });
  }
  // Back and Next, at the top right of every step so they never need a scroll
  function navHtml(now) {
    var i = STEPS.findIndex(function (s) { return s[0] === now; }), prev = STEPS[i - 1], nxt = STEPS[i + 1];
    var block = nxt && !planned() ? (busy() ? "Wait for the first draft" : "Press Make first") : "";
    return '<div class="mtNav">' + (prev ? '<a class="btn quiet" href="#/mt/' + esc(st.id) + "/" + prev[0] + '">← Back</a>' : "") +
      (nxt ? (block ? '<button type="button" class="btn primary" disabled title="' + esc(block) + '">Next: ' + esc(nxt[1]) + " →</button>"
        : '<a class="btn primary" href="#/mt/' + esc(st.id) + "/" + nxt[0] + '">Next: ' + esc(nxt[1]) + " →</a>") : "") + "</div>";
  }
  function head(now, title, sub) {
    return '<div class="mtHead"><h1><span class="fr-hi kfHi mtHi" aria-hidden="true">✦</span>' + title + "</h1>" + navHtml(now) + "</div>" + (sub ? '<p class="sub mtSub">' + sub + "</p>" : "");
  }
  function progressHtml() {
    var p = st.progress || { pct: 0, notes: [] }, pct = Math.max(0, Math.min(100, p.pct || 0)), notes = (p.notes || []).slice(0, 4);
    var hd = notes[0] ? notes[0].text : st.running ? "Getting started" : "Waiting for your link";
    return '<div class="kfProgHead"><span class="kfPct">' + pct + '%</span><span class="kfNow">' + (busy() ? '<span class="kfSpin" aria-hidden="true"></span>' : "") + esc(hd) + "</span></div>" +
      '<div class="kfBar" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="' + pct + '"><i style="width:' + pct + '%"></i></div>' +
      (window.clypJob ? window.clypJob.slot(st.id) : "") +      // working / waiting / stuck / stopped + retry, and the time left (clyp-job.js)
      (notes.length > 1 ? '<ul class="kfNotes">' + notes.slice(1).map(function (n) { return "<li>" + esc(n.text) + "</li>"; }).join("") + "</ul>" : "");
  }
  function fmt(t) { t = Math.max(0, +t || 0); var m = Math.floor(t / 60), sec = t - m * 60; return m + ":" + (sec < 10 ? "0" : "") + sec.toFixed(1); }
  function noteBox(ph, extra) {
    return '<div class="kfNote mtNote"><textarea data-mt-note rows="2" placeholder="' + esc(ph) + '"></textarea>' +
      '<div class="mtRow"><button type="button" class="btn quiet sm" data-mt="note">Send to Claude</button>' + (extra || "") + "</div></div>";
  }

  // ---------------------------------------------------------------- step 1: Reference
  function stepRef() {
    var made = !!st.ref, u = st.use || {}, c = st.clips || {};
    var row = function (key, label, sub, on, can) {
      return '<label class="mtClip' + (can ? "" : " off") + '"><input type="checkbox" data-mt-use="' + key + '"' + (on && can ? " checked" : "") + (can && !busy() ? "" : " disabled") + '><span><b>' + esc(label) + "</b><em>" + esc(sub) + "</em></span></label>";
    };
    var link = '<section class="mtStep"><h3>The montage to copy</h3>' +
      '<p class="small muted">Paste its link: Instagram, TikTok, YouTube or any video link. Its song stays as it is and every cut lands on the same beat.</p>' +
      '<div class="mtPaste"><input id="mtLink" type="url" inputmode="url" autocomplete="off" spellcheck="false" placeholder="https://www.instagram.com/reel/…" value="' + esc(st.link) + '"' + (busy() ? " disabled" : "") + '>' +
      '<button type="button" class="btn quiet" data-mt="paste"' + (busy() ? " disabled" : "") + '>Paste</button></div>' +
      (st.failed && st.failed.download ? '<div class="banner bad mtBad"><div class="grow small"><b>That link didn\'t download.</b> It may be private or need a login. Check the link, or upload the video file instead.</div></div>' : "") +
      '<p class="small mtAlt">' + (made && st.file ? "Using the video you uploaded. " : "") + '<a href="#" data-mt="upref">Upload the video file instead</a><input type="file" id="mtRefFile" accept="video/*" hidden></p></section>';
    var clips = '<section class="mtStep"><h3>Clips to use</h3>' +
      '<p class="small muted">Clyp picks a clip for each shot by what it shows and how it moves. You can swap any of them on the Clips step.</p>' +
      '<div class="mtClips">' +
      row("video", "This video", c.video ? "The video you added" : "This video isn't a clip", u.video !== false, !!c.video) +
      row("uploads", "Clips you uploaded here", c.uploads ? c.uploads + " clip" + (c.uploads > 1 ? "s" : "") : "None yet", u.uploads !== false, c.uploads > 0) +
      // whose library: the client's own for a client's video, else the creator's (montage-api library()). Only clips on this Mac
      // can be measured and used; the rest are remembered on Drive.
      (c.library ? row("library", c.libraryWho ? c.libraryWho.replace(/^./, function (x) { return x.toUpperCase(); }) + "'s B-roll library" : "Your B-roll library",
        c.library + " clips, " + (c.libraryLocal || 0) + " on this Mac" + (c.library > (c.libraryLocal || 0) ? " (the rest are on Drive and get used once they're on this Mac)" : ""), !!u.library, true) : "") +
      '</div><button type="button" class="btn quiet sm" data-mt="addclips"' + (busy() ? " disabled" : "") + '>Add clips</button><input type="file" id="mtClipFiles" accept="video/*" multiple hidden></section>';
    var act = busy() ? '<div class="banner kfWait"><span class="kfSpin" aria-hidden="true"></span><div class="grow small"><b>' + (st.running ? "Working on it. " : "Claude has it. ") + "</b>" +
        (st.running ? "Downloading and reading the montage, then a first draft." : "Matching every shot with your clips by meaning, then the final video.") + "</div></div>"
      : '<div class="kfActs">' + (made ? '<button type="button" class="btn quiet" data-mt="make">Make it again from the start</button>' : '<button type="button" class="btn primary" data-mt="make">Make my montage</button>') + "</div>";
    return head("ref", "Copy a <em>montage</em>", "Paste a montage you love. Clyp keeps its song and copies every cut, flash and word on the same frames, with your own clips.") +
      (st.progress || st.running ? '<div class="kfProg card">' + progressHtml() + "</div>" : "") +
      '<div class="mtTwo">' + link + clips + "</div>" + act;
  }

  // ---------------------------------------------------------------- step 2: Plan & spin
  function stepPlan() {
    if (!planned()) return head("plan", "The <em>plan</em>") + waitHtml();
    var v = st.timeline.vibe, sp = st.spin || [], r = st.ref;
    var left = (v ? '<div class="mtVibe"><span class="mtVibeK">The vibe</span><b>' + esc(v.name || "") + "</b>" + (v.feeling ? "<p>" + esc(v.feeling) + "</p>" : "") +
        (v.music ? '<p class="small"><span class="muted">Song:</span> ' + esc(v.music) + "</p>" : "") + (v.broll ? '<p class="small"><span class="muted">Shots:</span> ' + esc(v.broll) + "</p>" : "") +
        (v.picks ? '<p class="small"><span class="muted">With your clips:</span> ' + esc(v.picks) + "</p>" : "") + "</div>" : "") +
      (r ? '<p class="small muted mtFacts">' + r.shots + " shots · " + (r.dur || 0).toFixed(1) + " s · every cut on the song's beat" + (st.canvas ? " · " + st.canvas.w + "×" + st.canvas.h + ", your footage's shape" : "") + "</p>" : "") +
      (sp.length ? '<div class="mtSpinList"><span class="mtVibeK">Our spin: ' + sp.length + " change" + (sp.length > 1 ? "s" : "") + " from the reference</span><ol>" +
        sp.slice().sort(function (a, b) { return a.at - b.at; }).map(function (x) { return '<li><span class="mtAt">' + fmt(x.at) + "</span><div><b>" + esc(x.what.charAt(0).toUpperCase() + x.what.slice(1)) + '</b><span class="small muted">' + esc(x.why.charAt(0).toUpperCase() + x.why.slice(1)) + "</span></div></li>"; }).join("") + "</ol></div>"
        : '<p class="small muted">No changes from the reference: every cut, flash and word as it is.</p>') +
      noteBox("Want a different plan? Say it in your own words: the vibe, a part, the words on screen.", '<button type="button" class="btn quiet sm" data-mt="redo">Plan it again</button>');
    var right = st.refVideo ? '<figure class="mtRefV"><video src="' + esc(st.refVideo) + '" controls playsinline preload="metadata"></video><figcaption class="small muted">The montage you pasted</figcaption></figure>' : "";
    return head("plan", "The <em>plan</em>", "What Clyp copied from the montage you pasted, and what it does differently, each with its reason.") +
      busyLine() + '<div class="mtPlan"><div class="mtCol">' + left + "</div>" + right + "</div>";
  }
  function waitHtml() {
    return busy() ? '<div class="kfProg card">' + progressHtml() + "</div>" : '<div class="card muted mtEmpty">Nothing here yet. Paste the montage on <a href="#/mt/' + esc(st.id) + '/ref">Reference</a> and press Make.</div>';
  }
  function busyLine() { return busy() ? '<div class="kfProg card mtProgSm">' + progressHtml() + "</div>" : ""; }

  // ---------------------------------------------------------------- step 3: Clips, every shot down the page like Visuals
  // the owner 2026-11-21: "just do it vertically, for each shot. i will approve or pick one that i prefer and scroll down, just the way
  // we are doing on other visual template". One card per shot: its reason, then Reference, In use, other versions and More.
  // The player on the right stays put and shows whatever was clicked last: a version, the reference, the part being chosen.
  function shotOf(i) { var tl = st && st.timeline; if (!tl) return null; for (var k = 0; k < tl.shots.length; k++) if (tl.shots[k].i === i) return tl.shots[k]; return null; }
  function pic(url, cls) { return url ? '<img class="' + cls + '" loading="lazy" src="' + esc(url) + '" alt="">' : '<span class="' + cls + ' mtNoPic"></span>'; }
  function wide() { return !!(st.canvas && st.canvas.w > st.canvas.h); }
  function secs(s) { return s.len / st.timeline.fps; }
  function stripHtml(tl) {
    var row = function (ref) {
      return '<div class="mtLane' + (ref ? " ref" : "") + '">' + tl.shots.map(function (s) {
        return '<button type="button" class="mtBlock' + (sel === s.i ? " on" : "") + (s.ok && !ref ? " ok" : "") + '" style="flex:' + s.len + ' 0 0" data-mt-shot="' + s.i + '" title="' +
          esc((ref ? "The montage you pasted, shot " : "Shot ") + s.i + (s.role ? " · " + s.role : "") + (ref ? "" : " · " + (s.clip ? s.clip.what : ""))) + '">' +
          pic(ref ? s.ref : s.thumb, "mtBPic") + (ref ? "" : '<span class="mtBN">' + s.i + (s.ok ? " " + tick : "") + "</span>") +
          (!ref ? '<i class="mtEdge l"></i><i class="mtEdge r"></i>' : "") + "</button>";
      }).join("") + "</div>";
    };
    return '<div class="mtStrip"><div class="mtLaneK small muted"><span>Reference</span><span>Yours</span></div><div class="mtTimeline">' + row(true) + row(false) + "</div></div>";
  }
  function tile(s, o, k, now) {
    var on = now ? !(pend && pend.slot === s.i) : pend && pend.slot === s.i && pend.clip === o.clip.id;
    var lab = now ? (o.by === "you" ? "Your pick" : "In use") : o.was ? "Before" : o.by === "library" ? "From your library" : o.by && o.by !== "pool" && o.by !== "numbers" ? "Claude's idea" : "Option " + k;
    return '<div class="opt mtT' + (wide() ? " wide" : "") + (on ? " on" : "") + '" role="button" tabindex="0" data-mt-slot="' + s.i + '"' + (now ? ' data-mt-now="1"' : ' data-mt-try="' + esc(o.clip.id) + '" data-mt-in="' + o.in + '"') +
      ' title="' + esc(o.why) + (now ? "\n\nClick to watch it in your montage" : "\n\nClick to watch it, double-click to use it") + '">' + pic(o.thumb, "om") + '<span class="pick">' + esc(lab) + "</span>" +
      '<div class="ol">' + esc(o.why || (o.clip && o.clip.what) || "") + "</div>" +
      (!now && o.used && o.used.length ? '<span class="mtUsed small">Also in shot ' + o.used.slice(0, 3).join(", ") + "</span>" : "") + "</div>";
  }
  var folds = {};      // which cards have "Tell Claude" open
  function cardHtml(s) {
    var fps = st.timeline.fps, C = cands[s.i], opts = (C && C.list) || [];
    var h = '<section class="mtShotC card' + (sel === s.i ? " cur" : "") + (s.ok ? " ok" : "") + '" data-mt-card="' + s.i + '" id="mtc-' + s.i + '">' +
      '<div class="mtCHead"><b class="mtCNum">Shot ' + s.i + "</b>" + (s.role ? '<span class="mtRole">' + esc(s.role) + "</span>" : "") +
      '<span class="small muted">' + fmt(s.a / fps) + " · " + secs(s).toFixed(2) + " s</span><span class=\"grow\"></span>" +
      '<button type="button" class="btn quiet sm" data-mt="trim" data-mt-slot="' + s.i + '">Choose the part</button>' +
      '<button type="button" class="btn ' + (s.ok ? "quiet" : "primary") + ' sm" data-mt="okshot" data-mt-slot="' + s.i + '">' + (s.ok ? "Approved " + tick : "Approve") + "</button></div>" +
      '<p class="mtWhy small"><b>' + (s.by === "you" ? "You picked: " : "Why this clip: ") + "</b>" + esc(s.why || (s.clip && s.clip.what) || "") + "</p>";
    if (trim && trim.i === s.i) h += trimHtml(s);
    else {
      h += '<div class="opts mtVers">' +
        '<div class="opt mtT mtRefT' + (wide() ? " wide" : "") + '" role="button" tabindex="0" data-mt-ref="' + s.i + '" title="This shot in the montage you pasted. Click to watch it.">' + pic(s.ref, "om") + '<span class="pick">Reference</span><div class="ol">The montage you pasted</div></div>' +
        tile(s, { clip: s.clip || {}, in: s.in, why: s.why, thumb: s.thumb, by: s.by }, 0, true) +
        opts.map(function (o, k) { return tile(s, o, k + 1, false); }).join("") +
        (!C || C.loading ? '<div class="opt mtT mtWaitT' + (wide() ? " wide" : "") + '"><div class="om mtNoPic"><span class="kfSpin" aria-hidden="true"></span></div><div class="ol">Finding other versions…</div></div>' : "") +
        (C && C.err ? '<div class="opt mtT mtWaitT' + (wide() ? " wide" : "") + '"><div class="om mtNoPic"></div><div class="ol">' + esc(C.err) + "</div></div>" : "") +
        '<div class="opt mtT mtMoreT' + (wide() ? " wide" : "") + '" role="button" tabindex="0" data-mt-more="' + s.i + '" title="Pick any of your clips or your B-roll library for this shot">' +
        '<div class="om mtPlus"><b>+</b><span>More</span></div><span class="pick">More</span><div class="ol">All your clips and your B-roll library</div></div>' +
        "</div>";
      if (pend && pend.slot === s.i) h += '<div class="mtUse"><button type="button" class="btn primary sm" data-mt="use">Use this for shot ' + s.i + '</button><button type="button" class="btn quiet sm" data-mt="keep">Keep the one in use</button>' +
        '<span class="small muted">' + (pend.was ? "The clip it had before: " : pend.by && pend.by !== "pool" && pend.by !== "numbers" ? "Claude's reason: " : "It shows: ") + esc(pend.why) + "</span></div>";
    }
    h += '<details class="mtFold"' + (folds[s.i] ? " open" : "") + ' data-mt-fold="' + s.i + '"><summary class="small">None of these? Tell Claude what shot ' + s.i + " needs</summary>" +
      '<div class="kfNote mtNote"><textarea data-mt-note rows="2" placeholder="Say it in your own words: what this shot should show."></textarea>' +
      '<div class="mtRow"><button type="button" class="btn quiet sm" data-mt="note" data-mt-slot="' + s.i + '">Send to Claude</button></div></div></details>';
    return h + "</section>";
  }
  function stepClips() {
    if (!planned()) return head("clips", "Your <em>clips</em>") + waitHtml();
    var tl = st.timeline;
    return head("clips", "Your <em>clips</em>, shot by shot", "Every shot, top to bottom. Click any picture to watch it on the right, use a version you prefer, or press More to pick from all your clips. Approve and scroll on.") +
      busyLine() + stripHtml(tl) +
      '<div class="mtClipGrid' + (wide() ? " wide" : "") + '"><div class="mtCards">' + tl.shots.map(cardHtml).join("") + '</div><div class="mtSideSlot"></div></div>';
  }
  // "Choose the part": a filmstrip with the part as a box; dragging it shows that part live in the player on the right
  function trimHtml(s) {
    var len = secs(s), dur = trim.dur || (s.clip && s.clip.dur) || len;
    var L = Math.max(0, Math.min(trim.in, dur - len)) / dur * 100, W = len / dur * 100;
    return '<div class="mtTrim"><p class="small muted">Drag the box to the part you want. The player on the right shows it as you move. It stays ' + len.toFixed(2) + " s, the reference's cut, so the beat stays on.</p>" +
      '<div class="mtTrack" style="' + (trim.strip ? "background-image:url(" + esc(trim.strip) + ")" : "") + '">' +
      (trim.video ? "" : '<span class="mtTrackWait small muted">Loading the clip…</span>') +
      '<div class="mtWin" style="left:' + L + "%;width:" + W + '%"><i class="mtH l" data-mt-h="l"></i><i class="mtH r" data-mt-h="r"></i></div></div>' +
      '<p class="small muted mtTrimT">Plays ' + fmt(trim.in) + " to " + fmt(trim.in + len) + " of " + fmt(dur) + " · ← → moves one frame</p>" +
      '<div class="mtRow"><button type="button" class="btn primary sm" data-mt="trimuse">Use this part</button><button type="button" class="btn quiet sm" data-mt="trimclose">Cancel</button></div></div>';
  }
  function repaintCard(i) {
    var el = document.querySelector('[data-mt-card="' + i + '"]'), s = shotOf(i); if (!el || !s) return;
    var row = el.querySelector(".mtVers"), left = row ? row.scrollLeft : 0, ta = el.querySelector("[data-mt-note]"), txt = ta ? ta.value : "";
    var tmp = document.createElement("div"); tmp.innerHTML = cardHtml(s); var nu = tmp.firstChild;
    el.replaceWith(nu);
    var row2 = nu.querySelector(".mtVers"); if (row2) row2.scrollLeft = left;
    var ta2 = nu.querySelector("[data-mt-note]"); if (ta2 && txt) ta2.value = txt;
    if (seen) seen.observe(nu);
  }
  // the other versions for a shot: Claude's ideas first, then the rest of the clips of the montage's shape (shots.py cands).
  // Loaded when the card scrolls into view, a few at a time, never all 31 at once.
  var seen = null, candsQ = [], candsOn = 0;
  function candsSigNow() { return JSON.stringify(st.timeline.shots.map(function (s) { return [s.clip && s.clip.id, s.in]; })); }
  function loadCands(i) {
    var r = mtRoute(); if (!r || !planned()) return;
    var sig = candsSigNow(); if (sig !== candsSig) { cands = {}; candsSig = sig; }
    if (cands[i] || st.running) return;
    cands[i] = { loading: true }; candsQ.push(i); pump();
  }
  function pump() {
    var r = mtRoute(); if (!r) return;
    while (candsOn < 3 && candsQ.length) {
      var i = candsQ.shift(); candsOn++;
      (function (i, sig) {
        post(r.id, { action: "cands", slot: i }).then(function (j) { if (sig === candsSig) { cands[i] = { list: j.cands }; repaintCard(i); } })
          .catch(function (e) { if (sig === candsSig) { cands[i] = { err: e.message, list: null }; repaintCard(i); } })
          .then(function () { candsOn--; pump(); });
      })(i, candsSig);
    }
  }
  function watchCards(view) {
    if (seen) seen.disconnect();
    if (!("IntersectionObserver" in window)) { (st.timeline.shots || []).forEach(function (s) { loadCands(s.i); }); return; }
    seen = new IntersectionObserver(function (es) { es.forEach(function (e) { if (e.isIntersecting) loadCands(+e.target.dataset.mtCard); }); }, { rootMargin: "300px 0px" });
    view.querySelectorAll("[data-mt-card]").forEach(function (c) { seen.observe(c); });
  }

  // ---------------------------------------------------------------- the player on the right (one element, kept across redraws)
  var side = null;
  function sideEl() {
    if (side) return side;
    var el = document.createElement("div"); el.className = "mtSide";
    el.innerHTML = '<p class="small mtSideK"></p><div class="mtSideBox"><img class="mtSidePic" alt=""><video class="mtSideMain" controls playsinline preload="metadata"></video>' +
      '<video class="mtSideClip" muted playsinline preload="auto"></video></div>';
    side = { el: el, k: el.querySelector(".mtSideK"), box: el.querySelector(".mtSideBox"), img: el.querySelector(".mtSidePic"), main: el.querySelector(".mtSideMain"), clip: el.querySelector(".mtSideClip"), mode: "montage", a: 0, b: 0, live: false };
    var c = side.clip;
    c.addEventListener("loadeddata", function () { c.classList.add("ready"); });
    c.addEventListener("timeupdate", function () { if (side.mode === "clip" && !side.live && (c.currentTime >= side.b || c.currentTime < side.a - 0.3)) { c.currentTime = side.a; } });
    side.main.addEventListener("timeupdate", function () { var m = side.main; if (side.stopAt && m.currentTime >= side.stopAt) { side.stopAt = 0; m.pause(); } });
    return side;
  }
  function sideLabel(t) { var S = sideEl(); S.k.innerHTML = t; }
  // your montage at a shot: plays that shot once and stops on it
  function sideMontage(i, play) {
    var S = sideEl(), s = shotOf(i); S.mode = "montage"; S.live = false; S.box.classList.remove("clip");
    S.clip.pause();
    if (!st.video) { sideLabel("No video yet"); return; }
    var url = st.video.url; if (S.main.dataset.src !== url) { S.main.dataset.src = url; S.main.src = url; }
    sideLabel(st.updating ? '<span class="kfSpin" aria-hidden="true"></span> Updating the preview' : s ? "Your montage at shot " + s.i : "Your montage");
    if (!s) return;
    var go = function () { S.main.currentTime = s.a / st.timeline.fps + 0.01; if (play) { S.stopAt = s.b / st.timeline.fps - 0.02; S.main.play().catch(function () {}); } };
    if (S.main.readyState > 0) go(); else S.main.addEventListener("loadedmetadata", go, { once: true });
  }
  // a clip (a version, the reference, the part being chosen): its part on a loop, in the montage's frame
  function sideClip(url, still, a, b, label) {
    var S = sideEl(); S.mode = "clip"; S.a = a; S.b = b; S.live = false; S.box.classList.add("clip");
    S.main.pause(); sideLabel(esc(label));
    S.img.src = still || ""; S.img.style.visibility = still ? "visible" : "hidden";
    if (!url) { S.clip.classList.remove("ready"); S.clip.removeAttribute("src"); S.clip.dataset.src = ""; return; }
    if (S.clip.dataset.src !== url) { S.clip.classList.remove("ready"); S.clip.dataset.src = url; S.clip.src = url; }
    var go = function () { S.clip.currentTime = a; S.clip.play().catch(function () {}); };
    if (S.clip.readyState > 0) go(); else S.clip.addEventListener("loadedmetadata", go, { once: true });
  }
  // live: while the part is being dragged, the clip follows the box frame by frame; let go and it loops the part
  function sideSeek(a, b) {
    var S = sideEl(); if (S.mode !== "clip") return;
    S.a = a; S.b = b; S.live = true; S.clip.pause();
    try { S.clip.currentTime = a; } catch (x) {}
  }
  function sideLoop() { var S = sideEl(); if (S.mode !== "clip") return; S.live = false; try { S.clip.currentTime = S.a; } catch (x) {} S.clip.play().catch(function () {}); }
  function placeSide(view) {
    var slot = view.querySelector(".mtSideSlot"); if (!slot) return;
    var S = sideEl(); S.box.style.aspectRatio = st.canvas ? st.canvas.w + "/" + st.canvas.h : "9/16";
    slot.replaceWith(S.el);
    if (S.mode === "montage") sideMontage(sel, false);
  }

  // ---------------------------------------------------------------- More: any of this montage's clips, or the B-roll library
  // the owner 2026-11-21: "put 'more' option just the way we do with motion animation. if we dont like claude's suggestion we can
  // click more and pick the ones we want to use from the library". The B-roll picker's look (libWrap, libGrid, libCard).
  // Only clips of the montage's shape are listed, so the frame never mixes wide and upright.
  var poolCache = null, libCache = null;
  function openMore(i) {
    var s = shotOf(i), r = mtRoute(); if (!s || !r) return;
    var old = $(".libWrap"); if (old) old.remove();
    var len = secs(s), shape = wide() ? "wide" : st.canvas && st.canvas.w === st.canvas.h ? "square" : "upright";
    var all = [], folder = "", q = "", pickd = null, busyAdd = false, who = "Your";
    var wrap = document.createElement("div"); wrap.className = "libWrap mtMore";
    wrap.innerHTML = '<div class="libBox" role="dialog" aria-modal="true" aria-label="Pick a clip for shot ' + s.i + '">' +
      '<div class="libHead"><div><h2>Pick a clip for <em>shot ' + s.i + "</em></h2>" +
      '<div class="small muted">' + fmt(s.a / st.timeline.fps) + " · " + len.toFixed(2) + " s" + (s.role ? " · " + esc(s.role) : "") + " · only " + shape + " clips, the montage's shape</div></div>" +
      '<button class="libX" type="button" aria-label="Close">×</button></div>' +
      '<div class="libTools"><input class="libSearch" type="search" placeholder="Search: skyline, street, night, walking…" aria-label="Search the clips"><div class="libChips" role="group" aria-label="Where from"></div></div>' +
      '<div class="small muted libStatus">Loading your clips…</div><div class="libGrid' + (wide() ? " wide" : "") + '"></div>' +
      '<div class="libFoot"><div class="libPicked small">Pick a clip. Hover to watch it.</div><div class="small dim">A clip from your library is added to this montage\'s clips first.</div>' +
      '<button type="button" class="btn primary" disabled>Use for shot ' + s.i + "</button></div></div>";
    document.body.appendChild(wrap);
    var box = wrap.querySelector(".libBox"), grid = wrap.querySelector(".libGrid"), chips = wrap.querySelector(".libChips"), status = wrap.querySelector(".libStatus");
    var search = wrap.querySelector(".libSearch"), useBtn = wrap.querySelector(".libFoot .btn"), pickName = wrap.querySelector(".libPicked");
    var close = function () { if (busyAdd) return; wrap.remove(); removeEventListener("keydown", onKey, true); };
    var onKey = function (e) { if (e.key === "Escape") { e.stopPropagation(); close(); } };
    addEventListener("keydown", onKey, true);
    wrap.addEventListener("click", function (e) { if (e.target === wrap) close(); });
    wrap.querySelector(".libX").addEventListener("click", close);
    search.addEventListener("input", function () { q = search.value.trim().toLowerCase(); paint(); });
    var lenTxt = function (d) { return d ? (d >= 60 ? Math.floor(d / 60) + ":" + String(Math.round(d % 60)).padStart(2, "0") : Math.round(d) + "s") : ""; };
    function cardEl(it) {
      var c = document.createElement("button"); c.type = "button"; c.className = "libCard" + (pickd === it ? " on" : ""); c.title = it.what;
      c.innerHTML = '<div class="libThumb">' + (it.thumb ? '<img src="' + esc(it.thumb) + '" alt="" loading="lazy" style="object-fit:cover" onerror="this.style.visibility=\'hidden\'">' : "") +
        (it.dur ? '<span class="brLen">' + lenTxt(it.dur) + "</span>" : "") + (it.drive ? '<span class="brDrive" title="On Drive: it comes to this Mac when you use it">Drive</span>' : "") + (it.crop ? '<span class="brCrop" title="Another shape: it is cropped to fill this edit\'s frame, on its action">Cropped to fit</span>' : "") +
        (it.used && it.used.length ? '<span class="brTakesN" title="Already in these shots">In shot ' + it.used.slice(0, 3).join(", ") + "</span>" : "") + "</div>" +
        '<div class="libName">' + esc(it.what) + '</div><div class="libAbout">' + esc((it.src === "pool" ? "This montage's clips" : "Your B-roll library") + (it.tags && it.tags.length ? " · " + it.tags.slice(0, 4).join(" · ") : "")) + "</div>";
      var t = c.querySelector(".libThumb");
      var play = function () {
        if (t.querySelector("video")) return;
        var go = function (url) {
          if (!url || t.querySelector("video") || !c.isConnected) return;
          var v = document.createElement("video"); v.className = "libLive"; v.muted = true; v.loop = true; v.autoplay = true; v.playsInline = true; v.src = url;
          v.oncanplay = function () { v.classList.add("on"); }; v.onerror = function () { v.remove(); }; t.appendChild(v);
        };
        if (it.play) go(it.play);
        else if (it.src === "pool") { if (!it.peek) it.peek = post(r.id, { action: "peek", clip: it.id }).then(function (j) { it.play = j.video; return j.video; }).catch(function () { it.peek = null; }); it.peek.then(function (u) { if (c.matches(":hover") || c.classList.contains("on")) go(u); }); }
      };
      var stop = function () { if (c.classList.contains("on")) return; var v = t.querySelector("video"); if (v) v.remove(); };
      c.addEventListener("mouseenter", play); c.addEventListener("mouseleave", stop); c.addEventListener("focus", play);
      c.addEventListener("click", function () {
        pickd = it; grid.querySelectorAll(".libCard").forEach(function (x) { x.classList.toggle("on", x === c); if (x !== c) { var v = x.querySelector("video"); if (v) v.remove(); } });
        play(); pickName.innerHTML = "<b>" + esc(it.what) + "</b>"; useBtn.disabled = false;
        // the player on the right shows it too, in the montage's frame
        if (it.src === "pool") { var go = function (u) { if (pickd === it) sideClip(u, it.thumb, Math.max(0, ((it.dur || len) - len) / 2), Math.max(0, ((it.dur || len) - len) / 2) + len, "Shot " + s.i + ": " + it.what); }; if (it.play) go(it.play); else if (it.peek) it.peek.then(go); }
        else sideClip(it.play, it.thumb, 0, Math.min(len, 5), "Shot " + s.i + ": " + it.what);
      });
      c.addEventListener("dblclick", function () { pickd = it; use(); });
      return c;
    }
    function paintChips() {
      var n = {}, pool = 0, lib = 0;
      all.forEach(function (it) { if (it.src === "pool") pool++; else { lib++; if (it.folder) n[it.folder] = (n[it.folder] || 0) + 1; } });
      var list = [["", "All", all.length], ["@pool", "This montage's clips", pool]];
      if (lib) list.push(["@lib", who + " B-roll library", lib]);
      Object.keys(n).sort(function (a, b) { return n[b] - n[a]; }).slice(0, 12).forEach(function (f) { list.push([f, f, n[f]]); });
      chips.innerHTML = list.map(function (x) { return '<button type="button" class="libChip' + (x[0] === folder ? " on" : "") + '" aria-pressed="' + (x[0] === folder) + '" data-f="' + esc(x[0]) + '">' + esc(x[1]) + "<span>" + x[2] + "</span></button>"; }).join("");
      chips.querySelectorAll(".libChip").forEach(function (b) { b.addEventListener("click", function () { folder = b.dataset.f; paintChips(); paint(); }); });
    }
    function paint() {
      var words = q.split(/\s+/).filter(Boolean);
      var show = all.filter(function (it) {
        if (folder === "@pool" && it.src !== "pool") return false;
        if (folder === "@lib" && it.src === "pool") return false;
        if (folder && folder[0] !== "@" && (it.src === "pool" || it.folder !== folder)) return false;
        var hay = (it.what + " " + (it.tags || []).join(" ") + " " + (it.folder || "")).toLowerCase();
        return words.every(function (w) { return hay.indexOf(w) >= 0; });
      });
      grid.innerHTML = ""; show.slice(0, 240).forEach(function (it) { grid.appendChild(cardEl(it)); });
      if (!show.length) grid.innerHTML = '<div class="muted libEmpty">' + (all.length ? "No clip matches that. Try other words." : "No " + shape + " clips yet.") + "</div>";
      status.textContent = show.length + " of " + all.length + " " + shape + " clips" + (show.length > 240 ? " (the first 240 shown: search to narrow it)" : "");
    }
    function use() {
      var it = pickd; if (!it || busyAdd) return;
      if (it.src === "pool") {
        close(); var t0 = Math.max(0, ((it.dur || len) - len) / 2); seekTo = s.a / st.timeline.fps; pend = null; trim = null; sel = s.i; if (side) side.mode = "montage";
        send({ action: "pick", slot: s.i, clip: it.id, in: Math.round(t0 * 1000) / 1000 }, "Using that clip for shot " + s.i + ". Updating the preview.");
        return;
      }
      busyAdd = true; useBtn.disabled = true; useBtn.textContent = it.drive ? "Getting it from Drive…" : "Adding it to your clips…";
      fetch("/api/projects/" + encodeURIComponent(r.id) + "/broll-pick", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ clip: it.id }) })
        .then(function (x) { return x.json().then(function (j) { if (!x.ok) throw new Error(j.error || "That clip didn't come through."); return j; }); })
        .then(function (j) {
          useBtn.textContent = "Measuring it…";
          return post(r.id, { action: "add", slot: s.i, file: String(j.src || "").split("/").pop(), what: it.what });
        })
        .then(function (j) {
          busyAdd = false; close(); toast("Added to your clips and used for shot " + s.i + ". Updating the preview.");
          poolCache = null; seekTo = s.a / st.timeline.fps; pend = null; trim = null; sel = s.i; if (side) side.mode = "montage";
          st = j; var v = $("#view"); v.dataset.mtk = ""; draw(v, true);
        })
        .catch(function (e) { busyAdd = false; useBtn.disabled = false; useBtn.textContent = "Use for shot " + s.i; toast(e.message); status.textContent = e.message; });
    }
    useBtn.addEventListener("click", use);
    search.focus();
    // the montage's own clips and the B-roll library, every shape (the owner 2026-11-29: "Yes, crop to fit"): another shape is marked
    // "Cropped to fit" and fills the frame, cropped on its action; the montage's own shape is listed first
    var want = function (w, h) { if (!w || !h) return true; var o = w > h * 1.05 ? "wide" : h > w * 1.05 ? "upright" : "square"; return o === shape; };
    var pp = poolCache ? Promise.resolve(poolCache) : post(r.id, { action: "pool" }).then(function (j) { poolCache = j; return j; });
    var lp = libCache ? Promise.resolve(libCache) : fetch("/api/projects/" + encodeURIComponent(r.id) + "/broll-library", { cache: "no-store" }).then(function (x) { return x.ok ? x.json() : { clips: [] }; }).then(function (j) { libCache = j; return j; }).catch(function () { return { clips: [] }; });
    Promise.all([pp.catch(function (e) { return { clips: [], err: e.message }; }), lp]).then(function (res) {
      var P = res[0], L = res[1], base = "/api/projects/" + encodeURIComponent(r.id) + "/broll-library";
      if (L.who) { who = L.who + (/s$/i.test(L.who) ? "'" : "'s"); }
      // a montage clip copied from the library is named after its library id ("s14b726ba318_city_..."): it gets the library's
      // written description, and the library doesn't list it a second time
      var libBy = {}, inPool = {};
      (L.clips || []).forEach(function (c) { libBy[c.id] = c; (c.takes || []).forEach(function (t) { if (t && t.id && !libBy[t.id]) libBy[t.id] = { id: c.id, what: t.what || c.what, tags: c.tags, folder: c.folder }; }); });
      (P.clips || []).forEach(function (c) {
        var m = /^(s[0-9a-f]{11})/.exec(String(c.what || "")), lc = m && libBy[m[1]];
        if (lc) inPool[lc.id] = 1;
        all.push({ src: "pool", id: c.clip, what: lc && lc.what || c.what || c.clip, tags: lc && lc.tags || c.tags || [], dur: c.dur, used: c.used || [], folder: c.folder || lc && lc.folder || "", thumb: c.thumb, crop: !!c.crop });
      });
      (L.clips || []).forEach(function (c) {
        if (inPool[c.id]) return;
        all.push({ src: "lib", id: c.id, what: c.what || c.id, tags: c.tags || [], dur: c.duration, folder: c.folder || "", drive: !!c.onDrive, crop: !!c.crop || !want(c.w, c.h),
          thumb: base + "/thumb/" + encodeURIComponent(c.id), play: base + "/play/" + encodeURIComponent(c.id) });
      });
      paintChips(); paint();
      if (P.err) status.textContent = P.err;
    });
  }

  // ---------------------------------------------------------------- step 4: Preview & export
  function stepFinal() {
    if (!st.video) return head("final", "Preview &amp; <em>export</em>") + waitHtml();
    var ratio = st.video.w && st.video.h ? st.video.w + "/" + st.video.h : "9/16";
    var what = st.video.final ? "Your montage, rendered at full size." : st.video.preview ? "A quick preview with your swaps. When every shot looks right, make the final." : busy() ? "A first draft by numbers. Claude is picking each clip by meaning and checking every cut; the final replaces this." : "A first draft. Swap shots on Clips, or send a note to Claude.";
    var side = '<div class="kfSide mtFinSide"><p>' + esc(what) + "</p>" +
      (st.check && !st.video.preview ? (st.check.ok ? '<p class="small mtOk"><span class="kfOk">' + tick + "</span> Every cut, the music and the text checked</p>" : '<p class="small mtWarn">Still fixing: ' + esc(st.check.fails[0] || "") + "</p>") : "") +
      (st.video.preview || (!st.video.final && !busy()) ? '<button type="button" class="btn primary" data-mt="approve">Looks good: make the final</button>' : "") +
      (st.video.final ? '<a class="btn primary" href="' + esc(st.video.url.split("?")[0]) + '" download="montage.mp4">Download video</a>' : "") +
      (st.video.final && st.edit ? '<a class="btn quiet" href="' + esc(st.edit) + '">Edit on the timeline</a><p class="small muted">Slide shots, move or change the words, set the song\'s volume.</p>' : "") +
      noteBox("Anything to change? A shot, a clip, the words on screen.") + "</div>";
    return head("final", st.video.final ? "Your <em>montage</em>" : "Preview &amp; <em>export</em>") + busyLine() +
      '<div class="mtTabs seg" role="tablist"><button type="button" class="on" data-mt-tab="edit">Your video</button>' + (st.sideBySide ? '<button type="button" data-mt-tab="sbs">Side by side with the reference</button>' : "") + "</div>" +
      '<div class="mtVideo"><video class="mtPlayer mtBig" src="' + esc(st.video.url) + '" data-edit="' + esc(st.video.url) + '" data-sbs="' + esc(st.sideBySide || "") + '" data-ratio="' + ratio + '" style="aspect-ratio:' + ratio + '" controls playsinline preload="metadata"></video>' + side + "</div>";
  }

  // ---------------------------------------------------------------- drawing
  // A full draw happens when the montage itself changes (a pick, an approve, a new preview). Trying a version, choosing the part
  // and the other versions arriving only repaint their own card, so the page never jumps while you scroll.
  function redraw() { var v = $("#view"); if (v) { v.dataset.mtk = ""; draw(v, true); } }
  function draw(view, force) {
    var r = mtRoute(); if (!r || !st || st.id !== r.id) return;
    if (!st.on) { view.innerHTML = '<div class="wrap"><p class="muted">This video isn\'t a montage. <a href="#/p/' + esc(r.id) + '/style">Pick a style</a></p></div>'; return; }
    var now = stepNow();
    if (now === "clips" && planned() && (sel == null || !shotOf(sel))) sel = st.timeline.shots[0].i;
    var a = document.activeElement;
    var playing = now !== "clips" && view.querySelector(".mtPlayer, .mtRefV video"); playing = playing && !playing.paused;
    var key = JSON.stringify([now, st.link, st.use, st.clips, st.running, st.sent, st.failed, st.video && st.video.url, st.sideBySide, st.check && st.check.ok, st.ref && st.ref.shots, st.timeline, st.spin, st.updating, busy()]);
    if (dragging || view.dataset.mtk === key || (!force && ((a && view.contains(a) && (a.tagName === "TEXTAREA" || a.tagName === "INPUT") && a.value) || (playing && seekTo == null)))) {
      var pb = view.querySelector(".kfProg"); if (pb) pb.innerHTML = progressHtml(); return;
    }
    view.dataset.k = "mt/" + st.id; view.dataset.mtk = key;
    var sp = view; while (sp && sp !== document.body && !(sp.scrollHeight > sp.clientHeight && /(auto|scroll)/.test(getComputedStyle(sp).overflowY))) sp = sp.parentElement;
    sp = sp && sp !== document.body ? sp : (document.scrollingElement || document.documentElement);
    var same = view.dataset.mtStep === now, keepTop = same ? sp.scrollTop : 0;
    var tlEl = view.querySelector(".mtTimeline"), keepLeft = tlEl ? tlEl.scrollLeft : 0;
    var rows = {}; view.querySelectorAll("[data-mt-card]").forEach(function (c) { var o = c.querySelector(".mtVers"); if (o) rows[c.dataset.mtCard] = o.scrollLeft; });
    var notes = {}; view.querySelectorAll("[data-mt-card] [data-mt-note]").forEach(function (t) { if (t.value) notes[t.closest("[data-mt-card]").dataset.mtCard] = t.value; });
    stageBar();
    if (side && side.el.parentNode) side.el.parentNode.removeChild(side.el);    // kept, and put back after the draw
    var body = now === "ref" ? stepRef() : now === "plan" ? stepPlan() : now === "clips" ? stepClips() : stepFinal();
    view.innerHTML = '<div class="wrap kfWrap mtWrap mtS-' + now + '">' + body + '<p class="kfFoot small muted">Montage template · <a href="#" data-mt="leave">Use a different style</a></p></div>';
    view.dataset.mtStep = now;
    var tl2 = view.querySelector(".mtTimeline"); if (tl2) { tl2.scrollLeft = keepLeft; if (!same) { var on = tl2.querySelector(".mtLane:not(.ref) .mtBlock.on"); if (on) tl2.scrollLeft = Math.max(0, on.offsetLeft - tl2.clientWidth / 2); } }
    Object.keys(rows).forEach(function (i) { var o = view.querySelector('[data-mt-card="' + i + '"] .mtVers'); if (o) o.scrollLeft = rows[i]; });
    Object.keys(notes).forEach(function (i) { var t = view.querySelector('[data-mt-card="' + i + '"] [data-mt-note]'); if (t) t.value = notes[i]; });
    sp.scrollTop = keepTop;
    if (now === "clips" && planned()) {
      placeSide(view); watchCards(view);
      if (seekTo != null && !st.updating) { seekTo = null; sideMontage(sel, true); }
    }
  }

  function refresh(view, force) {
    var r = mtRoute(); if (!r) return;
    var my = ++gen;
    get(API + "/v/" + r.id).then(function (j) {
      if (my !== gen || !mtRoute() || mtRoute().id !== r.id) return;
      if (force) view.dataset.mtk = "";
      var was = st && st.updating; st = j; draw(view, force);
      // the preview finished updating: the player shows the shot that was just changed
      if (was && !st.updating && stepNow() === "clips" && side && side.mode === "montage") sideMontage(sel, true);
    }).catch(function () { view.innerHTML = '<div class="wrap"><div class="banner bad"><div class="grow small"><b>Couldn\'t read this video. </b>Reload the page.</div></div></div>'; });
  }

  window.clypMontage = function (view) {
    clearInterval(timer);
    view.dataset.k = ""; view.dataset.mtk = ""; view.dataset.mtStep = ""; view.innerHTML = '<div class="wrap"><p class="muted">Loading…</p></div>';
    sel = null; trim = null; pend = null; cands = {}; candsSig = ""; candsQ = []; poolCache = null; libCache = null; folds = {};
    if (side) { side.mode = "montage"; side.main.removeAttribute("src"); side.main.dataset.src = ""; }
    refresh(view, true);
    timer = setInterval(function () { if (mtRoute()) refresh(view); else clearInterval(timer); }, 3000);
  };

  function upload(id, files) {
    return files.reduce(function (p, f) {
      return p.then(function (done) {
        return fetch("/api/projects/" + encodeURIComponent(id) + "/upload?name=" + encodeURIComponent(f.name), { method: "POST", body: f })
          .then(function (r) { return r.json().then(function (j) { if (!r.ok) throw new Error(j.error || "upload failed"); done.push(j); return done; }); });
      });
    }, Promise.resolve([]));
  }
  function send(body, msg) {
    var r = mtRoute(), view = $("#view"); if (!r) return Promise.resolve();
    return post(r.id, body).then(function (j) { if (msg) toast(msg); st = j; view.dataset.mtk = ""; draw(view, true); return j; }).catch(function (e) { toast(e.message); });
  }
  // the shot being worked on: its card is marked, its strip block lit, the player shows it
  function setSel(i) {
    var was = sel; sel = i;
    document.querySelectorAll(".mtLane:not(.ref) .mtBlock").forEach(function (b) { b.classList.toggle("on", +b.dataset.mtShot === i); });
    document.querySelectorAll(".mtLane.ref .mtBlock").forEach(function (b) { b.classList.toggle("on", +b.dataset.mtShot === i); });
    document.querySelectorAll("[data-mt-card]").forEach(function (c) { c.classList.toggle("cur", +c.dataset.mtCard === i); });
    return was;
  }
  // a click on the strip jumps to that shot's card
  function jumpTo(i) {
    var was = setSel(i);
    if (trim && trim.i !== i) { var t0 = trim.i; trim = null; repaintCard(t0); }
    if (pend && pend.slot !== i) { var p0 = pend.slot; pend = null; repaintCard(p0); }
    var c = document.getElementById("mtc-" + i); if (c) c.scrollIntoView({ behavior: "smooth", block: "start" });
    sideMontage(i, true); proxyFor(i);
    return was;
  }
  function slotOf(el) { var c = el.closest("[data-mt-slot]") || el.closest("[data-mt-card]"); return c ? +(c.dataset.mtSlot || c.dataset.mtCard) : sel; }

  document.addEventListener("click", function (e) {
    var b = e.target.closest("[data-mt]"); if (!b || !st || !mtRoute()) return;
    e.preventDefault();
    var act = b.dataset.mt, r = mtRoute();
    if (act === "paste") {
      if (!navigator.clipboard || !navigator.clipboard.readText) { $("#mtLink").focus(); toast("Press ⌘V to paste the link."); return; }
      navigator.clipboard.readText().then(function (t) { $("#mtLink").value = (t || "").trim(); $("#mtLink").focus(); }).catch(function () { $("#mtLink").focus(); toast("Press ⌘V to paste the link."); });
      return;
    }
    if (act === "make") {
      var link = ($("#mtLink") || {}).value || "";
      if (!/^https?:\/\/\S+\.\S+/i.test(link.trim())) { toast("Paste the link to the montage first."); $("#mtLink").focus(); return; }
      if (st.ref && !confirm("Make the whole montage again from the start?\n\nIt plans every shot again, so the clips you swapped are replaced.")) return;
      b.disabled = true; send({ action: "make", link: link.trim() }, "Got it. Downloading the montage."); return;
    }
    if (act === "upref") { $("#mtRefFile").click(); return; }
    if (act === "addclips") { $("#mtClipFiles").click(); return; }
    if (act === "note") {
      var t = (b.closest(".mtNote") && b.closest(".mtNote").querySelector("[data-mt-note]") || {}).value || "";
      if (!t.trim()) { toast("Write the change first."); return; }
      if (stepNow() === "clips" && b.dataset.mtSlot) t = "Shot " + b.dataset.mtSlot + ": " + t.trim();
      b.disabled = true; send({ action: "note", note: t }, "Sent to Claude."); return;
    }
    if (act === "redo") { if (!confirm("Plan the whole montage again from the reference?")) return; send({ action: "redo" }, "Claude plans it again."); return; }
    if (act === "approve") { b.disabled = true; send({ action: "approve" }, "Making the final at full size."); return; }
    if (act === "okshot") { var s0 = shotOf(slotOf(b)); if (s0) send({ action: "ok", slot: s0.i, off: s0.ok }); return; }
    if (act === "use") { usePend(); return; }
    if (act === "keep") { var k = pend && pend.slot; pend = null; if (k != null) { repaintCard(k); sideMontage(k, true); } return; }
    if (act === "trim") { openTrim(slotOf(b)); return; }
    if (act === "trimclose") { var tc = trim && trim.i; trim = null; if (tc != null) { repaintCard(tc); sideMontage(tc, true); } return; }
    if (act === "trimuse") {
      var s1 = shotOf(trim && trim.i); if (!s1) return;
      var t1 = trim.in; trim = null; seekTo = s1.a / st.timeline.fps; sel = s1.i; if (side) side.mode = "montage";
      send({ action: "trim", slot: s1.i, in: t1 }, "Using that part. Updating the preview."); return;
    }
    if (act === "leave") { post(r.id, { action: "leave" }).then(function () { delete owned[r.id]; location.hash = "#/p/" + r.id + "/style"; }); return; }
  });
  // try a version (click): it plays at once in the player on the right; use it (the button under the row, or a double-click)
  function tryOpt(el) {
    var i = slotOf(el), s = shotOf(i), C = cands[i], id = el.dataset.mtTry; if (!s) return;
    var o = ((C && C.list) || s.options || []).filter(function (x) { return x.clip.id === id; })[0]; if (!o) return;
    var old = pend && pend.slot !== i ? pend.slot : null;
    if (trim) { var t0 = trim.i; trim = null; if (t0 !== i) repaintCard(t0); }
    setSel(i);
    var len = secs(s), p0 = pend = { slot: i, clip: id, in: +el.dataset.mtIn, why: o.why, by: o.by, was: !!o.was, thumb: o.thumb, what: o.clip.what, video: null };
    if (old != null) repaintCard(old);
    repaintCard(i);
    sideClip(proxies[id] && proxies[id].video, o.thumb, p0.in, p0.in + len, "Trying for shot " + i + ": " + (o.clip.what || o.why));
    if (proxies[id] && proxies[id].video) return;
    var r = mtRoute();
    post(r.id, { action: "proxy", clip: id }).then(function (j) { proxies[id] = j; if (pend === p0) sideClip(j.video, o.thumb, p0.in, p0.in + len, "Trying for shot " + i + ": " + (o.clip.what || o.why)); }).catch(function () {});
  }
  function usePend() {
    var s = pend && shotOf(pend.slot); if (!s) return;
    var p0 = pend; pend = null; seekTo = s.a / st.timeline.fps; sel = s.i; if (side) side.mode = "montage";
    send({ action: "pick", slot: s.i, clip: p0.clip, in: p0.in }, "Using that clip for shot " + s.i + ". Updating the preview.");
  }
  document.addEventListener("click", function (e) {
    if (!st || !mtRoute()) return;
    var t = e.target.closest("[data-mt-try]");
    if (t) {
      // a double-click uses it at once; found here because the first click repaints the card
      var at = Date.now(), dbl = lastTry && lastTry.id === t.dataset.mtTry && at - lastTry.t < 450;
      lastTry = dbl ? null : { id: t.dataset.mtTry, t: at };
      if (dbl) usePend(); else tryOpt(t);
      return;
    }
    var n = e.target.closest("[data-mt-now]");
    if (n) { var i = slotOf(n); setSel(i); if (pend && pend.slot === i) { pend = null; repaintCard(i); } sideMontage(i, true); return; }
    var rf = e.target.closest("[data-mt-ref]");
    if (rf) { var s = shotOf(+rf.dataset.mtRef); if (!s) return; setSel(s.i); sideClip(st.refVideo, s.ref, s.a / st.timeline.fps, s.b / st.timeline.fps, "The montage you pasted, shot " + s.i); return; }
    var m = e.target.closest("[data-mt-more]");
    if (m) { setSel(+m.dataset.mtMore); openMore(+m.dataset.mtMore); return; }
  });
  document.addEventListener("toggle", function (e) { var d = e.target; if (d && d.dataset && d.dataset.mtFold) folds[d.dataset.mtFold] = d.open; }, true);
  document.addEventListener("keydown", function (e) {
    if (e.key !== "Enter" && e.key !== " ") return;
    var t = e.target.closest && e.target.closest("[data-mt-try], [data-mt-now], [data-mt-ref], [data-mt-more]"); if (!t) return;
    e.preventDefault();
    if (t.dataset.mtTry && pend && pend.clip === t.dataset.mtTry) usePend(); else t.click();
  });
  // ---------------------------------------------------------------- the strip: jump, slide the footage, choose the part
  var proxies = {};    // clip id -> {video, strip, dur} (a small copy for live scrubbing)
  function proxyFor(i) {
    var s = shotOf(i), r = mtRoute(); if (!s || !s.clip || !r) return Promise.resolve(null);
    var id = s.clip.id; if (proxies[id]) return Promise.resolve(proxies[id]);
    proxies[id] = post(r.id, { action: "proxy", clip: id }).then(function (j) { proxies[id] = j; return j; }).catch(function () { delete proxies[id]; return null; });
    return proxies[id];
  }
  // slide the footage on the timeline itself (a slip edit): the block keeps its place and length, the clip moves under it,
  // and the player on the right follows it
  var slip = null, suppressClick = false, nudge = null;
  function slipLabel(blk, t) {
    var tip = blk.querySelector(".mtTip"); if (!tip) { tip = document.createElement("span"); tip.className = "mtTip"; blk.appendChild(tip); }
    tip.textContent = fmt(t);
  }
  function slipShow(blk, s, t) {
    var px = proxies[s.clip.id], len = secs(s);
    if (px && px.video) {
      var v = blk.querySelector("video.mtBVid");
      if (!v) { v = document.createElement("video"); v.className = "mtBVid"; v.muted = true; v.playsInline = true; v.preload = "auto"; v.src = px.video; blk.insertBefore(v, blk.firstChild); }
      try { v.currentTime = t + len / 2; } catch (x) {}
      var S = sideEl(); if (S.mode !== "clip" || S.clip.dataset.src !== px.video) sideClip(px.video, s.thumb, t, t + len, "Shot " + s.i + ": the part that plays");
      sideSeek(t, t + len);
    }
    slipLabel(blk, t);
  }
  function commitSlip(s, t) {
    if (Math.abs(t - s.in) < 0.5 / st.timeline.fps) { sideLoop(); return; }
    seekTo = s.a / st.timeline.fps; if (side) side.mode = "montage";
    send({ action: "trim", slot: s.i, in: Math.round(t * 1000) / 1000 }, "Moved shot " + s.i + " to " + fmt(t) + ". Updating the preview.");
  }
  document.addEventListener("pointerdown", function (e) {
    var blk = e.target.closest(".mtLane:not(.ref) .mtBlock.on"); if (!blk || !st || trim) return;
    var s = shotOf(+blk.dataset.mtShot); if (!s || !s.clip) return;
    e.preventDefault();
    var lane = blk.parentElement.getBoundingClientRect(), len = secs(s), dur = s.clip.dur;
    // the whole lane's width stands for the whole clip, so one drag can reach any part of it
    var perPx = Math.max(dur / Math.max(lane.width, 300), 1 / st.timeline.fps / 4);
    slip = { s: s, blk: blk, x0: e.clientX, in0: s.in, t: s.in, moved: false, perPx: perPx, len: len, dur: dur };
    dragging = true; proxyFor(s.i);
  });
  document.addEventListener("pointermove", function (e) {
    if (!slip) return;
    var dx = e.clientX - slip.x0; if (!slip.moved && Math.abs(dx) < 3) return;
    slip.moved = true; slip.blk.classList.add("slipping");
    // drag right = later in the clip (the footage slides left under the block, like a slip in an editor)
    slip.t = Math.round(Math.max(0, Math.min(slip.in0 + dx * slip.perPx, slip.dur - slip.len - 0.05)) * st.timeline.fps) / st.timeline.fps;
    slipShow(slip.blk, slip.s, slip.t);
  });
  document.addEventListener("pointerup", function () {
    if (!slip) return;
    var sl = slip; slip = null; dragging = false;
    if (sl.moved) { suppressClick = true; setTimeout(function () { suppressClick = false; }, 0); commitSlip(sl.s, sl.t); }
  });
  document.addEventListener("keydown", function (e) {
    if (trim || sel == null || !st || !mtRoute() || stepNow() !== "clips" || $(".libWrap") || (document.activeElement && /INPUT|TEXTAREA/.test(document.activeElement.tagName))) return;
    if (e.key !== "ArrowLeft" && e.key !== "ArrowRight") return;
    var s = shotOf(sel), blk = document.querySelector('.mtLane:not(.ref) [data-mt-shot="' + sel + '"]'); if (!s || !s.clip || !blk) return;
    e.preventDefault(); proxyFor(s.i);
    if (!nudge || nudge.i !== s.i) nudge = { i: s.i, t: s.in };
    nudge.t = Math.max(0, Math.min(nudge.t + (e.key === "ArrowLeft" ? -1 : 1) / st.timeline.fps, s.clip.dur - secs(s) - 0.05));
    dragging = true; blk.classList.add("slipping"); slipShow(blk, s, nudge.t);
    clearTimeout(nudge.timer);
    nudge.timer = setTimeout(function () { var n = nudge; nudge = null; dragging = false; commitSlip(s, n.t); }, 700);
  });

  // Choose the part (the owner 2026-11-21: "i switch around but its not moving. like it has to show on the side view of the ones i m
  // switching, so i can adjust live"): the player on the right shows the clip at the box, seeking on every move, and loops the
  // part (the shot's length) when you let go
  function openTrim(i) {
    var s = shotOf(i), r = mtRoute(); if (!s || !s.clip || !r) return;
    var oldT = trim && trim.i !== i ? trim.i : null, oldP = pend ? pend.slot : null;
    setSel(i); pend = null; trim = { i: i, in: s.in, dur: s.clip.dur, video: null, strip: null };
    if (oldT != null) repaintCard(oldT);
    if (oldP != null && oldP !== i) repaintCard(oldP);
    repaintCard(i);
    var len = secs(s), show = function () { if (trim && trim.i === i) sideClip(trim.video, s.thumb, trim.in, trim.in + len, "Shot " + i + ": the part you're choosing"); };
    show();
    var c = document.getElementById("mtc-" + i); if (c && c.getBoundingClientRect().top < 0) c.scrollIntoView({ block: "start" });
    var px = proxies[s.clip.id];
    (px && px.video ? Promise.resolve(px) : post(r.id, { action: "proxy", clip: s.clip.id }).then(function (j) { proxies[s.clip.id] = j; return j; })).then(function (j) {
      if (!trim || trim.i !== i) return;
      trim.video = j.video; trim.strip = j.strip; trim.dur = j.dur || trim.dur; repaintCard(i); show();
    }).catch(function (e) { toast(e.message); });
  }
  function setTrimIn(t, live) {
    var s = shotOf(trim.i), len = secs(s), dur = trim.dur, card = document.getElementById("mtc-" + trim.i);
    trim.in = Math.round(Math.max(0, Math.min(t, dur - len - 0.05)) * st.timeline.fps) / st.timeline.fps;
    var w = card && card.querySelector(".mtWin"); if (w) w.style.left = (trim.in / dur * 100) + "%";
    var tt = card && card.querySelector(".mtTrimT"); if (tt) tt.textContent = "Plays " + fmt(trim.in) + " to " + fmt(trim.in + len) + " of " + fmt(dur) + " · ← → moves one frame";
    var S = sideEl(); if (S.mode !== "clip" || (trim.video && S.clip.dataset.src !== trim.video)) sideClip(trim.video, s.thumb, trim.in, trim.in + len, "Shot " + trim.i + ": the part you're choosing");
    if (live) sideSeek(trim.in, trim.in + len); else { S.a = trim.in; S.b = trim.in + len; sideLoop(); }
  }
  document.addEventListener("click", function (e) {
    var b = e.target.closest("[data-mt-shot]");
    if (b && suppressClick) return;
    if (b && st && mtRoute()) {
      var i = +b.dataset.mtShot, now = Date.now();
      // a double-click opens Choose the part; detected here so a slow second click still counts
      if (lastClick && lastClick.i === i && now - lastClick.t < 450) { lastClick = null; openTrim(i); return; }
      lastClick = { i: i, t: now };
      jumpTo(i);
    }
  });

  document.addEventListener("pointerdown", function (e) {
    var win = e.target.closest(".mtWin"), track = e.target.closest(".mtTrack");
    if (!trim || !track || !trim.video) return;
    e.preventDefault();
    var s = shotOf(trim.i), rect = track.getBoundingClientRect(), dur = trim.dur, len = secs(s);
    var x0 = e.clientX, in0 = trim.in;
    if (!win) { setTrimIn((e.clientX - rect.left) / rect.width * dur - len / 2, true); in0 = trim.in; }
    else setTrimIn(trim.in, true);
    dragging = true;
    // the length is the reference's cut: dragging the box or an edge moves the whole part, the length stays
    var move = function (ev) { setTrimIn(in0 + (ev.clientX - x0) / rect.width * dur, true); };
    var up = function () { dragging = false; document.removeEventListener("pointermove", move); document.removeEventListener("pointerup", up); setTrimIn(trim ? trim.in : 0, false); };
    document.addEventListener("pointermove", move); document.addEventListener("pointerup", up);
  });
  var trimKey = null;
  document.addEventListener("keydown", function (e) {
    if (!trim || !trim.video || $(".libWrap") || (document.activeElement && /INPUT|TEXTAREA/.test(document.activeElement.tagName))) return;
    if (e.key === "ArrowLeft" || e.key === "ArrowRight") {
      e.preventDefault(); setTrimIn(trim.in + (e.key === "ArrowLeft" ? -1 : 1) / st.timeline.fps, true);
      clearTimeout(trimKey); trimKey = setTimeout(function () { if (trim) setTrimIn(trim.in, false); }, 500);
    }
    if (e.key === "Escape") { var tc = trim.i; trim = null; repaintCard(tc); sideMontage(tc, true); }
  });

  document.addEventListener("change", function (e) {
    var r = mtRoute(); if (!r || !st) return;
    if (e.target.matches("[data-mt-use]")) {
      var use = Object.assign({}, st.use); use[e.target.dataset.mtUse] = e.target.checked;
      send({ action: "clips", use: use }); return;
    }
    if (e.target.id === "mtClipFiles" || e.target.id === "mtRefFile") {
      var files = [].slice.call(e.target.files || []), isRef = e.target.id === "mtRefFile"; e.target.value = "";
      if (!files.length) return;
      toast(isRef ? "Uploading the montage…" : "Uploading " + files.length + " clip" + (files.length > 1 ? "s" : "") + "…");
      upload(r.id, files).then(function (done) {
        if (isRef) {
          var name = (done[0] && (done[0].name || (done[0].src || "").split("/").pop())) || files[0].name;
          return send({ action: "make", file: name }, "Got it. Reading the montage.");
        }
        toast(done.length + " clip" + (done.length > 1 ? "s" : "") + " added.");
        refresh($("#view"), true);
      }).catch(function (err) { toast("That didn't upload: " + err.message); });
    }
  });
  document.addEventListener("click", function (e) {
    var t = e.target.closest("[data-mt-tab]"); if (!t) return;
    var v = $(".mtPlayer"); if (!v) return;
    t.parentElement.querySelectorAll("button").forEach(function (x) { x.classList.toggle("on", x === t); });
    var src = t.dataset.mtTab === "sbs" ? v.dataset.sbs : v.dataset.edit;
    if (src) { v.src = src; v.style.aspectRatio = t.dataset.mtTab === "sbs" ? "auto" : v.dataset.ratio; v.play(); }
  });
  document.addEventListener("paste", function (e) {
    if (!mtRoute() || !st || busy() || (document.activeElement && document.activeElement.tagName === "TEXTAREA")) return;
    var t = (e.clipboardData && e.clipboardData.getData("text") || "").trim(), inp = $("#mtLink");
    if (inp && /^https?:\/\//i.test(t) && document.activeElement !== inp) { e.preventDefault(); inp.value = t; inp.focus(); toast("Link pasted. Press Make."); }
  });
  window.addEventListener("hashchange", function () {
    if (redirect()) return;
    var r = mtRoute(), v = $("#view"), lw = $(".libWrap.mtMore"); if (lw) lw.remove();
    if (r && st && st.id === r.id) { trim = null; pend = null; if (side) side.mode = "montage"; v.dataset.mtk = ""; draw(v, true); refresh(v); } else if (r) refresh(v, true);
  });
  new MutationObserver(function () { card(); }).observe(document.getElementById("view") || document.body, { childList: true, subtree: true });
  load().then(function () { if (!redirect()) card(); });
})();
