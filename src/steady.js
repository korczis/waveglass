// How long a signal at the edge of hearing keeps its row. One that crosses the detector's threshold now and
// then would come and go for ever, and shake the rows under it. So the list remembers: each time a row
// left and its signal came back, that signal stays twice as long without a reading, up to MOST_MS. A carrier
// that ended is gone after FIRST_MS; one that wavers blinks a few times and then stands, dimmed while it is
// not heard. proofs/Waveglass/Steady.lean: the stay only grows, it is bounded, and a day has few blinks.
//
//   const steady = WaveglassSteady()
//   steady.gone(hz, silent)     may the row go, `silent` ms after its last reading? True is remembered.
//   steady.forget()             another radio: what was learned here says nothing there
(function (g) {
  const FIRST_MS = 15000;
  const MOST_MS = 960000; // six doublings: a quarter of an hour
  const DOUBLINGS = 6;
  /** The stay of a signal that left `n` times. */
  const stay = (n) => (n < DOUBLINGS ? FIRST_MS * 2 ** n : MOST_MS);

  g.WaveglassSteady = () => {
    const left = new Map(); // hz -> how many times its row went
    return {
      gone(hz, silent) {
        const n = left.get(hz) || 0;
        if (silent <= stay(n)) return false;
        left.set(hz, n + 1);
        return true;
      },
      forget() { left.clear(); },
    };
  };
  Object.assign(g.WaveglassSteady, { stay, FIRST_MS, MOST_MS });
})(globalThis);
