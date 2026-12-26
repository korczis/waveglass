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

/** Refuses a server of this computer that serves another build than dist/: a port with a fixed number may
 *  be another worktree's, and its page would be judged as this one's. A published site is not asked. */
exports.ours = async (url, dist = path.join(__dirname, '..', 'dist')) => {
  if (!/^(127\.0\.0\.1|localhost)$/.test(new URL(url).hostname)) return;
  const [here, there] = [fs.readFileSync(path.join(dist, 'revision.txt'), 'utf8').trim(), (await (await fetch(new URL('/revision.txt', url))).text()).trim()];
  if (there !== here) throw new Error(`${url} serves ${there.slice(0, 40)}, and dist/ is ${here}: another server answers there, or an older build`);
};
