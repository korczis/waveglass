#!/usr/bin/env node
// Publishes a release and records it. A release is the build GitHub Pages deployed, verified
// there: its archive is the very artifact the deploy job uploaded, never a build made for it.
//
//   node scripts/release.mjs publish   the version package.json declares, from the commit
//                                      production serves (or the one its tag already names)
//   node scripts/release.mjs --check   the version is declared once and every record holds
//
// `publish` can be run again: what exists (the release, its archive, its record) is kept. The
// record, .ai/repo/releases/<tag>.yaml (schema release/v1), is written from the archive read
// back from GitHub, and lands with the next pull request. Tests: test/release.test.mjs.
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdtempSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { gzipSync } from 'node:zlib';
import { REPO, SITE } from './done.mjs';
import { ROOT, features } from './existence.mjs';
import { notes } from './release-notes.mjs';

export const RECORDS = '.ai/repo/releases';
const FORGE = `https://github.com/${REPO}/releases`;
const SHAPE = {
  schema: /^release\/v1$/, version: /^\d+\.\d+\.\d+$/, tag: /^v\d+\.\d+\.\d+$/, commit: /^[0-9a-f]{40}$/,
  published_at: /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\dZ$/, notes_url: /^https:\/\//, sha256: /^[0-9a-f]{64}$/, size: /^[1-9]\d*$/,
};

/** The version package.json declares; the receiver's crate must declare the same. */
export function version(root = ROOT) {
  const { version: v } = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'));
  const [, crate] = /^version = "([^"]+)"/m.exec(readFileSync(join(root, 'native/Cargo.toml'), 'utf8')) || [];
  if (v !== crate) throw new Error(`package.json declares ${v}, native/Cargo.toml ${crate}`);
  return v;
}

/** A record's text, from what was read off the published release and its archive. */
export const record = ({ version: v, commit, at, name, sha256, size }) => `# Written by scripts/release.mjs from the release that was published.
# Evidence, not a plan: the digest and the size were read off the published file.
schema: release/v1
version: "${v}"
tag: v${v}
channel: stable
commit: ${commit}
published_at: "${at}"
notes_url: ${FORGE}/tag/v${v}
required_targets:
  - github-pages
artifacts:
  - target: github-pages
    name: ${name}
    url: ${FORGE}/download/v${v}/${name}
    sha256: ${sha256}
    size: ${size}
`;

/** Every record, the newest first; one that breaks its shape or its file name is an error. */
export function records(root = ROOT) {
  const dir = join(root, RECORDS);
  const key = (r) => r.version.split('.').map((n) => n.padStart(6, '0')).join('.');
  return (existsSync(dir) ? readdirSync(dir) : []).filter((n) => n.endsWith('.yaml')).map((n) => {
    const text = readFileSync(join(dir, n), 'utf8');
    const r = {};
    for (const k of Object.keys(SHAPE)) {
      const m = new RegExp(`^ *${k}: "?([^"\\n]*)"?$`, 'm').exec(text);
      if (!m || !SHAPE[k].test(m[1])) throw new Error(`${RECORDS}/${n}: ${k} is ${m ? m[1] : 'missing'}`);
      r[k] = m[1];
    }
    if (n !== `${r.tag}.yaml` || r.tag !== `v${r.version}`) throw new Error(`${RECORDS}/${n}: it records ${r.tag}, version ${r.version}`);
    return r;
  }).sort((a, b) => key(b).localeCompare(key(a)));
}

/** Publishes what is missing of the declared version; run(argv) answers { status, stdout }. */
export function publish(run, root = ROOT, say = console.log) {
  const ask = (argv, why) => {
    const r = run(argv);
    if (r.status !== 0) throw new Error(`${why} (${argv.slice(0, 3).join(' ')} exited ${r.status})`);
    return String(r.stdout).trim();
  };
  const v = version(root);
  const tag = `v${v}`;
  const file = `${RECORDS}/${tag}.yaml`;
  if (existsSync(join(root, file))) { say(`${tag} is published and recorded in ${file}`); return file; }
  const tagged = ask(['git', 'ls-remote', 'origin', `refs/tags/${tag}`], 'the remote did not list its tags').split('\t')[0];
  const commit = tagged || ask(['curl', '-fsS', `${SITE}revision.txt?nocache=${Date.now()}`], 'production gave no commit');
  if (!SHAPE.commit.test(commit)) throw new Error(`${commit} is no commit`);
  // the run whose Verify production passed on this very commit holds the artifact Pages serves
  const runs = ask(['gh', 'api', `repos/${REPO}/actions/workflows/ci.yml/runs?head_sha=${commit}&event=push`, '--jq', '.workflow_runs[].id'], 'GitHub listed no runs').split('\n').filter(Boolean);
  const verified = runs.find((id) => ask(['gh', 'api', `repos/${REPO}/actions/runs/${id}/jobs`, '--jq',
    '.jobs[] | select(.name == "Verify production") | .conclusion'], `GitHub listed no jobs of run ${id}`) === 'success');
  if (!verified) throw new Error(`no run verified ${commit} on production: only what production serves is released`);
  const tmp = mkdtempSync(join(tmpdir(), 'wg-release-'));
  const name = `waveglass-site-${tag}.tar.gz`;
  if (run(['gh', 'release', 'view', tag, '-R', REPO]).status !== 0) {
    const text = join(tmp, 'notes.md');
    writeFileSync(text, notes(features(root).map((f) => ({ ...f, text: readFileSync(join(root, f.path), 'utf8') }))));
    ask(['gh', 'release', 'create', tag, '-R', REPO, '--target', commit, '--title', `waveglass ${v}`, '--notes-file', text], `${tag} was not created`);
    say(`${tag} created at ${commit}`);
  }
  const view = () => JSON.parse(ask(['gh', 'release', 'view', tag, '-R', REPO, '--json', 'publishedAt,assets'], `${tag} cannot be read`));
  if (!view().assets.some((a) => a.name === name)) {
    ask(['gh', 'run', 'download', verified, '-R', REPO, '-n', 'github-pages', '-D', tmp], 'the deployed artifact is gone');
    writeFileSync(join(tmp, name), gzipSync(readFileSync(join(tmp, 'artifact.tar')), { level: 9 }));
    ask(['gh', 'release', 'upload', tag, join(tmp, name), '-R', REPO], `${name} was not uploaded`);
    say(`${name}: the artifact run ${verified} deployed`);
  }
  // read back what a reader downloads, never the local copy
  const back = mkdtempSync(join(tmpdir(), 'wg-release-'));
  ask(['gh', 'release', 'download', tag, '-R', REPO, '-p', name, '-D', back], `${name} cannot be read back`);
  const bytes = readFileSync(join(back, name));
  writeFileSync(join(root, file), record({ version: v, commit, at: view().publishedAt, name,
    sha256: createHash('sha256').update(bytes).digest('hex'), size: bytes.length }));
  records(root);
  say(`${file} written: it lands with the next pull request`);
  return file;
}

/** The command line; answers its exit code. */
export function main(argv, run, root = ROOT, say = console.log) {
  try {
    if (argv[0] === 'publish') publish(run, root, say);
    else if (argv[0] === '--check') say(`release: ${version(root)} declared, ${records(root).length} record(s) hold`);
    else { say('usage: node scripts/release.mjs publish | --check'); return 2; }
    return 0;
  } catch (e) {
    say(`release: ${e.message}`);
    return 1;
  }
}

/** Runs a command here; its errors go to the terminal. */
export const shell = ([cmd, ...args]) => {
  const r = spawnSync(cmd, args, { encoding: 'utf8', cwd: ROOT, stdio: ['ignore', 'pipe', 'inherit'] });
  return { status: r.status, stdout: r.stdout || '' };
};

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) process.exit(main(process.argv.slice(2), shell));
