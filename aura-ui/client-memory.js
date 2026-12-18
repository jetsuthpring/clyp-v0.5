// Client memory (the owner 2026-12-03: "our ai animation or when we talk to agent, chief it should remember the user context overtime
// so later the ai already knows without needing to explain much. u make a .md / agent.md file on the client folder ... after u
// ask those onboarding question", then "our entire editing system get powerful over time know the preference, detail, feedback").
//
// One AGENTS.md per client, in that client's own folder inside the folder this app is connected to (clyp-folder.js). It is the
// first thing every chat and every edit brief reads about the client. Only this file writes it, under a lock, in sections:
//   Who they are (Setup's onboarding answers) · Editing taste (seen on 2+ videos) · Leaning (seen once) · Recent feedback ·
//   Writing and voice · Never · References
// the owner or the client can open it and change anything; the app only adds, moves and removes dated lines.
//
// A client = a brand kit id (Clyp's own notion of a client) or, in Clip Finder's editor copy, its ?cfClient slug. The link
// client id -> folder lives in $STUDIO_HOME/client-memory.json (the engine's brief reads it there). Each app has its own
// STUDIO_HOME and its own .data, so nothing is shared between apps.
"use strict";
const fs = require("fs"), path = require("path"), os = require("os"), http = require("http");
const { spawn, spawnSync } = require("child_process");

// a PDF's text (brand sheets are often PDFs): PyMuPDF when it's installed (clean lines), else macOS's own PDFKit through JXA
function pdfText(f) {
  try {
    const r = spawnSync("python3", ["-I", "-c", "import sys\ntry:\n import pymupdf as m\nexcept ImportError:\n import fitz as m\nd=m.open(sys.argv[1]); sys.stdout.write(''.join(p.get_text() for p in d))", f], { encoding: "utf8", timeout: 20_000, maxBuffer: 8e6 });
    if (r.status === 0 && r.stdout.trim()) return r.stdout;
  } catch {}
  try {
    const js = 'function run(a){ObjC.import("PDFKit");var d=$.PDFDocument.alloc.initWithURL($.NSURL.fileURLWithPath(a[0]));return d.isNil()?"":ObjC.unwrap(d.string);}';
    const r = spawnSync("osascript", ["-l", "JavaScript", "-e", js, f], { encoding: "utf8", timeout: 20_000, maxBuffer: 8e6 });
    if (r.status === 0) return r.stdout.replace(/\n(?=\S{0,3}\n)/g, "").replace(/\n{2,}/g, "\n");
  } catch {}
  return "";
}

const SECTIONS = [["about", "Who they are"], ["taste", "Editing taste"], ["leaning", "Leaning (seen once)"], ["feedback", "Recent feedback"],
  ["voice", "Writing and voice"], ["never", "Never"], ["refs", "References"]];
const CAP = { taste: 40, leaning: 30, feedback: 25, voice: 30, never: 25, refs: 30, about: 40 };
const FILES = ["AGENTS.md", "CLAUDE.md", "client.md"];
// the onboarding questions, reused from AttentionOS's onboarding interview (pains in their words, wants, offer, objections, proof,
// questions prospects ask, who it's not for) plus brand-intake's batch 1 (what they do, who it's for, the feeling)
const QUESTIONS = [
  ["what", "What do they do, in one line?"],
  ["who", "Who is it for? One sentence on the person watching."],
  ["pain", "How do their customers describe the problem, in their own words?"],
  ["want", "What result do their customers want, in their words?"],
  ["offer", "What do they sell or promote in their videos (with the real link)?"],
  ["objection", "What makes people hesitate, and what do they say back?"],
  ["proof", "Two or three client wins or before-and-after stories."],
  ["faq", "The questions prospects ask most, with the answers."],
  ["notfor", "Who is it not for?"],
  ["feel", "What should people feel in the first second? (calm, premium, playful, urgent, technical, warm, bold)"],
  ["never", "One thing their videos must never do."],
];
const REQUIRED_ABOUT = 5;   // answers needed before "About them" counts as done

const today = () => new Date().toISOString().slice(0, 10);
const isDir = (d) => { try { return fs.statSync(d).isDirectory(); } catch { return false; } };
const isFile = (f) => { try { return fs.statSync(f).isFile(); } catch { return false; } };
const norm = (s) => String(s || "").toLowerCase().replace(/\s*[·(].*$/, "").replace(/[^a-z0-9က-႟]+/g, " ").trim();
const slug = (s) => String(s || "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
const cleanName = (n) => String(n || "").replace(/\s*\(.*?\)\s*/g, " ").replace(/\b(info folder|brand sheet|folder|client)\b/gi, "").replace(/\s+/g, " ").trim() || String(n || "");
const oneLine = (s, n = 400) => String(s || "").replace(/\s+/g, " ").trim().slice(0, n);

module.exports = function clientMemory({ ROOT, STUDIO, HOME, folder, UP, CLAUDE }) {
  const MAP = path.join(STUDIO, "client-memory.json");
  const DATA = path.join(ROOT, ".data");
  const readJSON = (f, d) => { try { return JSON.parse(fs.readFileSync(f, "utf8")); } catch { return d; } };
  const writeJSON = (f, v) => { fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f + ".tmp", JSON.stringify(v, null, 1)); fs.renameSync(f + ".tmp", f); };
  const map = () => { const m = readJSON(MAP, {}); return { clients: m.clients && typeof m.clients === "object" ? m.clients : {} }; };
  const idOf = (id) => slug(id).slice(0, 80);

  // ---------- where client folders live inside the connected folder
  function roots() {
    const f = folder();
    const c = [path.join(f, "the owner's folders", "Clients"), path.join(f, "Clients"), path.join(f, "Clients"), path.join(f, "clients")];
    if (/client/i.test(path.basename(f))) c.unshift(f);
    return [...new Set(c)].filter(isDir);
  }
  function folders() {
    const out = [];
    for (const r of roots()) {
      let ds = []; try { ds = fs.readdirSync(r, { withFileTypes: true }); } catch {}
      for (const d of ds) if (d.isDirectory() && !d.name.startsWith(".")) {
        const dir = path.join(r, d.name);
        out.push({ name: d.name, label: cleanName(d.name), dir, files: FILES.filter((n) => isFile(path.join(dir, n))) });
      }
    }
    return out;
  }
  // a client id + name -> its folder: the saved link, else a folder whose cleaned name matches the name or the id
  function guess(id, name) {
    const fs_ = folders(), want = [norm(name), norm(String(id).replace(/-/g, " "))].filter(Boolean);
    const first = (s) => s.split(" ")[0];
    return fs_.find((x) => want.includes(norm(x.label))) || fs_.find((x) => want.some((w) => w.length > 2 && (norm(x.label).startsWith(w) || first(norm(x.label)) === first(w))));
  }
  function resolve(id, name) {
    id = idOf(id); if (!id || id === "default" || id === "all") return null;
    const m = map(), saved = m.clients[id];
    let dir = saved && saved.folder && isDir(saved.folder) ? saved.folder : null;
    if (!dir) { const g = guess(id, name || (saved && saved.name)); if (g) { dir = g.dir; link(id, { name: name || (saved && saved.name) || g.label, folder: dir, auto: true }); } }
    const file = dir ? FILES.map((n) => path.join(dir, n)).find(isFile) || null : null;
    return { id, name: (saved && saved.name) || name || id, folder: dir, file, agents: dir ? isFile(path.join(dir, "AGENTS.md")) : false };
  }
  function link(id, { name, folder: dir, create, auto } = {}) {
    id = idOf(id); if (!id) throw new Error("Pick a client first.");
    if (create) {
      const r = roots()[0] || path.join(folder(), "Clients");
      dir = path.join(r, String(name || id).replace(/[/\\:]/g, " ").trim());
      fs.mkdirSync(dir, { recursive: true });
    }
    if (dir) { dir = path.resolve(String(dir).replace(/^~(?=$|\/)/, HOME)); if (!isDir(dir)) throw new Error("That folder doesn't exist."); }
    const m = map(); m.clients[id] = { ...(m.clients[id] || {}), ...(name ? { name } : {}), ...(dir ? { folder: dir } : {}), at: new Date().toISOString(), ...(auto ? { auto: true } : { auto: false }) };
    writeJSON(MAP, m);
    return m.clients[id];
  }

  // ---------- the file: parse, lock, write
  function parse(text) {
    const head = [], sec = {}; let cur = null, extra = [];
    for (const line of String(text || "").split("\n")) {
      const m = line.match(/^##\s+(.+?)\s*$/);
      if (m) { const k = (SECTIONS.find(([, t]) => norm(t) === norm(m[1])) || [])[0]; cur = k || null; if (k) sec[k] = sec[k] || []; else extra.push(line); continue; }
      if (cur) { if (/^\s*-\s+\S/.test(line)) sec[cur].push(line.replace(/^\s*-\s+/, "").trim()); else if (line.trim()) sec[cur].push(line.trim()); }
      else if (extra.length) extra.push(line); else head.push(line);
    }
    return { head: head.join("\n").trim(), sec, extra: extra.join("\n").trim() };
  }
  function render(name, doc) {
    const top = doc.head || `# ${name}\n\nWhat every Clyp agent knows about ${name}. Chats and edit briefs read this first. Edit it freely: Clyp only adds, moves and removes dated lines.`;
    const body = SECTIONS.map(([k, t]) => `## ${t}\n${(doc.sec[k] || []).map((l) => `- ${l}`).join("\n") || "- (nothing yet)"}`).join("\n\n");
    return `${top}\n\n${body}\n${doc.extra ? `\n${doc.extra}\n` : ""}`;
  }
  const real = (lines) => (lines || []).filter((l) => !/^\(nothing yet\)$/.test(l));
  async function withLock(file, fn) {
    const lock = file + ".lock";
    for (let i = 0; ; i++) {
      try { fs.mkdirSync(lock); break; }
      catch (e) {
        if (e.code !== "EEXIST") throw e;
        try { if (Date.now() - fs.statSync(lock).mtimeMs > 10_000) { fs.rmdirSync(lock); continue; } } catch {}
        if (i > 60) throw new Error("The client's memory file is busy. Try again in a moment.");
        await new Promise((r) => setTimeout(r, 50));
      }
    }
    try { return await fn(); } finally { try { fs.rmdirSync(lock); } catch {} }
  }
  // change the client's AGENTS.md: fn(doc) edits doc.sec; the file is made if it isn't there
  async function edit(id, name, fn) {
    const c = resolve(id, name);
    if (!c) throw new Error("Pick a client first.");
    if (!c.folder) throw new Error(`No folder for ${c.name} yet. Link one in Setup › Their folder.`);
    const file = path.join(c.folder, "AGENTS.md");
    return withLock(file, async () => {
      const doc = parse(isFile(file) ? fs.readFileSync(file, "utf8") : "");
      for (const [k] of SECTIONS) doc.sec[k] = real(doc.sec[k]);
      if (!isFile(file)) {
        const older = FILES.slice(1).filter((n) => isFile(path.join(c.folder, n)));
        doc.head = `# ${c.name}\n\nWhat every Clyp agent knows about ${c.name}. Chats and edit briefs read this first. Edit it freely: Clyp only adds, moves and removes dated lines.${older.length ? `\nOlder notes live in ${older.join(" and ")} in this folder: read them too.` : ""}`;
      }
      const out = fn(doc) || {};
      for (const [k] of SECTIONS) if (doc.sec[k].length > CAP[k]) doc.sec[k] = doc.sec[k].slice(-CAP[k]);
      fs.writeFileSync(file + ".tmp", render(c.name, doc)); fs.renameSync(file + ".tmp", file);
      return { ...out, file, client: c.name };
    });
  }
  // a dated line, deduped against what is there. kind "taste" (from capture) = a lasting edit preference: seen once it is a
  // leaning; seen again (the same words, or a leaning the caller says it repeats) it moves up to Editing taste with a count.
  const stamp = (text, src, n) => `${oneLine(text)}${n > 1 ? ` (${n} videos)` : ""} · ${today()}${src ? ` · ${src}` : ""}`;
  const countOf = (l) => +((l.match(/\((\d+) videos\)/) || [])[1] || 1);
  const sameAs = (l, text) => norm(l) === norm(text);
  function addTo(doc, kind, text, src, repeats) {
    text = oneLine(text); if (!text) return null;
    const S = doc.sec;
    if (kind === "taste") {
      const t = S.taste.findIndex((l) => sameAs(l, text));
      if (t >= 0) { const n = countOf(S.taste[t]) + 1; S.taste.splice(t, 1); S.taste.push(stamp(text, src, n)); return "taste"; }
      const li = typeof repeats === "number" && S.leaning[repeats] ? repeats : S.leaning.findIndex((l) => sameAs(l, text));
      if (li >= 0) { S.leaning.splice(li, 1); S.taste.push(stamp(text, src, 2)); return "taste"; }
      S.leaning.push(stamp(text, src, 1)); return "leaning";
    }
    if (!SECTIONS.some(([k]) => k === kind) || kind === "about") kind = "feedback";
    if (S[kind].some((l) => sameAs(l, text))) return null;
    S[kind].push(stamp(text, src)); return kind;
  }

  // ---------- reading, for prompts and the Setup page
  function read(id, name) {
    const c = resolve(id, name); if (!c) return null;
    let text = "";
    if (c.folder) for (const n of FILES) { const f = path.join(c.folder, n); if (isFile(f)) text += `${text ? "\n\n" : ""}=== ${n} ===\n${fs.readFileSync(f, "utf8")}`; }
    const doc = parse(c.agents ? fs.readFileSync(path.join(c.folder, "AGENTS.md"), "utf8") : "");
    for (const [k] of SECTIONS) doc.sec[k] = real(doc.sec[k]);
    return { ...c, text, sections: doc.sec };
  }
  // the memory for a prompt, capped: whole file(s) up to ~6 KB
  function promptBlock(id, name) {
    const m = read(id, name); if (!m) return "";
    if (!m.folder) return `CLIENT MEMORY: ${m.name} has no folder linked yet, so there is nothing remembered about them. Find their folder with Glob if they have one.`;
    if (!m.text) return `CLIENT MEMORY: ${m.name} (${m.folder}) has no AGENTS.md yet. ONBOARDING applies (below).`;
    const t = m.text.length > 6000 ? m.text.slice(0, 6000) + "\n…(cut; Read the file for the rest)" : m.text;
    return `CLIENT MEMORY for ${m.name} (${m.folder}). Read it before anything else and build on it; don't ask what it already answers:\n${t}`;
  }
  // clients named in a message ("Armin's next reel") whose folder has a memory file: their memory goes in too, so a chat
  // with no client picked still knows them without being told (at most 2, ~3 KB each)
  function mentioned(text, skip = "") {
    const t = ` ${String(text || "").toLowerCase().replace(/[^a-z0-9\u1000-\u109f]+/g, " ")} `, out = [];
    for (const f of folders()) {
      if (!f.files.length) continue;
      const l = norm(f.label), first = l.split(" ")[0];
      if (!(l.length > 2 && t.includes(` ${l} `)) && !(first.length > 2 && t.includes(` ${first} `))) continue;
      if (skip && norm(skip) && (norm(skip) === l || norm(skip).split(" ")[0] === first)) continue;
      let body = ""; for (const n of f.files) { try { body += `${body ? "\n\n" : ""}=== ${n} ===\n${fs.readFileSync(path.join(f.dir, n), "utf8")}`; } catch {} }
      if (body.length > 3000) body = body.slice(0, 3000) + "\n…(cut; Read the file for the rest)";
      out.push(`CLIENT MEMORY for ${f.label} (${f.dir}), named in this message. Use it; don't ask what it already answers:\n${body}`);
      if (out.length >= 2) break;
    }
    return out.join("\n\n");
  }
  // every client this app knows: brand kits (Clyp) + Clip Finder's clients (its overlay's cf-clients.json) + saved links
  const kitsFromStudio = () => new Promise((ok) => {
    const r = http.get({ hostname: UP.hostname, port: UP.port, path: "/api/brand-kits", headers: { origin: UP.origin } }, (res) => {
      let s = ""; res.on("data", (d) => { s += d; }); res.on("end", () => { try { ok(JSON.parse(s).kits || []); } catch { ok([]); } });
    });
    r.on("error", () => ok([])); r.setTimeout(5000, () => { r.destroy(); ok([]); });
  });
  async function list() {
    const seen = new Map(), add = (id, name, from) => { id = idOf(id); if (!id || id === "default" || seen.has(id)) return; seen.set(id, { id, name: name || id, from }); };
    for (const k of await kitsFromStudio()) add(k.id, k.name, "kit");
    const cf = readJSON(path.join(ROOT, "cf-clients.json"), null);
    for (const c of Array.isArray(cf) ? cf : (cf && cf.clients) || []) add(c.slug || c.id, c.name, "client");
    for (const [id, c] of Object.entries(map().clients)) add(id, c.name, "linked");
    const rows = [...seen.values()].map((c) => { const r = resolve(c.id, c.name); return { ...c, name: r.name, folder: r.folder, file: r.file, agents: r.agents }; });
    // every client folder in the connected folder is a client too (Clyp often has one kit but many client folders)
    const taken = new Set(rows.map((r) => r.folder).filter(Boolean));
    for (const f of folders()) if (!taken.has(f.dir) && !seen.has(idOf(f.label))) rows.push({ id: idOf(f.label), name: f.label, from: "folder", folder: f.dir, file: f.files.length ? path.join(f.dir, f.files[0]) : null, agents: f.files.includes("AGENTS.md") });
    return rows.sort((a, b) => a.name.localeCompare(b.name));
  }
  function status(id, name) {
    const m = read(id, name); if (!m) return null;
    const about = (m.sections.about || []).filter((l) => /\S/.test(l.replace(/^\*\*.*?\*\*/, ""))).length;
    return { folder: !!m.folder, about: about >= REQUIRED_ABOUT, aboutCount: about, refs: (m.sections.refs || []).length > 0, older: !!m.folder && !m.agents && !!m.file };
  }

  // ---------- Claude: one quiet call (no tools), for the brand-sheet prefill and the feedback sorter
  const runClaude = (prompt, { model = "haiku", cwd = os.tmpdir(), timeout = 120_000 } = {}) => new Promise((ok, no) => {
    const env = { ...process.env, HOME }; delete env.ANTHROPIC_API_KEY;
    const p = spawn(CLAUDE(), ["-p", "--model", model, "--output-format", "json", "--setting-sources", "", "--strict-mcp-config", "--mcp-config", '{"mcpServers":{}}',
      "--disable-slash-commands", "--disallowedTools", "Bash", "Read", "Write", "Edit", "Glob", "Grep", "WebFetch", "WebSearch", "Task", "NotebookEdit"], { cwd, env, stdio: ["pipe", "pipe", "pipe"] });
    let out = "", err = ""; p.stdout.on("data", (d) => { out += d; }); p.stderr.on("data", (d) => { err += d; });
    const t = setTimeout(() => { try { p.kill("SIGTERM"); } catch {} }, timeout);
    p.on("error", (e) => { clearTimeout(t); no(e); });
    p.on("close", (code) => { clearTimeout(t); try { const j = JSON.parse(out); if (j.is_error) return no(new Error(j.result || "Claude failed")); ok(String(j.result || "")); } catch { no(new Error((err || out || `claude exited ${code}`).slice(-300))); } });
    p.stdin.end(prompt);
  });
  const jsonIn = (s) => { const m = String(s).match(/\{[\s\S]*\}/); if (!m) throw new Error("No JSON in Claude's answer."); return JSON.parse(m[0]); };

  // the brand sheet and other notes in the client's folder, as text (md / txt / json / html; whatever fits in ~40 KB)
  function folderText(dir, cap = 60_000) {
    const out = []; let size = 0;
    const walk = (d, depth) => {
      let ds = []; try { ds = fs.readdirSync(d, { withFileTypes: true }); } catch { return; }
      ds.sort((a, b) => (/brand|sheet|icp|offer|about|onboard/i.test(b.name) ? 1 : 0) - (/brand|sheet|icp|offer|about|onboard/i.test(a.name) ? 1 : 0));
      for (const x of ds) {
        if (size >= cap || x.name.startsWith(".") || x.name === "AGENTS.md") continue;
        const f = path.join(d, x.name);
        if (x.isDirectory() && depth < 2) walk(f, depth + 1);
        else if (/\.pdf$/i.test(x.name) && size < cap) {
          const s = pdfText(f).replace(/[ \t]+/g, " ").slice(0, Math.min(12_000, cap - size)); if (s.trim()) { out.push(`=== ${path.relative(dir, f)} ===\n${s}`); size += s.length; }
        }
        else if (/\.(md|txt|json|html?)$/i.test(x.name)) {
          try { const s = fs.readFileSync(f, "utf8").replace(/<[^>]+>/g, " ").replace(/\s+\n/g, "\n").slice(0, cap - size); out.push(`=== ${path.relative(dir, f)} ===\n${s}`); size += s.length; } catch {}
        }
      }
    };
    walk(dir, 0);
    return out.join("\n\n");
  }
  async function prefill(id, name) {
    const c = resolve(id, name); if (!c || !c.folder) throw new Error("Link their folder first.");
    const text = folderText(c.folder);
    if (!text.trim()) return { answers: {}, from: 0 };
    const ask = `Here are a client's own files (brand sheet, notes). Answer each question ONLY from what these files say, in the client's words where possible, one or two short lines each. If the files don't answer a question, give "". Never guess or invent. Reply with JSON only: {"answers": {"<key>": "<answer or empty>"}}.

QUESTIONS:
${QUESTIONS.map(([k, q]) => `${k}: ${q}`).join("\n")}

FILES:
${text}`;
    const j = jsonIn(await runClaude(ask));
    const answers = {}; for (const [k] of QUESTIONS) if (j.answers && typeof j.answers[k] === "string" && j.answers[k].trim()) answers[k] = oneLine(j.answers[k], 600);
    return { answers, from: Object.keys(answers).length };
  }
  // Setup's "About them": the answers replace the Who they are section; "never" also lands under Never
  function saveAbout(id, name, answers) {
    return edit(id, name, (doc) => {
      const keep = doc.sec.about.filter((l) => !QUESTIONS.some(([, q]) => l.startsWith(`**${q}**`)));
      doc.sec.about = [...QUESTIONS.filter(([k]) => oneLine(answers[k])).map(([k, q]) => `**${q}** ${oneLine(answers[k], 600)}`), ...keep];
      if (oneLine(answers.never)) addTo(doc, "never", answers.never, "setup");
      return { saved: doc.sec.about.length };
    });
  }
  function aboutAnswers(id, name) {
    const m = read(id, name), a = {};
    for (const l of (m && m.sections.about) || []) { const q = QUESTIONS.find(([, t]) => l.startsWith(`**${t}**`)); if (q) a[q[0]] = l.slice(q[1].length + 4).trim(); }
    return a;
  }
  const add = (id, name, kind, text, src) => edit(id, name, (doc) => ({ to: addTo(doc, kind, text, src) }));
  const forget = (id, name, section, line) => edit(id, name, (doc) => { const s = doc.sec[section] || []; const i = s.indexOf(line); if (i >= 0) s.splice(i, 1); return { removed: i >= 0 }; });

  // ---------- the chats' memory block: ```clyp-memory {"client": "...", "facts": [{"kind": "...", "text": "..."}], "about": {...}}```
  async function applyBlock(b, fallbackId) {
    const want = String(b.client || fallbackId || "").trim();
    if (!want) return null;
    // a folder name from the roster, a client id, or a client's name
    let id = idOf(want), name = b.name || null;
    const f = folders().find((x) => norm(x.name) === norm(want) || norm(x.label) === norm(want));
    if (f) {
      const linked = Object.entries(map().clients).find(([, c]) => c.folder === f.dir);
      if (linked) id = linked[0]; else { id = idOf(f.label); link(id, { name: f.label, folder: f.dir, auto: true }); }
      name = name || f.label;
    }
    const facts = (Array.isArray(b.facts) ? b.facts : []).slice(0, 12);
    let changed = 0;
    const r = await edit(id, name, (doc) => {
      if (b.about && typeof b.about === "object") {
        for (const [k, q] of QUESTIONS) if (oneLine(b.about[k])) { doc.sec.about = doc.sec.about.filter((l) => !l.startsWith(`**${q}**`)); doc.sec.about.push(`**${q}** ${oneLine(b.about[k], 600)}`); changed++; }
        if (oneLine(b.about.never)) addTo(doc, "never", b.about.never, "chat");
      }
      for (const x of facts) if (x && addTo(doc, String(x.kind || "feedback"), x.text, "chat")) changed++;
    });
    return { ...r, changed };
  }

  // ---------- learning from finished videos: a video whose Preview is done (approved or exported) is read once
  const CAPTURED = path.join(DATA, "client-memory-captured.json");
  function projectClient(pid) {
    const P = path.join(STUDIO, "projects", pid);
    const C = readJSON(path.join(P, "choices.json"), {}), pj = readJSON(path.join(P, "project.json"), {});
    if (typeof C.brandKit === "string" && C.brandKit && C.brandKit !== "default") return C.brandKit;
    const b = String(pj.batch || ""); let m = b.match(/^clip-finder-(.+)$/) || b.match(/^check-([\w-]+?)-/);
    return m ? m[1] : null;
  }
  async function captureOne(pid) {
    const id = projectClient(pid); if (!id) return { skipped: "no client" };
    const c = resolve(id); if (!c || !c.folder) return { skipped: "no folder" };
    const P = path.join(STUDIO, "projects", pid), pj = readJSON(path.join(P, "project.json"), {});
    const notes = []; const add_ = (n) => { const t = oneLine(n && (n.text || n.note || n.body), 500); if (t && !/^\[(auto|check|qa)/i.test(t)) notes.push(t); };
    const nj = readJSON(path.join(P, "notes.json"), []); for (const n of Array.isArray(nj) ? nj : nj.notes || []) add_(n);
    const ej = readJSON(path.join(P, "earlier.json"), {}); for (const n of [].concat(ej.notes || [], ej.edits || [])) add_(typeof n === "string" ? { text: n } : n);
    const pend = readJSON(path.join(P, "notes"), null); if (typeof pend === "string") add_({ text: pend });
    if (!notes.length) return { skipped: "no notes" };
    const m = read(id);
    const lean = m.sections.leaning || [], taste = m.sections.taste || [];
    const ask = `A video editor finished a video for the client "${c.name}". Below are the notes the creator wrote while reviewing it. Sort them: which are LASTING preferences for this client's future videos (style, pacing, captions, music, colours, hooks, pictures, what to avoid) and which are fixes only for this one video (a typo, a wrong moment, a specific timestamp)? Keep only lasting ones, each rewritten as one short rule in plain words ("Captions smaller", "No whoosh sound effects", "Keep their real room, no green screen"). If a rule says the same thing as a numbered LEANING line below, give that number in "repeats". Reply JSON only: {"lasting": [{"text": "...", "repeats": <number or null>, "never": <true if it's a must-never>}]}.

ALREADY KNOWN (skip these): ${taste.map((l) => l.replace(/ ·.*$/, "")).join(" | ") || "none"}
LEANING:
${lean.map((l, i) => `${i}: ${l.replace(/ ·.*$/, "")}`).join("\n") || "none"}

NOTES ON "${oneLine(pj.title || pid, 120)}":
${notes.map((n) => `- ${n}`).join("\n")}`;
    const j = jsonIn(await runClaude(ask));
    const L = (Array.isArray(j.lasting) ? j.lasting : []).slice(0, 10);
    if (!L.length) return { lasting: 0 };
    // leaning indexes shift as lines move, so match by the words of the repeated line, not its index
    const rep = L.map((x) => (typeof x.repeats === "number" && lean[x.repeats]) ? lean[x.repeats] : null);
    const r = await edit(id, c.name, (doc) => {
      L.forEach((x, i) => {
        const was = rep[i] ? doc.sec.leaning.indexOf(rep[i]) : -1;
        addTo(doc, x.never ? "never" : "taste", x.text, `video: ${oneLine(pj.title || pid, 60)}`, was >= 0 ? was : undefined);
      });
      return { lasting: L.length };
    });
    return r;
  }
  let capturing = false;
  async function captureTick() {
    if (capturing) return; capturing = true;
    try {
      const done = readJSON(CAPTURED, {}); let ids = [];
      try { ids = fs.readdirSync(path.join(STUDIO, "projects")); } catch {}
      for (const pid of ids) {
        const st = readJSON(path.join(STUDIO, "projects", pid, "state.json"), null);
        if (!st || !st.stages || st.stages.preview !== "done") continue;
        const key = String(st.seq || 0);
        if (done[pid] && done[pid].seq === key) continue;
        if (!done[pid] && Date.now() - (fs.statSync(path.join(STUDIO, "projects", pid, "state.json")).mtimeMs) > 3 * 864e5) { done[pid] = { seq: key, at: new Date().toISOString(), old: true }; continue; }   // finished before this existed: not re-read
        let r; try { r = await captureOne(pid); } catch (e) { r = { error: String(e.message).slice(0, 200) }; }
        done[pid] = { seq: key, at: new Date().toISOString(), ...r };
        writeJSON(CAPTURED, done);
      }
      writeJSON(CAPTURED, done);
    } finally { capturing = false; }
  }

  return { SECTIONS, QUESTIONS, REQUIRED_ABOUT, folders, roots, resolve, link, read, promptBlock, mentioned, list, status, prefill, saveAbout, aboutAnswers, add, forget, applyBlock, captureOne, captureTick, edit };
};
