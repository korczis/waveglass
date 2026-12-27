// The aircraft heard, on a real map: each at its place on the ground, the way it came behind it.
// A geographic companion to the "sky" panel's plain plot. The map library (MapLibre GL) and its
// free, keyless tiles (OpenFreeMap) load only when this tab is first opened, so the rest of the app
// stays light; with no network (a radio serving the page alone) the basemap stays blank and the
// aircraft still show, each at its place.
(function () {
  const { node } = window.WaveglassPanelKit;
  // The one place the basemap is chosen. OpenFreeMap is free and needs no key; positron is the
  // quiet, light style that lets the aircraft read on top.
  const STYLE = 'https://tiles.openfreemap.org/styles/positron';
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

  window.WaveglassPanels.map = { title: (say) => say('Map'), make({ root, say, esc, tokens }) {
    root.classList.add('relative');
    const box = node('<div class="w-full h-64 lg:h-[calc(100%-2.5rem)] lg:min-h-28 rounded-base overflow-hidden border border-default bg-neutral-secondary-soft" role="img"></div>');
    box.setAttribute('aria-label', say('The aircraft heard, on a map: each at its place, its course behind it'));
    // Flowbite-styled control: enlarge to the whole viewport, Escape to come back.
    const grow = node(`<button type="button" data-map-max class="absolute left-2 top-2 z-10 inline-flex h-11 w-11 items-center justify-center rounded-base border border-default bg-neutral-primary-soft text-body shadow-sm hover:bg-neutral-secondary-medium hover:text-heading focus:outline-none focus:ring-4 focus:ring-neutral-tertiary"></button>`);
    grow.innerHTML = '<svg class="h-5 w-5" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><path d="M7 3H3v4M13 3h4v4M7 17H3v-4M13 17h4v-4"/></svg>';
    const note = node('<p class="mt-1 text-xs text-body"></p>');
    root.append(box, grow, note);

    let map = null;
    let gone = false;   // the band was left: a library that comes later makes no map
    let made = false;   // the Map exists: its markers (DOM overlays) place without the basemap
    let styled = false; // the basemap style loaded: the trail source and layer exist
    let failed = false;
    let pending = null; // the last frame seen before the map was made
    let fitted = false;
    let lastTrails = { type: 'FeatureCollection', features: [] };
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
      box.classList.toggle('h-64', !max);
      box.classList.toggle('lg:h-[calc(100%-2.5rem)]', !max);
      box.classList.toggle('h-full', max);
      relabel();
      if (map) requestAnimationFrame(() => map.resize());
    }
    grow.addEventListener('click', toggleMax);
    relabel();

    const said = ({ callsign, altitude, speed }, n) => [callsign || say('device {1}', n),
      altitude === undefined ? '' : `${altitude.toLocaleString(document.documentElement.lang)} ft`,
      speed === undefined ? '' : `${speed} kt`].filter(Boolean);

    const arrow = (color) => {
      const el = document.createElement('div');
      el.className = 'wg-plane';
      el.style.cssText = 'width:22px;height:22px;cursor:pointer;will-change:transform';
      el.innerHTML = `<svg viewBox="0 0 20 24" width="22" height="22" aria-hidden="true"><path d="M10 0 L16 20 L10 16 L4 20 Z" fill="${color}"/></svg>`;
      return el;
    };

    library().then((maplibregl) => {
      if (gone) return;
      map = new maplibregl.Map({
        container: box,
        style: STYLE,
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
      // The basemap (style + tiles) is a free online enhancement. If it never loads — a radio
      // serving the page alone, or no network — the aircraft still show as their own overlay.
      map.on('load', () => {
        map.addSource('wg-trails', { type: 'geojson', data: lastTrails });
        map.addLayer({ id: 'wg-trails', type: 'line', source: 'wg-trails',
          layout: { 'line-cap': 'round', 'line-join': 'round' },
          paint: { 'line-color': tokens().muted || '#64748b', 'line-width': 1.5, 'line-opacity': 0.6 } });
        styled = true;
      });
      made = true;
      if (pending) { draw(pending); pending = null; }
    }).catch(() => { failed = true; note.textContent = say('The map could not load here; the sky panel shows the same aircraft.'); });

    let drawn = '';
    function draw(frame) {
      const placed = placedOf(frame);
      const key = JSON.stringify(placed.map((d) => [d.device, d.values]));
      if (key === drawn) return;
      drawn = key;
      note.textContent = placed.length
        ? say('Aircraft with a known place: {1}.', placed.length)
        : say('No aircraft has said its place yet. It takes two of its messages, sent within ten seconds.');
      const maplibregl = window.maplibregl;
      const { series, muted } = tokens();
      const seen = new Set();
      for (const d of placed) {
        seen.add(d.device);
        const lngLat = [d.values.longitude, d.values.latitude];
        let m = markers.get(d.device);
        if (!m) {
          const el = arrow(series);
          // MapLibre's own marker→popup binding toggles the reading on a click of the aircraft.
          const popup = new maplibregl.Popup({ offset: 14, closeButton: false });
          const marker = new maplibregl.Marker({ element: el }).setLngLat(lngLat).setPopup(popup).addTo(map);
          m = { marker, el, popup };
          markers.set(d.device, m);
        } else {
          m.marker.setLngLat(lngLat); // untested: a placed aircraft moving between frames; the built-in sample's three hold their position
        }
        m.popup.setHTML(said(d.values, d.device).map((t) => esc(t)).join('<br>'));
        m.el.querySelector('path').setAttribute('fill', series);
        m.el.querySelector('svg').style.transform = `rotate(${d.values.track || 0}deg)`;
        m.el.setAttribute('title', said(d.values, d.device).slice(0, 2).join(' · '));
      }
      for (const [dev, m] of markers) if (!seen.has(dev)) { m.popup.remove(); m.marker.remove(); markers.delete(dev); }
      const trails = placed.map((d) => d.trend.filter((t) => 'latitude' in t.values).map((t) => [t.values.longitude, t.values.latitude]))
        .filter((line) => line.length >= 2);
      lastTrails = { type: 'FeatureCollection',
        features: trails.map((line) => ({ type: 'Feature', geometry: { type: 'LineString', coordinates: line } })) };
      if (styled && map.getSource('wg-trails')) { // the trail layer exists only once the basemap style loaded
        map.getSource('wg-trails').setData(lastTrails); // untested: the trail over the online basemap; the offline-robust tests never wait on the external style
        map.setPaintProperty('wg-trails', 'line-color', muted || '#64748b'); // untested: as above, needs the basemap style loaded
      }
      // Centre on the aircraft once, and only if the reader has not deep-linked a view.
      if (!fitted && placed.length && !location.hash.includes('map=')) {
        fitted = true;
        const b = new maplibregl.LngLatBounds();
        for (const d of placed) b.extend([d.values.longitude, d.values.latitude]);
        map.fitBounds(b, { padding: 60, maxZoom: 8, animate: !reduce() });
      }
    }

    return { paint({ frame }) { if (made) draw(frame); else if (!failed) pending = { ...frame }; },
      // a map holds a WebGL context, and a browser gives a page about sixteen
      destroy() { gone = true; made = false; document.removeEventListener('keydown', onKey); if (map) map.remove(); } };
  } };
})();
