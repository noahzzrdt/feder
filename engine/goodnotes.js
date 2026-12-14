// .goodnotes-Schreiber (GoodNotes 6, Schema 24). Jeder Strich wird ein nativer Stiftstrich:
// in GoodNotes radierbar, markierbar, mit dem Lasso verschiebbar.
//
// Aufbau abgeleitet aus einer Datei, die GoodNotes nachweislich öffnet (docs/goodnotes-format.md):
//   ZIP mit schema.pb, document.info.pb, index.*.pb, notes/<Ebene>, attachments/<Papier-PDF>,
//   search/<id>, thumbnail.jpg. Alles Protobuf, Datensätze mit Varint-Längenpräfix.
//   Koordinaten in GoodNotes-Einheiten = PDF-Punkte mal 11/6.

import { seitenAlsPdf } from './pdf.js';

export const GN = 11 / 6;
const SCHEMA = 24;
const AUTOR_DOK = 8173599190576145691n;   // Geräte-Kennungen, wie in der Referenzdatei
const AUTOR_STRICH = 3319236565710045934n;
const VORLAGE_NAME = '9FE8F365-4BEE-5057-8573-1A56C77CAC19_a4_1_2E474389-1097-4683-9A1A-9E8F955D9AE3';
const VORSCHAU_JPG = '/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAA0JCgsKCA0LCgsODg0PEyAVExISEyccHhcgLikxMC4pLSwzOko+MzZGNywtQFdBRkxOUlNSMj5aYVpQYEpRUk//2wBDAQ4ODhMREyYVFSZPNS01T09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT0//wAARCAAGAAQDASIAAhEBAxEB/8QAHwAAAQUBAQEBAQEAAAAAAAAAAAECAwQFBgcICQoL/8QAtRAAAgEDAwIEAwUFBAQAAAF9AQIDAAQRBRIhMUEGE1FhByJxFDKBkaEII0KxwRVS0fAkM2JyggkKFhcYGRolJicoKSo0NTY3ODk6Q0RFRkdISUpTVFVWV1hZWmNkZWZnaGlqc3R1dnd4eXqDhIWGh4iJipKTlJWWl5iZmqKjpKWmp6ipqrKztLW2t7i5usLDxMXGx8jJytLT1NXW19jZ2uHi4+Tl5ufo6erx8vP09fb3+Pn6/8QAHwEAAwEBAQEBAQEBAQAAAAAAAAECAwQFBgcICQoL/8QAtREAAgECBAQDBAcFBAQAAQJ3AAECAxEEBSExBhJBUQdhcRMiMoEIFEKRobHBCSMzUvAVYnLRChYkNOEl8RcYGRomJygpKjU2Nzg5OkNERUZHSElKU1RVVldYWVpjZGVmZ2hpanN0dXZ3eHl6goOEhYaHiImKkpOUlZaXmJmaoqOkpaanqKmqsrO0tba3uLm6wsPExcbHyMnK0tPU1dbX2Nna4uPk5ebn6Onq8vP09fb3+Pn6/9oADAMBAAIRAxEAPwD06iiigD//2Q==';

const enc = new TextEncoder();

// ------------------------------------------------------------ Protobuf

class PB {
  constructor() { this.teile = []; this.laenge = 0; }
  _push(u8) { this.teile.push(u8); this.laenge += u8.length; return this; }
  _varint(v) {
    let x = BigInt(v);
    const out = [];
    do {
      let b = Number(x & 0x7fn);
      x >>= 7n;
      if (x > 0n) b |= 0x80;
      out.push(b);
    } while (x > 0n);
    return Uint8Array.from(out);
  }
  _key(f, w) { return this._push(this._varint((f << 3) | w)); }
  varint(f, v) { return this._key(f, 0)._push(this._varint(v)); }
  bytes(f, u8) { return this._key(f, 2)._push(this._varint(u8.length))._push(u8); }
  str(f, s) { return this.bytes(f, enc.encode(s)); }
  msg(f, pb) { return this.bytes(f, pb.bauen()); }
  f32(f, v) {
    const b = new Uint8Array(4);
    new DataView(b.buffer).setFloat32(0, v, true);
    return this._key(f, 5)._push(b);
  }
  f64(f, v) {
    const b = new Uint8Array(8);
    new DataView(b.buffer).setFloat64(0, v, true);
    return this._key(f, 1)._push(b);
  }
  bauen() {
    const out = new Uint8Array(this.laenge);
    let o = 0;
    for (const t of this.teile) { out.set(t, o); o += t.length; }
    return out;
  }
}
const pb = () => new PB();

/** Datensätze mit Varint-Längenpräfix hintereinander */
function datensaetze(liste) {
  const p = new PB();
  for (const r of liste) {
    const b = r.bauen();
    p._push(p._varint(b.length))._push(b);
  }
  return p.bauen();
}

// ------------------------------------------------------------ Stilblock (Apple LZ4)

// "tpl"-Block, bei allen Strichen der Referenz identisch bis auf die Breite (float ab Byte 40)
const TPL_KOPF = '74706c003e000000767541287629412853287575292941285328757575752929764128662900020000000000000000000000000000000000010000000000';
function hex(h) {
  const out = new Uint8Array(h.length / 2);
  for (let i = 0; i < out.length; i++) out[i] = parseInt(h.slice(2 * i, 2 * i + 2), 16);
  return out;
}
const TPL = hex(TPL_KOPF);

function stilBlock(breite) {
  const roh = TPL.slice();
  new DataView(roh.buffer).setFloat32(40, breite, true);
  // LZ4-Block nur aus Literalen (gültig: letzte Sequenz ohne Match)
  const n = roh.length;
  const lz = [0xf0];
  let rest = n - 15;
  while (rest >= 255) { lz.push(255); rest -= 255; }
  lz.push(rest);
  const block = Uint8Array.from([...lz, ...roh]);
  const out = new Uint8Array(12 + block.length + 4);
  const dv = new DataView(out.buffer);
  out.set(enc.encode('bv41'), 0);
  dv.setUint32(4, n, true);
  dv.setUint32(8, block.length, true);
  out.set(block, 12);
  out.set(enc.encode('bv4$'), 12 + block.length);
  return out;
}

// ------------------------------------------------------------ ZIP

const CRC_TAB = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();
function crc32(u8) {
  let c = 0xffffffff;
  for (let i = 0; i < u8.length; i++) c = CRC_TAB[(c ^ u8[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

/** eintraege: [{name, daten: Uint8Array, gepackt?: Uint8Array}], deflate: optional (u8) => Uint8Array (raw deflate) */
export function zipBauen(eintraege, { deflate = null, datum = new Date() } = {}) {
  const dosZeit = ((datum.getHours() << 11) | (datum.getMinutes() << 5) | (datum.getSeconds() >> 1)) & 0xffff;
  const dosDatum = (((datum.getFullYear() - 1980) << 9) | ((datum.getMonth() + 1) << 5) | datum.getDate()) & 0xffff;
  const lokal = [];
  const zentral = [];
  let offset = 0;
  for (const e of eintraege) {
    const name = enc.encode(e.name);
    const roh = e.daten ?? new Uint8Array(0);
    const crc = crc32(roh);
    const packen = roh.length > 0 && (e.gepackt != null || deflate != null);
    const daten = packen ? (e.gepackt ?? deflate(roh)) : roh;
    const methode = packen ? 8 : 0;
    const kopf = new Uint8Array(30 + name.length);
    const k = new DataView(kopf.buffer);
    k.setUint32(0, 0x04034b50, true);
    k.setUint16(4, 10, true);
    k.setUint16(6, 0, true);
    k.setUint16(8, methode, true);
    k.setUint16(10, dosZeit, true);
    k.setUint16(12, dosDatum, true);
    k.setUint32(14, crc, true);
    k.setUint32(18, daten.length, true);
    k.setUint32(22, roh.length, true);
    k.setUint16(26, name.length, true);
    kopf.set(name, 30);
    const z = new Uint8Array(46 + name.length);
    const c = new DataView(z.buffer);
    c.setUint32(0, 0x02014b50, true);
    c.setUint16(4, 20, true);
    c.setUint16(6, 10, true);
    c.setUint16(10, methode, true);
    c.setUint16(12, dosZeit, true);
    c.setUint16(14, dosDatum, true);
    c.setUint32(16, crc, true);
    c.setUint32(20, daten.length, true);
    c.setUint32(24, roh.length, true);
    c.setUint16(28, name.length, true);
    c.setUint32(42, offset, true);
    z.set(name, 46);
    lokal.push(kopf, daten);
    zentral.push(z);
    offset += kopf.length + daten.length;
  }
  const zLaenge = zentral.reduce((s, z) => s + z.length, 0);
  const ende = new Uint8Array(22);
  const d = new DataView(ende.buffer);
  d.setUint32(0, 0x06054b50, true);
  d.setUint16(8, eintraege.length, true);
  d.setUint16(10, eintraege.length, true);
  d.setUint32(12, zLaenge, true);
  d.setUint32(16, offset, true);
  const teile = [...lokal, ...zentral, ende];
  const out = new Uint8Array(teile.reduce((s, t) => s + t.length, 0));
  let o = 0;
  for (const t of teile) { out.set(t, o); o += t.length; }
  return out;
}

// ------------------------------------------------------------ Dokument

function farbeRgb(hexFarbe) {
  const h = hexFarbe.replace('#', '');
  return [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16) / 255);
}

function stdUuid() {
  if (globalThis.crypto?.randomUUID) return globalThis.crypto.randomUUID().toUpperCase();
  const h = () => Math.floor(Math.random() * 16).toString(16);
  return 'xxxxxxxx-xxxx-4xxx-8xxx-xxxxxxxxxxxx'.replace(/x/g, h).toUpperCase();
}

const B62 = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz';
function reihenfolge(i, n) {
  // gleichmäßig verteilte, lexikografisch steigende Schlüssel aus 5 Zeichen
  let v = Math.floor(((i + 1) / (n + 1)) * 62 ** 5);
  let s = '';
  for (let k = 0; k < 5; k++) { s = B62[v % 62] + s; v = Math.floor(v / 62); }
  return s;
}

/**
 * seiten: Ausgabe von setzen().seiten
 * opt: { titel, deflate, uuid, jetzt, papierPdf, breitenFaktor }
 * Rückgabe: Uint8Array (ZIP)
 */
export function seitenAlsGoodnotes(seiten, opt = {}) {
  const { eintraege, jetzt } = goodnotesEintraege(seiten, opt);
  return zipBauen(eintraege, { deflate: opt.deflate, datum: new Date(jetzt) });
}

/** Wie seitenAlsGoodnotes, aber mit asynchronem Packen (Browser: CompressionStream) */
export async function seitenAlsGoodnotesAsync(seiten, opt = {}) {
  const { eintraege, jetzt } = goodnotesEintraege(seiten, opt);
  if (opt.deflateAsync) {
    for (const e of eintraege) if (e.daten?.length) e.gepackt = await opt.deflateAsync(e.daten);
  }
  return zipBauen(eintraege, { datum: new Date(jetzt) });
}

function goodnotesEintraege(seiten, opt = {}) {
  const uuid = opt.uuid ?? stdUuid;
  const jetzt = opt.jetzt ?? Date.now();
  const titel = opt.titel ?? 'Feder';
  let zaehler = 0;
  const ver = (n = 1) => pb().varint(1, n).varint(2, Math.floor(Math.random() * 2 ** 32));
  const lww = (feld, wert, n = 1) => (typeof wert === 'string' ? pb().str(1, wert) : pb().f64(1, wert)).msg(2, ver(n));
  const stamp = (p, f10, f11, f13, f14) => p.f64(f10, jetzt + Math.random()).str(f11, uuid()).varint(f13, AUTOR_DOK).varint(f14, jetzt);

  const geo = seiten[0].geo;
  const W = geo.w * GN, H = geo.h * GN;
  const doc = uuid();
  const vorlage = uuid();
  const anhang = uuid();
  const umschlag = uuid();

  // Seiten-IDs enden auf 0, die zugehörige Strich-Ebene auf 1 (Konvention der Referenz)
  const seitenIds = seiten.map(() => uuid().slice(0, 35) + '0');
  const ebenenIds = seitenIds.map((s) => s.slice(0, 35) + '1');

  // Papier als PDF-Hintergrund (eine Seite ohne Striche)
  const papierPdf = opt.papierPdf ?? seitenAlsPdf([{ geo, striche: [] }]);

  // --- Ereignisse
  const ev = [];
  {
    const p = pb().str(1, doc).msg(2, lww(1, titel)).msg(3, pb().str(1, umschlag).msg(2, ver(2)))
      .msg(6, pb().str(1, 'P').msg(2, ver())).msg(7, pb().str(1, umschlag).msg(2, ver(2))).str(9, 'de_DE');
    stamp(p, 10, 11, 13, 14);
    p.bytes(17, new Uint8Array(0)).bytes(18, new Uint8Array(0)).msg(19, pb().msg(2, ver())).varint(20, SCHEMA);
    ev.push(pb().str(1, doc).msg(30, p));
  }
  {
    const p = pb().str(1, doc).msg(2, pb().str(1, 'Smoother 34').msg(2, ver(4)));
    stamp(p, 10, 11, 13, 14);
    ev.push(pb().str(1, doc).msg(31, p.varint(15, SCHEMA)));
  }
  {
    const p = pb().str(1, anhang).str(2, anhang).varint(5, papierPdf.length).str(6, doc)
      .f64(10, jetzt).str(11, uuid()).msg(12, pb().varint(1, 1).varint(2, 1))
      .varint(14, AUTOR_DOK).varint(15, jetzt).varint(16, SCHEMA);
    ev.push(pb().str(1, anhang).msg(6, p));
  }
  {
    const abstand = geo.abstand * GN;
    const p = pb().str(1, doc).str(2, vorlage).str(4, anhang).varint(5, 1).varint(6, 1).f64(7, abstand)
      .msg(8, pb().f32(1, W).f32(2, H)).str(9, VORLAGE_NAME)
      .f64(10, jetzt).str(11, uuid())
      .msg(12, pb().f64(1, abstand).msg(2, ver()))
      .msg(13, pb().varint(1, 1).msg(2, ver()))
      .varint(15, AUTOR_DOK).varint(16, jetzt)
      .msg(17, pb().varint(1, 1).msg(2, ver()))
      .msg(18, pb().msg(1, pb().msg(1, pb().f32(1, 44).f32(2, 58.666668)).msg(2, pb().f32(1, W - 88).f32(2, H - 117.33)))
        .f32(2, 28.416668).f32(3, 0.9166667).varint(5, 1))
      .msg(19, pb().msg(2, ver()))
      .varint(21, SCHEMA);
    ev.push(pb().str(1, vorlage).msg(2, p));
  }
  {
    const p = pb().str(2, doc).str(3, anhang);
    stamp(p, 10, 11, 13, 14);
    ev.push(pb().str(1, anhang).msg(105, p.varint(15, SCHEMA)));
  }
  seiten.forEach((_, i) => {
    const sid = seitenIds[i], eid = ebenenIds[i];
    const grau = pb().f32(1, 0.8666667).f32(2, 0.8666667).f32(3, 0.8666667).f32(4, 1);
    const weiss = pb().f32(1, 1).f32(2, 1).f32(3, 1).f32(4, 1);
    const p54 = pb().str(1, doc).str(2, sid).msg(3, pb().str(1, vorlage).msg(2, ver()))
      .msg(4, pb().str(1, reihenfolge(i, seiten.length)).msg(2, ver()));
    stamp(p54, 10, 11, 13, 14);
    p54.varint(15, SCHEMA).msg(17, pb().msg(1, pb().msg(2, pb().msg(1, grau).msg(2, weiss))).msg(2, ver()));
    ev.push(pb().str(1, sid).msg(54, p54));
    const p104 = pb().str(1, doc).str(2, eid).f64(10, jetzt).str(11, uuid()).str(13, 'de_DE').varint(14, 1)
      .str(15, uuid()).varint(17, AUTOR_DOK).varint(18, jetzt).varint(19, SCHEMA);
    ev.push(pb().str(1, eid).msg(104, p104));
    const p102 = pb().str(1, eid);
    stamp(p102, 10, 11, 13, 14);
    ev.push(pb().str(1, eid).msg(102, p102.varint(15, SCHEMA).str(16, doc)));
  });
  {
    const p = pb().str(1, doc).str(2, seitenIds[0]).str(3, `PagingViewServiceUpdater:${uuid()}`);
    stamp(p, 10, 11, 13, 14);
    ev.push(pb().str(1, doc).msg(10, p.varint(15, SCHEMA)));
  }

  // --- Strich-Ebenen
  const ebenen = seiten.map((seite) => {
    const recs = [];
    const strichVer = () => pb().varint(1, 2).varint(2, 2108236138);
    for (const s of seite.striche) {
      const id = uuid();
      const breite = s.w * GN * (opt.breitenFaktor ?? 1);
      const [r, g, b] = farbeRgb(s.f);
      const farbe = pb();
      if (r) farbe.f32(1, r);
      if (g) farbe.f32(2, g);
      if (b) farbe.f32(3, b);
      farbe.f32(4, 1);
      const punkte = pb();
      for (let i = 0; i < s.p.length; i += 2) punkte.msg(1, pb().f32(1, s.p[i] * GN).f32(2, s.p[i + 1] * GN));
      if (s.p.length === 2) punkte.msg(1, pb().f32(1, s.p[0] * GN + 0.05).f32(2, s.p[1] * GN));
      recs.push(pb().str(1, id).msg(2, strichVer()).varint(8, AUTOR_STRICH).varint(9, 6800000 + zaehler++)
        .varint(14, 5381).varint(16, SCHEMA));
      recs.push(pb().msg(7, pb().str(1, id).bytes(2, stilBlock(breite)).msg(4, farbe).bytes(6, new Uint8Array(0))
        .msg(7, pb().msg(1, pb().varint(2, 1780869381)))
        .msg(9, pb().msg(1, punkte).msg(5, pb().varint(2, 1)).f32(15, breite))
        .msg(15, strichVer()).bytes(20, new Uint8Array(0)).varint(21, SCHEMA)));
    }
    return datensaetze(recs);
  });

  // --- Indizes
  const indexNotes = datensaetze(ebenenIds.map((e) => pb().str(1, e).str(2, `notes/${e}`)));
  const indexAnh = datensaetze([pb().str(1, anhang).str(2, `attachments/${anhang}`)]);
  const indexSuche = datensaetze([pb().str(1, anhang).str(2, `search/${anhang}`).varint(3, 1)]);
  const suche = datensaetze([pb().varint(2, 1).bytes(3, new Uint8Array(0))]);
  const jpg = Uint8Array.from(atob(VORSCHAU_JPG), (c) => c.charCodeAt(0));

  const eintraege = [
    { name: 'schema.pb', daten: pb().varint(1, SCHEMA).bauen() },
    { name: 'document.info.pb', daten: new Uint8Array(0) },
    { name: 'index.notes.pb', daten: indexNotes },
    { name: 'index.attachments.pb', daten: indexAnh },
    { name: 'index.search.pb', daten: indexSuche },
    { name: 'index.events.pb', daten: datensaetze(ev) },
    { name: 'notes/' },
    ...ebenenIds.map((e, i) => ({ name: `notes/${e}`, daten: ebenen[i] })),
    { name: 'attachments/' },
    { name: `attachments/${anhang}`, daten: papierPdf },
    { name: 'search/' },
    { name: `search/${anhang}`, daten: suche },
    { name: 'thumbnail.jpg', daten: jpg },
  ];
  return { eintraege, jetzt };
}
