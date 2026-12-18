#!/usr/bin/env python3
"""Brings the balloons of reactions.json into this mod: python3 tools/import_emotes.py
Each becomes emotes/<name>.png, enlarged pixel by pixel. The pack has nothing for hunger: "food" is
drawn here, on its empty balloon."""
import json, os
from pathlib import Path
from import_sprites import MOD, read_png, write_png

BASE = Path(os.environ.get("CRITTER_SOURCES", Path.home() / "Projects/pokemon-assets")) / "kenney-emotes/PNG/Pixel/Style 2"
K = 3  # screen px per art px; main.js has the size that comes out of it
FOOD = ["....bg.",
        "...bgg.",
        ".rrbrr.",
        "rwrrrrd",
        "rwrrrrd",
        "rrrrrrd",
        ".rrrrd.",
        "..r.d.."]
INK = {"r": "e83b3b", "d": "a8243a", "w": "ffb0a8", "b": "6b3e26", "g": "4caf50"}

(MOD / "emotes").mkdir(exist_ok=True)
for name in sorted({e for r in json.loads((MOD / "reactions.json").read_text())["reactions"].values() for e in r["emotes"]}):
    rows = read_png(BASE / f"emote_{'_' if name == 'food' else name}.png")
    if name == "food":
        for y, line in enumerate(FOOD):
            for x, ink in enumerate(line):
                if ink in INK: rows[y + 3][x + 5] = bytes.fromhex(INK[ink]) + b"\xff"
    write_png(MOD / "emotes" / f"{name}.png", rows, K)
    print(name)
