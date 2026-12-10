from hashlib import sha256
from pathlib import Path
import json

from PIL import Image

root = Path(__file__).resolve().parents[1]
master_path = root / "assets" / "logo-master.png"
master = Image.open(master_path).convert("RGBA")
assert master.size == (1024, 1024), f"Expected 1024x1024 master, got {master.size}"

(root / "lib/assets").mkdir(exist_ok=True)
for name, size in [("icon", 256), ("logo", 512)]:
    master.resize((size, size), Image.Resampling.LANCZOS).save(
        root / f"lib/assets/{name}.png", format="PNG", optimize=True
    )

files = {}
for name in ["assets/logo-master.png", "lib/assets/icon.png", "lib/assets/logo.png"]:
    data = (root / name).read_bytes()
    files[name] = {"bytes": len(data), "sha256": sha256(data).hexdigest()}

assert files["lib/assets/icon.png"]["bytes"] <= 256 * 1024, "icon.png exceeds 256KiB"

(root / "assets/branding.json").write_text(
    json.dumps(
        {
            "generator": "Redesigned cel-shaded glossy purification shield emblem with lower-right peeking Da Fei Yu, matted to transparent RGBA and exported with Lanczos resize",
            "date": "2026-12-10",
            "target": "Glossy cyan-cobalt security purification shield with glowing lightning spark and prominent lower-right Da Fei Yu mascot on transparent background",
            "reference": "dafeiyu-character-reference.png + Api-Switcher 2.3.4 lib/assets/logo.png + Top-Directive 1.1.2 lib/assets/logo.png",
            "referenceSHA256": "86152882fbeb706905fedb79d4b5ac6edddacb36f6a0ca6e3aca61715c5022cd",
            "files": files,
        },
        indent=2,
    )
    + "\n",
    encoding="utf-8",
)
print(json.dumps(files, indent=2))
