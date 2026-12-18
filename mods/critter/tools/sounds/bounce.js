// Catch: the ball drops and bounces once (the 2nd knock 0.22 s later, softer).
setcps(1)
const knock = (n, g) => stack(
  note(n).s("sine").penv(10).pdecay(0.025).attack(0.001).decay(0.07).sustain(0).gain(g),
  s("pink").lpf(2200).hpf(300).attack(0.001).decay(0.025).sustain(0).gain(g * 0.5),
)
stack(knock("g2", 0.5), knock("b2", 0.24).late(0.22)).mask("<1 0 0 0>")
