// The Setup tab's server side (clyp-setup.js; the owner 2026-12-03: "a specific tab for set up where they gonna come and submit,
// connect, attach, everything so that its very easy for them and us to start working"). Everything about a client's memory
// goes through client-memory.js (the one writer of their AGENTS.md); this file only routes.
//   GET  /aurai/clients                     every client (brand kits, Clip Finder's clients, linked folders) + the folders found
//   GET  /aurai/client?id=&name=            one client: its folder, checklist, memory sections, onboarding answers
//   POST /aurai/client/link {id, name, folder | create}     POST /aurai/client/prefill {id, name}   (from their brand sheet)
//   POST /aurai/client/about {id, name, answers}            POST /aurai/client/note {id, name, kind, text}
//   POST /aurai/client/forget {id, name, section, line}
"use strict";
module.exports = function clientApi(memory) {
  const out = (res, st, b) => { if (res.headersSent) return; res.writeHead(st, { "Content-Type": "application/json", "Cache-Control": "no-store" }); res.end(JSON.stringify(b)); };
  const body = (req) => new Promise((ok) => { let s = ""; req.on("data", (d) => { s += d; if (s.length > 1e6) req.destroy(); }); req.on("end", () => { try { ok(JSON.parse(s || "{}")); } catch { ok({}); } }); req.on("error", () => ok({})); });
  const one = (id, name) => {
    const c = memory.resolve(id, name); if (!c) return null;
    const m = memory.read(id, name);
    return { client: { id: c.id, name: c.name, folder: c.folder, file: c.file, agents: c.agents }, status: memory.status(id, name), sections: m.sections,
      answers: memory.aboutAnswers(id, name), questions: memory.QUESTIONS, required: memory.REQUIRED_ABOUT, labels: memory.SECTIONS };
  };
  return async function route(req, res, p, isOwnPage) {
    if (!(p === "/aurai/clients" || p.startsWith("/aurai/client"))) return false;
    if (req.method !== "GET") { const o = req.headers.origin || req.headers.referer; if (!o || !isOwnPage(o)) return out(res, 403, { error: "no" }), true; }
    try {
      const q = new URL(req.url, "http://x").searchParams;
      if (p === "/aurai/clients" && req.method === "GET") return out(res, 200, { roots: memory.roots(), clients: await memory.list(), folders: memory.folders().map((f) => ({ name: f.name, label: f.label, dir: f.dir, files: f.files })) }), true;
      if (p === "/aurai/client" && req.method === "GET") { const r = one(q.get("id"), q.get("name")); return out(res, r ? 200 : 400, r || { error: "Pick a client first." }), true; }
      if (req.method !== "POST") return out(res, 405, { error: "POST" }), true;
      const b = await body(req);
      if (p === "/aurai/client/link") { memory.link(b.id, { name: b.name, folder: b.folder, create: !!b.create }); return out(res, 200, one(b.id, b.name)), true; }
      if (p === "/aurai/client/prefill") return out(res, 200, await memory.prefill(b.id, b.name)), true;
      if (p === "/aurai/client/about") { await memory.saveAbout(b.id, b.name, b.answers || {}); return out(res, 200, one(b.id, b.name)), true; }
      if (p === "/aurai/client/note") { const r = await memory.add(b.id, b.name, String(b.kind || "feedback"), String(b.text || ""), "setup"); return out(res, 200, { ...one(b.id, b.name), to: r.to }), true; }
      if (p === "/aurai/client/forget") { await memory.forget(b.id, b.name, String(b.section || ""), String(b.line || "")); return out(res, 200, one(b.id, b.name)), true; }
      return out(res, 404, { error: "no such route" }), true;
    } catch (e) { return out(res, 400, { error: String(e.message || e).slice(0, 300) }), true; }
  };
};
