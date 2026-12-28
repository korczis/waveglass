// A script of the page run as the page runs it, and again in another state of the page: an import
// runs once. Its coverage is counted all the same, under the file's own name.
import { readFileSync } from 'node:fs';
import { runInThisContext } from 'node:vm';

export const load = (file) => {
  const url = new URL(`../${file}`, import.meta.url);
  runInThisContext(readFileSync(url, 'utf8'), { filename: url.href });
};
