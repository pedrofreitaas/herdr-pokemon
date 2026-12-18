# How critter works

Notes for whoever wants to change the [`critter`](../mods/critter) mod. Saving any file in its folder reloads it: party members go back into their balls and wild ones vanish. Check it with `herdr-app check mods/critter`.

## Files

| File | What it does |
| --- | --- |
| `main.js` | the view: drawing, timers, menus, commands |
| `life.js` | the state machine of one Pokémon (`enter`, `walk` or `idle`, `leave`, `dead`), with no drawing |
| `pokedex.json`, `dex.js` | who exists, how often each rarity visits, evolution times; reads, validates and draws lots |
| `activities.json` | ties each source animation (`from`) to a way of moving (`moves`) or resting (`rests`), with its weight |
| `reactions.json`, `feel.js` | balloons (`emotes`) and animations (`acts`) of each feeling, and when they come |
| `meetings.json`, `meet.js` | what happens when two get close: ignore, react, chain or fight |
| `balls.json`, `bag.js` | balls, daily supply, catch rates, balls found by the party |
| `throw.js`, `catch.js` | the throw (force, friction, hit) and the catch ritual |
| `evolve.js` | when one evolves, into whom, and how it looks |
| `party.js` | pages and search of the party menu |
| `tools/` | builds the assets: see [`ASSETS.md`](../mods/critter/ASSETS.md) |

## Good to know

- **Visits** only count while the app is open (`open_hours_per_week`). The multiplier scales the whole `rarities` table, so the shares stay the same. At most 100 are on screen (`MOST`).
- **No doubles:** the draw skips whoever is on screen, and only repeats when nobody else of that rarity is left.
- **Evolution** counts the time out of the ball (`minutes` for the first, `more` for each next stage), added up between outings. Wild ones follow the same rule.
- **Meetings:** `reach`, `quiet`, `gaps` and `slant` set how near, how often and how far apart. `kinds` weighs each outcome. Fights are only for show.
- **Reactions:** `chance` per moment, and `quiet` seconds before the same one reacts again.
- **Balls:** a throw always spends one. Days with the app closed also count for the supply. `found` is how many of a ball one party member finds per hour, and `finders` the most that count at once.
- **Saved state** is in Herdr's `shared.json`: `critter.party`, `critter.balls`, `critter.times` and `critter.off`.
- **Cost:** 15 on screen use about 40% of a CPU core more than none. With 100, about 55%, and some 220 MB of video memory, nearly all given back on `critter.clear`.

## Quirks of drawing over the app

- The mod is a 2 px window in the top left corner plus a 1 px `Popup`, with the creatures hanging out of it: only a `Popup` can paint outside a mod's block. One as big as the window may block terminal scrolling.
- That layer doesn't start at 0,0. The offset (`STAGE_X`, `STAGE_Y`) was measured at zoom 1.5, and the sprites are enlarged for that zoom too. At other zooms they may look blurry or sit off the cursor.
- `image()` only finds the app folder's files by relative path, and GPUI can't rotate images.
- The `left` and `top` transitions must exist from the first frame, or the creature jumps straight to where it is going.
- `playSound` only takes MP3.
