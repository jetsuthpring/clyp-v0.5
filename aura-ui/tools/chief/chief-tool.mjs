// clyp-api and clyp-ui's body: one call to this Clyp's front end (127.0.0.1:$CLYP_CHIEF_PORT), printed for the chief.
const [kind, ...argv] = process.argv.slice(2);
const base = `http://127.0.0.1:${process.env.CLYP_CHIEF_PORT || 4192}`;
const headers = { "content-type": "application/json", "x-chief": process.env.CLYP_CHIEF_TOKEN || "chief" };
const LIMIT = 60000;
try {
  if (kind === "api") {
    const [method = "GET", path = "", body = ""] = argv;
    if (!/^\/(api\/|aurai\/(anim|kf)(\/|$))/.test(path)) { console.log("clyp-api: the path must start with /api/, /aurai/anim or /aurai/kf (e.g. clyp-api GET /api/projects)"); process.exit(2); }
    const r = await fetch(`${base}/aurai/chief/api`, { method: "POST", headers, body: JSON.stringify({ method, path, body }) });
    const t = await r.text();
    if (r.status === 403) { try { console.log(JSON.parse(t).error); } catch { console.log(t); } process.exit(3); }
    console.log(r.ok ? "" : `HTTP ${r.status}: `, t.slice(0, LIMIT));
    if (t.length > LIMIT) console.log(`[CUT OFF: ${LIMIT} of ${t.length} characters shown. This is incomplete; never count from it. Ask for one project.]`);
  } else if (kind === "at") {   // clyp-at <video> <time>
    const [video = "", t = ""] = argv;
    if (!video || !t) { console.log("clyp-at <video id> <seconds|m:ss>   e.g. clyp-at my-video 0:11"); process.exit(2); }
    const r = await fetch(`${base}/aurai/chief/at`, { method: "POST", headers, body: JSON.stringify({ video, t }) });
    const j = await r.json().catch(() => ({ text: `HTTP ${r.status}` }));
    console.log(String(j.text || "").slice(0, LIMIT));
  } else {
    const [op = "read", ...args] = argv;
    const r = await fetch(`${base}/aurai/chief/ui`, { method: "POST", headers, body: JSON.stringify({ op, args }) });
    const j = await r.json().catch(() => ({ ok: false, error: `HTTP ${r.status}` }));
    if (!j.ok) { console.log(`NOT DONE: ${j.error || "unknown"}`); process.exit(0); }
    if (j.clicked) console.log(`Clicked: ${j.clicked}`);
    if (j.filled) console.log(`Typed into: ${j.filled}`);
    const pg = j.page;
    if (pg) console.log(`PAGE: ${pg.title} · ${pg.url}\nITEMS:\n${(pg.items || []).join("\n")}\nTEXT:\n${pg.text || ""}`);
  }
} catch (e) { console.log(`${kind === "api" ? "clyp-api" : kind === "at" ? "clyp-at" : "clyp-ui"}: couldn't reach Clyp (${e.message})`); }
