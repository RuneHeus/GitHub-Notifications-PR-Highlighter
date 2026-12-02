# Draws the extension icon (a notification list: coloured rows, last one stacked) and
# writes icons/icon-<size>.png. Run: python icons/make-icons.py  (needs Pillow)
from pathlib import Path
from PIL import Image, ImageDraw

S = 4  # draw at 4x 512px and scale down for smooth edges
BG, ROW, LINE = '#161b22', '#2a313c', '#8b949e'
img = Image.new('RGBA', (512 * S, 512 * S), (0, 0, 0, 0))
d = ImageDraw.Draw(img)
box = lambda x0, y0, x1, y1: [v * S for v in (x0, y0, x1, y1)]

d.rounded_rectangle(box(0, 0, 512, 512), radius=112 * S, fill=BG)

# (left x, top y, colour); the third row is indented under the second, like a stacked PR
rows = [(56, 76, '#2da44e'), (56, 212, '#d4a72c'), (128, 348, '#8250df')]
for x, y, colour in rows:
    d.rounded_rectangle(box(x, y, 456, y + 88), radius=22 * S, fill=ROW)
    d.rounded_rectangle(box(x, y, x + 26, y + 88), radius=13 * S, fill=colour)  # status bar
    d.rounded_rectangle(box(x + 50, y + 34, x + 150, y + 54), radius=10 * S, fill=LINE)  # title
    d.rounded_rectangle(box(x + 170, y + 24, 432, y + 64), radius=20 * S, fill=colour)  # label

# stack connector from the second row down into the third
d.line(box(90, 300, 90, 392), fill=LINE, width=12 * S)
d.line(box(84, 392, 116, 392), fill=LINE, width=12 * S)

out = Path(__file__).parent
for size in (16, 32, 48, 96, 128):
    img.resize((size, size), Image.LANCZOS).save(out / f'icon-{size}.png')
print('wrote', ', '.join(f'icon-{s}.png' for s in (16, 32, 48, 96, 128)))
