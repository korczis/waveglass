// A symbol carries so many bits, so the bits come so many times faster than the symbols.
#{
  name: #{ en: "Bit rate from symbol rate", cs: "Přenosová rychlost ze symbolové" },
  formula: "R = S · b",
  needs: ["symbol_rate", "bits_per_symbol"], gives: "bit_rate", within: 0.001,
  why: #{
    en: "Each symbol stands for the same number of bits, so the gross bit rate is the symbol rate times the bits in a symbol.",
    cs: "Každý symbol nese stejný počet bitů, takže hrubá přenosová rychlost je symbolová rychlost krát počet bitů v symbolu.",
  },
  compute: |f| f.symbol_rate * f.bits_per_symbol,
}
