// Now and then a small creature walks across the window, over everything.
// The mod itself is a 2px window; the creatures are drawn by a Popup, the only thing
// that can paint outside a mod's own block. Who and how often: pokedex.json. What it does: life.js,
// with the activities of activities.json. What it feels, in a balloon over it: reactions.json, feel.js.
// When two are close, they may ignore each other, react or fight: meetings.json, meet.js.
// The bag and the party are buttons in the header (mods/pill-tabs), which say "critter.menu" when
// pressed. Whoever is caught joins shared("critter.party"): { key, id, ball, at }. Out of its ball it
// walks like a wild one (`w.member` is its key), but can't be caught nor leaves until called back.
// Out of their balls they grow: after enough minutes one evolves, where it is. evolve.js.
// Now and then one of them finds a ball, which goes to the bag: `found` of balls.json.
// The bag's menu, with the balls of balls.json, is this mod's, and so is the ball picked: held, thrown,
// gone. How it moves: throw.js. How many balls there are: bag.js, kept in shared("critter.balls").
// The chance of each ball with each rarity is in balls.json; what comes after a hit: catch.js, with the
// drawings of effects/ (tools/import_effects.mjs) and the sounds of sounds/.
// Try it: herdr-app do critter.spawn | critter.spawn-<rarity> | critter.spawn-<id>
//         herdr-app do critter.spawn-15            (that many at once, whoever they are)
//         herdr-app do critter.do-<activity>       (all on screen that can do it, do it now)
//         herdr-app do critter.feel-<reaction>     (all on screen)
//         herdr-app do critter.meet | critter.meet-<kind>   (the two closest; kinds of meetings.json:
//                                                   ignore, one, both, chain, fight, brawl)
//         herdr-app do critter.evolve | critter.evolve-<id>   (a wild one, now: the one on top that can, or that
//                                                   one, called if it isn't here. Never one of the party)
//         herdr-app do critter.clear | critter.bag | critter.party
//         herdr-app do critter.find | critter.find-<ball>   (someone here finds one; it isn't kept)
//         herdr-app do critter.times-<n>           (n times the visits of pokedex.json; critter.spawns: its menu)
//         herdr-app do critter.hit-<ball>          (that ball hits the wild one on top; none is
//                                                   spent, and it joins the party too)
//         herdr-app do critter.off | critter.on | critter.toggle   (off: nobody comes by themselves; the
//         spawn commands still work). Kept in shared("critter.off"), which the "pokemon" button of
//         the Claude Code mod reads from shared.json.
import { View, div, image } from "gpui-kit";
import { Input, InputState, Popup } from "gpui-base";
import { readFile } from "fs/promises";
import { appHome, checking, focused, home, nextCommand, notify, playSound, readTextFile, run, setShared, settings, shared, theme } from "herdr";
import { pick, weighted } from "./chance.js";
import { draw, find, nextWaitMs, parse, perHour, timesOf } from "./dex.js";
import { finding, parseBalls, restock } from "./bag.js";
import { BACK, FREE, OUT, attempt, effectsOf, endsAt, scene, soundsOf } from "./catch.js";
import { BURST, DONE, heir, look, needs, ripe } from "./evolve.js";
import { feeling, mood, parseFeelings } from "./feel.js";
import { born, decide, facing, go, inside, react, rest } from "./life.js";
import { beside, crosses, near, parseMeetings, plan, spot } from "./meet.js";
import { PAGE, pageOf, search } from "./party.js";
import { RADIUS, fly, gone, hits, launch, stopped, track } from "./throw.js";

// GPUI can't rotate an image, so each creature has five drawings, -9° to 9° (2 is upright).
const SWAYS = [[2, 3, 2, 1], [2, 3, 4, 3, 2, 1, 0, 1]]; // gentle, strong

// Where the stage really is (measured on screenshots, zoom 1.5): the app keeps a window this small
// 30 px in from the edge, and a Popup 8 real px. Drawing without this puts all beside the cursor.
const STAGE_X = 30, STAGE_Y = 8;
const MOST = 100;    // creatures at once
const OPENS = 600;   // ms one of the party flies in its ball before it comes out
const REST = 2000;   // ms a ball that stopped in the air stays there
const LOAD = 80;     // ms the last drawing stays while the next one's file loads
const TURNS = 16;    // columns of a ball's strip, each turned a bit more (tools/import_balls.py)
const BALL = 80 / 3; // px of a column; the ball itself is RADIUS * 2
const EMOTE = 32;    // px of a balloon (tools/import_emotes.py)
const WAIT = 60000;  // ms one stands still for the other of its meeting, at most
const HURRY = 4000;  // ms one takes to get to the other, unless that is over three times its speed
const AGE = 5000;    // ms between two looks at who is old enough to evolve
const SAVE = 60000;  // ms between two notes of how long the party has been out
const FOUND = 2600;  // ms a found ball shows: it jumps out, lies there and goes up, fading
const CELL = 66;     // px of one of the party in its menu
const TIMES = [1, 2, 5, 10, 50, 100]; // one click each in the menu of visits

const HERE = `${appHome()}/mods/critter`;
const SOUNDS = `${HERE}/sounds`;

// What to draw. A folder with sheet.json (tools/import_sprites.py) is animated: `sheet` has an
// entry per activity, and each has a file per direction (or only one) with a column per frame. Otherwise, the files for each side and the proportions;
// one image alone can't tilt or turn around.
async function artOf(asset) {
  const path = asset.startsWith("~/") ? home() + asset.slice(1) : asset.startsWith("/") ? asset : `${HERE}/${asset}`;
  const alone = /\.(png|svg|gif|webp|jpe?g)$/i.test(path);
  // image() only finds the app folder's own files by their path inside it.
  const local = (file) => file.startsWith(`${appHome()}/`) ? file.slice(appHome().length + 1) : file;
  const sheet = alone ? null : await readTextFile(`${path}/sheet.json`);
  if (sheet) {
    const { body, held, acts } = JSON.parse(sheet);
    for (const [name, act] of Object.entries(acts)) act.file = (way) => local(`${path}/${name}-${act.ways > 1 ? way : 0}.png`);
    return { body, held, sheet: acts };
  }
  const files = (side) => alone ? [path] : [0, 1, 2, 3, 4].map((i) => `${path}/${side}-${i}.svg`);
  const art = { right: files("right"), left: files("left"), aspect: 1 };
  if (/\.svg$/i.test(art.right[0])) {
    const text = await readTextFile(art.right[0]);
    if (text === null) throw new Error(`no file ${art.right[0]}`);
    const box = /viewBox="\S+ \S+ (\S+) (\S+)"/.exec(text);
    if (box) art.aspect = box[1] / box[2];
  } else if (/\.png$/i.test(path)) {
    const head = new DataView((await readFile(path)).buffer);
    art.aspect = head.getUint32(16) / head.getUint32(20);
  }
  return { ...art, right: art.right.map(local), left: art.left.map(local) };
}

// Everyone caught, the oldest first.
const party = () => shared("critter.party") ?? [];
// What the visits of pokedex.json are multiplied by.
const times = () => shared("critter.times") ?? 1;
const written = (n) => String(Math.round(n * 10) / 10).replace(".", ",");

export default class Critter extends View {
  init(_props, cx) {
    this.walkers = [];  // the last one is on top
    this.holding = null; // the one in the hand
    this.leg = 0;       // numbers the stretches, so each one animates from its own start
    this.coming = null; // the timer of the next visit
    this.bagged = { balls: [], finders: 0, table: {} }; // balls.json
    this.menu = null;   // { what: "bag" | "party" | "spawns", x, y }: which is open and where it hangs from
    this.faces = {};    // the art of the party, by id, of the pages seen while its menu is open
    this.page = 0;      // of the party's menu
    this.wanted = InputState.new({ placeholder: "Buscar" });
    this.wanted.on("change", (_e, cx) => { if (this.menu?.what === "party") this.turnTo(0, cx); });
    this.many = InputState.new({ value: written(times()) });
    this.many.on("change", (_e, cx) => { if (this.menu?.what === "spawns") this.multiply(timesOf(this.many.value()), cx); });
    this.many.on("submit", (_e, cx) => this.close(cx));
    this.ball = null;   // the one in the hand or in the air
    this.sheets = {};   // effects/sheets.json
    this.tries = [];    // hits still playing: each ends with a catch or an escape
    this.changing = []; // the ones evolving: { w, next, since }
    this.finds = [];    // balls just found, while they show: { id, kind, x, y, since }
    this.luck = null;   // the ball found by the first of the party with nothing else to do
    this.asked = shared("critter.menu")?.at; // an old press is not a new one
    if (checking()) return;
    setShared("critter.ball", "home");
    cx.spawn(async (cx) => {
      await this.load();
      this.schedule(cx);
      this.age(Date.now(), cx);
      for (;;) {
        const command = await nextCommand();
        if (command === "spawn") await this.spawn(null, cx);
        else if (command === "clear") this.clear(cx);
        else if (command.startsWith("hit-")) this.strike(command.slice(4), cx);
        else if (["bag", "party", "spawns"].includes(command)) this.open({ what: command, x: this.size().width - 120, y: 34 }, cx);
        else if (command === "off" || command === "on") this.turn(command, cx);
        else if (command === "toggle") this.turn(shared("critter.off") ? "on" : "off", cx);
        else if (/^spawn-\d+$/.test(command)) await this.crowd(Number(command.slice(6)), cx);
        else if (command.startsWith("spawn-")) await this.spawn(command.slice(6), cx);
        else if (command === "meet" || command.startsWith("meet-")) await this.introduce(command.slice(5) || undefined, cx);
        else if (command === "evolve" || command.startsWith("evolve-")) await this.mature(command.slice(7), cx);
        else if (command === "find" || command.startsWith("find-")) await this.seek(command.slice(5) || "poke", cx);
        else if (command.startsWith("times-")) this.multiply(timesOf(command.slice(6)), cx);
        else if (command.startsWith("feel-")) this.evoke(command.slice(5), cx);
        else if (command.startsWith("do-")) this.order(command.slice(3), cx);
      }
    });
  }

  // A file with a mistake says so and leaves the last good one in use.
  async load() {
    for (const [name, take] of [["pokedex", (text) => { this.dex = parse(text); }],
      ["activities", (text) => { this.acts = JSON.parse(text); }],
      ["reactions", (text) => { this.feel = parseFeelings(text, this.acts.rests); }],
      ["meetings", (text) => { this.meetings = parseMeetings(text, this.feel, this.acts.rests); }],
      ["balls", (text) => { this.bagged = parseBalls(text, this.dex.pokemon.map((p) => p.rarity)); }],
      ["effects/sheets", (text) => { this.sheets = JSON.parse(text); }]]) {
      try {
        take(await readTextFile(`${HERE}/${name}.json`));
      } catch (error) {
        notify({ title: `${name}.json`, body: String(error.message ?? error) });
      }
    }
  }

  // Each creature has at most one timer of each: "next" and "sway". Starting one drops the one
  // it replaces, so none outlives its creature.
  after(w, name, ms, run, cx) {
    w.timers[name]?.cancel();
    w.timers[name] = cx.timer.after(ms, run);
  }

  stop(w) {
    for (const timer of Object.values(w.timers)) timer.cancel();
    w.timers = {};
  }

  // Nothing else holds it.
  remove(w, cx) {
    this.stop(w);
    this.walkers = this.walkers.filter((other) => other !== w);
    if (this.holding === w) this.holding = null;
    this.part(w, cx);
    cx.notify();
  }

  clear(cx) {
    this.remember();
    this.tries = [];
    this.changing = [];
    this.finds = [];
    for (const w of this.walkers) this.remove(w, cx);
  }

  turn(to, cx) {
    setShared("critter.off", to === "off");
    if (to === "off") this.clear(cx);
    this.schedule(cx);
  }

  // The wait for the next visit starts over: it has no memory, so that changes no odds.
  multiply(n, cx) {
    if (!n || n === times()) return;
    setShared("critter.times", n);
    this.schedule(cx);
    cx.notify();
  }

  schedule(cx) {
    this.coming?.cancel();
    if (!this.dex?.perWeek || shared("critter.off")) return;
    this.coming = cx.timer.after(nextWaitMs(this.dex, times()), async (cx) => {
      await this.spawn(null, cx);
      this.schedule(cx);
    });
  }

  // The whole window in the px a mod writes, whatever the zoom.
  size() {
    const { width, height } = window.viewport_size(), zoom = settings().zoom ?? 1;
    return { width: width / zoom, height: height / zoom };
  }

  async spawn(name, cx) {
    await this.load();
    if (!this.dex || !this.acts) return;
    const creature = name ? find(this.dex, name, this.seen()) : this.dex.perWeek ? draw(this.dex, this.seen()) : null;
    if (!creature) return notify({ title: "Critter", body: `Nobody called "${name ?? "spawn"}" in pokedex.json` });
    await this.enter(creature, cx);
  }

  // The ids of who is on screen, also in a ball or evolving: a visit brings somebody else.
  seen() {
    return new Set([...this.walkers, ...this.tries.map((c) => c.w), ...this.changing.flatMap((c) => [c.w, c.next])].map((w) => w.id));
  }

  // Nobody twice, unless more are asked for than there are.
  async crowd(n, cx) {
    await this.load();
    if (!this.dex || !this.acts) return;
    const here = this.seen();
    let left = this.dex.pokemon.filter((p) => !here.has(p.id));
    for (let i = Math.min(n, MOST - this.walkers.length); i > 0; i--) {
      if (!left.length) left = [...this.dex.pokemon];
      await this.enter(left.splice(Math.floor(Math.random() * left.length), 1)[0], cx);
    }
  }

  async enter(creature, cx) {
    if (this.walkers.length >= MOST) return;
    let art;
    try {
      art = await artOf(creature.asset);
    } catch (error) {
      return notify({ title: `${creature.name}: asset`, body: String(error.message ?? error) });
    }
    const w = this.creatureOf(creature, art);
    this.walkers.push(w);
    this.live(w, cx);
  }

  creatureOf(creature, art) {
    return Object.assign(born(creature, art, this.size()), { art, name: creature.name, rarity: creature.rarity,
      stage: creature.stage, evolves: creature.evolves, walked: 0, sway: pick(SWAYS),
      tick: 0, moving: false, shown: null, timers: {} });
  }

  // One turn of the state machine; it calls itself until the creature is dead.
  live(w, cx) {
    Object.assign(w, this.box(w)); // an order can cut a walk short
    if (w.meeting) return this.ready(w, cx);
    if (w.flees) {
      // It lost: off somewhere else, fast.
      w.flees = false;
      go(w, "walk", inside(w, this.size()), this.acts);
      w.ms /= 1.7;
      return this.perform(w, cx);
    }
    if (this.meetings && crosses(w, this.meetings)) {
      const found = near(w, this.walkers.filter((o) => o !== this.holding), (o) => this.here(o), this.meetings.reach);
      if (found && this.join(w, found.o, cx)) return;
    }
    this.perform(decide(w, this.size(), this.acts, this.feel), cx);
  }

  // "do-sleep", "do-fly"...: everyone whose drawings have it.
  order(act, cx) {
    const able = this.walkers.filter((w) => w !== this.holding && act in (w.art.sheet ?? { walk: 1, idle: 1 }));
    if (!able.length) return notify({ title: "Critter", body: `Nobody here can do "${act}"` });
    for (const w of able) {
      this.part(w, cx);
      Object.assign(w, this.box(w));
      this.perform(act in this.acts.moves ? go(w, "walk", inside(w, this.size()), this.acts, act) : rest(w, act, this.acts), cx);
    }
  }

  evoke(name, cx) {
    const all = this.walkers.filter((w) => w !== this.holding);
    if (!all.length || !(name in this.feel.reactions)) return notify({ title: "Critter", body: `Nobody here can feel "${name}"` });
    for (const w of all) {
      this.part(w, cx);
      this.perform(react(Object.assign(w, this.box(w)), name, this.acts, this.feel), cx);
    }
  }

  // "meet", or "meet-fight", "meet-chain"...: the two closest, whatever their chances. Who is missing is
  // called, and while nobody is free (coming in, leaving) it tries again.
  async introduce(kind, cx, tries = 60) {
    if (!this.meetings || (kind && !(kind in this.meetings.kinds))) return notify({ title: "Critter", body: `No meeting is called "${kind}"` });
    if (this.walkers.length < 2) await this.crowd(2 - this.walkers.length, cx);
    const all = this.walkers.filter((w) => w !== this.holding);
    const pairs = all.map((a) => ({ a, ...near(a, all, (o) => this.here(o)) })).filter(({ o }) => o).sort((p, q) => p.far - q.far);
    if (pairs.some(({ a, o }) => this.join(a, o, cx, kind))) return;
    if (tries) cx.timer.after(500, (cx) => cx.spawn((cx) => this.introduce(kind, cx, tries - 1)));
    else notify({ title: "Critter", body: "Nobody here can meet now" });
  }

  // Both are in it until `steps` runs out or one is taken away: each step sets the timer of the next.
  join(a, b, cx, kind) {
    const m = { a, b, timer: null, ...plan(a, b, this.meetings, kind) };
    const to = m.goes && beside({ ...a, ...this.box(a) }, { ...b, ...this.box(b) }, this.size(), m);
    if (m.goes && !to) return false; // no room beside it
    for (const w of [a, b]) Object.assign(w, this.box(w), { moving: false, to: null });
    // Only a blow is an attack: an angry one just shows it.
    m.feel = { ...this.feel, reactions: Object.fromEntries(Object.entries(this.feel.reactions)
      .map(([name, r]) => [name, { ...r, acts: r.acts.filter((act) => !(act in this.meetings.attacks)) }])) };
    for (const w of [a, b]) Object.assign(w, { meeting: m, mood: null, apart: Date.now() + this.meetings.quiet * 1000 });
    this.wait(b, cx);
    if (!to) this.begin(m, cx);
    else {
      go(a, "walk", to, this.acts);
      a.ms = Math.max(a.ms / 3, Math.min(a.ms, HURRY)); // from far, it runs
      this.perform(a, cx); // ready() goes on
    }
    return true;
  }

  wait(w, cx) {
    this.perform(Object.assign(rest(w, "idle", this.acts), { ms: WAIT }), cx);
  }

  // One of a meeting ended what it was doing.
  ready(w, cx) {
    const m = w.meeting;
    if (w === m.a && !m.met) this.begin(m, cx);
    else this.wait(w, cx);
  }

  begin(m, cx) {
    const p = spot(m.a), q = spot(m.b), dx = q.x - p.x, dy = q.y - p.y;
    m.met = true;
    if (m.kind !== "ignore") {
      Object.assign(m.a, { face: facing(dx, dy), dir: Math.sign(dx) || 1 });
      Object.assign(m.b, { face: facing(-dx, -dy), dir: -Math.sign(dx) || 1 });
    }
    for (const w of [m.a, m.b]) this.wait(w, cx);
    this.next(m, 200 + Math.random() * 500, cx);
  }

  next(m, ms, cx) {
    m.timer = cx.timer.after(ms, (cx) => this.turnOf(m, cx));
  }

  turnOf(m, cx) {
    const { a, b } = m, step = m.steps.shift(), rules = this.meetings;
    const roll = (odds) => weighted(Object.entries(odds));
    const feels = (w, name) => this.perform(react(w, name, this.acts, m.feel), cx);
    const pause = (rules.pause[0] + Math.random() * (rules.pause[1] - rules.pause[0])) * 1000;
    if (!step) return this.over(m, cx);
    if (step.feel) feels(step.by, step.feel);
    if (step.glare) [a, b].forEach((w, i) => {
      w.mood = mood(this.feel, step.glare[i]);
      this.wait(w, cx);
    });
    if (step.end) {
      const lost = step.end === a ? b : a;
      feels(step.end, roll(rules.won));
      feels(lost, roll(rules.lost));
      lost.flees = true;
      return this.over(m, cx);
    }
    if (!step.act) return this.next(m, pause, cx);
    const { by, act } = step, on = by === a ? b : a, { hit, ms } = by.art.sheet[act], all = ms.reduce((sum, n) => sum + n, 0);
    const lands = LOAD + (hit ?? all / 2);
    this.perform(Object.assign(rest(by, act, this.acts), { ticks: ms.length }), cx);
    this.after(by, "hit", lands, (cx) => {
      if (on.meeting === m) feels(on, roll(rules.hit));
    }, cx);
    this.next(m, Math.max(LOAD + all, lands + 600) + 150 + Math.random() * 500, cx);
  }

  // Who is still reacting ends that first; who was only waiting goes on now.
  over(m, cx) {
    m.timer?.cancel();
    for (const w of [m.a, m.b]) {
      if (w.meeting !== m) continue;
      w.meeting = null;
      w.quiet = Date.now() + this.feel.quiet * 1000;
      if (w.act === "idle" && w.ms === WAIT && this.walkers.includes(w)) this.live(w, cx);
    }
  }

  // Taken out of its meeting: the other one goes on with its life.
  part(w, cx) {
    const m = w.meeting;
    w.flees = false;
    if (!m) return;
    w.meeting = null;
    this.over(m, cx);
  }

  perform(w, cx) {
    if (w.state === "dead") return this.remove(w, cx);
    this.stop(w);
    const during = this.feel.during[w.act];
    if (during) w.mood = mood(this.feel, during, w.act);
    else if (w.mood?.act) w.mood = null;
    // Its time counts on, whatever it does next.
    if (w.mood?.until < Infinity) this.after(w, "mood", Math.max(0, w.mood.until - Date.now()), (cx) => {
      w.mood = null;
      cx.notify();
    }, cx);
    w.leg = ++this.leg;
    w.moving = false;
    cx.notify();
    // Drawn once where it stands, then sent off, so the native transition has a start.
    this.after(w, "next", LOAD, (cx) => {
      Object.assign(w, { moving: Boolean(w.to), since: Date.now(), tick: 0, shown: [w.act, w.face] });
      cx.notify();
      if (w.art.sheet) this.step(w, cx);
      else if (w.to) this.sway(w, cx);
      if (w.ticks) return; // step() ends it
      this.after(w, "next", w.ms + (w.to ? 50 : 0), (cx) => {
        if (w.to) Object.assign(w, w.to, { moving: false });
        this.live(w, cx);
      }, cx);
    }, cx);
  }

  // The walk already redraws every frame, so swapping the drawing adds little.
  sway(w, cx) {
    this.after(w, "sway", w.step / 4, (cx) => {
      w.tick++;
      cx.notify();
      this.sway(w, cx);
    }, cx);
  }

  // The next frame of the activity when its time comes.
  step(w, cx) {
    const { ms } = w.art.sheet[w.act], { slower = 1 } = this.acts.moves[w.act] ?? this.acts.rests[w.act];
    this.after(w, "sway", ms[w.tick % ms.length] * slower / (w.to ? w.pace : 1), (cx) => {
      if (w.hold && w.tick === ms.length - 1) return;
      if (w.tick + 1 === w.ticks) return this.live(w, cx);
      w.tick++;
      if (ms.length > 1) cx.notify();
      this.step(w, cx);
    }, cx);
  }

  grab(w, e, cx) {
    cx.stop_propagation();
    this.stop(w);
    this.part(w, cx);
    this.holding = w;
    this.walkers = [...this.walkers.filter((other) => other !== w), w]; // on top
    // A new leg is a new element, so nothing of the walk's animation is left pulling it.
    const felt = feeling(this.feel, "grabbed", w);
    Object.assign(w, { leg: ++this.leg, moving: false, to: null, tick: 0, face: 0,
      state: "rest", act: "idle", hold: false, ticks: null, shown: ["idle", 0],
      mood: felt ? mood(this.feel, felt, "idle") : null });
    if (w.art.sheet) this.step(w, cx);
    this.drag(e, cx);
  }

  // The middle of the drawing goes to the cursor, wherever it was grabbed.
  drag(e, cx) {
    const zoom = settings().zoom ?? 1, w = this.holding;
    // In a sheet the middle changes with the direction: `held` is the one facing you.
    const { body, held } = w.art;
    w.x = e.position.x / zoom - (body ? held[0] - body[0] : w.width / 2);
    w.y = e.position.y / zoom - (body ? held[1] - body[1] : w.height / 2);
    cx.notify();
  }

  // Dropped, it reacts and changes its mind: even one that was leaving decides again.
  drop(cx) {
    const w = this.holding;
    this.holding = null;
    this.perform(react(w, feeling(this.feel, "dropped", w), this.acts, this.feel), cx);
  }

  // Where it is drawn right now, also halfway through a walk.
  box({ x, y, to, moving, since, ms, width, height }) {
    const done = moving ? Math.min(1, (Date.now() - since) / ms) : 0;
    return { x: moving ? x + (to.x - x) * done : x, y: moving ? y + (to.y - y) * done : y, width, height };
  }

  here(w) {
    return { ...this.box(w), art: w.art };
  }

  // Everybody out gets older, whatever it is doing.
  age(since, cx) {
    const now = Date.now(), spent = Math.min(now - since, AGE * 3); // the computer may have slept
    for (const w of this.walkers) w.walked += spent;
    if (now - (this.noted ?? 0) >= SAVE) this.remember();
    for (const w of this.walkers) if (this.dex && ripe(w, this.dex.evolution) && this.settled(w)) this.evolve(w, cx);
    const out = this.walkers.filter((w) => w.member);
    this.luck ??= finding(this.bagged, out.length, spent);
    const finder = this.luck && pick(out.filter((w) => this.settled(w)));
    if (finder) {
      this.stock(this.luck, 1);
      this.come(finder, this.luck, cx);
      this.luck = null;
    }
    if (this.menu?.what === "party") cx.notify();
    cx.timer.after(AGE, (cx) => this.age(now, cx));
  }

  // There is a ball beside its feet: it notices, and up goes the ball to the bag.
  come(w, kind, cx, note = "") {
    const { name } = this.bagged.balls.find((b) => b.id === kind), size = this.size();
    Object.assign(w, this.box(w));
    const feet = spot(w), side = feet.x + w.width / 2 + BALL > size.width ? -1 : 1;
    const f = { id: ++this.leg, kind, since: Date.now(), x: feet.x + side * (w.width / 2 + RADIUS),
      y: Math.max(BALL * 2, Math.min(feet.y - RADIUS, size.height - BALL)) };
    this.finds.push(f);
    this.perform(react(w, "surprised", this.acts, this.feel), cx);
    notify({ title: `${w.name} achou uma ${name}!${note}` });
    const draw = (cx) => {
      if (Date.now() - f.since >= FOUND) this.finds = this.finds.filter((other) => other !== f);
      else if (this.finds.includes(f)) cx.timer.after(16, draw);
      cx.notify();
    };
    draw(cx);
  }

  // "find", or "find-ultra": whoever is here finds it, also a wild one, and the bag stays as it was.
  async seek(kind, cx, tries = 60) {
    if (!this.bagged.balls.some((b) => b.id === kind)) return notify({ title: "Critter", body: `No ball is called "${kind}"` });
    if (!this.walkers.length) await this.crowd(1, cx);
    const able = this.walkers.filter((w) => this.settled(w)), w = pick(able.some((w) => w.member) ? able.filter((w) => w.member) : able);
    if (w) this.come(w, kind, cx, " (teste)");
    else if (tries) cx.timer.after(500, (cx) => cx.spawn((cx) => this.seek(kind, cx, tries - 1)));
  }

  finding({ id, kind, x, y, since }) {
    const ms = Date.now() - since, jump = Math.min(1, ms / 450), up = Math.max(0, 1 - (FOUND - ms) / 600);
    return this.ballAt(kind, x, y - 22 * 4 * jump * (1 - jump) - 45 * up * up, Math.round((1 - jump) * -TURNS / 2)).id(`found-${id}`).opacity(1 - up);
  }

  // In full view and with nothing else going on.
  settled(w) {
    return w !== this.holding && !w.meeting && (w.state === "walk" || w.state === "rest");
  }

  // Writes down how long those of the party have been out.
  remember() {
    this.noted = Date.now();
    const out = new Map(this.walkers.filter((w) => w.member).map((w) => [w.member, w.walked]));
    if (out.size) setShared("critter.party", party().map((p) => out.has(p.key) ? { ...p, walked: out.get(p.key) } : p));
  }

  // It leaves the walkers, so nothing can touch it, until it comes back as the other one.
  evolve(w, cx) {
    const creature = find(this.dex, heir(w)), { evolves } = w;
    w.evolves = []; // only once, also if the drawings can't be read
    cx.spawn(async (cx) => {
      let art;
      try {
        art = await artOf(creature.asset);
      } catch (error) {
        return notify({ title: `${creature.name}: asset`, body: String(error.message ?? error) });
      }
      if (!this.walkers.includes(w) || !this.settled(w)) return void (w.evolves = evolves); // gone meanwhile, or busy
      Object.assign(w, this.box(w), { moving: false, to: null, mood: null });
      const next = this.creatureOf(creature, art), feet = spot(w), size = this.size();
      const within = (v, most) => Math.max(0, Math.min(v, most));
      const [left, up] = art.body ?? [-next.width / 2, -next.height * 0.7];
      Object.assign(next, { member: w.member, walks: Math.max(w.walks, 2), state: "walk", act: "idle", face: 0, shown: ["idle", 0],
        x: within(feet.x + left, size.width - next.width), y: within(feet.y + up, size.height - next.height - next.bob) });
      this.remove(w, cx);
      const c = { id: ++this.leg, w, next, since: Date.now(), burst: false };
      this.changing.push(c);
      this.change(c, cx);
    });
  }

  change(c, cx) {
    if (!this.changing.includes(c)) return; // cleared
    const ms = Date.now() - c.since, last = this.sheets.evolved, { w, next } = c;
    if (!c.burst && ms >= BURST) {
      c.burst = true;
      playSound(`${SOUNDS}/caught-special.mp3`);
      notify({ title: `${w.name} evoluiu para ${next.name}!` });
      if (w.member) setShared("critter.party", party().map((p) => p.key === w.member ? { ...p, id: next.id, walked: 0 } : p));
      if (this.menu?.what === "party") cx.spawn((cx) => this.meet(cx));
    }
    if (!c.done && ms >= DONE) {
      c.done = true;
      this.walkers.push(next);
      this.perform(react(next, "happy", this.acts, this.feel), cx);
    }
    cx.notify();
    if (ms < Math.max(DONE, BURST + (last?.frames ?? 0) * (last?.ms ?? 0))) return void cx.timer.after(16, (cx) => this.change(c, cx));
    this.changing = this.changing.filter((other) => other !== c);
  }

  // "evolve", or "evolve-eevee". One of the party would stay evolved, so it takes only wild ones.
  async mature(id, cx, tries = 60) {
    const can = (w) => !w.member && w.evolves?.length && (!id || w.id === id);
    if (tries === 60 && !this.walkers.some(can)) {
      await this.load();
      const able = this.dex.pokemon.filter((p) => p.evolves?.length && (!id || p.id === id));
      if (!able.length) return notify({ title: "Critter", body: `"${id}" doesn't evolve, or isn't in pokedex.json` });
      await this.enter(pick(able), cx);
    }
    const w = this.walkers.findLast((w) => can(w) && this.settled(w));
    if (w) this.evolve(w, cx);
    else if (tries) cx.timer.after(500, (cx) => cx.spawn((cx) => this.mature(id, cx, tries - 1)));
  }

  // Its button was pressed: opens the menu, or closes it. That press was also outside an open menu,
  // which has just closed it: it must not open again.
  open({ what, x, y }, cx) {
    const closed = !this.menu && this.closed?.what === what && Date.now() - this.closed.at < 250;
    this.menu = this.menu?.what === what || closed ? null : { what, x, y };
    if (this.menu?.what === "bag") this.stock();
    if (this.menu?.what === "party") {
      this.page = 0;
      this.wanted.set_value("");
      this.wanted.focus();
      cx.spawn((cx) => this.meet(cx));
    }
    if (this.menu?.what === "spawns") {
      this.many.set_value(written(times()));
      this.many.focus();
    }
    cx.notify();
  }

  close(cx) {
    if (!this.menu) return;
    this.closed = { what: this.menu.what, at: Date.now() };
    this.menu = null;
    this.faces = {};
    cx.notify();
    // The keyboard goes back to where it was, or to what the press outside picked.
    const typing = [this.wanted, this.many];
    cx.timer.after(0, () => {
      for (const input of typing) input.blur();
      const at = focused(), to = at?.pane ? { pane: at.pane } : at?.terminal ? { terminal: at.terminal } : null;
      if (to && !this.menu) run("pane.focus", to);
    });
  }

  // Who the party's menu shows now.
  shelf() {
    return this.dex ? pageOf(search(party(), this.wanted.value(), this.dex, this.bagged.balls), this.page) : pageOf([], 0);
  }

  turnTo(page, cx) {
    this.page = page;
    cx.spawn((cx) => this.meet(cx));
    cx.notify();
  }

  // Reads the drawings of the page that shows.
  async meet(cx) {
    if (!this.dex) await this.load();
    for (const id of new Set(this.shelf().here.map((p) => p.id))) {
      const creature = id in this.faces ? null : find(this.dex, id);
      try { if (creature) this.faces[id] = { ...creature, art: await artOf(creature.asset) }; } catch { /* shown by name */ }
      if (this.menu?.what !== "party") return void (this.faces = {}); // closed meanwhile
    }
    cx.notify();
  }

  // Where this one of the party is when not in its ball: its creature, or true while its ball flies.
  outside(key) {
    return this.walkers.find((w) => w.member === key) ?? (this.changing.some((c) => !c.done && c.w.member === key) || undefined) ?? this.tries.find((c) => c.w.member === key)?.w ?? this.ball?.member?.key === key;
  }

  // Lets it out of its ball, around x, y.
  async release({ key, id, ball, walked = 0 }, { x, y }, cx) {
    const creature = find(this.dex, id);
    if (!creature) return notify({ title: "Critter", body: `Nobody called "${id}" in pokedex.json` });
    const art = await artOf(creature.asset), size = this.size(), w = this.creatureOf(creature, art);
    if (this.outside(key)) return; // pressed twice
    const within = (v, most) => Math.max(0, Math.min(v, most));
    Object.assign(w, { member: key, walked, walks: Infinity, shown: art.sheet ? ["idle", 0] : null, act: "idle",
      x: within(x - w.width / 2, size.width - w.width), y: within(y - w.height / 2, size.height - w.height - w.bob) });
    this.ritual(w, ball, x, y, { ...OUT, since: Date.now() - endsAt(OUT) }, cx);
  }

  recall(w, ball, cx) {
    if (this.tries.some((c) => c.w === w)) return; // on its way
    this.remember();
    const { x, y, width, height } = this.box(w);
    this.ritual(w, ball, x + width / 2, y + height / 2, BACK, cx);
  }

  // How many of each ball there are, with what came since it was last looked at.
  // `kind`: one that came (1) or went (-1).
  stock(kind, n = -1) {
    if (!this.bagged.balls.length) return {}; // balls.json isn't read yet
    const stock = restock(shared("critter.balls"), this.bagged.balls);
    if (kind) stock.count[kind] += n;
    setShared("critter.balls", stock);
    return stock.count;
  }

  // Picked in the menu, or pressed while it follows the cursor. Drag and let go to throw.
  // With `member`, the ball is the one it lives in.
  take(kind, e, cx, member = null) {
    cx.stop_propagation();
    const zoom = settings().zoom ?? 1, x = e.position.x / zoom, y = e.position.y / zoom;
    this.ball?.timer?.cancel();
    this.ball = { kind, member, x, y, from: { x, y }, held: true, again: Boolean(this.ball?.loose), loose: false,
      angle: 0, trail: [{ t: Date.now(), x, y }], timer: null };
    setShared("critter.ball", "out");
    this.close(cx);
    cx.notify();
  }

  carry(e, cx) {
    const zoom = settings().zoom ?? 1, x = e.position.x / zoom, y = e.position.y / zoom, b = this.ball;
    Object.assign(b, { x, y, trail: track(b.trail, { t: Date.now(), x, y }) });
    cx.notify();
  }

  letGo(cx) {
    const b = this.ball, now = Date.now(), click = Math.hypot(b.x - b.from.x, b.y - b.from.y) < RADIUS;
    if (click && !b.member) {
      // The first click picks the ball, and it follows the cursor; another puts it back.
      if (b.again) return this.home(cx);
      b.loose = true;
      return cx.notify();
    }
    if (!b.member) this.stock(b.kind); // thrown is spent, hit or miss
    playSound(`${SOUNDS}/throw.mp3`);
    // A click on one of the party is enough: its ball jumps out of the menu by itself.
    Object.assign(b, click ? { vx: (Math.random() - 0.7) * 300, vy: 420 } : launch(b.trail, now),
      { held: false, at: now, opens: now + OPENS });
    this.flight(cx);
  }

  flight(cx) {
    const b = this.ball, now = Date.now(), next = fly(b, (now - b.at) / 1000);
    const hit = !b.member && this.walkers.findLast((w) => !w.member && hits(b, next, this.box(w)));
    b.angle += (Math.hypot(next.x - b.x, next.y - b.y) / RADIUS / 2) * (next.vx < 0 ? -1 : 1); // rolls the way it goes
    Object.assign(b, next, { at: now });
    cx.notify();
    const size = this.size(), out = b.x < RADIUS || b.y < RADIUS || b.x > size.width - RADIUS || b.y > size.height - RADIUS;
    if (b.member && (out || now > b.opens || stopped(b))) {
      this.home(cx);
      cx.spawn((cx) => this.release(b.member, b, cx));
      return;
    }
    if (hit) {
      this.home(cx);
      return this.capture(hit, b, cx);
    }
    if (gone(b, this.size())) return this.home(cx);
    if (stopped(b)) b.rest ??= now + REST;
    if (now > b.rest) return this.home(cx);
    b.timer = cx.timer.after(16, (cx) => this.flight(cx));
  }

  strike(kind, cx) {
    const w = this.walkers.findLast((w) => !w.member);
    if (!w || !this.bagged.balls.some(({ id }) => id === kind)) return notify({ title: "Critter", body: `Nobody to hit with "${kind}"` });
    const { x, y, width, height } = this.box(w);
    this.capture(w, { kind, x: x + width / 2, y: y + height / 2 }, cx);
  }

  capture(w, { kind, x, y }, cx) {
    this.ritual(w, kind, x, y, attempt(this.bagged.table, w.rarity, kind), cx);
  }

  // It plays by itself, so another ball can be thrown meanwhile.
  ritual(w, kind, x, y, how, cx) {
    Object.assign(w, this.box(w), { moving: false, to: null });
    const c = { id: ++this.leg, w, x, y, kind, since: Date.now(), done: false, ...how };
    c.sounds = soundsOf(c, w.rarity);
    this.tries.push(c);
    this.remove(w, cx);
    this.play(c, cx);
  }

  play(c, cx) {
    if (!this.tries.includes(c)) return; // cleared
    const ms = Date.now() - c.since, end = endsAt(c), last = c.mode !== "back" && this.sheets[effectsOf(c.w.rarity)[c.caught ? "caught" : "escape"]];
    while (c.sounds[0]?.[0] <= ms) playSound(`${SOUNDS}/${c.sounds.shift()[1]}.mp3`);
    if (!c.done && ms >= end + (c.caught ? 0 : FREE)) {
      c.done = true;
      if (c.caught && !c.mode) {
        notify({ title: `${c.w.name} capturado!` });
        setShared("critter.party", [...party(), { key: `${Date.now()}-${c.id}`, id: c.w.id, ball: c.kind, at: Date.now(), walked: c.w.walked }]);
      } else if (!c.caught) {
        // Free again: it reacts where it was, then goes on.
        Object.assign(c.w, { state: "walk", hold: false, ticks: null });
        this.walkers.push(c.w);
        this.perform(react(c.w, feeling(this.feel, c.mode ? "released" : "escaped", c.w), this.acts, this.feel), cx);
      }
    }
    cx.notify();
    if (ms < end + (last?.frames ?? 0) * (last?.ms ?? 0)) return void cx.timer.after(16, (cx) => this.play(c, cx));
    this.tries = this.tries.filter((other) => other !== c);
  }

  home(cx) {
    this.ball?.timer?.cancel();
    this.ball = null;
    setShared("critter.ball", "home");
    cx.notify();
  }

  // One column of the ball's strip, centered on x, y.
  ballAt(kind, x, y, turn = 0) {
    return div().absolute().left(x - BALL / 2).top(y - BALL / 2).size(BALL).overflow_hidden()
      .child(image(`mods/critter/balls/${kind}.png`).absolute().top(0)
        .left(-BALL * (((turn % TURNS) + TURNS) % TURNS)).w(BALL * TURNS).h(BALL));
  }

  // The frame it was in, `size` times as big, shrinking towards the ball.
  shrunk({ w, x, y }, size) {
    const { art: { body, sheet }, tick, act, face, shown } = w;
    let file = null, box = { x: w.x, y: w.y, w: w.width, h: w.height }, column = 0, columns = 1;
    if (sheet) {
      const [name, way] = shown ?? [act, face], a = sheet[name];
      file = a.file(way);
      box = { x: w.x + a.x - body[0], y: w.y + a.y - body[1], w: a.w, h: a.h };
      [column, columns] = [a.order[tick % a.order.length], a.frames];
    } else {
      const files = w.art[w.dir > 0 ? "right" : "left"];
      file = files[2] ?? files[0];
    }
    const width = box.w * size, height = box.h * size;
    return div().absolute().left(x + (box.x - x) * size).top(y + (box.y - y) * size).w(width).h(height).overflow_hidden()
      .child(image(file).absolute().left(-width * column).top(0).w(width * columns).h(height));
  }

  // A sheet of effects/ around x, y, `ms` after it began. Out of its time it is mounted but unseen,
  // so it is already loaded when its time comes.
  effect(name, x, y, ms = -1, loop = false) {
    const a = this.sheets[name];
    if (!a) return div();
    const n = Math.floor(ms / a.ms), on = ms >= 0 && (loop || n < a.frames), cell = on ? n % a.frames : 0;
    return div().absolute().left(x + a.x).top(y + a.y).w(a.w).h(a.h).overflow_hidden().opacity(on ? 1 : 0)
      .child(image(`mods/critter/effects/${name}.png`).absolute().left(-a.w * (cell % a.columns))
        .top(-a.h * Math.floor(cell / a.columns)).w(a.w * a.columns).h(a.h * a.rows));
  }

  catching(c) {
    const ms = Date.now() - c.since, { creature, drop, turn, ball, aura } = scene(ms, c), y = c.y + drop;
    const sheets = effectsOf(c.w.rarity), end = c.mode === "back" ? -1 : ms - endsAt(c);
    return div().id(`catch-${c.id}`).absolute().left(0).top(0).size(1)
      .when(Boolean(sheets.aura) && !c.mode, (el) => el.child(div().absolute().left(0).top(0).size(1).opacity(aura)
        .child(this.effect(sheets.aura, c.x, y, ms, true))))
      .child(this.effect(sheets.suck, c.x, c.y, ms))
      .when(creature > 0.02 && !(c.done && !c.caught), (el) => el.child(this.shrunk(c, creature)))
      .child(this.ballAt(c.kind, c.x, y, turn).opacity(ball))
      .child(this.effect(sheets[c.caught ? "caught" : "escape"], c.x, c.caught ? y : c.y, end));
  }

  evolving(c) {
    const ms = Date.now() - c.since, { now, white, size: k, aura } = look(ms), w = now ? c.next : c.w;
    const middle = { x: spot(w).x, y: w.y + w.height / 2 };
    // Swells from its feet. Both stay mounted, so a swap never flashes.
    const shape = ({ x, y, art: { body, sheet: { idle: a } }, id }, on) => {
      return div().absolute().left(x - body[0] + a.x * k).top(y - body[1] + a.y * k).w(a.w * k).h(a.h * k).overflow_hidden().opacity(on ? 1 : 0)
        .child(image(a.file(0)).absolute().left(-a.w * k * a.order[0]).top(0).w(a.w * k * a.frames).h(a.h * k))
        .child(image(`mods/critter/sprites/${id}/glow.png`).absolute().left(0).top(0).w(a.w * k).h(a.h * k).opacity(white));
    };
    return div().id(`evolve-${c.id}`).absolute().left(0).top(0).size(1)
      .child(div().absolute().left(0).top(0).size(1).opacity(aura).child(this.effect("evolving", middle.x, middle.y, ms, true)))
      .when(!c.done, (el) => el.child(shape(c.w, !now)).child(shape(c.next, now)))
      .child(this.effect("evolved", middle.x, middle.y, ms - BURST));
  }

  hanging(t, width) {
    const left = Math.max(8, Math.min(this.menu.x - width / 2, this.size().width - width - 8));
    return div().id(`${this.menu.what}-menu`).absolute().left(left).top(this.menu.y + 16).w(width).p(4)
      .bg(t.popover).border_1().border_color(t.border).rounded(8).shadow_lg()
      .on_mouse_down_out((_e, cx) => this.close(cx))
      .on_mouse_down("left", (_e, cx) => cx.stop_propagation())
      .on_key_down((e, cx) => { if (e.key === "escape") this.close(cx); });
  }

  // A line to type in.
  field(t, input) {
    return Input.new(input).h(26).px(8).items_center().rounded(6).border(1).border_color(t.border).bg(t.background)
      .text_size(12).text_color(t.foreground);
  }

  press(t, id, text, label, run, on = true) {
    return div().id(id).h(26).flex().items_center().justify_center().rounded(6).text_size(12).text_color(t.foreground)
      .accessibility_label(label).opacity(on ? 1 : 0.35)
      .when(on, (el) => el.hover((s) => s.bg(t.hover)).cursor_pointer().on_click((_e, cx) => run(cx)))
      .child(text);
  }

  // How many times more visits than pokedex.json says.
  spawnsMenu(t) {
    const now = times(), off = Boolean(shared("critter.off"));
    const set = (n, cx) => { this.multiply(n, cx); this.many.set_value(written(n)); };
    return this.hanging(t, 190).flex().flex_col().gap(4)
      .child(div().px(4).pt(2).text_size(12).text_color(t.muted).child("Multiplicar aparições por"))
      .child(this.field(t, this.many))
      .child(div().flex().children(TIMES.map((n) => this.press(t, `times-${n}`, `${n}×`, `${n} times`, (cx) => set(n, cx)).flex_1()
        .when(n === now, (el) => el.bg(t.selected).text_color(t.accent)))))
      .child(off ? this.press(t, "times-on", "Desligado: ligar", "Turn visits on", (cx) => this.turn("on", cx)).text_color(t.accent)
        : div().px(4).pb(2).text_size(11).text_color(t.muted).child(this.dex ? `Cerca de ${written(perHour(this.dex, now))} por hora` : ""));
  }

  bagMenu(t) {
    return this.hanging(t, 160).flex().flex_col().children(this.bagged.balls.map(({ id, name }) => {
      const left = shared("critter.balls")?.count[id] ?? 0;
      return div().id(`bag-${id}`).h(32).px(6).gap(8).flex().items_center().rounded(6)
        .accessibility_label(`${name}: ${left}`).opacity(left > 0 ? 1 : 0.35)
        .when(left > 0, (el) => el.hover((s) => s.bg(t.hover)).cursor_grab()
          .on_mouse_down("left", (e, cx) => this.take(id, e, cx)))
        .child(div().relative().size(BALL).flex_none().child(this.ballAt(id, BALL / 2, BALL / 2)))
        .child(div().flex_1().text_size(12).text_color(t.foreground).child(name))
        .child(div().text_size(12).text_color(t.muted).child(String(left)));
    }));
  }

  // The newest first. Who is out shows its empty ball.
  partyMenu(t) {
    const all = party().length, menu = this.hanging(t, all ? CELL * 4 + 10 : 190);
    if (!all) return menu.child(div().p(8).text_size(12).text_color(t.muted).child("Nenhum Pokémon ainda"));
    const { page, pages, from, here, found } = this.shelf();
    const turn = (id, text, label, to) => this.press(t, id, text, label, (cx) => this.turnTo(to, cx), to >= 0 && to < pages).w(34).text_size(18);
    return menu.child(this.field(t, this.wanted)).child(div().id("party-list").flex().flex_wrap().content_start().mt(4)
      // As tall as a full page while there are more, so the arrows stay under the cursor.
      .when(pages > 1, (el) => el.h(CELL * PAGE / 4))
      .when(!here.length, (el) => el.child(div().p(8).text_size(12).text_color(t.muted).child("Ninguém com essa busca")))
      .children(here.map((p) => {
      const out = this.outside(p.key), face = this.faces[p.id], name = face?.name ?? p.id;
      return div().id(`party-${p.key}`).size(CELL).flex_none().flex().flex_col().items_center().justify_end().pb(4).rounded(6)
        .hover((s) => s.bg(t.hover)).cursor_pointer().accessibility_label(out ? `${name}: call back` : `${name}: let out`)
        .on_mouse_down("left", (e, cx) => {
          cx.stop_propagation();
          if (!out) this.take(p.ball, e, cx, p);
          else if (out !== true) this.recall(out, p.ball, cx);
        })
        .child(div().relative().w(CELL).flex_1()
          .child(out ? this.ballAt(p.ball, CELL / 2, 26).opacity(0.45) : face ? this.portrait(face.art, CELL / 2, 26) : div()))
        // How close it is to evolving.
        .when(Boolean(face?.evolves?.length), (el) => el.child(div().w(CELL - 24).h(2).rounded(1).bg(t.border)
          .child(div().h(2).rounded(1).bg(t.accent).w((CELL - 24) * Math.min(1, (out?.walked ?? p.walked ?? 0) / needs(face, this.dex.evolution))))))
        .child(div().max_w(CELL - 4).text_size(10).text_color(out ? t.accent : t.foreground).truncate().child(name));
    })))
      .when(pages > 1, (el) => el.child(div().flex().items_center().mt(4)
        .child(turn("party-back", "‹", "Newer", page - 1))
        .child(div().flex_1().flex().justify_center().text_size(11).text_color(t.muted).child(`${from + 1}–${from + here.length} de ${found}`))
        .child(turn("party-on", "›", "Older", page + 1))));
  }

  // Standing, facing you, small enough for its cell.
  portrait({ sheet, right, aspect }, x, y) {
    const a = sheet?.idle ?? { w: 44 * Math.min(1, aspect), h: 44 / Math.max(1, aspect), frames: 1, order: [0], file: () => right[2] ?? right[0] };
    const k = Math.min(1, 46 / Math.max(a.w, a.h)), w = a.w * k, h = a.h * k;
    return div().absolute().left(x - w / 2).top(y - h / 2).w(w).h(h).overflow_hidden()
      .child(image(a.file(0)).absolute().left(-w * a.order[0]).top(0).w(w * a.frames).h(h));
  }

  // A window of one frame over each file. Mounted: the one that shows, the next while it loads,
  // and the one for being grabbed, so a swap never flashes.
  frames({ art: { body, sheet }, tick, act, face, shown }) {
    const files = new Map();
    for (const [name, way] of [["idle", 0], [act, face], shown ?? [act, face]]) files.set(sheet[name].file(way), name);
    const on = shown && sheet[shown[0]].file(shown[1]);
    return [...files].map(([file, name]) => {
      const { x, y, w, h, order, frames } = sheet[name];
      return div().absolute().left(x - body[0]).top(y - body[1]).w(w).h(h).overflow_hidden().opacity(file === on ? 1 : 0)
        .child(image(file).absolute().left(-w * order[tick % order.length]).top(0).w(w * frames).h(h));
    });
  }

  // All five tilts stay mounted, for the same reason.
  tilts(w) {
    const files = w.art[w.dir > 0 ? "right" : "left"];
    const shown = files.length > 1 ? w.sway[w.tick % w.sway.length] : 0;
    return div().id("body").absolute().left(0).top(0).w(w.width).h(w.height)
      .when(w.moving, (el) => el.loop("top", { from: 0, to: w.bob, period: w.step }))
      .children(files.map((file, i) =>
        image(file).absolute().left(0).top(0).w(w.width).h(w.height).opacity(i === shown ? 1 : 0)));
  }

  // Over the highest point of what it is doing (a hop goes up), or as high as the window lets it.
  balloon(w) {
    const { width } = this.size(), left = (w.width - EMOTE) / 2, at = w.moving ? w.to : w;
    const { body, sheet } = w.art, head = sheet ? Math.max(-60, sheet[(w.shown ?? [w.act])[0]].y - body[1]) : 0;
    return div().id("balloon").absolute().left(Math.max(-at.x, Math.min(left, width - EMOTE - at.x))).top(Math.max(head - EMOTE, -at.y)).size(EMOTE)
      .child(div().id("bob").absolute().left(0).top(0).size(EMOTE).loop("top", { from: 0, to: -3, period: 900 })
        .child(image(`mods/critter/emotes/${w.mood.emote}.png`).size(EMOTE)));
  }

  creature(w) {
    const at = w.moving ? w.to : w, glide = { duration: w.ms, easing: "linear" };
    return div().id(`walk-${w.leg}`).absolute().top(at.y).left(at.x)
      .w(w.width).h(w.height + w.bob)
      // On from the first frame: added together with the target, it would jump there.
      .when(w !== this.holding, (el) => el.transition("left", glide).transition("top", glide))
      .map((el) => w.art.sheet ? el.children(this.frames(w)) : el.child(this.tilts(w)))
      // Only the drawing can be grabbed. A sheet's box is the drawing; the others have an empty margin.
      .child(div().id("hold").absolute()
        .map((el) => w.art.sheet ? el.left(0).top(0).w(w.width).h(w.height)
          : el.left(w.width * 0.12).top(w.height * 0.17).w(w.width * 0.76).h(w.height * 0.68 + w.bob))
        .cursor_grab()
        .on_mouse_down("left", (e, cx) => this.grab(w, e, cx)))
      .when(Boolean(w.mood), (el) => el.child(this.balloon(w)));
  }

  render(cx) {
    const ask = shared("critter.menu");
    if (ask && ask.at !== this.asked) {
      this.asked = ask.at;
      cx.timer.after(0, (cx) => this.open(ask, cx)); // not while drawing
    }
    // The stage is one px at the window's top left and everything hangs out of it. A stage
    // as big as the window would sit between the mouse wheel and the terminals.
    const b = this.ball;
    return div().id("critter").size(2)
      .on_window_mouse_move((e, cx) => {
        const down = e.pressed_button === "left";
        if (this.holding) down ? this.drag(e, cx) : this.drop(cx);
        if (this.ball?.held) down || this.ball.loose ? this.carry(e, cx) : this.letGo(cx);
      })
      .on_window_mouse_up("left", (_e, cx) => {
        if (this.holding) this.drop(cx);
        if (this.ball?.held && !this.ball.loose) this.letGo(cx);
      })
      .child(Popup.new("critter-layer", div().size(1)).anchor("top_left")
        .when(Boolean(this.walkers.length || b || this.menu || this.tries.length || this.changing.length || this.finds.length), (el) => el.content(
          div().id("critter-stage").relative().size(1)
            // From here in, 0,0 is the window's corner, as everywhere else in this mod.
            .child(div().absolute().left(-STAGE_X).top(-STAGE_Y / (settings().zoom ?? 1)).size(1)
              .children(this.walkers.map((w) => this.creature(w)))
              .children(this.tries.map((c) => this.catching(c)))
              .children(this.changing.map((c) => this.evolving(c)))
              .children(this.finds.map((f) => this.finding(f)))
              // A ball is out: have ready what a hit on anyone here would need.
              .when(Boolean(b), (el) => el.children([...new Set(this.walkers.filter((w) => !w.member).flatMap((w) => Object.values(effectsOf(w.rarity))))]
                .map((name) => this.effect(name, 0, 0))))
              .when(Boolean(this.menu), (el) => el.child(this[`${this.menu.what}Menu`](theme())))
              .when(Boolean(b), (el) => el.child(this.ballAt(b.kind, b.x, b.y, Math.round(b.angle / (2 * Math.PI) * TURNS))
                .id("ball").when(b.loose, (el) => el.cursor_grab().on_mouse_down("left", (e, cx) => this.take(b.kind, e, cx)))))))));
  }
}
