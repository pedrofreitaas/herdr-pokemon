// Catch: each rock of the ball. Two wooden taps, "tick-tock": suspense, no melody.
setcps(1)
const tap = (n, g) => stack(
  note(n).s("triangle").penv(5).pdecay(0.02).attack(0.001).decay(0.06).sustain(0).gain(g),
  s("white").bandf(2600).bandq(3).attack(0.001).decay(0.014).sustain(0).gain(g * 0.5),
)
stack(tap("c4", 0.3), tap("g3", 0.22).late(0.14)).room(0.12).mask("<1 0 0 0>")
