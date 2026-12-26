#{
  name: #{ en: "Audio frequency shift keying", cs: "Klíčování kmitočtovým zdvihem ve zvukovém pásmu" }, short: "AFSK",
  summary: #{
    en: "Data become two audible tones, and an ordinary voice radio sends the tones as if they were speech. Amateur packet radio with APRS and the calling system of ships work so.",
    cs: "Data se změní ve dva slyšitelné tóny a obyčejná hovorová radiostanice je vyšle, jako by to byla řeč. Tak funguje amatérské paketové rádio s APRS i volací systém lodí.",
  },
  wave: #{ kind: "afsk" },
  statements: [
    #{ text: #{ en: "Amateur packet radio at 1200 bit/s follows the Bell 202 modem and switches between 1200 and 2200 Hz.", cs: "Amatérské paketové rádio s 1200 bit/s vychází z modemu Bell 202 a přepíná mezi 1200 a 2200 Hz." },
       cite: #{ source: "direwolf-guide-1-7", at: "section 8.2; PDF page 52", quote: "It is based on the Bell 202 standard which switches between 1200 and 2200 Hz tones to represent the two signal states" } },
    #{ text: #{ en: "Any radio made for voice can send it.", cs: "Vyšle ji každá radiostanice určená pro hlas." },
       cite: #{ source: "direwolf-guide-1-7", at: "section 8.2; PDF page 52", quote: "should work with any transceiver designed for voice" } },
    #{ text: #{ en: "Ships call each other on VHF with tones of 1300 and 2100 Hz around a subcarrier of 1700 Hz.", cs: "Lodě se na VHF volají tóny 1300 a 2100 Hz kolem pomocné nosné 1700 Hz." },
       cite: #{ source: "itu-r-m493", at: "Annex 1, § 1.3.2; PDF page 7", quote: "frequency-shift between 1 300 and 2 100 Hz; the sub-carrier being at 1 700 Hz" } },
    #{ text: #{ en: "The telephone modem V.23 uses the same two tones for up to 1200 Bd.", cs: "Telefonní modem V.23 používá tytéž dva tóny pro rychlost do 1200 Bd." },
       cite: #{ source: "itu-t-v23", at: "§ 2; PDF page 3", quote: "Mode 2: up to 1200 bauds 1700 Hz 1300 Hz 2100 Hz" } },
    #{ text: #{ en: "US emergency alerts carry their codes this way at 520.83 bits per second.", cs: "Výstražný systém v USA takto přenáší své kódy rychlostí 520,83 bitu za sekundu." },
       cite: #{ source: "cfr47-11-31", at: "§ 11.31(a)(1)", quote: "must use Audio Frequency Shift Keying at a rate of 520.83 bits per second" } },
    #{ text: #{ en: "Their tones are 2083.3 Hz for a one and 1562.5 Hz for a zero.", cs: "Jejich tóny jsou 2083,3 Hz pro jedničku a 1562,5 Hz pro nulu." },
       cite: #{ source: "cfr47-11-31", at: "§ 11.31(a)(1)", quote: "Mark frequency is 2083.3 Hz and space frequency is 1562.5 Hz" } },
  ],
  recognise: #{
    en: "It looks like narrow FM voice, but an FM receiver plays a harsh two-tone rattle; the spectrum of the audio shows two humps.",
    cs: "Vypadá jako hlas v úzké FM, z přijímače FM však zní drsné dvoutónové chrčení; spektrum zvuku má dva hrbolky.",
  },
  gaps: [
    #{ en: "The description of how this signal looks in a spectrum and a waterfall is not backed by a cited source.", cs: "Popis vzhledu tohoto signálu ve spektru a ve vodopádu není doložen citovaným zdrojem." },
    #{ en: "The Bell 202 tones come from the guide of a packet radio program, because the Bell specification itself was not found; the APRS protocol reference (version 1.2 draft) was searched and does not state the modem.", cs: "Tóny Bell 202 pocházejí z příručky programu pro paketové rádio, protože samotná specifikace Bell se nenašla; protokol APRS (návrh verze 1.2) byl prohledán a modem neuvádí." },
    #{ en: "The class of emission is not given, because no source read states it for these tones over FM.", cs: "Druh vysílání zde není, protože jej žádný přečtený zdroj pro tyto tóny přes FM neuvádí." },
  ],
}
