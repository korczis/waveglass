#{
  name: #{ en: "ADS-B (1090 MHz extended squitter)", cs: "ADS-B (rozšířený squitter na 1090 MHz)" },
  summary: #{
    en: "Aircraft announce by themselves, without being asked, who they are, where they are and how fast they fly. Flight-tracking websites are built on it.",
    cs: "Letadla sama bez dotazu oznamují, kdo jsou, kde jsou a jak rychle letí. Na tom stojí weby sledující letecký provoz.",
  },
  modulation: ["ppm"],
  frequencies: [
    #{ from: 1090000000.0, to: 1090000000.0, what: #{ en: "Extended squitter, the same carrier as Mode S replies", cs: "Rozšířený squitter, stejná nosná jako odpovědi módu S" },
       cite: #{ source: "caam-cad10-v4", at: "3.1.2.2.1", quote: "transmissions) from transponders with Mode S capabilities shall be 1 090 plus or minus 1 MHz" } },
  ],
  facts: [
    #{ key: "frame_bits", value: 112,
       note: #{ en: "The message is a 112-bit Mode S format, number 17.", cs: "Zpráva je 112bitový formát módu S číslo 17." },
       cite: #{ source: "caam-cad10-v4", at: "3.1.2.8.6.1", quote: "be a 112-bit downlink format (DF = 17) containing the following fields" } },
    #{ key: "repetition_period", value: [0.4, 0.6],
       note: #{ en: "In flight the position is sent at random intervals of 0.4 to 0.6 s, about twice a second.", cs: "Za letu se poloha vysílá v náhodných intervalech 0,4 až 0,6 s, tedy asi dvakrát za sekundu." },
       cite: #{ source: "caam-cad10-v4", at: "3.1.2.8.6.4.2", quote: "intervals that are uniformly distributed over the range from 0.4 to 0.6 seconds using a time quantization of no greater than 15 milliseconds" } },
  ],
  statements: [
    #{ text: #{ en: "The content of an ADS-B message takes 56 of its 112 bits.", cs: "Vlastní obsah zprávy ADS-B zabírá 56 z jejích 112 bitů." },
       cite: #{ source: "caam-cad10-v4", at: "3.1.2.8.6.2", quote: "ME: Message, extended squitter. This 56-bit (33-88) downlink field" } },
    #{ text: #{ en: "An aircraft sends its flight identification by ADS-B about every five seconds.", cs: "Identifikaci letu vysílá letadlo přes ADS-B zhruba každých pět sekund." },
       cite: #{ source: "caam-cad10-v4", at: "3.1.2.8.6.4.4", quote: "transmissions shall be emitted at random intervals that are uniformly distributed over the range of 4.8 to 5.2 seconds" } },
    #{ text: #{ en: "On the ground, at the slow rate, an aircraft sends its position about once every five seconds.", cs: "Na zemi v pomalém režimu vysílá letadlo polohu zhruba jednou za pět sekund." },
       cite: #{ source: "caam-cad10-v4", at: "3.1.2.8.6.4.3", quote: "surface position squitters shall be emitted at random intervals that are uniformly distributed over the range of 4.8 to 5.2 seconds" } },
    #{ text: #{ en: "The parity of an ADS-B message is combined with the value zero, so any receiver can check it.", cs: "Parita zprávy ADS-B je sloučena s hodnotou nula, ověří ji tedy každý přijímač." },
       cite: #{ source: "caam-cad10-v4", at: "3.1.2.8.6.1", quote: "The PI field shall be encoded with II equal to 0" } },
    #{ text: #{ en: "ADS-B uses the same four-pulse preamble as every Mode S reply.", cs: "ADS-B používá stejnou čtyřimpulsovou úvodní sekvenci jako každá odpověď módu S." },
       cite: #{ source: "caam-cad10-v4", at: "3.1.2.2.4", quote: "The preamble shall be a 4-pulse sequence and the data block shall be binary" } },
  ],
  frame: [
    #{ name: #{ en: "DF: downlink format (17)", cs: "DF: formát sestupné zprávy (17)" }, bits: 5, cite: #{ source: "caam-cad10-v4", at: "3.1.2.3.2.1.2", quote: "DF: Downlink format. This downlink format field (5 bits long except in format 24 where it is 2 bits long)" } },
    #{ name: #{ en: "CA: capability of the transponder", cs: "CA: schopnosti odpovídače" }, bits: 3, cite: #{ source: "caam-cad10-v4", at: "3.1.2.5.2.2.1", quote: "CA: Capability. This 3-bit (6-8) downlink field" } },
    #{ name: #{ en: "AA: aircraft address", cs: "AA: adresa letadla" }, bits: 24, cite: #{ source: "caam-cad10-v4", at: "3.1.2.5.2.2.2", quote: "AA: Address announced. This 24-bit (9-32) downlink field shall contain the aircraft address" } },
    #{ name: #{ en: "ME: message", cs: "ME: zpráva" }, bits: 56, cite: #{ source: "caam-cad10-v4", at: "3.1.2.8.6.2", quote: "ME: Message, extended squitter. This 56-bit (33-88) downlink field" } },
    #{ name: #{ en: "PI: parity", cs: "PI: parita" }, bits: 24, cite: #{ source: "caam-cad10-v4", at: "3.1.2.3.2.1.4", quote: "PI: Parity/interrogator identifier. This 24-bit (33-56) or (89-112) downlink field" } },
  ],
  recognise: #{
    en: "The same pulses as Mode S, 120 microseconds long, repeating from each aircraft several times a second.",
    cs: "Stejné impulsy jako mód S, dlouhé 120 mikrosekund, které se od každého letadla opakují několikrát za sekundu.",
    source: "caam-cad10-v4",
  },
  gaps: [
    #{ en: "How position, speed and identification are coded inside the message is not described, because ICAO Doc 9871 and RTCA DO-260 were not read.", cs: "Kódování polohy, rychlosti a identifikace uvnitř zprávy zde není popsáno, protože dokumenty ICAO Doc 9871 a RTCA DO-260 nebyly použity." },
    #{ en: "The values come from a Malaysian national directive based on ICAO Annex 10, because the ICAO original was not available.", cs: "Hodnoty pocházejí z malajsijského předpisu založeného na příloze ICAO 10, protože originál ICAO nebyl dostupný." },
  ],
}
