// A formula as a record writes it ("B_n = 2·R·K / log₂S") as TeX, which scripts/papers.mjs makes MathML of.
// The record stays readable text for a program and on GitHub; nobody writes a formula twice.
//
//   ₂ ²  _x  _(…)  ^x  ^(…)   what stands under and over
//   √(…) √M                   a root over the bracket, or over one letter
//   words of two letters or more, and the abbreviations of WORDS, stand upright; the rest are quantities
const UNDER = '₀₁₂₃₄₅₆₇₈₉';
const OVER = '⁰¹²³⁴⁵⁶⁷⁸⁹';
/** Letters under and over that Unicode has as characters of their own. */
const SMALL = { ᵇ: '^{b}', ₘ: '_{m}' };
const FUNCTIONS = new Set(['cos', 'sin', 'exp', 'log', 'ln']);
/** Capitals that are one name and not a product of quantities. */
const WORDS = ['BOC', 'RB', 'FM', 'CW', 'FH', 'PG', 'BW', 'SF', 'BT', 'MHz', 'dB'];
const SIGNS = { '·': '\\cdot ', '…': '\\dots ', '−': '-', '±': '\\pm ', Σ: '\\sum ', '≤': '\\le ', '≥': '\\ge ', '×': '\\times ', π: '\\pi ' };
const GREEK = { α: 'alpha', β: 'beta', γ: 'gamma', δ: 'delta', Δ: 'Delta', φ: 'varphi' };
const RUN = new RegExp(`^(?:${WORDS.join('|')}|[a-z]{2,}|[A-Za-z])`);

/** The place after the bracket that opens at `i`. */
function closing(text, i) {
  let deep = 0;
  for (let k = i; k < text.length; k++) {
    if (text[k] === '(') deep++;
    if (text[k] === ')' && --deep === 0) return k + 1;
  }
  throw new Error(`a bracket of the formula ${text} never closes`);
}

export function tex(text) {
  let out = '';
  let i = 0;
  while (i < text.length) {
    const c = text[i];
    const rest = text.slice(i);
    if (c === '_' || c === '^') {
      if (text[i + 1] === '(') {
        const end = closing(text, i + 1);
        out += `${c}{${tex(text.slice(i + 2, end - 1))}}`;
        i = end;
      } else {
        // what stands under goes on to the end of the word: f_max, 2^α₂
        const [word] = /^(?:[A-Za-z]+|\d+|[α-ωΑ-Ω][₀-₉]*)/.exec(rest.slice(1)) || [''];
        if (!word) throw new Error(`nothing stands after the ${c} of the formula ${text}`);
        out += `${c}{${/^[A-Za-z]{2,}$/.test(word) && !/^BT$/.test(word) ? `\\mathrm{${word}}` : tex(word)}}`;
        i += 1 + word.length;
      }
    } else if (c === '√') {
      const bracket = text[i + 1] === '(';
      const end = bracket ? closing(text, i + 1) : i + 2;
      out += `\\sqrt{${tex(bracket ? text.slice(i + 2, end - 1) : text.slice(i + 1, end))}}`;
      i = end;
    } else if (UNDER.includes(c) || OVER.includes(c)) {
      const set = UNDER.includes(c) ? UNDER : OVER;
      let digits = '';
      for (; i < text.length && set.includes(text[i]); i++) digits += set.indexOf(text[i]);
      out += `${set === UNDER ? '_' : '^'}{${digits}}`;
    } else if (SMALL[c] || SIGNS[c] || GREEK[c]) {
      out += SMALL[c] || SIGNS[c] || `\\${GREEK[c]} `;
      i += 1;
    } else if (/[A-Za-z]/.test(c)) {
      const [word] = RUN.exec(rest);
      // dt, df: the d of a differential and its quantity
      out += FUNCTIONS.has(word) ? `\\${word} ` : /^d[a-z]$/.test(word) ? `d${word[1]}` : word.length > 1 ? `\\mathrm{${word}}` : word;
      i += word.length;
    } else {
      out += c;
      i += 1;
    }
  }
  return out;
}
