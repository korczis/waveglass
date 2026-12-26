#{
  name: #{ en: "Frequency shift keying", cs: "Klíčování kmitočtovým zdvihem" }, short: "FSK",
  summary: #{
    en: "Digital data switch the carrier between two or more fixed frequencies. Radioteletype, pagers and many sensors use it.",
    cs: "Číslicová data přepínají nosnou mezi dvěma nebo více pevnými kmitočty. Používá je radiodálnopis, pagery a mnohá čidla.",
  },
  wave: #{ kind: "frequency", index: 1.0 },
  statements: [
    #{ text: #{ en: "In telegraphy the signal shifts the carrier between predetermined frequencies.", cs: "V telegrafii signál přesouvá nosnou mezi předem danými kmitočty." },
       cite: #{ source: "cfr47-2-1", at: "§ 2.1(c), Frequency-Shift Telegraphy", quote: "the telegraph signal shifts the frequency of the carrier between predetermined values." } },
    #{ text: #{ en: "Binary FSK has two signalling states, that is 1 bit per symbol.", cs: "Dvoustavové FSK má dva stavy, tedy 1 bit na symbol." },
       cite: #{ source: "cfr47-2-202", at: "§ 2.202(g) table, Binary Frequency Shift Keying", quote: "by frequency shift keying with 2 signaling states and 0.75 MHz peak deviation of the carrier" } },
    #{ text: #{ en: "Radioteletype at 100 Bd with 170 Hz shift is designated 304HF1B.", cs: "Radiodálnopis rychlostí 100 Bd s odstupem kmitočtů 170 Hz má označení 304HF1B." },
       cite: #{ source: "cfr47-2-202", at: "§ 2.202(g) table, III-A.1", quote: "304HF1B" } },
    #{ text: #{ en: "Its necessary bandwidth is 304 Hz.", cs: "Jeho nutná šířka pásma je 304 Hz." },
       cite: #{ source: "cfr47-2-202", at: "§ 2.202(g) table, III-A.1", quote: "B = 100, D = 85 Hz (170 Hz shift), Bandwidth: 304 Hz" } },
    #{ text: #{ en: "Abrupt switching makes the spectrum wide; smoothing narrows it.", cs: "Skokové přepínání spektrum rozšiřuje, vyhlazení je zužuje." },
       cite: #{ source: "ti-cc1101", at: "section 16.1; PDF page 42", quote: "In ‘true’ 2-FSK systems with abrupt frequency shifting, the spectrum is inherently broad." } },
    #{ text: #{ en: "The SX1276 transceiver allows deviations from 0.6 to 200 kHz.", cs: "Obvod SX1276 umožňuje zdvih od 0,6 do 200 kHz." },
       cite: #{ source: "semtech-sx1276", at: "section 2.5.2, table, symbol FDA; PDF page 15", quote: "Frequency deviation, FSK (1) Programmable 0.6 - 200 kHz" } },
  ],
  formulas: [
    #{ text: "m = 2D / B", meaning: #{ en: "Shift between the two frequencies (2D) divided by the symbol rate B.", cs: "Odstup obou kmitočtů (2D) dělený modulační rychlostí B." },
       cite: #{ source: "itu-r-sm328", at: "Annex 3, § 1.1; PDF page 31", quote: "the difference between mark and space frequencies is 2 D and if m is the modulation index, 2 D/B" } },
    #{ text: "B_n = R/log₂S + 2DK", meaning: #{ en: "A digital form of Carson's rule: R is the bit rate, S the number of tones, D the peak deviation.", cs: "Číslicová podoba Carsonova pravidla: R je bitová rychlost, S počet tónů, D největší zdvih." },
       cite: #{ source: "ntia-annex-j", at: "J.3.5, Eq. J-18; PDF page 5", quote: "a form of Carson’s Rule is again used with the first term replaced by its digital equivalent" } },
  ],
  recognise: #{
    en: "With a wide shift two (or more) parallel lines between which the signal jumps; the histogram of instantaneous frequency shows one peak per tone.",
    cs: "Při velkém odstupu dvě (nebo více) rovnoběžných čar, mezi nimiž signál přeskakuje; histogram okamžitého kmitočtu má pro každý tón jeden vrchol.",
    source: "itu-r-sm1600",
  },
  gaps: [
    #{ en: "The cited source supports only the histogram of instantaneous frequency; the rest of the description of the signal's appearance is not backed by a source.", cs: "Citovaný zdroj dokládá jen histogram okamžitého kmitočtu; zbytek popisu vzhledu signálu není zdrojem doložen." },
    #{ en: "The use of FSK by pagers is not confirmed here, because the paging recommendation that was checked (ITU-R M.584) does not state the frequency deviation.", cs: "Použití FSK v pagerech zde není potvrzeno, protože ověřované doporučení pro pagery (ITU-R M.584) kmitočtový zdvih neuvádí." },
    #{ en: "A computed FSK bandwidth is not a single agreed value, because the US rules and the NTIA manual use different formulas.", cs: "Vypočtená šířka pásma FSK není jedinou ustálenou hodnotou, protože předpisy USA a příručka NTIA používají odlišné vzorce." },
  ],
}
