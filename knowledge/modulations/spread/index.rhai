#{
  name: #{ en: "Spread spectrum (family)", cs: "Modulace s rozprostřeným spektrem (skupina)" }, short: "Spread spectrum",
  summary: #{
    en: "The signal is deliberately made much wider than the data need. It resists interference and can hide below the noise.",
    cs: "Signál se záměrně rozšíří mnohem víc, než data potřebují. Odolává rušení a může se schovat pod úroveň šumu.",
  },
  statements: [
    #{ text: #{ en: "The energy is spread over a band much wider than the information needs.", cs: "Energie se rozprostře do pásma mnohem širšího, než informace potřebuje." },
       cite: #{ source: "itu-r-sm1055", at: "Annex 1, § 1; PDF page 2", quote: "the average energy of the transmitted signal is spread over a bandwidth which is much wider than the information bandwidth" } },
    #{ text: #{ en: "ITU lists three basic forms: direct sequence, frequency hopping or chirping, and time dispersion.", cs: "ITU uvádí tři základní podoby: přímou posloupnost, kmitočtové skákání nebo rozmítání (chirp) a časové rozptýlení." },
       cite: #{ source: "itu-r-sm328", at: "Annex 6, § 6; PDF page 78", quote: "There are three basic forms of spread spectrum: direct sequence, frequency hopping or chirping and time dispersion." } },
    #{ text: #{ en: "The result is a wide, weak signal that looks like noise.", cs: "Výsledkem je široký slabý signál podobný šumu." },
       cite: #{ source: "itu-r-sm1055", at: "Annex 1, § 1; PDF page 2", quote: "the resulting transmitted signal is a wideband low-power-density signal which resembles noise." } },
    #{ text: #{ en: "The processing gain is typically 100 to 1 or more.", cs: "Zisk zpracováním bývá 100 : 1 nebo větší." },
       cite: #{ source: "itu-r-sm1055", at: "Annex 1, § 1; PDF page 2", quote: "This PG might typically be 100 to 1, or larger." } },
  ],
  formulas: [
    #{ text: "10·log PG = (S/I)_out − (S/I)_in", meaning: #{ en: "How much the receiver improves the ratio of signal to interference (in dB).", cs: "O kolik přijímač zlepší poměr signálu k rušení (v dB)." },
       cite: #{ source: "itu-r-sm1055", at: "Annex 1, § 1, Eq. (1); PDF page 2", quote: "is defined as the processing gain (PG) of the system." } },
  ],
  recognise: #{
    en: "Direct-sequence signals look like a raised patch of noise; hopping and chirping signals draw moving dashes or slanted lines.",
    cs: "Signály s přímou posloupností vypadají jako vyvýšený šum; skákání a rozmítání kreslí přeskakující čárky nebo šikmé čáry.",
    source: "itu-r-sm1055",
  },
  gaps: [
    #{ en: "The cited source supports only the resemblance to noise; the rest of the description of the signal's appearance is not backed by a source.", cs: "Citovaný zdroj dokládá jen podobnost šumu; zbytek popisu vzhledu signálu není zdrojem doložen." },
  ],
}
