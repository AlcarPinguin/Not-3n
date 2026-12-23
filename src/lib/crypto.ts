// AES-256-GCM. Ein zufälliger Datenschlüssel verschlüsselt die Daten; der Code der Lehrkraft
// (PBKDF2-SHA-256) verschlüsselt nur diesen Datenschlüssel.
export interface Box { iv: Uint8Array; ct: Uint8Array }
export interface Vault { salt: Uint8Array; iter: number; key: Box }
export const ITER = 600_000;
const te = new TextEncoder(), td = new TextDecoder();
const bs = (u: Uint8Array) => u as unknown as BufferSource;
const rand = (n: number) => crypto.getRandomValues(new Uint8Array(n));

async function kek(code: string, salt: Uint8Array, iter: number) {
  const k = await crypto.subtle.importKey('raw', bs(te.encode(code.normalize('NFC'))), 'PBKDF2', false, ['deriveKey']);
  return crypto.subtle.deriveKey({ name: 'PBKDF2', hash: 'SHA-256', salt: bs(salt), iterations: iter }, k, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
}
async function enc(k: CryptoKey, data: Uint8Array, label: string): Promise<Box> {
  const iv = rand(12);
  return { iv, ct: new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv: bs(iv), additionalData: bs(te.encode(label)) }, k, bs(data))) };
}
async function dec(k: CryptoKey, b: Box, label: string) {
  return new Uint8Array(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: bs(b.iv), additionalData: bs(te.encode(label)) }, k, bs(b.ct)));
}
export const sealJson = (k: CryptoKey, v: unknown, label: string) => enc(k, te.encode(JSON.stringify(v)), label);
export const openJson = async (k: CryptoKey, b: Box, label: string) => JSON.parse(td.decode(await dec(k, b, label)));

/** Codes und Passwörter schützen auch Dateien, die jemand in Ruhe durchprobieren könnte. Kurze Zahlen fallen in Minuten. */
export function weak(code: string, min: number): string | null {
  if (code.length < min) return `Mindestens ${min} Zeichen.`;
  if (/^\d+$/.test(code)) return 'Bitte nicht nur Ziffern verwenden.';
  if (new Set(code.toLowerCase()).size < 5 || /^(passwor[td]|qwert[zy]|abcdef|123456|not-?3n)/i.test(code)) return 'Das ist zu leicht zu erraten.';
  return null;
}
/** Der Datenschlüssel muss exportierbar sein, damit der Code geändert werden kann. */
const imp = (r: Uint8Array) => crypto.subtle.importKey('raw', bs(r), 'AES-GCM', true, ['encrypt', 'decrypt']);
export async function wrap(k: CryptoKey, code: string, iter = ITER): Promise<Vault> {
  const salt = rand(16), r = new Uint8Array(await crypto.subtle.exportKey('raw', k));
  return { salt, iter, key: await enc(await kek(code, salt, iter), r, 'vault') };
}
export async function createVault(code: string, iter = ITER) { const key = await imp(rand(32)); return { key, vault: await wrap(key, code, iter) }; }
/** Wirft bei falschem Code. */
export async function unlock(v: Vault, code: string) {
  let r: Uint8Array;
  try { r = await dec(await kek(code, v.salt, v.iter), v.key, 'vault'); } catch { throw new WrongCode(); }
  return imp(r);
}
export class WrongCode extends Error { constructor() { super('Der Code oder das Passwort ist nicht richtig.'); } }

const b64 = (u: Uint8Array) => { let s = ''; for (let i = 0; i < u.length; i += 8192) s += String.fromCharCode(...u.subarray(i, i + 8192)); return btoa(s); };
const un64 = (s: string) => Uint8Array.from(atob(s), c => c.charCodeAt(0));
const boxOut = (b: Box) => ({ iv: b64(b.iv), ct: b64(b.ct) });
const boxIn = (b: { iv: string; ct: string }): Box => ({ iv: un64(b.iv), ct: un64(b.ct) });
const FORMAT = 'notenbuch-sicherung';

export async function makeBackup(k: CryptoKey, v: Vault, state: unknown, created: string, sync = false) {
  return JSON.stringify({ format: FORMAT, v: 1, ...(sync ? { sync: true } : {}), created, vault: { salt: b64(v.salt), iter: v.iter, key: boxOut(v.key) }, data: boxOut(await sealJson(k, state, 'backup')) });
}
export function readBackup(text: string): { vault: Vault; data: Box; created: string; sync: boolean } {
  try {
    const j = JSON.parse(text);
    if (j.format !== FORMAT || j.v !== 1) throw 0;
    const iter = Number(j.vault.iter);
    if (!(iter >= 1000 && iter <= 5_000_000)) throw 0;
    return { created: String(j.created), sync: j.sync === true, vault: { salt: un64(j.vault.salt), iter, key: boxIn(j.vault.key) }, data: boxIn(j.data) };
  } catch { throw new Error('Das ist keine Datei von Not-3n.'); }
}
