// A radio with a job (ADR 0028) is tuned elsewhere only by who takes it over. This card asks for that when the
// server refuses a tuning, says who has the radio and for how long, and gives it back. What may be done the server
// decides (native/server/runner.rs); the page shows it, for a radio behind any address or far away alike.
(function () {
  const EVERY_MS = 10000; // how often a radio that somebody has is asked how it fares
  const SOON_MIN = 5; // the last minutes are said aloud: the sound will change
  const REFUSED = /^this radio works for its job ([a-z0-9-]+): /;

  /** Whole minutes from `now` to `until`, both in seconds; one that began counts. */
  const minutes = (until, now) => Math.max(0, Math.ceil((until - now) / 60));

  window.WaveglassTaken = ({ $, say, word, tune, give, ask, harmless, left = () => {} }) => { // left(): the tuning was given up
    let wish = null; // the tuning that was refused
    let picked = false; // and whether its receiver was picked by hand
    let kind = ''; // the job somebody took the radio from
    let timer = 0;
    const JOB = { watch: say('watch'), decode: say('decode'), scan: say('scan'), listen: say('listening') };
    const named = (its) => JOB[its] || word(its); // a server may have a kind this page does not know
    const WHO = { page: say('Somebody at a page of this server'), agent: say('An agent'), remote: say('Somebody far away'), program: say('A program') };

    function paint(text, { yes, no, soon = false }) {
      $('taken-text').textContent = text;
      $('taken-yes').textContent = yes;
      $('taken-yes').classList.toggle('hidden', !yes);
      $('taken-no').textContent = no;
      $('taken').classList.toggle('border-warning', soon);
      $('taken').classList.toggle('border-default-medium', !soon);
      $('taken').classList.remove('hidden');
    }
    function hide() {
      wish = null;
      $('taken').classList.add('hidden');
    }
    /** What a server said of a tuning: whether it was that the radio is at work. Then this card asks, and tunes the same
     *  if it may: `hand` says whether the receiver was picked by hand. */
    function refused(message, update, hand) {
      const [, job] = REFUSED.exec(message) || [];
      if (!job) return false;
      [wish, picked] = [harmless(update), hand];
      paint(say('This radio works for its job {1}. Take it over? The job waits, and goes on when you give the radio back or leave.', named(job)),
        { yes: say('Take over'), no: say('Leave it') });
      return true;
    }
    /** Asks again and again: a status that did not come leaves the minutes counting. */
    function look() {
      timer = setTimeout(() => { look(); ask(); }, EVERY_MS);
    }
    /** How the shown radio's job fares, as its status says it; undefined for a radio without one. `now` is the time at its
     *  server, for the clock here may be another one; a server that does not say it is taken to have the same. */
    function show(job, now = Date.now() / 1000) {
      clearTimeout(timer);
      const held = job && job.state === 'paused' && job.held;
      if (!held) {
        // what the reader sees change is said: the sound and the band are the job's again
        if (kind && !wish) {
          paint(job ? say('The radio went back to its job {1}.', named(job.kind)) : say('This radio has no job any more.'), { yes: '', no: say('Close') });
        }
        kind = '';
        return;
      }
      kind = job.kind;
      look();
      if (wish) return; // the question stands until it is answered
      const left = minutes(held.until, now);
      paint(say('{1} has this radio; its job {2} waits. It goes back in {3} min, or when nobody listens.', WHO[held.by] || held.by, named(job.kind), left),
        { yes: say('Keep it'), no: say('Give back'), soon: left <= SOON_MIN });
    }
    $('taken-yes').addEventListener('click', () => {
      const [update, hand] = wish ? [wish, picked] : [{}, undefined];
      hide(); // what comes of it is said by the radio's next status, or by its refusal
      return tune({ ...update, take: 'page' }, hand);
    });
    $('taken-no').addEventListener('click', () => {
      const [back, dropped] = [kind && !wish, !!wish];
      hide();
      if (dropped) left();
      if (back) give();
    });
    /** Another radio is shown: what was asked or said was of the one before. */
    function leave() {
      clearTimeout(timer);
      kind = '';
      hide();
    }
    /** What the question was about is settled otherwise: it goes, and what the radio does stays said. */
    function drop() { if (wish) hide(); }
    return { refused, show, leave, drop };
  };
  /** Whether a radio refused a tuning because it is at work: then the card asks about it. */
  window.WaveglassTaken.atWork = (message) => REFUSED.test(message);
  window.WaveglassTaken.minutes = minutes;
  /** Whether a radio's job is what it does now: only then does its job keep the band and the gain. */
  window.WaveglassTaken.works = (job) => !!job && ['starting', 'running'].includes(job.state);
})();
