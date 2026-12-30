// The page of the API (src/explorer.js) in jsdom, with a stand-in for Swagger UI, whose own work the
// browser steps of test/site.cjs look at. Run: node --test test/explorer.test.mjs
import assert from 'node:assert/strict';
import test from 'node:test';
import { JSDOM } from 'jsdom';

const button = (id) => `<button data-explore="${id}" data-document="../${id}.json"></button>`;
const { window } = new JSDOM(`<div>${button('entities')}${button('radio')}</div><div data-explorer><p role="status"></p></div>`, { url: 'https://example.test/api/' });
Object.assign(globalThis, { window, document: window.document, location: window.location, history: window.history });
window.WaveglassI18n = { say: (text) => text };
await import('../src/explorer.js');
const { chosen, mount } = window.WaveglassExplorer;
const buttons = [...document.querySelectorAll('button')];
const pressed = () => buttons.map((b) => b.getAttribute('aria-pressed')).join();

test('the address names the document, and the first stands in for a name nobody knows', () => {
  assert.equal(chosen(buttons, '?api=radio'), buttons[1]);
  for (const other of ['', '?api=', '?api=nothing']) assert.equal(chosen(buttons, other), buttons[0], other);
});

test('without its library the page says so and asks for no document', async () => {
  await mount({ root: '../', loadAsset: async () => { throw new Error('offline'); } });
  assert.match(document.querySelector('[role="status"]').textContent, /did not load/);
  assert.equal(pressed(), ',');
});

test('a press writes the address, Back returns, and every time the document named is shown', async () => {
  const shown = [];
  window.SwaggerUIBundle = (o) => shown.push(o);
  const asked = [];
  await mount({ root: '../', loadAsset: async (root, name) => asked.push(root + name) });
  assert.deepEqual([asked, pressed(), shown.at(-1).url], [['../swagger-ui-bundle.js'], 'true,false', '../entities.json']);
  assert.match(document.head.innerHTML, /layer\(swagger\).*explorer\.css/s);
  buttons[1].click();
  assert.deepEqual([location.search, pressed(), shown.at(-1).url], ['?api=radio', 'false,true', '../radio.json']);
  history.replaceState(null, '', '?');
  window.dispatchEvent(new window.Event('popstate'));
  assert.deepEqual([pressed(), shown.at(-1).url, shown.length], ['true,false', '../entities.json', 3]);
  // nothing goes to a validator elsewhere, and a name inside a button is no second control
  assert.equal(shown[0].validatorUrl, null);
  const { components } = shown[0].plugins[0]({ React: { createElement: (...a) => a } });
  assert.deepEqual([components.InfoContainer(), components.ServersContainer(), components.DeepLink({ text: '/api' })], [null, null, ['span', null, '/api']]);
});
