// In every page of every browser suite: which controls stand in it, which of them a test used, and
// which parameters of its address it reads (rule project.every-control-tested). Runs before the
// page's own scripts and tells test/ui-record.cjs through the binding __uiSaw.
(rules) => {
  if (window.top !== window || window.__uiProbe) return;
  window.__uiProbe = true;
  const told = new Set();
  // a link may open the published site, which serves another build: what stands there is not this one's
  const foreign = () => {
    const m = document.getElementsByName('waveglass-revision')[0]; // not by querySelector: a test may break that one
    return !!(m && rules.build && m.content !== rules.build);
  };
  const tell = (what, key, how) => {
    if (foreign()) return;
    const line = `${what} ${key} ${how}`;
    if (told.has(line)) return;
    told.add(line);
    window.__uiSaw(what, key, how);
  };
  const any = rules.kinds.map((k) => k.selector).join(', ');
  const kindOf = (el) => !el.hasAttribute('data-of-the-test') && rules.kinds.find((k) => el.matches(k.selector));
  // the kind of a page is its canonical address, without its language: /stations/x/ is stations/*
  const place = (path) => {
    const [first = '', ...rest] = path.replace(/^\/waveglass(?=\/)/, '').split('/').filter((p) => p && p !== 'cs' && p !== 'index.html');
    return rest.length ? `${first}/*` : first || 'home';
  };
  const page = () => {
    const c = document.querySelector('link[rel=canonical]');
    return c ? place(new URL(c.href).pathname) : 'other';
  };
  const target = (a) => {
    const u = new URL(a.href, location.href);
    if (!/^https?:$/.test(u.protocol)) return u.protocol;
    if (u.origin !== location.origin && !/github\.io$/.test(u.hostname)) return u.hostname;
    return u.pathname === location.pathname && u.hash ? '#' : place(u.pathname);
  };
  const plain = (s) => s.replace(/\d+/g, 'N');
  // an id in a row, without the row's own name: #setup-attic-freq is #setup-*-freq
  const inRow = (el) => rules.rows.reduce((id, a) => { const row = el.closest(`[${a}]`); return row ? id.replace(`-${row.getAttribute(a)}-`, '-*-') : id; }, el.id);
  function name(el, kind) {
    const by = kind.kind !== 'link' && rules.drawn.find((d) => el.closest(d.within));
    if (by) return `${by.within} ${[el.localName, ...[...el.classList].filter((c) => !by.plain.includes(c)).slice(0, 1)].join('.')}`;
    if (el.id) return `#${plain(inRow(el))}`;
    const data = [...el.attributes].filter((a) => a.name.startsWith('data-'));
    const own = data.find((a) => rules.each.includes(a.name));
    if (own) return `[${own.name}=${own.value}]`;
    if (el.type === 'radio' && el.name) return `[name=${el.name}][value=${el.value}]`;
    if (el.name && kind.kind !== 'link') return `[name=${el.name}]`;
    const near = el.parentElement && el.parentElement.closest('[id], nav, header, footer, main, aside');
    const where = near ? (near.id ? `#${plain(inRow(near))}` : near.localName) : 'body';
    if (kind.kind === 'link') return `${where} a>${target(el)}`;
    return `${where} ${el.localName}${data.length ? `[${data[0].name}]` : ''}`;
  }
  const keyOf = (el, kind) => {
    const list = rules.lists.find((l) => el.closest(l));
    return list ? `any ${kind.kind} ${list}` : `${page()} ${kind.kind} ${name(el, kind)}`;
  };
  // for test/ui.cjs: the controls of this page by their key, and one that has a key, a shown one first
  window.__uiControls = () => [...document.querySelectorAll(any)].map((el) => ({ key: keyOf(el, kindOf(el)), kind: kindOf(el).kind, href: el.href || '' }));
  window.__uiAll = (key) => [...document.querySelectorAll(any)].filter((el) => keyOf(el, kindOf(el)) === key);
  window.__uiFind = (key) => { const all = window.__uiAll(key); return all.find((el) => el.checkVisibility()) || all[0] || null; };
  function look() {
    if (!document.body) return;
    for (const el of document.querySelectorAll(any)) {
      const kind = kindOf(el);
      if (!kind) continue;
      const key = keyOf(el, kind);
      tell('control', key, 'stands');
    }
  }
  for (const type of ['click', 'input', 'change', 'keydown', 'submit']) {
    window.addEventListener(type, (e) => {
      const el = e.target instanceof Element && (type === 'submit' ? e.target : e.target.closest(any));
      if (!el) return;
      const kind = kindOf(el);
      if (!kind || !kind.proof.includes(type) || !(e.isTrusted || kind.set)) return;
      tell('control', keyOf(el, kind), 'used');
    }, true);
  }
  // an address parameter is what the page asks its own address for
  const Params = window.URLSearchParams;
  window.URLSearchParams = class URLSearchParams extends Params {
    constructor(init) {
      super(init);
      if (typeof init !== 'string') return;
      const bare = (s) => s.replace(/^[?#]+/, '');
      if ([location.search, location.hash].some((s) => bare(s) === bare(init))) Object.defineProperty(this, '__own', { value: true });
    }
    has(k, ...v) { const yes = super.has(k, ...v); this.__asked(k, yes); return yes; }
    get(k) { const v = super.get(k); this.__asked(k, v !== null); return v; }
    __asked(k, there) { if (this.__own) tell('address', `${page()} ${k}`, there ? 'used' : 'stands'); }
  };
  let due = 0;
  const soon = () => { if (!due) due = setTimeout(() => { due = 0; look(); }, 150); };
  document.addEventListener('DOMContentLoaded', () => {
    look();
    if (location.protocol.startsWith('http')) tell('page', page(), 'used');
    new MutationObserver(soon).observe(document.documentElement, { childList: true, subtree: true });
  });
  window.addEventListener('pagehide', look);
}
