// What a link asked of a radio far away. Others may be listening to it, so opening the link never tunes it: this card
// says what was asked and tunes to it with one press. It is gone once the radio took it or it is dismissed, and once
// somebody tunes the radio otherwise; what a radio's own job does to its tuning is nobody's wish and leaves it. Until
// then the address says what the link asked, and afterwards where the radio stands. A link to the page's own radio
// tunes it, as the README says; the card is not for it.
//
//   const offer = WaveglassOffer({ $, say, go, shown, ended })   go(ask) tunes to it: true once the radio has it, 'asks'
//                                  while another card asks the reader about it; shown(hz) is a frequency in words, ended(passed)
//                                  is called when what was asked is answered, `passed` while another card asked about it;
//                                  there(ask) says whether the radio stands where it asks, arrived(ask) follows a take-over
//                                  that brought it there and again(ask) one that failed
//   offer.asks(ask)                what a link asked (see `asked`); it waits until its radio is shown
//   offer.open(), offer.of(id)     that, as long as nobody answered it; of(id) is null for another radio
//   offer.show(name, now, job)     the card: what was asked, over the tuning in force and the job the radio works for
//   offer.hide()                   no card, but what was asked still waits: only the radio's key may tune it
//   offer.pass(now)                no card while another one asks the reader about it, over the tuning in force
//   offer.passed()                 what that other card is about, else null
//   offer.through(run)             run() is the tuning that other card sends: what comes of it for the link
//   offer.moved(now, job)          the tuning in force now; `job` null when a person tuned it
//   offer.end()                    answered
// No DOM and no state:
//   asked(id, link, band, query)   what a link to the radio `id` asks: { id, query, band } or { id, query, module, hand, step, tune };
//                                  null for one that names neither a frequency nor a module of the page
//   place(ask, on)                 where that is on the radio shown: { hz, mode, tuning, receiver, band, name }, hz 0 out of its range.
//                                  What the card says and what the radio is asked for both come from here
//   stands(its, now, same)         whether the radio is there; `same` says whether two names are one receiver
//   otherwise(was, now, job)       whether a person tuned the radio between the two
//   address(query, ask)            the page's address while the question is open: the link's tuning, the page's own views
(function () {
  const TUNED = ['freq', 'listen', 'mode', 'width', 'parameters'];
  const PLACE = ['freq', 'rate', 'listen', 'mode'];
  const VIEWS = ['lang', 'max', 'explain', 'setup', 'rx', 'zoom']; // of an address, what is the page's and no radio's
  const pick = (from, keys) => Object.fromEntries(keys.filter((k) => from[k]).map((k) => [k, from[k]]));

  function asked(id, { module, hand, step, tune }, band, query) {
    if (!tune.freq && !tune.listen) return band ? { id, query, band } : null;
    return { id, query, module, hand, step, tune: pick(tune, TUNED) };
  }

  /** `on` is the radio shown: range, opens(band), edges(band), bandAt(hz, module), its(band) the receiver it hears a band
   *  with, brief(mode) that receiver's name or '', shown(hz) and word(label). */
  function place({ band, module, hand, tune }, on) {
    if (band) {
      const at = on.opens(band);
      if (!at) return { hz: 0 };
      return { hz: at.listen || at.freq, mode: on.its(band), band, name: on.word(band.label), ...on.edges(band) };
    }
    const hz = tune.listen || tune.freq;
    if (hz < on.range[0] || hz > on.range[1]) return { hz: 0 };
    const there = on.bandAt(hz, module) || null;
    // a receiver nobody picked goes where the band there has its own; its width and settings go with it
    const mode = !hand && there ? on.its(there) : tune.mode;
    // a band whose devices are read is looked at, as its own links say; anything else is listened to
    const looks = !tune.listen && !!there && !there.audible;
    return { hz, mode, band: there, name: [on.shown(hz), on.brief(mode)].filter(Boolean).join(', '),
      tuning: looks ? { freq: hz, listen: 0 } : { listen: hz },
      receiver: mode === tune.mode ? pick(tune, ['mode', 'width', 'parameters']) : {} };
  }

  /** A module is where its band is: any place in it. A link that names no receiver is content with any. */
  function stands({ hz, from = hz, to = hz, mode }, now, same) {
    const at = now.listen || now.freq;
    return from <= at && at <= to && (!mode || same(mode, now.mode));
  }

  /** A scan moves the radio all the time. No job lets anybody else move its centre, so another centre is its own doing
   *  as well; what is listened to within its band is a person's. */
  function otherwise(was, now, job) {
    if (PLACE.every((k) => was[k] === now[k])) return false;
    return !(job && (job.kind === 'scan' || was.freq !== now.freq || was.rate !== now.rate));
  }

  function address(query, ask) {
    const q = new URLSearchParams(ask.query);
    for (const k of VIEWS) if (query.has(k)) q.set(k, query.get(k)); else q.delete(k);
    q.set('remote', ask.id); // still called, it is not the radio the page shows
    return q;
  }

  window.WaveglassOffer = ({ $, say, go, shown, ended, there, arrived, again }) => {
    let ask = null;
    let under = null; // the tuning under the card
    let name = '';
    let passed = false; // another card asks the reader about it
    const hide = () => $('offer').classList.add('hidden');
    function pass(now = under) { passed = true; under = now; hide(); }
    function end() {
      const [open, other] = [!!ask, passed];
      ask = under = null;
      passed = false;
      hide();
      if (open) ended(other);
    }
    function moved(now, job) {
      if (!under) return;
      if (otherwise(under, now, job)) { end(); return; }
      under = now;
      const text = job && job.kind === 'scan'
        ? say('The link asked for {1}. This radio scans for its job, and goes there only when you press.', name)
        : say('The link asked for {1}. This radio stays at {2} until you press: others may be listening to it.', name, shown(now.listen || now.freq));
      if ($('offer-text').textContent !== text) $('offer-text').textContent = text; // it is read aloud
    }
    async function through(run) {
      const its = passed ? ask : null; // read first: the tuning ends the question
      const ok = await run();
      if (its && ok) {
        if (ask === its) end();
        if (there(its)) arrived(its); // and not where the reader dialled meanwhile
      } else if (its && ask === its) again(its);
      return ok;
    }
    $('offer-yes').addEventListener('click', async () => {
      const its = ask;
      $('offer-yes').disabled = true;
      // a radio that did not take it, as while its connection is renewed, can be asked again
      try {
        const took = await go(its);
        if (ask === its && took) { if (took === 'asks') pass(); else end(); }
      } finally { $('offer-yes').disabled = false; }
    });
    $('offer-no').addEventListener('click', end);
    return { moved, hide, end, pass, through,
      passed: () => (passed ? ask : null),
      open: () => ask,
      of: (id) => (ask && ask.id === id ? ask : null),
      asks(its) { ask = its; },
      show(what, now, job) {
        if (!ask) return;
        passed = false;
        name = what;
        under = under || now;
        moved(now, job); // tuned otherwise while its connection was away
        if (!ask) return;
        $('offer-yes').textContent = say('Tune to {1}', name);
        $('offer').classList.remove('hidden');
      } };
  };
  Object.assign(window.WaveglassOffer, { asked, place, stands, otherwise, address });
})();
