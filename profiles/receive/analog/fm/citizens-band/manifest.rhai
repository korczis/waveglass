// Citizens' band: at most 2 kHz of deviation on channels 10 kHz apart (ETSI EN 300 433, clauses 4.4 and 7.3.3).
// The receiver for handheld radios would play it at two fifths of the loudness, and a stronger neighbour over it.
#{
  schema: 1, host: 1, id: "waveglass.profile.analog.fm.citizens-band", version: "1.0.0",
  label: "Narrowband FM (CB radio)", short: "CB FM", group: ["analog", "fm"],
  about: "Voice on the citizens' band, where channels are 10 kHz apart.",
  compose: #{
    receiver: #{ block: "waveglass.block.receiver.fm-voice" },
    listener: #{ block: "waveglass.block.sink.audio", from: "receiver.audio" },
  },
  parameters: #{
    width: #{ min: 4000, max: 10000, "default": 8000 },
    deviation: #{ "default": 2500 },
    audio_cut: #{ "default": 3000 },
  },
  presentation: #{ step: 10000, stay: 30, occupied: 10000, dc_guard: 30000 },
}
