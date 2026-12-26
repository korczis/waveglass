#{
  name: #{ en: "PMR446 walkie-talkies", cs: "Vysílačky PMR446" },
  summary: #{
    en: "Small handheld radios that anyone may use without a personal licence. Older ones are analogue, newer ones may be digital.",
    cs: "Malé ruční vysílačky, které smí používat každý bez individuálního oprávnění. Starší jsou analogové, novější mohou být digitální.",
  },
  wave: #{ kind: "fm", index: 1.0 },
  modulation: ["fm", "4fsk"],
  uses: ["93"],
  frequencies: [
    #{ from: 446000000.0, to: 446200000.0, what: #{ en: "PMR 446 in the Czech Republic", cs: "PMR 446 v Česku" },
       cite: #{ source: "ctu-spectrum", at: "/en/band/440-448-mhz", quote: "446 – 446.2 MHz" } },
  ],
  facts: [
    #{ key: "channel_spacing", value: 12500,
       note: #{ en: "Analogue channels are 12.5 kHz apart.", cs: "Analogové kanály jsou od sebe 12,5 kHz." },
       cite: #{ source: "ecc-dec-15-05", at: "decides 2, PDF page 4", quote: "with a channel plan based on 12.5 kHz spacing" } },
    #{ key: "deviation", value: 2500,
       note: #{ en: "In a 12.5 kHz channel the frequency may swing by at most 2.5 kHz.", cs: "V kanálu 12,5 kHz smí být kmitočtový zdvih nejvýše 2,5 kHz." },
       cite: #{ source: "etsi-en-303405", at: "clause 7.3.3.1, table 2, PDF page 22", quote: "in kHz in kHz 12,5 ±2,5" } },
    #{ key: "transmit_power", value: 0.5,
       note: #{ en: "The equipment standard V1.1.1 limits radiated power to 500 mW.", cs: "Norma pro zařízení V1.1.1 omezuje vyzářený výkon na 500 mW." },
       cite: #{ source: "etsi-en-303405", at: "clause 1, PDF page 8", quote: "effective radiated power not exceeding 500 mW and angle modulated" } },
  ],
  statements: [
    #{ text: #{ en: "The first analogue channel is at 446.00625 MHz.", cs: "První analogový kanál je na 446,00625 MHz." },
       cite: #{ source: "ecc-dec-15-05", at: "decides 2, PDF page 4", quote: "the lowest carrier frequency is 446.00625 MHz" } },
    #{ text: #{ en: "Digital channels are 6.25 or 12.5 kHz apart, starting at 446.003125 or 446.00625 MHz.", cs: "Digitální kanály mají rozestup 6,25 nebo 12,5 kHz a začínají na 446,003125 nebo 446,00625 MHz." },
       cite: #{ source: "ecc-dec-15-05", at: "decides 3, PDF page 4", quote: "a channel plan based on 6.25 kHz and 12.5 kHz spacing where the lowest carrier frequencies are 446.003125 MHz and 446.00625 MHz respectively" } },
    #{ text: #{ en: "The European decision as amended on 30 October 2026 allows up to 1 W; national rules must adopt it first.", cs: "Evropské rozhodnutí ve znění z 30. října 2026 připouští až 1 W; nejprve je musí převzít národní pravidla." },
       cite: #{ source: "ecc-dec-15-05", at: "decides 8, PDF page 4", quote: "power not exceeding 1 W" } },
    #{ text: #{ en: "A radio whose talk button can be latched must stop after 180 seconds.", cs: "Vysílačka, jejíž klíčovací tlačítko lze zaaretovat, se musí po 180 sekundách vypnout." },
       cite: #{ source: "ecc-dec-15-05", at: "decides 9, PDF page 5", quote: "shall apply a 180 seconds maximum transmitter time-out" } },
  ],
  recognise: #{
    en: "Narrow speech signals on a 12.5 kHz raster just above 446 MHz. Analogue voice is clear in a narrow FM receiver, often with a low hum from the selective-call tone.",
    cs: "Úzké hovorové signály v rastru 12,5 kHz těsně nad 446 MHz. Analogový hlas je v úzkopásmovém FM přijímači srozumitelný, často s hlubokým brumem podtónu selektivní volby.",
  },
  gaps: [
    #{ en: "It is not established whether Czech rules already allow 1 W; the older limit is 500 mW.", cs: "Není zjištěno, zda česká pravidla již dovolují 1 W; starší limit je 500 mW." },
    #{ en: "The digital mode with 6.25 kHz channels is not described, because its standard (TS 102 490) was not read.", cs: "Digitální režim s kanály 6,25 kHz zde není popsán, protože jeho standard (TS 102 490) nebyl prostudován." },
    #{ en: "The tones used for selective calling are not listed, because no source for them was read.", cs: "Tóny pro selektivní volbu zde nejsou uvedeny, protože k nim nebyl prostudován žádný zdroj." },
  ],
}
