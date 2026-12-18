// pinterest_pins.js: run on a Pinterest search page (pinterest.com/search/pins/?q=...) in the creator's own Chrome, through
// the browser tool's javascript action. AURAi (2026-11-09, the owner chose "Pinterest+judge").
// The browser tool returns about 1000 characters, so it prints compact lines, 9 pins per call: set OFFSET to 0, 9, 18 ...
//   <pin id>|<picture path under i.pinimg.com/originals/>|<what the pin shows, short>
// Prefix each line with "<key>|" and save them in pins.txt; find_pictures.py --pins pins.txt downloads the originals, measures
// them and lets the picture judge check each shows what is being said. Pinterest records no licence: every pin is listed in
// sources.txt and the creator decides what to publish. A few searches at a time; never log in or out for this.
(() => { const OFFSET = 0, COUNT = 9;
  const seen = new Set(), ids = new Set(), out = [];
  for (const img of document.querySelectorAll('img[src*="i.pinimg.com"]')) {
    const a = img.closest('a[href*="/pin/"]'); if (!a) continue;                       // pins only: no avatars, boards or ads
    if (img.closest('[data-test-id*="ad"], [data-test-id*="promoted"]')) continue;
    if (img.getBoundingClientRect().width < 80) continue;
    const set = (img.getAttribute('srcset') || '').split(',').map(s => s.trim().split(' ')[0]).filter(Boolean);
    const url = set.find(u => u.includes('/originals/')) || set[set.length - 1] || img.src;
    const path = url.replace(/^.*?\/(\d+x|originals)\//, '');
    const id = (a.getAttribute('href').match(/\/pin\/(\d+)/) || [])[1] || '';
    if (seen.has(path) || ids.has(id)) continue; seen.add(path); ids.add(id);              // a carousel pin counts once
    out.push(`${id}|${path}|${(img.alt || '').replace(/^This (may contain|contains)( an image of)?:\s*/i, '').replace(/[|\n]/g, ' ').slice(0, 34)}`);
  }
  return `${out.length} pins\n` + out.slice(OFFSET, OFFSET + COUNT).join('\n');
})()
