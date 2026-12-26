// A HackRF behind a mast amplifier: its own amplifier would overload it, so there is no switch for it,
// and the gains stop where the noise floor no longer falls. The steps are computed, not typed.
let hackrf = base("hackrf");
let quiet = [];
for g in hackrf.gains {
  g.max = g.min + (g.max - g.min) / 2 / g.step * g.step;
  g["default"] = g.min + g.step;
  quiet.push(g);
}
compose([hackrf, #{
  label: "HackRF behind a mast amplifier",
  tested: false,
  note: "The HackRF's record without its amplifier and with half of each gain.",
  gains: quiet,
  switches: [],
}])
