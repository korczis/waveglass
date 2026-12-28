// Whether a visitor gets the radio at home, asked as one: the public gate answers, home is connected, a radio
// waits, and a real Chrome opens it from the page and receives its spectrum.
//
//   node scripts/gate-check.cjs --url <the site> [--radio home] [--gate https://…] [--chrome <path>] [--out <dir>]
//     --named   the page is told this checkout's server/remote.json: before the site is built with it
//     --local   the radio is on this machine (test/remote.cjs): no STUN server, the page names its address, and may
//               ask a gate here: a page whose text is put in its place counts as one from outside
//     --within <ms>  how long the page may take to connect, its own further calls included (60000)
//     --spectrum <ms>  how long a connected radio may take to send its spectrum (as --within)
//
// The gate is the one server/remote.json names. Exit 0 it works, 1 with what does not.
'use strict';
const { mkdirSync, readFileSync } = require('node:fs');
const path = require('node:path');

const argv = process.argv.slice(2);
const flag = (n, d) => { const i = argv.indexOf(n); return i >= 0 ? argv[i + 1] : d; };
const SITE = flag('--url');
const RADIO = flag('--radio', 'home');
const NAMED = JSON.parse(readFileSync(path.join(__dirname, '../server/remote.json'), 'utf8'));
const GATE = flag('--gate', NAMED.rendezvous);
const LOCAL = argv.includes('--local');

/** The gate's answer, asked again for a minute: a deploy or a restart takes seconds. */
async function ask(at, good, why) {
  for (let i = 1; ; i += 1) {
    const said = await fetch(GATE + at, { signal: AbortSignal.timeout(15000) }).then((r) => r.json()).catch((e) => ({ error: e.message }));
    if (good(said)) return said;
    if (i >= Number(flag('--tries', 12))) throw new Error(`${why}: ${JSON.stringify(said)}`);
    await new Promise((r) => { setTimeout(r, Number(flag('--wait', 5000))); });
  }
}

(async () => {
  const { revision } = await ask('/healthz', (s) => s.ok && s.home, 'the gate does not answer, or home is not connected to it');
  console.log(`ok   the gate answers from ${revision}, and home is connected`);
  const { radios } = await ask('/radios', (s) => (s.radios || []).some((r) => r.id === RADIO), `the radio ${RADIO} does not wait`);
  console.log(`ok   waiting: ${radios.map((r) => r.name).join(', ')}`);
  if (!SITE) return;
  const { chromium } = require('playwright-core');
  const browser = await chromium.launch({ executablePath: flag('--chrome', process.env.CHROME || '/usr/bin/google-chrome'), headless: true, args: ['--no-sandbox', ...(LOCAL ? ['--disable-features=WebRtcHideLocalIpsWithMdns,LocalNetworkAccessChecks'] : [])] });
  try {
    const page = await browser.newPage({ viewport: { width: 1600, height: 1000 } });
    if (argv.includes('--named')) {
      const spec = JSON.stringify({ ...NAMED, rendezvous: GATE, ...(LOCAL ? { stun: [] } : {}) });
      await page.route('**/app/?*', async (route) => {
        const res = await route.fetch();
        await route.fulfill({ response: res, body: (await res.text()).replace(/(<script id="remote-spec"[^>]*>)[^<]*/, (_, tag) => tag + spec) });
      });
    }
    let calls = 0; // a call without an answer is made again by the page itself
    page.on('request', (r) => { if (r.method() === 'POST' && /\/call$/.test(new URL(r.url()).pathname)) calls += 1; });
    await page.goto(`${SITE}app/?remote=${RADIO}`);
    // the frame the simulator drew last stays on the page while the radio joins: only one that comes after it is the
    // radio's own (the page closes the old source before it takes the new one)
    const { simulated } = radios.find((r) => r.id === RADIO);
    const within = Number(flag('--within', 60000));
    const failed = async () => { throw new Error(`the page did not get the radio's spectrum: ${await page.textContent('#remote-state')} (calls: ${calls})`); };
    const joined = (id) => {
      // untested-begin: it runs in the page, where Node's coverage does not see; test/remote.cjs proves both its answers
      const s = window.__sdr;
      if (!s || !s.src || s.src.remote !== id) return false;
      if (!window.__before) window.__before = { frame: s.last };
      return /^connected/.test(document.getElementById('remote-state').textContent);
      // untested-end
    };
    await page.waitForFunction(joined, RADIO, { timeout: within }).catch(failed);
    await page.waitForFunction(({ id, sim }) => {
      // untested-begin: it runs in the page, where Node's coverage does not see; test/remote.cjs proves both its answers
      const s = window.__sdr;
      if (!s || !s.src || s.src.remote !== id) return false;
      return s.last && s.last !== window.__before.frame && s.last.simulated === sim
        && /^connected/.test(document.getElementById('remote-state').textContent);
      // untested-end
    }, { id: RADIO, sim: simulated }, { timeout: Number(flag('--spectrum', within)) }).catch(failed);
    console.log(`ok   the page shows it: ${await page.textContent('#remote-state')}, calls: ${calls}, ${JSON.stringify(await page.evaluate(() => window.__sdr.src.way()))}`);
    if (flag('--out')) { mkdirSync(flag('--out'), { recursive: true }); await page.screenshot({ path: path.join(flag('--out'), 'gate-check.png') }); }
  } finally { await browser.close(); }
})().catch((e) => { console.log(`FAIL ${e.message}`); process.exitCode = 1; });
