// Channels wider than the gaps between them: they overlap, and share the air by time.
let wifi = channels(#{ from: 2412, to: 2472, step: 5, prefix: "Wi-Fi " });
#{
  label: "Wi-Fi 2.4 GHz",
  about: "Wi-Fi, Bluetooth and microwave ovens in one band. Wi-Fi channels are 20 MHz wide but 5 MHz apart, so they overlap; the view shows how full the air is.",
  mhz: 2437.0, mode: "waveglass.profile.analysis.spectrum", hear: "wfm", audible: false, step: 1000000, rate: 20e6, width: 20000000,
  plan: wifi + [
    #{ name: "BLE 37", mhz: 2402, width: 2000000, about: "Bluetooth Low Energy advertising" },
    #{ name: "BLE 38", mhz: 2426, width: 2000000, about: "Bluetooth Low Energy advertising" },
    #{ name: "BLE 39", mhz: 2480, width: 2000000, about: "Bluetooth Low Energy advertising" },
  ],
  parts: [segment(2400, 2483.5, "ISM")],
  panels: ["density", "occupancy", "channels"],
}
