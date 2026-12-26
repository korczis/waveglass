// Lab: a radio goes away and many pages call it again. The pauses are the page's own, src/patience.js.
(function (g) {
  const LOST = 10; // s into the picture
  const SECONDS = 400;
  const A_MINUTE = 30; // calls a rendezvous passes to one radio: native/server/rendezvous.rs
  /** A chance of its own for each page and attempt, 0 to 999, the same every time the lab runs. */
  const chance = (page, n) => { let x = Math.imul(page * 7919 + n * 104729 + 1, 0x9E3779B1); x ^= x >>> 15; x = Math.imul(x, 0x85EBCA6B); x ^= x >>> 13; return (x >>> 0) % 1000; };
  g.WaveglassLabs.recall = {
    title: 'Call a radio that went away', height: 'h-96', label: 'The calls in each second after a radio went away, and how many pages are connected', uses: ['patience.js'],
    caption: 'Computed in your browser with the very pauses the page uses. The radio goes away in second 10. A page whose call is refused tries again.',
    controls: [
      { type: 'radio', name: 'how', label: 'A page calls again', options: [['second', 'every second'], ['doubling', 'after longer and longer pauses'], ['chance', 'the same, each cut short by chance']], value: 'second' },
      { type: 'range', name: 'pages', label: 'Pages that listened', min: 1, max: 60, step: 1, value: 20, unit: '' },
      { type: 'range', name: 'away', label: 'The radio is away for', min: 5, max: 180, step: 5, value: 60, unit: ' s' }],
    outputs: { busiest: 'calls in the busiest second once the radio is back', refused: 'calls turned away as too many', first: 'until the first page is back', last: 'until all are back' },
    run(s) {
      const [pages, away] = [Number(s.pages), Number(s.away)];
      const { pause } = g.WaveglassPatience;
      const wait = (page, n) => (s.how === 'second' ? 1000 : pause(n, s.how === 'chance' ? chance(page, n) : 0)) / 1e3;
      const calls = Array.from({ length: pages }, (_, page) => ({ page, n: 0, at: LOST + wait(page, 0) }));
      const [each, back, minute] = [new Array(SECONDS).fill(0), [], []];
      let refused = 0;
      while (calls.length) {
        calls.sort((a, b) => a.at - b.at || a.page - b.page);
        const c = calls[0];
        if (c.at >= SECONDS) break;
        each[Math.floor(c.at)] += 1;
        while (minute.length && c.at - minute[0] > 60) minute.shift();
        // a radio that is away is refused at once, and only a call that is passed on counts
        if (c.at >= LOST + away && minute.length < A_MINUTE) { minute.push(c.at); back.push(c.at); calls.shift(); continue; }
        if (c.at >= LOST + away) refused += 1;
        c.n += 1;
        c.at += wait(c.page, c.n);
      }
      const since = (t) => (t === undefined || calls.length ? SECONDS : t) - LOST - away;
      const num = { busiest: Math.max(...each.slice(LOST + away)), refused, first: back[0] - LOST - away, last: since(back[back.length - 1]), pages };
      return { num, each: each.map((v, t) => [t, v]), back: each.map((_, t) => [t, t < LOST ? pages : back.filter((b) => b < t + 1).length]),
        out: { busiest: String(num.busiest), refused: String(refused), first: `${num.first.toFixed(1)} s`, last: `${num.last.toFixed(1)} s` } };
    },
    option: (d, s, ui) => ({
      grid: { left: 44, right: 20, top: 48, bottom: 44 }, tooltip: { trigger: 'axis' }, legend: { top: 0, textStyle: { color: ui.ink } },
      xAxis: ui.axis({ min: 0, max: Math.min(SECONDS, LOST + Number(s.away) + 90), name: 's' }), yAxis: ui.axis({ min: 0 }),
      series: [{ type: 'line', step: 'end', name: ui.say('pages connected'), showSymbol: false, data: d.back, lineStyle: { width: 2, color: ui.color[2] }, itemStyle: { color: ui.color[2] } },
        { type: 'line', step: 'end', name: ui.say('calls in a second'), showSymbol: false, data: d.each, lineStyle: { width: 1.5, color: ui.color[0] }, itemStyle: { color: ui.color[0] }, areaStyle: { opacity: 0.15 } }],
    }),
    tasks: [
      { ask: 'With 20 pages or more, let no more than half of them call in the same second when the radio is back.', why: 'All lost the radio in the same moment, so equal pauses keep them in step for good. A fifth of each pause left to chance pulls them apart.',
        done: (n) => n.pages >= 20 && n.busiest <= n.pages / 2, solution: { how: 'chance', pages: 20, away: 60 } },
      { ask: 'Bring so many pages back that the rendezvous has to turn some away.', why: 'It passes 30 calls a minute to one radio. The rest try again and get in when the minute is over.',
        done: (n) => n.refused > 0, solution: { how: 'chance', pages: 40, away: 60 } },
      { ask: 'With the page\'s own pauses, find a time away after which the first page needs more than 5 s to come back.', why: 'A long pause may just have begun. The page trades a few seconds then for a radio that is not called all the time.',
        done: (n, s) => s.how !== 'second' && n.first > 5, solution: { how: 'doubling', pages: 20, away: 50 } }],
  };
})(globalThis);
