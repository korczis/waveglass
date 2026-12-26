// The scripts of the modules, in the page: the one in view is changed, a new one is written or opened from
// a file. Each is evaluated by the interpreter the build runs (native/rhai, as wasm, loaded when the editor
// opens), checked by the same contract, and kept in this browser. A script computes data in a sandbox; it
// reaches no page, no network and no radio, and no address carries one (ADR 0006).
//
//   WaveglassBandEditor.idOf(label)          the id of a module written here: own-<its label>
//   WaveglassBandEditor.template(now)        a script that works at { hz, mode, label }, to start from
//   WaveglassBandEditor({ … })               { open(id), create(), own() }; onChange(id, band) after each
//                                            change, with null once a module written here is deleted
(function (g) {
  const KEY = 'waveglass.bands';
  const OWN = 'own-';

  const idOf = (label) => OWN + (label.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'module');
  const template = ({ hz, mode, label }) => {
    const at = (by) => ((hz + by) / 1e6).toFixed(3);
    return `// ${label}\n#{\n  label: ${JSON.stringify(label)},\n  about: "",\n  mhz: ${at(0)}, mode: ${JSON.stringify(mode)},\n`
      + `  // where it holds, MHz, and its channels\n  parts: [segment(${at(-100000)}, ${at(100000)}, ${JSON.stringify(label)})],\n  plan: [channel("1", ${at(0)})],\n`
      + '  // its view: activity, log, channels, density, found and the others of bands/README.md\n  panels: ["activity", "log", "channels"],\n}\n';
  };

  const editor = ({ $, say, scripts, schema, wasm, kinds, lacks, start, onChange }) => {
    const { interpreter, check, complete } = g.WaveglassBands;
    let rhai = null;
    let id = null; // null while a new module has no name yet
    const kept = () => { try { return JSON.parse(localStorage.getItem(KEY) || '{}') || {}; } catch (_) { return {}; } };
    const store = (all) => localStorage.setItem(KEY, JSON.stringify(all));
    const load = async () => { rhai = rhai || await interpreter(await wasm()); return rhai; };
    const failed = (e) => says([say('The interpreter did not load: {1}', e.message)]);

    /** A script's band, or what is wrong with it. */
    async function run(bandId, source) {
      const { ok, error } = (await load())(source);
      if (error) return { wrong: [error.line ? say('Line {1}: {2}', error.line, error.message) : error.message] };
      const wrong = check(ok, schema);
      for (const k of ['mode', 'hear']) if (!wrong.length && ok[k] !== undefined && !kinds().has(ok[k])) wrong.push(say('{1} is no receiver of this radio: {2}', ok[k], kinds().list.map((p) => kinds().name(p.id)).join(', ')));
      const band = !wrong.length && complete(bandId || idOf(ok.label), ok, kinds());
      if (band) wrong.push(...lacks(band));
      return wrong.length ? { wrong } : { band };
    }
    /** The bands changed or written in this browser, by id: one that no longer runs is left out. */
    async function own() {
      const out = {};
      for (const [k, source] of Object.entries(kept())) {
        if (scripts[k] === undefined && !k.startsWith(OWN)) continue;
        const { band } = await run(k, source);
        if (band) out[k] = band;
      }
      return out;
    }
    function says(lines, good) {
      $('band-errors').innerHTML = '';
      for (const l of lines) { const li = document.createElement('li'); li.textContent = l; $('band-errors').append(li); }
      $('band-errors').className = `space-y-1 text-sm min-h-10 ${good ? 'text-fg-success-strong' : 'text-fg-danger-strong'}`;
    }
    function names() {
      const mine = id === null || scripts[id] === undefined;
      $('band-dialog-title').textContent = mine ? say('Your own module') : say('Edit this view');
      $('band-file').textContent = id === null ? '' : `${mine ? '' : 'bands/'}${id}.rhai`;
      $('band-reset').hidden = id === null;
      $('band-reset').textContent = mine ? say('Delete this module') : say('Back to the original');
    }
    async function apply() {
      const source = $('band-script').value;
      let ran;
      try { ran = await run(id, source); } catch (e) { failed(e); return; }
      const { band, wrong } = ran;
      if (wrong) { says(wrong); return; }
      if (id === null && kept()[band.id] !== undefined) { says([say('You already have a module called {1}: give this one another label.', band.label)]); return; }
      id = band.id;
      store({ ...kept(), [id]: source });
      names();
      says([say('The view runs your version. It stays in this browser.')], true);
      onChange(id, band);
    }
    async function reset() {
      const { [id]: _, ...rest } = kept();
      const gone = id;
      if (scripts[gone] === undefined) {
        store(rest);
        $('band-dialog').close();
        onChange(gone, null);
        return;
      }
      let original;
      try { original = await run(gone, scripts[gone]); } catch (e) { failed(e); return; }
      store(rest);
      $('band-script').value = scripts[gone];
      says([say('The original is back.')], true);
      onChange(gone, original.band);
    }
    function show(source) {
      $('band-script').value = source;
      says([]);
      names();
      load().catch(failed);
      if (!$('band-dialog').open) $('band-dialog').showModal();
    }
    function open(bandId) { id = bandId; show(kept()[id] || scripts[id]); }
    function create(source) { id = null; show(source || template(start())); }
    function save() {
      const a = document.createElement('a');
      a.href = URL.createObjectURL(new Blob([$('band-script').value], { type: 'text/plain' }));
      a.download = `${id || 'module'}.rhai`;
      a.click();
      URL.revokeObjectURL(a.href);
    }
    $('band-apply').addEventListener('click', apply);
    $('band-reset').addEventListener('click', reset);
    $('band-new').addEventListener('click', () => create());
    $('band-save').addEventListener('click', save);
    $('band-open').addEventListener('change', async (e) => {
      const [file] = e.target.files;
      if (file) create(await file.text());
      e.target.value = ''; // the same file again is a change too
    });
    $('band-close').addEventListener('click', () => $('band-dialog').close());
    $('band-dialog').addEventListener('keydown', (e) => {
      e.stopPropagation(); // the page's shortcuts are not for text
      if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); apply(); }
    });
    return { open, create: () => create(), own };
  };
  g.WaveglassBandEditor = Object.assign(editor, { idOf, template });
})(globalThis);
