#{
  name: #{ en: "Chirp spread spectrum", cs: "Rozprostření spektra rozmítáním kmitočtu (chirp)" }, short: "CSS (LoRa)",
  summary: #{
    en: "Each symbol is a tone that slides across the whole channel; the starting point of the slide is the data. LoRa sensors reach kilometres with it at tiny power.",
    cs: "Každý symbol je tón, který přejede celý kanál; data určují, odkud začne. Čidla LoRa s ním při nepatrném výkonu dosáhnou na kilometry.",
  },
  wave: #{ kind: "chirp", states: 128 },
  facts: [
    #{ key: "constant_envelope", value: true,
       note: #{ en: "LoRa has a constant envelope, like FSK.", cs: "LoRa má konstantní obálku, podobně jako FSK." },
       cite: #{ source: "semtech-an1200-22", at: "section 4.1.2; PDF page 11", quote: "Similar to FSK, LoRa is a constant envelope modulation scheme" } },
  ],
  statements: [
    #{ text: #{ en: "Each symbol becomes a chirp whose frequency rises (up-chirp) or falls (down-chirp) over the bandwidth.", cs: "Každý symbol se změní v chirp, jehož kmitočet v rámci šířky pásma roste (up-chirp), nebo klesá (down-chirp)." },
       cite: #{ source: "maleki-2023", at: "section II.A; PDF page 2", quote: "chirp in which the signal frequency increases (up-chirp) or decreases (down-chirp) with time over the bandwidth (BW)." } },
    #{ text: #{ en: "LoRa is a proprietary modulation derived from CSS.", cs: "LoRa je firemní modulace odvozená z CSS." },
       cite: #{ source: "semtech-an1200-22", at: "section 1; PDF page 4", quote: "LoRa is a proprietary spread spectrum modulation scheme that is derivative of Chirp Spread Spectrum modulation (CSS)" } },
    #{ text: #{ en: "The spreading factor SF of the SX1276 is 6 to 12; a symbol has 2^SF possible starting frequencies and so carries SF bits (before error-correction coding).", cs: "Činitel rozprostření SF obvodu SX1276 je 6 až 12; symbol má 2^SF možných počátečních kmitočtů, nese tedy SF bitů (před ochranným kódováním)." },
       cite: #{ source: "semtech-sx1276", at: "section 4.1.1.7 Time on air; PDF page 31", quote: "SF is the spreading factor (6 to 12)" } },
    #{ text: #{ en: "The M possible symbols are chirps that differ only in their starting frequency.", cs: "M možných symbolů jsou chirpy, které se liší jen počátečním kmitočtem." },
       cite: #{ source: "chiani-2019", at: "section II; PDF page 2", quote: "For LoRa the parameters are chosen such that M = 2SF with SF integer" } },
    #{ text: #{ en: "The SX1276 offers bandwidths from 7.8 to 500 kHz.", cs: "Obvod SX1276 nabízí šířky pásma od 7,8 do 500 kHz." },
       cite: #{ source: "semtech-sx1276", at: "section 1 (general description); PDF page 9", quote: "offer bandwidth options ranging from 7.8 kHz to 500 kHz with spreading factors ranging from 6 to" } },
    #{ text: #{ en: "At SF 12 the chip demodulates a signal 20 dB below the noise.", cs: "Při SF 12 obvod demoduluje signál 20 dB pod úrovní šumu." },
       cite: #{ source: "semtech-sx1276", at: "section 4.1.1.2, Table 13; PDF page 27", quote: "12 4096 -20 dB" } },
  ],
  formulas: [
    #{ text: "R_s = BW / 2^SF", meaning: #{ en: "Each step of SF halves the symbol rate.", cs: "Každý krok SF sníží symbolovou rychlost na polovinu." },
       cite: #{ source: "semtech-sx1276", at: "section 4.1.1.5; PDF page 28", quote: "where BW is the programmed bandwidth and SF is the spreading factor." } },
    #{ text: "R_b = SF·BW / 2^SF", meaning: #{ en: "Raw bit rate before error-correction coding.", cs: "Hrubá bitová rychlost před ochranným kódováním." },
       cite: #{ source: "semtech-an1200-22", at: "section 4; PDF page 9", quote: "We can define the modulation bit rate, Rb, as:" } },
    #{ text: "f(t; a) = a·B/M + (B/T_s)·t (mod B)", meaning: #{ en: "The frequency starts at a point given by the symbol a, rises linearly and wraps round at the edge of the band.", cs: "Kmitočet začíná v bodě daném symbolem a, lineárně roste a na okraji pásma se přetočí na začátek." },
       cite: #{ source: "chiani-2019", at: "section II.A, Eq. (1); PDF page 2", quote: "where a B/M is the initial frequency which depends on the modulating symbol" } },
  ],
  recognise: #{
    en: "Slanted parallel lines in the waterfall: the frequency climbs steadily, reaches the edge of the band and wraps to the other side.",
    cs: "Šikmé rovnoběžné čáry ve vodopádu: kmitočet plynule stoupá, dosáhne okraje pásma a přeskočí na druhou stranu.",
    source: "chiani-2019",
  },
  gaps: [
    #{ en: "How well LoRa symbols can be told apart is not given as a number, because an analysis shows they are only approximately orthogonal and the exact degree depends on the spreading factor.", cs: "Míra vzájemné rozlišitelnosti symbolů LoRa zde není vyčíslena, protože podle rozboru jsou ortogonální jen přibližně a přesná míra závisí na činiteli rozprostření." },
  ],
}
