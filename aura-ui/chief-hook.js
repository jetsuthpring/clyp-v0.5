// The chief's hands on a page (the owner 2026-11-20: "our chief has the capability to click around and do on my behalf not just
// chat bot"). Plain script, no imports, so the same file works in Clip Finder and inside the Clyp editor pages.
//   ChiefHook.run({op, args, ok}) → {ok, page?, error?}
//   ops: read · playhead · go <#/tab or url path> · click <n | "text"> · fill <n | "label"> <value> · key <Enter|Escape|…> · back · wait <ms>
// Inside an iframe it also answers its parent page: postMessage {chief: cmd, id} → {chiefDone: result, id}.
// Anything that rejects, deletes, delivers, posts or signs out is refused unless the command carries ok (the owner said Yes).
(function () {
  if (window.ChiefHook) return;
  const RISKY = /\b(reject|delete|remove|discard|deliver|post|publish|send to client|log ?out|sign ?out|clear all|erase|approve final|approve & deliver)\b/i;
  let items = [];   // the numbered things from the last read

  const visible = (el) => {
    const r = el.getBoundingClientRect(); if (r.width < 2 || r.height < 2) return false;
    const s = getComputedStyle(el); if (s.visibility === "hidden" || s.display === "none" || +s.opacity === 0) return false;
    return r.bottom > 0 && r.right > 0 && r.top < innerHeight && r.left < innerWidth;
  };
  const labelOf = (el) => {
    const t = (el.getAttribute("aria-label") || el.innerText || el.value || el.placeholder || el.title || el.getAttribute("alt") || "").replace(/\s+/g, " ").trim();
    if (t) return t.slice(0, 80);
    const lab = el.id && document.querySelector(`label[for="${CSS.escape(el.id)}"]`); return lab ? lab.innerText.trim().slice(0, 80) : "";
  };
  const inChief = (el) => !!el.closest(".chief");  // never touch the chat itself
  function collect() {
    const sel = "button, a[href], [role=button], [role=tab], [role=menuitem], input:not([type=hidden]), textarea, select, summary, [data-v], [onclick], .card[data-id], .tab, .navitem, .rail a, .rail button, iframe";
    const seen = new Set(), out = [];
    for (const el of document.querySelectorAll(sel)) {
      if (seen.has(el) || inChief(el) || !visible(el)) continue;
      if (el.closest("[disabled]") && el.tagName !== "IFRAME") continue;
      seen.add(el);
      out.push(el);
      if (out.length >= 120) break;
    }
    return out;
  }
  function read() {
    items = collect();
    const root = document.querySelector(".view, main, [role=main]") || document.body;
    const text = (root.innerText || "").replace(/\n{3,}/g, "\n\n").trim().slice(0, 6000);
    const list = items.map((el, i) => {
      const kind = el.tagName === "IFRAME" ? "frame" : el.tagName === "A" ? "link" : /INPUT|TEXTAREA|SELECT/.test(el.tagName) ? `field${el.value ? `="${String(el.value).slice(0, 40)}"` : ""}` : "button";
      return `[${i + 1}] ${kind === "frame" ? (el.title || "embedded page") : labelOf(el) || "(no label)"} (${kind})`;
    });
    return { url: location.href, title: document.title, text, items: list };
  }
  function find(target) {
    if (/^\d+$/.test(String(target))) return items[Number(target) - 1] || null;
    const want = String(target).toLowerCase().trim();
    const all = collect();
    return all.find((el) => labelOf(el).toLowerCase() === want) || all.find((el) => labelOf(el).toLowerCase().includes(want)) || null;
  }
  function ring(el) {
    try {
      el.scrollIntoView({ block: "center", behavior: "smooth" });
      const r = el.getBoundingClientRect(), d = document.createElement("div");
      d.style.cssText = `position:fixed;left:${r.left - 4}px;top:${r.top - 4}px;width:${r.width + 8}px;height:${r.height + 8}px;border:2px solid #82c8e5;border-radius:10px;box-shadow:0 0 0 4px rgba(130,200,229,.35);pointer-events:none;z-index:99999;transition:opacity .4s`;
      document.body.append(d); setTimeout(() => (d.style.opacity = "0"), 700); setTimeout(() => d.remove(), 1200);
    } catch {}
  }
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  async function settle() { await sleep(900); return read(); }

  // the playhead when the owner sends (the owner 2026-12-05, "at 11 seconds, fix that"; "here" = this moment). A player that knows its own
  // clock registers window.ClypPlayhead {el, t(), d(), label, playing()} (studio.js's rough-cut player: the cut's clock, not the
  // recording's). Else the video on screen, in this page or a same-origin frame (the Preview step's player): the one playing,
  // else the biggest one that has been played. Tiny thumbnails don't count.
  function playhead() {
    const val = (f) => (typeof f === "function" ? f() : f);
    const reg = (R) => { try { if (R && R.el && R.el.isConnected && R.el.getClientRects().length) { const t = +val(R.t); if (Number.isFinite(t)) return { t: +t.toFixed(2), d: +(+val(R.d) || 0).toFixed(2), label: String(val(R.label) || ""), playing: !!val(R.playing) }; } } catch {} return null; };
    const own = reg(window.ClypPlayhead); if (own) return own;
    const vids = [];
    const look = (doc, frame, depth) => {
      try {
        if (frame) { const r = reg(frame.contentWindow && frame.contentWindow.ClypPlayhead); if (r) vids.push({ reg: r, frame }); }
        doc.querySelectorAll("video").forEach((v) => vids.push({ v, frame }));
        if (depth < 2) doc.querySelectorAll("iframe").forEach((f) => { try { if (f.contentDocument) look(f.contentDocument, f, depth + 1); } catch {} });
      } catch {}
    };
    look(document, null, 0);
    const box = (x) => { const r = (x.frame || x.v).getBoundingClientRect(), rv = x.v ? x.v.getBoundingClientRect() : r; return r.bottom > 0 && r.top < innerHeight && r.width > 0 ? Math.min(r.width, rv.width) * Math.min(r.height, rv.height) : 0; };
    const c = vids.filter((x) => box(x) >= 140 * 140 && (x.reg || (x.v.readyState > 0 && x.v.duration > 0)));
    const regd = c.find((x) => x.reg); if (regd) return regd.reg;
    const big = (a, b) => box(b) - box(a);
    const x = c.filter((x) => !x.v.paused && !x.v.ended).sort(big)[0] || c.filter((x) => x.v.currentTime > 0.05).sort(big)[0];
    if (!x) return null;
    const src = String(x.v.currentSrc || x.v.src || "").split(/[?#]/)[0].split("/").pop();
    return { t: +x.v.currentTime.toFixed(2), d: +(x.v.duration || 0).toFixed(2), label: x.frame ? "preview player" : src ? `video ${decodeURIComponent(src).slice(0, 30)}` : "video", playing: !x.v.paused && !x.v.ended };
  }
  // the video and step open in this page (the same rule as chief.js's where), for a parent app's chief (Clip Finder)
  function where() {
    const s = location.hash + " " + location.pathname, m = s.match(/\/p\/([\w-]+)(?:\/(\w+))?/);
    if (m) return { video: m[1], page: m[2] || "project" };
    const k = s.match(/#\/(kf|ai)\/([\w-]+)/);
    if (k) return { video: k[2], page: k[1] === "kf" ? "keyframes video" : "AI animation video" };
    return { video: "", page: location.hash.replace(/^#\/?/, "").split("/")[0] || "home" };
  }

  async function run(cmd) {
    const { op, args = [], ok } = cmd || {};
    try {
      if (op === "read") return { ok: true, page: read() };
      if (op === "playhead") return { ok: true, ...where(), playhead: playhead() };   // reads only (Clip Finder's chief, before each message)
      if (op === "wait") { await sleep(Math.min(15000, Number(args[0]) || 1000)); return { ok: true, page: read() }; }
      if (op === "back") { history.back(); return { ok: true, page: await settle() }; }
      if (op === "go") {
        const to = String(args[0] || "");
        if (/^https?:/i.test(to) && new URL(to).origin !== location.origin) return { ok: false, error: "Only pages of this app." };
        if (to.startsWith("#")) location.hash = to; else if (to) location.href = to;
        return { ok: true, page: await settle() };
      }
      if (op === "click" || op === "fill") {
        const el = find(args[0]);
        if (!el) return { ok: false, error: `Nothing on the page matches "${args[0]}". Read the page again.` };
        const label = labelOf(el);
        if (op === "click" && RISKY.test(label) && !ok) return { ok: false, error: `BLOCKED: "${label}" needs the owner's yes. End your reply with one line 'CONFIRM: <what you will do>' and stop.` };
        ring(el); await sleep(350);
        if (op === "click") { el.click(); return { ok: true, clicked: label, page: await settle() }; }
        if (el.type === "password") return { ok: false, error: "Never fill passwords." };
        el.focus();
        const v = String(args[1] ?? "");
        const proto = el.tagName === "TEXTAREA" ? HTMLTextAreaElement.prototype : el.tagName === "SELECT" ? HTMLSelectElement.prototype : HTMLInputElement.prototype;
        Object.getOwnPropertyDescriptor(proto, "value").set.call(el, v);
        el.dispatchEvent(new Event("input", { bubbles: true })); el.dispatchEvent(new Event("change", { bubbles: true }));
        return { ok: true, filled: label, page: await settle() };
      }
      if (op === "key") {
        const k = String(args[0] || "Enter"), el = document.activeElement || document.body;
        for (const t of ["keydown", "keyup"]) el.dispatchEvent(new KeyboardEvent(t, { key: k, bubbles: true }));
        if (k === "Enter" && el.form) el.form.requestSubmit?.();
        return { ok: true, page: await settle() };
      }
      return { ok: false, error: `Unknown step "${op}". Use read, go, click, fill, key, back or wait.` };
    } catch (e) { return { ok: false, error: String(e.message || e).slice(0, 200) }; }
  }
  window.ChiefHook = { run, read, playhead, where };

  // inside an embedded page: answer the parent (Clip Finder / Content OS), local pages only
  if (window.parent !== window) {
    addEventListener("message", async (e) => {
      if (!/^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(e.origin) || !e.data?.chief) return;
      const res = await run(e.data.chief);
      e.source.postMessage({ chiefDone: res, id: e.data.id }, e.origin);
    });
  }
})();
