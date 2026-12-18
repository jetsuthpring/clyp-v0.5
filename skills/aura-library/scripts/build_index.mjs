#!/usr/bin/env node
// build_index.mjs — writes @@CLYP_HOME@@/library/index.json: one entry per library item.
//   node build_index.mjs            (re-run after adding thumbs or test results; it reads tests/results.json)
// Kinds: motion | text | graphic | music | sfx. Paths are absolute so visuals.json can use them directly.
import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
import { execFileSync } from "node:child_process";

const LIB = "@@CLYP_HOME@@/library";
const SKILL = path.dirname(path.dirname(new URL(import.meta.url).pathname));
const require = createRequire(import.meta.url);
const J = (p) => JSON.parse(fs.readFileSync(p, "utf8"));
const ex = (p) => fs.existsSync(p);
const orNull = (p) => (p && ex(p) ? p : null);
const items = [];
const results = ex(path.join(SKILL, "tests/results.json")) ? J(path.join(SKILL, "tests/results.json")) : {};
const add = (e) => { if (results[e.id]) e.tested = results[e.id]; items.push(e); };
const thumb = (id) => orNull(`${LIB}/motion/thumbs/${id.replace(/[:/]/g, "-")}.png`);

// ---- AURAi motion runtime: aura-motion.js (presets) + aura-kit.js (pieces, layouts) ----------------------------
globalThis.window = globalThis;
require(`${LIB}/motion/aura-motion.js`);
require(`${LIB}/motion/aura-kit.js`);
const M = globalThis.AuraMotion, K = globalThis.AuraKit, cat = K.catalog();
// the motion family (New edit → Motion) each piece belongs to: search spreads a template's picks across the families
// library/brain/style-families.json lists for it (the owner 2026-12-05: "use a variety ... not only limit to a couple")
const FAM = {};
for (const st of K.STYLES || []) for (const it of st.items || []) { const m = /^piece:(.+)$/.exec(it); if (m) (FAM[m[1]] = FAM[m[1]] || []).push(st.id); }
const RUNTIME = [`${LIB}/motion/vendor/gsap.min.js`, `${LIB}/motion/aura-motion.js`, `${LIB}/motion/aura-kit.js`];

for (const [id, p] of Object.entries(M.PRESETS)) add({
  id: `preset:${id}`, kind: "motion", type: "aura-motion preset", name: id, tags: [p.kind, p.ease].filter(Boolean),
  description: p.why || "", duration: p.dur ?? null, thumb: null, preview: null,
  files: [`${LIB}/motion/aura-motion.js`], use: `AuraMotion.gsap(gsap, tl, "<selector>", "${id}", <at>)`, offer: "motion-of-an-option",
});
for (const p of cat.pieces) add({
  id: `kit:${p.id}`, kind: p.shelf === "titles" || /title|caption|word|text/.test(p.kind || "") ? "text" : "graphic",
  type: "aura-kit piece", name: p.name, tags: [p.kind, p.shelf, p.sfx && `sfx:${p.sfx}`].filter(Boolean),
  description: p.when || "", fill: p.fill || null, layouts: p.layouts, sfx: p.sfx || null,
  duration: 4.2, thumb: thumb(`kit:${p.id}`), preview: null, files: RUNTIME, offer: "visuals-option",
  families: FAM[p.id] || [],
});
for (const l of cat.layouts) add({
  id: `layout:${l.id}`, kind: "graphic", type: "aura-kit layout", name: l.name, tags: [l.aspect, l.layer, l.face, l.cutout && "cutout"].filter(Boolean),
  description: `${l.when} ${l.why}`.trim(), pieces: l.pieces, aspect: l.aspect, duration: null, thumb: null, preview: null,
  files: RUNTIME, offer: "layout-reference",
});

// ---- AURAi talking-head vibes (library/motion/vibes, scripts/vibe_import.py): a motion graphic in the vibe's world -----
// the owner 2026-11-10: "make it like motion graphic, so we can use them, and suggest in visual". On a slot a vibe draws ONE kit
// piece (the one the line needs, from the vibe's own pieces) in one of the vibe's layouts, dressed in its ground, cards and
// accent (AuraVibe.world). by_layout = the piece the vibe itself uses there (its demo beats), else its first piece that fits.
function vibeItems() {
  const dir = `${LIB}/motion/vibes`; if (!ex(dir)) return [];
  const kitLays = Object.fromEntries(cat.pieces.map((p) => [p.id, p.layouts || []]));
  return fs.readdirSync(dir).filter((f) => f.endsWith(".json") && f !== "vibes.json").sort().map((f) => {
    const v = J(`${dir}/${f}`), id = f.slice(0, -5);
    const pieces = (v.pieces || []).filter((p) => kitLays[p]);
    const shares = (v.layouts || []).filter((l) => K.LAYOUTS[l.id] && K.LAYOUTS[l.id].graphic);      // full-face carries no graphic
    const by_layout = {}, piece_layouts = {};
    for (const b of v.demo || []) if (b.piece && kitLays[b.piece] && !by_layout[b.layout]) by_layout[b.layout] = b.piece;
    for (const l of shares) if (!by_layout[l.id]) { const p = pieces.find((p) => kitLays[p].includes(l.id)); if (p) by_layout[l.id] = p; }
    for (const p of pieces) piece_layouts[p] = shares.map((l) => l.id).filter((l) => kitLays[p].includes(l) || by_layout[l] === p);
    const layouts = shares.map((l) => l.id).filter((l) => by_layout[l]);
    return {
      id: `vibe:${id}`, kind: "graphic", type: "aura-kit vibe", name: v.name, tags: ["vibe", ...String(v.feel || "").split(/,\s*/).filter(Boolean)],
      description: v.line || "", uses: (v.layouts || []).filter((l) => layouts.includes(l.id)).map((l) => `${l.id}: ${l.use}`),
      layouts, pieces, by_layout, piece_layouts, vibe: `${dir}/${f}`, duration: 4.2, thumb: thumb(`vibe:${id}`), preview: null,
      files: [`${dir}/${f}`, `${LIB}/motion/aura-vibe.js`, ...RUNTIME], offer: "visuals-option",
    };
  });
}
if (process.argv.includes("--vibes-only")) {     // vibe_import.py: refresh just the vibe:* entries, leave every other item as it is
  const idx = J(`${LIB}/index.json`), vs = vibeItems();
  idx.items = idx.items.filter((e) => !e.id.startsWith("vibe:")).concat(vs);
  idx.counts = idx.items.reduce((a, e) => ((a[e.kind] = (a[e.kind] || 0) + 1), a), {});
  idx.types = idx.items.reduce((a, e) => ((a[e.type] = (a[e.type] || 0) + 1), a), {});
  fs.writeFileSync(`${LIB}/index.json`, JSON.stringify(idx, null, 1));
  console.log(JSON.stringify({ vibes: vs.map((v) => ({ id: v.id, layouts: v.layouts, by_layout: v.by_layout })) }, null, 1));
  process.exit(0);
}
for (const v of vibeItems()) add(v);

// ---- HyperFrames graphics kit (motion/graphics, CC0, drop-in snippets) --------------------------------------
for (const a of J(`${LIB}/motion/graphics/catalog.json`).assets) add({
  id: `gfx:${a.id}`, kind: a.category === "text" ? "text" : "graphic", type: "hyperframes graphics snippet", name: a.id,
  tags: [a.category, a.license], description: [a.description, a.when_to_use].filter(Boolean).join(" "),
  avoid: a.when_not_to_use || null, call: a.call, vars: a.themable_vars, duration: a.default_duration_s ?? null,
  thumb: thumb(`gfx:${a.id}`), preview: `${LIB}/motion/graphics/preview.html`,
  files: [...a.files.map((f) => `${LIB}/motion/graphics/${f}`), `${LIB}/motion/vendor/gsap.min.js`, `${LIB}/motion/aura-motion.js`], offer: "visuals-option",
});

// ---- HyperFrames registry catalog (data/fx-library): installed with `npx hyperframes add` at build time --------
const SHELF = { text: "text", graphics: "graphic", effects: "motion", transitions: "motion" };
for (const f of J(`${LIB}/motion/fx-library/catalog.json`).items) add({
  id: `hf:${f.name}`, kind: SHELF[f.shelf] || "motion", type: `hyperframes registry ${f.kind}`, name: f.title, tags: [f.shelf, ...(f.tags || [])],
  description: f.does, capcut: f.capcut || null, duration: f.seconds, thumb: f.poster || null, preview: f.video || null,
  files: [], install: f.install.replace("hyperframes add", "hyperframes@0.8.140 add"), offer: "build-only",
  note: "Preview video/poster are remote URLs on HyperFrames' CDN (AURAi never stored them locally). Installed into a build with the install command.",
});

// ---- Text looks (AURAi web/src/textLooks.ts -> text/text-looks.json) ---------------------------------------
const TL = J(`${LIB}/text/text-looks.json`);
// the owner 2026-11-08: "drop all the rest from that text library, and keep only these". Only these 7 looks are in the library;
// the other presets stay in text-looks.json (AURAi's data) but are never indexed, offered or shown.
const KEEP_LOOKS = new Set(["b3", "p13", "d26", "b6", "e16", "dj1", "o4"]);   // Blue box, Butter, Calm, Cream note, Dark glow, Devin, Thin outline
for (const p of TL.presets.filter((p) => KEEP_LOOKS.has(p.id))) add({
  id: `look:${p.id}`, kind: "text", type: "text look", name: p.name, tags: [p.group, p.box ? "box" : null, p.en, p.my].filter(Boolean),
  description: `Text look "${p.name}". English font ${p.en}, Myanmar font ${p.my}.`, css_en: p.css_en, css_my: p.css_my,
  duration: null, thumb: thumb(`look:${p.id}`), preview: null, files: [`${LIB}/text/text-looks.json`], offer: "visuals-option",
});

// ---- Creator Studio caption styles and effects rendered on the owner (data/studio-capfx-demo): references -----------
const CF = `${LIB}/text/studio-capfx-demo`, PV = `${LIB}/text/previews`;
for (const d of fs.readdirSync(CF).sort()) {
  const dir = path.join(CF, d); if (d.startsWith("_") || !fs.statSync(dir).isDirectory()) continue;
  const fx = ex(path.join(dir, "fx")), my = d.endsWith("-my"), key = d.replace(/-my$/, "");
  const renders = ex(path.join(dir, "renders")) ? fs.readdirSync(path.join(dir, "renders")).filter((f) => f.endsWith(".mp4")).sort() : [];
  const card = fx ? `studio-fx-${d}` : `studio-cap-${d}`;
  let plan = {}; try { plan = J(path.join(dir, "plan.json")); } catch {}
  add({
    id: `capfx:${d}`, kind: fx ? "motion" : "text", type: fx ? "creator-studio effect (rendered on the owner)" : "creator-studio caption style (rendered on the owner)",
    name: key.replace(/-/g, " ") + (my ? " (Myanmar)" : ""), tags: [fx ? "effect" : "caption-style", my ? "myanmar" : "english"],
    description: `Example render of the "${key}" ${fx ? "effect" : "caption style"} on the owner's raw-yap footage. Sample words: ${(plan.title || []).join(" / ")}`,
    duration: null, thumb: orNull(`${PV}/${card}.jpg`), preview: orNull(`${PV}/${card}.mp4`) || (renders.length ? path.join(dir, "renders", renders.at(-1)) : null),
    files: [orNull(path.join(dir, "index.html")), ...renders.map((r) => path.join(dir, "renders", r))].filter(Boolean),
    offer: "reference", note: "A finished HyperFrames project on old footage: a look to rebuild, not a drop-in overlay.",
  });
}

// ---- Music (library/music, renamed to titles) -------------------------------------------------------------
const MP = J(`${LIB}/music/music-profile.json`), profiled = new Set();
for (const s of MP.songs) {
  if (!s.file) continue; profiled.add(path.basename(s.file));
  add({ id: `music:${s.id}`, kind: "music", type: "song", name: s.title + (s.artist ? ` - ${s.artist}` : ""), tags: [...(s.vibes || []), s.energy && `energy:${s.energy}`, s.tempo && `${Math.round(s.tempo)} bpm`, s.jet_taste && "house-taste"].filter(Boolean),
    duration: s.dur, thumb: orNull(s.cover), preview: s.file, files: [s.file], start_for: s.start_for, lifts: s.lifts, offer: "music-folder" });
}
const dur = (f) => { try { return +(+execFileSync("ffprobe", ["-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", f]).toString().trim()).toFixed(2); } catch { return null; } };
for (const f of fs.readdirSync(`${LIB}/music`).filter((f) => f.endsWith(".m4a") && !profiled.has(f))) {
  const p = `${LIB}/music/${f}`;
  add({ id: `music:${f.replace(/\.m4a$/, "")}`, kind: "music", type: "song", name: f.replace(/\.m4a$/, ""), tags: ["unprofiled"], duration: dur(p), thumb: orNull(p.replace(/\.m4a$/, ".jpg")), preview: p, files: [p], offer: "music-folder" });
}

// ---- Sound effects (library/sfx: top level = hard links of the folder copies, which keep AURAi's folders) ------
const roles = J(`${LIB}/sfx/sfx-roles.json`), roleOf = {};
for (const [r, v] of Object.entries(roles.roles)) for (const f of v.files || []) (roleOf[f.name] ||= []).push(r);
for (const [pool, v] of Object.entries(roles.pools)) for (const f of v.files || []) (roleOf[f.name] ||= []).push(`pool:${pool}`, ...(f.tags || []));   // tags: the plain sound words (whoosh, hit, click...) a pack import gives each file (sfx_import.py, 2026-11-21)
const sub = {};
for (const d of fs.readdirSync(`${LIB}/sfx`)) { const p = `${LIB}/sfx/${d}`; if (fs.statSync(p).isDirectory()) for (const f of fs.readdirSync(p)) if (f.endsWith(".wav")) sub[f] = `${p}/${f}`; }
for (const f of fs.readdirSync(`${LIB}/sfx`).filter((f) => f.endsWith(".wav")).sort()) {
  const p = `${LIB}/sfx/${f}`;
  add({ id: `sfx:${f.replace(/\.wav$/, "")}`, kind: "sfx", type: "sound effect", name: f.replace(/\.wav$/, ""), tags: [...new Set(roleOf[f] || [])], folder: sub[f] ? path.basename(path.dirname(sub[f])) : null,
    duration: dur(p), thumb: null, preview: p, files: [p, sub[f]].filter(Boolean), offer: "sfx-folder" });
}

const counts = items.reduce((a, e) => ((a[e.kind] = (a[e.kind] || 0) + 1), a), {});
const types = items.reduce((a, e) => ((a[e.type] = (a[e.type] || 0) + 1), a), {});
fs.writeFileSync(`${LIB}/index.json`, JSON.stringify({
  about: "AURAi's motion, text, music and sound-effect libraries, copied (read-only) into Clyp/library on 2026-11-08 for the engine's Clyp. Used by the aura-library skill (.claude/skills/aura-library/SKILL.md). Built by its scripts/build_index.mjs.",
  offer: { "visuals-option": "can be offered as a Visuals option (scripts/lib_option.py makes the page + thumb)", "motion-of-an-option": "a motion preset used inside an option or build", "layout-reference": "a screen layout the kit pieces sit in", "build-only": "HyperFrames registry item: install into the build with `install`; not offered in Visuals until tested", "reference": "a finished example render: a look to rebuild, not a drop-in", "music-folder": "listed by the Studio's The look (Settings music folder)", "sfx-folder": "listed by the Preview edit tab and mapped by sfx_map.json" },
  counts, types, items,
}, null, 1));
console.log(JSON.stringify({ total: items.length, counts, types }, null, 1));
