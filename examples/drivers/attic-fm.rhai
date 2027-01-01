// An RTL-SDR that only ever receives broadcast FM: the shipped record with what is different.
// Its controls end where the band ends. It names no gain, so it starts with that of the shipped record;
// a gain that suits your antenna is stated under `gains`.
compose([
  base("rtlsdr"),
  #{
    label: "Attic FM dongle",
    tested: false,
    note: "The RTL-SDR's record, held to the FM band.",
    freq: #{ min: 87_500_000, max: 108_000_000 },
    rates: [2_400_000],
  },
])
