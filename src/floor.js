// Where the noise stands in a frame: a curve, given at a few places from one edge of the band to the
// other and straight between them (`floors`, native/spectrum.rs). A frame without it, of an older
// radio or a recording, has one floor for the whole band. No DOM.
//
//   WaveglassFloor.given(frame)      the curve's places, one for a frame with a single floor
//   WaveglassFloor.at(frame, hz)     the floor there, dBFS; past an edge, that of the edge
//   WaveglassFloor.bins(frame)       the floor under each level of `frame.db`
//   WaveglassFloor.noise(frame, hz)  the noise of one hertz there, dBFS: a receiver of w Hz reads 10 log10 w more
//   WaveglassFloor.above(frame, p)   how far a peak stands over the floor of its own place, dB
//
// proofs/Waveglass/Floor.lean: between two places the floor is never outside what they say.
(function (g) {
  /** The curve at a share of the band, 0 at its lower edge and 1 at its upper. */
  function along(floors, share) {
    const last = floors.length - 1;
    if (!last) return floors[0]; // one for the whole band, wherever that is
    const x = Math.max(0, Math.min(1, share)) * last;
    const i = Math.min(Math.floor(x), last - 1);
    const [a, b] = [floors[i], floors[i + 1]];
    return a + (b - a) * (x - i);
  }
  /** The places of a frame's curve, from its lower edge to its upper: one for a frame without them. */
  const given = (frame) => (frame.floors && frame.floors.length ? frame.floors : [frame.floor]);
  const at = (frame, hz) => along(given(frame), (hz - frame.freq) / frame.rate + 0.5);
  // A floor is where the highest of several bins stands, so it says the noise of a width only roughly: a radio
  // measures that apart. One too old to say it is read from its floor.
  const noise = (frame, hz) => (frame.noise && frame.noise.length ? along(frame.noise, (hz - frame.freq) / frame.rate + 0.5)
    : at(frame, hz) - 10 * Math.log10(frame.rate / frame.bins));
  const kept = new WeakMap(); // several readers ask for one frame
  function bins(frame) {
    if (!kept.has(frame)) kept.set(frame, Float64Array.from({ length: frame.bins }, (_, i) => along(given(frame), (i + 0.5) / frame.bins)));
    return kept.get(frame);
  }
  const above = (frame, p) => (Number.isFinite(p.above) ? p.above : p.db - at(frame, p.hz));
  g.WaveglassFloor = { along, given, at, noise, bins, above };
})(globalThis);
