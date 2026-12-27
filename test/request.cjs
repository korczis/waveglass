'use strict';
const fs = require('node:fs');
const path = require('node:path');

// The browser suites' own requests (page.request) also run against production: a connection the
// host resets is opened again, up to three times. An HTTP answer, whatever its status, is never
// asked for twice, so a missing page still fails.
exports.patient = (page) => {
  const { request } = page;
  const get = request.get.bind(request);
  request.get = (url, options) => get(url, { maxRetries: 3, ...options });
  return page;
};

const MARK = /<meta name="waveglass-revision" content="([^"]*)"/;
/** Refuses a server of this computer that serves another build than dist/: a port with a fixed number may
 *  be another worktree's, and its page would be judged as this one's. A published site is not asked.
 *  Three may name a build: the page itself, /revision.txt beside a static site, and a radio's program in
 *  api/status. dist/revision.txt is what they are held to, not git's HEAD: a local build may carry one fixed
 *  value for its worktree (WAVEGLASS_REVISION). Both servers send the page as it lies in dist/, so its text is
 *  compared too: two builds with one revision differ there when the page does. Not seen: a dist/ older than the
 *  tree, and another build with the same revision whose difference lies in other files than this page. */
exports.ours = async (url, dist = path.join(__dirname, '..', 'dist')) => {
  const at = new URL(url);
  if (!/^(127\.0\.0\.1|localhost|\[::1\])$/.test(at.hostname)) return;
  const ask = async (what) => {
    const res = await fetch(new URL(what, at), { signal: AbortSignal.timeout(15000) });
    const text = await res.text();
    return res.ok ? text : '';
  };
  const read = (...file) => { try { return fs.readFileSync(path.join(dist, ...file), 'utf8'); } catch { return null; } };
  const here = (read('revision.txt') || '').trim();
  if (!here) throw new Error(`${dist} holds no build: node scripts/build.mjs`);
  let page, beside, status;
  try { [page, beside, status] = await Promise.all([ask(at), ask('/revision.txt'), ask('/api/status')]); } catch (e) {
    throw new Error(`${url} does not answer (${e.cause?.code || e.name})`);
  }
  const mark = MARK.exec(page)?.[1];
  let stated = null; // a radio's status holds other revisions too, deeper: its receivers' for one
  try { stated = JSON.parse(status).revision; } catch { /* no radio's server */ }
  const program = /^[0-9a-f]{7,40}$/.test(stated) ? stated : null; // "dev": the program knows none
  const said = [['the page', mark], ['/revision.txt', beside.trim()], ['the server program', program]].filter(([, r]) => r);
  if (!said.length) throw new Error(`${url} names no build, and dist/ is ${here}: another server answers there`);
  for (const [who, there] of said) {
    if (there !== here && !(who === 'the server program' && here.startsWith(there))) {
      throw new Error(`${url} serves ${there.slice(0, 40)}, and dist/ is ${here}: another server answers there, or an older build (${who} says so)`);
    }
  }
  // a static server has the page at its path; a radio's server has the radio at /
  const files = [read(decodeURIComponent(at.pathname), 'index.html'), read('app', 'index.html')];
  if (mark && !files.includes(page)) {
    throw new Error(`${url} serves another page than dist/, though both are ${here}: one is another build with the same revision`);
  }
};
