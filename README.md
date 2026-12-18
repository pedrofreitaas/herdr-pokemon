<div align="center">

# Pokémon Glass

**A layout for the [Herdr](https://herdr.dev) desktop app: frosted glass, Dracula colors and Pokémon roaming the screen.**

![Herdr](https://img.shields.io/badge/herdr--app-0.1.21-bd93f9?style=for-the-badge&labelColor=282a36)
![Theme](https://img.shields.io/badge/theme-dracula-ff79c6?style=for-the-badge&labelColor=282a36)
![Pokémon](https://img.shields.io/badge/pok%C3%A9mon-975-f1fa8c?style=for-the-badge&labelColor=282a36)
![License](https://img.shields.io/badge/license-apache%202.0-8be9fd?style=for-the-badge&labelColor=282a36)

[Pokémon](#pokémon) · [What's inside](#whats-inside) · [Install](#install) · [Credits](#credits)

<img src="docs/img/hero.png" alt="Herdr window with forty Pokémon walking and reacting on top of the terminal" width="100%">

<sub>Forty fan favorites at once. The text in the terminal is made up.</sub>

</div>

## Pokémon

The [`critter`](mods/critter) mod lets Pokémon loose on top of the app while you work. They come in from the edges, wander, sleep, eat, dance and leave. You can drag any of them with the mouse.

<table>
  <tr>
    <td width="50%" valign="top">
      <img src="docs/img/reactions.gif" alt="Pikachu, Psyduck, Eevee and Snorlax with reaction balloons" width="100%">
      <h3>Reactions</h3>
      Eleven feelings, from happy to dizzy, each with a balloon and an animation. They react on their own, when you grab or drop them, and when they meet.
    </td>
    <td width="50%" valign="top">
      <img src="docs/img/fight.gif" alt="Lucario and Blaziken fighting" width="100%">
      <h3>Fights</h3>
      Two that cross paths may ignore each other, chat or fight, up close or from afar. The loser runs away.
    </td>
  </tr>
  <tr>
    <td width="50%" valign="top">
      <img src="docs/img/evolution.gif" alt="Charmeleon evolving into Charizard" width="100%">
      <h3>Evolution</h3>
      Fifteen minutes out of its ball and it evolves. The next evolution takes five more. Party members stay in the party, already evolved.
    </td>
    <td width="50%" valign="top">
      <img src="docs/img/catch.gif" alt="Mewtwo caught with a Master Ball" width="100%">
      <h3>Catching</h3>
      Pick a ball, aim and throw. The odds depend on the ball and the rarity, and the rarest ones get a special effect.
    </td>
  </tr>
</table>

### Bag, party and visits

All three menus open from buttons in the tab bar. The mod's interface is in Brazilian Portuguese.

<table>
  <tr>
    <th>Bag</th>
    <th>Party</th>
    <th>Visits</th>
  </tr>
  <tr>
    <td align="center" valign="top"><img src="docs/img/bag.png" alt="Bag menu with the four balls" width="220"></td>
    <td align="center" valign="top"><img src="docs/img/party.png" alt="Party menu with sixteen Pokémon" width="320"></td>
    <td align="center" valign="top"><img src="docs/img/spawns.png" alt="Menu that multiplies how often Pokémon visit" width="250"></td>
  </tr>
  <tr>
    <td valign="top">Every day brings 20 Poké, 10 Great and 6 Ultra Balls. Master Balls come one a week. Party members that are out sometimes find an extra ball.</td>
    <td valign="top">Everyone you caught, newest first, in pages. Search by name, number, rarity (in Portuguese) or ball. One click lets a Pokémon out of its ball.</td>
    <td valign="top">Multiplies how often they visit, from 1× to 100× or any number you type. The same Pokémon is almost never on screen twice.</td>
  </tr>
</table>

<details>
<summary><b>Rarities and catch rates</b></summary>
<br>

| Rarity | Visits per 50 h with the app open (1×) | Poké | Great | Ultra | Master |
| --- | ---: | ---: | ---: | ---: | ---: |
| Common | 140 | 80% | 90% | 95% | 100% |
| Uncommon | 50 | 60% | 75% | 85% | 100% |
| Rare | 25 | 35% | 50% | 70% | 100% |
| Pseudo-legendary | 10 | 15% | 25% | 45% | 100% |
| Legendary | 1 | 5% | 10% | 20% | 100% |

The numbers live in [`pokedex.json`](mods/critter/pokedex.json) and [`balls.json`](mods/critter/balls.json). [`docs/critter.md`](docs/critter.md) explains how the mod works.

</details>

<details>
<summary><b>Commands to try things out</b></summary>
<br>

Run them all with `herdr-app do critter.<command>`.

| Command | What it does |
| --- | --- |
| `spawn`, `spawn-15`, `spawn-pikachu`, `spawn-legendary` | calls one, many, a given one or one of that rarity |
| `do-sleep`, `do-dance` | everyone who can does the activity |
| `feel-love`, `feel-angry` | everyone feels the reaction |
| `meet`, `meet-fight` | the two closest meet or fight |
| `evolve`, `evolve-charmeleon` | a wild one evolves now |
| `hit-ultra` | the ball hits the wild one in front, and none is spent |
| `find`, `find-great` | someone finds a ball (it doesn't go to the bag) |
| `times-10` | sets the multiplier |
| `bag`, `party`, `spawns` | opens the menu |
| `off`, `on`, `clear` | turns visits off or on, or clears the screen |

</details>

## What's inside

The repository has the shape of the `~/.config/herdr-app` folder, with only the files that differ from a stock install.

| Mods | |
| --- | --- |
| [`critter`](mods/critter) | the Pokémon, with bag, catching and party |
| [`pill-tabs`](mods/pill-tabs) | floating pill tabs, with the GitHub, bag, party and visits buttons |
| [`side-crab`](mods/side-crab) | sidebar with the crab that shows what each agent is up to |
| [`review`](mods/review) | right panel with PRs, diffs and files |
| [`prefix`](mods/prefix) | <kbd>Ctrl</kbd>+<kbd>B</kbd> prefix, as in the Herdr TUI |
| [`claude-mods/pokemon`](claude-mods/pokemon) | Claude Code mod: the "pokemon" button that turns `critter` on and off |

| Look and settings | |
| --- | --- |
| [`layouts/glass.json`](layouts/glass.json) | the layout in use: frosted glass |
| [`layouts/pills.json`](layouts/pills.json) | the version without glass, which `glass` is based on |
| [`themes/dracula.json`](themes/dracula.json) | theme |
| [`keys.json`](keys.json), [`settings.json`](settings.json) | my shortcuts and settings, as a reference |
| [`RECIPE.md`](RECIPE.md) | the brief to rebuild it from scratch |

## Install

You need Herdr 0.1.21 or newer, and a desktop with window blur for the glass (it was made on KDE Plasma). The review panel also needs a logged-in [`gh`](https://cli.github.com).

Ask your agent in Herdr:

```text
Read ~/.config/herdr-app/AGENTS.md, then add the layout from github.com/pedrofreitaas/herdr-app-config.
```

Your own layout, keys and settings stay. Press <kbd>Ctrl</kbd>+<kbd>Shift</kbd>+<kbd>L</kbd> to switch between layouts.

> [!IMPORTANT]
> The Pokémon images are not in this repository, because they belong to others. Building them is a separate step, about 10 minutes plus the download. Without it you get the layout, with no Pokémon.

> [!NOTE]
> `review` and `side-crab` run `git` in your folders, only to read. `review` also reads GitHub through `gh`. `critter` runs no programs and uses no network.

<details>
<summary><b>By hand</b></summary>
<br>

```sh
git clone https://github.com/pedrofreitaas/herdr-app-config.git
cd herdr-app-config
cp -rn layouts themes mods claude-mods ~/.config/herdr-app/
herdr-app do layout.switch glass
```

`cp -n` keeps any file you already have with the same name. For the prefix, add `"ctrl-b": "mod.open:prefix"` under `global` in your `keys.json`. My own `keys.json` and `settings.json` are here as a reference.

</details>

<details>
<summary><b>Turning the Pokémon on</b></summary>
<br>

1. The images and sounds are not in git. Follow [`ASSETS.md`](mods/critter/ASSETS.md) to download the sources and build them.
2. Run `herdr-app do mod.open --name critter`.
3. Optional, for the "pokemon" button in Claude Code: add the full path of `~/.config/herdr-app/claude-mods/pokemon` to `CLAUDE_CODE_PLUGIN_DIRS`, under `env`, in Claude Code's `settings.json` (colon-separated).

The sprites are made for zoom 1.5, the one in `settings.json`.

</details>

<details>
<summary><b>Ctrl+B in Claude Code</b></summary>
<br>

Claude Code uses <kbd>Ctrl</kbd>+<kbd>B</kbd> too. Herdr takes it first, so press it twice to send it to the program.

</details>

## Credits

| Asset | Source |
| --- | --- |
| Pokémon | [PMDCollab/SpriteCollab](https://github.com/PMDCollab/SpriteCollab) |
| Names, rarities, evolutions and balls | [PokeAPI](https://github.com/PokeAPI) |
| Catch and evolution effects | [patch-gg/pixelfx](https://github.com/patch-gg/pixelfx) |
| Balloons | [Emotes Pack](https://opengameart.org/content/emotes-pack), by Kenney |

Exact versions and licenses are in [`ASSETS.md`](mods/critter/ASSETS.md).

The code is under [Apache 2.0](LICENSE). `side-crab`, `pill-tabs` and the layouts are modified copies of files from [herdr-app](https://github.com/herdrdev/herdr-app): see [`NOTICE`](NOTICE).

Pokémon belongs to Nintendo, Creatures and Game Freak. This is a non-commercial fan project, not affiliated with them. The sprites seen in the screenshots are by the [SpriteCollab artists](https://sprites.pmdcollab.org).
