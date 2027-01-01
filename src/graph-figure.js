// waveglass graph figure: a node graph a reader drives, on a guide's page (src/entity.js) and on the
// landing (src/landing.js) alike. The markup, its data and the same graph as text come from
// scripts/components.mjs; this reads the controls, keeps them in the address, and loads
// Cytoscape, ELK and src/graph.js only when the figure comes near the view. One that cannot be
// drawn says why and offers another try.
(function () {
  'use strict';
  const { say } = window.WaveglassI18n;
  // the validated palette (light, dark): the first slot for a series, the second for the focus
  const PALETTE = {
    light: ['#2a78d6', '#eb6834', '#1baf7a', '#eda100', '#e87ba4', '#008300', '#6250d6', '#e34948'],
    dark: ['#3987e5', '#d95926', '#199e70', '#c98500', '#d55181', '#008300', '#9085e9', '#e66767'],
  };
  const token = (name) => getComputedStyle(document.documentElement).getPropertyValue(name).trim();
  const palette = () => PALETTE[document.documentElement.classList.contains('dark') ? 'dark' : 'light'];

  const assets = new Map(); // a script of assets/, loaded once; one that failed is asked for again
  function loadAsset(root, name) {
    if (!assets.has(name)) {
      assets.set(name, new Promise((resolve, reject) => {
        const tag = document.createElement('script');
        Object.assign(tag, { src: `${root}assets/${name}`, onload: resolve,
          onerror: () => { assets.delete(name); reject(new Error(say('{1} did not load', name))); } });
        document.head.appendChild(tag);
      }));
    }
    return assets.get(name);
  }

  // what of the figure's data is drawn for its controls, and its readouts
  const GRAPHS = {
    // what the one choice shows of it: the connections in use, and the cards they join
    topology(p, s) {
      const [mode] = Object.values(s);
      const edges = p.edges.filter((e) => e.modes.includes(mode)).map((e) => ({ ...e, live: e.first !== false })) // `first: false` is a lesser one;
      const used = new Set(edges.flatMap((e) => [e.from, e.to]));
      return { view: { nodes: p.nodes.filter((n) => used.has(n.id)).map((n) => ({ slot: 0, ...n, live: true })), edges },
        out: { about: p.modes.find((m) => m.id === mode).about, edges: String(edges.length) } };
    },
    // the DSP chain: every stage, the path of the chosen mode lit
    dag(p, s) {
      const on = (x) => s.path === 'all' || x.modes.includes(s.path);
      const stages = p.nodes.filter((n) => !['iq', 'frame', 'audio'].includes(n.id) && on(n));
      return { view: { nodes: p.nodes.map((n) => ({ ...n, slot: n.part === 'spectrum' ? 2 : 0, live: on(n) })),
        edges: p.edges.map((e) => ({ ...e, live: on(e) })) },
      out: { stages: String(stages.length), path: s.path === 'all' ? say('choose a mode to follow its path')
        : stages.filter((n) => n.part === 'receiver').map((n) => n.label).join(' → ') } };
    },
  };

  GRAPHS.parts = GRAPHS.topology; // the parts of the program, a module among its neighbours, the way of a sample

  /** Drive the figure in `box`: `start` is the address's state, `setParam(name, value)` writes it. */
  function mount(box, { root, start, setParam }) {
    const frame = document.getElementById(`${box.id}-frame`);
    const find = (sel) => frame.querySelector(sel);
    const f = { box, frame, id: box.id, kind: box.dataset.figure, props: JSON.parse(document.getElementById(`${box.id}-props`).textContent), graph: null };
    const controls = [...frame.querySelectorAll('[data-fig-control]')]; // radios
    const line = find('[data-graph-says]');
    const how = line.textContent;
    const failed = find('[data-graph-failed]');
    const drew = () => { box.dataset.drawn = String(Number(box.dataset.drawn || 0) + 1); };
    async function load() {
      await Promise.all(['cytoscape.min.js', 'elk-api.js', 'graph.js'].map((n) => loadAsset(root, n)));
      if (f.graph) return;
      f.graph = window.WaveglassGraph.mount(box, { root,
        colors: () => ({ ink: token('--viz-ink'), muted: token('--viz-muted'), surface: token('--viz-surface'), palette: palette() }),
        says: (text) => { line.textContent = text || how; }, open: (href) => { location.href = href; } });
      const act = { in: () => f.graph.zoom(1.25), out: () => f.graph.zoom(0.8), fit: () => f.graph.fit() };
      for (const b of frame.querySelectorAll('[data-graph-act]')) b.addEventListener('click', act[b.dataset.graphAct]);
    }
    f.draw = async () => {
      const { view, out } = GRAPHS[f.kind](f.props, Object.fromEntries(controls.filter((c) => c.checked).map((c) => [c.dataset.figControl, c.value])));
      for (const [k, v] of Object.entries(out)) find(`[data-fig-out="${k}"]`).textContent = v;
      try {
        await load();
        if (await f.graph.draw(view)) drew();
        failed.classList.add('hidden');
      } catch (e) {
        failed.classList.remove('hidden');
        failed.querySelector('span').textContent = e.message;
      }
      return out;
    };
    /** Its frame was maximized or restored; a graph still being laid out takes the new size itself. */
    f.resize = () => { if (f.graph && f.graph.view) f.graph.draw(f.graph.view); };
    for (const c of controls) {
      const asked = start.get(c.dataset.figControl);
      if (controls.some((x) => x.dataset.figControl === c.dataset.figControl && x.value === asked)) c.checked = c.value === asked;
      c.addEventListener('change', () => { setParam(c.dataset.figControl, c.value); f.draw(); });
    }
    failed.querySelector('button').addEventListener('click', f.draw);
    document.addEventListener('dark-mode', () => { if (f.graph) { f.graph.restyle(); drew(); } });
    const near = new IntersectionObserver((seen) => {
      if (!seen.some((x) => x.isIntersecting)) return;
      near.disconnect();
      f.draw();
    }, { rootMargin: '200px 0px' });
    near.observe(frame);
    return f;
  }
  window.WaveglassGraphFigure = { mount, loadAsset, PALETTE, kinds: Object.keys(GRAPHS), graphs: GRAPHS };
})();
