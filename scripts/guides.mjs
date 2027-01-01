// The guides' data (rule project.every-entity-has-a-page): the explainers of docs/guides/*.md, read
// and checked, and every fact they state that the repository can give, derived rather than typed.
// scripts/routes.mjs yields a page per guide (the kind `guide`); scripts/guide-render.mjs renders
// each from its Markdown; scripts/landing.mjs routes each kind of reader to the guides written for
// them (the audiences of docs/guides/guides.json). This module reads files and imports nothing
// of the site, so every other module may use it.
//
// A guide is Markdown whose front matter is the one Majordomus gives a document (title and
// description). Its place on the site is docs/guides/guides.json's: the order, the audiences, the
// figure and optionally opens: <kind>:<id>, the entity whose radio state its page opens. In its body:
//   [label](<kind>:<id>)   an entity, linked through the one link function; the guide's relations
//                          are exactly the entities it links, and each of them says "Explained in"
//   [label](catalogue:<plural>)  a catalogue
//   [label](file:<path>)   a file of the repository: its page on this site (scripts/modules.mjs places()), never GitHub
//   [label](site:<path>)   a page of the site (the radio, a section of the landing, a JSON file)
//   ![alt](../figures/<f>) a figure of docs/figures, which GitHub shows too
//   {{name}}               a fact of facts() below; a name it does not give fails the build
// What a paper adds (equations, works cited, labs) is in scripts/papers.mjs.
//   <!-- spec:<name> -->   a derived component between two sections (scripts/guide-render.mjs)
import { constant, find, modes } from './rust.mjs';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { GITHUB } from './escape.mjs';
import { beside } from './listed.mjs';
import { loadPapers } from './families.mjs';

export const GUIDES = 'docs/guides';
const read = (root, p) => readFileSync(join(root, p), 'utf8');
const num = (s) => Number(String(s).replace(/_/g, ''));

/** One match of `re` in `text`, or an error naming what was looked for and where. */
function pick(text, re, what) {
  const m = re.exec(text);
  if (!m) throw new Error(`guides: cannot read ${what}`);
  return m;
}

/** The fields of a document's front matter and the body under it, or an error where it has none. */
export function front(text, path) {
  const m = /^---\n([\s\S]*?)\n---\n([\s\S]*)$/.exec(text);
  if (!m) throw new Error(`${path}: no front matter`);
  const fields = {};
  for (const line of m[1].split('\n')) {
    const kv = /^([a-z_]+):\s*(.*)$/.exec(line);
    if (kv) fields[kv[1]] = kv[2].trim();
  }
  return { fields, body: m[2] };
}

/** A guide's front matter, place (its entry of guides.json) and body, or an error naming what is missing. */
export function parseGuide(text, path, place) {
  const { fields, body } = front(text, path);
  if (!place) throw new Error(`${path}: ${GUIDES}/guides.json gives it no place`);
  const odd = Object.keys(fields).filter((k) => !['title', 'description'].includes(k));
  if (odd.length) throw new Error(`${path}: front matter names ${odd.join(', ')}; a guide's place is ${GUIDES}/guides.json's`);
  const meta = { ...place, title: fields.title, summary: fields.description };
  for (const [k, name] of [['title', 'title'], ['summary', 'description'], ['audience', 'audience'], ['figure', 'figure']]) {
    if (!meta[k] || !meta[k].length) throw new Error(`${path}: it has no ${name}`);
  }
  return { path, meta, ...told(body) };
}

/** What an article's Markdown says: every entity it links, its sections and its pictures. */
export function told(body) {
  return { body,
    // every entity it links, in the order it first does
    mentions: [...new Set([...body.matchAll(/\]\(([a-z]+:[a-z0-9-]+)\)/g)].map((x) => x[1])
      .filter((k) => !/^(file|site|catalogue|https?):/.test(k)))],
    sections: [...body.matchAll(/^## (.+)$/gm)].map((x) => x[1].trim()),
    images: [...body.matchAll(/!\[[^\]]*\]\(\.\.\/figures\/([\w.-]+)\)/g)].map((x) => x[1]) };
}

/** The audiences a guide is written for, in the order the landing shows them. */
export function audiences(root) {
  return JSON.parse(read(root, `${GUIDES}/guides.json`)).audiences;
}

/** Every guide, in its order; each names only audiences that exist, and every audience has one. */
export function loadGuides(root) {
  const who = audiences(root).map((a) => a.id);
  const places = JSON.parse(read(root, `${GUIDES}/guides.json`)).guides.map((p, i) => ({ ...p, order: i + 1 }));
  const files = beside(root, GUIDES).filter((n) => n.endsWith('.md'));
  for (const p of places) if (!files.includes(`${p.id}.md`)) throw new Error(`${GUIDES}/guides.json: ${p.id} is no guide`);
  const guides = files.map((n) => parseGuide(read(root, `${GUIDES}/${n}`), `${GUIDES}/${n}`, places.find((p) => `${p.id}.md` === n)));
  for (const g of guides) {
    const odd = g.meta.audience.filter((a) => !who.includes(a));
    if (odd.length) throw new Error(`${g.path}: audience ${odd.join(', ')} is none of ${who.join(', ')}`);
  }
  for (const a of who) if (!guides.some((g) => g.meta.audience.includes(a))) throw new Error(`guides: no guide is written for ${a}`);
  return guides.sort((a, b) => a.meta.order - b.meta.order);
}

const listed = (file, key, name) => (root) => JSON.parse(read(root, file))[key].map((x) => ({ id: x.id, name: x[name] }));
/** The kinds of entity that carry an article, beside the guides: where it stands, and every entity that has or owes one, under its own name. */
export const CARRIERS = {
  stage: { dir: 'docs/stages', what: 'DSP stage of server/dsp-chain.json', of: listed('server/dsp-chain.json', 'stages', 'name') },
  mode: { dir: 'docs/modes', what: 'mode of profiles/receive', of: (root) => modes(root).map((m) => ({ id: m.id, name: m.short })) },
  protocol: { dir: 'docs/protocols', what: 'protocol of server/protocols.json', of: listed('server/protocols.json', 'protocols', 'label') },
};
/** The article of each entity of a kind that has one, by the entity's id: its Markdown under the entity's own name. */
export function loadWritten(root, kind, entities = CARRIERS[kind].of(root)) {
  const { dir, what } = CARRIERS[kind];
  const out = new Map();
  for (const n of beside(root, dir).filter((x) => x.endsWith('.md'))) {
    const path = `${dir}/${n}`;
    const e = entities.find((x) => `${x.id}.md` === n);
    if (!e) throw new Error(`${path}: no ${what} has that id`);
    const [head, body] = [`# ${e.name}\n`, read(root, path)];
    if (!body.startsWith(head)) throw new Error(`${path}: it does not begin with "${head.trim()}", the ${kind}'s own name`);
    out.set(e.id, { path, ...told(body.slice(head.length)) });
  }
  return out;
}

/** Every article there is or has to be: the guides, one for each DSP stage, mode and protocol, empty until it is written, and in place of those of a family its paper (scripts/families.mjs). */
export function loadArticles(root) {
  const papers = loadPapers(root);
  const shared = new Set(papers.flatMap((p) => p.members.map((m) => m.key)));
  return [...loadGuides(root), ...Object.entries(CARRIERS).flatMap(([kind, { dir, of }]) => {
    const entities = of(root);
    const written = loadWritten(root, kind, entities);
    return entities.filter((e) => !shared.has(`${kind}:${e.id}`)).map((e) => written.get(e.id) || { path: `${dir}/${e.id}.md`, body: '', sections: [] });
  }), ...papers.map((p) => p.article)];
}

/** `{{name}}` replaced by its fact; a name facts() does not give is an error. */
export function fill(text, values, path) {
  return text.replace(/\{\{([a-z_]+)\}\}/g, (_, k) => {
    if (!(k in values)) throw new Error(`${path}: {{${k}}} is no fact of scripts/guides.mjs`);
    return values[k];
  });
}

const list = (xs) => xs.join(', ');
const mega = (hz) => String(hz / 1e6);

/** The names of a workflow's jobs in the order they run: those that wait for nothing first, then those that need them. */
export function stages(workflow) {
  const jobs = new Map();
  let job = null;
  for (const t of workflow.slice(workflow.indexOf('\njobs:\n')).split('\n')) {
    const id = /^ {2}([\w-]+):$/.exec(t);
    if (id) jobs.set(id[1], job = { name: id[1], needs: [] });
    const [, key, value] = (job && /^ {4}(name|needs): (.+)$/.exec(t)) || [];
    if (key === 'name') job.name = value;
    if (key === 'needs') job.needs = value.replace(/[[\]]/g, '').split(', ');
  }
  const depth = (j) => 1 + Math.max(-1, ...j.needs.map((n) => depth(jobs.get(n))));
  const out = [];
  for (const j of jobs.values()) (out[depth(j)] ||= []).push(j.name);
  return out;
}

/**
 * Every fact a guide states that the repository gives: the radio's limits and defaults from the
 * server, the page's from src/, the multiplex from the simulator, the gains from the code that
 * sets them, the pinned revision, the CI's jobs, the systemd unit's user and group.
 */
export function facts(root) {
  const hackrf = JSON.parse(read(root, 'drivers/hackrf.json'));
  const demo = read(root, 'src/demo.js');
  const usb = read(root, 'src/usb.js');
  const unit = read(root, 'deploy/waveglass.service');
  const discovery = (name) => String(constant(root, 'native/server/discovery.rs', name));
  const time = (name) => Number(find(root, 'native/radio/engine.rs', new RegExp(`\\b${name}: ms\\(([\\d_]+)\\)`), `the time ${name}`)[1].replace(/_/g, '')) / 1000;
  const rates = hackrf.rates;
  const ffts = constant(root, 'native/radio/tuning.rs', 'FFTS');
  const rate = hackrf.default_rate;
  const fft = Number(find(root, 'native/radio/tuning.rs', /\bfft: (\d+),/, 'the default FFT size')[1]);
  const [lna, vga] = ['lna', 'vga'].map((id) => hackrf.gains.find((g) => g.id === id));
  const amp = hackrf.switches.find((s) => s.id === 'amp').gain.on;
  const bandwidth = hackrf.usable_bandwidth;
  const listen = constant(root, 'native/profile/lib.rs', 'USABLE') / 100;
  const pilot = constant(root, 'native/sim.rs', 'PILOT');
  const dspRate = Number(pick(demo, /const DSP_RATE = (\d+)/, 'DSP_RATE')[1]);
  const inBrowser = hackrf.browser.find((b) => b.api === 'usb');
  const usbRates = inBrowser.rates;
  const filters = pick(usb, /const FILTERS = \[([\d,\s]+)\]/, 'the MAX2837 filters')[1].split(',').map(Number);
  const usbShare = Number(pick(usb, /filterFor\(hz \* ([\d.]+)\)/, 'the WebUSB filter\'s share of the rate')[1]);
  const [vid, pid] = [inBrowser.ids[0].vendor, inBrowser.ids[0].product].map((n) => n.toString(16).padStart(4, '0'));
  const queue = Number(pick(usb, /const QUEUE = (\d+)/, 'the receiver queue')[1]);
  const stations = JSON.parse(read(root, 'sim/stations.json')).stations;
  const test = stations.find((s) => s.pilot && s.rds && 'right_tone_hz' in s);
  const algoglyph = pick(read(root, 'native/Cargo.toml'), /rev = "([0-9a-f]{40})"/, 'the algoglyph revision')[1];
  const deemphs = JSON.parse(read(root, 'server/openapi.json')).components.schemas.Params.properties.deemph.enum;
  const jobs = stages(read(root, '.github/workflows/ci.yml'));
  const says = (file, re, what) => pick(read(root, file), re, what)[1];
  const [bench, adr, chain] = ['native/bench_receiver.rs', '.ai/repo/adrs/0002-dsp-in-algoglyph.md', 'server/dsp-chain.json'];
  const engine = (re, what) => Number(find(root, 'native/radio/engine.rs', re, what)[1]);
  const spectra = constant(root, 'native/radio/engine.rs', 'SPECTRA');
  const room = (kind) => engine(new RegExp(`Kind::${kind} => i\\.\\w+\\.join\\((\\d+)\\)`), `the queue of ${kind}`);
  const calm = Number(pick(read(root, 'src/cushion.js'), /const calm = rate \* ([\d.]+)/, 'the calm of the cushion')[1]);
  const cushion = (name, choice = 'auto') => Number(pick(read(root, 'src/sound-delay.js'), new RegExp(`\\b${choice}: \\{[^}]*\\b${name}: ([\\d.]+)`), `the ${name} of the delay ${choice}`)[1]);
  const block = (spectra * fft) / rate;
  const desk = (name) => String(constant(root, 'native/server/rendezvous.rs', name));
  const limit = (file, re, what) => says(file, re, `the time limit ${what}`);
  const secs = (file, re, what) => String(Number(limit(file, re, what)) / 1000);
  const climb = (name) => pick(read(root, 'src/auto-gain.js'), new RegExp(`const ${name} = (-?\\d+);`), `the search's ${name}`)[1];
  const kept = (file, name) => Number(pick(read(root, file), new RegExp(`const ${name} = ([\\d.]+);`), `${name} of ${file}`)[1]);
  const decoding = (name) => constant(root, 'native/server/jobs/decode.rs', name);
  const v = {
    open_db: String(kept('src/activity.js', 'OPEN_DB')), close_db: String(kept('src/activity.js', 'CLOSE_DB')), hang_s: String(kept('src/activity.js', 'HANG_MS') / 1000), duty_min: String(kept('src/activity.js', 'WINDOW_MS') / 60000), echo_db: String(kept('src/activity.js', 'ECHO_DB')),
    stay_s: String(kept('src/steady.js', 'FIRST_MS') / 1000), stay_most_min: String(kept('src/steady.js', 'MOST_MS') / 60000), scan_wait_s: String(kept('src/scanner.js', 'HANG_MS') / 1000), scan_look_s: String(kept('src/scanner.js', 'LOOK_MS') / 1000),
    adc_bits: String(hackrf.sample.bits), gain_rise_db: climb('RISE_DB'), gain_top_db: climb('TOP_DBFS'), gain_levels: String(Number(climb('LEVELS')) + 1), gain_settle_ms: climb('SETTLE_MS'),
    call_answer_s: limit('native/server/rendezvous.rs', /answer: s\((\d+)\)/, 'of an answer'), call_gate_s: limit('native/server/gate.rs', /call: s\((\d+)\)/, 'of the gate'),
    call_page_s: secs('src/remote.js', /CALL_MS = ([\d_]+)/, 'of the page'), call_open_s: secs('src/remote.js', /OPEN_MS = ([\d_]+)/, 'of the way'),
    call_relay_s: limit('native/server/remote.rs', /relay: s\((\d+)\)/, 'of the relay'), call_stun_s: limit('native/server/remote.rs', /stun: s\((\d+)\)/, 'of STUN'),
    call_gather_s: limit('native/server/remote.rs', /gather: s\((\d+)\)/, 'of gathering'), call_hold_s: limit('native/server/rendezvous.rs', /wait: s\((\d+)\)/, 'of a question'), call_seen_s: limit('native/server/rendezvous.rs', /seen: s\((\d+)\)/, 'of a radio'),
    calls_a_minute: desk('PER_MINUTE'), key_min: String(constant(root, 'native/server/remote.rs', 'KEY_MIN')),
    pause_first_s: secs('src/patience.js', /FIRST = (\d+)/, 'of the first pause'), pause_most_s: secs('src/patience.js', /MOST = (\d+)/, 'of the longest pause'), late_s: secs('src/remote.js', /maxPacketLifeTime: (\d+)/, 'of a packet'),
    spectra: String(spectra), block_samples: String(spectra * fft), block_ms: (block * 1e3).toFixed(1), frame_ms: String(time('frame') * 1e3), settle_ms: String(time('settle') * 1e3),
    room_frames: String(room('Frames')), room_audio: String(room('Audio')), room_iq: String(room('Iq')), room_frames_ms: String(room('Frames') * time('frame') * 1e3),
    room_audio_s: (room('Audio') * block).toFixed(2), room_iq_s: (room('Iq') * 0.02).toFixed(2),
    cushion_s: String(cushion('least')), cushion_most_s: String(cushion('most')), cushion_room_s: String(cushion('room')), cushion_calm_s: String(calm),
    cushion_short_s: String(cushion('least', 'short')), cushion_steady_s: String(cushion('least', 'steady')), cushion_steady_room_s: String(cushion('room', 'steady')),
    engine_bound_ms: says('native/radio/bench.rs', /for every kind of reader", .*"ms", (\d+)\.0/, 'the bound of a second of the radio'),
    window_db: says(chain, /no sidelobe above (-\d+) dB/, 'the window\'s sidelobes'), stage_db: says(chain, /rejecting by (\d+) dB/, 'a stage\'s rejection'),
    target_snr_db: says(chain, /reaches (\d+) dB SNR/, 'the high blend\'s target'),
    bench_alone_db: says(bench, /"alone", &clean, (\d+)\.0/, 'the floor alone'), bench_beside_db: says(bench, /&crowded, (\d+)\.0/, 'the floor beside a neighbour'),
    neighbour_db: says(bench, /beside a neighbour (\d+) dB/, 'the neighbour\'s level'),
    adr_old_db: says(adr, /with a station \+20 dB at 1\.9 MHz, \*\*([\d.]+) dB/, 'the first receiver\'s SINAD'), adr_new_db: says(adr, /SINAD ([\d.]+) dB with and without/, 'the new receiver\'s SINAD'),
    server_rates: list(rates.map(mega)), usb_rates: list(usbRates.map(mega)), fft_sizes: list(ffts),
    freq_min_mhz: mega(hackrf.freq.min), freq_max_ghz: String(hackrf.freq.max / 1e9),
    default_rate_ms: mega(rate), default_fft: String(fft), default_rbw_khz: (rate / fft / 1e3).toFixed(2),
    lna_max: lna.max, lna_step: lna.step, vga_max: vga.max, vga_step: vga.step, amp_db: amp,
    lna_default: lna.default, vga_default: vga.default, baseband_pct: Math.round(bandwidth * 100), listen_pct: Math.round(listen * 100),
    filter_edge_pct: String(bandwidth * 50), usb_filter_pct: String(usbShare * 100),
    display_bins: String(constant(root, 'native/spectrum.rs', 'BINS')),
    frame_hz: String(Math.round(1 / time('frame'))), frame_rows: String(kept('src/rows.js', 'PER_S') * time('frame')),
    rows_s: String(kept('src/rows.js', 'PER_S')), fall_s: find(root, 'src/app.js', /WATERFALL_ROWS = (\d+) \* rowsOf\.PER_S/, 'the depth of the waterfall')[1],
    ramp_db: String(kept('src/ramp.js', 'RANGE_DB')), ramp_under_db: String(kept('src/ramp.js', 'UNDER_DB')),
    ffts_s: String(spectra / time('frame')), seen_pct: ((100 * block) / time('frame')).toFixed(0),
    idle_release_s: String(time('idle')),
    job_left_s: find(root, 'native/server/runner.rs', /\bleft: Duration::from_secs\((\d+)\)/, 'how long nobody reads a radio before its job starts')[1],
    job_gone_s: find(root, 'native/server/runner.rs', /\bgone: Duration::from_secs\((\d+)\)/, 'how long who took a radio over may be away')[1],
    job_hold_min: String(find(root, 'native/server/runner.rs', /\bhold: Duration::from_secs\((\d+)\)/, 'how long a take-over lasts at most')[1] / 60),
    job_row: String(constant(root, 'native/server/jobs/watch.rs', 'ROW')),
    job_look_ms: String(constant(root, 'native/server/jobs/scan.rs', 'LOOK_MS')), job_windows: String(constant(root, 'native/server/jobs/scan.rs', 'WINDOWS_MAX')),
    job_readings: String(decoding('READINGS')), job_readings_max: String(decoding('READINGS_MAX')), job_age_h: String(decoding('AGE_S') / 3600), job_age_max_d: String(decoding('AGE_MAX_S') / 86400),
    port: find(root, 'native/server/main.rs', /"WAVEGLASS_PORT", default_value_t = (\d+)/, 'the default port')[1],
    discovery_port: discovery('PORT'),
    beacon_every_s: discovery('EVERY'),
    beacon_expire_s: discovery('EXPIRE'),
    drivers: list(beside(root, 'drivers').filter((n) => n.endsWith('.json') && JSON.parse(read(root, `drivers/${n}`)).match).sort().map((n) => `\`${n.slice(0, -5)}\``)),
    dsp_rate_ks: String(dspRate / 1000), iq_mbps: String((dspRate * 4) / 1e6),
    audio_rate_khz: String(Number(pick(demo, /audio_rate: (\d+)/, 'the audio rate')[1]) / 1000),
    pilot_khz: String(pilot / 1000), stereo_khz: String((2 * pilot) / 1000), rds_khz: String((3 * pilot) / 1000),
    rds_bps: String(pilot / 16), deemph: deemphs.join(' or '),
    full_deviation_khz: String(Number(pick(demo, /deviation_hz \|\| (\d+)/, 'the full deviation')[1]) / 1000),
    audio_band_khz: pick(read(root, 'scripts/figures.mjs'), /^const AUDIO_BAND = (\d+)e3;/m, 'the audio band')[1],
    test_deviation_khz: String(test.deviation_hz / 1000), test_tone_hz: String(test.tone_hz), test_mhz: String(test.mhz),
    usb_id: `${vid}:${pid}`, usb_queue: String(queue),
    service_user: pick(unit, /^User=(\S+)$/m, 'the unit\'s user')[1], service_group: pick(unit, /^Group=(\S+)$/m, 'the unit\'s group')[1],
    env_file: pick(unit, /^EnvironmentFile=-?(\S+)$/m, 'the unit\'s environment file')[1],
    band_count: String(bandList(root).length), panel_count: String(panels(root).length),
    algoglyph_short: algoglyph.slice(0, 8), ci_jobs: jobs.map((side) => side.map((j) => `"${j}"`).join(' beside ')).join(', then '),
  };
  // the figures' parameters, the same numbers the text states
  v.gain = { lna: { max: v.lna_max, step: lna.step, value: lna.default },
    vga: { max: v.vga_max, step: vga.step, value: vga.default }, amp_db: amp,
    sources: { server: { rates, bandwidth }, usb: { rates: usbRates, filters, bandwidth: usbShare } },
    ffts, fft, rate, bins: Number(v.display_bins), listen, channel: dspRate };
  v.fm = { fs: dspRate, n: 2048, deviation: test.deviation_hz / 1000, tone: test.tone_hz, snr: 40,
    max_deviation: Number(v.full_deviation_khz), max_tone: Number(v.audio_band_khz) * 1000 };
  return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, typeof x === 'number' ? String(x) : x]));
}

/**
 * What a file says of itself first (`//!`, `//` or `#` lines), as one sentence for a reader who does not
 * read code: without what stands in brackets, and a long one only as far as it first explains itself; '' where the
 * file does not begin with one: the comment of a function (`///`), or one further down, says nothing of the file.
 */
export function headline(text) {
  const lines = text.replace(/^#!(?!\[).*\n/, '').trim().split('\n').map((l) => l.trim());
  const end = lines.findIndex((l) => !/^(?:\/\/(?!\/)|#(?!!?\[))/.test(l));
  const prose = lines.slice(0, end < 0 ? undefined : end).map((l) => l.replace(/^(\/\/!?|#)\s?/, '')).join(' ').replace(/\s+/g, ' ').replace(/^@ts-check /, '').replace(/\[(`[^`]+`)\]/g, '$1').trim();
  const first = (/^(.*?[.?!])(\s|$)/.exec(prose.replace(/ \([^()]*\)/g, '')) || [, prose])[1];
  if (first.length <= 170) return first;
  const ends = [...first.matchAll(/[:;,] /g)].map((m) => m.index).filter((i) => i < 170);
  const colon = first.indexOf(': ');
  return `${first.slice(0, colon > 30 && colon < 170 ? colon : ends[ends.length - 1] ?? first.lastIndexOf(' ', 169))}.`;
}

/** Who connects to what in each way of running waveglass (docs/guides/topology.json). */
export function topology(root) {
  const t = JSON.parse(read(root, `${GUIDES}/topology.json`));
  const ids = new Set(t.nodes.map((n) => n.id));
  const modes = new Set(t.modes.map((m) => m.id));
  for (const e of t.edges) {
    for (const end of [e.from, e.to]) if (!ids.has(end)) throw new Error(`${GUIDES}/topology.json: an edge from or to ${end}, which is no node`);
    for (const m of e.modes) if (!modes.has(m)) throw new Error(`${GUIDES}/topology.json: an edge in ${m}, which is no mode`);
    if (!e.protocol) throw new Error(`${GUIDES}/topology.json: the edge from ${e.from} to ${e.to} names no protocol`);
  }
  return t;
}

/** The panels a band's view may be made of (server/band.schema.json), each by the name it shows and what its file says of it. */
export function panels(root) {
  const schema = JSON.parse(read(root, 'server/band.schema.json'));
  return schema.properties.panels.items.enum.map((id) => {
    const text = read(root, `src/panels/${id}.js`);
    return { id, label: pick(text, /title: \(say\) => say\('([^']+)'\)/, `the title of src/panels/${id}.js`)[1], says: headline(text) };
  });
}

/**
 * How a radio's job goes from state to state: every case of the Lean proof
 * (native/server/tests/data/proven-jobs.jsonl) whose state has another name afterwards. The first
 * state of all is Off, and an event is named as native/server/jobs.rs names it.
 */
export function jobSteps(root) {
  const cases = read(root, 'native/server/tests/data/proven-jobs.jsonl').trim().split('\n').map((l) => JSON.parse(l)).filter(([kind]) => kind === 'job');
  const word = new Map([['Off', 'off'], ...cases.map(([, , , to, name]) => [to, name])]);
  const steps = new Map();
  for (const [, from, event, to] of cases) {
    const [a, b] = [word.get(from), word.get(to)];
    if (a !== b) steps.set(`${a}-${b}-${event}`, { from: a, to: b, event });
  }
  return { states: [...new Set(word.values())], steps: [...steps.values()] };
}

/** The bands as their scripts say (server/bands.json). */
export const bandList = (root) => JSON.parse(read(root, 'server/bands.json')).bands;

/** A table of README.md, the first under its `## heading`: its columns and rows, as Markdown. */
export function readmeTable(root, heading) {
  const readme = read(root, 'README.md');
  const at = readme.indexOf(`\n## ${heading}\n`);
  if (at < 0) throw new Error(`README.md has no section ${heading}`);
  // the first run of table lines: a section may hold more tables under its ### headings
  const [table] = /(?:^\|.*\n)+/m.exec(readme.slice(at).split(/\n## /)[1]) || [''];
  const rows = table.split('\n').filter(Boolean)
    .map((l) => l.slice(1, -1).split('|').map((c) => c.trim()));
  return { columns: rows[0], rows: rows.slice(2) };
}

/** The first ```sh block of a README.md section. */
export function readmeCode(root, heading) {
  const readme = read(root, 'README.md');
  const body = readme.slice(readme.indexOf(`\n## ${heading}\n`)).split(/\n## /)[1];
  return /```sh\n([\s\S]*?)```/.exec(body)[1];
}

/**
 * Where a guide's or an audience's link leads, as an anchor: an entity or a catalogue (through
 * ctx.link, the one link function), the page about a file of the repository, a page of the site, or the
 * web outside GitHub: a reader need not be a programmer. Anything else is an error naming `where`.
 * ctx: { r, link, href, esc, cls, root }; `from` is the page the link is on.
 */
export function resolveTarget(target, label, ctx, from, where) {
  const code = /^`[^`]+`$/.test(label);
  const text = code ? label.slice(1, -1) : label;
  const inner = code ? `<code>${ctx.esc(text)}</code>` : ctx.esc(text);
  const a = (url, html) => `<a class="${ctx.cls}" href="${ctx.esc(url)}">${html}</a>`;
  if (GITHUB.test(target)) throw new Error(`${where}: a link to ${target}: an article keeps its reader on this site`);
  if (/^https?:\/\//.test(target)) return a(target, inner);
  if (target.startsWith('file:')) {
    const f = target.slice(5);
    if (!existsSync(join(ctx.root, f))) throw new Error(`${where}: a link to ${f}, which is no file of the repository`);
    const at = ctx.r.place(f);
    if (!at) throw new Error(`${where}: a link to ${f}, which no page of the site is about: name the entity it belongs to`);
    return a(ctx.href(ctx.r, ctx.r.byKey.get(at.key).path, from) + at.hash, inner || `<code>${ctx.esc(f)}</code>`);
  }
  if (target.startsWith('site:')) return a(ctx.href(ctx.r, target.slice(5), from), inner);
  if (target.startsWith('catalogue:') && ctx.r.byKey.has(target.slice(10))) {
    return ctx.link(ctx.r, target.slice(10), from, { cls: ctx.cls, label: text });
  }
  if (ctx.r.byKey.has(target)) return ctx.link(ctx.r, target, from, { cls: ctx.cls, ...(text ? { label: text } : {}) });
  throw new Error(`${where}: a link to ${target}, which is no entity, catalogue, file, page of the site or web address`);
}
