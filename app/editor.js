// Zeichen-Editor: Raster aller Zeichen und Zeichenbrett für neue Varianten.
// Das Zeichnen selbst steckt in brett.js, das Rechnen in editor-logik.js.

import {
  MAX_VARIANTEN, gruppenFuer, anzahlVarianten, fehlendeZeichen,
  varianteBauen, varianteHinzufuegen, varianteLoeschen, streifenSvg, varianteSvg,
} from './editor-logik.js';
import { zeichenbrett } from './brett.js';

const $ = (id) => document.getElementById(id);
const esc = (s) => String(s).replace(/[&<>"']/g, (m) => `&#${m.charCodeAt(0)};`);
const varianten = (n) => `${n} ${n === 1 ? 'Variante' : 'Varianten'}`;

export function zeichenEditor({ holeSchrift, setzeSchrift, melde }) {
  const svgCache = new WeakMap();
  const brett = zeichenbrett($('brett-flaeche'), {
    metrik: () => holeSchrift()?.metrik,
    nachStrich: () => knoepfe(),
  });

  let folge = [];            // alle Zeichen in Rasterreihenfolge, für ‹ ›
  let gruppeVon = new Map();
  let zeichen = null;        // offenes Zeichen
  let vorlage = -1;          // Variante, die blass hinterlegt ist
  let zurueckZu = null;

  const variantenVon = (c) => holeSchrift()?.zeichen?.[c] ?? [];

  // ---------------------------------------------------------- Raster

  function streifen(vs) {
    let s = svgCache.get(vs);
    if (!s) { s = streifenSvg(vs); svgCache.set(vs, s); }
    return s;
  }

  function karte(c) {
    const vs = variantenVon(c);
    const n = vs.length;
    return `<button type="button" class="karte${n ? '' : ' fehlt'}" data-z="${esc(c)}" aria-label="${esc(c)}: ${n ? varianten(n) : 'fehlt'}">`
      + `<span class="karte-zeichen">${esc(c)}</span><span class="karte-zahl">${n || 'fehlt'}</span>`
      + `<span class="karte-bild">${n ? streifen(vs) : '<span class="karte-plus" aria-hidden="true">+</span>'}</span></button>`;
  }

  function rasterZeichnen() {
    const schrift = holeSchrift();
    const gruppen = gruppenFuer(schrift);
    folge = gruppen.flatMap((g) => g.zeichen);
    gruppeVon = new Map(gruppen.flatMap((g) => g.zeichen.map((c) => [c, g.name])));
    const fehlend = fehlendeZeichen(schrift);
    const n = Object.keys(schrift?.zeichen ?? {}).length;
    const v = Object.values(schrift?.zeichen ?? {}).reduce((s, x) => s + x.length, 0);
    $('zeichen-info').textContent = (n ? `${n} Zeichen mit ${v} Varianten. ` : 'Noch keine Handschrift. ')
      + (fehlend.length
        ? `${fehlend.length} ${fehlend.length === 1 ? 'Zeichen fehlt' : 'Zeichen fehlen'}, orange markiert. Tippe ein Zeichen an, um es zu zeichnen.`
        : 'Alle Zeichen sind da. Tippe ein Zeichen an, um Varianten zu ergänzen.');
    $('raster').innerHTML = gruppen.map((g) => {
      const da = g.zeichen.filter((c) => anzahlVarianten(schrift, c)).length;
      return `<section class="zeichen-gruppe"><h2>${esc(g.name)} <span>${da} von ${g.zeichen.length}</span></h2>`
        + `<div class="karten">${g.zeichen.map(karte).join('')}</div></section>`;
    }).join('');
  }

  // ---------------------------------------------------------- Zeichenplatz

  function offen() { return !$('platz').hidden; }

  function oeffnen(c) {
    zeichen = c;
    brett.leeren();
    vorlage = variantenVon(c).length - 1;
    if (!offen()) {
      zurueckZu = document.activeElement;
      $('platz').hidden = false;
      document.body.classList.add('platz-offen');
    }
    platzAktualisieren();
    brett.groesseAnpassen();
    $('platz-fenster').focus({ preventScroll: true });
  }

  function verwerfenOk() {
    return !brett.striche.length || confirm('Die Zeichnung ist noch nicht gespeichert. Verwerfen?');
  }

  function schliessen() {
    if (!verwerfenOk()) return;
    const c = zeichen;
    $('platz').hidden = true;
    document.body.classList.remove('platz-offen');
    zeichen = null;
    brett.leeren();
    const k = [...$('raster').querySelectorAll('.karte')].find((x) => x.dataset.z === c);
    (k ?? zurueckZu)?.focus?.({ preventScroll: true });
    k?.scrollIntoView({ block: 'nearest' });
  }

  function blaettern(d) {
    if (!verwerfenOk()) return;
    const i = folge.indexOf(zeichen);
    oeffnen(folge[(i + d + folge.length) % folge.length]);
  }

  function platzAktualisieren() {
    const vs = variantenVon(zeichen);
    const n = vs.length;
    if (vorlage >= n) vorlage = n - 1;
    $('platz-zeichen').textContent = zeichen;
    $('platz-gruppe').textContent = gruppeVon.get(zeichen) ?? 'Weitere';
    $('platz-anzahl').textContent = n ? `${varianten(n)} von höchstens ${MAX_VARIANTEN}` : 'fehlt noch';
    $('varianten').innerHTML = n
      ? vs.map((v, i) => `<div class="variante${i === vorlage ? ' gewaehlt' : ''}">`
        + `<button type="button" class="variante-bild" data-i="${i}" aria-pressed="${i === vorlage}" aria-label="Variante ${i + 1} hinterlegen">${varianteSvg(v)}</button>`
        + `<button type="button" class="variante-weg" data-weg="${i}" aria-label="Variante ${i + 1} löschen">×</button></div>`).join('')
      : '<p class="varianten-leer">Noch keine Variante. Zeichne das Zeichen oben und speichere es.</p>';
    brett.setzeVorlage(vs[vorlage]);
    knoepfe();
  }

  function knoepfe() {
    const leer = !brett.striche.length;
    const voll = variantenVon(zeichen).length >= MAX_VARIANTEN;
    $('strich-zurueck').disabled = leer;
    $('brett-leeren').disabled = leer;
    $('variante-speichern').disabled = leer || voll;
    $('platz-hinweis').textContent = voll
      ? `Höchstens ${MAX_VARIANTEN} Varianten. Lösch eine, um Platz zu machen.`
      : 'Kleinbuchstaben zwischen Grundlinie und x-Höhe, Großbuchstaben bis zur Oberlänge.';
  }

  function speichern() {
    const v = varianteBauen(brett.striche);
    if (!v) return;
    try {
      const neu = varianteHinzufuegen(holeSchrift(), zeichen, v);
      setzeSchrift(neu);
      brett.leeren();
      vorlage = neu.zeichen[zeichen].length - 1;
      rasterZeichnen();
      platzAktualisieren();
      melde(`${zeichen} gespeichert, jetzt ${varianten(neu.zeichen[zeichen].length)}`);
    } catch (e) {
      melde(e.message);
    }
  }

  function loeschen(i) {
    const c = zeichen;
    const v = variantenVon(c)[i];
    if (!v) return;
    setzeSchrift(varianteLoeschen(holeSchrift(), c, i));
    vorlage = variantenVon(c).length - 1;
    rasterZeichnen();
    platzAktualisieren();
    melde(`Variante ${i + 1} von ${c} gelöscht`, {
      text: 'Rückgängig',
      beiKlick: () => {
        setzeSchrift(varianteHinzufuegen(holeSchrift(), c, v, { an: i, max: Infinity }));
        rasterZeichnen();
        if (zeichen === c) { vorlage = i; platzAktualisieren(); }
        melde(`Variante ${i + 1} von ${c} ist wieder da`);
      },
    });
  }

  // ---------------------------------------------------------- Bedienung

  $('raster').addEventListener('click', (e) => {
    const k = e.target.closest('.karte');
    if (k) oeffnen(k.dataset.z);
  });
  $('platz-schliessen').addEventListener('click', schliessen);
  $('platz-zurueck').addEventListener('click', () => blaettern(-1));
  $('platz-vor').addEventListener('click', () => blaettern(1));
  $('strich-zurueck').addEventListener('click', () => { brett.rueckgaengig(); knoepfe(); });
  $('brett-leeren').addEventListener('click', () => { brett.leeren(); knoepfe(); });
  $('variante-speichern').addEventListener('click', speichern);
  $('varianten').addEventListener('click', (e) => {
    const weg = e.target.closest('[data-weg]');
    if (weg) { loeschen(+weg.dataset.weg); return; }
    const bild = e.target.closest('[data-i]');
    if (bild) {
      const i = +bild.dataset.i;
      vorlage = vorlage === i ? -1 : i;
      platzAktualisieren();
    }
  });

  document.addEventListener('keydown', (e) => {
    if (!offen()) return;
    const knopf = e.target.closest?.('button, input');
    if (e.key === 'Escape') { e.preventDefault(); schliessen(); }
    else if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'z') { e.preventDefault(); brett.rueckgaengig(); knoepfe(); }
    else if (e.key === 'Enter' && !knopf) { e.preventDefault(); speichern(); }
    else if (e.key === 'ArrowLeft' && !knopf) blaettern(-1);
    else if (e.key === 'ArrowRight' && !knopf) blaettern(1);
  });

  return {
    zeigen() { rasterZeichnen(); },
    aktualisieren() {
      rasterZeichnen();
      if (offen()) platzAktualisieren();
    },
    oeffnen,
  };
}
