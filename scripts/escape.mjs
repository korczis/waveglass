// Text put into HTML, for every script that writes some. It needs nothing else, so any of them can take it.
export const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
  .replace(/"/g, '&quot;');
/** An address of GitHub's, whatever stands before it: an article keeps its reader on this site. */
export const GITHUB = /^https?:\/\/(?:[\w-]+\.)*github(?:usercontent)?\.com(?:[/?#]|$)/i;
