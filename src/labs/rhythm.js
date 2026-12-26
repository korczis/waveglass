// Lab: who calls, told by the rhythm alone. The bursts of two unknown senders and of chance ones are
// folded by a period the reader tries; the right one brings a sender's bursts under each other.
(function (g) {
  const { WaveglassLabKit: kit } = g;
  const SENDERS = [{ every: 6.44, first: 1.7 }, { every: 9.16, first: 4.3 }]; // seconds
  const [LOOK, COLUMN, STRAY] = [0.1, 0.4, 3]; // a look each, the width of a column, chance bursts a minute; seconds
  const [FROM, TO] = [4, 12];
  /** What a listener of `length` seconds wrote down: when each burst was seen, on the grid of the looks. */
  function heard(length, missed) {
    const noise = kit.gauss(5);
    const even = () => (Math.atan2(noise(), noise()) / Math.PI + 1) / 2; // 0 to 1
    const at = [];
    // the draws are the same whatever is asked for, so a longer time adds bursts and changes none
    for (const { every, first } of SENDERS) for (let t = first; t < 600; t += every) { const seen = even() >= missed; if (seen && t < length) at.push(t); }
    for (let t = 0; t < 600; t += 60 / STRAY) { const when = t + (even() * 60) / STRAY; if (when < length) at.push(when); }
    return at.map((t) => Math.ceil(t / LOOK) * LOOK).sort((a, b) => a - b);
  }
  /** The column of a folded picture with the most rounds in it: where it begins, and how many. */
  function fullest(at, period) {
    let best = { from: 0, rounds: 0 };
    for (const t of at) {
      const from = t % period;
      const rounds = new Set(at.filter((u) => (((u % period) - from + period) % period) <= COLUMN).map((u) => Math.floor((u - from + 1e-9) / period))).size;
      if (rounds > best.rounds) best = { from, rounds };
    }
    return best;
  }
  g.WaveglassLabs.rhythm = {
    title: 'Two senders in one list', height: 'h-96', label: 'The bursts of a list, folded by the period you try',
    caption: 'Each dot is one burst that was seen. Across is the time inside the period, down are the minutes. Two devices send, each at its own steady beat, and three bursts a minute come from anywhere. The marked dots are those of the fullest column, 0.4 s wide.',
    controls: [
      { type: 'range', name: 'period', label: 'Fold by', min: FROM, max: TO, step: 0.02, value: 5, unit: ' s' },
      { type: 'range', name: 'length', label: 'You watched for', min: 1, max: 10, step: 1, value: 4, unit: ' min' },
      { type: 'range', name: 'missed', label: 'Bursts you missed', min: 0, max: 80, step: 10, value: 0, unit: ' %' }],
    outputs: { seen: 'bursts seen', column: 'rounds with a burst in the column', chance: 'by chance it would be about' },
    run(s) {
      const [period, length] = [Number(s.period), Number(s.length) * 60];
      const at = heard(length, Number(s.missed) / 100);
      const { from, rounds } = fullest(at, period);
      const all = Math.floor(length / period);
      const inside = (t) => (((t % period) - from + period) % period) <= COLUMN;
      const dot = (t) => [Number((t % period).toFixed(3)), Number((t / 60).toFixed(3))];
      const num = { period, seen: at.length, rounds, share: Math.min(1, rounds / all), chance: (at.length * COLUMN) / period / all };
      return { num, column: at.filter(inside).map(dot), rest: at.filter((t) => !inside(t)).map(dot),
        out: { seen: String(num.seen), column: `${Math.round(100 * num.share)} %`, chance: `${Math.round(100 * num.chance)} %` } };
    },
    option: (d, s, ui) => ({
      grid: { left: 52, right: 40, top: 48, bottom: 44 }, legend: { top: 0, textStyle: { color: ui.ink } }, tooltip: { trigger: 'axis', formatter: (ps) => ps.map((p) => `${p.data[0].toFixed(1)} s · ${p.data[1].toFixed(1)} min`).join('<br>') },
      xAxis: ui.axis({ min: 0, max: TO, name: 's' }), yAxis: ui.axis({ min: 0, max: Number(s.length), inverse: true, name: 'min', nameLocation: 'start' }),
      series: [[ui.say('in the column'), d.column, 2], [ui.say('the others'), d.rest, 0]].map(([name, data, c]) => ({ type: 'scatter', name, data, symbolSize: 8, itemStyle: { color: ui.color[c] } })),
    }),
    tasks: [
      { ask: 'Find the beat of one sender: fill at least nine of ten rounds.', why: 'Only at the right period do the bursts of a sender stand under each other. A little beside it their column leans, and the way it leans says whether to go up or down.',
        done: (n) => n.share >= 0.9, solution: { period: 6.44, length: 4, missed: 0 } },
      { ask: 'Find the other one, with a beat at least two seconds away from the first.', why: 'The list is the same. What was a scatter before is now a column, and the first sender has become the scatter.',
        done: (n) => n.share >= 0.9 && Math.abs(n.period - 6.44) > 2, solution: { period: 9.16, length: 4, missed: 0 } },
      { ask: 'Miss at least six bursts of ten and still find a beat: a column five times as full as chance would make it.', why: 'What is missing makes the column thinner and moves nothing. A longer time brings it out again.',
        done: (n, s) => Number(s.missed) >= 60 && Number(s.length) >= 5 && n.share >= 5 * n.chance && n.rounds >= 12, solution: { period: 6.44, length: 10, missed: 60 } }],
  };
})(globalThis);
