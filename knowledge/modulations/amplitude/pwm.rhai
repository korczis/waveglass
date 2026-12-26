#{
  name: #{ en: "Pulse width modulation", cs: "Pulzní šířková modulace" }, short: "PWM",
  summary: #{
    en: "Every pulse is equally high and the message lies in how long it lasts. The time signal DCF77 tells its ones from its zeros this way.",
    cs: "Všechny pulzy jsou stejně vysoké a zprávu nese jejich délka. Časový signál DCF77 takto rozlišuje jedničky a nuly.",
  },
  wave: #{ kind: "pwm" },
  statements: [
    #{ text: #{ en: "In emission designators a sequence of pulses modulated in width or duration starts with L.", cs: "V označení druhu vysílání začíná sled pulzů modulovaných šířkou neboli dobou trvání písmenem L." },
       cite: #{ source: "cfr47-2-201", at: "§ 2.201(c)(5)", quote: "Modulated in width/duration" } },
    #{ text: #{ en: "DCF77 marks each second by a mark 0.1 s long for a zero and 0.2 s long for a one.", cs: "DCF77 označuje každou sekundu značkou dlouhou 0,1 s pro nulu a 0,2 s pro jedničku." },
       cite: #{ source: "ptb-dcf77-code", at: "Encoding scheme", quote: "a second mark with a duration of 0.1 s correspond to a binary zero, and a second mark with a duration of 0.2 s to a binary one" } },
  ],
  recognise: #{
    en: "Seen over time, pulses of one height and different lengths; the level averaged over many of them follows the message.",
    cs: "V čase pulzy jedné výšky a různých délek; úroveň zprůměrovaná přes mnoho z nich sleduje zprávu.",
  },
  gaps: [
    #{ en: "The description of how this signal looks in a spectrum and a waterfall is not backed by a cited source.", cs: "Popis vzhledu tohoto signálu ve spektru a ve vodopádu není doložen citovaným zdrojem." },
    #{ en: "No formula for the bandwidth is given, because the sources read state one only for unmodulated and position-modulated pulses.", cs: "Vzorec pro šířku pásma zde není, protože přečtené zdroje jej uvádějí jen pro nemodulované a polohově modulované pulzy." },
    #{ en: "The use of PWM in switched amplifiers, motor control and remote controls is not given, because no source on it was read.", cs: "Použití PWM ve spínaných zesilovačích, při řízení motorů a v dálkových ovladačích zde není, protože o něm nebyl přečten žádný zdroj." },
  ],
}
