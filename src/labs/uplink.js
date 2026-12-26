// Lab: what listeners take from the line of the house the radio is in, and what happens when it is not enough.
(function (g) {
  const SOUND = 48000 * 2 * 16; // bit/s: stereo, 16 bits
  const PICTURE = 0.5e6; // measured, ADR 0007
  const CHANNEL = 400000 * 2 * 16; // the channel itself, for a receiver in the browser
  const LIFE = 1; // s: src/remote.js, maxPacketLifeTime
  const SECONDS = 20;
  const STEP = 0.05;
  g.WaveglassLabs.uplink = {
    title: 'Share the line of one house', height: 'h-96', label: 'How old the sound is when it leaves the house, over twenty seconds, with late packets dropped and with every packet kept',
    caption: 'A model computed in your browser. Another program in the house takes half of the line from the fifth to the tenth second.',
    controls: [
      { type: 'range', name: 'line', label: 'The house can send', min: 1, max: 40, step: 1, value: 6, unit: ' Mbit/s' },
      { type: 'range', name: 'listeners', label: 'Listeners', min: 1, max: 10, step: 1, value: 2, unit: '' },
      { type: 'radio', name: 'takes', label: 'Each takes', options: [['sound', 'the sound and the spectrum'], ['channel', 'the channel, to demodulate it']], value: 'sound' }],
    outputs: { needs: 'all listeners need', share: 'share of the line', late: 'oldest sound, late packets dropped', kept: 'oldest sound, every packet kept' },
    run(s) {
      const [line, n] = [Number(s.line) * 1e6, Number(s.listeners)];
      const needs = n * ((s.takes === 'sound' ? SOUND : CHANNEL) + PICTURE);
      let [dropping, keeping, oldest] = [0, 0, [0, 0]];
      const [drop, keep] = [[], []];
      for (let k = 1; k <= SECONDS / STEP; k++) {
        const t = k * STEP;
        const free = line * (t > 5 && t <= 10 ? 0.5 : 1);
        dropping = Math.min(Math.max(0, dropping + (needs - free) * STEP), LIFE * free);
        keeping = Math.max(0, keeping + (needs - free) * STEP);
        drop.push([t, dropping / free]);
        keep.push([t, keeping / free]);
        oldest = [Math.max(oldest[0], dropping / free), Math.max(oldest[1], keeping / free)];
      }
      const num = { share: needs / line, late: oldest[0], kept: oldest[1], n };
      return { num, drop, keep, out: { needs: `${(needs / 1e6).toFixed(1)} Mbit/s`, share: `${(num.share * 100).toFixed(0)} %`, late: `${num.late.toFixed(2)} s`, kept: `${num.kept.toFixed(2)} s` } };
    },
    option: (d, s, ui) => ({
      grid: { left: 44, right: 20, top: 48, bottom: 44 }, tooltip: { trigger: 'axis', valueFormatter: (v) => v.toFixed(2) }, legend: { top: 0, textStyle: { color: ui.ink } },
      xAxis: ui.axis({ min: 0, max: SECONDS, name: 's' }), yAxis: ui.axis({ min: 0, max: Math.max(1.2, Math.ceil(d.num.kept)), name: 's' }),
      series: [{ type: 'line', name: ui.say('every packet kept'), showSymbol: false, data: d.keep, lineStyle: { width: 1.5, color: ui.color[1] }, itemStyle: { color: ui.color[1] } },
        { type: 'line', name: ui.say('late packets dropped'), showSymbol: false, data: d.drop, lineStyle: { width: 2, color: ui.color[0] }, itemStyle: { color: ui.color[0] } }],
    }),
    tasks: [
      { ask: 'Overload the line for good, and compare how old the sound gets with and without dropping.', why: 'A packet that has waited a second is dropped, so what arrives is never older than that. Kept packets would wait longer each second.',
        done: (n) => n.share > 1 && n.kept > 2 * n.late, solution: { line: 2, listeners: 2, takes: 'sound' } },
      { ask: 'Serve four listeners or more so that even the five busy seconds delay nothing.', why: 'Half of the line is all that is left then, so what they need has to fit into that half.',
        done: (n) => n.n >= 4 && n.kept === 0, solution: { line: 20, listeners: 4, takes: 'sound' } },
      { ask: 'Let one single listener take more than a 10 Mbit/s line.', why: 'The channel is 400000 pairs of 16-bit numbers a second, eight times the sound that is in it. It is for a network at home.',
        done: (n, s) => n.n === 1 && Number(s.line) >= 10 && n.share > 1, solution: { line: 10, listeners: 1, takes: 'channel' } }],
  };
})(globalThis);
