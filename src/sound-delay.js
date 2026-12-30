// How far the sound runs behind the radio, as the listener chooses (the pane Sound, Audio). What the player keeps
// in hand is both what carries it over a pause of the network and how late a new station is heard, so no
// one value suits everybody. The choice is this browser's own and stands over a reload, another station and
// another player. That every choice fits the player's ring is proven (proofs/Waveglass/Cushion.lean).
//
//   const delay = WaveglassSoundDelay({ rows, board, player })
//   delay.depth()                      what a new player is made with
(function (g) {
  /** What may be chosen, in seconds: what the player starts with and never goes under, the most it learns to
   *  wait, and the room: what may lie over that before the oldest sound is dropped down to it. Sound that was
   *  held up comes in one piece; what the room lets stay of it covers the next hold, and is heard as delay. So
   *  Steady has a wide one, and Auto, which one long hold must not leave late for good, half a second.
   *  Known, and left so: a shallower choice within the first second of Listen, before the sound begins, keeps the
   *  deeper reserve until the next change; and Short takes a slow retune for a pause and learns it (0.15 to 0.225 s).
   *  The one place of these numbers: whatever most + room under 4 s holds is proven and tested as it stands. */
  const DELAYS = {
    auto: { least: 0.6, most: 1.5, room: 0.5 },
    short: { least: 0.15, most: 0.45, room: 0.15 },
    steady: { least: 1.2, most: 2.4, room: 1.5 },
  };
  /** rows: the radio buttons; player(): the one that plays now, or null. */
  function soundDelay({ rows, board, player }) {
    const depth = () => DELAYS[board.get('delay')];
    function follow() {
      for (const r of rows) r.checked = r.value === board.get('delay');
      const plays = player();
      if (plays) plays.keep(depth());
    }
    for (const r of rows) r.addEventListener('change', () => board.set('delay', r.value));
    board.on('delay', follow);
    follow();
    return { depth };
  }
  g.WaveglassDelays = DELAYS;
  g.WaveglassSoundDelay = soundDelay;
})(globalThis);
