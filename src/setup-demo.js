// The set-up view's server where there is none, as on the public page: the answers of /api/radios
// (native/server/front.rs) over invented radios in this page's memory. Nothing is kept.
(function () {
  /** Two radios of the first two records that are no simulation, and a third device that is plugged in. */
  function invented(drivers) {
    const [a, b] = Object.entries(drivers).filter(([id]) => id !== 'sim').map(([driver, { label }]) => ({ driver, label }));
    return { start: [
      { id: 'attic', name: 'Attic', driver: a.driver, device: { serial: '0001' }, enabled: true, start: { freq: 98e6, mode: 'wfm' }, revision: 1,
        job: { kind: 'listen', tuning: { listen: 98.1e6, profile: 'wfm' } } },
      { id: 'garden', name: 'Garden', driver: b.driver, device: { serial: '00000001' }, enabled: false, start: { freq: 433.92e6, mode: 'nfm' }, revision: 1 },
    ], found: [{ ...a, serial: '0001' }, { ...b, serial: '00000001' }, { ...b, serial: '00000002' }] };
  }

  window.WaveglassSetupDemo = { create(records) {
    const run = () => Object.fromEntries(Object.entries(records).filter(([, d]) => d.match)); // those a server runs
    const { start, found } = invented(run());
    let all = { schema: 'waveglass-radios/1', revision: 1, radios: start };
    const answer = () => structuredClone({ ...all, drivers: run(), radios: all.radios.map((r) => ({ ...r,
      state: { process: r.enabled ? 'up' : 'off', device: r.enabled ? 'idle' : 'unknown', error: null, starts: r.enabled ? 1 : 0,
        ...(r.job && { job: { state: r.enabled && r.job.on !== false ? 'running' : 'off', since: 0 } }) } })) });
    /** A radio with a change made: `work` starts and stops the job it has, and null takes a job away. */
    const changed = (r, { work, ...more }) => {
      const next = { ...r, ...more };
      if (!next.job) { delete next.job; return next; }
      const { on, ...job } = next.job;
      const stopped = work ? work === 'stop' : on === false;
      return { ...next, job: { ...job, ...(stopped && { on: false }) } };
    };
    const keep = (radios) => { all = { ...all, revision: all.revision + 1, radios }; return answer(); };
    const next = () => all.revision + 1;
    return { demo: true, async ask(method, path, body) {
      if (path === '/found') return { devices: found.map((d) => ({ ...d, radio: (all.radios.find((r) => r.driver === d.driver && r.device.serial === d.serial) || {}).id || null })) };
      const id = path.slice(1).split('?')[0];
      if (method === 'POST') return keep([...all.radios, { enabled: false, device: {}, start: {}, ...body, revision: next() }]);
      if (method === 'PUT') return keep(body.radios.map((r) => ({ device: {}, start: {}, ...r, enabled: !!r.enabled && all.radios.some((x) => x.id === r.id), revision: next() })));
      if (method === 'PATCH') return keep(all.radios.map((r) => (r.id === id ? { ...changed(r, body), revision: next() } : r)));
      if (method === 'DELETE') return keep(all.radios.filter((r) => r.id !== id));
      return answer();
    }, params: async (id) => ({ ...all.radios.find((r) => r.id === id).start }) };
  } };
})();
