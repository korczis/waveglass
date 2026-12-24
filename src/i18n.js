// waveglass in the reader's language: what a page's scripts say while it runs. English is the key;
// a page in another language carries the messages its scripts say (<script id="messages">, from
// i18n/<lang>.json by scripts/i18n.mjs, which refuses one without a translation). `say(message,
// ...values)` puts the values where {1}, {2} stand; a translation with several plural forms picks
// the one its first number asks for. scripts/i18n.mjs fills the same way at build time.
(function (g) {
  'use strict';
  /** A translation (a string, or { one, few, many, other } by {1}) with its values in place. */
  function fill(text, values, lang) {
    const form = typeof text === 'string' ? text
      : text[new Intl.PluralRules(lang).select(Number(String(values[0]).replace(',', '.')))] || text.other;
    return form.replace(/\{(\d+)\}/g, (_, i) => values[i - 1]);
  }
  let messages = null;
  function say(message, ...values) {
    if (!messages) {
      const el = document.getElementById('messages');
      messages = el ? JSON.parse(el.textContent) : {};
    }
    return fill(messages[message] || message, values, document.documentElement.lang);
  }
  g.WaveglassI18n = { fill, say };
})(globalThis);
