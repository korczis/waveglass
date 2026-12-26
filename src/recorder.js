// What a recording is written as. A format is one record in FORMATS; push your own and it is in the menu:
//
//   WaveglassRecorder.FORMATS.push({ id: 'raw', label: 'Raw', about: () => 'Bare samples', extension: 'f32',
//     offered: () => true,
//     open: ({ rate, channels, stream }) => ({ write(f32) {…}, bytes: () => n, close: async () => blob }) })
//
// `write` gets each block the page plays (left and right interleaved, -1 to 1, before the volume); `stream()`
// gives the same sound as a MediaStream, for the encoders a browser has. Nothing here ends a recording. What
// was written is handed to the browser a megabyte at a time as a Blob, which it may keep on disk, so an hour
// does not stand in the page's own memory.
(function (g) {
  const PIECE = 1 << 20;
  const WAV_MOST = 2 ** 32 - 1;

  /** Bytes in order, folded into Blobs as they come. */
  function pieces() {
    const whole = [];
    let loose = [];
    let waiting = 0;
    let bytes = 0;
    return {
      add(data) {
        const n = data.byteLength === undefined ? data.size : data.byteLength;
        loose.push(data); waiting += n; bytes += n;
        if (waiting >= PIECE) { whole.push(new Blob(loose)); loose = []; waiting = 0; }
      },
      bytes: () => bytes,
      blob: (type, head = []) => new Blob([...head, ...whole, ...loose], { type }),
    };
  }

  const whole16 = (f32) => Int16Array.from(f32, (v) => Math.max(-32768, Math.min(32767, Math.round(v * 32767))));

  /** The head of a WAV with `n` bytes of sound. Past what 32 bits count it is an RF64 (EBU Tech 3306). */
  function wavHead({ n, rate, channels, bits, float }) {
    const long = n + 36 > WAV_MOST;
    const v = new DataView(new ArrayBuffer(long ? 80 : 44));
    let at = 0;
    const text = (t) => { for (const c of t) v.setUint8(at++, c.charCodeAt(0)); };
    const u16 = (x) => { v.setUint16(at, x, true); at += 2; };
    const u32 = (x) => { v.setUint32(at, x, true); at += 4; };
    const u64 = (x) => { u32(x % 2 ** 32); u32(Math.floor(x / 2 ** 32)); };
    const frame = (bits / 8) * channels;
    text(long ? 'RF64' : 'RIFF'); u32(long ? WAV_MOST : n + 36); text('WAVE');
    if (long) { text('ds64'); u32(28); u64(n + 72); u64(n); u64(n / frame); u32(0); }
    text('fmt '); u32(16); u16(float ? 3 : 1); u16(channels); u32(rate); u32(rate * frame); u16(frame); u16(bits);
    text('data'); u32(long ? WAV_MOST : n);
    return v.buffer;
  }

  const wav = (id, label, about, bits, float, samples) => ({ id, label, about, extension: 'wav', offered: () => true,
    open({ rate, channels }) {
      const all = pieces();
      return { write: (f32) => all.add(samples(f32)), bytes: all.bytes,
        close: async () => all.blob('audio/wav', [wavHead({ n: all.bytes(), rate, channels, bits, float })]) };
    } });

  /** A format this browser encodes itself, from the sound as it plays. */
  const encoded = (id, label, about, extension, types) => {
    const type = () => (g.MediaRecorder ? types.find((t) => g.MediaRecorder.isTypeSupported(t)) : undefined);
    return { id, label, about, extension, offered: () => !!type(),
      open({ stream }) {
        const all = pieces();
        const from = stream();
        const recorder = new g.MediaRecorder(from.stream, { mimeType: type(), audioBitsPerSecond: 128000 });
        recorder.ondataavailable = (ev) => all.add(ev.data);
        const ended = new Promise((resolve) => { recorder.onstop = resolve; });
        recorder.start(1000);
        return { write() {}, bytes: all.bytes,
          async close() {
            if (recorder.state !== 'inactive') recorder.stop(); // the browser ends it itself when the sound ends
            await ended;
            from.stop();
            return all.blob(type().split(';')[0]);
          } };
      } };
  };

  const FORMATS = [
    wav('wav', 'WAV', (say) => say('Exact, opens everywhere'), 16, false, whole16),
    { id: 'flac', label: 'FLAC', about: (say) => say('Exact, and smaller'), extension: 'flac', offered: () => true,
      open({ rate, channels }) {
        const all = pieces();
        const flac = g.WaveglassFlac({ rate, channels });
        return { write: (f32) => flac.write(whole16(f32)).forEach(all.add), bytes: all.bytes,
          async close() { const { head, rest } = flac.close(); rest.forEach(all.add); return all.blob('audio/flac', [head]); } };
      } },
    encoded('opus', 'Opus', (say) => say('Small, for sharing'), 'webm', ['audio/webm;codecs=opus']),
    encoded('aac', 'AAC', (say) => say('Small, for phones'), 'm4a', ['audio/mp4;codecs=mp4a.40.2', 'audio/mp4']),
    wav('wav-float', 'WAV float', (say) => say('32 bits, for further processing'), 32, true, (f32) => f32.slice()),
  ];
  const offered = () => FORMATS.filter((f) => f.offered());
  /** The format of that name, or the first one: a browser may not have what another one was left with. */
  const format = (id) => offered().find((f) => f.id === id) || offered()[0];

  /** 75.4 s is 1:15, an hour and more has its hours. */
  function clock(seconds) {
    const s = Math.floor(seconds);
    const two = (n) => String(n).padStart(2, '0');
    const h = Math.floor(s / 3600);
    return h ? `${h}:${two(Math.floor(s / 60) % 60)}:${two(s % 60)}` : `${Math.floor(s / 60)}:${two(s % 60)}`;
  }
  const size = (n) => (n < 1e6 ? `${Math.round(n / 1e3)} kB` : n < 1e9 ? `${(n / 1e6).toFixed(1)} MB` : `${(n / 1e9).toFixed(2)} GB`);

  g.WaveglassRecorder = { FORMATS, offered, format, clock, size, wavHead, PIECE };
})(globalThis);
