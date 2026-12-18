// What happens after a hit, with no drawing: luck, and how things stand and sound so many ms later.
// The ritual is one for everybody: the creature is sucked into the ball (effects/suck), the ball drops,
// bounces and rocks; caught, it shines after three rocks (effects/caught); otherwise it breaks free in a
// puff (effects/escape) after one to three. Only colour, and the end of the two best rarities, change.
import { pick } from "./chance.js";

const IN = 850, FALL = 440, PAUSE = 250, ROCK = 640;
const DROP = 34; // px
const TILT = [0, 1, 2, 1, 0, 0, 0, 0]; // turns of the ball, over one rock; every other one goes left
const READY = IN + FALL + PAUSE;
export const FREE = 450;               // ms into the escape when the creature is on its own again
const GREAT = ["pseudo-legendary", "legendary"];

const part = (ms, from, length) => Math.min(1, Math.max(0, (ms - from) / length));

// Decided at the hit: whether it stays in, and how many times the ball rocks before that shows.
export function attempt(table, rarity, ball) {
  const caught = Math.random() * 100 < table[rarity][ball];
  return { caught, rocks: caught ? 3 : pick([1, 2, 3]) };
}

// One of the party leaves its ball with the escape's puff, and goes back with the catch's suction.
export const OUT = { mode: "out", caught: false, rocks: 0 }, BACK = { mode: "back", caught: true, rocks: 0 };

export const endsAt = ({ rocks }) => READY + ROCK * rocks;

// The sheets of effects/ it needs.
export const effectsOf = (rarity) => ({ suck: `suck-${rarity}`, caught: `caught-${rarity}`, escape: "escape",
  ...(rarity === "legendary" && { aura: "aura-legendary" }) });

// [ms, file of sounds/], in order.
export const soundsOf = (c, rarity) => c.mode === "out" ? [[endsAt(c), "out"]] : c.mode === "back" ? [[0, "suck"]] : [[0, "suck"], [IN + FALL / 2, "bounce"],
  ...Array.from({ length: c.rocks }, (_, i) => [READY + ROCK * i, "rock"]),
  [endsAt(c), c.caught ? GREAT.includes(rarity) ? "caught-special" : "caught" : "escape"]];

export function scene(ms, c) {
  if (c.mode === "back") return { creature: 1 - part(ms, 180, IN - 240) ** 3, drop: 0, turn: 0, ball: 1 - part(ms, IN + 100, 250), aura: 0 };
  const fall = c.mode ? 0 : part(ms, IN, FALL), rock = Math.floor((ms - READY) / ROCK), end = endsAt(c);
  return {
    // Its size: 1 to 0, slowly at first, and back at once if it breaks free.
    creature: c.caught || ms < end ? 1 - part(ms, 180, IN - 240) ** 3 : part(ms, end + 60, 160),
    // Falls in the first half, then one bounce of a quarter of the height.
    drop: DROP * (fall < 0.5 ? (fall * 2) ** 2 : 1 - Math.sin(Math.PI * (fall * 2 - 1)) / 4),
    turn: rock >= 0 && rock < c.rocks ? TILT[Math.floor((ms - READY) % ROCK / ROCK * TILT.length)] * (rock % 2 ? -1 : 1) : 0,
    ball: c.caught ? 1 - part(ms, end + 700, 300) : ms < end + 60 ? 1 : 0, // its opacity
    aura: c.mode ? 0 : part(ms, IN, 500) * (1 - part(ms, end, 300)),                    // too
  };
}
