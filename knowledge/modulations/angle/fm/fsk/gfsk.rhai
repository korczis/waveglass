#{
  name: #{ en: "Gaussian frequency shift keying", cs: "Gaussovské klíčování kmitočtovým zdvihem" }, short: "GFSK",
  summary: #{
    en: "FSK with the jumps between frequencies smoothed by a Gaussian filter, so the signal takes less room. Bluetooth and DECT phones use it.",
    cs: "FSK, jehož skoky mezi kmitočty vyhlazuje Gaussův filtr, takže signál zabere méně místa. Používá ho Bluetooth a telefony DECT.",
  },
  wave: #{ kind: "frequency", index: 0.5, bt: 0.5 },
  statements: [
    #{ text: #{ en: "The CC1101 chip makes GFSK from 2-FSK by a Gaussian filter with BT = 0.5.", cs: "Obvod CC1101 vytváří GFSK z 2-FSK Gaussovým filtrem s BT = 0,5." },
       cite: #{ source: "ti-cc1101", at: "section 16.1; PDF page 42", quote: "2-FSK can optionally be shaped by a Gaussian filter with BT = 0.5, producing a GFSK modulated signal." } },
    #{ text: #{ en: "More data fit into the same bandwidth than with plain FSK.", cs: "Do stejné šířky pásma se vejde víc dat než u prostého FSK." },
       cite: #{ source: "ti-cc1101", at: "section 16.1; PDF page 42", quote: "Thus, higher data rates can be transmitted in the same bandwidth using GFSK." } },
    #{ text: #{ en: "The DECT standard prescribes GFSK with a nominal BT of 0.5.", cs: "Norma DECT předepisuje GFSK se jmenovitým BT 0,5." },
       cite: #{ source: "etsi-en-300175-2", at: "clause 5.4.1; PDF page 27", quote: "The modulation method shall be Gaussian Frequency Shift Keying (GFSK) with a bandwidth-bit period product of nominally 0,5." } },
    #{ text: #{ en: "The nominal peak deviation of DECT is 288 kHz.", cs: "Jmenovitý největší zdvih DECT je 288 kHz." },
       cite: #{ source: "etsi-en-300175-2", at: "clause 5.4.2; PDF page 27", quote: "The nominal peak deviation (f) shall be 288 kHz." } },
    #{ text: #{ en: "In DECT a one is sent above the carrier frequency and a zero below it.", cs: "V DECT se jednička vysílá nad kmitočtem nosné, nula pod ním." },
       cite: #{ source: "etsi-en-300175-2", at: "clause 5.4.2; PDF page 27", quote: "A binary \"0\" is encoded with a peak frequency deviation of (-f)" } },
  ],
  recognise: #{
    en: "A compact smooth hump without side ripples; frequency-hopping users such as Bluetooth show it as short dashes at changing places.",
    cs: "Kompaktní hladký kopeček bez postranního zvlnění; u systémů s kmitočtovým skákáním, jako je Bluetooth, krátké čárky na měnících se místech.",
  },
  gaps: [
    #{ en: "The description of how this signal looks in a spectrum and a waterfall is not backed by a cited source.", cs: "Popis vzhledu tohoto signálu ve spektru a ve vodopádu není doložen citovaným zdrojem." },
    #{ en: "The modulation index of Bluetooth is not given here, because its specification could not be read.", cs: "Modulační index Bluetooth zde není uveden, protože se jeho specifikaci nepodařilo přečíst." },
    #{ en: "The number of bits per symbol is not given, because the sources describe two frequencies but do not state the number.", cs: "Počet bitů na symbol zde není, protože zdroje popisují dva kmitočty, ale tento počet výslovně neuvádějí." },
  ],
}
