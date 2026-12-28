// A page that draws slower than its radio sends stays with the radio. The stream is read in order, and what
// waits in it is not lost but late: a page that needed 60 ms for each of 30 frames a second was 10 s behind
// after 20 s, and learned of another listener's tune as much later. Here a frame that waited is passed over
// for the newer one, as proofs/Waveglass/KeepUp.lean states and proves it. No DOM.
//
//   const keeping = WaveglassKeepUp(take)   take(item) does the work: it reads and draws a frame
//   keeping.hear(item)                      each item, as it comes; at once when there is time for it
//   keeping.stop()                          what waits belongs to a stream that was left or lost; one that comes back is heard
(function (g) {
  const REST_MS = 100;
  /** The pause after a turn of `took` ms: as long as the turn, so that a click finds a moment too. */
  const rest = (took) => Math.min(took, REST_MS);
  /** Which of two that wait is taken: the newer, but one only to draw never takes the place of a look, which
   *  says how the radio is tuned. */
  const stands = (waiting, item) => (waiting && !waiting.between && item.between ? waiting : item);

  g.WaveglassKeepUp = (take, { clock = () => performance.now(), later = setTimeout, cancel = clearTimeout } = {}) => {
    let waiting = null;
    let timer = null;
    let free = -Infinity; // when the next turn may begin
    function turn() {
      cancel(timer);
      const item = waiting;
      waiting = timer = null;
      const began = clock();
      try { take(item); } finally {
        const ended = clock();
        free = ended + rest(ended - began);
      }
    }
    return {
      hear(item) {
        waiting = stands(waiting, item);
        const left = free - clock();
        if (left <= 0) turn(); // the timers of a page in the background may come a second late: it does not wait for them
        else timer ??= later(turn, left);
      },
      stop() { cancel(timer); waiting = timer = null; },
    };
  };
  Object.assign(g.WaveglassKeepUp, { rest, stands, REST_MS });
})(globalThis);
