// The page as an MCP server for an agent in its browser (src/webmcp.js), with the tools of server/mcp.json. In a
// real browser: test/e2e.cjs. Run: node --test test/webmcp.test.mjs
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

globalThis.window = globalThis;
globalThis.document = {};
await import('../src/webmcp.js');
const { register, answer, annotations } = window.WaveglassWebmcp;
const { tools } = JSON.parse(readFileSync(new URL('../server/mcp.json', import.meta.url), 'utf8'));
const handlers = Object.fromEntries(tools.map((t) => [t.name, async (input) => ({ tool: t.name, input })]));
const context = () => { const got = []; return { got, registerTool: async (...v) => { got.push(v); } }; };
const browser = (value) => Object.defineProperty(globalThis, 'navigator', { configurable: true, value });

test('every tool of the server is offered as it stands there, and answered by the page', async () => {
  const mc = context();
  document.modelContext = mc;
  const { signal } = new AbortController();
  assert.deepEqual(await register(tools, handlers, signal), { offered: true, names: tools.map((t) => t.name) });
  for (const [i, [t, options]] of mc.got.entries()) {
    assert.deepEqual([t.name, t.description, t.inputSchema, t.annotations, options], [tools[i].name, tools[i].description, tools[i].inputSchema, annotations(tools[i]), { signal }]);
    assert.deepEqual(JSON.parse((await t.execute({ a: 1 })).content[0].text), { tool: t.name, input: { a: 1 } });
  }
  await assert.rejects(register([{ name: 'fly' }], handlers), /no handler for the tool fly/);
});
test('only tune, receiver_apply and listen change anything, and what comes off the air is said to', () => {
  const HINTS = ['readOnlyHint', 'destructiveHint', 'idempotentHint', 'openWorldHint', 'untrustedContentHint'];
  for (const t of tools) assert.deepEqual(HINTS.map((h) => typeof t.annotations?.[h]), HINTS.map(() => 'boolean'), `${t.name} declares every hint`);
  const hints = Object.fromEntries(tools.map((t) => [t.name, annotations(t)]));
  assert.deepEqual(tools.map((t) => t.name).filter((n) => !hints[n].readOnlyHint), ['tune', 'receiver_apply', 'listen']);
  assert.deepEqual([hints.receiver.untrustedContentHint, hints.status.untrustedContentHint, hints.tune.consequentialHint, hints.listen.consequentialHint], [true, false, true, false]);
});
test('an older browser has it on navigator, and one without it is told so', async () => {
  delete document.modelContext;
  const mc = context();
  browser({ modelContext: mc });
  await register(tools.slice(0, 1), handlers);
  assert.equal(mc.got[0][1], undefined);
  for (const none of [{}, { modelContext: {} }, undefined]) {
    browser(none);
    assert.deepEqual(await register(tools, handlers), { offered: false, names: [] });
  }
});
test('an answer is the value as JSON, and a refusal its reason', async () => {
  assert.deepEqual(await answer(async (input) => input), { content: [{ type: 'text', text: '{}' }], isError: false });
  assert.deepEqual(await answer(() => { throw new Error('out of range'); }), { content: [{ type: 'text', text: 'out of range' }], isError: true });
});
