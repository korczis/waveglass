#{
  name: #{ en: "Amplitude and phase shift keying", cs: "Klíčování amplitudovým a fázovým zdvihem" }, short: "APSK",
  summary: #{
    en: "The points lie on two or more rings instead of a grid. Fewer different strengths suit the amplifier of a satellite, which works best near its limit. DVB-S2 television and data use it.",
    cs: "Body leží na dvou nebo více kružnicích místo mřížky. Méně různých úrovní síly vyhovuje zesilovači družice, který pracuje nejlépe u svého maxima. Používá ji televizní i datové vysílání DVB-S2.",
  },
  wave: #{ kind: "rings", states: 16, roll: 0.2 },
  statements: [
    #{ text: #{ en: "16APSK has 4 points on the inner ring and 12 on the outer one.", cs: "16APSK má 4 body na vnitřní kružnici a 12 na vnější." },
       cite: #{ source: "etsi-en-302307-1", at: "clause 5.4.3; PDF page 28", quote: "shall be composed of two concentric rings of uniformly spaced 4 and 12 PSK points" } },
    #{ text: #{ en: "Four bits choose one of them.", cs: "Jeden z nich vybírají čtyři bity." },
       cite: #{ source: "etsi-en-302307-1", at: "clause 5.4.3; PDF page 28", quote: "Bits 4i, 4i+1, 4i+2 and 4i+3 of the interleaver output determine the ith 16APSK symbol" } },
    #{ text: #{ en: "32APSK has three rings of 4, 12 and 16 points.", cs: "32APSK má tři kružnice se 4, 12 a 16 body." },
       cite: #{ source: "etsi-en-302307-1", at: "clause 5.4.4; PDF page 29", quote: "shall be composed of three concentric rings of uniformly spaced 4, 12 and 16 PSK points" } },
    #{ text: #{ en: "The outer ring of 16APSK is 3.15 times as large as the inner one at code rate 2/3.", cs: "Vnější kružnice 16APSK je při kódovém poměru 2/3 3,15krát větší než vnitřní." },
       cite: #{ source: "etsi-en-302307-1", at: "clause 5.4.3, Table 9; PDF page 29", quote: "2/3 2,66 3,15" } },
    #{ text: #{ en: "At code rate 9/10 it is only 2.57 times as large.", cs: "Při kódovém poměru 9/10 je jen 2,57krát větší." },
       cite: #{ source: "etsi-en-302307-1", at: "clause 5.4.3, Table 9; PDF page 29", quote: "9/10 3,59 2,57" } },
    #{ text: #{ en: "With the signal distorted in advance it can run close to the saturation of the satellite's amplifier.", cs: "Je-li signál předem zkreslen, může pracovat blízko nasycení zesilovače družice." },
       cite: #{ source: "etsi-en-302307-1", at: "clause 4.1; PDF page 8", quote: "16APSK and 32APSK can operate in single carrier mode close to the satellite HPA saturation by pre-distortion techniques" } },
    #{ text: #{ en: "The extension DVB-S2X goes up to 256 points.", cs: "Rozšíření DVB-S2X jde až k 256 bodům." },
       cite: #{ source: "etsi-en-302307-2", at: "clause 5.4.7; PDF page 37", quote: "Two different 256APSK constellations are introduced, with 256 constellation points" } },
  ],
  formulas: [
    #{ text: "γ = R₂ / R₁", meaning: #{ en: "The radius of the outer ring divided by that of the inner ring.", cs: "Poloměr vnější kružnice dělený poloměrem vnitřní." },
       cite: #{ source: "etsi-en-302307-1", at: "clause 5.4.3; PDF page 28", quote: "The ratio of the outer circle radius to the inner circle radius" } },
  ],
  recognise: #{
    en: "In the spectrum a flat block like QAM or filtered PSK; the constellation diagram shows rings of points.",
    cs: "Ve spektru plochý blok jako QAM nebo filtrované PSK; konstelační diagram ukáže kružnice bodů.",
  },
  gaps: [
    #{ en: "The description of how this signal looks in a spectrum and a waterfall is not backed by a cited source.", cs: "Popis vzhledu tohoto signálu ve spektru a ve vodopádu není doložen citovaným zdrojem." },
    #{ en: "That rings suit an amplifier better than a grid is not backed by a cited source; the standard read says only how APSK can run near saturation.", cs: "Že kružnice vyhovují zesilovači lépe než mřížka, není doloženo citovaným zdrojem; přečtená norma říká jen to, jak může APSK pracovat blízko nasycení." },
  ],
}
