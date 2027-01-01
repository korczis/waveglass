// The aircraft heard, on a real map: each at its place on the ground, the way it came behind it.
// A geographic companion to the "sky" panel's plain plot. The map library (MapLibre GL) and its
// free, keyless tiles (OpenFreeMap) load only when this tab is first opened, so the rest of the app
// stays light; with no network (a radio serving the page alone) the basemap stays blank and the
// aircraft still show, each at its place.
(function () {
  const { node, reader, because, ago } = window.WaveglassPanelKit;
  // The one place the basemap is chosen. OpenFreeMap is free and needs no key; positron is the
  // quiet, light style that lets the aircraft read on top.
  const STYLE = 'https://tiles.openfreemap.org/styles/positron';
  // A private radio's page loads nothing from anybody: who reads the tiles learns where one looks.
  const PLAIN = { version: 8, sources: {}, layers: [] };
  const reduce = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  // Where this build keeps its shared assets, from wherever the app is served (/app/, /cs/app/,
  // /waveglass/app/ …). A radio that serves only the page has no /assets/, so the load fails and
  // the panel says so rather than breaking.
  const assets = () => {
    const m = location.pathname.match(/^(.*?)(?:\/[a-z]{2})?\/app\/?$/);
    const base = (m ? m[1] : location.pathname.replace(/\/[^/]*$/, '')).replace(/\/+$/, '');
    return `${base}/assets/`;
  };

  // Load MapLibre once, from our own assets (never a CDN). Resolves to maplibregl, or rejects.
  let loading = null;
  function library() {
    if (window.maplibregl) return Promise.resolve(window.maplibregl);
    if (loading) return loading;
    loading = new Promise((resolve, reject) => {
      const at = assets();
      const css = document.createElement('link');
      css.rel = 'stylesheet';
      css.href = `${at}maplibre-gl.css`;
      document.head.append(css);
      const s = document.createElement('script');
      s.src = `${at}maplibre-gl.js`;
      s.onload = () => (window.maplibregl ? resolve(window.maplibregl) : reject(new Error('maplibre absent')));
      s.onerror = () => reject(new Error('maplibre did not load'));
      document.head.append(s);
    });
    return loading;
  }

  const placedOf = (frame) => (frame && frame.devices ? frame.devices.devices : [])
    .filter((d) => 'latitude' in d.values).sort((a, b) => a.device - b.device);

  window.WaveglassPanels.map = { title: (say) => say('Map'), make({ root, say, word, esc, tokens, kinds, protocol, aircraft, closed = () => false }) {
    // the reason, the map with its control in it, and the note stand under each other; the map takes the rest
    const column = node('<div class="lg:flex lg:h-full lg:flex-col"></div>');
    const frame = node('<div class="relative h-80 lg:h-auto lg:min-h-28 lg:flex-1"></div>');
    const box = node('<div class="h-full w-full rounded-base overflow-hidden border border-default bg-neutral-secondary-soft" role="img"></div>');
    box.setAttribute('aria-label', say('The aircraft heard, on a map: each at its place, its course behind it'));
    // Flowbite-styled control: enlarge to the whole viewport, Escape to come back.
    const grow = node(`<button type="button" data-map-max class="absolute left-2 top-2 z-10 inline-flex h-11 w-11 items-center justify-center rounded-base border border-default bg-neutral-primary-soft text-body shadow-sm hover:bg-neutral-secondary-medium hover:text-heading focus:outline-none focus:ring-4 focus:ring-neutral-tertiary"></button>`);
    grow.innerHTML = '<svg class="h-5 w-5" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><path d="M7 3H3v4M13 3h4v4M7 17H3v-4M13 17h4v-4"/></svg>';
    const note = node('<p class="mt-1 text-xs text-body"></p>');
    const none = because(say, aircraft.mend);
    frame.append(box, grow);
    column.append(none.root, frame, note);
    root.append(column);
    const { value, order } = reader(kinds, say, word);

    let map = null;
    let gone = false;   // the band was left: a library that comes later makes no map
    let made = false;   // the Map exists: its markers (DOM overlays) place without the basemap
    let styled = false; // the basemap style loaded: the trail source and layer exist
    let failed = false;
    let pending = null; // the last frame seen before the map was made
    let area = null;    // what the map was fitted to
    let more = false;   // an aircraft came from outside it, and the map has not made room yet
    let mine = false;   // the reader took hold of the map: it is not moved under them any more
    let lastTrails = { type: 'FeatureCollection', features: [] };
    let chosen = null;  // the aircraft whose reading is open: its way and its name stand out
    // the library moves nothing by steps before the basemap's style is there: without a network it never arrived
    const glides = () => styled && !reduce();
    const markers = new Map(); // device -> { marker, el, popup }

    const relabel = () => grow.setAttribute('aria-label', root.classList.contains('wg-max') ? say('Shrink the map') : say('Enlarge the map'));
    const onKey = (e) => { if (e.key === 'Escape' && root.classList.contains('wg-max')) toggleMax(); };
    function toggleMax() {
      const max = root.classList.toggle('wg-max');
      // The Escape key is listened for only while enlarged, so nothing lingers after a band change.
      if (max) document.addEventListener('keydown', onKey);
      else document.removeEventListener('keydown', onKey);
      // Full viewport without leaving the document flow's panel: fixed overlay.
      root.classList.toggle('fixed', max);
      root.classList.toggle('inset-0', max);
      root.classList.toggle('z-50', max);
      root.classList.toggle('bg-neutral-primary', max);
      root.classList.toggle('p-2', max);
      for (const c of ['flex', 'h-full', 'flex-col']) column.classList.toggle(c, max);
      frame.classList.toggle('h-80', !max);
      frame.classList.toggle('flex-1', max);
      relabel();
      if (map) requestAnimationFrame(() => map.resize());
    }
    grow.addEventListener('click', toggleMax);
    relabel();

    const name = (d) => d.values.callsign || say('device {1}', d.device);
    const height = (d) => ('altitude' in d.values ? value('altitude', d.values.altitude) : '');
    /** All an aircraft said, with how loud, how often and how long ago it was heard. */
    const reading = (d, now) => `<div class="text-sm font-semibold text-heading">${esc(name(d))}</div>
      <dl class="grid grid-cols-[auto_1fr] sm:grid-cols-[auto_1fr_auto_1fr] gap-x-2 text-xs text-body">${order(protocol(d.protocol).says).filter((k) => k !== 'callsign' && k in d.values)
    .map((k) => `<dt>${esc(word(kinds[k].label))}</dt><dd class="text-right whitespace-nowrap font-medium tabular-nums text-heading">${esc(value(k, d.values[k]))}</dd>`).join('')}</dl>
      <div class="mt-1 text-xs tabular-nums text-body">${esc(say('{1} dBFS · readings: {2}', Math.round(d.level_db), d.readings))} · ${esc(ago(now - d.last * 1000, say))}</div>`;

    const arrow = (color) => {
      const el = document.createElement('div');
      el.className = 'wg-plane';
      el.style.cssText = 'width:22px;height:22px;cursor:pointer;will-change:transform'; // the name beside it is no part of its middle
      el.setAttribute('role', 'button');
      el.innerHTML = `<svg viewBox="0 0 20 24" width="22" height="22" aria-hidden="true"><path d="M10 0 L16 20 L10 16 L4 20 Z" fill="${color}"/></svg><span class="absolute left-6 top-0 px-1 whitespace-pre rounded-xs bg-neutral-primary-soft/80 text-xs leading-tight tabular-nums text-heading"></span>`;
      return el;
    };

    library().then((maplibregl) => {
      if (gone) return;
      map = new maplibregl.Map({
        container: box,
        style: closed() ? PLAIN : STYLE,
        center: [0, 20],
        zoom: 1.4,
        attributionControl: { compact: true },
        cooperativeGestures: true, // one finger / plain wheel scrolls the page; Ctrl/⌘+wheel, two fingers zoom
        fadeDuration: reduce() ? 0 : 300,
      });
      map.addControl(new maplibregl.NavigationControl({ showCompass: false }), 'top-right');
      // A tile or style that will not load (a radio serving the page alone, or no network) is not a
      // console error to fail a test over: having this handler keeps MapLibre quiet, and the aircraft
      // still show as their own overlay above a blank basemap.
      map.on('error', () => {}); // untested: only a failed basemap fetch reaches here; the tests use a reachable one
      map.on('movestart', (e) => { if (e.originalEvent) mine = true; });
      // The basemap (style + tiles) is a free online enhancement. If it never loads — a radio
      // serving the page alone, or no network — the aircraft still show as their own overlay.
      map.on('load', () => {
        map.addSource('wg-trails', { type: 'geojson', data: lastTrails });
        map.addLayer({ id: 'wg-trails', type: 'line', source: 'wg-trails',
          layout: { 'line-cap': 'round', 'line-join': 'round' },
          paint: { 'line-color': tokens().muted || '#64748b', 'line-width': ['case', ['get', 'on'], 3, 1.5], 'line-opacity': ['case', ['get', 'on'], 1, 0.6] } });
        styled = true;
      });
      made = true;
      if (pending) { draw(...pending); pending = null; }
    }).catch(() => { failed = true; note.textContent = say('The map could not load here; the sky panel shows the same aircraft.'); });

    let latest = []; // the last frame and its time
    const again = () => { if (made) draw(...latest); }; // a map that is taken down closes its readings too
    let drawn = '';
    function draw(frame, now) {
      const placed = placedOf(frame);
      const open = placed.find((d) => d.device === chosen);
      if (!open) chosen = null; // it flew away: its reading goes with it
      if (open) markers.get(chosen).popup.setHTML(reading(open, now)); // its age goes on
      const key = JSON.stringify([chosen, ...placed.map((d) => [d.device, d.values])]);
      const room = () => more && !mine && !location.hash.includes('map=');
      if (key === drawn && !room()) return;
      drawn = key;
      note.textContent = [placed.length && say('Aircraft with a known place: {1}.', placed.length), closed() && say('No map is drawn under them: this radio is private, and the map would come from another server.')].filter(Boolean).join(' ');
      const maplibregl = window.maplibregl;
      const { series, muted } = tokens();
      const seen = new Set();
      for (const d of placed) {
        seen.add(d.device);
        const lngLat = [d.values.longitude, d.values.latitude];
        let m = markers.get(d.device);
        if (!m) {
          more ||= !(area && area.contains(lngLat));
          const el = arrow(series);
          // MapLibre's own marker→popup binding toggles the reading on a click of the aircraft.
          const popup = new maplibregl.Popup({ offset: 14, maxWidth: '18rem', closeButton: false, className: 'wg-reading' }).setHTML(reading(d, now));
          popup.on('open', () => {
            chosen = d.device;
            mine = true;
            again();
            box.querySelector('.maplibregl-ctrl-attrib')?.classList.remove('maplibregl-compact-show'); // its button opens it again
            // so low in the map that all of the reading stands above it, however tall the text is
            const [high, tall] = [box.clientHeight, popup.getElement().offsetHeight];
            const low = Math.min(high - 12, Math.max(high * 0.75, tall + 20));
            map.easeTo({ center: marker.getLngLat(), offset: [0, low - high / 2], animate: glides() });
          });
          popup.on('close', () => { if (chosen === d.device) { chosen = null; again(); } });
          const marker = new maplibregl.Marker({ element: el }).setLngLat(lngLat).setPopup(popup).addTo(map);
          m = { marker, el, popup };
          markers.set(d.device, m);
        } else {
          m.marker.setLngLat(lngLat); // untested: a placed aircraft moving between frames; the built-in sample's three hold their position
        }
        const on = d.device === chosen;
        m.el.querySelector('span').textContent = [name(d), height(d)].filter(Boolean).join('\n');
        m.el.querySelector('span').classList.toggle('font-semibold', on);
        m.el.style.zIndex = on ? '1' : '';
        m.el.setAttribute('aria-expanded', String(on));
        m.el.querySelector('path').setAttribute('fill', series);
        m.el.querySelector('svg').style.transform = `rotate(${d.values.track || 0}deg)`;
        m.el.setAttribute('aria-label', [name(d), height(d)].filter(Boolean).join(' · '));
      }
      for (const [dev, m] of markers) if (!seen.has(dev)) { m.popup.remove(); m.marker.remove(); markers.delete(dev); }
      const trails = placed.map((d) => ({ on: d.device === chosen, line: d.trend.filter((t) => 'latitude' in t.values).map((t) => [t.values.longitude, t.values.latitude]) }))
        .filter(({ line }) => line.length >= 2);
      lastTrails = { type: 'FeatureCollection',
        features: trails.map(({ on, line }) => ({ type: 'Feature', properties: { on }, geometry: { type: 'LineString', coordinates: line } })) };
      if (styled && map.getSource('wg-trails')) { // the trail layer exists only once the basemap style loaded
        map.getSource('wg-trails').setData(lastTrails); // over a basemap of the test's own: test/aircraft.cjs
        map.setPaintProperty('wg-trails', 'line-color', ['case', ['get', 'on'], series, muted || '#64748b']);
      }
      // They are heard one after another: the map makes room for each, unless the reader has moved it or a link names its view.
      // Behind another tab the map has no size to fit anything into: the library may come only then.
      if (room() && !root.closest('.hidden')) {
        more = false;
        area ||= new maplibregl.LngLatBounds();
        for (const d of placed) area.extend([d.values.longitude, d.values.latitude]);
        // The reason over the map may just have gone: the library learns the new height only later, and into a
        // box lower than its padding it fits nothing. Beside, there is room for the controls in both corners.
        map.resize();
        const over = Math.min(60, box.clientHeight / 4);
        map.fitBounds(area, { padding: { left: 64, right: 64, top: over, bottom: over }, maxZoom: 8, animate: glides() });
      }
    }

    return { paint({ frame, now }) {
      none.set(aircraft.why(frame));
      latest = [frame, now];
      if (made) draw(...latest); else if (!failed) pending = latest;
    },
      // a map holds a WebGL context, and a browser gives a page about sixteen
      destroy() { gone = true; made = false; document.removeEventListener('keydown', onKey); if (map) map.remove(); } };
  } };
})();
