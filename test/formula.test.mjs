// The formulas of the knowledge base as mathematics (scripts/formula.mjs): every one a record or a law
// writes can be drawn, and what stands under, over and upright is what was meant.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { tex } from '../scripts/formula.mjs';
import { math } from '../scripts/papers.mjs';

const knowledge = JSON.parse(readFileSync(new URL('../server/knowledge.json', import.meta.url), 'utf8'));

test('a formula written as text says the same as mathematics', () => {
  for (const [text, want] of [
    ['B_n = 2·R·K / log₂S', 'B_{n} = 2\\cdot R\\cdot K / \\log _{2}S'], ['P = (m_rms² / 2)·P_c', 'P = (m_{\\mathrm{rms}}^{2} / 2)\\cdot P_{c}'],
    ['δ = √(ln 2) / (2π·BT)', '\\delta  = \\sqrt{\\ln  2} / (2\\pi \\cdot \\mathrm{BT})'], ['z_l = z_(l−1)·y_l', 'z_{l} = z_{l-1}\\cdot y_{l}'],
    ['M_RB = 2^α₂', 'M_{\\mathrm{RB}} = 2^{\\alpha _{2}}'], ['2DK', '2DK'], ['1/√M', '1/\\sqrt{M}'], ['f = dφ/dt', 'f = d\\varphi /dt'], ['M = 2ᵇ, fₘ', 'M = 2^{b}, f_{m}'], ['x^(a+(b))', 'x^{a+(b)}'],
  ]) assert.equal(tex(text), want, text);
});

test('every formula and every law of the knowledge base can be drawn', () => {
  const all = [...knowledge.records.flatMap((r) => (r.formulas || []).map((f) => [r.id, f.text])), ...Object.entries(knowledge.laws).map(([id, l]) => [id, l.formula])];
  assert.ok(all.length > 40);
  for (const [id, text] of all) assert.match(math(tex(text), id, true), /<math/, `${id}: ${text}`);
});

test('a formula that cannot be read is refused', () => {
  assert.throws(() => tex('√(a'), /never closes/);
  assert.throws(() => tex('a_ = 1'), /nothing stands after/);
});
