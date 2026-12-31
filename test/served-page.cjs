// The built page as Pages serves it, for a browser suite that gives it a meeting place and a device of its own. What a
// suite puts into the page is made as JSON and read again before the first answer: a page whose data cannot be read
// never starts, and every step after that fails for a reason that nobody sees.
'use strict';
const fs = require('node:fs');
const http = require('node:http');
const path = require('node:path');

const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.wasm': 'application/wasm', '.svg': 'image/svg+xml' };
const START = 'app/index.html'; // the page every suite opens: it has both parts

/** `html` with the part of that id given to `change` and put back; null for a page that has no such part. */
function part(html, id, change) {
  const is = new RegExp(`(<script id="${id}"[^>]*>)([^<]*)(</script>)`).exec(html);
  if (!is) return null;
  const said = JSON.stringify(change(JSON.parse(is[2]))).replace(/</g, '\\u003c');
  return html.slice(0, is.index) + is[1] + said + is[3] + html.slice(is.index + is[0].length);
}

/** Serves `dist` on an address of its own, { url, close() }.
 *    remote    where radios and friends meet (server/remote.json's form)
 *    drivers   { name: record } beside those the page has */
async function served(dist, { remote, drivers }) {
  const fill = (html, must = false) => [['remote-spec', () => remote], ['drivers', (has) => ({ ...drivers, ...has })]].reduce((page, [id, change]) => {
    const is = part(page, id, change);
    if (is === null && must) throw new Error(`${START} has no part ${id}: is the page built?`);
    return is ?? page;
  }, html);
  fill(fs.readFileSync(path.join(dist, START), 'utf8'), true);
  const server = http.createServer((req, res) => {
    let f = path.join(dist, decodeURIComponent(new URL(req.url, 'http://x').pathname));
    if (fs.existsSync(f) && fs.statSync(f).isDirectory()) f = path.join(f, 'index.html');
    if (!fs.existsSync(f)) { res.writeHead(404); res.end(); return; }
    res.writeHead(200, { 'Content-Type': TYPES[path.extname(f)] || 'application/octet-stream' });
    res.end(f.endsWith('.html') ? fill(fs.readFileSync(f, 'utf8')) : fs.readFileSync(f)); // and the parts the page asks for as it starts
  });
  await new Promise((up) => { server.listen(0, '127.0.0.1', up); });
  return { url: `http://127.0.0.1:${server.address().port}/`, close: () => server.close() };
}

module.exports = { served };
