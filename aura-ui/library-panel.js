// AURAi (the owner 2026-11-08): "Add yours" on a Visuals moment offers two ways in, your own file or our library.
// The library panel lists what this project's style allows (aura-ui/library-api.js, read only). Picking one hands the moment to
// Claude with the Studio's own press (POST /api/projects/<id>/next {stage: "visuals", action: "retry", extra: {slot, library}}):
// Claude adds it to that moment as a new option, with the words from your line, and the stage comes back ready.
"use strict";

let libMenu = null;
function libCloseMenu() { if (libMenu) { libMenu.remove(); libMenu = null; document.removeEventListener("pointerdown", libMenuAway, true); } }
function libMenuAway(e) { if (libMenu && !libMenu.contains(e.target)) libCloseMenu(); }

// the two choices, under the "Add yours" tile
function libChooser(tile, sl, add, use) {   // clyp-ownlib: use = a clip from the B-roll library (broll-panel.js)
  libCloseMenu();
  const r = tile.getBoundingClientRect(), W = 260;
  const choice = (title, sub, icon, run) => h("button", { type: "button", class: "libCh", role: "menuitem", onclick: e => { e.stopPropagation(); libCloseMenu(); run(); } },
    h("span", { class: "libChIco", "aria-hidden": "true" }, icon), h("span", { class: "libChTx" }, h("b", {}, title), h("span", {}, sub)));
  libMenu = h("div", { class: "libChoose", role: "menu", "aria-label": "Add your own", style: { left: Math.max(12, Math.min(innerWidth - W - 12, r.left + r.width / 2 - W / 2)) + "px", top: Math.min(innerHeight - 170, r.top + r.height * .45) + "px", width: W + "px" } },
    use && typeof brollPanel === "function" ? choice("Your B-roll library", "Watch your own clips and pick one", "▶", () => brollPanel(sl, use, add)) : null,
    choice("Upload your own", "A clip, photo or screenshot from this computer", "⤒", () => cuPick(add)),
    choice("Choose from our library", "Motion graphics and text looks, ready for this moment", "◫", () => libPanel(sl)));
  document.body.append(libMenu);
  // keep the whole menu on screen (the owner 2026-12-14: "i cant scroll down and look for the library section"): three choices
  // run ~250 px, but the old top allowed only 170 px under it, so the last choice was cut off at the bottom of the window
  const mh = libMenu.offsetHeight;
  libMenu.style.maxHeight = (innerHeight - 24) + "px"; libMenu.style.overflowY = "auto";
  libMenu.style.top = Math.max(12, Math.min(innerHeight - mh - 12, r.top + r.height * .45)) + "px";
  document.addEventListener("pointerdown", libMenuAway, true);
  $("button", libMenu).focus();
}

// the library itself: search, filter, pick one for this moment
function libPanel(sl) {
  const prev = $(".libWrap"); if (prev) prev.remove();
  let group = "", q = "", items = [], sel = null, seq = 0, timer = 0;
  const close = () => { wrap.remove(); removeEventListener("keydown", onKey, true); };
  const onKey = e => { if (e.key === "Escape") { e.preventDefault(); close(); } };
  const search = h("input", { class: "libSearch", type: "search", placeholder: "Search the library: a counter, a checklist, before and after…", "aria-label": "Search the library",
    oninput: e => { clearTimeout(timer); timer = setTimeout(() => { q = e.target.value; load(); }, 280); } });
  const chips = h("div", { class: "libChips", role: "group", "aria-label": "What kind" }), grid = h("div", { class: "libGrid" }), status = h("div", { class: "small muted libStatus" });
  const useBtn = h("button", { class: "btn primary", disabled: true, onclick: () => use() }, "Use for this moment"), pickName = h("div", { class: "libPicked small" }, "Pick something from the library.");
  const box = h("div", { class: "libBox", role: "dialog", "aria-modal": "true", "aria-label": "Our library" },
    h("div", { class: "libHead" }, h("div", {}, h("h2", {}, "Our ", h("em", {}, "library")), h("div", { class: "small muted" }, `${fmt1(sl.t0)}–${fmt1(sl.t1)}`, sl.line ? ` · “${String(sl.line).slice(0, 90)}${String(sl.line).length > 90 ? "…" : ""}”` : "")),
      h("button", { class: "libX", type: "button", "aria-label": "Close", onclick: close }, "×")),
    h("div", { class: "libTools" }, search, chips), status, grid,
    h("div", { class: "libFoot" }, pickName, h("div", { class: "small dim" }, "Claude fills in the words from your line and adds it here as a new option."), useBtn));
  const wrap = h("div", { class: "libWrap", onclick: e => { if (e.target === wrap) close(); } }, box);
  document.body.append(wrap); addEventListener("keydown", onKey, true); search.focus();

  function paintChips(groups) {
    chips.innerHTML = ""; const all = groups.reduce((n, g) => n + g.count, 0);
    [{ id: "", name: "All", count: all }, ...groups].forEach(g => chips.append(h("button", { type: "button", class: "libChip" + (g.id === group ? " on" : ""), "aria-pressed": String(g.id === group),
      onclick: () => { group = g.id; paint(); paintChips(groups); } }, g.name, h("span", {}, String(g.count)))));
  }
  // full screen, in this edit's own frame (the owner: "make it full screen style. it adapt base on the format"); it plays on hover and while picked
  const F = (typeof isWide === "function" ? isWide() : isLong()) ? "w" : "v", FW = F === "w" ? 1920 : 1080, FH = F === "w" ? 1080 : 1920;
  grid.classList.toggle("wide", F === "w");
  const live = (c, it) => { const full = it.full && it.full[F], box = $(".libThumb", c); if ($(".libLive", box)) return;
    if (full) { const k = box.clientWidth / FW, fr = h("iframe", { class: "libLive", src: full.page, title: "", tabindex: "-1", style: { width: FW + "px", height: FH + "px", transform: `scale(${k})` } }); fr.onload = () => fr.classList.add("on"); box.append(fr); }
    else if (it.video && it.preview) { const v = h("video", { class: "libLive on", src: it.preview, autoplay: true, loop: true, playsinline: true, muted: true }); box.append(v); } };
  const still = c => { if (c.classList.contains("on")) return; const x = $(".libLive", c); if (x) x.parentNode.removeChild(x); };
  function card(it) {
    const full = it.full && it.full[F], img = h("img", { src: full ? full.poster : it.thumb, alt: "", loading: "lazy" });
    const c = h("button", { type: "button", class: "libCard" + (sel && sel.id === it.id ? " on" : ""), title: it.about || it.name,
      onclick: () => { sel = it; $$(".libCard", grid).forEach(x => { x.classList.toggle("on", x === c); if (x !== c) still(x); }); live(c, it); pickName.innerHTML = ""; pickName.append(h("b", {}, it.name)); useBtn.disabled = false; },
      onmouseenter: () => live(c, it), onmouseleave: () => still(c) },
      h("div", { class: "libThumb" + (full ? " full" : "") }, img), h("div", { class: "libName" }, it.name), it.about ? h("div", { class: "libAbout" }, it.about) : null);
    return c;
  }
  function paint() {
    const show = group ? items.filter(i => i.group === group) : items; grid.innerHTML = "";
    if (!show.length) grid.append(h("div", { class: "muted libEmpty" }, q ? "Nothing in the library matches that. Try other words." : "Nothing here for this template."));
    show.forEach(it => grid.append(card(it)));
    status.textContent = q ? `${show.length} best matches for “${q}”` : `${show.length} in the library for this template`;
  }
  async function load() {
    const n = ++seq; status.textContent = q ? "Searching…" : "Loading the library…";
    try {
      const r = await fetch(`/aurai/library?project=${encodeURIComponent(cur.id)}${q.trim() ? "&q=" + encodeURIComponent(q.trim()) : ""}${window.auraiLang && auraiLang() === "my" ? "&lang=my" : ""}${F === "w" ? "&frame=w" : ""}`).then(x => x.json());
      if (n !== seq) return; if (r.error) throw new Error(r.error);
      items = r.items || []; if (group && !(r.groups || []).some(g => g.id === group)) group = ""; paintChips(r.groups || []); paint();
    } catch (e) { if (n === seq) status.textContent = "Couldn't open the library: " + (e.message || e); }
  }
  async function use() {
    if (!sel) return; useBtn.disabled = true;
    try {
      await flushSave();
      const r = await api(`/api/projects/${cur.id}/next`, { method: "POST", body: { stage: "visuals", action: "retry", message: `Claude is adding “${sel.name}” from your library…`,
        extra: { slot: sl.id, library: { id: sel.id, name: sel.name } } } });
      libWaitSet({ slot: sl.id, name: sel.name, at: Date.now(), n: (sl.options || []).length });
      sampleSaid(r); close(); toast(`Sent to Claude: “${sel.name}” is being made for this moment.`, 4200); loadNow();
      setTimeout(() => { const t = document.querySelector(`.libWaitT[data-wait="${sl.id}"]`); if (t) t.scrollIntoView({ block: "nearest", inline: "nearest", behavior: "smooth" }); }, 400);
    } catch (e) { toast(errText(e), 7000); useBtn.disabled = false; }
  }
  load();
}

// Clyp (the owner 2026-11-09): "when I click it, it gives me the message that it's being sent to Claude [but nothing on the moment
// changes] ... what I want is a loading panel so I can see that it's generating ... and we are waiting for the clock to finish.
// If not, we can see if it's working or not". A library pick puts a tile in that moment's row, before "Add yours": a spinner,
// the item's name and a running clock, until Claude's new option lands (the row grows) or Claude answers without one.
const libWaitKey = () => "clypLibWait:" + (cur && cur.id);
function libWaitGet() { try { return JSON.parse(sessionStorage.getItem(libWaitKey()) || "null"); } catch (e) { return null; } }
function libWaitSet(w) { try { w ? sessionStorage.setItem(libWaitKey(), JSON.stringify(w)) : sessionStorage.removeItem(libWaitKey()); } catch (e) { } }
const libClock = ms => { const s = Math.max(0, Math.floor(ms / 1000)); return Math.floor(s / 60) + ":" + String(s % 60).padStart(2, "0"); };
function libWaitNote(ms) {
  if (typeof noClaude === "function" && noClaude()) return "Claude isn't connected. In Claude Code, say: open Clyp";
  if (ms > 6 * 60e3) return "Taking much longer than usual. Check Claude Code is still running";
  if (ms > 3 * 60e3) return "Taking a little longer than usual…";
  return "Claude is building it with the words from your line";
}
function libWaitTile(sl) {
  const w = libWaitGet(); if (!w || w.slot !== sl.id) return null;
  const n = (sl.options || []).length, vis = typeof stOf === "function" ? stOf("visuals") : "";
  if (n > w.n) { libWaitSet(null); toast(`Added “${w.name}” as option ${n}.`, 4200); return null; }                  // it landed
  if (vis && vis !== "working" && Date.now() - w.at > 15e3) { libWaitSet(null); return null; }                        // Claude answered without one (the stage message says why)
  const ms = Date.now() - w.at;
  return h("div", { class: "opt libWaitT" + (typeof isLong === "function" && isLong() ? " wide" : ""), "data-wait": sl.id, title: `Claude is adding “${w.name}” to this moment`, role: "status", "aria-live": "polite" },
    h("div", { class: "om libWaitBox" + (typeof isLong === "function" && isLong() ? " wide" : "") },
      h("span", { class: "libSpin", "aria-hidden": "true" }), h("b", { class: "libClock", "data-at": String(w.at) }, libClock(ms)),
      h("span", { class: "libWaitNote" }, libWaitNote(ms))),
    h("span", { class: "pick" }, "Making it…"), h("div", { class: "ol" }, w.name));
}
// the clock and the note tick every second without redrawing the page
setInterval(() => { document.querySelectorAll(".libWaitT .libClock").forEach(c => { const ms = Date.now() - +c.dataset.at; c.textContent = libClock(ms); const nt = c.parentNode.querySelector(".libWaitNote"); if (nt) nt.textContent = libWaitNote(ms); }); }, 1000);
