// The pane beside the rail, folded or open as this browser left it, before the first paint: the
// board's record (src/board.js), read before the board is there.
try {
  const said = JSON.parse(localStorage.getItem('waveglass.state')) || { data: { folded: localStorage.getItem('waveglass.pane.folded') === '1' } };
  // Reserve the listening layout during startup. The receiver resolves the actual band.
  const link = new URLSearchParams(location.search);
  const mhz = Number(link.get('listen') || link.get('f'));
  if (matchMedia('(min-width: 1024px)').matches && said.data.fmDesk !== false &&
      link.get('m') === 'wfm' && mhz >= 87.5 && mhz <= 108) {
    document.documentElement.classList.add('fm-desk');
    document.getElementById('fm-layout').classList.replace('hidden', 'inline-flex');
  }
  if (said.data.folded === true) document.documentElement.classList.add('pane-folded');
} catch (_) { /* nothing kept, or nothing readable: open */ }
