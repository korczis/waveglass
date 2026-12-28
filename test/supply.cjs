// The air of the browser step about interference (test/e2e.cjs), which test/supply.test.mjs reads without a browser:
// one switching supply, heard in the bands of its cases, and a transmitter beside it in one of them.
const SPACING = 0.140625; // 72 bins of the display at 2 MS/s, and 18 at 8
const row = [144.6068359, 445.6068359, 433.6068359, 97.6068359, 942.1068359].flatMap((from) => Array.from({ length: 8 }, (_, k) => ({ name: `Line ${k}`, kind: 'nfm', mhz: Math.round((from + k * SPACING) * 1e6) / 1e6, dbfs: -52, tone_hz: 0 })));
const real = { name: 'A carrier', kind: 'nfm', mhz: 145.7, dbfs: -45, tone_hz: 700 };
module.exports = { stations: [...row, real] };
