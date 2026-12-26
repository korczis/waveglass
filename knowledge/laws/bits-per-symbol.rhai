// A choice among M states is worth log2 M bits.
#{
  name: #{ en: "Bits in a symbol from the number of states", cs: "Počet bitů v symbolu z počtu stavů" },
  formula: "b = log₂ M",
  needs: ["states"], gives: "bits_per_symbol", within: 0.0,
  why: #{
    en: "A symbol that is one of M equally usable states tells log₂ M bits, a whole number when M is a power of two.",
    cs: "Symbol, který je jedním z M stejně použitelných stavů, sděluje log₂ M bitů, při M rovném mocnině dvou celé číslo.",
  },
  compute: |f| log2(f.states),
}
