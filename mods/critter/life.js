// One creature's life, with no drawing: enter -> (go | rest)... -> leave -> dead.
// It comes in over any edge, then keeps deciding: rest, or go some way in any direction.
// `act` is what it does meanwhile, any activity of activities.json that its drawings have:
//   moves: how it goes, with `speed`. `slower`: stretches the time of each frame. rests: for some `seconds` (`hold`: stays in the last frame),
//   or played some `times`. `then`: what follows; after `times` it's a short idle unless told otherwise.
// `walks` runs out in the end, so every visit finishes. All in the px a mod writes.
import { between, pick, weighted } from "./chance.js";
import { feeling, mood } from "./feel.js";

const SMALLEST = 54; // px of the longer side at size 1, empty margin included

// `art` has `body` [x, y, width, height] when its size is already decided (a sheet of frames),
// or only `aspect`, the drawing's width over its height.
export function born(creature, { aspect, body }, size) {
  const long = SMALLEST * (creature.size ?? 1) * between(0.95, 1.05), pace = between(0.75, 1.3);
  const [width, height] = body ? body.slice(2) : [long * Math.min(1, aspect), long / Math.max(1, aspect)];
  const bob = body ? 0 : between(2, 5); // a sheet has real steps
  const alongX = between(0, Math.max(0, size.width - width));
  const alongY = between(0, Math.max(0, size.height - height - bob));
  const [x, y] = pick([[-width, alongY], [size.width, alongY], [alongX, -height - bob], [alongX, size.height]]);
  return {
    id: creature.id, width, height, bob, x, y,
    state: "born", dir: pick([1, -1]), face: 0, pace, ms: 0, to: null,
    act: "walk", ticks: null, hold: false, mood: null,
    walks: pick([2, 3, 4, 5, 6, 7, 8]), // how many before it goes away
    lazy: between(0.35, 0.8),           // how likely it rests after going somewhere
    speed: 40 * pace, step: 440 / pace,
  };
}

// What to expect of drawings that aren't a sheet: they only walk and stand.
const PLAIN = { walk: null, idle: null };
const able = (w, table) => Object.entries(table).filter(([name]) => name in (w.art.sheet ?? PLAIN));

// Picks what it does next: sets state, act, ms and, when it moves, `to`.
export function decide(w, size, acts, feel) {
  if (w.state === "leave") return Object.assign(w, { state: "dead", to: null });
  if (w.state === "rest") {
    const { times, then = times && "idle" } = acts.rests[w.act];
    if (then && able(w, acts.rests).some(([name]) => name === then)) return rest(w, then, acts, 0.4);
  }
  if ((w.state === "walk" || w.state === "enter") && Math.random() < w.lazy) {
    const felt = feeling(feel, "alone", w);
    return felt ? react(w, felt, acts, feel) : rest(w, weighted(able(w, acts.rests).map(([name, { weight }]) => [name, weight])) ?? "idle", acts);
  }
  if (w.state === "born") return go(w, "enter", inside(w, size), acts);
  if (w.walks-- > 0) return go(w, "walk", inside(w, size), acts);
  return go(w, "leave", outside(w, size), acts);
}

// Feels something: `mood` is its balloon, and it does what goes with it, if its drawings have any.
export function react(w, name, acts, feel) {
  if (!name) return rest(w, "idle", acts, 0.3);
  const act = pick(able(w, acts.rests).map(([act]) => act).filter((act) => feel.reactions[name].acts.includes(act)));
  rest(w, act ?? "idle", acts);
  if (!act) w.ms = feel.seconds * 1000;
  return Object.assign(w, { mood: mood(feel, name) });
}

// Eight ways to face, in the order of a sheet's rows: down, down-right, right... counterclockwise.
export const facing = (dx, dy) => (Math.round(Math.atan2(dx, dy) / (Math.PI / 4)) + 8) % 8;

// `ticks`: how many frames until it ends, when that is what ends it; otherwise `ms` does.
export function rest(w, act, acts, part = 1) {
  const { times, seconds = [1, 1], hold = false } = acts.rests[act];
  const ticks = times ? Math.round(between(...times)) * w.art.sheet[act].ms.length : null;
  return Object.assign(w, { state: "rest", act, to: null, hold, ticks, ms: between(...seconds) * 1000 * part });
}

export function go(w, state, to, acts, act) {
  const dx = to.x - w.x, far = Math.hypot(dx, to.y - w.y);
  act ??= weighted(able(w, acts.moves).map(([name, { weight }]) => [name, weight]));
  // Going almost straight up or down, it keeps facing where it faced.
  if (Math.abs(dx) > far * 0.15) w.dir = Math.sign(dx);
  w.face = facing(dx, to.y - w.y);
  const ms = Math.max(100, far / (w.speed * acts.moves[act].speed) * 1000);
  return Object.assign(w, { state, act, to, ms, ticks: null, hold: false });
}

// Any direction, any distance, as long as it ends in full view.
export function inside(w, size) {
  const right = Math.max(0, size.width - w.width), bottom = Math.max(0, size.height - w.height - w.bob);
  for (let i = 0; i < 40; i++) {
    const angle = between(0, 2 * Math.PI), far = between(80, 600);
    const x = w.x + Math.cos(angle) * far, y = w.y + Math.sin(angle) * far;
    if (x >= 0 && x <= right && y >= 0 && y <= bottom) return { x, y };
  }
  return { x: between(0, right), y: between(0, bottom) };
}

// Any direction, straight on until no part of it shows.
function outside(w, size) {
  const angle = between(0, 2 * Math.PI), dx = Math.cos(angle), dy = Math.sin(angle);
  const far = Math.min(
    (dx > 0 ? size.width - w.x : w.x + w.width) / Math.abs(dx),
    (dy > 0 ? size.height - w.y : w.y + w.height + w.bob) / Math.abs(dy));
  return { x: w.x + dx * Math.max(0, far), y: w.y + dy * Math.max(0, far) };
}
