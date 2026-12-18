// Evolving, with no drawing: when it is time, into whom, and how it looks so many ms later.
// The time is what it has spent out of its ball since it was last somebody else; held still in
// shared("critter.party") as `walked`, in ms. `evolution` of pokedex.json: `minutes` for the first one, and
// `more` for each one after that. Who can become several becomes one of them at random.
import { pick } from "./chance.js";

const GLOW = 800, SWAP = 2600, FADE = 600; // turns white; goes from one to the other; gets its colours
const BEATS = 9;                           // how many times it goes from one to the other: odd, to end as the new one
export const BURST = GLOW + SWAP, DONE = BURST + FADE;

export const needs = (w, { minutes, more }) => (minutes + more * (w.stage - 1)) * 60000;

export const ripe = (w, rules) => w.evolves?.length > 0 && w.walked >= needs(w, rules);

export const heir = (w) => pick(w.evolves);

// `now`: the new one shows. `white`: how much, 0 to 1. `size`: each one swells as it comes. `aura`: its opacity.
export function look(ms) {
  if (ms < GLOW) return { now: false, white: ms / GLOW, size: 1, aura: ms / GLOW };
  if (ms >= BURST) return { now: true, white: Math.max(0, 1 - (ms - BURST) / FADE), size: 1, aura: Math.max(0, 1 - (ms - BURST) / FADE) };
  // Faster and faster.
  const beat = ((ms - GLOW) / SWAP) ** 2 * BEATS, n = Math.floor(beat);
  return { now: n % 2 === 1, white: 1, size: 0.85 + 0.25 * Math.sin(Math.PI * (beat - n)), aura: 1 };
}
