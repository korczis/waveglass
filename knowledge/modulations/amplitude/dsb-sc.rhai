#{
  name: #{ en: "Double-sideband modulation with suppressed carrier", cs: "Modulace se dvěma postranními pásmy a potlačenou nosnou" }, short: "DSB-SC",
  summary: #{
    en: "AM without its carrier: both mirror copies of the message are sent and nothing between them. It is seldom heard on its own, but it hides inside FM stereo, RDS and colour television.",
    cs: "AM bez nosné: vysílají se obě zrcadlové kopie zprávy a mezi nimi nic. Samostatně se s ní potkáme zřídka, skrývá se však ve stereofonním rozhlase FM, v RDS a v barevné televizi.",
  },
  wave: #{ kind: "dsb" },
  statements: [
    #{ text: #{ en: "FM stereo sends the difference between left and right this way, on a subcarrier at 38 kHz.", cs: "Stereofonní rozhlas FM takto přenáší rozdíl levého a pravého kanálu, na pomocné nosné 38 kHz." },
       cite: #{ source: "itu-r-bs450", at: "§ 2.2.2.2; PDF page 5", quote: "is used for the suppressed-carrier amplitude modulation of a sub-carrier at 38 kHz" } },
    #{ text: #{ en: "Of that subcarrier at most 1 % of the full amplitude may remain.", cs: "Z této pomocné nosné smí zbýt nejvýše 1 % plné amplitudy." },
       cite: #{ source: "itu-r-bs450", at: "§ 2.2.2.4; PDF page 5", quote: "sub-carrier at 38 kHz suppressed: maximum residual amplitude 1%" } },
    #{ text: #{ en: "RDS data modulate the amplitude of a subcarrier that is itself suppressed.", cs: "Data RDS modulují amplitudu pomocné nosné, která je sama potlačena." },
       cite: #{ source: "itu-r-bs643", at: "Annex 1, § 1.4; PDF page 4", quote: "the sub-carriers are amplitude-modulated by the shaped and biphase-coded data signal. The sub-carrier is suppressed" } },
    #{ text: #{ en: "US analogue television sent colour as the sidebands of two suppressed subcarriers a quarter turn apart.", cs: "Analogová televize v USA vysílala barvu jako postranní pásma dvou potlačených pomocných nosných posunutých o čtvrt otáčky." },
       cite: #{ source: "cfr47-73-682", at: "§ 73.682(a)(19)", quote: "a simultaneous pair of chrominance components transmitted as the amplitude modulation sidebands of a pair of suppressed subcarriers in quadrature" } },
  ],
  formulas: [
    #{ text: "B_n = 2·M", meaning: #{ en: "Both sidebands are sent, so the band is twice the highest modulation frequency M, as with ordinary AM.", cs: "Vysílají se obě postranní pásma, šířka je tedy dvojnásobkem nejvyššího modulačního kmitočtu M jako u běžné AM." },
       cite: #{ source: "ntia-annex-j", at: "J.3.1, item 1.e, Eq. J-6; PDF page 2", quote: "Double sideband (DSB) K = 2, Reference Eq. J-6" } },
  ],
  recognise: #{
    en: "Two mirror-image sidebands with an empty place where AM has its bright carrier line; in silence everything disappears.",
    cs: "Dvě zrcadlově shodná postranní pásma a prázdné místo tam, kde má AM jasnou čáru nosné; v tichu zmizí vše.",
  },
  gaps: [
    #{ en: "The description of how this signal looks in a spectrum and a waterfall is not backed by a cited source.", cs: "Popis vzhledu tohoto signálu ve spektru a ve vodopádu není doložen citovaným zdrojem." },
    #{ en: "No class of emission is given: the US list (47 CFR 2.201) tells suppressed carrier apart only for a single sideband, and no source naming the class of a main carrier sent this way was found.", cs: "Druh vysílání zde není: seznam USA (47 CFR 2.201) rozlišuje potlačenou nosnou jen u jednoho postranního pásma a zdroj, který by pojmenoval druh takto vysílané hlavní nosné, se nenašel." },
  ],
}
