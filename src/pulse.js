// The band's pulse: how much of it was in use in each of the last 120 seconds. It stands where the
// listening controls are in a band with nothing to hear.
(function () {
  const SECONDS = 120;
  window.WaveglassPulse = ({ canvas, tokens }) => {
    let drawn = '';
    return { paint(pulse) {
      const w = Math.round(canvas.clientWidth * devicePixelRatio);
      const h = Math.round(canvas.clientHeight * devicePixelRatio);
      const now = [w, h, tokens().series, ...pulse.map((v) => v.toFixed(3))].join();
      if (now === drawn || !w) return;
      drawn = now;
      [canvas.width, canvas.height] = [w, h];
      const ctx = canvas.getContext('2d');
      ctx.fillStyle = tokens().series;
      const top = Math.max(0.05, ...pulse); // the fullest second fills the height; a quiet band stays low
      const step = w / SECONDS;
      pulse.forEach((v, i) => {
        const tall = v > 0 ? Math.max(1, (v / top) * h) : 0;
        ctx.fillRect(w - (pulse.length - i) * step, h - tall, Math.max(1, step * 0.8), tall);
      });
    } };
  };
})();
