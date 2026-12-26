#{
  name: #{ en: "Amplitude shift keying", cs: "Klíčování amplitudovým zdvihem" }, short: "ASK",
  summary: #{
    en: "Digital data switch the carrier between a few fixed strengths.",
    cs: "Číslicová data přepínají nosnou mezi několika pevnými úrovněmi síly.",
  },
  wave: #{ kind: "keyed", states: 4, index: 1.0 },
  statements: [
    #{ text: #{ en: "The depth is the difference between the level for 1 and for 0; in the CC1101 chip it is adjustable.", cs: "Hloubka je rozdíl mezi úrovní pro 1 a pro 0; v obvodu CC1101 ji lze nastavit." },
       cite: #{ source: "ti-cc1101", at: "section 16.3; PDF page 43", quote: "allows programming of the modulation depth (the difference between 1 and 0), and shaping of the pulse amplitude." } },
    #{ text: #{ en: "A US rule example uses four amplitude levels, that is 2 bits per symbol, for 5 Mbit/s.", cs: "Příklad v předpisu USA používá čtyři úrovně amplitudy, tedy 2 bity na symbol, pro 5 Mbit/s." },
       cite: #{ source: "cfr47-2-202", at: "§ 2.202(g) table, III-A.6, digital modulation using DSB-AM", quote: "Digital modulation used to send 5 megabits per second by use of amplitude modulation of the main carrier with 4 signaling states" } },
    #{ text: #{ en: "Its necessary bandwidth is computed in the same way as for PSK and QAM.", cs: "Nutná šířka pásma se počítá stejně jako u PSK a QAM." },
       cite: #{ source: "ntia-annex-j", at: "J.3.6; PDF page 6", quote: "Quadrature Amplitude Modulation (QAM) are all computed in the same manner as" } },
  ],
  formulas: [
    #{ text: "B_n = 2·R·K / log₂S", meaning: #{ en: "R is the bit rate, S the number of signalling states, K a filtering factor.", cs: "R je bitová rychlost, S počet stavů, K činitel závislý na filtraci." },
       cite: #{ source: "cfr47-2-202", at: "§ 2.202(g) table, III-A.6, digital modulation using DSB-AM", quote: "Bn = 2RK/log2 S" } },
  ],
  recognise: #{
    en: "One narrow signal on a fixed frequency; in the amplitude-versus-time view the level steps between fixed values.",
    cs: "Jeden úzký signál na pevném kmitočtu; v průběhu amplitudy v čase úroveň skáče mezi pevnými hodnotami.",
  },
  gaps: [
    #{ en: "The description of how this signal looks in a spectrum and a waterfall is not backed by a cited source.", cs: "Popis vzhledu tohoto signálu ve spektru a ve vodopádu není doložen citovaným zdrojem." },
    #{ en: "No standard that prescribes ASK with more than two levels is named here, because none was found among the freely readable ones.", cs: "Není zde uvedena žádná norma předepisující ASK s více než dvěma úrovněmi, protože se mezi volně čitelnými žádná nenašla." },
  ],
}
