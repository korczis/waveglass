#{
  name: #{ en: "Angle modulation (family)", cs: "Úhlové modulace (skupina)" }, short: "Angle family",
  summary: #{
    en: "The information is carried by the frequency or phase of the wave, not by its strength.",
    cs: "Informaci nese kmitočet nebo fáze vlny, nikoli její síla.",
  },
  statements: [
    #{ text: #{ en: "Angle-modulated emissions start with F (frequency modulation) or G (phase modulation).", cs: "Úhlově modulovaná vysílání začínají písmenem F (kmitočtová modulace) nebo G (fázová modulace)." },
       cite: #{ source: "cfr47-2-201", at: "§ 2.201(c)(3)", quote: "Emission in which the main carrier is angle-modulated" } },
    #{ text: #{ en: "Where F is prescribed, G is accepted as well.", cs: "Kde je předepsáno F, připouští se i G." },
       cite: #{ source: "cfr47-2-201", at: "§ 2.201(c)(3), Note", quote: "Whenever frequency modulation “F” is indicated, Phase modulation “G” is also acceptable." } },
    #{ text: #{ en: "Continuous phase modulations, a large digital branch of this family, keep a constant envelope.", cs: "Modulace se spojitou fází, velká číslicová větev této skupiny, mají konstantní obálku." },
       cite: #{ source: "itu-r-sm328", at: "Annex 6, § 2; PDF page 63", quote: "CPMs are constant envelope modulations." } },
  ],
  formulas: [
    #{ text: "f(t) = (1/2π)·dφ/dt", meaning: #{ en: "Frequency is the rate of change of phase, so frequency and phase modulation are two views of one thing.", cs: "Kmitočet je rychlost změny fáze, proto jsou kmitočtová a fázová modulace dvěma pohledy na totéž." },
       cite: #{ source: "cfr47-2-202", at: "§ 2.202(e), definition of D", quote: "The instantaneous frequency in hertz is the time rate of change in phase in radians divided by 2" } },
  ],
  recognise: #{
    en: "Strength stays even while the frequency or phase moves.",
    cs: "Síla zůstává stejná, pohybuje se kmitočet nebo fáze.",
  },
  gaps: [
    #{ en: "The description of how this signal looks in a spectrum and a waterfall is not backed by a cited source.", cs: "Popis vzhledu tohoto signálu ve spektru a ve vodopádu není doložen citovaným zdrojem." },
    #{ en: "The class symbols are taken from the US rules (47 CFR 2.201), because the text of Appendix 1 of the ITU Radio Regulations was not available for checking.", cs: "Značky druhů vysílání jsou převzaty z předpisů USA (47 CFR 2.201), protože text Dodatku 1 Radiokomunikačního řádu ITU nebyl k ověření dostupný." },
  ],
}
