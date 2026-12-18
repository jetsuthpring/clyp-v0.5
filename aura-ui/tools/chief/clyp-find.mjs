// clyp-find — the chats' small search (RAG) over the connected folder (the owner 2026-12-03: "make sure our skill is loading
// effectively and using rag system if needed. and we want to be very efficient with token").
// Instead of Reading a 70 KB brand sheet or a whole vault, a chat asks for the few passages that answer its question:
//   clyp-find "creatine before a match" --in "<client folder or file>" [--in ...] [-k 8]
//   clyp-find --hooks "why skills disappear on match day" [-k 8]      (the hook library: H-id, template, example, views)
//   Several questions in one call: separate them with "|" (each gets its own few results).
// Ranking is BM25 over ~900-character passages (paragraphs merged), so a passage with the rare words of the question wins.
// Burmese has no spaces between words, so Burmese runs are split into 2-character pieces. Output stays under ~7 KB.
import fs from "node:fs";
import path from "node:path";
import os from "node:os";

const argv = process.argv.slice(2);
const ins = [], q = []; let k = 8, hooks = false;
for (let i = 0; i < argv.length; i++) {
  const a = argv[i];
  if (a === "--in") ins.push(argv[++i] || "");
  else if (a === "-k") k = Math.max(1, Math.min(20, parseInt(argv[++i], 10) || 8));
  else if (a === "--hooks") hooks = true;
  else q.push(a);
}
const query = q.join(" ").trim();
const home = os.homedir();
const tilde = (p) => (p.startsWith("~") ? path.join(home, p.slice(1)) : p);
const say = (s) => { process.stdout.write(s.endsWith("\n") ? s : s + "\n"); };
if (!query) { say('Usage: clyp-find "<question>" --in "<folder or file>" [-k 8]   ·   clyp-find --hooks "<topic>"'); process.exit(0); }

const STOP = new Set("a an and are as at be but by for from has have how i if in into is it its me my not of on or our so than that the their them then there these they this to was we what when where which who why will with you your do does did can just about more most very get got".split(" "));
const stem = (w) => w.replace(/(ing|ed|es|s)$/, "").replace(/(.)\1$/, "$1");
function terms(text) {
  const out = [];
  for (const m of String(text).toLowerCase().matchAll(/[a-z0-9]+|[က-႟]+/g)) {
    const w = m[0];
    if (/^[က-႟]/.test(w)) { for (let i = 0; i + 1 < w.length; i++) out.push(w.slice(i, i + 2)); continue; }
    if (w.length < 2 || STOP.has(w)) continue;
    out.push(stem(w));
  }
  return out;
}

function bm25(docs, qs) {
  const N = docs.length || 1, df = new Map(), toks = docs.map((d) => terms(d.text));
  const avg = toks.reduce((s, t) => s + t.length, 0) / N || 1;
  for (const t of toks) for (const w of new Set(t)) df.set(w, (df.get(w) || 0) + 1);
  const uq = [...new Set(qs)];
  return docs.map((d, i) => {
    const tf = new Map(); for (const w of toks[i]) tf.set(w, (tf.get(w) || 0) + 1);
    let s = 0, hit = 0;
    for (const w of uq) {
      const f = tf.get(w); if (!f) continue; hit++;
      const idf = Math.log(1 + (N - (df.get(w) || 0) + 0.5) / ((df.get(w) || 0) + 0.5));
      s += idf * (f * 2.2) / (f + 1.2 * (0.25 + 0.75 * toks[i].length / avg));
    }
    return { ...d, score: s * (0.5 + hit / uq.length) };   // passages that cover more of the question rank higher
  }).filter((d) => d.score > 0).sort((a, b) => b.score - a.score);
}

if (hooks) {
  const lib = [path.join(home, "the owner's folders/script-studio/library/hooks/viral-hook-library.json"),
    path.join(home, "OS/software/the owner's folders/script-studio/library/hooks/viral-hook-library.json")].find((f) => fs.existsSync(f));
  if (!lib) { say("No hook library on this Mac."); process.exit(0); }
  const all = JSON.parse(fs.readFileSync(lib, "utf8"));
  const docs = all.map((h) => ({ h, text: `${h.template} ${h.hook} ${h.when} ${(h.angles || []).join(" ")}` }));
  const line = (h) => `- ${h.id} · ${h.template}${h.hook && h.hook !== h.template ? ` · e.g. "${String(h.hook).slice(0, 100)}"` : ""}${h.views ? ` · ${Math.round(h.views / 1000)}K views` : ""}`;
  // several topics in one call ("a | b | c"): each gets its own few hooks, so a list of ideas costs one step, not five
  const qs = query.split("|").map((x) => x.trim()).filter(Boolean), per = qs.length > 1 ? Math.max(2, Math.ceil(k / qs.length)) : k;
  const seen = new Set();
  say(`Hooks from the library (${all.length} in all; any H-id is valid). Build on the template's fixed words:`);
  for (const one of qs) {
    const top = bm25(docs, terms(one)).filter((d) => !seen.has(d.h.id)).slice(0, per);
    if (qs.length > 1) say(`For "${one.slice(0, 80)}":`);
    if (!top.length) say("- none matched; use a flip-the-belief template below");
    for (const { h } of top) { seen.add(h.id); say(line(h)); }
  }
  // a faceless script's hook flips the viewer's wrong picture: always offer the most-viewed myth / mistake templates too
  const flip = all.filter((h) => !seen.has(h.id) && (h.angles || []).some((a) => /myth|mistake/i.test(a))).sort((a, b) => (b.views || 0) - (a.views || 0)).slice(0, 4);
  if (flip.length) { say("Flip-the-belief templates, most viewed:"); flip.forEach((h) => say(line(h))); }
  process.exit(0);
}

if (!ins.length) { say('Add --in "<client folder or file>" (find it with Glob first). The whole connected folder is too big to search.'); process.exit(0); }
const TEXT = /\.(md|txt|json|csv|srt|vtt|ya?ml|html?)$/i, SKIP = /^(node_modules|\.git|Library|\.cache|\.next|dist|build|\.Trash)$/;
const files = [];
function walk(p, depth) {
  if (files.length > 4000) return;
  let st; try { st = fs.statSync(p); } catch { return; }
  if (st.isFile()) { if (TEXT.test(p) && st.size < 4e6) files.push(p); return; }
  if (!st.isDirectory() || depth > 8) return;
  let names = []; try { names = fs.readdirSync(p); } catch { return; }
  for (const n of names) if (!n.startsWith(".") && !SKIP.test(n)) walk(path.join(p, n), depth + 1);
}
for (const p of ins) walk(path.resolve(tilde(p)), 0);
if (!files.length) { say(`No text files in ${ins.join(", ")}. Check the path with Glob.`); process.exit(0); }

const docs = [];
for (const f of files) {
  let txt; try { txt = fs.readFileSync(f, "utf8"); } catch { continue; }
  if (/\.json$/i.test(f)) txt = txt.replace(/[{}\[\]"]+/g, " ").replace(/\\n/g, "\n");
  const lines = txt.split("\n");
  let buf = [], start = 1, size = 0;
  const flush = (end) => { const t = buf.join("\n").trim(); if (t) docs.push({ f, line: start, text: t }); buf = []; size = 0; start = end + 2; };
  lines.forEach((ln, i) => {
    if (!buf.length) start = i + 1;
    buf.push(ln); size += ln.length + 1;
    if (size > 900 || (size > 400 && !ln.trim())) flush(i);
  });
  flush(lines.length);
}
// several questions in one call ("a | b"): the best passages for each, merged, so one step covers a list of ideas
const qs = query.split("|").map((x) => x.trim()).filter(Boolean), per = qs.length > 1 ? Math.max(2, Math.ceil(k / qs.length)) : k;
const picked = new Map();
for (const one of qs) for (const d of bm25(docs, terms(one)).filter((d) => !picked.has(d.f + d.line)).slice(0, per)) picked.set(d.f + d.line, d);
const top = [...picked.values()];
if (!top.length) { say(`Nothing in ${files.length} files matched. Try the plain words the source would use, or a synonym.`); process.exit(0); }
say(`${top.length} best passages from ${files.length} files. Quote these; Read a file (with offset/limit) only for more around a hit.`);
let used = 0;
for (const d of top) {
  const body = d.text.replace(/\n{2,}/g, "\n").slice(0, 900);
  if (used + body.length > 7000) break;
  used += body.length;
  say(`\n### ${d.f.replace(home, "~")}:${d.line}\n${body}`);
}
