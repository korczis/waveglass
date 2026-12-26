// Hardware waveglass ships no record for. Everything is stated here; the names of the stages are
// those SoapySDRUtil --probe prints for the device. Nobody has run this record on an Airspy yet.
let stage = |id, element, start| #{
  id: id, element: element, label: element + " gain", min: 0, max: 15, step: 1, "default": start,
};
#{
  schema: "waveglass-driver/1",
  label: "Airspy Mini",
  tested: false,
  note: "Prepared from the vendor's figures and not run on the hardware.",
  "match": #{ driver: "airspy" },
  rates: [6_000_000],
  default_rate: 6_000_000,
  freq: #{ min: 24_000_000, max: 1_700_000_000 },
  sample: #{ stream: "CF32", bits: 12 },
  usable_bandwidth: 0.8,
  dc_spike: false,
  agc: false,
  gains: [stage.call("lna", "LNA", 7), stage.call("mix", "MIX", 7), stage.call("vga", "VGA", 7)],
  switches: [#{
    id: "biastee", label: "Bias tee (4.5 V on the antenna)", powers_antenna: true, "default": false,
    setting: #{ key: "biastee", on: "true", off: "false" },
  }],
}
