// The labs of the articles (src/labs/): each a model the reader drives, with tasks it judges itself.
// This reads them for the build, which places one where an article says <!-- lab:<id> -->; the page
// runs the very same file (src/entity.js). src/labs/kit.js says what a lab is made of.
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { beside } from './listed.mjs';
import '../src/labs/kit.js';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
export const files = beside(ROOT, 'src/labs').filter((n) => n.endsWith('.js'));
for (const f of files) await import(`../src/labs/${f}`);
export const labs = globalThis.WaveglassLabs;
/** The page's own modules some lab runs: served beside the labs. */
export const used = [...new Set(Object.values(labs).flatMap((l) => l.uses || []))];
for (const f of used) await import(`../src/${f}`);

/** The controls' values a lab opens with, or those of one of its tasks: text, as a page reads them. */
export const settings = (lab, solution = {}) => Object.fromEntries(lab.controls.map((c) => [c.name, String(solution[c.name] ?? c.value)]));

/** A lab as the component an article places. Its controls carry the lab's name in the address. `given`: what a lab made for each page of a kind is made of here (its `of`). */
export function labSpec(id, where, given) {
  if (!labs[id]) throw new Error(`${where}: no lab ${id} (one of ${Object.keys(labs).join(', ')})`);
  const lab = given ? labs[id].of(given) : labs[id];
  const { out } = lab.run(settings(lab));
  return { type: 'figure', id: `lab-${id}`, kind: 'lab', wide: true, height: lab.height, title: lab.title, label: lab.label,
    controls: lab.controls.map((c) => ({ ...c, name: `${id}.${c.name}` })),
    readouts: Object.entries(lab.outputs).map(([name, label]) => ({ name, label, value: out[name] })),
    tasks: lab.tasks.map(({ ask, why }, i) => ({ i: String(i), ask, why })),
    props: { lab: id, ...(lab.uses && { uses: lab.uses }), ...(given && { given }) }, source: `src/labs/${id}.js`, caption: lab.caption };
}
