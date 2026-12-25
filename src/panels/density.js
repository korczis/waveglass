// The density of the spectrum: how often each level was seen at each frequency. A steady carrier
// is one dark line, a burst that lasted a frame a faint one above it, noise a band at the bottom.
(function () {
  const { mhz, node } = window.WaveglassPanelKit;
  window.WaveglassPanels.density = { title: (say) => say('Density'), everyFrame: true, make({ root, say, tokens, listen }) {
    const d = window.WaveglassActivity.density();
    const box = node(`<div class="flex flex-col lg:h-full"><canvas width="${d.columns}" height="${d.rows}" class="block w-full h-64 rounded-base lg:h-0 lg:min-h-24 lg:flex-1 bg-neutral-secondary-soft cursor-crosshair [image-rendering:pixelated]" role="img"></canvas>
      <p class="flex justify-between mt-1 text-xs tabular-nums text-body"><span data-low></span><span data-high></span></p><p data-note class="mt-1 text-xs text-body"></p></div>`);
    const canvas = box.querySelector('canvas');
    canvas.setAttribute('aria-label', say('How often each level was seen at each frequency; darker is more often'));
    box.querySelector('[data-note]').textContent = say('Higher is stronger, darker is more often. What is always on makes a line, what flashes leaves a faint trace.');
    root.append(box);
    let last = null;
    canvas.addEventListener('click', (e) => {
      if (last) listen(last.freq - last.rate / 2 + (e.offsetX / canvas.clientWidth) * last.rate);
    });
    const rgb = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
    return {
      read(frame) { d.read(frame); last = frame; },
      paint({ frame }) {
        const [low, high] = [frame.freq - frame.rate / 2, frame.freq + frame.rate / 2].map((f) => `${mhz(f)} MHz`);
        box.querySelector('[data-low]').textContent = low;
        box.querySelector('[data-high]').textContent = high;
        const [r, g, b] = rgb(tokens().series);
        const ctx = canvas.getContext('2d');
        const img = ctx.createImageData(d.columns, d.rows);
        for (let i = 0; i < d.cells.length; i++) {
          img.data.set([r, g, b, Math.min(255, Math.round(Math.sqrt(d.share(i)) * 330))], i * 4);
        }
        ctx.putImageData(img, 0, 0);
      },
    };
  } };
})();
