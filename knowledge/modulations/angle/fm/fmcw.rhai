#{
  name: #{ en: "Frequency-modulated continuous wave", cs: "Kmitočtově modulovaná stálá vlna" }, short: "FMCW",
  summary: #{
    en: "The transmitter never falls silent and its frequency keeps sliding. An echo comes back a little behind, and the difference of the two frequencies tells how far away it was. Car radars and aircraft radio altimeters measure so.",
    cs: "Vysílač nikdy neumlkne a jeho kmitočet se neustále posouvá. Ozvěna se vrátí o něco pozadu a rozdíl obou kmitočtů prozradí, jak je cíl daleko. Tak měří radary v autech a letadlové radiovýškoměry.",
  },
  wave: #{ kind: "sweep" },
  statements: [
    #{ text: #{ en: "Unlike a pulsed radar it transmits all the time; it measures distance, angle and speed.", cs: "Na rozdíl od pulzního radaru vysílá stále; měří vzdálenost, úhel a rychlost." },
       cite: #{ source: "ti-spyy005", at: "Introduction; PDF page 2", quote: "FMCW radars transmit a frequency-modulated signal continuously in order to measure range as well as angle and velocity" } },
    #{ text: #{ en: "The frequency rises evenly with time; one such rise is called a chirp.", cs: "Kmitočet roste rovnoměrně s časem; jednomu takovému přejetí se říká chirp." },
       cite: #{ source: "ti-spyy005", at: "Range measurement; PDF page 3", quote: "the frequency increases linearly with time. This type of signal is also called a chirp" } },
    #{ text: #{ en: "Mixed with what is being sent, the echo of one object gives one steady tone.", cs: "Po smíchání s právě vysílaným signálem dá ozvěna jednoho předmětu jeden stálý tón." },
       cite: #{ source: "ti-spyy005", at: "Range measurement; PDF page 4", quote: "the IF signal consists of a tone with a constant frequency" } },
    #{ text: #{ en: "Car radars at 76 to 81 GHz sweep 1 to 4 GHz.", cs: "Radary v autech na 76 až 81 GHz přejíždějí 1 až 4 GHz." },
       cite: #{ source: "itu-r-m2057", at: "Annex 1, Table 1; PDF page 5", quote: "Chirp bandwidth GHz 1 2-4 2-4 2-4 2" } },
    #{ text: #{ en: "Radio altimeters measure height so: the difference of the frequencies grows evenly with it.", cs: "Radiovýškoměry tak měří výšku: rozdíl kmitočtů s ní rovnoměrně roste." },
       cite: #{ source: "itu-r-m2059", at: "Annex 1, § 2.1.2; PDF page 6", quote: "is directly proportional to the height of the aircraft above the ground" } },
  ],
  formulas: [
    #{ text: "H₀ = c·Δf / (2·df/dt)", meaning: #{ en: "Distance from the frequency difference Δf; c is the speed of light and df/dt how fast the transmitter slides.", cs: "Vzdálenost z rozdílu kmitočtů Δf; c je rychlost světla a df/dt říká, jak rychle se vysílač přelaďuje." },
       cite: #{ source: "itu-r-m2059", at: "Annex 1, § 2.1.2, Eq. (2); PDF page 6", quote: "the height above terrain can be calculated using the following formula" } },
    #{ text: "B_n = 2·B_FM/CW", meaning: #{ en: "B_FM/CW is the peak deviation of the frequency from the carrier.", cs: "B_FM/CW je největší odchylka kmitočtu od nosné." },
       cite: #{ source: "ntia-annex-j", at: "J.3.7, Eq. J-26; PDF page 8", quote: "peak difference between instantaneous frequency of the modulated wave and the carrier frequency for FM/CW radar systems" } },
  ],
  recognise: #{
    en: "A saw or a zigzag in the waterfall: slanted lines across the whole band, repeated without a pause and without data.",
    cs: "Pila nebo klikatá čára ve vodopádu: šikmé čáry přes celé pásmo, opakované bez přestávky a bez dat.",
  },
  gaps: [
    #{ en: "The description of how this signal looks in a spectrum and a waterfall is not backed by a cited source.", cs: "Popis vzhledu tohoto signálu ve spektru a ve vodopádu není doložen citovaným zdrojem." },
    #{ en: "Whether the envelope is constant is not stated, because no source read says so in words.", cs: "Zda je obálka konstantní, zde není uvedeno, protože to žádný přečtený zdroj výslovně neříká." },
    #{ en: "The class of emission is not given, because no source read states it for these radars.", cs: "Druh vysílání zde není, protože jej žádný přečtený zdroj pro tyto radary neuvádí." },
  ],
}
