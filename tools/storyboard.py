"""Tiles storyboard frames into one sheet, each with its label underneath.

stdin: {"frames": [{"file": str, "label": str}, ...], "out": str, "cols": int}
"""
import json
import sys

from PIL import Image, ImageDraw, ImageFont

FONTS = ["/System/Library/Fonts/Supplemental/Arial Unicode.ttf", "/System/Library/Fonts/Supplemental/Arial.ttf"]


def font(size):
    for path in FONTS:
        try:
            return ImageFont.truetype(path, size)
        except OSError:
            continue
    return ImageFont.load_default()


def main(req):
    frames = [(Image.open(f["file"]).convert("RGB"), f["label"]) for f in req["frames"]]
    if not frames:
        return
    cols = max(1, min(req.get("cols", 6), len(frames)))
    w, h = frames[0][0].size
    pad, caption = 8, 30
    rows = (len(frames) + cols - 1) // cols
    sheet = Image.new("RGB", (pad + cols * (w + pad), pad + rows * (h + caption + pad)), "white")
    draw = ImageDraw.Draw(sheet)
    text = font(15)
    for i, (img, label) in enumerate(frames):
        x = pad + (i % cols) * (w + pad)
        y = pad + (i // cols) * (h + caption + pad)
        sheet.paste(img.resize((w, h)), (x, y))
        draw.text((x + 4, y + h + 6), label, fill=(15, 20, 35), font=text)
    sheet.save(req["out"], quality=88)


if __name__ == "__main__":
    main(json.load(sys.stdin))
