#{
  name: #{ en: "Four-level frequency shift keying (4FSK, C4FM)", cs: "Čtyřstavové klíčování kmitočtovým zdvihem (4FSK, C4FM)" }, short: "4FSK",
  summary: #{
    en: "The carrier uses four frequencies instead of two, so every step carries two bits. Digital handheld radios (DMR, P25) speak this way.",
    cs: "Nosná používá čtyři kmitočty místo dvou, takže každý krok nese dva bity. Tak vysílají digitální radiostanice (DMR, P25).",
  },
  facts: [
    #{ key: "bits_per_symbol", value: 2,
       note: #{ en: "In DMR each symbol carries 2 bits.", cs: "V DMR nese každý symbol 2 bity." },
       cite: #{ source: "etsi-ts-102361-1", at: "clause 10.2.1; PDF page 112", quote: "The modulation sends 4 800 symbols/s with each symbol conveying 2 bits of information." } },
    #{ key: "constant_envelope", value: true,
       note: #{ en: "The envelope is constant.", cs: "Obálka je konstantní." },
       cite: #{ source: "etsi-ts-102361-1", at: "clause 10.2.2.0; PDF page 113", quote: "This clause describes the characteristics of the constant-envelope modulation, entitled 4FSK." } },
  ],
  statements: [
    #{ text: #{ en: "DMR sends 4800 symbols per second.", cs: "DMR vysílá 4800 symbolů za sekundu." },
       cite: #{ source: "etsi-ts-102361-1", at: "clause 10.2.1; PDF page 112", quote: "The modulation sends 4 800 symbols/s with each symbol conveying 2 bits of information." } },
    #{ text: #{ en: "The deviation index of DMR is 0.27.", cs: "Index zdvihu DMR je 0,27." },
       cite: #{ source: "etsi-ts-102361-1", at: "clause 10.2.2.1; PDF page 113", quote: "The deviation index, h , for 4FSK is defined to be 0,27." } },
    #{ text: #{ en: "The outer symbols of DMR deviate by ±1.944 kHz, the inner ones by ±0.648 kHz.", cs: "Krajní symboly DMR mají zdvih ±1,944 kHz, vnitřní ±0,648 kHz." },
       cite: #{ source: "etsi-ts-102361-1", at: "clause 10.2.2.1; PDF page 113", quote: "This yields a symbol deviation of 1,944 kHz at the symbol centre." } },
    #{ text: #{ en: "C4FM of APCO Project 25 Phase 1 is a four-level FSK with 1.8 kHz peak deviation at 9.6 kbit/s.", cs: "C4FM systému APCO Project 25 fáze 1 je čtyřstavové FSK s největším zdvihem 1,8 kHz při 9,6 kbit/s." },
       cite: #{ source: "ntia-annex-j", at: "Table A, C4FM (APCO Project 25 Phase 1); PDF page 15", quote: "S = 4; D = 1.8 kHz" } },
    #{ text: #{ en: "NTIA designates P25 C4FM as 8K10F1W, 8.1 kHz wide.", cs: "NTIA označuje P25 C4FM jako 8K10F1W, šířka 8,1 kHz." },
       cite: #{ source: "ntia-annex-j", at: "Table A, C4FM (APCO Project 25 Phase 1); PDF page 15", quote: "8K10F1W" } },
  ],
  formulas: [
    #{ text: "D = 3h / (2T)", meaning: #{ en: "h is the deviation index, T the symbol time (1/4800 s in DMR).", cs: "h je index zdvihu, T trvání symbolu (v DMR 1/4800 s)." },
       cite: #{ source: "etsi-ts-102361-1", at: "clause 10.2.1, Eq. (13); PDF page 113", quote: "h is the deviation index defined for the particular modulation" } },
  ],
  recognise: #{
    en: "A flat-topped narrow block inside a 12.5 kHz channel. After FM demodulation the signal settles at four levels at the symbol instants.",
    cs: "Úzký blok s plochým vrcholem v kanálu 12,5 kHz. Po demodulaci FM se signál v okamžicích symbolů ustálí na čtyřech úrovních.",
    source: "cobham-digital-radio",
  },
  gaps: [
    #{ en: "The inner frequency deviation of P25 is not given, because the standard that prescribes C4FM (TIA-102) is not freely available.", cs: "Vnitřní kmitočtový zdvih systému P25 zde není, protože norma předepisující C4FM (TIA-102) není volně dostupná." },
    #{ en: "The cited source supports only the four frequency levels; the rest of the description of the signal's appearance is not backed by a source.", cs: "Citovaný zdroj dokládá jen čtyři kmitočtové úrovně; zbytek popisu vzhledu signálu není zdrojem doložen." },
  ],
}
