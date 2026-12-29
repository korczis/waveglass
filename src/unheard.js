// A receiver whose output is points has nothing for the player, yet it runs in this page as one of sound
// does: from the same source, whose blocks bring its readings. This keeps one such source running while the
// page wants it, and only then.
//
//   const quiet = WaveglassUnheard((error) => …)
//   quiet.want(key, () => source)   runs the source of that key; no key ends it. Asked again with the same
//                                   key it goes on, and one that failed is not begun again under its key
//   quiet.on                        whether one runs
(function (g) {
  g.WaveglassUnheard = (onError) => {
    let now = null; // { key, abort, done }
    return {
      get on() { return !!now && !now.done; },
      want(key, source) {
        if (now && now.key === key) return;
        if (now) now.abort.abort();
        now = key ? { key, abort: new AbortController(), done: false } : null;
        if (!now) return;
        const mine = now;
        source()(() => {}, mine.abort.signal).then(() => { mine.done = true; }, (e) => {
          mine.done = true;
          if (mine === now) onError(e);
        });
      },
    };
  };
})(window);
