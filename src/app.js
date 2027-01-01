// waveglass app: a software-defined radio in the browser. Flowbite Pro application shell, ECharts.
// Data comes from the waveglass server (live) or, where there is none, from the in-page simulator
// (demo); the page says which, everywhere.
(function () {
  'use strict';

  // Bands (centre, the mode to listen in, the channel step of that service) and the agent tools:
  // server/mcp.json, which the MCP server reads too, inlined at build.
  const SPEC = JSON.parse(document.getElementById('mcp-spec').textContent);
  const MODULATIONS = JSON.parse(document.getElementById('modulations-data').textContent); // algoglyph's, made and planned
  const BANDS = JSON.parse(document.getElementById('bands-data').textContent);
  const DEVICES = JSON.parse(document.getElementById('protocols-data').textContent);
  const RECORDS = JSON.parse(document.getElementById('drivers').textContent); // drivers/*.json by their names
  const PRESETS = BANDS.map(({ label, mhz, mode, step }) => ({ label, mhz, mode, step })); // as the MCP tool answers them
  // The DSP stages and the algoglyph plate of each (server/algoglyph-plates.json, inlined at build):
  // the sidebar's DSP chain is rendered from it, and the dsp_chain tool answers with it.
  const DSP_CHAIN = JSON.parse(document.getElementById('dsp-chain-spec').textContent);
  // Every entity of the site, each with its page (server/entities.json, scripts/routes.mjs).
  const ENTITIES = JSON.parse(document.getElementById('entities-spec').textContent);
  const ARRANGEMENTS = JSON.parse(document.getElementById('arrangements-spec').textContent);
  // What can be received here: the profiles the radio offers (src/profiles.js). Until one has
  // answered, and for the names of the bands, the shipped ones.
  const SHIPPED = JSON.parse(document.getElementById('profiles-spec').textContent).profiles;
  let kinds = window.WaveglassProfiles.of(SHIPPED);
  const presetKinds = kinds;
  // The national frequency plan, and a view for every band it names that no script describes
  const PLAN = JSON.parse(document.getElementById('plan-data').textContent);
  const PLANNED = window.WaveglassAllocations.views(PLAN, document.documentElement.lang, BANDS, kinds, DEVICES.protocols);
  const VIEWS = [...BANDS, ...PLANNED];
  const AIRCRAFT = DEVICES.protocols.find((p) => p.category === 'aircraft');
  const RADIOS = DEVICES.protocols.map((p) => p.radio); // the carriers the decoders read
  const RECENTRE = 300000; // a channel near the centre sits on the DC spike: move the centre away
  const rowsOf = window.WaveglassRows();
  const WATERFALL_ROWS = 24 * rowsOf.PER_S; // 24 s
  const REDUCED = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const $ = (id) => document.getElementById(id);
  // The reader's language (src/i18n.js): say() words this page's own texts, word() a name from its
  // data, heard() what the server or the receiver answered. An agent is answered in English.
  const { say, word, heard } = window.WaveglassI18n;
  const LANG = document.documentElement.lang;

  const state = {
    params: null, limits: null, frames: 0, last: null, paused: false, close: null, src: null,
    view: null, zoom: [0, 100], wfRows: 0, yMin: -100, yMax: -20, scale: null, texted: 0, maximized: false, demo: false, player: null, audio: null,
    fps: 0, signals: [], dial: 0, hand: false, looks: 0, step: 100000, squelch: 0, muted: false, sqOpen: true, snr: 0,
    waits: 0, aimed: {}, rxWhere: 'server', local: null, localBlocks: 0, perf: null, fellBack: null,
  };
  window.__sdr = state; // read by the end-to-end test

  const mhz = (hz) => (hz / 1e6).toFixed(3) + ' MHz';
  // A reading in the danger colour, or back in the heading's (the token that would win otherwise)
  const danger = (el, on) => { el.classList.toggle('text-fg-danger', on); el.classList.toggle('text-heading', !on); };
  // Status badges in Flowbite 4's semantic tokens: success, danger, warning and neutral
  const TONE = {
    green: 'border border-success-subtle bg-success-soft text-fg-success-strong',
    red: 'border border-danger-subtle bg-danger-soft text-fg-danger-strong',
    yellow: 'border border-warning-subtle bg-warning-soft text-fg-warning',
    gray: 'border border-default-medium bg-neutral-secondary-medium text-heading',
  };
  const span = (hz) => (hz / 1e6).toFixed(0) + ' MHz';
  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const mode = () => (state.params && state.params.mode) || 'wfm';
  const profile = (name = mode()) => kinds.get(name);
  // the page of a profile: its own, or that of the shipped one with the same receiver
  const modeEntity = (name = mode()) => ENTITIES.entities.find((e) => e.kind === 'mode' && e.facts.profile === presetKinds.get(presetKinds.has(name) ? name : kinds.kin(name)).id) || entity('mode', 'wfm');
  const guard = () => profile().presentation.dc_guard;
  function takeLimits(limits) {
    state.limits = limits;
    kinds = window.WaveglassProfiles.of(window.WaveglassProfiles.offered(limits, SHIPPED));
  }
  // The channel filter: the profile's range for it, none where it has no such filter, and its width: a gesture's
  // preview first, then a width on its way to the receiver, then the receiver's.
  const widthLimits = (m = mode()) => profile(m).parameters.width || null;
  const committedWidth = () => (pending && pending.width) || (state.params && (state.params.width || kinds.wide(state.params))) || (widthLimits() ? widthLimits().default : profile().presentation.occupied);
  const width = () => state.preview || committedWidth();
  // the channel's two edges on the dial, MHz; on a sideband one of them is the dial itself and does not move
  const sides = () => window.WaveglassProfiles.span(profile(), width());
  const channel = () => sides().map((hz) => (state.dial + hz) / 1e6);
  const khz = (hz) => (hz / 1e3).toFixed(hz % 1000 ? 1 : 0) + ' kHz';
  const { snap, next, origin } = window.WaveglassStations;
  const typed = window.WaveglassTyped;

  // ---- sources: the live server, or the in-page simulator ----------------------------------------
  // A radio host with WAVEGLASS_TOKEN set takes a tune only with it: kept in this browser, for this host.
  const TOKEN_KEY = 'waveglass.token';
  const board = window.WaveglassBoard.create({ storage: window.localStorage });
  const STATES = { 'no answer': say('no answer'), connecting: say('connecting'), 'in use': say('in use'), connected: say('connected'), reconnecting: say('reconnecting'), stopped: say('stopped'), available: say('available'), away: say('away'), paused: say('paused'), 'no device': say('no device') };
  window.WaveglassDevicesPage.said((w) => STATES[w], { remote: say('Over the internet') });
  /** A waveglass server as a source: this page's own, or with `base` one at another address. */
  function serverSource(base = '') {
    const at = (p) => (base ? `${base}/${p}` : bridges.path(p));
    const key = () => (base ? `${TOKEN_KEY}.${new URL(base).origin}` : bridges.key(TOKEN_KEY)); // with port 80 said or not
    const token = () => localStorage.getItem(key()) || '';
    async function api(path, { body, signal } = {}) {
      const res = await fetch(at(path), body ? {
        method: 'POST', headers: { 'Content-Type': 'application/json', ...(token() && { Authorization: `Bearer ${token()}` }) }, body: JSON.stringify(body),
      } : { cache: 'no-store', signal });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || res.statusText);
      return json;
    }
    return {
      simulated: false, address: base, id: base && `address:${base}`, token,
      keepToken(v) { if (v) localStorage.setItem(key(), v); else localStorage.removeItem(key()); },
      status: (signal) => api('api/status', { signal }),
      tune: (u) => api('api/tune', { body: u }),
      plan: (u) => api('api/plan', { body: u }),
      readings: (limit) => api(`api/readings?limit=${limit}`),
      connect(onFrame, onState) {
        const es = new EventSource(at(REDUCED ? 'api/stream' : 'api/stream?smooth=1'));
        es.onmessage = (ev) => onFrame(JSON.parse(ev.data));
        es.onerror = () => onState(say('reconnecting'));
        return () => es.close();
      },
      iq: () => new URL(at('api/iq'), location.href).href,
      // the server's receiver sends audio; or it sends the channel and this page's receiver,
      // algoglyph as wasm in a Worker, demodulates it (rx=browser)
      audioSource: () => (state.rxWhere === 'browser' ? browserReceiver() : at('api/audio')),
    };
  }
  // a radio at work for its job, and who took it over (src/taken.js)
  // what a link asked of a radio far away (src/offer.js)
  const offer = window.WaveglassOffer({ $, say, shown: (hz) => `${typed.shown(hz)} MHz`, ended(passed) { if (passed) taken.drop(); writeUrl(); },
    there: (ask) => cameTo(placeOf(ask)), arrived: (ask) => arrived(ask), again: (ask) => { if (!window.WaveglassTaken.atWork(state.refused)) offerLinked(placeOf(ask)); },
    go: async (ask) => await bringTo(ask) || (window.WaveglassTaken.atWork(state.refused) && 'asks') }); // the take-over card asks then
  /** The job the shown radio works for now, else null. */
  const jobNow = () => (works() ? state.job : null);
  const taken = window.WaveglassTaken({ $, harmless: (u) => frontEnd.harmless(u), say, word: (s) => word(s), ask: () => refreshStatus(), left: () => { if (offer.passed()) offer.end(); },
    async tune(u, hand = state.hand) {
      return offer.through(() => handed(hand, () => tune(u)));
    },
    async give() {
      if (locked()) { askKey(); return; }
      const { src } = state;
      const params = await src.tune({ give: true }).catch((e) => { teller('tune-error')(heard(e.message), true); $('tune-error').classList.remove('hidden'); });
      if (params && src === state.src) await refreshStatus();
    } });
  const works = () => window.WaveglassTaken.works(state.job);
  /** Does `work` with the receiver counted as picked by hand, or not; where it fails, that is as it was. */
  async function handed(hand, work) {
    const before = state.hand;
    state.hand = hand;
    let ok = false;
    try { ok = await work(); return ok; } finally {
      if (!ok) state.hand = before;
      paintModes();
      writeUrl();
    }
  }
  const live = serverSource();
  const selectRadio = window.WaveglassRadioChoice();
  let sourceVersion = 0; // two different bridges can share the same live source object
  // The radio this server reaches for the page, when it reaches several (src/bridges.js).
  const bridges = window.WaveglassBridges({ help: $('bridges'), say, word, shown: () => state.src === live, showing: () => onPage(), async onChange(picked) {
    if (state.src !== live && !picked) return true; // another radio plays on: this one is asked when it is chosen
    if (picked) { selectRadio(); await ready; }
    const answered = await take(live, { again: true });
    if (answered && picked) radios.close();
    return answered;
  }, onJob: (job) => scanView.show(state.src === live ? job : null) });
  const frontEnd = window.WaveglassFrontEnd({ box: $('front-end'), esc: (s) => esc(s), word: (s) => word(s), say, records: JSON.parse($('drivers').textContent), onSet: async (u) => { if (!(await tune(u))) fillForm(); } });
  const crystal = window.WaveglassCrystal.field({ $, say, async tune(ppm) { const ok = await tune({ ppm }); if (ok) refreshStatus(); return ok; } });
  const IQ_BLOCK = 20000; // 50 ms of the channel at 400 kS/s
  function browserReceiver() {
    return window.WaveglassDsp.receive(() => {
      const p = state.params;
      return { url: state.src.iq(), rate: state.limits.iq_rate, block: IQ_BLOCK,
        listen: p.listen, how: kinds.how(p) };
    }, (q, perf) => { sounds(); state.local = q; state.localBlocks += 1; state.perf = perf; paintReceiverCost(); },
    (note, perf) => { state.perf = perf; silent(heard(note)); paintReceiverCost(); });
  }
  // Where the receiver runs, and in this browser what it costs: its share of real time (above
  // 100 % the machine cannot keep up) and the network's IQ rate.
  function paintReceiverCost() {
    const p = state.perf;
    let text = state.demo || state.src.usb ? say('this browser') : state.src.remote ? say('the radio\'s own computer') : say('server');
    if (browserListening() && p) {
      // the rate is measured over a second: until then, it is not yet known
      text = `${say('this browser')} · ${(p.load * 100).toFixed(0)} % · ${p.bps ? (p.bps / 1e6).toFixed(2) : '…'} MB/s`;
      if (state.src.usb) text += ` ${say('from USB · {1} dropped', state.src.drops)}`;
      if (p.reconnects) text += ` · ${p.reconnects > 1 ? say('{1} reconnects', p.reconnects) : say('{1} reconnect', 1)}`;
    }
    $('rx-cost').textContent = text;
    danger($('rx-cost'), !!(p && browserListening() && p.load > 0.8));
  }
  const STILL_MS = 15000; // nothing more of a file for so long, and it is asked for again
  /** A file that came with this page. A line that drops for a moment is asked again; then it is said. A download may
   *  take as long as it needs while it moves: rhai.wasm has 4 MB, which a poor line brings in minutes. */
  async function partOf(file, waits = [300, 1500]) {
    const still = new AbortController();
    let timer = 0;
    const moves = () => { clearTimeout(timer); timer = setTimeout(() => still.abort(new Error(say('nothing came for {1} s', STILL_MS / 1000))), STILL_MS); };
    try {
      moves();
      const res = await fetch(file, { signal: still.signal });
      if (!res.ok) throw new Error(String(res.status));
      const [parts, reader] = [[], res.body.getReader()];
      for (let part = await reader.read(); !part.done; part = await reader.read()) { moves(); parts.push(part.value); }
      return await new Blob(parts).arrayBuffer();
    } catch (e) {
      if (!waits.length) throw new Error(say('a part of this page did not load ({1}: {2}): load the page again', file, e.message));
      await new Promise((r) => setTimeout(r, waits[0]));
      return partOf(file, waits.slice(1));
    } finally { clearTimeout(timer); }
  }
  let interpreter = null;
  window.WaveglassDsp.rules = () => {
    interpreter = interpreter || partOf('rhai.wasm').then((bytes) => WebAssembly.compile(bytes));
    interpreter.catch(() => { interpreter = null; });
    return interpreter;
  };
  // The registry of the radios of this page itself, loaded with the first of them.
  let own = null;
  const ownProfiles = () => {
    own = own || window.WaveglassProfiles.local({ storage: window.localStorage,
      wasm: () => partOf('profile.wasm'), rhai: () => partOf('rhai.wasm') }).then((all) => {
      mine = all;
      // the simulated radio and the one on USB offer it from now on
      all.onChange(({ authority, revision, profiles }) => { if (state.demo || state.src.usb) { takeLimits({ ...state.limits, registry: { authority, revision }, profiles }); paintReceivers(); } });
      return all;
    });
    own.catch(() => { own = null; }); // the next radio asks for it again
    return own;
  };
  async function demoSource() {
    const stations = JSON.parse($('stations').textContent).stations;
    return window.WaveglassDemo.createDemo(stations, DEVICES.protocols, await ownProfiles());
  }
  // The simulated radio of this page may come at once, late, or not at all, and no other radio waits for it. What is
  // known of it stands here once: `radio` when it has come, `said` what became of it until it is shown, `coming` while
  // it loads, `wish` the signal of whoever asked for the page's own radio last, `last` the tuning it begins with when it comes late.
  const sim = { radio: null, coming: null, said: '', wish: null, last: null };
  /** In its place until it is shown: the page has a radio of its own that answers every wish with what became of it. */
  const noRadio = (() => {
    const none = async () => { throw new Error(sim.said); };
    return { simulated: true, get unloaded() { return sim.said; }, status: none, tune: none, plan: none, audioSource: () => none,
      connect(_, ended) { ended(sim.said, true); return () => {}; } };
  })();
  /** What became of it, in the one place; the page and the list of radios say it anew where they said the state before. */
  function becomes(text) {
    const was = sim.said;
    sim.said = text;
    if (was && unheard === was) silent(text);
    if (state.src === noRadio) gear.send({ type: 'failed', id: idOf(noRadio), why: text });
  }
  /** Asks for it, or joins who has: the radio, or null when it did not come. It fails for everybody at once and can be asked for again. */
  function simulatedRadio() {
    if (sim.radio) return Promise.resolve(sim.radio);
    if (sim.coming) return sim.coming;
    becomes(say('The simulated radio of this page is still loading.'));
    sim.coming = demoSource().then((radio) => {
      sim.radio = radio;
      becomes(say('The simulated radio of this page has loaded. "Simulated radio" in the list of radios shows it.'));
      cameLate();
      return radio;
    }, (e) => {
      sim.coming = null;
      becomes(say('The simulated radio of this page did not start: {1}', heard(e.message)));
      return null;
    });
    return sim.coming;
  }
  /** It has come after the page went on without it: it is shown where nothing else is, or is on its way. */
  async function cameLate() {
    await ready;
    const asked = sim.wish && !sim.wish.aborted; // who asked for it shows it (takeSimulated)
    if (sim.radio && state.src === noRadio && !asked && !calling()) await showSimulated();
  }
  /** Whether a radio is on its way; a device that gives the page no band may be waited for as well. */
  const calling = () => gear.get().devices.some((d) => d.phase === 'opening' && d.can.includes(window.WaveglassGear.SPECTRUM));
  async function showSimulated() {
    if (state.home === noRadio) state.home = sim.radio;
    if (unheard === sim.said) sounds();
    if (!await take(sim.radio)) return false;
    const last = sim.last;
    sim.last = null;
    if (last) await tuneAsLast(last);
    return true;
  }
  /** Shows it for whoever asked, `chosen` being the signal of that choice, and says what it waits for. */
  async function takeSimulated(chosen) {
    const coming = simulatedRadio();
    if (!sim.radio) silent(sim.said);
    if (!await coming || chosen.aborted) return false;
    return showSimulated();
  }

  // ---- theme tokens -------------------------------------------------------------------------------
  function tokens() {
    const css = getComputedStyle(document.documentElement);
    const v = (n) => css.getPropertyValue(n).trim();
    const dark = document.documentElement.classList.contains('dark');
    return {
      ink: v('--viz-ink'), muted: v('--viz-muted'), grid: v('--viz-grid'),
      series: dark ? '#3987e5' : '#2a78d6', accent: dark ? '#d95926' : '#eb6834', listen: dark ? '#199e70' : '#1baf7a',
      ramp: window.WaveglassRamp.RAMPS[dark ? 'dark' : 'light'],
    };
  }

  // ---- the one door to ECharts --------------------------------------------------------------------
  const charts = {};
  function ecInit(id) {
    const chart = ecOn($(id), id);
    charts[id] = chart;
    return chart;
  }
  // A panel's chart: made with the panel, gone with it, its colours changed with the theme.
  const panelCharts = new Map();
  function panelChart(box, base) {
    const chart = ecOn(box, 'panel');
    for (const old of panelCharts.keys()) if (!old.isConnected) { echarts.getInstanceByDom(old).dispose(); panelCharts.delete(old); }
    panelCharts.set(box, () => chart.setOption(base()));
    chart.setOption(base());
    chart.__drawn = true;
    return chart;
  }
  function ecOn(box, id) {
    if (!box || box.offsetWidth === 0 || box.offsetParent === null) {
      throw new Error('ecInit: ' + id + ' is hidden or has no width'); // untested: a mistake in the page's own code; every chart is made in a box that shows
    }
    const chart = echarts.init(box, window.WaveglassTheme.chart, { renderer: 'canvas' });
    const setOption = chart.setOption.bind(chart);
    chart.setOption = (opt, ...rest) => setOption(Object.assign({
      // Live data: animation would lag the stream, so only the first draw animates.
      animation: !REDUCED && !chart.__drawn, animationDuration: 850, animationEasing: 'cubicOut',
      animationDurationUpdate: 0,
      aria: { enabled: true, label: { description: box.getAttribute('aria-label') } },
    }, opt), ...rest);
    new ResizeObserver(() => chart.resize()).observe(box);
    return chart;
  }

  // ---- URL state (merged, never rebuilt) ----------------------------------------------------------
  function readUrl() {
    const q = new URLSearchParams(location.search);
    const out = {};
    const num = (k) => parseFloat(q.get(k));
    if (q.has('f')) out.freq = Math.round(num('f') * 1e6);
    if (q.has('sr')) out.rate = Math.round(num('sr') * 1e6);
    if (q.has('fft')) out.fft = parseInt(q.get('fft'), 10);
    if (q.has('listen')) out.listen = Math.round(num('listen') * 1e6);
    if (q.has('de')) out.deemph = parseInt(q.get('de'), 10);
    if (q.has('hb')) out.blend = q.get('hb') === '1';
    if (q.has('st')) out.stereo = q.get('st') === '1';
    if (q.has('m')) out.mode = q.get('m');
    // the parameters a package brings: p.<name>, a number, a word or true/false
    const more = [...q].filter(([k]) => /^p\.[a-z_]+$/.test(k)).map(([k, v]) => [k.slice(2), /^(true|false|-?\d+)$/.test(v) ? JSON.parse(v) : v]);
    if (more.length) out.parameters = Object.fromEntries(more);
    if (q.has('bw')) out.width = Math.round(num('bw') * 1e3);
    return {
      tune: out, max: q.get('max') === '1', demo: q.get('demo') === '1', explain: q.get('explain') === '1', setup: q.get('setup') === '1',
      step: typed.step(q.get('step'), null),
      squelch: q.has('sq') ? parseInt(q.get('sq'), 10) : board.get('squelch'), // a link that says nothing of it leaves the reader's own
      hand: window.WaveglassAutoReceiver.picked(q), module: q.get('module') || '', remote: q.get('remote') || '',
      stood: !!(history.state && history.state.stood) || q.has('stood'), // the page wrote this address: it says where the radio stood, not what somebody asks
      bare: ![...q.keys()].some((k) => k !== 'lang'),
      rxWhere: q.get('rx') === 'browser' || (!q.has('f') && board.get('receiver') === 'browser') ? 'browser' : 'server',
    };
  }
  /** Said beside the dial now, and still after the tune a link brings. */
  function notice(text) {
    state.notice = text;
    shown(text);
  }
  /** A sentence over the page, whole, whatever the receiver gives and in every view: the place beside the volume
   *  is a word wide, and a band of devices has no volume. It stands until the next tune, or until `gone` says so. */
  function shown(text) {
    $('tune-error').textContent = text;
    $('tune-error').classList.remove('hidden');
  }
  const gone = (text) => { if ($('tune-error').textContent === text) $('tune-error').classList.add('hidden'); };
  const PASSING_MS = 10000; // an answer to one press, and the next press asks again
  let passing = 0;
  function brief(text) {
    clearTimeout(passing);
    shown(text);
    passing = setTimeout(() => gone(text), PASSING_MS);
  }
  let unheard = '';
  /** Why there is no sound, or another than was asked for: until there is. */
  function silent(text) { unheard = text; shown(text); }
  function sounds() { if (unheard) gone(unheard); unheard = ''; }
  const beyond = (band) => say('{1} lies at {2} MHz. This radio receives {3} to {4} MHz.', word(band.label), window.WaveglassBandList.range(band), ...state.limits.freq.map((hz) => hz / 1e6));
  let began = false; // a radio has answered
  let idle = 0;      // until it does, its controls go off after a moment
  /** Whether what needs a radio can be used. The language, the theme, the help and the choice of another radio need none. */
  function usable(on) {
    clearTimeout(idle);
    began = on;
    for (const el of document.querySelectorAll('[data-needs-radio]')) el.inert = !on;
  }
  /** The module a link names, if the page has it. */
  function namedBy({ module }) {
    const named = VIEWS.find((b) => b.id === module);
    if (module && !named) notice(say('This page has no module {1}: the frequency chooses the view.', module));
    return named;
  }
  /** What a link to this page's own radio leaves out, its module says: the module it names, else the one its frequency is in. */
  function fromModule(url) {
    const named = namedBy(url);
    if (named) state.module = named.id;
    const { tune: t } = url;
    if (!t.freq && t.listen && state.params) Object.assign(t, { ...listenUpdate(t.listen), ...t });
    if (named && !t.freq && !t.listen) { // else the frequency is what was asked for, reached from this centre
      const at = window.WaveglassBandList.opens(named, state.limits.freq);
      if (at) Object.assign(t, placed(at, named, t.rate)); else notice(beyond(named));
    }
    if (!t.freq) return;
    const band = named || window.WaveglassModules.resolve(VIEWS, { freq: t.freq, listen: t.listen, rate: t.rate || 0 }).band;
    t.entered = band || null;
    if (!band) return;
    if (!t.rate && named) t.rate = rateFor(band.rate);
    Object.assign(t, window.WaveglassCarrier.held(t, band, RADIOS, state.limits));
    t.entered = window.WaveglassModules.resolve(VIEWS, { freq: t.freq, listen: t.listen, rate: t.rate || 0 }).band || null; // a module named for another place brings none
    if (!t.mode) Object.assign(t, receiveIn(band));
    if (window.WaveglassAutoReceiver.next({ hand: url.hand, now: t.mode, band: heardAs(band) }, kinds)) {
      // the receiver of an old link was the radio's, picked by nobody: its width and step go with it
      url.step = band.step;
      for (const k of ['width', 'parameters']) delete t[k];
      Object.assign(t, receiveIn(band));
    }
    // the band's step is for the band's receiver: with another one, that one's own is taken (12.5 kHz in NFM at 98 MHz)
    if (!t.mode || kinds.get(t.mode).id === kinds.get(heardAs(band).mode).id) url.step = url.step || band.step;
  }
  /** What a link's receiver asks and this radio lacks is left out, and said once the rest is tuned; its width is kept within limits. */
  function fitReceiver(url) {
    const { tune: t } = url;
    const m = t.mode || (state.params && state.params.mode) || 'wfm';
    if (t.mode && !kinds.has(t.mode)) { // a link to a receiver nobody put in here: the rest of it is tuned
      state.lacking = t.mode;
      state.hand = false; // what this radio lacks was not picked on it: the band brings its own
      if (!url.step) setStep(profile((state.params && state.params.mode) || 'wfm').presentation.step); // the radio's own receiver goes on
      for (const k of ['mode', 'width', 'parameters']) delete t[k];
    }
    if ('width' in t) t.width = clampWidth(t.width, widthLimits(m)); // an old or edited link
    if (!t.width) delete t.width;
  }
  function writeUrl() {
    if (!began) return; // the link is still to be opened
    const q = new URLSearchParams(location.search);
    const p = state.params;
    if (p) {
      q.set('f', typed.shown(p.freq));
      q.set('sr', String(p.rate / 1e6));
      q.set('fft', String(p.fft));
      frontEnd.toUrl(q, p);
      if (p.listen) q.set('listen', (p.listen / 1e6).toFixed(6).replace(/0+$/, '').replace(/\.$/, '')); else q.delete('listen');
      q.set('m', p.mode);
      if (state.hand) q.set('hand', '1'); else q.delete('hand');
      for (const k of [...q.keys()]) if (k.startsWith('p.')) q.delete(k);
      for (const [k, v] of Object.entries(p.parameters || {})) if (!window.WaveglassProfiles.OLD.includes(k) && v !== profile().parameters[k]?.default) q.set(`p.${k}`, String(v));
      q.set('de', String(p.deemph));
      q.set('hb', p.blend === false ? '0' : '1');
      q.set('st', p.stereo === false ? '0' : '1');
      if (p.width) q.set('bw', String(p.width / 1e3)); else q.delete('bw');
    }
    q.set('step', String(state.step));
    if (state.module) q.set('module', state.module); else q.delete('module');
    // only where the level decides: a receiver's own squelch is one of its parameters, p.squelch. Off is said
    // too: who opens the link may have one.
    if (!(p && noiseSquelch()) && (state.squelch || q.has('f'))) q.set('sq', String(state.squelch)); else q.delete('sq');
    if (state.rxWhere === 'browser' && serverRadio()) q.set('rx', 'browser'); else q.delete('rx');
    if (state.src.remote) q.delete('demo');
    const far = remotes.wanted() || linked; // the one of the link is called a moment after the first address is written
    if (far) q.set('remote', far); else q.delete('remote');
    if (state.maximized) q.set('max', '1'); else q.delete('max');
    if (state.explain) q.set('explain', '1'); else q.delete('explain');
    if (setup.isOpen()) q.set('setup', '1'); else q.delete('setup');
    q.delete('stood');
    // what a link asked stays in the address until it is answered: loaded again or in the other language it asks again
    const ask = offer.open();
    const said = ask ? window.WaveglassOffer.address(q, ask) : q;
    history.replaceState({ stood: !ask }, '', location.pathname + '?' + said.toString() + location.hash);
    paintSwitch(said, !ask);
  }

  // The same radio in the other language, as it is tuned now: on the site its twin page, on a radio
  // host, which serves the one address, the page ?lang= asks for.
  const TWIN = $('lang-switch').getAttribute('href');
  function paintSwitch(q, stood) {
    const to = new URLSearchParams(q);
    if (stood && to.has('remote')) to.set('stood', '1'); else to.delete('stood');
    const site = location.pathname.endsWith('/app/');
    if (!site) { if ($('lang-switch').hreflang === 'en') to.delete('lang'); else to.set('lang', $('lang-switch').hreflang); }
    $('lang-switch').href = `${site ? TWIN : ''}?${to}`;
  }

  // ---- tuning ---------------------------------------------------------------------------------------
  const locked = () => state.src?.remote && !state.src.mayTune;
  let requested = null;
  const verify = $('remote-key-form').querySelector('[type=submit]');
  function cancelRequest() {
    requested = null;
    verify.textContent = say('Verify');
    $('in-remote-key').value = '';
  }
  function askKey(hz, band) {
    cancelRequest();
    state.refused = 'tuning this radio needs its key';
    if (hz) {
      requested = { id: state.src.remote, hz, band };
      const target = (hz / 1e6).toLocaleString(LANG,
        { minimumFractionDigits: 3, maximumFractionDigits: 6 });
      verify.textContent = say('Verify and tune to {1} MHz', target);
    }
    $('tune-error').classList.add('hidden');
    remotes.focusCurrent();
    $('remote-key').open = true;
    radios.open();
    $('in-remote-key').focus({ preventScroll: true });
    $('remote-key-form').scrollIntoView({ block: 'nearest' }); // whole, with what stands under the field
    return false;
  }
  /** The radio refused a tune for want of its access token: the reader is brought to the field it goes into, as for a key. */
  function askToken() {
    $('token-form').classList.remove('hidden');
    radios.open();
    $('in-token').focus({ preventScroll: true });
    $('token-form').scrollIntoView({ block: 'nearest' });
  }
  $('btn-unlock').addEventListener('click', () => askKey(dropped, droppedBand));
  let latest = 0;
  let sending = 0;
  function supersede() {
    latest += 1;
    clearTimeout(pendingTimer);
    pending = null;
    return latest;
  }
  /** What a tune asks of the gain stages: by their list, or by the older flat fields. */
  const askedGains = (u) => ({ ...Object.fromEntries((state.limits.gains || []).filter((s) => s.id in u).map((s) => [s.id, u[s.id]])), ...u.gains });
  /** The tuning the radio is on its way to: the one in force, and over it every tune it has not answered. */
  const aim = () => ({ ...state.params, ...state.aimed });
  const gainsNow = () => ({ ...(state.params && frontEnd.values(state.params)), ...state.aimed.gains });
  const aimAt = (body) => { state.aimed = { ...state.aimed, ...body, gains: { ...state.aimed.gains, ...askedGains(body) } }; };
  /** What a band set on this radio and what stood before it: kept over a reload (src/board.js). */
  const radioKey = () => (state.src.remote ? `remote:${state.src.remote}` : state.src.usb ? 'usb' : state.src.simulated ? 'sim'
    : state.src.address ? `at:${state.src.address}` : bridges.key('server'));
  const gained = () => board.get('gained')[radioKey()] || null;
  function keepGain(kept) {
    if (JSON.stringify(kept) === JSON.stringify(gained())) return;
    const { [radioKey()]: old, ...others } = board.get('gained');
    board.set('gained', kept ? { ...others, [radioKey()]: kept } : others);
  }
  /** The radio said its tuning: nothing is on its way, and a gain somebody moved is no longer the band's. */
  function settled(params) {
    state.aimed = {};
    keepGain(window.WaveglassBandGain.standing(gained(), frontEnd.values(params)));
  }
  /** Tunes; `entered` is the band this tune comes into (null: none has the place), whose gain it brings, and
   *  `station` the memory it recalls. */
  async function tune(update) {
    if (locked()) {
      fillForm();
      return askKey();
    }
    if (update !== wanted) state.view = wanted = null;
    const given = update;
    if (pending) {
      const queued = { ...pending };
      if ('listen' in update || 'freq' in update || 'mode' in update) {
        delete queued.freq;
        delete queued.listen;
        delete queued.rate; // what a dial brought along to a band: its place is no longer asked for
        delete queued.entered;
        delete queued.station;
      }
      update = { ...queued, ...update };
    }
    const own = !('mode' in update || 'profile' in update) && ('listen' in update || 'freq' in update) ? receiverAt(update) : null;
    if (own || 'mode' in given || 'profile' in given) update = window.WaveglassAutoReceiver.over(update, given);
    const asked = update; // without the receiver of the band: asked again, the place says anew which it is
    if (own) update = { ...bring(own), ...update };
    const ticket = supersede();
    sending = ticket;
    const err = $('tune-error');
    state.refused = '';
    if ('mode' in update) state.preview = null;
    const prior = { aimed: state.aimed, kept: gained() };
    try {
      const before = state.params;
      const { __retried, entered, station, ...body } = update;
      // a band brings its gain to a radio at work only when the reader takes that over
      if (entered !== undefined && (update.take || !works())) withGain(body, entered);
      if (body.listen && before) {
        const from = aim();
        const { freq = from.freq, rate = from.rate, listen } = body;
        const [lo, hi] = (state.limits && state.limits.freq) || [1e6, 6e9];
        body.freq = window.WaveglassPan.placed({ freq, rate, listen, lo, hi });
      }
      aimAt(body);
      const reply = await state.src.tune(body);
      const params = window.WaveglassPan.accepted(latest, ticket, null, reply);
      if (!params) return false;
      err.classList.add('hidden');
      if (own) showStep(own.step);
      if (['freq', 'rate', 'listen', 'mode'].some((k) => k in body)) offer.moved(params, null); // by the reader
      adopt(params, before, true);
      if (state.lacking) { // said until the next tune
        sayLacking();
      } else if (state.notice) notice(state.notice);
      state.notice = state.lacking = '';
      if (station) sayUnpowered(station); // here, as a recall may come only after the radio was taken over from its job
      if (update.take) {
        if (entered) { state.opened = entered; state.module = ''; writeUrl(); paintOpen(); }
        await refreshStatus();
      }
      return true;
    } catch (e) {
      if (ticket !== latest) return false;
      // the radio did not take it, or its answer was lost: what does not stand is dropped when it says its tuning
      state.aimed = prior.aimed;
      keepGain(prior.kept || gained());
      if (/too many tunes/.test(e.message) && !update.__retried) {
        // The server takes a bounded number of tunes per second: wait a moment and send the latest.
        await new Promise((r) => setTimeout(r, 300));
        if (ticket !== latest) return false;
        return tune({ ...asked, __retried: true });
      }
      state.refused = e.message;
      state.lacking = ''; // it came with this tune, and the next one may have nothing to do with it
      if (!taken.refused(e.message, asked, state.hand)) {
        err.textContent = heard(e.message);
        err.classList.remove('hidden');
        if (e.message === 'tuning needs the bearer token' && state.src.token) askToken();
      }
      if (state.src.usb && state.params) await inForce(); // it may have taken a part, and is where it says
      if (state.params && !pending) { // show what is in force
        state.dial = state.params.listen || state.params.freq;
        renderDial();
        paintWidth();
        if (state.last) render(state.last, true);
      }
      return false;
    } finally {
      if (sending === ticket) sending = 0;
    }
  }
  /** The radio on this computer's USB is asked what it stands at after a tune failed or it stopped. */
  async function inForce() {
    const { src } = state;
    const { params, radio } = await src.status();
    if (src !== state.src) return;
    const moved = JSON.stringify(params) !== JSON.stringify(state.params);
    state.params = params;
    if (moved) fillForm(); else frontEnd.fill(params); // what was written of a tune refused whole stays, to be mended; its gains and switches are shown as they are
    if (!radio.streaming) $('honesty').textContent = frontEnd.text(params);
  }
  /** Where the simulated radio is, and whether its receiver was picked: a page opened without an address goes on there. */
  function keepPlace() {
    const p = state.params;
    if (state.demo && p) board.set('tuning', { freq: p.freq, rate: p.rate, listen: p.listen || 0, mode: p.mode, width: p.width, hand: state.hand });
  }
  // The tuning in force, whoever asked for it: this page (`own`), another viewer or an agent.
  function adopt(params, before, own = false) {
    state.params = params;
    settled(params);
    if (before) offer.moved(params, jobNow());
    const moved = !before || before.freq !== params.freq || before.rate !== params.rate;
    if (!before) { waterfall.clear(); initReview(); state.view = wanted = null; } // another radio; a retune slides the rows (src/waterfall.js)
    if (params.listen) state.dial = params.listen;
    else if (!state.dial || moved) state.dial = params.freq;
    keepPlace();
    fillForm();
    writeUrl();
    if (state.player) state.player.tuned(station(params));
    const { freq, listen } = before || params;
    heedSound({ own, moved: freq !== params.freq || listen !== params.listen, was: listen });
    if (state.player && before && before.mode !== params.mode) $('radio-state').textContent = say('playing {1}', profile().short);
  }
  // One radio is shared: when another viewer or an agent retunes it, this page follows. A tune of
  // its own on the way outranks what the status said before it. `configuration` is the number of the change
  // the frame named: it is known only when the status was read, for one that came meanwhile may be a later one.
  async function follow(configuration) {
    const asked = performance.now();
    if (sending || pending || state.following || asked - (state.followed || 0) < 250) return;
    state.following = true;
    state.followed = asked;
    const tunes = latest;
    const src = state.src;
    const s = await refreshStatus();
    state.following = false;
    if (s && s.limits.registry && s.limits.registry.revision !== state.limits.registry?.revision) { takeLimits(s.limits); paintReceivers(); }
    if (!s || src.usb || src !== state.src || tunes !== latest || pending || !state.params) return;
    const before = state.params;
    state.configuration = configuration;
    settled(s.params);
    if (Object.keys(s.params).every((k) => JSON.stringify(s.params[k]) === JSON.stringify(before[k]))) return;
    state.preview = null;
    showStep(s.params.mode !== before.mode ? profile(s.params.mode).presentation.step : state.step);
    // a receiver that is not the band's own was picked by somebody: theirs stays too, until Auto is pressed
    const theirs = s.params.mode !== before.mode && !works() && !!receiverAt({}, { hand: false, params: s.params });
    if (s.params.mode !== before.mode) state.hand = theirs;
    adopt(s.params, before);
    if (theirs && (!state.waits || soundComes())) sayTheirs(); // why there is no sound is said first
  }
  function sayTheirs() {
    notice(say('Another listener chose the receiver {1} for this radio. Auto goes back to the one for the frequency.', profile().short));
    state.notice = ''; // the next tune here answers it
  }
  /** A radio come to while somebody is on it: the receiver they picked stays. `s` was read before this page joined. */
  function heedOthers(s) {
    if (state.demo || !s) return false;
    const { band } = window.WaveglassModules.resolve(VIEWS, s.params, { named: state.module, opened: state.opened });
    if (!window.WaveglassAutoReceiver.theirs({ radio: s.radio, now: s.params.mode, band }, kinds)) return false;
    state.hand = true;
    return true;
  }
  // Arrow keys and the wheel can fire faster than the server takes tunes: keep the newest only.
  let pending = null;
  let pendingTimer = null;
  function tuneSoon(update) {
    if (locked()) { askKey(); return; }
    latest += 1;
    pending = Object.assign(pending || {}, update);
    clearTimeout(pendingTimer);
    pendingTimer = setTimeout(() => { const u = pending; pending = null; tune(u); }, 120);
  }

  // Where the centre must go so that `hz` is inside the band and off the DC spike.
  function listenUpdate(hz) {
    const p = aim();
    if (pending) { delete pending.rate; delete pending.entered; } // of a place the dial has left before the radio went there
    const centre = (pending && pending.freq) || p.freq;
    const [lo, hi] = (state.limits && state.limits.freq) || [1e6, 6e9];
    // a job at work keeps its centre: a channel it reaches is heard from there, on the radio's own spike too
    if (works() && Math.abs(hz - centre) <= window.WaveglassPan.reach(p.rate)) return { listen: hz };
    const freq = window.WaveglassPan.centred({ listen: hz, freq: centre, rate: p.rate, guard: guard(), beside: RECENTRE, lo, hi });
    const at = freq === centre ? { listen: hz } : { freq, listen: hz };
    const { band } = window.WaveglassModules.resolve(VIEWS, { freq, listen: hz, rate: p.rate }, { opened: state.opened });
    const to = window.WaveglassCarrier.held(at, band, RADIOS, { ...state.limits, now: { freq: centre, rate: p.rate } });
    const { band: here } = window.WaveglassModules.resolve(VIEWS, p, { opened: state.opened });
    // within a band the gain is the reader's; out of it, what a band set goes back even where a pan had left it
    const stays = (band && band.id) === (here && here.id) && !(gained() && !(band && band.gain));
    return stays ? to : { ...to, entered: band || null };
  }
  /** The tune with the gain of the band it goes to, or with the one that stood before another band's (src/band-gain.js). */
  function withGain(to, band) {
    const [stages, now] = [state.limits.gains || [], gainsNow()];
    // a shared radio: another page opened the band it stands in, and only that page knows what stood before
    const { band: here } = state.params ? window.WaveglassModules.resolve(VIEWS, aim(), { opened: state.opened }) : {};
    const before = gained() || window.WaveglassBandGain.found(here, stages, now);
    const { gains, kept } = window.WaveglassBandGain.change({ band, stages, now, kept: before, own: askedGains(to) });
    keepGain(kept);
    if (Object.keys(gains).length) to.gains = { ...gains, ...to.gains };
  }
  function setDial(hz, now) {
    const [lo, hi] = (state.limits && state.limits.freq) || [1e6, 6e9];
    hz = Math.max(lo + RECENTRE, Math.min(hi, Math.round(hz)));
    if (locked()) return Promise.resolve(askKey(hz));
    state.view = wanted = null;
    state.dial = hz;
    renderDial();
    const u = listenUpdate(hz);
    const [start, end] = state.zoom;
    const pos = 50 + 100 * (hz - (u.freq || state.params.freq)) / (u.rate || state.params.rate);
    if (end - start < 100 && (pos < start || pos > end)) {
      const from = Math.max(0, Math.min(100 - (end - start), pos - (end - start) / 2));
      charts['chart-spectrum'].dispatchAction({ type: 'dataZoom', start: from,
        end: from + (end - start) });
    }
    if (now) return tune(u);
    tuneSoon(u);
    return Promise.resolve(true);
  }

  // ---- moving along the band (src/pan.js) ------------------------------------------------------------
  // The view goes at once and the radio after it, a tune every PAN_MS at most: each one interrupts the
  // receiver, and a browser takes about three addresses a second.
  const PAN_MS = 350;
  let wanted = null; // the last tune a gesture asked for
  const radioFollows = window.WaveglassPan.paced(async (u) => {
    if (u !== wanted) return;
    const ok = await tune(u);
    if (u !== wanted) return;
    if (!ok) { state.view = wanted = null; if (state.last) render(state.last, true); }
  }, PAN_MS);
  function panBy(share) {
    const p = state.params;
    if (!p || !state.last || !state.limits) return;
    const { zoom, rest } = window.WaveglassPan.inZoom(state.zoom, share);
    if (zoom[0] !== state.zoom[0]) charts['chart-spectrum'].dispatchAction({ type: 'dataZoom', start: zoom[0], end: zoom[1] });
    if (Math.abs(rest) * p.rate < 1 || locked()) return;
    const [lo, hi] = state.limits.freq;
    const from = state.view === null ? p.freq : state.view;
    const to = window.WaveglassPan.along({ centre: from + rest * p.rate, rate: p.rate, listen: wanted ? wanted.listen : p.listen, lo, hi,
      step: state.step, from: gridFrom(), guard: state.limits.dc_spike ? guard() : 0, dir: rest });
    supersede();
    state.view = to.view;
    wanted = { freq: to.freq, listen: to.listen };
    if (to.listen) { state.dial = to.listen; renderDial(); }
    render(state.last, true);
    radioFollows.go(wanted);
  }
  // The gesture is over and the radio is there: the view is the radio's again.
  function settleView(frame) {
    if (state.view === null || panning.held() || radioFollows.busy()) return;
    if (frame.freq === state.params.freq) state.view = wanted = null;
  }

  // ---- the frequency display ----------------------------------------------------------------------
  function renderDial() {
    const hz = state.dial || 0;
    const mhzPart = Math.floor(hz / 1e6);
    const rest = String(hz % 1e6).padStart(6, '0');
    const digits = [];
    const intStr = String(mhzPart);
    for (let i = 0; i < intStr.length; i++) digits.push({ d: intStr[i], place: 6 + intStr.length - 1 - i });
    const html = digits.map((x) => `<span data-place="${x.place}" class="cursor-ns-resize hover:text-fg-brand">${x.d}</span>`).join('') +
      '<span class="text-body-subtle">' + (LANG === 'cs' ? ',' : '.') + '</span>' +
      rest.split('').map((d, i) => {
        const place = 5 - i;
        const small = place < 3 ? ' text-2xl sm:text-3xl text-body' : '';
        const gap = i === 3 ? '<span class="inline-block w-2"></span>' : '';
        return `${gap}<span data-place="${place}" class="cursor-ns-resize hover:text-fg-brand${small}">${d}</span>`;
      }).join('');
    const box = $('freq-display');
    const fine = $('precision').getAttribute('aria-pressed') === 'true';
    box.classList.toggle('whole-khz', !fine && hz % 1000 === 0);
    box.innerHTML = html;
    box.setAttribute('aria-valuetext', mhz(hz).replace('.000 ', ' '));
    box.setAttribute('aria-valuenow', String(hz));
    paintRemember();
  }
  function initDial() {
    const box = $('freq-display');
    $('precision').onclick = () => {
      const b = $('precision');
      b.setAttribute('aria-pressed', String(b.getAttribute('aria-pressed') !== 'true'));
      renderDial();
    };
    box.addEventListener('wheel', (ev) => {
      const d = ev.target.closest('[data-place]');
      ev.preventDefault();
      const dir = ev.deltaY < 0 ? 1 : -1;
      setDial(d ? state.dial + dir * 10 ** parseInt(d.dataset.place, 10) : stepped(dir));
    }, { passive: false });
    // A click on the upper half of a digit raises it, on the lower half lowers it.
    box.addEventListener('click', (ev) => {
      const d = ev.target.closest('[data-place]');
      if (!d) return;
      const r = d.getBoundingClientRect();
      const step = 10 ** parseInt(d.dataset.place, 10);
      setDial(state.dial + (ev.clientY < r.top + r.height / 2 ? step : -step));
    });
    box.addEventListener('keydown', (ev) => {
      if (ev.key === 'ArrowUp' || ev.key === 'ArrowDown') {
        ev.preventDefault();
        ev.stopPropagation();
        setDial(stepped(ev.key === 'ArrowUp' ? 1 : -1));
      }
    });
    $('tune-down').addEventListener('click', () => setDial(stepped(-1)));
    $('tune-up').addEventListener('click', () => setDial(stepped(1)));
    $('in-step').addEventListener('change', (e) => { state.step = parseInt(e.target.value, 10); writeUrl(); });
    $('goto-form').addEventListener('submit', (ev) => {
      ev.preventDefault();
      const hz = typed.frequency($('goto').value);
      if (hz) { setDial(hz, true); $('goto').value = ''; $('goto').blur(); return; }
      if (!$('goto').value.trim()) return;
      rail.show('tune'); // a name: the field of the bands knows it
      $('bands-find').value = $('goto').value.trim();
      paintBands();
      $('bands-find').focus();
      $('goto').value = '';
    });
  }

  // ---- mode -----------------------------------------------------------------------------------------
  const MODE_ON = ['bg-brand', 'text-white', 'border-brand'];
  const MODE_OFF = ['bg-neutral-primary-soft', 'text-heading', 'border-default-medium', 'hover:bg-neutral-tertiary-medium'];
  const kin = () => kinds.kin(mode());
  // The quick receivers in the order of their keys: those the page ships, then a radio's own.
  const quicks = () => [...presetKinds.quick, ...kinds.quick.filter((p) => !presetKinds.has(p.id))];
  /** A quick receiver by its button or its key: received with, or said why not. */
  const pressQuick = (name) => (kinds.has(name) ? pickMode(name) : sayLacking(name));
  /** The modulations in use where the dial is, by the knowledge base. */
  function usedHere() {
    if (!state.params) return [];
    const hz = state.dial || state.params.freq;
    const band = bandNow();
    const { modulated, carried, NEAR } = window.WaveglassAllocations;
    return window.WaveglassModulations.used(modulated(PLAN.known, hz, NEAR), PLAN.known.modulations, MODULATIONS.modulations, kinds, DEVICES.protocols, band ? band.mode : mode(), carried(PLAN.known, hz, NEAR));
  }
  // What this radio offers: the quick ones as buttons, every other in the list beside them.
  function paintReceivers() {
    $('mode-group').innerHTML = quicks().map((p, i) => {
      const has = kinds.has(p.id); // one this radio lacks stands there too: its program is older, and a press says so
      return `<button type="button" data-${has ? 'mode' : 'lacks'}="${esc(presetKinds.has(p.id) ? presetKinds.name(p.id) : kinds.name(p.id))}"${has ? '' : ' aria-disabled="true"'} title="${esc(word(p.label))} (${i + 1})${has ? '' : `: ${esc(say('the program of this radio is older'))}`}"
      class="inline-flex min-h-11 items-center justify-center px-3 text-xs font-medium border first:rounded-s-base last:rounded-e-base not-first:-ms-px focus:z-10 focus:ring-2 focus:ring-brand max-sm:flex-1 lg:min-h-8${has ? '' : ' border-dashed border-default-medium bg-neutral-primary-soft text-body'}">${esc(p.short)}</button>`;
    }).join('');
    $('in-profile').innerHTML = window.WaveglassModulations.menu(MODULATIONS.modulations, kinds, { esc, word, say }, DEVICES.protocols, usedHere());
    state.options = null;
    if (state.params) paintModes();
  }
  function paintModes() {
    const p = profile();
    for (const b of document.querySelectorAll('#mode-group [data-mode]')) {
      const on = b.dataset.mode === mode();
      b.setAttribute('aria-pressed', on ? 'true' : 'false');
      for (const c of MODE_ON) b.classList.toggle(c, on);
      for (const c of MODE_OFF) b.classList.toggle(c, !on);
    }
    $('btn-auto-receiver').setAttribute('aria-pressed', String(!state.hand));
    for (const c of MODE_ON) $('btn-auto-receiver').classList.toggle(c, !state.hand);
    for (const c of MODE_OFF) $('btn-auto-receiver').classList.toggle(c, state.hand);
    $('in-profile').value = kinds.others.includes(p) ? p.id : '';
    if (state.options !== p) { // another profile, or the same one installed anew
      state.options = p;
      $('profile-name').textContent = word(p.label);
      $('profile-about').textContent = word(p.about);
      $('profile-options').innerHTML = window.WaveglassProfiles.controls(p, { esc, word, say });
    }
    window.WaveglassProfiles.fill($('profile-options'), state.params);
    paintSquelch();
  }
  // A parameter as this radio takes it: a server older than profiles knows only the older names.
  const asParameter = (name, value) => (state.params.parameters ? { parameters: { [name]: value } } : { [name]: value });
  // The part of a tuning that chooses the receiver, where this radio has it; what it lacks is said, and it stays as it is.
  function known(name) {
    if (kinds.has(name)) return { mode: kinds.name(name) };
    state.lacking = name;
    return {};
  }
  // A band only looked at: a radio older than such a profile goes on with what it has, unsaid.
  // Where the band's own receiver is missing, one like it takes its place, and that is said.
  const standIn = (band) => (kinds.has(band.mode) ? null : window.WaveglassProfiles.stand(kinds, presetKinds, band.mode));
  /** The band as this radio receives it. */
  const heardAs = (band) => (band ? { ...band, ...standIn(band) } : null);
  function receiveIn(band) {
    const like = standIn(band);
    if (!like) return band.audible || kinds.has(band.mode) ? known(band.mode) : {};
    state.lacking = presetKinds.get(band.mode).short;
    return like;
  }
  /** Tunes this radio to a module: its middle, its width and its receiver. */
  async function tuneTo(band) {
    const at = window.WaveglassBandList.opens(band, state.limits.freq);
    const ok = await tune({ ...at, rate: rateFor(band.rate), ...receiveIn(band) });
    if (ok) setStep(band.step);
    return ok;
  }
  const heardWith = (band) => (kinds.hears(band.hear) ? band.hear : kinds.name(kinds.quick[0].id));
  /** Why a receiver is not taken: an older program lacks one the page ships, a package brings any other. */
  function sayLacking(name = state.lacking) {
    const err = $('tune-error');
    const old = window.WaveglassProfiles.missing(SHIPPED, kinds).find((p) => p.id === name || p.aliases.includes(name));
    err.textContent = old ? say('This radio\'s program is older than the receiver {1}: it goes on with {2}. Whoever runs the radio can update it.', old.short, profile().short)
      : say('This radio has no receiver {1}: it goes on with {2}. A package adds it (Receivers, under Audio).', name, profile().short);
    err.classList.remove('hidden');
  }
  /** The receiver of the band a tune goes to, when it is another one than runs now; null to stay. With the width
   *  where another one stands in for it. It only looks: `bring` is what a tune asks for, and says what is missing. */
  function receiverAt({ freq, listen, rate }, { hand, params: p } = { hand: state.hand, params: state.params }) {
    if (!p) return null;
    const to = { freq: freq ?? p.freq, rate: rate ?? p.rate };
    to.listen = listen ?? window.WaveglassPan.kept({ ...to, listen: p.listen });
    const { band } = window.WaveglassModules.resolve(VIEWS, to, { named: state.module, opened: state.opened });
    const next = window.WaveglassAutoReceiver.next({ hand, now: p.mode, band: heardAs(band) }, kinds);
    return next && { mode: next, step: band.step, band };
  }
  const bring = (own) => (own ? receiveIn(own.band) : {});
  const nothingToHear = () => window.WaveglassAutoReceiver.silent({ hand: state.hand, now: mode(), band: bandNow() }, kinds);
  /** The reader's own choice: it stays, wherever the dial goes, until Auto is pressed. */
  async function pickMode(m, step) {
    if (!kinds.has(m)) return false; // "more…" is no receiver
    const before = state.hand;
    state.hand = true;
    const ok = await setMode(m, step);
    state.hand = ok || before; // a receiver that was refused was not picked
    paintModes();
    keepPlace();
    writeUrl();
    return ok;
  }
  /** Takes the receiver of the band the radio is in, where it runs another one. */
  async function takeOwn() {
    const own = receiverAt({});
    if (own && await tune(bring(own))) setStep(own.step);
  }
  /** The receiver follows the frequency again, from here on. */
  async function autoReceiver() {
    if (locked()) return askKey();
    state.hand = false;
    await takeOwn();
    paintModes();
    keepPlace();
    writeUrl();
    return true;
  }
  async function setMode(m, step) {
    if (!kinds.has(m)) return false;
    // points need no Listen, only a place: the dial, where nothing is received yet
    const here = kinds.draws(m) && state.params && !state.params.listen ? listenUpdate(state.dial || state.params.freq) : {};
    const ok = await tune({ ...here, mode: kinds.name(m) }); // a radio older than profiles knows only the older name
    if (ok) setStep(step || profile().presentation.step);
    return ok;
  }
  /** The step of the arrows, and its name in the menu: a band may have one the menu lacks, as the 1.712 MHz of DAB. */
  function showStep(step) {
    state.step = step;
    const menu = $('in-step');
    if (step > 0 && ![...menu.options].some((o) => o.value === String(step))) {
      const label = step < 1e6 ? say('step {1} kHz', step / 1e3) : say('step {1} MHz', step / 1e6);
      menu.add(new Option(label, String(step)), [...menu.options].find((o) => Number(o.value) > step) || null);
    }
    menu.value = String(step);
  }
  /** The step of what is received: the band's own with the receiver it brings, else the receiver's. */
  const ownStep = () => {
    const band = heardAs(bandNow());
    return !state.hand && band && kinds.has(band.mode) && kinds.get(band.mode).id === profile().id ? band.step : profile().presentation.step;
  };
  function setStep(step) {
    showStep(step);
    writeUrl();
  }

  // ---- channel width: the range, the - and + keys and the spectrum's edges all come here ----------
  // `commit` false: a gesture in progress, shown but not sent (one tune per gesture, not per pixel).
  const clampWidth = (hz, m = widthLimits()) => (m ? Math.max(m.min, Math.min(m.max, Math.round(hz / m.step) * m.step)) : 0);
  function setWidth(hz, commit = true) {
    if (!widthLimits()) return;
    hz = clampWidth(hz);
    if (commit) {
      state.preview = null;
      if (hz !== committedWidth()) tuneSoon({ width: hz });
    } else state.preview = hz;
    paintWidth(hz);
    if (state.last) render(state.last, true);
  }
  function paintWidth(hz = width()) {
    const m = widthLimits();
    const r = $('in-width');
    r.disabled = $('btn-width-reset').disabled = !m;
    if (!m) { $('out-width').textContent = '–'; return; }
    r.min = String(m.min); r.max = String(m.max); r.step = String(m.step); r.value = String(hz);
    r.setAttribute('aria-valuetext', khz(hz));
    $('out-width').textContent = khz(hz);
    $('btn-width-reset').title = say('Back to {1}\'s default, {2}', profile().short, khz(m.default));
  }
  // A channel edge in the spectrum: a dashed line, and over it an invisible handle the pointer
  // takes hold of (an ECharts graphic: the library gives it the resize cursor and keeps the
  // spectrum from panning or tuning while it is dragged).
  const edge = (x) => ({ xAxis: x, lineStyle: { type: 'dashed', width: 1.5 }, label: { show: false } });
  const HANDLE = 12; // px, at most: two close edges share the room between them
  let grip = 0; // where in the handle the pointer took hold, px from its middle
  let handle = HANDLE;
  let widthHeld = 0; // the channel's width when the press took hold of an edge
  let edgeMoved = false; // this press has set the width, so its end is no click
  let edgesDrawn = '';
  function paintEdges(xs) {
    const chart = charts['chart-spectrum'];
    const px = (x, y) => chart.convertToPixel({ gridIndex: 0 }, [x, y]);
    const top = px(0, Math.round(state.yMax))[1];
    const bottom = px(0, Math.round(state.yMin))[1];
    const at = xs.map((x) => px(x, 0)[0]);
    handle = at.length ? Math.max(4, Math.min(HANDLE, at[1] - at[0])) : HANDLE;
    const drawn = [at, top, bottom, handle, profile().side].join();
    if (drawn === edgesDrawn) return; // ten frames a second: touch the graphic only when it moves
    edgesDrawn = drawn;
    chart.setOption({ graphic: [0, 1].map((i) => {
      const x = at.length ? at[i] : 0;
      return { id: `edge-${i}`, type: 'rect', x: x - handle / 2, y: top, z: 50, cursor: 'ew-resize',
        draggable: 'horizontal', ignore: !at.length || !widthLimits() || !sides()[i] || !chart.containPixel({ gridIndex: 0 }, [x, top + 1]),
        shape: { x: 0, y: 0, width: handle, height: bottom - top }, style: { fill: 'rgba(0,0,0,0)' },
        // the pointer, not the handle, decides: a redraw puts the handle back on the step
        ondragstart: (ev) => { grip = ev.offsetX - (ev.target.x + handle / 2); widthHeld = width(); },
        // each edge moves its own way: the left one past the dial only narrows the channel
        ondrag: (ev) => { setWidth(edgeWidth(chart, i, ev.offsetX - grip, top), false); edgeMoved ||= width() !== widthHeld; },
        ondragend: (ev) => { edgesDrawn = ''; setWidth(edgeWidth(chart, i, ev.offsetX - grip, top)); } };
    }) });
  }
  function edgeWidth(chart, i, x, y) {
    const hz = chart.convertFromPixel({ gridIndex: 0 }, [x, y])[0] * 1e6;
    return (profile().side ? 1 : 2) * Math.max(0, i ? hz - state.dial : state.dial - hz);
  }
  // Within a handle of an edge: a press there that moves drags the edge; one that does not is a click.
  function nearEdge(chart, ev) {
    if (chart !== charts['chart-spectrum'] || !state.dial) return false;
    return channel().some((x, i) => sides()[i] !== 0 &&
      Math.abs(chart.convertToPixel({ gridIndex: 0 }, [x, 0])[0] - ev.offsetX) <= handle / 2);
  }

  // ---- form -----------------------------------------------------------------------------------------
  function fillForm() {
    const p = state.params;
    $('in-freq').value = typed.shown(p.freq);
    $('in-rate').value = String(p.rate);
    $('in-fft').value = String(p.fft);
    frontEnd.fill(p);
    crystal.fill(p);
    paintWidth();
    $('plot-stats').title = mhz(p.freq) + ' · ' + span(p.rate);
    renderDial();
    paintModes();
    paintOpen();
    paintNow();
  }
  function paintOpen() {
    const here = bandNow();
    const id = here ? here.id : null;
    for (const b of $('bands-list').querySelectorAll('button[data-band]')) {
      const now = b.dataset.band === id;
      b.setAttribute('aria-pressed', String(now));
      if (!now) continue;
      const over = branchesOf(b);
      // the dial that comes into a band opens its branches; closed by hand, they stay closed until it leaves
      if (openBranch !== id && !$('bands-find').value.trim()) {
        const kept = board.get('branches');
        for (const d of over) if (kept[d.dataset.branch] !== false) d.open = true;
        if (over.every((d) => d.open) && b.offsetParent) b.scrollIntoView({ block: 'nearest' });
      }
    }
    if (openBranch !== id) {
      // a branch closed by hand was closed for this visit of the band only
      const kept = board.get('branches');
      if (openBranch !== null && Object.values(kept).includes(false)) board.set('branches', Object.fromEntries(Object.entries(kept).filter(([, open]) => open)));
      openBranch = id;
    }
  }
  // bands of the plan lie over each other: the one that was opened stays until the dial leaves it
  const moduleNow = () => {
    const found = window.WaveglassModules.resolve(VIEWS, state.params, { named: state.module, opened: state.opened });
    if (found.by !== 'opened') state.opened = null;
    return found;
  };
  const bandNow = () => moduleNow().band;
  // The tuning grid here: the step the reader chose, laid on the channels of the band.
  const gridFrom = (step = state.step) => origin((bandNow() || {}).plan, step);
  const onGrid = (hz) => snap(hz, state.step, gridFrom());
  const stepped = (dir, by = 1) => next(state.dial, state.step, gridFrom(), dir) + dir * (by - 1) * state.step;
  /** The way from the frequency to the view, as the steps under the band's name (src/band-path.js). */
  function paintPath() {
    const { band, by, name } = moduleNow();
    const other = !!band && band.audible && kinds.has(band.mode) && kinds.kin(mode()) !== kinds.name(band.mode) && profile().id !== profile(band.mode).id;
    path.paint({ hz: state.params.listen || state.dial || state.params.freq, by, name, band, receiver: profile().short, own: other ? profile(band.mode).short : '', hears: kinds.hears(mode()), draws: kinds.draws(mode()),
      decoders: band ? window.WaveglassModules.decoders(band, DEVICES.protocols).map((p) => p.label) : [],
      panels: bandView.band().panels.map((k) => window.WaveglassPanels[k].title(say)), open: window.WaveglassPanels[bandView.open()].title(say) });
  }
  // Outside every band the view is that of a band nobody described.
  /** A receiver of points brings their drawing: it stands before the band's own panels. */
  const viewed = (band) => (kinds.draws(mode()) ? { ...band, panels: ['constellation', ...band.panels.filter((k) => k !== 'constellation')] } : band);
  const elsewhere = () => window.WaveglassBands.complete('', { label: say('Outside the bands'), mhz: state.params.freq / 1e6, mode: mode(), step: state.step, panels: ['activity', 'log', 'density'] }, kinds);
  // The choices the source allows: another source (a radio over USB) allows others.
  // A band's span on this radio: its own, else the widest this radio has below it.
  const rateFor = (rate) => Math.max(...state.limits.rates.filter((r) => r <= rate), Math.min(...state.limits.rates));
  // Where a band opens, by a click or by a link: its devices are read there. A rate the link names is kept.
  const placed = (at, band, asked) => window.WaveglassCarrier.place(at, band, RADIOS,
    { ...state.limits, ...(asked ? { rates: [asked] } : {}), rate: asked || rateFor(band.rate) });
  function paintLimits(limits) {
    gear.send({ type: 'described', id: idOf(state.src), params: frontEnd.paint(limits) });
    crystal.paint(limits);
    $('in-rate').innerHTML = limits.rates.map((r) => `<option value="${Number(r)}">${r / 1e6} MHz</option>`).join('');
    $('in-fft').innerHTML = limits.ffts.map((n) => `<option value="${Number(n)}">${Number(n)}</option>`).join('');
    // another radio receives other bands
    paintBands();
  }
  const NO_RADIO = window.WaveglassBandList.NO;
  const AIR = '<svg class="w-3 h-3" fill="none" viewBox="0 0 24 24" aria-hidden="true"><path stroke="currentColor" stroke-linecap="round" stroke-width="2.5" d="M12 12v9M8.5 15.5a5 5 0 1 1 7 0M5.6 18.4a9 9 0 1 1 12.8 0"/></svg>';
  /** Every band there is, as a tree; with something to find, only what holds it, each branch open. */
  /** The receivers by the names the bands call them. */
  const bandModes = () => Object.fromEntries(VIEWS.map((b) => [b.mode, { label: (kinds.has(b.mode) ? kinds : presetKinds).get(b.mode).short }]));
  // Match a protocol as its receiver labels it, including names with hyphens omitted.
  // Search results stay in locale order. Enter can then prefer the dedicated receiver
  // over a broader allocation, without moving any branch or hiding the alternatives.
  const compact = (s) => s.normalize('NFD').replace(/[^a-zA-Z0-9]/g, '').toLowerCase();
  function bandTerms(band) {
    const ids = bandOf(band)?.relations.protocol || [];
    return [band.label, word(band.label), ...band.plan.map((c) => c.name),
      ...ids.map((id) => entity('protocol', id).title)];
  }
  function primaryBand(found, query) {
    const needle = compact(query);
    const mhz = Number(query.replace(',', '.'));
    const matches = BANDS.filter((band) => {
      if (!found.includes(band)) return false;
      const { from, to } = window.WaveglassBandList.edges(band);
      if (Number.isFinite(mhz)) return mhz * 1e6 >= from && mhz * 1e6 <= to;
      return bandTerms(band).some((term) => compact(term).startsWith(needle) ||
        term.split(/\s+/).some((token) => compact(token) === needle));
    });
    return matches.length === 1 ? matches[0] : found.length === 1 ? found[0] : null;
  }
  function paintBands() {
    const modes = bandModes();
    const { source, sum } = window.WaveglassBandTree;
    const index = source(PLAN, { lang: LANG, word, modes });
    const tree = window.WaveglassTree.create({ ...index, words: (band) => {
      const extra = bandTerms(band);
      return [...index.words(band), ...extra, ...extra.map(compact)];
    } }, { lang: LANG });
    const asked = $('bands-find').value.trim();
    const found = asked ? tree.search(VIEWS, asked) : VIEWS;
    const preferred = asked && primaryBand(found, asked);
    const suggestion = $('band-choice');
    suggestion.classList.toggle('hidden', !preferred);
    if (preferred) {
      suggestion.dataset.band = preferred.id;
      suggestion.textContent = word(preferred.label) + ' · ' +
        window.WaveglassBandList.brief(preferred) + ' MHz ↵';
    } else delete suggestion.dataset.band;
    const now = new Set([...$('bands-list').querySelectorAll('details[open]')].map((d) => d.dataset.branch));
    if (asked) openBefore ??= now;
    const open = openBefore || now;
    if (!asked) openBefore = null;
    const kept = board.get('branches');
    const limits = state.limits.freq;
    $('bands-list').innerHTML = window.WaveglassTree.html(tree.branches(found), { esc, open: (id) => !!asked || open.has(id) || !!kept[id],
      row: (leaf, parent) => window.WaveglassBandList.rows([leaf.item], { say, word, esc, modes, limits, inset: true,
        named: leaf.label !== parent.label, page: (b) => (b.use ? '' : pageIcon(bandOf(b))) }),
      beside(branch) {
        branchBands.set(branch.id, branch.items);
        const { count, out, from, to } = sum(branch.items, limits);
        const none = out === count ? `<span title="${esc(say('This radio does not receive it'))}">${NO_RADIO}<span class="sr-only">${esc(say('out of range'))}</span></span>` : '';
        return `<span data-heard-in="${esc(branch.id)}" class="flex items-center gap-1 font-medium text-fg-brand" hidden></span>${none}<span title="${
          esc(say('Bands: {1}, between {2} and {3} MHz', count, from / 1e6, to / 1e6))}">${count}</span>`;
      } });
    $('bands-found').textContent = asked ? say('{1} of {2} bands', found.length, VIEWS.length) : '';
    openBranch = null;
    if (state.params) paintOpen(); // the limits come before the dial
  }
  /** The branches over a band's row. */
  const branchesOf = (el) => { const all = []; for (let d = el.closest('details'); d; d = d.parentElement.closest('details')) all.push(d); return all; };
  const branchBands = new Map(); // what hangs on each branch
  let openBefore = null; // the branches that stood open when a search began
  let openBranch = null; // the band whose branches the dial has opened
  /** A count of signals: `n` that may be somebody, and beside it the `k` left out of it because they look like
   *  interference. With a `sign` before it there is room for the numbers alone, and the word is for a screen reader. */
  function tally(el, n, k, sign = '') {
    if (el.dataset.n === `${n}+${k}`) return;
    el.dataset.n = `${n}+${k}`;
    const words = esc(say('+{1} interference?', k));
    el.innerHTML = `${sign}${n}${!k ? '' : sign ? `<span class="font-normal text-fg-warning"><span aria-hidden="true">+${k}</span><span class="sr-only">${words}</span></span>`
      : ` <span class="whitespace-nowrap font-normal text-fg-warning">${words}</span>`}`;
    el.title = [say('Signals in view: {1}', n), k ? say('Not counted: {1} lines that look like interference', k) : ''].filter(Boolean).join('. ');
  }
  /** The same count of a list of signals, and of all the lines there are: the list folds them, and the note names them all. */
  function tallyOf(el, signals, sign, k = lines.count()) { tally(el, lines.split(signals).air.length, k, sign); }
  /** How many signals stand in each band the radio looks at; nothing beside a band it does not see. */
  function paintHeard(frame) {
    const on = lines.split(state.signals).air;
    const bare = lines.marks();
    for (const el of $('pane-tune').querySelectorAll('[data-heard]')) {
      const n = window.WaveglassBandList.heard(VIEWS.find((b) => b.id === el.closest('[data-band]').dataset.band), on, frame) || 0;
      const k = window.WaveglassBandList.heard(VIEWS.find((b) => b.id === el.closest('[data-band]').dataset.band), bare, frame) || 0;
      tally(el, n, k);
      el.hidden = !n && !k;
    }
    for (const el of $('bands-list').querySelectorAll('[data-heard-in]')) {
      const n = window.WaveglassBandTree.heard(branchBands.get(el.dataset.heardIn), on, frame) || 0;
      const k = window.WaveglassBandTree.heard(branchBands.get(el.dataset.heardIn), bare, frame) || 0;
      tally(el, n, k, AIR); // the band's own row under it has the word
      el.hidden = !n && !k;
    }
  }
  /** The gain the antenna asks for (auto-gain.js), found on the band as it is tuned. */
  async function autoGain() {
    const { search, WAIT_MS } = window.WaveglassAutoGain;
    const tell = (text) => { $('auto-gain-state').textContent = text; };
    const src = state.src;
    let seen = 0;
    const read = async (at) => { // the next frame of this gain
      const end = Date.now() + WAIT_MS;
      const want = Object.entries(at);
      while (Date.now() < end && state.src === src) {
        const f = state.last;
        if (state.frames > seen && f.gain && want.every(([id, db]) => f.gain[id] === db)) {
          seen = state.frames;
          return { floor: f.floor, top: window.WaveglassSignals.level(f, f.freq - f.rate / 2, f.freq + f.rate / 2, state.limits.dc_spike) };
        }
        await new Promise((r) => setTimeout(r, 40));
      }
      return null;
    };
    $('btn-auto-gain').disabled = true;
    tell(say('Listening to the antenna…'));
    try {
      const got = await search(state.limits.gains, { set: (gains) => tune({ gains }), read,
        settle: (ms) => new Promise((r) => setTimeout(() => { seen = state.frames; r(); }, ms)) });
      const why = got && { noise: say('from here on the noise off the antenna is stronger than the radio\'s own'),
        strong: say('any more and the strongest signal would fill the converter'),
        most: say('all this radio has') }[got.why];
      tell(got ? say('{1}: {2}.', window.WaveglassFrontEnd.text(got.gains), why)
        : say('Not found: {1}.', state.refused ? heard(state.refused) : say('the radio sent no frame of that gain')));
    } finally {
      $('btn-auto-gain').disabled = false;
    }
  }
  /** Opens a band where it is received, with its receiver and its gain; `keep` leaves the gain as it is. */
  function openBand(band, keep) {
    const at = window.WaveglassBandList.opens(band, state.limits.freq);
    if (!at) {
      $('tune-error').textContent = beyond(band);
      $('tune-error').classList.remove('hidden');
      return false;
    }
    if (locked()) return askKey();
    setStep(band.step);
    const before = state.hand;
    state.hand = false; // a band is opened with what it is received with
    if (!band.audible) stopAudio(); // there is nothing to hear in it
    const to = placed(at, band);
    return tune({ ...to, ...receiveIn(band), ...(keep ? {} : { entered: band }) }).then((ok) => {
      if (ok) { state.opened = band; state.module = ''; writeUrl(); paintOpen(); }
      else if (state.refused) { state.hand = before; paintModes(); } // it was not opened: what was picked stays
      return ok;
    });
  }
  function buildForm(limits) {
    paintLimits(limits);
    $('bands-find').addEventListener('input', paintBands);
    $('bands-find').addEventListener('keydown', (ev) => {
      if (ev.key === 'Escape' && $('bands-find').value) { ev.preventDefault(); ev.stopPropagation(); $('bands-find').value = ''; paintBands(); }
      if (ev.key === 'Enter' && !ev.isComposing && $('band-choice').dataset.band) {
        ev.preventDefault();
        $('band-choice').click();
      }
    });
    // what a hand opened or closed is remembered; while something is searched for, nothing is
    $('bands-list').addEventListener('click', (ev) => {
      const branch = ev.target.closest('summary') && ev.target.closest('details');
      if (branch && !$('bands-find').value.trim()) board.set('branches', { ...board.get('branches'), [branch.dataset.branch]: !branch.open });
    });
    $('pane-tune').addEventListener('click', (ev) => {
      const b = ev.target.closest('button[data-band]');
      if (!b) return;
      openBand(VIEWS.find((x) => x.id === b.dataset.band));
    });
    $('btn-auto-gain').addEventListener('click', autoGain);
    $('tune-form').addEventListener('submit', (ev) => {
      ev.preventDefault();
      tune({
        freq: typed.frequency($('in-freq').value),
        rate: parseInt($('in-rate').value, 10), fft: parseInt($('in-fft').value, 10),
        ...frontEnd.read(),
      });
    });
    $('mode-group').addEventListener('click', (e) => { const b = e.target.closest('button'); if (b) pressQuick(b.dataset.mode || b.dataset.lacks); });
    $('btn-auto-receiver').addEventListener('click', () => (state.hand ? autoReceiver() : pickMode(mode(), state.step)));
    paintReceivers();
  }

  // ---- charts ---------------------------------------------------------------------------------------
  const WORDS_MS = 500; // how often a reading's words change
  const GRID = { left: 56, right: 40, outerBoundsMode: 'none' }; // both charts: the same frequency stands at the same place
  function spectrumBase() {
    const t = tokens();
    return {
      backgroundColor: 'transparent',
      grid: { ...GRID, top: 26, bottom: 24 },
      tooltip: { show: $('no-radio').classList.contains('hidden'), trigger: 'axis', axisPointer: { type: 'line' },
        formatter: (ps) => { const p = ps[0]; return p ? [`${p.value[0].toFixed(4)} MHz`, `${p.value[1].toFixed(1)} dBFS`, ...partsAt(p.value[0])].join('<br>') : ''; } },
      xAxis: { type: 'value', name: 'MHz', nameLocation: 'start', nameGap: 8, nameTextStyle: { color: t.muted, align: 'right', verticalAlign: 'top', padding: [6, 0, 0, 0] }, axisLabel: { color: t.muted,
        formatter: (v) => v.toFixed(2) }, axisLine: { lineStyle: { color: t.grid } }, splitLine: { lineStyle: { color: t.grid } } },
      yAxis: { type: 'value', name: 'dBFS', splitNumber: 4, axisLabel: { color: t.muted }, splitLine: { lineStyle: { color: t.grid } } },
      dataZoom: [{ type: 'inside', xAxisIndex: 0, zoomOnMouseWheel: 'ctrl', moveOnMouseWheel: false, moveOnMouseMove: false }],
      series: [
        { id: 'live', name: say('Power'), type: 'line', showSymbol: false, sampling: 'lttb', lineStyle: { width: 1.2, color: t.series },
          areaStyle: { color: t.series, opacity: 0.12, origin: 'start' }, data: [],
          markArea: { silent: true, itemStyle: { color: t.listen, opacity: 0.18 }, data: [] },
          markLine: { silent: true, symbol: 'none', data: [], lineStyle: { color: t.listen, width: 2 },
            label: { show: false } } },
        { id: 'hold', name: say('Peak hold'), type: 'line', showSymbol: false, lineStyle: { width: 1, color: t.accent, opacity: 0.6 }, data: [] },
        // where the noise stands along the band: what every level is measured from
        { id: 'floor', name: say('Noise floor'), type: 'line', silent: true, showSymbol: false, lineStyle: { width: 1.2, color: t.muted, type: 'dashed' }, data: [] },
        // the parts of the band as its plan names them (bands/<id>.rhai)
        { id: 'parts', type: 'line', silent: true, data: [], markArea: { silent: true, itemStyle: { color: t.muted, opacity: 0.05, borderColor: t.muted, borderWidth: 0.5, borderType: 'dotted' },
          label: { show: true, position: 'insideTopLeft', color: t.muted, fontSize: 11, width: 110, overflow: 'truncate' }, data: [] } },
        { id: 'peaks', name: say('Signals'), type: 'scatter', symbolSize: 9, itemStyle: { color: t.accent }, data: [], labelLayout: { hideOverlap: true },
          label: { show: true, position: 'top', distance: 6, color: t.ink, fontSize: 12, fontWeight: 600, formatter: (p) => p.data.name } },
      ],
    };
  }
  function waterfallBase() {
    const t = tokens();
    return {
      backgroundColor: 'transparent',
      grid: { ...GRID, top: 6, bottom: 2 },
      xAxis: { type: 'value', min: 0, max: 1, axisLabel: { show: false }, axisTick: { show: false },
        axisLine: { show: false }, splitLine: { show: false } },
      yAxis: { type: 'value', min: 0, max: WATERFALL_ROWS, interval: 5 * rowsOf.PER_S, inverse: true, axisLine: { show: false }, axisTick: { show: false }, splitLine: { show: false },
        // how long ago a row was heard
        axisLabel: { color: t.muted, showMaxLabel: false, formatter: (v) => (v ? `${v / rowsOf.PER_S} s` : '') } },
      series: [{ id: 'axis', type: 'line', data: [], silent: true,
        markLine: { silent: true, symbol: 'none', data: [], lineStyle: { color: t.listen, width: 1.5, type: 'dashed' }, label: { show: false } } }],
      graphic: [],
    };
  }
  const waterfall = window.WaveglassWaterfall({ rows: WATERFALL_ROWS, grid: GRID, ramp: () => tokens().ramp,
    chart: () => charts['chart-waterfall'], spectrum: () => charts['chart-spectrum'] });
  // The upper trace, waterfall and persistence plot share one horizontal window.
  const view = () => $('scope-view').value;
  const local = new Intl.NumberFormat(LANG, { maximumFractionDigits: 1 });
  const signed = (v) => (v > 0 ? '+' : '') + local.format(v);
  const frames = waterfall.history;
  let pinned = null;
  let reviewing = null;
  let analysisAt = 0;
  let priorView = 'waterfall';
  let previousDial = 0;
  const frequency = new Intl.NumberFormat(LANG, {
    minimumFractionDigits: 3, maximumFractionDigits: 6, useGrouping: false,
  });
  const dialText = (hz) => frequency.format(hz / 1e6) + ' MHz';
  let initialZoom = Number(new URLSearchParams(location.search).get('zoom'));
  const reference = () => pinned && pinned !== state.dial
    ? [{ xAxis: pinned / 1e6, lineStyle: { color: tokens().accent, type: 'dotted', width: 2 } }]
    : [];
  function readouts(frame) {
    const { level } = window.WaveglassSignals;
    const { dc_spike: spike } = state.limits;
    const [low, high] = sides(); // a sideband is measured on its own side
    const peak = level(frame, state.dial + low, state.dial + high, spike);
    const sorted = waterfall.levels(state.dial + low, state.dial + high, spike)
      .map(([, db]) => db).filter(Number.isFinite).sort((a, b) => a - b);
    const mid = Math.floor(sorted.length / 2);
    const median = (sorted[mid] + sorted[Math.ceil(sorted.length / 2) - 1]) / 2;
    const station = air.at(state.dial);
    const age = station && Date.now() - station.at * 1000;
    const broadcast = bandNow()?.card === 'station';
    $('rf-source').textContent = broadcast ? 'RDS' : say('Signals');
    if (broadcast) {
      $('rf-age').textContent = !station ? '–' : age < 15000 ? say('now') : window.WaveglassPanelKit.ago(age, say);
      $('rf-age').title = $('rf-age').dataset.n = '';
    } else tallyOf($('rf-age'), state.signals.filter((s) => s.live), ' ');
    $('rf-peak').textContent = peak === null ? '–' : local.format(peak) + ' dBFS';
    const under = window.WaveglassFloor.at(frame, state.dial);
    $('rf-floor').textContent = local.format(under) + ' dBFS';
    $('rf-signal').textContent = peak === null ? '–' : signed(peak - under) + ' dB';
    $('rf-median').textContent = sorted.length ? signed(median) + ' dB' : '–';
    const ref = pinned && level(frame, pinned + low, pinned + high, spike);
    const delta = ref !== null && peak !== null ? signed(peak - ref) + ' dB' : say('outside the band');
    $('plot-ref').textContent = pinned
      ? say('Reference {1}', dialText(pinned)) + ' · Δ ' + signed((state.dial - pinned) / 1000) +
        ' kHz · ' + delta : '';
    $('plot-info').classList.toggle('hidden', !pinned && view() === 'waterfall');
    $('plot-info').classList.toggle('flex', !!pinned || view() !== 'waterfall');
  }
  function analysis(force) {
    if (!frames.length || view() === 'waterfall') return;
    if (!force && performance.now() - analysisAt < 250) return;
    analysisAt = performance.now();
    const chart = charts['chart-analysis'];
    const t = tokens();
    const frame = frames.at(-1);
    const [left, right] = state.wfWindow;
    const time = view() === 'history';
    const min = Math.round(state.yMin);
    const max = Math.round(state.yMax);
    const axis = { type: 'value', splitNumber: 4, axisLabel: { color: t.muted },
      splitLine: { lineStyle: { color: t.grid } } };
    const seconds = Math.max(1, frame.t - frames[0].t);
    const line = (name, data, color) => ({ name, data, type: 'line', showSymbol: false,
      lineStyle: { width: 1.6, color, type: color === t.accent ? 'dashed' : 'solid' },
      itemStyle: { color } });
    const series = [];
    let graphic = [];
    if (time) {
      const track = (hz, color) => series.push(line(dialText(hz),
        waterfall.levels(...sides().map((off) => hz + off), state.limits.dc_spike), color));
      track(state.dial, t.series);
      if (pinned && pinned !== state.dial) track(pinned, t.accent);
      if (reviewing) series[0].markLine = { symbol: 'none', silent: true, label: { show: false },
        lineStyle: { color: t.ink }, data: [{ xAxis: reviewing.t - frame.t }] };
    } else {
      if (view() === 'density') {
        const image = waterfall.persistence(min, max);
        const w = chart.getWidth() - GRID.left - GRID.right;
        const h = Math.max(1, chart.getHeight() - 34);
        const x = (frame.freq - frame.rate / 2) / 1e6;
        const scale = w / (right - left);
        graphic = [{ type: 'group', silent: true, x: GRID.left, y: 12,
          clipPath: { type: 'rect', shape: { width: w, height: h } },
          children: [{ type: 'image', silent: true, z: -1, style: { image,
            x: (x - left) * scale, y: 0, width: frame.rate / 1e6 * scale, height: h } }] }];
        series.push(line(say('Persistence'), [], t.series));
      } else {
        const [high, mean] = waterfall.envelope();
        series.push(line(say('Maximum'), high, t.accent), line(say('Mean power'), mean, t.series));
      }
      series[0].markLine = { symbol: 'none', silent: true, label: { show: false },
        lineStyle: { color: t.listen }, data: [{ xAxis: state.dial / 1e6 }, ...reference()] };
    }
    const key = $('plot-key');
    const duration = ' · ' + local.format(frame.t - frames[0].t) + ' s';
    key.replaceChildren();
    for (const trace of series) {
      const swatch = document.createElement('span');
      swatch.className = 'inline-block align-middle w-5 border-t-2 me-1';
      swatch.style.borderColor = trace.lineStyle.color;
      swatch.style.borderTopStyle = trace.lineStyle.type;
      if (view() === 'density') swatch.style.cssText =
        'display:inline-block;width:4rem;height:.4rem;background:linear-gradient(to right,' +
        t.ramp.join(',') + ')';
      key.append(swatch, view() === 'density' ? say('Rare to frequent') : trace.name, '  ');
    }
    key.append((time ? 'dB' : view() === 'density' ? '' : 'dBFS') + duration);
    chart.setOption({ grid: { ...GRID, top: 12, bottom: 22 }, graphic, series,
      animation: false, tooltip: { trigger: 'axis', confine: true, valueFormatter: (v) =>
        local.format(v) + (time ? ' dB' : ' dBFS') },
      xAxis: { ...axis, min: time ? -seconds : left, max: time ? 0 : right,
        axisLabel: { color: t.muted, hideOverlap: true, formatter: (v) =>
          time ? local.format(v) + ' s' : v.toFixed(3) } },
      yAxis: { ...axis, min: time ? (v) => Math.floor(v.min - 1) : min,
        max: time ? (v) => Math.ceil(v.max + 1) : max, minInterval: 0.1,
        axisLabel: { color: t.muted, formatter: (v) => local.format(v) } },
    }, { notMerge: true });
  }
  function drawWaterfall(frame, force = false) {
    const s = charts['chart-spectrum'];
    const seen = (x) => s.convertFromPixel({ gridIndex: 0 }, [x, 40])[0];
    state.wfWindow = view() === 'waterfall'
      ? waterfall.draw(frame, state.dial, reference())
      : [seen(GRID.left), seen(s.getWidth() - GRID.right)];
    const [left, right] = state.wfWindow;
    const visible = (right - left) * 1e6;
    const spanText = visible < 1e6 ? local.format(visible / 1000) + ' kHz' :
      local.format(visible / 1e6) + ' MHz';
    const set = window.WaveglassPanelKit.set;
    set($('kpi-center'), dialText(state.dial));
    set($('kpi-span'), spanText);
    if (state.words || force) {
      const low = Math.round(frame.floor - 3);
      set($('fm-low'), String(low));
      set($('fm-high'), (low + waterfall.range) + ' dBFS');
      const ramp = $('fm-low').nextElementSibling;
      ramp.style.background = 'linear-gradient(to right,' + tokens().ramp.join(',') + ')';
    }
    analysis(force);
  }
  function showView() {
    const lower = view() !== 'waterfall';
    if (view() !== 'history') priorView = view();
    $('chart-waterfall').classList.toggle('hidden', lower);
    $('chart-analysis').classList.toggle('hidden', !lower);
    $('btn-detail').setAttribute('aria-pressed', String(view() === 'history'));
    $('plot-key').textContent = '';
    if (lower && !charts['chart-analysis']) {
      ecInit('chart-analysis').__drawn = true;
      clickToListen('chart-analysis');
    }
    charts[lower ? 'chart-analysis' : 'chart-waterfall'].resize();
    if (state.last) render(state.last, true);
  }
  function zoomBy(factor, anchor) {
    const [start, end] = state.zoom;
    const size = Math.min(100, Math.max(1, (end - start) / factor));
    const at = anchor ?? 0.5;
    let from = start + (end - start - size) * at;
    if (anchor === undefined && state.last) {
      const dial = 50 + (state.dial - state.last.freq) / state.last.rate * 100;
      if (dial >= start && dial <= end) from = dial - size / 2;
    }
    from = Math.min(100 - size, Math.max(0, from));
    charts['chart-spectrum'].dispatchAction({ type: 'dataZoom', start: from, end: from + size });
  }
  function plotControls() {
    $('jump-panels').onclick = () => {
      $('band-view').scrollIntoView({ block: 'start' });
      $('band-tabs').querySelector('[aria-selected=true]')?.focus({ preventScroll: true });
    };
    $('btn-bands').onclick = () => {
      rail.show('tune');
      const list = $('bands-list');
      ($('bands-find') || list.querySelector('button'))?.focus();
    };
    $('btn-expand-panel').onclick = () => {
      const wide = $('main-content').classList.toggle('panel-wide');
      $('btn-expand-panel').setAttribute('aria-pressed', String(wide));
    };
    $('scope-view').onchange = showView;
    $('btn-detail').onclick = () => {
      $('scope-view').value = view() === 'history' ? priorView : 'history';
      showView();
    };
    $('btn-pin').onclick = () => {
      pinned = pinned ? null : state.dial;
      $('btn-pin').setAttribute('aria-pressed', String(!!pinned));
      $('btn-pin').querySelector('span').textContent = pinned ? say('Unpin') : say('Pin');
      if (state.last) render(state.last, true);
    };
    for (const button of $('fm-zoom').children) {
      button.onclick = () => zoomBy(Number(button.dataset.scale) *
        (state.zoom[1] - state.zoom[0]) / 100);
    }
    $('zoom-in').onclick = () => zoomBy(2);
    $('zoom-out').onclick = () => zoomBy(0.5);
    $('zoom-fit').onclick = () => zoomBy(0);
    const move = (dir) => panBy(dir * (state.zoom[1] - state.zoom[0]) / 400);
    $('pan-back').onclick = () => move(-1);
    $('pan-forward').onclick = () => move(1);
    for (const id of ['chart-waterfall', 'chart-analysis']) {
      $(id).addEventListener('wheel', (ev) => {
        // The horizontal axis here is time. A wheel must never retune the receiver.
        if (id === 'chart-analysis' && view() === 'history') {
          ev.stopImmediatePropagation();
          return;
        }
        if (!ev.ctrlKey) return;
        ev.preventDefault();
        const rect = $(id).getBoundingClientRect();
        const part = (ev.clientX - rect.left - GRID.left) / (rect.width - GRID.left - GRID.right);
        zoomBy(ev.deltaY < 0 ? 1.25 : 0.8, Math.max(0, Math.min(1, part)));
      }, { passive: false, capture: true });
    }
    $('review-time').oninput = () => {
      reviewing = frames[Number($('review-time').value)];
      $('review-age').textContent = local.format(reviewing.t - frames.at(-1).t) + ' s';
      render(state.last, true);
    };
  }
  // A click anywhere in either chart listens there: to the signal under the pointer, else on the tuning step,
  // both as the picture stood when the press came down.
  const AIM_PX = 8;
  function clickToListen(id) {
    const chart = charts[id];
    $(id).addEventListener('pointerdown', () => { edgeMoved = false; }, { capture: true });
    window.WaveglassPan.presses($(id), (px, py) => {
      const time = id === 'chart-analysis' && view() === 'history';
      if (time || !chart.containPixel({ gridIndex: 0 }, [px, py])) return null;
      const [x] = chart.convertFromPixel({ gridIndex: 0 }, [px, py]);
      const near = Math.abs(chart.convertFromPixel({ gridIndex: 0 }, [px + AIM_PX, py])[0] - x) * 1e6;
      // a sideband has no carrier to aim at: the click itself says where it is, as finely as the dial goes
      const side = profile().side;
      const signals = side ? [] : (state.signals || []).filter((s) => s.live).map((s) => s.hz);
      return window.WaveglassPan.aimed({ hz: x * 1e6, near, signals, grid: side ? (at) => snap(at, Math.min(state.step, 100)) : onGrid });
    }, (hz) => {
      if (!edgeMoved && (hz !== state.dial || !state.params.listen)) setDial(hz, true);
    });
  }
  let panning = null;
  function initCharts() {
    ecInit('chart-spectrum').setOption(spectrumBase());
    ecInit('chart-waterfall').setOption(waterfallBase());
    waterfall.retheme();
    clickToListen('chart-spectrum');
    clickToListen('chart-waterfall');
    plotControls();
    charts['chart-spectrum'].on('datazoom', () => {
      const z = charts['chart-spectrum'].getOption().dataZoom[0];
      state.zoom = [z.start, z.end];
      const factor = 100 / (z.end - z.start);
      $('zoom-fit').textContent = local.format(factor) + '×';
      for (const button of $('fm-zoom').children) {
        const active = Math.abs(factor - Number(button.dataset.scale)) < 0.001;
        button.setAttribute('aria-pressed', String(active));
      }
      const params = new URLSearchParams(location.search);
      if (factor > 1 && Number.isFinite(factor)) params.set('zoom', String(+factor.toFixed(3)));
      else params.delete('zoom');
      history.replaceState(history.state, '', location.pathname + '?' + params + location.hash);
      paintSwitch(params, !offer.open());
      if (state.last) drawWaterfall(state.last, true);
    });
    const plot = () => charts['chart-spectrum'].getWidth() - GRID.left - GRID.right;
    panning = window.WaveglassPan.gestures({ surfaces: [$('chart-spectrum'), $('chart-waterfall'), $('chart-analysis')],
      onMove: (px) => panBy((px / plot()) * ((state.zoom[1] - state.zoom[0]) / 100)),
      grabbed: (ev) => (view() === 'history' && $('chart-analysis').contains(ev.target)) ||
        $('chart-spectrum').contains(ev.target) && nearEdge(charts['chart-spectrum'], { offsetX: ev.clientX - $('chart-spectrum').getBoundingClientRect().left }),
      scrolls: () => !state.maximized && document.scrollingElement.scrollHeight > window.innerHeight + 1 });
    for (const c of Object.values(charts)) c.__drawn = true;
  }
  function retheme() {
    if (!charts['chart-spectrum']) return; // they are made in the colours of the moment
    waterfall.retheme();
    charts['chart-spectrum'].setOption(spectrumBase(), { replaceMerge: [] });
    charts['chart-waterfall'].setOption(waterfallBase(), { replaceMerge: [] });
    for (const paint of panelCharts.values()) paint();
    if (state.last) render(state.last, true);
  }

  // ---- frames ---------------------------------------------------------------------------------------
  let hold = null;
  const partsAt = (mhzAt) => ((bandView.band() || {}).parts || []).filter((p) => p.from <= mhzAt && mhzAt <= p.to).map((p) => esc(word(p.name)));
  const partsIn = (low, high) => ((bandView.band() || {}).parts || []).filter((p) => p.from < high && p.to > low && !(p.from <= low && p.to >= high))
    .map((p) => {
      const [a, b] = [Math.max(low, p.from), Math.min(high, p.to)];
      const room = ((b - a) / (high - low)) * (charts['chart-spectrum'].getWidth() - GRID.left - GRID.right);
      const name = word(p.name);
      return [{ name: name.length * 6.5 < room ? name : '', xAxis: a }, { xAxis: b }]; // the tooltip names the narrow ones
    });
  function render(frame, force) {
    if (!charts['chart-waterfall']) return; // a frame may come before the charts are made; the next one draws
    if (reviewing && force) frame = reviewing;
    const n = frame.bins;
    const rows = force ? 0 : rowsOf.of(frame.t);
    const start = (frame.freq - frame.rate / 2) / 1e6;
    const centre = state.view === null ? frame.freq : state.view; // a gesture is ahead of the frames
    const left = (centre - frame.rate / 2) / 1e6;
    const step = frame.rate / n / 1e6;
    const pts = frame.db.map((v, i) => [start + step * (i + 0.5), v]);
    if (!hold || hold.length !== n || hold.freq !== frame.freq || hold.rate !== frame.rate) { hold = frame.db.slice(); hold.freq = frame.freq; hold.rate = frame.rate; }
    else if (!force) for (let i = 0; i < n; i++) hold[i] = Math.max(frame.db[i], hold[i] - 0.1 * rows);
    const top = Math.max(...frame.db);
    state.scale = window.WaveglassStations.scale(state.scale, frame.floor, top);
    [state.yMin, state.yMax] = state.scale;
    const t = tokens();
    const dial = state.dial / 1e6;
    const [low, high] = channel();
    const inBand = state.dial && Math.abs(state.dial - centre) < frame.rate / 2;
    charts['chart-spectrum'].setOption({
      xAxis: { min: left, max: left + frame.rate / 1e6 },
      yAxis: { min: Math.round(state.yMin), max: Math.round(state.yMax) },
      series: [
        { id: 'live', data: pts,
          markLine: { data: [...inBand ? [{ xAxis: dial }, edge(low), edge(high)] : [], ...reference()] },
          markArea: { data: inBand ? [[{ xAxis: low }, { xAxis: high }]] : [] } },
        { id: 'parts', markArea: { data: partsIn(left, left + frame.rate / 1e6) } },
        { id: 'hold', data: reviewing ? [] : hold.map((v, i) => [start + step * (i + 0.5), v]) },
        { id: 'floor', data: Array.from(window.WaveglassFloor.bins(frame), (v, i) => [start + step * (i + 0.5), v]) },
        { id: 'peaks', data: reviewing ? [] : state.signals.map((s) => ({ value: [s.at / 1e6, s.db], name: nameAt(s.hz), itemStyle: { opacity: s.live ? 1 : 0.4,
          ...s.hz === state.dial && { color: t.listen } } })) },
      ],
    });
    paintEdges(inBand ? [low, high] : []);
    if (!force) state.wfRows = waterfall.push(frame, rows);
    if (!force && !frame.between) waterfall.remember(frame);
    if (force || (!frame.between && (state.words || previousDial !== state.dial))) {
      readouts(frame);
      previousDial = state.dial;
    }
    drawWaterfall(frame, force);
    if (initialZoom > 1) {
      zoomBy(initialZoom);
      initialZoom = 0;
    }
  }

  // The S-meter: the strongest bin inside the channel, the radio's own spike at the centre left
  // out, against the noise floor at the dial.
  function meter(frame) {
    const bw = width();
    const read = profile().side ? window.WaveglassSignals.heard(frame, bw) : null;
    const level = read ? read.level : window.WaveglassSignals.level(frame, ...channel().map((x) => x * 1e6), state.limits.dc_spike);
    // with nothing tuned the dial stands on the centre, where the radio's own carrier is all there is
    const own = state.limits.dc_spike && !state.params.listen && bw < 4 * frame.rate / frame.bins;
    if (level === null || own) {
      $('smeter-text').textContent = own ? say('nothing tuned yet') : say('outside the band');
      $('smeter').setAttribute('aria-valuenow', '0');
      $('smeter-bar').style.width = '0%';
      state.snr = 0;
    } else {
      const snr = read ? read.snr : Math.max(0, level - window.WaveglassFloor.at(frame, state.dial));
      state.snr = snr;
      if (state.words) $('smeter-text').textContent = [hushed() ? `+${snr.toFixed(0)} dB` : say('+{1} dB · {2} dBFS', snr.toFixed(0), level.toFixed(0)), ...voiceSaid(frame.channel)].join(' · ');
      $('smeter-bar').style.width = Math.min(100, (snr / 50) * 100).toFixed(1) + '%';
      $('smeter').setAttribute('aria-valuenow', snr.toFixed(1));
    }
    $('fm-level').firstElementChild.style.width = $('smeter-bar').style.width;
    applySquelch();
  }
  /** What a voice receiver reads beside the level: its carrier's distance, how far it follows, the tone. */
  const voiceSaid = (ch) => (!ch ? [] : [ch.off != null && Math.abs(ch.off) >= 50 && say('carrier {1} Hz', signed(ch.off)),
    ch.moved ? say('follows {1} Hz', signed(ch.moved)) : null, ch.tone && say('tone {1} Hz', ch.tone.toFixed(1))].filter(Boolean));
  // One squelch, two rules: a voice receiver reads the noise above the voice, for everybody who hears this
  // radio; for the others this page goes by the signal's strength, for itself.
  const noiseSquelch = () => profile().parameters.squelch || null;
  const squelchNow = () => (noiseSquelch() ? (state.params.parameters || {}).squelch || 0 : state.squelch);
  /** Its own squelch keeps the receiver that plays silent. */
  const hushed = () => Boolean(state.player && noiseSquelch() && state.last?.channel?.open === false);
  function setSquelch(v, done) {
    if (!noiseSquelch()) { state.squelch = v; board.set('squelch', v); applySquelch(); writeUrl(); return; }
    $('out-squelch').textContent = v ? `${v} dB` : say('off');
    // refused, it stands where the radio has it; one that a newer choice overtook leaves that one be
    if (done) tune(asParameter('squelch', v)).then((taken) => { if (!taken && !sending) paintSquelch(); });
  }
  function paintSquelch() {
    const spec = noiseSquelch();
    const own = profile().rules || {};
    $('in-squelch').min = '0';
    $('in-squelch').max = String(spec ? spec.max : 40);
    $('in-squelch').value = String(squelchNow());
    $('out-squelch').textContent = squelchNow() ? `${squelchNow()} dB` : say('off');
    $('squelch-rule').textContent = own.squelch ? say('by a rule') : spec ? say('by noise') : say('by level');
    $('squelch-rule').parentElement.title = own.squelch ? say('This receiver decides by an expression of its own when you hear it.')
      : spec ? say('Opens when the signal quiets the noise above the voice by this much. The gain does not move it.') : say('Opens when the signal stands this far above the noise floor. It works in this page only.');
  }
  function applySquelch() {
    const spec = noiseSquelch();
    const here = state.last && state.last.channel;
    const open = spec ? !here || here.open !== false : !state.squelch || state.snr >= state.squelch;
    // the receiver itself is silent where its own squelch is shut
    state.sqOpen = spec ? true : open;
    const set = squelchNow();
    $('squelch-state').textContent = open ? say('open') : say('closed');
    const silent = hushed();
    $('squelch-said').hidden = silent;
    $('squelch-why').hidden = $('btn-unsquelch').hidden = !silent;
    if (document.activeElement !== $('in-squelch')) $('out-squelch').textContent = set ? set + ' dB' : say('off');
    const mark = $('squelch-mark');
    mark.classList.toggle('hidden', !!spec || !state.squelch);
    mark.style.left = Math.min(100, (state.squelch / 50) * 100) + '%';
    applyVolume();
  }
  function applyVolume() {
    if (!state.player) return;
    const v = state.muted || !state.sqOpen || state.seeking ? 0 : parseFloat($('in-volume').value);
    state.player.setVolume(v);
  }

  // The receiver's own reading of the audio: SNR, and where the high blend cuts the treble.
  // RDS programme types (EN 62106, the European table).
  const PTY = ['', say('News'), say('Current affairs'), say('Information'), say('Sport'), say('Education'), say('Drama'), say('Culture'),
    say('Science'), say('Varied'), say('Pop music'), say('Rock music'), say('Easy listening'), say('Light classical'), say('Serious classical'),
    say('Other music'), say('Weather'), say('Finance'), say('Children\'s'), say('Social affairs'), say('Religion'), say('Phone-in'), say('Travel'),
    say('Leisure'), say('Jazz'), say('Country'), say('National music'), say('Oldies'), say('Folk'), say('Documentary'), say('Alarm test'), say('Alarm')];
  // The receiver's readings as the page words them: the receiver row and the explain view's chain.
  const hasQuality = (ch) => !!(ch && typeof ch.snr === 'number');
  function qualityText(ch) {
    const pilot = ch.pilot || 0;
    const sep = ch.separation || 0;
    const rds = ch.rds || {};
    return {
      snr: `${ch.snr.toFixed(1)} dB`,
      cut: ch.cutoff >= 15000 ? say('full 15 kHz') : `${(ch.cutoff / 1e3).toFixed(1)} kHz`,
      pilot: pilot ? `${(pilot * 100).toFixed(1)} %` : say('none'),
      stereo: !pilot ? 'MONO' : sep >= 0.95 ? 'STEREO' : sep > 0.05 ? `STEREO ${Math.round(sep * 100)} %` : say('MONO (weak)'),
      on: !!(pilot && sep > 0.05),
      rds: rds.blocks
        ? say('{1} of {2}', rds.blocks - rds.block_errors, rds.blocks) + (rds.corrected ? ` (${say('{1} corrected', rds.corrected)})` : '') : say('none'),
    };
  }
  const genre = (pty) => (pty ? PTY[pty] || `PTY ${pty}` : '');
  // A station's name wherever the page shows one: what RDS said, else an invented station's own.
  const air = window.WaveglassStations.create();
  // Lines that look like interference, by their even row (src/interference.js). Everything a list shows is judged where
  // its strongest bin stands, not at the channel it is named by; so is the frequency on the dial.
  const lines = window.WaveglassInterference.create();
  const RASTERS = window.WaveglassInterference.plan(BANDS);
  function lineAt(x) {
    if (typeof x !== 'number') return lines.at(x.at);
    const signal = state.signals.find((s) => s.hz === x);
    return lines.at(signal || !state.last ? (signal || { at: x }).at : window.WaveglassActivity.strongest(state.last, x, (bandNow() || elsewhere()).width).at);
  }
  /** What a line is on the dial's card, whose badge already says what it looks like. */
  function lineBrief(n) {
    const apart = local.format(n.spacing / 1e3);
    return n.coarse ? say('Perhaps interference: one of {1} steady lines {2} kHz apart. Try a lower sample rate.', n.lines, apart)
      : say('One of {1} steady lines {2} kHz apart, without modulation', n.lines, apart);
  }
  /** What a line is, in few words for a row, and with its evidence where there is room. */
  const lineWords = (n) => (n.coarse ? say('cannot tell it from interference') : say('looks like interference'));
  function lineWhy(n) {
    const apart = local.format(n.spacing / 1e3);
    return n.coarse ? say('Cannot tell whether this is interference: one of {1} steady lines {2} kHz apart, and the display is too coarse to tell it from a channel. A lower sample rate shows more.', n.lines, apart)
      : say('Looks like interference: one of {1} steady lines {2} kHz apart, without modulation.', n.lines, apart);
  }
  function paintLines() {
    const left = lines.rows().some((r) => !r.coarse);
    const text = lines.rows().map((r) => (r.coarse ? say('{1} lines {2} kHz apart: the display is too coarse to tell whether they are interference.', r.at.length, local.format(r.spacing / 1e3))
      : say('{1} lines look like interference: steady, {2} kHz apart, without modulation.', r.at.length, local.format(r.spacing / 1e3))))
      .concat(left ? say('No count, scan or step to the next signal takes them in.') : []).join(' ');
    if ($('signals-lines').textContent !== text) $('signals-lines').textContent = text;
  }
  function nameAt(hz, m) {
    const s = air.at(hz);
    const e = s && s.name ? null : stationAt(hz, m);
    return (s && s.name) || (e ? word(e.title).split(',')[0] : '');
  }
  function paintNowPlaying(frame) {
    // a frame from before a retune says nothing about the frequency now on the dial
    const here = frame.listen === state.dial && frame.channel;
    const station = air.at(state.dial);
    bandView.dialCard({ dial: state.dial, name: nameAt(state.dial, mode()), station: profile().gives.includes('station') ? station : null, channel: here, line: lineAt(state.dial),
      playing: !!state.player && !!state.params.listen,
      quality: hasQuality(here) ? qualityText(here) : null });
    if (here && station) memories.learn(state.dial, mode(), station.name);
  }

  function honesty(frame) {
    const a = state.audio;
    const parts = [
      `RBW ${(frame.rbw / 1e3).toFixed(2)} kHz`, state.demo ? say('drawn by the demo') : say('{1} averages', frame.averages),
      window.WaveglassFrontEnd.text(frame.gain),
      say('floor {1} dBFS (uncalibrated)', frame.floor.toFixed(1)),
    ];
    if (frame.channel) parts.push(say('channel {1} dBFS in {2} kHz', frame.channel.db.toFixed(1), (frame.channel.bandwidth / 1e3).toFixed(1)));
    if (a && a.running) parts.push(say('audio {1} ms buffered · {2} underruns', (a.buffered * 1000).toFixed(0), a.underruns));
    if (state.words) $('honesty').textContent = parts.join(' · ');
    $('sim-badge').classList.toggle('hidden', !frame.simulated);
  }

  /** What a sound is of: another one of these is another station to the player (src/hush.js). */
  const station = (p) => [p.freq, p.rate, p.listen, p.mode].join();
  // A frame of the smooth stream between two looks: drawn, and nothing counts it.
  function drawBetween(frame) {
    const p = state.params;
    if (frame.freq === p.freq && frame.rate === p.rate && frame.freq === state.settled && !document.hidden) render(frame, false);
  }

  /** The simulated radio, chosen by hand, in the page's language: the server picks the page by it. */
  const demoLink = () => {
    const lang = new URLSearchParams(location.search).get('lang');
    return `?demo=1${lang ? `&lang=${encodeURIComponent(lang)}` : ''}`;
  };

  /** The notice that no radio answers. The curve under it is the last one heard, so it is not read out:
   * a tooltip over it would name a level nobody measures now. */
  function radioNotice(shown) {
    if ($('no-radio').classList.contains('hidden') !== shown) return;
    $('no-radio').classList.toggle('hidden', !shown);
    const chart = charts['chart-spectrum'];
    if (!chart) return; // it reads the notice when it is made
    chart.dispatchAction({ type: 'hideTip' });
    chart.setOption({ tooltip: { show: !shown } });
  }

  function onFrame(frame) {
    frame.devices = window.WaveglassAircraft.present(frame, DEVICES.protocols);
    if (frame.error) {
      const raw = String(frame.error).replace(/^\w+: /, ''); // without the kind of error before it
      const none = /^no (\w+) device matches$/.exec(raw); // the driver's words for an empty USB bus
      const why = none ? say('the computer with the server sees no {1}', none[1]) : heard(raw);
      gear.send({ type: 'lost', id: gear.get().current, why: say('error: {1}', why) }); // its stream is called again
      $('no-radio-why').textContent = why;
      $('no-radio-check').classList.toggle('hidden', /radio bridge/.test(raw)); // it is not at this server's computer
      $('no-radio-demo').href = demoLink();
      radioNotice(true);
      return;
    }
    radioNotice(false);
    if (!frame.between) {
      state.frames += 1;
      state.last = frame;
      if (state.player) state.player.heard(station(frame));
    }
    const now = performance.now();
    state.stamps = (state.stamps || []).filter((t) => now - t < 3000).concat(now);
    if (state.stamps.length > 1) {
      state.fps = (state.stamps.length - 1) / ((now - state.stamps[0]) / 1000);
    }
    gear.send({ type: 'opened', id: gear.get().current, note: frame.simulated ? say('streaming') : say('live') }); // the SIMULATED badge says the rest
    // the radio just came back and its status is on the way, or it answered before the charts were made
    if (!state.params || !charts['chart-spectrum']) return;
    // while this page demodulates, what it shows of the channel is its own receiver's reading
    if (browserListening() && state.local && state.local.listen === frame.listen) frame.channel = { bandwidth: state.params.width, ...state.local };
    if (frame.between) { drawBetween(frame); return; }
    air.hear(frame);
    if (survey) survey.see(frame);
    // numbers are read, not watched: they change twice a second, and at once on a new frequency
    const place = [frame.freq, frame.listen, !!frame.channel].join();
    state.words = place !== state.place || now - state.texted > WORDS_MS;
    if (state.words) { state.texted = now; state.place = place; }
    if (state.words) {
      $('kpi-floor').textContent = `${frame.floor.toFixed(0)} dBFS`;
      $('kpi-fps').textContent = (state.fps || 0).toFixed(0);
    }
    honesty(frame);
    const broke = (frame.rules && frame.rules.wrong) || (frame.channel && frame.channel.wrong);
    if ($('rules-wrong')) $('rules-wrong').textContent = broke ? say('The rule is not followed: {1}. The usual decision stands.', heard(broke)) : '';
    // the invented stations have pages; a real band's do not: links follow what is on the air
    if (frame.simulated !== state.airSim) { state.airSim = frame.simulated; memories.paint(); paintNow(); }
    if (state.explain) paintReadings();
    const p = state.params;
    // the radio counts its changes: one that no field of the frame shows is followed too
    const changed = frame.configuration !== undefined && frame.configuration !== state.configuration;
    if (p && (changed || ['freq', 'rate', 'listen', 'mode'].some((k) => frame[k] !== p[k]))) follow(frame.configuration);
    if (p && (frame.freq !== p.freq || frame.rate !== p.rate)) return;
    // a radio's buffers hold a last frame of the old frequency, named as the new one
    const settling = !frame.simulated && frame.freq !== state.settled;
    state.settled = frame.freq;
    if (settling) return;
    const { step, occupied } = profile().presentation;
    const grid = Math.max(state.step, 1000); // the peak of a voice wanders by more than a finer step
    state.signals = air.signals(frame, { step: grid, from: gridFrom(grid), occupied });
    lines.read(frame, { bands: RASTERS, step, occupied, named: (hz) => !!(air.at(hz) || {}).name });
    state.looks = lines.looks();
    if (state.words) paintLines();
    settleView(frame);
    render(frame, false);
    meter(frame);
    signalList.paint(state.signals, (window.WaveglassProfiles.tuned(profile(), state.signals, state.dial) || {}).hz, air.settled());
    paintHeard(frame);
    const band = bandNow() || elsewhere();
    bandView.show(viewed(band));
    const draws = kinds.draws(mode());
    if (draws && !state.drawn) bandView.go('constellation');
    state.drawn = draws;
    receiveQuietly();
    if (state.words) paintPath();
    bandView.frame(frame, state.signals, state.dial, air.settled());
    readingNotice.paint();
    scanView.paint(state.dial);
    if (state.words) { paintNowPlaying(frame); paintHearing(band); }
    tuner.frame({ band: bandNow() || nowhere(band), signals: lines.split(state.signals).air, channels: lines.split(bandView.activity.channels()).air, dial: state.dial, freq: frame.freq, rate: frame.rate, settled: air.settled() });
  }

  // What this radio has shown so far: null until its engine stands.
  let survey = null;
  window.WaveglassSurvey({ wasm: Uint8Array.from(atob($('survey-wasm').textContent), (c) => c.charCodeAt(0)), bands: BANDS }).then((s) => { survey = s; });

  // ---- the view of the band ---------------------------------------------------------------------------
  /** The records of the device that `id` reads a message of: itself alone, or all that name the same device. */
  const messagesOf = (id) => { const one = DEVICES.protocols.find((p) => p.id === id); return !one ? [] : one.device ? DEVICES.protocols.filter((p) => p.device === one.device) : [one]; };
  // A server may read protocols this page was not built with (one's own, native/server/protocols.rs): it is asked for
  // them once for each name the page does not know. Until it answers, such a device is shown by its name alone.
  const askedFor = new Set();
  async function learn(id) {
    if (askedFor.has(id) || state.src !== live) return;
    askedFor.add(id);
    const said = await fetch('api/protocols').then((r) => r.json()).catch(() => ({}));
    if (!said.kinds) return;
    Object.assign(DEVICES.kinds, said.kinds);
    DEVICES.protocols.push(...said.protocols.filter((p) => !DEVICES.protocols.some((q) => q.id === p.id)));
  }
  /** What the page knows of a protocol: its name and page, what it says, and the panel that draws it. */
  function protocolOf(id) {
    const [records, e] = [messagesOf(id), entity('protocol', id)];
    if (!records.length) learn(id);
    const fields = records.flatMap((p) => p.fields).filter((f) => f.name && !DEVICES.kinds[f.name].personal);
    const parts = records.flatMap((p) => p.panel || []);
    const range = (name) => { const f = fields.find((x) => x.name === name); return [f.min, f.max]; };
    return { known: records.length > 0, title: e ? e.title : records.length ? records[0].label : id, href: e ? pageOf(e) : '',
      says: [...new Set(fields.map((f) => f.name))], panel: parts.filter((p, i) => parts.findIndex((q) => q.show === p.show && q.of === p.of) === i), range };
  }
  // One for the page: a panel goes with its band, the reading of a file goes on.
  const reading = window.WaveglassReading({ recorded: async (file, said, how) => window.WaveglassDevices.recorded(await window.WaveglassDsp.module(), DEVICES.protocols, file, said, how) });
  const bandView = window.WaveglassBandView({ $, board, say, word, tools: { esc,
    saved: () => memories.load().filter((m) => m.mode === mode()).map((m) => m.hz),
    name: (hz) => nameAt(hz), genre, tokens, tones: TONE, lineAt, lineWords, lineWhy, lineBrief, split: lines.split, lineCount: lines.count, tally: (el, rows, whole) => tallyOf(el, rows, '', whole ? lines.count() : lines.among(rows)), listen: (hz) => setDial(onGrid(hz), true), receiver: () => profile(), chart: panelChart, survey: () => survey,
    aircraft: { sent: (band) => window.WaveglassModules.decoders(band, [AIRCRAFT]).length > 0, why: (frame) => window.WaveglassAircraft.why(frame, AIRCRAFT, state.limits, say),
      mend: () => openBand(bandView.band(), true) }, // the band whose panel says it
    heard, reading,
    kinds: DEVICES.kinds, protocol: protocolOf } });
  const readingNotice = window.WaveglassRecordingNotice({ root: $('recording-notice'), say, reading, go(id) {
      scanView.leave();
      if (!id) return bandView.go('devices');
      board.set('panels', { ...board.get('panels'), [id]: 'devices' }); // the tab that band opens with
      return openBand(VIEWS.find((b) => b.id === id)); // the scan has the radio: the page asks before it takes it
    },
    where() { const band = bandView.band(); return band && { open: bandView.open() === 'devices', can: band.panels.includes('devices'), band: word(band.label), id: band.id, moves: scanView.moves() }; } });
  // What a radio that scans has found, over its whole range; its server remembers it.
  const protocolPage = (id) => { const e = entity('protocol', id); return { title: e.title, href: pageOf(e) }; };
  // What a radio's job may be, and what this page knows of the receivers and devices a job names.
  const JOBS = { spec: JSON.parse($('jobs-data').textContent), sources: () => ({ profiles: SHIPPED, protocols: DEVICES.protocols.map(({ id }) => ({ id, title: protocolPage(id).title })) }) };
  const askLive = async (q) => { const res = await fetch(bridges.path(q), { cache: 'no-store' }); if (!res.ok) throw new Error(res.statusText); return res.json(); };
  const scanView = window.WaveglassScan({ $, say, word, heard,
    tools: { listen: (hz) => setDial(snap(hz, state.step), true),
      bandPage: (label) => { const b = BANDS.find((x) => x.label === label); const e = b && entity('band', b.id); return e ? pageOf(e) : ''; } },
    ask: askLive,
    jobs: window.WaveglassJobView({ $, say, word, heard, esc, ...JOBS, kinds: DEVICES.kinds, protocol: protocolPage, ask: askLive,
      server: () => setup.server, keyed: () => setup.keyed(), id: () => (state.src === live ? bridges.chosen() : ''), onKey: () => setup.open() }) });
  let early = null; // the interpreter of the reader's own modules, asked for as the page starts
  const bandEditor = window.WaveglassBandEditor({ $, say, scripts: { ...Object.fromEntries(PLANNED.map((b) => [b.id, window.WaveglassAllocations.script(b)])), ...JSON.parse($('band-scripts').textContent) }, schema: JSON.parse($('band-schema').textContent),
    wasm() { const bytes = early || partOf('rhai.wasm'); early = null; return bytes; }, kinds: () => kinds, lacks: (band) => window.WaveglassModules.lacks(band, DEVICES.protocols),
    start: () => ({ hz: state.dial || state.params.freq, mode: mode(), label: say('My module') }),
    onChange(id, band) {
      if (!band && state.module === id) state.module = '';
      if (!band && state.opened && state.opened.id === id) state.opened = null;
      if (band && !VIEWS.some((b) => b.id === id)) state.module = id; // a new one is shown at once
      putView(id, band);
      paintBands();
      if (state.params) writeUrl();
      if (state.last) bandView.show(viewed(bandNow() || elsewhere()));
    } });
  /** A module changed, added or, without one, taken away. One written here is asked first, so it wins a tie. */
  function putView(id, band) {
    const i = VIEWS.findIndex((b) => b.id === id);
    if (!band) { if (i >= 0) VIEWS.splice(i, 1); return; } // one that does not run stood nowhere
    if (i < 0) { VIEWS.unshift(band); return; }
    for (const k of ['kind', 'hear', 'start']) delete VIEWS[i][k]; // what the script no longer says
    Object.assign(VIEWS[i], band);
  }
  const editNow = () => { const b = bandNow(); if (b) bandEditor.open(b.id); else bandEditor.create(); };
  $('btn-band-edit').addEventListener('click', editNow);
  const path = window.WaveglassBandPath.create({ root: $('band-path'), about: $('band-about'), say, word, act: {
    frequency: () => { $('goto-form').classList.remove('hidden'); $('goto').focus(); },
    module() {
      if (!state.module) { editNow(); return; }
      state.module = '';
      writeUrl();
      paintOpen();
    },
    receiver: autoReceiver,
    decoder: () => bandView.go('devices'),
    view: () => bandView.go(),
  } });
  // before a link is read: it may name one of them
  const ownViews = async () => {
    if (!localStorage.getItem('waveglass.bands')) return;
    try {
      const broken = await bandEditor.own((id, band) => { putView(id, band); paintBands(); });
      if (broken) notice(say('Modules of yours that do not run: {1}. The button beside the band\'s name opens the editor, which says why.', broken));
    } catch (e) { notice(say('The interpreter did not load: {1}', heard(e.message))); }
  };
  // The receivers somebody added, where they belong: this page's server, or this browser.
  const added = () => kinds.list.filter((p) => p.origin && p.origin !== 'shipped');
  const onServer = window.WaveglassProfileEditor.onServer(async () => { const s = await refreshStatus(); if (s) { takeLimits(s.limits); paintReceivers(); } });
  let mine = null; // this browser's registry, once a radio of this page runs
  window.WaveglassProfileEditor({ $, say, word, heard, esc, start: $('profile-example').textContent.trim(), target: () => (state.src === live
    ? { where: say('For everybody who uses this server\'s radio.'), own: added, ...onServer }
    : state.src.remote || state.src.address ? { where: say('This radio stands elsewhere: who runs it adds its receivers.'), own: added, install: elsewhereOnly, remove: elsewhereOnly }
      : { where: say('Kept in this browser, for the simulated radio and one plugged into this computer.'), own: () => (mine ? mine.own() : []).map((p) => ({ ...p, label: kinds.has(p.id) ? kinds.get(p.id).label : p.id })),
        install: async (...a) => (await ownProfiles()).install(...a), remove: async (id) => (await ownProfiles()).remove(id) }) });
  async function elsewhereOnly() { throw new Error(say('This radio stands elsewhere: who runs it adds its receivers.')); }
  const signalList = window.WaveglassSignals({ list: $('signals-list'), tally: (all) => tallyOf($('signals-count'), all), genre, name: (hz) => nameAt(hz), line: (s) => { const n = lineAt(s); return n && { words: lineWords(n), why: lineWhy(n) }; },
    page: (hz) => pageIcon(stationAt(hz)), empty: say('No signal stands 8 dB above the noise floor in this band.'), reading: say('Reading the band…') });
  function stepSignal(dir) {
    const on = lines.split(state.signals).air;
    if (!on.length && lines.count()) brief(say('Nothing else to go to: {1} lines here look like interference', lines.count()));
    const next = window.WaveglassProfiles.following(profile(), on, state.dial, dir);
    if (next !== null) toSignal(next);
  }
  /** Tunes to what a signal's peak says. A sideband has to stand within some 100 Hz of its carrier, which no peak
   *  tells and a wide bin less so: the page says once that the rest is done by ear. */
  async function toSignal(hz) {
    const done = await setDial(hz, true);
    if (!done || !profile().side || state.byEar) return done;
    state.byEar = true;
    notice(say('A sideband has no carrier to be seen: this is near the voice. Tune by ear with the arrows, 100 Hz a step, until it sounds natural.'));
    return done;
  }

  // ---- memories: stations kept in this browser, recalled with their mode ---------------------------
  const memories = window.WaveglassMemories({ $, say, esc, label: (m) => profile(m).short, name: nameAt, page: (hz, m) => pageIcon(stationAt(hz, m)),
    onChange: () => paintRemember(), onRecall: (m) => recall(m) });
  function toggleRemember() {
    if (!state.dial) return;
    memories.toggle(asReceived());
  }
  /** The station on the dial with all its receiver is set to: what a memory holds and a recall brings back. */
  function asReceived() {
    const parameters = window.WaveglassMemories.keeps(profile().parameters, state.params.parameters || state.params, state.hand);
    return { hz: state.dial, mode: mode(), step: state.step, name: nameAt(state.dial, mode()), hand: state.hand, parameters, powers: frontEnd.powered(state.params) };
  }
  /** What a recall sets the receiver `name` to, as this radio is asked for it. `width` is what the band asks of one
   *  that stands in for its own. */
  function settingsOf(m, name, width) {
    if (!m.parameters || !kinds.has(name)) return width ? { width } : {}; // kept before settings were, or a receiver this radio lacks
    const all = window.WaveglassMemories.settings(profile(name).parameters, name === m.mode ? m.parameters : {});
    if (width) all.width = width;
    return state.params.parameters ? { parameters: all } : all;
  }
  // The receiver's settings hang on a button beside it. There is one set of controls: it moves here
  // while this is open and back to the Audio pane after, so nothing is drawn or held twice.
  const HOME = $('profile-options').parentElement;
  function openSettings(on) {
    const panel = $('receiver-settings');
    if (panel.classList.contains('hidden') !== on) return;
    panel.classList.toggle('hidden', !on);
    $('btn-settings').setAttribute('aria-expanded', String(on));
    $('settings-kept').textContent = '';
    if (on) $('settings-here').append($('profile-options')); else HOME.insertBefore($('profile-options'), $('btn-profiles'));
  }
  function initSettings() {
    const panel = $('receiver-settings');
    $('btn-settings').addEventListener('click', () => openSettings(panel.classList.contains('hidden')));
    $('btn-settings-close').addEventListener('click', () => { openSettings(false); $('btn-settings').focus(); });
    panel.addEventListener('keydown', (e) => { if (e.key === 'Escape') { e.stopPropagation(); openSettings(false); $('btn-settings').focus(); } });
    $('btn-settings-keep').addEventListener('click', () => {
      memories.keep(asReceived());
      $('settings-kept').textContent = say('Kept: {1} MHz with these settings, under Memories.', (state.dial / 1e6).toFixed(3));
    });
    $('btn-settings-reset').addEventListener('click', () => {
      const own = Object.fromEntries(Object.entries(profile().parameters).map(([k, p]) => [k, p.default]));
      tune(state.params.parameters ? { parameters: own } : own);
    });
  }
  function paintRemember() {
    const on = !!memories.find(state.dial, mode());
    const b = $('btn-remember');
    b.setAttribute('aria-pressed', on ? 'true' : 'false');
    b.title = on ? say('Forget this station (S)') : say('Keep this station in memories (S)');
  }
  // ---- seek, scan and presets ------------------------------------------------------------------------
  // Outside every band the view is made anew each frame; the scan keeps the one it began with.
  let outside = null;
  const nowhere = (band) => { if (!outside || outside.mode !== band.mode || outside.step !== band.step) outside = band; return outside; };
  const tuner = window.WaveglassTuner({ $, say, word, esc, seek: stepSignal, recall: (m) => recall(m),
    kept: (band) => memories.load().filter((m) => (window.WaveglassModules.resolve(VIEWS, { freq: m.hz, listen: m.hz, rate: band.rate }).band || {}).id === band.id)
      .map((m) => ({ ...m, name: nameAt(m.hz, m.mode) || m.name })),
    tune: (hz) => setDial(hz, true),
    retune: ({ freq, listen }) => { if (locked()) return askKey(listen); state.dial = listen; renderDial(); return tune({ freq, listen }); },
    hear: (band) => { if (band.audible && !state.player) startListening(); },
    onScan: (s) => { state.seeking = s.looking; applyVolume(); } });
  // A band says whether it can be heard. Where it cannot, its pulse stands in for the controls,
  // unless you ask for them or something still plays.
  const LISTEN = $('btn-play').title;
  const pulse = window.WaveglassPulse({ canvas: $('pulse'), tokens });
  function paintHearing(band) {
    const draws = kinds.draws(mode());
    const sound = !!state.waits || (!draws && (band.audible || !!state.player || state.hearAnyway === band.id)); // Stop ends the waiting, so it stays in reach
    $('hear-none').textContent = draws ? say('Points, not sound: see the constellation.') : say('Data, not sound.');
    if (state.silent !== draws) { state.silent = draws; paintPlay(); $('btn-play').title = draws ? say('This receiver gives points, and nothing to hear') : LISTEN; }
    for (const el of document.querySelectorAll('[data-hear]')) {
      const on = (el.dataset.hear === 'sound') === sound;
      el.classList.toggle('invisible', !on);
      el.inert = !on;
    }
    if (!sound) pulse.paint(bandView.activity.pulse());
  }
  $('btn-hear').addEventListener('click', () => { const band = bandNow(); state.hearAnyway = band.id; pickMode(kinds.hears(mode()) ? mode() : heardWith(band)); paintHearing(band); $('btn-play').focus(); });
  async function recall(m) {
    if (locked()) return askKey();
    const at = listenUpdate(m.hz);
    const own = receiverAt(at, { hand: false, params: { ...state.params, mode: m.mode } });
    const to = window.WaveglassMemories.recalled(m, own && own.mode);
    // a memory kept before steps were has none: its receiver's own
    if (to.mode !== m.mode) setStep(own.step);
    else setStep([...$('in-step').options].some((o) => o.value === String(m.step)) ? m.step : profile(m.mode).presentation.step);
    state.dial = m.hz;
    renderDial();
    const { width, ...receiver } = own && to.mode === own.mode ? bring(own) : known(to.mode);
    const before = state.hand;
    if (receiver.mode) state.hand = to.hand;
    const ok = await tune({ ...at, ...receiver, ...settingsOf(m, to.mode, width), station: m });
    if (!ok && state.refused) { // the receiver of a memory that was refused was not picked; a newer tune says its own
      state.hand = before;
      paintModes();
      writeUrl();
    }
    return ok;
  }
  // An empty field forgets it.
  function initToken() {
    $('in-token').value = live.token();
    $('token-form').addEventListener('submit', (ev) => {
      ev.preventDefault();
      const v = $('in-token').value.trim();
      state.src.keepToken(v);
      $('tune-error').classList.add('hidden');
      refreshStatus();
    });
  }
  // What the page remembers, as its board says it: the list is the contract's own.
  function initBoard() {
    const show = (v) => (Array.isArray(v) ? String(v.length) : v && typeof v === 'object' ? String(Object.keys(v).length) : v === null || v === '' ? '–' : String(v));
    const paint = () => { $('board-list').innerHTML = board.all().map((k) => `<div class="flex justify-between gap-4 py-2" data-key="${k.key}"><dt class="text-body">${esc(word(k.about))}</dt>
      <dd class="min-w-0 truncate font-medium text-heading">${k.kept ? esc(show(k.value)) : say('not yet')}</dd></div>`).join(''); };
    for (const k of board.all()) board.on(k.key, paint);
    $('board-forget').addEventListener('click', () => { board.forget(); paint(); });
    paint();
  }
  function initMemories() {
    memories.paint();
    $('btn-remember').addEventListener('click', toggleRemember);
    initSettings();
  }

  // ---- connection -----------------------------------------------------------------------------------
  // What the page knows of its devices is in one store, and every place that shows one reads the same
  // picture of it (src/gear/page.js). What happens here is told to it by name.
  const { gear } = window.WaveglassDevicesPage;
  /** The device a source is, in the list. */
  const idOf = (src) => src.id || (src.remote ? `remote:${src.remote}` : src.simulated ? 'home:sim' : bridges.several() ? `bridge:${bridges.chosen()}` : 'home:server');
  /** The page's source and the list's current device are one: the radio behind this server may be known by
   *  another name once its bridges are. */
  function onPage() {
    const id = idOf(state.src);
    const was = window.WaveglassGear.find(gear.get(), gear.get().current);
    if (was && was.id === id) return;
    gear.send({ type: 'open', id });
    gear.send({ type: 'show', id });
    if (!was) return;
    if (was.phase === 'on') gear.send({ type: 'opened', id, note: was.note });
    gear.send({ type: 'described', id, params: was.params });
    gear.send({ type: 'closed', id: was.id });
    paintRadios();
  }
  function connect() {
    if (state.close) state.close();
    const keeping = window.WaveglassKeepUp(onFrame); // a page slower than the stream passes frames over (src/keep-up.js)
    const close = state.src.connect(keeping.hear, (s, over) => {
      keeping.stop(); // a frame that waited would say after the loss that the radio is there
      if (gear.send({ type: over ? 'failed' : 'lost', id: gear.get().current, why: heard(s) }) && state.src.usb && state.params) inForce();
    });
    state.close = () => { keeping.stop(); close(); };
  }
  /** The slider over what was heard before the pause, at its end; without a history there is nothing to look back at. */
  function initReview() {
    reviewing = null;
    const review = state.paused && frames.length > 1;
    $('review').classList.toggle('hidden', !review);
    $('review').classList.toggle('flex', review);
    $('review-time').max = frames.length - 1;
    $('review-time').value = frames.length - 1;
    $('review-age').textContent = '0 s';
  }
  function pause() {
    state.paused = !state.paused;
    initReview();
    $('pause-icon').setAttribute('d', state.paused
      ? 'M6 4v16l14-8z' : 'M5 4h5v16H5zM14 4h5v16h-5z');
    $('pause-label').textContent = state.paused ? say('Resume') : say('Pause');
    if (!state.paused) connect();
    else if (state.close) { state.close(); state.close = null; } // none while the radio is still being opened: what opens it leaves it paused
    gear.send({ type: 'pause', on: state.paused });
  }

  // ---- audio ----------------------------------------------------------------------------------------
  function paintPlay() {
    const on = !!state.player || !!state.waits;
    $('btn-play').disabled = !state.waits && (starting || kinds.draws(mode()));
    $('play-label').textContent = on ? say('Stop') : say('Listen');
    $('play-icon').classList.toggle('hidden', on);
    $('stop-icon').classList.toggle('hidden', !on);
    $('btn-play').setAttribute('aria-pressed', on ? 'true' : 'false');
  }
  // ---- where the receiver runs: the server, or this browser ---------------------------------------
  // the server's channel demodulated here, or the radio on this computer's USB
  const serverRadio = () => !state.demo && !state.src.usb && !state.src.remote; // the only one that can send its channel here
  const browserListening = () => (!!state.src.usb || (serverRadio() && state.rxWhere === 'browser')) && (!!state.player || quiet.on);
  // A receiver of points runs without a player: at a server's radio by itself, in this page from here.
  const quiet = window.WaveglassUnheard((e) => {
    if (serverRadio()) { state.fellBack = e.message; setRxWhere('server'); }
    $('radio-state').textContent = say('the receiver stopped: {1}', heard(e.message));
  });
  function receiveQuietly() {
    const wanted = kinds.draws(mode()) && !!state.params.listen && !state.player && !state.src.remote && (!serverRadio() || state.rxWhere === 'browser');
    const src = state.src;
    const key = wanted ? src : null;
    if (key === null && quiet.on) { state.local = null; state.perf = null; }
    quiet.want(key, () => src.audioSource());
  }
  function paintRxWhere() {
    $('rx-where-row').classList.toggle('hidden', !serverRadio());
    $('rx-' + state.rxWhere).checked = true;
  }
  async function setRxWhere(where, restart = false) {
    state.rxWhere = where;
    board.set('receiver', where);
    if (where === 'browser') state.fellBack = null;
    paintRxWhere();
    writeUrl();
    refreshStatus();
    paintReceiverCost();
    // the listener hears the other receiver
    if (state.player || restart) { await stopAudio(); await startAudio(); }
  }
  async function fallBack(why) {
    state.fellBack = why;
    await setRxWhere('server', true);
    silent(say('back on the server\'s receiver: {1}', heard(why)));
  }
  /** What Listen tunes while nothing is chosen: on a radio far away its strongest signal, else the dial. */
  function firstStation() {
    const [best] = state.src.remote ? lines.split(state.signals).air.sort((a, b) => b.db - a.db) : [];
    return best ? window.WaveglassProfiles.dialFor(profile(), best) : state.dial || state.params.freq;
  }
  async function togglePlay() {
    if (state.waits) return giveUp();
    if (state.player) return stopAudio();
    return startListening();
  }
  async function startListening() {
    if (state.src === noRadio || !state.params || kinds.draws(mode())) return undefined; // no radio has answered yet, or there is nothing to hear
    if (!state.params.listen && !(await toSignal(firstStation()))) return undefined; // the refused tune said why
    return startAudio();
  }
  // ---- a shared radio that somebody else takes to where there is nothing to hear (src/listening-again.js) ----
  const hears = () => !!state.params.listen && !nothingToHear();
  const soundComes = () => window.WaveglassListeningAgain.comes({ waits: state.waits, now: state.params.listen, hears: hears() });
  /** What the tuning in force is to the sound, and to the wish for it that is kept in `state.waits`. */
  function heedSound({ own = false, moved = false, was = state.params.listen } = {}) {
    if (!state.player && !state.waits) return;
    const { listen: now, freq } = state.params;
    const { waits, act, told } = window.WaveglassListeningAgain.next({ waits: state.waits, plays: !!state.player, own, moved, was, now, hears: hears() });
    if (state.waits && !waits) giveUp();
    state.waits = waits;
    paintPlay();
    if (act === 'stop') stopAudio();
    const [at, awaited] = [now || freq, waits].map(typed.shown);
    if (told === 'gone') silent(say('The sound stopped because somebody else changed this radio: at {1} MHz there is nothing to hear now. It begins again when {2} MHz can be heard. Stop ends the waiting.', at, awaited));
    if (told === 'elsewhere') silent(say('This radio is at {1} MHz now and you listened to {2} MHz, so the sound does not begin by itself here. It begins when {2} MHz can be heard. Stop ends the waiting.', at, awaited));
    if (act === 'start') { sounds(); startAudio(true); }
  }
  /** The listener waits for the sound no more: they said so, or it cannot come. */
  function giveUp() {
    if (!state.waits) return;
    state.waits = 0;
    sounds();
    paintPlay();
    $('radio-state').textContent = say('stopped');
  }
  let starting = false;
  let stopping = null; // the player that is being let go of
  /** `goesOn`: nobody pressed Play, the sound comes back after a new connection. Then it is what the radio gives as it is. */
  async function startAudio(goesOn = false) {
    if (starting || state.player) return; // a key pressed again while the player is made: there is one
    if (!goesOn) giveUp(); // a press asks for what the radio gives now
    if (goesOn && nothingToHear()) return;
    if (locked() && nothingToHear()) { // to hear anything here the radio must be tuned, and Play is no request for that
      brief(heard('tuning this radio needs its key'));
      return;
    }
    const { src, waits } = state;
    // what was waited for may be given up, or gone again, while the player is made
    const still = () => !waits || (state.src === src && soundComes());
    starting = true;
    paintPlay();
    try {
      // what only looks at the band gives nothing to hear: the band says what to hear it with
      // a radio whose job is a station has that station's receiver: to hear it changes nothing
      const its = works() && state.job.kind === 'listen';
      if (!its && !locked() && !goesOn) await takeOwn(); // a radio left with another receiver than its band has
      if (!its && nothingToHear()) await pickMode(kinds.hears(mode()) ? mode() : heardWith(bandNow() || elsewhere()));
      await Promise.allSettled([stopping]);
      const player = await window.WaveglassAudio.createPlayer(state.src.audioSource(), playerSaid, { pressed: !goesOn, depth: delay.depth() });
      if (!still()) { stopping = player.stop(); return; }
      state.player = player;
      player.keep(delay.depth()); // it may have been chosen while the player was made
      $('audio-engine').textContent = state.player.stats.engine === 'worklet' ? 'AudioWorklet' : say('buffered');
      applyVolume();
      $('radio-state').textContent = say('playing {1}', profile().short);
      sounds();
      drawScope();
      state.waits = 0;
    } catch (e) {
      state.player = null;
      if (still()) {
        giveUp();
        silent(e.needsPress ? say('This browser starts sound only after a press. Press Listen.') : say('audio failed: {1}', heard(e.message)));
      }
    } finally {
      starting = false;
      paintPlay();
      clip.paint();
      if (waits) heedSound(); // the radio may have gone and come back meanwhile
    }
    if (state.player) playerSaid(state.player.stats); // its source may have failed while the player was still made
  }
  /** What the player says of itself. One whose source failed, or ended, plays no more, so it goes: the next press makes another. */
  function playerSaid(s) {
    state.audio = s;
    $('audio-latency').textContent = s.running ? (s.buffered * 1000).toFixed(0) + ' ms' : '–';
    $('audio-underruns').textContent = String(s.underruns || 0);
    if (s.running || state.player?.stats !== s) return;
    // the browser's receiver lost the server's channel for good: back to the server's
    if (s.error && state.rxWhere === 'browser' && serverRadio()) { fallBack(s.error); return; }
    stopAudio();
    silent(s.error ? say('audio stopped: {1}', heard(s.error)) : say('The sound ended: the server closed its stream. Press Listen to hear it again.'));
  }
  const REPAIR_MS = 5000;
  async function stopAudio() {
    if (!state.player) return;
    const pl = state.player;
    state.player = null;
    paintPlay();
    clip.finish();
    clip.paint();
    // the next block says whether a recording has its end, and a radio nobody listens to lets go of what it kept: the sound
    // goes on for as long as the recording needs it, unheard; what does not come by then the file says
    pl.setVolume(0);
    await (stopping = clip.settled(REPAIR_MS).then(() => pl.stop()));
    state.local = null;
    state.perf = null;
    paintReceiverCost();
    $('radio-state').textContent = state.waits ? say('waiting') : say('stopped');
  }
  const delay = window.WaveglassSoundDelay({ rows: document.querySelectorAll('input[name="sound-delay"]'), board, player: () => state.player });
  // ---- clips: record what you hear, in the format of your choice (src/clip.js) ---------------------
  const clip = window.WaveglassClip({ $, say, board, rate: window.WaveglassAudio.RATE, channels: window.WaveglassAudio.CHANNELS,
    player: () => state.player, facts: () => ({ freq: state.params.listen || state.dial, mode: mode(), label: profile().short }) });
  function toggleMute() {
    state.muted = !state.muted;
    $('btn-mute').setAttribute('aria-pressed', state.muted ? 'true' : 'false');
    $('vol-waves').style.display = state.muted ? 'none' : '';
    applyVolume();
  }
  // A small oscilloscope of what you hear, from the player's analyser.
  function drawScope() {
    const cv = $('scope');
    const ctx = cv.getContext('2d');
    const buf = new Float32Array(1024);
    const step = () => {
      if (!state.player) { ctx.clearRect(0, 0, cv.width, cv.height); return; }
      state.player.analyser.getFloatTimeDomainData(buf);
      cv.width = cv.clientWidth; cv.height = cv.clientHeight;
      ctx.strokeStyle = tokens().listen; ctx.lineWidth = 1.5; ctx.beginPath();
      for (let i = 0; i < buf.length; i++) {
        const x = (i / buf.length) * cv.width; const y = (0.5 - buf[i] * 0.9) * cv.height;
        if (i) ctx.lineTo(x, y); else ctx.moveTo(x, y);
      }
      ctx.stroke();
      let rms = 0; for (const v of buf) rms += v * v;
      state.audioRms = Math.sqrt(rms / buf.length);
      setTimeout(step, 50);
    };
    step();
  }
  function initRadio() {
    $('btn-play').addEventListener('click', togglePlay);
    $('btn-mute').addEventListener('click', toggleMute);
    $('in-volume').value = String(board.get('volume'));
    $('in-volume').addEventListener('input', () => { board.set('volume', parseFloat($('in-volume').value)); applyVolume(); });
    for (const r of document.querySelectorAll('input[name="rx-where"]')) r.addEventListener('change', () => setRxWhere(r.value));
    $('profile-options').addEventListener('change', (e) => tune(asParameter(e.target.dataset.parameter, window.WaveglassProfiles.valueOf(e.target))));
    $('in-profile').addEventListener('change', (e) => pickMode(e.target.value));
    // one tune per gesture: preview while the slider moves, send the width on release
    $('in-width').addEventListener('input', (e) => setWidth(parseInt(e.target.value, 10), false));
    $('in-width').addEventListener('change', (e) => setWidth(parseInt(e.target.value, 10)));
    $('btn-width-reset').addEventListener('click', () => setWidth(widthLimits().default));
    $('in-squelch').addEventListener('input', (e) => setSquelch(parseInt(e.target.value, 10), false));
    $('btn-unsquelch').addEventListener('click', () => { $('in-squelch').focus(); $('in-squelch').value = '0'; setSquelch(0, false); setSquelch(0, true); });
    $('in-squelch').addEventListener('change', (e) => setSquelch(parseInt(e.target.value, 10), true));
    $('signals-list').addEventListener('click', (ev) => {
      const b = ev.target.closest('button[data-listen]');
      const s = b && state.signals.find((x) => x.hz === Number(b.dataset.listen));
      if (b) toSignal(s ? window.WaveglassProfiles.dialFor(profile(), s) : Number(b.dataset.listen));
    });
  }

  // ---- keyboard: one table drives both the handler and the shortcuts dialog -------------------------
  // `early`: a key that works before a radio has answered, too
  const SHORTCUTS = [
    { keys: ['Space'], what: say('Listen or stop'), run: () => togglePlay() },
    { keys: ['←', '→'], what: say('Tune one step down or up'), match: (e) => e.key === 'ArrowLeft' || e.key === 'ArrowRight',
      run: (e) => setDial(stepped(e.key === 'ArrowRight' ? 1 : -1, e.shiftKey ? 10 : 1)) },
    { keys: ['Shift', '←/→'], what: say('Tune ten steps'), match: () => false },
    { keys: ['[', ']'], what: say('Previous or next signal'), match: (e) => e.key === '[' || e.key === ']', run: (e) => stepSignal(e.key === ']' ? 1 : -1) },
    { keys: [',', '.'], what: say('Move a quarter of the view down or up the band; the wheel and a drag over the spectrum move it too'), run: (e) => panBy(e.key === '.' ? 0.25 : -0.25) },
    { keys: ['A'], what: say('Scan the band, or stop the scan'), run: () => tuner.toggle() },
    { keys: ['Shift', '1–9'], what: say('A preset of this band'), match: (e) => e.shiftKey && /^Digit[1-9]$/.test(e.code), run: (e) => tuner.go(Number(e.code.slice(5)) - 1) },
    { keys: ['−', '+'], what: say('Narrow or widen the channel filter'), match: (e) => ['-', '+', '='].includes(e.key),
      run: (e) => setWidth(width() + (e.key === '-' ? -1 : 1) * (widthLimits() || { step: 0 }).step) },
    { keys: presetKinds.quick.map((_, i) => String(i + 1)), what: presetKinds.quick.map((p) => p.short).join(', '), match: (e) => !!quicks()[Number(e.key) - 1], run: (e) => pressQuick(quicks()[Number(e.key) - 1].id) },
    { keys: ['0'], what: say('The receiver follows the frequency'), run: () => autoReceiver() },
    { keys: ['M'], what: say('Mute'), run: () => toggleMute() },
    { keys: ['S'], what: say('Keep the station in memories, or forget it'), run: () => toggleRemember() },
    { keys: ['R'], what: say('Record what you hear, or end the recording'), run: () => clip.toggle() },
    { keys: ['G'], what: say('Find a band, a channel or a frequency'), run: () => { rail.show('tune'); $('bands-find').focus(); } },
    { keys: ['/'], what: say('Go to a frequency'), run: () => { $('goto-form').classList.remove('hidden'); $('goto').focus(); } },
    { keys: ['F'], what: say('Spectrum full screen'), run: () => setMax(!state.maximized) },
    { keys: ['B'], early: true, what: say('Fold the pane beside the rail, or open it'), run: () => rail.press(rail.open()) },
    { keys: ['C'], early: true, what: say('Choose the radio'), run: () => radios.open() },
    { keys: ['P'], what: say('Pause the display'), run: () => pause() },
    { keys: ['Esc'], what: say('Leave full screen'), match: () => false },
    { keys: ['E'], early: true, what: say('Explain what is on screen, with the signal chain'), run: () => setExplain(!state.explain) },
    { keys: ['?'], early: true, what: say('This list'), run: () => $('btn-shortcuts').click() },
  ];
  const keyName = (e) => (e.key === ' ' ? 'Space' : e.key.length === 1 ? e.key.toUpperCase() : e.key);
  function initKeys() {
    $('shortcuts-list').innerHTML = SHORTCUTS.map((s) => `<dt>${s.keys.map((k) =>
      `<kbd class="px-2 py-1 text-xs font-semibold text-heading bg-neutral-tertiary-medium border border-default-medium rounded-base">${esc(k)}</kbd>`).join(' ')}</dt><dd>${esc(s.what)}</dd>`).join('');
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && state.maximized) { setMax(false); return; }
      if (setup.isOpen()) { if (e.key === 'Escape') setup.close(); return; } // the radio's keys are under it
      if (e.key === 'Escape' && state.explain) { setExplain(false); return; }
      const t = e.target;
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      if (t.closest && t.closest('input, select, textarea, [contenteditable]')) return;
      if (e.key === ' ' && t.closest && t.closest('button, a')) return; // Space presses the focused button
      const hit = SHORTCUTS.find((s) => (s.match ? s.match(e) : s.keys.includes(keyName(e))));
      if (!hit || !hit.run || !(began || hit.early)) return;
      e.preventDefault();
      hit.run(e);
    });
  }

  // ---- maximize -------------------------------------------------------------------------------------
  function setMax(on, fromUrl) {
    state.maximized = on;
    const frame = $('frame-spectrum');
    frame.classList.toggle('viz-max', on);
    $('btn-max').setAttribute('aria-pressed', on ? 'true' : 'false');
    $('max-label').textContent = on ? say('Restore') : say('Maximize');
    for (const el of [document.querySelector('nav'), $('sidebar'), $('rail'), $('receiver'), $('demo-banner')]) el.inert = on;
    if (!fromUrl) writeUrl();
    if (on) radios.close(false);
    if (!on) $('btn-max').focus();
    setTimeout(() => Object.values(charts).forEach((c) => c.resize()), 30);
  }

  // ---- sidebar --------------------------------------------------------------------------------------
  // As in the Pro admin shell: from lg (1024 px) up a column CSS alone shows, below it a drawer the
  // menu button (data-drawer-target, data-drawer-toggle) and the backdrop open and close through
  // Flowbite's Drawer, which sets itself up on load. A closed drawer is display:none, so assistive
  // tech reads what is on screen at every width; the Drawer marks a closed one aria-hidden, which the
  // column is not.
  let rail = null;
  // The compact receiver and the full console share the same running audio, dial and panels.
  // Move the existing controls so that recording, mute and keyboard focus have only one owner.
  const desktop = window.matchMedia('(min-width: 1024px)');
  function fmLayout(band) {
    // it hides the choice of a receiver, so it is there only while the band's own one runs
    const available = desktop.matches && band?.id === 'fm-broadcast' && kinds.get(mode())?.id === kinds.get(band.mode)?.id;
    const button = $('fm-layout');
    button.classList.toggle('hidden', !available);
    button.classList.toggle('inline-flex', available);
    const on = available && board.get('fmDesk');
    const page = document.documentElement;
    button.querySelector('span').textContent = on ? say('All controls') : say('FM view');
    page.classList.toggle('fm-desk', on);
    if ($('frame-spectrum').contains($('hearing')) === on) return;
    if (on) {
      $('frame-spectrum').append($('hearing'));
      $('btn-pin').before($('btn-remember'));
    } else {
      $('now-playing').parentElement.append($('hearing'));
      $('tune-up').after($('btn-remember'));
    }
    Object.values(charts).forEach((chart) => chart.resize());
  }
  function initSidebar() {
    // A catalogue link opens the requested controls. Only a separate click may request USB.
    const requested = new URLSearchParams(location.search);
    const btn = $('toggleSidebarMobile');
    const paint = (on) => {
      $('sidebar').classList.toggle('hidden', !on);
      $('sidebar').classList.toggle('flex', on);
      $('sidebarBackdrop').classList.toggle('hidden', !on);
      $('toggleSidebarMobileHamburger').classList.toggle('hidden', on);
      $('toggleSidebarMobileClose').classList.toggle('hidden', !on);
      btn.setAttribute('aria-expanded', on ? 'true' : 'false');
    };
    const wide = desktop;
    const update = () => fmLayout(state.params && bandNow());
    board.on('fmDesk', update);
    wide.addEventListener('change', update);
    $('fm-layout').onclick = () => board.set('fmDesk', !board.get('fmDesk'));
    let drawer = null;
    rail = window.WaveglassRail({ $, board, wide, drawer: () => drawer, resize: () => Object.values(charts).forEach((c) => c.resize()) });
    const column = () => { if (wide.matches) $('sidebar').removeAttribute('aria-hidden'); };
    window.addEventListener('load', () => {
      drawer = window.FlowbiteInstances.getInstance('Drawer', 'sidebar');
      drawer.updateOnShow(() => { paint(true); rail.paint(); });
      drawer.updateOnHide(() => {
        const returnFocus = $('sidebar').contains(document.activeElement);
        paint(false);
        column();
        rail.paint();
        if (returnFocus && !wide.matches) $('btn-bands').focus({ preventScroll: true });
      });
      $('sidebarBackdrop').addEventListener('click', () => drawer.hide());
      // past the breakpoint the column shows anyway: drop the drawer, so back below it is closed
      wide.addEventListener('change', () => { if (drawer.isVisible()) drawer.hide(); else column(); rail.paint(); });
      column();
      rail.paint();
      // a link of before the types had a list names a type where a pane stood (?pane=<type>): it leads to the same place
      const pane = requested.get('pane');
      const known = adding.choose(pane === 'radios' ? requested.get('type') : pane);
      if (known || pane === 'radios') radios.open();
      if (known) radios.add(true);
    });
  }

  // ---- every entity on screen links to its page (server/entities.json, inlined at build) ----------
  // By its address on the site, in a new tab: the radio is also served by waveglass serve, where
  // the pages do not exist, and a radio that is playing keeps playing.
  const PAGES = new Map(ENTITIES.entities.map((e) => [`${e.kind}:${e.id}`, e]));
  const entity = (kind, id) => PAGES.get(`${kind}:${id}`);
  const NEW_TAB = `<span class="sr-only"> (${say('its page, opens in a new tab')})</span>`;
  // the entity's page in the reader's language, which stands under its code on the site
  const pageOf = (e) => (LANG === 'en' ? e.page : e.page.replace(ENTITIES.site, `${ENTITIES.site}${LANG}/`));
  const pageAttrs = (e) => `href="${esc(pageOf(e))}" target="_blank" rel="noopener" data-entity="${esc(e.kind)}:${esc(e.id)}"`;
  // The band of a preset: the same centre and mode.
  const bandOf = (p) => ENTITIES.entities.find((e) => e.kind === 'band' && e.facts.centre_mhz === p.mhz && e.facts.mode === p.mode);
  // The invented station on `hz` (in `m`, when given), only while the air is simulated: a real band
  // that happens to carry a station on the same frequency is not that station.
  const stationAt = (hz, m) => (state.airSim && ENTITIES.entities.find((e) => e.kind === 'station'
    && Math.round(e.facts.frequency_mhz * 1e6) === hz && (!m || e.relations.mode.includes(m)))) || null;
  // A 44 px icon beside a row of the sidebar that opens the row's page; nothing for no page.
  const pageIcon = (e) => (e ? `<a ${pageAttrs(e)} title="${esc(say('{1}: its page', word(e.title)))}"
    class="inline-flex h-11 w-11 shrink-0 items-center justify-center text-body rounded-base hover:text-fg-brand hover:bg-neutral-tertiary-medium lg:h-9 lg:w-9">
    <span class="sr-only">${esc(word(e.title))}${NEW_TAB}</span>
    <svg class="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M12 11v5M12 8h.01"/></svg></a>` : '');
  // The breadcrumb (the site, the radio, the band in view, the station you hear) and the mode.
  function paintNow() {
    const asked = state.dial || state.params.freq;
    if ($('plan-here').dataset.hz !== String(asked)) {
      $('plan-here').dataset.hz = asked;
      $('plan-at').textContent = mhz(asked);
      $('plan-here').innerHTML = window.WaveglassAllocations.here(PLAN, LANG, asked, { say, esc, newTab: NEW_TAB, known: PLAN.known, page: (id) => pageOf(entity('signal', id)), modulation: (id) => pageOf(entity('modulation', id)) });
      const used = JSON.stringify(usedHere());
      if (used !== state.used) { state.used = used; paintReceivers(); } // an open menu is not redrawn for nothing
    }
    const preset = bandNow();
    fmLayout(preset);
    crumb('crumb-band', preset && bandOf(preset));
    paintDevices(preset && bandOf(preset));
    crumb('crumb-station', stationAt(state.dial, state.params.mode));
    const m = modeEntity();
    $('now-mode').href = pageOf(m);
    $('now-mode').title = say('{1}: the mode\'s page', word(m.title));
    $('now-mode-name').textContent = word(m.title);
    if (state.explain) paintExplain();
  }
  // the devices whose frames are known on this band, each a link to its page
  function paintDevices(band) {
    const key = band ? band.id : '';
    const p = $('band-devices');
    if (p.dataset.band === key) return;
    p.dataset.band = key;
    const known = ((band && band.relations.protocol) || []).map((id) => entity('protocol', id));
    p.classList.toggle('hidden', !known.length);
    p.classList.toggle('flex', known.length > 0);
    p.innerHTML = known.length ? `<span>${esc(say('Devices known here, {1}:', known.length))}</span>${known.map((e) => `<a ${pageAttrs(e)} class="inline-flex min-h-11 items-center font-medium text-fg-brand hover:underline lg:min-h-6">${esc(word(e.title))}${NEW_TAB}</a>`).join('')}` : '';
  }
  function crumb(id, e) {
    const li = $(id);
    const a = li.querySelector('a');
    li.classList.toggle('hidden', !e);
    li.classList.toggle('inline-flex', !!e);
    if (e) a.href = pageOf(e); else a.removeAttribute('href');
    a.dataset.entity = e ? `${e.kind}:${e.id}` : '';
    a.innerHTML = e ? `${esc(word(e.title))}${NEW_TAB}` : '';
    if (e) a.title = word(e.title); else a.removeAttribute('title'); // the bar may have no room for all of it
  }

  // ---- explain: what each part of the screen shows, and the mode's signal chain, live ------------
  // Each part links to the DSP stage (server/dsp-chain.json) or the mode page that makes it; a part
  // whose stages the mode does not run says which mode does.
  const PARTS = [
    { name: say('Spectrum'), links: [['stage', 'window'], ['stage', 'fft']],
      text: say('Power per frequency across the span the radio captures, in dBFS (uncalibrated): each block is windowed and turned into power per bin by the FFT. The shaded band is the channel you listen to; a click listens there.') },
    { name: say('Waterfall'), links: [['stage', 'waterfall']],
      text: say('The spectra over time, newest on top: a spectrogram. The dashed line is the frequency you listen to.') },
    { name: say('Signal'), links: [['stage', 'channel-filter']],
      text: say('The strongest bin inside the channel against the noise floor beside it, in dB; the bar is full at 50 dB above it.') },
    { name: say('Squelch'), links: [['mode']],
      text: say('Mutes the audio while the signal stands less than this many dB above the noise floor; its red mark on the meter is the level, and 0 is off.') },
    { name: say('Width'), links: [['stage', 'channel-filter'], ['mode']],
      text: say('The channel filter, as wide as the shaded band: narrower rejects a close neighbour and its hiss, wider keeps a strong station whole. Each mode has its own range.') },
    { name: say('Stereo and pilot'), links: [['stage', 'pilot-pll']],
      text: say('The badge reads the 19 kHz stereo pilot the PLL locks to, and how much L−R the receiver lets in: STEREO, a share, or MONO.') },
    { name: say('RDS'), links: [['stage', 'rds']],
      text: say('The station\'s name, programme type, PI and RadioText, decoded from 57 kHz; RDS blocks counts those received without error.') },
    { name: say('Audio SNR and treble'), links: [['stage', 'high-blend']],
      text: say('The receiver\'s own reading of the audio; below 38 dB SNR the high blend cuts the treble as far as the noise asks.') },
    { name: say('Lines that look like interference'), links: [['feature', 'interference']],
      text: say('A power supply or a USB cable makes a row of lines: evenly spaced, always there, with nothing on any of them. Five or more such lines say so with their spacing. None is hidden, but no count, scan or step to the next signal takes them in, and a lone carrier or a channel raster is never marked.') },
  ];
  // What the receiver reads at a stage, for the chain: the frame's and the channel's own figures.
  const READINGS = {
    // the demo has no samples to window: src/demo.js draws its spectrum from the stations' levels
    window: () => (state.demo ? say('drawn by the demo') : ''),
    fft: (f) => (f ? `RBW ${(f.rbw / 1e3).toFixed(2)} kHz` : ''),
    waterfall: () => say('{1} rows', state.wfRows),
    nco: () => mhz(state.dial),
    'channel-filter': (f, ch) => khz(width()) + (ch && typeof ch.db === 'number' ? ` · ${ch.db.toFixed(1)} dBFS` : ''),
    'fm-discriminator': (f, ch) => (hasQuality(ch) ? say('audio SNR {1}', qualityText(ch).snr) : ''),
    'am-envelope': (f, ch) => (hasQuality(ch) ? say('audio SNR {1}', qualityText(ch).snr) : ''),
    'de-emphasis': () => `${state.params.deemph} µs`,
    'pilot-pll': (f, ch) => (hasQuality(ch) ? `${say('pilot {1}', qualityText(ch).pilot)} · ${qualityText(ch).stereo}` : ''),
    rds: (f, ch) => (hasQuality(ch) && ch.rds && ch.rds.blocks ? say('{1} blocks', qualityText(ch).rds) : hasQuality(ch) ? say('no blocks yet') : ''),
    'high-blend': (f, ch) => (state.params.blend === false ? say('off') : hasQuality(ch) ? say('treble {1}', qualityText(ch).cut) : ''),
    resampler: () => `${window.WaveglassAudio.RATE / 1000} kHz`,
  };
  // Which of the topology guide's arrangements (docs/guides/topology.json) this page is in.
  const arrangement = () => ARRANGEMENTS.find((a) => a.id === (state.src.usb ? 'webusb' : state.src.remote ? 'remote'
    : state.demo ? 'pages' : bridges.far() ? 'bridges' : state.airSim ? 'sim' : 'radio-host'));
  // What a guide's figure opens on, from the radio as it is now: the figure's own controls, which
  // it reads from its address (src/entity.js), and the same in words.
  const GUIDE_STATE = {
    topology: () => [{ mode: arrangement().id }, word(arrangement().label)],
    architecture: () => [{ path: kin() || 'wfm' }, say('the {1} path', profile().short)],
    hardware: () => {
      const p = state.params;
      return [{ src: state.src.usb ? 'usb' : 'server', rate: p.rate, fft: p.fft, ...frontEnd.values(p) },
        `${p.rate / 1e6} MS/s, ${frontEnd.text(p)}`];
    },
  };
  const runs = (s, m) => !s.modes || s.modes.includes(m);
  // The chain and the parts are built when the mode changes; the readings follow every frame.
  function paintExplain() {
    if (state.explained === mode()) return paintReadings();
    state.explained = mode();
    const m = kin();
    $('explain-mode').textContent = profile().short;
    const arrow = '<svg class="w-3 h-3 text-body" fill="none" viewBox="0 0 6 10" aria-hidden="true"><path stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="m1 9 4-4-4-4"/></svg>';
    $('explain-chain').innerHTML = DSP_CHAIN.stages.filter((s) => runs(s, m)).map((s, i) => `<li class="inline-flex items-center gap-1">${i ? arrow : ''}
      <a ${pageAttrs(entity('stage', s.id))} class="inline-flex flex-col justify-center min-h-11 px-2 py-0.5 rounded-base border border-default-medium bg-neutral-secondary-medium hover:bg-neutral-tertiary-medium">
      <span class="font-medium text-heading">${esc(word(s.name))}</span><span data-reading class="tabular-nums text-fg-brand-strong"></span>${NEW_TAB}</a></li>`).join('');
    const stages = new Map(DSP_CHAIN.stages.map((s) => [s.id, s]));
    $('explain-parts').innerHTML = PARTS.map((p) => {
      const targets = p.links.map(([kind, id]) => (kind === 'mode' ? modeEntity() : entity(kind, id)));
      // a part made by stages the mode does not run: the modes that run them
      const only = p.links.filter(([kind]) => kind === 'stage').map(([, id]) => stages.get(id))
        .filter((s) => !runs(s, m)).flatMap((s) => s.modes);
      const note = only.length ? ` <span class="text-body">(${say('{1} only', [...new Set(only)].map((x) => presetKinds.get(x).short).join(', '))})</span>` : '';
      return `<div class="py-2"><dt class="font-semibold text-heading">${esc(p.name)}${note}</dt><dd>${esc(p.text)}
        <span class="flex flex-wrap gap-x-3">${targets.map((e) => `<a ${pageAttrs(e)} class="inline-flex min-h-11 min-w-11 items-center font-medium text-fg-brand hover:underline lg:min-h-6 lg:min-w-0">${esc(word(e.title))}${NEW_TAB}</a>`).join('')}</span></dd></div>`;
    }).join('');
    $('explain-guides').innerHTML = ENTITIES.entities.filter((e) => e.kind === 'guide').map((e) => `<li>
      <a ${pageAttrs(e)} class="flex min-h-11 flex-col justify-center py-1 font-medium text-fg-brand hover:underline"><span>${esc(word(e.title))}</span>
      <span data-reading class="font-normal text-body"></span>${NEW_TAB}</a></li>`).join('');
    return paintReadings();
  }
  function paintReadings() {
    if (!state.src) { $('explain-where').textContent = say('No radio has answered yet.'); return; }
    const f = state.last;
    const ch = f && f.channel;
    for (const a of document.querySelectorAll('#explain-chain a[data-entity]')) {
      const read = READINGS[a.dataset.entity.slice('stage:'.length)];
      a.querySelector('[data-reading]').textContent = read ? read(f, ch) : '';
    }
    $('explain-where').textContent = `${word(arrangement().label)}.`;
    $('explain-where-about').textContent = word(arrangement().about);
    for (const a of document.querySelectorAll('#explain-guides a[data-entity]')) {
      const e = PAGES.get(a.dataset.entity);
      const [q, words] = GUIDE_STATE[e.id] ? GUIDE_STATE[e.id]() : [null, ''];
      a.href = q ? `${pageOf(e)}#?${new URLSearchParams(q)}` : pageOf(e);
      a.querySelector('[data-reading]').textContent = words && say('opens on {1}', words);
    }
  }
  function setExplain(on, fromUrl) {
    state.explain = on;
    $('explain').classList.toggle('hidden', !on);
    $('explain').classList.toggle('flex', on);
    $('btn-explain').setAttribute('aria-expanded', on ? 'true' : 'false');
    // on a phone the sheet takes the lower 40 % of the screen: the page can scroll all of itself above it
    $('main-content').classList.toggle('max-lg:pb-[40vh]', on);
    $('now-playing').classList.toggle('-order-1', !on); // there the dial comes first: the sheet explains it
    if (on) paintExplain();
    if (!fromUrl) { writeUrl(); $(on ? 'explain-close' : 'btn-explain').focus(); }
  }
  function initExplain() {
    $('crumb-home').href = pageOf({ page: ENTITIES.site });
    $('btn-explain').addEventListener('click', () => setExplain(!state.explain));
    $('explain-close').addEventListener('click', () => setExplain(false));
  }

  // ---- station --------------------------------------------------------------------------------------
  async function refreshStatus(known) {
    const version = sourceVersion;
    try {
      const s = known || await state.src.status(AbortSignal.timeout(10000));
      if (version !== sourceVersion) return null;
      const dev = s.devices[0] || {};
      const label = word(dev.label || dev.error || say('no device'));
      $('page-title').textContent = say('{1} on {2}', state.demo ? say('Simulated radio') : label.replace(/ #\d+.*/, ''), word(s.station));
      $('foot-revision').textContent = s.revision.slice(0, 7);
      state.job = s.job;
      crystal.told(s.radio);
      taken.show(s.job, s.now);
      state.station = word(s.station);
      if (!state.demo && !state.src.usb) gear.send({ type: 'named', id: idOf(state.src), title: state.station });
      $('token-form').classList.toggle('hidden', !s.tune_needs_token);
      const svc = Object.entries(s.services).map(([name, st]) =>
        `<span class="me-2 mb-1 inline-block text-xs font-medium px-2.5 py-0.5 rounded-sm ${TONE[st === 'active' ? 'green' : 'red']}">${esc(name)}: ${esc(st)}</span>`).join('');
      const rows = [
        [say('Device'), label], [say('Firmware'), dev.version || '–'], ...Object.entries(s.versions).map(([k, v]) => [esc(k), v || '–']),
        ...(s.kernel ? [[say('Kernel'), s.kernel]] : []), [say('Served revision'), s.revision.slice(0, 7)],
        [say('Receiver'), `algoglyph dsp ${document.querySelector('meta[name="waveglass-algoglyph"]').content.slice(0, 8)} · ${
          state.demo || state.src.usb || (serverRadio() && state.rxWhere === 'browser') ? say('wasm in a Worker, in this browser') : state.src.remote ? say('native, on the radio\'s own computer') : say('native, on the server')}`],
        [say('Radio'), `${s.radio.streaming ? say('streaming') : say('idle')} · ${say('{1} viewer(s)', s.radio.viewers - (s.radio.job_viewers || 0))}${
          s.radio.job_viewers ? ` · ${say('{1} job(s)', s.radio.job_viewers)}` : ''} · ${say('{1} listener(s)', s.radio.listeners)}${
          s.radio.iq_listeners ? ` · ${say('{1} receiver(s) in a browser', s.radio.iq_listeners)}` : ''} · ${say('{1} overflow(s)', s.radio.overflows)}`],
        [say('Tuning'), state.src.remote ? (state.src.mayTune ? say('with the key kept here') : say('needs the key')) : s.tune_needs_token ? (state.src.token() ? say('with the access token kept here') : say('needs the access token')) : say('open to everyone who can reach this page')],
      ].map(([k, v]) => `<div class="flex justify-between gap-4 py-2"><dt class="text-body">${k}</dt><dd class="min-w-0 break-words font-medium text-heading text-right">${esc(v)}</dd></div>`);
      $('station-list').innerHTML = rows.join('') +
        (svc ? `<div class="py-2"><dt class="mb-1 text-body">${say('Services')}</dt><dd>${svc}</dd></div>` : '');
      return s;
    } catch (e) {
      if (version === sourceVersion) $('station-list').innerHTML = `<div class="py-2 text-fg-danger">${esc(say('status unavailable: {1}', heard(e.message)))}</div>`;
      return null;
    }
  }

  // ---- theme: the Alpine toggle ($store.theme, src/theme.js) announces it; the charts re-theme ----
  function initTheme() {
    document.addEventListener('dark-mode', retheme);
  }

  // ---- agent tools: what the stdio MCP server answers, answered by this page (WebMCP) ------------
  // A frame of the current tuning: just after a retune the newest can still be of the old band.
  async function freshFrame(wait = 5000) {
    const until = performance.now() + wait;
    for (;;) {
      const f = state.last;
      const p = state.params;
      if (f && p && ['freq', 'rate', 'listen', 'mode'].every((k) => f[k] === p[k])) return f;
      if (performance.now() > until) throw new Error('no frame of the current tuning arrived');
      await new Promise((r) => setTimeout(r, 50));
    }
  }
  // An in-place radix-2 FFT of re/im (length a power of two).
  function fft(re, im) {
    const n = re.length;
    for (let i = 1, j = 0; i < n; i++) {
      let bit = n >> 1;
      for (; j & bit; bit >>= 1) j ^= bit;
      j ^= bit;
      if (i < j) { [re[i], re[j]] = [re[j], re[i]]; [im[i], im[j]] = [im[j], im[i]]; }
    }
    for (let len = 2; len <= n; len <<= 1) {
      const a = (-2 * Math.PI) / len;
      for (let i = 0; i < n; i += len) {
        for (let k = 0; k < len / 2; k++) {
          const wr = Math.cos(a * k); const wi = Math.sin(a * k);
          const xr = re[i + k + len / 2] * wr - im[i + k + len / 2] * wi;
          const xi = re[i + k + len / 2] * wi + im[i + k + len / 2] * wr;
          re[i + k + len / 2] = re[i + k] - xr; im[i + k + len / 2] = im[i + k] - xi;
          re[i + k] += xr; im[i + k] += xi;
        }
      }
    }
  }
  // The audio described as the stdio server's describe does (native/server/mcp.rs): level,
  // dominant frequency, where the energy is, and each channel.
  function describeAudio(frames, rate) {
    const skip = rate / 10; // the filters settling
    const n = frames.length / 2 - skip;
    if (n < rate / 10) throw new Error('no audio arrived');
    const mono = new Float64Array(n);
    let ls = 0; let rs = 0; let ds = 0; let peak = 0; let ms = 0;
    for (let i = 0; i < n; i++) {
      const l = frames[2 * (i + skip)]; const r = frames[2 * (i + skip) + 1];
      mono[i] = (l + r) / 2;
      ls += l * l; rs += r * r; ds += (l - r) * (l - r); ms += mono[i] * mono[i];
      peak = Math.max(peak, Math.abs(mono[i]));
    }
    const size = 2 ** Math.floor(Math.log2(n));
    const re = new Float64Array(size); const im = new Float64Array(size);
    for (let i = 0; i < size; i++) re[i] = mono[i] * (0.5 - 0.5 * Math.cos((2 * Math.PI * i) / (size - 1)));
    fft(re, im);
    const power = []; let total = 0; let best = 0;
    for (let k = 0; k <= size / 2; k++) {
      const hz = (k * rate) / size;
      const p = hz < 30 ? 0 : re[k] * re[k] + im[k] * im[k];
      power.push([hz, p]); total += p;
      if (p > power[best][1]) best = k;
    }
    const band = (lo, hi) => Math.round((1000 * power.filter(([hz]) => hz >= lo && hz < hi)
      .reduce((a, [, p]) => a + p, 0)) / (total || 1)) / 10;
    const r4 = (v) => Math.round(v * 1e4) / 1e4;
    return { seconds: Math.round((n / rate) * 100) / 100, rms: r4(Math.sqrt(ms / n)), peak: r4(peak),
      dominant_hz: Math.round(power[best][0] * 10) / 10,
      energy_percent: { '30-300 Hz': band(30, 300), '300-3000 Hz': band(300, 3000), '3-8 kHz': band(3000, 8000),
        '8-15 kHz': band(8000, 15000) },
      stereo: { left_rms: r4(Math.sqrt(ls / n)), right_rms: r4(Math.sqrt(rs / n)), difference_rms: r4(Math.sqrt(ds / n)) } };
  }
  // `seconds` of what the receiver hears: from the player when it plays, else from the source. A piece lost on the way
  // is asked for again; what is missing for good is silence of its length, and is told. Everybody may tune the radio:
  // the sound of another one, or of another station, is never told under this one's name.
  async function capture(seconds) {
    const { RATE: rate, CHANNELS: channels } = window.WaveglassAudio;
    const need = Math.round(seconds * rate) * channels;
    let blocks = []; let got = 0;
    const heard = () => JSON.stringify([state.params.freq, state.params.listen, mode()]);
    const { src } = state; const station = heard();
    const changed = () => state.src !== src || heard() !== station;
    const from = state.player || state.src.audioSource();
    const again = state.player || typeof from === 'function' ? from.again || null : window.WaveglassAudio.againAt(from);
    const fresh = (after) => window.WaveglassWhole({ rate, channels, again, after, write(f32) { blocks.push(f32.slice()); got += f32.length; } });
    let last = state.player && state.player.newest();
    let whole = fresh(last);
    const began = performance.now();
    const abort = new AbortController();
    await new Promise((resolve, reject) => {
      let ends = false;
      // in either case the caller waits so much longer at the most: what is not there by then is told as missing
      const end = () => { if (!ends) { ends = true; whole.finish(15000).then(resolve); } };
      const take = (f32, head) => {
        // what still came of the station before is not a part of this one, and neither is the time between the two
        if (last && head && !ends && (head.run !== last.run || head.stream !== last.stream) && performance.now() - began < 3000) { blocks = []; got = 0; whole = fresh(null); }
        last = head;
        whole.take(f32, head); if (whole.told().frames * channels >= need) end();
      };
      const timer = setTimeout(() => { if (whole.told().frames) end(); else reject(new Error('no audio arrived')); }, (seconds + 15) * 1000);
      const done = () => clearTimeout(timer);
      if (state.player) {
        const untap = state.player.raw(take);
        abort.signal.addEventListener('abort', untap);
      } else {
        window.WaveglassAudio.readSource(from, take, abort.signal)
          .catch((e) => { if (e.name !== 'AbortError') reject(e); });
      }
      abort.signal.addEventListener('abort', done);
    }).finally(() => abort.abort());
    if (changed()) throw new Error('the radio was tuned or changed while it was heard: listen again');
    const all = new Float32Array(got);
    let at = 0;
    for (const b of blocks) { all.set(b, at); at += b.length; }
    const { gaps, known } = whole.told();
    const seconds3 = (n) => Math.round((n / rate) * 1000) / 1000;
    const of = gaps.filter((x) => x.at * channels < need).map((x) => ({ at_s: seconds3(x.at), seconds: x.frames ? seconds3(Math.min(x.frames, need / channels - x.at)) : null, about: x.about }));
    return { ...describeAudio(all.subarray(0, need), rate), gaps: known ? of : null };
  }
  const peaksOf = (f) => f.peaks.map((p) => ({ mhz: Math.round(p.hz / 100) / 1e4, dbfs: p.db,
    above_floor_db: Math.round(window.WaveglassFloor.above(f, p) * 10) / 10, station: (air.at(p.hz) || {}).name || null, interference: judged(p.hz, f) }));
  // as native/radio/engine.rs says it: null where it cannot tell, or has not looked long enough
  function judged(hz, f) {
    const n = lines.at(hz);
    return n ? !n.coarse || null : lines.judged() ? false : null;
  }
  const evenRows = () => (lines.judged() ? lines.rows().map((r) => ({ spacing: r.spacing, coarse: r.coarse, at: r.at, why: window.WaveglassInterference.why(r) })) : null);
  async function agentTune(update) {
    if (locked()) throw new Error('tuning this radio needs its key');
    if (!(await tune(update))) throw new Error(state.refused || 'superseded');
    return state.params;
  }
  function onlyKnown(tool, a) {
    const its = SPEC.tools.find((t) => t.name === tool).inputSchema.properties;
    const unknown = Object.keys(a).filter((k) => !(k in its)).sort();
    if (unknown.length) throw new Error(`unknown argument(s): ${unknown.join(', ')}`);
  }
  const AGENT = {
    async status() {
      // what this browser may use, from the list as it is: no device is asked, and none is named by its own number
      const devices = gear.get().devices.filter((d) => d.way === 'local').map((d) => ({ type: /^local:(.*)-\d+$/.exec(d.id)[1], state: d.phase, can: d.can }));
      return { ...await state.src.status(), page: { usb: !!browser.usb, serial: !!browser.serial, devices } };
    },
    bridges: () => (state.src === live ? bridges.known() : { schema: 'waveglass-bridges/1', bridges: [] }),
    async jobs(a) {
      onlyKnown('jobs', a);
      const { bridges: there, now } = state.src === live ? await bridges.known() : { bridges: [] };
      return { now, radios: there.filter((b) => b.job).map((b) => ({ bridge: b.id, name: b.name, job: b.job })), ...JOBS.spec };
    },
    readings(a) {
      onlyKnown('readings', a);
      if (!state.src.readings) throw new Error('this radio has no job: a server gives one to a radio of its own');
      return state.src.readings(Math.max(1, Math.min(1000, parseInt(a.limit || 100, 10))));
    },
    presets: () => PRESETS,
    module: ({ mhz: asked }) => window.WaveglassModules.told(VIEWS, DEVICES.protocols, asked),
    dsp_chain: () => DSP_CHAIN,
    modulations: () => MODULATIONS,
    // as native/server/mcp.rs answers it: the kinds, one kind's entities, or one entity
    entity(a) {
      if (!a.kind) return { site: ENTITIES.site, kinds: ENTITIES.kinds };
      const k = ENTITIES.kinds.find((x) => a.kind === x.kind || a.kind === x.plural);
      if (!k) throw new Error(`unknown kind: ${a.kind} (one of ${ENTITIES.kinds.map((x) => x.plural).join(', ')})`);
      const all = ENTITIES.entities.filter((e) => e.kind === k.kind);
      if (!a.id) return { ...k, entities: all.map(({ id, title, summary, page }) => ({ id, title, summary, page })) };
      const e = all.find((x) => x.id === a.id);
      if (!e) throw new Error(`no ${k.kind} ${a.id} (one of ${all.map((x) => x.id).join(', ')})`);
      return e;
    },
    async tune(a) {
      const u = {};
      for (const [k, [to, scale]] of Object.entries({ freq_mhz: ['freq', 1e6], span_mhz: ['rate', 1e6], listen_mhz: ['listen', 1e6], width_khz: ['width', 1e3] })) {
        if (k in a) u[to] = Math.round(Number(a[k]) * scale);
      }
      onlyKnown('tune', a);
      for (const k of ['fft', 'lna', 'vga', 'amp', 'gains', 'switches', 'mode', 'deemph', 'blend', 'stereo', 'ppm']) if (k in a) u[k] = a[k];
      if ((a.give_back || a.take_over) && (state.demo || state.src.usb)) throw new Error('this radio has no job: a server gives one to a radio of its own');
      if (a.give_back) {
        if (Object.keys(a).length > 1) throw new Error('give_back stands alone: give the radio back first, then tune');
        const back = await state.src.tune({ give: true });
        await refreshStatus();
        return back;
      }
      if (a.take_over) u.take = 'agent';
      const now = await handed(u.mode ? u.mode !== 'auto' : state.hand, () => {
        if (u.mode === 'auto') {
          delete u.mode;
          Object.assign(u, { mode: mode(), ...bring(receiverAt(u)), ...u }); // a width that is asked for stands
        }
        return agentTune(u);
      });
      if (u.mode) setStep(ownStep());
      return now;
    },
    receiver_profiles: () => ({ ...(state.limits.registry || { authority: 'shipped', revision: '' }),
      profiles: kinds.list.map((p) => Object.fromEntries(['id', 'short', 'label', 'about', 'aliases', 'gives', 'origin', 'version'].map((k) => [k, p[k]]))) }),
    receiver_profile(a) {
      if (!kinds.has(a.profile)) throw new Error(`no profile ${JSON.stringify(a.profile)} is installed on this radio (one of ${kinds.list.map((p) => p.id).join(', ')})`);
      return kinds.get(a.profile);
    },
    receiver_plan(a) {
      onlyKnown('receiver_plan', a);
      return state.src.plan(Object.keys(a).length ? a : undefined);
    },
    async receiver_apply(a) {
      onlyKnown('receiver_apply', a);
      const now = await handed(!!a.profile || state.hand, () => agentTune(a));
      if (a.profile) setStep(profile().presentation.step);
      return now;
    },
    async devices() {
      const f = await freshFrame();
      if (f.devices_need) throw new Error(window.WaveglassCarrier.why(f.devices_need));
      if (!f.devices) throw new Error('no device of a known protocol sends in this span: tune freq_mhz 434, span_mhz 2');
      return { centre_mhz: f.freq / 1e6, simulated: f.simulated, ...f.devices };
    },
    async peaks() {
      const f = await freshFrame();
      return { centre_mhz: f.freq / 1e6, floor_dbfs: f.floor, peaks: peaksOf(f), interference: evenRows(), simulated: f.simulated };
    },
    async watch(a) {
      const end = performance.now() + Math.max(1, Math.min(30, Number(a.seconds || 5))) * 1000;
      const seen = window.WaveglassWatch.create();
      let last = null;
      await freshFrame();
      while (performance.now() < end) {
        if (state.last !== last) seen.take(last = state.last);
        await new Promise((r) => setTimeout(r, 20));
      }
      const speaks = state.src === live ? (await bridges.known()).speaks || [] : null;
      return { ...seen.told(), interference: evenRows(), streams: speaks && { frames: '/api/stream', audio: '/api/audio', ...(speaks.includes('websocket') ? { websocket: '/api/ws' } : {}) } };
    },
    async spectrum(a) {
      const f = await freshFrame();
      const points = Math.max(16, Math.min(1024, parseInt(a.points || 128, 10)));
      const db = [];
      for (let i = 0; i < points; i++) {
        const lo = Math.floor((i * f.bins) / points); const hi = Math.floor(((i + 1) * f.bins) / points);
        db.push(Math.round(Math.max(...f.db.slice(lo, Math.max(hi, lo + 1))) * 10) / 10);
      }
      return { centre_mhz: f.freq / 1e6, span_mhz: f.rate / 1e6, rbw_hz: f.rbw, averages: f.averages,
        floor_dbfs: f.floor, simulated: f.simulated, peaks: peaksOf(f), interference: evenRows(), db };
    },
    async receiver() {
      const f = await freshFrame();
      if (!f.channel) throw new Error('no channel: tune listen_mhz and listen first; the receiver runs while someone listens');
      return { listen_mhz: f.listen / 1e6, mode: f.mode, simulated: f.simulated,
        demodulated_in: browserListening() ? 'browser' : 'server', ...f.channel };
    },
    async listen(a) {
      if ('listen_mhz' in a) await agentTune(listenUpdate(Math.round(Number(a.listen_mhz) * 1e6)));
      if (!state.params.listen) throw new Error('no channel: pass listen_mhz inside the tuned band');
      if (kinds.draws(mode())) throw new Error('this receiver gives points and no sound: read them with the tool receiver, or tune another mode');
      const seconds = Math.max(0.5, Math.min(10, Number(a.seconds || 2)));
      const listen = state.params.listen / 1e6;
      return Object.assign(await capture(seconds), { listen_mhz: listen });
    },
    ...Object.fromEntries(['survey', 'emissions', 'changes', 'explain'].map((q) => [q, (a) => survey.watch(q, a)])),
  };
  async function initWebmcp() {
    const out = await window.WaveglassWebmcp.register(SPEC.tools, AGENT);
    state.webmcp = out;
    $('webmcp-state').textContent = out.offered
      ? say('{1} tools registered for an agent in this browser: {2}', out.names.length, out.names.join(', '))
      : say('this browser offers no WebMCP (Chrome with WebMCP on): the stdio MCP server answers the same tools');
    $('webmcp-dot').className = `inline-block w-2 h-2 rounded-full ${out.offered ? 'bg-success' : 'bg-body-subtle'}`;
  }

  // ---- the radio this page shows ------------------------------------------------------------------
  // The one door from a radio to another. The one shown before plays on until the new one has
  // answered (each way asks it first), and is let go of here, whichever way it came.
  async function take(src, { again = false, status } = {}) {
    const old = state.src;
    if (!src.remote) linked = '';
    if (!src.remote && (!again || old !== src)) remotes.dropped();
    if (!offer.of(src.remote)) offer.end(); // what a link asked was of another radio
    if (old === src && !again) { writeUrl(); return true; } // a radio that was only called is let go of
    // the same radio over another connection, as after its key: whose receiver it runs is known, and the radio may still
    // count this page's old connection, which is nobody else
    const kept = src.remote && heededAt === src.remote ? state.hand : null;
    heededAt = '';
    // Transfer ownership before the first await. Each switch releases exactly
    // its predecessor, even if a third radio answers during shutdown.
    const version = ++sourceVersion;
    const was = gear.get().current;
    const id = idOf(src);
    gear.send({ type: 'open', id });
    gear.send({ type: 'show', id });
    supersede(); // a reply of the radio before is not this one's
    state.view = wanted = null;
    const stopped = stopAudio();
    giveUp(); // the station waited for is the other radio's
    quiet.want(null);
    if (state.close) { state.close(); state.close = null; }
    state.src = src;
    state.job = null;
    state.aimed = {}; // what was asked was the other radio's
    if (state.refused) gone(heard(state.refused)); // and so was what it refused
    state.refused = '';
    state.demo = src.simulated;
    if (survey) survey.begin();
    if (old !== src || again) taken.leave();
    $('demo-banner').classList.toggle('hidden', !state.demo || !!src.unloaded);
    await stopped;
    // chosen again meanwhile, the one before is the page's once more and stays open
    if (old !== src && old !== state.src && old.close) await old.close();
    if (was !== id && was !== gear.get().current) gear.send({ type: 'closed', id: was });
    if (version !== sourceVersion) return false;
    const s = await refreshStatus(status);
    if (version !== sourceVersion) return false;
    gear.send({ type: s ? 'opened' : 'lost', id });
    if (s && unheard && unheard === sim.said) sounds(); // a radio answers here: what became of the simulated one is no news
    if (s) { takeLimits(s.limits); state.params = s.params; }
    state.hand = !!kept; // what was picked for another radio is not for this one
    const theirs = kept === null && heedOthers(s);
    if (s) heededAt = src.remote || '';
    paintLimits(state.limits);
    paintReceivers();
    paintRxWhere();
    paintReceiverCost();
    if (s && state.params) adopt(state.params, null);
    else if (state.params) { fillForm(); writeUrl(); }
    if (theirs) sayTheirs();
    if (!state.paused) connect();
    board.set('radio', src.address ? `at:${src.address}` : src.simulated ? 'sim' : '');
    paintRadios();
    return !!s;
  }
  // a radio that was called and does not answer, however that ends, leaves the page to the simulated one that came meanwhile
  let called = false;
  gear.on(() => { const was = called; called = calling(); if (was && !called) cameLate(); });
  // What the page began with: this server's radio, or the simulator where there is no server.
  async function goHome() {
    const chosen = sim.wish = selectRadio();
    await ready;
    if (await takeHome(chosen)) radios.close();
  }
  /** Shows the page's own radio. The one shown before is let go of at once, also while the simulated one is still to come;
   *  `chosen` is aborted by who chooses another meanwhile. */
  async function takeHome(chosen) {
    if (state.home !== noRadio) return take(state.home);
    if (!sim.radio) await take(noRadio);
    return !chosen.aborted && takeSimulated(chosen);
  }
  function paintRadios() {
    const own = state.home === live;
    homeRows([...(own && !bridges.several() ? [{ id: 'server', name: say('This server\'s radio'), about: say('beside the server of this page') }] : []),
      { id: 'sim', name: say('Simulated radio'), about: say('invented stations, received by the real receiver') }]);
    bridges.repaint();
    addresses.paint();
    $('radio-public').classList.toggle('hidden', !own);
    $('in-token').value = state.src.token ? state.src.token() : '';
    $('listen-only').classList.toggle('hidden', !locked());
    paintDropped();
    paintWaiting();
  }
  // ---- devices on this computer (src/gear/local.js) -------------------------------------------------
  // One that receives takes the place of the page's own source; the receiver then runs here. It is
  // opened by a click only, and closed by one. One that does not is worked in its own pane beside it.
  // what is said about a radio stands where it was asked for: under Connect, else over the lists
  const teller = (id) => (text, bad = false) => { if (adding && adding.sending()) adding.tell(text, bad); else { $(id).textContent = text; danger($(id), bad); } };
  /** Of a device on this computer. While the form "Add a radio" connects one the word stands there, and what the pane said before is over. */
  const tellLocal = (...word) => { $('local-state').textContent = ''; teller('local-state')(...word); };
  let adding = null;
  let served = null; // the drivers of this page's server (GET /api/drivers), when it has one that manages its radios
  const ownDrivers = window.WaveglassOwnDrivers({ board, shipped: RECORDS, rhai: async () => { host = host || await window.WaveglassBands.interpreter(await partOf('rhai.wasm')); return host; } });
  let host = null;
  const records = () => ({ shipped: RECORDS, server: served || {}, own: ownDrivers.records() });
  const browser = window.isSecureContext ? { usb: navigator.usb, serial: navigator.serial } : {};
  const tellUnit = (text, bad = false) => { $('unit-state').textContent = text; danger($('unit-state'), bad); };
  // the screen and the buttons of the device whose pane is open, wherever it is
  const fault = (e, id) => { if (id === face.open()) tellUnit(heard(e.message), true); };
  const face = window.WaveglassFace({ $, say, heard, name: (id) => { const d = gear.get().devices.find((x) => x.id === id); return d.title || d.name; }, open: () => (window.WaveglassGear.opened(gear.get()) || {}).id, failed: fault });
  gear.on(() => face.follow());
  const unit = window.WaveglassFrontEnd({ box: $('unit-params'), esc, word, say, prefix: 'unit', onSet: async (u, d) => {
    const link = nearby.link(gear.get().inspected);
    let said = '';
    try { await link.set(u, d); } catch (e) { said = heard(e.message); }
    unit.fill(link.values()); // what is in force, whatever was asked for
    tellUnit(said);
  } });
  let begun = null; // called once
  const ready = new Promise((resolve) => { begun = resolve; }); // the page has a source of its own to give up
  /** The page can show a radio. Also when its start failed: another radio may be just what the reader needs then. */
  function begin() {
    if (!begun) return;
    const go = begun;
    begun = null;
    usable(true);
    try { initCharts(); } finally { go(); }
  }
  const nearby = window.WaveglassLocal({ gear, put: (found) => putLocal(found), drivers: () => window.WaveglassTypes.drivers(window.WaveglassTypes.all(records()), window.WaveglassDrivers), browser, kinds: { get: () => board.get('kinds'), set: (all) => board.set('kinds', all) }, say, word, heard, tell: tellLocal, leave: goHome, select: selectRadio,
    async take(source) { await ready; return take(source); },
    context: { $, say, heard, danger, face, fault, records: DEVICES.protocols,
      crystals: { get: (serial) => board.get('crystals')[serial] || 0, set: (serial, ppm) => board.set('crystals', { ...board.get('crystals'), [serial]: ppm }) },
      // the tuning goes along; another radio keeps its own stages, switches and correction
      async tuning() { await ready; const { gains, switches, settings, ppm, ...tuning } = state.params || {}; return tuning; }, profiles: ownProfiles,
      onBlock(q, perf) { state.local = q; state.perf = perf; paintReceiverCost(); } },
    opened(id) { radios.close(); if (gear.get().current !== id) rail.show('radio'); } });
  const putLocal = window.WaveglassDevicesPage.way('local', { title: say('On this computer'), choose: (key) => nearby.connect(`local:${key}`), acts: (d) => nearby.acts(d) });
  function initLocal() {
    let inspected = null;
    gear.on((s, e) => { // the settings of a device worked by itself
      if (s.inspected !== inspected) { inspected = s.inspected; tellUnit(''); } // what was said of another one
      const link = ['inspect', 'opened'].includes(e.type) && nearby.link(s.inspected);
      if (link && link.params) { unit.paint({ params: link.params }); unit.fill(link.values()); }
    });
    window.addEventListener('pagehide', () => nearby.letGo());
    return nearby.refresh();
  }

  // ---- devices shared by their owner, or with a guest (src/gear/share.js) ----------------------------
  const MEET = JSON.parse($('remote-spec').textContent).rendezvous;
  const share = window.WaveglassShare({ $, say, heard, danger, gear, face, identity: (id) => nearby.identity(id), locks: navigator.locks || null, tabs: window.BroadcastChannel ? new BroadcastChannel('waveglass.share') : null, preset: JSON.parse($('program-spec').textContent).guest_presses, post: MEET && window.isSecureContext ? window.WaveglassRoom.gate(MEET) : null,
    put: (found) => putShared(found), opened(id) { radios.close(); if (gear.get().current !== id) rail.show('radio'); },
    // the public page, wherever this one is served from; the key stands after the #, which reaches no server
    link: (key, radio) => `${document.querySelector('link[rel=canonical]').href}${radio ? `?${new URLSearchParams({ remote: radio.remote })}` : ''}#${new URLSearchParams({ ...(radio && { key: radio.key }), shared: key })}`,
    whose: (id, key) => remotes.whose(id, key) });
  const putShared = window.WaveglassDevicesPage.way('room', { title: say('Shared with you'), choose: (id) => share.choose(id), acts: (d) => share.acts(d) });
  /** A link to somebody's device: its key leaves the address bar once it is read; the rest of the link stays. */
  function openShared() {
    const rest = new URLSearchParams(location.hash.slice(1));
    const key = rest.get('shared');
    if (key) { rest.delete('shared'); history.replaceState(null, '', location.pathname + location.search + (rest.size ? `#${rest}` : '')); }
    return share.join(key);
  }

  // ---- a radio over the internet (src/remote.js) ---------------------------------------------------
  // It takes the place of the page's own source, as one on USB does; leaving it gives that one back.
  const remotes = window.WaveglassRemotes({ $, select: selectRadio, config: JSON.parse($('remote-spec').textContent), say, word, heard, danger,
    wants: () => state.params && { covers: String((state.params.listen || state.params.freq) / 1e6), mode: mode() },
    async join(source) {
      await ready;
      const same = state.src.remote === source.remote;
      const resume = same && !!state.player;
      const waits = same && (resume ? state.params.listen : state.waits); // its key brings another connection, not another radio
      const choice = requested;
      const before = linked === source.remote ? 0 : locked() ? dropped : dialled(); // who came by a link asked for what the link names, and for nothing else
      linked = '';
      await take(source);
      if (state.src !== source) return;
      comeBack(source.remote);
      if (waits && !(resume && hears())) { state.waits = waits; heedSound(); }
      const { ask, its, hz } = askedOf(source.remote, before);
      if (choice && choice === requested && source.remote === choice.id && source.mayTune) {
        cancelRequest();
        const ok = await (choice.band ? tuneTo(choice.band) : its && hz === choice.hz ? bringTo(ask) : setDial(choice.hz, true));
        if (ok) radios.close();
        if (ok) offer.end(); else if (its) { if (window.WaveglassTaken.atWork(state.refused)) offer.pass(state.params); else offerLinked(its); }
      } else {
        if (choice && choice.id !== source.remote) cancelRequest();
        if (its) offerLinked(its);
      }
      if (resume && state.src === source && state.params.listen) await startAudio(true); // a key is no wish to tune
    },
    leave: goHome, changed: () => callsRemote() });
  let linked = ''; // the radio the link that opened the page names, until it answers or another one does
  let dropped = 0; // the frequency that was asked for before a radio that only its key tunes
  let droppedBand = null; // the module it is the frequency of, when a module was asked for
  const dialled = () => state.params && (state.params.listen || state.params.freq);
  /** Where what a link asked is on the radio shown: the one value the card names and the radio is asked for. */
  const placeOf = (ask) => window.WaveglassOffer.place(ask, { range: state.limits.freq, word, shown: (hz) => `${typed.shown(hz)} MHz`,
    opens: (band) => window.WaveglassBandList.opens(band, state.limits.freq), edges: window.WaveglassBandList.edges, its: (band) => heardAs(band).mode,
    bandAt: (hz, module) => window.WaveglassModules.resolve(VIEWS, { freq: hz, listen: hz, rate: 0 }, { named: module }).band,
    brief: (m) => (kinds.hears(m) ? kinds.get(m).short : '') });
  let heededAt = ''; // the radio far away whose receiver take() has found to be somebody's or nobody's
  let stood = null; // where the address the page itself wrote says the radio stood, until that radio answers
  /** A page loaded again: where the radio still stands there, the module and the receiver the reader had stay theirs. */
  function comeBack(id) {
    const was = stood && stood.id === id && stood.tune ? stood : null;
    stood = null;
    if (!was || (was.tune.listen || 0) !== (state.params.listen || 0) || was.tune.freq !== state.params.freq || was.tune.mode !== state.params.mode) return;
    state.hand = state.hand || !!was.hand;
    if (VIEWS.some((b) => b.id === was.module)) state.module = was.module;
    paintModes();
    paintOpen();
    writeUrl();
  }
  const isThere = (its) => window.WaveglassOffer.stands(its, state.params, (a, b) => kinds.get(a).id === kinds.get(b).id);
  /** Whether a tuning to it brought the radio there: a band that is only looked at has its centre where its devices are read. */
  const cameTo = (its) => isThere(its.tuning && !its.tuning.listen ? { ...its, ...window.WaveglassBandList.edges(its.band) } : its);
  /** What a link asked of the radio shown: the place it names there, and beside the key what is not tuned without it. */
  function askedOf(id, before = 0) {
    const ask = offer.of(id);
    const its = ask && placeOf(ask);
    const hz = its ? its.hz : before;
    dropped = hz && hz !== dialled() ? hz : 0;
    droppedBand = (ask && ask.band) || null;
    paintDropped();
    if (its && !its.hz) { shown(ask.band ? beyond(ask.band) : say('The link asked for {1} MHz. This radio receives {2} to {3} MHz.', typed.shown(ask.tune.listen || ask.tune.freq), ...state.limits.freq.map((x) => x / 1e6))); offer.end(); }
    return { ask, its, hz };
  }
  /** What a link asks of a radio far away. A module of the reader's own may still be loading (`views`): the link goes on
   *  without its name, and is asked anew once it is there or known to be missing. */
  function linkAsks(url, link, views) {
    const named = VIEWS.some((b) => b.id === url.module);
    const puts = (its) => { if (url.stood) stood = its; else offer.asks(its); return its; };
    const asked = (band) => window.WaveglassOffer.asked(url.remote, url, band, link);
    if (named || !url.module || !views.loading) { puts(asked(namedBy(url))); return; }
    const first = puts(asked());
    views.done.then(() => {
      if (remotes.wanted() !== url.remote) return; // another radio was chosen
      if (url.stood ? stood !== first : first && offer.open() !== first) return; // it is answered
      if (!puts(asked(namedBy(url))) || url.stood || state.src.remote !== url.remote) return;
      const { its } = askedOf(url.remote);
      if (its) offerLinked(its);
    });
  }
  function offerLinked(its) {
    const job = jobNow();
    if (locked()) offer.hide(); // said beside the way to the key
    // a scan that passes by is not there
    else if (!(job && job.kind === 'scan') && isThere(its)) offer.end();
    else offer.show(its.name, state.params, job);
  }
  /** Tunes the radio shown to what a link asked of it; whether it took it. */
  async function bringTo(ask) {
    if (ask.band) return openBand(ask.band);
    const { hz, band, tuning, receiver } = placeOf(ask);
    return handed(!!ask.hand, async () => {
      const at = tuning.listen ? listenUpdate(hz) : { ...window.WaveglassCarrier.held(tuning, band, RADIOS, { ...state.limits, now: aim() }), entered: band };
      const url = { step: ask.step, tune: { ...at, ...(receiver.mode || !band ? receiver : receiveIn(band)) } };
      fitReceiver(url);
      const ok = await tune(url.tune);
      if (ok) arrived(ask);
      return ok;
    });
  }
  /** The radio is where a link asked, taken over from its job or not: the module it named is the page's now. */
  function arrived({ module, step }) {
    if (VIEWS.some((b) => b.id === module)) { state.module = module; paintOpen(); }
    setStep(step || ownStep());
  }
  function paintDropped() {
    if (!locked()) dropped = 0;
    if (!dropped) droppedBand = null;
    const mhz = (hz) => (hz / 1e6).toFixed(3);
    $('listen-why').classList.toggle('sm:inline', !dropped);
    $('dropped').textContent = droppedBand ? say('{1} was asked for and is not tuned: this radio stays at {2} MHz. Its key allows tuning.', word(droppedBand.label), mhz(dialled()))
      : dropped ? say('{1} MHz was asked for and is not tuned: this radio stays at {2} MHz. Its key allows tuning.', mhz(dropped), mhz(dialled())) : '';
  }
  let waiting = 0; // real radios over the internet that can be heard, while this page has only a simulated one
  function paintWaiting() {
    const n = state.demo ? waiting : 0;
    const text = !n ? '' : n === 1 ? say('1 real radio can be heard: choose it') : say('{1} real radios can be heard: choose one', n);
    for (const id of ['radio-waiting', 'btn-waiting']) $(id).classList.toggle('hidden', !n);
    $('waiting-count').textContent = n || '';
    for (const id of ['waiting-said', 'btn-waiting']) $(id).textContent = text;
  }
  async function askWaiting() { waiting = (await remotes.waiting()).length; paintWaiting(); }
  /** What src/remote.js does about a radio, told to the store: which it calls, and that it gave up. */
  function callsRemote() {
    const id = remotes.wanted() && `remote:${remotes.wanted()}`;
    if (id) {
      gear.send({ type: 'met', id, way: 'remote', name: remotes.wanted(), can: ['spectrum'] });
      if (!state.src || idOf(state.src) !== id) gear.send({ type: 'open', id });
    }
    const why = $('remote-state');
    for (const d of gear.get().devices) {
      if (d.way === 'remote' && d.phase === 'opening' && d.id !== id) gear.send(why.classList.contains('text-fg-danger') ? { type: 'failed', id: d.id, why: why.textContent } : { type: 'closed', id: d.id });
    }
    if (state.src && state.src.remote && !state.src.mayTune) $('remote-key').open = true;
    paintRadios();
  }

  // ---- the selector in the top bar, and the radios kept by their address ---------------------------
  const radios = window.WaveglassRadios({ $, onClose: cancelRequest, wide: window.matchMedia('(min-width: 1024px)') });
  const setup = window.WaveglassSetup({ $, say, word, heard, covered: () => [$('sidebar'), $('rail'), $('main-content'), $('explain')],
    // the public page has no server: an example answers there
    server: () => (state.home && state.home.simulated ? window.WaveglassSetupDemo.create(RECORDS) : null),
    jobs: JOBS, onToggle: () => writeUrl(), async openRadio(id, sound) {
      setup.close();
      await bridges.choose(id);
      if (sound && !state.player) await startAudio(); // its job is to listen: whoever comes hears it at once
    } });
  $('btn-setup').addEventListener('click', () => { radios.close(false); setup.open(); });
  const homeRows = window.WaveglassRadioRows({ attr: 'home', title: say('Built in'), async onChoose(id) {
    if (id === 'server') return goHome();
    return simulated(board.get('tuning'));
  } });
  async function simulated(tuning) {
    const chosen = sim.wish = selectRadio();
    await ready;
    if (!await (state.home.simulated ? takeHome(chosen) : takeSimulated(chosen))) return false;
    if (tuning) await tuneAsLast(tuning);
    radios.close();
    return true;
  }
  async function tuneAsLast({ hand, ...last }) {
    state.hand = !!hand;
    if (await tune(last)) setStep(ownStep());
  }
  const addresses = window.WaveglassAddresses({ board, say, heard, tell: teller('address-state'), at: serverSource, select: selectRadio,
    calling: (url) => gear.send({ type: 'open', id: `address:${url}` }),
    failed(url, why) {
      const id = `address:${url}`;
      if (why) gear.send({ type: 'failed', id, why });
      // a call given up closes no radio that is on the page: that one plays until take() puts another there
      else if (gear.get().current !== id) gear.send({ type: 'closed', id });
    },
    async join(source, status, asked) {
      await ready;
      const shown = await take(source, { status });
      if (shown && asked) radios.close(); // the last radio that comes back by itself takes no open list from its reader
      return shown;
    } });
  $('find-where').textContent = say('At {1}, the address a waveglass server on this computer has unless it was given another. The servers of a network find each other by announcements (UDP beacons), which no page in a browser can hear: a radio on another computer is added by its address.', addresses.HERE.slice(7));
  $('btn-find').addEventListener('click', async () => {
    $('btn-find').disabled = true;
    await addresses.find((text, bad = false) => { $('find-state').textContent = text; danger($('find-state'), bad); });
    $('btn-find').disabled = false;
  });
  $('btn-waiting').addEventListener('click', () => { radios.open(); $('remote-list').querySelector('button').focus(); });
  // "Add a radio" (src/gear/add.js): what each way to connect does here
  const near = (api) => async (type, settings) => { const said = await nearby.add(type.id, api, settings); return { on: !said, said }; };
  adding = window.WaveglassAddRadio({ $, esc, word, say, heard, danger, own: ownDrivers, sources: records,
    any: { label: say('Any radio with a waveglass server'), about: say('its address is enough: it says itself what it is') },
    here: () => ({ codes: window.WaveglassDrivers, browser: { usb: !!browser.usb, serial: !!browser.serial }, served: served && Object.keys(served), keyed: setup.keyed() }),
    changed: () => nearby.refresh(),
    connect: { usb: near('usb'), serial: near('serial'),
      async page(type, settings) { await ready; return { on: await simulated(settings), said: '' }; },
      async address(type, settings, asked) {
        await ready;
        const on = await addresses.open(asked['radio-address']);
        if (on && Object.keys(settings).length) await tune(settings);
        return { on, said: '' }; // why not is told as it is known
      },
      async server(type, settings, asked) {
        const id = await setup.install(type.id, { name: asked['radio-name'], serial: asked['device-serial'], key: asked['admin-key'] }, settings);
        await bridges.choose(id);
        return { on: true, said: say('{1} is added to this server and switched on: it is shown once it answers.', asked['radio-name']) };
      } } });
  /** The types this page's server knows beside the shipped ones: its own drivers folder. */
  async function askServer() {
    if (state.home !== live) return;
    const res = await fetch('api/drivers', { cache: 'no-store' }).catch(() => null);
    if (!res || !res.ok) return; // an older server, or one radio's own process
    served = (await res.json()).drivers;
    adding.paint();
    await nearby.refresh();
  }
  // the way from a radio's own page to the public one, with this radio's address after the #: a
  // browser never sends that part to anybody
  $('radio-public').href = `${ENTITIES.site}${LANG === 'en' ? '' : `${LANG}/`}app/#radio=${encodeURIComponent(location.origin)}`;
  /** What the page opens by itself once it has started; `chosen` is aborted when its reader has chosen a radio meanwhile. */
  async function restore(url, chosen) {
    const link = new URLSearchParams(location.hash.slice(1)).get('radio');
    if (link) {
      history.replaceState(null, '', location.pathname + location.search);
      radios.open();
      radios.add(true);
      const at = addresses.page(link);
      if (at) adding.offer(at);
      return;
    }
    const last = board.get('radio');
    // the last one again, when the page was opened plainly and the browser needs not ask first
    if (!url.bare || chosen.aborted || !last.startsWith('at:')) return;
    const at = last.slice(3);
    const may = !addresses.remote(at) || await addresses.permission() === 'granted';
    if (may && !chosen.aborted) await addresses.choose(at, false);
  }

  /** The key a link carries, after the # or as a parameter; it leaves the address bar as it is read. */
  function takeKey() {
    const q = new URLSearchParams(location.search);
    const h = new URLSearchParams(location.hash.slice(1));
    const inHash = h.has('key');
    const key = h.get('key') || q.get('key') || '';
    if (!inHash && !q.has('key')) return '';
    q.delete('key');
    h.delete('key'); // what else stands after the # is not this key's to clear
    const rest = inHash ? (h.size ? '#' + h : '') : location.hash;
    history.replaceState(null, '', location.pathname + (q.size ? '?' + q : '') + rest);
    return key;
  }
  /** A link to a radio over the internet. */
  async function openRemote(id, key) {
    if (!/^[a-z0-9-]{1,32}$/.test(id)) { linked = ''; offer.end(); return; }
    radios.open();
    // who came by a link came for the radio: the list that lies over it goes, unless its key was not taken
    if (await remotes.choose(id, key || undefined) && (!key || state.src.verified)) radios.close();
    if (!state.src.remote && remotes.wanted() !== id) { linked = ''; offer.end(); } // it will not answer: nothing waits for it
  }

  /** Says which switch of this radio the link asked for in vain, after an error its tune may have shown. */
  function sayHeldBack(link) {
    const held = frontEnd.heldBack(link).join(', ');
    if (held) sayBeside(say('{1} was left as it was: it puts a voltage on the antenna, so no link turns it on or off. That is done by hand.', held));
  }
  /** Says which switch was on when a station was kept and is off now: a recall leaves it to the hand as well. */
  function sayUnpowered(m) {
    const now = frontEnd.powered(state.params);
    const off = frontEnd.heldBack(new URLSearchParams((m.powers || []).filter((k) => !now.includes(k)).map((k) => [k, '1']))).join(', ');
    if (off) sayBeside(say('{1} was on when this station was kept, and is off now: it puts a voltage on the antenna, so a recall does not turn it on. That is done by hand.', off));
  }
  /** A notice after the one that a tune may have shown. */
  function sayBeside(text) {
    const box = $('tune-error');
    const before = box.classList.contains('hidden') ? [] : [box.textContent];
    box.textContent = [...before, text].join(' ');
    box.classList.remove('hidden');
  }

  // ---- boot -----------------------------------------------------------------------------------------
  const PATIENCE_MS = 10000; // after this the page says that it waits for its server
  const ASK_MS = 60000;      // an answer that takes longer is asked for again
  const SOON_MS = 3000;      // what loads longer than this is said to be loading, and holds up nothing that can do without it
  const after = (ms) => new Promise((resolve) => { setTimeout(resolve, ms); });
  /** The radio the page begins with, and its status where that is known. The simulator comes by itself only where
   *  there is no server: nothing answers, or a file does (the public page). A slow server is waited for, but not by
   *  who came for a radio over the internet: that one needs no word of it, so its link goes on. Nor by who chooses
   *  another radio meanwhile (`left`): that one opens, and this server's stays the page's own. The simulator may hang
   *  while it loads: a link waits until `soon` and who chose another not at all, the stand-in is the page's own then, and
   *  it loads on. Who came for nothing else waits for it, and what the page opens by itself (`opens`) goes on. */
  async function pickSource(url, left, soon, opens) {
    let over = false;
    const demo = async () => {
      let open = true;
      const coming = simulatedRadio();
      if (!url.remote) soon.then(() => { if (open && !sim.radio) { silent(sim.said); opens(); } });
      await Promise.race([coming, left, ...(url.remote ? [soon] : [])]);
      open = false;
      return { src: sim.radio || noRadio, status: null };
    };
    // a link does not wait for the one and then for the other
    if (url.remote) soon.then(() => { if (!over) simulatedRadio(); });
    if (url.demo && !url.remote) return demo();
    let waits = false;
    let letGo = null;
    const chosen = new Promise((resolve) => { letGo = resolve; });
    const wait = () => {
      waits = true;
      left.then(() => letGo({ src: live, status: null }));
      $('slow-server-demo').href = demoLink();
      $('slow-server').classList.remove('hidden');
    };
    const late = url.remote ? 0 : setTimeout(wait, PATIENCE_MS);
    const ask = async () => {
      while (!over) {
        try {
          const res = await fetch(bridges.path('api/status'), { cache: 'no-store', signal: AbortSignal.timeout(url.remote ? PATIENCE_MS : ASK_MS) });
          // a refusal in JSON is a server's too: one whose radio bridge does not answer now
          if ((res.headers.get('content-type') || '').includes('json')) {
            waits = true; // a server stands there, also where its answer breaks off
            return { src: live, status: res.ok ? await res.json() : null };
          }
          if (res.status < 500) return demo(); // over it, a proxy tells of a server behind it
        } catch (e) {
          if (!waits && e.name !== 'TimeoutError') return demo();
        }
        if (url.remote) return demo();
        wait();
        await new Promise((r) => setTimeout(r, 2000));
      }
    };
    try {
      return await Promise.race([ask(), chosen]);
    } finally {
      over = true;
      clearTimeout(late);
      $('slow-server').classList.add('hidden');
    }
  }

  const boot = () => start().catch((e) => { begin(); throw e; });
  async function start() {
    initTheme();
    initSidebar();
    initExplain();
    initKeys();
    idle = setTimeout(() => usable(false), 1000); // a radio that answers at once changes nothing to look at
    const key = takeKey(); // first: nothing the page asks for carries it
    const linkOnly = selectRadio(); // a radio the reader chooses from now on is theirs: the link does not tune it
    // nor is anything waited for then that only this page's own radio needs, and that may never answer
    const left = new Promise((resolve) => { linkOnly.addEventListener('abort', () => resolve(false), { once: true }); });
    const unlessLeft = (work) => Promise.race([work, left]);
    await initLocal(); // the list of radios can be opened already: a slow server must not swallow a click in it
    openShared(); // nor keep back a device that comes from its owner's page
    // the same link pasted into this tab differs after the # only, and the browser loads nothing; what is waited for below may never come
    window.addEventListener('hashchange', () => {
      const given = new URLSearchParams(location.hash.slice(1)); // each takes its own out of the address
      if (given.has('shared')) openShared();
      if (given.has('key')) openRemote(readUrl().remote, takeKey());
    });
    const url = readUrl();
    const soon = after(SOON_MS); // one clock for all that a start may wait for
    if (localStorage.getItem('waveglass.bands')) { early = partOf('rhai.wasm'); early.catch(() => {}); } // who uses it hears what went wrong
    let opened = false;
    const opens = () => { if (!opened) restore(url, linkOnly); opened = true; };
    paintSwitch(new URLSearchParams(location.search), url.stood); // the other language opens the same link
    state.rxWhere = url.rxWhere;
    let first = null; // what its server has said already
    ({ src: state.src, status: first } = await pickSource(url, left, soon, opens));
    if (state.src === noRadio) {
      silent(sim.said);
      if (url.bare) sim.last = board.get('tuning');
    } else if (unheard && unheard === sim.said) sounds(); // it took its time
    state.home = state.src;
    state.demo = state.src.simulated;
    $('demo-banner').classList.toggle('hidden', !state.demo || !!state.src.unloaded);
    paintRadios();
    onPage();
    const said = refreshStatus(first); // the answer it began with: a second one could come late, and the link needs it
    const s = await (state.src === live && !first ? unlessLeft(said) : said);
    gear.send({ type: s ? 'opened' : 'lost', id: idOf(state.src) });
    // a server that answers nothing yet: its page shows the controls of a radio, of what is shipped
    takeLimits(s ? s.limits : { ...window.WaveglassDemo.LIMITS, profiles: SHIPPED });
    buildForm(state.limits);
    Object.assign(url.tune, frontEnd.fromUrl(new URLSearchParams(location.search))); // the radio has said its gains
    const link = new URLSearchParams(location.search); // before the address is written anew
    initRadio();
    initDial();
    initMemories();
    initBoard();
    initToken();
    state.params = s ? s.params : null;
    usable(true);
    paintRxWhere();
    paintReceiverCost();
    state.squelch = url.squelch;
    $('in-squelch').value = String(url.squelch);
    // the reader's own modules may come later, but for a link that tunes to one the page does not know yet
    const views = { loading: true, done: ownViews().then(() => { views.loading = false; }) };
    await unlessLeft(Promise.race([views.done, soon]));
    if (views.loading && !linkOnly.aborted && !url.remote && url.module && !VIEWS.some((b) => b.id === url.module)) {
      const why = say('Your own modules are still loading, and the link names a module that may be one of them.');
      shown(why);
      await unlessLeft(views.done);
      gone(why);
    }
    if (url.remote) { // the radio shown until that one answers is not what the link is about, and that one is only offered it
      if (!linkOnly.aborted) {
        linked = url.remote;
        linkAsks({ ...url }, link, views);
        if (!url.stood) url.step = null;
      }
      url.tune = {};
    } else if (!linkOnly.aborted) {
      state.hand = url.hand;
      fromModule(url);
    }
    const theirs = !linkOnly.aborted && !url.tune.freq && !url.tune.mode && heedOthers(s);
    const m = url.tune.mode || (state.params && state.params.mode) || 'wfm';
    setStep(url.step || profile(m).presentation.step);
    if (state.src === live) await unlessLeft(bridges.start(!!s)); // whose radio it is, before a tune takes a token to it
    fitReceiver(url);
    if (url.bare && state.demo && board.get('tuning')) {
      const { hand, ...tune } = board.get('tuning');
      url.tune = tune;
      state.hand = !!hand;
    }
    // a link tunes when it is opened; loading the page again leaves a shared radio where its listeners have it
    const again = (performance.getEntriesByType('navigation')[0] || {}).type === 'reload' && !state.demo && s;
    const tuned = !url.remote && !again && !linkOnly.aborted && Object.keys(url.tune).length > 0 && await unlessLeft(tune(url.tune));
    if (tuned && url.bare) setStep(ownStep()); // of what was heard before, not of the first receiver
    // a link that tuned nothing says now what this radio lacks; the next tune, of something else, must not, nor one of a radio chosen since
    if (state.lacking && state.params && !state.refused && !linkOnly.aborted) sayLacking();
    state.notice = state.lacking = '';
    if (!tuned && state.params) { state.dial = state.params.listen || state.params.freq; fillForm(); writeUrl(); }
    if (theirs && !url.remote) sayTheirs();
    if (!url.remote) sayHeldBack(link);
    applySquelch();
    paintPlay();
    if (url.explain) setExplain(true, true);
    if (url.setup) setup.open();
    setTimeout(() => {
      begin();
      if (url.max) setMax(true, true);
      if (!state.paused) connect();
    }, 30);
    $('btn-pause').addEventListener('click', pause);
    if (url.remote && !linkOnly.aborted) {
      openRemote(url.remote, key).then(() => { if (state.src.remote) sayHeldBack(link); }); // that radio says what switches it has
    } else {
      linked = '';
      offer.end(); // another radio was chosen meanwhile
      if (state.home.simulated) askWaiting();
    }
    paintRadios();
    askServer();
    opens();
    $('btn-max').addEventListener('click', () => setMax(!state.maximized));
    setInterval(follow, 5000);
    setInterval(() => { if (remotes.wanted()) gear.send({ type: 'trying', id: `remote:${remotes.wanted()}` }); gear.send({ type: 'tick' }); }, 1000);
    initWebmcp().catch((e) => { $('webmcp-state').textContent = say('WebMCP failed: {1}', e.message); });
  }

  window.WaveglassApp = { snap, kinds: () => kinds, PRESETS, describeAudio, AGENT };
  document.addEventListener('DOMContentLoaded', boot);
})();
