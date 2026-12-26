// A band as the page and the build understand it: the interpreter of its script, the contract the
// answer must meet, and the conventions that fill what the script leaves out. No DOM: the build
// (scripts/bands.mjs), the page's editor and the tests run the same code.
//
//   const rhai = await WaveglassBands.interpreter(bytes)      the wasm of native/rhai
//   rhai(source)                      { ok: value } | { error: { message, line, column } }
//   rhai.call({ op, ... })            the same answer to a request to the protocol host (native/rhai/lib.rs)
//   WaveglassBands.check(value, schema)   what breaks the contract, one sentence each; [] when none
//   WaveglassBands.complete(id, value, kinds)   the band with every convention filled in; kinds are the
//                                         profiles that can be received (WaveglassProfiles.of)
(function (g) {
  const RATE = 8000000;

  /** A question in JSON to a wasm module of native/json: one of its entries, `by`. */
  const asker = (x, by) => (text) => {
    const script = new TextEncoder().encode(text);
    const at = x.wg_alloc(script.length);
    new Uint8Array(x.memory.buffer, at, script.length).set(script);
    const out = by(at, script.length);
    x.wg_free(at, script.length);
    const length = new DataView(x.memory.buffer).getUint32(out, true);
    const answer = JSON.parse(new TextDecoder().decode(new Uint8Array(x.memory.buffer, out + 4, length)));
    x.wg_free(out, length + 4);
    return answer;
  };
  async function interpreter(bytes) {
    const x = (await WebAssembly.instantiate(bytes, {})).instance.exports;
    const request = asker(x, x.wg_call);
    return Object.assign(asker(x, x.wg_eval), { call: (q) => request(JSON.stringify(q)) });
  }

  const kind = (v) => (v === null ? 'null' : Array.isArray(v) ? 'array' : typeof v);
  /** The part of JSON Schema the contract uses; a keyword it does not know is an error of the schema. */
  function check(v, s, at = 'the band') {
    const out = [];
    const is = kind(v);
    const known = ['$schema', '$id', '$comment', 'type', 'required', 'additionalProperties', 'properties', 'items', 'enum',
      'minLength', 'maxLength', 'minimum', 'maximum', 'minItems', 'maxItems', 'uniqueItems'];
    for (const k of Object.keys(s)) if (!known.includes(k)) throw new Error(`the contract uses ${k}, which nothing checks`);
    if (s.enum && !s.enum.includes(v)) return [`${at} is one of ${s.enum.join(', ')}, not ${JSON.stringify(v)}`];
    if (s.type) {
      const want = s.type === 'integer' ? 'number' : s.type;
      if (is !== want || (s.type === 'integer' && !Number.isInteger(v))) return [`${at} is ${/^[aio]/.test(s.type) ? 'an' : 'a'} ${s.type}, not ${JSON.stringify(v)}`];
    }
    if (is === 'string' && (v.length < (s.minLength || 0) || v.length > (s.maxLength ?? Infinity))) out.push(`${at} has ${s.minLength || 0} to ${s.maxLength} characters, not ${v.length}`);
    if (is === 'number' && (v < (s.minimum ?? -Infinity) || v > (s.maximum ?? Infinity))) out.push(`${at} lies between ${s.minimum} and ${s.maximum ?? 'any'}, not at ${v}`);
    if (is === 'array') {
      if (v.length < (s.minItems || 0) || v.length > (s.maxItems ?? Infinity)) out.push(`${at} has ${s.minItems || 0} to ${s.maxItems} items, not ${v.length}`);
      if (s.uniqueItems && new Set(v).size !== v.length) out.push(`${at} names an item twice`);
      v.forEach((item, i) => out.push(...check(item, s.items, `${at}[${i}]`)));
    }
    if (is === 'object') {
      const path = (k) => (at === 'the band' ? k : `${at}.${k}`);
      for (const k of s.required || []) if (!(k in v)) out.push(`${path(k)} is missing`);
      for (const [k, item] of Object.entries(v)) {
        if (s.additionalProperties === true) continue;
        if (s.properties[k]) out.push(...check(item, s.properties[k], path(k)));
        else out.push(`${path(k)} is not a key the contract knows: ${Object.keys(s.properties).join(', ')}`);
      }
    }
    return out;
  }

  function complete(id, v, kinds) {
    const { presentation: usual, gives } = kinds.get(v.mode);
    const station = gives.includes('station');
    const plan = v.plan || [];
    const own = v.panels || (station ? ['stations'] : plan.length ? ['channels', 'activity', 'log'] : ['activity', 'log']);
    const panels = own.includes('found') ? own : [...own, 'found']; // every band has a memory
    const audible = v.audible !== false && gives.includes('audio');
    return { id, label: v.label, ...(v.kind ? { kind: v.kind } : {}), about: v.about || '', mhz: v.mhz, mode: v.mode, step: v.step || usual.step,
      rate: v.rate || RATE, width: v.width || usual.occupied, plan, parts: v.parts || [], panels,
      audible, card: v.card || (!audible ? 'traffic' : station ? 'station' : 'channel'), stay: v.stay || usual.stay, ...(v.hear ? { hear: v.hear } : {}), ...(v.start ? { start: v.start } : {}) };
  }
  /** The band a tuning is in: the one whose parts or plan hold the channel on the dial (the centre,
   *  when none is), else the one whose centre is in view. Its mode is the receiver's in both; a band
   *  nobody can hear is looked at whatever is received. */
  function at(bands, { freq, listen, rate, mode }) {
    // A data band also names the demodulator it used before receiver profiles. A direct
    // tune with that mode must still find its decoders ahead of a wider allocation.
    // Keep input order so the view explicitly chosen by the operator stays first.
    const matches = (b) => b.mode === mode || b.hear === mode;
    const own = [...bands.filter(matches), ...bands.filter((b) => !matches(b) && !b.audible)];
    const hz = listen || freq;
    const holds = (b) => {
      const edges = [...b.parts.flatMap((p) => [p.from, p.to]), ...b.plan.map((c) => c.mhz)];
      return edges.length > 0 && hz >= Math.min(...edges) * 1e6 && hz <= Math.max(...edges) * 1e6;
    };
    return own.find(holds) || own.find((b) => Math.abs(b.mhz * 1e6 - freq) < rate * 0.45);
  }
  g.WaveglassBands = { asker, interpreter, check, complete, at };
})(globalThis);
