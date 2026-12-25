// A device protocol as the page and the build understand it (ADR 0009): what the contract cannot say
// about one record, and what a complete one carries. No DOM: scripts/protocols.mjs, the page and the
// tests run the same code. Decoding itself is the host's (native/rhai/protocol.rs).
//
//   WaveglassProtocols.wrong(record, kinds)          what is wrong with a record that meets the schema
//   WaveglassProtocols.complete(id, record, kinds)   with its id, and each field with its kind's range
//   WaveglassProtocols.proven(host, record)          what its own example says against it
//   WaveglassProtocols.OWNS                          which part of a record each folder of base/ may state
(function (g) {
  const OWNS = { modulation: ['radio'], coding: ['line'], framing: ['frame', 'checks'] };

  /** Whether a length could be read as either of two times of the line. */
  const meet = (a, b, t) => a * (1 + t) >= b * (1 - t) && b * (1 + t) >= a * (1 - t);

  function wrong(r, kinds) {
    const out = [];
    const bits = r.fields.reduce((n, f) => n + f.bits, 0);
    if (bits !== r.frame.bits) out.push(`the fields hold ${bits} bits, the frame ${r.frame.bits}`);
    const pairs = ['zero', 'one', 'mark'];
    pairs.forEach((a, i) => pairs.slice(i + 1).forEach((b) => {
      if (r.line[a].every((x, k) => meet(x, r.line[b][k], r.line.tolerance))) out.push(`${a} and ${b} cannot be told apart at a tolerance of ${r.line.tolerance}`);
    }));
    for (const c of r.checks) if (c.times > r.frame.repeats) out.push(`${c.times} equal rows are asked for, ${r.frame.repeats} are sent`);
    const seen = new Set();
    r.fields.forEach((f, i) => {
      const at = `fields[${i}]`;
      if ('fixed' in f) {
        if ('name' in f || f.fixed >= 2 ** f.bits) out.push(`${at} is fixed: it has no name and fits its ${f.bits} bits`);
        return;
      }
      const kind = kinds[f.name];
      if (!kind) { out.push(`${at} is named ${f.name}, which server/kinds.json does not know: ${Object.keys(kinds).join(', ')}`); return; }
      if (seen.has(f.name)) out.push(`${at} names ${f.name} again`);
      seen.add(f.name);
      if ((kind.type === 'boolean') !== (f.bits === 1)) out.push(`${at}: ${f.name} is a ${kind.type}, in ${f.bits} bits`);
    });
    return out;
  }

  function complete(id, r, kinds) {
    const range = (f) => Object.fromEntries(['min', 'max'].filter((k) => kinds[f.name] && k in kinds[f.name]).map((k) => [k, kinds[f.name][k]]));
    return { id, ...r, fields: r.fields.map((f) => ({ ...f, ...range(f) })) };
  }

  /** The example is the record's own proof: its values make its bits, and its bits its values. */
  function proven(host, r) {
    const sent = host.call({ op: 'encode', record: r, values: r.example.values });
    if (sent.error) return [`the example does not encode: ${sent.error.message}`];
    if (sent.ok.raw !== r.example.raw) return [`the example's values make ${sent.ok.raw}, not ${r.example.raw}`];
    const [got] = host.call({ op: 'decode', records: [r], burst: { runs: sent.ok.runs } }).ok;
    if (!got) return ['the example is not read back'];
    const names = [...new Set([...Object.keys(r.example.values), ...Object.keys(got.values)])];
    return names.filter((k) => got.values[k] !== r.example.values[k]).map((k) => `the example's ${k} is read as ${got.values[k]}, not ${r.example.values[k]}`);
  }
  g.WaveglassProtocols = { OWNS, wrong, complete, proven };
})(globalThis);
