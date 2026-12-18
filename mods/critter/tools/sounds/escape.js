// Catch: it broke free. The ball snaps open, the cloud, and two falling notes, no drama.
setcps(1)
stack(
  note("c3").s("sine").penv(18).pdecay(0.05).attack(0.001).decay(0.14).sustain(0).gain(0.5),
  s("pink").lpf(3200).hpf(250).attack(0.002).decay(0.16).sustain(0).gain(0.36),
  note("g4").s("triangle").attack(0.004).decay(0.12).sustain(0).gain(0.14).late(0.16),
  note("d#4").s("triangle").attack(0.004).decay(0.24).sustain(0).gain(0.14).late(0.29),
).room(0.15).mask("<1 0 0 0>")
