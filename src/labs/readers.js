// Lab: one radio, a quick reader and a slow one. What is done with the items the slow one has no time for.
(function (g) {
  const EVERY = 100; // ms between two frames of the spectrum: native/radio/engine.rs
  const QUICK = 5;
  const SECONDS = 20;
  g.WaveglassLabs.readers = {
    title: 'One radio, a quick reader and a slow one', height: 'h-96', label: 'The age of the picture each of two readers shows, at its oldest in each tenth of a second',
    caption: 'A model computed in your browser: ten frames a second, a reader that needs 5 ms for each and one as slow as you make it.',
    controls: [
      { type: 'radio', name: 'policy', label: 'When the slow reader\'s queue is full', options: [['keep', 'Keep everything'], ['wait', 'Wait for the reader'], ['drop', 'Drop the oldest']], value: 'keep' },
      { type: 'range', name: 'take', label: 'The slow reader needs', min: 20, max: 500, step: 20, value: 80, unit: ' ms' },
      { type: 'range', name: 'room', label: 'Room in the queue', min: 1, max: 12, step: 1, value: 4, unit: '' }],
    outputs: { age: 'oldest picture on the slow screen', quick: 'oldest picture on the quick screen', lost: 'frames the slow reader never sees', still: 'time the radio stands still' },
    run(s) {
      const [take, room] = [Number(s.take), Number(s.room)];
      const readers = [{ take: QUICK }, { take }].map((r) => ({ ...r, queue: [], busy: 0, item: null, has: 0, worst: 0, top: 0, lost: 0, points: [] }));
      const full = () => s.policy === 'wait' && readers.some((r) => r.queue.length >= room);
      let [due, still] = [0, 0];
      for (let t = 0; t < SECONDS * 1e3; t++) {
        if (t >= due && full()) still++;
        else if (t >= due) {
          for (const r of readers) {
            r.queue.push(t);
            if (s.policy === 'drop' && r.queue.length > room) { r.queue.shift(); r.lost++; }
          }
          due = t + EVERY;
        }
        for (const r of readers) {
          if (r.item !== null && t >= r.busy) { r.has = r.item; r.item = null; }
          if (r.item === null && r.queue.length) { r.item = r.queue.shift(); r.busy = t + r.take; }
          r.top = Math.max(r.top, t - r.has);
          if (t % EVERY === EVERY - 1) { r.points.push([(t + 1) / 1e3, r.top / 1e3]); r.worst = Math.max(r.worst, r.top); r.top = 0; }
        }
      }
      const [quick, slow] = readers;
      const num = { age: slow.worst, quick: quick.worst, lost: slow.lost, still: still / (SECONDS * 1e3), take };
      return { num, quick: quick.points, slow: slow.points,
        out: { age: `${(num.age / 1e3).toFixed(2)} s`, quick: `${(num.quick / 1e3).toFixed(2)} s`, lost: String(num.lost), still: `${(num.still * 100).toFixed(0)} %` } };
    },
    option: (d, s, ui) => ({
      grid: { left: 52, right: 20, top: 48, bottom: 44 }, tooltip: { trigger: 'axis', valueFormatter: (v) => v.toFixed(2) }, legend: { top: 0, textStyle: { color: ui.ink } },
      xAxis: ui.axis({ min: 0, max: SECONDS, name: 's' }), yAxis: ui.axis({ min: 0, name: 's' }),
      series: [[ui.say('the quick reader'), d.quick, 0], [ui.say('the slow reader'), d.slow, 1]].map(([name, data, c]) => (
        { type: 'line', name, showSymbol: false, data, lineStyle: { width: 1.5, color: ui.color[c] }, itemStyle: { color: ui.color[c] } })),
    }),
    tasks: [
      { ask: 'Keep everything, and let the slow screen fall at least 5 s behind.', why: 'Each frame that waits is another tenth of a second. Nothing is lost, and nothing is live.',
        done: (n, s) => s.policy === 'keep' && n.age >= 5000, solution: { policy: 'keep', take: 200, room: 4 } },
      { ask: 'Let the slow reader stop the radio for everyone, at least half of the time.', why: 'Waiting makes the slowest reader set the pace, and a radio that is not read loses its samples.',
        done: (n) => n.still >= 0.5, solution: { policy: 'wait', take: 300, room: 4 } },
      { ask: 'Give a reader that needs 300 ms or more a picture never older than 0.9 s, without stopping the radio.', why: 'With a short queue that drops its oldest, what a reader takes is recent, however slow it is.',
        done: (n) => n.take >= 300 && n.age <= 900 && n.still === 0, solution: { policy: 'drop', take: 300, room: 1 } }],
  };
})(globalThis);
