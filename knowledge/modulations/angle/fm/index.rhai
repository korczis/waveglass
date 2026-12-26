#{
  name: #{ en: "Frequency modulation", cs: "Kmitočtová modulace" }, short: "FM",
  summary: #{
    en: "The carrier frequency moves up and down with the sound. Wide FM gives broadcast quality, narrow FM serves two-way radios.",
    cs: "Kmitočet nosné se pohybuje nahoru a dolů podle zvuku. Široká FM dává rozhlasovou kvalitu, úzká FM slouží radiostanicím.",
  },
  wave: #{ kind: "fm", index: 2.0 },
  facts: [
    #{ key: "emission", value: "F3E",
       note: #{ en: "The table example for ordinary FM telephony is 16K0F3E, 16 kHz wide.", cs: "Příklad pro běžnou telefonii FM je 16K0F3E, šířka 16 kHz." },
       cite: #{ source: "cfr47-2-202", at: "§ 2.202(g) table, III-A.2 Commercial telephony", quote: "16K0F3E" } },
  ],
  statements: [
    #{ text: #{ en: "The instantaneous frequency follows the instantaneous amplitude of the message.", cs: "Okamžitý kmitočet sleduje okamžitou amplitudu modulačního signálu." },
       cite: #{ source: "cfr47-73-310", at: "§ 73.310(a), Frequency modulation", quote: "the instantaneous radio frequency varies in proportion to the instantaneous amplitude of the modulating signal" } },
    #{ text: #{ en: "FM broadcasting in western Europe and the USA uses a maximum deviation of ±75 kHz.", cs: "Rozhlas FM v západní Evropě a USA používá největší kmitočtový zdvih ±75 kHz." },
       cite: #{ source: "itu-r-bs450", at: "§ 1.1, Note 1; PDF page 3", quote: "In the West European countries and the United States of America, the maximum deviation is ±75 kHz." } },
    #{ text: #{ en: "Monophonic FM broadcasting is designated 180KF3E: 180 kHz wide.", cs: "Monofonní rozhlas FM má označení 180KF3E: šířka 180 kHz." },
       cite: #{ source: "cfr47-2-202", at: "§ 2.202(g) table, III-A.3 Sound broadcasting", quote: "180KF3E" } },
    #{ text: #{ en: "In the US maritime VHF band 156-162 MHz, ±5 kHz deviation counts as 100 percent modulation.", cs: "V námořním pásmu VHF 156-162 MHz v USA odpovídá 100 procentům modulace zdvih ±5 kHz." },
       cite: #{ source: "cfr47-80-213", at: "§ 80.213(a)(2)", quote: "A frequency deviation of ±5 kHz is defined as 100 percent peak modulation" } },
    #{ text: #{ en: "US licence-free FRS handhelds use narrow FM with at most 2.5 kHz deviation.", cs: "Bezlicenční ruční stanice FRS v USA používají úzkou FM se zdvihem nejvýše 2,5 kHz." },
       cite: #{ source: "cfr47-95-575", at: "§ 95.575", quote: "the peak frequency deviation does not exceed 2.5 kHz" } },
    #{ text: #{ en: "The modulation index (peak deviation divided by highest modulation frequency) is typically 0.25 to 5.", cs: "Modulační index (největší zdvih dělený nejvyšším modulačním kmitočtem) bývá 0,25 až 5." },
       cite: #{ source: "ntia-annex-j", at: "J.3.2, item 4; PDF page 3", quote: "0.25 ≤ MI ≤ 5 (typically)" } },
  ],
  formulas: [
    #{ text: "B_n = 2M + 2DK (K = 1: B = 2(Δf + f_m))", meaning: #{ en: "Carson's rule: twice the sum of the highest modulation frequency M and the peak deviation D.", cs: "Carsonovo pravidlo: dvojnásobek součtu nejvyššího modulačního kmitočtu M a největšího zdvihu D." },
       cite: #{ source: "ntia-annex-j", at: "J.3.2, Eq. J-15; PDF page 3", quote: "In its fundamental form, Carson’s rule uses a fixed value of K = 1" } },
    #{ text: "m = D / M", meaning: #{ en: "Peak deviation divided by the highest modulation frequency.", cs: "Největší kmitočtový zdvih dělený nejvyšším modulačním kmitočtem." },
       cite: #{ source: "ntia-annex-j", at: "J.3.2, item 4; PDF page 3", quote: "Values for M and D are often stated in terms of a Modulation Index" } },
  ],
  recognise: #{
    en: "Broadcast FM is a wide band whose edges ripple with the music; narrow FM is a thin line in silence that widens with speech, at even brightness.",
    cs: "Rozhlas FM je široký pás s okraji zvlněnými hudbou; úzká FM je v tichu tenká čára, která se při řeči rozšíří, jas je stálý.",
  },
  gaps: [
    #{ en: "The description of how this signal looks in a spectrum and a waterfall is not backed by a cited source.", cs: "Popis vzhledu tohoto signálu ve spektru a ve vodopádu není doložen citovaným zdrojem." },
    #{ en: "Carson's rule is cited from the NTIA manual, not from Carson's original paper of 1922, which was not checked.", cs: "Carsonovo pravidlo je citováno z příručky NTIA, nikoli z původního Carsonova článku z roku 1922, který nebyl ověřen." },
    #{ en: "The deviation of narrow FM is given only from US rules, because the European standard ETSI EN 300 086 could not be read.", cs: "Zdvih úzké FM je uveden jen podle předpisů USA, protože evropskou normu ETSI EN 300 086 se nepodařilo přečíst." },
    #{ en: "No exact boundary between narrow and wide FM is given, because no source defining one was found.", cs: "Přesná hranice mezi úzkou a širokou FM zde není, protože se nenašel zdroj, který by ji vymezoval." },
  ],
}
