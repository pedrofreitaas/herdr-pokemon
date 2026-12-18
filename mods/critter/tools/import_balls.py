#!/usr/bin/env python3
"""Brings the balls of balls.json into this mod: python3 tools/import_balls.py
Each becomes balls/<id>.png, a strip with the ball turned a bit more in each column (GPUI can't rotate
an image). Turned after being enlarged, so the pixels stay big and square."""
import json, math, os
from pathlib import Path
from import_sprites import MOD, read_png, write_png

BASE = Path(os.environ.get("CRITTER_SOURCES", Path.home() / "Projects/pokemon-assets")) / "balls"
TURNS, K, ART = 16, 2, 20  # main.js has the same TURNS; screen px per art px; art px of a column

(MOD / "balls").mkdir(exist_ok=True)
for ball in json.loads((MOD / "balls.json").read_text())["balls"]:
    rows = read_png(BASE / ball["from"])
    edge, side, none = (len(rows) - ART) / 2, ART * K, b"\0\0\0\0"
    def at(turn, x, y):
        a, dx, dy = 2 * math.pi * turn / TURNS, x + 0.5 - side / 2, y + 0.5 - side / 2
        u = (dx * math.cos(a) + dy * math.sin(a) + side / 2) / K
        v = (dy * math.cos(a) - dx * math.sin(a) + side / 2) / K
        return rows[int(v + edge)][int(u + edge)] if 0 <= u < ART and 0 <= v < ART else none
    write_png(MOD / "balls" / f"{ball['id']}.png",
              [[at(t, x, y) for t in range(TURNS) for x in range(side)] for y in range(side)], 1)
    print(ball["id"])
