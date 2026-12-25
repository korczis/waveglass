// Short calls on many channels: what matters is who spoke, when and where.
#{
  order: 2,
  label: "Airband",
  about: "Pilots and controllers, in AM so that two calls at once are both heard. Calls are short and spread over the band, so the view is a timeline and a log.",
  mhz: 125.0, mode: "am",
  plan: [
    #{ name: "Emergency", mhz: 121.5, about: "The international distress frequency" },
    #{ name: "Rescue", mhz: 123.1, about: "Search and rescue, beside 121.5" },
    #{ name: "Air to air", mhz: 123.45, about: "Between aircraft over oceans and remote areas" },
  ],
  parts: [segment(108, 118, "Navigation beacons"), segment(118, 137, "Voice, AM")],
  panels: ["activity", "log", "channels"],
}
