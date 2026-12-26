#{
  name: #{ en: "Length of a frame from its bits", cs: "Délka rámce z počtu jeho bitů" },
  formula: "T = N / R",
  needs: ["frame_bits", "bit_rate"], gives: "frame_duration", within: 0.02,
  why: #{
    en: "Bits sent one after another at a steady rate take as long as there are of them divided by that rate.",
    cs: "Bity vysílané jeden po druhém stálou rychlostí trvají tolik, kolik jich je, děleno touto rychlostí.",
  },
  compute: |f| f.frame_bits / f.bit_rate,
}
