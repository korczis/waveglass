#{
  name: #{ en: "Gaussian minimum shift keying", cs: "Gaussovské klíčování minimálním zdvihem" }, short: "GMSK",
  summary: #{
    en: "MSK smoothed by a Gaussian filter to fit more channels side by side. GSM phones and ships (AIS) use it.",
    cs: "MSK vyhlazené Gaussovým filtrem, aby se vedle sebe vešlo víc kanálů. Používají ho telefony GSM a lodě (AIS).",
  },
  wave: #{ kind: "frequency", bt: 0.3 },
  facts: [
    #{ key: "constant_envelope", value: true,
       note: #{ en: "GMSK keeps a constant envelope.", cs: "GMSK má konstantní obálku." },
       cite: #{ source: "itu-r-sm328", at: "Annex 6, § 3.2; PDF page 67", quote: "GMSK is a constant envelope modulation scheme." } },
    #{ key: "modulation_index", value: 0.5,
       note: #{ en: "In GSM the modulation index is 1/2: the phase moves by at most 90 degrees per bit.", cs: "V GSM je modulační index 1/2: fáze se za bit změní nejvýše o 90 stupňů." },
       cite: #{ source: "etsi-ts-145004", at: "clause 2.5; PDF page 8", quote: "where the modulating index h is 1/2 (maximum phase change in radians is π/2 per data interval)." } },
  ],
  statements: [
    #{ text: #{ en: "GSM uses a filter with BT = 0.3.", cs: "GSM používá filtr s BT = 0,3." },
       cite: #{ source: "itu-r-sm328", at: "Annex 6, § 3.1.1; PDF page 67", quote: "BT(GSM/DCS/PCS) = 0.30" } },
    #{ text: #{ en: "GSM sends about 270.833 thousand symbols per second, one bit each.", cs: "GSM vysílá přibližně 270,833 tisíce symbolů za sekundu, každý nese jeden bit." },
       cite: #{ source: "etsi-ts-145004", at: "clause 2.1; PDF page 6", quote: "270.833 ksymb/s), which corresponds to 1 625/6 kbit/s (i.e. 270.833 kbit/s)" } },
    #{ text: #{ en: "With BT = 0.3, 99 % of the power lies within 0.91 times the bit rate.", cs: "Při BT = 0,3 leží 99 % výkonu v pásmu širokém 0,91násobek bitové rychlosti." },
       cite: #{ source: "itu-r-sm328", at: "Annex 6, § 3.2.2, Table 10; PDF page 68", quote: "99% 1.28 1.03 0.91 0.86 0.70" } },
    #{ text: #{ en: "The ship identification system AIS prescribes a transmit BT of at most 0.4.", cs: "Lodní identifikační systém AIS předepisuje při vysílání BT nejvýše 0,4." },
       cite: #{ source: "itu-r-m1371", at: "Annex 2, § A2-2.3.1.2; PDF page 17", quote: "The GMSK modulator BT-product used for transmission of data should be 0.4 maximum" } },
    #{ text: #{ en: "AIS sends 9600 bits per second.", cs: "AIS vysílá 9600 bitů za sekundu." },
       cite: #{ source: "itu-r-m1371", at: "Annex 2, § A2-2.4; PDF page 17", quote: "The transmission bit rate should be 9 600 bit/s" } },
  ],
  formulas: [
    #{ text: "δ = √(ln 2) / (2π·BT)", meaning: #{ en: "The width of the Gaussian pulse; a smaller BT means stronger smoothing and a narrower spectrum.", cs: "Šířka Gaussova impulzu; menší BT znamená silnější vyhlazení a užší spektrum." },
       cite: #{ source: "etsi-ts-145004", at: "clause 2.4; PDF page 8", quote: "where B is the 3 dB bandwidth of the filter with impulse response h(t)." } },
  ],
  recognise: #{
    en: "A smooth rounded hump. Squaring the samples helps: for GSM the squared signal has a spectral peak offset by about the 270.833 kHz symbol rate.",
    cs: "Hladký oblý kopeček. Pomůže umocnění vzorků na druhou: u GSM má takový signál ve spektru vrchol posunutý přibližně o symbolovou rychlost 270,833 kHz.",
    source: "itu-r-sm1600",
  },
  gaps: [
    #{ en: "The cited source supports only the peak in the spectrum of the squared signal; the rest of the description of the signal's appearance is not backed by a source.", cs: "Citovaný zdroj dokládá jen vrchol ve spektru signálu umocněného na druhou; zbytek popisu vzhledu signálu není zdrojem doložen." },
    #{ en: "The bandwidth of AIS is not given, because the NTIA manual computes it with BT = 0.25 while ITU-R prescribes at most 0.4.", cs: "Šířka pásma AIS zde není uvedena, protože příručka NTIA ji počítá s BT = 0,25, kdežto ITU-R předepisuje nejvýše 0,4." },
  ],
}
