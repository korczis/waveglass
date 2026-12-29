// The way from the frequency on the dial to what is shown, drawn as five steps one can press:
// frequency, module, receiver, decoder, view. Pointed at or focused, a step says in a sentence what it
// did; pressed, it does the one thing there is to do about it.
//
//   steps(now, { say, word })     the five, as { key, title, value, says, act, off }; no DOM
//      now: { hz, by, name, band, receiver, own, hears, decoders, panels, open }
//      `by` and `name` are WaveglassModules.resolve's, `receiver` the name of the one in use, `own`
//      the band's when it is another, `decoders` and `panels` titles, `open` the title of the open one
//   WaveglassBandPath.create({ root, about, say, word, act })   → { paint(now) }: act[key]() on a press
(function (g) {
  const mhz = (hz) => (hz / 1e6).toFixed(6).replace(/0{1,3}$/, ''); // kHz, and what is finer where the dial is
  function steps(now, { say, word }) {
    const { band, by } = now;
    const WHY = {
      named: () => say('The address names this module. Press to let the frequency choose.'),
      opened: () => say('You opened this module; it stays until the dial leaves it. Press to see and change its script.'),
      channel: () => say('The frequency is its channel {1}. Press to see and change its script.', word(now.name)),
      part: () => say('The frequency lies in its part {1}. Press to see and change its script.', word(now.name)),
      range: () => say('The frequency lies between its parts. Press to see and change its script.'),
      view: () => say('No module has this frequency; this one is the nearest in view. Press to see and change its script.'),
      '': () => say('No module has this frequency, so the view is a general one. Press to write a module for it.'),
    };
    const receiver = now.hears || now.draws ? now.receiver : say('spectrum');
    const many = now.decoders.length > 8; // a sentence, not a catalogue: the list under the steps has them all
    const some = now.decoders.slice(0, many ? 4 : 8).map(word).join(', ');
    const listed = many ? say('{1} and {2} more', some, now.decoders.length - 4) : some;
    return [
      { key: 'frequency', title: say('Frequency, MHz'), value: `${mhz(now.hz)}${by === 'channel' ? ` · ${word(now.name)}` : ''}`, says: say('The dial is here, and this chooses the rest. Press to go to another frequency.') },
      { key: 'module', title: say('Module'), value: band ? word(band.label) : say('general'), says: WHY[by]() },
      now.own ? { key: 'receiver', title: say('Receiver'), value: `${receiver} → ${now.own}`, says: say('You receive in {1}, this module uses {2}. Press to take it.', receiver, now.own), warn: true }
        : { key: 'receiver', title: say('Receiver'), value: receiver, off: true,
          says: now.draws ? say('It turns the signal into points, in {1}, and there is nothing to hear.', now.receiver) : now.hears ? say('It turns the signal into sound, in {1}.', now.receiver) : say('Nothing is made into sound here: the signal is looked at and decoded.') },
      { key: 'decoder', title: say('Decoder'), value: !listed ? say('not needed') : now.decoders.length === 1 ? listed : say('{1} protocols', now.decoders.length), off: !listed,
        says: listed ? say('It reads what devices send here: {1}. Press for what was read.', listed) : say('Nothing sent here is read as data.') },
      { key: 'view', title: say('View'), value: now.open, off: now.panels.length < 2, says: say('The module shows it in {1}. Press for the next one.', now.panels.join(', ')) },
    ];
  }

  // two rows, so that all five are in sight in the narrow column of the view: two steps, then three
  const CHIP = 'block w-full min-h-11 px-1.5 py-0.5 text-start rounded-base border border-default bg-neutral-secondary-soft hover:bg-neutral-tertiary-medium focus:outline-none focus:ring-2 focus:ring-brand aria-disabled:border-dashed aria-disabled:cursor-default data-[warn=true]:border-warning data-[warn=true]:bg-warning-soft lg:min-h-9';
  function create({ root, about, say, word, act }) {
    let now = [];
    let text = '';
    let shown = null; // the step pointed at or focused
    const write = (el, value) => { if (el.textContent !== value) el.textContent = value; };
    const tell = () => write(about, shown === null ? text : now[shown].says);
    const chips = ['frequency', 'module', 'receiver', 'decoder', 'view'].map((key, i) => {
      const li = root.ownerDocument.createElement('li');
      li.className = `min-w-0 ${i < 2 ? 'col-span-3' : 'col-span-2'}`;
      li.innerHTML = `<button type="button" data-step="${key}" class="${CHIP}"><span class="flex gap-1 text-[0.6875rem] leading-4 text-body">${i ? '<span class="font-semibold text-fg-brand" aria-hidden="true">→</span>' : ''}<span data-title class="truncate min-h-4"></span></span><span data-value class="block min-h-4 truncate text-xs leading-4 font-semibold text-heading"></span></button>`;
      const b = li.querySelector('button');
      for (const on of ['mouseenter', 'focus']) b.addEventListener(on, () => { shown = i; tell(); });
      for (const off of ['mouseleave', 'blur']) b.addEventListener(off, () => { shown = null; tell(); });
      b.addEventListener('click', () => { if (!now[i].off) act[key](); });
      root.append(li);
      return b;
    });
    return { paint(what) {
      now = steps(what, { say, word });
      text = what.band && what.band.about ? word(what.band.about) : now[1].says;
      now.forEach((s, i) => {
        write(chips[i].querySelector('[data-title]'), s.title);
        write(chips[i].querySelector('[data-value]'), s.value);
        // not `disabled`: a step with nothing to press still explains itself to the keyboard
        chips[i].setAttribute('aria-disabled', String(!!s.off));
        chips[i].dataset.warn = String(!!s.warn);
      });
      tell();
    } };
  }
  g.WaveglassBandPath = { steps, create };
})(globalThis);
