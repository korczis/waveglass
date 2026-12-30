// The colours of the waterfall: how a level over the noise becomes one of 256 steps, and a step a colour.
// No DOM, so the page, a lab and Node share it.
//
// A louder signal must never look weaker, so the lightness of a ramp only rises (on a dark page) or only
// falls (on a light one); test/ramp.test.mjs checks each step. To use colours of your own, replace
// WaveglassRamp.RAMPS.dark or .light: any number of #rrggbb stops, spread evenly over the range.
//
//   WaveglassRamp.table(stops)       256 colours as r, g, b bytes
//   WaveglassRamp.step(db, floor)    which of them shows a level of `db` over a noise floor of `floor`
(function (g) {
  const RAMPS = {
    dark: ['#0b1220', '#1b3a86', '#1566b5', '#1a9b7c', '#e2ae33', '#fff3c4'],
    light: ['#f8fafc', '#a5cdf8', '#5fabe8', '#228c78', '#8a4a12', '#45100a'],
  };
  const RANGE_DB = 48; // from the first colour to the last
  const UNDER_DB = 3; // the first colour stands this far under the noise floor

  function table(stops) {
    const rgb = stops.map((h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16)));
    const lut = new Uint8ClampedArray(256 * 3);
    for (let i = 0; i < 256; i++) {
      const x = (i / 255) * (rgb.length - 1);
      const a = Math.floor(x);
      const b = Math.min(rgb.length - 1, a + 1);
      for (let c = 0; c < 3; c++) lut[i * 3 + c] = rgb[a][c] + (rgb[b][c] - rgb[a][c]) * (x - a);
    }
    return lut;
  }
  const step = (db, floor) => Math.max(0, Math.min(255, Math.round(((db - floor + UNDER_DB) / RANGE_DB) * 255)));
  g.WaveglassRamp = { RAMPS, RANGE_DB, UNDER_DB, table, step };
})(globalThis);
