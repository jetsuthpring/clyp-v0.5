// Setup (the owner 2026-12-03: "i want to have a specific tab for set up where they gonna come and submit, connect, attach, everything
// so that its very easy for them and us to start working"). One page, one step at a time, with a checklist of what's done and
// what's missing. It draws Settings' own parts (Connect your apps, Brand kits, Folders: studio.js setConnect / kitCard /
// setFolders), so nothing is copied, and adds the client's own steps: their folder, the onboarding questions (saved into the
// client's AGENTS.md by client-memory.js), references, and "What Clyp knows" (that file, with Remove on every line).
// studio.js routes #/setup here through window.auraiPage. Server: client-api.js.
// Once every step is done the rail item goes and #/setup opens Settings > Clients and setup, which draws this same panel
// (the owner 2026-12-03: "this setup tab should disapear onece all is complete, it should go to setting tab").
(function () {
  "use strict";
  if (window.clypSetupOn) return; window.clypSetupOn = true;
  var KEY = "clyp.setup.client";
  var cfClient = function () { return (new URLSearchParams(location.search).get("cfClient") || "").replace(/[^\w-]/g, ""); };
  var pick = function () { var c = cfClient(); if (c) return c; try { return localStorage.getItem(KEY) || ""; } catch (e) { return ""; } };
  var setPick = function (v) { try { localStorage.setItem(KEY, v || ""); } catch (e) {} };
  var T = function (s, v) { return typeof tt === "function" ? tt(s, v) : s; };
  var STEPS = [
    ["connect", "Connect apps", "workspace"], ["folder", "Their folder", "client"], ["about", "About them", "client"],
    ["brand", "Brand kit", "client"], ["media", "Footage and music", "workspace"], ["refs", "References", "client", true],
  ];
  var inSet = function () { return /^#\/settings\/setup\b/.test(location.hash); };
  var onPage = function () { return /^#\/setup\b/.test(location.hash); };
  var base = function () { return inSet() ? "#/settings/setup" : "#/setup"; };
  var stepOf = function () { var m = location.hash.match(/^#\/(?:settings\/)?setup\/(\w+)/); var k = m && m[1]; return k === "memory" || STEPS.some(function (s) { return s[0] === k; }) ? k : null; };
  var S = { clients: null, one: null, kits: [], gen: 0, loaded: false, box: null };

  function done(k) {
    var st = (S.one && S.one.status) || {};
    if (k === "connect") return !!(typeof CLAUDE !== "undefined" && (CLAUDE.on || CLAUDE.working));
    if (k === "media") return !!(typeof CFG !== "undefined" && CFG.music_dir && !(CFG.missing || []).includes("music_dir"));
    if (!S.one) return false;
    if (k === "folder") return !!st.folder;
    if (k === "about") return !!st.about || !!st.older;
    if (k === "brand") return S.kits.some(function (x) { return x.id === S.one.client.id; });
    if (k === "refs") return !!st.refs;
    return false;
  }
  var needed = function () { return STEPS.filter(function (s) { return !s[3] && (s[2] === "workspace" || S.one); }); };
  var ready = function () { return needed().every(function (s) { return done(s[0]); }); };

  // ---------- the rail item, with how many steps are left
  var railA = null;
  function rail() {
    var vids = document.getElementById("railVideos");
    if (!vids || document.getElementById("railSetup")) return;
    railA = document.createElement("a"); railA.className = "nav"; railA.id = "railSetup"; railA.href = "#/setup"; railA.style.display = "none";
    railA.innerHTML = '<svg class="ni" viewBox="0 0 20 20" aria-hidden="true"><rect x="3.5" y="3" width="13" height="14.5" rx="2.5" fill="none" stroke="currentColor" stroke-width="1.7"/><path d="M7 8l1.6 1.6L12.8 6M7 13.2h6" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"/></svg><span class="t"></span><span class="rbadge hidden" id="railSetupLeft"></span>';
    railA.querySelector(".t").textContent = T("Setup");
    vids.parentNode.insertBefore(railA, vids);
    var mark = function () { var on = /^#\/setup/.test(location.hash); railA.classList.toggle("on", on); if (on) railA.setAttribute("aria-current", "page"); else railA.removeAttribute("aria-current"); };
    mark(); window.addEventListener("hashchange", mark);
  }
  function badge() {
    var b = document.getElementById("railSetupLeft"); if (!b) return;
    var left = needed().filter(function (s) { return !done(s[0]); }).length;
    b.textContent = left; b.classList.toggle("hidden", !left); b.title = T("{n} setup steps left", { n: left });
    // all done: the rail item goes (Setup lives on in Settings > Clients and setup)
    if (railA && S.loaded) railA.style.display = !left && !onPage() ? "none" : "";
  }
  // #/setup when everything is done -> the same panel in Settings
  function toSettings() { location.replace(location.hash.replace(/^#\/setup/, "#/settings/setup")); }

  // ---------- data
  function load(full) {
    var id = pick(), jobs = [];
    if (full || !S.clients) jobs.push(api("/aurai/clients").then(function (r) { S.clients = r; }));
    jobs.push(api("/api/brand-kits").then(function (r) { S.kits = (r && r.kits) || []; }).catch(function () {}));
    jobs.push(api("/api/config").then(function (c) { CFG = c; }).catch(function () {}));
    jobs.push(api("/aurai/account").then(function (a) { ACC = a; }).catch(function () {}));
    return Promise.all(jobs).then(function () {
      S.loaded = true;
      var c = id && (S.clients.clients || []).find(function (x) { return x.id === id; });
      if (!id) { S.one = null; return; }
      return api("/aurai/client?id=" + encodeURIComponent(id) + "&name=" + encodeURIComponent((c && c.name) || "")).then(function (r) { S.one = r; }, function () { S.one = null; });
    });
  }

  // ---------- the page
  function page(v) {
    var g = ++S.gen;
    if (!v.querySelector(".suPage")) { v.innerHTML = ""; v.append(h("div", { class: "wrap" }, h("p", { class: "muted" }, T("Loading setup…")))); }
    return load(true).then(function () { if (g !== S.gen || !onPage()) return badge(); if (ready()) { badge(); return toSettings(); } draw(v); badge(); })
      .catch(function (e) { v.innerHTML = ""; v.append(h("div", { class: "wrap" }, h("p", { class: "muted" }, T("Couldn't load setup: ") + errText(e)))); });
  }
  function again() {
    var v = document.getElementById("view");
    if (v && onPage()) return page(v);
    if (inSet() && S.box && S.box.isConnected) return fillIn(S.box, true);
  }
  // ---------- inside Settings (studio.js: Settings > Clients and setup calls window.clypSetupIn(body))
  function fillIn(box, reload) {
    var g = ++S.gen;
    return (reload || !S.loaded ? load(true) : Promise.resolve()).then(function () { if (g === S.gen && inSet() && box.isConnected) drawIn(box); badge(); })
      .catch(function (e) { box.innerHTML = ""; box.append(h("p", { class: "muted" }, T("Couldn't load setup: ") + errText(e))); });
  }
  window.clypSetupIn = function (b) { var box = h("div", { class: "suIn" }, h("p", { class: "muted" }, T("Loading…"))); b.append(box); S.box = box; fillIn(box, true); };

  function clientMenu() {
    var cs = (S.clients && S.clients.clients) || [], cur = pick(), locked = !!cfClient();
    if (locked) { var me = cs.find(function (c) { return c.id === cur; }); return h("span", { class: "suClient" }, T("Client: ") , h("b", {}, (me && me.name) || cur)); }
    var sel = h("select", { "aria-label": T("Which client"), onchange: function (e) {
      var val = e.target.value;
      if (val === "+new") { e.target.value = cur; return newClient(); }
      setPick(val); again();
    } }, h("option", { value: "" }, T("Workspace only")), cs.map(function (c) { return h("option", { value: c.id, selected: c.id === cur }, c.name); }), h("option", { value: "+new" }, T("New client…")));
    return h("label", { class: "suClient" }, T("Client"), sel);
  }
  function newClient() {
    var name = prompt(T("The client's name")); name = (name || "").trim(); if (!name) return;
    // a client in Clyp is a brand kit (its id is the client's id everywhere: chats, briefs, memory)
    api("/api/brand-kits", { method: "POST", body: { name: name } }).then(function (k) {
      setPick(k.id); return api("/aurai/client/link", { method: "POST", body: { id: k.id, name: name } });
    }).then(function () { toast(T("Added {n}", { n: name })); location.hash = base() + "/folder"; again(); }).catch(function (e) { toast(errText(e), 7000); });
  }

  function parts() {
    var one = S.one, step = stepOf() || (one ? (STEPS.find(function (s) { return !s[3] && !done(s[0]) && (s[2] === "workspace" || one); }) || STEPS[0])[0] : (done("connect") ? "media" : "connect"));
    if (!one && (STEPS.find(function (s) { return s[0] === step; }) || [0, 0, ""])[2] === "client") step = "connect";
    var title = one ? T("Set up {n}", { n: one.client.name }) : T("Set up your workspace");
    var shown = STEPS.filter(function (s) { return s[2] === "workspace" || one; });
    var menu = h("nav", { class: "sxMenu suMenu", "aria-label": T("Setup steps") }, h("h1", {}, T("Setup")),
      h("div", { class: "sxGrp" }, shown.map(function (s, i) {
        var ok = done(s[0]);
        return h("a", { href: base() + "/" + s[0], "aria-current": step === s[0] ? "page" : null, class: ok ? "ok" : "" },
          h("i", { class: "suDot " + (ok ? "ok" : s[3] ? "opt" : ""), "aria-hidden": "true" }, ok ? "✓" : String(i + 1)), h("span", {}, T(s[1])), s[3] && !ok ? h("small", {}, T("optional")) : null);
      })),
      one ? h("div", { class: "sxGrp" }, h("a", { href: base() + "/memory", "aria-current": step === "memory" ? "page" : null }, h("i", { class: "suDot mem", "aria-hidden": "true" }, "≡"), h("span", {}, T("What Clyp knows")))) : null);
    var left = needed().filter(function (s) { return !done(s[0]); });
    var head = h("div", { class: "suHead" }, h("div", {}, h("h2", { class: "sxH" }, title),
      h("p", { class: "suReady " + (ready() ? "ok" : "") }, ready() ? (one ? T("Ready. Clyp knows {n} and everything is connected.", { n: one.client.name }) : T("Workspace ready. Pick a client to set them up.")) : T("{n} left before work can start: {l}", { n: left.length, l: left.map(function (s) { return T(s[1]); }).join(", ") }))), clientMenu());
    var content = h("div", { class: "suStep" });
    ({ connect: function (b) { setConnect(b, again); }, folder: stepFolder, about: stepAbout, brand: stepBrand, media: function (b) { setFolders(b, again); }, refs: stepRefs, memory: stepMemory })[step](content);
    if (step !== "memory") content.append(nextBar(step, shown));
    return { one: one, step: step, shown: shown, menu: menu, head: head, content: content };
  }
  function draw(v) {
    var P = parts();
    v.dataset.k = "setup"; v.innerHTML = ""; v.append(h("div", { class: "wrap settings sxPage suPage" }, P.menu, h("div", { class: "sxBody suBody" }, P.head, P.content)));
  }
  // in Settings: the same steps as a row of pills over the step, no second side menu
  function drawIn(box) {
    var P = parts();
    P.head.querySelector(".sxH").remove();
    var pills = h("nav", { class: "suPills", "aria-label": T("Setup steps") }, P.shown.map(function (s, i) {
      var ok = done(s[0]);
      return h("a", { href: base() + "/" + s[0], "aria-current": P.step === s[0] ? "page" : null }, h("i", { class: "suDot " + (ok ? "ok" : s[3] ? "opt" : ""), "aria-hidden": "true" }, ok ? "✓" : String(i + 1)), h("span", {}, T(s[1])));
    }), P.one ? h("a", { href: base() + "/memory", "aria-current": P.step === "memory" ? "page" : null }, h("i", { class: "suDot mem", "aria-hidden": "true" }, "≡"), h("span", {}, T("What Clyp knows"))) : null);
    box.innerHTML = ""; box.append(P.head, pills, P.content);
  }
  function nextBar(step, shown) {
    var i = shown.findIndex(function (s) { return s[0] === step; }), nx = shown[i + 1];
    return h("div", { class: "suNext" }, nx ? h("a", { class: "btn", href: base() + "/" + nx[0] }, T("Next: {s}", { s: T(nx[1]) })) : null);
  }

  // ---------- Their folder
  function stepFolder(b) {
    var c = S.one.client, fs = (S.clients && S.clients.folders) || [];
    var link = function (body) { return api("/aurai/client/link", { method: "POST", body: Object.assign({ id: c.id, name: c.name }, body) }).then(function () { toast(T("Folder linked")); again(); }).catch(function (e) { toast(errText(e), 7000); }); };
    var sel = h("select", { "aria-label": T("Their folder") }, h("option", { value: "" }, T("Pick their folder…")), fs.map(function (f) { return h("option", { value: f.dir, selected: f.dir === c.folder }, f.name + (f.files.length ? "  ·  " + f.files.join(", ") : "")); }));
    var inp = h("input", { placeholder: T("or paste a path, e.g. ~/Clients/{n}", { n: c.name }), spellcheck: "false" });
    b.append(h("div", { class: "card setSec" },
      h("p", { class: "muted" }, T("Their brand sheet, notes and files live here. Clyp keeps what it learns about them in AGENTS.md in this folder.")),
      c.folder ? h("div", { class: "suPath" }, h("code", { class: "notr" }, c.folder), c.agents ? h("span", { class: "suTag ok" }, "AGENTS.md") : c.file ? h("span", { class: "suTag" }, c.file.split("/").pop()) : h("span", { class: "suTag" }, T("no memory file yet"))) : null,
      h("div", { class: "row suRow" }, sel, h("button", { class: "btn sm", onclick: function () { if (sel.value) link({ folder: sel.value }); } }, T("Use"))),
      h("div", { class: "row suRow" }, inp, h("button", { class: "btn sm", onclick: function () { if (inp.value.trim()) link({ folder: inp.value.trim() }); } }, T("Use"))),
      !c.folder ? h("div", { class: "row suRow" }, h("button", { class: "btn sm quiet", onclick: function () { link({ create: true }); } }, T("Make a new folder for {n}", { n: c.name }))) : null));
  }

  // ---------- About them: the onboarding questions, filled from their files where they answer it
  function stepAbout(b) {
    var one = S.one, a = Object.assign({}, one.answers), fields = {};
    if (!one.client.folder) { b.append(h("div", { class: "card setSec" }, h("p", {}, T("Link their folder first: the answers are saved there.")), h("a", { class: "btn sm", href: base() + "/folder" }, T("Their folder")))); return; }
    var info = h("p", { class: "muted suInfo" }, one.status.older && !one.status.about ? T("Their folder already has notes ({f}). Answer what's missing; Clyp reads both.", { f: (one.client.file || "").split("/").pop() }) : T("{n} of {t} answered. At least {r} to start.", { n: one.status.aboutCount, t: one.questions.length, r: one.required }));
    var list = h("div", { class: "suQs" }, one.questions.map(function (q) {
      var ta = h("textarea", { rows: "2", placeholder: T("Their words"), "aria-label": q[1] }); ta.value = a[q[0]] || ""; fields[q[0]] = ta;
      return h("label", { class: "suQ" }, h("span", {}, T(q[1])), ta);
    }));
    var fill = h("button", { class: "btn sm", onclick: function (e) {
      busy(e.currentTarget, T("Reading their files…"), function () {
        return api("/aurai/client/prefill", { method: "POST", body: { id: one.client.id, name: one.client.name } }).then(function (r) {
          var n = 0; Object.keys(r.answers || {}).forEach(function (k) { if (fields[k] && !fields[k].value.trim()) { fields[k].value = r.answers[k]; n++; } });
          toast(n ? T("Filled {n} from their files. Check them, then save.", { n: n }) : T("Their files don't answer these yet."));
        });
      }, true);
    } }, T("Fill from their files"));
    var chat = h("button", { class: "btn sm quiet", onclick: function () {
      var fab = document.querySelector(".chief-fab"), panel = document.querySelector(".chief-panel"), ta = document.querySelector(".chief-in textarea");
      if (!fab || !ta) return toast(T("The chief isn't on this page."));
      if (!panel || panel.offsetParent === null) fab.click();
      setTimeout(function () { ta.value = T("Onboard {n}: read their folder, then ask me only the questions it doesn't answer.", { n: one.client.name }); ta.dispatchEvent(new Event("input", { bubbles: true })); ta.focus(); }, 150);
    } }, T("Answer in chat instead"));
    var save = h("button", { class: "btn primary", onclick: function (e) {
      var answers = {}; Object.keys(fields).forEach(function (k) { answers[k] = fields[k].value.trim(); });
      busy(e.currentTarget, T("Saving…"), function () { return api("/aurai/client/about", { method: "POST", body: { id: one.client.id, name: one.client.name, answers: answers } }).then(function () { toast(T("Saved to {n}'s AGENTS.md", { n: one.client.name })); location.hash = base() + "/brand"; }); });
    } }, T("Save"));
    b.append(h("div", { class: "card setSec" }, h("div", { class: "row suRow" }, info, fill, chat), list, h("div", { class: "row suRow" }, save)));
  }

  // ---------- Brand kit: Settings' own kit editor, opened on this client's kit
  function stepBrand(b) {
    var c = S.one.client, has = S.kits.some(function (k) { return k.id === c.id; });
    if (has) { try { localStorage.setItem("editStudio.brandKit", c.id); } catch (e) {} if (typeof KS !== "undefined") KS.id = c.id; b.append(kitCard()); return; }
    b.append(h("div", { class: "card setSec" }, h("p", {}, T("{n} has no brand kit yet: colours, fonts and logo every video uses.", { n: c.name })),
      h("button", { class: "btn primary sm", onclick: function (e) {
        busy(e.currentTarget, T("Making it…"), function () {
          // a new kit gets an id from its name; link it to this client so both ids point at the same folder
          return api("/api/brand-kits", { method: "POST", body: { name: c.name } }).then(function (k) {
            var link = k.id !== c.id ? api("/aurai/client/link", { method: "POST", body: { id: k.id, name: c.name, folder: c.folder || undefined } }) : Promise.resolve();
            return link.then(function () { if (k.id !== c.id && !cfClient()) setPick(k.id); toast(T("Kit made from your main brand. Change whatever differs.")); again(); });
          });
        });
      } }, T("Make their brand kit"))));
  }

  // ---------- References (optional): links or descriptions of videos they like
  function stepRefs(b) {
    var one = S.one, refs = one.sections.refs || [];
    var inp = h("input", { placeholder: T("A link to a video they like, and what they like about it"), spellcheck: "false" });
    var add = function () { var t = inp.value.trim(); if (!t) return; api("/aurai/client/note", { method: "POST", body: { id: one.client.id, name: one.client.name, kind: "refs", text: t } }).then(function () { toast(T("Added")); again(); }).catch(function (e) { toast(errText(e), 7000); }); };
    inp.onkeydown = function (e) { if (e.key === "Enter") add(); };
    b.append(h("div", { class: "card setSec" }, h("p", { class: "muted" }, T("Videos whose look or pace they like. Every edit and chat sees these.")),
      h("div", { class: "row suRow" }, inp, h("button", { class: "btn sm", onclick: add }, T("Add"))), lines("refs", refs)));
  }

  // ---------- What Clyp knows: their AGENTS.md, section by section, Remove on every line
  function lines(section, arr) {
    var one = S.one;
    if (!arr.length) return h("p", { class: "muted small" }, T("Nothing yet."));
    return h("ul", { class: "suLines" }, arr.map(function (l) {
      return h("li", {}, h("span", {}, l.replace(/^\*\*(.*?)\*\*\s*/, "$1 → ")), h("button", { class: "btn sm quiet", "aria-label": T("Remove"), title: T("Remove"), onclick: function () {
        api("/aurai/client/forget", { method: "POST", body: { id: one.client.id, name: one.client.name, section: section, line: l } }).then(function () { toast(T("Removed")); again(); }).catch(function (e) { toast(errText(e), 7000); });
      } }, "×"));
    }));
  }
  function stepMemory(b) {
    var one = S.one;
    if (!one.client.folder) { b.append(h("div", { class: "card setSec" }, h("p", {}, T("Link their folder first.")), h("a", { class: "btn sm", href: base() + "/folder" }, T("Their folder")))); return; }
    var kind = h("select", { "aria-label": T("What kind") }, [["taste", "Editing taste"], ["voice", "Writing and voice"], ["never", "Never"], ["feedback", "Other"]].map(function (k) { return h("option", { value: k[0] }, T(k[1])); }));
    var inp = h("input", { placeholder: T("Something Clyp should always remember about them") });
    var add = function () { var t = inp.value.trim(); if (!t) return; api("/aurai/client/note", { method: "POST", body: { id: one.client.id, name: one.client.name, kind: kind.value, text: t } }).then(function (r) { toast(r.to === "leaning" ? T("Added as a leaning; it becomes a rule when it shows up again") : T("Added")); again(); }).catch(function (e) { toast(errText(e), 7000); }); };
    inp.onkeydown = function (e) { if (e.key === "Enter") add(); };
    var card = h("div", { class: "card setSec" }, h("p", { class: "muted" }, T("Every chat and every edit reads this first. It grows from Setup, your chats and the notes on finished videos.")),
      h("div", { class: "suPath" }, h("code", { class: "notr" }, one.client.folder + "/AGENTS.md")),
      h("div", { class: "row suRow" }, kind, inp, h("button", { class: "btn sm", onclick: add }, T("Add"))));
    one.labels.forEach(function (s) { card.append(h("h3", { class: "suSec" }, T(s[1])), lines(s[0], one.sections[s[0]] || [])); });
    b.append(card);
  }

  // ---------- routing (studio.js sends #/setup to window.auraiPage)
  var prev = window.auraiPage;
  window.auraiPage = function (p, v) { if (p === "setup") return page(v); return prev && prev(p, v); };
  window.addEventListener("hashchange", function () {
    var v = document.getElementById("view");
    if (v && v.dataset.k === "setup" && onPage()) { if (ready()) return toSettings(); return draw(v); }
    if (inSet() && S.box && S.box.isConnected) drawIn(S.box);
  });
  rail();
  // the badge: refreshed now and then (Claude turning green, a folder set elsewhere)
  var tick = function () { load(false).then(badge).catch(function () {}); };
  setTimeout(tick, 1500); setInterval(tick, 60000);
})();
