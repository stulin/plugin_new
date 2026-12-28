#!/usr/bin/env python3
"""Compose Chrome Web Store screenshots and promotional tiles from real UI captures."""

from pathlib import Path

from PIL import Image, ImageDraw, ImageFilter, ImageFont


ROOT = Path(__file__).resolve().parent.parent
RAW = ROOT / "tests" / "artifacts"
OUT = ROOT / "store" / "assets"
ICON = ROOT / "public" / "icons" / "icon128.png"
OUT.mkdir(parents=True, exist_ok=True)

FONT_DIR = Path("C:/Windows/Fonts")


def font(names: list[str], size: int) -> ImageFont.FreeTypeFont:
    for name in names:
        path = FONT_DIR / name
        if path.exists():
            return ImageFont.truetype(str(path), size)
    return ImageFont.load_default()


SERIF = ["georgia.ttf", "times.ttf", "DejaVuSerif.ttf"]
SANS = ["segoeui.ttf", "arial.ttf", "DejaVuSans.ttf"]
SANS_BOLD = ["segoeuib.ttf", "arialbd.ttf", "DejaVuSans-Bold.ttf"]


def display(size: int) -> ImageFont.FreeTypeFont:
    return font(SERIF, size)


def sans(size: int, bold: bool = False) -> ImageFont.FreeTypeFont:
    return font(SANS_BOLD if bold else SANS, size)


def background(width: int, height: int) -> Image.Image:
    image = Image.new("RGBA", (width, height), (7, 13, 20, 255))
    draw = ImageDraw.Draw(image)
    for y in range(height):
        t = y / max(height - 1, 1)
        color = (
            round(7 + (12 - 7) * t),
            round(13 + (25 - 13) * t),
            round(20 + (34 - 20) * t),
            255,
        )
        draw.line((0, y, width, y), fill=color)

    def glow(box, color, blur):
        layer = Image.new("RGBA", (width, height), (0, 0, 0, 0))
        ImageDraw.Draw(layer).ellipse(box, fill=color)
        return Image.alpha_composite(image, layer.filter(ImageFilter.GaussianBlur(blur)))

    image = glow(
        (width - 480, -260, width + 80, 300),
        (200, 245, 109, 42),
        150,
    )
    image = glow((-220, height - 300, 300, height + 80), (114, 231, 192, 28), 170)

    # Faint studio grid echoes the actual side-panel background.
    layer = Image.new("RGBA", (width, height), (0, 0, 0, 0))
    draw = ImageDraw.Draw(layer)
    step = 44
    for x in range(0, width, step):
        draw.line((x, 0, x, height), fill=(170, 199, 226, 9))
    for y in range(0, height, step):
        draw.line((0, y, width, y), fill=(170, 199, 226, 9))
    return Image.alpha_composite(image, layer)


def draw_wrapped(
    draw: ImageDraw.ImageDraw,
    text: str,
    xy: tuple[int, int],
    face: ImageFont.FreeTypeFont,
    fill: tuple[int, int, int],
    max_width: int,
    line_height: int,
) -> int:
    x, y = xy
    for paragraph in text.split("\n"):
        words = paragraph.split()
        lines: list[str] = []
        current = ""
        for word in words:
            candidate = f"{current} {word}".strip()
            if draw.textlength(candidate, font=face) <= max_width or not current:
                current = candidate
            else:
                lines.append(current)
                current = word
        if current:
            lines.append(current)
        for line in lines:
            draw.text((x, y), line, font=face, fill=fill)
            y += line_height
    return y


def brand_lockup(image: Image.Image, x: int, y: int, icon_size: int, text_size: int) -> None:
    icon = Image.open(ICON).convert("RGBA").resize((icon_size, icon_size), Image.Resampling.LANCZOS)
    image.alpha_composite(icon, (x, y))
    draw = ImageDraw.Draw(image)
    draw.text(
        (x + icon_size + 13, y + icon_size // 2 - text_size // 2 - 2),
        "ApplyLore",
        font=display(text_size),
        fill=(241, 246, 251),
    )


def check(draw: ImageDraw.ImageDraw, x: int, y: int, color=(200, 245, 109)) -> None:
    draw.ellipse((x, y, x + 25, y + 25), fill=(22, 37, 26, 255), outline=(200, 245, 109, 170))
    draw.line((x + 6, y + 13, x + 11, y + 18, x + 20, y + 7), fill=color, width=3, joint="curve")


def screenshot(number: int, overline: str, headline: str, body: str, bullets: list[str], raw_name: str) -> None:
    image = background(1280, 800)
    draw = ImageDraw.Draw(image)
    brand_lockup(image, 72, 48, 38, 27)
    draw.text((72, 112), overline.upper(), font=sans(14, True), fill=(200, 245, 109))
    y = draw_wrapped(draw, headline, (72, 148), display(57), (241, 246, 251), 650, 64)
    y = draw_wrapped(draw, body, (72, y + 24), sans(20), (145, 166, 186), 620, 30)
    y += 28
    for bullet in bullets:
        check(draw, 74, y + 1)
        draw.text((116, y), bullet, font=sans(17, True), fill=(224, 234, 243))
        y += 38

    draw.text(
        (72, 752),
        "Local-first Chrome extension  ·  No automatic submission",
        font=sans(13),
        fill=(98, 119, 140),
    )

    raw_path = RAW / raw_name
    raw = Image.open(raw_path).convert("RGBA")
    panel_width = 380
    panel_height = 748
    raw = raw.crop((0, 0, min(raw.width, panel_width), min(raw.height, panel_height)))
    panel = Image.new("RGBA", (panel_width, panel_height), (0, 0, 0, 0))
    mask = Image.new("L", (panel_width, panel_height), 0)
    ImageDraw.Draw(mask).rounded_rectangle((0, 0, panel_width - 1, panel_height - 1), 24, fill=255)
    panel.alpha_composite(raw, (0, 0))
    panel.putalpha(mask)

    x = 836
    y = 26
    shadow = Image.new("RGBA", image.size, (0, 0, 0, 0))
    ImageDraw.Draw(shadow).rounded_rectangle(
        (x - 4, y + 10, x + panel_width + 4, y + panel_height + 14),
        30,
        fill=(0, 0, 0, 150),
    )
    image = Image.alpha_composite(image, shadow.filter(ImageFilter.GaussianBlur(30)))
    image.alpha_composite(panel, (x, y))
    draw = ImageDraw.Draw(image)
    draw.rounded_rectangle(
        (x, y, x + panel_width - 1, y + panel_height - 1),
        24,
        outline=(170, 199, 226, 42),
        width=1,
    )
    image.convert("RGB").save(OUT / f"screenshot-{number}.png", "PNG", optimize=True)


screenshot(
    1,
    "Private application studio",
    "Review first.\nFill with confidence.",
    "ApplyLore proposes matches from your local profile. You decide what lands on the page.",
    ["Review every suggestion", "No automatic submit", "Works on ATS application pages"],
    "raw-review.png",
)
screenshot(
    2,
    "Encrypted local vault",
    "Encrypted where\nit lives.",
    "Your profile and saved answers are sealed in a passphrase-locked vault on this device.",
    ["AES-256-GCM encryption", "No account or cloud sync", "Self-identification never stored"],
    "raw-onboarding.png",
)
screenshot(
    3,
    "Saved answers",
    "Repeated questions,\nanswered once.",
    "Save your own screening answers and reuse them on supported application pages.",
    ["Unlimited saved answers with Pro", "3 saved answers included free", "Protected legal fields stay manual"],
    "raw-answers.png",
)


def promo_tile() -> None:
    image = background(440, 280)
    brand_lockup(image, 28, 30, 58, 35)
    draw = ImageDraw.Draw(image)
    draw.text((28, 118), "Private job-application autofill", font=sans(20, True), fill=(241, 246, 251))
    draw.text((28, 151), "Encrypted local vault", font=sans(15), fill=(145, 166, 186))
    draw.rounded_rectangle((28, 206, 280, 250), 22, fill=(22, 37, 26, 255), outline=(200, 245, 109, 150))
    draw.text((45, 218), "Review-first · No auto-submit", font=sans(13, True), fill=(200, 245, 109))
    image.convert("RGB").save(OUT / "promo-small-440x280.png", "PNG", optimize=True)


def marquee() -> None:
    image = background(1400, 560)
    brand_lockup(image, 100, 82, 120, 90)
    draw = ImageDraw.Draw(image)
    draw.text(
        (100, 254),
        "Private job-application autofill",
        font=display(58),
        fill=(241, 246, 251),
    )
    y = draw_wrapped(
        draw,
        "An encrypted local vault. A review-first fill studio. No account, no cloud sync, no automatic submission.",
        (102, 350),
        sans(25),
        (145, 166, 186),
        960,
        36,
    )
    labels = ["Local vault", "Review-first", "No auto-submit"]
    x = 102
    for label in labels:
        width = int(draw.textlength(label, font=sans(17, True))) + 34
        draw.rounded_rectangle((x, y + 26, x + width, y + 64), 19, fill=(22, 37, 26, 255), outline=(200, 245, 109, 150))
        draw.text((x + 17, y + 35), label, font=sans(17, True), fill=(200, 245, 109))
        x += width + 12
    image.convert("RGB").save(OUT / "promo-marquee-1400x560.png", "PNG", optimize=True)


promo_tile()
marquee()
Image.open(ICON).convert("RGBA").save(OUT / "store-icon-128.png", "PNG", optimize=True)

for name in sorted(path.name for path in OUT.glob("*.png")):
    path = OUT / name
    with Image.open(path) as image:
        print(f"{name}: {image.width}x{image.height} {path.stat().st_size} bytes")
