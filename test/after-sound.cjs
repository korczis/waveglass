// A wait for sound in the browser suites is for an amount of it, not for a time: a busy machine makes a second of sound
// in ten of its own, and nothing is wrong with the page then.
//
//   await afterSound(page, 6, () => window.__sdr.audioRms > 0.01)  until it holds; it fails once 6 seconds of sound came
//                                                                    without it, or none came for half a minute
const QUIET_MS = 30000;
const LOOK_MS = 100;
async function afterSound(page, seconds, holds, arg) {
  const received = () => page.evaluate(() => window.__sdr?.audio?.received || 0);
  let before = await received();
  let came = 0;
  let since = Date.now();
  while (!await page.evaluate(holds, arg)) {
    const now = await received();
    if (now !== before) { came += now > before ? now - before : now; since = Date.now(); } // another player counts from 0
    before = now;
    if (came > seconds) throw new Error(`${came.toFixed(1)} s of sound came and it does not hold: ${holds}`);
    if (Date.now() - since > QUIET_MS) throw new Error(`no sound for ${QUIET_MS / 1000} s, after ${came.toFixed(1)} s of it: ${holds}`);
    await new Promise((r) => { setTimeout(r, LOOK_MS); });
  }
}
module.exports = { afterSound };
