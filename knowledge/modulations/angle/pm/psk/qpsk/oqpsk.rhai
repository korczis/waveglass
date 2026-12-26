#{
  name: #{ en: "Offset quadrature phase shift keying", cs: "Čtyřstavové klíčování fázovým zdvihem s časovým posunem" }, short: "OQPSK",
  summary: #{
    en: "QPSK whose two halves never change at the same moment: one is late by half a symbol. The phase then never jumps by half a turn and the strength dips less. Zigbee and weather satellites use it.",
    cs: "QPSK, jehož dvě složky se nikdy nemění současně: jedna je o půl symbolu opožděná. Fáze tak nikdy neskočí o půl otáčky a síla méně klesá. Používají ji Zigbee a meteorologické družice.",
  },
  wave: #{ kind: "offset", states: 4, roll: 0.35 },
  statements: [
    #{ text: #{ en: "The offset makes the variations of the envelope of filtered QPSK smaller.", cs: "Posun zmenšuje kolísání obálky filtrovaného QPSK." },
       cite: #{ source: "itu-r-sm328", at: "Annex 6, § 1.4; PDF page 63", quote: "This can be reduced in practice by using offset QPSK (OQPSK) modulation in which the orthogonal components and the envelope variations are reduced." } },
    #{ text: #{ en: "The envelope is still not constant, so a non-linear amplifier widens the spectrum again.", cs: "Obálka přesto není konstantní, takže nelineární zesilovač spektrum opět rozšíří." },
       cite: #{ source: "itu-r-sm328", at: "Annex 7, § 3; PDF page 84", quote: "since OQPSK is a non-constant envelope scheme, power amplifier non-linearity causes spectral regrowth" } },
    #{ text: #{ en: "In IEEE 802.15.4 (Zigbee) the I and Q channels alternate, half a chip apart.", cs: "V IEEE 802.15.4 (Zigbee) se složky I a Q střídají s posunem o půl čipu." },
       cite: #{ source: "ti-cc2420", at: "section 10; PDF page 24", quote: "transmitted alternately in the I and Q channels with one half chip period offset" } },
    #{ text: #{ en: "With pulses shaped as half a sine it becomes the same thing as MSK.", cs: "S pulzy ve tvaru půlsinusovky je totéž co MSK." },
       cite: #{ source: "ti-cc2420", at: "section 10; PDF page 24", quote: "with half-sine chip shaping. This is equivalent to MSK modulation" } },
    #{ text: #{ en: "The weather satellite Meteor-M N2-3 sends its pictures with it on 137.1 MHz.", cs: "Meteorologická družice Meteor-M N2-3 jí vysílá snímky na 137,1 MHz." },
       cite: #{ source: "mit-lrpt-2023", at: "section II", quote: "The Meteor M2-3 satellite transmits an OQPSK signal at 137.1MHz" } },
  ],
  recognise: #{
    en: "In the spectrum the same as QPSK; the vector diagram gives it away, because its path does not cross the centre.",
    cs: "Ve spektru stejné jako QPSK; prozradí je vektorový diagram, protože jeho dráha neprochází středem.",
  },
  gaps: [
    #{ en: "The description of how this signal looks in a spectrum and a waterfall is not backed by a cited source.", cs: "Popis vzhledu tohoto signálu ve spektru a ve vodopádu není doložen citovaným zdrojem." },
    #{ en: "That the phase never jumps by half a turn is not backed by a cited source; the sources read say only that the variations of the envelope are smaller.", cs: "Že fáze nikdy neskočí o půl otáčky, není doloženo citovaným zdrojem; přečtené zdroje říkají jen to, že obálka kolísá méně." },
  ],
}
