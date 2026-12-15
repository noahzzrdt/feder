// PIN zum Freischalten: Wer noch keine Handschrift hat, muss sie einmal eingeben.
//
// Ehrlich gesagt ist das eine Tür ohne Schloss: Feder läuft komplett im Browser, wer sich mit
// den Entwicklerwerkzeugen auskennt, kommt daran vorbei. Die PIN hält Gelegenheitsbesucher fern.
// Im Code steht deshalb nur ein gesalzener PBKDF2-Hash, nie die PIN selbst.
//
// Neue PIN: Hash mit neuem Salz erzeugen (siehe pinHash) und hier eintragen.
// Danach müssen Geräte ohne Handschrift die neue PIN eingeben.

export const PIN = {
  salz: 'e0ae864510e311e02693f9561bca6865',
  runden: 300000,
  hash: '92f9ffaf75e4dbaa2db950de5bf964424157a7dad6b5199af15c7e359991da62',
};

const hex = (buf) => [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');

export async function pinHash(pin, salz, runden) {
  const subtle = globalThis.crypto?.subtle;
  if (!subtle) throw new Error('Die PIN lässt sich nur über https prüfen.');
  const enc = new TextEncoder();
  const schluessel = await subtle.importKey('raw', enc.encode(String(pin)), 'PBKDF2', false, ['deriveBits']);
  const bits = await subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: enc.encode(salz), iterations: runden }, schluessel, 256);
  return hex(bits);
}

// Leerzeichen und Trennzeichen aus der Eingabe fallen weg, "1234 5678" zählt wie "12345678"
export function pinBereinigen(eingabe) {
  return String(eingabe ?? '').replace(/[\s.\-/]/g, '');
}

export async function pinPruefen(eingabe, ziel = PIN) {
  const pin = pinBereinigen(eingabe);
  if (!pin) return false;
  return (await pinHash(pin, ziel.salz, ziel.runden)) === ziel.hash;
}
