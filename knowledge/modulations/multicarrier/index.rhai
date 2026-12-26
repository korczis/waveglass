#{
  name: #{ en: "Multicarrier modulation (family)", cs: "Modulace s více nosnými (skupina)" }, short: "Multicarrier",
  summary: #{
    en: "A fast data stream is split into many slow ones, each on its own carrier.",
    cs: "Rychlý datový tok se rozdělí na mnoho pomalých, každý na vlastní nosné.",
  },
  statements: [
    #{ text: #{ en: "The available band is divided into many narrow sub-channels that are each nearly ideal.", cs: "Dostupné pásmo se rozdělí na mnoho úzkých dílčích kanálů, z nichž každý je téměř ideální." },
       cite: #{ source: "itu-r-sm328", at: "Annex 6, § 5.1; PDF page 72", quote: "subdivide the available channel bandwidth into a number of sub-channels, such that each sub-channel is nearly ideal." } },
  ],
  recognise: #{
    en: "A wide flat-topped block with steep edges.",
    cs: "Široký blok s plochým vrcholem a strmými okraji.",
    source: "itu-r-sm328",
  },
}
