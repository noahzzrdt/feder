// Text zu Absätzen und Bausteinen. Markup wie im Studienzeit-Skill:
//   # Titel   ## Untertitel   - Punkt   a) Nummer   Leerzeile
//   x^2  x^{n+1}  a_{1}  \frac{a}{b}  \sqrt{x}  [[Ergebnis]]  ~~falsch~~  ->  =>  \cdot  $...$
//   \$ \_ \{ \} \# \% \& \" schreiben das Zeichen selbst

const MAKROS = {
  '\\rightarrow': { t: 'sym', name: 'pfeil' },
  '\\Rightarrow': { t: 'sym', name: 'doppelpfeil' },
  '\\to': { t: 'sym', name: 'pfeil' },
  '\\cdot': { t: 'sym', name: 'mal' },
  '\\times': { t: 'z', c: 'x' },
  '\\int': { t: 'sym', name: 'integral' },
  '\\infty': { t: 'sym', name: 'unendlich' },
  '\\pi': { t: 'sym', name: 'pi' },
  '\\approx': { t: 'z', c: '≈' },
  '\\neq': { t: 'z', c: '≠' },
  '\\leq': { t: 'z', c: '≤' },
  '\\geq': { t: 'z', c: '≥' },
  '\\le': { t: 'z', c: '≤' },
  '\\ge': { t: 'z', c: '≥' },
  '\\pm': { t: 'z', c: '±' },
  '\\Delta': { t: 'z', c: 'Δ' },
  '\\alpha': { t: 'z', c: 'α' },
  '\\beta': { t: 'z', c: 'β' },
  '\\quad': { t: 'leer' },
  '\\left': null,
  '\\right': null,
  '\\,': { t: 'leer', schmal: true },
  '\\;': { t: 'leer', schmal: true },
  '\\!': null,
  '\\mu': { t: 'z', c: 'µ' },
  // Sonderzeichen wörtlich, die das Markup sonst schluckt oder umdeutet
  '\\$': { t: 'z', c: '$' },
  '\\{': { t: 'z', c: '{' },
  '\\}': { t: 'z', c: '}' },
  '\\_': { t: 'z', c: '_' },
  '\\#': { t: 'z', c: '#' },
  '\\%': { t: 'z', c: '%' },
  '\\&': { t: 'z', c: '&' },
  '\\"': { t: 'z', c: '"' },
  '\\backslash': { t: 'z', c: '\\' },
};
const MAKRO_NAMEN = Object.keys(MAKROS).sort((a, b) => b.length - a.length);

const ZEICHEN = {
  '·': { t: 'sym', name: 'mal' },
  '•': { t: 'sym', name: 'punkt' },
  '→': { t: 'sym', name: 'pfeil' },
  '⇒': { t: 'sym', name: 'doppelpfeil' },
  'π': { t: 'sym', name: 'pi' },
  '∞': { t: 'sym', name: 'unendlich' },
  '∫': { t: 'sym', name: 'integral' },
  '−': { t: 'z', c: '-' },
  '–': { t: 'z', c: '-' },
  '—': { t: 'z', c: '-' },
  '’': { t: 'z', c: "'" },
  '‘': { t: 'z', c: "'" },
  '‚': { t: 'z', c: ',' },
  '×': { t: 'z', c: 'x' },
  'μ': { t: 'z', c: 'µ' },
  '…': [{ t: 'z', c: '.' }, { t: 'z', c: '.' }, { t: 'z', c: '.' }],
  '²': { t: 'hoch', k: [{ t: 'z', c: '2' }] },
  '³': { t: 'hoch', k: [{ t: 'z', c: '3' }] },
};

function gruppe(s, i) {
  if (s[i] === '{') {
    const [k, j] = parse(s, i + 1, '}');
    return [k, j + 1];
  }
  if (s[i] === '\\') {
    const m = MAKRO_NAMEN.find((n) => s.startsWith(n, i));
    if (m) return [MAKROS[m] ? [MAKROS[m]] : [], i + m.length];
  }
  const [k] = parse(s[i] ?? '', 0, null);
  return [k, i + 1];
}

function parse(s, i, stop) {
  const out = [];
  while (i < s.length) {
    if (stop && s.startsWith(stop, i)) return [out, i];
    if (s.startsWith('\\frac', i)) {
      const [z, j] = gruppe(s, i + 5);
      const [n, k] = gruppe(s, j);
      out.push({ t: 'bruch', z, n });
      i = k;
      continue;
    }
    if (s.startsWith('\\sqrt', i)) {
      const [k, j] = gruppe(s, i + 5);
      out.push({ t: 'wurzel', k });
      i = j;
      continue;
    }
    if (s.startsWith('\\text', i)) {
      const [k, j] = gruppe(s, i + 5);
      out.push(...k);
      i = j;
      continue;
    }
    if (s[i] === '\\') {
      const m = MAKRO_NAMEN.find((n) => s.startsWith(n, i));
      if (m) {
        if (MAKROS[m]) out.push(MAKROS[m]);
        i += m.length;
        continue;
      }
    }
    if (s[i] === '^' || s[i] === '_') {
      const [k, j] = gruppe(s, i + 1);
      out.push({ t: s[i] === '^' ? 'hoch' : 'tief', k });
      i = j;
      continue;
    }
    if (s.startsWith('[[', i)) {
      const [k, j] = parse(s, i + 2, ']]');
      out.push({ t: 'deko', art: 'doppelt', k });
      i = j + 2;
      continue;
    }
    if (s.startsWith('~~', i)) {
      const [k, j] = parse(s, i + 2, '~~');
      out.push({ t: 'deko', art: 'durch', k });
      i = j + 2;
      continue;
    }
    if (s.startsWith('**', i)) { i += 2; continue; }
    if (s.startsWith('->', i)) { out.push({ t: 'sym', name: 'pfeil' }); i += 2; continue; }
    if (s.startsWith('=>', i)) { out.push({ t: 'sym', name: 'doppelpfeil' }); i += 2; continue; }
    const ch = s[i];
    if (ch === '$' || ch === '{' || ch === '}') { i += 1; continue; }
    if (ch === ' ' || ch === '\t') out.push({ t: 'leer' });
    else if (ch === '"') {
      // gerade Anführungszeichen aus KI-Texten: deutsch unten auf, oben zu
      const auf = !out.length || out[out.length - 1].t === 'leer' || '([{'.includes(out[out.length - 1].c ?? '');
      out.push({ t: 'z', c: auf ? '„' : '“' });
    } else if (Array.isArray(ZEICHEN[ch])) out.push(...ZEICHEN[ch]);
    else if (ZEICHEN[ch]) out.push(ZEICHEN[ch]);
    else out.push({ t: 'z', c: ch });
    i += 1;
  }
  return [out, i];
}

export function parseInline(s) {
  return parse(s, 0, null)[0];
}

const NUMMER = /^(\(?[a-zA-Z0-9]{1,2}[).]|\d+\.)\s+/;

export function parseDocument(text) {
  const bloecke = [];
  for (const roh of String(text).replace(/\r/g, '').split('\n')) {
    const zeile = roh.replace(/\s+$/, '');
    if (!zeile.trim()) { bloecke.push({ typ: 'leer', knoten: [] }); continue; }
    let m;
    if ((m = zeile.match(/^##+\s+(.*)$/))) bloecke.push({ typ: 'untertitel', knoten: parseInline(m[1]) });
    else if ((m = zeile.match(/^#\s+(.*)$/))) bloecke.push({ typ: 'titel', knoten: parseInline(m[1]) });
    else if ((m = zeile.match(/^\s*[-*•]\s+(.*)$/))) bloecke.push({ typ: 'punkt', knoten: parseInline(m[1]) });
    else if ((m = zeile.match(NUMMER))) {
      bloecke.push({ typ: 'nummer', marke: parseInline(m[1]), knoten: parseInline(zeile.slice(m[0].length)) });
    } else bloecke.push({ typ: 'absatz', knoten: parseInline(zeile) });
  }
  while (bloecke.length && bloecke[bloecke.length - 1].typ === 'leer') bloecke.pop();
  return bloecke;
}

export function zeichenIn(bloecke) {
  const set = new Set();
  const lauf = (knoten) => {
    for (const n of knoten) {
      if (n.t === 'z') set.add(n.c);
      for (const key of ['k', 'z', 'n']) if (Array.isArray(n[key])) lauf(n[key]);
    }
  };
  for (const b of bloecke) { lauf(b.knoten); if (b.marke) lauf(b.marke); }
  return set;
}
