// The face of a device that has one: its live screen and its buttons, in the pane. Where the device is does
// not matter: one on this computer (a driver) and one shared from another (src/gear/share.js) put
// theirs here alike, and the pane shows that of the device which is open.
//
//   const face = WaveglassFace({ $, say, heard, name, open, failed })    `open()` is the id of the device whose pane it is, `name(id)` what it is called
//   const own = face.put(id, { width, height, keys, press(key, long, still), shown() })    `shown()`: its pane is painted now;
//            `still()` is asked right before a button goes down: false, and it does not, and press() gives false.
//            An error of it with `held` says that the button may still be down: that stands over every pane until it is dismissed
//     keys   its buttons, plain data: [{ key, label, on, at }]
//            key    what press() is given       label   English words of ours, said in the reader's language
//            on     the key of a keyboard that is it, by its KeyboardEvent.key: 'ArrowUp', 'Enter', 'a'
//            at     its place, 1 to 9: three in a row, from the top left
//     reach  what a stranger could do with its buttons, a sentence in the reader's language: read where it is shared
//     own.draw(frame)     a frame: one bit a pixel, in columns of eight, the least bit on top
//     own.rest(on)        it shows nothing now        own.lets(on)   may its buttons be pressed
//     own.end()           the device is gone
//   face.open()           whose pane it is          face.follow()     repaints when that changed
//   face.has(id)          face.keys(id)          face.reach(id)          face.size(id)          face.press(id, key, long, still)   face.rests(id)
//   WaveglassFace.picture(canvas, { last, width, height })      one frame on any canvas
//   face.watch(id, fn, rests) → stop: each frame, the last one first, and `rests()` when it starts or ends to rest
(function (g) {
  'use strict';
  const LONG_MS = 400;
  // a button that is one of these keys of a keyboard is drawn as it is there; another says its label
  const SIGN = { ArrowUp: 'M6 15l6-6 6 6', ArrowDown: 'M6 9l6 6 6-6', ArrowLeft: 'M15 6l-6 6 6 6', ArrowRight: 'M9 6l6 6-6 6', Backspace: 'M9 14l-5-5 5-5M4 9h11a5 5 0 010 10h-3' };
  const BUTTON = 'min-h-11 px-3 inline-flex items-center justify-center text-xs font-medium rounded-base focus:ring-4 focus:outline-none disabled:opacity-50 disabled:cursor-not-allowed';
  const PLAIN = 'text-heading bg-neutral-primary-soft border border-default-medium hover:bg-neutral-tertiary-medium hover:text-fg-brand focus:ring-neutral-tertiary';
  const MAIN = 'text-white bg-brand hover:bg-brand-strong focus:ring-brand-medium';
  const PAPER = [255, 130, 0]; // a backlit panel's orange and black, in either theme
  const lit = (frame, width, x, y) => ((frame[x + (y >> 3) * width] >> (y & 7)) & 1) === 1;

  /** A frame as the panel shows it, on a canvas of its own size. */
  function picture(canvas, { last, width, height }) {
    if (canvas.width !== width || canvas.height !== height) { canvas.width = width; canvas.height = height; canvas.style.aspectRatio = `${width} / ${height}`; }
    const pen = canvas.getContext('2d');
    const image = pen.createImageData(width, height);
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) image.data.set(lit(last, width, x, y) ? [0, 0, 0, 255] : [...PAPER, 255], (y * width + x) * 4);
    }
    pen.putImageData(image, 0, 0);
  }

  g.WaveglassFace = ({ $, say, heard = (t) => t, name, open, failed }) => {
    const faces = new Map();
    const NONE = { keys: [], reach: '', width: 0, height: 0, rests: true, press() { throw new Error(say('the device is not connected any more')); } };
    const canvas = $('unit-screen');
    let buttons = [];
    let drawn = []; // from which keys
    let seen; // whose pane was painted last
    const draw = (f) => picture(canvas, f);
    function button({ key, label, on, at }) {
      const b = document.createElement('button');
      b.type = 'button';
      b.dataset.unitKey = key;
      b.className = `${BUTTON} ${on === 'Enter' ? MAIN : PLAIN}`;
      b.style.gridArea = `${Math.ceil(at / 3)} / ${((at - 1) % 3) + 1}`;
      if (SIGN[on]) {
        b.setAttribute('aria-label', say(label));
        b.innerHTML = `<svg class="w-5 h-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${SIGN[on]}"/></svg>`;
      } else b.textContent = say(label);
      let since = 0;
      b.addEventListener('pointerdown', (e) => { since = e.timeStamp; });
      // a click from the keyboard has no pointer before it, and is a short press
      b.addEventListener('click', (e) => { const long = since > 0 && e.timeStamp - since >= LONG_MS; since = 0; return pressed(key, long); });
      return b;
    }
    /** Whoever pressed, and whatever pane is open: a button that may still be down is told until somebody has read it. */
    const watched = (id, keys, press) => async (key, ...how) => {
      try { return await press(key, ...how); } catch (e) {
        if (e.held) { $('unit-held-said').textContent = say('{1} on {2} may still be down: {3}', say(keys.find((k) => k.key === key).label), name(id), heard(e.message)); $('unit-held').classList.toggle('hidden', false); }
        throw e;
      }
    };
    $('btn-unit-held').addEventListener('click', () => { $('unit-held').classList.toggle('hidden', true); });
    function paint() {
      seen = open();
      const f = faces.get(seen);
      $('unit-device').classList.toggle('hidden', !f || f.rests);
      if (!f) return;
      if (drawn !== f.keys) { drawn = f.keys; buttons = f.keys.map(button); $('unit-keys').replaceChildren(...buttons); }
      for (const b of buttons) b.disabled = !f.lets;
      if (f.last) draw(f);
      if (f.shown) f.shown();
    }
    async function pressed(key, long) {
      const id = open();
      const f = faces.get(id);
      if (!f || !f.lets) return;
      try { await f.press(key, long); } catch (e) { failed(e, id); }
    }
    canvas.addEventListener('keydown', (e) => {
      const its = drawn.find((k) => k.on === e.key);
      if (!its) return;
      e.preventDefault();
      e.stopPropagation(); // the page's own keys move the dial
      pressed(its.key, e.shiftKey);
    });
    $('unit-large').addEventListener('click', () => { canvas.focus(); return $('unit-stage').requestFullscreen(); });

    return { paint, open, follow() { if (open() !== seen) paint(); },
      put(id, { width, height, keys = [], reach = '', press, shown, lets = true }) {
        const f = { width, height, keys, reach, press: watched(id, keys, press), shown, lets, rests: false, last: null, eyes: new Set(), ears: new Set() };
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
          rest(on) { if (f.rests === on) return; change({ rests: on }); for (const told of f.ears) told(); },
          lets: (on) => change({ lets: on }),
          end() { if (faces.get(id) === f) faces.delete(id); paint(); },
        };
      },
      has: (id) => faces.has(id),
      // a device may go while somebody still speaks of it: it has no buttons then, and takes no press
      keys: (id) => (faces.get(id) || NONE).keys,
      reach: (id) => (faces.get(id) || NONE).reach,
      size: (id) => { const { width, height } = faces.get(id) || NONE; return { width, height }; },
      rests: (id) => (faces.get(id) || NONE).rests,
      press: async (id, ...how) => (faces.get(id) || NONE).press(...how),
      watch(id, fn, rests) { const f = faces.get(id); f.eyes.add(fn); f.ears.add(rests); if (f.last) fn(f.last); return () => { f.eyes.delete(fn); f.ears.delete(rests); }; } };
  };
  Object.assign(g.WaveglassFace, { lit, picture });
})(globalThis);
