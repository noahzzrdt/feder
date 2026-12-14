// Feder: Oberfläche. Alles läuft im Browser, Text und Handschrift bleiben auf dem Gerät.

import { setzen, seiteAlsSvg, seitenAlsPdf, seitenAlsGoodnotesAsync, strichPfad } from '../engine/index.js';

const $ = (id) => document.getElementById(id);
const SCHLUESSEL = { text: 'feder.text', einst: 'feder.einstellungen', schrift: 'feder.handschrift' };
const neuerSeed = () => Math.random().toString(36).slice(2, 8);

const einst = {
  papier: 'liniert', farbe: 'schwarz', groesse: 1, dicke: 1, rand: true, seed: neuerSeed(),
  ...JSON.parse(localStorage.getItem(SCHLUESSEL.einst) || '{}'),
};
let schrift = null;
let ergebnis = null;
let seite = 0;
let fehler = null;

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
  try { localStorage.setItem(SCHLUESSEL.schrift, JSON.stringify(json)); } catch { /* zu groß, bleibt im Speicher */ }
}

function pruefeHandschrift(json) {
  if (!json || typeof json !== 'object' || !json.zeichen || !Object.keys(json.zeichen).length) {
    throw new Error('Das ist keine Feder-Handschrift (handschrift.json).');
  }
  return json;
}

function zeigeStatus() {
  if (!schrift) {
    $('status').textContent = 'Keine Handschrift geladen';
    return;
  }
  const n = Object.keys(schrift.zeichen).length;
  const v = Object.values(schrift.zeichen).reduce((s, x) => s + x.length, 0);
  $('status').textContent = `${schrift.name || 'Handschrift'} · ${n} Zeichen · ${v} Varianten`;
}

function zeichneMarke() {
  if (!schrift) return;
  try {
    const { seiten } = setzen('Feder', schrift, { papier: 'blanko', seed: 'marke', rand: false, groesse: 2.2 });
    const st = seiten[0].striche;
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (const s of st) for (let i = 0; i < s.p.length; i += 2) {
      x0 = Math.min(x0, s.p[i]); x1 = Math.max(x1, s.p[i]);
      y0 = Math.min(y0, s.p[i + 1]); y1 = Math.max(y1, s.p[i + 1]);
    }
    const pad = 3;
    const pfade = st.map((s) => `<path d="${strichPfad(s.p)}" stroke="#22201c" stroke-width="${s.w * 1.4}" fill="none" stroke-linecap="round" stroke-linejoin="round"/>`).join('');
    $('marke').innerHTML = `<svg viewBox="${x0 - pad} ${y0 - pad} ${x1 - x0 + 2 * pad} ${y1 - y0 + 2 * pad}" role="img" aria-label="Feder">${pfade}</svg>`;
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
function melde(text) {
  const m = $('meldung');
  m.textContent = text;
  m.hidden = false;
  clearTimeout(meldungTimer);
  meldungTimer = setTimeout(() => { m.hidden = true; }, 3200);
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

  $('datei-handschrift').addEventListener('change', async (e) => {
    const datei = e.target.files?.[0];
    if (!datei) return;
    try {
      schrift = pruefeHandschrift(JSON.parse(await datei.text()));
      speichereHandschrift(schrift);
      zeigeStatus();
      zeichneMarke();
      setzenJetzt();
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
  if (!schrift) melde('Lade zuerst deine Handschrift (handschrift.json).');
  if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost')) {
    navigator.serviceWorker.register('sw.js').catch(() => {});
  }
}

start();
