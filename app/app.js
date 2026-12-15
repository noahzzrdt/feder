// Feder: Oberfläche. Alles läuft im Browser, Text und Handschrift bleiben auf dem Gerät.

import { setzen, seiteAlsSvg, seitenAlsPdf, seitenAlsGoodnotesAsync, strichPfad } from '../engine/index.js';
import { zeichenEditor } from './editor.js';
import { vorlageAnsicht } from './vorlage.js';
import { PIN, pinPruefen } from './freigabe.js';

const $ = (id) => document.getElementById(id);
const SCHLUESSEL = { text: 'feder.text', einst: 'feder.einstellungen', schrift: 'feder.handschrift', freigabe: 'feder.freigabe' };
const neuerSeed = () => Math.random().toString(36).slice(2, 8);

const einst = {
  papier: 'liniert', farbe: 'schwarz', groesse: 1, dicke: 1, rand: true, seed: neuerSeed(),
  ...JSON.parse(localStorage.getItem(SCHLUESSEL.einst) || '{}'),
};
let schrift = null;
let ergebnis = null;
let seite = 0;
let fehler = null;
let editor = null;
let vorlage = null;

// ------------------------------------------------------------ Handschrift

async function handschriftLaden() {
  const gespeichert = localStorage.getItem(SCHLUESSEL.schrift);
  if (gespeichert) {
    try { return JSON.parse(gespeichert); } catch { /* weiter */ }
  }
  // Auf dem Mac liegt die Handschrift im Projektordner
  try {
    const r = await fetch('../daten/handschrift.json', { cache: 'no-store' });
    if (r.ok) {
      const json = await r.json();
      speichereHandschrift(json);
      return json;
    }
  } catch { /* nicht vorhanden, etwa auf dem Server */ }
  return null;
}

function speichereHandschrift(json) {
  try {
    localStorage.setItem(SCHLUESSEL.schrift, JSON.stringify(json));
    return true;
  } catch {
    return false; // zu groß, bleibt im Speicher
  }
}

// Neue Handschrift aus dem Zeichen-Editor: sofort speichern und in der Vorschau wirksam
function setzeSchrift(neu) {
  schrift = neu;
  if (!speichereHandschrift(neu)) melde('Der Speicher des Browsers ist voll. Sichere die Handschrift als Datei, sonst ist die Änderung beim nächsten Laden weg.');
  zeigeStatus();
  zeichneMarke();
  setzenJetzt();
}

async function handschriftSichern() {
  if (!schrift) { melde('Noch keine Handschrift zum Sichern.'); return; }
  const datei = new File([JSON.stringify(schrift)], 'handschrift.json', { type: 'application/json' });
  try {
    await teilen([datei]);
  } catch (e) {
    melde(`Sichern hat nicht geklappt: ${e.message}`);
  }
}

function pruefeHandschrift(json) {
  if (!json || typeof json !== 'object' || !json.zeichen || !Object.keys(json.zeichen).length) {
    throw new Error('Das ist keine Feder-Handschrift (handschrift.json).');
  }
  return json;
}

// Handschrift aus der Vorlage übernehmen; eine vorhandene wird nur nach Rückfrage ersetzt
function uebernehmen(neu) {
  if (schrift && !confirm(`Das ersetzt deine bisherige Handschrift „${schrift.name || 'Handschrift'}“. Hast du sie als Datei gesichert? Mit OK geht es weiter.`)) return false;
  setzeSchrift(neu);
  editor.aktualisieren();
  return true;
}

// Freigeschaltet ist, wer die PIN eingegeben hat oder schon eine Handschrift hat
const freigegeben = () => !!schrift || localStorage.getItem(SCHLUESSEL.freigabe) === PIN.hash;

function zeigeStatus() {
  document.body.classList.toggle('ohne-schrift', !schrift);
  document.body.classList.toggle('gesperrt', !freigegeben());
  if (!schrift) {
    $('status').textContent = 'Noch keine Handschrift';
    return;
  }
  const n = Object.keys(schrift.zeichen).length;
  const v = Object.values(schrift.zeichen).reduce((s, x) => s + x.length, 0);
  $('status').textContent = schrift.name || 'Meine Handschrift';
  $('sichern').title = `${schrift.name || 'Handschrift'} als Datei sichern (${n} Zeichen, ${v} Varianten)`;
}

// Startseite: "Du tippst." tippt sich mit menschlichem Rhythmus, danach erscheint der Rest (style.css).
// Ohne Startseite oder bei "Bewegung reduzieren" steht alles sofort da.
function heldZeigen() {
  const held = document.querySelector('.held');
  const ziel = $('getippt');
  const text = 'Du tippst.';
  const sichtbar = document.body.classList.contains('ohne-schrift') && document.body.dataset.ansicht === 'schreiben';
  if (!sichtbar || matchMedia('(prefers-reduced-motion: reduce)').matches) {
    ziel.textContent = text;
    held.classList.add('getippt-fertig', 'bereit');
    return;
  }
  const marke = document.createElement('span');
  marke.className = 'schreibmarke';
  let i = 0;
  const schritt = () => {
    ziel.replaceChildren(document.createTextNode(text.slice(0, i)), marke);
    if (i === text.length) {
      held.classList.add('getippt-fertig');
      setTimeout(() => held.classList.add('bereit'), 140);
      return;
    }
    const zeichen = text[i];
    i += 1;
    // Kleine Unregelmäßigkeit wie beim echten Tippen, nach dem Wort eine Atempause
    setTimeout(schritt, zeichen === ' ' ? 170 : 60 + Math.random() * 70);
  };
  setTimeout(schritt, 280);
}

// Beim ersten Laden schreibt sich das Logo in der eigenen Handschrift, Strich für Strich
let markeGeschrieben = false;
function markeSchreiben() {
  if (markeGeschrieben) return;
  markeGeschrieben = true;
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  $('marke').querySelectorAll('path').forEach((p, i) => {
    const l = p.getTotalLength();
    if (!l || !p.animate) return;
    p.style.strokeDasharray = `${l}`;
    p.animate([{ strokeDashoffset: l }, { strokeDashoffset: 0 }], {
      duration: Math.min(520, 160 + l * 6), delay: 150 + i * 90, easing: 'cubic-bezier(.2, .8, .2, 1)', fill: 'backwards',
    });
  });
}

function zeichneMarke() {
  $('marke').textContent = 'Feder';
  if (!schrift) return;
  try {
    const { seiten, fehlend } = setzen('Feder', schrift, { papier: 'blanko', seed: 'marke', rand: false, groesse: 2.2 });
    if (fehlend.length) return;
    const st = seiten[0].striche;
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (const s of st) for (let i = 0; i < s.p.length; i += 2) {
      x0 = Math.min(x0, s.p[i]); x1 = Math.max(x1, s.p[i]);
      y0 = Math.min(y0, s.p[i + 1]); y1 = Math.max(y1, s.p[i + 1]);
    }
    const pad = 3;
    const pfade = st.map((s) => `<path d="${strichPfad(s.p)}" stroke="currentColor" stroke-width="${s.w * 1.4}" fill="none" stroke-linecap="round" stroke-linejoin="round"/>`).join('');
    $('marke').innerHTML = `<svg viewBox="${x0 - pad} ${y0 - pad} ${x1 - x0 + 2 * pad} ${y1 - y0 + 2 * pad}" role="img" aria-label="Feder">${pfade}</svg>`;
    markeSchreiben();
  } catch { /* Marke bleibt Text */ }
}

// ------------------------------------------------------------ Setzen und Vorschau

function optionen() {
  return { papier: einst.papier, farbe: einst.farbe, groesse: +einst.groesse, dicke: +einst.dicke, rand: !!einst.rand, seed: einst.seed };
}

function setzenJetzt() {
  const text = $('text').value;
  if (!schrift) {
    zaehle(text);
    $('blatt').innerHTML = '';
    return;
  }
  try {
    ergebnis = setzen(text, schrift, optionen());
    fehler = null;
  } catch (e) {
    fehler = e.message;
    ergebnis = null;
  }
  seite = Math.min(seite, (ergebnis?.seiten.length ?? 1) - 1);
  zaehle(text);
  zeigeSeite();
  zeigeWarnung();
}

function zeigeSeite() {
  const n = ergebnis?.seiten.length ?? 0;
  if (n) $('blatt').innerHTML = seiteAlsSvg(ergebnis.seiten[seite]);
  $('seitenzahl').textContent = n ? `Seite ${seite + 1} von ${n}` : 'Seite –';
  $('zurueck').disabled = seite <= 0;
  $('vor').disabled = seite >= n - 1;
}

function zeigeWarnung() {
  const w = $('fehlend');
  if (fehler) {
    w.textContent = fehler;
    w.hidden = false;
  } else if (ergebnis?.fehlend.length) {
    w.textContent = `Diese Zeichen fehlen in deiner Handschrift und erscheinen orange: ${ergebnis.fehlend.join(' ')}`;
    w.hidden = false;
  } else {
    w.hidden = true;
  }
  const ok = !!ergebnis && !fehler;
  for (const id of ['png', 'pdf', 'goodnotes']) $(id).disabled = !ok;
}

function zaehle(text) {
  const woerter = (text.match(/\S+/g) || []).length;
  const seiten = ergebnis?.seiten.length;
  $('zahlen').textContent = `${woerter} ${woerter === 1 ? 'Wort' : 'Wörter'}${seiten ? ` · ${seiten} ${seiten === 1 ? 'Seite' : 'Seiten'}` : ''}`;
}

let timer = null;
function spaeter() {
  clearTimeout(timer);
  timer = setTimeout(setzenJetzt, 220);
}

// ------------------------------------------------------------ Export

function dateiname() {
  const erste = $('text').value.split('\n').map((z) => z.replace(/^[#\-*•\s]+/, '').trim()).find(Boolean) || 'Feder';
  return erste.replace(/[\\/:*?"<>|$^{}[\]~]/g, '').replace(/\s+/g, ' ').slice(0, 40).trim() || 'Feder';
}

async function teilen(dateien) {
  if (navigator.canShare?.({ files: dateien })) {
    try {
      await navigator.share({ files: dateien });
      return;
    } catch (e) {
      if (e.name === 'AbortError') return;
    }
  }
  for (const d of dateien) {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(d);
    a.download = d.name;
    document.body.append(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 4000);
  }
  melde(dateien.length === 1 ? `${dateien[0].name} gespeichert` : `${dateien.length} Dateien gespeichert`);
}

async function alsPng(svg) {
  const breite = 1240, hoehe = 1754; // A4 mit 150 dpi
  const bild = new Image();
  const url = URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml' }));
  await new Promise((ok, err) => { bild.onload = ok; bild.onerror = err; bild.src = url; });
  const c = document.createElement('canvas');
  c.width = breite; c.height = hoehe;
  c.getContext('2d').drawImage(bild, 0, 0, breite, hoehe);
  URL.revokeObjectURL(url);
  return new Promise((ok) => c.toBlob(ok, 'image/png'));
}

const deflateAsync = typeof CompressionStream === 'function'
  ? async (u8) => new Uint8Array(await new Response(new Blob([u8]).stream().pipeThrough(new CompressionStream('deflate-raw'))).arrayBuffer())
  : null;

async function exportiere(art) {
  if (!ergebnis) return;
  const name = dateiname();
  const knopf = $(art);
  knopf.disabled = true;
  try {
    if (art === 'pdf') {
      await teilen([new File([seitenAlsPdf(ergebnis.seiten)], `${name}.pdf`, { type: 'application/pdf' })]);
    } else if (art === 'png') {
      const n = ergebnis.seiten.length;
      const dateien = [];
      for (let i = 0; i < n; i++) {
        const blob = await alsPng(seiteAlsSvg(ergebnis.seiten[i]));
        dateien.push(new File([blob], n > 1 ? `${name} ${i + 1}.png` : `${name}.png`, { type: 'image/png' }));
      }
      await teilen(dateien);
    } else {
      const zip = await seitenAlsGoodnotesAsync(ergebnis.seiten, { titel: name, deflateAsync });
      await teilen([new File([zip], `${name}.goodnotes`, { type: 'application/octet-stream' })]);
    }
  } catch (e) {
    melde(`Export hat nicht geklappt: ${e.message}`);
  } finally {
    knopf.disabled = false;
  }
}

// ------------------------------------------------------------ Bedienung

async function einfuegen() {
  const text = $('text');
  try {
    const neu = await navigator.clipboard.readText();
    if (!neu) { melde('Die Zwischenablage ist leer.'); return; }
    const a = text.selectionStart ?? text.value.length;
    const b = text.selectionEnd ?? text.value.length;
    text.value = text.value.slice(0, a) + neu + text.value.slice(b);
    text.selectionStart = text.selectionEnd = a + neu.length;
    localStorage.setItem(SCHLUESSEL.text, text.value);
    setzenJetzt();
  } catch {
    melde('Einfügen ging nicht. Finger lange ins Textfeld halten, dann "Einsetzen".');
    text.focus();
  }
}

let meldungTimer = null;
// aktion: { text, beiKlick } für einen Knopf in der Meldung, etwa "Rückgängig"
function melde(text, aktion) {
  const m = $('meldung');
  m.replaceChildren(document.createTextNode(text));
  if (aktion) {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'meldung-aktion';
    b.textContent = aktion.text;
    b.addEventListener('click', () => { m.hidden = true; aktion.beiKlick(); });
    m.append(b);
  }
  m.hidden = false;
  clearTimeout(meldungTimer);
  meldungTimer = setTimeout(() => { m.hidden = true; }, aktion ? 8000 : 3200);
}

const ANSICHTEN = ['schreiben', 'zeichen', 'vorlage'];
const ansichtAusAdresse = () => (ANSICHTEN.includes(location.hash.slice(1)) ? location.hash.slice(1) : 'schreiben');

function zeigeAnsicht(name) {
  const ansicht = ANSICHTEN.includes(name) && freigegeben() ? name : 'schreiben';
  document.body.dataset.ansicht = ansicht;
  for (const b of $('ansicht').querySelectorAll('button')) b.setAttribute('aria-selected', String(b.dataset.ansicht === ansicht));
  if (ansicht === 'zeichen') editor.zeigen();
  if (ansicht === 'vorlage') vorlage.zeigen();
  if (ansicht === 'schreiben') {
    const stand = vorlage.zwischenstand();
    $('start-vorlage').textContent = stand ? `Weiter ausfüllen · ${stand}` : 'Handschrift anlegen';
  }
  if (ansichtAusAdresse() !== ansicht) {
    history.replaceState(null, '', ansicht === 'schreiben' ? location.pathname + location.search : `#${ansicht}`);
  }
}

// PIN prüfen; nach fünf falschen Versuchen eine halbe Minute Pause
let fehlversuche = 0;
let pauseBis = 0;
async function pinEingegeben(e) {
  e.preventDefault();
  const feld = $('pin-eingabe');
  const fehlerText = $('pin-fehler');
  const zeigeFehler = (t) => { fehlerText.textContent = t; fehlerText.hidden = false; };
  if (Date.now() < pauseBis) {
    zeigeFehler(`Zu viele Versuche. Warte noch ${Math.ceil((pauseBis - Date.now()) / 1000)} Sekunden.`);
    return;
  }
  $('pin-knopf').disabled = true;
  try {
    if (await pinPruefen(feld.value)) {
      localStorage.setItem(SCHLUESSEL.freigabe, PIN.hash);
      fehlversuche = 0;
      feld.value = '';
      fehlerText.hidden = true;
      zeigeStatus();
      zeigeAnsicht('schreiben');
      melde('Freigeschaltet.');
    } else {
      fehlversuche += 1;
      if (fehlversuche >= 5) { pauseBis = Date.now() + 30000; fehlversuche = 0; }
      zeigeFehler('Die PIN stimmt nicht.');
      const feldRahmen = feld.closest('.pin-feld');
      feldRahmen.classList.remove('falsch');
      void feldRahmen.offsetWidth;
      feldRahmen.classList.add('falsch');
      feld.select();
    }
  } catch (err) {
    zeigeFehler(err.message);
  } finally {
    $('pin-knopf').disabled = false;
  }
}

function speichereEinst() {
  localStorage.setItem(SCHLUESSEL.einst, JSON.stringify(einst));
}

function bindeAuswahl(id, feld) {
  const gruppe = $(id);
  const markiere = () => {
    for (const b of gruppe.querySelectorAll('button')) b.setAttribute('aria-checked', String(b.dataset.wert === einst[feld]));
  };
  gruppe.addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    einst[feld] = b.dataset.wert;
    markiere();
    randVerfuegbar();
    speichereEinst();
    setzenJetzt();
  });
  markiere();
}

// Die Randlinie gibt es nur auf liniertem Papier
function randVerfuegbar() {
  const an = einst.papier === 'liniert';
  $('rand').disabled = !an;
  $('rand').closest('.gruppe').style.opacity = an ? '' : '.45';
}

function binde() {
  bindeAuswahl('papier', 'papier');
  bindeAuswahl('farbe', 'farbe');
  for (const id of ['groesse', 'dicke']) {
    $(id).value = einst[id];
    $(id).addEventListener('input', () => { einst[id] = $(id).value; speichereEinst(); spaeter(); });
  }
  $('rand').checked = !!einst.rand;
  randVerfuegbar();
  $('rand').addEventListener('change', () => { einst.rand = $('rand').checked; speichereEinst(); setzenJetzt(); });

  const text = $('text');
  text.value = localStorage.getItem(SCHLUESSEL.text) ?? '';
  text.addEventListener('input', () => { localStorage.setItem(SCHLUESSEL.text, text.value); spaeter(); });

  $('einfuegen').addEventListener('click', einfuegen);
  $('text').closest('.editor').addEventListener('click', (e) => {
    if (e.target.closest('button, a, label, input, code')) return;
    if (e.target !== text) text.focus();
  });

  $('zurueck').addEventListener('click', () => { seite = Math.max(0, seite - 1); zeigeSeite(); });
  $('vor').addEventListener('click', () => { seite = Math.min((ergebnis?.seiten.length ?? 1) - 1, seite + 1); zeigeSeite(); });
  $('wuerfeln').addEventListener('click', () => { einst.seed = neuerSeed(); speichereEinst(); setzenJetzt(); });
  $('hilfe-knopf').addEventListener('click', () => {
    const h = $('hilfe');
    h.hidden = !h.hidden;
    $('hilfe-knopf').setAttribute('aria-expanded', String(!h.hidden));
  });
  for (const art of ['png', 'pdf', 'goodnotes']) $(art).addEventListener('click', () => exportiere(art));

  $('ansicht').addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (b) zeigeAnsicht(b.dataset.ansicht);
  });
  window.addEventListener('hashchange', () => zeigeAnsicht(ansichtAusAdresse()));
  $('sichern').addEventListener('click', handschriftSichern);
  editor = zeichenEditor({ holeSchrift: () => schrift, setzeSchrift, melde });
  vorlage = vorlageAnsicht({ uebernehmen, sichern: handschriftSichern, melde, zeige: zeigeAnsicht });
  $('start-vorlage').addEventListener('click', () => zeigeAnsicht('vorlage'));
  $('start-pin').addEventListener('submit', pinEingegeben);
  $('zur-vorlage').addEventListener('click', () => zeigeAnsicht('vorlage'));

  $('datei-handschrift').addEventListener('change', async (e) => {
    const datei = e.target.files?.[0];
    if (!datei || !freigegeben()) return;
    try {
      setzeSchrift(pruefeHandschrift(JSON.parse(await datei.text())));
      editor.aktualisieren();
      if (document.body.dataset.ansicht === 'vorlage') zeigeAnsicht('schreiben');
      melde('Handschrift geladen');
    } catch (err) {
      melde(err.message);
    }
    e.target.value = '';
  });
}

async function start() {
  binde();
  schrift = await handschriftLaden();
  zeigeStatus();
  zeichneMarke();
  setzenJetzt();
  zeigeAnsicht(ansichtAusAdresse());
  heldZeigen();
  if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost')) {
    navigator.serviceWorker.register('sw.js').catch(() => {});
  }
}

start();
