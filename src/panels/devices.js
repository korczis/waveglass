// The devices heard: what thermometers, door contacts and remotes said, read by the protocol records.
(function () {
  const { mhz, keyed, set, part, node, ago, BUTTON } = window.WaveglassPanelKit;
  window.WaveglassPanels.devices = { title: (say) => say('Devices'), make({ root, say, word, heard: told, listen, kinds, protocol, recorded }) {
    const list = node('<ul class="space-y-1"></ul>');
    const empty = node('<p class="p-2 text-sm text-body"></p>');
    const open = node('<ul class="px-2 space-y-0.5 text-xs text-body" data-unsure></ul>');
    const sum = node('<p class="px-2 pt-1 text-xs tabular-nums text-body"></p>');
    root.append(list, empty, open, sum);
    window.WaveglassRecording({ root, say, heard: told, protocol, recorded, order: (values) => order(Object.keys(values)).map((k) => [word(kinds[k].label), shown(k, values[k])]) });
    // what more than one kind of device sends alike: named, and never put among the devices
    const paintOpen = keyed(open, () => node('<li></li>'));
    const order = (names) => [...names].sort((a, b) => kinds[a].order - kinds[b].order);
    const shown = (k, v) => (kinds[k].type === 'string' ? v : kinds[k].type === 'boolean' ? (k === 'battery_ok' ? (v ? say('good') : say('low')) : v ? say('yes') : say('no'))
      : `${Number(v).toLocaleString(document.documentElement.lang, { minimumFractionDigits: kinds[k].digits || 0 })}${kinds[k].unit ? ` ${kinds[k].unit}` : ''}`);
    const paintRows = keyed(list, (d) => {
      const { href, says } = protocol(d.protocol);
      const li = node(`<li class="p-2 rounded-base border border-default">
        <div class="flex items-center gap-2"><a class="flex-1 min-w-0 truncate inline-flex min-h-11 items-center text-sm font-semibold text-fg-brand hover:underline lg:min-h-6" target="_blank" rel="noopener"></a>
          <button type="button" data-mhz class="shrink-0 min-h-11 px-2 text-xs tabular-nums text-body lg:min-h-6 ${BUTTON}"></button></div>
        <dl data-values class="grid grid-cols-[1.2fr_1fr] gap-x-3 gap-y-0.5 text-xs"></dl>
        <p class="flex gap-2 mt-1 text-xs tabular-nums text-body"><span data-level class="flex-1 min-w-0 truncate"></span><span data-age class="shrink-0 min-w-[10ch] text-right"></span></p></li>`);
      const a = li.querySelector('a');
      a.href = href;
      const values = part(li, 'values');
      for (const k of order(says)) { // all it can say from the start: what comes later moves nothing
        const cell = node('<div class="flex gap-2 min-w-0"><dt class="text-body"></dt><dd class="whitespace-nowrap font-medium tabular-nums text-heading"></dd></div>');
        cell.firstChild.textContent = word(kinds[k].label);
        cell.lastChild.dataset.kind = k;
        values.append(cell);
      }
      part(li, 'mhz').addEventListener('click', () => listen(d.hz));
      return li;
    });
    return { paint({ frame, now }) {
      const heard = frame.devices;
      const devices = heard ? heard.devices : [];
      empty.classList.toggle('hidden', devices.length > 0);
      set(empty, heard ? say('No device was heard yet. A thermometer sends about once a minute, a remote only when it is pressed, an aircraft twice a second.')
        : heard === null ? say('No device of a known protocol sends in this span: tune 433 MHz ISM or ADS-B.') : say('This radio does not say what devices it hears.'));
      set(sum, heard ? say('Bursts heard: {1}, read: {2}', heard.bursts, heard.read) + (heard.ambiguous ? ` · ${say('open: {1}', heard.ambiguous)}` : '')
        + (heard.gaps ? ` · ${say('samples lost {1} times: a transmission cut there counts as two', heard.gaps)}` : '') : '');
      paintOpen((heard && heard.unsure || []).slice(0, 3), (u) => `${u.at} ${u.hz}`, (li, u) => {
        set(li, say('{1} MHz: {2}. The frame does not say which.', mhz(u.hz), u.protocols.map((id) => word(protocol(id).title)).join(' / ')));
      });
      paintRows(devices, (d) => d.device, (li, d) => {
        for (const dd of li.querySelectorAll('dd')) set(dd, dd.dataset.kind in d.values ? shown(dd.dataset.kind, d.values[dd.dataset.kind]) : '–');
        set(li.querySelector('a'), `${d.values.callsign || word(protocol(d.protocol).title)} · ${say('device {1}', d.device)}`);
        set(part(li, 'mhz'), `${mhz(d.hz)} MHz`);
        set(part(li, 'level'), d.snr_db === null ? say('{1} dBFS · readings: {2}', Math.round(d.level_db), d.readings) : say('+{1} dB · readings: {2}', Math.round(d.snr_db), d.readings) + (d.integrity === 'passed' ? ` · ${say('check holds')}` : ''));
        set(part(li, 'age'), ago(now - d.last * 1000, say));
      });
    } };
  } };
})();
