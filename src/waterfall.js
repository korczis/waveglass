// The waterfall's pixels: one row per frame in an offscreen canvas, shifted down, which the chart
// shows as a graphic image inside its grid. Cheap to update; ECharts keeps the axes.
(function () {
  const RANGE_DB = 48; // from the noise floor to the ramp's last colour

  window.WaveglassWaterfall = ({ rows, grid, chart, spectrum, ramp }) => {
    const canvas = document.createElement('canvas');
    let lut = null;
    let filled = 0;
    function retheme() {
      const stops = ramp().map((h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16)));
      lut = new Uint8ClampedArray(256 * 3);
      for (let i = 0; i < 256; i++) {
        const x = (i / 255) * (stops.length - 1);
        const a = Math.floor(x); const b = Math.min(stops.length - 1, a + 1); const f = x - a;
        for (let c = 0; c < 3; c++) lut[i * 3 + c] = stops[a][c] + (stops[b][c] - stops[a][c]) * f;
      }
    }
    /** One frame as the newest row; how many rows are filled. */
    function push(frame) {
      const n = frame.bins;
      if (canvas.width !== n || canvas.height !== rows) { canvas.width = n; canvas.height = rows; filled = 0; }
      const ctx = canvas.getContext('2d');
      if (filled === 0) {
        ctx.fillStyle = `rgb(${lut[0]},${lut[1]},${lut[2]})`;
        ctx.fillRect(0, 0, n, rows);
      }
      ctx.drawImage(canvas, 0, 0, n, rows - 1, 0, 1, n, rows - 1);
      const img = ctx.createImageData(n, 1);
      const lo = frame.floor - 3;
      for (let i = 0; i < n; i++) {
        const k = Math.max(0, Math.min(255, Math.round(((frame.db[i] - lo) / RANGE_DB) * 255)));
        img.data[i * 4] = lut[k * 3]; img.data[i * 4 + 1] = lut[k * 3 + 1];
        img.data[i * 4 + 2] = lut[k * 3 + 2]; img.data[i * 4 + 3] = 255;
      }
      ctx.putImageData(img, 0, 0);
      filled = Math.min(rows, filled + 1);
      return filled;
    }
    /** Shows the frequencies the spectrum above shows, all of the span or its zoom: [start, end] MHz. */
    function draw({ freq, rate }, dialHz) {
      const [low, all] = [(freq - rate / 2) / 1e6, rate / 1e6];
      const at = (px) => Math.max(low, Math.min(low + all, spectrum().convertFromPixel({ gridIndex: 0 }, [px, 40])[0]));
      const [start, end] = [at(grid.left), at(spectrum().getWidth() - grid.right)];
      chart().setOption({ xAxis: { min: start, max: end },
        series: [{ id: 'axis', markLine: { data: Math.abs(dialHz - freq) < rate / 2 ? [{ xAxis: dialHz / 1e6 }] : [] } }] });
      const [x0, y0] = chart().convertToPixel({ gridIndex: 0 }, [start, 0]);
      const [x1, y1] = chart().convertToPixel({ gridIndex: 0 }, [end, rows]);
      chart().setOption({ graphic: [{ id: 'wf', type: 'image', silent: true, z: -1, x: x0, y: y0,
        style: { image: canvas, width: x1 - x0, height: y1 - y0, sy: 0, sHeight: rows,
          sx: ((start - low) / all) * canvas.width, sWidth: ((end - start) / all) * canvas.width } }] });
      return [start, end];
    }
    return { retheme, push, draw, clear: () => { filled = 0; } };
  };
})();
