#{
  name: #{ en: "AM radio broadcasting (long and medium wave)", cs: "Rozhlasové vysílání AM (dlouhé a střední vlny)" },
  summary: #{
    en: "The oldest kind of radio broadcasting. The strength of the carrier follows the sound, so even the simplest receiver can play it.",
    cs: "Nejstarší způsob rozhlasového vysílání. Síla nosné vlny sleduje zvuk, takže ho přehraje i nejjednodušší přijímač.",
  },
  modulation: ["am-dsb"],
  uses: ["116"],
  frequencies: [
    #{ from: 148500.0, to: 283500.0, what: #{ en: "Long-wave broadcasting band, Region 1 only", cs: "Dlouhovlnné rozhlasové pásmo, jen Region 1" },
       cite: #{ source: "itu-wrs16-ge75", at: "§ 1 Introduction", quote: "148.5-283.5 kHz for LF in Region 1 only." } },
    #{ from: 526500.0, to: 1606500.0, what: #{ en: "Medium-wave broadcasting band in Regions 1 and 3", cs: "Středovlnné rozhlasové pásmo v Regionech 1 a 3" },
       cite: #{ source: "itu-wrs16-ge75", at: "§ 1 Introduction", quote: "526.5-1 606.5 kHz for MF in Regions 1 and 3." } },
  ],
  facts: [
    #{ key: "channel_spacing", value: 9000,
       note: #{ en: "In Region 1 long-wave and medium-wave channels are 9 kHz apart.", cs: "V Regionu 1 jsou kanály na dlouhých i středních vlnách vzdálené 9 kHz." },
       cite: #{ source: "itu-wrs16-ge75", at: "§ 1 Introduction", quote: "Channel spacing for these bands is 9 kHz." } },
    #{ key: "bandwidth", value: 8000,
       note: #{ en: "With audio up to 4 kHz the transmission needs 8 kHz, twice the audio bandwidth.", cs: "Se zvukem do 4 kHz potřebuje vysílání 8 kHz, tedy dvojnásobek šířky zvukového pásma." },
       cite: #{ source: "itu-r-sm1138", at: "Table, section 3 Sound broadcasting", quote: "8K00A3EGN" } },
    #{ key: "highest_audio", value: [4000, 10000],
       note: #{ en: "The highest audio frequency is chosen between 4 and 10 kHz according to the wanted quality.", cs: "Nejvyšší zvukový kmitočet se volí mezi 4 a 10 kHz podle požadované kvality." },
       cite: #{ source: "itu-r-sm1138", at: "Table, section 3 Sound broadcasting", quote: "and 10 000 depending on the" } },
  ],
  statements: [
    #{ text: #{ en: "Every carrier frequency is a whole multiple of 9 kHz.", cs: "Každý kmitočet nosné je celým násobkem 9 kHz." },
       cite: #{ source: "itu-wrs16-ge75", at: "§ 1 Introduction", quote: "The carrier frequencies correspond to integral multiples of 9." } },
    #{ text: #{ en: "The medium-wave band has 120 channels; three of them are reserved for low-power transmitters.", cs: "Středovlnné pásmo má 120 kanálů, z nichž tři jsou vyhrazeny vysílačům malého výkonu." },
       cite: #{ source: "itu-wrs16-ge75", at: "§ 1 Introduction", quote: "This band has 120 channels of which three are reserved for low power transmitters" } },
    #{ text: #{ en: "The long-wave band has 15 channels.", cs: "Dlouhovlnné pásmo má 15 kanálů." },
       cite: #{ source: "itu-wrs16-ge75", at: "§ 1 Introduction", quote: "This band has 15 channels used mainly in the European Broadcasting Area" } },
    #{ text: #{ en: "The emission occupies twice the audio bandwidth because both sidebands are sent.", cs: "Vysílání zabírá dvojnásobek šířky zvukového pásma, protože se vysílají obě postranní pásma." },
       cite: #{ source: "itu-r-bs639", at: "considering a)", quote: "the bandwidth of emission is twice the audio-frequency (AF) bandwidth" } },
  ],
  recognise: #{
    en: "A steady line (the carrier) with two mirror-image sidebands that move with the programme.",
    cs: "Stálá čára (nosná) se dvěma zrcadlově souměrnými postranními pásmy, která se mění podle pořadu.",
  },
  gaps: [
    #{ en: "The modulation depth used on air is not given, because no source read states it.", cs: "Hloubka modulace používaná ve vysílání zde není, protože ji žádný použitý zdroj neuvádí." },
    #{ en: "Which AM transmitters still operate in the Czech Republic was not verified.", cs: "Které vysílače AM v České republice ještě vysílají, nebylo ověřeno." },
  ],
}
