#{
  name: #{ en: "Amplitude modulation (family)", cs: "Amplitudové modulace (skupina)" }, short: "AM family",
  summary: #{
    en: "The information is carried by the strength of the radio wave; its frequency stays put.",
    cs: "Informaci nese síla rádiové vlny, její kmitočet se nemění.",
  },
  statements: [
    #{ text: #{ en: "In emission designators, amplitude-modulated emissions start with A (double sideband), H, R, J (single sideband), B (independent sidebands) or C (vestigial).", cs: "V označení druhu vysílání začínají amplitudově modulovaná vysílání písmenem A (dvě postranní pásma), H, R, J (jedno postranní pásmo), B (nezávislá postranní pásma) nebo C (částečně potlačené postranní pásmo)." },
       cite: #{ source: "cfr47-2-201", at: "§ 2.201(c)(2)", quote: "Emission in which the main carrier is amplitude-modulated (including cases where sub-carriers are angle-modulated)" } },
    #{ text: #{ en: "The digital forms are on-off keying and amplitude shift keying.", cs: "Číslicovými podobami jsou klíčování zapnuto/vypnuto (OOK) a klíčování amplitudovým zdvihem (ASK)." },
       cite: #{ source: "ti-cc1101", at: "section 16.3; PDF page 43", quote: "CC1101 supports two different forms of amplitude modulation: On-Off Keying (OOK) and Amplitude Shift Keying (ASK)." } },
    #{ text: #{ en: "For analogue AM the necessary bandwidth is the highest modulation frequency times a factor K given by the AM format.", cs: "U analogové AM je nutná šířka pásma rovna nejvyššímu modulačnímu kmitočtu násobenému činitelem K podle druhu AM." },
       cite: #{ source: "ntia-annex-j", at: "J.3.1; PDF page 1", quote: "where K is a factor determined by the specific AM format and practical filtering constraints or established technical standards." } },
  ],
  formulas: [
    #{ text: "B_n = K·M", meaning: #{ en: "M is the highest modulation frequency; K = 2 for double sideband, 1 for single sideband with carrier, below 1 with suppressed carrier.", cs: "M je nejvyšší modulační kmitočet; K = 2 pro dvě postranní pásma, 1 pro jedno pásmo s nosnou, méně než 1 při potlačené nosné." },
       cite: #{ source: "ntia-annex-j", at: "J.3.1, Eq. J-1; PDF page 1", quote: "For analog Amplitude Modulation (AM) systems, the necessary bandwidth (Bn) is calculated as:" } },
  ],
  recognise: #{
    en: "The level changes with the message while the centre frequency stays fixed.",
    cs: "Úroveň se mění podle zprávy, střední kmitočet stojí na místě.",
  },
  gaps: [
    #{ en: "The description of how this signal looks in a spectrum and a waterfall is not backed by a cited source.", cs: "Popis vzhledu tohoto signálu ve spektru a ve vodopádu není doložen citovaným zdrojem." },
    #{ en: "The class symbols are taken from the US rules (47 CFR 2.201), because the text of Appendix 1 of the ITU Radio Regulations was not available for checking.", cs: "Značky druhů vysílání jsou převzaty z předpisů USA (47 CFR 2.201), protože text Dodatku 1 Radiokomunikačního řádu ITU nebyl k ověření dostupný." },
  ],
}
