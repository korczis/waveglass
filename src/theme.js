// waveglass theme: the dark-mode toggle as Alpine state, $store.theme, the same on every page (the
// landing, the radio, the catalogues, the entity pages, the 404 page). The head sets html.dark
// before the first paint from localStorage 'color-theme' (Flowbite's key) or the system's
// preference; this store starts from that class, and toggle() flips it, remembers the choice under
// the same key and announces it with a 'dark-mode' event the charts redraw on. Loaded before
// Alpine, which fires alpine:init as it starts.
document.addEventListener('alpine:init', () => {
  const html = document.documentElement;
  window.Alpine.store('theme', {
    dark: html.classList.contains('dark'),
    toggle() {
      this.dark = !this.dark;
      html.classList.toggle('dark', this.dark);
      const choice = this.dark ? 'dark' : 'light';
      try { localStorage.setItem('color-theme', choice); } catch (_) { /* storage blocked: this page only */ }
      document.dispatchEvent(new Event('dark-mode'));
    },
  });
});
// What every chart is made with: its tooltip in the page's own colours. ECharts writes them into the
// tooltip's style as they stand, so the variables follow the theme and nothing is redrawn.
window.WaveglassTheme = { chart: { tooltip: { backgroundColor: 'var(--viz-surface)', borderColor: 'var(--viz-grid)',
  textStyle: { color: 'var(--viz-ink)' } } } };
