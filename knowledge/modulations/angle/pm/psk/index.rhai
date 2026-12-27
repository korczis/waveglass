#{
  name: #{ en: "Phase shift keying", cs: "Klíčování fázovým zdvihem" }, short: "PSK",
  summary: #{
    en: "Digital data turn the phase of the carrier to one of several fixed angles.",
    cs: "Číslicová data natáčejí fázi nosné do jednoho z několika pevných úhlů.",
  },
  wave: #{ kind: "phase", states: 16, roll: 0.35 },
  sort: "states",
  statements: [
    #{ text: #{ en: "The common orders are 2 (BPSK), 4 (QPSK) and 8 (8-PSK).", cs: "Běžné počty stavů jsou 2 (BPSK), 4 (QPSK) a 8 (8-PSK)." },
       cite: #{ source: "itu-r-sm328", at: "Annex 6, § 1.2, text above Figure 27; PDF page 59", quote: "for M = 4 we have the QPSK spectrum, and for M = 8 we have the 8-PSK spectrum." } },
    #{ text: #{ en: "The envelope is constant only without filtering; real, filtered PSK varies strongly in strength.", cs: "Obálka je konstantní jen bez filtrace; skutečné, filtrované PSK výrazně kolísá v síle." },
       cite: #{ source: "itu-r-sm328", at: "Annex 6, § 1.4; PDF page 63", quote: "BPSK and QPSK when filtered exhibit strong amplitude variations, compared with constant envelope for the unfiltered case." } },
    #{ text: #{ en: "A 4-state PSK link with 10 Mbit/s is designated 10M0G7D.", cs: "Spoj se čtyřstavovým PSK a rychlostí 10 Mbit/s má označení 10M0G7D." },
       cite: #{ source: "cfr47-2-202", at: "§ 2.202(g) table, Phase Shift Keying", quote: "10M0G7D" } },
    #{ text: #{ en: "It is valued for few errors at a given signal-to-noise ratio.", cs: "Cení se pro malý počet chyb při daném poměru signálu k šumu." },
       cite: #{ source: "itu-r-sm328", at: "Annex 6, § 1; PDF page 56", quote: "BPSK and QPSK advantages are in the low probability of error at a given signal-to-noise ratio" } },
    #{ text: #{ en: "In the differential forms (DBPSK, DQPSK, D8PSK) the data lie in the change of phase, not in the phase itself; VDL Mode 2 is an example.", cs: "V diferenčních podobách (DBPSK, DQPSK, D8PSK) nese data změna fáze, nikoli fáze sama; příkladem je VDL Mode 2." },
       cite: #{ source: "etsi-en-301841-1", at: "clause 5.3; PDF page 13", quote: "transmitted as changes in phase rather than absolute phase" } },
  ],
  formulas: [
    #{ text: "B_n = 2·R·K / log₂S", meaning: #{ en: "R is the bit rate, S the number of phases, K a filtering factor.", cs: "R je bitová rychlost, S počet fází, K činitel závislý na filtraci." },
       cite: #{ source: "cfr47-2-202", at: "§ 2.202(g) table, Phase Shift Keying", quote: "Bn = 2RK/log2 S" } },
  ],
  recognise: #{
    en: "A featureless hump without a carrier line. Raising the samples to the M-th power brings out a spectral line that reveals the number of phases.",
    cs: "Kopeček bez rysů a bez čáry nosné. Umocnění vzorků na M-tou vyvolá ve spektru čáru, která prozradí počet fází.",
    source: "itu-r-sm1600",
  },
  gaps: [
    #{ en: "The cited source supports only the test of raising the signal to a power; the rest of the description of the signal's appearance is not backed by a source.", cs: "Citovaný zdroj dokládá jen zkoušku umocněním signálu; zbytek popisu vzhledu signálu není zdrojem doložen." },
  ],
}
