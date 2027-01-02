// What a recording is written as. A format is one record in FORMATS; push your own and it is in the menu:
//
//   WaveglassRecorder.FORMATS.push({ id: 'raw', label: 'Raw', about: () => 'Bare samples', extension: 'f32',
//     offered: () => true,
//     whole: true, open: ({ rate, channels, stream }) => ({ write(f32) {…}, bytes: () => n, close: async (told) => blob }) })
//
// `write` gets every block of the source (left and right interleaved, -1 to 1), in order and before the page mutes or
// drops any of it, with silence where one is lost for good; `told` says where (src/whole.js). A format that is not
// `whole` takes `stream()`, the sound as it is played, as a MediaStream for the encoders a browser has. Nothing here ends a recording. What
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

  // the source's own 16 bits: they were divided by 32768 on the way in
  const whole16 = (f32) => Int16Array.from(f32, (v) => Math.max(-32768, Math.min(32767, Math.round(v * 32768))));

  const three = (n) => n.toFixed(3);
  const UNTOLD = { gaps: [], known: true, exact: false }; // whoever writes a file without an account of it: nothing is proven
  const LISTED = 100; // gaps a comment names
  const MARKED = 10000; // and that get a mark: a block of FLAC holds 16 MB, and a radio may claim a gap before every sample
  /** What is missing in a recording, in a sentence for the file: files speak English. */
  function remark(told, rate) {
    const { gaps: number, lost, joins, between } = g.WaveglassWhole.sum(told);
    if (told.exact) return 'Whole: nothing was lost between the radio and this file.';
    const said = [];
    const long = (x) => (x.frames ? `for ${x.about ? 'about ' : ''}${three(x.frames / rate)} s${x.left ? ' (too long: left out of the file)' : ''}` : 'for nobody knows how long');
    const at = (of, all) => [...of.slice(0, LISTED).map((x) => `${three(x.at / rate)} s ${long(x)}`), ...(all > LISTED ? [`and ${all - LISTED} more`] : [])].join('; ');
    if (joins) said.push(`${joins + 1} parts: the radio was tuned, started or connected again, with ${three(between / rate)} s of silence between them: at ${at(told.gaps.filter((x) => x.part), joins)}.`);
    if (number) said.push(`${number} gap${number > 1 ? 's' : ''}, ${three(lost / rate)} s in all, silence in their place: at ${at(told.gaps.filter((x) => !x.part), number)}.`);
    if (!told.known) said.push('What was lost before the numbers of its samples is not known: the radio gives none.');
    if (told.end) said.push('The end is not proven: the radio did not confirm that nothing is missing there.');
    if (!said.length || (told.doubt && !joins)) said.push('It is not proven that nothing is missing.');
    return said.join(' ');
  }
  /** The gaps of a file that are written one by one; the remark counts them all. A WAV counts its samples in 32 bits. */
  const marked = (gaps) => gaps.filter((x) => x.at < 2 ** 32).slice(0, MARKED);
  /** What a WAV says after its sound: a mark over each gap (cue, LIST adtl) and the remark (LIST INFO). */
  function wavTail(told, rate) {
    const bytes = [];
    const text = (t) => { for (const c of t) bytes.push(c.charCodeAt(0)); };
    const u32 = (x) => { for (let i = 0; i < 4; i++) bytes.push(Math.floor(x / 2 ** (8 * i)) % 256); };
    /** A chunk of what `fill` writes, on an even place. */
    const chunk = (id, fill) => {
      text(id); u32(0);
      const from = bytes.length;
      fill();
      const n = bytes.length - from;
      [0, 1, 2, 3].forEach((i) => { bytes[from - 4 + i] = Math.floor(n / 2 ** (8 * i)) % 256; });
      if (n % 2) bytes.push(0);
    };
    const gaps = marked(told.gaps);
    if (gaps.length) {
      chunk('cue ', () => {
        u32(gaps.length);
        gaps.forEach((x, i) => { u32(i + 1); u32(x.at); text('data'); u32(0); u32(0); u32(x.at); });
      });
      chunk('LIST', () => {
        text('adtl');
        gaps.forEach((x, i) => {
          chunk('labl', () => { u32(i + 1); text(`${x.part ? 'another part' : 'gap'}${x.about ? ', about' : ''}${x.left ? ', left out' : ''}\0`); });
          chunk('ltxt', () => { u32(i + 1); u32(x.left ? 0 : x.frames); text('gap '); u32(0); u32(0); });
        });
      });
    }
    chunk('LIST', () => { text('INFO'); chunk('ICMT', () => text(`${remark(told, rate)}\0`)); });
    return Uint8Array.from(bytes);
  }
  /** The head of a WAV with `n` bytes of sound and `tail` behind it. Past what 32 bits count it is an RF64 (EBU Tech 3306). */
  function wavHead({ n, tail = 0, rate, channels, bits, float }) {
    const long = n + tail + 36 > WAV_MOST;
    const v = new DataView(new ArrayBuffer(long ? 80 : 44));
    let at = 0;
    const text = (t) => { for (const c of t) v.setUint8(at++, c.charCodeAt(0)); };
    const u16 = (x) => { v.setUint16(at, x, true); at += 2; };
    const u32 = (x) => { v.setUint32(at, x, true); at += 4; };
    const u64 = (x) => { u32(x % 2 ** 32); u32(Math.floor(x / 2 ** 32)); };
    const frame = (bits / 8) * channels;
    text(long ? 'RF64' : 'RIFF'); u32(long ? WAV_MOST : n + tail + 36); text('WAVE');
    if (long) { text('ds64'); u32(28); u64(n + tail + 72); u64(n); u64(n / frame); u32(0); }
    text('fmt '); u32(16); u16(float ? 3 : 1); u16(channels); u32(rate); u32(rate * frame); u16(frame); u16(bits);
    text('data'); u32(long ? WAV_MOST : n);
    return v.buffer;
  }

  const wav = (id, label, about, bits, float, samples) => ({ id, label, about, extension: 'wav', whole: true, offered: () => true,
    open({ rate, channels }) {
      const all = pieces();
      return { write: (f32) => all.add(samples(f32)), bytes: all.bytes,
        async close(told = UNTOLD) {
          const [n, tail] = [all.bytes(), wavTail(told, rate)];
          all.add(tail);
          return all.blob('audio/wav', [wavHead({ n, tail: tail.length, rate, channels, bits, float })]);
        } };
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
    wav('wav', 'WAV', (say) => say('Lossless, opens everywhere'), 16, false, whole16),
    { id: 'flac', label: 'FLAC', about: (say) => say('Lossless, and smaller'), extension: 'flac', whole: true, offered: () => true,
      open({ rate, channels }) {
        const all = pieces();
        const flac = g.WaveglassFlac({ rate, channels });
        return { write: (f32) => flac.write(whole16(f32)).forEach(all.add), bytes: all.bytes,
          async close(told = UNTOLD) {
            const said = [`COMMENT=${remark(told, rate)}`];
            if (told.gaps.length) said.push(`WAVEGLASS_GAPS=${told.gaps.slice(0, MARKED).map((x) => `${x.at}+${x.frames || '?'}${x.left ? ' left out' : ''}${x.part ? ' part' : ''}`).join(',')}`);
            const { head, rest } = flac.close(said); rest.forEach(all.add); return all.blob('audio/flac', [head]);
          } };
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

  g.WaveglassRecorder = { FORMATS, offered, format, clock, size, wavHead, remark, PIECE };
})(globalThis);
