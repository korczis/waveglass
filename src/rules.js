// The rules of a receive profile in the page (ADR 0026): an expression in the place of a decision, asked
// of the same interpreter the server has (native/rhai/rules.rs, as rhai.wasm). A rule only computes; where
// it fails the usual decision stands and `wrong` says why. A Worker runs this file's `factory` as well.
//
//   const asks = WaveglassRules.of(bytes)      the interpreter's module, its bytes or compiled
//   const ask = asks({ squelch: '...' })       of one profile; null for a profile without rules
//   ask('squelch', given)                      { value, wrong? }, or null where there is no such rule
//   WaveglassRules.late(load)                  asks(rules, tuning), its interpreter loaded when a profile has rules
//   WaveglassRules.floors(ask, frame)          the floors a frame is to stand on; null: as they are
(function (g) {
  function factory(root) {
    function of(module, asker) {
      const x = new WebAssembly.Instance(module, {}).exports;
      const call = asker(x, x.wg_call);
      return (rules) => (rules && Object.keys(rules).length ? (name, given) => {
        if (!rules[name]) return null;
        const said = call(JSON.stringify({ op: 'rule', rules: { [name]: rules[name] }, name, given }));
        // a rule the interpreter does not take was never let in; an older page may still hold one
        return said.ok || { value: given.usual, wrong: said.error.message };
      } : null);
    }
    root.WaveglassRules = { of };
  }
  factory(g);
  // An instance reserves gigabytes of addresses, which only the collector gives back, and it keeps nothing from one
  // asking to the next (native/rhai/rules.rs). So all the radios of a page ask the same one.
  const asked = new WeakMap(); // the interpreter's module -> its one instance here
  const sharedBy = (module) => {
    if (!asked.has(module)) asked.set(module, g.WaveglassRules.of(module, g.WaveglassBands.asker));
    return asked.get(module);
  };
  /** asks(rules) over an interpreter that is loaded with the first profile that has rules. Until it is there,
   *  and where it does not load, the usual decisions stand; another `tuning` (any object that is new with each
   *  tune, the rules' own if none is given) tries again. What it said when it did not load stands in `wrong` of every
   *  answer, and of `ask` itself, until it is there. */
  g.WaveglassRules.late = (load) => {
    let asks = null;
    let tried = null;
    let loads = false;
    let wrong = '';
    return (rules, tuning = rules) => {
      if (!rules) return null;
      if (asks) return asks(rules);
      if (tried !== tuning && !loads) {
        tried = tuning;
        loads = true;
        load().then((module) => { asks = sharedBy(module); }).catch((e) => { wrong = e.message; loads = false; });
      }
      return wrong ? Object.assign((name, given) => (rules[name] ? { value: given.usual, wrong } : null), { wrong }) : null;
    };
  };
  const PLACES = 33; // a look's floor (native/spectrum.rs FLOORS)
  g.WaveglassRules.factory = factory;
  g.WaveglassRules.floors = (ask, frame) => {
    const usual = frame.floors || new Array(PLACES).fill(frame.floor);
    return ask && ask('floor', { usual, median: frame.floor });
  };
  /** Which decisions are the profile's, as a frame says it: null without rules. */
  g.WaveglassRules.said = (rules, ...answers) => {
    const names = Object.keys(rules || {});
    return names.length ? { for: names, wrong: answers.map((a) => a && a.wrong).find(Boolean) || null } : null;
  };
})(globalThis);
