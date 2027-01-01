// Whether two articles say the same (rule project.articles-are-papers): how much of the shorter one stands word for
// word in the other, and the longest passage they share. What articles share by right is left out first: the works they
// cite, their equations and code, the names of what they link, and their numbers, so a passage with another device's
// figures in it is still a copy. It reads the English; the Czech is its translation, message by message.
//
//   node scripts/copies.mjs      the pairs that come closest; exit 0, or 1 when one is past the limit
import { resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { REFERENCES, sectionsOf } from './papers.mjs';

/** Consecutive words that count as one common sequence. */
export const RUN = 8;
/** What is a copy. The values were chosen over what the articles of 2026-12-31 measured; the rule holds both. */
export const LIMITS = { paper: 0.05, section: 0.25, passage: 60 };
const LEAST = 100; // words of a section that is judged by itself: in a shorter one a single sentence is a tenth

/** The words of an article that are its own: a number is #, and an entity it links is @. */
export const own = (body) => body.replace(REFERENCES, ' ').replace(/^```[\s\S]*?^```/gm, ' ').replace(/^\$\$[\s\S]*?^\$\$/gm, ' ')
  .replace(/`[^`]*`|\$[^$\n]*\$|<!--[\s\S]*?-->|<[^>]+>/g, ' ').replace(/^#+ .*$/gm, ' ')
  .replace(/\[[^\]]*\]\([a-z]+:[^)]*\)/g, ' @ ').replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
  .toLowerCase().replace(/\d+(?:[.,]\d+)*/g, '#').match(/[\p{L}'’]+|#|@/gu) || [];

/** Each sequence of RUN words of a text, with every place it begins at. */
function sequences(words) {
  const at = new Map();
  for (let i = 0; i + RUN <= words.length; i += 1) {
    const key = words.slice(i, i + RUN).join(' ');
    at.set(key, [...(at.get(key) || []), i]);
  }
  return at;
}
const text = (path, body) => { const words = own(body); return { path, words, at: sequences(words) }; };

/** What two texts have in common: the share of the shorter one's sequences, and the longest passage, in words. */
export function common(a, b) {
  const [short, long] = a.at.size <= b.at.size ? [a, b] : [b, a];
  let shared = 0;
  let passage = [];
  for (const [key, places] of short.at) {
    const there = long.at.get(key);
    if (!there) continue;
    shared += 1;
    for (const i of places) {
      for (const j of there) {
        if (i && j && short.words[i - 1] === long.words[j - 1]) continue; // counted from where it begins
        let n = RUN;
        while (i + n < short.words.length && short.words[i + n] === long.words[j + n]) n += 1;
        if (n > passage.length) passage = short.words.slice(i, i + n);
      }
    }
  }
  return { a: a.path, b: b.path, share: short.at.size ? shared / short.at.size : 0, passage };
}

const pairs = (texts) => texts.flatMap((a, i) => texts.slice(i + 1).map((b) => common(a, b)));
const most = (list, by) => [...list].sort((x, y) => by(y) - by(x));

/** Every pair of articles, and every pair of their longer sections, the closest first; the passages also between any two sections of one article. */
export function measured(articles) {
  const written = articles.filter((a) => a.body);
  const parted = written.map((a) => sectionsOf(a.body).map((s) => text(`${a.path}#${s.title}`, s.text)));
  const sections = parted.flat();
  const papers = pairs(written.map((a) => text(a.path, a.body)));
  return { papers: most(papers, (p) => p.share), sections: most(pairs(sections.filter((s) => s.words.length >= LEAST)), (p) => p.share), passages: most([...papers, ...parted.flatMap(pairs)], (p) => p.passage.length) };
}

const percent = (x) => `${(100 * x).toFixed(1)} %`;
const pair = (p) => `${p.a} and ${p.b}`;
/** A sentence for each pair that is a copy. */
export function copies({ papers, sections, passages }) {
  return [...papers.filter((p) => p.share > LIMITS.paper).map((p) => `${pair(p)}: ${percent(p.share)} of the shorter stands word for word in the other, more than ${percent(LIMITS.paper)}`),
    ...sections.filter((p) => p.share > LIMITS.section).map((p) => `${pair(p)}: ${percent(p.share)} of the shorter section stands word for word in the other, more than ${percent(LIMITS.section)}`),
    ...passages.filter((p) => p.passage.length >= LIMITS.passage).map((p) => `${pair(p)}: a passage of ${p.passage.length} words is the same: "${p.passage.slice(0, 12).join(' ')} …"`)];
}

export function main(articles, log = console.log) {
  const m = measured(articles);
  const wrong = copies(m);
  log(`copies: ${m.papers.length} pairs of articles, ${m.sections.length} of sections`);
  for (const p of m.papers.slice(0, 3)) log(`  ${percent(p.share)}  ${pair(p)}`);
  for (const p of m.sections.slice(0, 3)) log(`  ${percent(p.share)}  ${pair(p)}`);
  for (const p of m.passages.slice(0, 2)) log(`  ${p.passage.length} words  ${pair(p)}: "${p.passage.slice(0, 12).join(' ')} …"`);
  for (const w of wrong) log(w);
  return wrong.length ? 1 : 0;
}
if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  // not awaited: the articles are read by modules that need this one first
  import('./guides.mjs').then(({ loadArticles }) => { process.exitCode = main(loadArticles(fileURLToPath(new URL('..', import.meta.url)))); });
}
