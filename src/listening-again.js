// A radio is shared, and somebody else may take it to where there is nothing to hear. The page stops the sound
// there, for a player that is silent would say it plays. What the listener wanted is kept: the sound begins again
// when the same frequency can be heard, unless they gave it up meanwhile. No DOM, no state.
//
//   comes({ waits, now, hears })   whether the sound the listener waits for can be heard now
//   next({ waits, plays, own, moved, was, now, hears })   what a tuning of the radio is to the sound:
//     waits   the frequency the listener waits for in Hz, 0 for none; plays: a player is there
//     own     this page asked for the tuning; moved: it is another place than before
//     was, now   the frequency listened to before and after, 0 for none; hears: it gives something to hear now
//   answers { waits, act, told }: what is waited for from here on, 'stop' or 'start' or '', and which
//   sentence the listener is told: 'gone', 'elsewhere' or ''
//
// proofs/Waveglass/ListeningAgain.lean: nothing begins that was not waited for, nor at another frequency, and a
// tuning that stays as it is never makes the sound go round.
(function (g) {
  const comes = ({ waits, now, hears }) => waits > 0 && hears && now === waits;
  function next({ waits, plays, own, moved, was, now, hears }) {
    if (plays && hears) return { waits: 0, act: '', told: '' };
    if (plays) return own || !was ? { waits: 0, act: 'stop', told: '' } : { waits: was, act: 'stop', told: 'gone' };
    if (comes({ waits, now, hears })) return { waits, act: 'start', told: '' };
    // who takes the radio elsewhere themselves has left the station
    if (!waits || (own && moved)) return { waits: 0, act: '', told: '' };
    return { waits, act: '', told: hears ? 'elsewhere' : 'gone' };
  }
  g.WaveglassListeningAgain = { comes, next };
})(globalThis);
