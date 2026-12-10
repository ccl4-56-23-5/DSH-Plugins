from hashlib import sha256
from pathlib import Path
import json
import math

from PIL import Image, ImageDraw

root = Path(__file__).resolve().parents[1]
reference = root.parents[1] / "故事中控台" / "0.8.0" / "lib" / "assets" / "mascot.png"
mascot = Image.open(reference).convert("RGBA")
mascot = mascot.crop(mascot.getbbox())
mascot.thumbnail((540, 550), Image.Resampling.LANCZOS)

master = Image.new("RGBA", (1024, 1024), (0, 0, 0, 0))

# Outer security-shield emblem (transparent background, no solid backdrop box)
shield_pts = [
    (460, 88),
    (790, 198),
    (768, 520),
    (680, 735),
    (460, 888),
    (240, 735),
    (152, 520),
    (130, 198),
]
mask = Image.new("L", master.size, 0)
ImageDraw.Draw(mask).polygon(shield_pts, fill=255)

grad = Image.new("RGBA", master.size, (0, 0, 0, 0))
gdraw = ImageDraw.Draw(grad)
for y in range(88, 890):
    t = (y - 88) / (890 - 88)
    # Deep slate-indigo to vibrant cobalt-teal gradient
    r = round(38 + (28 - 38) * t)
    g = round(68 + (152 - 68) * t)
    b = round(148 + (214 - 148) * t)
    gdraw.line((0, y, 1024, y), fill=(r, g, b, 255))
grad.putalpha(mask)
master.alpha_composite(grad)

# Crisp inner highlight border & clean checkmark/purge spark emblem
draw = ImageDraw.Draw(master)
inner_pts = [
    (460, 134),
    (744, 228),
    (724, 506),
    (646, 696),
    (460, 832),
    (274, 696),
    (196, 506),
    (176, 228),
]
draw.polygon(inner_pts, outline=(198, 236, 255, 225), width=14)

# Clean geometric lightning/purge spark inside shield (upper-center, clear of lower-right mascot)
spark_pts = [
    (495, 235),
    (345, 485),
    (452, 485),
    (410, 675),
    (585, 415),
    (478, 415),
]
draw.polygon(spark_pts, fill=(242, 250, 255, 245))
draw.line(spark_pts + [spark_pts[0]], fill=(130, 212, 255, 255), width=6)

# Layer Da Fei Yu mascot clearly in the lower-right corner (transparent background)
master.alpha_composite(mascot, (1004 - mascot.width, 1007 - mascot.height))

(root / "assets").mkdir(exist_ok=True)
(root / "lib/assets").mkdir(exist_ok=True)
master.save(root / "assets/logo-master.png", optimize=True)
for name, size in [("icon", 256), ("logo", 512)]:
    master.resize((size, size), Image.Resampling.LANCZOS).save(
        root / f"lib/assets/{name}.png", optimize=True
    )

files = {}
for name in ["assets/logo-master.png", "lib/assets/icon.png", "lib/assets/logo.png"]:
    data = (root / name).read_bytes()
    files[name] = {"bytes": len(data), "sha256": sha256(data).hexdigest()}

assert files["lib/assets/icon.png"]["bytes"] <= 256 * 1024, "icon.png exceeds 256KiB"

(root / "assets/branding.json").write_text(
    json.dumps(
        {
            "generator": "Pillow security shield and purge spark emblem, layered with the existing Da Fei Yu art",
            "date": "2026-12-08",
            "target": "Transparent indigo-cobalt security shield and purge spark with Da Fei Yu in the lower-right",
            "reference": "StoryDeck 0.8.0 lib/assets/mascot.png",
            "referenceSHA256": sha256(reference.read_bytes()).hexdigest(),
            "files": files,
        },
        indent=2,
    )
    + "\n",
    encoding="utf-8",
)
print(json.dumps(files, indent=2))
