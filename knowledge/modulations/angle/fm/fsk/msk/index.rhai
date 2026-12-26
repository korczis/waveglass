#{
  name: #{ en: "Minimum shift keying", cs: "Klíčování minimálním zdvihem" }, short: "MSK",
  summary: #{
    en: "FSK with the smallest frequency shift that still allows clean separation of the two tones, and with no jumps of phase.",
    cs: "FSK s nejmenším kmitočtovým odstupem, při němž lze oba tóny čistě rozlišit, a bez skoků fáze.",
  },
  facts: [
    #{ key: "modulation_index", value: 0.5,
       note: #{ en: "MSK is continuous-phase FSK with deviation ratio 0.5.", cs: "MSK je FSK se spojitou fází a poměrným zdvihem 0,5." },
       cite: #{ source: "itu-r-sm328", at: "Annex 6, § 3; PDF page 66", quote: "is a special case of continuous phase frequency shift keying (CPFSK) with deviation ratio equal to 0.5." } },
    #{ key: "constant_envelope", value: true,
       note: #{ en: "The envelope is constant, so simple non-linear amplifiers can be used.", cs: "Obálka je konstantní, takže lze použít jednoduché nelineární zesilovače." },
       cite: #{ source: "itu-r-sm328", at: "Annex 6, § 3; PDF page 66", quote: "The envelope of an MSK modulated RF carrier is constant and suffers little degradation from transmitting non-linear devices" } },
  ],
  statements: [
    #{ text: #{ en: "99 % of the power lies within 1.28 times the bit rate.", cs: "99 % výkonu leží v pásmu širokém 1,28násobek bitové rychlosti." },
       cite: #{ source: "itu-r-sm328", at: "Annex 6, § 3.2.2, Table 10; PDF page 68", quote: "99% 1.28 1.03 0.91 0.86 0.70" } },
    #{ text: #{ en: "It is equivalent to offset QPSK with half-sine pulses.", cs: "Je rovnocenné posunutému QPSK (OQPSK) s půlsinusovými impulzy." },
       cite: #{ source: "itu-r-sm328", at: "Annex 6, § 3; PDF page 66", quote: "in which the symbol pulse shape is a half cycle sinusoid rather than the basic non-filtered rectangular pulse." } },
    #{ text: #{ en: "The CC1101 chip supports MSK only above 26 kBd.", cs: "Obvod CC1101 podporuje MSK jen nad 26 kBd." },
       cite: #{ source: "ti-cc1101", at: "register MDMCFG2, MOD_FORMAT; PDF page 77", quote: "MSK is only supported for data rates above 26 kBaud" } },
  ],
  formulas: [
    #{ text: "B_n = 1.28·R (D = 0.25·R)", meaning: #{ en: "R is the bit rate; the peak deviation is a quarter of it.", cs: "R je bitová rychlost; největší zdvih je její čtvrtina." },
       cite: #{ source: "ntia-annex-j", at: "J.3.5, item 2, table; PDF page 6", quote: "MSK (unfiltered) .25R ∞ 1.28" } },
  ],
  recognise: #{
    en: "A single hump about 1.3 times the bit rate wide with weaker side humps; at constant level.",
    cs: "Jediný kopeček široký asi 1,3násobek bitové rychlosti se slabšími postranními kopečky; úroveň je stálá.",
  },
  gaps: [
    #{ en: "The description of how this signal looks in a spectrum and a waterfall is not backed by a cited source.", cs: "Popis vzhledu tohoto signálu ve spektru a ve vodopádu není doložen citovaným zdrojem." },
    #{ en: "The bandwidth of MSK is not settled between sources: ITU-R gives 1.28 times the bit rate, used here, while the US rules give 1.18 times.", cs: "Na šířce pásma MSK se zdroje neshodují: ITU-R udává 1,28násobek bitové rychlosti, který je použit zde, předpisy USA 1,18násobek." },
    #{ en: "No system that uses plain MSK is named, because no freely readable standard prescribing it was found.", cs: "Není zde uveden žádný systém s prostým MSK, protože se nenašla volně čitelná norma, která by je předepisovala." },
  ],
}
