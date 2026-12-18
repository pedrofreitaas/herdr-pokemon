// Reads pokedex.json: who exists, how rare, how big, where the drawing is.
//   rarities: average visits per week for the whole rarity, shared by its creatures; 0 = only on command
//   evolution: minutes out of the ball to evolve; evolve.js
//   stage, evolves: which one of its chain it is, and the ids it can become. All of them by tools/make_dex.py
//   asset: a folder made by tools/import_sprites.py, or one image file
//   size: only for an image file, 1 to 2; a folder already has its size
import { pick } from "./chance.js";

export function parse(text) {
  const { open_hours_per_week: hours, rarities, evolution, pokemon } = JSON.parse(text), ids = new Set();
  if (!(hours > 0)) throw new Error("open_hours_per_week must be above 0");
  for (const [name, n] of Object.entries(rarities)) if (!(n >= 0)) throw new Error(`rarity "${name}" needs a number`);
  if (!(evolution?.minutes > 0 && evolution.more >= 0)) throw new Error("evolution needs minutes above 0, and more");
  for (const p of pokemon) {
    const bad = (why) => { throw new Error(`"${p.id ?? p.name}": ${why}`); };
    if (!/^[a-z0-9-]+$/.test(p.id ?? "")) bad("id takes a-z, 0-9 and -");
    if (ids.has(p.id) || p.id in rarities) bad("id already used");
    if (!(p.rarity in rarities)) bad(`unknown rarity "${p.rarity}"`);
    if (!((p.size ?? 1) >= 1 && (p.size ?? 1) <= 2)) bad("size goes from 1 to 2");
    if (!p.asset) bad("asset is missing");
    ids.add(p.id);
  }
  for (const p of pokemon) for (const id of p.evolves ?? []) if (!ids.has(id)) throw new Error(`"${p.id}": evolves into nobody called "${id}"`);
  const drawn = Object.entries(rarities).filter(([r, n]) => n > 0 && pokemon.some((p) => p.rarity === r));
  return { hours, evolution, pokemon, drawn, perWeek: drawn.reduce((sum, [, n]) => sum + n, 0) };
}

// Exponential wait: visits are independent, so restarting the app doesn't change the odds.
// `times` multiplies every rarity of the table alike.
export const perHour = (dex, times = 1) => dex.perWeek / dex.hours * times;
export const nextWaitMs = (dex, times) => -Math.log(1 - Math.random()) / perHour(dex, times) * 3600000;

// "10", "2,5", "10x" as a number the menu takes; undefined when it isn't one.
export const MOST_TIMES = 1000;
export function timesOf(text) {
  const n = /^\s*(\d+([.,]\d+)?|[.,]\d+)\s*[x×]?\s*$/i.test(text) ? parseFloat(text.replace(",", ".")) : 0;
  return n >= 0.1 ? Math.min(n, MOST_TIMES) : undefined;
}

// Nobody who is in `here` (ids), unless there is nobody else.
const fresh = (list, here) => {
  const others = list.filter((p) => !here.has(p.id));
  return pick(others.length ? others : list);
};

export function draw(dex, here = new Set()) {
  let roll = Math.random() * dex.perWeek;
  const [rarity] = dex.drawn.find(([, n]) => (roll -= n) < 0) ?? dex.drawn[0];
  return fresh(dex.pokemon.filter((p) => p.rarity === rarity), here);
}

// An id or a rarity; undefined when there is none.
export const find = (dex, name, here = new Set()) =>
  dex.pokemon.find((p) => p.id === name) ?? fresh(dex.pokemon.filter((p) => p.rarity === name), here);
