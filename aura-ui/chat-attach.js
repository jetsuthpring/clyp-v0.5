// Pictures in every Clyp chat (the owner 2026-12-15: "make sure I can upload an image to all chats as well"): the round chat on every
// page (chief.js) and every template card's chat (clyp-anim-chat.js). A file is attached with the 📎 button, pasted (⌘V of a
// screenshot) or dropped on the chat; it is saved by chief-api.js (/aurai/chief/upload) and travels inside the message as a line
// "[Attached: <path>]", which Claude opens with Read. Here those lines are drawn as pictures, never as paths.
(function () {
  "use strict";
  var LINE = /\n?\[Attached: ([^\]\n]+)\]/g, IMG = /\.(png|jpe?g|webp|gif|heic|svg)$/i, OK = /\.(png|jpe?g|webp|gif|heic|svg|pdf)$/i;
  var esc = function (s) { return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); };
  var T = function (s) { return typeof window.t === "function" ? window.t(s) : s; };
  var fileUrl = function (p) { return "/aurai/chief/file?f=" + encodeURIComponent(p); };
  var shortName = function (p) { return String(p).split("/").pop().replace(/^[a-z0-9]{6,}-/i, ""); };

  // a message → its words and its files
  function split(text) {
    var files = [], s = String(text || "").replace(LINE, function (_, p) { files.push(p.trim()); return ""; });
    return { text: s.trim(), files: files };
  }
  function thumbs(files) {
    if (!files.length) return "";
    return '<div class="caFiles">' + files.map(function (p) {
      var u = fileUrl(p), n = esc(shortName(p));
      return IMG.test(p) ? '<a class="caThumb" href="' + u + '" target="_blank" rel="noopener" title="' + n + '"><img src="' + u + '" alt="' + n + '" loading="lazy"></a>'
        : '<a class="caDoc" href="' + u + '" target="_blank" rel="noopener">📄 ' + n + "</a>";
    }).join("") + "</div>";
  }
  // a message drawn: its markdown (the chat's own md) and its pictures under it
  function html(text, md) { var s = split(text); return (s.text ? md(s.text) : "") + thumbs(s.files); }

  function upload(f) {
    var name = f.name && OK.test(f.name) ? f.name : "pasted-" + new Date().toISOString().replace(/[:.]/g, "-") + "." + ((f.type || "image/png").split("/")[1] || "png").replace("jpeg", "jpg").replace(/\+.*$/, "");
    return fetch("/aurai/chief/upload?name=" + encodeURIComponent(name), { method: "POST", body: f })
      .then(function (r) { return r.json().then(function (j) { if (!r.ok) throw new Error(j.error || "Couldn't attach that."); return j; }); });
  }

  // wire one chat box: {form, ta, drop (where a file can be dropped), note (a short message to the creator)}
  // → {take(text)}: the text with every attached file's line added; clears the files. While a file is still uploading, take() waits.
  function wire(o) {
    var form = o.form, ta = o.ta, pending = [], busy = 0;
    var note = o.note || function (m) { window.toast ? window.toast(m) : console.log(m); };
    var row = document.createElement("div"); row.className = "caRow"; row.hidden = true;
    form.parentNode.insertBefore(row, form);
    var pick = document.createElement("input"); pick.type = "file"; pick.multiple = true; pick.hidden = true; pick.accept = "image/*,.heic,.svg,.pdf";
    var btn = document.createElement("button"); btn.type = "button"; btn.className = "caBtn"; btn.title = T("Attach a picture"); btn.setAttribute("aria-label", T("Attach a picture"));
    btn.innerHTML = '<svg viewBox="0 0 24 24" width="17" height="17" aria-hidden="true"><path d="M20.5 11.5l-8.1 8.1a5 5 0 0 1-7.1-7.1l8.5-8.5a3.3 3.3 0 0 1 4.7 4.7l-8.5 8.5a1.7 1.7 0 0 1-2.4-2.4l7.8-7.8" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"/></svg>';
    form.insertBefore(btn, form.firstChild); form.append(pick);
    function draw() {
      row.hidden = !pending.length && !busy;
      row.innerHTML = pending.map(function (f, i) {
        return '<span class="caChip">' + (IMG.test(f.path) ? '<img src="' + fileUrl(f.path) + '" alt="">' : "📄") + "<b>" + esc(shortName(f.name)) + '</b><button type="button" data-ca-x="' + i + '" aria-label="' + esc(T("Remove")) + '">✕</button></span>';
      }).join("") + (busy ? '<span class="caChip caBusy">' + esc(T("Attaching…")) + "</span>" : "");
    }
    function add(list) {
      Array.prototype.forEach.call(list || [], function (f) {
        if (!(f.type || "").startsWith("image/") && !OK.test(f.name || "") && f.type !== "application/pdf") { note(T("Attach a picture or a PDF.")); return; }
        busy++; draw();
        upload(f).then(function (j) { pending.push(j); }).catch(function (e) { note(e.message); }).then(function () { busy--; draw(); });
      });
    }
    btn.addEventListener("click", function () { pick.click(); });
    pick.addEventListener("change", function () { add(pick.files); pick.value = ""; });
    row.addEventListener("click", function (e) { var x = e.target.closest("[data-ca-x]"); if (!x) return; e.stopPropagation(); pending.splice(+x.dataset.caX, 1); draw(); });
    ta.addEventListener("paste", function (e) {
      var items = (e.clipboardData && e.clipboardData.files) || [];
      if (items.length) { e.preventDefault(); add(items); }
    });
    var zone = o.drop || form;
    zone.addEventListener("dragover", function (e) { if (e.dataTransfer && Array.prototype.indexOf.call(e.dataTransfer.types || [], "Files") >= 0) { e.preventDefault(); zone.classList.add("caDrag"); } });
    zone.addEventListener("dragleave", function (e) { if (!zone.contains(e.relatedTarget)) zone.classList.remove("caDrag"); });
    zone.addEventListener("drop", function (e) { if (!e.dataTransfer || !e.dataTransfer.files.length) return; e.preventDefault(); e.stopPropagation(); zone.classList.remove("caDrag"); add(e.dataTransfer.files); });
    return {
      busy: function () { return busy > 0; },
      has: function () { return pending.length > 0; },
      take: function (text) {
        var s = String(text || "").trim();
        if (pending.length) s += (s ? "\n" : "") + pending.map(function (f) { return "[Attached: " + f.path + "]"; }).join("\n");
        pending = []; draw(); return s;
      },
    };
  }
  window.ClypAttach = { wire: wire, split: split, html: html, thumbs: thumbs };
})();
