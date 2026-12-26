// The Flipper pane (src/index.html #pane-flipper): connect, the live screen, the buttons, the card's
// Sub-GHz recordings and sending one. The port is chosen and opened by a click only. A send
// takes two: one says what will go on the air, the next puts it there (src/flipper/air.js).
(function (g) {
  'use strict';
  const W = g.WaveglassFlipperWire;
  const USB = { usbVendorId: 0x0483, usbProductId: 0x5740 };
  const HOME = '/ext/subghz';
  const LONG_MS = 400;
  const KEYS = { ArrowUp: 'up', ArrowDown: 'down', ArrowLeft: 'left', ArrowRight: 'right', Enter: 'ok', Backspace: 'back' };
  const PAPER = [255, 130, 0]; // the backlit panel's own orange and black, in either theme
  const ROW = 'flex w-full min-h-11 items-center justify-between gap-2 px-2 text-left text-sm text-heading rounded-base hover:bg-neutral-tertiary-medium focus:outline-none focus-visible:ring-2 focus-visible:ring-brand';

  g.WaveglassFlipperView = ({ $, say, heard, danger, serial }) => {
    const buttons = [...document.querySelectorAll('[data-flipper-key]')];
    const pen = $('flipper-screen').getContext('2d');
    let port = null;
    let link = null;
    let air = null;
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
      $('btn-flipper').textContent = link ? say('Disconnect the Flipper') : say('Connect a Flipper');
      show('flipper-device', !!link);
      show('flipper-card', !!link);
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

    async function gone(error) {
      const old = port;
      if (!old) return; // said already
      port = null; link = null; air = null;
      paint();
      state('flipper-state', heard(error.message), true);
      await old.close().catch(() => {}); // an unplugged port may refuse to close
    }
    const connect = doing('flipper-state', async () => {
      const picked = await serial.requestPort({ filters: [USB] });
      state('flipper-state', say('opening…'));
      await picked.open({ baudRate: 230400 });
      port = picked;
      try {
        link = await g.WaveglassFlipperLink(picked, { onFrame: draw, onGone: gone });
        air = g.WaveglassFlipperAir(link);
        const info = await link.info();
        const power = await link.power();
        paint();
        state('flipper-state', say('{1} · firmware {2} · battery {3} %', info.hardware_name, info.firmware_version, power.charge_level));
        await link.watch();
        await folder(HOME);
      } catch (e) {
        if (link) await link.close();
        await gone(e);
      }
    });
    async function disconnect(why) {
      const [old, held] = [link, port];
      port = null; link = null; air = null;
      paint();
      await old.close();
      await held.close();
      state('flipper-state', why);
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
      $('btn-flipper').disabled = true;
      state('flipper-state', say('this browser has no Web Serial: Chrome or Edge on a computer, on a secure page, has it'), true);
      return;
    }
    $('btn-flipper').addEventListener('click', () => (link ? disconnect(say('disconnected')) : connect()));
    g.addEventListener('pagehide', () => { if (link) link.close(); }); // best effort, as with a radio on USB
  };
})(globalThis);
