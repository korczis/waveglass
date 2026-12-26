#{
  name: #{ en: "Differential QPSK", cs: "Diferenční QPSK" }, short: "DQPSK",
  summary: #{
    en: "Two bits in every change of phase: the carrier stays, or turns by a quarter, a half or three quarters of a circle. Early Wi-Fi reached 2 Mbit/s with it.",
    cs: "V každé změně fáze jsou dva bity: nosná zůstane, nebo se otočí o čtvrt, půl či tři čtvrtě kruhu. První Wi-Fi s ním dosáhla 2 Mbit/s.",
  },
  wave: #{ kind: "phase", states: 4, roll: 0.35 },
  statements: [
    #{ text: #{ en: "The first Wi-Fi with direct sequence sends 2 Mbit/s with it.", cs: "První Wi-Fi s přímou posloupností jím vysílá 2 Mbit/s." },
       cite: #{ source: "ieee-80211-96-11", at: "page 2, Datarates and Modulation", quote: "Differential Quadrature Phase Shift Keying" } },
    #{ text: #{ en: "It sends a million symbols per second, as many as at 1 Mbit/s, so each carries two bits.", cs: "Vysílá milion symbolů za sekundu, stejně jako při 1 Mbit/s, každý tedy nese dva bity." },
       cite: #{ source: "ieee-80211-96-11", at: "page 2, Datarates and Modulation", quote: "Symbol rate is 1 MHz" } },
    #{ text: #{ en: "Digital radio DAB applies it to every carrier of its OFDM.", cs: "Digitální rozhlas DAB je používá na každé nosné svého OFDM." },
       cite: #{ source: "etsi-en-300401", at: "clause 14.7; PDF page 112", quote: "Differential modulation shall be applied to the QPSK symbols on each carrier" } },
    #{ text: #{ en: "DAB also turns the grid by an eighth of a circle each time, which makes it π/4-DQPSK.", cs: "DAB navíc pokaždé pootočí mřížku o osminu kruhu, takže jde o π/4-DQPSK." },
       cite: #{ source: "etsi-en-300401", at: "clause 14.7; PDF page 112", quote: "This means that each carrier is modulated using a π/4-shift D-QPSK" } },
  ],
  formulas: [
    #{ text: "z_l = z_(l−1)·y_l", meaning: #{ en: "The symbol sent is the previous one multiplied by the QPSK symbol y of the data, so only the turn carries them.", cs: "Vyslaný symbol je předchozí symbol násobený symbolem QPSK y s daty, nese je tedy jen pootočení." },
       cite: #{ source: "etsi-en-300401", at: "clause 14.7; PDF page 112", quote: "The differential modulation is defined by the following rule" } },
  ],
  recognise: #{
    en: "In the spectrum the same as QPSK; only decoding tells whether the bits lie in the phase or in its changes.",
    cs: "Ve spektru stejné jako QPSK; zda bity nese fáze, nebo její změny, prozradí až dekódování.",
  },
  gaps: [
    #{ en: "The description of how this signal looks in a spectrum and a waterfall is not backed by a cited source.", cs: "Popis vzhledu tohoto signálu ve spektru a ve vodopádu není doložen citovaným zdrojem." },
    #{ en: "Which pair of bits stands for which turn is not given: the table of the Wi-Fi document is a scan that cannot be read reliably.", cs: "Která dvojice bitů znamená které pootočení, zde není: tabulka v dokumentu o Wi-Fi je sken, který nelze spolehlivě přečíst." },
  ],
}
