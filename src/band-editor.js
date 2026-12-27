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
    const at = (by) => ((hz + by) / 1e6).toFixed(6).replace(/0{1,3}$/, ''); // to the hertz: a sideband steps by 100 Hz
    return `// ${label}\n#{\n  label: ${JSON.stringify(label)},\n  about: "",\n  mhz: ${at(0)}, mode: ${JSON.stringify(mode)},\n`
      + `  // where it holds, MHz, and its channels\n  parts: [segment(${at(-100000)}, ${at(100000)}, ${JSON.stringify(label)})],\n  plan: [channel("1", ${at(0)})],\n`
      + '  // its view: activity, log, channels, density, found and the others of bands/README.md\n  panels: ["activity", "log", "channels"],\n}\n';
  };

  const editor = ({ $, say, scripts, schema, wasm, kinds, lacks, start, onChange }) => {
    const { interpreter, check, complete } = g.WaveglassBands;
    let rhai = null;
    let id = null; // null while a new module has no name yet
    let turn = 0; // counts the scripts opened: what is applied belongs to the one that was open then
    const broken = new Map(); // id -> what is wrong with a kept script that does not run, for the reader to see
    const shipped = (k) => (Object.hasOwn(scripts, k) ? scripts[k] : undefined);
    const kept = () => { try { return JSON.parse(localStorage.getItem(KEY) || '{}') || {}; } catch (_) { return {}; } };
    /** Keeps them, or answers why the browser does not: its storage may be full, or closed to this page. */
    const store = (all) => { try { localStorage.setItem(KEY, JSON.stringify(all)); return null; } catch (e) { return e.message; } };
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
    /** A band shown by `show`, or why the page could not: then the first of the scripts `before` that can be shown stands again. */
    async function shows(show, k, band, before) {
      try { show(k, band); return null; } catch (e) {
        for (const source of before.filter((x) => x !== undefined)) {
          const { band: old } = await run(k, source);
          try { if (old) { show(k, old); return say('The page cannot show it: {1}', e.message); } } catch (_) { /* nor this one: the next */ }
        }
        show(k, null);
        return say('The page cannot show it: {1}', e.message);
      }
    }
    /** Shows every band changed or written in this browser, each on its own: one that does not run stops
     * neither the others nor the page, and is listed in the editor. Answers how many do not run. */
    async function own(show) {
      broken.clear();
      const all = Object.entries(kept()).filter(([k]) => shipped(k) !== undefined || k.startsWith(OWN));
      if (all.length) await load();
      for (const [k, source] of all) {
        const { band, wrong } = await run(k, source);
        const why = band ? await shows(show, k, band, [shipped(k)]) : wrong[0];
        if (why) broken.set(k, why);
      }
      return broken.size;
    }
    function says(lines, good) {
      $('band-errors').innerHTML = '';
      for (const l of lines) { const li = document.createElement('li'); li.textContent = l; $('band-errors').append(li); }
      $('band-errors').className = `space-y-1 text-sm min-h-10 ${good ? 'text-fg-success-strong' : 'text-fg-danger-strong'}`;
    }
    function names() {
      const mine = id === null || shipped(id) === undefined;
      $('band-dialog-title').textContent = mine ? say('Your own module') : say('Edit this view');
      $('band-file').textContent = id === null ? '' : `${mine ? '' : 'bands/'}${id}.rhai`;
      $('band-reset').hidden = id === null;
      $('band-reset').textContent = mine ? say('Delete this module') : say('Back to the original');
      listBroken();
    }
    /** The kept scripts that do not run, each with why, to be mended or taken away. */
    function listBroken() {
      $('band-broken').hidden = !broken.size;
      $('band-broken-list').textContent = '';
      for (const [k, why] of broken) {
        const li = document.createElement('li');
        li.className = 'flex flex-wrap items-center gap-2';
        const text = document.createElement('span');
        text.className = 'flex-1 min-w-0 wrap-anywhere';
        text.textContent = `${k}.rhai: ${why}`;
        li.append(text);
        for (const [label, act] of [[say('Show its script'), () => open(k)], [shipped(k) === undefined ? say('Delete this module') : say('Back to the original'), () => { open(k); reset(); }]]) {
          const b = document.createElement('button');
          b.type = 'button';
          b.className = 'min-h-11 px-2 text-sm font-medium text-fg-brand hover:underline';
          b.textContent = label;
          b.addEventListener('click', act);
          li.append(b);
        }
        $('band-broken-list').append(li);
      }
    }
    async function apply() {
      const source = $('band-script').value;
      const opened = turn; // another script may be open by the time the interpreter is there
      const of = id;
      const tell = (lines, good) => { if (turn === opened) says(lines, good); };
      let ran;
      try { ran = await run(of, source); } catch (e) { failed(e); return; }
      const { band, wrong } = ran;
      if (wrong) { tell(wrong); return; }
      if (of === null && Object.hasOwn(kept(), band.id)) { tell([say('You already have a module called {1}: give this one another label.', band.label)]); return; }
      // shown first and kept after: a script the page cannot show must not wait in the browser for the next start
      const why = await shows(onChange, band.id, band, [kept()[band.id], shipped(band.id)]);
      if (why) { tell([why]); return; }
      broken.delete(band.id);
      const lost = store({ ...kept(), [band.id]: source });
      if (turn === opened) id = band.id;
      names();
      tell([lost === null ? say('The view runs your version. It stays in this browser.') : say('The view runs your version, but this browser did not keep it: {1}', lost)], lost === null);
    }
    const unforgotten = () => says([say('This browser could not forget your version: check the storage of this site.')]);
    async function reset() {
      const gone = id;
      // read when it is dropped: another band may be changed while the interpreter loads
      const drop = () => {
        const { [gone]: _, ...rest } = kept();
        const lost = store(rest);
        if (lost === null) broken.delete(gone);
        return lost;
      };
      if (shipped(gone) === undefined) {
        if (drop() !== null) { unforgotten(); return; }
        $('band-dialog').close();
        onChange(gone, null);
        return;
      }
      let original;
      try { original = await run(gone, scripts[gone]); } catch (e) { failed(e); return; }
      const lost = drop();
      if (lost === null) onChange(gone, original.band);
      if (id !== gone) return; // the editor shows another band by now
      if (lost !== null) { unforgotten(); return; }
      names();
      $('band-script').value = scripts[gone];
      says([say('The original is back.')], true);
    }
    function show(source) {
      turn += 1;
      $('band-script').value = source;
      says([]);
      names();
      load().catch(failed);
      if (!$('band-dialog').open) $('band-dialog').showModal();
    }
    function open(bandId) { id = bandId; show(kept()[id] || scripts[id]); if (broken.has(id)) says([broken.get(id)]); }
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
