// Zola renders the site (ADR 0004): the page models the scripts derive are written as site/data/ and
// site/content/ (generated, never committed), and Zola, at the version .zola-version pins, renders
// them with site/templates/ into the output directory, which it empties first.
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';

const put = (file, text) => { mkdirSync(dirname(file), { recursive: true }); writeFileSync(file, text); };

/** Zola's binary at the pinned version, or an error saying how to get it. */
export function zola(root, bin = 'zola') {
  const pinned = readFileSync(join(root, '.zola-version'), 'utf8').trim();
  let found;
  try { found = execFileSync(bin, ['--version'], { encoding: 'utf8' }).trim().split(' ').pop(); }
  catch { throw new Error(`zola ${pinned} is not installed (.zola-version pins it)`); }
  if (found !== pinned) throw new Error(`zola ${found} is not the pinned ${pinned} (.zola-version)`);
  return bin;
}

/**
 * Render every language's pages ({ path, section, template, model }, with `site`, what its pages
 * share) into `out`: English at the root, another under its code, as Zola's own languages.
 */
export function renderSite({ root, out, langs }) {
  const bin = zola(root);
  const dir = join(root, 'site');
  for (const d of ['content', 'data']) rmSync(join(dir, d), { recursive: true, force: true });
  for (const { lang, site, pages } of langs) {
    put(join(dir, `data/${lang}/site.json`), JSON.stringify(site));
    for (const p of pages) {
      const model = `data/${lang}/${p.path.replace(/\/$/, '').replace(/\.html$/, '') || 'index'}.json`;
      put(join(dir, model), JSON.stringify(p.model));
      if (p.path.endsWith('.html')) continue; // the 404 page is Zola's own, from its template
      const front = { title: p.model.title || site.name, template: p.template || 'entity.html', extra: { model } };
      put(join(dir, 'content', p.path, `${p.section ? '_index' : 'index'}${lang === 'en' ? '' : `.${lang}`}.md`), `---\n${JSON.stringify(front)}\n---\n`);
    }
  }
  const run = spawnSync(bin, ['--root', dir, 'build', '--force', '--output-dir', out], { encoding: 'utf8' });
  if (run.status !== 0) throw new Error(`zola: ${run.stderr || run.stdout}`);
}
