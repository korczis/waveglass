// The pictures of the reference pages (scripts/reference.mjs), drawn when the site is built from the very data the page
// prints, so a reader without JavaScript has them too. They stand still for a reason: what a picture shows can be driven
// one press away, in the radio the page opens. A picture stretches to its place, so its words stand beside it as text,
// where they keep their size on a phone and are translated. Pure: no file is read here.

/** `x` of a value in a picture `width` wide that shows `from` to `to`: never outside it. */
export const across = (x, from, to, width) => Math.max(0, Math.min(width, ((x - from) / (to - from)) * width));
const n = (v) => String(Math.round(v * 10) / 10);

/**
 * A spectrum: `db` from `from` to `to`, with the `shaded` parts [{ from, to }] behind it and a `mark` for each frequency
 * under it. `label` says it in words.
 */
export function spectrumSvg({ db, from, to, shaded = [], marks = [], label, width = 720, height = 200, foot = 16 }) {
  const [low, high] = [Math.min(...db) - 2, Math.max(...db) + 4];
  const y = (v) => ((high - v) / (high - low)) * (height - foot);
  const x = (v) => across(v, from, to, width);
  const line = db.map((v, i) => `${i ? 'L' : 'M'}${n(((i + 0.5) / db.length) * width)} ${n(y(v))}`).join('');
  return `<svg viewBox="0 0 ${width} ${height}" preserveAspectRatio="none" role="img" aria-label="${label}" class="block w-full h-56 rounded-base bg-neutral-secondary-soft">`
    + shaded.map((s) => `<rect x="${n(x(s.from))}" y="0" width="${n(Math.max(1, x(s.to) - x(s.from)))}" height="${height - foot}" class="text-fg-brand" fill="currentColor" opacity="0.12"/>`).join('')
    + `<path d="${line}" class="text-fg-brand" fill="none" stroke="currentColor" stroke-width="1.5" vector-effect="non-scaling-stroke"/>`
    + (marks.length ? `<path d="${marks.map((m) => `M${n(x(m))} ${height - foot + 3}V${height - 2}`).join('')}" class="text-heading" fill="none" stroke="currentColor" stroke-width="1.5" vector-effect="non-scaling-stroke"/>` : '')
    + '</svg>';
}

/** The places of a modulation on the plane, I to the right and Q up; `table` holds thousandths of the mean level. */
export function placesSvg(table, { label, size = 240 }) {
  const reach = (Math.max(1000, ...table.flat().map(Math.abs)) * 4) / 3;
  const at = (v) => n(((v + reach) / (2 * reach)) * size);
  const r = table.length > 16 ? 4 : 6;
  return `<svg viewBox="0 0 ${size} ${size}" role="img" aria-label="${label}" class="block w-full max-w-72 rounded-base bg-neutral-secondary-soft">`
    + `<path d="M${size / 2} 0V${size}M0 ${size / 2}H${size}" class="text-body" fill="none" stroke="currentColor" stroke-width="1" opacity="0.4"/>`
    + `<g class="text-fg-brand" fill="currentColor">${table.map(([i, q]) => `<circle cx="${at(i)}" cy="${at(-q)}" r="${r}"/>`).join('')}</g></svg>`;
}

/** When a station is on the air: `on` of every `every` seconds, `times` periods. */
export function keyingSvg({ on, every, times = 4, label, width = 720, height = 60 }) {
  const x = (s) => n((s / (every * times)) * width);
  const d = Array.from({ length: times }, (_, i) => `V8H${x(i * every + on)}V${height - 8}H${x((i + 1) * every)}`).join('');
  return `<svg viewBox="0 0 ${width} ${height}" preserveAspectRatio="none" role="img" aria-label="${label}" class="block w-full h-16 rounded-base bg-neutral-secondary-soft">`
    + `<path d="M0 ${height - 8}${d}" class="text-fg-brand" fill="none" stroke="currentColor" stroke-width="1.5" vector-effect="non-scaling-stroke"/></svg>`;
}
