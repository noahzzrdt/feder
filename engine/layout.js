// Setzt Text in Noahs Handschrift auf A4-Seiten.
// Ergebnis: Striche als Punktfolgen in PDF-Punkten, daraus werden SVG, PDF und .goodnotes.
//
// Zufallsmodell nach handclone (siehe docs/entwurf.md):
//   Variante nie zweimal hintereinander gleich, Gaußrauschen pro Glyphe,
//   Grundlinie als gedämpfter Zufallsweg, Zeilenanfang und Zeilenlänge leicht variabel.

import { makeRng } from './rng.js';
import { parseDocument, zeichenIn } from './markup.js';
import { papierGeometrie, MM } from './paper.js';

export const FARBEN = { schwarz: '#16161a', dunkelblau: '#1d3a8a', rot: '#c0262d' };
const ERSATZ_FARBE = '#e8833a';

const STANDARD = {
  papier: 'liniert',
  farbe: 'schwarz',
  seed: '1',
  dicke: 1,          // Faktor auf 0.3 mm Strichbreite
  groesse: 1,        // Faktor auf die Versalhöhe des Papiers
  neigung: 0.12,     // tan der Rechtsneigung
  breite: 0.86,      // Stauchung, Noah schreibt im Alltag schmaler als in der Vorlage
  abstand: 0.16,     // Lücke zwischen Buchstaben in x-Höhen
  natuerlich: true,
  maxSeiten: 12,
  rand: true,
};

// ------------------------------------------------------------ Atome
// Atom: { w, asc, desc, s: [{ p: [x,y,...], w?: Faktor, ersatz?: true }], leer?: bool }
// Koordinaten relativ: x ab 0, Grundlinie y = 0, y nach unten, in pt.

function box(s, w) {
  let asc = 0, desc = 0;
  for (const st of s) for (let i = 1; i < st.p.length; i += 2) {
    asc = Math.max(asc, -st.p[i]);
    desc = Math.max(desc, st.p[i]);
  }
  return { w, asc, desc, s };
}

function verschieben(s, dx, dy) {
  return s.map((st) => ({ ...st, p: st.p.map((v, i) => (i % 2 ? v + dy : v + dx)) }));
}

function reihe(atome) {
  let x = 0;
  const s = [];
  for (const a of atome) {
    s.push(...verschieben(a.s, x, 0));
    x += a.w;
  }
  return box(s, x);
}

class Setzer {
  constructor(schrift, o, geo, rng) {
    this.schrift = schrift;
    this.o = o;
    this.geo = geo;
    this.rng = rng;
    this.xh = (geo.versal * o.groesse) / (schrift.metrik.versal || 2);
    this.letzte = new Map();
  }

  g(sigma) {
    return this.o.natuerlich ? this.rng.gauss(sigma) : 0;
  }

  // ein Punkt mit leichtem Zittern, für selbst gezeichnete Symbole
  zitter(pts, k) {
    const e = 0.03 * this.xh * k;
    return pts.flatMap(([x, y]) => [x * this.xh * k + this.g(e), y * this.xh * k + this.g(e)]);
  }

  glyphe(ch, k) {
    const varianten = this.schrift.zeichen[ch];
    if (!varianten || !varianten.length) return this.ersatz(k);
    let idx = 0;
    if (varianten.length > 1) {
      const letzte = this.letzte.get(ch);
      do idx = Math.floor((this.o.natuerlich ? this.rng.next() : 0) * varianten.length);
      while (this.o.natuerlich && idx === letzte);
    }
    this.letzte.set(ch, idx);
    const v = varianten[idx];
    const sk = this.xh * k * (1 + this.g(0.025));
    const neig = this.o.neigung + this.g(0.025);
    const dx = this.g(0.03) * this.xh * k;
    const dy = this.g(0.035) * this.xh * k;
    const b = this.o.breite;
    const s = v.s.map((roh) => {
      const p = new Array(roh.length);
      for (let i = 0; i < roh.length; i += 2) {
        const gx = roh[i], gy = roh[i + 1];
        p[i] = (gx * b - gy * neig) * sk + dx;
        p[i + 1] = gy * sk + dy;
      }
      return { p };
    });
    return box(s, v.b * b * sk + this.o.abstand * this.xh * k + this.stift());
  }

  ersatz(k) {
    const p = this.zitter([[0.05, 0], [0.05, -1.1], [0.75, -1.1], [0.75, 0], [0.05, 0]], k);
    return box([{ p, ersatz: true }], 0.95 * this.xh * k);
  }

  leer(k, schmal = false) {
    const w = (schmal ? 0.35 : 0.95 + this.g(0.12)) * this.xh * k;
    return { w: Math.max(0.3 * this.xh * k, w), asc: 0, desc: 0, s: [], leer: true };
  }

  symbol(name, k) {
    const Z = (pts, w = 1) => ({ p: this.zitter(pts, k), w });
    const x = this.xh * k;
    switch (name) {
      case 'punkt': return box([Z([[0.25, -0.5], [0.29, -0.53]], 2.2)], 0.9 * x);
      case 'mal': return box([Z([[0.3, -0.5], [0.33, -0.53]], 2.2)], 0.65 * x);
      case 'pfeil': return box([Z([[0.1, -0.5], [1.7, -0.52]]), Z([[1.35, -0.8], [1.72, -0.52], [1.35, -0.22]])], 2.0 * x);
      case 'doppelpfeil':
        return box([Z([[0.1, -0.36], [1.6, -0.37]]), Z([[0.1, -0.66], [1.6, -0.67]]),
          Z([[1.3, -0.95], [1.78, -0.52], [1.3, -0.08]])], 2.05 * x);
      case 'pi': return box([Z([[0, -0.95], [1.15, -1.02]]), Z([[0.35, -0.98], [0.3, 0]]), Z([[0.8, -1.0], [0.88, -0.05], [1.0, 0]])], 1.35 * x);
      case 'unendlich': {
        const pts = [];
        for (let i = 0; i <= 32; i++) {
          const t = (i / 32) * 2 * Math.PI;
          const d = 1 + Math.sin(t) ** 2;
          pts.push([0.85 + (0.8 * Math.cos(t)) / d, -0.5 + (0.8 * Math.sin(t) * Math.cos(t)) / d]);
        }
        return box([Z(pts)], 1.9 * x);
      }
      case 'integral': {
        const pts = [];
        for (let i = 0; i <= 12; i++) {
          const t = i / 12;
          pts.push([0.75 - 0.5 * t + 0.25 * Math.sin(t * Math.PI) * (t < 0.5 ? -1 : 1) * 0.4, -2.3 + 3.1 * t]);
        }
        pts.unshift([0.95, -2.2]);
        pts.push([0.05, 0.85]);
        return box([Z(pts)], 0.95 * x);
      }
      default: return this.ersatz(k);
    }
  }

  // Knoten zu Atomen. Hoch, tief, Bruch, Wurzel und Deko werden je ein Atom.
  atome(knoten, k) {
    const out = [];
    for (const n of knoten) {
      if (n.t === 'z') out.push(this.glyphe(n.c, k));
      else if (n.t === 'leer') out.push(this.leer(k, n.schmal));
      else if (n.t === 'sym') out.push(this.symbol(n.name, k));
      else if (n.t === 'hoch' || n.t === 'tief') {
        const r = reihe(this.atome(n.k, k * 0.62));
        const dy = n.t === 'hoch' ? -0.95 * this.xh * k : 0.35 * this.xh * k;
        out.push(box(verschieben(r.s, 0.05 * this.xh * k, dy), r.w + 0.1 * this.xh * k));
      } else if (n.t === 'bruch') {
        const z = reihe(this.atome(n.z, k * 0.8));
        const nn = reihe(this.atome(n.n, k * 0.8));
        const x = this.xh * k;
        const w = Math.max(z.w, nn.w) + 0.4 * x;
        const bar = -0.5 * x;
        const s = [
          ...verschieben(z.s, (w - z.w) / 2, bar - 0.3 * x - z.desc),
          ...verschieben(nn.s, (w - nn.w) / 2, bar + 0.35 * x + nn.asc),
          { p: this.zitter([[0.05, -0.5], [w / x - 0.05, -0.52]], k) },
        ];
        out.push(box(s, w + 0.15 * x));
      } else if (n.t === 'wurzel') {
        const r = reihe(this.atome(n.k, k));
        const x = this.xh * k;
        const top = -(Math.max(r.asc, x) + 0.3 * x) / x;
        const start = 0.85;
        const s = [
          ...verschieben(r.s, start * x, 0),
          { p: this.zitter([[0, -0.45], [0.2, -0.55], [0.45, 0.05], [0.75, top], [start + r.w / x, top + 0.02]], k) },
        ];
        out.push(box(s, start * x + r.w + 0.2 * x));
      } else if (n.t === 'deko') {
        const r = reihe(this.atome(n.k, k));
        const x = this.xh * k;
        const L = r.w / x;
        const linien = n.art === 'doppelt'
          ? [this.zitter([[-0.05, 0.45], [L, 0.42 + this.g(0.05)]], k), this.zitter([[0, 0.72], [L + 0.05, 0.7 + this.g(0.05)]], k)]
          // Durchstreichen quer durch die Mitte des Worts, leicht ansteigend wie von Hand
          : [this.zitter([[-0.1, -0.3 * (r.asc / x) + this.g(0.08)], [L + 0.05, -0.7 * (r.asc / x) + this.g(0.08)]], k)];
        out.push(box([...r.s, ...linien.map((p) => ({ p }))], r.w));
      }
    }
    return out;
  }

  stift() {
    return 0.3 * MM * this.o.dicke;
  }
}

// ------------------------------------------------------------ Seiten

export function setzen(text, schrift, opt = {}) {
  const o = { ...STANDARD, ...opt };
  const geo = papierGeometrie(o.papier, { rand: o.rand });
  const farbe = FARBEN[o.farbe] ?? o.farbe;
  const rng = makeRng(`${o.seed}:${text}`);
  const S = new Setzer(schrift, o, geo, rng);
  const xh = S.xh;
  const bloecke = parseDocument(text);
  const fehlend = [...zeichenIn(bloecke)].filter((c) => !schrift.zeichen[c]);

  const seiten = [];
  let zeile = 0;
  const neueSeite = () => {
    if (seiten.length >= o.maxSeiten) {
      throw new Error(`Der Text passt nicht auf ${o.maxSeiten} Seite${o.maxSeiten === 1 ? '' : 'n'}. Kürzen oder kleiner schreiben.`);
    }
    seiten.push({ papier: o.papier, geo, striche: [] });
    zeile = 0;
  };
  neueSeite();

  const grundlinie = (z) => geo.oben + (z + 1) * geo.abstand - geo.lift * geo.abstand;
  const nehmen = (asc, desc) => {
    const a = geo.abstand;
    // Extra Zeilen nur, wenn Hochzahlen, Brüche oder Unterlängen sonst in die Nachbarzeile ragen
    const hoch = Math.max(0, Math.ceil((asc - Math.max(1.15 * a, 1.3 * geo.versal * o.groesse)) / a));
    const tief = Math.max(0, Math.ceil((desc - 0.55 * a) / a));
    const n = 1 + hoch + tief;
    if (grundlinie(zeile + n - 1) + desc > geo.unten) neueSeite();
    const base = grundlinie(zeile + hoch);
    zeile += n;
    return base;
  };

  const zeichnen = (atome, x0, base) => {
    const seite = seiten[seiten.length - 1];
    const neigungZeile = o.natuerlich ? rng.gauss(0.004) : 0;
    let walk = 0, v = 0;
    const offset = o.natuerlich ? rng.gauss(0.05 * xh) : 0;
    let x = x0;
    for (const a of atome) {
      if (o.natuerlich) {
        v = 0.92 * v + rng.gauss(0.012 * xh);
        walk = Math.max(-0.15 * xh, Math.min(0.15 * xh, walk + v));
      }
      const dy = offset + walk + (x - x0) * neigungZeile;
      for (const st of a.s) {
        const p = st.p.map((val, i) => Math.round((i % 2 ? val + base + dy : val + x) * 100) / 100);
        const strich = { p, w: S.stift() * (st.w ?? 1), f: st.ersatz ? ERSATZ_FARBE : farbe };
        if (st.ersatz) strich.ersatz = true;
        seite.striche.push(strich);
      }
      x += a.w;
    }
  };

  const absatz = (atome, einzug = 0, haengend = 0, vorne = []) => {
    // Wörter: Folgen von Atomen zwischen Leerzeichen
    const woerter = [];
    let wort = [];
    for (const a of atome) {
      if (a.leer) {
        if (wort.length) woerter.push(wort);
        woerter.push([a]);
        wort = [];
      } else wort.push(a);
    }
    if (wort.length) woerter.push(wort);

    const breite = geo.rechts - geo.links - einzug;
    const zeilen = [[...vorne]];
    let cur = vorne.reduce((s, a) => s + a.w, 0);
    let limit = breite * (o.natuerlich ? rng.range(0.9, 1) : 1);
    const umbruch = () => {
      zeilen.push([]);
      cur = 0;
      limit = (breite - haengend) * (o.natuerlich ? rng.range(0.9, 1) : 1);
    };
    for (const w of woerter) {
      const ww = w.reduce((s, a) => s + a.w, 0);
      const istLeer = w.length === 1 && w[0].leer;
      if (istLeer) {
        if (zeilen[zeilen.length - 1].length) { zeilen[zeilen.length - 1].push(w[0]); cur += ww; }
        continue;
      }
      if (cur + ww > limit && zeilen[zeilen.length - 1].some((a) => !a.leer)) umbruch();
      if (ww > limit) {
        // Wort länger als die Zeile: zeichenweise zerteilen
        for (const a of w) {
          if (cur + a.w > (zeilen.length > 1 ? breite - haengend : breite) && zeilen[zeilen.length - 1].length) umbruch();
          zeilen[zeilen.length - 1].push(a);
          cur += a.w;
        }
        continue;
      }
      zeilen[zeilen.length - 1].push(...w);
      cur += ww;
    }
    zeilen.forEach((atomeZeile, i) => {
      while (atomeZeile.length && atomeZeile[atomeZeile.length - 1].leer) atomeZeile.pop();
      const asc = Math.max(geo.versal * o.groesse, ...atomeZeile.map((a) => a.asc));
      const desc = Math.max(0, ...atomeZeile.map((a) => a.desc));
      const base = nehmen(asc, desc);
      const start = geo.links + einzug + (i ? haengend : 0) + Math.max(-0.2 * xh, o.natuerlich ? rng.gauss(0.25 * xh) : 0);
      zeichnen(atomeZeile, start, base);
    });
  };

  for (const b of bloecke) {
    if (b.typ === 'leer') { zeile += 1; continue; }
    const k = b.typ === 'titel' ? 1.2 : b.typ === 'untertitel' ? 1.05 : 1;
    const atome = S.atome(b.knoten, k);
    if (b.typ === 'punkt') {
      const vorne = [S.symbol('punkt', 1)];
      absatz(atome, 0.1 * xh, vorne[0].w, vorne);
    } else if (b.typ === 'nummer') {
      const vorne = [...S.atome(b.marke, 1), S.leer(1, true)];
      absatz(atome, 0, vorne.reduce((s, a) => s + a.w, 0), vorne);
    } else {
      absatz(atome);
    }
  }
  return { seiten, fehlend };
}
