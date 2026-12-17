// Zeichenfläche für Apple Pencil, Finger und Maus über Pointer Events.
// Zeigt Hilfslinien, auf Wunsch eine blasse Vorlage, und hält die Striche in x-Höhen.
// Genutzt vom Zeichen-Editor (ein großes Brett) und von der Vorlage (viele kleine Kästchen).

import { BRETT, STANDARD_METRIK, pxZuEinheiten } from './editor-logik.js';

// Nach dem ersten Pencil-Strich zählen Finger auf Zeichenflächen nicht mehr (Handballen)
let stiftGesehen = false;
const RADIERER_PX = 11;

// Farben kommen aus dem Stylesheet (--brett-*), damit der Dunkelmodus auch auf dem Brett gilt.
// Wechselt das Gerät zwischen hell und dunkel, zeichnen sich alle offenen Bretter neu.
const lebendeBretter = new Set();
const dunkel = typeof matchMedia === 'function' ? matchMedia('(prefers-color-scheme: dark)') : null;
dunkel?.addEventListener?.('change', () => {
  for (const b of lebendeBretter) {
    if (b.verbunden()) b.planen();
    else lebendeBretter.delete(b);
  }
});

export function zeichenbrett(leinwand, {
  rahmen = BRETT,
  metrik = () => STANDARD_METRIK,
  beschriften = true,
  dicke = 0.05,
  nachStrich = () => {},
} = {}) {
  const ctx = leinwand.getContext('2d');
  let striche = [];
  let vorlage = null;
  let aktiv = null;
  let aktivArt = null;
  let rect = null;
  let modus = 'schreiben';   // oder 'radieren': berührte Striche verschwinden ganz
  let radiert = false;
  let radierer = null;       // Lage des Radiergummis in Einheiten, für den Kreis

  let geplant = false;
  let t = { skala: 100, ox: 0, oy: 0 };
  let flaeche = { w: 0, h: 0 };

  const sx = (x) => (x - rahmen.x0) * t.skala + t.ox;
  const sy = (y) => (y - rahmen.y0) * t.skala + t.oy;

  function groesseAnpassen() {
    const r = leinwand.getBoundingClientRect();
    if (!r.width || !r.height) return;
    const dpr = window.devicePixelRatio || 1;
    leinwand.width = Math.round(r.width * dpr);
    leinwand.height = Math.round(r.height * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    flaeche = { w: r.width, h: r.height };
    const skala = Math.min(r.width / rahmen.breite, r.height / rahmen.hoehe);
    t = { skala, ox: (r.width - rahmen.breite * skala) / 2, oy: (r.height - rahmen.hoehe * skala) / 2 };
    zeichnen();
  }

  function linie(y, text, { farbe, breite = 1, strich = [] }) {
    const py = Math.round(sy(y)) + 0.5;
    ctx.save();
    ctx.strokeStyle = farbe;
    ctx.lineWidth = breite;
    ctx.setLineDash(strich);
    ctx.beginPath();
    ctx.moveTo(0, py);
    ctx.lineTo(flaeche.w, py);
    ctx.stroke();
    if (beschriften) {
      ctx.fillStyle = farbe;
      ctx.font = '500 11px -apple-system, BlinkMacSystemFont, sans-serif';
      ctx.fillText(text, 10, py - 5);
    }
    ctx.restore();
  }

  function strichZeichnen(p, dx = 0) {
    const n = p.length / 2;
    if (!n) return;
    ctx.beginPath();
    ctx.moveTo(sx(p[0] + dx), sy(p[1]));
    if (n === 1) ctx.lineTo(sx(p[0] + dx) + 0.01, sy(p[1]));
    for (let i = 2; i < p.length - 2; i += 2) {
      const mx = (p[i] + p[i + 2]) / 2, my = (p[i + 1] + p[i + 3]) / 2;
      ctx.quadraticCurveTo(sx(p[i] + dx), sy(p[i + 1]), sx(mx + dx), sy(my));
    }
    if (n >= 2) ctx.lineTo(sx(p[p.length - 2] + dx), sy(p[p.length - 1]));
    ctx.stroke();
  }

  function zeichnen() {
    if (!flaeche.w) return;
    const { w, h } = flaeche;
    ctx.clearRect(0, 0, w, h);
    const m = { ...STANDARD_METRIK, ...(metrik() ?? {}) };
    const css = getComputedStyle(leinwand);
    const farbe = (name, ersatz) => css.getPropertyValue(name).trim() || ersatz;

    // Band zwischen Grundlinie und x-Höhe wie im Schreibheft
    ctx.fillStyle = farbe('--brett-band', 'rgba(29, 58, 138, .05)');
    ctx.fillRect(0, sy(-1), w, sy(0) - sy(-1));
    const hilfslinie = farbe('--brett-linie', '#9aa6c2');
    linie(-m.oberlaenge, 'Oberlänge', { farbe: hilfslinie, strich: [6, 5] });
    linie(-1, 'x-Höhe', { farbe: farbe('--brett-xhoehe', '#7f8fb8') });
    linie(0, 'Grundlinie', { farbe: farbe('--brett-grund', '#1d3a8a'), breite: 1.5 });
    linie(m.unterlaenge, 'Unterlänge', { farbe: hilfslinie, strich: [6, 5] });

    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.lineWidth = Math.max(beschriften ? 2.5 : 1.8, dicke * t.skala);
    if (vorlage) {
      ctx.strokeStyle = farbe('--brett-vorlage', 'rgba(29, 58, 138, .2)');
      const dx = rahmen.x0 + rahmen.breite / 2 - vorlage.b / 2;
      for (const p of vorlage.s) strichZeichnen(p, dx);
    }
    ctx.strokeStyle = farbe('--brett-tinte', '#16161a');
    for (const p of striche) strichZeichnen(p);
    if (radierer) {
      ctx.save();
      ctx.lineWidth = 1.5;
      ctx.strokeStyle = farbe('--brett-xhoehe', '#7f8fb8');
      ctx.beginPath();
      ctx.arc(sx(radierer[0]), sy(radierer[1]), RADIERER_PX, 0, 2 * Math.PI);
      ctx.stroke();
      ctx.restore();
    }
  }

  // Radiergummi: jeder Strich, der den Kreis berührt, fliegt ganz raus
  function trifft(p, x, y, r) {
    const r2 = r * r;
    if (p.length < 4) return (p[0] - x) ** 2 + (p[1] - y) ** 2 <= r2;
    for (let i = 0; i + 3 < p.length; i += 2) {
      const ax = p[i], ay = p[i + 1], dx = p[i + 2] - ax, dy = p[i + 3] - ay;
      const l2 = dx * dx + dy * dy;
      const u = l2 ? Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / l2)) : 0;
      if ((ax + u * dx - x) ** 2 + (ay + u * dy - y) ** 2 <= r2) return true;
    }
    return false;
  }

  const einheiten = (e) => pxZuEinheiten([e.clientX - rect.left - t.ox, e.clientY - rect.top - t.oy], t.skala, rahmen);

  function radiereBei(e) {
    const [x, y] = einheiten(e);
    radierer = [x, y];
    const vorher = striche.length;
    striche = striche.filter((p) => !trifft(p, x, y, RADIERER_PX / t.skala));
    if (striche.length !== vorher) radiert = true;
    planen();
  }

  function planen() {
    if (geplant) return;
    geplant = true;
    requestAnimationFrame(() => { geplant = false; zeichnen(); });
  }

  function punktDazu(e) {
    const p = striche[striche.length - 1];
    if (!p) return;
    const [x, y] = pxZuEinheiten([e.clientX - rect.left - t.ox, e.clientY - rect.top - t.oy], t.skala, rahmen);
    if (p.length) {
      const dx = (x - p[p.length - 2]) * t.skala, dy = (y - p[p.length - 1]) * t.skala;
      if (dx * dx + dy * dy < 0.8) return;
    }
    p.push(x, y);
  }

  leinwand.addEventListener('pointerdown', (e) => {
    if (e.pointerType === 'pen') stiftGesehen = true;
    else if (e.pointerType === 'touch' && stiftGesehen) return;
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    if (aktiv != null) {
      // Derselbe Zeiger drückt erneut, oder ein neuer erster Zeiger derselben Art: Das Loslassen
      // des alten ist unterwegs verloren gegangen (auf dem Mac etwa bei Ziehsperre oder wenn das
      // Fenster den Fokus verliert). Alten Strich abschließen, sonst hinge das Kästchen samt Radierkreis.
      if (e.pointerId === aktiv || (e.isPrimary && e.pointerType === aktivArt)) ende({ pointerId: aktiv });
      else return; // zweiter Finger während eines Strichs
    }
    e.preventDefault();
    // Hat Safari doch schon etwas markiert, fängt der Strich die Berührung sonst nicht
    const auswahl = globalThis.getSelection?.();
    if (auswahl?.rangeCount) auswahl.removeAllRanges();
    try { leinwand.setPointerCapture(e.pointerId); } catch { /* ohne Capture geht es auch */ }
    aktiv = e.pointerId;
    aktivArt = e.pointerType;
    rect = leinwand.getBoundingClientRect();
    if (modus === 'radieren') {
      radiert = false;
      radiereBei(e);
      return;
    }
    striche.push([]);
    punktDazu(e);
    planen();
  });

  leinwand.addEventListener('pointermove', (e) => {
    // Maus bewegt sich ohne gedrückte Taste, obwohl ein Strich läuft: Loslassen verpasst
    if (e.pointerId === aktiv && e.pointerType === 'mouse' && e.buttons === 0) ende(e);
    if (e.pointerId !== aktiv) {
      // Schweben mit Maus oder Pencil: im Radiermodus zeigt der Kreis, wo radiert würde
      if (aktiv == null && modus === 'radieren' && e.pointerType !== 'touch') {
        rect = leinwand.getBoundingClientRect();
        radierer = einheiten(e);
        planen();
      }
      return;
    }
    e.preventDefault();
    const folge = e.getCoalescedEvents?.() ?? [];
    for (const f of folge.length ? folge : [e]) {
      if (modus === 'radieren') radiereBei(f);
      else punktDazu(f);
    }
    planen();
  });

  function ende(e) {
    if (e.pointerId !== aktiv) return;
    aktiv = null;
    if (modus === 'radieren') {
      radierer = null;
      planen();
      if (radiert) nachStrich(striche);
      return;
    }
    planen();
    nachStrich(striche);
  }
  leinwand.addEventListener('pointerup', ende);
  leinwand.addEventListener('pointercancel', ende);
  // Geht die Zeigerbindung ohne pointerup verloren, endet der Strich trotzdem
  leinwand.addEventListener('lostpointercapture', ende);
  leinwand.addEventListener('pointerleave', () => {
    if (aktiv == null && radierer) { radierer = null; planen(); }
  });
  leinwand.addEventListener('contextmenu', (e) => e.preventDefault());

  // Safari auf iPad und iPhone wertet Berührungen zusätzlich als eigene Gesten aus:
  // zweimal kurz ansetzen (Punkt auf dem i, Umlaute, Doppelpunkt) markiert Text, langes Halten
  // zeigt die Lupe. preventDefault auf pointerdown hält das nicht auf, nur auf den Touch-Ereignissen.
  // Pointer Events kommen trotzdem an, gezeichnet wird weiter über sie.
  const keineGeste = (e) => { if (e.cancelable) e.preventDefault(); };
  for (const typ of ['touchstart', 'touchmove', 'touchend']) leinwand.addEventListener(typ, keineGeste, { passive: false });

  new ResizeObserver(groesseAnpassen).observe(leinwand);
  lebendeBretter.add({ verbunden: () => leinwand.isConnected, planen });

  return {
    get striche() { return striche; },
    setzeStriche(s) { striche = (s ?? []).map((p) => p.slice()); planen(); },
    setzeVorlage(v) { vorlage = v ?? null; planen(); },
    rueckgaengig() { striche.pop(); planen(); },
    leeren() { striche = []; planen(); },
    setzeModus(m) {
      // Eine noch laufende Geste gehört zum alten Werkzeug: erst abschließen, dann wechseln
      if (aktiv != null) ende({ pointerId: aktiv });
      modus = m === 'radieren' ? 'radieren' : 'schreiben';
      radierer = null;
      planen();
    },
    groesseAnpassen,
  };
}
