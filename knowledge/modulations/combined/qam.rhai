#{
  name: #{ en: "Quadrature amplitude modulation", cs: "Kvadraturní amplitudová modulace" }, short: "QAM",
  summary: #{
    en: "Two carriers a quarter turn apart, each with several strengths, form a grid of points. Cable and terrestrial television, Wi-Fi and mobile networks use it for speed.",
    cs: "Dvě nosné posunuté o čtvrt otáčky, každá s několika úrovněmi, tvoří mřížku bodů. Pro rychlost ji používá kabelová i pozemní televize, Wi-Fi a mobilní sítě.",
  },
  wave: #{ kind: "quadrature", states: 16, roll: 0.2 },
  statements: [
    #{ text: #{ en: "Cable television DVB-C uses 16 to 256 points.", cs: "Kabelová televize DVB-C používá 16 až 256 bodů." },
       cite: #{ source: "etsi-en-300429", at: "clause 9; PDF page 13", quote: "Quadrature Amplitude Modulation (QAM) with 16, 32, 64, 128 or 256 points in the constellation diagram." } },
    #{ text: #{ en: "They carry 4, 5, 6, 7 or 8 bits per symbol.", cs: "Nesou 4, 5, 6, 7 nebo 8 bitů na symbol." },
       cite: #{ source: "etsi-en-300429", at: "clause 3.1 (symbols), m; PDF page 6", quote: "4,5,6,7,8 for 16-QAM, 32-QAM, 64-QAM, 128-QAM, 256-QAM" } },
    #{ text: #{ en: "In 5G NR four bits are mapped to each 16QAM symbol.", cs: "V 5G NR se na každý symbol 16QAM zobrazují čtyři bity." },
       cite: #{ source: "3gpp-ts-38211", at: "clause 5.1.4; PDF page 18", quote: "In case of 16QAM modulation, quadruplets of bits" } },
    #{ text: #{ en: "DVB-C filters it with roll-off factor 0.15.", cs: "DVB-C ji filtruje s činitelem zaoblení 0,15." },
       cite: #{ source: "etsi-en-300429", at: "clause 9; PDF page 16", quote: "The roll-off factor shall be 0,15." } },
    #{ text: #{ en: "The carriers of DVB-T television use 16-QAM or 64-QAM (or QPSK).", cs: "Nosné televize DVB-T používají 16-QAM nebo 64-QAM (případně QPSK)." },
       cite: #{ source: "etsi-en-300744", at: "clause 4.3.5; PDF page 21", quote: "frame are modulated using either QPSK, 16-QAM, 64-QAM, non-uniform 16-QAM or non-uniform 64-QAM" } },
  ],
  formulas: [
    #{ text: "B = 2·R_b / log₂M", meaning: #{ en: "With rectangular pulses the band between the first nulls shrinks with the number of points M.", cs: "S obdélníkovými impulzy se pásmo mezi prvními nulami zmenšuje s počtem bodů M." },
       cite: #{ source: "itu-r-sm328", at: "Annex 6, § 4.1.3; PDF page 71", quote: "The null-to-null RF bandwidth is equal to" } },
    #{ text: "T_s = T_b·log₂M", meaning: #{ en: "One symbol lasts as long as the log₂M bits it carries.", cs: "Symbol trvá tak dlouho jako log₂M bitů, které nese." },
       cite: #{ source: "itu-r-sm328", at: "Annex 6, § 4.1.2; PDF page 71", quote: "The symbol duration Ts of an M-ary QAM signal is related to the bit duration Tb by" } },
  ],
  recognise: #{
    en: "In the spectrum a flat block like filtered PSK; only the constellation diagram, usually after equalization, shows the grid of points.",
    cs: "Ve spektru plochý blok jako filtrované PSK; mřížku bodů ukáže až konstelační diagram, obvykle po vyrovnání kanálu.",
    source: "itu-r-sm1600",
  },
  gaps: [
    #{ en: "The use of QAM in Wi-Fi is not backed by a cited source, because the IEEE 802.11 standard was not checked.", cs: "Použití QAM ve Wi-Fi není doloženo citovaným zdrojem, protože norma IEEE 802.11 nebyla ověřena." },
    #{ en: "No emission designator is given, because the one printed in the US rules for 64-QAM is incomplete.", cs: "Označení druhu vysílání zde není, protože údaj otištěný v předpisech USA pro 64-QAM je neúplný." },
    #{ en: "Whether the strength of a QAM signal stays constant is not stated, because no source saying so explicitly was found.", cs: "Není zde uvedeno, zda je síla signálu QAM stálá, protože se nenašel zdroj, který by to výslovně říkal." },
  ],
}
