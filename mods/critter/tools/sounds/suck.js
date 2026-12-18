// Catch: hit and suction (0.8 s). Plays at the moment of the hit; the ball shuts at 0.85 s.
setcps(1)
const ONCE = "<1 0 0 0>"
const SUCK = 0.8
// the hit: a dry, clear tap
const hit = stack(
  note("a2").s("sine").penv(12).pdecay(0.04).attack(0.001).decay(0.1).sustain(0).gain(0.4),
  note("e6").s("triangle").attack(0.001).decay(0.08).sustain(0).gain(0.1),
)
// grains of light running inwards, faster and higher
const SCALE = ["a4", "b4", "d5", "e5", "g5", "a5", "b5", "d6", "e6", "g6", "a6", "b6", "d7", "e7"]
const grains = []
let t = 0.08
for (let i = 0; t < SUCK - 0.02; i++) {
  grains.push(note(SCALE[Math.min(i, SCALE.length - 1)]).s("sine").attack(0.003).decay(0.07).sustain(0)
    .gain(0.05 + 0.07 * (t / SUCK)).clip(0.08).late(t))
  t += 0.085 - 0.055 * (t / SUCK)
}
const pull = note("a3").s("triangle").penv(-19).pdecay(SUCK).attack(0.25).decay(0.1).sustain(0.8).release(0.02).gain(0.08).lpf(2600).clip(SUCK)
// the ball shuts
const shut = stack(
  note("a5").s("square").attack(0.001).decay(0.025).sustain(0).gain(0.07).lpf(4200),
  note("d3").s("sine").penv(9).pdecay(0.03).attack(0.001).decay(0.07).sustain(0).gain(0.32),
).late(SUCK + 0.03)
stack(hit, ...grains, pull, shut).mask(ONCE)
