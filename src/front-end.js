// The radio's gain stages and switches, as the radio itself says them (status limits.gains and
// limits.switches, from drivers/<id>.json): a slider for each stage and a toggle for each switch.
// Another radio brings others, so nothing here names one. Their values travel in the address too,
// but for a switch that puts a voltage on the antenna: a link is made by somebody else, so it leaves that one as it is.
(function () {
  const TOGGLE = `<span class="relative w-9 h-5 shrink-0 bg-neutral-quaternary rounded-full peer peer-focus:ring-4 peer-focus:ring-brand-medium peer-checked:after:translate-x-full rtl:peer-checked:after:-translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:start-[2px] after:bg-white after:border-default-medium after:border after:rounded-full after:h-4 after:w-4 after:transition-all peer-checked:bg-brand"></span>`;

  /** The value nearest to `v` that the stage has: an old or edited link may ask for one between two steps. */
  const near = (g, v) => g.min + Math.min(Math.max(0, Math.round((v - g.min) / g.step)), Math.floor((g.max - g.min) / g.step)) * g.step;

  window.WaveglassFrontEnd = ({ box, esc, word, records = {} }) => {
    // a server older than the word does not say it of its switch: the shipped records do, and one nobody knows counts as such
    const known = new Map(Object.values(records).flatMap((r) => (r.switches || []).map((s) => [s.id, !!s.powers_antenna])));
    const powers = (s) => s.powers_antenna ?? known.get(s.id) ?? true;
    let gains = [];
    let switches = [];
    let shown = '';
    const past = new Set(); // what an earlier radio wrote in the address
    const input = (id) => document.getElementById(`in-${id}`);
    const out = (id, db) => { document.getElementById(`out-${id}`).textContent = `${db} dB`; };
    // a tuning says a stage twice when it is one of the older flat fields, and once otherwise
    const gain = (p, id) => (id in p ? p[id] : p.gains[id]);
    const on = (p, id) => !!(id in p ? p[id] : p.switches[id]);

    /** The controls of another radio; the same ones are left as they are. */
    function paint(limits) {
      const now = JSON.stringify([limits.gains, limits.switches]);
      if (now === shown) return;
      shown = now;
      for (const c of [...gains, ...switches]) past.add(c.id);
      gains = limits.gains || [];
      switches = limits.switches || [];
      box.innerHTML = gains.map((g) => `<div>
          <label for="in-${esc(g.id)}" class="flex justify-between mb-1 text-sm font-medium text-heading">${esc(word(g.label))} <span id="out-${esc(g.id)}" class="tabular-nums text-body"></span></label>
          <input id="in-${esc(g.id)}" name="${esc(g.id)}" type="range" min="${Number(g.min)}" max="${Number(g.max)}" step="${Number(g.step)}" class="w-full h-11 cursor-pointer">
        </div>`).join('') + switches.map((s) => `<label class="flex min-h-11 items-center cursor-pointer">
          <input id="in-${esc(s.id)}" name="${esc(s.id)}" type="checkbox" class="sr-only peer">${TOGGLE}
          <span class="ms-3 text-sm font-medium text-heading">${esc(word(s.label))}</span></label>`).join('');
      for (const g of gains) input(g.id).addEventListener('input', (e) => out(g.id, e.target.value));
    }
    function fill(p) {
      for (const g of gains) { input(g.id).value = String(gain(p, g.id)); out(g.id, gain(p, g.id)); }
      for (const s of switches) input(s.id).checked = on(p, s.id);
    }
    /** What the form asks for. */
    const read = () => ({ gains: Object.fromEntries(gains.map((g) => [g.id, Number(input(g.id).value)])),
      switches: Object.fromEntries(switches.map((s) => [s.id, input(s.id).checked])) });
    /** The switches that an address would turn on and that no address touches, by their labels. */
    const heldBack = (q) => switches.filter((s) => powers(s) && q.get(s.id) === '1').map((s) => word(s.label));
    /** What the address asks of this radio; what it says of another one is left out. */
    function fromUrl(q) {
      const u = { gains: Object.fromEntries(gains.map((g) => [g, parseInt(q.get(g.id), 10)]).filter(([, v]) => Number.isFinite(v)).map(([g, v]) => [g.id, near(g, v)])),
        switches: Object.fromEntries(switches.filter((s) => q.has(s.id) && !powers(s)).map((s) => [s.id, q.get(s.id) === '1'])) };
      return Object.fromEntries(Object.entries(u).filter(([, v]) => Object.keys(v).length));
    }
    function toUrl(q, p) {
      for (const id of past) q.delete(id);
      for (const [id, v] of Object.entries(values(p))) q.set(id, String(v));
      for (const s of switches) if (powers(s)) q.delete(s.id);
    }
    /** Every stage and switch of a tuning by its id, a switch as 0 or 1. */
    const values = (p) => Object.fromEntries([...gains.map((g) => [g.id, gain(p, g.id)]), ...switches.map((s) => [s.id, on(p, s.id) ? 1 : 0])]);
    const text = (p) => window.WaveglassFrontEnd.text(Object.fromEntries([...gains.map((g) => [g.id, gain(p, g.id)]), ...switches.map((s) => [s.id, on(p, s.id)])]));
    return { paint, fill, read, heldBack, fromUrl, toUrl, values, text };
  };
  /** A frame's gains in words: the stages with their dB, and the switches that are on. */
  window.WaveglassFrontEnd.text = (gain) => {
    const all = Object.entries(gain).map(([id, v]) => [id.toUpperCase(), v]);
    return [`${all.filter(([, v]) => typeof v === 'number').map(([n, v]) => `${n} ${v}`).join(' · ')} dB`,
      ...all.filter(([, v]) => v === true).map(([n]) => n)].join(' · ');
  };
})();
