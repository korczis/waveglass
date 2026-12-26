#{
  name: #{ en: "Continuous-wave telegraphy (Morse code)", cs: "Telegrafie nemodulovanou nosnou (Morseova abeceda)" }, short: "CW (A1A)",
  summary: #{
    en: "A plain carrier switched on and off by hand or machine in the dots and dashes of Morse code.",
    cs: "Čistá nosná vlna zapínaná a vypínaná ručně nebo strojem v tečkách a čárkách Morseovy abecedy.",
  },
  facts: [
    #{ key: "emission", value: "A1A",
       note: #{ en: "Morse at 25 words per minute on a fading path is designated 100HA1A.", cs: "Morseova abeceda rychlostí 25 slov za minutu na trase s únikem má označení 100HA1A." },
       cite: #{ source: "cfr47-2-202", at: "§ 2.202(g) table, II.1 Continuous wave telegraphy", quote: "100HA1A" } },
  ],
  statements: [
    #{ text: #{ en: "At 25 words per minute (20 baud) the necessary bandwidth is 100 Hz.", cs: "Při 25 slovech za minutu (20 Bd) je nutná šířka pásma 100 Hz." },
       cite: #{ source: "cfr47-2-202", at: "§ 2.202(g) table, II.1 Continuous wave telegraphy", quote: "25 words per minute; B = 20, K = 5, Bandwidth: 100 Hz" } },
    #{ text: #{ en: "A dash lasts as long as three dots.", cs: "Čárka trvá stejně dlouho jako tři tečky." },
       cite: #{ source: "itu-r-m1677", at: "Annex 1, Part I, § 2.1; PDF page 5", quote: "A dash is equal to three dots." } },
    #{ text: #{ en: "The gap between words lasts seven dots.", cs: "Mezera mezi slovy trvá sedm teček." },
       cite: #{ source: "itu-r-m1677", at: "Annex 1, Part I, § 2.4; PDF page 5", quote: "The space between two words is equal to seven dots." } },
    #{ text: #{ en: "The last letter of A1A means telegraphy received by ear.", cs: "Poslední písmeno v A1A znamená telegrafii přijímanou sluchem." },
       cite: #{ source: "cfr47-2-201", at: "§ 2.201(e)(2)", quote: "Telegraphy—for aural reception" } },
  ],
  formulas: [
    #{ text: "B_n = B·K", meaning: #{ en: "B is the keying rate in baud; K = 5 on fading circuits, 3 on non-fading ones.", cs: "B je rychlost klíčování v baudech; K = 5 na trasách s únikem, 3 na trasách bez úniku." },
       cite: #{ source: "cfr47-2-202", at: "§ 2.202(g) table, II.1 Continuous wave telegraphy", quote: "Bn = BK, K = 5 for fading circuits, K = 3 for non-fading circuits" } },
  ],
  recognise: #{
    en: "A single very thin line broken into short and long dashes; the pattern of the code can be read directly from the waterfall.",
    cs: "Jedna velmi tenká čára přerušovaná na krátké a dlouhé úseky; kód lze číst přímo z vodopádu.",
  },
  gaps: [
    #{ en: "The description of how this signal looks in a spectrum and a waterfall is not backed by a cited source.", cs: "Popis vzhledu tohoto signálu ve spektru a ve vodopádu není doložen citovaným zdrojem." },
  ],
}
