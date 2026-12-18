// The creator's brand kit, carried into every AI animation press and card chat (the owner 2026-12-03: "the brandkit and editing color
// for each of the brand, and make sure all the template follow the brandkit that the user has set").
// The page reads the kit from the Studio (/api/brand-kits/<id>) and sends it with a start; this file cleans it and turns it into
// the one line Claude reads. With no footage there is no footage palette, so the kit IS the palette: never a stock one.
"use strict";
const fs = require("fs");
const HEX = /^#[0-9a-f]{6}$/i;
const str = (v, n = 200) => (typeof v === "string" ? v.trim().slice(0, n) : "");
const hex = (v) => (HEX.test(String(v || "")) ? String(v).toUpperCase() : "");
const file = (v) => { const f = str(v, 400); try { return f && fs.statSync(f).isFile() ? f : ""; } catch { return ""; } };

function kitClean(k) {
  if (!k || typeof k !== "object") return null;
  const id = str(k.id, 80).replace(/[^\w-]/g, "");
  if (!id) return null;
  const font = (role) => {
    const f = (k.fonts && k.fonts[role]) || {}, v = (k.fontView && k.fontView[role]) || {};
    const family = str(f.family || v.family, 80);
    return family ? { family, path: file(v.path) } : null;
  };
  const p = k.paths || {};
  return {
    id, name: str(k.name, 80) || id, brandName: str(k.brandName, 80), handle: str(k.handle, 80), niche: str(k.niche, 200),
    accent: hex(k.accent), bg: hex(k.bg), paper: hex(k.paper), grey: hex(k.grey),
    fonts: { main: font("main"), accent: font("accent"), caption: font("caption") },
    logo: { light: file(p.logo_light), dark: file(p.logo_dark) },
    watermark: k.watermark && k.watermark.on ? str(k.watermark.position, 20) || "bottom-right" : "",
  };
}

// one line for a press note or a chat's instructions
function kitLine(k) {
  if (!k) return "";
  const c = [k.accent && `accent ${k.accent}`, k.bg && `background ${k.bg}`, k.paper && `paper ${k.paper}`, k.grey && `grey ${k.grey}`].filter(Boolean).join(", ");
  const f = ["main", "accent", "caption"].map((r) => k.fonts[r] && `${r} font ${k.fonts[r].family}${k.fonts[r].path ? ` (${k.fonts[r].path})` : ""}`).filter(Boolean).join("; ");
  const logo = [k.logo.light && `light ${k.logo.light}`, k.logo.dark && `dark ${k.logo.dark}`].filter(Boolean).join(", ");
  return `BRAND KIT "${k.name}"${k.brandName && k.brandName !== k.name ? ` (${k.brandName})` : ""}: the brand's words, ground and accent come from it, never a stock palette.` +
    (c ? ` Colours: ${c}.` : "") + (f ? ` Fonts: ${f}.` : "") + (logo ? ` Logo: ${logo}.` : "") +
    (k.watermark ? ` Watermark on, ${k.watermark}.` : "") + (k.handle ? ` Handle ${k.handle}.` : "") +
    " Accent = highlights and the key word; background/paper = the ground; main font = on-screen words. If the style can't take a colour or font, say so in the review instead of swapping in another." +
    // the owner 2026-12-16: a client's kit is only black, white and grey, so every animation came out grey, and his note
    // "black and white for the text, keep the animation colourful" was undone by this very line on every run
    " What the animation DRAWS (objects, screens, people, pictures, the shape of the idea) keeps its own real colours: the kit colours the brand's words, ground and accent, not the world. A kit of only black, white and grey makes the words and the ground black and white, never the whole animation grey. The creator's note on this video and the client's memory win over this kit.";
}

module.exports = { kitClean, kitLine };
