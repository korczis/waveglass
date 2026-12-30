// Lab: two computers behind NATs look for a direct way to each other, packet by packet.
(function (g) {
  // `each`: a new public port for each address asked. `lets`: what may come in through a port.
  const KINDS = { open: { each: false, lets: () => true }, address: { each: false, lets: (sent, from) => sent.some((x) => x.at === from.at) },
    port: { each: false, lets: (sent, from) => sent.some((x) => x.at === from.at && x.port === from.port) },
    symmetric: { each: true, lets: (sent, from) => sent.some((x) => x.at === from.at && x.port === from.port) } };
  /** A NAT: its table of ports, each with where it has sent to. */
  function nat(at, kind) {
    const rows = [];
    return { at, rows,
      out(to) {
        let row = rows.find((r) => !KINDS[kind].each || (r.to[0].at === to.at && r.to[0].port === to.port));
        if (!row) rows.push(row = { port: at * 10000 + rows.length + 1, to: [] });
        row.to.push(to);
        return { at, port: row.port };
      },
      in: (port, from) => { const row = rows.find((r) => r.port === port); return !!row && KINDS[kind].lets(row.to, from); } };
  }
  g.WaveglassLabs.ways = {
    title: 'Find a way through two NATs', height: 'h-96', label: 'The packets between a radio and a visitor over time: each line is one packet, and one that stops at a NAT was not let in',
    caption: 'A model of the packets, computed in your browser. Time runs down. A full line arrived; a dashed one was turned away.',
    controls: [
      ...[['home', 'The radio\'s NAT', 'port'], ['away', 'The visitor\'s NAT', 'port']].map(([name, label, value]) => ({ type: 'select', name, label, value,
        options: [['open', 'lets anyone in'], ['address', 'lets in an address it sent to'], ['port', 'lets in an address and port it sent to'], ['symmetric', 'a new port for each address']] })),
      { type: 'radio', name: 'relay', label: 'Where the radio waits', options: [['no', 'only at home'], ['yes', 'at a relay too']], value: 'no' }],
    outputs: { direct: 'a direct way', joined: 'connected', sent: 'packets sent', ports: 'ports opened in the two NATs' },
    run(s) {
      const nats = [nat(1, s.home), nat(3, s.away)];
      const [stun, lines] = [{ at: 2, port: 3478 }, []];
      let time = 0;
      const line = (from, to, ok) => lines.push({ from, to, ok, t: time++ });
      // each learns from the STUN server which port the world sees
      const known = nats.map((n, i) => { const seen = n.out(stun); line(i * 4, 2, true); line(2, i * 4, true); return seen; });
      let direct = false;
      const goal = [known[1], known[0]]; // where each sends: what the other said, then where it was heard from
      for (let round = 0; round < 3 && !direct; round++) {
        for (const i of [0, 1]) {
          const [mine, other] = [nats[i], nats[1 - i]];
          const from = mine.out(goal[i]);
          const ok = other.in(goal[i].port, from);
          line(i * 4, ok ? 4 - i * 4 : other.at, ok);
          if (ok && goal[1 - i].port === from.port && round) { direct = true; break; }
          if (ok) goal[1 - i] = from;
        }
      }
      const relayed = !direct && s.relay === 'yes';
      if (relayed) { line(4, 2, true); line(2, 0, true); line(0, 2, true); line(2, 4, true); }
      const num = { direct, joined: direct || relayed, sent: lines.length, ports: nats[0].rows.length + nats[1].rows.length };
      return { num, lines, out: { direct: direct ? '✓' : '✕', joined: num.joined ? '✓' : '✕', sent: String(num.sent), ports: String(num.ports) } };
    },
    option: (d, s, ui) => { const places = [ui.say('the radio'), ui.say('its NAT'), ui.say('the STUN server'), ui.say('the visitor\'s NAT'), ui.say('the visitor')]; return {
      grid: { left: 24, right: 24, top: 44, bottom: 16 }, tooltip: { trigger: 'axis', axisPointer: { axis: 'y' }, formatter: ([p]) => { const i = Math.max(0, Math.min(d.lines.length - 1, Math.floor(p.axisValue))); return `${i + 1}. ${places[d.lines[i].from]} → ${places[d.lines[i].to]}`; } },
      xAxis: ui.axis({ min: -0.4, max: 4.4, position: 'top', interval: 1, axisLabel: { show: false }, axisTick: { show: false }, splitLine: { show: false } }),
      yAxis: ui.axis({ min: -1, max: Math.max(12, d.lines.length), inverse: true, axisLabel: { show: false }, axisTick: { show: false }, splitLine: { show: false } }),
      series: [...places.map((name, x) => ({ type: 'line', name, silent: true, symbol: 'none', data: [[x, -0.4], [x, Math.max(12, d.lines.length)]], lineStyle: { width: 1, color: ui.muted },
        markPoint: { symbol: 'rect', symbolSize: 1, data: [{ coord: [x, -0.4], label: { show: true, position: 'top', offset: [0, x % 2 ? -14 : 0], color: ui.ink, fontSize: 11, formatter: name } }] } })),
      ...d.lines.map((l) => ({ type: 'line', symbol: ['none', l.ok ? 'arrow' : 'diamond'], symbolSize: 10, showSymbol: false, data: [[l.from, l.t], [l.to, l.t + 0.6]],
        markLine: { symbol: ['none', l.ok ? 'arrow' : 'diamond'], symbolSize: 9, silent: true, label: { show: false }, lineStyle: { width: 2, type: l.ok ? 'solid' : 'dashed', color: ui.color[l.ok ? 2 : 1] },
          data: [[{ coord: [l.from, l.t] }, { coord: [l.to, l.t + 0.6] }]] }, lineStyle: { opacity: 0 } }))],
    }; },
    tasks: [
      { ask: 'Find two NATs between which there is no direct way.', why: 'The port the visitor was told is not the one the radio\'s packets come from, and the visitor\'s NAT lets in only the one it was told.',
        done: (n) => !n.direct && !n.joined, solution: { home: 'symmetric', away: 'port', relay: 'no' } },
      { ask: 'Connect those two after all.', why: 'Both can reach the relay, because both only ever send outwards. It passes the packets on and cannot read them.',
        done: (n) => !n.direct && n.joined, solution: { home: 'symmetric', away: 'port', relay: 'yes' } },
      { ask: 'Leave the radio its NAT with a new port for each address, and find it a direct way.', why: 'A NAT that looks only at the address lets the first packet in from the unexpected port, and the answer goes back to where it came from.',
        done: (n, s) => n.direct && s.home === 'symmetric', solution: { home: 'symmetric', away: 'address', relay: 'no' } }],
  };
})(globalThis);
