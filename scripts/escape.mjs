// Text put into HTML, for every script that writes some. It needs nothing else, so any of them can take it.
export const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
  .replace(/"/g, '&quot;');
