// Every modulation algoglyph has or plans, and what this radio can do with each: the menu of receivers.
// The rows are algoglyph's own (server/modulations.json, scripts/modulations.mjs); what the radio receives
// is what its profiles say, so a row opens by itself once a profile brings its block. No DOM.
(function (root) {
  'use strict';
  const BLOCK = 'waveglass.block.algoglyph.';
  /** From what works here to what is only planned. */
  const STATES = ['here', 'devices', 'live', 'read', 'planned', 'carried'];

  /** The profile that receives a row: called so, or composed of algoglyph's block of that name. */
  const receiver = (row, kinds) => kinds.list.find((p) => (p.aliases || []).includes(row.id)
    || Object.values(p.compose || {}).some((part) => part.block === BLOCK + row.id)) || null;

  /** The rows the decoders of devices read by themselves, whatever the receiver: keyed bursts, and the pulse
   *  positions of the transponders of aircraft. */
  const decoded = (protocols) => new Set(protocols.map((p) => (p.radio.kind === 'mode-s' ? 'ppm' : 'ook')));

  /** 'here': this radio receives it. 'devices': its decoders read it, under Devices. 'live': algoglyph follows it live, no profile here does. 'read':
   *  algoglyph reads recorded samples of it. 'planned': it is in algoglyph's catalogue and not made. 'carried': received by
   *  itself, but at this frequency it is only on the carriers of OFDM ({@link used}). */
  const state = (row, has, heard) => (has ? 'here' : heard.has(row.id) ? 'devices' : row.planned ? 'planned' : row.live ? 'live' : 'read');

  /** The rows by family, in algoglyph's order: [{ id, name, rows: [{ id, name, state, receiver }] }]. */
  function families(rows, kinds, protocols = []) {
    const heard = decoded(protocols);
    const by = new Map();
    for (const row of rows) {
      const own = receiver(row, kinds);
      if (!by.has(row.family)) by.set(row.family, { id: row.family, name: row.family_name, rows: [] });
      by.get(row.family).rows.push({ id: row.id, name: row.name, state: state(row, own, heard), receiver: own && own.id });
    }
    return [...by.values()];
  }

  // What the knowledge base calls a modulation, as algoglyph's rows: a family stands for its usual members.
  const ROWS = { 'am-dsb': ['am'], fm: ['nfm', 'wfm'], fsk: ['fsk-2'], ask: ['ask-4'], '4fsk': ['fsk-4'], 'pi4-dqpsk': ['dqpsk-pi4'], qam: ['qam-16'], ssb: ['usb', 'lsb'] };
  /** Those used at a frequency: [{ id, name, state, receiver }], `mode` being the receiver of the band there:
   *  it is the one offered for a modulation it receives, as that of CB for FM. `carried` are those that ride on
   *  OFDM there: a receiver of theirs would lock on nothing. */
  function used(ids, names, rows, kinds, protocols, mode, carried = []) {
    const heard = decoded(protocols);
    const [band, like] = [kinds.get(mode), kinds.kin(mode)];
    return ids.map((id) => {
      const some = (ROWS[id] || [id]).map((row) => rows.find((r) => r.id === row)).filter(Boolean).map((row) => ({ row, own: receiver(row, kinds) }));
      const its = some.find((s) => s.own && (s.own.id === band.id || (like && kinds.name(s.own.id) === like)));
      const { row, own } = its ? { ...its, own: band } : some.find((s) => s.own) || some[0] || {};
      if (own && carried.includes(id)) return { id, name: names[id], state: 'carried', receiver: null };
      return { id, name: names[id], state: row ? state(row, own, heard) : 'read', receiver: own ? own.id : null };
    });
  }

  /** The menu's options: those `here` first, then the radio's own receivers that are no modulation, then every family. */
  function menu(rows, kinds, { esc, word, say }, protocols, here = []) {
    const groups = families(rows, kinds, protocols);
    const shown = new Set(groups.flatMap((g) => g.rows.map((r) => r.receiver)));
    const why = { here: '', devices: say('decoded by itself, under Devices'), live: say('not connected to this radio yet'), read: say('only from a recording, in algoglyph'), planned: say('planned'), carried: say('here only inside OFDM') };
    const own = kinds.others.filter((p) => !shown.has(p.id));
    const said = new Set(); // one receiver of two rows is offered once: a menu has one place for a value
    const option = (r) => {
      const on = r.state === 'here' && !said.has(r.receiver);
      if (on) said.add(r.receiver);
      return `<option value="${esc(on ? r.receiver : '')}" data-modulation="${esc(r.id)}" data-state="${r.state}"${on ? '' : ' disabled'}>${esc(why[r.state] ? `${r.name} · ${why[r.state]}` : r.name)}</option>`;
    };
    const first = here.map((r) => `<option value="${esc(r.state === 'here' ? r.receiver : '')}" data-used="${esc(r.id)}" data-state="${r.state}"${r.state === 'here' ? '' : ' disabled'}>${esc(why[r.state] ? `${r.name} · ${why[r.state]}` : r.name)}</option>`);
    return [`<option value="">${esc(say('more…'))}</option>`, first.length ? `<optgroup label="${esc(say('Used at this frequency'))}">${first.join('')}</optgroup>` : '',
      ...own.map((p) => `<option value="${esc(p.id)}" title="${esc(word(p.about))}">${esc(word(p.label))}</option>`),
      ...groups.map((g) => `<optgroup label="${esc(say(g.name))}">${g.rows.map(option).join('')}</optgroup>`)].join('');
  }

  root.WaveglassModulations = { STATES, families, used, menu };
}(globalThis));
