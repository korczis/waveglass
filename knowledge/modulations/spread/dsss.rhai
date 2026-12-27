#{
  name: #{ en: "Direct sequence spread spectrum", cs: "Rozprostření spektra přímou posloupností" }, short: "DSSS",
  summary: #{
    en: "Each bit is multiplied by a fast code known to the receiver. That lets GPS be received although it is weaker than the noise.",
    cs: "Každý bit se násobí rychlým kódem, který přijímač zná. Díky tomu lze přijímat GPS, i když je slabší než šum.",
  },
  wave: #{ kind: "spread" },
  statements: [
    #{ text: #{ en: "The carrier is modulated by a fast spreading code together with the data.", cs: "Nosná je modulována rychlým rozprostíracím kódem spolu s daty." },
       cite: #{ source: "cfr47-2-1", at: "§ 2.1(c), Direct Sequence Systems", quote: "A spread spectrum system in which the carrier has been modulated by a high speed spreading code and an information data stream." } },
    #{ text: #{ en: "The civil GPS C/A code runs at 1.023 million chips per second and repeats every millisecond.", cs: "Civilní kód GPS C/A má 1,023 milionu čipů za sekundu a opakuje se každou milisekundu." },
       cite: #{ source: "is-gps-200n", at: "section 3.2.1.3; PDF page 23", quote: "of 1 millisecond in length at a chipping rate of 1023 kbps." } },
    #{ text: #{ en: "The navigation data it carries run at only 50 bits per second.", cs: "Navigační data, která nese, mají jen 50 bitů za sekundu." },
       cite: #{ source: "is-gps-200n", at: "section 3.2.2; PDF page 31", quote: "The 50 bps data is modulo-2 added to the P(Y)- and" } },
    #{ text: #{ en: "The spreading is usually done by phase shift keying with a pseudo-random sequence.", cs: "Rozprostření se obvykle provádí fázovým klíčováním pseudonáhodnou posloupností." },
       cite: #{ source: "itu-r-sm328", at: "Annex 6, § 6; PDF page 78", quote: "remodulating with a pseudo-random digital sequence, usually by a PSK modulation." } },
    #{ text: #{ en: "A strong nearby transmitter can still overwhelm it, the \"near-far\" problem.", cs: "Silný blízký vysílač jej přesto může zahltit, jde o problém blízké a vzdálené stanice." },
       cite: #{ source: "itu-r-sm1055", at: "Annex 1, § 4; PDF page 4", quote: "This is known as the “near-far” problem." } },
  ],
  formulas: [
    #{ text: "B = 2 / T_chip", meaning: #{ en: "The band between the first nulls is twice the chip rate.", cs: "Pásmo mezi prvními nulami je dvojnásobek čipové rychlosti." },
       cite: #{ source: "itu-r-sm1055", at: "Annex 1, § 2; PDF page 3", quote: "which produces a broad noise-like spectrum with a bandwidth (distance between first nulls) of" } },
    #{ text: "G_p = 10·log₁₀(R_c / R_b) dB", meaning: #{ en: "Ratio of chip rate R_c to bit rate R_b.", cs: "Poměr čipové rychlosti R_c k bitové rychlosti R_b." },
       cite: #{ source: "semtech-an1200-22", at: "section 3.2; PDF page 8", quote: "the ratio of the chip sequence to the wanted data rate, is referred to as the processing gain (Gp)" } },
  ],
  recognise: #{
    en: "A broad noise-like hump twice the chip rate wide, often below the noise; correlation with the known code or spectral correlation reveals it.",
    cs: "Široký kopeček podobný šumu o šířce dvojnásobku čipové rychlosti, často pod úrovní šumu; odhalí jej korelace se známým kódem nebo spektrální korelace.",
    source: "itu-r-sm1600",
  },
  gaps: [
    #{ en: "The claim that GPS is received below the noise is not backed by a cited source.", cs: "Tvrzení, že se GPS přijímá pod úrovní šumu, není doloženo citovaným zdrojem." },
    #{ en: "Use in Wi-Fi (IEEE 802.11b) and in IEEE 802.15.4 networks is not given, because those standards were not checked.", cs: "Použití ve Wi-Fi (IEEE 802.11b) a v sítích IEEE 802.15.4 zde není uvedeno, protože tyto normy nebyly ověřeny." },
  ],
}
