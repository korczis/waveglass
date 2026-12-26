// The Flipper pane (src/index.html #pane-flipper), and the Flipper's place in the list of radios
// (#btn-radio-flipper). Both entry points share one serial session, independent of the
// selected spectrum source. A port is asked for by a click only. One allowed before opens at
// once, and comes back by itself when it was in use and is plugged in again. A send takes two clicks: one
// says what will go on the air, the next puts it there (src/flipper/air.js).
//   onOpen()   a Flipper answered: the app brings the pane in view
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

  g.WaveglassFlipperView = ({ $, say, heard, danger, serial, menu, onOpen = () => {}, wait }) => {
    const buttons = [...document.querySelectorAll('[data-flipper-key]')];
    const pen = $('flipper-screen').getContext('2d');
    let port = null;
    let link = null;
    let air = null;
    let busy = false; // opening or releasing the port disables both entry points
    let offerPicker = false;
    let wanted = false; // a connection was requested and the reader did not end it
    let returned = false; // a plug event during teardown or a retry
    let ear = null; // while it listens: { text, timer, last }
    let chosen = null; // the recording shown: { path, ticket }
    const show = (id, on) => $(id).classList.toggle('hidden', !on);
    function state(id, text, bad = false) { $(id).textContent = text; danger($(id), bad); }

    /** The connection's state, said in both places it is asked for. */
    function tell(text, bad = false) { for (const id of ['flipper-state', 'radio-flipper-state']) state(id, text, bad); }
    const WAYS = ['btn-flipper', 'btn-radio-flipper'];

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
      const action = link ? say('Disconnect the Flipper') : say('Connect a Flipper');
      $('btn-flipper').textContent = action;
      menu(action, link ? 'on' : offerPicker || !serial ? 'off' : 'idle');
      show('btn-radio-flipper-show', !!link && !busy);
      for (const id of WAYS) {
        $(id).disabled = busy || !serial;
        show(`${id}-pick`, offerPicker && !busy && !link);
        show(`${id}-forget`, !!link);
      }
      show('flipper-listen', !!link);
      show('flipper-device', !!link && !ear); // the device does one or the other
      show('flipper-card', !!link && !ear);
      $('btn-flipper-listen').textContent = ear ? say('Stop listening') : say('Start listening');
      if (!link) choose(null);
    }
    function choose(file) {
      chosen = file;
      show('flipper-send', !!file);
      show('flipper-agree', false);
      state('flipper-air', '');
    }
    /** What a reader asked of the device: its failure is said where they look. */
    const doing = (id, fn) => async (...args) => { try { await fn(...args); } catch (e) { state(id, heard(e.message), true); } };

    /** Why there is no connection, by the browser's name for it, in words that say what to do. */
    function why(e) {
      if (e.name === 'SecurityError') return say('this page may not use serial ports: the browser or its administrator forbids it');
      if (e.openFailed) {
        return say('Could not open the USB port ({1}). Close other tabs using the Flipper and qFlipper, reconnect the cable or choose the port again.', e.name);
      }
      if (e.name === 'NotFoundError') return say('no Flipper chosen: plug it in by a data cable, close qFlipper, and choose it in the browser\'s window');
      return heard(e.message);
    }
    async function gone(error) {
      const old = port;
      if (!old) return; // said already
      port = null; link = null; air = null;
      deaf();
      tell(heard(error.message), true);
      await old.close().catch(() => {}); // an unplugged port may refuse to close
    }
    /** It listens no more. */
    function deaf() {
      if (ear) { clearTimeout(ear.timer); state('flipper-ear', ''); }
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
      $('flipper-heard').replaceChildren(li, ...[...$('flipper-heard').children].slice(0, ROWS - 1));
    }
    async function listen() {
      const mhz = Number($('flipper-mhz').value);
      ear = { mhz, text: '', timer: 0, last: null };
      paint();
      state('flipper-ear', say('opening…'));
      try {
        await link.listen(Math.round(mhz * 1e6), (text) => {
          ear.text += text;
          clearTimeout(ear.timer);
          ear.timer = setTimeout(() => { const all = ear.text; ear.text = ''; g.WaveglassFlipperAir.packets(all).forEach(packet); }, QUIET_MS);
        });
        state('flipper-ear', say('listening on {1} MHz: press a remote near the Flipper', mhz));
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
    const matches = (p) => p.getInfo().usbVendorId === USB.usbVendorId
      && p.getInfo().usbProductId === USB.usbProductId;
    async function knownPort() {
      const ports = (await serial.getPorts()).filter((p) => p.connected !== false && matches(p));
      return ports.length === 1 ? ports[0] : null;
    }
    /** Never close a port this attempt did not open. */
    async function reach(picked) {
      for (let tries = 1; ; tries++) {
        let opened = false;
        try {
          await picked.open(LINE);
          opened = true;
          port = picked;
          return await g.WaveglassFlipperLink(picked, { onFrame: draw, onGone: gone, wait });
        } catch (e) {
          // The reader may already have released it on unplug.
          if (port) await picked.close().catch(() => {});
          port = null;
          if (!retry(tries, opened, picked.connected !== false, e.name)) {
            if (!opened) e.openFailed = true;
            throw e;
          }
          tell(say('no answer yet, trying once more…'));
          await new Promise((done) => { setTimeout(done, tries * PAUSE_MS); });
        }
      }
    }
    async function use(picked) {
      tell(say('opening…'));
      wanted = true;
      link = await reach(picked);
      try {
        air = g.WaveglassFlipperAir(link);
        const info = await link.info();
        const power = await link.power();
        await link.watch();
        // The screen and keys work even without a card or a Sub-GHz directory.
        await folder(HOME).catch((e) => {
          if (!link) throw e;
          $('flipper-files').replaceChildren();
          state('flipper-path', heard(e.message), true);
        });
        offerPicker = false;
        tell(say('{1} · firmware {2} · battery {3} %', info.hardware_name, info.firmware_version, power.charge_level));
      } catch (e) {
        offerPicker = true;
        if (link) await link.close();
        await gone(e);
      }
    }
    /** One connection at a time; `find` gives the port, or nothing when there is none to open. */
    async function connect(find) {
      if (busy || link) return;
      busy = true;
      returned = false;
      paint();
      try {
        const picked = await find();
        if (picked) await use(picked);
      } catch (e) {
        const cancelled = !e.openFailed && e.name === 'NotFoundError';
        if (cancelled || e.name === 'SecurityError') wanted = false;
        if (!cancelled) offerPicker = true;
        tell(why(e), !cancelled);
      } finally {
        busy = false;
        paint();
      }
      if (link) onOpen();
      else if (returned && wanted) await connect(knownPort);
    }
    function pick() {
      tell(say('choose the Flipper in the browser\'s window…'));
      return serial.requestPort({ filters: [USB] });
    }
    async function ask() {
      tell(say('opening…'));
      return await knownPort() || pick();
    }
    async function disconnect(forget = false) {
      const [old, held] = [link, port];
      busy = true;
      port = null; link = null; air = null; wanted = false;
      deaf();
      try {
        await old.close();
        await held.close().catch(() => {}); // unplugged at that moment
        if (forget) await held.forget();
        tell(forget ? say('forgotten: the browser asks again next time') : say('disconnected'));
      } catch (e) {
        tell(heard(e.message), true);
      } finally {
        busy = false;
        paint();
      }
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
      b.addEventListener('click', doing('flipper-state', act));
      li.append(b);
      return li;
    }
    async function folder(path) {
      const files = await link.list(path);
      choose(null);
      state('flipper-path', path);
      const up = path === HOME ? [] : [row(say('Up a folder'), '', () => folder(path.slice(0, path.lastIndexOf('/'))))];
      $('flipper-files').replaceChildren(...up, ...files.filter((f) => f.folder || f.name.endsWith('.sub'))
        .map((f) => row(f.name, f.folder ? say('folder') : say('{1} kB', (f.size / 1000).toFixed(1)), () => (f.folder ? folder : file)(`${path}/${f.name}`))));
    }
    async function file(path) {
      const facts = air.facts(await link.read(path));
      const why = air.refusal(facts);
      choose({ path });
      $('flipper-file').textContent = path.slice(path.lastIndexOf('/') + 1);
      $('flipper-facts').textContent = facts.mhz > 0 ? `${facts.mhz} MHz · ${facts.modulation} · ${facts.protocol}` : '';
      $('btn-flipper-send').disabled = !!why;
      if (why) state('flipper-air', say('not sent from here: {1}', heard(why)), true);
    }

    $('btn-flipper-send').addEventListener('click', () => { chosen.ticket = air.agree(chosen.path); show('flipper-agree', true); });
    $('btn-flipper-now').addEventListener('click', doing('flipper-air', async () => {
      const seconds = Number($('flipper-seconds').value);
      show('flipper-agree', false);
      show('btn-flipper-stop', true);
      $('btn-flipper-send').disabled = true;
      state('flipper-air', say('on the air…'));
      try {
        await air.send(chosen.ticket, seconds);
        state('flipper-air', say('sent'));
      } finally {
        show('btn-flipper-stop', false);
        $('btn-flipper-send').disabled = false;
      }
    }));
    $('btn-flipper-stop').addEventListener('click', () => air.stop());

    $('btn-flipper-listen').addEventListener('click', doing('flipper-ear', async () => {
      $('btn-flipper-listen').disabled = true;
      try { await (ear ? rest() : listen()); } finally { $('btn-flipper-listen').disabled = false; }
    }));

    const press = doing('flipper-state', async (key, long) => { if (link) await link.press(key, long); });
    for (const b of buttons) {
      let since = 0;
      b.addEventListener('pointerdown', (e) => { since = e.timeStamp; });
      // a click from the keyboard has no pointer before it, and is a short press
      b.addEventListener('click', (e) => { press(b.dataset.flipperKey, since > 0 && e.timeStamp - since >= LONG_MS); since = 0; });
    }
    $('flipper-screen').addEventListener('keydown', (e) => {
      if (!KEYS[e.key]) return;
      e.preventDefault();
      e.stopPropagation(); // the page's own keys move the dial
      press(KEYS[e.key], e.shiftKey);
    });
    $('flipper-large').addEventListener('click', () => { $('flipper-screen').focus(); return $('flipper-stage').requestFullscreen(); });

    // A snapshot for WebMCP, without probing USB or exposing the screen, files or device identity.
    const status = () => ({
      supported: !!serial, busy, connected: !!link && !busy, listening: !!ear,
    });
    paint();
    if (!serial) {
      tell(say('this browser has no Web Serial: Chrome or Edge on a computer, on a secure page, has it'), true);
      return status;
    }
    $('btn-radio-flipper-show').addEventListener('click', onOpen);
    for (const id of WAYS) {
      $(id).addEventListener('click', () => (link ? disconnect() : connect(ask)));
      $(`${id}-pick`).addEventListener('click', () => connect(pick));
      $(`${id}-forget`).addEventListener('click', () => disconnect(true));
    }
    // plugged in again, or back from its own restart
    serial.addEventListener('connect', ({ target }) => {
      if (!wanted || !matches(target)) return;
      if (busy) returned = true;
      else connect(knownPort);
    });
    g.addEventListener('pagehide', () => { if (link) return disconnect(); });
    return status;
  };
  g.WaveglassFlipperView.retry = retry;
})(globalThis);
