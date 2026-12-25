// Sixteen channels anybody may use without a licence.
#{
  order: 6,
  label: "PMR446",
  about: "Handheld radios anybody may use without a licence, on 16 channels 12.5 kHz apart. The view is a board: a channel lights up while somebody speaks.",
  mhz: 446.1, start: 446.00625, mode: "nfm", step: 6250, rate: 2e6,
  plan: channels(#{ from: 446.00625, to: 446.19375, step: 0.0125 }),
  parts: [segment(446, 446.2, "PMR446")],
}
