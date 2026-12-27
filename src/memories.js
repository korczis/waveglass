// Stations kept in this browser, recalled with their mode, step and the receiver's own settings
// (`parameters`). What is kept is the user's own (localStorage); the name shown is the one heard now, else the one it was kept with.
(function () {
  const KEY = 'waveglass.memories';
  const CROSS = '<svg class="w-4 h-4" fill="currentColor" viewBox="0 0 20 20" aria-hidden="true"><path fill-rule="evenodd" d="M4.3 4.3a1 1 0 011.4 0L10 8.6l4.3-4.3a1 1 0 111.4 1.4L11.4 10l4.3 4.3a1 1 0 01-1.4 1.4L10 11.4l-4.3 4.3a1 1 0 01-1.4-1.4L8.6 10 4.3 5.7a1 1 0 010-1.4z" clip-rule="evenodd"/></svg>';

  window.WaveglassMemories = ({ $, say, esc, label, name, page, onChange, onRecall }) => {
    const list = $('memories-list');
    function load() {
      try {
        const kept = JSON.parse(localStorage.getItem(KEY) || '[]');
        return Array.isArray(kept) ? kept.filter((m) => Number.isFinite(m.hz) && typeof m.mode === 'string') : [];
      } catch (_) { return []; }
    }
    function store(kept) {
      localStorage.setItem(KEY, JSON.stringify(kept.sort((a, b) => a.hz - b.hz)));
      paint();
      onChange();
    }
    const find = (hz, mode) => load().find((m) => m.hz === hz && m.mode === mode);
    const without = (hz, mode) => load().filter((m) => !(m.hz === hz && m.mode === mode));
    // The star keeps the station on the dial; on a kept one it forgets it.
    function toggle(m) { store(find(m.hz, m.mode) ? without(m.hz, m.mode) : [...load(), m]); }
    // The station as it is received now, its settings with it, in the place of what was kept of it.
    function keep(m) { store([...without(m.hz, m.mode), m]); }
    // A station kept before its name arrived takes the name when it does.
    function learn(hz, mode, called) {
      const m = find(hz, mode);
      if (m && called && !m.name) store([...without(hz, mode), { ...m, name: called }]);
    }
    function paint() {
      const kept = load();
      $('memories-empty').classList.toggle('hidden', kept.length > 0);
      list.innerHTML = kept.map((m) => {
        const mhz = (m.hz / 1e6).toFixed(3);
        const called = name(m.hz, m.mode) || m.name;
        const forget = say('Forget {1} MHz', mhz);
        return `<li class="flex items-center gap-1">
      <button type="button" data-recall="${m.hz}" data-mode="${esc(m.mode)}" class="flex flex-1 min-w-0 min-h-12 items-center gap-2 px-2 py-1 text-left rounded-base hover:bg-neutral-tertiary-medium">
        <span class="flex-1 min-w-0"><span class="block truncate text-sm font-semibold text-heading">${esc(called || mhz)}</span>
          <span class="block text-xs tabular-nums text-body">${called ? `${mhz} MHz · ` : ''}${esc(label(m.mode))}</span></span></button>${page(m.hz, m.mode)}
      <button type="button" data-forget="${m.hz}" data-mode="${esc(m.mode)}" title="${forget}"
        class="inline-flex h-11 w-11 shrink-0 items-center justify-center text-body rounded-base hover:text-fg-danger hover:bg-neutral-tertiary-medium lg:h-9 lg:w-9">
        <span class="sr-only">${forget}</span>${CROSS}</button></li>`;
      }).join('');
    }
    list.addEventListener('click', (ev) => {
      const b = ev.target.closest('button');
      if (!b) return;
      if (b.dataset.recall) onRecall(find(parseInt(b.dataset.recall, 10), b.dataset.mode));
      else store(without(parseInt(b.dataset.forget, 10), b.dataset.mode));
    });
    return { load, find, toggle, keep, learn, paint };
  };
})();
