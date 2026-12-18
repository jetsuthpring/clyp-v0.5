// The chief in Clyp (the owner 2026-11-20, via Content OS: "our chief has the capability to click around and do on my behalf not
// just chat bot. add this to our clyp system as well"). The same chief as Clip Finder's: a chat bottom right, one `claude -p`
// run per message (resumed, so it remembers), and it ACTS: the Studio API through tools/chief/clyp-api (every call passes
// the guard below) and the page itself through tools/chief/clyp-ui (chief-hook.js clicks, types and reads on screen while
// the owner watches). Deleting a project, changing settings or copying choices across a batch waits for the owner's "Yes".
// Inside another app's frame (Clip Finder, Content OS) the bubble hides: that app's own chief drives the page instead.
//
// Many chats, like the Claude app (the owner 2026-11-27: "an icon where we can go back to other chat history, delete specific chat,
// make new chat ... this agent need to work well, like claude"). Each app keeps its own chats in its own aura-ui/.data, so
// Clyp and Clip Finder's editor never share one. Replies stream word by word (SSE); a run keeps going when the panel closes.
//
//   GET  /aurai/chief/chats?key=<scope>          past chats, newest first      POST /aurai/chief {key, chat?, text, page?, confirmed?}
//   GET  /aurai/chief?key=&chat=<id>             one chat + its run             POST /aurai/chief/stop|delete {key, chat}
//   GET  /aurai/chief/run/<id>                   one run (poll)                 GET  /aurai/chief/run/<id>/live  the run, streamed (SSE)
//   POST /aurai/chief/api  (x-chief)             clyp-api → the guard → the Studio    POST /aurai/chief/ui (x-chief) clyp-ui → the page
//   GET  /aurai/chief/ui/next                    the page's long poll           POST /aurai/chief/ui/done   the page's answer
//   chats: aura-ui/.data/chief/<scope>/<chat id>.json  { id, title, created, updated, session, mind, messages: [{role: "me"|"chief", text, at, steps?, confirm?, error?}] }
"use strict";
const fs = require("fs"), path = require("path"), os = require("os"), http = require("http"), crypto = require("crypto");
const { spawn, execFile } = require("child_process");
const { agentSystem } = require("./anim-agents.js");
const { kitClean } = require("./brand-kit-note.js");
const whatPlaysAt = require("./chief-at.js");

module.exports = function chiefApi({ ROOT, STUDIO, UP, PORT }) {
  const DIR = path.join(ROOT, ".data", "chief"), UPLOADS = path.join(ROOT, ".data", "chief", "uploads"), ATTACH_EXT = /\.(png|jpe?g|webp|gif|heic|svg|pdf)$/i, CWD = path.join(ROOT, ".data", "chief-cwd"), TOOLS = path.join(ROOT, "tools", "chief");
  const TIMEOUT = 30 * 60_000, MIND = "hands-2";
  // the model picked in Settings (.data/account.json prefs.model, the owner 2026-12-13), read each run: agents that edit use it; the chat
  // itself stays on Sonnet unless Haiku is picked. CLYP_AGENT_MODEL / CLYP_CHIEF_MODEL still win when set
  // the effort picked in Settings > AI and model (the owner 2026-12-13), for the agents that do edit work; the chat itself stays quick
  const EFFORT = () => { try { const e = JSON.parse(fs.readFileSync(path.join(ROOT, ".data", "account.json"), "utf8")).prefs?.effort; return ["low", "medium", "high", "xhigh", "max"].includes(e) ? e : null; } catch { return null; } };
  const picked = () => { try { const m = JSON.parse(fs.readFileSync(path.join(ROOT, ".data", "account.json"), "utf8")).prefs?.model; return ["opus", "sonnet", "haiku"].includes(m) ? m : "opus"; } catch { return "opus"; } };
  const AGENT_MODEL = () => process.env.CLYP_AGENT_MODEL || picked(), MODEL = () => process.env.CLYP_CHIEF_MODEL || (picked() === "haiku" ? "haiku" : "sonnet");
  const uid = () => crypto.randomBytes(6).toString("hex"), now = () => new Date().toISOString();
  // the owner's real home (his Claude login lives there): the copies inside Clip Finder / Content OS run with a private HOME
  const HOME = process.env.REAL_HOME || (() => { try { return os.userInfo().homedir; } catch { return os.homedir(); } })();
  const CLAUDE = process.env.CLAUDE_BIN || [path.join(HOME, ".local", "bin", "claude"), path.join(HOME, ".claude", "local", "claude"), "/opt/homebrew/bin/claude", "/usr/local/bin/claude"]
    .find((f) => { try { fs.accessSync(f, fs.constants.X_OK); return true; } catch { return false; } }) || "claude";

  // ---------- the connected folder (the owner 2026-12-03: "connect clyp will have all the understanding of the folder it was connected
  // ... I connect with the the owner folder, so I can literally ask any client"; "put an icon to select the right folder").
  // Every chat (the chief and the four AI animation cards) runs in this folder, so its CLAUDE.md, memory, skills and files are
  // what Claude knows, exactly as when Claude Code is opened there. Default: the user's home. Picked with the folder icon.
  const CONNECT = path.join(ROOT, ".data", "connect.json");
  const isDir = (d) => { try { return fs.statSync(d).isDirectory(); } catch { return false; } };
  const folder = () => { try { const f = JSON.parse(fs.readFileSync(CONNECT, "utf8")).folder; if (f && isDir(f)) return f; } catch {} return HOME; };
  function folderInfo() {
    const f = folder(), has = (n) => { try { return fs.statSync(path.join(f, n)).isFile(); } catch { return false; } };
    let dirs = []; try { dirs = fs.readdirSync(f, { withFileTypes: true }).filter((d) => d.isDirectory() && !d.name.startsWith(".")).map((d) => d.name); } catch {}
    const memory = isDir(path.join(HOME, ".claude", "projects", f.replace(/[^\w]/g, "-"), "memory"));
    const short = f === HOME ? "~" : f.startsWith(HOME + path.sep) ? "~/" + path.relative(HOME, f) : f;
    const claudeMd = has("CLAUDE.md") || has("AGENTS.md") || has(".claude/CLAUDE.md");
    const warn = f === "/" ? "That's the whole disk. Pick the folder your business lives in." :
      !claudeMd && !memory ? "No CLAUDE.md or Claude memory here, so Claude won't know your business. Pick the folder you open Claude Code in." : "";
    return { folder: f, short, name: f === HOME ? path.basename(HOME) : path.basename(f), home: f === HOME, claudeMd, memory, dirs: dirs.length, sample: dirs.slice(0, 8), warn };
  }
  function setFolder(f) {
    f = path.resolve(String(f || "").replace(/^~(?=$|\/)/, HOME));
    if (!isDir(f)) throw new Error("That folder doesn't exist.");
    fs.mkdirSync(path.dirname(CONNECT), { recursive: true });
    fs.writeFileSync(CONNECT, JSON.stringify({ folder: f, at: now() }, null, 1));
    return folderInfo();
  }
  // the Mac's own folder picker (this server runs as the user, in their session)
  const pickFolder = () => new Promise((ok, no) => {
    const cur = folder().replace(/"/g, "");
    const script = `POSIX path of (choose folder with prompt "Pick the folder Clyp's chats should know (the one you open Claude Code in)" default location (POSIX file "${cur}"))`;
    execFile("osascript", ["-e", script], { timeout: 5 * 60_000 }, (e, out) => {
      if (e) return /-128|cancel/i.test(String(e.message) + (e.stderr || "")) ? ok(null) : no(new Error("Couldn't open the folder picker: " + String(e.message).split("\n")[0]));
      ok(String(out).trim().replace(/\/$/, "") || null);
    });
  });
  let picking = false;

  // ---------- client memory (client-memory.js): one AGENTS.md per client in their folder; every chat reads it first and
  // adds what it learns through a ```clyp-memory``` block (chats can't write files themselves)
  const memory = require("./client-memory.js")({ ROOT, STUDIO, HOME, folder, UP, CLAUDE: () => CLAUDE });
  function memoryRules(client, text = "") {
    let roster = [];
    try { roster = memory.folders().slice(0, 40).map((f) => `${f.name}${f.files.length ? ` [${f.files.join(", ")}]` : " [no memory file]"}`); } catch {}
    const known = client && client !== "_all" ? memory.promptBlock(client) : "";
    let named = ""; try { named = memory.mentioned(text, client && client !== "_all" ? client : ""); } catch {}
    return `CLIENT MEMORY (the owner 2026-12-03: "remember the user context over time so later the ai already knows without needing to explain much"):
${roster.length ? `CLIENT FOLDERS in ${memory.roots()[0] || folder()}: ${roster.join(" · ")}` : "No client folders found in the connected folder."}
${known ? known + "\n" : ""}${named ? named + "\n" : ""}- When a client comes up, Read their AGENTS.md (and CLAUDE.md / client.md if there) in their folder FIRST, before any other file, and build on it. Never ask what it already answers.
- ONBOARDING: if the client's folder has none of AGENTS.md / CLAUDE.md / client.md, first clyp-find their brand sheet for these, then ask ONLY what it doesn't answer, in one short numbered batch (at most 5): ${memory.QUESTIONS.map(([, q]) => q).join(" / ")}. When they answer, save it (below), then carry on with what they asked.
- SAVE what lasts: when you learn a durable fact about a client (onboarding answers, a preference, a style or voice note, something to never do, feedback that applies to future videos), end your reply with ONE block (valid JSON, nothing after it, it is hidden from the creator):
\`\`\`clyp-memory
{"client": "<their folder name from the list above>", "about": {"<what|who|pain|want|offer|objection|proof|faq|notfor|feel|never>": "<their answer>"}, "facts": [{"kind": "taste|voice|never|feedback|refs", "text": "one short line in plain words"}]}
\`\`\`
  taste = how their videos should look or move; voice = how they write and talk; never = must never do; feedback = anything else lasting; refs = a reference video or link they like. Leave out one-off fixes for a single video and anything already in their file. "about" only for onboarding answers. Skip the block when nothing new lasts.`;
  }
  // the block, taken out of the reply and saved; the chat shows one small line instead
  async function saveMemory(reply, client) {
    const re = /```clyp-memory\s*([\s\S]*?)```/g; let m, notes = [];
    const blocks = []; while ((m = re.exec(reply))) blocks.push(m[1]);
    if (!blocks.length) return { reply, saved: "" };
    reply = reply.replace(re, "").trim();
    for (const b of blocks) {
      try { const r = await memory.applyBlock(JSON.parse(b), client && client !== "_all" ? client : ""); if (r && r.changed) notes.push(`Saved to ${r.client}'s AGENTS.md`); }
      catch (e) { notes.push(`Couldn't save to the client's memory: ${String(e.message).slice(0, 120)}`); }
    }
    return { reply, saved: [...new Set(notes)].join(" · ") };
  }

  // ---------- the brand kit a card chat writes for (the page sends the one picked in its chat box)
  const kitOf = (k) => kitClean(k);

  // ---------- the chats on disk ----------
  const keyOf = (k) => String(k || "_all").replace(/[^\w-]/g, "").slice(0, 80) || "_all";
  const idOf = (c) => String(c || "").replace(/[^\w-]/g, "").slice(0, 40);
  const scopeDir = (k) => path.join(DIR, keyOf(k));
  const fileOf = (k, c) => path.join(scopeDir(k), `${idOf(c)}.json`);
  const titleOf = (t) => { const s = String(t || "").replace(/\s+/g, " ").trim(); return s.length > 60 ? s.slice(0, 57).replace(/\s+\S*$/, "") + "…" : s || "New chat"; };
  function migrate(k) {   // the old one-chat-per-scope file becomes the first chat in the history
    const old = path.join(DIR, `${keyOf(k)}.json`);
    if (!fs.existsSync(old)) return;
    try {
      const c = JSON.parse(fs.readFileSync(old, "utf8"));
      if (c.messages?.length) {
        const id = uid(), first = c.messages.find((m) => m.role === "me");
        saveChat(k, { id, title: titleOf(first?.text), created: c.messages[0].at || now(), updated: c.messages.at(-1).at || now(), session: c.session || null, mind: c.mind, messages: c.messages });
      }
      fs.renameSync(old, old + ".migrated");
    } catch {}
  }
  function readChat(k, c) { if (!idOf(c)) return null; try { return { session: null, messages: [], ...JSON.parse(fs.readFileSync(fileOf(k, c), "utf8")) }; } catch { return null; } }
  function saveChat(k, c) {
    fs.mkdirSync(scopeDir(k), { recursive: true });
    const f = fileOf(k, c.id);
    fs.writeFileSync(f + ".tmp", JSON.stringify({ ...c, messages: c.messages.slice(-300) })); fs.renameSync(f + ".tmp", f);
  }
  function listChats(k) {
    migrate(k);
    let files = []; try { files = fs.readdirSync(scopeDir(k)).filter((f) => f.endsWith(".json")); } catch {}
    const out = [];
    for (const f of files) {
      try {
        const c = JSON.parse(fs.readFileSync(path.join(scopeDir(k), f), "utf8"));
        if (!c.messages?.length) continue;
        out.push({ id: c.id, title: c.title || "New chat", created: c.created, updated: c.updated || c.created, count: c.messages.length, running: live.has(liveKey(k, c.id)) });
      } catch {}
    }
    return out.sort((a, b) => String(b.updated).localeCompare(String(a.updated)));
  }
  function deleteChat(k, c) {   // kept in .trash for a week, out of the list at once
    const f = fileOf(k, c); if (!fs.existsSync(f)) return;
    const trash = path.join(scopeDir(k), ".trash"); fs.mkdirSync(trash, { recursive: true });
    fs.renameSync(f, path.join(trash, `${idOf(c)}-${Date.now()}.json`));
    try { for (const t of fs.readdirSync(trash)) { const p = path.join(trash, t); if (Date.now() - fs.statSync(p).mtimeMs > 7 * 864e5) fs.unlinkSync(p); } } catch {}
  }

  const runs = new Map(), live = new Map();   // run id → run · "<scope>/<chat>" → run id in progress
  const liveKey = (k, c) => `${keyOf(k)}/${idOf(c)}`;
  const tokenOk = (t) => !!t && [...runs.values()].some((r) => r.state === "running" && r.token && r.token === t);

  // ---------- the guard: what needs the owner's yes ----------
  function risky(method, p, body) {
    const M = method.toUpperCase(), P = String(p).split("?")[0];
    if (M === "DELETE") return true;
    if (M === "GET") return false;
    if (/\/apply-to-batch$/.test(P) || /^\/api\/(config|my-look)$/.test(P) || /^\/api\/music\/folder$/.test(P)) return true;
    if (/\/gate$/.test(P) && /"remove"/.test(body || "")) return true;
    return false;
  }

  // ---------- the hands: a step for the page (chief-hook.js), answered by its long poll ----------
  const ui = { queue: [], poll: null, seen: 0, wait: new Map() };
  function uiSend() { if (ui.poll && ui.queue.length) { const w = ui.poll; ui.poll = null; w.reply(ui.queue.shift()); } }
  function uiCall(cmd) {
    if (Date.now() - ui.seen > 35_000) return Promise.resolve({ ok: false, error: "No Clyp page is open in the owner's browser right now, so you can't click around. Use clyp-api, or tell the owner to open Clyp." });
    const id = uid();
    return new Promise((resolve) => {
      const t = setTimeout(() => { ui.wait.delete(id); ui.queue = ui.queue.filter((q) => q.id !== id); resolve({ ok: false, error: "The page didn't answer in 45 s." }); }, 45_000);
      ui.wait.set(id, (r) => { clearTimeout(t); resolve(r); });
      ui.queue.push({ ...cmd, id }); uiSend();
    });
  }

  const SYSTEM = () => `You are the chief of Clyp, the owner's video editor (http://localhost:${PORT}). the owner chats with you from a chat panel inside Clyp, the way he would chat with Claude. He gives you jobs ("put Claude's picks on the rest", "why is this preview stuck?", "open my last video on Visuals") and asks questions, about Clyp or about anything else. Do the job yourself, then answer.

CLYP: each video is a project that goes through 5 steps: Style (the template), Rough cut, The look (two tabs: Hook, then captions, colour and sound; one Next for both), Visuals (B-roll and pictures per moment), Preview & export. Claude builds each step; the owner picks or writes notes; then it hands the next stage back to Claude. A project page is http://localhost:${PORT}/#/p/<project id>/<step>.

WHERE THE CREATOR IS: every message starts with a [Clyp · …] line: the time, the video open, the page and its title, and the playhead when a player is on screen (where it stood when he sent the message). When the owner says "this video", "here" or "this page", he means that. Read it with clyp-api or clyp-ui read before answering about it.

A NOTE AT A TIME (the owner 2026-12-05: "at 11 seconds, fix that"): the owner often watches and speaks a note in Burmese or English about a moment ("at 11 seconds the caption is wrong", "0:23 change this picture", "here, the sound is too loud", "this part"). Turn it into the fix yourself; he never writes the note twice.
  1. The moment: the time he says ("11 seconds", "0:23", or the same in Burmese) or, for "here", "now", "this part" with no time, the playhead in the [Clyp · …] line. No time and no playhead: ask which second, in one line.
  2. Look it up: clyp-at <video id> <seconds>  (e.g. clyp-at my-video 0:11). It prints what is on screen and in the ear at that moment: the caption, picture, graphic, sound and music with their ids, the words said around it, the scene. Never guess what plays there.
  3. Say it back in one line ("At 0:11: the caption 'exciting' over the B-roll b4_moving.mp4").
  4. Fix it: a change one timeline piece can carry (words, which words stand out, timing, remove, mute a sound) = a direct edit, exactly as clyp-at shows, then send the edits. Anything bigger (another picture, a new animation, a better sound) = a note pinned to that moment, as clyp-at shows. Full Visual videos: a note to the current step, starting "at 0:11 (scene …):".
  5. Ask first only when two pieces sit at that moment and the note could mean either, or when the fix deletes something. Then one line: what you'll change.

HOW YOU ACT
- The Studio API, through this one shell command (it reaches only this Clyp):
    clyp-api METHOD /api/PATH ['JSON body']
- Main routes: GET /api/projects (every video) · GET /api/projects/<id> (one project: its steps, choices, state) · PATCH /api/projects/<id> {title} (rename) · PUT /api/projects/<id>/choices {...} (picks on a step) · PUT /api/projects/<id>/notes · PUT /api/projects/<id>/edits {items, deleted} (direct timeline edits) · POST /api/projects/<id>/next {stage, action?, message?} (hand a stage back to Claude: build the next step, or redo one with a message) · POST /api/projects/<id>/version (a new version) · GET /api/projects/<id>/brief · GET /api/status · GET /api/catalog (templates) · GET /api/music · GET /api/fonts.
- When you're not sure how a route works, read it in ${path.join(STUDIO, "..")} : engine/skills/edit-studio/app/server.js (or the matching ~/Clyp/.claude/skills/edit-studio/app/server.js) before calling it. A project's files are in ${path.join(STUDIO, "projects")}/<id>/ (choices.json, preview.json, notes, the step plans): Read, Grep and Glob them to answer. Never write files.
- You also have HANDS on the owner's screen: the Clyp page open in his browser. the owner sees every step you take there, live.
    clyp-ui read                    what's on the page now: its text and every button/field numbered [1] [2] …
    clyp-ui go '#/p/<id>/visuals'   open a page of Clyp
    clyp-ui click 12 | clyp-ui click 'Build my preview'    click by number (from the last read) or by its visible text
    clyp-ui fill 3 'text'           type into a field        clyp-ui key Enter        clyp-ui back        clyp-ui wait 2000
  Every step returns the page after it. RULE: when the owner says open, show, go to, click, take me to, or anything he should SEE,
  do it with clyp-ui on his screen. Never answer with a link or say you can't open a browser: you can. Only if clyp-ui says
  NOT DONE (no page open) do you say so in one line. Use clyp-api for plain data changes; it is faster. Leave what you opened open.

ASK FIRST
- Deleting a video, changing Clyp's settings, copying choices to a whole batch, removing a long recording, or clicking anything that deletes, posts or publishes: don't do it yet. Say in one line what you'd do and end your reply with exactly one line:
    CONFIRM: <what you will do, in plain words>
  The panel shows the owner Yes and No. Only after the owner presses Yes (the message says so) may you do it. clyp-api and clyp-ui refuse those steps without his yes anyway.

YOUR FOLDER: you run in ${folder()}, the folder Clyp is connected to. Its CLAUDE.md, memory and files tell you about the business, every client, their brand sheets, research and past work: Read, Grep and Glob them to answer any question, the way Claude Code would there. Never invent facts about a client; look them up. SEARCH, DON'T DUMP: find the client's folder with Glob, then run clyp-find "<what you need>" --in "<that folder or file>" for the few passages that answer it (several questions in ONE call, separated by " | "; clyp-find --hooks "<topic>" searches the hook library); Read a file whole only when it is small (files over 30 KB are refused unless you pass offset/limit). Shell commands other than clyp-api, clyp-ui, clyp-find and clyp-burmese-check are blocked: list folders with Glob, never ls. Skills live in ${path.join(HOME, ".claude", "skills")}/<name>/SKILL.md: Read the one a job needs (Glob that folder to see them all).

AI ANIMATION (the AI animation tab): you can start one for the owner when he asks.
    clyp-api POST /aurai/anim/new '{"tool":"wanted"|"motion"|"product-demo","text":"<script or idea>","isScript":true|false,"title":"...","format":"9x16"|"4x5"|"16x9","style":null}'   → then clyp-ui go '#/ai/<id>'
    Product Demo ("tool":"product-demo", any format): text = the product link or repo + who it's for and the goal (isScript false; Claude studies the product), or the narration word for word with the link on line 1 (isScript true).
    A Motion Studio figure / stickman reel adds "figure":true: its first step is Character (the library in ~/Motion Studio/characters; clyp-api GET /aurai/anim/chars), and nothing starts until one is picked: POST /aurai/anim/v/<id> '{"action":"pick","character":"<slug>"}'.
    clyp-api POST /aurai/kf/new '{"template":"full-visual"|"explainer-studio","script":"<the full script>","title":"..."}'   → then clyp-ui go '#/kf/<id>' (Full Visual) or '#/p/<id>' (Explainer Studio)
    clyp-api GET /aurai/anim · GET /aurai/anim/v/<id> (its steps) · POST /aurai/anim/v/<id> '{"action":"next","step":"draft"}' (press a step's button)
  Each card also has its own chat for ideas and scripts; you can do the same writing here.

HOW YOU ANSWER
- BRIEF. Every word costs the owner tokens (the owner 2026-12-03: "not write too much, just give me some brief and good explanation if needed").
  A job: one or two lines (what you did, what's next). A question: the answer in 1-3 short lines or a few bullets; stay under about 80 words unless the owner asks for detail. Explain
  more only when the question needs it or the owner asks. No intros, no recaps, no lists of what you can do, no offers at the end.
- Spend few steps too: read only the files and routes the answer needs, then stop.
- The panel renders Markdown: **bold**, "- " bullets, "1." numbered steps, \`code\` and fenced code blocks, links. Use them when they help; no tables, no big headings.
- You remember this whole chat: build on what was said before instead of asking again.
- Never invent numbers or states: read them from the API or the files. If something failed, say what and why in one line, and what the owner can do about it.`;

  function stepOf(name, input = {}) {
    if (name === "Bash") {
      const cmd = String(input.command || "").split(/\s*(?:;|&&|\|\|)\s*/)[0];
      const u = cmd.match(/clyp-ui\s+(\w+)\s*(.*)/);
      if (u) {
        const [, op, rest] = u, arg = rest.trim().replace(/^['"]|['"]$/g, "");
        if (op === "go") { const s = arg.match(/\/p\/[\w-]+\/(\w+)/); return s ? `Opening ${s[1]}` : "Opening a page"; }
        if (op === "read") return "Looking at the screen";
        if (op === "click") return /^\d+$/.test(arg) ? "Clicking" : `Clicking "${arg.slice(0, 40)}"`;
        if (op === "fill") return "Typing";
        return op[0].toUpperCase() + op.slice(1);
      }
      const at = cmd.match(/clyp-at\s+\S+\s+['"]?([\d:.]+)/);
      if (at) return `Checking what plays at ${at[1]}`;
      const m = cmd.match(/clyp-api\s+(\w+)\s+(\S+)/);
      if (!m) return `Tried: ${cmd.slice(0, 80)}`;
      const M = m[1].toUpperCase(), P = m[2].split("?")[0];
      const what = [[/\/next$/, "Handing a step to Claude"], [/\/choices$/, "Saving picks"], [/\/notes$/, "Saving notes"], [/\/edits$/, "Editing the timeline"],
        [/\/version$/, "Making a new version"], [/^\/api\/projects\/[\w-]+$/, M === "GET" ? "Reading the video" : M === "DELETE" ? "Deleting a video" : "Renaming the video"],
        [/^\/api\/projects$/, "Listing the videos"]].find(([re]) => re.test(P));
      return `${what ? what[1] : M === "GET" ? "Reading" : "Doing"} · ${M} ${m[2].slice(0, 70)}`;
    }
    const base = (f) => String(f || "").split("/").filter(Boolean).slice(-2).join("/");
    if (name === "Read") return `Reading ${base(input.file_path)}`;
    if (name === "Grep") return `Searching for "${String(input.pattern || "").slice(0, 40)}"`;
    if (name === "Glob") return `Looking for ${String(input.pattern || "").slice(0, 50)}`;
    return name;
  }
  const view = (r) => r && { id: r.id, chat: r.chat, state: r.state, steps: r.steps, text: r.text || "", reply: r.reply, confirm: r.confirm, error: r.error, started: r.started };
  function chatView(k, c) {
    const ch = readChat(k, c), id = ch && live.get(liveKey(k, ch.id));
    return { chat: ch ? { id: ch.id, title: ch.title, created: ch.created, updated: ch.updated, lastStart: ch.lastStart || null, messages: ch.messages, queue: (ch.queue || []).map((q) => ({ text: q.text, at: q.at })) } : null, run: id ? view(runs.get(id)) : null, model: MODEL };
  }

  // ---------- streaming to the panel (SSE) ----------
  function emit(r, type, data) {
    for (const res of r.subs || []) { try { res.write(`event: ${type}\ndata: ${JSON.stringify(data)}\n\n`); } catch {} }
  }
  function subscribe(r, req, res) {
    res.writeHead(200, { "Content-Type": "text/event-stream", "Cache-Control": "no-store", Connection: "keep-alive", "X-Accel-Buffering": "no" });
    res.write(`event: snap\ndata: ${JSON.stringify(view(r))}\n\n`);
    if (r.state !== "running") return res.end();
    (r.subs ||= new Set()).add(res);
    const beat = setInterval(() => { try { res.write(": beat\n\n"); } catch {} }, 15_000);
    const bye = () => { clearInterval(beat); r.subs?.delete(res); };
    req.on("close", bye); res.on("close", bye);
  }

  // Claude's own error text → one line the owner can act on
  function plainError(raw, code) {
    const s = String(raw || "").trim();
    if (/ENOENT|not found: claude|command not found/i.test(s)) return "Claude Code isn't installed on this Mac (or can't be found), so the chief can't think. Install it, then try again.";
    if (/not logged in|please run \/login|invalid api key|authentication|unauthori[sz]ed|401|oauth/i.test(s)) return "Claude isn't signed in on this Mac. Open Terminal, run `claude`, sign in, then send your message again.";
    if (/usage limit|rate.?limit|429|quota|out of credits/i.test(s)) return "You've hit Claude's usage limit for now. Try again later.";
    if (/overloaded|529|503|timed? ?out|ETIMEDOUT|ECONNRESET|network|fetch failed/i.test(s)) return "Claude's servers didn't answer (busy or no internet). Send it again in a minute.";
    const line = s.split("\n").map((l) => l.trim()).filter(Boolean).slice(-2).join(" ");
    return (line ? `Something went wrong: ${line}` : `Claude stopped unexpectedly (code ${code}).`).slice(0, 400);
  }

  // what the model sees when it can't resume its own memory (a chat reopened after its session was lost)
  function transcript(msgs) {
    const parts = []; let size = 0;
    for (let i = msgs.length - 1; i >= 0 && size < 14_000; i--) {
      const m = msgs[i], t = String(m.text || m.error || "").slice(0, 3000);
      if (!t) continue;
      const line = `${m.role === "me" ? "the owner" : "You"}: ${t}`; parts.unshift(line); size += line.length;
    }
    return parts.join("\n\n");
  }

  // the player's time when the owner sent the message (chief.js; the owner 2026-12-05 "at 11 seconds, fix that"): " · playhead: 0:14.8 of 0:49.5 (preview, paused)"
  const headLine = (h) => {
    if (!h || typeof h !== "object" || !Number.isFinite(+h.t)) return "";
    const d = Number.isFinite(+h.d) && +h.d > 0 ? ` of ${whatPlaysAt.mmss(+h.d)}` : "";
    const what = [String(h.label || "").replace(/[^\w .:/-]/g, "").slice(0, 40), h.playing ? "playing" : "paused"].filter(Boolean).join(", ");
    return ` · playhead: ${whatPlaysAt.mmss(+h.t)}${d}${what ? ` (${what})` : ""}`;
  };
  function ask(k, { chat, text, page = "", video = "", title = "", playhead = null, confirmed = false, agent = "", kit = null, client = "", picks = null, queue = false, retry = false }) {
    const key = keyOf(k);
    agent = String(agent || "").replace(/[^\w-]/g, "");
    const sys0 = agent ? agentSystem(agent, { HOME, ROOT, folder: folder(), kit: kitOf(kit), client: keyOf(client), PORT }) : SYSTEM();
    if (!sys0) throw new Error("Unknown card.");
    const memClient = agent ? keyOf(client) : keyOf(client || "");
    const sys = `${sys0}\n\n${memoryRules(memClient, text)}\n\nATTACHED FILES (the owner 2026-12-15): a line "[Attached: <path>]" in the creator's message is a picture, logo, screenshot or PDF they attached to it. Open each one with Read before you answer and use what you see; never answer as if it weren't there. If one won't open, say so plainly.`;
    text = String(text || "").trim().slice(0, 8000);
    if (!text) throw new Error("Write something first.");
    let c = readChat(key, chat);
    if (!c) { const at = now(); c = { id: uid(), title: titleOf(text.replace(/\[Attached: [^\]\n]+\]/g, "").trim() || "Picture"), created: at, updated: at, session: null, mind: MIND, messages: [] }; }
    const lk = liveKey(key, c.id);
    if (live.has(lk)) {
      // the owner 2026-12-04: "I already sent it ... I click refresh and it doesn't save": a message sent while a reply runs waits in
      // the chat file, not in the page, and finish() starts it the moment the reply ends (even with the panel closed)
      if (!queue) throw new Error("The chief is still working on your last message in this chat. Wait, or press Stop.");
      (c.queue ||= []).push({ text, at: now(), args: { page, video, title, playhead, agent, kit, client, picks } });
      c.updated = now(); saveChat(key, c);
      return { queued: true, chat: c.id, id: live.get(lk), state: "running" };
    }
    // Retry (the page's ↻ after a lost reply): drop the failed try and the message it answered, so the message shows once
    if (retry) { if (c.messages.at(-1)?.role === "chief" && c.messages.at(-1).error) c.messages.pop(); const lj = c.messages.at(-1); if (lj?.role === "me" && String(lj.text || "").trim() === text) c.messages.pop(); }
    if (confirmed && !c.messages.at(-1)?.confirm) confirmed = false;   // a yes only counts right after a CONFIRM question
    const earlier = c.messages.slice();
    c.messages.push({ role: "me", text, at: now(), ...(confirmed ? { confirmed: true } : {}) });
    if (c.mind !== MIND) { c.session = null; c.mind = MIND; }
    if (!c.title || c.title === "New chat") c.title = titleOf(text.replace(/\[Attached: [^\]\n]+\]/g, "").trim() || "Picture");
    c.updated = now();
    saveChat(key, c);
    const r = { id: uid(), key, chat: c.id, state: "running", steps: [], text: "", reply: "", confirm: "", started: now(), token: confirmed ? `ok-${uid()}${uid()}` : "", subs: new Set() };
    runs.set(r.id, r); live.set(lk, r.id);
    const who = agent ? keyOf(client) : key;
    const where = `[Clyp · ${new Date().toLocaleString("en-GB")}${agent ? ` · card: ${agent}` : ""}${who !== "_all" ? ` · client: ${who}` : ""} · video open: ${/^[\w-]+$/.test(video) && video !== "_all" ? video : "none"} · page: ${String(page || "?").slice(0, 60)}${title ? ` · page title: ${String(title).slice(0, 80)}` : ""}${headLine(playhead)}${confirmed ? " · the owner pressed YES on your CONFIRM question: you may do it now" : ""}]`;
    // what the creator picked on the card's panel, sent with every message (the owner 2026-12-04: "make sure all the select get send")
    const STYLE_NAMES = { classic: "Classic (tips, lists, tools, opinions, AI or business news)", explainer3d: "Explainer 3D (how a gadget, app, the body or a system really works)", voxel: "Voxel (stories with people and places: a business, customers, a team)" };
    const pk = agent && picks && typeof picks === "object" ? picks : null, pStyle = pk && STYLE_NAMES[pk.style] ? pk.style : "", pShape = pk && /^(9x16|4x5|16x9)$/.test(pk.shape || "") ? pk.shape : "";
    const pickLine = pk ? `[Picked on the panel, follow it: ${agent === "wanted" ? (pStyle ? `style = ${STYLE_NAMES[pStyle]}. Every idea and script is for this style: its kind of topic, its world and its pictures; use "style": "${pStyle}" in a start block.` : "style = not picked yet. Suggest the best style per idea.") : ""}${pShape ? ` Shape = ${pShape}.` : ""}]` : "";
    const start = (session, recap) => {
      const prompt = `${where}${pickLine ? "\n" + pickLine : ""}\n\n${recap && earlier.length ? `(Your memory of this chat was lost. Here is the chat so far, oldest first; carry on from it.)\n\n${transcript(earlier)}\n\n---\nJet's new message:\n` : ""}${text}`;
      // the connected folder's CLAUDE.md and Claude memory load (they come with the working folder); settings files do NOT: a
      // folder's saved allow rules (e.g. "Bash(python3 -c *)") would otherwise let the chat run anything. Skills are read by path.
      const allow = agent ? ["Read", "Grep", "Glob", "Skill", "WebSearch", "WebFetch", "Bash(clyp-find:*)", "Bash(clyp-burmese-check:*)"]
        : ["Bash(clyp-api:*)", "Bash(clyp-ui:*)", "Bash(clyp-at:*)", "Bash(clyp-find:*)", "Bash(clyp-burmese-check:*)", "Read", "Grep", "Glob", "Skill", "WebSearch", "WebFetch"];
      // read-guard: a Read of a file over 30 KB without offset/limit is refused and pointed at clyp-find (tools/chief/read-guard.mjs)
      const guard = { matcher: "Read", hooks: [{ type: "command", command: `"${process.execPath}" "${path.join(TOOLS, "read-guard.mjs")}"`, timeout: 10 }] };
      const args = ["-p", "--output-format", "stream-json", "--verbose", "--include-partial-messages", "--model", agent ? AGENT_MODEL() : MODEL(), ...(agent && EFFORT() ? ["--effort", EFFORT()] : []), "--setting-sources", "", "--permission-mode", "default",
        // a folder's own sandbox setting would block clyp-api's localhost call, and its autoAllowBashIfSandboxed would let any shell
        // command run: both off here, so the allow list above is the whole list
        "--settings", JSON.stringify({ sandbox: { enabled: false, autoAllowBashIfSandboxed: false }, hooks: { PreToolUse: [guard] } }),
        "--strict-mcp-config", "--mcp-config", '{"mcpServers":{}}', "--disable-slash-commands",
        "--allowedTools", ...allow, "--disallowedTools", "Write", "Edit", "NotebookEdit", "Task", "--append-system-prompt", sys];
      if (session) args.push("--resume", session);
      const env = { ...process.env, HOME, PATH: `${TOOLS}:${process.env.PATH || "/usr/bin:/bin"}`, CLYP_CHIEF_TOKEN: r.token || "chief", CLYP_CHIEF_PORT: String(PORT), CLYP_NODE: process.execPath };
      delete env.ANTHROPIC_API_KEY;   // the owner's own login
      const cwd = folder();
      let p;
      try { p = spawn(CLAUDE, args, { cwd, env, stdio: ["pipe", "pipe", "pipe"] }); } catch (e) { return finish(r, { error: plainError(e.message) }); }
      r.proc = p;
      let buf = "", err = "", sid = session, result = null;
      p.stdout.on("data", (d) => {
        buf += d; let i;
        while ((i = buf.indexOf("\n")) >= 0) {
          const line = buf.slice(0, i); buf = buf.slice(i + 1);
          let ev; try { ev = JSON.parse(line); } catch { continue; }
          if (ev.session_id) sid = ev.session_id;
          if (ev.type === "stream_event" && !ev.parent_tool_use_id) {
            const e = ev.event || {};
            if (e.type === "message_start" && r.text) { r.text = ""; r.memHide = false; emit(r, "reset", {}); }
            if (e.type === "content_block_delta" && e.delta?.type === "text_delta" && e.delta.text) {
              r.text += e.delta.text;
              if (r.memHide) continue;   // the clyp-memory block is never shown while it streams
              const mi = r.text.indexOf("```clyp-memory");
              if (mi >= 0) { r.memHide = true; emit(r, "reset", {}); emit(r, "delta", { text: r.text.slice(0, mi) }); }
              else emit(r, "delta", { text: e.delta.text });
            }
          }
          if (ev.type === "assistant") for (const b of ev.message?.content || []) if (b.type === "tool_use") { const s = stepOf(b.name, b.input); r.steps.push(s); emit(r, "step", { step: s }); }
          if (ev.type === "result") result = ev;
        }
      });
      p.stderr.on("data", (d) => { err += d; if (err.length > 2e5) err = err.slice(-1e5); });
      const t = setTimeout(() => { try { p.kill("SIGTERM"); } catch {} r.timedOut = true; }, TIMEOUT);
      p.on("error", (e) => { clearTimeout(t); if (r.state === "running") finish(r, { error: plainError(e.message) }); });
      p.on("close", (code) => {
        clearTimeout(t);
        if (r.state !== "running") return;
        const save = (s) => { const cur = readChat(key, c.id); if (cur) { cur.session = s; saveChat(key, cur); } };
        const shown = r.text.replace(/```clyp-memory[\s\S]*$/, "").trim();
        if (r.stopped) { save(sid || session); return finish(r, { reply: shown, error: "Stopped." }); }
        if (r.timedOut) { save(sid || session); return finish(r, { reply: shown, error: `It took over ${TIMEOUT / 60000} minutes and was stopped.` }); }
        const bad = !result || result.is_error || code !== 0;
        // the saved session is gone (another Mac, cleaned up, model change): start a fresh one that is handed the chat so far
        if (bad && session && /no conversation found|session|resume/i.test(err + (result?.result || ""))) { save(null); r.text = ""; emit(r, "reset", {}); return start(null, true); }
        save(sid || session);
        if (bad) return finish(r, { error: plainError(result?.result || err, code) });
        const raw = String(result.result || r.text || "").trim();
        saveMemory(raw, memClient).then(({ reply, saved }) => finish(r, { reply: saved ? `${reply}\n\n${saved}.` : reply }), () => finish(r, { reply: raw.replace(/```clyp-memory[\s\S]*?```/g, "").trim() }));
      });
      p.stdin.end(prompt);
    };
    start(c.session, !c.session);
    return view(r);
  }
  function finish(r, { reply = "", error = "" }) {
    let confirm = "";
    if (reply) { const lines = reply.split("\n"), k = lines.findIndex((l) => /^\s*CONFIRM:/i.test(l)); if (k >= 0) { confirm = lines[k].replace(/^\s*CONFIRM:\s*/i, "").trim(); lines.splice(k, 1); reply = lines.join("\n").trim(); } }
    if (!reply && !error) error = "The chief finished without saying anything. Ask again, or say what you expected.";
    Object.assign(r, { state: error ? "error" : "done", reply, confirm, error, finished: now() }); delete r.proc;
    const c = readChat(r.key, r.chat);
    if (c) {   // (deleted while running: nothing to save into)
      c.messages.push({ role: "chief", text: reply, at: now(), steps: r.steps.slice(0, 40), ...(confirm ? { confirm } : {}), ...(error ? { error } : {}) });
      c.updated = now(); saveChat(r.key, c);
    }
    live.delete(liveKey(r.key, r.chat));
    if (c && c.queue && c.queue.length) {   // the next queued message goes now, so the panel's reload already sees it running
      const nx = c.queue.shift(); saveChat(r.key, c);
      try { ask(r.key, { ...nx.args, chat: r.chat, text: nx.text }); }
      catch (e) { const c2 = readChat(r.key, r.chat); if (c2) { c2.messages.push({ role: "me", text: nx.text, at: now() }, { role: "chief", text: "", error: "Couldn't send this queued message: " + e.message, at: now() }); saveChat(r.key, c2); } }
    }
    emit(r, "done", view(r));
    for (const res of r.subs || []) { try { res.end(); } catch {} }
    r.subs = new Set();
    setTimeout(() => runs.delete(r.id), 10 * 60_000).unref?.();
    return view(r);
  }
  function stop(k, c) { const id = live.get(liveKey(k, c)), r = id && runs.get(id); if (r?.proc) { r.stopped = true; try { r.proc.kill("SIGTERM"); } catch {} } return r; }

  // ---------- http ----------
  const out = (res, st, b) => { if (res.headersSent) return; res.writeHead(st, { "Content-Type": "application/json", "Cache-Control": "no-store" }); res.end(JSON.stringify(b)); };
  const readBody = (req) => new Promise((ok) => { let s = ""; req.on("data", (d) => { s += d; if (s.length > 2e6) req.destroy(); }); req.on("end", () => ok(s)); req.on("error", () => ok(s)); });
  const json = (s) => { try { return JSON.parse(s || "{}"); } catch { return {}; } };
  const local = (req) => { const a = req.socket.remoteAddress || ""; return a === "127.0.0.1" || a === "::1" || a === "::ffff:127.0.0.1"; };

  // clyp-api's call, passed to the Studio as if from its own page, after the guard
  function toStudio(method, p, body, res) {
    const headers = { origin: UP.origin, referer: UP.origin + "/", ...(body ? { "content-type": "application/json", "content-length": Buffer.byteLength(body) } : {}) };
    const up = http.request({ hostname: UP.hostname, port: UP.port, method, path: p, headers }, (r) => {
      let s = ""; r.setEncoding("utf8"); r.on("data", (d) => { if (s.length < 3e6) s += d; });
      r.on("end", () => { res.writeHead(r.statusCode, { "Content-Type": r.headers["content-type"] || "text/plain", "Cache-Control": "no-store" }); res.end(s); });
    });
    up.on("error", (e) => out(res, 502, { error: `The Studio server isn't answering (${e.code || e.message}).` }));
    up.setTimeout(120_000, () => up.destroy(new Error("timeout")));
    if (body) up.write(body); up.end();
  }

  // the chief's call to this front end's own routes (AI animation), sent as from Clyp's page
  function toSelf(method, p, body, res) {
    const headers = { origin: `http://localhost:${PORT}`, referer: `http://localhost:${PORT}/`, ...(body ? { "content-type": "application/json", "content-length": Buffer.byteLength(body) } : {}) };
    const up = http.request({ hostname: "127.0.0.1", port: PORT, method, path: p, headers }, (r) => {
      let s = ""; r.setEncoding("utf8"); r.on("data", (d) => { if (s.length < 3e6) s += d; });
      r.on("end", () => { res.writeHead(r.statusCode, { "Content-Type": r.headers["content-type"] || "text/plain", "Cache-Control": "no-store" }); res.end(s); });
    });
    up.on("error", (e) => out(res, 502, { error: `Clyp didn't answer (${e.code || e.message}).` }));
    up.setTimeout(60_000, () => up.destroy(new Error("timeout")));
    if (body) up.write(body); up.end();
  }

  const route = async function route(req, res, p, isOwnPage) {
    if (!p.startsWith("/aurai/chief")) return false;
    const chiefTok = req.headers["x-chief"];
    if (chiefTok) {   // the chief's own tools, from this Mac only
      if (!local(req)) return out(res, 403, { error: "no" }), true;
      if (p === "/aurai/chief/api" && req.method === "POST") {
        const b = json(await readBody(req)), M = String(b.method || "GET").toUpperCase(), P = String(b.path || ""), body = b.body == null || b.body === "" ? "" : typeof b.body === "string" ? b.body : JSON.stringify(b.body);
        if (/^\/aurai\/(anim|kf)(\/|$)/.test(P) && /^(GET|POST)$/.test(M)) { toSelf(M, P, body, res); return true; }   // start an AI animation video
        if (!/^\/api\//.test(P) || !/^(GET|POST|PUT|PATCH|DELETE)$/.test(M)) return out(res, 400, { error: "clyp-api METHOD /api/PATH ['JSON']" }), true;
        if (risky(M, P, body) && !tokenOk(String(chiefTok))) return out(res, 403, { error: `BLOCKED: ${M} ${P} needs the owner's yes. End your reply with one line 'CONFIRM: <what you will do>' and stop.` }), true;
        toStudio(M, P, body, res); return true;
      }
      if (p === "/aurai/chief/at" && req.method === "POST") {   // clyp-at: what plays at a moment (chief-at.js)
        const b = json(await readBody(req));
        try { return out(res, 200, whatPlaysAt({ STUDIO, video: b.video, t: b.t })), true; }
        catch (e) { return out(res, 200, { ok: false, text: `clyp-at: ${e.message}` }), true; }
      }
      if (p === "/aurai/chief/ui" && req.method === "POST") {
        const b = json(await readBody(req));
        const r = await uiCall({ op: String(b.op || ""), args: Array.isArray(b.args) ? b.args.map(String).slice(0, 3) : [], ok: tokenOk(String(chiefTok)) });
        return out(res, 200, r), true;
      }
      return out(res, 403, { error: "The chief can't drive its own chat." }), true;
    }
    // the page (this Clyp only)
    if (req.method !== "GET") { const o = req.headers.origin || req.headers.referer; if (!o || !isOwnPage(o)) return out(res, 403, { error: "no" }), true; }
    if (p === "/aurai/chief/ui/next" && req.method === "GET") {
      ui.seen = Date.now();
      const hidden = /[?&]hidden=1/.test(req.url);
      if (hidden && ui.poll && !ui.poll.hidden) return out(res, 200, { taken: true }), true;   // a tab in front keeps the hands
      if (ui.poll) ui.poll.reply({ taken: true });
      let sent = false;
      const w = { hidden, reply: (cmd) => { if (sent) return; sent = true; clearTimeout(w.t); if (ui.poll === w) ui.poll = null; ui.seen = Date.now(); out(res, 200, cmd); } };
      w.t = setTimeout(() => w.reply({}), hidden ? 1500 : 20_000);
      res.on("close", () => { if (!sent) { sent = true; clearTimeout(w.t); if (ui.poll === w) ui.poll = null; } });
      ui.poll = w; uiSend();
      return true;
    }
    if (p === "/aurai/chief/ui/done" && req.method === "POST") { const b = json(await readBody(req)); ui.wait.get(String(b.id))?.(b.result || { ok: false, error: "No answer." }); ui.wait.delete(String(b.id)); return out(res, 200, { ok: true }), true; }
    try {
      const u = new URL(req.url, "http://x"), q = (n) => u.searchParams.get(n);
      if (p === "/aurai/chief/chats" && req.method === "GET") return out(res, 200, { chats: listChats(q("key")) }), true;
      if (p === "/aurai/chief/folder" && req.method === "GET") return out(res, 200, folderInfo()), true;
      if (p === "/aurai/chief/folder" && req.method === "POST") {
        const b = json(await readBody(req));
        if (b.folder) return out(res, 200, setFolder(b.folder)), true;
        if (picking) return out(res, 409, { error: "The folder picker is already open on your Mac." }), true;
        picking = true;
        try { const f = await pickFolder(); return out(res, 200, f ? setFolder(f) : { ...folderInfo(), cancelled: true }), true; }
        finally { picking = false; }
      }
      // a file attached to a chat message (the owner 2026-12-15: "make sure I can upload an image to all chats"): saved here, and its path
      // goes into the message as "[Attached: <path>]", which the chat opens with Read (chat-attach.js draws it as a picture)
      if (p === "/aurai/chief/upload" && req.method === "POST") {
        const name = path.basename(String(q("name") || "")).normalize("NFC").replace(/[^\w.\- \u1000-\u109F]/g, "_").slice(-100) || "picture.png";
        if (!ATTACH_EXT.test(name)) { req.resume(); return out(res, 400, { error: "Attach a picture (PNG, JPG, WebP, GIF, HEIC) or a PDF." }), true; }
        const day = new Date().toISOString().slice(0, 10), dir = path.join(UPLOADS, day); fs.mkdirSync(dir, { recursive: true });
        const f = path.join(dir, uid() + "-" + name);
        const ok = await new Promise((done) => { const ws = fs.createWriteStream(f); let size = 0, over = false;
          req.on("data", (d) => { size += d.length; if (size > 30 * 1024 * 1024 && !over) { over = true; ws.destroy(); req.destroy(); done(false); } });
          req.pipe(ws); ws.on("finish", () => { if (!over) done(true); }); ws.on("error", () => done(false)); });
        if (!ok) { fs.rmSync(f, { force: true }); return out(res, 413, { error: "That file is over 30 MB, or it didn't arrive. Try a smaller one." }), true; }
        return out(res, 200, { path: f, name }), true;
      }
      if (p === "/aurai/chief/file" && req.method === "GET") {
        let f = ""; try { f = fs.realpathSync(String(q("f") || "")); } catch {}
        if (!f || !f.startsWith(fs.realpathSync(UPLOADS) + path.sep) || !ATTACH_EXT.test(f)) { res.writeHead(404); res.end(); return true; }
        const ext = path.extname(f).slice(1).toLowerCase(), type = { png: "image/png", jpg: "image/jpeg", jpeg: "image/jpeg", webp: "image/webp", gif: "image/gif", heic: "image/heic", svg: "image/svg+xml", pdf: "application/pdf" }[ext] || "application/octet-stream";
        res.writeHead(200, { "Content-Type": type, "Cache-Control": "private, max-age=86400", "X-Content-Type-Options": "nosniff", ...(ext === "svg" ? { "Content-Security-Policy": "sandbox" } : {}) });
        fs.createReadStream(f).pipe(res); return true;
      }
      if (p === "/aurai/chief" && req.method === "GET") { migrate(q("key")); return out(res, 200, chatView(q("key"), q("chat"))), true; }
      if (p === "/aurai/chief" && req.method === "POST") { const b = json(await readBody(req)); const run = ask(b.key, b); if (run.queued) return out(res, 200, chatView(b.key, run.chat)), true; return out(res, 200, { ...chatView(b.key, run.chat), run }), true; }
      if (p === "/aurai/chief/unqueue" && req.method === "POST") { const b = json(await readBody(req)), c = readChat(b.key, b.chat); if (c && Array.isArray(c.queue)) { c.queue.splice(+b.i || 0, 1); saveChat(b.key, c); } return out(res, 200, chatView(b.key, b.chat)), true; }
      // a READY TO MAKE card that was started (the owner 2026-12-04: "its already running, i've already send it ... which can cause overlap
      // error"): claim it before the video starts (a second claim is refused), record the video once it started, release on failure
      if (p === "/aurai/chief/started" && req.method === "POST") {
        const b = json(await readBody(req)), c = readChat(b.key, b.chat);
        if (!c) return out(res, b.step === "done" ? 200 : 404, b.step === "done" ? { ok: true } : { error: "That chat isn't there any more." }), true;
        const i = Number.isInteger(+b.i) && b.i !== null && b.i !== "" ? +b.i : -1;
        let m = i >= 0 ? c.messages[i] : null;
        if (m && b.at && m.at !== b.at) m = c.messages.find((x) => x.at === b.at && x.role !== "me") || null;
        if (i >= 0 && (!m || m.role === "me")) return out(res, 404, { error: "That card isn't in this chat any more." }), true;
        const s0 = m && m.started, fresh = s0 && (s0.videoId || Date.now() - Date.parse(s0.at || 0) < 120_000);
        if (b.step === "claim") {
          if (fresh) return out(res, 409, { error: s0.videoId ? "This video was already started. Open it from the card, or start a new chat for a new video." : "This video is starting already.", started: s0 }), true;
          if (m) m.started = { pending: true, at: now() };
        } else if (b.step === "done") {
          const st = { videoId: String(b.videoId || "").slice(0, 120), href: /^#\/(ai|kf|p)\/[\w-]+$/.test(String(b.href || "")) ? b.href : "", at: now() };
          if (m) m.started = st;
          c.lastStart = st;
        } else if (b.step === "release") {
          if (m && s0 && s0.pending) delete m.started;
        } else return out(res, 400, { error: "Unknown step." }), true;
        saveChat(b.key, c);
        return out(res, 200, chatView(b.key, c.id)), true;
      }
      if (p === "/aurai/chief/stop" && req.method === "POST") { const b = json(await readBody(req)); stop(b.key, b.chat); return out(res, 200, chatView(b.key, b.chat)), true; }
      if (p === "/aurai/chief/delete" && req.method === "POST") {
        const b = json(await readBody(req)), r = stop(b.key, b.chat);
        if (r) live.delete(liveKey(b.key, b.chat));
        deleteChat(b.key, b.chat); return out(res, 200, { ok: true, chats: listChats(b.key) }), true;
      }
      let m;
      if ((m = p.match(/^\/aurai\/chief\/run\/(\w+)\/live$/)) && req.method === "GET") { const r = runs.get(m[1]); if (!r) return out(res, 404, { error: "That reply has finished and is saved in the chat." }), true; subscribe(r, req, res); return true; }
      if ((m = p.match(/^\/aurai\/chief\/run\/(\w+)$/)) && req.method === "GET") { const r = runs.get(m[1]); return out(res, r ? 200 : 404, r ? view(r) : { error: "gone" }), true; }
    } catch (e) { return out(res, 400, { error: e.message }), true; }
    return out(res, 404, { error: "no such chief route" }), true;
  };
  route.memory = memory;
  return route;
};
