// Lab: the 36 bits of a Nexus thermometer, and what one of them does when the air turns it over (protocols/nexus-th.rhai;
// the ranges are those of server/kinds.json).
(function (g) {
  const LONG = 36;
  const FIELDS = [[8, 0], [1, 1], [1, 0], [2, 2], [12, 3], [4, 0], [8, 4]]; // bits, and the colour of the field
  const put = (v, n) => Array.from({ length: n }, (_, i) => (v >> (n - 1 - i)) & 1);
  const take = (b) => b.reduce((n, x) => n * 2 + x, 0);
  const encode = (id, t, h) => [...put(id, 8), 1, 0, ...put(1, 2), ...put(t & 0xfff, 12), 1, 1, 1, 1, ...put(h, 8)];
  function decode(b) {
    if (b[9] !== 0 || take(b.slice(24, 28)) !== 15) return null; // the bits that never change
    const raw = take(b.slice(12, 24));
    const v = { t: (raw >= 2048 ? raw - 4096 : raw) / 10, h: take(b.slice(28)), channel: take(b.slice(10, 12)) + 1, battery: b[8] };
    return v.t < -50 || v.t > 80 || v.h > 100 ? null : v; // no room is so hot, and no air so wet
  }
  g.WaveglassLabs.nexusword = {
    title: 'Turn one bit over', height: 'h-64',
    label: 'The 36 bits of one word, coloured by what they mean, with the one that was turned over drawn pale',
    caption: 'Up is one, down is zero. From the left: the number of the device, the battery, a zero, the channel, twelve bits of temperature, four ones, eight bits of humidity.',
    controls: [
      { type: 'range', name: 'warm', label: 'The temperature', min: -20, max: 50, step: 0.5, value: 21.5, unit: ' °C' },
      { type: 'range', name: 'wet', label: 'The humidity', min: 0, max: 100, step: 1, value: 45, unit: ' %' },
      { type: 'range', name: 'bit', label: 'Turned over is bit', min: 0, max: LONG, step: 1, value: 0, unit: '' }],
    outputs: { raw: 'the word', warm: 'temperature read', wet: 'humidity read' },
    run({ warm, wet, bit }) {
      const at = Number(bit);
      const b = encode(0x5a, Math.round(Number(warm) * 10), Number(wet));
      if (at) b[at - 1] ^= 1;
      const v = decode(b);
      const raw = Array.from({ length: 9 }, (_, i) => take(b.slice(4 * i, 4 * i + 4)).toString(16)).join('');
      const colour = FIELDS.flatMap(([n, c]) => Array(n).fill(c));
      return { num: { read: Boolean(v), off: v ? Math.abs(v.t - Number(warm)) : 0, wetter: v ? v.h - Number(wet) : 0 }, bits: b.map((x, i) => [i + 1, x ? 1 : -1]), colour, hurt: at - 1,
        out: { raw, warm: v ? `${v.t.toFixed(1)} °C` : '–', wet: v ? `${v.h} %` : '–' } };
    },
    option: (d, s, ui) => ({
      grid: { left: 24, right: 24, top: 20, bottom: 20 }, tooltip: { trigger: 'axis', formatter: ([p]) => `${p.data[0]}: ${p.data[1] > 0 ? 1 : 0}` },
      xAxis: ui.axis({ min: 0, max: 37, interval: 1, name: '', axisLine: { onZero: true }, axisLabel: { show: false }, splitLine: { show: false } }), yAxis: ui.axis({ min: -1.2, max: 1.2, name: '', axisLabel: { show: false } }),
      series: [{ type: 'bar', barWidth: '70%', data: d.bits, itemStyle: { color: (p) => [ui.muted, ui.color[2], ui.color[3], ui.color[1], ui.color[0]][d.colour[p.dataIndex]], opacity: 1 },
        markArea: { silent: true, itemStyle: { color: ui.ink, opacity: d.hurt < 0 ? 0 : 0.15 }, data: [[{ xAxis: d.hurt + 0.5 }, { xAxis: d.hurt + 1.5 }]] } }],
    }),
    tasks: [
      { ask: 'Turn one bit so that the word is refused.', why: 'Five bits never change, and a value no room can have is refused as well. That is all the word has to defend itself with.',
        done: (n) => !n.read, solution: { warm: 21.5, wet: 45, bit: 26 } },
      { ask: 'With one bit, make the temperature wrong by more than 20 degrees and have it believed.', why: 'Each bit is worth twice the one after it. The higher ones move a room to another climate, and nothing in the word objects.',
        done: (n) => n.read && n.off > 20, solution: { warm: 21.5, wet: 45, bit: 16 } },
      { ask: 'With one bit, make the humidity wrong by exactly 32 % and have it believed.', why: 'The humidity is a plain number of eight bits, so the third of them is worth 32. Three equal words are what keeps this from the screen.',
        done: (n) => n.read && Math.abs(n.wetter) === 32, solution: { warm: 21.5, wet: 45, bit: 31 } }],
  };
})(globalThis);
