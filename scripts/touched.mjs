// Which modules a commit can break, so that before a commit scripts/proven.mjs asks those alone (rule
// project.proven-and-measured): a module whose source, test or benchmark is in the change, and one whose test
// reads what changed. What a test reads is taken from its text and from that of the files it imports. What all of
// them share selects everything, and so does whatever cannot be told. Before a push and in CI nobody asks this.
import { posix } from 'node:path';

/** Whether a run may be the short one: a commit's hook alone may ask for it, and says what the commit is measured from. */
export const short = (env) => env.SURFACE_STAGE === 'pre-commit' && Boolean(env.SURFACE_FROM) && !env.CI;

/** The gate itself, how every benchmark measures, and what pins the tools. */
export const SHARED = ['scripts/proven.mjs', 'scripts/touched.mjs', 'bench/measure.mjs', 'package.json', 'yarn.lock', '.rust-version', '.github/actions/built/action.yml', 'proofs/lean-toolchain', 'proofs/lakefile.toml', 'proofs/lake-manifest.json'];
/** The answers of the proven definitions that the tests of Rust read. */
const ANSWERS = /^native\/(?:\w+\/)?tests\/(?:data\/)?proven[\w-]*\.jsonl$/;

const above = (s) => s.replace(/^(?:\.\.?\/)+/, '').replace(/\/$/, '');
const escaped = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** Whether a text names the path: whole, by a folder it lies in, by its own name, or by a pattern `a/${b}.js`. */
export function names(text) {
  const said = [...text.matchAll(/(['"`])((?:\\.|(?!\1)[^\\\n])*)\1/g)].map((m) => above(m[2])).filter((s) => s && !/\s/.test(s));
  const plain = new Set([...said.filter((s) => !s.includes('${')), ...[...text.replace(/`[^`\s]*\$\{[^`\s]*`/g, '').matchAll(/[\w@.-]+(?:\/[\w@.-]+)+/g)].map((m) => above(m[0]))]);
  // one that begins with a variable says nothing: what the variable holds is named elsewhere
  const patterns = said.filter((s) => s.includes('${') && !s.startsWith('${')).map((s) => new RegExp(`^${s.split(/\$\{[^}]*\}/).map(escaped).join('.*')}$`));
  return (path) => {
    const parts = path.split('/');
    return plain.has(parts.at(-1)) || parts.some((_, i) => plain.has(parts.slice(0, i + 1).join('/'))) || patterns.some((p) => p.test(path));
  };
}

/** The files a file imports, itself first, and the imports that lead nowhere. */
export function imports(file, files, read) {
  const [all, lost] = [[file], []];
  for (const f of all) {
    for (const m of read(f).matchAll(/(?:\bfrom|\bimport|\bimport\(|\brequire\()\s*(['"])(\.[^'"]+)\1/g)) {
      const to = posix.join(posix.dirname(f), m[2]);
      if (!files.includes(to)) lost.push(`${f} imports ${to}`);
      else if (!all.includes(to)) all.push(to);
    }
  }
  return { all, lost };
}

/**
 * What a change selects: { why, modules, benches, lean }. `why` is set where it is everything, and says so.
 * changed: its paths; registry: proofs/registry.json, was: the one before it; old: the modules of
 * scripts/proven-baseline.json; files: the paths of the repository; read(file): its text.
 */
export function touched({ changed, registry, was, old = [], files, read }) {
  const pages = Object.entries(registry).filter(([f]) => f.endsWith('.js'));
  const everything = (why) => ({ why, modules: pages.map(([f]) => f), benches: [...new Set(pages.map(([, r]) => r.bench))], lean: true });
  if (!changed) return everything('git does not say what the commit changes');
  const pin = changed.find((f) => SHARED.includes(f));
  if (pin) return everything(`${pin} is shared by all of them`);
  if (changed.includes('proofs/registry.json') && !was) return everything('the registry before this commit cannot be read');

  const reach = new Map();
  for (const file of new Set(pages.flatMap(([, r]) => [r.test, r.bench]))) {
    const { all, lost } = imports(file, files, read);
    if (lost.length) return everything(lost[0]);
    const text = all.map(read).join('\n').replace(/^\s*\/\/.*$/gm, '');
    const named = names(text);
    // the page's Rust is read as wasm, which git does not have
    reach.set(file, { all, reads: (f) => all.includes(f) || named(f) || (/^native\/.*\.(?:rs|toml|lock|json)$/.test(f) && text.includes('.wasm')) });
  }
  const tests = [...new Set(pages.map(([, r]) => r.test))];
  for (const f of changed.filter((p) => /^test\/[\w-]+\.mjs$/.test(p) && !p.endsWith('.test.mjs'))) {
    if (tests.filter((t) => reach.get(t).all.includes(f)).length > 1) return everything(`${f} is shared by several tests`);
  }
  const known = (f) => registry[f] || old.includes(f) || !/^(?:src|bench|test)\//.test(f) || /\.(?:md|cjs)$|\.test\.mjs$|^test\/no-radio\//.test(f) || [...reach.values()].some((r) => r.reads(f));
  const strange = changed.find((f) => !known(f));
  if (strange) return everything(`nobody says who reads ${strange}`);

  const entry = (f) => changed.includes('proofs/registry.json') && JSON.stringify(registry[f]) !== JSON.stringify(was[f]);
  const own = pages.filter(([f, r]) => entry(f) || [f, r.bench].some((p) => changed.includes(p))); // whose figures may be others now
  const modules = pages.filter((p) => own.includes(p) || changed.some((f) => f !== 'proofs/registry.json' && reach.get(p[1].test).reads(f))).map(([f]) => f);
  return { why: '', modules, benches: [...new Set(own.map(([, r]) => r.bench))],
    lean: changed.some((f) => /^proofs\/.*\.lean$/.test(f) || ANSWERS.test(f)) };
}
