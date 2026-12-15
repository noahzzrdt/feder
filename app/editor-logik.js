// Zeichen-Editor: reine Funktionen ohne DOM. Getestet in test/editor-logik.test.js.
//
// Handschrift-Format wie in docs/entwurf.md: Einheit x-Höhe, Grundlinie y = 0, y wächst nach unten,
// x ab linkem Tintenrand, Striche als flache Punktfolgen [x, y, x, y, ...].

import { strichPfad } from '../engine/svg.js';

export const MAX_VARIANTEN = 10;
export const STANDARD_METRIK = { oberlaenge: 2.05, versal: 2, ziffer: 2.1, unterlaenge: 0.8, stift: 0.053 };

// Zeichenbrett in x-Höhen: Platz für Oberlängen bis -3 und Unterlängen bis 1.4
export const BRETT = { x0: -0.5, y0: -3, breite: 4.6, hoehe: 4.4 };

export const GRUPPEN = [
  { name: 'Kleinbuchstaben', zeichen: [...'abcdefghijklmnopqrstuvwxyz'] },
  { name: 'Großbuchstaben', zeichen: [...'ABCDEFGHIJKLMNOPQRSTUVWXYZ'] },
  { name: 'Ziffern', zeichen: [...'0123456789'] },
  { name: 'Umlaute und ß', zeichen: [...'äöüÄÖÜß'] },
  {
    name: 'Satz- und Rechenzeichen',
    zeichen: ['.', ',', ':', ';', '!', '?', "'", '"', '„', '“', '(', ')', '[', ']', '{', '}',
      '-', '+', '=', '<', '>', '≤', '≥', '≠', '≈', '±', '*', '/', '\\', '|', '√', '^', '_', '~',
      '%', '°', '€', '$', '§', '&', '#', '@', '`', 'µ'],
  },
  { name: 'Weitere', zeichen: [...'áéíóúñ¡¿αβΔ'] },
];

export function leereHandschrift() {
  return { name: 'Meine Handschrift', einheit: 'xh', metrik: { ...STANDARD_METRIK }, zeichen: {} };
}

// Feste Gruppen; Zeichen aus der Handschrift, die in keiner Gruppe stehen, kommen zu "Weitere"
export function gruppenFuer(schrift) {
  const bekannt = new Set(GRUPPEN.flatMap((g) => g.zeichen));
  const extra = Object.keys(schrift?.zeichen ?? {}).filter((c) => !bekannt.has(c)).sort();
  return GRUPPEN.map((g) => (g.name === 'Weitere' ? { ...g, zeichen: [...g.zeichen, ...extra] } : { ...g, zeichen: [...g.zeichen] }));
}

export function anzahlVarianten(schrift, zeichen) {
  return schrift?.zeichen?.[zeichen]?.length ?? 0;
}

export function fehlendeZeichen(schrift) {
  return GRUPPEN.flatMap((g) => g.zeichen).filter((c) => !anzahlVarianten(schrift, c));
}

// ------------------------------------------------------------ Striche

// Bildschirmpunkte (CSS-Pixel im Brett) zu x-Höhen
export function pxZuEinheiten(p, skala, brett = BRETT) {
  return p.map((v, i) => (i % 2 ? v / skala + brett.y0 : v / skala + brett.x0));
}

function abstandZurStrecke(px, py, ax, ay, bx, by) {
  const dx = bx - ax, dy = by - ay;
  const l2 = dx * dx + dy * dy;
  if (!l2) return Math.hypot(px - ax, py - ay);
  const t = Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / l2));
  return Math.hypot(px - (ax + t * dx), py - (ay + t * dy));
}

// Ramer-Douglas-Peucker auf einer flachen Punktfolge, Anfang und Ende bleiben
export function vereinfachen(p, eps) {
  const n = p.length / 2;
  if (n <= 2) return p.slice();
  const behalten = new Uint8Array(n);
  behalten[0] = behalten[n - 1] = 1;
  const stapel = [[0, n - 1]];
  while (stapel.length) {
    const [a, b] = stapel.pop();
    let max = 0, idx = -1;
    for (let i = a + 1; i < b; i++) {
      const d = abstandZurStrecke(p[2 * i], p[2 * i + 1], p[2 * a], p[2 * a + 1], p[2 * b], p[2 * b + 1]);
      if (d > max) { max = d; idx = i; }
    }
    if (idx >= 0 && max > eps) {
      behalten[idx] = 1;
      stapel.push([a, idx], [idx, b]);
    }
  }
  const out = [];
  for (let i = 0; i < n; i++) if (behalten[i]) out.push(p[2 * i], p[2 * i + 1]);
  return out;
}

const r3 = (v) => Math.round(v * 1000) / 1000 || 0;

// Gezeichnete Striche (in x-Höhen) zu einer Variante { b, s }:
// Tinte beginnt bei x = 0, b ist die Tintenbreite, Werte auf drei Stellen.
export function varianteBauen(striche, { eps = 0.004 } = {}) {
  const roh = striche.filter((p) => Array.isArray(p) && p.length >= 2);
  if (!roh.length) return null;
  let minX = Infinity;
  for (const p of roh) for (let i = 0; i < p.length; i += 2) minX = Math.min(minX, p[i]);
  let b = 0;
  const s = roh.map((p) => {
    const einfach = vereinfachen(p, eps);
    const q = [];
    for (let i = 0; i < einfach.length; i += 2) {
      const x = r3(einfach[i] - minX), y = r3(einfach[i + 1]);
      if (q.length && q[q.length - 2] === x && q[q.length - 1] === y) continue;
      q.push(x, y);
    }
    // ein Tippen ergibt einen Punkt: als winzigen Strich speichern, damit jede Ausgabe ihn zeichnet
    if (q.length === 2) q.push(r3(q[0] + 0.01), q[1]);
    for (let i = 0; i < q.length; i += 2) b = Math.max(b, q[i]);
    return q;
  });
  return { b: r3(b), s };
}

// ------------------------------------------------------------ Varianten

export function varianteHinzufuegen(schrift, zeichen, variante, { an, max = MAX_VARIANTEN } = {}) {
  if (!zeichen) throw new Error('Kein Zeichen gewählt.');
  if (!variante?.s?.length) throw new Error('Nichts gezeichnet.');
  const basis = schrift ?? leereHandschrift();
  const alt = basis.zeichen?.[zeichen] ?? [];
  if (alt.length >= max) throw new Error(`Höchstens ${max} Varianten pro Zeichen. Lösch erst eine.`);
  const neu = alt.slice();
  neu.splice(an == null ? neu.length : Math.max(0, Math.min(an, neu.length)), 0, variante);
  return { ...basis, zeichen: { ...basis.zeichen, [zeichen]: neu } };
}

// Ohne Varianten verschwindet das Zeichen ganz, damit die Vorschau es als fehlend meldet
export function varianteLoeschen(schrift, zeichen, index) {
  const alt = schrift?.zeichen?.[zeichen];
  if (!alt || index < 0 || index >= alt.length) return schrift;
  const zeichenNeu = { ...schrift.zeichen };
  const rest = alt.filter((_, i) => i !== index);
  if (rest.length) zeichenNeu[zeichen] = rest;
  else delete zeichenNeu[zeichen];
  return { ...schrift, zeichen: zeichenNeu };
}

// ------------------------------------------------------------ Vorschau als SVG

export function rahmen(varianten) {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const v of varianten) for (const p of v.s) for (let i = 0; i < p.length; i += 2) {
    x0 = Math.min(x0, p[i]); x1 = Math.max(x1, p[i]);
    y0 = Math.min(y0, p[i + 1]); y1 = Math.max(y1, p[i + 1]);
  }
  return x0 === Infinity ? null : { x0, y0, x1, y1 };
}

const pfade = (v, dx) => v.s
  .map((p) => `<path d="${strichPfad(dx ? p.map((w, i) => (i % 2 ? w : w + dx)) : p)}"/>`)
  .join('');

// Alle Varianten nebeneinander wie eine Schreibprobe. Höhe fest von Oberlänge bis Unterlänge,
// damit kleine und große Zeichen im Raster vergleichbar bleiben.
export function streifenSvg(varianten, { luecke = 0.45, oben = -2.3, unten = 1 } = {}) {
  if (!varianten?.length) return '';
  const r = rahmen(varianten);
  const y0 = Math.min(oben, r.y0 - 0.1), y1 = Math.max(unten, r.y1 + 0.1);
  let x = 0;
  const teile = [];
  for (const v of varianten) {
    teile.push(pfade(v, x));
    x += Math.max(v.b, 0.05) + luecke;
  }
  const breite = x - luecke;
  return `<svg viewBox="${r3(-0.15)} ${r3(y0)} ${r3(breite + 0.3)} ${r3(y1 - y0)}" aria-hidden="true">`
    + `<g class="tinte">${teile.join('')}</g></svg>`;
}

export function varianteSvg(v, { oben = -2.3, unten = 1 } = {}) {
  const r = rahmen([v]) ?? { y0: oben, y1: unten };
  const y0 = Math.min(oben, r.y0 - 0.1), y1 = Math.max(unten, r.y1 + 0.1);
  return `<svg viewBox="${r3(-0.25)} ${r3(y0)} ${r3(Math.max(v.b, 0.4) + 0.5)} ${r3(y1 - y0)}" aria-hidden="true">`
    + `<g class="tinte">${pfade(v, 0)}</g></svg>`;
}
