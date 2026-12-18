# Pokémon Glass

A see-through Herdr window in Dracula colors, with pixel Pokémon that walk over your terminals while your agents work. They react, fight, evolve and can be caught. The tabs float in one pill at the top, and Claude's crab in the sidebar shows what each agent is up to.

![Pokémon Glass](preview.png)

This file is the brief to build it from an empty folder. The files next to it are one build of it.

## What you see

- **Window:** no title bar, blurred by the desktop behind it (`window_blur`), tinted `#191a2140`. 8px of padding and 8px between panels. Every panel has radius 14 and a 1px `#f8f8f21f` border. Text is `#f8f8f2`, the accent is purple `#bd93f9`, secondary text is `#8b98c9`.
- **Sidebar** (left, 268px, 44 to 480): background `#21222c66`. Top to bottom: a 46px row with search and the fold button, the spaces, the agents, and a 32px footer with the gear. A 1px line between spaces and agents can be dragged.
  - Narrow, it becomes a rail of icons. Claude agents are drawn as a 17px crab there. The fold, machines and settings buttons stack in one column.
- **Terminals:** the rest of the window. Each pane has a 32px header, background `#282a3699` and 6px by 4px of padding. The focused one gets a `#bd93f98c` border. The terminal paints no background of its own.
- **Tab pill** (floating, top center, over the pane headers): the tabs, then `+` (pick an agent), a terminal button, the GitHub button, and minimize, maximize and close. With `critter` on, three more buttons come after GitHub: bag, party and visits.
- **Review panel** (right, 520px, 320 to 1000): hidden until asked for. It is nearly solid, since code over a wallpaper is hard to read. Four tabs: PRs, Local, Branch and Files.
- **Pokémon:** pixel art enlarged two or three times, over everything, up to 100 at once. The preview shows forty; normally they come one at a time.

## How it behaves

| Status | Tab pill | Wide sidebar | Claude in the rail |
| --- | --- | --- | --- |
| working | cyan spinner | cyan spinner | orange crab `#D97757`, turning once every 1.6 s |
| blocked | orange dot | orange "Needs you" | crab with wide eyes, orange |
| done | green check | green dot | crab with claws up, green |
| idle | hollow ring | hollow ring | crab with eyes shut |

Other agents keep their own icon in the rail, with the status mark beside it.

- **Tabs:** click to show, double-click to rename, drag onto another to move, right-click for the menu, wheel to go through them. A tab with no name of its own follows its agent's title. Tabs that don't fit fold into a count that lists them.
- **Review:** the GitHub button opens and closes it. PRs lists the open ones that are yours or wait for your review, then the rest of the repos you were active in during the last 30 days, 10 a page. Files in a diff start folded; marking one as seen opens the next. Click a line to write a note, then send the notes to the tab's agent. Keys: `j`/`k` file, Enter open or fold, Space seen, `1` to `4` tabs, Ctrl+F find, `w` wide, `r` read again, Esc back to the terminal, `q` close.
- **Prefix** (optional): Ctrl+B opens a popup and the next key acts. `h j k l` focus a pane, `c` new tab, `v` and `-` split, `z` zoom, `w` then a number goes to a space, `d` review, `r` resize, Ctrl+B again sends Ctrl+B to the program.
- **Pokémon:**
  - They enter from any edge, walk, rest, sleep or dance, and leave on their own. Any of them can be dragged. Rarer ones come less often (`rarities` in `mods/critter/pokedex.json`).
  - Eleven feelings, each with a balloon and an animation.
  - Two that get close ignore each other, chat or fight. The loser runs away.
  - 15 minutes out of the ball evolves one, and 5 more the next time.
  - Bag: pick a ball, then throw it. The odds depend on the ball and the rarity; a Master Ball never fails.
  - Party: everyone caught, newest first, with search. A click lets one out.
  - Visits: multiplies how often they come.

## Built from

- **`layouts/glass.json`:** root row → `sidebar` column (`side-crab` four times, with `part` `top`, `spaces`, `agents` and `foot`) and `work` column → a hidden `tabs` block, and `work-body` → `sheet` row with `main` (the active tab, header `sheet-pane`) and `review` (hidden). Floating block `tab-pills` (`pill-tabs`, `{ floating: true }`, top, center). Options: Glass (clear, frosted, tinted), Pane gaps, Sidebar button, Space marks, Helpers. `layouts/pills.json` is the same idea without glass, and is not needed.
- **`themes/dracula.json`:** named by the layout, so it has to be copied too.
- **`mods/side-crab`:** Herdr's `sheet-side` with the crab (`crab*.svg`). Runs `git` (read only) and `hc`.
- **`mods/pill-tabs`:** Herdr's `sheet-tabs` with the pill.
- **`mods/review`:** `git.js` reads through `git` and `gh`, `model.js` is plain logic, `main.js` draws. It reads files of your repos, talks to GitHub through `gh`, and sends notes to an agent with `hc send`. It never writes to a repo or to GitHub. "GitHub" on a PR opens the browser.
- **`mods/prefix`:** a popup, opened by a key bound to `mod.open:prefix`.
- **`mods/critter`:** a window overlay. `life.js` is the state machine of one Pokémon; the numbers live in its JSON files. It runs no program and uses no network. `docs/critter.md` explains it file by file.
- **Shared values:** `review.ask` (which tab to open on), `critter.menu`, `critter.ball`, `critter.party`, `critter.balls`, `critter.times`, `critter.off`.
- **Shipped mods used:** `sheet-pane`, `menu`, `new-menu`, `picker`, `worktree`, and icons from `workspace-chrome`, `pane`, `tabs`, `files` and `changes`.
- **Art:** not in this repository, see below.

## Install

1. Copy `layouts/glass.json`, `themes/dracula.json` and the folders `side-crab`, `pill-tabs` and `review` of `mods/`. Then `layout.switch glass`.
2. Leave `settings.json` out: it is the author's. It suggests zoom 1.5 and JetBrainsMono Nerd Font.
3. If the person wants the Ctrl+B prefix, copy `mods/prefix` and add only `"ctrl-b": "mod.open:prefix"` to their `keys.json`. Don't merge the rest of that file.
4. **The Pokémon need one more step.** Their images (147 MB built) are not in git. Tell the person, and if they agree, copy `mods/critter` and follow `mods/critter/ASSETS.md` to download and build them. Only then run `mod.open` with the name `critter`. Without this step the layout works, with no Pokémon and no bag, party or visits buttons.
5. `claude-mods/pokemon` is an extra for Claude Code: a button that turns the Pokémon on and off.

## Watch out

- Blur comes from the desktop. It was made on KDE Plasma (Wayland). Where windows can't blur, choose "Tinted" in the layout's Glass option.
- With blur, `corners` is ignored: use `radius`.
- Theme colors already carry alpha in this layout. Never add more to the end of one.
- Commands reach only mods that are shown. To open the review panel on a tab, set `review.ask` and then run `layout.show`.
- The sprites are enlarged for zoom 1.5. At other zooms they may look blurry or sit off the cursor.
- Only a popup can paint outside a mod's own block. One as big as the window may stop the terminals from scrolling, so `critter` uses a 1px one and lets the Pokémon hang out of it.
- `image()` only finds files of the app folder by relative path, and can't rotate them.
- Saving a file of `mods/critter` reloads it: the party goes back in and wild ones vanish.
- The menus and toasts of `critter` are in Brazilian Portuguese.
- Fifteen Pokémon on screen take about 40% of a CPU core.

## Done when

- `herdr-app check` passes for each mod.
- The wallpaper shows blurred through the sidebar and the terminals, and the tabs float in one pill at the top center.
- With the sidebar folded, a working Claude shows a turning crab, and one that needs you a wide-eyed one.
- The GitHub button opens the review panel, and Local lists the changes of the tab's repo.
- With the images built, `herdr-app do critter.spawn-pikachu` brings a Pikachu that can be dragged, and the bag button lists four balls.
