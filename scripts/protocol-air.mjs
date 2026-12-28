// What a protocol's page says of its signal, in words: how a zero and a one stand on the air, what stands
// before a frame and what proves it (ADR 0009, 0021). One place knows every coding and every check.

/** The facts of the coding: [label, value] each. */
export function keyed({ line, frame }) {
  if (line.code) {
    const [on, off] = ['carrier on', 'carrier off'];
    const half = line.first === 'gap' ? [on, off] : [off, on];
    const [zero, one] = line.code === 'manchester' ? [half.join(', then '), [...half].reverse().join(', then ')] : [off, on];
    return [['A zero', zero], ['A one', one], [line.code === 'manchester' ? 'Half a bit' : 'A bit', `${line.cell} µs`],
      ['Before the frame', frame.after[1].toString(2).padStart(frame.after[0], '0')]];
  }
  const unit = line.unit ? ' T' : ' µs';
  // a gap-first record states each pair as [gap, pulse] (the chip keys the gap before the pulse),
  // so name them in the order the air carries them, not the pulse-first [pulse, gap] order
  const symbol = line.first === 'gap'
    ? ([gap, pulse]) => `gap ${gap}${unit}, pulse ${pulse}${unit}`
    : ([on, off]) => `pulse ${on}${unit}, gap ${off}${unit}`;
  // a bit and its complement: two symbols a bit, the first of which is the bit
  const [zero, one] = line.complement ? [[line.zero, line.one], [line.one, line.zero]].map((two) => two.map(symbol).join(', then ')) : [symbol(line.zero), symbol(line.one)];
  return [['A zero', zero], ['A one', one], ...(line.mark ? [['A row starts with', symbol(line.mark)]] : []),
    ...(frame.lead ? [['Before the frame', `${frame.lead[0]} to ${frame.lead[1]} ones`]] : []),
    ...(line.open ? [['A pin left open', line.open === 1 ? 'a zero, then a one' : 'a one, then a zero'], ['A pin low or high', 'two zeros or two ones']] : []),
    ...(line.unit ? [['One unit, T', `${line.unit[0]} to ${line.unit[1]} µs, measured in each burst`]] : [])];
}

const PROVES = {
  agree: (c) => `${c.times} equal rows`,
  crc: (c) => `a check of ${c.width} bits in the frame`,
  sum: (c) => `a sum of ${c.width} bits in the frame`,
  xor: (c) => `an exclusive or of ${c.width} bits in the frame`,
  lfsr: (c) => `a digest of ${c.width} bits in the frame`,
  parity: () => 'a parity bit in the frame',
};
/** What proves a reading, in the order the record states it. */
export const proves = (checks) => checks.map((c) => PROVES[c.kind](c)).join(', ');
