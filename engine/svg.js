// Seite als SVG. Striche werden über Mittelpunkte mit Quadratkurven geglättet.

import { papierLinien } from './paper.js';

const LINIE = { quer: '#c4d0e2', karo: '#d6dbe4', punkte: '#b9c2d0' };
const RAND = '#e07a7a';

const r = (v) => Math.round(v * 100) / 100;

export function strichPfad(p) {
  const n = p.length / 2;
  if (n === 1) return `M${r(p[0])} ${r(p[1])}l0.01 0`;
  if (n === 2) return `M${r(p[0])} ${r(p[1])}L${r(p[2])} ${r(p[3])}`;
  let d = `M${r(p[0])} ${r(p[1])}`;
  for (let i = 2; i < p.length - 2; i += 2) {
    const mx = (p[i] + p[i + 2]) / 2;
    const my = (p[i + 1] + p[i + 3]) / 2;
    d += `Q${r(p[i])} ${r(p[i + 1])} ${r(mx)} ${r(my)}`;
  }
  d += `L${r(p[p.length - 2])} ${r(p[p.length - 1])}`;
  return d;
}

export function seiteAlsSvg(seite, { papier = true } = {}) {
  const { geo } = seite;
  const teile = [
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${geo.w} ${geo.h}" width="210mm" height="297mm">`,
    `<rect width="${geo.w}" height="${geo.h}" fill="#fff"/>`,
  ];
  if (papier) {
    const { linien, punkte, rand } = papierLinien(geo);
    const farbe = LINIE[geo.linien] ?? '#ccc';
    for (const [x1, y1, x2, y2] of linien) {
      teile.push(`<path d="M${r(x1)} ${r(y1)}L${r(x2)} ${r(y2)}" stroke="${farbe}" stroke-width="0.5" fill="none"/>`);
    }
    for (const [x, y] of punkte) {
      teile.push(`<path d="M${r(x)} ${r(y)}l0.01 0" stroke="${farbe}" stroke-width="1.1" stroke-linecap="round"/>`);
    }
    if (rand != null) {
      teile.push(`<path d="M${r(rand)} 0L${r(rand)} ${geo.h}" stroke="${RAND}" stroke-width="0.6" fill="none"/>`);
    }
  }
  for (const s of seite.striche) {
    teile.push(`<path d="${strichPfad(s.p)}" stroke="${s.f}" stroke-width="${r(s.w)}" fill="none" stroke-linecap="round" stroke-linejoin="round"/>`);
  }
  teile.push('</svg>');
  return teile.join('\n');
}
