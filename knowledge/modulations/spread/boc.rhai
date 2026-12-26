#{
  name: #{ en: "Binary offset carrier modulation", cs: "Modulace BOC (kód násobený obdélníkovou pomocnou nosnou)" }, short: "BOC",
  summary: #{
    en: "A spreading code multiplied by a square wave: the power moves from the middle to both sides, where older signals leave room. New GPS and Galileo signals use it and its relatives CBOC, TMBOC and AltBOC.",
    cs: "Rozprostírací kód násobený obdélníkovou vlnou: výkon se ze středu přesune do stran, kde starší signály nechávají místo. Používají ji nové signály GPS a Galileo, stejně jako příbuzné CBOC, TMBOC a AltBOC.",
  },
  wave: #{ kind: "subcarrier" },
  statements: [
    #{ text: #{ en: "It is BPSK whose spectrum is shaped by a subcarrier.", cs: "Je to BPSK, jehož spektrum tvaruje pomocná nosná." },
       cite: #{ source: "is-gps-800j", at: "section 3.3; PDF page 38", quote: "The modulation is essentially shaped BPSK where a subcarrier is used to shape the spectrum." } },
    #{ text: #{ en: "In BOC(1,1) of GPS L1C every chip is one full cycle of a square wave of 1.023 MHz.", cs: "V BOC(1,1) signálu GPS L1C je každý čip jedním celým kmitem obdélníkové vlny 1,023 MHz." },
       cite: #{ source: "is-gps-800j", at: "section 3.3; PDF page 38", quote: "spreading symbol consisting of one cycle of a 1.023 MHz squarewave" } },
    #{ text: #{ en: "In BOC(6,1) there are six cycles to a chip.", cs: "V BOC(6,1) připadá na čip šest kmitů." },
       cite: #{ source: "is-gps-800j", at: "section 3.3; PDF page 38", quote: "each BOC (6,1) spreading symbol consists of 6 cycles of a 6 x 1.023 MHz squarewave" } },
    #{ text: #{ en: "TMBOC, used by the pilot of GPS L1C, takes turns between the two.", cs: "TMBOC, kterou používá pilotní složka GPS L1C, obě střídá v čase." },
       cite: #{ source: "is-gps-800j", at: "section 3.3; PDF page 38", quote: "L1CP TMBOC technique uses a mixture of BOC (1, 1) spreading symbols and BOC (6,1) spreading symbols" } },
    #{ text: #{ en: "CBOC of Galileo E1 adds the two subcarriers, 1.023 and 6.138 MHz, instead.", cs: "CBOC v signálu Galileo E1 obě pomocné nosné, 1,023 a 6,138 MHz, naopak sčítá." },
       cite: #{ source: "galileo-os-sis-icd", at: "section 2.3.3, Table 10; PDF page 26", quote: "CBOC, in-phase 1.023 6.138 1.023" } },
    #{ text: #{ en: "The faster one has a mere eleventh of the power.", cs: "Rychlejší z nich má pouhou jedenáctinu výkonu." },
       cite: #{ source: "galileo-os-sis-icd", at: "section 2.3.3; PDF page 27", quote: "sub carrier components equals 1/11 of the total power of eE1-B plus eE1-C" } },
    #{ text: #{ en: "AltBOC of Galileo E5 joins two different sidebands into one signal of constant envelope.", cs: "AltBOC v signálu Galileo E5 spojuje dvě různá postranní pásma do jednoho signálu s konstantní obálkou." },
       cite: #{ source: "galileo-os-sis-icd", at: "List of Acronyms, AltBOC; PDF page 93", quote: "Constant envelope modulation scheme for combining two sidebands" } },
    #{ text: #{ en: "A receiver may take each of the two as a QPSK signal of its own.", cs: "Přijímač může každé z nich brát jako samostatný signál QPSK." },
       cite: #{ source: "galileo-os-sis-icd", at: "section 2.3.1.2; PDF page 22", quote: "as though they were two separate QPSK signals" } },
  ],
  formulas: [
    #{ text: "BOC(m, n): f_s = m·1.023 MHz, R_c = n·1.023 MHz", meaning: #{ en: "The first number gives the frequency f_s of the subcarrier, the second the chip rate R_c; L1C has n = 1.", cs: "První číslo udává kmitočet pomocné nosné f_s, druhé čipovou rychlost R_c; L1C má n = 1." },
       cite: #{ source: "is-gps-800j", at: "section 3.2.1.1; PDF page 16", quote: "which specifies a subcarrier frequency of fs × 1.023 MHz and a spreading code chipping rate of 1 × 1.023 MHz" } },
  ],
  recognise: #{
    en: "Two humps with a dip between them, one on each side of the carrier; usually below the noise, so that only correlation with the code shows it.",
    cs: "Dva kopečky a mezi nimi důlek, po jednom na každé straně nosné; zpravidla pod úrovní šumu, takže ji ukáže až korelace s kódem.",
  },
  gaps: [
    #{ en: "The description of how this signal looks in a spectrum and a waterfall is not backed by a cited source.", cs: "Popis vzhledu tohoto signálu ve spektru a ve vodopádu není doložen citovaným zdrojem." },
    #{ en: "Why the power was moved aside, to share the band with older signals, is not backed by a cited source; the documents read define the signals and give no reasons.", cs: "Proč se výkon přesunul do stran, totiž kvůli sdílení pásma se staršími signály, není doloženo citovaným zdrojem; přečtené dokumenty signály vymezují a důvody neuvádějí." },
    #{ en: "The wave drawn is plain BOC; CBOC, TMBOC and AltBOC are described only in words.", cs: "Kreslená vlna je prostá BOC; CBOC, TMBOC a AltBOC jsou popsány jen slovy." },
  ],
}
