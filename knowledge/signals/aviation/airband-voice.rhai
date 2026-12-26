#{
  name: #{ en: "Aircraft voice radio (VHF airband)", cs: "Letecká hlasová komunikace (pásmo VKV)" },
  summary: #{
    en: "Pilots and controllers talk on these channels. Aviation still uses amplitude modulation.",
    cs: "Na těchto kanálech mluví piloti s řídícími letového provozu. Letectví dodnes používá amplitudovou modulaci.",
  },
  modulation: ["am-dsb"],
  uses: ["60", "63"],
  frequencies: [
    #{ from: 117975000.0, to: 137000000.0, what: #{ en: "Aeronautical mobile band, air to ground voice", cs: "Letecké pohyblivé pásmo, hlasové spojení letadlo-země" },
       cite: #{ source: "icao-annex10-v3", at: "Part II, 2.1.1.3", quote: "The radio frequencies used shall be selected from the radio frequencies in the band 117.975 – 137 MHz." } },
    #{ from: 121500000.0, to: 121500000.0, what: #{ en: "Emergency frequency", cs: "Tísňový kmitočet" },
       cite: #{ source: "ctu-pvp-22-2013", at: "Aeronautical mobile service, paragraph (3)(b), page 4", quote: "kmitočet 121,5 MHz je určen pro tísňové signály a hlasovou tísňovou komunikaci" } },
  ],
  facts: [
    #{ key: "channel_spacing", value: #{ one_of: [8333.33, 25000] },
       note: #{ en: "Channels are 25 kHz apart, or a third of that, 8.3333 kHz, where the band has been divided more finely.", cs: "Kanály mají rozteč 25 kHz, nebo třetinovou 8,3333 kHz tam, kde je pásmo děleno jemněji." },
       cite: #{ source: "icao-annex10-v3", at: "Part II, 2.1, Note", quote: "the channel spacing for 8.33 kHz channel assignments is defined as 25 kHz divided by 3 which is 8.3333 ... kHz" } },
    #{ key: "highest_audio", value: 2500,
       note: #{ en: "The receiver bandwidth for 8.33 kHz equipment is derived from 2500 Hz of audio.", cs: "Šířka pásma přijímače pro zařízení 8,33 kHz se odvozuje ze zvuku širokého 2500 Hz." },
       cite: #{ source: "icao-annex10-v3", at: "Attachment A to Part II, 1.1.2", quote: "consists of 2 500 Hz audio bandwidth" } },
  ],
  statements: [
    #{ text: #{ en: "Voice is sent as double-sideband amplitude modulation, class A3E.", cs: "Hlas se vysílá amplitudovou modulací s oběma postranními pásmy, třída vysílání A3E." },
       cite: #{ source: "icao-annex10-v3", at: "Part II, 2.1.1.1", quote: "Radiotelephone emissions shall be double sideband (DSB) amplitude modulated (AM) carriers. The designation of emission is A3E" } },
    #{ text: #{ en: "The Czech plan allows channels of 25 kHz or 8.33 kHz and prescribes the move to 8.33 kHz.", cs: "Český plán připouští kanály 25 kHz nebo 8,33 kHz a stanoví přechod na 8,33 kHz." },
       cite: #{ source: "ctu-pvp-22-2013", at: "Aeronautical mobile service, paragraph (3)(h), page 4", quote: "je šířka kanálu 25 kHz nebo 8,33 kHz" } },
    #{ text: #{ en: "A ground transmitter must be able to reach a peak modulation factor of at least 0.85.", cs: "Pozemní vysílač musí umět dosáhnout špičkového činitele modulace aspoň 0,85." },
       cite: #{ source: "icao-annex10-v3", at: "Part II, 2.2.1.3", quote: "A peak modulation factor of at least 0.85 shall be achievable." } },
    #{ text: #{ en: "With 8.33 kHz channels a ground station may drift by at most 0.0001 % (about 120 Hz at 120 MHz).", cs: "U kanálů 8,33 kHz se pozemní stanice smí odchýlit nejvýše o 0,0001 % (asi 120 Hz na 120 MHz)." },
       cite: #{ source: "icao-annex10-v3", at: "Part II, 2.2.1.1", quote: "the radio frequency of operation shall not vary more than plus or minus 0.0001 per cent from the assigned frequency" } },
    #{ text: #{ en: "Aircraft voice radio is vertically polarised, so a vertical antenna suits it.", cs: "Letecké hlasové vysílání má svislou polarizaci, hodí se tedy svislá anténa." },
       cite: #{ source: "icao-annex10-v3", at: "Part II, 2.1.1.4", quote: "The design polarization of emissions shall be vertical." } },
  ],
  recognise: #{
    en: "Short transmissions: a carrier line appears, two symmetrical voice sidebands move around it, and it disappears. The carrier alone makes the channel quiet.",
    cs: "Krátké relace: objeví se čára nosné, kolem ní se pohybují dvě souměrná hlasová postranní pásma a pak zmizí. Samotná nosná kanál ztiší.",
  },
  gaps: [
    #{ en: "The numbering of 8.33 kHz channels is not explained, because Volume V of ICAO Annex 10 was not read.", cs: "Číslování kanálů 8,33 kHz zde není vysvětleno, protože svazek V přílohy ICAO 10 nebyl použit." },
    #{ en: "How far the Czech change to 8.33 kHz channels has progressed is not stated, because the plan read dates from 2013.", cs: "Jak pokročil český přechod na kanály 8,33 kHz, zde není uvedeno, protože použitý plán je z roku 2013." },
  ],
}
