// Aircraft and shortwave: the loudness is in the carrier's envelope.
#{
  schema: 1, host: 1, id: "waveglass.profile.analog.am.voice", version: "1.0.0",
  label: "AM (airband, shortwave)", short: "AM", group: ["analog", "am"], aliases: ["am"],
  about: "Voice in the air band and on shortwave, levelled by the strength of its own carrier.",
  compose: #{
    receiver: #{ block: "waveglass.block.receiver.am-voice" },
    listener: #{ block: "waveglass.block.sink.audio", from: "receiver.audio" },
  },
  // as for FM: a carrier quiets AM more slowly, so a voice as faint needs the lower number, and a steady
  // line about 5 kHz beside it shuts it out sooner: the table "Line beside the station" in profiles/README.md
  parameters: #{ squelch: #{ "default": 2 } },
  presentation: #{ quick: 3, step: 25000, stay: 30, occupied: 10000, dc_guard: 30000 },
}
