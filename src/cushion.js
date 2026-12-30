// How much audio the player keeps in hand. A network delivers in bursts: a home Wi-Fi was measured
// to pause for 0.35 to 0.56 s, so the cushion starts at 0.6 s, over all of them. Each time it runs
// dry it fills half as deep again, once, before it plays on, and a calm minute lets it shrink a
// tenth. So a longer pause is one gap, and the next pause of that length is none. These are the numbers of
// Auto; each choice of the listener brings its own (src/sound-delay.js), and none is repeated here.
// A change of station or centre takes something out of the hand, for no sound comes while the radio settles: it is
// put back at once (`lack`).
// Its arithmetic is in whole samples, as proofs/Waveglass/Cushion.lean states and proves it.
(function (g) {
  // Self-contained: the AudioWorklet is given this function as text (src/audio.js).
  function cushion(rate, { least: from, most: to, room: over }) {
    const least = Math.round(rate * from);
    const most = Math.round(rate * to);
    const room = Math.round(rate * over); // above the target before the oldest audio is dropped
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
      /** The samples missing of the target, with `n` in hand. */
      lack: (n) => Math.max(0, target - n),
      /** The samples to drop of `n` in hand: none, or all above the target. */
      excess: (n) => (n > target + room ? n - target : 0),
    };
  }
  g.WaveglassCushion = cushion;
})(globalThis);
