// What is on the dial: the station's name, what it plays, and the receiver's readings while someone
// listens. A station named before (the server reads the RDS of the whole band) has its name here
// before the first sample is heard. The card keeps its height, so arriving text moves nothing, and
// only a change of the name is announced.
(function () {
  window.WaveglassNowPlaying = ({ $, say, genre, tones }) => {
    const set = (id, text) => { if ($(id).textContent !== text) $(id).textContent = text; };
    /** m: { name, station, channel, quality, playing }. */
    function paint(m) {
      const rds = (m.channel && m.channel.rds) || {};
      const pty = rds.pty || (m.station && m.station.pty) || 0;
      const text = rds.rt || (m.station && m.station.rt) || '';
      // what plays has its card from the retune on, before the receiver's first reading of it
      const known = !!(m.quality || m.name || m.playing);
      $('rds-row').classList.toggle('hidden', !known);
      $('rds-empty').classList.toggle('hidden', known);
      $('quality-row').classList.toggle('invisible', !m.quality); // its place stays: the card keeps its height
      $('quality-row').classList.toggle('hidden', !known);
      $('stereo-badge').classList.toggle('hidden', !m.quality);
      set('rds-ps', m.name || '');
      set('rds-unnamed', m.name ? '' : say('No RDS name yet'));
      set('rds-pty', genre(pty));
      $('rds-pty').classList.toggle('hidden', !pty);
      const pi = rds.pi || (m.station && m.station.pi);
      set('rds-pi', pi ? `PI ${pi}` : '');
      set('rds-rt', text);
      if (!m.quality) return;
      const badge = $('stereo-badge');
      set('stereo-badge', m.quality.stereo);
      badge.className = `ml-auto shrink-0 w-32 whitespace-nowrap text-center text-xs font-medium px-2.5 py-0.5 rounded-sm ${tones[m.quality.on ? 'green' : 'gray']}`;
      set('quality-snr', m.quality.snr);
      set('quality-cut', m.quality.cut);
      set('quality-pilot', m.quality.pilot);
      set('quality-rds', m.quality.rds);
    }
    return { paint };
  };
})();
