// The driver of a Flipper Zero on this computer's USB (src/gear/local.js says what a driver is), and the
// controls only such a device has: what its receiver hears (433.92 MHz at first), the recordings on its card and sending one. They stand in the pane of the device that is
// open. A send takes two clicks: one says what will go on the air, the next puts it there
// (src/flipper/air.js).
//   wait       how long an answer may take, ms (src/flipper/link.js)
(function (g) {
  'use strict';
  const W = g.WaveglassFlipperWire;
  const USB = { usbVendorId: 0x0483, usbProductId: 0x5740 };
  const LINE = { baudRate: 230400, bufferSize: 65536 }; // the browser's own 255 bytes are less than a frame
  const PAUSE_MS = 500;
  const HOME = '/ext/subghz';
  const QUIET_MS = 120; // a packet's text is whole when this long nothing follows
  const SAME_MS = 2000; // a remote repeats its packet while it is held: one row, counted
  const ROWS = 50;
  const ROW = 'flex w-full min-h-11 items-center justify-between gap-2 px-2 text-left text-sm text-heading rounded-base hover:bg-neutral-tertiary-medium focus:outline-none focus-visible:ring-2 focus-visible:ring-brand';

  /** `open(port, { note, gone })` connects one; one at a time. */
  function make({ $, say, heard, danger, wait, face }) {
    let port = null;
    let link = null;
    let air = null;
    let hooks = null;
    let own = null; // its screen and buttons in the pane (src/gear/face.js)
    let ear = null; // while it listens: { text, timer, last }
    let chosen = null; // the recording shown: { path, ticket }
    const show = (id, on) => $(id).classList.toggle('hidden', !on);
    function state(id, text, bad = false) { $(id).textContent = text; danger($(id), bad); }

    function paint() {
      show('unit-listen', !!link);
      if (own) own.rest(!!ear); // the device does one or the other
      show('unit-card', !!link && !ear);
      $('btn-unit-listen').textContent = ear ? say('Stop listening') : say('Start listening');
      if (!link) choose(null);
    }
    function choose(file) {
      chosen = file;
      show('unit-send', !!file);
      show('unit-agree', false);
      state('unit-air', '');
    }
    /** What a reader asked of the device: its failure is said where they look. */
    const doing = (id, fn) => async (...args) => { try { await fn(...args); } catch (e) { state(id, heard(e.message), true); } };

    /** Why there is no connection, by the browser's name for it, in words that say what to do. */
    const why = (e) => (e.held ? say('another program or tab holds the Flipper: close qFlipper and other pages that use it, then try again') : heard(e.message));
    /** Unplugged, or its session broke. */
    async function gone(error) {
      const [old, tell] = [port, hooks];
      if (!old) return; // said already
      port = null; link = null; air = null;
      deaf();
      faceless();
      await old.close().catch(() => {}); // an unplugged port may refuse to close
      tell.gone(heard(error.message));
    }
    function faceless() { if (own) own.end(); own = null; }
    /** It listens no more. */
    function deaf() {
      if (ear) { clearTimeout(ear.timer); state('unit-ear', ''); }
      ear = null;
      paint();
    }
    function packet(p) {
      const now = Date.now();
      const { last } = ear;
      if (last && last.name === p.name && last.key === p.key && now - last.at < SAME_MS) {
        last.at = now;
        last.times += 1;
        last.count.textContent = `×${last.times}`;
        return;
      }
      const li = document.createElement('li');
      li.className = 'py-2';
      const line = (className, text) => { const el = document.createElement('p'); el.className = className; el.textContent = text; li.append(el); return el; };
      line('text-sm font-semibold text-heading break-words', p.bits ? `${p.name} · ${p.bits} bit` : p.name);
      if (p.key) line('font-mono text-sm text-heading break-all', p.key);
      if (p.about) line('text-xs text-body break-words', p.about);
      line('text-xs text-body tabular-nums', `${new Date(now).toLocaleTimeString()} · ${ear.mhz} MHz`);
      const count = line('text-xs font-semibold text-fg-brand tabular-nums', '');
      ear.last = { ...p, at: now, times: 1, count };
      $('unit-heard').replaceChildren(li, ...[...$('unit-heard').children].slice(0, ROWS - 1));
    }
    async function listen() {
      const mhz = Number($('unit-mhz').value);
      ear = { mhz, text: '', timer: 0, last: null };
      paint();
      state('unit-ear', say('opening…'));
      try {
        await link.listen(Math.round(mhz * 1e6), (text) => {
          ear.text += text;
          clearTimeout(ear.timer);
          ear.timer = setTimeout(() => { const all = ear.text; ear.text = ''; g.WaveglassFlipperAir.packets(all).forEach(packet); }, QUIET_MS);
        });
        state('unit-ear', say('listening on {1} MHz: press a remote near the Flipper', mhz));
      } catch (e) {
        if (!link) return; // unplugged: said where it is connected
        deaf();
        await link.watch();
        throw e;
      }
    }
    async function rest() {
      await link.session();
      await link.watch();
      deaf();
    }
    /** Opens the port and talks to it, once more when the first time it stays silent: a device left in
     *  the middle of something answers a port that was closed and opened again. */
    async function reach(picked) {
      for (let tries = 1; ; tries++) {
        let opened = false;
        try {
          await picked.open(LINE);
          opened = true;
          port = picked;
          return await g.WaveglassFlipperLink(picked, { onFrame: (frame) => { if (own) own.draw(frame); }, onGone: gone, wait });
        } catch (e) {
          e.held = !opened;
          port = null;
          if (opened) await picked.close().catch(() => {});
          if (tries === 2 || picked.connected === false) throw e;
          hooks.note(say('no answer yet, trying once more…'));
          await new Promise((done) => { setTimeout(done, PAUSE_MS); }); // one just plugged in is not ready at once
        }
      }
    }
    async function open(picked, told) {
      hooks = { note: told.note, gone() {} }; // until it works, a loss is this call's own failure
      hooks.note(say('opening…'));
      link = await reach(picked);
      try {
        air = g.WaveglassFlipperAir(link);
        const info = await link.info();
        const power = await link.power();
        own = face.put(told.id, { width: W.WIDTH, height: W.HEIGHT, press: (key, long) => link.press(key, long) });
        await link.watch();
        await folder(HOME);
        hooks = told;
        paint();
        return { note: say('{1} · firmware {2} · battery {3} %', info.hardware_name, info.firmware_version, power.charge_level), close };
      } catch (e) {
        if (link) await link.close();
        await gone(e);
        throw e;
      }
    }
    async function close() {
      const [old, held] = [link, port];
      if (!old) return;
      port = null; link = null; air = null;
      deaf();
      faceless();
      await old.close();
      await held.close().catch(() => {}); // unplugged at that moment
    }

    function row(name, about, act) {
      const li = document.createElement('li');
      const b = document.createElement('button');
      b.type = 'button';
      b.className = ROW;
      const label = document.createElement('span');
      label.className = 'min-w-0 truncate';
      label.textContent = name;
      const size = document.createElement('span');
      size.className = 'shrink-0 text-xs text-body';
      size.textContent = about;
      b.append(label, size);
      b.addEventListener('click', doing('unit-state', act));
      li.append(b);
      return li;
    }
    async function folder(path) {
      const files = await link.list(path);
      choose(null);
      $('unit-path').textContent = path;
      const up = path === HOME ? [] : [row(say('Up a folder'), '', () => folder(path.slice(0, path.lastIndexOf('/'))))];
      $('unit-files').replaceChildren(...up, ...files.filter((f) => f.folder || f.name.endsWith('.sub'))
        .map((f) => row(f.name, f.folder ? say('folder') : say('{1} kB', (f.size / 1000).toFixed(1)), () => (f.folder ? folder : file)(`${path}/${f.name}`))));
    }
    async function file(path) {
      const facts = air.facts(await link.read(path));
      const why = air.refusal(facts);
      choose({ path });
      $('unit-file').textContent = path.slice(path.lastIndexOf('/') + 1);
      $('unit-facts').textContent = facts.mhz > 0 ? `${facts.mhz} MHz · ${facts.modulation} · ${facts.protocol}` : '';
      $('btn-unit-send').disabled = !!why;
      if (why) state('unit-air', say('not sent from here: {1}', heard(why)), true);
    }

    $('btn-unit-send').addEventListener('click', () => { chosen.ticket = air.agree(chosen.path); show('unit-agree', true); });
    $('btn-unit-now').addEventListener('click', doing('unit-air', async () => {
      const seconds = Number($('unit-seconds').value);
      show('unit-agree', false);
      show('btn-unit-stop', true);
      $('btn-unit-send').disabled = true;
      state('unit-air', say('on the air…'));
      try {
        await air.send(chosen.ticket, seconds);
        state('unit-air', say('sent'));
      } finally {
        show('btn-unit-stop', false);
        $('btn-unit-send').disabled = false;
      }
    }));
    $('btn-unit-stop').addEventListener('click', () => air.stop());

    $('btn-unit-listen').addEventListener('click', doing('unit-ear', async () => {
      $('btn-unit-listen').disabled = true;
      try { await (ear ? rest() : listen()); } finally { $('btn-unit-listen').disabled = false; }
    }));

    return { open, why };
  }
  g.WaveglassDrivers.push({ id: 'flipper', api: 'serial', name: 'Flipper Zero', about: 'screen, buttons, card, remotes nearby', filters: [USB],
    kind: 'device', may: ['listens', 'screen', 'buttons', 'files', 'transmits'], back: true, make });
})(globalThis);
