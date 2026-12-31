// What a mode of symbols does with a message, on its own page: the first symbols the simulated station of the mode sends,
// as bits, as places, and as bits again after the receiver has locked at a wrong phase; and the lab that lets the reader
// turn the carrier (src/labs/sequence.js, one for all modes). test/symbols.test.mjs holds the table and the two facts
// below to the station and the receiver themselves.
import { labSpec, labs } from './labs.mjs';

const { bitsOf, sequence, symmetry } = labs.sequence;
/** What a receiver's record does not say (native/symbols.rs has it of algoglyph): how much a mode turns its table at each symbol, as a share of a circle. */
export const TURN = { 'bpsk-pi2': 1 / 4, 'psk-8-3pi8': 3 / 16, 'dqpsk-pi4': 1 / 8 };
/** Whether a mode's bits stand in the step from one symbol to the next. */
const steps = (id) => /^d\d*[bq]?psk/.test(id);
/** A mode as the lab takes it. */
export const keyed = (m) => ({ table: m.table, steps: steps(m.id), turn: TURN[m.id] || 0 });

const ROWS = 8;
const cell = (html) => ({ html, sort: html });
/** The angle of a point in whole degrees, 0 to 359; with how far out it stands, where the places are not on one circle. */
function place([i, q], ring) {
  const angle = ((Math.round((Math.atan2(q, i) * 180) / Math.PI * 10) / 10) + 360) % 360;
  return `${Number(angle.toFixed(1))}°${ring ? `, ${Math.hypot(i, q).toFixed(2)}` : ''}`;
}

/** The parts of a mode's page that follow a message; none for a mode that gives sound. */
export function sequenceSpecs(m) {
  if (!m.table) return [];
  const mode = keyed(m);
  const wrong = symmetry(m.table);
  const bits = bitsOf(m.table.length);
  const ring = new Set(m.table.map(([i, q]) => Math.round(Math.hypot(i, q) / 10))).size > 1;
  const own = mode.steps || mode.turn > 0;
  const rows = sequence(mode, ROWS, wrong, 0);
  const point = (r) => [r.point, r.sent, r.got].map((p) => cell(place(p, ring)));
  return [{ type: 'prose', id: 'message', wide: true, title: 'A message, symbol by symbol', html: [
    `<p>This is the beginning of what the simulated station of this mode sends: ${ROWS} symbols with their bits.</p>`,
    mode.steps ? '<p>The bits stand in the step from one symbol to the next, so one symbol goes ahead that only begins the first step. The receiver shows the points themselves; the steps are taken here, on the page.</p>' : '',
    mode.turn ? `<p>The table turns on by ${mode.turn * 360}° at each symbol. The receiver knows it and turns it back before it decides.</p>` : '',
    `<p>In the example the receiver has locked ${wrong}° away from the sender. Its points stand on places all the same, so it says that it is locked.</p>`,
    mode.steps ? '<p>Every bit is right, because the two ends of a step were turned alike.</p>'
      : '<p>The bits are wrong. Which of these turns a receiver has is known only from bits it expects, such as the first word of a frame. This receiver gives points and does not look for such a word.</p>'].join('') },
  { type: 'table', id: 'message-table', wide: true, title: ring ? 'Each symbol as an angle and a distance from the middle' : 'Each symbol as an angle', source: 'src/labs/sequence.js',
    // where nothing is turned back and no step is taken, what arrives is what is decided on
    columns: ['Bits sent', 'On the air', 'As it arrives', ...(own ? [mode.steps ? 'The step' : 'What is decided on'] : []), 'Bits read'],
    rows: rows.map((r) => { const [decided, sent, got] = point(r); return [cell(bits(r.label)), sent, got, ...(own ? [decided] : []), cell(bits(r.read))]; }) },
  labSpec('sequence', `the mode ${m.id}`, mode)];
}
