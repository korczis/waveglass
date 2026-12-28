// A page that draws slower than its radio sends stays with the radio. The stream is read in order, and what
// waits in it is not lost but late: a page that needed 60 ms for each of 30 frames a second was 10 s behind
// after 20 s, and learned of another listener's tune as much later. Here a page that can draw every frame
// does, and one that cannot passes over what has waited, as proofs/Waveglass/KeepUp.lean states and proves
// it. No DOM.
//
//   const keeping = WaveglassKeepUp(take)   take(item) does the work: it reads and draws a frame
//   keeping.hear(item)                      each item, as it comes; at once when there is time for it
//   keeping.stop()                          what waits belongs to a stream that was left or lost; one that comes back is heard
(function (g) {
  const MOST_MS = 100; // the longest pause, the most time in hand, and the slowest stream: ten frames a second
  const WAIT = 2; // frames that may wait: a look takes longer than what is only drawn, and its time is made good after it
  /** What the page owes the browser after a turn of `took` ms, when a frame comes each `gap` ms: a turn that
   *  fits between two frames leaves time in hand for one that does not. */
  const owes = (owed, took, gap) => Math.max(-MOST_MS, Math.min(MOST_MS, owed + took - gap));
  /** The pause after a turn: long enough for a click and for the frames that came meanwhile, and what is owed. */
  const rest = (owed) => Math.max(1, owed);
  /** Which of two that wait is taken: the newer, but one only to draw never takes the place of a look, which
   *  says how the radio is tuned. */
  const stands = (waiting, item) => (waiting && !waiting.between && item.between ? waiting : item);
  /** What waits once `item` came: each in its turn, or, when that are too many, the one that stands for all. */
  const held = (waiting, item) => (waiting.length < WAIT ? [...waiting, item] : [[...waiting, item].reduce(stands, null)]);

  g.WaveglassKeepUp = (take, { clock = () => performance.now(), later = setTimeout, cancel = clearTimeout } = {}) => {
    let waiting = [];
    let timer = null;
    let free = -Infinity; // when the next turn may begin
    let owed = 0;
    let gap = MOST_MS; // between two frames, as they come: measured, for one stream brings thirty a second and another ten
    let last = null;
    function turn() {
      cancel(timer);
      timer = null;
      const [item, ...others] = waiting;
      waiting = others;
      const began = clock();
      try { take(item); } finally {
        const ended = clock();
        owed = owes(owed, ended - began, gap);
        free = ended + rest(owed);
        owed = Math.min(0, owed); // paid by the pause
        if (waiting.length) timer = later(turn, free - ended);
      }
    }
    return {
      hear(item) {
        const now = clock();
        if (last !== null) gap += (Math.min(MOST_MS, now - last) - gap) / 16; // some come at once after a turn: their mean counts
        last = now;
        waiting = held(waiting, item);
        if (now >= free) turn(); // the timers of a page in the background may come a second late: it does not wait for them
        else timer ??= later(turn, free - now);
      },
      stop() { cancel(timer); timer = null; waiting = []; },
    };
  };
  Object.assign(g.WaveglassKeepUp, { owes, rest, stands, held, MOST_MS, WAIT });
})(globalThis);
