// What a listener may tell the receiver of a mode, drawn from the list the receiver itself gives
// (status limits.modes[mode].settings, algoglyph's own): a range is a slider, a choice a select, a
// switch a toggle. Nothing here names a setting but where an older server or link does. The channel's
// width is left out: it has its place beside the dial and in the spectrum.
(function () {
  // the settings an older server takes and answers by themselves, the broadcast mode's: and in a link
  const FLAT = { deemphasis: ['deemph', Number, 'de'], blend: ['blend', Boolean, 'hb'], stereo: ['stereo', Boolean, 'st'] };
  const KEY = 's.'; // the others in a link: s.audio=2500
  const TOGGLE = `<span class="relative w-9 h-5 shrink-0 bg-neutral-quaternary rounded-full peer peer-focus:ring-4 peer-focus:ring-brand-medium peer-checked:after:translate-x-full rtl:peer-checked:after:-translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:start-[2px] after:bg-white after:border-default-medium after:border after:rounded-full after:h-4 after:w-4 after:transition-all peer-checked:bg-brand"></span>`;
  const drawn = (m) => (m.settings || []).filter((s) => s.id !== 'width');

  /** What the setting `s` is in a tuning. */
  function value(p, s) {
    if (p.settings && s.id in p.settings) return Number(p.settings[s.id]);
    const flat = FLAT[s.id];
    return flat && flat[0] in p ? Number(p[flat[0]]) : s.default;
  }
  /** The request that tells it: in the older form where there is one, which every server takes. */
  function update(id, v) {
    const flat = FLAT[id];
    return flat ? { [flat[0]]: flat[1](v) } : { settings: { [id]: v } };
  }
  /** A value in words: `2.5 kHz`, `1 %`. */
  function text(s, v) {
    const one = (s.options || []).find((o) => o.value === v);
    if (one) return one.label;
    return s.unit === 'Hz' && v >= 1000 ? `${v / 1000} kHz` : `${v} ${s.unit}`.trim();
  }
  function toUrl(q, p, m) {
    for (const k of [...q.keys()].filter((k) => k.startsWith(KEY))) q.delete(k);
    for (const s of drawn(m)) q.set(FLAT[s.id] ? FLAT[s.id][2] : KEY + s.id, String(value(p, s)));
  }
  /** What a link asks of the mode; a number the setting does not take is left out. */
  function fromUrl(q, m) {
    const out = {};
    for (const s of drawn(m)) {
      const v = parseFloat(q.get(FLAT[s.id] ? FLAT[s.id][2] : KEY + s.id));
      if (!takes(s, v)) continue;
      const u = update(s.id, v);
      if (u.settings) out.settings = { ...out.settings, ...u.settings }; else Object.assign(out, u);
    }
    return out;
  }
  const takes = (s, v) => (s.options ? s.options.some((o) => o.value === v) : s.switch ? v === 0 || v === 1 : v >= s.min && v <= s.max);

  /** The controls in `box`; `change(update)` is told what a hand asks for. */
  function controls({ box, esc, word, change }) {
    let shown = '';
    let list = [];
    const input = (s) => document.getElementById(`set-${s.id}`);
    const say = (s, v) => { const o = document.getElementById(`set-${s.id}-out`); if (o) o.textContent = word(text(s, v)); };
    const about = (s) => `<p id="set-${esc(s.id)}-about" class="mt-1 text-xs text-body">${esc(word(s.about))}</p>`;
    const label = (s) => `<label for="set-${esc(s.id)}" class="flex justify-between mb-1 text-sm font-medium text-heading">${esc(word(s.label))}`;
    const draw = (s) => {
      const at = `id="set-${esc(s.id)}" aria-describedby="set-${esc(s.id)}-about"`;
      if (s.switch) return `<label class="inline-flex min-h-11 items-center gap-3 cursor-pointer"><input ${at} type="checkbox" class="sr-only peer">${TOGGLE}<span class="text-sm font-medium text-heading">${esc(word(s.label))}</span></label>`;
      if (s.options) return `${label(s)}</label><select ${at} class="bg-neutral-secondary-medium border border-default-medium text-heading text-sm rounded-base focus:ring-brand focus:border-brand block w-full h-11 ps-2 pe-9">${s.options.map((o) => `<option value="${Number(o.value)}">${esc(word(o.label))}</option>`).join('')}</select>`;
      return `${label(s)} <span id="set-${esc(s.id)}-out" class="tabular-nums text-body"></span></label><input ${at} type="range" min="${Number(s.min)}" max="${Number(s.max)}" step="${Number(s.step)}" class="w-full h-11 cursor-pointer">`;
    };
    /** The controls of the mode `m`; the same ones are left as they are, so a hand keeps its hold. */
    function paint(m, p) {
      const now = JSON.stringify(m.settings);
      if (now !== shown) {
        shown = now;
        list = drawn(m);
        box.innerHTML = list.map((s) => `<div data-setting="${esc(s.id)}">${draw(s)}${about(s)}</div>`).join('');
        for (const s of list) {
          if (!s.switch && !s.options) input(s).addEventListener('input', (e) => say(s, Number(e.target.value)));
          input(s).addEventListener('change', (e) => change(update(s.id, s.switch ? Number(e.target.checked) : Number(e.target.value))));
        }
      }
      for (const s of list) {
        const v = value(p, s);
        if (s.switch) input(s).checked = v === 1; else input(s).value = String(v);
        say(s, v);
      }
    }
    return { paint };
  }
  window.WaveglassSettings = { controls, value, update, text, takes, toUrl, fromUrl, drawn };
})();
