// Drivers of the reader's own: files that describe a radio the page has no record of, kept in this browser.
// A file is a record (.json) or a short script that makes one (.rhai), read by the interpreter the page has
// already (native/rhai, wasm) and held to the contract a server holds its own to (native/rhai/driver.rs). It
// is data: it runs once, computes a record and reaches nothing. It is checked again on every visit.
//
//   const own = WaveglassOwnDrivers({ board, shipped, rhai })     rhai() → the interpreter (src/bands.js)
//   await own.put('attic.rhai', source)    keeps it → its record; what is wrong is thrown, with line and column
//   own.remove('attic')
//   await own.read()                       reads what is kept; nothing is loaded when that is nothing
//   own.records()                          { name: record } of those that are right
//   own.list()                             [{ id, file, label, wrong }]     wrong: null, or { message, line, column }
(function (g) {
  const idOf = (file) => file.replace(/\.[^.]*$/, '');

  g.WaveglassOwnDrivers = ({ board, shipped, rhai }) => {
    let read = new Map(); // name → { file, record } or { file, wrong }
    const texts = Object.fromEntries(Object.entries(shipped).map(([id, r]) => [id, JSON.stringify(r)]));
    /** What each of `files` makes; one may stand on another. */
    async function all(files) {
      if (!files.length) return new Map();
      const host = await rhai();
      const own = Object.fromEntries(files.map((d) => [idOf(d.file), d.source]));
      return new Map(files.map(({ file, source }) => {
        const said = host.call({ op: 'driver', file, source, shipped: texts, own });
        return [idOf(file), said.error ? { file, wrong: said.error } : { file, record: said.ok }];
      }));
    }
    return {
      async put(file, source) {
        const files = [...board.get('drivers').filter((d) => idOf(d.file) !== idOf(file)), { file, source }];
        const now = await all(files);
        const { record, wrong } = now.get(idOf(file));
        if (wrong) throw Object.assign(new Error(wrong.message), wrong);
        if (!board.set('drivers', files)) throw new Error('twenty drivers are kept here at most: remove one first');
        read = now;
        return record;
      },
      async remove(id) {
        board.set('drivers', board.get('drivers').filter((d) => idOf(d.file) !== id));
        read = await all(board.get('drivers'));
      },
      async read() { read = await all(board.get('drivers')); },
      records: () => Object.fromEntries([...read].filter(([, d]) => d.record).map(([id, d]) => [id, d.record])),
      list: () => [...read].map(([id, d]) => ({ id, file: d.file, label: d.record ? d.record.label : id, wrong: d.wrong || null })),
    };
  };
})(globalThis);
