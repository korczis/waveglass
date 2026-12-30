// The devices heard, in this page: native/devices.rs as wasm, the same Rust the server runs.
//
//   WaveglassDevices.receiver(wasm, rate, records) → { feed(iq, centreHz, now, first), report() }
//   WaveglassDevices.apart(module, records)      the receiver in a Worker, for a real radio's stream:
//                                              { offer(i8, rate, freq), skip(n), heard(rate, freq),
//                                                needs(rate, freq), close() }
//   WaveglassDevices.recorded(module, records, file, said, { shares, signal })  what a file of any length holds, read
//                                              piece by piece in a Worker of its own: said = { name, format?, rate?,
//                                              centre? } → the answer of native/recording.rs; shares(0 to 1) says how
//                                              much is read, and the signal ends the Worker
//   WaveglassDevices.replay(wasm, archive, records)  what a saved cut says (native/replay.rs), with no radio
//   WaveglassDevices.air(stations, records, rate)  the invented devices on the air, as IQ, for the demo
(function (g) {
  const QUEUE = 8;           // blocks on their way to the Worker before one is lost

  /** The Worker's whole program: made of this text, so it uses nothing from around it. */
  // untested-begin: runs once as the Worker starts, before the browser test's profiler can attach
  function program(receiver) {
    let module = null; let records = null; let ready = null; let rx = null; let at = 0;
  // untested-end
    onmessage = async ({ data }) => {
      if (data.module) { ({ module, records } = data); return; }
      const { iq, rate, freq, now, first } = data;
      // whatever fails is answered: a rejection in here would reach nobody, and the page would wait for ever
      try {
        ready = ready || WebAssembly.instantiate(module, {});
        const x = (await ready).exports;
        if (!rx || rate !== at) { if (rx) rx.free(); rx = null; rx = receiver(x, rate, records); at = rate; }
        rx.feedBytes(iq, freq, now, first);
        postMessage({ said: rx.report() });
      } catch (e) {
        ready = rx = null; // what is left of it is not to be trusted: the next block begins anew
        postMessage({ error: e.message });
      }
    };
  }
  function apart(module, records) {
    const url = URL.createObjectURL(new Blob([`(${program})(${receiver})`], { type: 'text/javascript' }));
    const worker = new Worker(url);
    URL.revokeObjectURL(url);
    worker.postMessage({ module, records });
    let waiting = 0; let lost = 0; let count = 0; let latest = null; let error = '';
    worker.onmessage = ({ data }) => { waiting -= 1; latest = data.said || latest; error = data.error || ''; };
    worker.onerror = (e) => { error = e.message || 'the Worker did not start'; };
    const radios = records.map((r) => r.radio);
    const receives = (rate, freq) => radios.some((r) => g.WaveglassCarrier.reads(r, rate, freq));
    return {
      offer(i8, rate, freq) {
        const first = count;
        count += i8.length / 2; // a lost block has its numbers too, so the receiver sees the gap
        if (!receives(rate, freq)) return;
        if (waiting >= QUEUE) { lost += 1; return; }
        waiting += 1;
        const iq = i8.slice();
        worker.postMessage({ iq, rate, freq, now: Date.now() / 1000, first }, [iq.buffer]);
      },
      /** `n` samples nobody is to hear: they are missing, as the server counts them after a retune. */
      skip(n) { count += n; },
      /** What a frame says of this band: null where no record has a device; `error` while its receiver fails. */
      heard: (rate, freq) => (receives(rate, freq) ? { ...(latest || { schema: 'waveglass-devices/1', bursts: 0, read: 0, devices: [] }), lost, ...(error && { error }) } : null),
      /** What the band lacks for its devices to be read: null where it lacks nothing. */
      needs: (rate, freq) => g.WaveglassCarrier.needs(radios, rate, freq),
      close() { worker.terminate(); },
    };
  }

  function receiver(x, rate, records) {
    const h = x.wg_devices_new(rate);
    if (!h) throw new Error(`no device receiver at ${rate} samples a second`);
    const text = new TextEncoder().encode(JSON.stringify(records));
    const at = x.wg_devices_text(h, text.length); // first: it may grow the memory
    new Uint8Array(x.memory.buffer, at, text.length).set(text);
    x.wg_devices_records(h);
    let next = 0;
    const run = (format, n, centreHz, now, first, epoch) => { next = first + n; return x.wg_devices_run(h, format, epoch, first, centreHz, now); };
    return {
      /** Interleaved I and Q as floats around `centreHz`, the last of them at `now` seconds. `first`
       *  is the number of the first one (native/core/block.rs), by itself the very next; another
       *  `epoch` says that some were lost uncounted. */
      feed(iq, centreHz, now, first = next, epoch = 0) {
        const p = x.wg_devices_input(h, iq.length / 2);
        new Float32Array(x.memory.buffer, p, iq.length).set(iq);
        return run(0, iq.length / 2, centreHz, now, first, epoch);
      },
      /** The same from a radio's own 8-bit samples. */
      feedBytes(i8, centreHz, now, first = next, epoch = 0) {
        const p = x.wg_devices_input_i8(h, i8.length / 2);
        new Int8Array(x.memory.buffer, p, i8.length).set(i8);
        return run(1, i8.length / 2, centreHz, now, first, epoch);
      },
      free() { x.wg_devices_free(h); },
      report() {
        const n = x.wg_devices_report(h);
        return JSON.parse(new TextDecoder().decode(new Uint8Array(x.memory.buffer, x.wg_devices_answer(h), n)));
      },
    };
  }

  /** The Worker that reads one file and is done. */
  // untested-begin: runs once as the Worker starts, before the browser test's profiler can attach
  function reader() {
    const PIECE = 1024 * 1024;
    const EVERY = 100; // ms between two words of how much is read
    const read = async ({ module, file, said }) => {
      const x = (await WebAssembly.instantiate(module, {})).exports;
      const put = (what, part) => { const at = x.wg_recording_input(what, part.length); new Uint8Array(x.memory.buffer, at, part.length).set(part); };
      put(1, new TextEncoder().encode(said));
      let told = Date.now();
      for (let at = x.wg_recording_open(file.size); at >= 0; at = x.wg_recording_take()) {
        const piece = await file.slice(at, at + PIECE).arrayBuffer().catch(() => null); // refused by the browser once the file on disk is another
        if (!piece) return { gone: true };
        put(0, new Uint8Array(piece));
        if (Date.now() - told >= EVERY) { told = Date.now(); postMessage({ share: x.wg_recording_share() }); }
      }
      const n = x.wg_recording_read();
      return { is: JSON.parse(new TextDecoder().decode(new Uint8Array(x.memory.buffer, x.wg_recording_answer(), n))) };
    };
    // what fails after a wait is no error of the Worker: unsaid, the page would wait for ever
    onmessage = ({ data }) => read(data).then(postMessage, () => postMessage({}));
  }
  // untested-end
  function recorded(module, records, file, said, { shares = () => {}, signal = new AbortController().signal } = {}) {
    const url = URL.createObjectURL(new Blob([`(${reader})()`], { type: 'text/javascript' }));
    const worker = new Worker(url);
    URL.revokeObjectURL(url);
    return new Promise((done, fail) => {
      const failed = () => fail(new Error('the file could not be read'));
      const gone = () => fail(new Error('the file can no longer be read: it may have been changed or moved, so choose it once more'));
      const stopped = () => fail(new Error('the reading was stopped'));
      worker.onmessage = ({ data }) => { if (data.is) done(data.is); else if (data.gone) gone(); else if (data.share === undefined) failed(); else shares(data.share); };
      worker.onerror = (e) => { e.preventDefault(); failed(); };
      signal.addEventListener('abort', stopped);
      if (signal.aborted) stopped(); // while the module was on its way
      worker.postMessage({ module, file, said: JSON.stringify({ ...said, records }) });
    }).finally(() => worker.terminate());
  }

  /** What the devices said in a SigMF archive, its times in seconds from the first sample; throws why it cannot be heard. */
  function replay(x, archive, records) {
    const h = x.wg_devices_new(2000000); // the rate is the recording's own: this handle only holds the words
    const put = (bytes, room) => { const at = room(); new Uint8Array(x.memory.buffer, at, bytes.length).set(bytes); };
    const text = new TextEncoder().encode(JSON.stringify(records));
    put(archive, () => x.wg_devices_input_i8(h, Math.ceil(archive.length / 2)));
    put(text, () => x.wg_devices_text(h, text.length));
    const n = x.wg_devices_replay(h);
    const said = JSON.parse(new TextDecoder().decode(new Uint8Array(x.memory.buffer, x.wg_devices_answer(h), n)));
    x.wg_devices_free(h);
    if (said.error) throw new Error(said.error);
    return said;
  }

  /** Each station with a protocol sends that record's own example, every `every_s` seconds. */
  function air(stations, records, rate, centreHz, random) {
    const senders = stations.map((st) => {
      let t = 0;
      const edges = records.find((r) => r.id === st.protocol).example.runs.map((us) => { t += (us * rate) / 1e6; return t; });
      return { edges, every: Math.round(st.every_s * rate), turn: (2 * Math.PI * (st.mhz * 1e6 - centreHz)) / rate, dbfs: st.dbfs };
    });
    let n = 0; // samples made so far
    // the noise of one second, made once: a band of 2 MS/s would cost the page a new one each time
    const hiss = Float32Array.from({ length: 2 * Math.min(rate, 262144) }, (_, i, r = Math.sqrt(-2 * Math.log(1 - random()))) => (i % 2 ? r * Math.sin(2 * Math.PI * random()) : r * Math.cos(2 * Math.PI * random())));
    return (count, gainDb, noiseDb) => {
      const iq = new Float32Array(2 * count);
      const noise = Math.pow(10, noiseDb / 20) / Math.SQRT2;
      let from = Math.floor(random() * hiss.length);
      for (let i = 0; i < iq.length; i++) { iq[i] = noise * hiss[from]; from = from + 1 === hiss.length ? 0 : from + 1; }
      for (const s of senders) {
        const amp = Math.pow(10, (s.dbfs + gainDb) / 20);
        const last = s.edges[s.edges.length - 1];
        let run = 0;
        for (let i = 0; i < count; i++) {
          const into = (n + i) % s.every;
          if (into === 0 || i === 0) run = 0;
          if (into >= last) continue;
          while (s.edges[run] <= into) run += 1;
          // the share of this sample it is on for: an edge falls inside a sample, as at a real radio
          let share = 0;
          for (let at = into, r = run; at < into + 1 && r < s.edges.length; r++) {
            const to = Math.min(s.edges[r], into + 1);
            if (r % 2 === 0) share += to - at;
            at = to;
          }
          if (!share) continue; // a gap
          const p = s.turn * ((n + i) % rate); // a whole number of hertz comes round in a second
          iq[2 * i] += share * amp * Math.cos(p);
          iq[2 * i + 1] += share * amp * Math.sin(p);
        }
      }
      n += count;
      return iq;
    };
  }
  g.WaveglassDevices = { receiver, apart, recorded, replay, air };
})(globalThis);
