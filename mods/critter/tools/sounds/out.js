// Party: the Pokémon leaves its ball. The snap of the escape, and two rising notes.
setcps(1)
stack(
  note("c4").s("sine").penv(14).pdecay(0.04).attack(0.001).decay(0.1).sustain(0).gain(0.4),
  s("pink").lpf(3600).hpf(400).attack(0.002).decay(0.1).sustain(0).gain(0.22),
  note("a4").s("triangle").attack(0.003).decay(0.1).sustain(0).gain(0.14).late(0.1),
  note("e5").s("triangle").attack(0.003).decay(0.22).sustain(0).gain(0.14).late(0.19),
).room(0.15).mask("<1 0 0 0>")
