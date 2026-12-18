// The folder icon (the owner 2026-12-03: "how can we make sure the user connect to the right folder and make any changes of the folder
// if its the wrong one, put an icon to select the right folder"). Every chat in Clyp (the chief and the AI animation cards) runs
// in this one folder, so its CLAUDE.md, memory and files are what Claude knows. The chip shows which folder that is and warns
// when it holds nothing about the business; a click opens a small panel to check it and change it (the Mac's own folder picker,
// or a pasted path). Server: chief-api.js GET/POST /aurai/chief/folder.
(function () {
  if (window.ClypFolder) return;
  var esc = function (s) { return String(s == null ? "" : s).replace(/[&<>"]/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]; }); };
  var T = function (s, v) { return typeof window.t === "function" ? window.t(s, v) : s.replace(/\{(\w+)\}/g, function (m, k) { return v && k in v ? v[k] : m; }); };
  var ICON = '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2Z"/></svg>';
  var info = null, chips = [], loading = null;
  function call(method, body) {
    return fetch("/aurai/chief/folder", { method: method, cache: "no-store", headers: body ? { "content-type": "application/json" } : {}, body: body ? JSON.stringify(body) : undefined })
      .then(function (r) { return r.json().then(function (j) { if (!r.ok) throw new Error(j.error || "Couldn't reach Clyp."); return j; }); });
  }
  function load(force) { if (!force && (info || loading)) return loading || Promise.resolve(info); loading = call("GET").then(function (j) { info = j; loading = null; paint(); return j; }, function (e) { loading = null; throw e; }); return loading; }
  function paint() {
    chips = chips.filter(function (c) { return c.isConnected || !c._on; });   // a chip not on the page yet stays; one taken off goes
    chips.forEach(function (c) {
      if (c.isConnected) c._on = true;
      c.innerHTML = ICON + "<span>" + esc(info ? info.short : "…") + "</span>" + (info && info.warn ? '<i class="cfWarn" aria-hidden="true">!</i>' : "");
      c.classList.toggle("warn", !!(info && info.warn));
      c.title = info ? T("Claude reads this folder: {1}. Click to check or change it.", { 1: info.folder }) : T("The folder Claude reads");
    });
  }
  function panel(anchor) {
    var old = document.querySelector(".cfPanel"); if (old) { old.remove(); if (old._for === anchor) return; }
    var p = document.createElement("div"); p.className = "cfPanel"; p._for = anchor; p.setAttribute("role", "dialog");
    var draw = function (msg, busy) {
      var i = info || {};
      p.innerHTML = '<b>' + T("The folder Claude knows") + '</b>' +
        '<div class="cfPath">' + ICON + '<code>' + esc(i.folder || "…") + '</code></div>' +
        '<ul class="cfChecks">' +
        '<li class="' + (i.claudeMd ? "ok" : "no") + '">' + (i.claudeMd ? T("Has a CLAUDE.md (your instructions)") : T("No CLAUDE.md here")) + '</li>' +
        '<li class="' + (i.memory ? "ok" : "no") + '">' + (i.memory ? T("Has Claude's memory for this folder") : T("No Claude memory for this folder")) + '</li>' +
        '<li class="plain">' + T("{1} folders inside", { 1: i.dirs || 0 }) + (i.sample && i.sample.length ? ": " + esc(i.sample.join(", ")) + (i.dirs > i.sample.length ? "…" : "") : "") + '</li></ul>' +
        (i.warn ? '<div class="cfWarnBox">' + esc(i.warn) + '</div>' : '<div class="small muted">' + T("Every chat in Clyp reads this folder, like Claude Code opened here.") + '</div>') +
        (msg ? '<div class="cfMsg">' + esc(msg) + '</div>' : "") +
        '<div class="cfRow"><button type="button" class="btn primary sm" data-cf="pick"' + (busy ? " disabled" : "") + '>' + (busy ? T("Pick it in the window that opened…") : T("Change folder…")) + '</button></div>' +
        '<form class="cfRow cfPaste"><input type="text" placeholder="' + esc(T("or paste a path, e.g. ~/Clients")) + '" aria-label="' + esc(T("Folder path")) + '"><button type="submit" class="btn sm">' + T("Use") + '</button></form>';
    };
    draw();
    p.addEventListener("click", function (e) {
      e.stopPropagation();
      if (!e.target.closest('[data-cf="pick"]')) return;
      draw("", true);
      call("POST", {}).then(function (j) { info = j; paint(); draw(j.cancelled ? "" : T("Connected. New messages read this folder.")); notify(); })
        .catch(function (er) { draw(er.message); });
    });
    p.addEventListener("submit", function (e) {
      e.preventDefault(); var v = p.querySelector("input").value.trim(); if (!v) return;
      call("POST", { folder: v }).then(function (j) { info = j; paint(); draw(T("Connected. New messages read this folder.")); notify(); }).catch(function (er) { draw(er.message); });
    });
    p.addEventListener("keydown", function (e) { e.stopPropagation(); if (e.key === "Escape") p.remove(); });
    document.body.append(p);
    var r = anchor.getBoundingClientRect(), w = Math.min(360, innerWidth - 24);
    p.style.width = w + "px"; p.style.left = Math.max(12, Math.min(r.left, innerWidth - w - 12)) + "px"; p.style.top = Math.min(r.bottom + 6, innerHeight - 40) + "px";
    var away = function (e) { if (!p.contains(e.target) && e.target !== anchor && !anchor.contains(e.target)) { p.remove(); document.removeEventListener("mousedown", away, true); } };
    setTimeout(function () { document.addEventListener("mousedown", away, true); }, 0);
    load(true).then(function () { if (p.isConnected) draw(); }).catch(function () {});
  }
  function notify() { try { window.dispatchEvent(new CustomEvent("clyp-folder", { detail: info })); } catch (e) {} }
  window.ClypFolder = {
    chip: function () {
      var c = document.createElement("button"); c.type = "button"; c.className = "cfChip"; c.setAttribute("aria-label", T("The folder Claude reads"));
      c.addEventListener("click", function (e) { e.stopPropagation(); panel(c); });
      chips.push(c); paint(); load().catch(function () {});
      return c;
    },
    info: function () { return info; }, load: load,
  };
})();
