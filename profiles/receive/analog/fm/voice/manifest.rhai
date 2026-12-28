// Handheld radios and repeaters: 5 kHz of deviation on a 12.5 kHz raster.
#{
  schema: 1, host: 1, id: "waveglass.profile.analog.fm.voice", version: "1.0.0",
  label: "Narrowband FM (PMR, 2 m, marine)", short: "NFM", group: ["analog", "fm"], aliases: ["nfm"],
  about: "Voice on handheld radios, amateur repeaters and the marine band.",
  compose: #{
    receiver: #{ block: "waveglass.block.receiver.fm-voice" },
    listener: #{ block: "waveglass.block.sink.audio", from: "receiver.audio" },
  },
  // an empty channel is silent: ten minutes of noise never opened it, and a voice is through from about
  // 4 dB over the noise of its channel, where it begins to be understood (profiles/README.md)
  // a transmitter is seldom on its frequency to the hertz: it is followed 2.5 kHz to either side
  // a steady line about 5 kHz beside a station can keep the squelch shut: the table "Line beside the station" in profiles/README.md
  parameters: #{ width: #{ min: 4000 }, squelch: #{ "default": 4 }, afc: #{ "default": 2500 } },
  presentation: #{ quick: 2, step: 12500, stay: 30, occupied: 12500, dc_guard: 30000 },
}
