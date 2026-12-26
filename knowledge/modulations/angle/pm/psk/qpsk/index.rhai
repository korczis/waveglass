#{
  name: #{ en: "Quadrature phase shift keying", cs: "Čtyřstavové klíčování fázovým zdvihem" }, short: "QPSK",
  summary: #{
    en: "Four phases a quarter turn apart, two bits in each symbol: twice the data of BPSK in the same band.",
    cs: "Čtyři fáze po čtvrtině otáčky, v každém symbolu dva bity: dvojnásobek dat oproti BPSK ve stejném pásmu.",
  },
  facts: [
    #{ key: "bits_per_symbol", value: 2,
       note: #{ en: "Bits are taken in pairs, one pair for each symbol.", cs: "Bity se berou po dvojicích, na každý symbol jedna dvojice." },
       cite: #{ source: "3gpp-ts-38211", at: "clause 5.1.3; PDF page 18", quote: "In case of QPSK modulation, pairs of bits," } },
    #{ key: "states", value: 4,
       note: #{ en: "There are four signalling states.", cs: "Stavy jsou čtyři." },
       cite: #{ source: "cfr47-2-202", at: "§ 2.202(g) table, Phase Shift Keying", quote: "by use of phase shift keying with 4 signaling states" } },
  ],
  statements: [
    #{ text: #{ en: "Filtered QPSK varies strongly in strength, so it needs a linear amplifier.", cs: "Filtrované QPSK výrazně kolísá v síle, potřebuje proto lineární zesilovač." },
       cite: #{ source: "itu-r-sm328", at: "Annex 6, § 1.4; PDF page 63", quote: "Any non-linearity in the high power amplifier for filtered PSK causes the sidebands to reappear." } },
    #{ text: #{ en: "At the same bit rate its main spectral lobe is narrower than that of BPSK.", cs: "Při stejné bitové rychlosti je jeho hlavní spektrální lalok užší než u BPSK." },
       cite: #{ source: "itu-r-sm328", at: "Annex 7, § 3; PDF page 84", quote: "Unfiltered QPSK and OQPSK have a narrower main lobe" } },
    #{ text: #{ en: "Without filtering the band holding 99 % of the power is about six times the bit rate.", cs: "Bez filtrace je pásmo s 99 % výkonu přibližně šestinásobkem bitové rychlosti." },
       cite: #{ source: "itu-r-sm328", at: "Annex 6, § 1.2; PDF page 59", quote: "The occupied bandwidth of the QPSK signal in MHz according to β = 1% criteria can be computed" } },
    #{ text: #{ en: "QPSK is one of the constellations of the carriers in DVB-T television.", cs: "QPSK je jednou z konstelací nosných v televizi DVB-T." },
       cite: #{ source: "etsi-en-300744", at: "clause 4.3.5; PDF page 21", quote: "frame are modulated using either QPSK, 16-QAM, 64-QAM, non-uniform 16-QAM or non-uniform 64-QAM" } },
  ],
  formulas: [
    #{ text: "B_n = 2·R·K / log₂4 = R·K", meaning: #{ en: "The band needed is about the bit rate times the filtering factor K.", cs: "Potřebné pásmo je přibližně bitová rychlost násobená činitelem filtrace K." },
       cite: #{ source: "cfr47-2-202", at: "§ 2.202(g) table, Phase Shift Keying", quote: "K = 1; S = 4; Bn = 10 MHz" } },
  ],
  recognise: #{
    en: "A smooth block with steep edges when filtered. Raising the samples to the fourth power brings out a spectral line.",
    cs: "Při filtraci hladký blok se strmými okraji. Umocnění vzorků na čtvrtou vyvolá ve spektru čáru.",
    source: "itu-r-sm1600",
  },
  gaps: [
    #{ en: "The bandwidth of unfiltered QPSK, six times the bit rate, is only approximate and is not confirmed by a second source.", cs: "Šířka pásma nefiltrovaného QPSK, šestinásobek bitové rychlosti, je jen přibližná a není potvrzena druhým zdrojem." },
    #{ en: "The cited source supports only the test of raising the signal to a power; the rest of the description of the signal's appearance is not backed by a source.", cs: "Citovaný zdroj dokládá jen zkoušku umocněním signálu; zbytek popisu vzhledu signálu není zdrojem doložen." },
  ],
}
