#{
  name: #{ en: "Differential eight-phase shift keying", cs: "Diferenční osmistavové klíčování fázovým zdvihem" }, short: "D8PSK",
  summary: #{
    en: "Three bits in every change of phase. Aircraft use it to exchange text data with the ground (VDL Mode 2).",
    cs: "V každé změně fáze jsou tři bity. Letadla jím vyměňují textová data se zemí (VDL Mode 2).",
  },
  facts: [
    #{ key: "bits_per_symbol", value: 3,
       note: #{ en: "VDL Mode 2 sends 3 bits per symbol as changes of phase, not as absolute phase.", cs: "VDL Mode 2 vysílá 3 bity na symbol jako změny fáze, nikoli jako absolutní fázi." },
       cite: #{ source: "etsi-en-301841-1", at: "clause 5.3; PDF page 13", quote: "differentially encoded with 3 bits per symbol transmitted as changes in phase rather than absolute phase." } },
  ],
  statements: [
    #{ text: #{ en: "VDL Mode 2 sends 10 500 symbols per second.", cs: "VDL Mode 2 vysílá 10 500 symbolů za sekundu." },
       cite: #{ source: "etsi-en-301841-1", at: "clause 6.1.6; PDF page 16", quote: "The Mode 2 symbol rate shall be 10 500 symbols/s" } },
    #{ text: #{ en: "That gives 31 500 bits per second.", cs: "To dává 31 500 bitů za sekundu." },
       cite: #{ source: "etsi-en-301841-1", at: "clause 6.1.6; PDF page 16", quote: "resulting in a nominal bit rate of 31 500 bits/s" } },
    #{ text: #{ en: "It is shaped by a raised cosine filter with factor 0.6.", cs: "Tvaruje je filtr s charakteristikou zvýšeného kosinu a činitelem 0,6." },
       cite: #{ source: "etsi-en-301841-1", at: "clause 5.3; PDF page 13", quote: "Mode 2 shall use D8PSK, using a raised cosine filter with α = 0,6" } },
    #{ text: #{ en: "The emission designator is 14K0G1DE.", cs: "Označení druhu vysílání je 14K0G1DE." },
       cite: #{ source: "etsi-en-301841-1", at: "clause 7.3; PDF page 21", quote: "The equipment shall use D8PSK modulation with the emission designator 14K0G1DE" } },
    #{ text: #{ en: "TETRA has a related variant, π/8-D8PSK, with 54 kbit/s.", cs: "TETRA má příbuznou variantu π/8-D8PSK s rychlostí 54 kbit/s." },
       cite: #{ source: "etsi-en-300392-2", at: "clause 5.3; PDF page 73", quote: "54 kbit/s for π/8-D8PSK." } },
  ],
  recognise: #{
    en: "In the VHF airband, short bursts about 14 kHz wide between the AM voice channels.",
    cs: "V leteckém pásmu VHF krátké shluky široké asi 14 kHz mezi hlasovými kanály AM.",
  },
  gaps: [
    #{ en: "The description of how this signal looks in a spectrum and a waterfall is not backed by a cited source.", cs: "Popis vzhledu tohoto signálu ve spektru a ve vodopádu není doložen citovaným zdrojem." },
  ],
}
