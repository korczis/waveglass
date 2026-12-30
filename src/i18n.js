// waveglass in the reader's language: what a page's scripts say while it runs. English is the key;
// a page in another language carries the messages its scripts say (<script id="messages">, from
// i18n/<lang>.json by scripts/i18n.mjs, which refuses one without a translation). `say(message,
// ...values)` puts the values where {1}, {2} stand; a translation with several plural forms picks
// the one its first number asks for. scripts/i18n.mjs fills the same way at build time.
(function (g) {
  'use strict';
  /** A translation (a string, or { one, few, many, other } by {1}) with its values in place; a place
   *  that no value was given for stands as it is, for a name can hold braces of its own. */
  function fill(text, values, lang) {
    const form = typeof text === 'string' ? text
      : text[new Intl.PluralRules(lang).select(Number(String(values[0]).replace(',', '.')))] || text.other;
    return form.replace(/\{(\d+)\}/g, (place, i) => (i <= values.length ? values[i - 1] : place));
  }
  let messages = null;
  function say(message, ...values) {
    if (!messages) {
      const el = document.getElementById('messages');
      messages = el ? JSON.parse(el.textContent) : {};
    }
    // own words only: "constructor" and "toString" are names a reader may give, and every object has them
    return fill((Object.hasOwn(messages, message) && messages[message]) || message, values, document.documentElement.lang);
  }
  /** A name or a sentence of the page's data, whole: as it stands when the language has no other. */
  const word = (text) => say(String(text));
  // What else can be told apart in a text said elsewhere: every message with a value in it, the one
  // with the most words of its own first.
  let shapes = null;
  /** What a server or a Worker said in English, in the reader's language; its values are heard too. */
  function heard(text) {
    const whole = word(text);
    if (whole !== String(text)) return whole;
    // a browser's own words, the one failure of its engine that whoever does nothing wrong meets
    if (/^(?:WebAssembly\.\w+\(\): )?out of memory/i.test(text)) return say('this browser has no memory left for it');
    shapes = shapes || Object.keys(messages).filter((k) => /\{\d+\}/.test(k)).sort((a, b) => b.length - a.length).map((k) => [k,
      new RegExp(`^${k.split(/\{\d+\}/).map((p) => p.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('(.+?)')}$`)]);
    for (const [k, re] of shapes) {
      const m = re.exec(text);
      if (m) return say(k, ...m.slice(1).map(heard));
    }
    // what is wrong with one field, said after its name
    const [, name, rest] = /^([a-z_.]+) (.+)$/s.exec(text) || [];
    return rest && heard(rest) !== rest ? `${name} ${heard(rest)}` : text;
  }
  g.WaveglassI18n = { fill, say, word, heard };
})(globalThis);
