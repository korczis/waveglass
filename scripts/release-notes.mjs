// The notes of a release, derived: what each stable feature does and what it does not, from the
// registry .ai/repo/features, so the notes claim nothing the feature's own page does not say.
//
//   node scripts/release-notes.mjs [--site <url>]   the Markdown on stdout
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { ROOT, features } from './existence.mjs';

export const SITE = 'https://korczis.github.io/waveglass/';

/** The text of one `## name` section of a feature's record, on one line; '' when it has none. */
export function section(text, name) {
  const lines = text.split('\n');
  const from = lines.indexOf(`## ${name}`);
  if (from < 0) return '';
  const rest = lines.slice(from + 1);
  const to = rest.findIndex((l) => l.startsWith('## '));
  return (to < 0 ? rest : rest.slice(0, to)).join(' ').replace(/\s+/g, ' ').trim();
}

/** The notes of `all`, the registry's records with their text; only a stable feature is listed. */
export function notes(all, site = SITE) {
  const stable = all.filter((f) => f.meta.status === 'stable');
  if (!stable.length) throw new Error('the registry has no stable feature: there is nothing to release');
  const link = (f) => `[${f.meta.short_title || f.meta.title}](${site}features/${f.meta.id}/)`;
  const limits = stable.map((f) => [f, section(f.text, 'What it does not do')]).filter(([, t]) => t);
  return [
    `A software-defined radio in the browser: [the site](${site}) ([česky](${site}cs/)) and `
      + `[the radio](${site}app/) ([česky](${site}cs/app/)).`,
    '## What it does',
    stable.map((f) => `- **${link(f)}**: ${f.meta.headline}`).join('\n'),
    '## What it does not do',
    limits.map(([f, t]) => `- **${link(f)}**: ${t}`).join('\n'),
    'Each feature\'s page names its tests, its documentation and its evidence.',
  ].join('\n\n') + '\n';
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const at = process.argv.indexOf('--site');
  const all = features().map((f) => ({ ...f, text: readFileSync(join(ROOT, f.path), 'utf8') }));
  process.stdout.write(notes(all, at < 0 ? SITE : process.argv[at + 1]));
}
