#{
  name: #{ en: "Phase modulation", cs: "Fázová modulace" }, short: "PM",
  summary: #{
    en: "The phase of the carrier is shifted in step with the message. Analogue PM is rare; its digital form, PSK, is everywhere.",
    cs: "Fáze nosné se posouvá podle zprávy. Analogová PM je vzácná, její číslicová podoba PSK je všude.",
  },
  wave: #{ kind: "pm", index: 1.0 },
  statements: [
    #{ text: #{ en: "Analogue phase modulation is rarely used, because receivers are more complex.", cs: "Analogová fázová modulace se používá zřídka, protože vyžaduje složitější přijímač." },
       cite: #{ source: "ntia-annex-j", at: "J.3.3; PDF page 3", quote: "Analog Phase Modulation (PM) is rarely used because of the more complex receiving hardware required." } },
    #{ text: #{ en: "Phase-modulated emissions start with G.", cs: "Fázově modulovaná vysílání začínají písmenem G." },
       cite: #{ source: "cfr47-2-201", at: "§ 2.201(c)(3)", quote: "Phase modulation" } },
    #{ text: #{ en: "US maritime rules treat phase-modulated voice (G3E) the same way as FM voice (F3E).", cs: "Námořní předpisy USA zacházejí s fázově modulovaným hlasem (G3E) stejně jako s FM (F3E)." },
       cite: #{ source: "cfr47-80-213", at: "§ 80.213(b)", quote: "Radiotelephone transmitters using A3E, F3E and G3E emission must have a modulation limiter" } },
  ],
  formulas: [
    #{ text: "B_n = 2(h + 1)·M", meaning: #{ en: "Carson's rule for analogue PM; h is the phase modulation index, M the highest modulation frequency.", cs: "Carsonovo pravidlo pro analogovou PM; h je index fázové modulace, M nejvyšší modulační kmitočet." },
       cite: #{ source: "ntia-annex-j", at: "J.3.3, Eq. J-17; PDF page 3", quote: "where h is the phase modulation index" } },
  ],
  recognise: #{
    en: "On a spectrum analogue PM voice cannot be told from FM voice.",
    cs: "Ve spektru nelze analogový hlas PM odlišit od hlasu FM.",
  },
  gaps: [
    #{ en: "The description of how this signal looks in a spectrum and a waterfall is not backed by a cited source.", cs: "Popis vzhledu tohoto signálu ve spektru a ve vodopádu není doložen citovaným zdrojem." },
  ],
}
