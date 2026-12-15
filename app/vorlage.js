// Vorlage zum Ausfüllen: neue Nutzer schreiben jedes Zeichen in bis zu drei Kästchen.
// Seiten passen sich dem Bildschirm an, damit nichts gescrollt werden muss: so bleibt der
// Finger frei und der Pencil zeichnet. Der Entwurf liegt in localStorage, bis er übernommen wird.

import { zeichenbrett } from './brett.js';
import { STANDARD_METRIK } from './editor-logik.js';
import {
  BOEGEN, KAESTCHEN_PRO_ZEICHEN, KAESTCHEN_RAHMEN, leererEntwurf, kaestchenSetzen, kaestchenVon, istAusgefuellt,
  fortschritt, entwurfIstLeer, seitenAufteilen, handschriftAusEntwurf, probeSvg,
} from './vorlage-logik.js';

const $ = (id) => document.getElementById(id);
const esc = (s) => String(s).replace(/[&<>"']/g, (m) => `&#${m.charCodeAt(0)};`);
const SCHLUESSEL = 'feder.vorlage';
const PROBE = 'Franz jagt im komplett verwahrlosten Taxi quer durch Bayern.\nÜbermäßig große Öfen? Ärger, Spaß: 0123456789 („Ja!“)';
const ZEILE = { zeichen: 40, luecke: 6, rand: 10, abstand: 12 };

export function vorlageAnsicht({ uebernehmen, sichern, melde, zeige }) {
  let entwurf = laden();
  let masse = null;
  let seiten = [];
  let seite = 0;
  let bretter = [];   // { c, k, b } der aktuellen Seite
  let verlauf = [];   // Reihenfolge der Striche auf dieser Seite, für Rückgängig
  let timer = null;

  function laden() {
    try {
      const e = JSON.parse(localStorage.getItem(SCHLUESSEL) || 'null');
      if (e?.kaestchen) return e;
    } catch { /* kaputt, neu anfangen */ }
    return leererEntwurf();
  }

  function sofortSpeichern() {
    clearTimeout(timer);
    timer = null;
    try {
      if (entwurfIstLeer(entwurf)) localStorage.removeItem(SCHLUESSEL);
      else localStorage.setItem(SCHLUESSEL, JSON.stringify(entwurf));
    } catch {
      melde('Der Speicher des Browsers ist voll, der Zwischenstand ist nicht gesichert.');
    }
  }

  function spaeterSpeichern() {
    clearTimeout(timer);
    timer = setTimeout(sofortSpeichern, 400);
  }

  // ---------------------------------------------------------- Seiten

  function masseBerechnen() {
    const r = $('vorlage-raster').getBoundingClientRect();
    const xh = r.width < 700 ? 28 : 30;
    const kw = Math.round(KAESTCHEN_RAHMEN.breite * xh);
    const kh = Math.round(KAESTCHEN_RAHMEN.hoehe * xh);
    const zw = 2 * ZEILE.rand + ZEILE.zeichen + KAESTCHEN_PRO_ZEICHEN * (kw + ZEILE.luecke);
    const zh = 2 * ZEILE.rand + kh;
    const spalten = Math.max(1, Math.floor((r.width + ZEILE.abstand) / (zw + ZEILE.abstand)));
    const reihen = Math.max(1, Math.floor((r.height + ZEILE.abstand) / (zh + ZEILE.abstand)));
    return { kw, kh, spalten, proSeite: spalten * reihen };
  }

  // Kopfzeile und Hinweis bestimmen, wie viel Platz bleibt. Gemessen wird mit dem längsten
  // Text, damit jede Seite passt, ohne zu scrollen.
  function kopfFuerMessung() {
    const lang = (xs) => xs.reduce((a, b) => (b.length > a.length ? b : a), '');
    $('vorlage-bogen').textContent = `${lang(BOEGEN.map((b) => b.name))} (freiwillig)`;
    $('vorlage-seite').textContent = 'Bogen 5 von 5 · Seite 99 von 99';
    $('vorlage-hinweis').textContent = `${lang(BOEGEN.map((b) => b.hinweis))} Ein Kästchen pro Zeichen reicht, drei machen deine Schrift lebendiger.`;
  }

  function aufteilen() {
    const erstes = seiten[seite]?.zeichen[0];
    kopfFuerMessung();
    masse = masseBerechnen();
    seiten = seitenAufteilen(masse.proSeite);
    const i = erstes ? seiten.findIndex((s) => s.zeichen.includes(erstes)) : -1;
    seite = Math.max(0, Math.min(i < 0 ? seite : i, seiten.length - 1));
  }

  function seiteZeichnen() {
    const s = seiten[seite];
    const bogen = BOEGEN[s.bogen];
    $('vorlage-bogen').textContent = bogen.pflicht ? bogen.name : `${bogen.name} (freiwillig)`;
    $('vorlage-seite').textContent = `Bogen ${s.bogen + 1} von ${BOEGEN.length} · Seite ${seite + 1} von ${seiten.length}`;
    $('vorlage-hinweis').textContent = `${bogen.hinweis} Ein Kästchen pro Zeichen reicht, drei machen deine Schrift lebendiger.`;

    const raster = $('vorlage-raster');
    raster.style.setProperty('--spalten', masse.spalten);
    raster.style.setProperty('--kw', `${masse.kw}px`);
    raster.style.setProperty('--kh', `${masse.kh}px`);
    raster.innerHTML = s.zeichen.map((c) => `<div class="vorlage-zeile${istAusgefuellt(entwurf, c) ? ' fertig' : ''}" data-z="${esc(c)}">`
      + `<span class="vorlage-zeichen">${esc(c)}</span>`
      + Array.from({ length: KAESTCHEN_PRO_ZEICHEN }, (_, k) => `<canvas class="kaestchen${k ? ' frei' : ''}" aria-label="${esc(c)}, Kästchen ${k + 1}"></canvas>`).join('')
      + '</div>').join('');

    bretter = [];
    verlauf = [];
    for (const zeile of raster.querySelectorAll('.vorlage-zeile')) {
      const c = zeile.dataset.z;
      zeile.querySelectorAll('canvas').forEach((leinwand, k) => {
        const i = bretter.length;
        const b = zeichenbrett(leinwand, {
          rahmen: KAESTCHEN_RAHMEN,
          metrik: () => STANDARD_METRIK,
          beschriften: false,
          dicke: 0.065,
          nachStrich: (striche) => { verlauf.push(i); merken(c, k, striche); },
        });
        b.setzeStriche(kaestchenVon(entwurf, c, k));
        bretter.push({ c, k, b });
      });
    }
    knoepfe();
  }

  function merken(c, k, striche) {
    entwurf = kaestchenSetzen(entwurf, c, k, striche);
    spaeterSpeichern();
    const zeile = [...$('vorlage-raster').querySelectorAll('.vorlage-zeile')].find((z) => z.dataset.z === c);
    zeile?.classList.toggle('fertig', istAusgefuellt(entwurf, c));
    knoepfe();
  }

  function knoepfe() {
    const f = fortschritt(entwurf);
    $('vorlage-zahl').textContent = `${f.fertig} von ${f.gesamt} Pflichtzeichen`;
    $('vorlage-balken').style.width = `${Math.round((100 * f.fertig) / f.gesamt)}%`;
    $('vorlage-rueckgaengig').disabled = !verlauf.length;
    $('vorlage-zurueck').disabled = seite === 0;
    $('vorlage-weiter').textContent = seite >= seiten.length - 1 ? 'Probe ansehen' : 'Weiter';
  }

  function rueckgaengig() {
    const i = verlauf.pop();
    if (i == null) return;
    const { c, k, b } = bretter[i];
    b.rueckgaengig();
    merken(c, k, b.striche);
  }

  function blaettern(d) {
    sofortSpeichern();
    if (d > 0 && seite >= seiten.length - 1) { schritt('probe'); return; }
    seite = Math.max(0, Math.min(seite + d, seiten.length - 1));
    seiteZeichnen();
  }

  // ---------------------------------------------------------- Probe und Abschluss

  function schritt(name) {
    $('vorlage').dataset.schritt = name;
    if (name === 'ausfuellen') {
      aufteilen();
      seiteZeichnen();
    } else if (name === 'probe') {
      const { svg, fehlend } = probeSvg(handschriftAusEntwurf(entwurf), PROBE);
      $('probe-blatt').innerHTML = svg || '<p class="probe-leer">Noch nichts geschrieben.</p>';
      const f = fortschritt(entwurf).fehlend;
      const p = $('probe-fehlend');
      p.hidden = !f.length && !fehlend.length;
      p.textContent = f.length
        ? `Noch nicht ausgefüllt: ${f.join(' ')}. Diese Zeichen erscheinen orange. Du kannst sie jetzt nachtragen oder später unter Zeichen.`
        : '';
      $('probe-fertig').disabled = entwurfIstLeer(entwurf);
    }
  }

  function fertig() {
    const neu = handschriftAusEntwurf(entwurf, $('vorlage-name').value);
    if (!Object.keys(neu.zeichen).length) { melde('Die Vorlage ist noch leer.'); return; }
    if (!uebernehmen(neu)) return;
    entwurf = leererEntwurf();
    seite = 0;
    seiten = [];
    sofortSpeichern();
    schritt('fertig');
  }

  // ---------------------------------------------------------- Bedienung

  $('vorlage-rueckgaengig').addEventListener('click', rueckgaengig);
  $('vorlage-zurueck').addEventListener('click', () => blaettern(-1));
  $('vorlage-weiter').addEventListener('click', () => blaettern(1));
  $('vorlage-spaeter').addEventListener('click', () => { sofortSpeichern(); zeige('schreiben'); });
  $('probe-zurueck').addEventListener('click', () => schritt('ausfuellen'));
  $('probe-fertig').addEventListener('click', fertig);
  $('fertig-sichern').addEventListener('click', sichern);
  $('fertig-schreiben').addEventListener('click', () => zeige('schreiben'));

  let groesseTimer = null;
  window.addEventListener('resize', () => {
    clearTimeout(groesseTimer);
    groesseTimer = setTimeout(() => {
      if (document.body.dataset.ansicht !== 'vorlage' || $('vorlage').dataset.schritt !== 'ausfuellen') return;
      aufteilen();
      seiteZeichnen();
    }, 150);
  });
  window.addEventListener('pagehide', () => { if (timer) sofortSpeichern(); });
  document.addEventListener('visibilitychange', () => { if (document.hidden && timer) sofortSpeichern(); });

  document.addEventListener('keydown', (e) => {
    if (document.body.dataset.ansicht !== 'vorlage' || $('vorlage').dataset.schritt !== 'ausfuellen') return;
    if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'z') { e.preventDefault(); rueckgaengig(); }
  });

  return {
    zeigen() { schritt('ausfuellen'); },
    // Text für den Startknopf, wenn schon ein Zwischenstand da ist
    zwischenstand() {
      if (entwurfIstLeer(entwurf)) return null;
      const f = fortschritt(entwurf);
      return `${f.fertig} von ${f.gesamt}`;
    },
  };
}
