// The Flipper pane (src/index.html #pane-flipper), and the Flipper's place in the list of radios
// (#btn-radio-flipper): connect, what its receiver hears (433.92 MHz at first), the live screen, the buttons, the card's Sub-GHz recordings and sending
// one. A port is asked for by a click only, and in the browser's own window; one allowed before opens at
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
  const HOME = '/ext/subghz';
  const LONG_MS = 400;
  const QUIET_MS = 120; // a packet's text is whole when this long nothing follows
  const SAME_MS = 2000; // a remote repeats its packet while it is held: one row, counted
  const ROWS = 50;
  const KEYS = { ArrowUp: 'up', ArrowDown: 'down', ArrowLeft: 'left', ArrowRight: 'right', Enter: 'ok', Backspace: 'back' };
  const PAPER = [255, 130, 0]; // the backlit panel's own orange and black, in either theme
  const ROW = 'flex w-full min-h-11 items-center justify-between gap-2 px-2 text-left text-sm text-heading rounded-base hover:bg-neutral-tertiary-medium focus:outline-none focus-visible:ring-2 focus-visible:ring-brand';

  g.WaveglassFlipperView = ({ $, say, heard, danger, serial, onOpen = () => {}, wait }) => {
    const buttons = [...document.querySelectorAll('[data-flipper-key]')];
    const pen = $('flipper-screen').getContext('2d');
    let port = null;
    let link = null;
    let air = null;
    let busy = false; // a connection is being made: a second click changes nothing
    let wanted = false; // it was in use and the reader did not end it: it may come back by itself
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
      for (const id of WAYS) {
        $(id).textContent = link ? say('Disconnect the Flipper') : say('Connect a Flipper');
        $(id).disabled = busy;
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
    const HELD = () => say('another program or tab holds the Flipper: close qFlipper and other pages that use it, then try again');
    function why(e) {
      if (e.name === 'NotFoundError') return say('no Flipper chosen: plug it in by a data cable, close qFlipper, and choose it in the browser\'s window');
      if (e.held) return HELD();
      if (e.name === 'SecurityError') return say('this page may not use serial ports: the browser or its administrator forbids it');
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
    const flippers = async () => (await serial.getPorts()).filter((p) => p.connected !== false
      && p.getInfo().usbVendorId === USB.usbVendorId && p.getInfo().usbProductId === USB.usbProductId);
    /** Opens the port and talks to it, once more when the first time it stays silent: a device left in
     *  the middle of something answers a port that was closed and opened again. */
    async function reach(picked) {
      for (let tries = 1; ; tries++) {
        let opened = false;
        try {
          await picked.open(LINE);
          opened = true;
          port = picked;
          return await g.WaveglassFlipperLink(picked, { onFrame: draw, onGone: gone, wait });
        } catch (e) {
          e.held = !opened;
          port = null;
          if (opened) await picked.close().catch(() => {});
          if (tries === 2 || picked.connected === false) throw e;
          tell(say('no answer yet, trying once more…'));
          await new Promise((done) => { setTimeout(done, PAUSE_MS); }); // one just plugged in is not ready at once
        }
      }
    }
    async function use(picked) {
      tell(say('opening…'));
      link = await reach(picked);
      try {
        air = g.WaveglassFlipperAir(link);
        const info = await link.info();
        const power = await link.power();
        await link.watch();
        await folder(HOME);
        wanted = true;
        tell(say('{1} · firmware {2} · battery {3} %', info.hardware_name, info.firmware_version, power.charge_level));
      } catch (e) {
        if (link) await link.close();
        await gone(e);
      }
    }
    /** One connection at a time; `find` gives the port, or nothing when there is none to open. */
    async function connect(find) {
      if (busy || link) return;
      busy = true;
      paint();
      try {
        const picked = await find();
        if (picked) await use(picked);
      } catch (e) { tell(why(e), e.name !== 'NotFoundError'); } finally {
        busy = false;
        paint();
      }
      if (link) onOpen();
    }
    async function ask() {
      const [known] = await flippers();
      if (known) return known;
      tell(say('choose the Flipper in the browser\'s window…'));
      return serial.requestPort({ filters: [USB] });
    }
    async function disconnect(said) {
      const [old, held] = [link, port];
      port = null; link = null; air = null; wanted = false;
      deaf();
      await old.close();
      await held.close().catch(() => {}); // unplugged at that moment
      tell(said);
      return held;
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
      $('flipper-path').textContent = path;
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

    if (!serial) {
      for (const id of WAYS) $(id).disabled = true;
      tell(say('this browser has no Web Serial: Chrome or Edge on a computer, on a secure page, has it'), true);
      return;
    }
    for (const id of WAYS) {
      $(id).addEventListener('click', () => (link ? disconnect(say('disconnected')) : connect(ask)));
      $(`${id}-forget`).addEventListener('click', async () => {
        const held = await disconnect(say('forgotten: the browser asks again next time'));
        await held.forget();
      });
    }
    // plugged in again, or back from its own restart
    serial.addEventListener('connect', () => { if (wanted) connect(async () => (await flippers())[0]); });
    g.addEventListener('pagehide', () => { if (link) link.close(); }); // best effort, as with a radio on USB
  };
})(globalThis);
