#{
  name: #{ en: "Independent-sideband modulation", cs: "Modulace s nezávislými postranními pásmy" }, short: "ISB (B8E)",
  summary: #{
    en: "The two sidebands of one carrier carry two different messages instead of two copies of one. Long-distance short-wave links used it to send several calls at once.",
    cs: "Dvě postranní pásma jedné nosné nesou dvě různé zprávy místo dvou kopií téže. Dálkové krátkovlnné spoje tak přenášely několik hovorů najednou.",
  },
  wave: #{ kind: "isb" },
  facts: [
    #{ key: "emission", value: "B8E",
       note: #{ en: "Two voice channels with audio up to 3 kHz are designated 6K00B8E.", cs: "Dva hovorové kanály se zvukem do 3 kHz mají označení 6K00B8E." },
       cite: #{ source: "cfr47-2-202", at: "§ 2.202(g) table, II.2 Telephony, independent sideband (two or more channels)", quote: "6K00B8E" } },
  ],
  statements: [
    #{ text: #{ en: "Two channels of 3 kHz take 6 kHz, as much as one channel of ordinary AM.", cs: "Dva kanály po 3 kHz zaberou 6 kHz, tolik co jediný kanál běžné AM." },
       cite: #{ source: "cfr47-2-202", at: "§ 2.202(g) table, II.2 Telephony, independent sideband (two or more channels)", quote: "2 channels, M = 3000, Bandwidth: 6000 Hz = 6 kHz" } },
    #{ text: #{ en: "The band is measured between the outer edges of the two outermost channels.", cs: "Šířka pásma se měří mezi vnějšími okraji dvou krajních kanálů." },
       cite: #{ source: "itu-r-sm328", at: "Annex 1, § 5.4.1; PDF page 22", quote: "equal to the difference between the two radio frequencies most remote from the assigned frequency" } },
    #{ text: #{ en: "For long-range links below about 30 MHz ITU found it desirable to use it as much as possible, to save spectrum.", cs: "Pro dálkové spoje pod asi 30 MHz považovala ITU za žádoucí používat ji co nejvíce, aby se šetřilo spektrem." },
       cite: #{ source: "itu-r-f348", at: "considering (b); PDF page 1", quote: "to use independent-sideband transmissions to the maximum extent possible" } },
    #{ text: #{ en: "Voice and telegraphy can share it: three telephone and fifteen telegraph channels need 12 kHz.", cs: "Mohou ji sdílet hovory i telegrafie: tři telefonní a patnáct telegrafních kanálů potřebuje 12 kHz." },
       cite: #{ source: "itu-r-sm1138", at: "table, section II.6 Composite emissions; PDF page 6", quote: "3 telephone channels and 15 telegraphy channels require the bandwidth" } },
  ],
  formulas: [
    #{ text: "B_n = M₁ + M₂ + …", meaning: #{ en: "The highest modulation frequencies of all the channels are added up.", cs: "Sečtou se nejvyšší modulační kmitočty všech kanálů." },
       cite: #{ source: "ntia-annex-j", at: "J.3.1, item 4, Eq. J-9; PDF page 2", quote: "Msum is the sum of the M for each channel" } },
  ],
  recognise: #{
    en: "Two sidebands around one place that move independently: tuned as upper and as lower sideband it gives two different programmes.",
    cs: "Dvě postranní pásma kolem jednoho místa, která se mění nezávisle: při příjmu horního a dolního pásma jsou slyšet dva různé pořady.",
  },
  gaps: [
    #{ en: "The description of how this signal looks in a spectrum and a waterfall is not backed by a cited source.", cs: "Popis vzhledu tohoto signálu ve spektru a ve vodopádu není doložen citovaným zdrojem." },
    #{ en: "Who uses it today is not stated, because the sources read describe its rules, not its present users.", cs: "Kdo ji používá dnes, zde není, protože přečtené zdroje popisují její pravidla, nikoli současné uživatele." },
  ],
}
