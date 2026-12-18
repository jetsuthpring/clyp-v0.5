// The chief in Clyp, bottom right (the owner 2026-11-20: "our chief has the capability to click around and do on my behalf not just
// chat bot. add this to our clyp system as well"). Server: chief-api.js. Hands: chief-hook.js (loaded before this file).
// Many chats like the Claude app (the owner 2026-11-27): the clock icon opens past chats (open one, or delete it after a confirm),
// "New" starts a fresh one. Replies stream in as they're written and render Markdown. A reply keeps going on the server when
// the panel closes; the round button shows a pulse while it works and a dot when an answer is waiting.
// The video open in the URL and the player's time go with each message, so the chief knows where the owner is. Inside another app's frame
// (Clip Finder, Content OS) there is no bubble: that app's own chief drives this page through chief-hook.js.
(function () {
  if (window.top !== window || window.ClypChief) return;
  window.ClypChief = true;
  const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
  async function api(path, opts = {}) {
    let r;
    try { r = await fetch(path, { method: opts.method || "GET", headers: opts.body ? { "content-type": "application/json" } : {}, body: opts.body ? JSON.stringify(opts.body) : undefined }); }
    catch { throw new Error("Can't reach Clyp's server. Is Clyp still running?"); }
    const j = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(j.error || `Clyp's server answered ${r.status}.`);
    return j;
  }
  const where = () => {
    const s = location.hash + " " + location.pathname, m = s.match(/\/p\/([\w-]+)(?:\/(\w+))?/);
    if (m) return { video: m[1], page: m[2] || "project" };
    const k = s.match(/#\/(kf|ai)\/([\w-]+)/);   // a Keyframes (Full Visual) or AI animation video
    if (k) return { video: k[2], page: k[1] === "kf" ? "keyframes video" : "AI animation video" };
    return { video: "_all", page: location.hash.replace(/^#\/?/, "").split("/")[0] || "home" };
  };
  // whose chats: each app keeps its own on its own server (Clyp's and Clip Finder's editor never meet); inside Clip Finder's
  // editor, opened for a client (?cfClient=<slug>), each client has its own chats too
  const KEY = () => (new URLSearchParams(location.search).get("cfClient") || "_all").replace(/[^\w-]/g, "").slice(0, 80) || "_all";
  const store = { get() { try { return localStorage.getItem(`chief-chat:${KEY()}`) || ""; } catch { return ""; } }, set(v) { try { v ? localStorage.setItem(`chief-chat:${KEY()}`, v) : localStorage.removeItem(`chief-chat:${KEY()}`); } catch {} } };
  const C = { open: false, loaded: "", view: "chat", chat: null, msgs: [], run: null, es: null, poll: 0, chats: [], del: "", unread: false };

  const I = {
    history: `<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 12a9 9 0 1 0 3-6.7L3 8"/><path d="M3 3v5h5"/><path d="M12 7v5l3 2"/></svg>`,
    back: `<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M15 18l-6-6 6-6"/></svg>`,
    trash: `<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 6h18"/><path d="M8 6V4h8v2"/><path d="M19 6l-1 14H6L5 6"/></svg>`,
  };
  const root = document.createElement("div");
  root.className = "chief";
  root.innerHTML = `
    <button class="chief-fab" aria-label="Chat with the chief" title="Chat with the chief">
      <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 12a8 8 0 0 1-11.6 7.1L4 20l1-4.6A8 8 0 1 1 21 12Z"/></svg>
    </button>
    <section class="chief-panel" hidden>
      <header>
        <button class="chief-ic" data-ch="history" title="Past chats" aria-label="Past chats"></button>
        <b class="chief-title">Chief</b><span class="grow"></span><span class="chief-folder"></span>
        <button class="chief-x" data-ch="new" title="Start a new chat">New</button>
        <button class="chief-x" data-ch="close" aria-label="Close" title="Close (it keeps working)">✕</button>
      </header>
      <div class="chief-log"></div>
      <div class="chief-list" hidden></div>
      <form class="chief-in"><textarea rows="1" placeholder="Give me a job or ask anything"></textarea><button class="btn primary" type="submit">Send</button></form>
    </section>`;
  document.body.append(root);
  const $ = (s) => root.querySelector(s);
  const panel = $(".chief-panel"), log = $(".chief-log"), list = $(".chief-list"), ta = $("textarea"), send = $(".chief-in .btn"), form = $(".chief-in");
  // pictures in the chat: 📎, paste or drop (chat-attach.js, the owner 2026-12-15)
  const att = window.ClypAttach ? window.ClypAttach.wire({ form, ta, drop: panel, note: (m) => (window.toast ? window.toast(m) : alert(m)) }) : null;
  const jetHtml = (t) => (window.ClypAttach ? window.ClypAttach.html(t, md) : md(t));
  const icon = $('[data-ch="history"]'), titleEl = $(".chief-title");
  // the folder the chief reads (its CLAUDE.md, memory and files), with a click to check or change it (clyp-folder.js, 2026-12-03)
  if (window.ClypFolder) $(".chief-folder").append(window.ClypFolder.chip());

  // ---------- Markdown → safe HTML (escape first, then a small set of marks) ----------
  function inline(s) {
    const codes = [];
    s = s.replace(/`([^`\n]+)`/g, (_, c) => `\u0000${codes.push(c) - 1}\u0000`);
    s = s.replace(/\[([^\]\n]+)\]\((https?:\/\/[^\s)]+|#[^\s)]*)\)/g, (_, t, u) => `<a href="${u}"${u[0] === "#" ? "" : ' target="_blank" rel="noopener"'}>${t}</a>`)
      .replace(/(^|[\s(])(https?:\/\/[^\s<)]+)/g, (_, a, u) => `${a}<a href="${u}" target="_blank" rel="noopener">${u}</a>`)
      .replace(/\*\*(.+?)\*\*/g, "<b>$1</b>").replace(/__(.+?)__/g, "<b>$1</b>")
      .replace(/(^|[^*\w])\*(?!\s)([^*\n]+?)\*(?!\w)/g, "$1<i>$2</i>").replace(/(^|[^_\w])_(?!\s)([^_\n]+?)_(?!\w)/g, "$1<i>$2</i>")
      .replace(/~~(.+?)~~/g, "<s>$1</s>");
    return s.replace(/\u0000(\d+)\u0000/g, (_, i) => `<code>${codes[+i]}</code>`);
  }
  function md(t) {
    const src = esc(String(t || "")).replace(/\r/g, "");
    let out = "", para = [], list = null;
    const flushP = () => { if (para.length) { out += `<p>${para.map(inline).join("<br>")}</p>`; para = []; } };
    // list items carry their own sub-bullets, so "1. Title / - Hook / - Why" stays one numbered item (2026-12-03: every item
    // showed "1." because a sub-bullet or a blank line closed the list)
    const flushL = () => { if (list) { out += `<${list.tag}${list.start > 1 ? ` start="${list.start}"` : ""}>${list.items.map((x) => `<li>${inline(x.t)}${x.sub.length ? `<ul>${x.sub.map((y) => `<li>${inline(y)}</li>`).join("")}</ul>` : ""}</li>`).join("")}</${list.tag}>`; list = null; } };
    const lines = src.split("\n");
    for (let i = 0; i < lines.length; i++) {
      const l = lines[i];
      const fence = l.match(/^\s*```\s*([\w+-]*)/);
      if (fence) {
        flushP(); flushL();
        const code = []; i++;
        while (i < lines.length && !/^\s*```/.test(lines[i])) code.push(lines[i++]);
        out += `<pre><code>${code.join("\n")}</code></pre>`; continue;
      }
      let m;
      if ((m = l.match(/^\s*#{1,6}\s+(.*)/))) { flushP(); flushL(); out += `<p class="h">${inline(m[1])}</p>`; continue; }
      if ((m = l.match(/^(\s*)[-•*+]\s+(.*)/))) { flushP(); if (list?.items.length && (list.tag === "ol" || m[1].length >= 2)) { list.items.at(-1).sub.push(m[2]); continue; } if (list?.tag !== "ul") { flushL(); list = { tag: "ul", items: [] }; } list.items.push({ t: m[2], sub: [] }); continue; }
      if ((m = l.match(/^\s*(\d+)[.)]\s+(.*)/))) { flushP(); if (list?.tag !== "ol") { flushL(); list = { tag: "ol", start: +m[1], items: [] }; } list.items.push({ t: m[2], sub: [] }); continue; }
      if ((m = l.match(/^\s*&gt;\s?(.*)/))) { flushP(); flushL(); out += `<blockquote>${inline(m[1])}</blockquote>`; continue; }
      if (/^\s*([-*_])\1{2,}\s*$/.test(l)) { flushP(); flushL(); out += "<hr>"; continue; }
      if (!l.trim()) { flushP(); continue; }   // a blank line keeps a list open: the next item continues it
      if (list && /^\s{2,}\S/.test(l)) { const x = list.items.at(-1); if (x.sub.length) x.sub[x.sub.length - 1] += " " + l.trim(); else x.t += " " + l.trim(); continue; }   // a wrapped list item
      flushL(); para.push(l);
    }
    flushP(); flushL();
    return out;
  }

  const when = (iso) => {
    const d = new Date(iso); if (isNaN(d)) return "";
    const day = (x) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime(), diff = Math.round((day(new Date()) - day(d)) / 864e5);
    const hm = d.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
    if (diff === 0) return hm;
    if (diff === 1) return `Yesterday`;
    if (diff < 7) return d.toLocaleDateString([], { weekday: "short" });
    return d.toLocaleDateString([], { day: "numeric", month: "short", ...(d.getFullYear() !== new Date().getFullYear() ? { year: "numeric" } : {}) });
  };
  const nearBottom = () => log.scrollHeight - log.scrollTop - log.clientHeight < 80;
  const stepName = (s) => String(s || "").replace(/ · .*/, "");
  const running = () => C.run?.state === "running";

  // ---------- drawing ----------
  function liveHtml() {
    const r = C.run, secs = Math.max(0, Math.round((Date.now() - new Date(r.started || Date.now())) / 1000));
    const status = `<div class="chief-status"><span class="dots"><i></i><i></i><i></i></span>${esc(stepName(r.steps?.at(-1)) || (r.text ? "Writing" : "Thinking"))}…<span class="t">${secs >= 5 ? `${secs < 60 ? secs + " s" : Math.floor(secs / 60) + " min " + (secs % 60) + " s"}` : ""}</span></div>`;
    return `${r.text ? `<div class="md">${md(r.text + "\u0001").replace("\u0001", '<span class="caret"></span>')}</div>` : ""}${status}`;
  }
  function drawLive() {
    const el = log.querySelector(".cm.live"); if (!el || !running()) return draw();
    const stick = nearBottom(); el.innerHTML = liveHtml(); if (stick) log.scrollTop = log.scrollHeight;
  }
  function draw() {
    if (C.view === "history") return drawList();
    const last = C.msgs.at(-1), stick = nearBottom() || !log.innerHTML;
    let html = C.msgs.length ? "" : `<div class="chief-empty"><b>What should I do?</b><span>Give me a job in Clyp, or ask anything about your business or a client. I know your folder, I can see the page you're on, and I click around for you.</span></div>`;
    for (const m of C.msgs) {
      if (m.role === "me") { html += `<div class="cm me">${jetHtml(m.text)}</div>`; continue; }
      const steps = m.steps?.length ? `<details class="chief-steps"><summary>Did ${m.steps.length} step${m.steps.length > 1 ? "s" : ""}</summary><ol>${m.steps.map((s) => `<li>${esc(stepName(s))}</li>`).join("")}</ol></details>` : "";
      if (m.error) { html += `<div class="cm bot">${steps}${m.text ? `<div class="md">${md(m.text)}</div>` : ""}<div class="chief-err">${esc(m.error)}</div></div>`; continue; }
      html += `<div class="cm bot">${steps}<div class="md">${md(m.text)}</div>${m.confirm ? `<div class="chief-ask">${esc(m.confirm)}</div>` : ""}</div>`;
    }
    if (running()) html += `<div class="cm bot live">${liveHtml()}</div>`;
    else if (last?.role === "chief" && last.confirm) html += `<div class="chief-yn"><button class="btn primary" data-ch="yes">Yes, do it</button><button class="btn" data-ch="no">No</button></div>`;
    else if (last?.role === "chief" && last.error && last.error !== "Stopped.") html += `<div class="chief-yn"><button class="btn" data-ch="retry">Try again</button></div>`;
    log.innerHTML = html; if (stick) log.scrollTop = log.scrollHeight;
    log.hidden = false; list.hidden = true; form.hidden = false;
    icon.innerHTML = I.history; icon.title = icon.ariaLabel = "Past chats";
    titleEl.textContent = C.chat?.title || "Chief"; titleEl.title = C.chat?.title || "";
    send.textContent = running() ? "Stop" : "Send"; send.classList.toggle("primary", !running()); ta.disabled = running();
    ta.placeholder = running() ? "Working… press Stop to cancel" : C.msgs.length ? "Reply…" : "Give me a job or ask anything";
    fab();
  }
  function drawList() {
    log.hidden = true; list.hidden = false; form.hidden = true;
    icon.innerHTML = I.back; icon.title = icon.ariaLabel = "Back to the chat";
    titleEl.textContent = "Past chats"; titleEl.title = "";
    if (!C.chats.length) { list.innerHTML = `<div class="chief-empty"><b>No past chats yet</b><span>Your chats with the chief are saved here.</span></div>`; return; }
    list.innerHTML = C.chats.map((c) => {
      if (C.del === c.id) return `<div class="chief-row del"><span class="ttl">Delete “${esc(c.title)}”? This can't be undone.</span><button class="btn bad" data-ch="del-yes" data-id="${esc(c.id)}">Delete</button><button class="btn" data-ch="del-no">Cancel</button></div>`;
      return `<div class="chief-row${c.id === C.chat?.id ? " cur" : ""}" data-ch="open" data-id="${esc(c.id)}" role="button" tabindex="0">
        <span class="ttl">${esc(c.title)}</span>${c.running ? `<span class="tag">working…</span>` : `<span class="dt">${esc(when(c.updated))}</span>`}
        <button class="chief-ic sm" data-ch="del" data-id="${esc(c.id)}" title="Delete this chat" aria-label="Delete this chat">${I.trash}</button></div>`;
    }).join("");
  }
  function fab() { root.classList.toggle("busy", running()); root.classList.toggle("unread", C.unread && !C.open); }

  // ---------- data ----------
  async function openChat(id) {
    stopFollow();
    C.view = "chat"; C.del = "";
    if (!id) { C.chat = null; C.msgs = []; C.run = null; store.set(""); draw(); return; }
    try {
      const d = await api(`/aurai/chief?key=${KEY()}&chat=${encodeURIComponent(id)}`);
      if (!d.chat) { store.set(""); C.chat = null; C.msgs = []; C.run = null; }
      else { C.chat = d.chat; C.msgs = d.chat.messages || []; C.run = d.run; store.set(d.chat.id); }
    } catch (e) { C.msgs = [{ role: "chief", error: e.message }]; C.run = null; }
    draw();
    if (running()) follow(C.run.id);
  }
  async function showHistory() {
    C.view = "history"; C.del = ""; drawList();
    try { C.chats = (await api(`/aurai/chief/chats?key=${KEY()}`)).chats || []; } catch (e) { list.innerHTML = `<div class="chief-empty"><span class="chief-err">${esc(e.message)}</span></div>`; return; }
    if (C.view === "history") drawList();
  }
  function stopFollow() { if (C.es) { C.es.close(); C.es = null; } clearInterval(C.poll); C.poll = 0; }
  function follow(id) {   // the reply as it's written (SSE), falling back to a poll
    stopFollow();
    const chatId = C.chat?.id;
    const done = () => { stopFollow(); if (!C.open) C.unread = true; if (C.chat?.id === chatId) openChat(chatId); else fab(); };
    let es; try { es = new EventSource(`/aurai/chief/run/${id}/live`); } catch { return pollRun(id, done); }
    C.es = es;
    const on = (t, f) => es.addEventListener(t, (e) => { if (C.es !== es) return; let d = {}; try { d = JSON.parse(e.data); } catch {} f(d); });
    on("snap", (d) => { C.run = d; if (d.state !== "running") return done(); drawLive(); });
    on("delta", (d) => { if (C.run) { C.run.text = (C.run.text || "") + d.text; drawLive(); } });
    on("reset", () => { if (C.run) { C.run.text = ""; drawLive(); } });
    on("step", (d) => { if (C.run) { (C.run.steps ||= []).push(d.step); drawLive(); } });
    on("done", done);
    es.onerror = () => { if (C.es !== es) return; es.close(); C.es = null; pollRun(id, done); };
  }
  function pollRun(id, done) {
    clearInterval(C.poll);
    C.poll = setInterval(async () => {
      try { const r = await api(`/aurai/chief/run/${id}`); C.run = r; if (r.state !== "running") return done(); drawLive(); }
      catch { done(); }
    }, 1200);
  }
  setInterval(() => { if (C.open && running() && C.view === "chat") drawLive(); }, 1000);   // the seconds counter

  async function say(text, confirmed = false) {
    text = String(text || "").trim(); if (!text || running()) return;
    const w = where();
    C.view = "chat"; C.msgs.push({ role: "me", text }); C.run = { state: "running", steps: [], text: "", started: new Date().toISOString() }; draw();
    try {
      const d = await api("/aurai/chief", { method: "POST", body: { key: KEY(), chat: C.chat?.id || "", video: w.video, page: w.page, title: document.title, playhead: window.ChiefHook?.playhead?.() || null, text, confirmed } });
      C.chat = d.chat; C.msgs = d.chat?.messages || C.msgs; C.run = d.run; store.set(d.chat?.id || ""); draw();
      if (running()) follow(C.run.id);
    } catch (e) { C.run = null; C.msgs.push({ role: "chief", error: e.message }); draw(); }
  }
  function toggle(on) {
    C.open = on ?? !C.open; panel.hidden = !C.open; root.classList.toggle("on", C.open);
    if (C.open) { C.unread = false; if (C.loaded !== KEY() && !running()) { C.loaded = KEY(); openChat(store.get()); } else draw(); setTimeout(() => ta.focus(), 30); }
    fab();
  }
  $(".chief-fab").addEventListener("click", () => toggle());
  root.addEventListener("click", async (e) => {
    const el = e.target.closest("[data-ch]"); if (!el) return;
    const a = el.dataset.ch, id = el.dataset.id;
    if (a === "close") toggle(false);
    if (a === "history") return C.view === "history" ? openChat(C.chat?.id) : showHistory();
    if (a === "new") { openChat(""); setTimeout(() => ta.focus(), 30); }
    if (a === "open") openChat(id);
    if (a === "del") { e.stopPropagation(); C.del = id; drawList(); }
    if (a === "del-no") { C.del = ""; drawList(); }
    if (a === "del-yes") {
      try { C.chats = (await api("/aurai/chief/delete", { method: "POST", body: { key: KEY(), chat: id } })).chats || []; }
      catch (err) { alert(err.message); }
      C.del = "";
      if (C.chat?.id === id) { stopFollow(); C.chat = null; C.msgs = []; C.run = null; store.set(""); }
      drawList();
    }
    if (a === "yes") say("Yes, do it.", true);
    if (a === "no") say("No, don't do that.");
    if (a === "retry") { const lastJet = [...C.msgs].reverse().find((m) => m.role === "me"); if (lastJet) say(lastJet.text); }
  });
  list.addEventListener("keydown", (e) => { if (e.key === "Enter" && e.target.dataset?.ch === "open") openChat(e.target.dataset.id); });
  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    if (running()) { try { await api("/aurai/chief/stop", { method: "POST", body: { key: KEY(), chat: C.chat?.id || "" } }); } catch {} return; }
    if (att && att.busy()) { (window.toast || alert)("Still attaching your picture. Send again in a moment."); return; }
    const t = att ? att.take(ta.value) : ta.value; if (!t.trim()) return; ta.value = ""; ta.style.height = ""; say(t);
  });
  ta.addEventListener("keydown", (e) => { e.stopPropagation(); if (e.key === "Enter" && !e.shiftKey && !e.isComposing) { e.preventDefault(); form.requestSubmit(); } });   // Clyp's own shortcuts never fire while typing here
  ta.addEventListener("input", () => { ta.style.height = ""; ta.style.height = Math.min(140, ta.scrollHeight) + "px"; });
  addEventListener("keydown", (e) => { if (e.key === "Escape" && C.open) { if (C.view === "history") openChat(C.chat?.id); else toggle(false); } });

  // ---------- the hands: chief-api.js queue → chief-hook.js on this page ----------
  const nap = (ms) => new Promise((r) => setTimeout(r, ms));
  (async function hands() {
    for (;;) {
      let cmd = {};
      const hidden = document.visibilityState !== "visible";
      try { cmd = await api(`/aurai/chief/ui/next${hidden ? "?hidden=1" : ""}`); } catch { await nap(3000); continue; }
      if (cmd.taken) { await nap(4000); continue; }
      if (!cmd.id) { if (hidden) await nap(2500); continue; }
      if (C.open && innerWidth < 1100) toggle(false);   // a narrow window: get the panel out of the way
      const result = await (window.ChiefHook?.run(cmd) ?? { ok: false, error: "The page's hands aren't loaded. Reload the page." });
      try { await api("/aurai/chief/ui/done", { method: "POST", body: { id: cmd.id, result } }); } catch {}
    }
  })();
})();
