// Edit this view: the script of the band in view, evaluated by the interpreter the build runs
// (native/rhai, as wasm, loaded when the editor opens), checked by the same contract, and kept in
// this browser. A script computes data in a sandbox; it reaches no page, no network and no radio.
(function () {
  const KEY = 'waveglass.bands';

  window.WaveglassBandEditor = ({ $, say, scripts, schema, wasm, kinds, onChange }) => {
    const { interpreter, check, complete } = window.WaveglassBands;
    let rhai = null;
    let id = null;
    const kept = () => { try { return JSON.parse(localStorage.getItem(KEY) || '{}') || {}; } catch (_) { return {}; } };
    /** Whether the browser keeps them: its storage may be full, or closed to this page. */
    const store = (all) => { try { localStorage.setItem(KEY, JSON.stringify(all)); return true; } catch (_) { return false; } };
    const load = async () => { rhai = rhai || await interpreter(await wasm()); return rhai; };

    /** A script's band, or what is wrong with it. */
    async function run(bandId, source) {
      const { ok, error } = (await load())(source);
      if (error) return { wrong: [error.line ? say('Line {1}: {2}', error.line, error.message) : error.message] };
      const wrong = check(ok, schema);
      for (const k of ['mode', 'hear']) if (!wrong.length && ok[k] !== undefined && !kinds().has(ok[k])) wrong.push(say('{1} is no receiver of this radio: {2}', ok[k], kinds().list.map((p) => kinds().name(p.id)).join(', ')));
      return wrong.length ? { wrong } : { band: complete(bandId, ok, kinds()) };
    }
    /** The bands changed in this browser, by id: one that no longer runs is left out. */
    async function own() {
      const out = {};
      for (const [k, source] of Object.entries(kept())) {
        if (scripts[k] === undefined) continue;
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
    async function apply() {
      const source = $('band-script').value;
      const of = id; // another band may be open by the time the interpreter is there
      const { band, wrong } = await run(of, source);
      // told once it is so: a version the browser does not keep is not the view either
      const bad = wrong || (store({ ...kept(), [of]: source }) ? null : [say('This browser did not keep your version, so the view stays as it was: its storage is full or closed to this page.')]);
      if (of === id) says(bad || [say('The view runs your version. It stays in this browser.')], !bad);
      if (bad) return;
      onChange(of, band);
    }
    async function reset() {
      const { [id]: _, ...rest } = kept();
      if (!store(rest)) { says([say('This browser could not forget your version: check the storage of this site.')]); return; }
      $('band-script').value = scripts[id];
      says([say('The original is back.')], true);
      onChange(id, (await run(id, scripts[id])).band);
    }
    function open(bandId) {
      id = bandId;
      $('band-script').value = kept()[id] || scripts[id];
      says([]);
      $('band-file').textContent = `bands/${id}.rhai`;
      load().catch((e) => says([say('The interpreter did not load: {1}', e.message)]));
      $('band-dialog').showModal();
    }
    $('band-apply').addEventListener('click', apply);
    $('band-reset').addEventListener('click', reset);
    $('band-close').addEventListener('click', () => $('band-dialog').close());
    $('band-dialog').addEventListener('keydown', (e) => {
      e.stopPropagation(); // the page's shortcuts are not for text
      if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); apply(); }
    });
    return { open, own, has: (bandId) => scripts[bandId] !== undefined };
  };
})();
