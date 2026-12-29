// The waterfall's pixels: each frame's rows (src/rows.js) in an offscreen canvas, shifted down, which
// the chart shows as a graphic image inside its grid. Cheap to update; ECharts keeps the axes. A frame at
// another frequency slides the rows under it, so what was heard stays at its place in the band.
(function () {
  const RANGE_DB = 48; // from the noise floor to the ramp's last colour

  window.WaveglassWaterfall = ({ rows, grid, chart, spectrum, ramp }) => {
    const canvas = document.createElement('canvas');
    let lut = null;
    let filled = 0;
    let at = null; // the frequency and the rate the canvas stands at
    let carry = 0; // of a column: slides round, and their rounding does not add up
    // Retain only decimated power, never IQ, sound or station metadata. The radio sends
    // extra frames for motion. Keep the measured frames for comparisons and paused review.
    const history = [];
    function remember({ bins, freq, rate, floor, floors, db, t }) {
      const prev = history.at(-1);
      if (prev && (freq !== prev.freq || bins !== prev.bins || rate !== prev.rate ||
          t < prev.t || t - prev.t > 2)) history.length = 0;
      history.push({ bins, freq, rate, floor, floors, db, t });
      while (history.length > 300 || t - history[0].t > 24) history.shift();
    }
    /** What stood out of the noise from `low` to `high` Hz in each frame kept, by its age in seconds. */
    function levels(low, high, spike) {
      return history.map((frame) => {
        const peak = window.WaveglassSignals.level(frame, low, high, spike);
        return [frame.t - history.at(-1).t, peak === null ? null : peak - globalThis.WaveglassFloor.at(frame, (low + high) / 2)];
      });
    }
    // Average power in the linear domain. A peak that appeared just once stays in the maximum.
    function envelope() {
      const { bins, freq, rate } = history.at(-1);
      const max = [];
      const mean = [];
      for (let i = 0; i < bins; i++) {
        const x = (freq + ((i + 0.5) / bins - 0.5) * rate) / 1e6;
        let high = -Infinity;
        let sum = 0;
        for (const f of history) {
          high = Math.max(high, f.db[i]);
          sum += 10 ** (f.db[i] / 10);
        }
        max.push([x, high]);
        mean.push([x, 10 * Math.log10(sum / history.length)]);
      }
      return [max, mean];
    }
    // Frequency by power, with logarithmic colour for the number of visits to each cell.
    const density = document.createElement('canvas');
    function persistence(min, max) {
      const { bins } = history.at(-1);
      const height = 96;
      density.width = bins;
      density.height = height;
      const ctx = density.getContext('2d');
      const img = ctx.createImageData(bins, height);
      const hits = new Uint16Array(bins * height);
      for (const f of history) {
        for (let x = 0; x < bins; x++) {
          const y = Math.floor((max - f.db[x]) * height / (max - min));
          if (y >= 0 && y < height) hits[y * bins + x]++;
        }
      }
      const scale = 255 / Math.log1p(Math.max(2, history.length));
      for (let i = 0; i < hits.length; i++) {
        const k = Math.round(Math.log1p(hits[i]) * scale) * 3;
        for (let j = 0; j < 3; j++) img.data[i * 4 + j] = lut[k + j];
        img.data[i * 4 + 3] = 255;
      }
      ctx.putImageData(img, 0, 0);
      return density;
    }
    function retheme() {
      const stops = ramp().map((h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16)));
      lut = new Uint8ClampedArray(256 * 3);
      for (let i = 0; i < 256; i++) {
        const x = (i / 255) * (stops.length - 1);
        const a = Math.floor(x); const b = Math.min(stops.length - 1, a + 1); const f = x - a;
        for (let c = 0; c < 3; c++) lut[i * 3 + c] = stops[a][c] + (stops[b][c] - stops[a][c]) * f;
      }
    }
    function slide(ctx, frame) {
      const exact = ((frame.freq - at.freq) * frame.bins) / frame.rate + carry;
      const by = Math.round(exact);
      carry = exact - by;
      ctx.drawImage(canvas, -by, 0);
      ctx.fillStyle = `rgb(${lut[0]},${lut[1]},${lut[2]})`;
      ctx.fillRect(by > 0 ? canvas.width - by : 0, 0, Math.abs(by), rows);
    }
    /** One frame as the newest `by` rows; how many rows are filled. */
    function push(frame, by) {
      const n = frame.bins;
      if (canvas.width !== n || canvas.height !== rows) { canvas.width = n; canvas.height = rows; filled = 0; }
      const ctx = canvas.getContext('2d');
      if (at && (at.rate !== frame.rate || Math.abs(at.freq - frame.freq) >= frame.rate)) filled = 0;
      if (!filled) carry = 0;
      else if (at.freq !== frame.freq) slide(ctx, frame);
      at = { freq: frame.freq, rate: frame.rate };
      if (filled === 0) {
        ctx.fillStyle = `rgb(${lut[0]},${lut[1]},${lut[2]})`;
        ctx.fillRect(0, 0, n, rows);
      }
      if (!by) return filled;
      ctx.drawImage(canvas, 0, 0, n, rows - by, 0, by, n, rows - by);
      const img = ctx.createImageData(n, 1);
      const lo = frame.floor - 3;
      for (let i = 0; i < n; i++) {
        const k = Math.max(0, Math.min(255, Math.round(((frame.db[i] - lo) / RANGE_DB) * 255)));
        img.data[i * 4] = lut[k * 3]; img.data[i * 4 + 1] = lut[k * 3 + 1];
        img.data[i * 4 + 2] = lut[k * 3 + 2]; img.data[i * 4 + 3] = 255;
      }
      for (let y = 0; y < by; y++) ctx.putImageData(img, 0, y);
      filled = Math.min(rows, filled + by);
      return filled;
    }
    /** Shows the frequencies the spectrum above shows, all of the span or its zoom: [start, end] MHz. */
    function draw(frame, dialHz, reference) {
      const { freq, rate } = at || frame;
      const [low, all] = [(freq - rate / 2) / 1e6, rate / 1e6];
      const seen = (px) => spectrum().convertFromPixel({ gridIndex: 0 }, [px, 40])[0];
      const [start, end] = [seen(grid.left), seen(spectrum().getWidth() - grid.right)];
      // while the view moves ahead of the radio, the rows cover a part of it
      const [from, to] = [start, end].map((x) => Math.max(low, Math.min(low + all, x)));
      chart().setOption({ xAxis: { min: start, max: end },
        series: [{ id: 'axis', markLine: { data: [
          ...dialHz / 1e6 > start && dialHz / 1e6 < end ? [{ xAxis: dialHz / 1e6 }] : [],
          ...reference,
        ] } }] });
      const [x0, y0] = chart().convertToPixel({ gridIndex: 0 }, [from, 0]);
      const [x1, y1] = chart().convertToPixel({ gridIndex: 0 }, [to, rows]);
      chart().setOption({ graphic: [{ id: 'wf', type: 'image', silent: true, z: -1, x: x0, y: y0,
        style: { image: canvas, width: x1 - x0, height: y1 - y0, sy: 0, sHeight: rows,
          sx: ((from - low) / all) * canvas.width, sWidth: ((to - from) / all) * canvas.width } }] });
      return [start, end];
    }
    return { range: RANGE_DB, retheme, push, draw, remember, history, levels, envelope, persistence,
      clear: () => { filled = 0; at = null; history.length = 0; } };
  };
})();
