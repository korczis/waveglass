#{
  name: #{ en: "Binary phase shift keying", cs: "Dvoustavové klíčování fázovým zdvihem" }, short: "BPSK",
  summary: #{
    en: "The carrier has two opposite phases, one for zero and one for one. Slow but very robust; GPS satellites use it.",
    cs: "Nosná má dvě opačné fáze, jednu pro nulu a druhou pro jedničku. Pomalé, ale velmi odolné; používají je družice GPS.",
  },
  facts: [
    #{ key: "states", value: 2,
       note: #{ en: "The constellation has two points on one line.", cs: "Konstelační diagram má dva body na jedné přímce." },
       cite: #{ source: "itu-r-sm328", at: "Annex 6, § 1.1; PDF page 57", quote: "this modulation is characterized by one-dimensional signal space (N = 1) and two message points" } },
    #{ key: "bits_per_symbol", value: 1,
       note: #{ en: "In 5G NR one bit is mapped to each BPSK symbol.", cs: "V 5G NR se na každý symbol BPSK zobrazuje jeden bit." },
       cite: #{ source: "3gpp-ts-38211", at: "clause 5.1.2; PDF page 18", quote: "In case of BPSK modulation, bit b(i) is mapped to complex-valued modulation symbol" } },
  ],
  statements: [
    #{ text: #{ en: "The two signals are exact opposites, 180 degrees apart.", cs: "Oba signály jsou přesně opačné, vzdálené 180 stupňů." },
       cite: #{ source: "itu-r-sm328", at: "Annex 6, § 1.1; PDF page 57", quote: "The two signals are referred to as antipodal signals." } },
    #{ text: #{ en: "Both components of the GPS L1 signal are BPSK modulated.", cs: "Obě složky signálu GPS L1 jsou modulovány BPSK." },
       cite: #{ source: "is-gps-200n", at: "section 3.2.3; PDF page 31", quote: "Each carrier component is bi-phase shift key (BPSK) modulated by a separate bit train." } },
    #{ text: #{ en: "Unfiltered BPSK disturbs neighbouring channels: its energy falls off slowly.", cs: "Nefiltrované BPSK ruší sousední kanály: jeho energie klesá pomalu." },
       cite: #{ source: "itu-r-sm328", at: "Annex 7, § 3; PDF page 84", quote: "the adjacent channel energy reduces very slowly with offset from the carrier frequency." } },
  ],
  formulas: [
    #{ text: "s₁,₂(t) = ±√(2E_b/T_b)·cos(2πf_c t)", meaning: #{ en: "The bit decides only the sign of the carrier.", cs: "Bit rozhoduje jen o znaménku nosné." },
       cite: #{ source: "itu-r-sm328", at: "Annex 6, § 1.1, Eq. (17) and (18); PDF page 56", quote: "the symbols “1” and “0” are represented by the two signals s1(t) and s2(t)" } },
  ],
  recognise: #{
    en: "A hump with a zero on each side at the symbol rate when unfiltered. Squaring the signal turns it into a single line at twice the carrier.",
    cs: "Bez filtrace kopeček s nulou po každé straně ve vzdálenosti symbolové rychlosti. Umocněním na druhou vznikne jediná čára na dvojnásobku nosné.",
    source: "itu-r-sm1600",
  },
  gaps: [
    #{ en: "The cited source supports only the test of raising the signal to a power; the rest of the description of the signal's appearance is not backed by a source.", cs: "Citovaný zdroj dokládá jen zkoušku umocněním signálu; zbytek popisu vzhledu signálu není zdrojem doložen." },
  ],
}
