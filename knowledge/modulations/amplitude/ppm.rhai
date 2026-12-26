#{
  name: #{ en: "Pulse position modulation", cs: "Pulzní polohová modulace" }, short: "PPM",
  summary: #{
    en: "Every bit is one short pulse; whether it comes in the first or second half of its time slot says one or zero. Aircraft transponders (Mode S, ADS-B) send this way.",
    cs: "Každý bit je jeden krátký pulz; o jedničce či nule rozhoduje, zda přijde v první, nebo druhé polovině svého úseku. Takto vysílají letadlové odpovídače (mód S, ADS-B).",
  },
  wave: #{ kind: "position" },
  statements: [
    #{ text: #{ en: "PPM as used by Mode S is a kind of amplitude modulation.", cs: "PPM používaná v módu S je druhem amplitudové modulace." },
       cite: #{ source: "sun-1090", at: "Introduction, Mode S replies", quote: "which is a type of amplitude modulation" } },
    #{ text: #{ en: "In Mode S a one is a 0.5 µs pulse followed by 0.5 µs of silence; a zero is the reverse.", cs: "V módu S je jednička pulz 0,5 µs následovaný 0,5 µs ticha; nula je opak." },
       cite: #{ source: "sun-1090", at: "Introduction, Mode S replies", quote: "is represented by a 0.5 μs of pulse followed by a 0.5 μs flat signal." } },
    #{ text: #{ en: "Mode S replies carry one bit per microsecond, that is 1 Mbit/s.", cs: "Odpovědi módu S nesou jeden bit za mikrosekundu, tedy 1 Mbit/s." },
       cite: #{ source: "sun-1090", at: "Introduction, Mode S replies", quote: "For each microsecond, one bit is transmitted." } },
    #{ text: #{ en: "Each Mode S reply starts with a fixed 8 µs preamble, followed by 56 or 112 µs of data.", cs: "Každá odpověď módu S začíná pevnou úvodní částí 8 µs, po níž následuje 56 nebo 112 µs dat." },
       cite: #{ source: "sun-1090", at: "Introduction, Mode S replies", quote: "replies start with an 8 μs fixed preamble and continue with 56- or 112 μs data block." } },
    #{ text: #{ en: "In emission designators a sequence of pulses modulated in position starts with M.", cs: "V označení druhu vysílání začíná sled pulzů modulovaných polohou písmenem M." },
       cite: #{ source: "cfr47-2-201", at: "§ 2.201(c)(5)", quote: "Modulated in position/phase" } },
    #{ text: #{ en: "A radio-relay example with 0.4 µs position-modulated pulses needs 8 MHz, whatever the number of voice channels.", cs: "Příklad radioreléového spoje s polohově modulovanými pulzy 0,4 µs potřebuje 8 MHz bez ohledu na počet hovorových kanálů." },
       cite: #{ source: "cfr47-2-202", at: "§ 2.202(g) table, III-A.6 Radio-relay system", quote: "(Bandwidth independent of the number of voice channels)" } },
  ],
  formulas: [
    #{ text: "B_n = 2·K / t", meaning: #{ en: "t is the pulse width at half amplitude; K = 1.6 in the ITU example.", cs: "t je šířka pulzu v polovině amplitudy; v příkladu ITU je K = 1,6." },
       cite: #{ source: "cfr47-2-202", at: "§ 2.202(g) table, III-A.6 Radio-relay system", quote: "Bn = 2K ÷ t, K = 1.6" } },
  ],
  recognise: #{
    en: "Very short broadband flashes scattered in time on 1090 MHz; only the amplitude-versus-time view shows the pulses.",
    cs: "Velmi krátké širokopásmové záblesky rozeseté v čase na 1090 MHz; pulzy ukáže jen průběh amplitudy v čase.",
  },
  gaps: [
    #{ en: "The description of how this signal looks in a spectrum and a waterfall is not backed by a cited source.", cs: "Popis vzhledu tohoto signálu ve spektru a ve vodopádu není doložen citovaným zdrojem." },
    #{ en: "The Mode S figures come from an open textbook, because the governing standard, ICAO Annex 10 Volume IV, is not freely available.", cs: "Údaje o módu S pocházejí z volně dostupné učebnice, protože závazný předpis ICAO Annex 10, svazek IV, není volně dostupný." },
    #{ en: "The emission designator of Mode S replies on 1090 MHz is not given, because it could not be confirmed for that frequency.", cs: "Označení druhu vysílání odpovědí módu S na 1090 MHz zde není, protože se je pro tento kmitočet nepodařilo potvrdit." },
  ],
}
