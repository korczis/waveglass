// Records the sound of a waveglass server to a WAV that is whole, or says where it is not: a block that was lost on
// the way is asked for again, and what the radio no longer has is silence of its length. It only listens, so tune a
// station first.
//
//   node examples/whole.mjs [http://127.0.0.1:8073] [seconds] [file.wav]
//
// Exit 0 the recording is whole, 1 something is missing in it, the radio does not say, or no sound came and there is no file.
import { writeFile } from 'node:fs/promises';

globalThis.window = globalThis; // where the page's modules look for each other
for (const part of ['cushion', 'sound-delay', 'whole', 'audio', 'recorder']) await import(`../src/${part}.js`);

const [url = 'http://127.0.0.1:8073', seconds = '10', file = 'whole.wav'] = process.argv.slice(2);
const { WaveglassAudio: audio, WaveglassRecorder: recorder, WaveglassWhole } = globalThis;
const at = { rate: audio.RATE, channels: audio.CHANNELS };
const sink = recorder.FORMATS.find((f) => f.id === 'wav').open(at);
const whole = WaveglassWhole({ ...at, write: sink.write, again: audio.againAt(`${url}/api/audio`) });

const over = new AbortController();
const pause = (s) => new Promise((done) => { setTimeout(done, s * 1000); });
let began = 0;
let enough;
const there = new Promise((done) => { enough = done; });
// it ends by the clock too: a line that is dead brings no block that would end it, and then its end is told as missing
await Promise.race([there, pause(Number(seconds) + 5), audio.readSource(`${url}/api/audio`, (samples, head) => {
  began = began || performance.now();
  whole.take(samples, head);
  if (whole.told().frames >= seconds * at.rate) enough();
}, over.signal).catch((e) => { if (e.name !== 'AbortError') console.error(e.message); })]);
if (whole.told().frames < seconds * at.rate && began) await pause(Math.max(0, seconds - (performance.now() - began) / 1000));
await whole.finish(); // the sound goes on meanwhile: its next block proves the end, and a radio nobody listens to keeps nothing
over.abort();
const told = whole.told();
if (told.frames) {
  await writeFile(file, Buffer.from(await (await sink.close(told)).arrayBuffer()));
  console.log(`${file}: ${(told.frames / at.rate).toFixed(1)} s. ${recorder.remark(told, at.rate)}`);
} else console.error('no sound came: tune a station and listen to it first');
process.exitCode = told.known && !told.end && !told.gaps.length && told.frames >= seconds * at.rate ? 0 : 1;
