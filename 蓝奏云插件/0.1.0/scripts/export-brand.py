from hashlib import sha256
from pathlib import Path
import json

from PIL import Image, ImageDraw

root = Path(__file__).resolve().parents[1]
reference = root.parents[1] / "故事中控台" / "0.8.0" / "lib" / "assets" / "mascot.png"
mascot = Image.open(reference).convert("RGBA")
mascot = mascot.crop(mascot.getbbox())
mascot.thumbnail((540, 550), Image.Resampling.LANCZOS)

master = Image.new("RGBA", (1024, 1024))
cloud = Image.new("L", master.size)
draw = ImageDraw.Draw(cloud)
draw.ellipse((101, 303, 513, 715), fill=255)
draw.ellipse((257, 131, 749, 623), fill=255)
draw.ellipse((572, 283, 916, 627), fill=255)
draw.rounded_rectangle((103, 395, 917, 714), radius=158, fill=255)
gradient = Image.new("RGBA", master.size)
gradient_draw = ImageDraw.Draw(gradient)
for y in range(1024):
    mix = min(1, max(0, (y - 130) / 590))
    color = tuple(round(a + (b - a) * mix) for a, b in zip((77, 192, 243), (44, 108, 220)))
    gradient_draw.line((0, y, 1024, y), fill=color + (255,))
gradient.putalpha(cloud)
master.alpha_composite(gradient)

draw = ImageDraw.Draw(master)
draw.rounded_rectangle((222, 369, 441, 510), radius=35, fill=(179, 225, 252, 255))
draw.rounded_rectangle((222, 418, 637, 630), radius=39, fill=(229, 246, 255, 255))
draw.rounded_rectangle((266, 475, 579, 508), radius=16, fill=(158, 205, 245, 255))
master.alpha_composite(mascot, (1004 - mascot.width, 1007 - mascot.height))

(root / "assets").mkdir(exist_ok=True)
(root / "lib/assets").mkdir(exist_ok=True)
master.save(root / "assets/logo-master.png", optimize=True)
for name, size in [("icon", 256), ("logo", 512)]:
    master.resize((size, size), Image.Resampling.LANCZOS).save(root / f"lib/assets/{name}.png", optimize=True)
files = {}
for name in ["assets/logo-master.png", "lib/assets/icon.png", "lib/assets/logo.png"]:
    data = (root / name).read_bytes()
    files[name] = {"bytes": len(data), "sha256": sha256(data).hexdigest()}
assert files["lib/assets/icon.png"]["bytes"] <= 256 * 1024
(root / "assets/branding.json").write_text(json.dumps({
    "generator": "Pillow cloud and folder emblem, layered with the existing Da Fei Yu art",
    "date": "2026-12-01",
    "target": "Transparent blue cloud and folder with Da Fei Yu in the lower-right",
    "reference": "StoryDeck 0.8.0 lib/assets/mascot.png",
    "referenceSHA256": sha256(reference.read_bytes()).hexdigest(),
    "files": files
}, indent=2) + "\n", encoding="utf-8")
