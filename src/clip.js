// The recorder's controls: one button that starts and ends a recording, the arrow beside it with the formats
// (src/recorder.js FORMATS, those this browser has), and the card with the time, the size and the file. A
// recording lasts until it is ended; a change of station goes on in the same file.
//
//   const clip = WaveglassClip({ $, say, board, rate, channels, player, facts })
//   clip.toggle()   clip.finish()   clip.paint()     player: () => the player or null
//                                                    facts: () => ({ freq, mode, label }) of what plays
(function (g) {
  const { offered, format, clock, size } = g.WaveglassRecorder;
  const ITEM = 'flex w-full min-h-11 items-center justify-between gap-6 px-3 py-1.5 text-left rounded-base hover:bg-neutral-tertiary-medium focus:bg-neutral-tertiary-medium aria-checked:bg-brand-softer lg:min-h-9';

  g.WaveglassClip = ({ $, say, board, rate, channels, player, facts }) => {
    let now = null;     // the recording: { sink, frames, untap, freq, mode, label, started, format }
    let closing = false;
    let url = '';
    let told = false;   // the card says how a recording went: the hint does not write over it
    const button = $('btn-record');
    const menu = $('record-formats');
    const arrow = $('btn-record-format');
    const state = (text) => { if ($('record-state').textContent !== text) $('record-state').textContent = text; };
    const stay = (ev) => { ev.preventDefault(); }; // leaving the page would lose what is being recorded
    const links = (shown) => { for (const id of ['clip-link', 'oscilla-link']) $(id).classList.toggle('hidden', !shown); };

    function paint() {
      button.disabled = closing || (!player() && !now);
      button.setAttribute('aria-pressed', String(!!now));
      $('record-label').textContent = now ? say('Stop recording') : say('Record');
      arrow.disabled = !!now || closing;
      $('record-format').textContent = format(board.get('format')).label;
      if (!told) state(player() ? say('R records what you hear, for as long as you like.') : say('Listen first; R records what you hear, for as long as you like.'));
    }
    function start() {
      const f = format(board.get('format'));
      const from = player();
      let sink;
      told = true;
      try { sink = f.open({ rate, channels, stream: () => from.stream() }); } catch (e) {
        $('clip-toast').classList.remove('hidden');
        state(say('this format cannot be recorded here: {1}', e.message));
        return;
      }
      now = { ...facts(), sink, format: f, frames: 0, started: new Date() };
      const mine = now;
      let shown = '';
      now.untap = from.tap((f32) => {
        mine.frames += f32.length / channels;
        sink.write(f32);
        const at = clock(mine.frames / rate);
        if (at !== shown) { shown = at; state(say('recording {1}, {2} of {3}', at, size(sink.bytes()), f.label)); }
      });
      links(false);
      $('clip-toast').classList.remove('hidden'); // a card over the page, so a recording moves nothing
      g.addEventListener('beforeunload', stay);
      paint();
    }
    async function finish() {
      if (!now) return;
      const done = now;
      now = null;
      closing = true;
      done.untap();
      g.removeEventListener('beforeunload', stay);
      paint();
      const blob = await done.sink.close();
      closing = false;
      if (done.frames && blob.size) {
        if (url) URL.revokeObjectURL(url);
        url = URL.createObjectURL(blob);
        const link = $('clip-link');
        const long = clock(done.frames / rate);
        const mhz = (done.freq / 1e6).toFixed(4);
        link.href = url;
        link.download = `waveglass-${mhz}MHz-${done.mode}-${done.started.toISOString().replace(/[-:]|\..*/g, '')}.${done.format.extension}`;
        link.textContent = say('Save {1} ({2}, {3})', done.format.label, long, size(blob.size));
        links(true);
        state(say('{1} at {2} kHz, stereo, {3} at {4} MHz', long, rate / 1000, done.label, mhz));
      } else state(say('nothing was received; nothing saved'));
      paint();
    }
    const toggle = () => { if (now) return finish(); if (player() && !closing) start(); return undefined; };

    const items = () => [...menu.querySelectorAll('button')];
    function list() {
      const chosen = format(board.get('format')).id;
      menu.textContent = '';
      for (const f of offered()) {
        const b = g.document.createElement('button');
        b.type = 'button'; b.className = ITEM;
        b.setAttribute('role', 'menuitemradio');
        b.setAttribute('aria-checked', String(f.id === chosen));
        b.dataset.format = f.id;
        b.innerHTML = '<span class="text-sm font-medium text-heading"></span><span class="text-xs text-body"></span>';
        b.firstChild.textContent = f.label;
        b.lastChild.textContent = f.about(say);
        b.addEventListener('click', () => { board.set('format', f.id); menu.hidePopover(); paint(); });
        menu.append(b);
      }
    }
    menu.addEventListener('beforetoggle', (ev) => { if (ev.newState === 'open') list(); });
    menu.addEventListener('toggle', (ev) => {
      const open = ev.newState === 'open';
      arrow.setAttribute('aria-expanded', String(open));
      if (!open) return;
      const at = arrow.getBoundingClientRect();
      const under = at.bottom + 4;
      menu.style.left = `${Math.max(8, at.right - menu.offsetWidth)}px`;
      menu.style.top = `${under + menu.offsetHeight > g.innerHeight ? Math.max(8, at.top - 4 - menu.offsetHeight) : under}px`;
      items().find((b) => b.getAttribute('aria-checked') === 'true').focus();
    });
    menu.addEventListener('keydown', (ev) => {
      const all = items();
      const at = all.indexOf(g.document.activeElement);
      const to = { ArrowDown: at + 1, ArrowUp: at - 1, Home: 0, End: all.length - 1 }[ev.key];
      if (to === undefined) return;
      ev.preventDefault();
      ev.stopPropagation(); // the arrows tune the radio elsewhere
      all[(to + all.length) % all.length].focus();
    });
    button.addEventListener('click', toggle);
    $('clip-close').addEventListener('click', () => { finish(); $('clip-toast').classList.add('hidden'); });
    paint();
    return { toggle, finish, paint };
  };
})(globalThis);
