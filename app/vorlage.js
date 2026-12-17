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
// x-Höhe der Kästchen in Pixeln. Klein: so viele Zeichen wie möglich pro Seite.
// Mittel und groß: weniger Zeichen, mehr Platz zum Schreiben, statt mit zwei Fingern zu zoomen.
const GROESSEN = { klein: null, mittel: 44, gross: 60 };
const GROESSE_SCHLUESSEL = 'feder.vorlage-groesse';
// Größe des Layouts ohne Zoom: Zoomen mit zwei Fingern ändert sie nicht, Drehen und Fenstergröße schon
const fensterGroesse = () => `${document.documentElement.clientWidth}x${document.documentElement.clientHeight}`;

export function vorlageAnsicht({ uebernehmen, sichern, melde, zeige }) {
  let entwurf = laden();
  let masse = null;
  let seiten = [];
  let seite = 0;
  let bretter = [];   // { c, k, b } der aktuellen Seite
  // Rückgängig über alle Seiten: jeder Schritt merkt sich den Inhalt des Kästchens davor.
  // Er überlebt Blättern, Zoomen und Drehen, nur Neu starten und Übernehmen leeren ihn.
  let verlauf = [];   // { c, k, vorher }
  let modus = 'schreiben';
  let groesse = GROESSEN[localStorage.getItem(GROESSE_SCHLUESSEL)] !== undefined ? localStorage.getItem(GROESSE_SCHLUESSEL) : 'mittel';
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
    const fest = 2 * ZEILE.rand + ZEILE.zeichen;
    let xh = GROESSEN[groesse] ?? (r.width < 700 ? 28 : 30);
    // Nie größer, als Breite und Höhe für ein Kästchen hergeben
    xh = Math.max(20, Math.min(xh, (r.width - fest - ZEILE.luecke) / KAESTCHEN_RAHMEN.breite, (r.height - 2 * ZEILE.rand) / KAESTCHEN_RAHMEN.hoehe));
    const kw = Math.round(KAESTCHEN_RAHMEN.breite * xh);
    const kh = Math.round(KAESTCHEN_RAHMEN.hoehe * xh);
    // Auf dem Handy passen große Kästchen nicht dreimal nebeneinander, dann eben zwei oder eins
    const n = Math.max(1, Math.min(KAESTCHEN_PRO_ZEICHEN, Math.floor((r.width - fest) / (kw + ZEILE.luecke))));
    const zw = fest + n * (kw + ZEILE.luecke);
    const zh = 2 * ZEILE.rand + kh;
    const spalten = Math.max(1, Math.floor((r.width + ZEILE.abstand) / (zw + ZEILE.abstand)));
    const reihen = Math.max(1, Math.floor((r.height + ZEILE.abstand) / (zh + ZEILE.abstand)));
    return { kw, kh, n, spalten, proSeite: spalten * reihen, fenster: fensterGroesse() };
  }

  // Kopfzeile und Hinweis bestimmen, wie viel Platz bleibt. Gemessen wird mit dem längsten
  // Text, damit jede Seite passt, ohne zu scrollen.
  function kopfFuerMessung() {
    const lang = (xs) => xs.reduce((a, b) => (b.length > a.length ? b : a), '');
    $('vorlage-bogen').textContent = `${lang(BOEGEN.map((b) => b.name))} (freiwillig)`;
    $('vorlage-nummer').textContent = '05';
    $('vorlage-seite').textContent = 'Seite 9 von 9';
    $('vorlage-hinweis').textContent = lang(BOEGEN.map((b) => b.hinweis));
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
    const imBogen = seiten.filter((x) => x.bogen === s.bogen);
    $('vorlage-nummer').textContent = String(s.bogen + 1).padStart(2, '0');
    $('vorlage-seite').textContent = `Seite ${imBogen.indexOf(s) + 1} von ${imBogen.length}`;
    $('vorlage-hinweis').textContent = bogen.hinweis;

    const raster = $('vorlage-raster');
    raster.style.setProperty('--spalten', masse.spalten);
    raster.style.setProperty('--kw', `${masse.kw}px`);
    raster.style.setProperty('--kh', `${masse.kh}px`);
    raster.innerHTML = s.zeichen.map((c, i) => `<div class="vorlage-zeile${istAusgefuellt(entwurf, c) ? ' fertig' : ''}" data-z="${esc(c)}" style="--i:${i}">`
      + `<span class="vorlage-zeichen">${esc(c)}</span>`
      + Array.from({ length: masse.n }, (_, k) => `<canvas class="kaestchen${k ? ' frei' : ''}" aria-label="${esc(c)}, Kästchen ${k + 1}"></canvas>`).join('')
      + '</div>').join('');

    bretter = [];
    raster.classList.toggle('radieren', modus === 'radieren');
    for (const zeile of raster.querySelectorAll('.vorlage-zeile')) {
      const c = zeile.dataset.z;
      zeile.querySelectorAll('canvas').forEach((leinwand, k) => {
        const b = zeichenbrett(leinwand, {
          rahmen: KAESTCHEN_RAHMEN,
          metrik: () => STANDARD_METRIK,
          beschriften: false,
          dicke: 0.065,
          nachStrich: (striche) => { verlauf.push({ c, k, vorher: kaestchenVon(entwurf, c, k) }); merken(c, k, striche); },
        });
        b.setzeStriche(kaestchenVon(entwurf, c, k));
        b.setzeModus(modus);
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
    // Grau nur, wenn es wirklich nichts zurückzunehmen gibt
    $('vorlage-rueckgaengig').disabled = !verlauf.length && !bretter.some(({ c, k }) => kaestchenVon(entwurf, c, k).length);
    $('vorlage-neu').disabled = entwurfIstLeer(entwurf);
    $('vorlage-radierer').setAttribute('aria-pressed', String(modus === 'radieren'));
    for (const b of $('vorlage-groesse').querySelectorAll('button')) b.setAttribute('aria-checked', String(b.dataset.wert === groesse));
    $('vorlage-zurueck').disabled = seite === 0;
    $('vorlage-weiter').textContent = seite >= seiten.length - 1 ? 'Probe ansehen' : 'Weiter';
  }

  function rueckgaengig() {
    let schritt = verlauf.pop();
    // Ohne Verlauf, etwa nach dem Neuladen: letzter Strich im letzten beschriebenen Kästchen der Seite
    if (!schritt) {
      for (const { c, k } of [...bretter].reverse()) {
        const st = kaestchenVon(entwurf, c, k);
        if (st.length) { schritt = { c, k, vorher: st.slice(0, -1) }; break; }
      }
    }
    if (!schritt) return;
    const { c, k, vorher } = schritt;
    merken(c, k, vorher);
    const hier = bretter.find((x) => x.c === c && x.k === k);
    if (hier) { hier.b.setzeStriche(kaestchenVon(entwurf, c, k)); return; }
    // Der Schritt lag auf einer anderen Seite: dorthin blättern, damit man sieht, was passiert ist
    const i = seiten.findIndex((x) => x.zeichen.includes(c));
    if (i >= 0) seite = i;
    seiteZeichnen();
  }

  function radiererUmschalten() {
    modus = modus === 'radieren' ? 'schreiben' : 'radieren';
    for (const { b } of bretter) b.setzeModus(modus);
    $('vorlage-raster').classList.toggle('radieren', modus === 'radieren');
    knoepfe();
  }

  function groesseWaehlen(neu) {
    if (!(neu in GROESSEN) || neu === groesse) return;
    groesse = neu;
    try { localStorage.setItem(GROESSE_SCHLUESSEL, neu); } catch { /* egal */ }
    aufteilen();
    seiteZeichnen();
  }

  // Alles leeren; der alte Stand lässt sich über die Meldung zurückholen
  function neuStarten() {
    if (entwurfIstLeer(entwurf)) return;
    const alt = { entwurf, verlauf };
    entwurf = leererEntwurf();
    verlauf = [];
    sofortSpeichern();
    aufteilen();
    seite = 0;
    seiteZeichnen();
    melde('Vorlage geleert.', {
      text: 'Rückgängig',
      beiKlick: () => {
        ({ entwurf, verlauf } = alt);
        sofortSpeichern();
        aufteilen();
        seite = 0;
        seiteZeichnen();
      },
    });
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
        ? `Fehlt noch: ${f.join(' ')}. Lässt sich später unter Zeichen ergänzen.`
        : '';
      $('probe-fertig').disabled = entwurfIstLeer(entwurf);
    }
  }

  function fertig() {
    const neu = handschriftAusEntwurf(entwurf, $('vorlage-name').value);
    if (!Object.keys(neu.zeichen).length) { melde('Die Vorlage ist noch leer.'); return; }
    if (!uebernehmen(neu)) return;
    entwurf = leererEntwurf();
    verlauf = [];
    seite = 0;
    seiten = [];
    sofortSpeichern();
    schritt('fertig');
  }

  // ---------------------------------------------------------- Bedienung

  $('vorlage-rueckgaengig').addEventListener('click', rueckgaengig);
  $('vorlage-radierer').addEventListener('click', radiererUmschalten);
  $('vorlage-neu').addEventListener('click', neuStarten);
  $('vorlage-groesse').addEventListener('click', (e) => groesseWaehlen(e.target.closest('button')?.dataset.wert));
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
      if (masse && fensterGroesse() === masse.fenster) return;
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
