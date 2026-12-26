// The other way round: b bits need 2^b states.
#{
  name: #{ en: "Number of states from the bits in a symbol", cs: "Počet stavů z počtu bitů v symbolu" },
  formula: "M = 2ᵇ",
  needs: ["bits_per_symbol"], gives: "states", within: 0.0,
  why: #{
    en: "To tell b bits at once a symbol must be one of 2ᵇ, because each bit doubles the number of messages.",
    cs: "Aby symbol sdělil b bitů najednou, musí být jedním z 2ᵇ, protože každý bit počet zpráv zdvojnásobí.",
  },
  compute: |f| 2.0 ** f.bits_per_symbol,
}
