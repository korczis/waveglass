#{
  name: #{ en: "Continuous-phase frequency shift keying", cs: "Klíčování kmitočtovým zdvihem se spojitou fází" }, short: "CPFSK",
  summary: #{
    en: "FSK in which one tone flows into the next without a jump: the wave bends, it never breaks. That keeps the spectrum narrow and the strength steady. MSK is its best-known case.",
    cs: "FSK, v níž jeden tón přechází do druhého bez skoku: vlna se ohne, ale nikdy nepřeruší. Spektrum tak zůstává úzké a síla stálá. Jejím nejznámějším případem je MSK.",
  },
  wave: #{ kind: "frequency", index: 0.7 },
  facts: [
    #{ key: "constant_envelope", value: true,
       note: #{ en: "Modulations with continuous phase keep a constant envelope.", cs: "Modulace se spojitou fází mají konstantní obálku." },
       cite: #{ source: "itu-r-sm328", at: "Annex 6, § 2; PDF page 63", quote: "CPMs are constant envelope modulations" } },
  ],
  statements: [
    #{ text: #{ en: "With deviation ratio 0.5 it is MSK.", cs: "Při poměrném zdvihu 0,5 je to MSK." },
       cite: #{ source: "itu-r-sm328", at: "Annex 6, § 3; PDF page 66", quote: "is a special case of continuous phase frequency shift keying (CPFSK) with deviation ratio equal to 0.5" } },
    #{ text: #{ en: "Its typical peak deviation is 0.35 times the bit rate, which with two tones is a modulation index of 0.7.", cs: "Typický největší zdvih je 0,35násobek bitové rychlosti, což při dvou tónech znamená modulační index 0,7." },
       cite: #{ source: "ntia-annex-j", at: "J.3.5, item 2, table; PDF page 6", quote: "CPFSK (unfiltered) .35R (typical) ∞ 1.62" } },
  ],
  formulas: [
    #{ text: "B_n = 1.62·R (D = 0.35·R)", meaning: #{ en: "R is the bit rate, D the peak deviation; the band holds 99 % of the power.", cs: "R je bitová rychlost, D největší zdvih; v pásmu leží 99 % výkonu." },
       cite: #{ source: "ntia-annex-j", at: "J.3.5, item 2, table; PDF page 6", quote: "CPFSK (unfiltered) .35R (typical) ∞ 1.62" } },
  ],
  recognise: #{
    en: "One compact hump at constant level, wider than MSK at the same bit rate; the instantaneous frequency steps between the tones.",
    cs: "Jeden sevřený kopeček se stálou úrovní, při stejné bitové rychlosti širší než MSK; okamžitý kmitočet přeskakuje mezi tóny.",
  },
  gaps: [
    #{ en: "The description of how this signal looks in a spectrum and a waterfall is not backed by a cited source.", cs: "Popis vzhledu tohoto signálu ve spektru a ve vodopádu není doložen citovaným zdrojem." },
    #{ en: "No index holds for all CPFSK; the wave drawn here has 0.7, the typical value of the NTIA manual.", cs: "Žádný index neplatí pro všechny CPFSK; zde kreslená vlna má 0,7, typickou hodnotu z příručky NTIA." },
  ],
}
