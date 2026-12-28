#!/usr/bin/env python3
"""Generate original extension icons for Job Autofill."""

from pathlib import Path

from PIL import Image, ImageDraw


ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "public" / "icons"
SIZE = 512


def rounded_mask(size: int, radius: int) -> Image.Image:
    mask = Image.new("L", (size, size), 0)
    ImageDraw.Draw(mask).rounded_rectangle((0, 0, size - 1, size - 1), radius, fill=255)
    return mask


canvas = Image.new("RGBA", (SIZE, SIZE), (0, 0, 0, 0))
pixels = canvas.load()
for y in range(SIZE):
    blend = y / (SIZE - 1)
    r = round(18 + (32 - 18) * blend)
    g = round(62 + (104 - 62) * blend)
    b = round(148 + (218 - 148) * blend)
    for x in range(SIZE):
        pixels[x, y] = (r, g, b, 255)
canvas.putalpha(rounded_mask(SIZE, 112))

draw = ImageDraw.Draw(canvas)

# Subtle top-left highlight gives the flat tile depth without using another asset.
highlight = Image.new("RGBA", (SIZE, SIZE), (0, 0, 0, 0))
ImageDraw.Draw(highlight).ellipse((-110, -170, 360, 230), fill=(255, 255, 255, 28))
canvas = Image.alpha_composite(canvas, highlight)
canvas.putalpha(rounded_mask(SIZE, 112))
draw = ImageDraw.Draw(canvas)

# Three form lines and a check mark: completely original geometry.
line_color = (235, 244, 255, 235)
for y, end_x in ((152, 330), (220, 300), (288, 330)):
    draw.rounded_rectangle((112, y - 15, end_x, y + 15), radius=15, fill=line_color)

draw.line((294, 348, 346, 398, 432, 300), fill=(255, 255, 255, 255), width=42, joint="curve")

OUT.mkdir(parents=True, exist_ok=True)
for size in (16, 32, 48, 128):
    icon = canvas.resize((size, size), Image.Resampling.LANCZOS)
    icon.save(OUT / f"icon{size}.png", "PNG", optimize=True)
    print(f"wrote {OUT / f'icon{size}.png'}")
