#{
  name: #{ en: "On-off keying", cs: "Klíčování zapnuto/vypnuto" }, short: "OOK",
  summary: #{
    en: "The simplest digital radio: transmitter on means one, off means zero. Common in cheap remote controls and sensors.",
    cs: "Nejjednodušší číslicový přenos: vysílač zapnutý znamená jedničku, vypnutý nulu. Běžné v levných dálkových ovladačích a čidlech.",
  },
  wave: #{ kind: "keyed", states: 2, index: 1.0 },
  statements: [
    #{ text: #{ en: "The power amplifier is simply switched on for a one and off for a zero.", cs: "Koncový stupeň se pro jedničku zapne a pro nulu vypne." },
       cite: #{ source: "ti-cc1101", at: "section 16.3; PDF page 43", quote: "OOK modulation simply turns the PA on or off to modulate ones and zeros respectively." } },
    #{ text: #{ en: "The SX1276 transceiver supports OOK from 1.2 to 32.768 kbit/s.", cs: "Obvod SX1276 podporuje OOK od 1,2 do 32,768 kbit/s." },
       cite: #{ source: "semtech-sx1276", at: "section 2.5.2, table, symbol BRO; PDF page 15", quote: "Bit rate, OOK Programmable 1.2 - 32.768 kbps" } },
    #{ text: #{ en: "Hand-sent Morse code is on-off keying of the carrier; at 25 words per minute it is designated 100HA1A.", cs: "Ručně vysílaná Morseova abeceda je klíčování nosné zapnuto/vypnuto; při 25 slovech za minutu má označení 100HA1A." },
       cite: #{ source: "ntia-annex-j", at: "Table A, Fixed and mobile services (Telegraphy); PDF page 13", quote: "100HA1A" } },
  ],
  recognise: #{
    en: "Bursts of a single line that breaks up into dashes; the pulse lengths are read from amplitude against time.",
    cs: "Shluky jedné čáry rozpadající se na čárky; délky pulzů se čtou z průběhu amplitudy v čase.",
    source: "itu-r-sm1600",
  },
  gaps: [
    #{ en: "The use of OOK in remote controls and sensors is common knowledge and is not backed by a cited source.", cs: "Použití OOK v dálkových ovladačích a čidlech je obecně známé, není však doloženo citovaným zdrojem." },
    #{ en: "No bandwidth rule for data sent by OOK is given, because the sources found cover only Morse code.", cs: "Pravidlo pro šířku pásma dat vysílaných pomocí OOK zde chybí, protože nalezené zdroje se týkají jen Morseovy abecedy." },
    #{ en: "The cited source supports only the reading of pulses from amplitude against time; the rest of the description of the signal's appearance is not backed by a source.", cs: "Citovaný zdroj dokládá jen čtení pulzů z průběhu amplitudy v čase; zbytek popisu vzhledu signálu není zdrojem doložen." },
  ],
}
