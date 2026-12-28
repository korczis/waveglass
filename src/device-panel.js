// The panel of one device, drawn from the parts its protocol names (panel.rhai, native/rhai/panel.rs):
//
//   WaveglassDevicePanel({ parts, name, shown, range, say }) → { root, shows, paint(device) }
//     parts           [{ show: 'gauge', of: 'temperature' }, …]
//     name(field)     the field's name for the reader;  shown(field, value)  its value in words
//     range(field)    [lowest, highest], for a gauge
//     shows           the fields the panel says, so the caller lists the others
//     paint(device)   { values, trend }: a value not said yet is a dash, and nothing moves when it comes
//
// A part this page does not know is no error: the field is then listed with the others.
(function () {
  const { set, part, node } = window.WaveglassPanelKit;
  const [WIDE, HIGH] = [120, 28]; // the box of a trend, in its own units
  const share = (v, [low, high]) => Math.min(1, Math.max(0, (v - low) / (high - low || 1)));
  const NUMBER = 'block truncate text-base font-semibold tabular-nums text-heading';

  /** One part: its element, and how it takes a value (undefined when none was said). */
  const PARTS = {
    value: () => ({ html: '', paint() {} }),
    gauge: ({ of, range }) => {
      const ends = range(of);
      return { html: '<div class="relative h-1.5 mt-1 rounded-full bg-neutral-quaternary" aria-hidden="true"><span data-at class="absolute top-1/2 h-3 w-1 -translate-x-1/2 -translate-y-1/2 rounded-full bg-brand"></span></div>',
        paint(el, v) {
          part(el, 'at').classList.toggle('hidden', v === undefined);
          if (v !== undefined) part(el, 'at').style.left = `${(100 * share(v, ends)).toFixed(1)}%`;
        } };
    },
    lamp: () => ({ before: '<span data-lamp class="inline-block h-3 w-3 shrink-0 rounded-full border border-default-medium" aria-hidden="true"></span>',
      paint(el, v) { part(el, 'lamp').classList.toggle('bg-brand', v === true); } }),
    compass: () => ({ before: '<svg data-needle viewBox="0 0 24 24" class="h-6 w-6 shrink-0 text-fg-brand" aria-hidden="true"><circle cx="12" cy="12" r="11" fill="none" stroke="currentColor" stroke-opacity=".35"></circle><path d="M12 3l4 9h-8z" fill="currentColor"></path></svg>',
      paint(el, v) {
        part(el, 'needle').classList.toggle('invisible', v === undefined);
        if (v !== undefined) part(el, 'needle').style.transform = `rotate(${v}deg)`;
      } }),
    trend: ({ of, shown, say }) => ({ wide: true, silent: true,
      html: `<svg viewBox="0 0 ${WIDE} ${HIGH}" preserveAspectRatio="none" class="block w-full h-8 mt-1 text-fg-brand" aria-hidden="true"><polyline data-line fill="none" stroke="currentColor" stroke-width="1.5" vector-effect="non-scaling-stroke"></polyline></svg>`,
      paint(el, v, device) {
        const points = (device.trend || []).filter((p) => typeof p.values[of] === 'number').map((p) => [p.at, p.values[of]]);
        const all = points.map((p) => p[1]);
        const [low, high] = [Math.min(...all), Math.max(...all)];
        const from = points.length ? points[0][0] : 0;
        const long = points.length ? points[points.length - 1][0] - from : 0;
        // one reading is no line, and readings that are equal lie in the middle
        part(el, 'line').setAttribute('points', points.length < 2 ? '' : points.map(([at, y]) => `${(WIDE * share(at, [from, from + long])).toFixed(1)},${(high === low ? HIGH / 2 : HIGH - 2 - (HIGH - 4) * share(y, [low, high])).toFixed(1)}`).join(' '));
        set(part(el, 'said'), points.length < 2 ? say('one more reading is needed') : say('{1} to {2}', shown(of, low), shown(of, high)));
      } }),
  };

  window.WaveglassDevicePanel = ({ parts, name, shown, range, say }) => {
    const root = node('<dl data-panel class="grid grid-cols-2 gap-x-3 gap-y-2 my-1"></dl>');
    const cells = parts.filter((p) => Object.hasOwn(PARTS, p.show)).map(({ show, of }) => {
      const how = PARTS[show]({ of, range, shown, say });
      const el = node(`<div data-show="${show}" class="min-w-0 ${how.wide ? 'col-span-2' : ''}"><dt class="truncate text-xs text-body"></dt>
        <dd${how.silent ? '' : ` data-kind="${of}"`} class="min-w-0"><span class="flex items-center gap-2 min-w-0">${how.before || ''}<span data-said class="${how.silent ? 'block truncate text-xs tabular-nums text-body' : NUMBER}"></span></span>${how.html || ''}</dd></div>`);
      set(el.firstChild, how.silent ? say('{1}, the last readings', name(of)) : name(of));
      root.append(el);
      return { of, el, how };
    });
    return { root, shows: new Set(cells.filter((c) => !c.how.silent).map((c) => c.of)), paint(device) {
      for (const { of, el, how } of cells) {
        const v = device.values[of];
        if (!how.silent) set(part(el, 'said'), v === undefined ? '–' : shown(of, v));
        how.paint(el, v, device);
      }
    } };
  };
})();
