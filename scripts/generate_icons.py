#!/usr/bin/env python3
"""Generate original ApplyLore icons from repository-owned geometry."""

from pathlib import Path

from PIL import Image, ImageDraw, ImageFilter


ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "public" / "icons"
SIZE = 1024


def rounded_mask(size: int, radius: int) -> Image.Image:
    mask = Image.new("L", (size, size), 0)
    ImageDraw.Draw(mask).rounded_rectangle((0, 0, size - 1, size - 1), radius, fill=255)
    return mask


canvas = Image.new("RGBA", (SIZE, SIZE), (0, 0, 0, 0))
pixels = canvas.load()
for y in range(SIZE):
    blend = y / (SIZE - 1)
    for x in range(SIZE):
        horizontal = x / (SIZE - 1)
        amount = min(1.0, blend * 0.78 + horizontal * 0.22)
        r = round(7 + (20 - 7) * amount)
        g = round(17 + (54 - 17) * amount)
        b = round(27 + (64 - 27) * amount)
        pixels[x, y] = (r, g, b, 255)
canvas.putalpha(rounded_mask(SIZE, 224))


def soft_glow(box: tuple[int, int, int, int], color: tuple[int, int, int, int], blur: int) -> None:
    global canvas
    layer = Image.new("RGBA", (SIZE, SIZE), (0, 0, 0, 0))
    ImageDraw.Draw(layer).ellipse(box, fill=color)
    layer = layer.filter(ImageFilter.GaussianBlur(blur))
    canvas = Image.alpha_composite(canvas, layer)
    canvas.putalpha(rounded_mask(SIZE, 224))


# Original brand mark: a serif-like capital A whose crossbar resolves into a
# review check. It intentionally uses no third-party glyph or logo asset.
soft_glow((160, 90, 800, 700), (200, 245, 109, 30), 150)
soft_glow((500, 500, 1000, 980), (114, 231, 192, 24), 180)

draw = ImageDraw.Draw(canvas)
cream = (239, 247, 238, 255)
lime = (200, 245, 109, 255)


def stroke(points: list[tuple[int, int]], fill: tuple[int, int, int, int], width: int) -> None:
    draw.line(points, fill=fill, width=width, joint="curve")
    radius = width // 2
    for x, y in (points[0], points[-1]):
        draw.ellipse((x - radius, y - radius, x + radius, y + radius), fill=fill)


stroke([(260, 772), (500, 250)], cream, 126)
stroke([(500, 250), (764, 772)], cream, 126)
stroke([(376, 648), (478, 720), (678, 520)], lime, 120)

# A small quiet registration dot gives the mark a distinctive profile even at
# 16px while keeping the two primary forms dominant.
draw.ellipse((754, 646, 844, 736), fill=(195, 176, 255, 255))

OUT.mkdir(parents=True, exist_ok=True)
for size in (16, 32, 48, 128):
    icon = canvas.resize((size, size), Image.Resampling.LANCZOS)
    icon.save(OUT / f"icon{size}.png", "PNG", optimize=True)
    print(f"wrote {OUT / f'icon{size}.png'}")
