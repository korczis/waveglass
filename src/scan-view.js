// A radio that scans (the job `scan`, native/server/jobs/scan.rs), on the page: how far it is, what holds it, and
// what it found, in the panel Found that every band has. The radio jumps from band to band meanwhile, so this
// stands in the place of the band's own view until the reader chooses that. What was found is asked of the server,
// which remembers it, also after somebody took the radio to listen to a find. The choice of the views is here too: the
// scan, the job (src/job-view.js), this band. A job that decodes is shown first, for what it has read.
//
//   const scan = WaveglassScan({ $, say, word, heard, tools, ask, jobs })
//   scan.show(job)    the job of the radio the page shows, as the server says it, or null; without a scan its view closes
//   scan.paint(dial)  with every frame; the panel paints once a second
//   scan.moves()      whether a scan moves the radio by itself now
//   scan.leave()      shows the band's own view, as its button does
(function () {
  const EVERY_MS = 2000;

  /** The server's memory, asked in the background: an answer is the last one that came, until a newer one is here. */
  function far(ask, now = Date.now) {
    const last = new Map(); // question -> { q, at, told }
    return { ask(question, args) {
      const q = `api/${question}?${new URLSearchParams(args)}`;
      const known = last.get(question);
      const same = known && known.q === q;
      if (!same || now() - known.at >= EVERY_MS) {
        const mine = { q, at: now(), told: same ? known.told : null };
        last.set(question, mine);
        ask(q).then((told) => { mine.told = told; }, () => {}); // the server is away: what is known stays
      }
      return last.get(question).told;
    } };
  }

  window.WaveglassScan = ({ $, say, word, heard, tools, ask, jobs }) => {
    const [place, box, choice] = [$('band-view'), $('scan-view'), $('scan-switch')];
    const mhz = (hz) => String(Math.round(hz / 1e4) / 100);
    let range = null;
    let panel = null;
    let job = null;
    let chosen = ''; // 'scan', 'job' or 'band', once the reader chose what to see here
    const there = () => ({ scan: !!panel, job: jobs.has(job), band: true });
    const view = () => (there()[chosen] ? chosen : panel ? 'scan' : job && job.kind === 'decode' && there().job ? 'job' : 'band');

    const open = (el, on) => { el.classList.toggle('hidden', !on); el.classList.toggle('flex', on); };
    function arrange() {
      const [has, now] = [there(), view()];
      open(choice, has.scan || has.job);
      open(box, now === 'scan');
      open($('job-view'), now === 'job');
      place.toggleAttribute('data-scan', now !== 'band');
      for (const b of choice.children) {
        b.setAttribute('aria-pressed', String(b.dataset.view === now));
        b.classList.toggle('hidden', !has[b.dataset.view]);
      }
      jobs.show(job, now === 'job');
    }
    const choose = (one) => { chosen = one; arrange(); };
    choice.addEventListener('click', (e) => {
      const b = e.target.closest('[data-view]');
      if (b) choose(b.dataset.view);
    });

    function show(now) {
      job = now;
      if (!job || job.kind !== 'scan' || !job.last) {
        range = panel = null;
        return arrange();
      }
      const { hz: [from, to], window: at, windows, on_mhz: on, passes, pass_s: lasts } = job.last;
      if (!range || range.from_mhz !== from / 1e6 || range.to_mhz !== to / 1e6) {
        range = { from_mhz: from / 1e6, to_mhz: to / 1e6 };
        const memory = far(ask);
        $('scan-found').textContent = '';
        panel = window.WaveglassPanels.found.make({ root: $('scan-found'), say, word, ...tools, survey: () => memory, range });
      }
      const moves = job.state === 'running';
      $('scan-title').textContent = moves ? say('This radio scans {1} to {2} MHz', mhz(from), mhz(to)) : say('The scan of {1} to {2} MHz stands', mhz(from), mhz(to));
      $('scan-way').textContent = [say('window {1} of {2}, at {3} MHz', at, windows, mhz(on * 1e6)),
        say('passes done: {1}', passes), say('one pass takes about {1} s', lasts)].join(' · ');
      $('scan-why').textContent = job.why ? heard(job.why) : moves
        ? say('It moves the radio, and the spectrum with it. To listen to a find or to tune, take the radio over: the scan waits, and goes on when you give it back.')
        : say('What it found stays here until the server starts again.');
      arrange();
    }
    const paint = (dial, now = Date.now()) => { if (view() === 'scan') panel.paint({ dial, now }); };
    return { show, paint, moves: () => Boolean(job) && job.kind === 'scan' && job.state === 'running', leave: () => choose('band') };
  };
  window.WaveglassScan.far = far;
})();
