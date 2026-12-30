// The devices heard: what thermometers, door contacts and remotes said, read by the protocol records. Each is
// drawn by the panel its protocol names (src/device-panel.js); what the panel does not show is listed under it.
(function () {
  const { mhz, keyed, set, part, node, ago, reader, because, BUTTON } = window.WaveglassPanelKit;
  window.WaveglassPanels.devices = { title: (say) => say('Devices'), make({ root, say, word, heard: told, listen, kinds, protocol, reading, aircraft }) {
    const list = node('<ul class="space-y-1"></ul>');
    const empty = because(say, aircraft.mend);
    const open = node('<ul class="px-2 space-y-0.5 text-xs text-body" data-unsure></ul>');
    const missed = node(`<section class="hidden px-2 pt-2 text-xs"><h4 class="font-semibold text-heading"></h4><p class="text-body"></p><div role="list" class="divide-y divide-default" data-unread></div></section>`);
    const sum = node('<p class="px-2 pt-1 text-xs tabular-nums text-body"></p>');
    root.append(list, empty.root, open, missed, sum);
    set(missed.querySelector('h4'), say('Heard, but not read'));
    set(missed.querySelector('p'), say('Bursts no protocol here reads, by their shape alone. What they look like is a guess.'));
    // what more than one kind of device sends alike: named, and never put among the devices
    const paintOpen = keyed(open, () => node('<li></li>'));
    // a burst nobody read: what can be seen of it, and which protocols have such pulses. Never a device.
    const KEYED = { distance: say('a bit is told by the gap'), width: say('a bit is told by the pulse'), manchester: say('Manchester code') };
    const paintMissed = keyed(part(missed, 'unread'), (u) => {
      const row = node(`<div role="listitem" class="py-1 text-body"><div class="flex items-center gap-2 tabular-nums"><button type="button" data-mhz class="shrink-0 min-h-11 font-medium text-heading lg:min-h-6 ${BUTTON}"></button>
        <span data-level class="flex-1 min-w-0 truncate"></span><span data-age class="shrink-0 min-w-[10ch] text-right"></span></div><p data-shape class="tabular-nums"></p><p data-like></p></div>`);
      const like = part(row, 'like');
      u.looks_like.forEach(({ protocol: id }, i) => {
        const { href, title } = protocol(id);
        const name = node(href ? '<a class="inline-flex min-h-11 items-center text-fg-brand hover:underline lg:min-h-6" target="_blank" rel="noopener"></a>' : '<span></span>');
        if (href) name.href = href;
        name.textContent = word(title);
        like.append(i ? ', ' : `${say('A guess, looks like:')} `, name);
      });
      if (!u.looks_like.length) like.textContent = say('It looks like no protocol known here.');
      part(row, 'mhz').addEventListener('click', () => listen(u.hz));
      return row;
    });
    const { kind: kindOf, value: shown, order } = reader(kinds, say, word);
    const micro = (all) => (all.length ? all.join(', ') : '–');
    const label = (k) => word(kindOf(k).label || k);
    // after the reader's words: a reading that is through is painted at once, and asks for them
    const recording = window.WaveglassRecording({ root, say, heard: told, protocol, reading, order: (values) => order(Object.keys(values)).map((k) => [label(k), shown(k, values[k])]) });
    const panels = new WeakMap(); // of each row
    const paintRows = keyed(list, (d) => {
      const { href, says, panel, range } = protocol(d.protocol);
      const li = node(`<li class="p-2 rounded-base border border-default">
        <div class="flex items-center gap-2"><a class="flex-1 min-w-0 truncate inline-flex min-h-11 items-center text-sm font-semibold text-fg-brand hover:underline lg:min-h-6" target="_blank" rel="noopener"></a>
          <button type="button" data-mhz class="shrink-0 min-h-11 px-2 text-xs tabular-nums text-body lg:min-h-6 ${BUTTON}"></button></div>
        <dl data-values class="grid grid-cols-[repeat(auto-fit,minmax(11rem,1fr))] gap-x-3 gap-y-0.5 text-xs lg:grid-cols-[repeat(auto-fit,minmax(8.5rem,1fr))]"></dl>
        <p class="flex gap-2 mt-1 text-xs tabular-nums text-body"><span data-level class="flex-1 min-w-0 truncate"></span><span data-age class="shrink-0 min-w-[10ch] text-right"></span></p></li>`);
      const a = li.querySelector('a');
      if (href) a.href = href; // one's own protocol has no page
      const values = part(li, 'values');
      const drawn = window.WaveglassDevicePanel({ parts: panel, name: label, shown, range, say });
      values.before(drawn.root);
      panels.set(li, drawn);
      for (const k of order(says).filter((name) => !drawn.shows.has(name))) { // all it can say from the start: what comes later moves nothing
        const cell = node('<div class="flex gap-2 min-w-0"><dt class="text-body"></dt><dd class="whitespace-nowrap font-medium tabular-nums text-heading"></dd></div>');
        cell.firstChild.textContent = label(k);
        cell.lastChild.dataset.kind = k;
        values.append(cell);
      }
      part(li, 'mhz').addEventListener('click', (e) => listen(Number(e.currentTarget.dataset.mhz)));
      return li;
    });
    return { destroy: recording.destroy, paint({ frame, now, band }) {
      const heard = frame.devices;
      const devices = heard ? heard.devices : [];
      const text = () => (heard ? say('No device was heard yet. A thermometer sends about once a minute, a remote only when it is pressed, an aircraft twice a second.')
        : frame.devices_need ? window.WaveglassCarrier.why(frame.devices_need, say)
        : heard === null ? say('No device of a known protocol sends in this span: tune 433 MHz ISM or ADS-B.') : say('This radio does not say what devices it hears.'));
      // the reasons of a band of aircraft are theirs
      const failed = heard && heard.error; // the page's own receiver of a radio on its USB
      empty.set(devices.length || failed ? null : aircraft.sent(band) ? aircraft.why(frame) : { text: text(), fix: false });
      set(sum, failed ? say('The receiver of devices failed: {1}', failed) : heard ? say('Bursts heard: {1}, read: {2}', heard.bursts, heard.read) + (heard.ambiguous ? ` · ${say('open: {1}', heard.ambiguous)}` : '')
        + (heard.gaps ? ` · ${say('samples lost {1} times: a transmission cut there counts as two', heard.gaps)}` : '')
        + (heard.lost ? ` · ${say('blocks lost: {1}', heard.lost)}` : '') : '');
      const unread = heard && heard.unread || []; // a server of an older version says none
      missed.classList.toggle('hidden', !unread.length);
      paintMissed(unread, (u) => u.burst, (row, u) => {
        set(part(row, 'mhz'), `${mhz(u.hz)} MHz`);
        set(part(row, 'level'), `${say('+{1} dB', Math.round(u.snr_db))} · ${say('{1}×', u.count)}`);
        set(part(row, 'age'), ago(now - u.at * 1000, say));
        set(part(row, 'shape'), say('{1} pulses of {2} µs, gaps of {3} µs', u.pulses, micro(u.on_us), micro(u.off_us)) + (u.keying ? ` · ${KEYED[u.keying]}` : ''));
      });
      paintOpen((heard && heard.unsure || []).slice(0, 3), (u) => `${u.at} ${u.hz}`, (li, u) => {
        set(li, say('{1} MHz: {2}. All of them match, and the frame does not say which it is.', mhz(u.hz), u.protocols.map((id) => word(protocol(id).title)).join(' / ')));
      });
      // the radio counts its devices from 1 again on a new band: a thermometer's row is no aircraft's
      paintRows(devices, (d) => `${d.protocol} ${d.device} ${protocol(d.protocol).known}`, (li, d) => {
        panels.get(li).paint(d);
        for (const dd of part(li, 'values').querySelectorAll('dd')) set(dd, dd.dataset.kind in d.values ? shown(dd.dataset.kind, d.values[dd.dataset.kind]) : '–');
        set(li.querySelector('a'), `${d.values.callsign || word(protocol(d.protocol).title)} · ${say('device {1}', d.device)}`);
        part(li, 'mhz').dataset.mhz = d.hz; // where it was heard last: a cheap transmitter drifts
        set(part(li, 'mhz'), `${mhz(d.hz)} MHz`);
        set(part(li, 'level'), d.snr_db === null ? say('{1} dBFS · readings: {2}', Math.round(d.level_db), d.readings) : say('+{1} dB · readings: {2}', Math.round(d.snr_db), d.readings) + (d.integrity === 'passed' ? ` · ${say('check holds')}` : ''));
        set(part(li, 'age'), ago(now - d.last * 1000, say));
      });
    } };
  } };
})();
