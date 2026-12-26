#{
  name: #{ en: "π/4-shifted differential QPSK", cs: "Diferenční QPSK s posuvem π/4" }, short: "π/4-DQPSK",
  summary: #{
    en: "QPSK where the data lie in the change of phase and the grid turns by an eighth of a circle each step, so the signal never drops to zero. TETRA radios use it.",
    cs: "QPSK, kde data nese změna fáze a mřížka se každým krokem pootočí o osminu kruhu, takže signál nikdy neklesne k nule. Používají je radiostanice TETRA.",
  },
  wave: #{ kind: "turning", states: 4, roll: 0.35 },
  statements: [
    #{ text: #{ en: "Four phase steps are possible: ±45 and ±135 degrees.", cs: "Možné jsou čtyři fázové kroky: ±45 a ±135 stupňů." },
       cite: #{ source: "etsi-en-300392-2", at: "clause 5.4, Table 5.1; PDF page 73", quote: "the phase transition Dφ(k) shall be related to the modulation bits as shown in table 5.1 and figure 5.1." } },
    #{ text: #{ en: "The symbol takes one of eight phase values, four in even and four in odd steps.", cs: "Symbol nabývá jedné z osmi hodnot fáze, čtyř v sudých a čtyř v lichých krocích." },
       cite: #{ source: "etsi-en-300392-2", at: "clause 5.4; PDF page 74", quote: "S(k) shall take one of the eight values" } },
    #{ text: #{ en: "In TETRA it carries 36 kbit/s on one carrier.", cs: "V systému TETRA přenáší na jedné nosné 36 kbit/s." },
       cite: #{ source: "etsi-en-300392-2", at: "clause 5.3; PDF page 73", quote: "The modulation rate shall be 36 kbit/s for π/4-DQPSK and 54 kbit/s for π/8-D8PSK." } },
    #{ text: #{ en: "TETRA filters it with roll-off factor 0.35.", cs: "TETRA je filtruje s činitelem zaoblení 0,35." },
       cite: #{ source: "etsi-en-300392-2", at: "clause 5.5; PDF page 75", quote: "α shall be 0,35." } },
    #{ text: #{ en: "With rectangular pulses the band between the first nulls equals the bit rate.", cs: "S obdélníkovými impulzy se pásmo mezi prvními nulami rovná bitové rychlosti." },
       cite: #{ source: "itu-r-sm328", at: "Annex 6, § 4.2.3; PDF page 72", quote: "The null-to-null RF bandwidth is equal to the bit rate Rb." } },
  ],
  formulas: [
    #{ text: "S(k) = S(k−1)·exp(jDφ(k))", meaning: #{ en: "Each symbol is the previous one turned by the phase step Dφ, which carries two bits.", cs: "Každý symbol je předchozí symbol pootočený o fázový krok Dφ, který nese dva bity." },
       cite: #{ source: "etsi-en-300392-2", at: "clause 5.4, Eq. (5.1); PDF page 73", quote: "applying a phase transition Dφ(k) to the previous modulation symbol S(k-1)" } },
  ],
  recognise: #{
    en: "A block with steep edges. ITU names a dedicated test: the magnitude of the signal raised to the power 2 or 4 after severe filtering.",
    cs: "Blok se strmými okraji. ITU uvádí zvláštní zkoušku: modul signálu umocněný na 2 nebo 4 po silné filtraci.",
    source: "itu-r-sm1600",
  },
  gaps: [
    #{ en: "No universal assignment of bits to phase steps is given, because it differs between systems: TETRA sends 11 as −3π/4, the ITU-R example as +π/4.", cs: "Obecně platné přiřazení bitů fázovým krokům zde není, protože se mezi systémy liší: TETRA vysílá 11 jako −3π/4, příklad ITU-R jako +π/4." },
    #{ en: "The claim that the signal never drops to zero is not backed by a cited source.", cs: "Tvrzení, že signál nikdy neklesne k nule, není doloženo citovaným zdrojem." },
    #{ en: "The cited source supports only the test of raising the signal magnitude to a power; the rest of the description of the signal's appearance is not backed by a source.", cs: "Citovaný zdroj dokládá jen zkoušku umocněním modulu signálu; zbytek popisu vzhledu signálu není zdrojem doložen." },
  ],
}
