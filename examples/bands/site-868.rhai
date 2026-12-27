// A module of one's own: the alarm channels of 868 MHz around one site, to see when something transmits there.
// In the radio: Write a module (or Edit this view), Open a file, Apply. The segments are those of the Czech
// frequency plan (server/allocations/cz.json); another country has its own.
//
// It shows energy and times. waveglass decodes no protocol on these channels, so it does not say which device
// sent, and a quiet hour does not mean that nothing is there: ten looks a second miss what is shorter.
#{
  label: "868 MHz at our site",
  about: "Alarm channels at 868 to 870 MHz: when each was in use. Nothing here is decoded, and a quiet channel proves nothing.",
  mhz: 869.15, mode: "nfm", audible: false,
  rate: 2e6, step: 12500, width: 12500,
  parts: [
    segment(868.6, 868.7, "Alarms, lower"),
    segment(869.2, 869.4, "Alarms, middle"),
    segment(869.65, 869.7, "Alarms, upper"),
  ],
  panels: ["activity", "log", "density"],
}
