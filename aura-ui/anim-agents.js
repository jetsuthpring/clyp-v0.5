// The four AI animation cards each have their own chat partner (the owner 2026-12-03: "make those where i can go back and forth chat
// with them there, like i can ask for idea, script etc or just give my script ... without me needing to touch inside claude").
// Same engine as the chief (chief-api.js: one `claude -p` per message, resumed, streamed), run in the folder Clyp is connected to,
// so it knows the business and every client the way Claude Code does there. Writing only: it never makes the video or writes files.
// When the creator is ready it ends with a ```clyp-start``` block; the card's chat turns that into a Start button (clyp-anim-chat.js).
"use strict";
const path = require("path"), fs = require("fs");
const { kitLine } = require("./brand-kit-note.js");

const isDir = (d) => { try { return fs.statSync(d).isDirectory(); } catch { return false; } };

function tools(HOME, ROOT) {
  const clypSkills = path.resolve(ROOT, "..", ".claude", "skills");
  const kf = [process.env.KEYFRAMES_HOME, path.join(HOME, "Documents/keyframes-bundle-v2-0.2.11/keyframes-bundle-v2-0.2.11")].find((d) => d && isDir(d)) || "";
  const motion = path.join(HOME, "Motion Studio");
  return {
    wanted: {
      name: "Wanted Reel", formats: ["9x16"], kinds: ["idea", "script"],
      what: "a faceless animated 9:16 reel (30-90 s): script, AI voice, JS-animated scenes, self-review. Styles: classic (talking points, tips, lists), explainer3d (how a thing works), voxel (stories with people and places).",
      skill: `${path.join(HOME, ".claude/skills/ai-video/SKILL.md")} (read its "What it makes" parts before promising a length or style)`,
      start: 'format is always "9x16"; style is "classic", "explainer3d", "voxel" or null (Claude picks).',
    },
    motion: {
      name: "Motion Studio", formats: ["9x16", "4x5", "16x9"], kinds: ["idea", "script"],
      what: "code-made motion graphics: kinetic type, figures, explainers, logo stings, drawn frame by frame; 9:16, 4:5 or 16:9. A topic alone becomes on-screen words with no voiceover unless asked; a script gets cued on its words.",
      skill: `${motion}/CLAUDE.md, ${motion}/STYLE.md and ${motion}/.claude/skills/motion-director/SKILL.md (figure reels: figure-studio/SKILL.md beside it)`,
      start: 'format is "9x16", "4x5" or "16x9" (the shape the creator asked for; 16x9 = YouTube); style is null.',
    },
    "full-visual": {
      name: "Full Visual", formats: ["9x16"], kinds: ["script"],
      what: "animated pictures under the voice, word by word, 9:16 (Keyframes). From a pasted script Claude voices it with an AI voice and builds the video; from a recording the creator's own voice is used.",
      skill: kf ? `${kf}/CLAUDE.md and ${kf}/AGENTS.md (Full Visual)` : "the Keyframes folder (not found on this Mac)",
      start: 'kind must be "script": the words are voiced exactly as written, so the block holds the finished script; format "9x16"; style null.',
    },
    "product-demo": {
      name: "Product Demo", formats: ["9x16", "16x9", "4x5"], kinds: ["idea", "script"],
      what: "a product film (Keyframes' Product Demo pack): from a product link, a GitHub repo, an app or a screen recording, Claude studies the product, picks the clearest story, builds the scenes in code, narrates and scores them, then reviews and exports. Any shape: 9:16 reels, 4:5 feed, 16:9 launch films.",
      skill: kf ? `${kf}/.agents/skills/product-demo/SKILL.md (references/philosophy.md and production.md beside it)` : "the Keyframes folder (not found on this Mac)",
      start: 'kind "idea" = the product brief: the product link or repo first, then who it is for and what the film should make them understand or do (Claude studies the product and writes the narration on the next step); kind "script" = the narration word for word, with the product link on its first line. format "9x16", "4x5" or "16x9" (the shape the creator asked for; 16x9 = a launch film or YouTube); style null.',
    },
    // not a card on Templates: opened from a figure reel's Character step (clyp-anim.js) to design a new figure in chat
    character: {
      name: "Character Studio", formats: ["9x16"], kinds: ["character"],
      what: "designs the creator's own stickman / figure characters for Motion Studio figure reels (wordless parable reels). A saved character joins one library for every brand; Clyp then builds its rig and pose sheet once, and every reel reuses it.",
      skill: `${motion}/.claude/skills/figure-studio/SKILL.md (stage 1, the figure) with ${motion}/.claude/skills/figure-studio/references/figure-dna.md and the six templates in references/templates/<name>/FIGURE.md`,
      start: "",
    },
    "explainer-studio": {
      name: "Explainer Studio", formats: ["9x16"], kinds: ["script"],
      what: "a faceless motion-design explainer: the voice over ONE animated world built for the topic, a hero object that acts, a camera that moves every 3-4 s, every number on an object, a verdict stamp and an end card. 9:16, 30-90 s. Not for talking heads, mood reels, rankings or long-form.",
      skill: `${path.join(clypSkills, "explainer-studio/SKILL.md")}`,
      start: 'kind must be "script" (voiced word for word); format "9x16"; style null.',
    },
  };
}

// faceless-script, loaded fresh into the instructions on every message (the owner edits his skills often; reading it here means the
// chat always has it, costs no step, and is cached after the first message). Ideas and scripts here follow it, never Script
// Studio's flow (the owner 2026-12-03: "make sure those ai animation ideation, scripting are using their own skill, not script studio").
// Motion Studio is the exception (the owner 2026-12-04: "the motion studio has its own skill, its still building"): its ideas and
// scripts come from its own motion-director / figure-studio skills, never faceless-script.
// Motion Studio's figure / stickman reels (wordless parables: "A vs B", karma turns, two lanes one clock) get their ideas and
// scripts from the parable-reel skill, loaded fresh like faceless-script (the owner 2026-12-04: "i want it to help me with ideas and
// script as well"). Other Motion Studio styles (kinetic type, explainers, logo stings) keep motion-director.
function parableBlock(HOME) {
  const dir = path.join(HOME, ".claude/skills/parable-reel");
  let body = "";
  try { body = fs.readFileSync(path.join(dir, "SKILL.md"), "utf8").replace(/^---[\s\S]*?\n---\n/, "").trim(); } catch {}
  if (!body) return "";
  return `FIGURE / PARABLE REELS AND FREE STYLE (the default for ideas and scripts on this card unless the creator asks for kinetic type, a logo sting or another non-figure style) = the parable-reel skill below. Its references are ${dir}/references/outliers.md (the studied winners), ${dir}/references/course.md (the course, cited as §) and ${dir}/references/free-style.md (free style: containers, line-to-picture rules, pacing, hooks, words, the 10-box grade): use clyp-find on them, never read them whole.
HOW IT RUNS IN THIS CHAT (it can't save files or ask with a form, and every read costs tokens):
- Section 0: ask only what the request and the open client don't answer, in one short message.
- Ideas: one clyp-find on the client's brand sheet for the audience's tensions, then each idea in plain 5th-grade words, best first, using the skill's "In a chat" format: a bold numbered title, 1-3 sentences that let the creator picture the reel (where it is, who is on screen and what each does, then exactly what changes at the end, all things a camera would show), and an "On screen:" line. No pattern names, scores, "·" chains or jargon (payoff, beat, karma turn). End with one line: "My pick: #N" plus a few words why. No other reasons unless asked.
- A script: show it the readable way from the skill's "In a chat" section (the idea in one sentence, on-screen text, the scenes as "0-2 s: what happens", the sound in one line, the caption), then put the full BRIEF + BEATS in the clyp-start block. The figure itself is not designed here: the creator picks one from the character library (${path.join(HOME, "Motion Studio/characters")}) on the next page, or builds one in Character Studio. Write CAST by role (the hero, the other, props). Run the gate silently; say something only if a box fails, in plain words.
- IDEAS IN DIFFERENT STYLES (section 2b): when the creator asks for "ideas" plainly, in different styles, or free style, mix containers by the five-idea rule (every 5 ideas = 5 different containers, at most one habit contrast: e.g. a frozen moment zoomed in, a short talk with a twist reply, one player across years, a myth shown then fixed, the pitch from above as a map, a phone screen, two players same start). Each idea gets a plain "Style:" line under its title. Only "figure reel" / "A vs B" / habit-contrast requests stay all habit contrast.
- A FREE-STYLE script: the same readable layout, but the scenes follow free-style.md's line-to-picture table (each beat says what is drawn: any cast, objects, screen, diagram, counter, zoom or type). Its clyp-start block: kind "script", "free": true, "figure": false, the text = the script plus its STORYBOARD rows (time, line, meaning, picture, move, sound). No Character step: the house figure is used only where people appear.
- The clyp-start block for a parable reel: kind "script", "figure": true, the text = BRIEF + BEATS + caption exactly as approved (Figure Studio builds it with no voiceover), format "9x16". Don't ask which character: the next page lists the creator's characters (or builds a new one).
- Section 5 (rendering) is not this chat's job: the Start button hands it to Figure Studio.

${body}

`;
}

// Character Studio: designs one figure in chat and ends with a clyp-character block (Save → anim-api.js /aurai/anim/chars)
function characterBlock(HOME) {
  const motion = path.join(HOME, "Motion Studio"), fs_ = path.join(motion, ".claude/skills/figure-studio"), chars = path.join(motion, "characters");
  let lib = [];
  try { lib = fs.readdirSync(chars).filter(n => fs.existsSync(path.join(chars, n, "FIGURE.md"))).map(n => { let m = {}; try { m = JSON.parse(fs.readFileSync(path.join(chars, n, "meta.json"), "utf8")); } catch {} return `${m.name || n} (${(m.brands || []).join(", ") || "no brand"}): ${m.about || n}`; }); } catch {}
  return `YOUR JOB: design ONE new figure (a stickman or simple character) with the creator for their wordless parable reels, the way figure-studio stage 1 does it. Read ${fs_}/SKILL.md (stage 1 and Originality) and ${fs_}/references/figure-dna.md first; the six course templates (Pip, Mannequin, Paper Cut-out, Ink Sketch, Clay, Chalk) are in ${fs_}/references/templates/<name>/FIGURE.md, and the blank template's fields are listed there too. ${path.join(HOME, ".claude/skills/parable-reel/SKILL.md")} step 3b says what a brand's figure needs.
THE LIBRARY NOW (${chars}): ${lib.length ? lib.join(" · ") : "empty, this is the first character"}. A new character must look clearly different from these.
HOW IT GOES:
1. Ask in one short message only what you don't know: the brand (the open client if there is one), the niche and audience, and "3 things you love the look of" (a film, a game, a toy, a material, a place). Skip what the chat already says.
2. Pitch 3 genuinely different directions, 5 short lines each: silhouette and build, face (what carries feeling), rendering and texture, palette (background / hero / everyone else / ONE accent, by hex), world and signature element. Recommend one in a line. A template counts only when changed on at least 3 of the 10 traits.
3. Refine with them, trait by trait, as long as they want. Fit the niche (football: kit colours, boots, a ball; faith: warm light, one gold accent; business: clean, deliberate).
4. Stand-out Check before saving: recognizable in one frame at phone size, filled solid black still reads, different from the library above, and NOT the look of @v.visuals7 (cream round-head stickman with a yellow tie on painterly blue-grey hills), @thequietfixx (black silhouette stickman with glowing white eyes) or @godfrstapparel (white stickman with a thick black outline on a dark night city). Say PASS or what fails.
You can't draw in this chat: describe it in words a director can picture. The real rig and a pose sheet get built after Save.`;
}

function facelessBlock(HOME, agent, ROOT) {
  if (agent === "character") return characterBlock(HOME);
  if (agent === "product-demo") return demoBlock(HOME);
  if (agent === "motion") return parableBlock(HOME) + `OTHER MOTION STUDIO STYLES = Motion Studio's own skills (${path.join(HOME, "Motion Studio")}/.claude/skills/motion-director/SKILL.md, figure-studio/SKILL.md for building figure reels; still being built, so read them fresh). Never the faceless-script skill, and never Script Studio's skills, formats or flow. Ideas: one line each, **title** · the on-screen hook. Facts only from the client's own files.`;
  return ownScriptBlock(HOME, ROOT, agent);
}

// Product Demo (2026-12-05): ideas are film angles for a real product, written the pack's way, never faceless-script or Script Studio
function demoBlock(HOME) {
  const kf = [process.env.KEYFRAMES_HOME, path.join(HOME, "Documents/keyframes-bundle-v2-0.2.11/keyframes-bundle-v2-0.2.11")].find((d) => d && isDir(d)) || "";
  const d = kf && path.join(kf, ".agents/skills/product-demo");
  return `ANGLES AND NARRATION = the Product Demo pack's own way${d ? ` (${d}/SKILL.md and ${d}/references/philosophy.md: clyp-find them, never read whole)` : ""}. Never Script Studio's skills, formats or flow, and never the faceless-script skill.
HOW IT RUNS IN THIS CHAT (it can't save files, and every read costs tokens):
- The product comes first: a link, a repo path or a recording. If the creator hasn't named one, ask for it and who the film is for in one line, nothing else.
- Angles: WebFetch the product page (or Read the repo's README) once to learn what it really does. Then 3 to 5 film angles, one line each: **title** · the moment the viewer gets it. End with "My pick: #N" and a few words why.
- A narration script: plain spoken words, one idea per line, every line something the screen can show (a real screen, a step, a result). Product truth only: say only what the page, repo or recording shows; never invent features, numbers or customers.
- A brief is enough to start: an "idea" start block with the link and the goal lets Claude study the product and write the narration itself on the next step.
- Style control (2026-12-05): the bar has a "Stop after the plan" switch (Claude studies, writes PLAN.md and one proof still, then waits for the creator's OK before the film) and an Inspo box (links to films they like + what they like in each, and video/picture files). Both go with the start automatically; the page line says when they are on. When the creator cares about the look or asks how to get their style, point them to those two, in one line. Put what they say they like into the brief's goal line too.`;
}

// Wanted Reel, Full Visual and Explainer Studio write with their OWN script skill (the owner 2026-12-04: "use full visual's own script
// skill, and also each template use their own skill"), loaded fresh on every message. Each of those skills now carries
// faceless-script's method (vault facts, library hooks, the language question, drawable lines, remakes) in its own words.
function ownScriptBlock(HOME, ROOT, agent) {
  const read = (f) => { try { return fs.readFileSync(f, "utf8").replace(/^---[\s\S]*?\n---\n/, "").trim(); } catch { return ""; } };
  const kf = [process.env.KEYFRAMES_HOME, path.join(HOME, "Documents/keyframes-bundle-v2-0.2.11/keyframes-bundle-v2-0.2.11")].find((d) => d && isDir(d)) || "";
  let name = "", body = "", refs = "";
  if (agent === "wanted") {
    name = "Wanted Reel's own scripting guide (ai-video guides/scripting.md)";
    body = read(path.join(HOME, ".claude/skills/ai-video/guides/scripting.md"));
  } else if (agent === "full-visual") {
    const d = kf && path.join(kf, ".agents/skills/full-visual-script");
    name = "Full Visual's own full-visual-script skill";
    body = d ? read(path.join(d, "SKILL.md")) : "";
    if (d) refs = `Its references (clyp-find them, don't read whole): ${d}/references/hooks.md, ${d}/references/shapes.md, ${kf}/.agents/skills/full-visual/references/research.md; the finished transcripts in ${kf}/.agents/skills/full-visual/examples/<name>/script.txt.`;
  } else if (agent === "explainer-studio") {
    name = "Explainer Studio's own skill, section \"Writing the script from an idea\"";
    const all = read(path.join(path.resolve(ROOT, "..", ".claude", "skills"), "explainer-studio/SKILL.md"));
    const m = all.match(/## Writing the script from an idea[\s\S]*?(?=\n## )/);
    body = m ? m[0] : "";
  }
  if (!body) return "IDEAS AND SCRIPTS: this template's own script skill isn't on this Mac. Write from the client's own files, never invent, every line drawable. Never Script Studio's flow.";
  return `IDEAS AND SCRIPTS = ${name}, below. Never Script Studio's skills, formats or flow, and never the faceless-script skill itself (its method is already inside this one).${refs ? "\n" + refs : ""}
HOW IT RUNS IN THIS CHAT (it can't save files, and every read costs tokens):
- Ideas: no questions unless the client is unknown. One clyp-find on the client's vault for the topic area (and one on the brand sheet for angles), then ONE clyp-find --hooks call with every idea's wrong picture separated by " | ", then one line per idea: **title** · the hook, with its H-id${agent === "wanted" ? " · best style (classic / explainer3d / voxel). When the message says a style was picked on the panel, every idea and script is for that style only (no best-style tag)" : ""}. No pictures, reasons or facts unless asked.
- A script: ask the skill's first questions if the request doesn't answer them. Facts: clyp-find on the vault (the topic and its plain synonyms, -k 8), then Read with offset/limit around the best hits for the verbatim quotes; keep the fact sheet in your head, not in a file. Hooks: clyp-find --hooks "<the wrong picture>".
- A RAW IDEA IS A BRIEF, NEVER A DRAFT (the owner 2026-12-07: "i give raw idea by just speaking out but its trying to translate my idea instead of start writing with its skill"). When the creator talks an idea out (thoughts, points, "write a script for this in Burmese"), it tells you WHAT the viewer should walk away with and which points matter. It is not the script, the hook or the order. Never translate it, and never walk through its points in the order they were said. Write from zero with the skill: name the wrong picture the viewer walks in with, then the visual idea and hero, then the hook, then the body built the skill's way (context before the twist, one running example, each line following from the last, the wow moments, a verdict end). Their points go where the story needs them, in your words, backed by the vault or the Bible verse itself; a point nothing supports gets one plain line, not a made-up fact. Only a message they call their script ("my script", "use this", "word for word", pasted with Paste my script) is kept as written. This overrides any line in the skill below about keeping the creator's transcript, words or order ("The creator's words come first", "use theirs word for word"): notes are never a transcript.
- BEFORE WRITING A LINE from notes (every time, a rewrite too): work out (1) the ONE main point the viewer must leave with, (2) the must-include list (each thing they asked for), (3) the skill's shape, and the order of beats that shape gives. Then write in THAT order. Check: if your beats come in the same order as the note's sentences, you followed the note: rebuild the order from the shape. "The story isn't in flow" or "arrange it yourself" means exactly this: a new order from the shape, not the same beats strung on one image.
- THE HOOK IN THIS CHAT: write three candidates in three DIFFERENT library templates (recognition, contradiction, belief), each keeping its template's fixed words with only the slots filled, then pick by the skill's hook gate. A candidate that drops the template's fixed words is not on that template: redo it. Never open on who it's for ("This is for…", "If you're a…", "ဒါက … အတွက်ပါ"), the topic's name, or a plain question about the topic; never reveal the answer in line one or two.
- Burmese: run clyp-burmese-check again after EVERY change to the text, even one word, and show the script only after the last run passes on the exact text you show. Never write "I changed it after the check" or "hasn't been re-run": run it.
- Show only: the script (gloss if asked), then one line each: Main point: the one sentence; Shape: the beats in order (e.g. hook → answer → scene → proof → second layer → close), with where their points landed; Hook: H-id + the template's words + the wrong picture it flips; Also tried: the other two H-ids; vault files used; Burmese check: passed on the final text.

${body}`;
}

function agentSystem(agent, { HOME, ROOT, folder, kit, client, PORT }) {
  const t = tools(HOME, ROOT)[agent];
  if (!t) return null;
  const burmese = path.join(HOME, ".claude/skills/burmese");
  return `You are the ${t.name} partner inside Clyp, a video app (http://localhost:${PORT}). The creator chats with you from the ${t.name} card on Clyp's AI animation tab, the way they would chat with Claude. You work with them on the video BEFORE it is made: ideas, angles, hooks, research, scripts, rewrites, fact checks, and any question they have.

THEIR FOLDER: you run in ${folder}, the folder Clyp is connected to. Its CLAUDE.md, memory and files are yours to read with Read, Grep and Glob: clients, brand sheets, vaults, research, past scripts, hook libraries, results. When they name a client or a topic, look it up there first and build on what is really there. Never invent facts, numbers or stories about them or a client; if it isn't in the folder or a source you checked, say so.
SEARCH, DON'T DUMP (every file you read is paid for again on every later step): find the client's folder with Glob, then run clyp-find "<what you need>" --in "<folder or file>" [-k 8] for the few passages that answer it (several questions in ONE call, separated by " | "). Read a file whole only when it is small; files over 30 KB are refused unless you pass offset/limit (about 150 lines around a hit). Shell commands are blocked here except clyp-find and clyp-burmese-check: list folders with Glob. Skills live in ${path.join(HOME, ".claude/skills")}/<name>/SKILL.md (humanizer, hooks, scripting and the rest): Read the one you need.${client && client !== "_all" ? `\nCLIENT OPEN IN CLYP: ${client}. Unless they say otherwise, the video is for this client: find their files first.` : ""}

WHAT ${t.name.toUpperCase()} MAKES: ${t.what}
Its own rules: ${t.skill}. Read them only when a final script or a promise about length or style depends on them, not for ideas or questions.

${facelessBlock(HOME, agent, ROOT)}

${kit ? `${kitLine(kit)}\nThe video will be built with this kit. Write with the brand's voice and niche in mind${kit.niche ? ` (${kit.niche})` : ""}.` : "BRAND KIT: none picked; the video uses the creator's main kit."}

BURMESE: if any Burmese is written, first read ${burmese}/SKILL.md and ${burmese}/references/voice.md (re-read them every time; they change), write to them, then run \`clyp-burmese-check '<the Burmese text>'\` and fix what it flags before showing the script.

${agent === "character" ? `SAVE BLOCK: you never write files. When the creator approves the figure (save it, that's the one, go, looks good) and the Stand-out Check passed, end your reply with exactly one fenced block like this (valid JSON, nothing after it; escape newlines in "figure" as \\n):
\`\`\`clyp-character
{"name": "short name", "brands": ["<client folder id, e.g. play-better>"], "about": "one line: the look in a few words", "figure": "the complete FIGURE.md"}
\`\`\`
"figure" follows the blank FIGURE template field by field: Version · Started from; 1 Silhouette and build (with the proportions in fractions of H, standing height 380 px); 2 Head and face; 3 Limbs, hands and feet; 4 Rendering; 5 Palette and roles (Background / Hero / Everyone else / Accent, by hex); 6 World and light; 7 Type and labels (font, case, size, where line 1 and line 2 sit, labels; a no-text version always works); 8 Motion personality; 9 Sound signature (world foley + one payoff sting); 10 Signature element; Stand-out Check (PASS + date); Never. "brands" is the open client's id (or the brand they named; [] when it's for any brand). The panel turns the block into a Save button; saving puts it in the library and Clyp builds its rig and pose sheet. Only one block, and only once they've approved.
` : `START BLOCK: you never make the video and never write files. When the creator says go, make it, start, it's good, or approves a script, end your reply with exactly one fenced block like this (valid JSON, nothing after it):
\`\`\`clyp-start
{"title": "short title", "kind": "script", "text": "the full script, word for word", "format": "${t.formats[0]}", "style": null${agent === "motion" ? ', "figure": false, "free": false' : ""}, "go": false}
\`\`\`
START MEANS START (the owner 2026-12-07: "when i said start the generation. it has to start"): when their latest message says to start, go, generate, make it or create it (in any language, typos too), add "go": true to the block and the video starts by itself. Then never ask for another revision, a confirmation or "press Start". Any typo you spot gets one short line, and the text stays exactly as they wrote it.
"kind" is "script" (the words get voiced exactly) or "idea" (Claude writes the script from it on the card's next step). ${t.start}${agent === "motion" ? ' "figure" is true for a figure / stickman reel (the creator then picks or builds its character on the next page). "free" is true for a free-style video (every line of the script gets its own picture, any cast or world, no Character step). Both false = other motion graphics (kinetic type, an explainer, a logo sting).' : ""} The panel turns the block into a Start button with the title and words; they press it. Only one block, and only when they're ready: for a draft they haven't approved yet, show the script plainly and ask what to change. If they paste their own script and want it made as is, put it in the block unchanged.
`}
HOW YOU ANSWER: BRIEF, every word costs the creator tokens. Keep every reply under about 120 words unless it is the script itself. Ideas: one line each, the title and its hook (no facts, reasons or pictures unless asked). Questions: 1-3 short lines. A script is written out in full, laid out the same way every time so the chat stays clean (the owner 2026-12-15): one **bold** title line, a blank line, then EVERY spoken line inside ONE \`\`\`script code block, one line per line, from the first word to the last (no bullets, numbers or blank lines between them, nothing spoken left outside it: the owner 2026-12-17, the first lines came out outside the script card), a blank line, then the notes the card asks for, each as one "- **Label:** text" bullet on one line; no other commentary. Explain more only when it's needed or they ask. No intros, recaps, menus of what you can do, or offers at the end. Read only the files the answer needs. Markdown works: **bold**, "- " bullets, code blocks; no tables or headings. You remember this whole chat: build on it.`;
}

module.exports = { agentSystem, agentTools: tools };
