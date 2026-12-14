// Seiten als Vektor-PDF. Eigener kleiner Schreiber, damit die Engine ohne Abhängigkeiten
// auch im Browser läuft. Striche als Linienzüge mit runden Enden.

import { papierLinien } from './paper.js';

const hexRgb = (hex) => {
  const h = hex.replace('#', '');
  return [0, 2, 4].map((i) => (parseInt(h.slice(i, i + 2), 16) / 255).toFixed(3)).join(' ');
};
const f = (v) => (Math.round(v * 100) / 100).toString();

function inhalt(seite, papier) {
  const { geo } = seite;
  const H = geo.h;
  const out = ['1 J 1 j'];
  if (papier) {
    const { linien, punkte, rand } = papierLinien(geo);
    const farbe = { quer: '#c4d0e2', karo: '#d6dbe4', punkte: '#b9c2d0' }[geo.linien] ?? '#cccccc';
    if (linien.length) {
      out.push(`${hexRgb(farbe)} RG 0.5 w`);
      for (const [x1, y1, x2, y2] of linien) out.push(`${f(x1)} ${f(H - y1)} m ${f(x2)} ${f(H - y2)} l S`);
    }
    if (punkte.length) {
      out.push(`${hexRgb(farbe)} RG 1.1 w`);
      for (const [x, y] of punkte) out.push(`${f(x)} ${f(H - y)} m ${f(x + 0.01)} ${f(H - y)} l S`);
    }
    if (rand != null) out.push(`${hexRgb('#e07a7a')} RG 0.6 w ${f(rand)} 0 m ${f(rand)} ${f(H)} l S`);
  }
  let farbeAlt = null, breiteAlt = null;
  for (const s of seite.striche) {
    if (s.f !== farbeAlt) { out.push(`${hexRgb(s.f)} RG`); farbeAlt = s.f; }
    if (s.w !== breiteAlt) { out.push(`${f(s.w)} w`); breiteAlt = s.w; }
    const p = s.p;
    let cmd = `${f(p[0])} ${f(H - p[1])} m`;
    if (p.length === 2) cmd += ` ${f(p[0] + 0.01)} ${f(H - p[1])} l`;
    for (let i = 2; i < p.length; i += 2) cmd += ` ${f(p[i])} ${f(H - p[i + 1])} l`;
    out.push(cmd + ' S');
  }
  return out.join('\n');
}

export function seitenAlsPdf(seiten, { papier = true } = {}) {
  const enc = new TextEncoder();
  const objekte = [];  // Inhalt jedes Objekts als String, Nummer = Index + 1
  const n = seiten.length;
  // 1 Katalog, 2 Seitenbaum, dann je Seite: Seite, Inhalt
  objekte.push('<< /Type /Catalog /Pages 2 0 R >>');
  const kids = seiten.map((_, i) => `${3 + 2 * i} 0 R`).join(' ');
  objekte.push(`<< /Type /Pages /Kids [${kids}] /Count ${n} >>`);
  seiten.forEach((seite, i) => {
    const { w, h } = seite.geo;
    const stream = inhalt(seite, papier);
    objekte.push(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${w} ${h}] /Contents ${4 + 2 * i} 0 R /Resources << >> >>`);
    objekte.push(`<< /Length ${enc.encode(stream).length} >>\nstream\n${stream}\nendstream`);
  });
  let pdf = '%PDF-1.7\n';
  const offsets = [];
  for (let i = 0; i < objekte.length; i++) {
    offsets.push(enc.encode(pdf).length);
    pdf += `${i + 1} 0 obj\n${objekte[i]}\nendobj\n`;
  }
  const xref = enc.encode(pdf).length;
  pdf += `xref\n0 ${objekte.length + 1}\n0000000000 65535 f \n`;
  for (const o of offsets) pdf += `${String(o).padStart(10, '0')} 00000 n \n`;
  pdf += `trailer\n<< /Size ${objekte.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  return enc.encode(pdf);
}
