#{
  name: #{ en: "Pulse amplitude modulation", cs: "Pulzní amplitudová modulace" }, short: "PAM",
  summary: #{
    en: "Pulses come at a steady pace and the height of each says what is sent. With a few fixed heights it carries bits, mostly along wires.",
    cs: "Pulzy přicházejí stálým tempem a výška každého říká, co se vysílá. S několika pevnými výškami přenáší bity, nejčastěji po vodičích.",
  },
  wave: #{ kind: "pam", states: 4 },
  statements: [
    #{ text: #{ en: "In emission designators a sequence of pulses modulated in amplitude starts with K.", cs: "V označení druhu vysílání začíná sled pulzů modulovaných amplitudou písmenem K." },
       cite: #{ source: "cfr47-2-201", at: "§ 2.201(c)(5)", quote: "Modulated in amplitude" } },
    #{ text: #{ en: "SHDSL telephone-line modems send their data with trellis-coded PAM.", cs: "Modemy SHDSL na telefonním vedení vysílají data pomocí PAM s mřížkovým kódováním." },
       cite: #{ source: "itu-t-g991-2", at: "Summary; PDF page 3", quote: "using a Trellis Coded Pulse Amplitude Modulation (TCPAM) line code" } },
    #{ text: #{ en: "Its data mode maps four bits to one of 16 levels, one of them added by the error-correcting code.", cs: "V datovém režimu se čtyři bity zobrazují na jednu z 16 úrovní, jeden z nich přidává ochranný kód." },
       cite: #{ source: "itu-t-g991-2", at: "§ 6.1.2.3; PDF page 18", quote: "The K + 1 bits YK(m), … , Y1(m), and Y0(m) shall be mapped to a level x(m)" } },
    #{ text: #{ en: "While the modems are starting up they use two levels only.", cs: "Při navazování spojení modemy používají jen dvě úrovně." },
       cite: #{ source: "itu-t-g991-2", at: "§ 3 Definitions, 2-PAM; PDF page 12", quote: "PAM having two levels (used at startup)" } },
  ],
  formulas: [
    #{ text: "T_s = K·T_b", meaning: #{ en: "A symbol that carries K bits of information lasts K times as long as a bit.", cs: "Symbol, který nese K informačních bitů, trvá K-krát déle než bit." },
       cite: #{ source: "itu-t-g991-2", at: "§ 6.1.1; PDF page 16", quote: "When transferring K information bits per one-dimensional PAM symbol, the symbol duration is K times the bit duration" } },
  ],
  recognise: #{
    en: "Seen over time, a staircase with a few heights; the eye diagram shows one row of openings between each two levels.",
    cs: "V čase schodiště s několika výškami; diagram oka ukáže mezi každými dvěma úrovněmi jednu řadu otvorů.",
  },
  gaps: [
    #{ en: "The description of how this signal looks in a spectrum and a waterfall is not backed by a cited source.", cs: "Popis vzhledu tohoto signálu ve spektru a ve vodopádu není doložen citovaným zdrojem." },
    #{ en: "No radio system using plain four-level PAM is named, because no freely readable source prescribing it was read; the wave drawn here has four levels by choice.", cs: "Není zde uveden žádný rádiový systém s prostou čtyřúrovňovou PAM, protože nebyl přečten volně dostupný zdroj, který by ji předepisoval; zde kreslená vlna má čtyři úrovně podle volby autora." },
  ],
}
