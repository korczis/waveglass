#{
  name: #{ en: "Single-sideband modulation with suppressed carrier", cs: "Modulace s jedním postranním pásmem a potlačenou nosnou" }, short: "SSB (J3E)",
  summary: #{
    en: "AM with everything redundant removed: only one of the two mirror copies of the voice is sent, without the carrier. Used for long-distance voice on short waves.",
    cs: "AM zbavená všeho nadbytečného: vysílá se jen jedna ze dvou zrcadlových kopií hlasu a bez nosné. Slouží k dálkovému hlasovému spojení na krátkých vlnách.",
  },
  wave: #{ kind: "ssb" },
  facts: [
    #{ key: "emission", value: "J3E",
       note: #{ en: "Voice from 300 Hz to 3 kHz sent this way is designated 2K70J3E.", cs: "Hlas od 300 Hz do 3 kHz přenášený tímto způsobem má označení 2K70J3E." },
       cite: #{ source: "cfr47-2-202", at: "§ 2.202(g) table, II.2 Telephony, single-sideband suppressed carrier", quote: "2K70J3E" } },
  ],
  statements: [
    #{ text: #{ en: "The carrier is practically removed and the receiver cannot rely on it.", cs: "Nosná je prakticky odstraněna a přijímač se o ni nemůže opřít." },
       cite: #{ source: "cfr47-2-1", at: "§ 2.1(c), Suppressed Carrier Single-Sideband Emission", quote: "A single-sideband emission in which the carrier is virtually suppressed and not intended to be used for demodulation." } },
    #{ text: #{ en: "Only one sideband is transmitted.", cs: "Vysílá se pouze jedno postranní pásmo." },
       cite: #{ source: "cfr47-2-1", at: "§ 2.1(c), Single-Sideband Emission", quote: "An amplitude modulated emission with one sideband only." } },
    #{ text: #{ en: "The necessary bandwidth of such voice is 2.7 kHz, less than half of the 6 kHz of double-sideband AM.", cs: "Nutná šířka pásma takového hlasu je 2,7 kHz, méně než polovina ze 6 kHz u AM se dvěma postranními pásmy." },
       cite: #{ source: "itu-r-sm1138", at: "table, section II.2; PDF page 4", quote: "Bandwidth: 2 700 Hz = 2.7 kHz" } },
    #{ text: #{ en: "US rules for ship stations: vessels on domestic voyages may use only J3E on 2182 kHz.", cs: "Pravidla USA pro lodní stanice: lodě na vnitrostátních plavbách smějí na 2182 kHz používat jen J3E." },
       cite: #{ source: "cfr47-80-207", at: "§ 80.207(d), footnote 11", quote: "Ships on domestic voyages must use J3E emission only." } },
    #{ text: #{ en: "In the US maritime services the upper sideband must be sent.", cs: "V námořních službách USA se musí vysílat horní postranní pásmo." },
       cite: #{ source: "cfr47-80-213", at: "§ 80.213(a)(3)", quote: "In single sideband operation the upper sideband must be transmitted." } },
  ],
  formulas: [
    #{ text: "F = f₂ − f₁", meaning: #{ en: "The band equals the difference between the highest (f₂) and lowest (f₁) audio frequency.", cs: "Šířka pásma je rozdíl nejvyššího (f₂) a nejnižšího (f₁) zvukového kmitočtu." },
       cite: #{ source: "itu-r-sm328", at: "Annex 1, § 5.4.1; PDF page 22", quote: "For class of emission J3E, the necessary bandwidth, F, is, in practice, equal to the difference between the highest, f2, and lowest, f1" } },
  ],
  recognise: #{
    en: "A block about 2.7 kHz wide that appears only while somebody speaks, with no carrier line and no mirror image.",
    cs: "Blok široký asi 2,7 kHz, který se objeví jen když někdo mluví; bez čáry nosné a bez zrcadlového obrazu.",
  },
  gaps: [
    #{ en: "The description of how this signal looks in a spectrum and a waterfall is not backed by a cited source.", cs: "Popis vzhledu tohoto signálu ve spektru a ve vodopádu není doložen citovaným zdrojem." },
    #{ en: "The amateur custom of using the lower sideband below 10 MHz and the upper one above is not confirmed here, because no source for it was found.", cs: "Radioamatérská zvyklost používat pod 10 MHz dolní a nad 10 MHz horní postranní pásmo zde není potvrzena, protože se pro ni nenašel zdroj." },
  ],
}
