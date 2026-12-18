// Catch: the ball leaves the hand. A short breath that rises and fades. 1 cycle = 1 s.
setcps(1)
const ONCE = "<1 0 0 0>"
stack(
  ...[0, 0.03, 0.06, 0.09, 0.12].map((t, i) => s("pink").bandf(700 + i * 420).bandq(1.6)
    .attack(0.012).decay(0.07).sustain(0).gain([0.2, 0.34, 0.3, 0.18, 0.08][i]).clip(0.1).late(t)),
  note("e4").s("sine").penv(-7).pdecay(0.12).attack(0.01).decay(0.12).sustain(0).gain(0.1),
).mask(ONCE)
