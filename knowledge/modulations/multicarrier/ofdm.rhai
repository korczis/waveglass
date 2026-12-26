#{
  name: #{ en: "Orthogonal frequency division multiplexing", cs: "Ortogonální multiplex s kmitočtovým dělením" }, short: "OFDM",
  summary: #{
    en: "Hundreds or thousands of slow carriers packed so tightly that they overlap without disturbing each other. Digital television, digital radio, Wi-Fi and mobile networks are built on it.",
    cs: "Stovky až tisíce pomalých nosných uložených tak těsně, že se překrývají, a přesto se neruší. Stojí na něm digitální televize, digitální rozhlas, Wi-Fi i mobilní sítě.",
  },
  wave: #{ kind: "carriers", states: 64 },
  statements: [
    #{ text: #{ en: "During one symbol the carriers overlap but do not disturb each other.", cs: "Během jednoho symbolu se nosné překrývají, ale neruší se." },
       cite: #{ source: "itu-r-sm328", at: "Annex 6, § 5.2; PDF page 74", quote: "Inside a specific time interval of length Tu, the subcarriers overlap but are orthogonal." } },
    #{ text: #{ en: "DVB-T uses 1705 carriers in the 2K mode and 6817 in the 8K mode.", cs: "DVB-T používá 1705 nosných v režimu 2K a 6817 v režimu 8K." },
       cite: #{ source: "etsi-en-300744", at: "clause 4.4; PDF page 25", quote: "K = 6 817 carriers in the 8K mode and K = 1 705 carriers in the 2K mode" } },
    #{ text: #{ en: "In an 8 MHz channel the 8K carriers are about 1116 Hz apart.", cs: "V kanálu 8 MHz jsou nosné režimu 8K vzdáleny asi 1116 Hz." },
       cite: #{ source: "etsi-en-300744", at: "clause 4.4, Table 4; PDF page 26", quote: "Carrier spacing 1/TU (see notes 1and 2) 1 116 Hz" } },
    #{ text: #{ en: "A guard interval, a repeated piece of the symbol, absorbs echoes.", cs: "Ochranný interval, zopakovaná část symbolu, pohltí odrazy." },
       cite: #{ source: "etsi-en-300744", at: "clause 4.4; PDF page 25", quote: "The guard interval consists in a cyclic continuation of the useful part, TU, and is inserted before it." } },
    #{ text: #{ en: "The strength fluctuates like noise, so the amplifier must run below its maximum.", cs: "Síla kolísá jako šum, zesilovač proto musí pracovat pod svým maximem." },
       cite: #{ source: "itu-r-sm328", at: "Annex 7, § 3; PDF page 85", quote: "amplitude distribution of such a signal is virtually noise-like, back-off is required in the power amplifier" } },
    #{ text: #{ en: "An example with 53 carriers 312.5 kHz apart is 16.6 MHz wide, designated 16M6W7D.", cs: "Příklad s 53 nosnými po 312,5 kHz je široký 16,6 MHz, označení 16M6W7D." },
       cite: #{ source: "itu-r-sm1138", at: "table, section V Miscellaneous; PDF page 10", quote: "Bn = 312.5 kHz × 53 = 16.6 MHz" } },
    #{ text: #{ en: "DAB digital radio combines OFDM with differential QPSK on many carriers.", cs: "Digitální rozhlas DAB spojuje OFDM s diferenčním QPSK na velkém počtu nosných." },
       cite: #{ source: "etsi-en-300401", at: "clause 4 (general description); PDF page 16", quote: "Orthogonal Frequency Division Multiplexing (OFDM) and differential QPSK modulation onto a large number of carriers" } },
  ],
  formulas: [
    #{ text: "f_k = f_c + k/T_u", meaning: #{ en: "The carriers are spaced by the reciprocal of the useful symbol time T_u.", cs: "Odstup nosných je převrácená hodnota užitečné doby symbolu T_u." },
       cite: #{ source: "itu-r-sm328", at: "Annex 6, § 5.2; PDF page 74", quote: "The effective symbol interval length is described by Tu and the sub-carrier spacing is 1 / Tu." } },
    #{ text: "B_n = N_s·K", meaning: #{ en: "Carrier spacing N_s times the number of active carriers K.", cs: "Odstup nosných N_s násobený počtem aktivních nosných K." },
       cite: #{ source: "itu-r-sm1138", at: "table, section V Miscellaneous; PDF page 10", quote: "Bn = 312.5 kHz × 53 = 16.6 MHz" } },
  ],
  recognise: #{
    en: "An almost rectangular block, flat on top with steep edges, evenly filled like noise in the waterfall.",
    cs: "Téměř obdélníkový blok, nahoře plochý se strmými okraji, ve vodopádu rovnoměrně vyplněný jako šum.",
    source: "itu-r-sm328",
  },
  gaps: [
    #{ en: "The use of OFDM in Wi-Fi is not backed by a cited source: the example with 53 carriers does not name its system, and IEEE 802.11 was not checked.", cs: "Použití OFDM ve Wi-Fi není doloženo citovaným zdrojem: příklad s 53 nosnými svůj systém nejmenuje a norma IEEE 802.11 nebyla ověřena." },
  ],
}
