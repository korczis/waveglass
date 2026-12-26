// How many rows of the waterfall a frame fills. A row is a fixed time, so the same height is the
// same seconds at any pace of frames, and the time axis is right at each. No DOM.
//
//   const rows = WaveglassRows()
//   rows.of(t)     rows for the frame heard at t, in s: usually 1 at 30 frames a second, 3 at 10
//   rows.PER_S     rows a second
(function (g) {
  const PER_S = 30;
  const MOST = 6; // a longer pause is a retune or a network's: it is left out, not painted over

  g.WaveglassRows = () => {
    let next = null; // the row after the last one filled, counted from time zero
    return {
      PER_S,
      of(t) {
        const now = Math.floor((Math.round(t * 1000) * PER_S) / 1000) + 1;
        if (next === null) next = now - 1;
        const due = now - next;
        // another radio's clock, or a pause: counting starts again here
        if (due < -1 || due > MOST) { next = now; return due > MOST ? MOST : 1; }
        // a frame early by a row still gets one, and the one after it gives it back
        const rows = due === 0 ? 1 : Math.max(0, due);
        next += rows;
        return rows;
      },
    };
  };
})(globalThis);
