// Papiergeometrie auf A4, alle Werte in PDF-Punkten (1 mm = 72/25.4 pt).

export const MM = 72 / 25.4;
export const A4 = { w: 595.28, h: 841.89 };

// Werte in mm, gemessen an Noahs Heftseiten (assets/beispiele im Skill studienzeit-woche).
// Auf Karo schreibt er Mathe groß: Ziffern fast ein Kästchen hoch, eine Zeile pro Kästchen.
const PAPIERE = {
  liniert: { abstand: 7.5, versal: 2.5, oben: 28, links: 18, linien: 'quer', lift: 0.03 },
  kariert: { abstand: 5, versal: 3.8, oben: 20, links: 20, linien: 'karo', lift: 0.08 },
  gepunktet: { abstand: 5, versal: 3.8, oben: 20, links: 20, linien: 'punkte', lift: 0.08 },
  blanko: { abstand: 7.5, versal: 2.5, oben: 28, links: 18, linien: 'keine', lift: 0.03 },
};

export const PAPIER_TYPEN = Object.keys(PAPIERE);

export function papierGeometrie(typ = 'liniert', { rand = true } = {}) {
  const p = PAPIERE[typ];
  if (!p) throw new Error(`Unbekanntes Papier: ${typ}`);
  return {
    typ,
    w: A4.w,
    h: A4.h,
    abstand: p.abstand * MM,
    versal: p.versal * MM,
    oben: p.oben * MM,
    links: p.links * MM,
    rechts: A4.w - 14 * MM,
    unten: A4.h - 14 * MM,
    lift: p.lift,
    linien: p.linien,
    rand: rand && typ === 'liniert' ? (p.links - 2.5) * MM : null,
  };
}

/** Linien und Punkte des Papiers: { linien: [[x1,y1,x2,y2]], punkte: [[x,y]], rand: x | null } */
export function papierLinien(geo) {
  const linien = [];
  const punkte = [];
  const a = geo.abstand;
  if (geo.linien === 'quer') {
    for (let y = geo.oben; y < geo.h - 12 * MM; y += a) linien.push([0, y, geo.w, y]);
  } else if (geo.linien === 'karo') {
    for (let x = 0; x <= geo.w; x += a) linien.push([x, 0, x, geo.h]);
    for (let y = 0; y <= geo.h; y += a) linien.push([0, y, geo.w, y]);
  } else if (geo.linien === 'punkte') {
    for (let x = a; x < geo.w; x += a) for (let y = a; y < geo.h; y += a) punkte.push([x, y]);
  }
  return { linien, punkte, rand: geo.rand };
}
