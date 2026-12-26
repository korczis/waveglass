// The driver of a Flipper Zero on this computer's USB (src/gear/local.js says what a driver is), and the
// controls only such a device has: what its receiver hears (433.92 MHz at first), its live screen, its
// buttons, the recordings on its card and sending one. They stand in the pane of the device that is
// open. A send takes two clicks: one says what will go on the air, the next puts it there
// (src/flipper/air.js).
//   wait       how long an answer may take, ms (src/flipper/link.js)
(function (g) {
  'use strict';
  const W = g.WaveglassFlipperWire;
  const USB = { usbVendorId: 0x0483, usbProductId: 0x5740 };
  const LINE = { baudRate: 230400, bufferSize: 65536 }; // the browser's own 255 bytes are less than a frame
  const PAUSE_MS = 500;
  // A driver can still be releasing the previous handle. Only retry a failed open
  // on NetworkError, and allow one fresh session if the port opened but stayed silent.
  function retry(tries, opened, connected, name) {
    if (!connected || name === 'SecurityError') return false;
    return opened ? tries < 2 : name === 'NetworkError' && tries < 3;
  }
  const HOME = '/ext/subghz';
  const LONG_MS = 400;
  const QUIET_MS = 120; // a packet's text is whole when this long nothing follows
  const SAME_MS = 2000; // a remote repeats its packet while it is held: one row, counted
  const ROWS = 50;
  const KEYS = { ArrowUp: 'up', ArrowDown: 'down', ArrowLeft: 'left', ArrowRight: 'right', Enter: 'ok', Backspace: 'back' };
  const PAPER = [255, 130, 0]; // the backlit panel's own orange and black, in either theme
  const ROW = 'flex w-full min-h-11 items-center justify-between gap-2 px-2 text-left text-sm text-heading rounded-base hover:bg-neutral-tertiary-medium focus:outline-none focus-visible:ring-2 focus-visible:ring-brand';

  /** `open(port, { note, gone })` connects one; one at a time. */
  function make({ $, say, heard, danger, wait }) {
    const buttons = [...document.querySelectorAll('[data-unit-key]')];
    const pen = $('unit-screen').getContext('2d');
    let port = null;
    let link = null;
    let air = null;
    let hooks = null;
    let ear = null; // while it listens: { text, timer, last }
    let chosen = null; // the recording shown: { path, ticket }
    const show = (id, on) => $(id).classList.toggle('hidden', !on);
    function state(id, text, bad = false) { $(id).textContent = text; danger($(id), bad); }

    function draw(frame) {
      const image = pen.createImageData(W.WIDTH, W.HEIGHT);
      for (let y = 0; y < W.HEIGHT; y++) {
        for (let x = 0; x < W.WIDTH; x++) {
          image.data.set(W.lit(frame, x, y) ? [0, 0, 0, 255] : [...PAPER, 255], (y * W.WIDTH + x) * 4);
        }
      }
      pen.putImageData(image, 0, 0);
    }
    function paint() {
      show('unit-listen', !!link);
      show('unit-device', !!link && !ear); // the device does one or the other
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
    function why(e) {
      if (e.name === 'SecurityError') return say('this page may not use serial ports: the browser or its administrator forbids it');
      if (e.openFailed) return say('Could not open the USB port ({1}). Close other tabs using the Flipper and qFlipper, reconnect the cable or choose the port again.', e.name);
      return heard(e.message);
    }
    /** Unplugged, or its session broke. */
    async function gone(error) {
      const [old, tell] = [port, hooks];
      if (!old) return; // said already
      port = null; link = null; air = null;
      deaf();
      await old.close().catch(() => {}); // an unplugged port may refuse to close
      tell.gone(heard(error.message));
    }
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
    /** Opens the port and talks to it, again where `retry` lets it: a device left in the middle of
     *  something answers a port that was closed and opened once more. A port it did not open it never closes. */
    async function reach(picked) {
      for (let tries = 1; ; tries++) {
        let opened = false;
        try {
          await picked.open(LINE);
          opened = true;
          port = picked;
          return await g.WaveglassFlipperLink(picked, { onFrame: draw, onGone: gone, wait });
        } catch (e) {
          if (port) await picked.close().catch(() => {}); // a loss may have released it already
          port = null;
          if (!retry(tries, opened, picked.connected !== false, e.name)) {
            if (!opened) e.openFailed = true;
            throw e;
          }
          hooks.note(say('no answer yet, trying once more…'));
          await new Promise((done) => { setTimeout(done, tries * PAUSE_MS); }); // one just plugged in is not ready at once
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
        await link.watch();
        // the screen and keys work even without a card or a folder of recordings
        await folder(HOME).catch((e) => {
          if (!link) throw e;
          $('unit-files').replaceChildren();
          state('unit-path', heard(e.message), true);
        });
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
      state('unit-path', path);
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

    const press = doing('unit-state', async (key, long) => { if (link) await link.press(key, long); });
    for (const b of buttons) {
      let since = 0;
      b.addEventListener('pointerdown', (e) => { since = e.timeStamp; });
      // a click from the keyboard has no pointer before it, and is a short press
      b.addEventListener('click', (e) => { press(b.dataset.unitKey, since > 0 && e.timeStamp - since >= LONG_MS); since = 0; });
    }
    $('unit-screen').addEventListener('keydown', (e) => {
      if (!KEYS[e.key]) return;
      e.preventDefault();
      e.stopPropagation(); // the page's own keys move the dial
      press(KEYS[e.key], e.shiftKey);
    });
    $('unit-large').addEventListener('click', () => { $('unit-screen').focus(); return $('unit-stage').requestFullscreen(); });

    return { open, why };
  }
  g.WaveglassFlipperView = { retry };
  g.WaveglassDrivers.push({ id: 'flipper', api: 'serial', name: 'Flipper Zero', about: 'screen, buttons, card, remotes nearby', filters: [USB],
    kind: 'device', may: ['listens', 'screen', 'buttons', 'files', 'transmits'], back: true, make });
})(globalThis);
