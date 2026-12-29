// The cases a proof lists beside its definitions (`def <name>Cases ... := [ ... ]`), as plain arrays:
// Lean proves that the definitions answer them so, and a test holds the page's code to the same list.
import { readFileSync } from 'node:fs';

export function cases(file, name) {
  const text = readFileSync(new URL(`../proofs/Waveglass/${file}.lean`, import.meta.url), 'utf8');
  const list = text.match(new RegExp(`def ${name}Cases :[^=]*:=\\s*(\\[[\\s\\S]*?\\])\\n(?:set_option [^\\n]*\\n)?theorem`));
  if (!list || !text.includes(`∀ c ∈ ${name}Cases`)) throw new Error(`proofs/Waveglass/${file}.lean proves no ${name}Cases`);
  return JSON.parse(list[1].replace(/\bsome /g, '').replace(/\bnone\b/g, 'null').replace(/\(/g, '[').replace(/\)/g, ']'));
}
