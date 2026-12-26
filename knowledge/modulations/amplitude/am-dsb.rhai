#{
  name: #{ en: "Double-sideband amplitude modulation", cs: "Amplitudová modulace se dvěma postranními pásmy" }, short: "AM (A3E)",
  summary: #{
    en: "The oldest way to send voice: the strength of the carrier follows the sound. Aircraft radio and medium-wave broadcasting use it.",
    cs: "Nejstarší způsob přenosu hlasu: síla nosné vlny sleduje zvuk. Používá ji letecké spojení a rozhlas na středních vlnách.",
  },
  wave: #{ kind: "am", index: 0.8 },
  facts: [
    #{ key: "emission", value: "A3E",
       note: #{ en: "Double-sideband voice with audio up to 3 kHz is designated 6K00A3E.", cs: "Hlas se dvěma postranními pásmy a zvukem do 3 kHz má označení 6K00A3E." },
       cite: #{ source: "cfr47-2-202", at: "§ 2.202(g) table, II.2 Telephony double-sideband", quote: "6K00A3E" } },
  ],
  statements: [
    #{ text: #{ en: "With the highest audio frequency 3 kHz the necessary bandwidth is 6 kHz.", cs: "Při nejvyšším zvukovém kmitočtu 3 kHz je nutná šířka pásma 6 kHz." },
       cite: #{ source: "cfr47-2-202", at: "§ 2.202(g) table, II.2 Telephony double-sideband", quote: "M = 3000, Bandwidth = 6000 Hz = 6 kHz" } },
    #{ text: #{ en: "In AM sound broadcasting the highest modulation frequency is chosen between 4 and 10 kHz, so the signal is 8 to 20 kHz wide.", cs: "V rozhlase AM se nejvyšší modulační kmitočet volí mezi 4 a 10 kHz, signál je tedy široký 8 až 20 kHz." },
       cite: #{ source: "cfr47-2-202", at: "§ 2.202(g) table, II.3 Sound broadcasting, double-sideband", quote: "M may vary between 4000 and 10000 depending on the quality desired" } },
    #{ text: #{ en: "In the US aviation service the modulation of an A3E transmitter must not exceed 100 percent.", cs: "V letecké službě USA nesmí hloubka modulace vysílače A3E překročit 100 procent." },
       cite: #{ source: "cfr47-87-141", at: "§ 87.141(a)", quote: "When A3E emission is used, the modulation percentage must not exceed 100 percent." } },
    #{ text: #{ en: "US citizens band (CB) radios must transmit A3E or single-sideband voice.", cs: "Občanské radiostanice (CB) v USA musí vysílat hlas v A3E nebo s jedním postranním pásmem." },
       cite: #{ source: "cfr47-95-971", at: "§ 95.971(a)", quote: "CBRS transmitter types must transmit AM voice emission type A3E or SSB voice emission types J3E, R3E or H3E" } },
  ],
  formulas: [
    #{ text: "F = 2·M", meaning: #{ en: "The band is twice the highest modulation frequency M, because both sidebands carry the same sound.", cs: "Pásmo je dvojnásobkem nejvyššího modulačního kmitočtu M, protože týž zvuk nesou obě postranní pásma." },
       cite: #{ source: "itu-r-sm328", at: "Annex 1, § 5.3.1; PDF page 19", quote: "The necessary bandwidth, F, is, in practice, equal to twice the highest modulation frequency, M" } },
    #{ text: "P_s = (m_rms² / 2)·P_c", meaning: #{ en: "The power in the sidebands depends on the r.m.s. modulation factor m_rms and the carrier power P_c.", cs: "Výkon v postranních pásmech závisí na efektivním činiteli modulace m_rms a na výkonu nosné P_c." },
       cite: #{ source: "itu-r-sm328", at: "Annex 1, § 5.3.4.2, Eq. (6); PDF page 21", quote: "the power of the sideband Ps, given by the formula" } },
  ],
  recognise: #{
    en: "A steady bright line (the carrier) with two mirror-image sidebands that move with speech; the line stays during pauses.",
    cs: "Stálá jasná čára (nosná) a po jejích stranách dvě zrcadlově shodná postranní pásma, která se mění s řečí; v pauzách čára zůstává.",
  },
  gaps: [
    #{ en: "The description of how this signal looks in a spectrum and a waterfall is not backed by a cited source.", cs: "Popis vzhledu tohoto signálu ve spektru a ve vodopádu není doložen citovaným zdrojem." },
  ],
}
