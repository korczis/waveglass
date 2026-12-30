// Lab: the audio kept in hand against a network that pauses and two clocks that differ. It runs the page's own src/cushion.js.
(function (g) {
  const RATE = 48000;
  const TICK = 480; // 10 ms
  const SECONDS = 180;
  g.WaveglassLabs.cushion = {
    title: 'Keep the sound whole over a bad network', height: 'h-96', label: 'The audio in hand over three minutes, and the depth the player aims at', uses: ['cushion.js', 'sound-delay.js'],
    caption: 'Three minutes of playing, computed in your browser by the very function the radio\'s player uses. The clocks differ here far more than real ones do.',
    controls: [
      { type: 'range', name: 'pause', label: 'The network pauses for', min: 0, max: 3, step: 0.1, value: 0.4, unit: ' s' },
      { type: 'range', name: 'every', label: 'It pauses every', min: 10, max: 60, step: 5, value: 20, unit: ' s' },
      { type: 'range', name: 'drift', label: 'The radio\'s clock against the sound card\'s', min: -5000, max: 5000, step: 500, value: 0, unit: ' ppm' }],
    outputs: { gaps: 'gaps in the sound', silence: 'silence in them', depth: 'depth it aims at in the end', dropped: 'audio dropped' },
    run(s) {
      const [pause, every, drift] = [Number(s.pause), Number(s.every), Number(s.drift)];
      const hand = g.WaveglassCushion(RATE, g.WaveglassDelays.auto);
      const [points, aims] = [[], []];
      let [n, held, sent, gaps, silent, dropped, started] = [0, 0, 0, 0, 0, 0, false];
      for (let k = 1; k <= (SECONDS * RATE) / TICK; k++) {
        const t = (k * TICK) / RATE;
        const made = Math.floor(k * TICK * (1 + drift / 1e6)); // by the radio's clock
        held += made - sent; sent = made;
        if (!(t >= every && t % every < pause)) {
          n += held; held = 0;
          const d = hand.excess(n);
          n -= d; dropped += d;
        }
        const play = hand.ready(n) ? Math.min(n, TICK) : 0;
        n -= play; hand.played(play);
        if (hand.ready(0) && play < TICK) { gaps++; hand.dry(); }
        started = started || play > 0;
        if (started) silent += TICK - play;
        if (k % 50 === 0) { points.push([t, n / RATE]); aims.push([t, hand.target() / RATE]); }
      }
      const num = { gaps, silence: silent / RATE, depth: hand.target() / RATE, dropped: dropped / RATE, pause };
      return { num, points, aims, out: { gaps: String(gaps), silence: `${num.silence.toFixed(2)} s`, depth: `${num.depth.toFixed(2)} s`, dropped: `${num.dropped.toFixed(2)} s` } };
    },
    option: (d, s, ui) => ({
      grid: { left: 52, right: 20, top: 48, bottom: 44 }, tooltip: { trigger: 'axis', valueFormatter: (v) => v.toFixed(2) }, legend: { top: 0, textStyle: { color: ui.ink } },
      xAxis: ui.axis({ min: 0, max: SECONDS, name: 's' }), yAxis: ui.axis({ min: 0, name: 's' }),
      series: [{ type: 'line', name: ui.say('in hand'), showSymbol: false, data: d.points, lineStyle: { width: 1.5, color: ui.color[0] }, itemStyle: { color: ui.color[0] }, areaStyle: { opacity: 0.12 } },
        { type: 'line', name: ui.say('aimed at'), showSymbol: false, data: d.aims, lineStyle: { width: 2, type: 'dashed', color: ui.color[1] }, itemStyle: { color: ui.color[1] } }],
    }),
    tasks: [
      { ask: 'Find a pause that is heard once and never again.', why: 'Running dry makes the player aim half as deep again, so the next pause of that length is covered.',
        done: (n) => n.gaps === 1 && n.pause > 0, solution: { pause: 0.8, every: 20, drift: 0 } },
      { ask: 'Find a pause the player never learns to cover.', why: 'It aims at 1.5 s and keeps at most half a second more. Deeper would hide longer pauses, and put everything you hear that much further behind the air.',
        done: (n) => n.gaps >= 5, solution: { pause: 2.5, every: 20, drift: 0 } },
      { ask: 'With no pause at all, make the player drop audio.', why: 'A radio whose clock runs fast makes more sound than the card plays. The surplus grows until the oldest of it is dropped.',
        done: (n) => n.pause === 0 && n.dropped > 0, solution: { pause: 0, every: 20, drift: 5000 } }],
  };
})(globalThis);
