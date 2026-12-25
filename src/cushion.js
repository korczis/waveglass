// How much audio the player keeps in hand. A network delivers in bursts: a home Wi-Fi was measured
// to pause for half a second. The cushion starts at START_S; each time it runs dry it fills half as
// deep again, once, before it plays on, and a calm minute lets it shrink a tenth. So one pause is
// one gap, and the next pause of that length is none.
// Its arithmetic is in whole samples, as proofs/Waveglass/Cushion.lean states and proves it.
(function (g) {
  // Self-contained: the AudioWorklet is given this function as text (src/audio.js).
  function cushion(rate) {
    const least = Math.round(rate * 0.3);
    const most = Math.round(rate * 1.5);
    const room = Math.round(rate * 0.5); // above the target before the oldest audio is dropped
    const calm = rate * 60;
    let target = least;
    let primed = false;
    let quiet = 0;
    return {
      target: () => target,
      /** May it play, with `n` samples in hand? Once it does, it plays until it is dry. */
      ready(n) { if (!primed && n >= target) primed = true; return primed; },
      dry() { primed = false; quiet = 0; target = Math.min(most, target + Math.floor(target / 2)); },
      played(k) {
        quiet += k;
        if (quiet < calm) return;
        quiet = 0;
        target = Math.max(least, target - Math.floor(target / 10));
      },
      /** The samples to drop of `n` in hand: none, or all above the target. */
      excess: (n) => (n > target + room ? n - target : 0),
    };
  }
  g.WaveglassCushion = cushion;
})(globalThis);
