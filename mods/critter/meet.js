// Two creatures that cross: they ignore each other, react, or fight. Nothing here draws or waits; main.js
// plays what `plan` decides. Numbers, all in meetings.json:
//   chance: how likely it is, each time one decides what to do with another within `reach` px.
//   quiet: the seconds in which neither meets anybody again.
//   kinds: how a meeting goes, by weight. ignore: one comes close and nothing happens. one: only one of them
//     reacts. both: one reacts and the other answers. chain: they go on answering, for some `turns`.
//     fight. brawl: a chain that ends in a fight.
//   approach: how often one goes to the other; if not, they react from where they are (a fight always approaches).
//   gaps: how far apart they stop, in times the sum of their widths. talk: to react. close and far: to fight.
//   slant: how many degrees, at most, from being side by side.
//   opens: the first reaction. answers: what each reaction gets back. pause: the seconds between two of them.
//   blows: how many in a fight. attacks: the activities that are a blow; who has none only takes them.
//   far: how often a fight is from far, with only these attacks, if all who can attack have one.
//   hit, start, won, lost: what they feel in a fight.
import { between, pick, weighted } from "./chance.js";

const KINDS = ["ignore", "one", "both", "chain", "fight", "brawl"];

export function parseMeetings(text, feel, rests) {
  const rules = JSON.parse(text), bad = (why) => { throw new Error(why); };
  for (const name of ["chance", "approach"]) if (!(rules[name] >= 0 && rules[name] <= 1)) bad(`${name} goes from 0 to 1`);
  for (const name of ["reach", "quiet"]) if (!(rules[name] >= 0)) bad(`${name} must be 0 or more`);
  const { turns, blows, pause, gaps = {} } = rules;
  for (const [name, [least, most]] of Object.entries({ turns, blows, pause, ...gaps }))
    if (!(least > 0 && most >= least)) bad(`${name} needs [least, most], above 0`);
  for (const name of ["talk", "close", "far"]) if (!(name in gaps)) bad(`gaps needs ${name}`);
  if (!(rules.slant >= 0 && rules.slant < 90)) bad("slant goes from 0 to 89");
  if (!(rules.far.chance >= 0 && rules.far.chance <= 1)) bad("far needs a chance from 0 to 1");
  for (const act of rules.far.attacks) if (!(act in rules.attacks)) bad(`far: "${act}" is not in attacks`);
  for (const kind of Object.keys(rules.kinds)) if (!KINDS.includes(kind)) bad(`kinds: no "${kind}"`);
  for (const act of Object.keys(rules.attacks)) if (!(act in rests)) bad(`attacks: no activity "${act}"`);
  const { opens, hit, start, won, lost, answers } = rules;
  for (const [where, odds] of Object.entries({ opens, hit, start, won, lost, ...answers })) {
    if (weighted(Object.entries(odds)) === undefined) bad(`${where} needs a weight above 0`);
    for (const name of Object.keys(odds)) if (!(name in feel.reactions)) bad(`${where}: no reaction "${name}"`);
  }
  for (const odds of [opens, ...Object.values(answers)])
    for (const name of Object.keys(odds)) if (!(name in answers)) bad(`answers: nothing for "${name}"`);
  return rules;
}

// Where it stands: the point of its drawings that stays put whatever it does.
export const spot = ({ x, y, width, height, art: { body } }) =>
  body ? { x: x - body[0], y: y - body[1] } : { x: x + width / 2, y: y + height * 0.7 };

const apart = (a, b) => { const p = spot(a), q = spot(b); return Math.hypot(p.x - q.x, p.y - q.y); };
const ASLEEP = ["sleep", "wake"];
const free = (w, wake) => !w.meeting && (w.state === "walk" || w.state === "rest") && (wake || !ASLEEP.includes(w.act));

// The closest one that `w` could go to. Without `reach`, however far, even if asleep or if it has just
// met somebody. `at` is where one is drawn now, also halfway through a walk.
export function near(w, all, at, reach = Infinity, now = Date.now()) {
  const any = reach === Infinity;
  if (!free(w, any)) return null;
  return all.filter((o) => o !== w && free(o, any) && (any || now >= (o.apart ?? 0)))
    .map((o) => ({ o, far: apart(at(w), at(o)) })).filter(({ far }) => far <= reach)
    .sort((p, q) => p.far - q.far)[0] ?? null;
}

export const crosses = (w, rules) => Date.now() >= (w.apart ?? 0) && Math.random() < rules.chance;

// Where `a` goes to be beside `b`, on its own side if it fits there. Null when neither side does.
export function beside(a, b, size, { gap, slant }) {
  const p = spot(a), q = spot(b), far = (a.width + b.width) * gap, mine = p.x < q.x ? -1 : 1;
  for (const side of [mine, -mine]) {
    const x = q.x + side * far * Math.cos(slant) - (p.x - a.x), y = Math.max(0, Math.min(q.y + far * Math.sin(slant) - (p.y - a.y), size.height - a.height - a.bob));
    if (x >= 0 && x <= size.width - a.width) return { x, y };
  }
  return null;
}

const roll = (odds) => weighted(Object.entries(odds));
const some = ([least, most]) => Math.floor(between(least, most + 1));
const attacksOf = (w, rules, only) =>
  Object.entries(rules.attacks).filter(([act]) => act in (w.art.sheet ?? {}) && (!only || only.includes(act)));

// The whole meeting, as steps: { by, feel }, { by, act } (a blow on the other one), { glare } (both, before a
// fight), { end: winner }, or {} (nothing). `a` is the one that came.
export function plan(a, b, rules, kind = roll(rules.kinds)) {
  const other = (w) => w === a ? b : a, steps = [];
  const turns = { one: 1, both: 2, chain: some(rules.turns), brawl: some(rules.turns) }[kind] ?? 0;
  for (let i = 0, by = pick([a, b]), feel = roll(rules.opens); i < turns; i++, by = other(by), feel = roll(rules.answers[feel]))
    steps.push({ by, feel });
  const can = [a, b].filter((w) => attacksOf(w, rules).length), fight = (kind === "fight" || kind === "brawl") && can.length > 0;
  let far = false;
  if (fight) {
    steps.push({ glare: [roll(rules.start), roll(rules.start)] });
    far = Math.random() < rules.far.chance && can.every((w) => attacksOf(w, rules, rules.far.attacks).length > 0);
    const only = far ? rules.far.attacks : null;
    let by = pick(can), last;
    for (let n = some(rules.blows); n > 0; n--) {
      steps.push({ by: last = by, act: weighted(attacksOf(by, rules, only)) ?? attacksOf(by, rules, only)[0][0] });
      if (can.length > 1 && Math.random() < 0.7) by = other(by); // mostly in turns
    }
    steps.push({ end: last });
  }
  if (!steps.length) steps.push({});
  const gap = between(...rules.gaps[!fight ? "talk" : far ? "far" : "close"]), slant = between(-rules.slant, rules.slant) * Math.PI / 180;
  return { kind, steps, gap, slant, goes: fight || kind === "ignore" || Math.random() < rules.approach };
}
