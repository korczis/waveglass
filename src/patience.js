// How the page waits for a radio it cannot reach now: the pauses between two attempts, which refusals
// another attempt cannot change, and a pause that ends early when the network returns. It never gives
// up: a radio at home comes back after a power cut, and a shared link has to open it then.
// The pauses are in whole ms, as proofs/Waveglass/Patience.lean states and proves them.
(function (g) {
  const FIRST = 1250;
  const MOST = 15000;
  const DOUBLINGS = 4; // from here on every pause is the longest one

  /** The pause after attempt `n` (from 0), in ms. `u`, 0 to 999 by chance, takes up to a fifth off it,
   *  so the pages that lost the same radio do not all call it in the same moment. */
  const pause = (n, u) => {
    const whole = n < DOUBLINGS ? Math.min(MOST, FIRST * 2 ** n) : MOST;
    return whole - Math.floor((whole * u) / 5000);
  };

  /** Whether another attempt would be refused the same: the call itself is wrong, or the key is. The
   *  rendezvous passes a radio's own refusal on as 429, so that one is known by its words. */
  const NEEDS_KEY = 'this radio needs its key';
  const NOT_IT = 'that is not the radio this key belongs to';
  const final = (e) => [400, 401, 403].includes(e.status) || [NEEDS_KEY, NOT_IT].includes(e.message);

  /** Waits `ms`, or until `on` says the network is back. */
  const nap = (ms, on = g) => new Promise((resolve) => {
    const done = () => { clearTimeout(timer); on.removeEventListener('online', done); resolve(); };
    const timer = setTimeout(done, ms);
    on.addEventListener('online', done);
  });

  g.WaveglassPatience = { pause, final, nap, NOT_IT, chance: () => Math.floor(Math.random() * 1000), LONG: DOUBLINGS };
})(globalThis);
