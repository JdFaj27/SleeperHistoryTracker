// Encryption shared by the importer (Node) and the website (browser).
// File format: gzip(JSON) -> AES-256-GCM. The key is derived from the league
// passcode with PBKDF2-SHA256. The passcode itself is never written anywhere.
const ITERATIONS = 600000;
const enc = new TextEncoder(), dec = new TextDecoder();

export const MIN_PASSCODE = 12;

function toB64(bytes) {
  let s = '';
  for (let i = 0; i < bytes.length; i += 32768) s += String.fromCharCode(...bytes.subarray(i, i + 32768));
  return btoa(s);
}
const fromB64 = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));

async function pipe(bytes, stream) {
  return new Uint8Array(await new Response(new Blob([bytes]).stream().pipeThrough(stream)).arrayBuffer());
}

async function deriveKey(passcode, salt, iterations) {
  const base = await crypto.subtle.importKey('raw', enc.encode(passcode.normalize('NFKC').trim()), 'PBKDF2', false, ['deriveKey']);
  return crypto.subtle.deriveKey({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations }, base,
    { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
}

export async function encryptJson(value, passcode) {
  if (passcode.trim().length < MIN_PASSCODE) throw new Error(`The passcode must be at least ${MIN_PASSCODE} characters.`);
  const salt = crypto.getRandomValues(new Uint8Array(16)), iv = crypto.getRandomValues(new Uint8Array(12));
  const key = await deriveKey(passcode, salt, ITERATIONS);
  const packed = await pipe(enc.encode(JSON.stringify(value)), new CompressionStream('gzip'));
  const data = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, packed));
  return { format: 'league-hof-encrypted', v: 1, cipher: 'AES-256-GCM', kdf: 'PBKDF2-SHA256', iterations: ITERATIONS,
    salt: toB64(salt), iv: toB64(iv), data: toB64(data) };
}

export async function decryptJson(file, passcode) {
  if (file?.format !== 'league-hof-encrypted') throw new Error('This is not a league data file.');
  const key = await deriveKey(passcode, fromB64(file.salt), file.iterations);
  let packed;
  try { packed = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: fromB64(file.iv) }, key, fromB64(file.data)); }
  catch { const e = new Error('That passcode does not open the league file.'); e.code = 'BAD_PASSCODE'; throw e; }
  return JSON.parse(dec.decode(await pipe(new Uint8Array(packed), new DecompressionStream('gzip'))));
}
