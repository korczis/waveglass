#{
  name: #{ en: "Frequency hopping spread spectrum", cs: "Rozprostření spektra kmitočtovým skákáním" }, short: "FHSS",
  summary: #{
    en: "Transmitter and receiver jump together among many channels in an agreed order, so interference on one channel spoils only a moment.",
    cs: "Vysílač a přijímač společně přeskakují mezi mnoha kanály v dohodnutém pořadí, takže rušení na jednom kanálu pokazí jen okamžik.",
  },
  wave: #{ kind: "hopping", states: 16 },
  statements: [
    #{ text: #{ en: "The equipment occupies a number of frequencies in time, each for the so-called dwell time.", cs: "Zařízení postupně obsazuje řadu kmitočtů, každý po dobu zvanou doba setrvání." },
       cite: #{ source: "etsi-en-300328", at: "clause 3.1; PDF page 12", quote: "it occupies a number of frequencies in time, each for some period of time, referred to as the dwell time" } },
    #{ text: #{ en: "The next frequency is typically chosen pseudo-randomly.", cs: "Další kmitočet se zpravidla volí pseudonáhodně." },
       cite: #{ source: "itu-r-sm1055", at: "Annex 1, § 2; PDF page 3", quote: "Selection of the frequency to be transmitted is typically made in a pseudo-random manner" } },
    #{ text: #{ en: "In the European 2.4 GHz band non-adaptive equipment may transmit at most 15 ms on one frequency within the observation period.", cs: "V evropském pásmu 2,4 GHz smí neadaptivní zařízení na jednom kmitočtu vysílat nejvýše 15 ms za dobu pozorování." },
       cite: #{ source: "etsi-en-300328", at: "clause 4.3.1.4.3.1; PDF page 18", quote: "shall not be greater than 15 ms within any observation period" } },
    #{ text: #{ en: "Non-adaptive equipment there must use at least 5 frequencies, or more if they are close together.", cs: "Neadaptivní zařízení tam musí používat nejméně 5 kmitočtů, při malém odstupu více." },
       cite: #{ source: "etsi-en-300328", at: "clause 4.3.1.4.3.1; PDF page 18", quote: "where N is either 5 or the result of 15 MHz divided by the minimum Hopping Frequency Separation in MHz, whichever is the greater." } },
    #{ text: #{ en: "Adaptive equipment must be able to hop over at least 70 % of the band.", cs: "Adaptivní zařízení musí umět skákat alespoň přes 70 % pásma." },
       cite: #{ source: "etsi-en-300328", at: "clause 4.3.1.4.3.2; PDF page 18", quote: "shall be capable of operating over a minimum of 70 % of the band" } },
  ],
  formulas: [
    #{ text: "PG = B_FH / B_s", meaning: #{ en: "Width of the whole hopping band divided by the width of the information.", cs: "Šířka celého pásma skákání dělená šířkou pásma informace." },
       cite: #{ source: "itu-r-sm1055", at: "Annex 1, § 3, Eq. (3); PDF page 4", quote: "a decrease in the output unwanted signal power is obtained which is equal to the ratio of the bandwidths." } },
  ],
  recognise: #{
    en: "Short dashes scattered over the band, each lasting one dwell time.",
    cs: "Krátké čárky rozeseté po pásmu, každá trvá jednu dobu setrvání.",
  },
  gaps: [
    #{ en: "The description of how this signal looks in a spectrum and a waterfall is not backed by a cited source.", cs: "Popis vzhledu tohoto signálu ve spektru a ve vodopádu není doložen citovaným zdrojem." },
    #{ en: "The hop rate and the number of channels of Bluetooth are not given, because its specification could not be read.", cs: "Rychlost skákání a počet kanálů Bluetooth zde nejsou uvedeny, protože se jeho specifikaci nepodařilo přečíst." },
  ],
}
