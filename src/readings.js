// A switch between the alternate readings of one 433 MHz burst. When several records read the same
// frame (an EV1527 number and a PT2262 tri-state address are two tellings of one thing), this shows
// each candidate on its own and lets the reader move between them. None is believed: the row claims
// no device, and the number stays personal (that is decided in the records and the Rust decoder,
// not here; proofs/DECODER.md). The page that mounts it owns the words through `say`, may pass the
// recording context `heard` and the page's own protocol `protocol`, and `order`, when given, sorts
// the candidates. 54255's src/recording.js and the figure on a protocol page mount it.
//
//   WaveglassReadings({ root, say, heard, protocol, order }) -> { paint(candidates) }
//   a candidate is { protocol, status, why, integrity, count, numbered, values }
//
// It renders only what `values` holds: when the decoder later takes a `personal` field out (the
// EV1527 number, the PT2262 address), this shows fewer values and needs no change.
(function (g) {
  'use strict';

  /** One element: its classes always, its text only when given (no markup is ever built). */
  function el(tag, className, text) {
    const n = document.createElement(tag);
    n.className = className;
    if (text !== undefined) n.textContent = text;
    return n;
  }

  g.WaveglassReadings = function ({ root, say, heard, protocol, order }) {
    const when = heard ? heard.at : '';
    const tabs = el('div', 'flex flex-wrap gap-1');
    tabs.setAttribute('role', 'tablist');
    const body = el('div', 'mt-3');
    const note = el('p', 'mt-3 text-xs text-body-subtle',
      say('No reading here is believed: each is only what one record would read of the same burst, and the number stays personal.'));
    const head = [];
    if (when) head.push(el('p', 'text-xs text-body-subtle', say('heard {1}', when)));
    root.replaceChildren(...head, tabs, body, note);

    let picks = [];
    let buttons = [];

    function detail(cand) {
      const own = cand.protocol === protocol;
      const out = [el('p', 'text-sm font-semibold text-heading',
        own ? say('{1} — this page', cand.protocol) : cand.protocol)];
      out.push(el('p', 'mt-0.5 text-xs text-body', say('{1} · {2} rows · integrity {3}', cand.status, cand.count, cand.integrity)));
      if (cand.why) out.push(el('p', 'text-xs text-body-subtle', cand.why));
      const dl = el('dl', 'mt-2 grid grid-cols-2 gap-x-4 gap-y-1 text-sm');
      for (const [k, v] of Object.entries(cand.values)) {
        dl.append(el('dt', 'text-body', k), el('dd', 'text-heading tabular-nums', String(v)));
      }
      out.push(dl);
      if (cand.numbered) {
        const send = el('button', 'mt-3 inline-flex h-11 items-center rounded-base bg-brand px-4 text-sm font-medium text-white hover:bg-brand-strong focus:outline-none focus:ring-4 focus:ring-brand-soft', say('Send this reading again'));
        send.setAttribute('type', 'button');
        out.push(send);
      }
      body.replaceChildren(...out);
    }

    function pick(i) {
      buttons.forEach((b, j) => {
        b.classList.toggle('bg-brand', j === i);
        b.classList.toggle('text-white', j === i);
      });
      detail(picks[i]);
    }

    return {
      paint(candidates) {
        picks = order ? [...candidates].sort((a, b) => order(a) - order(b)) : candidates.slice();
        buttons = picks.map((cand, i) => {
          const b = el('button', 'h-11 rounded-base border border-default px-3 text-sm text-body', cand.protocol);
          b.setAttribute('role', 'tab');
          b.addEventListener('click', () => pick(i));
          return b;
        });
        tabs.replaceChildren(...buttons);
        if (picks.length) pick(0);
        else body.replaceChildren(el('p', 'text-sm text-body', say('Nothing here was read.')));
      },
    };
  };
})(globalThis);
