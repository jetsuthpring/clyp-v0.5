// The frame-by-frame check for live edits (the owner 2026-11-26: "glitch picture popping off error on the video even i remove it. make sure
// there is no error like this for all"). Loaded after edits.js, clyp-livemp4.js and clyp-slip.js.
//
// EX.liveFrameCheck() steps the preview one frame at a time across every live remove, trim, move and swap (the old place, the new
// place for a move, and 2 frames either side) and fails a frame where the old piece could show:
//   - a template built as a web page: the live page must be up and the removed or moved piece's elements invisible there
//   - a template that renders a plain video: the live layer must be up and what covers the frame must be on that very frame
// It returns { ok, frames, fails: [{ edit, what, t, why }] } and puts the preview back where it was. It plays nothing and saves nothing.
(() => {
const R = window.__rv; if (!R) return;
const { S, EX, video } = R;
const KINDS = new Set(["remove", "move", "slot-remove", "slot-media", "layout"]);
const fps = () => (S.man && +S.man.fps > 0 && +S.man.fps) || 29.97;
const sleep = ms => new Promise(r => setTimeout(r, ms));
// wait until ok() or ms have gone by (a player gets up to half a second per frame to catch up, the way a viewer would see it)
async function until(ok, ms) { const end = performance.now() + ms; await sleep(16); while (!ok() && performance.now() < end) await sleep(20); }
async function seek(t) { if (Math.abs(video.currentTime - t) < 1e-4) return; const p = new Promise(r => video.addEventListener("seeked", r, { once: true })); video.currentTime = t; await Promise.race([p, sleep(2000)]); }
function pageOn() { const ov = document.getElementById("lgStage"); return !!(ov && ov.classList.contains("on")); }
function shown(doc, id) {
  const n = doc.getElementById(id); if (!n) return false; const win = doc.defaultView;
  for (let y = n; y && y !== doc.body; y = y.parentElement) { const c = win.getComputedStyle(y); if (c.display === "none" || c.visibility === "hidden" || +c.opacity < 0.02) return false; }
  const r = n.getBoundingClientRect(); return r.width > 1 && r.height > 1;
}
// the stretches each live edit could leave the old piece showing in: [{edit, what, e, t0, t1, newAt}]
function stretches() {
  const l = EX.lm; if (!l || !S.man) return [];
  const evs = S.man.events || [], out = [];
  for (const x of l.D.items) {
    if (!(x.status === "pending" || x.status === "sent") || !KINDS.has(x.kind)) continue;
    if (x.kind === "layout") { if (x.t1 > x.t) out.push({ edit: x.id, what: "layout", e: null, t0: +x.t, t1: +x.t1 }); continue; }
    const e = evs.find(y => y && (y.id === x.target || (x.kind.startsWith("slot-") && y.slot === x.target))); if (!e || e.type === "cut") continue;
    const s = { edit: x.id, what: (e.text || e.type) + " (" + x.kind + ")", e, t0: e.t0, t1: e.t1, removed: x.kind === "remove" || x.kind === "slot-remove" };
    if (x.kind === "move" && x.to) s.newAt = [+x.to.t0, +x.to.t1];
    out.push(s);
  }
  return out;
}
EX.liveFrameCheck = async (opts = {}) => {
  const wait = opts.wait != null ? opts.wait : 500, f = 1 / fps(), edge = (opts.pad != null ? opts.pad : 2) * f, list = stretches(), fails = []; let frames = 0;
  const was = video.currentTime, playing = !video.paused; video.pause();
  const page = !!(EX.lm && EX.lm.LG && EX.lm.LG.st && EX.lm.LG.st.comp);
  for (const s of list) {
    const removedNow = s.removed || (s.e && EX.lm.askOf(s.e).remove);
    for (let t = Math.max(0, s.t0 - edge); t < s.t1 + edge - 1e-6; t += f) {
      if (s.newAt && !removedNow && t >= s.newAt[0] && t < s.newAt[1]) continue;      // where it plays now: that's meant to show
      await seek(t); frames++;
      let why = null;
      if (page) {
        await until(() => pageOn() && Math.abs(EX.lm.LG.at - video.currentTime) < 0.005, wait);
        const els = s.e && EX.lgEls ? EX.lgEls(s.e) || [] : [];
        if (!els.length) { if (!EX.lmCover || !EX.lmCover().ok) why = "nothing hides it here (the page can't find its elements, and no cover is up)"; }
        else if (!pageOn()) why = "the live page isn't showing, so the finished video (with the old piece) is";
        else { const doc = EX.lm.LG.fr && EX.lm.LG.fr.contentDocument; const on = doc ? els.filter(id => shown(doc, id)) : els; if (on.length) why = "still visible: #" + on.join(", #"); }
      } else {
        let c = null; await until(() => { c = EX.lmCover ? EX.lmCover() : null; return c && c.up && c.ok; }, wait);
        if (!c || !c.want) why = "no cover planned for this frame";
        else if (!c.up) why = "the live layer isn't up";
        else if (!c.ok) why = "the cover isn't on this frame yet (loading or seeking)";
      }
      if (why) fails.push({ edit: s.edit, what: s.what, t: Math.round(t * 1000) / 1000, why });
    }
  }
  await seek(was); if (playing) video.play().catch(() => {});
  return { ok: !fails.length, edits: list.length, frames, fails };
};
})();
