// The noise floor as one number again, 2 dB above the median: for a band you know to be flat, or to see
// what the curve along the band changes. Replace the expression with your own and put it in again.
compose([base("waveglass.profile.analysis.spectrum"), #{
  id: "local.profile.analysis.flat-floor", version: "1.0.0",
  label: "Spectrum over one flat floor", short: "FLAT",
  about: "Looks at the band and holds every signal against one number.",
  rules: #{ floor: "median + 2" },
}])
