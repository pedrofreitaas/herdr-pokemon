#!/usr/bin/env python3
"""Writes the creatures of pokedex.json: python3 tools/make_dex.py, then tools/import_sprites.py
Everyone with a walk and an idle in the SpriteCollab copy, with the facts of the PokeAPI tables. Who is already in
pokedex.json keeps its name, rarity and zoom: to change one, edit it there.
  number: its folder in the base. zoom: screen px per art px, at app zoom 1.5, from its real height and weight.
  stage: 1, 2 or 3, its place in the chain. evolves: who it can become, one of them at random. An evolution only
  another form of it has (Corsola of Galar) is left out, and one with no drawings is skipped over."""
import csv, json, os
from collections import Counter, defaultdict
from multiprocessing import Pool
from pathlib import Path
from import_sprites import BASE, MOD, ZOOM, bounds, load, write_dex

TABLES = Path(os.environ.get("CRITTER_SOURCES", Path.home() / "Projects/pokemon-assets")) / "pokeapi"
ENGLISH, BIGGEST = "9", 115
table = lambda name: list(csv.DictReader((TABLES / f"{name}.csv").open()))

species = {int(r["id"]): r for r in table("pokemon_species")}
body = {int(r["species_id"]): r for r in table("pokemon") if r["is_default"] == "1"}
names = {int(r["pokemon_species_id"]): r["name"] for r in table("pokemon_species_names") if r["local_language_id"] == ENGLISH}
total = Counter()
for r in table("pokemon_stats"): total[int(r["pokemon_id"])] += int(r["base_stat"])
parent = {i: int(r["evolves_from_species_id"]) for i, r in species.items() if r["evolves_from_species_id"]}
usual = lambda form: not form or int(form) < 10000  # the other forms are numbered from there
open_to = {int(r["evolved_species_id"]) for r in table("pokemon_evolution")
           if usual(r["required_pokemon_form_id"]) and usual(r["evolved_pokemon_form_id"])}
children = defaultdict(list)
for i, up in parent.items():
    if i in open_to: children[up].append(i)
final = set(species) - set(parent.values())

def stage(i): return 1 + stage(parent[i]) if i in parent else 1

def rarity(i):
    r, rate, stats, last = species[i], int(species[i]["capture_rate"]), total[int(body[i]["id"])], i in final
    if "1" in (r["is_legendary"], r["is_mythical"]): return "legendary"
    if stats == 600 and stage(i) == 3 and last: return "pseudo-legendary"
    if rate <= 30 or last and (stats >= 520 and rate <= 90 or stage(i) == 3 and stats >= 500 and rate <= 75): return "rare"
    if rate >= 120 and (stage(i) == 1 or not last and stats < 300): return "common"
    return "uncommon"

def drawn(i):
    src = BASE / f"{i:04d}"
    return (src / "AnimData.xml").exists() and all(load(src, {"from": name}) for name in ("Walk", "Idle"))

def zoom(i):
    rows, w, h, times, _ = load(BASE / f"{i:04d}", {"from": "Walk"})
    x0, y0, x1, y1 = bounds(rows, w, h, [(r, c) for r in range(len(rows) // h) for c in range(len(times))])
    size, tall, heavy = max(x1 - x0, y1 - y0), int(body[i]["height"]) / 10, int(body[i]["weight"]) / 10
    aim = 45 * (tall * (heavy / 10) ** (1 / 3)) ** 0.3  # a giant is bigger, but not to scale
    k = min((2, 3), key=lambda k: max(size * k / ZOOM / aim, aim / (size * k / ZOOM)))
    return k if size * k / ZOOM <= BIGGEST else 2

def facts(i): return (i, zoom(i)) if drawn(i) else None

if __name__ == "__main__":
    with Pool() as pool: zooms = dict(filter(None, pool.map(facts, species)))
    def next_of(i): return [n for child in children[i] for n in ([child] if child in zooms else next_of(child))]
    dex = json.loads((MOD / "pokedex.json").read_text())
    known, ids = {p["id"]: p for p in dex["pokemon"]}, {i: species[i]["identifier"] for i in zooms}
    made = []
    for i in sorted(zooms):
        old = known.pop(ids[i], {})
        made.append({"id": ids[i], "number": i, "name": old.get("name", names[i]), "rarity": old.get("rarity", rarity(i)),
                     "zoom": old.get("zoom", zooms[i]), "stage": stage(i), "evolves": [ids[n] for n in next_of(i)],
                     "asset": f"sprites/{ids[i]}"})
    write_dex({**dex, "pokemon": made + list(known.values())})  # someone of your own stays, at the end
    print(len(made), Counter(p["rarity"] for p in made), sum(bool(p["evolves"]) for p in made), "evolve; left out:",
          " ".join(species[i]["identifier"] for i in species if i not in zooms))
