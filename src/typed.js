// What a person types and what a link carries, as the numbers the radio takes: a frequency, read
// and written so that it comes back to the hertz, and a tuning step. No DOM.
//
//   WaveglassTyped.frequency('446,00625')   446006250, or 0 for what is no one number
//   WaveglassTyped.shown(446006250)         '446.00625', in MHz
//   WaveglassTyped.step('12500', own)       12500, or `own` for what is no step
(function (g) {
  const UNITS = { k: 1e3, m: 1e6, g: 1e9 };
  const BARE_MHZ = 1e5;       // a number with no unit is in MHz below this, and in Hz from it on
  const STEP_MAX = 10000000;  // as server/band.schema.json

  /** "99.2", "99,2", "446.00625", "1090", "145500k", "2.437G", "98 MHz" in whole hertz. */
  function frequency(text) {
    const m = String(text).trim().replace(',', '.').match(/^(\d+\.?\d*|\.\d+)\s*([kmg]?)(?:hz)?$/i);
    if (!m) return 0;
    const v = Number(m[1]);
    const hz = v * (UNITS[m[2].toLowerCase()] || (v < BARE_MHZ ? 1e6 : 1));
    return Number.isFinite(hz) ? Math.round(hz) : 0;
  }
  /** MHz with three decimals, and as many more as the frequency needs. */
  const shown = (hz) => (hz / 1e6).toFixed(6).replace(/0{1,3}$/, '');
  /** The step a link asks for: a band or a receiver of its own may bring one the list has not. */
  const step = (text, own) => (/^\d+$/.test(text) && Number(text) >= 1 && Number(text) <= STEP_MAX ? Number(text) : own);

  g.WaveglassTyped = { frequency, shown, step };
})(globalThis);
