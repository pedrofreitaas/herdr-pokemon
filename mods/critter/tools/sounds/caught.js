// Catch: the lock shuts and four notes rise in D major with a sixth. Short, since it plays a lot.
setcps(1)
const lock = stack(
  note("d6").s("square").attack(0.001).decay(0.02).sustain(0).gain(0.07).lpf(4800),
  note("d3").s("sine").penv(8).pdecay(0.03).attack(0.001).decay(0.08).sustain(0).gain(0.36),
)
const rise = ["d5", "f#5", "b5", "e6"].map((n, i) => stack(
  note(n).s("triangle").attack(0.003).decay(i === 3 ? 0.4 : 0.12).sustain(0).gain(0.15),
  note(n).add(note(12)).s("sine").attack(0.003).decay(i === 3 ? 0.5 : 0.1).sustain(0).gain(0.04),
).late(0.12 + i * 0.085))
stack(lock, ...rise).room(0.25).roomsize(2).mask("<1 0 0 0>")
