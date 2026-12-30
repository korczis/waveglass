// One correction for a radio's crystal, in parts per million: the arithmetic for a radio this page drives over USB,
// and the field in the radio's settings that says it. native/radio/crystal.rs is the same for a server's radio and
// says what the number is and why its sign is as it is; proofs/Waveglass/Crystal.lean holds both to one definition.
//
//   WaveglassCrystal.hardware(100e6, 20000)      100002000: what the device is asked for, 20 ppm in thousandths
//   WaveglassCrystal.centre({ freq, ppm })       the same for a tuning; src/usb.js alone asks, where it tunes
//   const field = WaveglassCrystal.field({ $, say, tune })     tune(ppm) → whether the radio took it
//   field.paint(limits)      hidden for a radio that knows no correction
//   field.fill(params)       field.told(radio)   whether it is kept, by the radio's status
(function (g) {
  const PARTS = 1e9;
  const MOST = 200;
  const LIMITS = { min: -MOST, max: MOST, step: 0.001, by: 'waveglass' };

  /** `asked × (1 + by / 10⁹)` to the nearest Hz. Every number here is whole and far below 2⁵³, so none is rounded. */
  function hardware(asked, by) {
    const n = 2 * asked * by + PARTS;
    const left = n % (2 * PARTS);
    return asked + (n - (left < 0 ? left + 2 * PARTS : left)) / (2 * PARTS);
  }
  const centre = ({ freq, ppm }) => hardware(freq, Math.round(ppm * 1000));
  /** A correction as a radio takes it, to a thousandth. */
  function read(ppm) {
    if (typeof ppm !== 'number' || !Number.isFinite(ppm)) throw new Error('ppm must be a number');
    if (Math.abs(ppm) > MOST) throw new Error(`ppm must be within ${-MOST}..${MOST}`);
    return Math.round(ppm * 1000) / 1000 + 0; // no negative zero
  }
  /** What somebody wrote: a comma counts as a point and a typeset minus as a minus. NaN for what is no number. */
  const typed = (text) => (text.trim() === '' ? NaN : Number(text.trim().replace(',', '.').replace('\u2212', '-')));

  function field({ $, say, tune }) {
    let at = 0;
    const input = $('in-ppm');
    const wrong = (why) => {
      $('ppm-wrong').textContent = why;
      $('ppm-wrong').classList.toggle('hidden', !why);
      input.toggleAttribute('aria-invalid', !!why);
    };
    const fill = ({ ppm = 0 }) => { at = ppm; input.value = String(ppm); wrong(''); };
    $('crystal').addEventListener('submit', (ev) => ev.preventDefault()); // Enter has changed the field already
    input.addEventListener('change', async () => {
      const ppm = typed(input.value);
      if (!(Math.abs(ppm) <= MOST)) { wrong(say('A number from {1} to {2}.', -MOST, MOST)); return; }
      wrong('');
      if (!(await tune(ppm))) fill({ ppm: at }); // the page says why
    });
    return {
      paint(limits) { $('crystal').classList.toggle('hidden', !limits.ppm); },
      fill,
      told({ crystal }) { $('ppm-state').textContent = crystal && crystal.error ? say('It holds until the radio\'s program ends: it could not be kept.') : ''; },
    };
  }
  g.WaveglassCrystal = { hardware, centre, read, typed, field, LIMITS };
})(globalThis);
