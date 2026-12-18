# Assets of critter

The images and sounds are **not in git**. This file says where each one comes from and how to rebuild them.

| Folder (not in git) | Source | Version | License |
| --- | --- | --- | --- |
| `sprites/` (147 MB, 975 Pokémon) | [PMDCollab/SpriteCollab](https://github.com/PMDCollab/SpriteCollab), folder `sprite/`; gallery at [sprites.pmdcollab.org](https://sprites.pmdcollab.org) | `f37ef016e09a105c707639e6b1f3884b7d4b70c2` | see its `LICENSE.md` (fan art is CC BY-NC 4.0); artists are kept in `sprites/<id>/credits.txt` |
| tables behind `pokedex.json` (652 KB) | [PokeAPI/pokeapi](https://github.com/PokeAPI/pokeapi), folder `data/v2/csv/` | `b5b860c21d16c158c53cf5a26bc576fac17ea1e9` | BSD 3-Clause, in its `LICENSE.md` |
| `balls/` (36 KB) | [PokeAPI/sprites](https://github.com/PokeAPI/sprites/tree/d7b009d97244ac1454f6ef44ed808ad5b9f8edab/sprites/items), folder `sprites/items/` | `d7b009d97244ac1454f6ef44ed808ad5b9f8edab` | see the repository |
| `effects/` (4.4 MB) | [patch-gg/pixelfx](https://github.com/patch-gg/pixelfx) | `a84159688af3ca37a4be05a0d422b94451b2e24e` | MIT |
| `emotes/` (80 KB) | [Emotes Pack](https://opengameart.org/content/emotes-pack) by Kenney (kenney.nl), folder `PNG/Pixel/Style 2/` | `kenney_emotesPack.zip`, SHA-256 `96ab3f2c92d7acd860942efca1c9f1295184b11d3db5c79c28da82036e496526` | CC0 |
| `sounds/` (96 KB) | our own compositions, in `tools/sounds/` (those are in git) | | same as this repository |

Pokémon and the balls belong to Nintendo, Creatures and Game Freak.

## Which files

- **Pokémon:** all in `pokedex.json`. `number` is the folder in the source (6 is `sprite/0006/`). They are the 975 with both `Walk` and `Idle` animations; the other 50 have no drawings there yet. `tools/make_dex.py` rebuilds the list. `activities.json` says which animations are read (`from`) and what changes for a single Pokémon (`instead`).
- **Tables:** `pokemon.csv`, `pokemon_species.csv`, `pokemon_species_names.csv`, `pokemon_stats.csv` and `pokemon_evolution.csv`.
- **Balls:** `poke-ball.png`, `great-ball.png`, `ultra-ball.png` and `master-ball.png`.
- **Effects:** `spawn/poof`, `holy/sunburst`, `explosions/implosion`, `explosions/firework-burst`, `arcane/mana-burst` and `pickups/collect-burst`. Evolution uses `holy/sunburst` and `arcane/mana-burst` in other colors. Colors and crops are in `tools/import_effects.mjs`.
- **Balloons:** `emote_<name>.png`, named as in `emotes` of `reactions.json`. `food` (the apple) is drawn by `tools/import_emotes.py` on the empty balloon, `emote__.png`.

## Build them

You need `git`, `curl`, `unzip`, `python3` and `node`. Pick any folder for the sources (the scripts read these two variables):

```sh
export CRITTER_SOURCES=~/critter-sources PIXELFX=~/critter-sources/pixelfx
mkdir -p "$CRITTER_SOURCES"/{balls,pokeapi}
cd "$CRITTER_SOURCES"

# Pokémon: only the files of that version, without the history
git init SpriteCollab
git -C SpriteCollab fetch --depth 1 https://github.com/PMDCollab/SpriteCollab.git f37ef016e09a105c707639e6b1f3884b7d4b70c2
git -C SpriteCollab checkout FETCH_HEAD

# Balls
for b in poke great ultra master; do
  curl -sfo balls/$b-ball.png https://raw.githubusercontent.com/PokeAPI/sprites/d7b009d97244ac1454f6ef44ed808ad5b9f8edab/sprites/items/$b-ball.png
done

# Balloons
curl -sfo emotes.zip https://opengameart.org/sites/default/files/kenney_emotesPack.zip
unzip -q emotes.zip -d kenney-emotes

# Effects
git clone https://github.com/patch-gg/pixelfx "$PIXELFX"
git -C "$PIXELFX" checkout a84159688af3ca37a4be05a0d422b94451b2e24e
```

Then build the folders of the mod (the sprites take about 10 minutes):

```sh
cd ~/.config/herdr-app/mods/critter
python3 tools/import_sprites.py
python3 tools/import_balls.py
python3 tools/import_emotes.py
node tools/import_effects.mjs
```

### Optional: the Pokédex tables

`pokedex.json` is already in git. You only need these to rebuild it with `python3 tools/make_dex.py`:

```sh
cd "$CRITTER_SOURCES"
for t in pokemon pokemon_species pokemon_species_names pokemon_stats pokemon_evolution; do
  curl -sfo pokeapi/$t.csv https://raw.githubusercontent.com/PokeAPI/pokeapi/b5b860c21d16c158c53cf5a26bc576fac17ea1e9/data/v2/csv/$t.csv
done
```

### Optional: the sounds

Without `sounds/` the mod is silent. The compositions in `tools/sounds/` are [Strudel](https://strudel.cc) code: paste one there to hear it. The mod plays these MP3 files, one per composition: `throw`, `suck`, `bounce`, `rock`, `escape`, `caught`, `caught-special` and `out`. `tools/render_sounds.sh` is how ours are made; it needs a command-line renderer that is not published.
