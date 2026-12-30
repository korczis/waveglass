// How test/entities.cjs is divided among jobs of CI that run side by side (--part <k>/<n>). The rule
// reads the lists that the site itself gives, so a new page or lab has a part without anybody naming one.
//
//   a list (routes, articles, protocols): the heaviest item first, each to the part with the least to do;
//   a step without a list: the parts in turn, in the order of the steps.
//
// test/entity-parts.test.mjs holds the parts together to the whole, on the site as it is built.
'use strict';

/** `2/3` -> { part: 2, parts: 3 }. */
function parsePart(text) {
  const [, part, parts] = (/^([1-9]\d*)\/([1-9]\d*)$/.exec(text) || []).map(Number);
  if (!part || part > parts) throw new Error(`--part is <k>/<n> with k from 1 to n, not ${text}`);
  return { part, parts };
}

/** What this part takes of a list, in the list's own order. `weight` says how much there is to do for an item. */
function share(items, { part, parts }, weight = () => 1) {
  const load = Array(parts).fill(0);
  const mine = new Set();
  const heaviest = items.map((item, i) => ({ i, w: weight(item) })).sort((a, b) => b.w - a.w || a.i - b.i);
  for (const { i, w } of heaviest) {
    const least = load.indexOf(Math.min(...load));
    load[least] += w;
    if (least === part - 1) mine.add(i);
  }
  return items.filter((_, i) => mine.has(i));
}

/** Whether the step of this number (from 0), among those without a list, is this part's. */
const takes = (step, { part, parts }) => step % parts === part - 1;

/** What there is to do in an article's labs: each is brought into view, and each of its tasks solved. */
const labWork = ({ labs }) => labs.reduce((n, lab) => n + 1 + lab.tasks.length, 0);

/** What `work` gives, or after `ms` an error whose `hangs` is true: the work itself cannot be stopped. */
async function within(work, ms) {
  let timer;
  const late = new Promise((_, no) => { timer = setTimeout(() => no(Object.assign(new Error(`not done within ${ms / 1000} s`), { hangs: true })), ms); });
  try { return await Promise.race([work, late]); } finally { clearTimeout(timer); }
}

module.exports = { parsePart, share, takes, labWork, within };
