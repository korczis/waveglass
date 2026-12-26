#{
  name: #{ en: "DFT-spread OFDM", cs: "OFDM s rozprostřením pomocí DFT" }, short: "DFT-s-OFDM (SC-FDMA)",
  summary: #{
    en: "OFDM with one step before it: a Fourier transform spreads every symbol over all the carriers in use, so the sum behaves like a single fast carrier with smaller peaks. Phones send to the network with it in LTE and can in 5G.",
    cs: "OFDM s jedním krokem navíc: Fourierova transformace rozprostře každý symbol přes všechny použité nosné, takže součet se chová jako jediná rychlá nosná s menšími špičkami. V LTE takto telefony vysílají do sítě, v 5G mohou.",
  },
  wave: #{ kind: "precoded", states: 64 },
  statements: [
    #{ text: #{ en: "The LTE uplink is built on it, under the name single-carrier FDMA.", cs: "Stojí na něm směr od telefonu v síti LTE, pod názvem FDMA s jednou nosnou." },
       cite: #{ source: "3gpp-ts-36300", at: "clause 5.2.1; PDF page 71", quote: "the uplink transmission scheme is based on single-carrier FDMA, more specifically DFTS-OFDM" } },
    #{ text: #{ en: "In 5G the spreading is an optional step before ordinary OFDM.", cs: "V 5G je rozprostření volitelným krokem před běžným OFDM." },
       cite: #{ source: "3gpp-ts-38300", at: "clause 5.1; PDF page 33", quote: "conventional OFDM using a CP with a transform precoding function performing DFT spreading that can be disabled or enabled" } },
    #{ text: #{ en: "The LTE uplink spaces its carriers 15 kHz apart.", cs: "Nosné jsou ve směru od telefonu LTE od sebe 15 kHz." },
       cite: #{ source: "3gpp-ts-36300", at: "clause 5.2.1; PDF page 71", quote: "The uplink sub-carrier spacing Δf = 15 kHz" } },
    #{ text: #{ en: "It was chosen because its peaks stand lower over the mean than those of OFDM.", cs: "Zvolilo se proto, že jeho špičky ční nad průměrem méně než u OFDM." },
       cite: #{ source: "pitaval-2025", at: "section I.B; PDF page 2", quote: "DFT-s-OFDM, which incorporates a DFT precoding stage, has been adopted for UL transmission since 4G due to its inherently lower PAPR" } },
  ],
  formulas: [
    #{ text: "y(k) = (1/√M)·Σ x(i)·exp(−j2πik/M)", meaning: #{ en: "The M symbols of a block become M values for the carriers, each a mixture of all of them.", cs: "Z M symbolů bloku vznikne M hodnot pro nosné, každá je směsí všech." },
       cite: #{ source: "3gpp-ts-36211", at: "clause 5.3.3; PDF page 30", quote: "each corresponding to one SC-FDMA symbol. Transform precoding shall be applied according to" } },
    #{ text: "M_RB = 2^α₂ · 3^α₃ · 5^α₅", meaning: #{ en: "LTE allows only widths whose number of blocks of 12 carriers has no prime factor other than 2, 3 and 5.", cs: "LTE dovoluje jen šířky, u nichž počet bloků po 12 nosných nemá jiné prvočinitele než 2, 3 a 5." },
       cite: #{ source: "3gpp-ts-36211", at: "clause 5.3.3; PDF page 30", quote: "represents the bandwidth of the PUSCH in terms of resource blocks, and shall fulfil" } },
  ],
  recognise: #{
    en: "The same rectangular block as OFDM. ITU looks for it by auto-correlation, as for OFDM, because of the repeated piece of each symbol.",
    cs: "Stejný obdélníkový blok jako OFDM. ITU ji hledá autokorelací jako OFDM, díky zopakované části každého symbolu.",
    source: "itu-r-sm1600",
  },
  gaps: [
    #{ en: "The cited source supports only auto-correlation as the way to find it; the rest of the description of the signal's appearance is not backed by a source.", cs: "Citovaný zdroj dokládá jen autokorelaci jako způsob hledání; zbytek popisu vzhledu signálu není zdrojem doložen." },
    #{ en: "By how many decibels its peaks are lower than those of OFDM is not given, because it depends on the constellation and the filter.", cs: "O kolik decibelů jsou špičky nižší než u OFDM, zde není, protože to závisí na konstelaci a na filtru." },
    #{ en: "The wave drawn here has 64 carriers for the sake of the picture; LTE itself allots carriers by twelves.", cs: "Zde kreslená vlna má 64 nosných jen kvůli obrázku; samotné LTE přiděluje nosné po dvanácti." },
  ],
}
