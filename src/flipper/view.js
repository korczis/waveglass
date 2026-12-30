// The driver of a Flipper Zero on this computer's USB (src/gear/local.js says what a driver is), and the
// controls only such a device has: what its receiver hears (433.92 MHz at first), the recordings on its
// card and sending one. They stand in the pane of the device that is open. A send takes two clicks:
// one says what will go on the air, the next puts it there (src/flipper/air.js).
//   wait       how long an answer may take, ms (src/flipper/link.js)
(function (g) {
  'use strict';
  const W = g.WaveglassFlipperWire;
  const LINE = { baudRate: 230400, bufferSize: 65536 }; // the browser's own 255 bytes are less than a frame
  const PAUSE_MS = 500;
  // A driver can still be releasing the previous handle. Only retry a failed open
  // on NetworkError, and allow one fresh session if the port opened but stayed silent.
  function retry(tries, opened, connected, name) {
    if (!connected || name === 'SecurityError') return false;
    return opened ? tries < 2 : name === 'NetworkError' && tries < 3;
  }
  const HOME = '/ext/subghz';
  // its six buttons, as they stand round its screen (src/gear/face.js)
  const KEYS = [{ key: 'up', label: 'Up', on: 'ArrowUp', at: 2 }, { key: 'left', label: 'Left', on: 'ArrowLeft', at: 4 }, { key: 'ok', label: 'OK', on: 'Enter', at: 5 },
    { key: 'right', label: 'Right', on: 'ArrowRight', at: 6 }, { key: 'down', label: 'Down', on: 'ArrowDown', at: 8 }, { key: 'back', label: 'Back', on: 'Backspace', at: 9 }];
  const HEARS = { min: 281, max: 962, step: 'any' }; // MHz its receiver tunes
  const LASTS = { min: 0.1, max: 10, step: 0.1 }; // seconds a send may take (src/flipper/air.js holds it to that)
  const QUIET_MS = 120; // a packet's text is whole when this long nothing follows
  const SAME_MS = 2000; // a remote repeats its packet while it is held: one row, counted
  const ROWS = 50;
  const ROW = 'flex w-full min-h-11 items-center justify-between gap-2 px-2 text-left text-sm text-heading rounded-base hover:bg-neutral-tertiary-medium focus:outline-none focus-visible:ring-2 focus-visible:ring-brand';

  const EMPTY = { path: ['', false], files: [], ear: ['', false], air: ['', false], heard: [], file: null, agree: false, sending: false, turning: false, mhz: '433.92', seconds: '1' };

  /** `open(port, { id, note, gone })` connects one. Each has its own connection, and its own recordings, packets
   *  and words; the controls of the page are of the one whose pane is open (src/gear/face.js). */
  function make({ $, say, heard, danger, wait, face, fault }) {
    const units = new Map(); // by the device's id
    const show = (id, on) => $(id).classList.toggle('hidden', !on);
    const write = (id, [text, bad]) => { $(id).textContent = text; danger($(id), bad); };

    /** Why there is no connection, by the browser's name for it, in words that say what to do. */
    function why(e) {
      if (e.name === 'SecurityError') return say('this page may not use serial ports: the browser or its administrator forbids it');
      return e.openFailed ? say('Could not open the USB port ({1}). Close other tabs using the Flipper and qFlipper, reconnect the cable or choose the port again.', e.name) : heard(e.message);
    }

    async function open(port, told) {
      const { id } = told;
      let held = false; // the port is this connection's
      let link = null;
      let air = null;
      let own = null; // its screen and buttons in the pane
      let ear = null; // while it listens: { mhz, text, timer, last }
      let hooks = { note: told.note, gone() {} }; // until it works, a loss is this call's own failure
      let now = { ...EMPTY }; // what its pane shows

      function paint() {
        if (face.open() !== id) return;
        show('unit-listen', !!link);
        show('unit-card', !!link && !ear); // the device does one or the other
        $('btn-unit-listen').textContent = ear ? say('Stop listening') : say('Start listening');
        $('btn-unit-listen').disabled = now.turning;
        Object.assign($('unit-mhz'), { ...HEARS, value: now.mhz });
        Object.assign($('unit-seconds'), { ...LASTS, value: now.seconds });
        write('unit-ear', now.ear);
        $('unit-heard').replaceChildren(...now.heard);
        write('unit-path', now.path);
        $('unit-files').replaceChildren(...now.files);
        show('unit-send', !!now.file);
        show('unit-agree', now.agree);
        show('btn-unit-stop', now.sending);
        $('btn-unit-send').disabled = now.sending || !!(now.file && now.file.why);
        $('unit-file').textContent = now.file ? now.file.name : '';
        $('unit-facts').textContent = now.file ? now.file.about : '';
        write('unit-air', now.air);
      }
      const set = (more) => { Object.assign(now, more); paint(); };
      const choose = (file) => set({ file, agree: false, air: ['', false] });
      /** What a reader asked of the device: its failure is said where they look. */
      const doing = (where, fn) => async (...args) => { try { await fn(...args); } catch (e) { set({ [where]: [heard(e.message), true] }); } };

      /** Its pane is empty, and its port another's to open. */
      function over() {
        held = false; link = null; air = null;
        if (ear) clearTimeout(ear.timer);
        ear = null;
        now = { ...EMPTY };
        paint();
        if (own) own.end();
        own = null;
        if (units.get(id) === unit) units.delete(id);
      }
      /** Unplugged, or its session broke. */
      async function gone(error) {
        if (!held) return; // said already
        over();
        await port.close().catch(() => {}); // an unplugged port may refuse to close
        hooks.gone(heard(error.message));
      }
      async function close() {
        const old = link;
        if (!old) return;
        over();
        await old.close();
        await port.close().catch(() => {}); // unplugged at that moment
      }
      /** It listens no more. */
      function deaf() {
        clearTimeout(ear.timer);
        ear = null;
        own.rest(false);
        set({ ear: ['', false] });
      }
      function packet(p) {
        const at = Date.now();
        const { last } = ear;
        if (last && last.name === p.name && last.key === p.key && at - last.at < SAME_MS) {
          last.at = at;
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
        line('text-xs text-body tabular-nums', `${new Date(at).toLocaleTimeString()} · ${ear.mhz} MHz`);
        const count = line('text-xs font-semibold text-fg-brand tabular-nums', '');
        ear.last = { ...p, at, times: 1, count };
        set({ heard: [li, ...now.heard.slice(0, ROWS - 1)] });
      }
      async function listen(mhz) {
        ear = { mhz, text: '', timer: 0, last: null };
        own.rest(true);
        set({ ear: [say('opening…'), false] });
        try {
          await link.listen(Math.round(mhz * 1e6), (text) => {
            ear.text += text;
            clearTimeout(ear.timer);
            ear.timer = setTimeout(() => { const all = ear.text; ear.text = ''; g.WaveglassFlipperAir.packets(all).forEach(packet); }, QUIET_MS);
          });
          set({ ear: [say('listening on {1} MHz: press a remote near the Flipper', mhz), false] });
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
        b.addEventListener('click', async () => { try { await act(); } catch (e) { fault(e, id); } });
        li.append(b);
        return li;
      }
      async function folder(path) {
        const files = await link.list(path);
        choose(null);
        const up = path === HOME ? [] : [row(say('Up a folder'), '', () => folder(path.slice(0, path.lastIndexOf('/'))))];
        set({ path: [path, false], files: [...up, ...files.filter((f) => f.folder || f.name.endsWith('.sub'))
          .map((f) => row(f.name, f.folder ? say('folder') : say('{1} kB', (f.size / 1000).toFixed(1)), () => (f.folder ? folder : file)(`${path}/${f.name}`)))] });
      }
      async function file(path) {
        const facts = air.facts(await link.read(path));
        const no = air.refusal(facts);
        choose({ path, why: no, name: path.slice(path.lastIndexOf('/') + 1), about: facts.mhz > 0 ? `${facts.mhz} MHz · ${facts.modulation} · ${facts.protocol}` : '' });
        if (no) set({ air: [say('not sent from here: {1}', heard(no)), true] });
      }

      /** What the page's controls ask of the one whose pane is open. */
      const unit = {
        typed(more) { Object.assign(now, more); },
        turn: doing('ear', async (mhz) => { set({ turning: true }); try { await (ear ? rest() : listen(mhz)); } finally { set({ turning: false }); } }),
        ask() { now.file.ticket = air.agree(now.file.path); set({ agree: true }); },
        send: doing('air', async (seconds) => {
          set({ agree: false, sending: true, air: [say('on the air…'), false] });
          try { await air.send(now.file.ticket, seconds); set({ air: [say('sent'), false] }); } finally { set({ sending: false }); }
        }),
        stop() { air.stop(); },
      };

      /** Opens the port and talks to it. Never closes a port this attempt did not open. */
      async function reach() {
        for (let tries = 1; ; tries++) {
          let opened = false;
          try {
            await port.open(LINE);
            opened = held = true;
            return await g.WaveglassFlipperLink(port, { onFrame: (frame) => { if (own) own.draw(frame); }, onGone: gone, wait });
          } catch (e) {
            if (held) await port.close().catch(() => {}); // one unplugged meanwhile was let go of already
            held = false;
            if (!retry(tries, opened, port.connected !== false, e.name)) {
              if (!opened) e.openFailed = true;
              throw e;
            }
            hooks.note(say('no answer yet, trying once more…'));
            await new Promise((done) => { setTimeout(done, tries * PAUSE_MS); }); // one just plugged in is not ready at once
          }
        }
      }

      hooks.note(say('opening…'));
      link = await reach();
      try {
        air = g.WaveglassFlipperAir(link);
        const its = link; // a press that comes when it is gone is told so by its own connection, and one that waited until then is not made
        const info = await link.info();
        const power = await link.power();
        units.set(id, unit);
        own = face.put(id, { width: W.WIDTH, height: W.HEIGHT, keys: KEYS,
          reach: say('Whoever has this link can press everything on the Flipper. That includes sending on the air and typing into the computer it hangs on.'), press: (key, long, still = () => true) => its.press(key, long, () => still() && link === its), shown: paint });
        await link.watch();
        // the screen and the buttons work without a card, or without its Sub-GHz folder
        await folder(HOME).catch((e) => {
          if (!link) throw e;
          set({ files: [], path: [heard(e.message), true] });
        });
        hooks = told;
        return { note: say('{1} · firmware {2} · battery {3} %', info.hardware_name, info.firmware_version, power.charge_level), identity: info.hardware_uid || null, close };
      } catch (e) {
        if (link) await link.close();
        await gone(e);
        throw e;
      }
    }

    const at = (fn) => () => { const unit = units.get(face.open()); return unit && fn(unit); };
    $('unit-mhz').addEventListener('input', at((unit) => unit.typed({ mhz: $('unit-mhz').value })));
    $('unit-seconds').addEventListener('input', at((unit) => unit.typed({ seconds: $('unit-seconds').value })));
    $('btn-unit-listen').addEventListener('click', at((unit) => unit.turn(Number($('unit-mhz').value))));
    $('btn-unit-send').addEventListener('click', at((unit) => unit.ask()));
    $('btn-unit-now').addEventListener('click', at((unit) => unit.send(Number($('unit-seconds').value))));
    $('btn-unit-stop').addEventListener('click', at((unit) => unit.stop()));
    return { open, why };
  }
  g.WaveglassFlipperView = { retry };
  g.WaveglassDrivers.push({ code: 'flipper', api: 'serial', may: ['listens', 'screen', 'buttons', 'files', 'transmits'], back: true, make });
})(globalThis);
