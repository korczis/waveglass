#{
  name: #{ en: "Combined amplitude and angle modulation (family)", cs: "Kombinované modulace amplitudy a úhlu (skupina)" }, short: "Combined",
  summary: #{
    en: "Strength and phase change together, so one symbol can carry many bits.",
    cs: "Síla i fáze se mění současně, takže jeden symbol unese mnoho bitů.",
  },
  statements: [
    #{ text: #{ en: "Emissions modulated in amplitude and angle together start with D.", cs: "Vysílání modulovaná zároveň v amplitudě i úhlu začínají písmenem D." },
       cite: #{ source: "cfr47-2-201", at: "§ 2.201(c)(4)", quote: "Emission in which the main carrier is amplitude and angle-modulated either simultaneously or in a pre-established sequence" } },
  ],
  recognise: #{
    en: "A dense block with uneven strength; the constellation diagram tells the types apart.",
    cs: "Hustý blok s kolísavou silou; druhy rozliší konstelační diagram.",
    source: "itu-r-sm1600",
  },
  gaps: [
    #{ en: "The class symbols are taken from the US rules (47 CFR 2.201), because the text of Appendix 1 of the ITU Radio Regulations was not available for checking.", cs: "Značky druhů vysílání jsou převzaty z předpisů USA (47 CFR 2.201), protože text Dodatku 1 Radiokomunikačního řádu ITU nebyl k ověření dostupný." },
  ],
}
