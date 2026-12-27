#{
  name: #{ en: "Differential binary phase shift keying", cs: "Diferenční dvoustavové klíčování fázovým zdvihem" }, short: "DBPSK",
  summary: #{
    en: "One bit in every step: the phase either stays or turns by half a circle. The receiver compares each symbol with the one before and needs no reference of its own. Sigfox sensors and the slowest Wi-Fi use it.",
    cs: "V každém kroku jeden bit: fáze buď zůstane, nebo se otočí o půl kruhu. Přijímač porovnává každý symbol s předchozím a nepotřebuje vlastní vzor. Používají je čidla Sigfox a nejpomalejší Wi-Fi.",
  },
  wave: #{ kind: "phase", states: 2, roll: 0.35 },
  facts: [
    #{ key: "states", value: 2,
       note: #{ en: "It is the binary form: the phase changes in one of two ways.", cs: "Je to dvoustavová podoba: fáze se mění jedním ze dvou způsobů." },
       cite: #{ source: "sigfox-ep-specs", at: "section 2.4.3", quote: "a differential binary phase shift keying (D-BPSK) modulation" } },
  ],
  statements: [
    #{ text: #{ en: "Sigfox devices send to the network with it.", cs: "Zařízení Sigfox jím vysílají směrem k síti." },
       cite: #{ source: "sigfox-ep-specs", at: "section 2.4.3", quote: "3D-UNB implements a differential binary phase shift keying (D-BPSK) modulation in uplink" } },
    #{ text: #{ en: "The first Wi-Fi with direct sequence sends 1 Mbit/s with it.", cs: "První Wi-Fi s přímou posloupností jím vysílá 1 Mbit/s." },
       cite: #{ source: "ieee-80211-96-11", at: "page 2, Datarates and Modulation", quote: "Differential Binary Phase Shift Keying" } },
    #{ text: #{ en: "Differential coding as RDS defines it: a zero repeats the previous output bit, a one inverts it.", cs: "Diferenční kódování, jak je vymezuje RDS: nula předchozí výstupní bit zopakuje, jednička jej obrátí." },
       cite: #{ source: "itu-r-bs643", at: "Annex 1, § 1.6; PDF page 4", quote: "when an input 1 occurs, the new output bit is the complement of the previous output bit" } },
  ],
  recognise: #{
    en: "In the spectrum the same as BPSK; only decoding tells whether the bits lie in the phase or in its changes.",
    cs: "Ve spektru stejné jako BPSK; zda bity nese fáze, nebo její změny, prozradí až dekódování.",
  },
  gaps: [
    #{ en: "The description of how this signal looks in a spectrum and a waterfall is not backed by a cited source.", cs: "Popis vzhledu tohoto signálu ve spektru a ve vodopádu není doložen citovaným zdrojem." },
    #{ en: "How many more errors it makes than BPSK is not given, because no source stating it was read.", cs: "O kolik více chyb má než BPSK, zde není, protože nebyl přečten zdroj, který by to uváděl." },
    #{ en: "That the receiver needs no phase reference is not backed by a cited source.", cs: "Že přijímač nepotřebuje fázový vzor, není doloženo citovaným zdrojem." },
  ],
}
