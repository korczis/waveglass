// Receivers of your own: a package (a short Rhai script, profiles/README.md) is written or opened here,
// checked, and put in, for the radio the page shows: a server's, with the admin key its settings hold,
// or for the radios of this page itself, kept in this browser. A package names blocks that are already
// there and their values; it brings no program.
(function () {
  const ADMIN = 'waveglass.admin'; // src/setup.js keeps it, for this tab

  /** The packages of this page's own server. */
  function onServer(changed) {
    async function ask(method, path, body) {
      const res = await fetch(`api/profiles${path}`, { method, body: body && JSON.stringify(body),
        headers: { Authorization: `Bearer ${sessionStorage.getItem(ADMIN) || ''}`, ...(body && { 'Content-Type': 'application/json' }) } });
      const said = await res.json().catch(() => ({}));
      if (!res.ok) throw Object.assign(new Error(said.error || res.statusText), { status: res.status, refusals: said.refusals || [] });
      await changed();
      return said;
    }
    return { install: (source, accept) => ask('POST', '', { source, ...(accept && { accept_rules: true }) }), remove: (id) => ask('DELETE', `/${encodeURIComponent(id)}`) };
  }

  window.WaveglassProfileEditor = ({ $, say, word, heard, esc, start, target }) => {
    const box = $('profile-dialog');
    function says(lines, good) {
      $('profile-errors').innerHTML = '';
      for (const l of lines) { const li = document.createElement('li'); li.textContent = l; $('profile-errors').append(li); }
      $('profile-errors').className = `mt-2 space-y-1 text-sm min-h-10 ${good ? 'text-fg-success-strong' : 'text-fg-danger-strong'}`;
    }
    const failed = (e) => says(e.status === 401 ? [say('Only who runs this server may add receivers: enter its admin key in Radio settings first.')]
      : e.refusals && e.refusals.length ? e.refusals.map((r) => [r.field ? `${r.field}: ` : '', heard(r.message), r.remedy ? ` ${heard(r.remedy)}` : ''].join(''))
        : [e.line ? say('Line {1}: {2}', e.line, heard(e.message)) : heard(e.message)]);
    function paint() {
      const own = target().own();
      $('profile-list').innerHTML = own.map((p) => `<li class="flex flex-wrap items-center gap-2 py-1"><span class="min-w-0 flex-1"><span class="block truncate text-sm font-medium text-heading">${esc(word(p.label || p.id))}</span>
        <code class="block truncate text-xs text-body">${esc(p.id)}</code>${p.broken ? `<span class="block text-xs text-fg-danger-strong">${esc(heard(p.broken))}</span>` : ''}</span>
        ${p.source ? `<button type="button" data-edit="${esc(p.id)}" class="inline-flex min-h-11 items-center px-3 text-sm font-medium text-heading rounded-base hover:bg-neutral-tertiary-medium">${esc(say('Edit'))}<span class="sr-only"> ${esc(p.id)}</span></button>` : ''}
        <button type="button" data-remove="${esc(p.id)}" class="inline-flex min-h-11 items-center px-3 text-sm font-medium text-fg-danger-strong rounded-base hover:bg-neutral-tertiary-medium">${esc(say('Remove'))}<span class="sr-only"> ${esc(p.id)}</span></button></li>`).join('')
        || `<li class="text-sm text-body">${esc(say('None yet. The text below is an example that works.'))}</li>`;
      $('profile-where').textContent = target().where;
    }
    // A package that decides by its own expressions is shown with them first; the second press, on the same
    // text, takes it.
    let seen = null;
    const asked = (source) => {
      seen = source;
      $('profile-put').textContent = source === null ? say('Check and add') : say('Add it with these expressions');
    };
    function warn(rules) {
      says([say('This package decides by expressions of its own. They only compute: they cannot transmit, change the radio or reach a file or the network. Read them, then add it.'),
        ...Object.entries(rules).map(([name, text]) => `${word((window.WaveglassProfiles.RULES[name] || { about: name }).about)}: ${text}`)]);
    }
    async function put() {
      $('profile-put').disabled = true;
      const source = $('profile-source').value;
      try {
        const p = await target().install(source, seen === source);
        asked(null);
        says([say('{1} is in: choose it beside the dial.', p.label || p.id)], true);
      } catch (e) {
        const carries = (e.refusals || []).find((r) => r.code === 'carries_rules');
        asked(carries ? source : null);
        if (carries) warn(carries.value); else failed(e);
      }
      $('profile-put').disabled = false;
      paint();
    }
    $('profile-put').addEventListener('click', put);
    $('profile-source').addEventListener('input', () => { if (seen !== null) { asked(null); says([]); } });
    $('profile-list').addEventListener('click', async (e) => {
      const b = e.target.closest('button');
      if (!b) return;
      if (b.dataset.edit) { $('profile-source').value = target().own().find((p) => p.id === b.dataset.edit).source; $('profile-source').focus(); return; }
      try { await target().remove(b.dataset.remove); says([say('Removed.')], true); } catch (err) { failed(err); }
      paint();
    });
    $('profile-file').addEventListener('change', async (e) => {
      const [file] = e.target.files;
      if (file) { $('profile-source').value = await file.text(); asked(null); }
      e.target.value = ''; // the same file again is a change too
      says([]);
    });
    $('profile-close').addEventListener('click', () => box.close());
    box.addEventListener('keydown', (e) => {
      e.stopPropagation(); // the page's shortcuts are not for text
      if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); put(); }
    });
    $('btn-profiles').addEventListener('click', () => {
      const text = $('profile-source');
      if (!text.value) { text.value = start; text.setSelectionRange(0, 0); } // read from its first line
      says([]);
      paint();
      box.showModal();
    });
  };
  window.WaveglassProfileEditor.onServer = onServer;
})();
