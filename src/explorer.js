// The page of the API (scripts/pages.mjs): Swagger UI over the OpenAPI document that is chosen, in the site's
// own look (styles/explorer.css). Every operation has an address, api/?api=radio#/tune/post-api-tune, which
// the page follows and writes, so the pages of the entities and of the operations lead into it.
(function () {
  const { say } = window.WaveglassI18n;

  // The page has its own title above, and each document one server. The name in an operation's button was a
  // link too, one control in another, and a click on the button writes the same address.
  const nothing = () => null;
  const own = ({ React }) => ({ components: { InfoContainer: nothing, ServersContainer: nothing, DeepLink: ({ text }) => React.createElement('span', null, text) } });

  /** The button whose document the address names; the first for an address that names none. */
  const chosen = (buttons, search) => {
    const name = new URLSearchParams(search).get('api');
    return buttons.find((b) => b.dataset.explore === name) || buttons[0];
  };

  async function mount({ root, loadAsset }) {
    const box = document.querySelector('[data-explorer]');
    const buttons = [...document.querySelectorAll('[data-explore]')];
    const show = () => {
      const on = chosen(buttons, location.search);
      for (const b of buttons) b.setAttribute('aria-pressed', String(b === on));
      window.SwaggerUIBundle({ url: on.dataset.document, domNode: box, deepLinking: true, plugins: [own], docExpansion: 'list', filter: true, tryItOutEnabled: true, defaultModelsExpandDepth: 0,
        validatorUrl: null, syntaxHighlight: false }); // nothing is sent to a validator elsewhere
    };
    document.head.append(Object.assign(document.createElement('style'), { textContent: `@import url("${root}assets/swagger-ui.css") layer(swagger);` }),
      Object.assign(document.createElement('link'), { rel: 'stylesheet', href: `${root}assets/explorer.css` }));
    try {
      await loadAsset(root, 'swagger-ui-bundle.js');
    } catch {
      box.querySelector('[role="status"]').textContent = say('Swagger UI did not load. Both documents are linked above.');
      return;
    }
    for (const b of buttons) b.addEventListener('click', () => { history.pushState(null, '', `?api=${b.dataset.explore}`); show(); });
    // an address changed by hand, or by Back, is another operation
    window.addEventListener('popstate', show);
    show();
  }
  window.WaveglassExplorer = { chosen, mount };
})();
