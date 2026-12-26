// A candidate is provisional until the radio confirms it. Empty means no stored key.
(function (g) {
  function after(previous, { latest, ticket, candidate, verified, forget }) {
    if (ticket !== latest) return previous;
    if (forget) return '';
    return verified && candidate ? candidate : previous;
  }
  g.WaveglassRemoteKeys = { after };
})(globalThis);
