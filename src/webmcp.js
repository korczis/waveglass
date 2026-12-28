// WebMCP: the page is an MCP server for an agent in this browser. It registers the tools the stdio
// MCP server lists (server/mcp.json, inlined at build: the same names, descriptions and schemas)
// on `document.modelContext`, the WebMCP API (Chrome; elsewhere behind --enable-features=WebMCP),
// and answers each call as that server does: the value as JSON text, or the reason as an error.
// What answers is the page itself (app.js): the radio it shows, live or simulated.
(function () {
  'use strict';

  // Reading tools change nothing; tune and listen move the shared dial, which anyone can move
  // back (receive only, so nothing they do is consequential). The receiver's RDS text comes off
  // the air, and a radio bridge names itself: content no one here vouches for. listen returns
  // measurements, not broadcast text.
  const READ_ONLY = new Set(['status', 'bridges', 'presets', 'module', 'spectrum', 'peaks', 'watch', 'devices', 'jobs', 'readings', 'receiver', 'receiver_profiles', 'receiver_profile', 'receiver_plan', 'dsp_chain', 'modulations', 'entity', 'survey', 'emissions', 'changes', 'explain']);
  const FROM_THE_AIR = new Set(['receiver', 'bridges', 'jobs', 'readings', 'watch', 'emissions', 'changes', 'explain']);

  const annotations = (name) => ({
    readOnlyHint: READ_ONLY.has(name),
    untrustedContentHint: FROM_THE_AIR.has(name),
    consequentialHint: false,
  });

  function context(doc = document) {
    const mc = doc.modelContext || (typeof navigator !== 'undefined' && navigator.modelContext);
    return mc && typeof mc.registerTool === 'function' ? mc : null;
  }

  // One result, as the stdio server writes it.
  async function answer(run, input) {
    try {
      return { content: [{ type: 'text', text: JSON.stringify(await run(input || {})) }], isError: false };
    } catch (e) {
      return { content: [{ type: 'text', text: e.message }], isError: true };
    }
  }

  // Register every tool of `tools` answered by `handlers[name]`; what was registered, or why not.
  async function register(tools, handlers, signal) {
    const mc = context();
    if (!mc) return { offered: false, names: [] };
    for (const t of tools) {
      const run = handlers[t.name];
      if (!run) throw new Error(`WebMCP: no handler for the tool ${t.name}`);
      await mc.registerTool({ name: t.name, description: t.description, inputSchema: t.inputSchema,
        annotations: annotations(t.name), execute: (input) => answer(run, input) }, signal ? { signal } : undefined);
    }
    return { offered: true, names: tools.map((t) => t.name) };
  }

  window.WaveglassWebmcp = { register, answer, annotations };
})();
