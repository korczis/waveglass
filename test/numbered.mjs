// A block of numbered sound as native/core/sound.rs writes it, for the tests of the page.
export function raw({ run, count, first, at }, samples) {
  const out = new Uint8Array(28 + samples.length);
  const v = new DataView(out.buffer);
  v.setUint32(8, count, true);
  for (const [i, x] of [[0, run], [12, first], [20, at]]) { v.setUint32(i, x % 2 ** 32, true); v.setUint32(i + 4, Math.floor(x / 2 ** 32), true); }
  out.set(samples, 28);
  return out;
}
export const joined = (...parts) => Uint8Array.from(parts.flatMap((p) => [...p]));
/** What a server answers that numbers its samples. */
export const NUMBERED = { headers: new Headers({ 'content-type': 'application/vnd.waveglass.numbered-2' }) };
