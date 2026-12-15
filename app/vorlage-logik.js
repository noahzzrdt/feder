// Vorlage zum Ausfüllen: reine Funktionen ohne DOM. Getestet in test/vorlage-logik.test.js.
//
// Wer Feder neu nutzt, schreibt jedes Zeichen in bis zu drei Kästchen. Jedes Kästchen wird
// genau eine Variante, nichts muss zerlegt werden. Der Entwurf hält die Striche je Kästchen
// in x-Höhen, so wie sie im Kästchen stehen; erst beim Übernehmen entsteht die Handschrift.

import { leereHandschrift, varianteBauen, vereinfachen } from './editor-logik.js';
import { setzen } from '../engine/layout.js';
import { strichPfad } from '../engine/svg.js';

export const KAESTCHEN_PRO_ZEICHEN = 3;
// Ausschnitt eines Kästchens in x-Höhen: Oberlänge bis Unterlänge mit etwas Luft
export const KAESTCHEN_RAHMEN = { x0: -0.35, y0: -2.55, breite: 2.9, hoehe: 3.7 };

export const BOEGEN = [
  {
    name: 'Kleinbuchstaben', pflicht: true, zeichen: [...'abcdefghijklmnopqrstuvwxyz'],
    hinweis: 'Schreib so, wie du sonst schreibst. Kleinbuchstaben sitzen auf der Grundlinie und reichen bis zur x-Höhe, b, d, h, k, l und t nach oben, g, j, p, q und y nach unten.',
  },
  {
    name: 'Großbuchstaben', pflicht: true, zeichen: [...'ABCDEFGHIJKLMNOPQRSTUVWXYZ'],
    hinweis: 'Großbuchstaben reichen von der Grundlinie bis zur oberen gestrichelten Linie.',
  },
  {
    name: 'Ziffern, Umlaute und ß', pflicht: true, zeichen: [...'0123456789äöüÄÖÜß'],
    hinweis: 'Ziffern so hoch wie Großbuchstaben. Bei ä, ö und ü gehören die Punkte ins selbe Kästchen.',
  },
  {
    name: 'Satzzeichen', pflicht: true, zeichen: ['.', ',', ':', ';', '!', '?', '-', '(', ')', '„', '“', "'"],
    hinweis: 'Satzzeichen an die Stelle, an der sie im Text stehen: Punkt und Komma auf die Grundlinie, Anführungszeichen unten auf und oben zu.',
  },
  {
    name: 'Rechen- und Sonderzeichen', pflicht: false,
    zeichen: ['+', '=', '<', '>', '≤', '≥', '≠', '≈', '±', '*', '/', '%', '°', '€', '$', '§', '&', '#', '@',
      '[', ']', '{', '}', '\\', '|', '√', '^', '_', '~', '`', '"', 'µ'],
    hinweis: 'Freiwillig. Lohnt sich für Mathe und Sonderfälle. Was hier fehlt, kannst du später unter Zeichen nachtragen.',
  },
];

export const PFLICHT = BOEGEN.filter((b) => b.pflicht).flatMap((b) => b.zeichen);

export function leererEntwurf() {
  return { kaestchen: {} };
}

const r3 = (v) => Math.round(v * 1000) / 1000 || 0;

// Strich für den Entwurf: Punkte auf einer Geraden raus, drei Stellen, Lage im Kästchen bleibt
export function strichAufbereiten(p) {
  return vereinfachen(p, 0.004).map(r3);
}

export function kaestchenVon(entwurf, zeichen, k) {
  return entwurf?.kaestchen?.[zeichen]?.[k] ?? [];
}

export function kaestchenSetzen(entwurf, zeichen, k, striche) {
  const basis = entwurf?.kaestchen ? entwurf : leererEntwurf();
  const alt = basis.kaestchen[zeichen] ?? [];
  const neu = Array.from({ length: Math.max(alt.length, k + 1) }, (_, i) => alt[i] ?? null);
  const gefuellt = (striche ?? []).filter((p) => p.length >= 2);
  neu[k] = gefuellt.length ? gefuellt.map(strichAufbereiten) : null;
  while (neu.length && !neu[neu.length - 1]) neu.pop();
  const kaestchen = { ...basis.kaestchen };
  if (neu.length) kaestchen[zeichen] = neu;
  else delete kaestchen[zeichen];
  return { ...basis, kaestchen };
}

export function istAusgefuellt(entwurf, zeichen) {
  return (entwurf?.kaestchen?.[zeichen] ?? []).some((s) => s?.length);
}

export function fortschritt(entwurf) {
  const fehlend = PFLICHT.filter((c) => !istAusgefuellt(entwurf, c));
  const alle = BOEGEN.flatMap((b) => b.zeichen);
  return {
    fertig: PFLICHT.length - fehlend.length,
    gesamt: PFLICHT.length,
    fehlend,
    zeichen: alle.filter((c) => istAusgefuellt(entwurf, c)).length,
  };
}

export function entwurfIstLeer(entwurf) {
  return !Object.keys(entwurf?.kaestchen ?? {}).length;
}

// Seiten: jeder Bogen für sich, so viele Zeichen pro Seite, wie auf den Bildschirm passen
export function seitenAufteilen(proSeite) {
  const n = Math.max(1, Math.floor(proSeite) || 1);
  const seiten = [];
  BOEGEN.forEach((bogen, b) => {
    for (let i = 0; i < bogen.zeichen.length; i += n) {
      seiten.push({ bogen: b, zeichen: bogen.zeichen.slice(i, i + n) });
    }
  });
  return seiten;
}

export function handschriftAusEntwurf(entwurf, name = 'Meine Handschrift') {
  const schrift = { ...leereHandschrift(), name: String(name).trim() || 'Meine Handschrift' };
  const reihenfolge = [...BOEGEN.flatMap((b) => b.zeichen), ...Object.keys(entwurf?.kaestchen ?? {})];
  for (const c of new Set(reihenfolge)) {
    const varianten = (entwurf?.kaestchen?.[c] ?? []).filter((s) => s?.length).map((s) => varianteBauen(s)).filter(Boolean);
    if (varianten.length) schrift.zeichen[c] = varianten;
  }
  return schrift;
}

// Probesatz in der neuen Handschrift, auf die Tinte zugeschnitten
export function probeSvg(schrift, text) {
  const { seiten, fehlend } = setzen(text, schrift, { papier: 'blanko', seed: 'probe', rand: false, maxSeiten: 1 });
  const striche = seiten[0].striche;
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const s of striche) for (let i = 0; i < s.p.length; i += 2) {
    x0 = Math.min(x0, s.p[i]); x1 = Math.max(x1, s.p[i]);
    y0 = Math.min(y0, s.p[i + 1]); y1 = Math.max(y1, s.p[i + 1]);
  }
  if (x0 === Infinity) return { svg: '', fehlend };
  const pad = 8;
  const pfade = striche.map((s) => `<path d="${strichPfad(s.p)}" stroke="${s.f}" stroke-width="${r3(s.w * 1.2)}" fill="none" stroke-linecap="round" stroke-linejoin="round"/>`).join('');
  const svg = `<svg viewBox="${r3(x0 - pad)} ${r3(y0 - pad)} ${r3(x1 - x0 + 2 * pad)} ${r3(y1 - y0 + 2 * pad)}" role="img" aria-label="Probesatz">${pfade}</svg>`;
  return { svg, fehlend };
}
