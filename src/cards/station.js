// The station card: its name, what it plays, and the receiver's readings while someone listens. A
// station named before (the server reads the RDS of the whole band) has its name here before the
// first sample is heard. Only a change of the name is announced.
(function () {
  const { node, set, facts } = window.WaveglassPanelKit;
  window.WaveglassCards.station = { make({ root, say, genre, tones, lineWhy }) {
    const row = node(`<div id="rds-row" class="hidden min-h-32 lg:min-h-0">
      <div class="flex items-center gap-2 h-8">
        <span id="rds-ps" aria-live="polite" class="truncate text-2xl font-bold tracking-tight text-heading"></span>
        <span id="rds-unnamed" class="truncate text-sm text-body"></span>
        <span id="stereo-badge" class="hidden"></span></div>
      <p id="rds-rt" class="mt-1 min-h-10 text-sm text-body line-clamp-2 lg:min-h-5 lg:line-clamp-1"></p>
      <p class="flex items-center gap-2 h-6 mt-1"><span id="rds-pty" class="truncate bg-brand-softer text-fg-brand-strong text-xs font-medium px-2.5 py-0.5 rounded-sm"></span>
        <span id="rds-pi" class="shrink-0 text-xs font-mono text-body"></span></p></div>`);
    const at = (id) => row.querySelector(`#${id}`);
    at('rds-pi').title = say('Programme identification');
    at('rds-rt').title = say('RadioText');
    const badge = at('stereo-badge');
    badge.title = say('The 19 kHz stereo pilot, and how much L-R the receiver lets in');
    // beside the station list of the FM view a few words are enough, and more would not fit the card
    const empty = node('<p id="rds-empty" class="text-sm text-body"><span class="[.fm-desk_&]:hidden"></span><span class="hidden [.fm-desk_&]:inline"></span></p>');
    empty.firstChild.textContent = say('Pick a station from the list or the spectrum: its name, what it plays and its stereo pilot show here.');
    empty.lastChild.textContent = say('Pick a station from the list.');
    const quality = facts({ snr: say('Audio SNR'), cut: say('Treble to'), pilot: say('Pilot'), rds: say('RDS blocks') }, { id: 'quality' });
    root.append(row, empty, quality.root);
    return { paint({ name, station, channel, quality: q, playing, line }) {
      const rds = (channel && channel.rds) || {};
      const pty = rds.pty || (station && station.pty) || 0;
      const pi = rds.pi || (station && station.pi);
      // what plays has its card from the retune on, before the receiver's first reading of it
      const known = !!(q || name || playing || pi || line);
      row.classList.toggle('hidden', !known);
      empty.classList.toggle('hidden', known);
      quality.root.classList.toggle('invisible', !q); // its place stays: the card keeps its height
      quality.root.classList.toggle('hidden', !known);
      set(at('rds-ps'), name || '');
      // a station that sends RDS but no name yet is still told apart by what it does send
      set(at('rds-unnamed'), name ? '' : pi ? say('Station {1}, no name yet', pi) : say('No RDS name yet'));
      set(at('rds-pty'), genre(pty));
      at('rds-pty').classList.toggle('hidden', !pty);
      set(at('rds-pi'), pi ? `PI ${pi}` : '');
      set(at('rds-rt'), rds.rt || (station && station.rt) || (line ? lineWhy(line) : ''));
    at('rds-rt').title = rds.rt || !line ? say('RadioText') : lineWhy(line);
        at('rds-rt').classList.toggle('lg:line-clamp-1', !line); // the evidence is read whole
      badge.classList.toggle('hidden', !q);
      if (!q) return;
      set(badge, q.stereo);
      badge.className = `ml-auto shrink-0 w-32 whitespace-nowrap text-center text-xs font-medium px-2.5 py-0.5 rounded-sm ${tones[q.on ? 'green' : 'gray']}`;
      quality.set(q);
    } };
  } };
})();
