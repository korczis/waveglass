// The face of a device that has one: its live screen and its buttons, in the pane. Where the device is does
// not matter: one on this computer (a driver) and one shared from another (src/gear/share.js) put
// theirs here alike, and the pane shows that of the device which is open.
//
//   const face = WaveglassFace({ $, open, failed })    `open()` is the id of the device whose pane it is
//   const own = face.put(id, { width, height, press(key, long) })
//     own.draw(frame)     a frame: one bit a pixel, in columns of eight, the least bit on top
//     own.rest(on)        it shows nothing now        own.lets(on)   may its buttons be pressed
//     own.end()           the device is gone
//   face.has(id)          face.press(id, key, long)   face.watch(id, fn) → stop: each frame, the last one first
(function (g) {
  'use strict';
  const LONG_MS = 400;
  const KEYS = { ArrowUp: 'up', ArrowDown: 'down', ArrowLeft: 'left', ArrowRight: 'right', Enter: 'ok', Backspace: 'back' };
  const PAPER = [255, 130, 0]; // a backlit panel's orange and black, in either theme
  const lit = (frame, width, x, y) => ((frame[x + (y >> 3) * width] >> (y & 7)) & 1) === 1;

  g.WaveglassFace = ({ $, open, failed }) => {
    const faces = new Map();
    const canvas = $('unit-screen');
    const buttons = [...document.querySelectorAll('[data-unit-key]')];
    const pen = canvas.getContext('2d');

    function draw({ last, width, height }) {
      const image = pen.createImageData(width, height);
      for (let y = 0; y < height; y++) {
        for (let x = 0; x < width; x++) image.data.set(lit(last, width, x, y) ? [0, 0, 0, 255] : [...PAPER, 255], (y * width + x) * 4);
      }
      pen.putImageData(image, 0, 0);
    }
    function paint() {
      const f = faces.get(open());
      $('unit-device').classList.toggle('hidden', !f || f.rests);
      if (!f) return;
      for (const b of buttons) b.disabled = !f.lets;
      if (canvas.width !== f.width || canvas.height !== f.height) { canvas.width = f.width; canvas.height = f.height; }
      if (f.last) draw(f);
    }
    async function pressed(key, long) {
      const f = faces.get(open());
      if (!f || !f.lets) return;
      try { await f.press(key, long); } catch (e) { failed(e); }
    }
    for (const b of buttons) {
      let since = 0;
      b.addEventListener('pointerdown', (e) => { since = e.timeStamp; });
      // a click from the keyboard has no pointer before it, and is a short press
      b.addEventListener('click', (e) => { const long = since > 0 && e.timeStamp - since >= LONG_MS; since = 0; return pressed(b.dataset.unitKey, long); });
    }
    canvas.addEventListener('keydown', (e) => {
      if (!KEYS[e.key]) return;
      e.preventDefault();
      e.stopPropagation(); // the page's own keys move the dial
      pressed(KEYS[e.key], e.shiftKey);
    });
    $('unit-large').addEventListener('click', () => { canvas.focus(); return $('unit-stage').requestFullscreen(); });

    return { paint,
      put(id, { width, height, press, lets = true }) {
        const f = { width, height, press, lets, rests: false, last: null, eyes: new Set() };
        faces.set(id, f);
        paint();
        const change = (more) => { Object.assign(f, more); paint(); };
        return {
          draw(frame) {
            if (frame.length < width * Math.ceil(height / 8)) return; // not a frame of this screen
            f.last = frame;
            if (open() === id && !f.rests) draw(f);
            for (const see of f.eyes) see(frame);
          },
          rest: (on) => change({ rests: on }), lets: (on) => change({ lets: on }),
          end() { if (faces.get(id) === f) faces.delete(id); paint(); },
        };
      },
      has: (id) => faces.has(id),
      size: (id) => { const { width, height } = faces.get(id); return { width, height }; },
      press: (id, key, long) => faces.get(id).press(key, long),
      watch(id, fn) { const f = faces.get(id); f.eyes.add(fn); if (f.last) fn(f.last); return () => f.eyes.delete(fn); } };
  };
  g.WaveglassFace.lit = lit;
})(globalThis);
