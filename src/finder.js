// Finding a band, a channel or a frequency by typing, and where each stands on one ruler of the whole
// spectrum. Everything comes from the bands' scripts (bands/*.rhai). No DOM.
//
//   index = WaveglassFinder.index(bands, word)     word(s): the reader's language; both are searched
//   WaveglassFinder.find(index, text, { hz, here, reach }) → [{ kind, band, hz, name, about }]
//     kind 'hz'       tune there; `band` is the one that holds it, or null
//          'channel'  a channel of a band's plan        'band'  a band
//     hz     the text read as a frequency, 0 when it is none
//     here   the id of the band in use: its channels come first among equals
//     reach  [from, to] in Hz the radio can be tuned to
//   WaveglassFinder.ruler(bands) → { lo, hi, ticks: [MHz] }
//   WaveglassFinder.mark(ruler, from, to) → { start, width } in thousandths of the ruler
//
// A number that is a channel's name means the channel first ("16"); one with a decimal point or a unit, or
// one no channel is called, means the frequency. Nothing is tuned by typing.
// proofs/Waveglass/Ruler.lean proves what `fitted` promises.
(function (g) {
  const { edges } = g.WaveglassBands;
  const WIDTH = 1000; // the ruler's length
  const LEAST = 14;   // a mark's least width: 0.2 MHz would be no mark at all
  const fold = (s) => String(s).normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/(\d),(?=\d)/g, '$1.');
  const split = (s) => fold(s).split(/[^\p{L}\p{N}.]+/u).map((w) => w.replace(/^\.+|\.+$/g, '')).filter(Boolean);
  const number = (t) => /^\d+(\.\d+)?$/.test(t);

  function text(...all) {
    const words = all.flatMap(split);
    return { words, tight: words.join(''), whole: all.map((s) => split(s).join(' ')) };
  }
  /** Whether a word typed is in a text: a number whole, a word by its beginning, or by any part of three letters. */
  const has = (x, t) => (number(t) ? x.words.includes(t) : x.words.some((w) => w.startsWith(t)) || (t.length > 2 && x.tight.includes(t)));

  function index(bands, word = (s) => s) {
    const both = (s) => (s ? [s, word(s)] : []);
    return bands.flatMap((b) => {
      const label = text(...both(b.label));
      return [{ kind: 'band', band: b, hz: Math.round(b.mhz * 1e6), name: b.label, about: b.about, own: text(...both(b.label), ...both(b.about), ...b.parts.flatMap((p) => both(p.name))), title: label, label },
        ...b.plan.map((c) => ({ kind: 'channel', band: b, hz: Math.round(c.mhz * 1e6), name: c.name, about: c.about || '', own: text(...both(c.name), ...both(c.about)), title: text(...both(c.name)), label }))];
    });
  }
  /** How well an entry answers, 0 the best; null when it does not. */
  function rank(e, typed) {
    if (!typed.every((t) => has(e.own, t) || has(e.label, t))) return null;
    // a band's name alone finds the band, not each of its channels
    if (e.kind === 'channel' && !typed.some((t) => has(e.own, t))) return null;
    if (e.title.whole.includes(typed.join(' '))) return 0;
    if (e.kind === 'channel' && typed.some((t) => e.title.words.includes(t) && !e.label.words.includes(t))) return 1;
    if (e.kind === 'band' && has(e.title, typed[0])) return 2;
    return typed.every((t) => has(e.title, t)) ? 3 : 4;
  }
  const holds = (b, hz) => { const [from, to] = edges(b); return hz >= from * 1e6 && hz <= to * 1e6; };

  function find(entries, typed, { hz = 0, here = '', reach = [0, Infinity] } = {}) {
    const words = [...new Set(split(typed))];
    if (!words.length) return [];
    const at = (id) => (id === here ? 0 : 1);
    const found = [];
    for (const e of entries) {
      const r = rank(e, words);
      const near = hz && e.kind === 'channel' && Math.abs(e.hz - hz) * 2 < e.band.step;
      const around = hz && e.kind === 'band' && holds(e.band, hz);
      if (r !== null || near || around) found.push({ e, r: Math.min(r ?? 9, near ? 0.4 : 9, around ? 1.5 : 9) });
    }
    if (hz > 0 && hz >= reach[0] && hz <= reach[1]) {
      const called = words.length === 1 && !words[0].includes('.') && found.some((f) => f.r === 0);
      const band = entries.find((e) => e.kind === 'band' && e.band.id === here && holds(e.band, hz)) || entries.find((e) => e.kind === 'band' && holds(e.band, hz));
      found.push({ e: { kind: 'hz', band: band ? band.band : null, hz, name: '', about: '' }, r: called ? 1.2 : -1 });
    }
    // no other has the rank of the frequency itself, so only those with a band are compared by it
    return found.sort((a, b) => a.r - b.r || at(a.e.band.id) - at(b.e.band.id) || a.e.hz - b.e.hz)
      .map(({ e }) => ({ kind: e.kind, band: e.band, hz: e.hz, name: e.name, about: e.about }));
  }

  function ruler(bands) {
    const all = bands.flatMap(edges);
    const lo = Math.min(...all) / 1.06;
    const hi = Math.max(...all) * 1.06;
    const ticks = [];
    for (let ten = 10 ** Math.floor(Math.log10(lo)); ten <= hi; ten *= 10) for (const k of [1, 2, 5]) if (k * ten >= lo && k * ten <= hi) ticks.push(k * ten);
    return { lo, hi, ticks };
  }
  /** Where a frequency in MHz stands on the ruler, in thousandths: each doubling is as long as any other. */
  const place = ({ lo, hi }, mhz) => Math.min(WIDTH, Math.max(0, (Math.log(mhz / lo) / Math.log(hi / lo)) * WIDTH));
  /** A mark from a to b, never thinner than `least`, and never off the ruler. */
  function fitted(length, least, a, b) {
    const width = Math.max(least, b - a);
    return { start: Math.min(Math.max(0, a - Math.floor((width - (b - a)) / 2)), length - width), width };
  }
  const mark = (r, from, to) => fitted(WIDTH, LEAST, Math.floor(place(r, from)), Math.ceil(place(r, to)));

  g.WaveglassFinder = { index, find, holds, ruler, place, mark, fitted };
})(globalThis);
