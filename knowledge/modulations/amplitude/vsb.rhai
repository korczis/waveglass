#{
  name: #{ en: "Vestigial-sideband modulation", cs: "Modulace s částečně potlačeným postranním pásmem" }, short: "VSB",
  summary: #{
    en: "One sideband is sent whole and of the other only a stub next to the carrier. It saves band where a clean cut at the carrier would be too hard: analogue television pictures and American digital television.",
    cs: "Jedno postranní pásmo se vysílá celé a z druhého jen zbytek u nosné. Šetří pásmo tam, kde by čistý řez přímo u nosné byl příliš obtížný: u obrazu analogové televize a u americké digitální televize.",
  },
  wave: #{ kind: "vsb" },
  statements: [
    #{ text: #{ en: "One of the two sidebands is partly attenuated in the transmitter and only a part of it is radiated.", cs: "Jedno z obou postranních pásem se ve vysílači částečně potlačí a vyzáří se z něj jen část." },
       cite: #{ source: "cfr47-73-681", at: "§ 73.681, Vestigial sideband transmission", quote: "wherein one of the generated sidebands is partially attenuated at the transmitter and radiated only in part" } },
    #{ text: #{ en: "In analogue television the whole sideband is 4.2 to 6 MHz wide, depending on the system.", cs: "V analogové televizi je celé postranní pásmo široké 4,2 až 6 MHz podle systému." },
       cite: #{ source: "itu-r-bt1701", at: "Table 1, item 4; PDF page 2", quote: "Nominal width of main sideband (MHz) 4.2 4.2 5 5 5.5" } },
    #{ text: #{ en: "The stub of the other one is 0.75 or 1.25 MHz wide.", cs: "Zbytek druhého pásma má 0,75 nebo 1,25 MHz." },
       cite: #{ source: "itu-r-bt1701", at: "Table 1, item 5; PDF page 2", quote: "Nominal width of vestigial sideband (MHz) 0.75 0.75 0.75 1.25" } },
    #{ text: #{ en: "Such a picture with 625 lines and 5 MHz of video is designated 6M25C3F: 6.25 MHz wide.", cs: "Takový obraz s 625 řádky a obrazovým pásmem 5 MHz má označení 6M25C3F: šířka 6,25 MHz." },
       cite: #{ source: "itu-r-sm1138", at: "table, section II.4 Television; PDF page 5", quote: "6M25C3F" } },
    #{ text: #{ en: "Its digital form with eight levels, 8-VSB, carries the single-carrier system of digital terrestrial television.", cs: "Její číslicová podoba s osmi úrovněmi, 8-VSB, nese systém pozemní digitální televize s jednou nosnou." },
       cite: #{ source: "itu-r-bt1306", at: "Table 1 a), item 3; PDF page 6", quote: "8-VSB 8-VSB 8-VSB" } },
  ],
  formulas: [
    #{ text: "B_n = M + M_res", meaning: #{ en: "The highest modulation frequency M plus the width M_res of what is left of the other sideband.", cs: "Nejvyšší modulační kmitočet M plus šířka M_res toho, co zbylo z druhého postranního pásma." },
       cite: #{ source: "ntia-annex-j", at: "J.3.1, item 3, Eq. J-8; PDF page 2", quote: "where Mres is the width of the residual sideband" } },
  ],
  recognise: #{
    en: "A lopsided picture: the carrier line stands near one edge of the block, not in its middle.",
    cs: "Nesouměrný obraz: čára nosné stojí u jednoho okraje bloku, ne uprostřed.",
  },
  gaps: [
    #{ en: "The description of how this signal looks in a spectrum and a waterfall is not backed by a cited source.", cs: "Popis vzhledu tohoto signálu ve spektru a ve vodopádu není doložen citovaným zdrojem." },
    #{ en: "Why a stub is easier to make than a clean cut is not backed by a cited source.", cs: "Proč je zbytek pásma snazší vyrobit než čistý řez, není doloženo citovaným zdrojem." },
    #{ en: "That American digital television uses 8-VSB is not backed by a cited source: the ATSC standard did not answer, and the ITU table read here does not name the countries.", cs: "Že americká digitální televize používá 8-VSB, není doloženo citovaným zdrojem: norma ATSC nebyla dostupná a přečtená tabulka ITU země nejmenuje." },
  ],
}
