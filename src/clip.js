// The recorder's controls: one button that starts and ends a recording, the arrow beside it with the formats
// (src/recorder.js FORMATS, those this browser has), and the card with the time, the size and the file. A
// recording lasts until it is ended; a change of station goes on in the same file. WAV and FLAC take the source's own
// samples and say what is missing in them (src/whole.js); the browser's encoders take the sound as it is played.
//
//   const clip = WaveglassClip({ $, say, board, rate, channels, player, facts })
//   clip.toggle()   clip.finish()   clip.paint()     player: () => the player or null
//   await clip.settled(ms)   until the recording that ended has its file, `ms` at the most
//                                                    facts: () => ({ freq, mode, label }) of what plays
(function (g) {
  const { offered, format, clock, size } = g.WaveglassRecorder;
  const ITEM = 'flex w-full min-h-11 items-center justify-between gap-6 px-3 py-1.5 text-left rounded-base hover:bg-neutral-tertiary-medium focus:bg-neutral-tertiary-medium aria-checked:bg-brand-softer lg:min-h-9';

  const LOOK_MS = 250;

  g.WaveglassClip = ({ $, say, board, rate, channels, player, facts }) => {
    let now = null;     // the recording: { sink, whole, untap, freq, mode, label, started, format }
    let closing = null; // the recording that ended and has no file yet: a promise of its end
    let look = 0;       // the clock of the card
    let url = '';
    let told = false;   // the card says how a recording went: the hint does not write over it
    const button = $('btn-record');
    const menu = $('record-formats');
    const arrow = $('btn-record-format');
    const state = (text) => { if ($('record-state').textContent !== text) $('record-state').textContent = text; };
    const seconds = (n) => { const s = Math.max(0.01, n / rate); return s.toFixed(s < 0.1 ? 2 : 1); };
    /** What is missing in a recording so far, or in all of it once it is over. */
    function missing(it, f, over, quiet = 0) {
      const { waiting, known, end, exact, doubt } = it;
      const { gaps: number, lost, open, left, joins, between } = g.WaveglassWhole.sum(it);
      const said = [];
      if (joins) said.push(say('{1} parts, for the radio was tuned, started or connected again, with {2} s of silence between them', joins + 1, seconds(between)));
      if (number === 1) said.push(open ? say('1 gap, nobody knows how long') : say('1 gap, {1} s missing', seconds(lost)));
      else if (number) said.push(say('{1} gaps, {2} s missing', number, seconds(lost)));
      if (open && number > 1) said.push(say('of {1} of them nobody knows how long', open));
      if (left) said.push(say('{1} s of it are too long for silence and left out of the file', seconds(left)));
      if (end && f.whole) said.push(say('the end is not proven'));
      if (quiet) said.push(say('nothing has come for {1} s', quiet.toFixed(0)));
      if (waiting) said.push(say('{1} s asked for again', seconds(waiting)));
      if (!known) said.push(say('this radio does not say what else was lost'));
      else if (!f.whole) said.push(say('as it was played'));
      else if (exact) said.push(say('Exact: nothing was lost between the radio and this file'));
      else if (!said.length || (doubt && !joins)) said.push(over || doubt ? say('it is not proven that nothing is missing') : say('whole so far'));
      return said.join(' · ');
    }
    const stay = (ev) => { ev.preventDefault(); }; // leaving the page would lose what is being recorded
    const links = (shown) => { for (const id of ['clip-link', 'oscilla-link']) $(id).classList.toggle('hidden', !shown); };

    function paint() {
      button.disabled = !!closing || (!player() && !now);
      button.setAttribute('aria-pressed', String(!!now));
      $('record-label').textContent = now ? say('Stop recording') : say('Record');
      arrow.disabled = !!now || !!closing;
      $('record-format').textContent = format(board.get('format')).label;
      if (now) show();
      else if (!told) state(player() ? say('R records what you hear, for as long as you like.') : say('Listen first; R records what you hear, for as long as you like.'));
    }
    /** The card of a recording under way. It is painted by the clock: an outage brings no block that would. */
    function show() {
      const told = now.whole.told();
      state(`${say('recording {1}, {2} of {3}', clock(told.frames / rate), size(now.sink.bytes()), now.format.label)} · ${missing(told, now.format, false, now.whole.quiet())}`);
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
      const whole = g.WaveglassWhole({ rate, channels, write: sink.write, again: f.whole ? from.again : null, after: from.newest() });
      now = { ...facts(), sink, whole, format: f, started: new Date() };
      now.untap = from.raw(whole.take);
      look = setInterval(show, LOOK_MS);
      links(false);
      $('clip-toast').classList.remove('hidden'); // a card over the page, so a recording moves nothing
      g.addEventListener('beforeunload', stay);
      paint();
    }
    function finish() {
      if (!now) return closing || Promise.resolve();
      const done = now;
      now = null;
      closing = close(done);
      paint();
      return closing;
    }
    async function close(done) {
      clearInterval(look);
      const { waiting } = done.whole.told();
      if (done.whole.quiet()) state(say('the radio is asked whether the end is missing'));
      if (waiting) state(say('{1} s that were lost on the way are asked for again', seconds(waiting)));
      await done.whole.finish();
      done.untap();
      const it = done.whole.told();
      const blob = await done.sink.close(it);
      closing = null;
      g.removeEventListener('beforeunload', stay); // what was lost may be waited for a minute, and there is no file before
      if (it.frames && blob.size) {
        if (url) URL.revokeObjectURL(url);
        url = URL.createObjectURL(blob);
        const link = $('clip-link');
        const long = clock(it.frames / rate);
        const mhz = (done.freq / 1e6).toFixed(4);
        link.href = url;
        link.download = `waveglass-${mhz}MHz-${done.mode}-${done.started.toISOString().replace(/[-:]|\..*/g, '')}.${done.format.extension}`;
        link.textContent = say('Save {1} ({2}, {3})', done.format.label, long, size(blob.size));
        links(true);
        state(`${say('{1} at {2} kHz, stereo, {3} at {4} MHz', long, rate / 1000, done.label, mhz)} · ${missing(it, done.format, true)}`);
      } else state(say('nothing was received; nothing saved'));
      paint();
    }
    const toggle = () => { if (now) return finish(); if (player() && !closing) start(); return undefined; };

    async function settled(ms) {
      if (!closing) return;
      let late;
      await Promise.race([closing, new Promise((r) => { late = setTimeout(r, ms); })]);
      clearTimeout(late);
    }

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
    return { toggle, finish, paint, settled };
  };
})(globalThis);
