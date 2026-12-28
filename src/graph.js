// waveglass node graphs: Cytoscape.js draws what ELK Layered lays out in a web worker (crossing
// minimisation, orthogonal edges, a label placed on each edge so none overlaps). Ported from
// grand-finale's site/static/js/gf-graph.js, the owner's one graph component. Left to right where
// that reads at full size, top to bottom otherwise; the drawing fits its box, the box takes the
// drawing's height, and the page never scrolls sideways. A plain wheel and one finger scroll the
// page; Ctrl or Cmd + wheel, two fingers, a mouse drag, the buttons and the keys zoom and pan.
// src/graph-figure.js loads this file and the libraries when a graph comes near the view.
(function () {
  'use strict';
  const FONT = 'Inter, ui-sans-serif, system-ui, sans-serif';
  const SIZES = { wide: { w: 176, h: 52, font: 13, gap: 36, lane: 10 }, compact: { w: 118, h: 62, font: 12, gap: 24, lane: 7, across: 2 } };
  const READABLE = 0.85; // under this scale the other direction is tried
  const PAD = 12;
  const pen = document.createElement('canvas').getContext('2d');
  const wide = (text) => { pen.font = `11px ${FONT}`; return Math.ceil(pen.measureText(text).width) + 8; };

  // The layout's worker. ELK does not listen for a worker that fails to load, so that failure is
  // made the answer here, and the next layout starts a new worker.
  let elk = null;
  function layOut(root, graph) {
    if (!elk) {
      const worker = new Worker(`${root}assets/elk-worker.min.js`);
      const failed = new Promise((_, reject) => {
        worker.addEventListener('error', () => { worker.terminate(); elk = null; reject(new Error('elk-worker.min.js did not load')); }, { once: true });
      });
      const api = new window.ELK({ workerFactory: () => worker });
      elk = (g) => Promise.race([api.layout(g), failed]);
    }
    return elk(graph);
  }
  /** A label a card may break at a space, or after the / or _ of a path, never inside a word. */
  const breakable = (label) => label.replace(/[/_]/g, '$&\u200b');
  /** On a narrow box the connections of one direction between two cards are one line, which says them all. */
  function merged(view) {
    const lines = new Map();
    for (const e of view.edges) {
      const k = `${e.from}>${e.to}`;
      const was = lines.get(k);
      lines.set(k, was ? { ...was, label: [was.label, e.label].filter(Boolean).join(' · '), says: `${was.says}; ${e.says}` } : e);
    }
    return { ...view, edges: [...lines.values()] };
  }
  function elkGraph(view, direction, size, across) {
    return {
      id: 'root',
      layoutOptions: { 'elk.algorithm': 'layered', 'elk.direction': direction, 'elk.edgeRouting': 'ORTHOGONAL',
        'elk.layered.crossingMinimization.strategy': 'LAYER_SWEEP', 'elk.layered.nodePlacement.strategy': 'NETWORK_SIMPLEX',
        'elk.layered.considerModelOrder.strategy': 'NODES_AND_EDGES', 'elk.spacing.nodeNode': '24', 'elk.spacing.edgeNode': '14',
        'elk.spacing.edgeEdge': '12', 'elk.spacing.edgeLabel': '4', 'elk.layered.spacing.nodeNodeBetweenLayers': String(size.gap),
        'elk.layered.spacing.edgeEdgeBetweenLayers': String(size.lane),
        ...(across ? { 'elk.layered.layering.strategy': 'COFFMAN_GRAHAM', 'elk.layered.layering.coffmanGraham.layerBound': String(across) } : {}) },
      children: view.nodes.map((n) => ({ id: n.id, width: size.w, height: size.h })),
      edges: view.edges.map((e) => ({ id: e.id, sources: [e.from], targets: [e.to],
        labels: e.label ? [{ text: e.label, width: wide(e.label), height: 18, layoutOptions: { 'elk.edgeLabels.inline': 'true' } }] : [] })),
    };
  }
  /** Cytoscape's segment weights and distances of the bend points, relative to the endpoint line. */
  function segments(s, t, points) {
    const dx = t.x - s.x;
    const dy = t.y - s.y;
    const len2 = dx * dx + dy * dy || 1;
    return { weights: points.map((p) => ((p.x - s.x) * dx + (p.y - s.y) * dy) / len2),
      distances: points.map((p) => ((p.y - s.y) * dx - (p.x - s.x) * dy) / Math.sqrt(len2)) };
  }
  /** The height of a box that a drawing fits, no larger than it is laid out and no wider than `width`. */
  const heightOf = (laid, width) => Math.ceil(laid.height * Math.min(1, (width - 2 * PAD) / laid.width)) + 2 * PAD;
  const within = (least, most, asked) => Math.min(most, Math.max(least, asked));
  function elements(view, laid, size) {
    const box = new Map(laid.children.map((c) => [c.id, { x: c.x + c.width / 2, y: c.y + c.height / 2 }]));
    const els = view.nodes.map((n) => ({ group: 'nodes', data: { ...n, w: size.w, h: size.h, font: size.font }, position: box.get(n.id), classes: 'card' }));
    for (const le of laid.edges) {
      const e = view.edges.find((x) => x.id === le.id);
      const { startPoint: s, endPoint: t, bendPoints = [] } = le.sections[0];
      const a = box.get(e.from);
      const b = box.get(e.to);
      els.push({ group: 'edges', classes: bendPoints.length ? 'bent' : '', data: { ...e, source: e.from, target: e.to, ...segments(s, t, bendPoints),
        se: `${s.x - a.x}px ${s.y - a.y}px`, te: `${t.x - b.x}px ${t.y - b.y}px` } });
      for (const l of le.labels) {
        els.push({ group: 'nodes', classes: 'word', data: { id: `word:${e.id}`, label: l.text, edge: e.id },
          position: { x: l.x + l.width / 2, y: l.y + l.height / 2 } });
      }
    }
    return els;
  }
  function style(c) {
    const stops = (color) => ({ 'background-gradient-stop-colors': [color, color, c.surface, c.surface] });
    return [
      { selector: 'node.card', style: { shape: 'round-rectangle', width: 'data(w)', height: 'data(h)', 'border-width': 1.5, 'border-color': c.muted,
        label: (n) => breakable(n.data('label')), color: c.ink, 'font-family': FONT, 'font-size': 'data(font)', 'font-weight': 600, 'text-wrap': 'wrap',
        'text-max-width': (n) => `${n.data('w') - 18}px`, 'text-overflow-wrap': 'whitespace', 'text-valign': 'center', 'text-halign': 'center', 'line-height': 1.2,
        'background-fill': 'linear-gradient', 'background-gradient-direction': 'to-right', 'background-gradient-stop-positions': [0, 3, 3, 100], ...stops(c.palette[0]) } },
      ...c.palette.map((color, i) => ({ selector: `node.card[slot = ${i}]`, style: stops(color) })),
      { selector: 'node.word', style: { shape: 'rectangle', width: 1, height: 1, 'background-opacity': 0, 'border-width': 0, label: 'data(label)', color: c.ink,
        'font-family': FONT, 'font-size': 11, 'text-valign': 'center', 'text-halign': 'center', events: 'no',
        'text-background-color': c.surface, 'text-background-opacity': 1, 'text-background-padding': 2, 'z-index': 12 } },
      { selector: 'edge', style: { width: 1.5, 'line-color': c.muted, 'target-arrow-color': c.muted, 'target-arrow-shape': 'triangle', 'arrow-scale': 0.8,
        'curve-style': 'straight', 'source-endpoint': 'data(se)', 'target-endpoint': 'data(te)' } },
      { selector: 'edge.bent', style: { 'curve-style': 'segments', 'edge-distances': 'endpoints', 'segment-weights': 'data(weights)', 'segment-distances': 'data(distances)' } },
      { selector: 'edge.live', style: { width: 2.5, 'line-color': c.palette[1], 'target-arrow-color': c.palette[1] } },
      { selector: '.dim', style: { opacity: 0.45 } },
      { selector: '.far', style: { opacity: 0.25 } },
      { selector: 'edge.near', style: { width: 3.5, 'line-color': c.palette[0], 'target-arrow-color': c.palette[0], opacity: 1, 'z-index': 9 } },
      { selector: 'node:active', style: { 'overlay-opacity': 0 } },
    ];
  }

  /**
   * A graph in `box`. draw(view) lays out and draws { nodes: [{ id, label, href, slot, live }],
   * edges: [{ id, from, to, label, says, live }] } and resolves true, or false when a later draw
   * overtook it; `says` hears what is under the pointer ('' for nothing), `open` a node's address.
   */
  function mount(box, { root, colors, says, open }) {
    const cy = window.cytoscape({ container: box, style: style(colors()), elements: [], userZoomingEnabled: false, userPanningEnabled: false,
      boxSelectionEnabled: false, autoungrabify: true, minZoom: 0.2, maxZoom: 3 });
    const full = () => !!box.closest('.viz-max');
    const g = { cy, dir: '', seq: 0, view: null, width: 0 };
    g.restyle = () => cy.style(style(colors()));
    g.fit = () => {
      cy.fit(undefined, PAD);
      if (cy.zoom() > 1 && !full()) { cy.zoom(1); cy.center(); }
    };
    g.zoom = (f, at) => cy.zoom({ level: within(cy.minZoom(), cy.maxZoom(), cy.zoom() * f),
      renderedPosition: at || { x: box.clientWidth / 2, y: box.clientHeight / 2 } });
    g.draw = async (asked) => {
      const run = ++g.seq;
      const width = box.clientWidth;
      const size = width < 640 ? SIZES.compact : SIZES.wide;
      const view = size.across ? merged(asked) : asked;
      let dir = 'RIGHT';
      let laid = await layOut(root, elkGraph(view, dir, size));
      if (width / laid.width < READABLE) {
        // the narrowest reads best; a narrow box also tries fewer cards side by side
        for (const across of size.across ? [0, size.across] : [0]) {
          const down = await layOut(root, elkGraph(view, 'DOWN', size, across));
          if (down.width < laid.width) { dir = 'DOWN'; laid = down; }
        }
      }
      if (run !== g.seq) return false;
      if (box.clientWidth !== width) return g.draw(asked); // the box changed while it was laid out
      Object.assign(g, { view: asked, width, dir });
      box.style.height = full() ? '' : `${heightOf(laid, width)}px`;
      box.style.touchAction = full() ? 'none' : 'pan-y';
      cy.resize();
      cy.elements().remove();
      cy.add(elements(view, laid, size));
      for (const x of [...view.nodes, ...view.edges]) {
        cy.getElementById(x.id).toggleClass('live', x.live).toggleClass('dim', !x.live);
        cy.getElementById(`word:${x.id}`).toggleClass('dim', !x.live);
      }
      g.fit();
      return true;
    };
    new ResizeObserver(() => { if (g.view && box.clientWidth && box.clientWidth !== g.width) g.draw(g.view); }).observe(box);

    // what is under the pointer: its connections lit, the rest faded, and said in words
    cy.on('mouseover', 'node.card, edge', (ev) => {
      const near = ev.target.isNode() ? ev.target.closedNeighborhood() : ev.target.union(ev.target.connectedNodes());
      const words = cy.nodes('.word').filter((w) => near.getElementById(w.data('edge')).length > 0);
      cy.elements().difference(near.union(words)).addClass('far');
      near.edges().addClass('near');
      box.style.cursor = ev.target.isNode() ? 'pointer' : '';
      says(ev.target.isNode() ? ev.target.data('label') : ev.target.data('says'));
    });
    cy.on('mouseout', 'node.card, edge', () => {
      cy.elements().removeClass('far near');
      box.style.cursor = '';
      says('');
    });
    let finger = { x: 0, y: 0, swiped: false };
    cy.on('tap', 'node.card', (ev) => { if (!finger.swiped) open(ev.target.data('href')); });
    cy.on('tap', 'edge', (ev) => says(ev.target.data('says')));

    box.addEventListener('wheel', (ev) => {
      if (!(ev.ctrlKey || ev.metaKey || full())) { says('Hold Ctrl or ⌘ and turn the wheel to zoom.'); return; }
      ev.preventDefault();
      const r = box.getBoundingClientRect();
      g.zoom(Math.exp(-ev.deltaY / 300), { x: ev.clientX - r.left, y: ev.clientY - r.top });
    }, { passive: false });
    // Two fingers pinch and pan. One finger is the page's: Cytoscape listens on the window and
    // holds the page still when a finger starts on a card, so it does not hear that finger move,
    // and the tap it then reports is a swipe, not a choice.
    let pinch = null;
    const touch = (ev) => {
      const t = ev.touches;
      // one that stays when the other leaves goes on from where it is
      if (t.length && ev.type !== 'touchmove') finger = { x: t[0].clientX, y: t[0].clientY, swiped: ev.type === 'touchend' && finger.swiped };
      if (t.length !== 2) {
        pinch = null;
        if (ev.type !== 'touchmove') return;
        ev.stopPropagation();
        const by = { x: t[0].clientX - finger.x, y: t[0].clientY - finger.y };
        if (Math.hypot(by.x, by.y) > 8) finger.swiped = true;
        if (full()) { ev.preventDefault(); cy.panBy(by); finger = { x: t[0].clientX, y: t[0].clientY, swiped: finger.swiped }; }
        return;
      }
      ev.preventDefault();
      finger.swiped = true;
      const r = box.getBoundingClientRect();
      const mid = { x: (t[0].clientX + t[1].clientX) / 2 - r.left, y: (t[0].clientY + t[1].clientY) / 2 - r.top };
      const dist = Math.hypot(t[0].clientX - t[1].clientX, t[0].clientY - t[1].clientY);
      if (pinch) {
        cy.panBy({ x: mid.x - pinch.mid.x, y: mid.y - pinch.mid.y });
        g.zoom(dist / pinch.dist, mid);
      }
      pinch = { mid, dist };
    };
    for (const type of ['touchstart', 'touchmove', 'touchend']) box.addEventListener(type, touch, { passive: false });
    let from = null;
    box.addEventListener('pointerdown', (ev) => {
      if (ev.pointerType === 'touch' || ev.button !== 0) return;
      from = { x: ev.clientX, y: ev.clientY };
      finger = { ...from, swiped: false };
    });
    window.addEventListener('pointermove', (ev) => {
      if (!from) return;
      if (Math.hypot(ev.clientX - finger.x, ev.clientY - finger.y) > 4) finger.swiped = true;
      cy.panBy({ x: ev.clientX - from.x, y: ev.clientY - from.y });
      from = { x: ev.clientX, y: ev.clientY };
    });
    window.addEventListener('pointerup', () => { from = null; });
    box.addEventListener('keydown', (ev) => {
      if (ev.ctrlKey || ev.metaKey || ev.altKey) return; // the browser's own
      const pan = { ArrowLeft: [60, 0], ArrowRight: [-60, 0], ArrowUp: [0, 60], ArrowDown: [0, -60] }[ev.key];
      const scale = { '+': 1.25, '=': 1.25, '-': 0.8 }[ev.key];
      if (!pan && !scale && ev.key !== '0') return;
      ev.preventDefault();
      if (pan) cy.panBy({ x: pan[0], y: pan[1] });
      else if (scale) g.zoom(scale);
      else g.fit();
    });
    return g;
  }
  window.WaveglassGraph = { mount, merged, segments, heightOf, within };
})();
