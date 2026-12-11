// Client-side decryption. Mirrors pipelines/web/encrypt.py exactly:
//   key = PBKDF2-SHA256(passphrase, salt, iterations) -> AES-256-GCM (non-extractable CryptoKey)
//   file = "FTAE" | 0x01 | IV(12) | ciphertext||tag(16), AAD = aad_prefix + published file name
//   payload = "FTAB" | u32le header length | JSON {files:[{name,offset,length}]} | bytes
const MAGIC = [0x46, 0x54, 0x41, 0x45]; // FTAE
const CMAGIC = [0x46, 0x54, 0x41, 0x42]; // FTAB
const enc = new TextEncoder();

function b64ToBytes(b64) {
  const s = atob(b64);
  const out = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) out[i] = s.charCodeAt(i);
  return out;
}

export async function deriveKey(passphrase, keyinfo) {
  if (!globalThis.crypto?.subtle) throw new Error('WebCrypto unavailable: open the site over https (or localhost).');
  if (keyinfo.kdf !== 'PBKDF2' || keyinfo.hash !== 'SHA-256' || keyinfo.cipher !== 'AES-256-GCM') {
    throw new Error('Unsupported key info');
  }
  if (!(keyinfo.iterations >= 300000)) throw new Error('Key info below the PBKDF2 iteration floor');
  const base = await crypto.subtle.importKey('raw', enc.encode(passphrase), 'PBKDF2', false, ['deriveKey']);
  return crypto.subtle.deriveKey(
    { name: 'PBKDF2', hash: 'SHA-256', salt: b64ToBytes(keyinfo.salt), iterations: keyinfo.iterations },
    base, { name: 'AES-GCM', length: 256 }, false, ['decrypt']);
}

export async function decryptFile(key, keyinfo, name, buf) {
  const b = new Uint8Array(buf);
  for (let i = 0; i < 4; i++) if (b[i] !== MAGIC[i]) throw new Error(`${name}: not an encrypted bundle`);
  if (b[4] !== 1) throw new Error(`${name}: unsupported version ${b[4]}`);
  const iv = b.subarray(5, 17);
  const ct = b.subarray(17);
  const pt = await crypto.subtle.decrypt(
    { name: 'AES-GCM', iv, additionalData: enc.encode(keyinfo.aad_prefix + name), tagLength: 128 }, key, ct);
  return new Uint8Array(pt);
}

export function unpackContainer(u8) {
  for (let i = 0; i < 4; i++) if (u8[i] !== CMAGIC[i]) throw new Error('not a bundle container');
  const hl = new DataView(u8.buffer, u8.byteOffset + 4, 4).getUint32(0, true);
  const header = JSON.parse(new TextDecoder().decode(u8.subarray(8, 8 + hl)));
  const base = 8 + hl;
  const out = {};
  for (const f of header.files) out[f.name] = u8.slice(base + f.offset, base + f.offset + f.length);
  return out;
}

export async function sha256Hex(buf) {
  const h = new Uint8Array(await crypto.subtle.digest('SHA-256', buf));
  return Array.from(h, (x) => x.toString(16).padStart(2, '0')).join('');
}
