// Catch of a pseudo-legendary or legendary (2.4 s): the lock, a wide climb and an open chord that shimmers.
// Goes with the golden runes and fireworks. 1 cycle = 1 s.
setcps(1)
const ONCE = "<1 0 0 0 0 0 0 0>"
const lock = stack(
  note("d6").s("square").attack(0.001).decay(0.02).sustain(0).gain(0.07).lpf(4800),
  note("a1").s("sine").penv(14).pdecay(0.06).attack(0.001).decay(0.3).sustain(0).gain(0.5),
  s("pink").lpf(1800).attack(0.002).decay(0.22).sustain(0).gain(0.16),
)
const run = ["g4", "b4", "d5", "f#5", "a5", "b5"].map((n, i) =>
  note(n).s("triangle").attack(0.003).decay(0.14).sustain(0).gain(0.13).late(0.16 + i * 0.07))
const chord = ["g3", "d4", "a4", "b4", "f#5", "d6"].map((n, i) => stack(
  note(n).s("triangle").attack(0.01).decay(1.1).sustain(0).gain(0.11),
  note(n).s("sawtooth").lpf(1600).attack(0.03).decay(0.8).sustain(0).gain(0.035),
).clip(1.2).late(0.6 + i * 0.012))
const glitter = [0.8, 0.9, 1.04, 1.12, 1.26, 1.42, 1.5, 1.68].map((t, i) =>
  note(["d7", "a6", "f#7", "b6", "e7", "a7", "d7", "f#7"][i]).s("sine").attack(0.002).decay(0.12).sustain(0)
    .gain(0.045 - i * 0.003).clip(0.12).mask(ONCE).late(t))
stack(stack(lock, ...run, ...chord).mask(ONCE), ...glitter).room(0.35).roomsize(3)
