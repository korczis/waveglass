// A band to look at: nothing here is demodulated, so nothing is heard.
#{
  schema: 1, host: 1, id: "waveglass.profile.analysis.spectrum", version: "1.0.0",
  label: "Spectrum only", short: "Look", group: ["analysis"],
  about: "Who sends, where and how much, for bands whose signals Waveglass does not demodulate. It gives no audio.",
  compose: #{ spectrum: #{ block: "waveglass.block.analysis.spectrum" } },
  presentation: #{ step: 100000, stay: 30, occupied: 100000, dc_guard: 0 },
}
