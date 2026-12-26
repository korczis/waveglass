// The set-up view's server where there is none, as on the public page: the answers of /api/radios
// (native/server/front.rs) over invented radios in this page's memory. Nothing is kept.
(function () {
  const START = [
    { id: 'attic', name: 'Attic', driver: 'hackrf', device: { serial: '0001' }, enabled: true, start: { freq: 98e6, mode: 'wfm' }, revision: 1 },
    { id: 'garden', name: 'Garden', driver: 'rtlsdr', device: { serial: '00000001' }, enabled: false, start: { freq: 433.92e6, mode: 'nfm' }, revision: 1 },
  ];
  const FOUND = [{ driver: 'hackrf', label: 'HackRF One', serial: '0001' }, { driver: 'rtlsdr', label: 'Generic RTL2832U', serial: '00000001' },
    { driver: 'rtlsdr', label: 'Generic RTL2832U', serial: '00000002' }];

  window.WaveglassSetupDemo = { create(drivers) {
    let all = { schema: 'waveglass-radios/1', revision: 1, radios: structuredClone(START) };
    const answer = () => structuredClone({ ...all, drivers, radios: all.radios.map((r) => ({ ...r,
      state: { process: r.enabled ? 'up' : 'off', device: r.enabled ? 'idle' : 'unknown', error: null, starts: r.enabled ? 1 : 0 } })) });
    const keep = (radios) => { all = { ...all, revision: all.revision + 1, radios }; return answer(); };
    const next = () => all.revision + 1;
    return { demo: true, async ask(method, path, body) {
      if (path === '/found') return { devices: FOUND.map((d) => ({ ...d, radio: (all.radios.find((r) => r.driver === d.driver && r.device.serial === d.serial) || {}).id || null })) };
      const id = path.slice(1).split('?')[0];
      if (method === 'POST') return keep([...all.radios, { enabled: false, device: {}, start: {}, ...body, revision: next() }]);
      if (method === 'PUT') return keep(body.radios.map((r) => ({ device: {}, start: {}, ...r, enabled: !!r.enabled && all.radios.some((x) => x.id === r.id), revision: next() })));
      if (method === 'PATCH') return keep(all.radios.map((r) => (r.id === id ? { ...r, ...body, revision: next() } : r)));
      if (method === 'DELETE') return keep(all.radios.filter((r) => r.id !== id));
      return answer();
    }, params: async (id) => ({ ...all.radios.find((r) => r.id === id).start }) };
  } };
})();
