// What each use of the spectrum is to somebody with a receiver. A use is named by the number the
// regulator gives it (application.csv), because its name may be reworded. The converter refuses a
// use of the plan that no kind lists, and one that two kinds list.
//   mode     how it is heard; none: there is nothing to listen to
//   heard    from and to in MHz: where that holds. Aviation speaks in AM from 108 to 137 MHz, and
//            what it sends at 1 GHz is data; amateurs speak in NFM only above the short waves
//   panels   the view it opens with, when the conventions of bands/ are not the best one
let speech = |mode, from, to| #{ mode: mode, heard: [from, to] };
let seen = |panels| #{ panels: panels };
let quiet = #{};

#{
  broadcast: #{
    label: #{ en: "Radio and television", cs: "Rozhlas a televize" },
    uses: #{
      "175": #{ mode: "wfm", heard: [87.5, 108], panels: ["stations", "activity"] },
      "116": #{ mode: "am", heard: [0.1, 30], panels: ["activity", "log"] },
      "34": seen.call(["density", "occupancy"]), "157": seen.call(["density", "occupancy"]),
      "27": quiet, "76": quiet, "178": quiet, "200": quiet, "201": quiet,
    },
  },
  aviation: #{
    label: #{ en: "Aviation", cs: "Letectví" },
    uses: #{
      "60": speech.call("am", 108, 137), "63": speech.call("am", 108, 137), "82": speech.call("am", 108, 137), "130": speech.call("am", 108, 137), "198": speech.call("am", 108, 137),
      "164": quiet, "48": quiet, "23": quiet, "69": quiet, "61": quiet, "62": quiet, "64": quiet,
      "124": quiet, "166": quiet, "196": quiet, "197": quiet, "199": quiet,
    },
  },
  maritime: #{
    label: #{ en: "Ships and rescue", cs: "Lodě a záchrana" },
    uses: #{
      "172": speech.call("nfm", 156, 163), "68": speech.call("nfm", 156, 163), "41": speech.call("am", 121, 124),
      "6": quiet, "32": quiet, "36": quiet, "42": quiet, "74": quiet, "180": quiet,
    },
  },
  amateur: #{
    label: #{ en: "Radio amateurs", cs: "Radioamatéři" },
    uses: #{ "10": speech.call("nfm", 29, 1300), "28": speech.call("nfm", 144, 1300) },
  },
  everybody: #{
    label: #{ en: "Handheld radios for everybody", cs: "Vysílačky pro každého" },
    uses: #{ "79": speech.call("nfm", 26, 28), "93": speech.call("nfm", 446, 447), "72": quiet, "177": quiet },
  },
  professional: #{
    label: #{ en: "Professional radio networks", cs: "Profesionální rádiové sítě" },
    uses: #{
      "96": speech.call("nfm", 29, 960), "95": speech.call("nfm", 29, 960), "94": speech.call("nfm", 29, 960), "19": speech.call("nfm", 29, 960),
      "5": quiet, "46": quiet, "137": quiet, "158": quiet, "190": quiet, "195": quiet,
    },
  },
  networks: #{
    label: #{ en: "Mobile networks", cs: "Mobilní sítě" },
    uses: #{
      "47": seen.call(["occupancy", "density"]), "182": seen.call(["occupancy", "density"]),
      "173": seen.call(["density", "occupancy"]), "21": quiet, "70": quiet, "203": quiet,
    },
  },
  devices: #{
    label: #{ en: "Devices and sensors", cs: "Zařízení a čidla" },
    uses: #{
      "52": seen.call(["devices", "log", "activity", "density"]), "77": seen.call(["devices", "log", "activity", "density"]),
      "98": seen.call(["devices", "log", "activity"]), "147": seen.call(["devices", "log", "activity"]), "179": seen.call(["devices", "log", "activity"]),
      "174": seen.call(["density", "occupancy"]), "176": seen.call(["density", "occupancy"]), "210": seen.call(["density", "occupancy"]),
      "194": seen.call(["density", "log"]), "139": speech.call("wfm", 30, 2000),
      "12": quiet, "138": quiet, "143": quiet, "144": quiet, "151": quiet, "152": quiet, "153": quiet, "154": quiet,
      "155": quiet, "184": quiet, "208": quiet, "209": quiet, "211": quiet, "212": quiet, "213": quiet,
    },
  },
  programme: #{
    label: #{ en: "Stage and reporting", cs: "Pódium a reportáže" },
    uses: #{ "15": speech.call("wfm", 30, 2000), "35": quiet, "205": quiet, "206": quiet, "207": quiet },
  },
  links: #{
    label: #{ en: "Fixed links", cs: "Pevné spoje" },
    uses: #{ "84": quiet, "85": quiet, "86": quiet, "73": quiet, "204": quiet },
  },
  satellites: #{
    label: #{ en: "Satellites", cs: "Družice" },
    uses: #{ "30": quiet, "99": quiet, "100": quiet, "123": quiet, "181": quiet, "193": quiet },
  },
  science: #{
    label: #{ en: "Weather, science and time", cs: "Počasí, věda a čas" },
    uses: #{
      "66": seen.call(["activity", "log", "density"]),
      "9": quiet, "55": quiet, "65": quiet, "105": quiet, "122": quiet, "169": quiet, "188": quiet, "192": quiet,
    },
  },
  radar: #{ label: #{ en: "Radar", cs: "Radary" }, uses: #{ "107": quiet, "189": quiet } },
  defence: #{ label: #{ en: "Defence", cs: "Obrana" }, uses: #{ "71": quiet } },
}
