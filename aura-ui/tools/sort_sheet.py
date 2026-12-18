#!/usr/bin/env python3
"""One numbered sheet for the "Sort my footage" naming pass (sort.ts): one ROW per file, its frames left to right
(start, middle, end of a clip; one frame for a photo), so a clip that changes scene is judged on all of it.

  sort_sheet.py <out.jpg> <a1.jpg,a2.jpg,a3.jpg> <b1.jpg> ...

Rows are 200 px tall; each frame keeps its own shape. A frame that cannot be opened leaves a grey box.
"""
import sys
from PIL import Image, ImageDraw, ImageFont

H, GAP, LEFT = 200, 6, 64


def font(size):
    for f in ('/System/Library/Fonts/Supplemental/Arial Bold.ttf', '/System/Library/Fonts/Helvetica.ttc'):
        try:
            return ImageFont.truetype(f, size)
        except Exception:
            pass
    return ImageFont.load_default()


def main():
    out, rows = sys.argv[1], [a.split(',') for a in sys.argv[2:14]]
    ims = []
    for r in rows:
        row = []
        for p in r[:3]:
            try:
                im = Image.open(p).convert('RGB')
                im = im.resize((max(1, round(im.width * H / im.height)), H))
            except Exception:
                im = Image.new('RGB', (H, H), (90, 90, 90))
            row.append(im)
        ims.append(row)
    W = LEFT + max(sum(i.width for i in r) + GAP * (len(r) - 1) for r in ims) + GAP
    sheet = Image.new('RGB', (W, len(ims) * (H + GAP) + GAP), (30, 30, 30))
    d, f = ImageDraw.Draw(sheet), font(40)
    for k, r in enumerate(ims):
        y, x = GAP + k * (H + GAP), LEFT
        d.rectangle([4, y, LEFT - 6, y + 56], fill=(255, 59, 36))
        d.text(((LEFT - 2) // 2, y + 28), str(k + 1), font=f, fill=(255, 255, 255), anchor='mm')
        for im in r:
            sheet.paste(im, (x, y))
            x += im.width + GAP
    sheet.save(out, quality=80)


if __name__ == '__main__':
    main()
