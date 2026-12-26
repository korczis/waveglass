// A folder over HTTP on this computer alone, for the browser tests of the static site.
//
//   node scripts/serve.mjs <folder> <port>     port 0 takes a free one; the address is printed
import { createReadStream, statSync } from 'node:fs';
import { createServer } from 'node:http';
import { extname, join, resolve, sep } from 'node:path';

const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml',
  '.png': 'image/png', '.wasm': 'application/wasm', '.txt': 'text/plain; charset=utf-8', '.xml': 'application/xml', '.woff2': 'font/woff2' };
const root = resolve(process.argv[2]);
const at = (path) => { const s = statSync(path, { throwIfNoEntry: false }); return s && (s.isDirectory() ? at(join(path, 'index.html')) : path); };

const server = createServer((req, res) => {
  let path = null;
  try { path = join(root, decodeURIComponent(new URL(req.url, 'http://x').pathname)); } catch { /* a broken escape names no file */ }
  const file = path && (path + sep).startsWith(root + sep) && at(path);
  if (!file) { res.writeHead(404, { 'Content-Type': 'text/html; charset=utf-8' }).end('not found'); return; }
  res.writeHead(200, { 'Content-Type': TYPES[extname(file)] || 'application/octet-stream' });
  createReadStream(file).pipe(res);
});
server.listen(Number(process.argv[3]), '127.0.0.1', () => console.log(`serving on http://127.0.0.1:${server.address().port}/`));
process.on('SIGTERM', () => process.exit(0)); // by its own exit, so what ran is written down
