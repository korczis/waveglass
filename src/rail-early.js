// The pane beside the rail, folded or open as this browser left it, before the first paint: the
// board's record (src/board.js), read before the board is there.
try {
  const said = JSON.parse(localStorage.getItem('waveglass.state')) || { data: { folded: localStorage.getItem('waveglass.pane.folded') === '1' } };
  if (said.data.folded === true) document.documentElement.classList.add('pane-folded');
} catch (_) { /* nothing kept, or nothing readable: open */ }
