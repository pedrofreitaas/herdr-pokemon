#!/usr/bin/env python3
"""Brings creatures from the SpriteCollab copy into this mod: python3 tools/import_sprites.py charizard ...
No name means all of pokedex.json, which says the folder (`number`) and how much to enlarge (`zoom`) and is made by
tools/make_dex.py. activities.json says which animations to look for; the ones
a creature doesn't have are skipped. Writes sprites/<id>/<activity>-<direction>.png (a column per distinct
frame, cropped, enlarged pixel by pixel), glow.png (standing, facing you, all white: for evolving), sheet.json (what main.js needs) and credits.txt."""
import json, os, struct, sys, zlib
from multiprocessing import Pool
import xml.etree.ElementTree as ET
from pathlib import Path

MOD = Path(__file__).resolve().parent.parent
BASE = Path(os.environ.get("CRITTER_SOURCES", Path.home() / "Projects/pokemon-assets")) / "SpriteCollab/sprite"
ZOOM = 1.5      # the app zoom the pixels are sized for: there, one art pixel is a whole number of screen pixels
TICK = 1000 / 60

def read_png(path):
    """RGBA rows of an 8-bit RGB(A) or an indexed PNG."""
    data, at, idat, pal, trans = path.read_bytes(), 8, b"", b"", b""
    while at < len(data):
        n, kind = struct.unpack(">I4s", data[at:at + 8]); body = data[at + 8:at + 8 + n]; at += 12 + n
        if kind == b"IHDR": w, h, depth, color, _, _, lace = struct.unpack(">IIBBBBB", body)
        elif kind == b"PLTE": pal = body
        elif kind == b"tRNS": trans = body
        elif kind == b"IDAT": idat += body
        elif kind == b"IEND": break  # some have bytes after the end
    if lace or color not in (2, 3, 6) or (color != 3 and depth != 8): sys.exit(f"{path}: PNG kind not handled")
    bits = depth * {2: 3, 3: 1, 6: 4}[color]; step, line = max(1, bits // 8), (w * bits + 7) // 8
    raw, prev, rows = zlib.decompress(idat), bytearray(line), []
    for y in range(h):
        f, cur = raw[y * (line + 1)], bytearray(raw[y * (line + 1) + 1:(y + 1) * (line + 1)])
        for i in range(line if f else 0):
            a = cur[i - step] if i >= step else 0; b = prev[i]; c = prev[i - step] if i >= step else 0
            p = a + b - c
            paeth = min((abs(p - a), 0, a), (abs(p - b), 1, b), (abs(p - c), 2, c))[2]
            cur[i] = (cur[i] + (0, a, b, (a + b) // 2, paeth)[f]) & 255
        prev = cur
        if color == 6: rows.append([bytes(cur[x:x + 4]) for x in range(0, line, 4)])
        elif color == 2: rows.append([bytes(cur[x:x + 3]) + b"\xff" for x in range(0, line, 3)])
        else:
            idx = [cur[x * depth // 8] >> (8 - depth - x * depth % 8) & (1 << depth) - 1 for x in range(w)]
            rows.append([pal[i * 3:i * 3 + 3] + (trans[i:i + 1] or b"\xff") for i in idx])
    return rows

def write_png(path, rows, k):
    w, h = len(rows[0]) * k, len(rows) * k
    raw = b"".join((b"\0" + b"".join(p * k for p in row)) * k for row in rows)
    chunk = lambda kind, body: struct.pack(">I", len(body)) + kind + body + struct.pack(">I", zlib.crc32(kind + body))
    path.write_bytes(b"\x89PNG\r\n\x1a\n" + chunk(b"IHDR", struct.pack(">IIBBBBB", w, h, 8, 6, 0, 0, 0))
                     + chunk(b"IDAT", zlib.compress(raw, 9)) + chunk(b"IEND", b""))

def bounds(rows, fw, fh, cells):
    """The drawing inside the given (row, column) frames, measured from the middle of the frame."""
    at = [(x - fw / 2, y - fh / 2) for r, c in cells for y in range(fh) for x in range(fw)
          if rows[r * fh + y][c * fw + x][3]]
    xs, ys = [x for x, _ in at], [y for _, y in at]
    return min(xs), min(ys), max(xs) + 1, max(ys) + 1

def anims_of(src):
    return {a.findtext("Name"): a for a in ET.parse(src / "AnimData.xml").iter("Anim")}

def load(src, how):
    """The animation's rows, frame size and durations; None when this creature doesn't have it.
    `how`, from activities.json: `from`, and for one creature alone also `form` (the folder of another
    form), `colors` (old: new) and `frames` (the only ones to keep)."""
    src = src / how.get("form", "")
    anims, name = anims_of(src), how["from"]
    while name in anims and anims[name].findtext("CopyOf"): name = anims[name].findtext("CopyOf")
    if name not in anims or not (src / f"{name}-Anim.png").exists(): return None
    a, rows = anims[name], read_png(src / f"{name}-Anim.png")
    w, h, times = int(a.findtext("FrameWidth")), int(a.findtext("FrameHeight")), [int(d.text) for d in a.findall("Durations/Duration")]
    if "colors" in how:
        new = {bytes.fromhex(k): bytes.fromhex(v) for k, v in how["colors"].items()}
        rows = [[new.get(p[:3], p[:3]) + p[3:] for p in row] for row in rows]
    if "frames" in how:
        rows = [[p for x in how["frames"] for p in row[x * w:x * w + w]] for row in rows]
        times = [times[x] for x in how["frames"]]
    hit = a.findtext("HitFrame")  # of a blow: the frame in which it lands
    return rows, w, h, times, None if hit is None or "frames" in how else round(sum(times[:int(hit)]) * TICK)

def bring(name, number, k):
    src, out = BASE / number, MOD / "sprites" / name
    found, forms = {}, {""}
    for key, how in {**ACTS["moves"], **ACTS["rests"]}.items():
        how = ACTS["instead"].get(name, {}).get(key, how)
        anim = load(src, how)
        if anim: found[key] = anim; forms.add(how.get("form", ""))
    walk, fw, fh, times, _ = found["walk"]
    x0, y0, x1, y1 = bounds(walk, fw, fh, [(r, c) for r in range(8) for c in range(len(times))])
    idle, iw, ih, *_ = found["idle"]
    a, b, c, d = bounds(idle, iw, ih, [(0, 0)])
    px, total = k / ZOOM, 0
    out.mkdir(parents=True, exist_ok=True)
    for old in out.glob("*.png"): old.unlink()
    sheet = {"body": [round(v * px, 2) for v in (x0, y0, x1 - x0, y1 - y0)],  # drawing, from the frame's middle
             "held": [round((a + c) / 2 * px, 2), round((b + d) / 2 * px, 2)],  # middle of the one facing you
             "acts": {}}
    for key, (rows, w, h, t, hit) in found.items():
        ways = len(rows) // h
        l, u, r, v = (int(n + half) for n, half in zip(
            bounds(rows, w, h, [(y, x) for y in range(ways) for x in range(len(t))]), (w / 2, h / 2) * 2))
        # Many animations repeat frames: each distinct one is kept once and `order` says when it shows.
        cells = [b"".join(b"".join(row[x * w:x * w + w]) for row in rows) for x in range(len(t))]
        kept = list(dict.fromkeys(cells)); first = [cells.index(cell) for cell in kept]
        for way in range(ways):
            write_png(out / f"{key}-{way}.png", [[q for x in first for q in row[x * w + l:x * w + r]]
                                                 for row in rows[way * h + u:way * h + v]], k)
        total += (r - l) * (v - u) * len(kept) * k * k * ways * 4
        sheet["acts"][key] = {"x": round((l - w / 2) * px, 2), "y": round((u - h / 2) * px, 2),
                              "w": round((r - l) * px, 2), "h": round((v - u) * px, 2), "ways": ways, "frames": len(kept),
                              "order": [kept.index(cell) for cell in cells], "ms": [round(n * TICK) for n in t],
                              **({} if hit is None else {"hit": hit})}
    a = sheet["acts"]["idle"]
    l, u, w, h = (round(n / px) for n in (a["x"] + iw / 2 * px, a["y"] + ih / 2 * px, a["w"], a["h"]))
    write_png(out / "glow.png", [[b"\xff\xff\xff" + p[3:] for p in row[l:l + w]] for row in idle[u:u + h]], k)
    (out / "sheet.json").write_text(json.dumps(sheet) + "\n")
    (out / "credits.txt").write_bytes(b"".join((src / form / "credits.txt").read_bytes() for form in sorted(forms)))
    print(f"{name}: {k} screen px per art px, drawing {sheet['body'][2]:.0f}x{sheet['body'][3]:.0f}, "
          f"{total / 1e6:.1f} MB if all of it is shown: {' '.join(found)}", flush=True)

ACTS = json.loads((MOD / "activities.json").read_text())

def write_dex(dex):
    """One creature per line."""
    lines = ",\n".join("    " + json.dumps(p, ensure_ascii=False) for p in dex["pokemon"])
    (MOD / "pokedex.json").write_text(json.dumps({**dex, "pokemon": []}, indent=2, ensure_ascii=False)
                                      .replace('"pokemon": []', f'"pokemon": [\n{lines}\n  ]') + "\n")

if __name__ == "__main__":
    dex = {p["id"]: p for p in json.loads((MOD / "pokedex.json").read_text())["pokemon"]}
    names = sys.argv[1:] or [name for name, p in dex.items() if "number" in p]
    with Pool() as pool: pool.starmap(bring, [(name, f"{dex[name]['number']:04d}", dex[name]["zoom"]) for name in names], 4)
