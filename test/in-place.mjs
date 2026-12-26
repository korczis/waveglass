// A function the page hands to a Worker or an AudioWorklet as text, made from that text where it stands in
// its file: everything around it is blank, so what runs of it is counted as that file's own.
import { readFileSync } from 'node:fs';
import { runInThisContext } from 'node:vm';

export function inPlace(file, text) {
  const url = new URL(`../${file}`, import.meta.url);
  const source = readFileSync(url, 'utf8');
  const at = source.indexOf(text);
  if (at < 1) throw new Error(`${file} has no such text: ${text.slice(0, 60)}`);
  const blank = (s) => s.replace(/[^\n]/g, ' ');
  return runInThisContext(`${blank(source.slice(0, at - 1))}(${text})${blank(source.slice(at + text.length + 1))}`, { filename: url.href });
}
