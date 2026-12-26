// The index of frequency-shift keying: the distance of two neighbouring tones against the symbol rate.
#{
  name: #{ en: "Modulation index of FSK", cs: "Modulační index FSK" },
  formula: "h = 2 Δf / ((M − 1) S)",
  needs: ["fsk_deviation", "symbol_rate", "states"], gives: "modulation_index", within: 0.02,
  why: #{
    en: "The outer tones of M lie 2 Δf apart, so neighbours lie 2 Δf / (M − 1) apart; the index says how many symbol rates that is.",
    cs: "Krajní z M tónů leží 2 Δf od sebe, sousední tedy 2 Δf / (M − 1); index říká, kolik symbolových rychlostí to je.",
  },
  compute: |f| 2.0 * f.fsk_deviation / ((f.states - 1.0) * f.symbol_rate),
}
