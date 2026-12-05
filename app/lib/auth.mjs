// Kata sandi: scrypt (N=16384, r=8, p=1, keylen 64, garam 16 byte).
// Format tersimpan: scrypt$16384$8$1$<garam base64>$<hash base64>
import crypto from 'node:crypto';

const N = 16384;
const R = 8;
const P = 1;
const KEYLEN = 64;
const MAXMEM = 64 * 1024 * 1024;

export const SANDI_MIN = 8;
export const SANDI_MAKS = 200;

function scryptAsync(sandi, garam, n, r, p, keylen) {
  return new Promise((resolve, reject) => {
    crypto.scrypt(sandi, garam, keylen, { N: n, r, p, maxmem: MAXMEM }, (err, kunci) => (err ? reject(err) : resolve(kunci)));
  });
}

export async function hashSandi(sandi) {
  if (typeof sandi !== 'string' || !sandi.length) throw new Error('Sandi kosong');
  const garam = crypto.randomBytes(16);
  const kunci = await scryptAsync(sandi.normalize('NFKC'), garam, N, R, P, KEYLEN);
  return `scrypt$${N}$${R}$${P}$${garam.toString('base64')}$${kunci.toString('base64')}`;
}

/** Hash tiruan untuk menyamakan waktu saat email tidak terdaftar. */
let hashTiruan = null;
async function hashPembanding() {
  if (!hashTiruan) hashTiruan = await hashSandi(crypto.randomBytes(18).toString('base64'));
  return hashTiruan;
}

/**
 * Periksa sandi terhadap hash tersimpan. Bila `tersimpan` kosong (pengguna tidak ada),
 * tetap jalankan scrypt pada hash tiruan agar waktu respons serupa, lalu kembalikan false.
 */
export async function cocokSandi(sandi, tersimpan) {
  const target = tersimpan || (await hashPembanding());
  const bagian = String(target).split('$');
  if (bagian.length !== 6 || bagian[0] !== 'scrypt') return false;
  const n = Number(bagian[1]);
  const r = Number(bagian[2]);
  const p = Number(bagian[3]);
  if (![n, r, p].every((x) => Number.isInteger(x) && x > 0) || n > 1 << 20 || r > 32 || p > 16) return false;
  const garam = Buffer.from(bagian[4], 'base64');
  const harap = Buffer.from(bagian[5], 'base64');
  if (!harap.length) return false;
  let kunci;
  try {
    kunci = await scryptAsync(String(sandi ?? '').normalize('NFKC'), garam, n, r, p, harap.length);
  } catch {
    return false;
  }
  const sama = kunci.length === harap.length && crypto.timingSafeEqual(kunci, harap);
  return Boolean(tersimpan) && sama;
}

/** Sandi acak mudah dibaca (tanpa huruf/angka mirip: 0 O 1 l I). */
export function sandiAcak(panjang = 14) {
  const abjad = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789';
  const batas = 256 - (256 % abjad.length);
  let out = '';
  while (out.length < panjang) {
    const b = crypto.randomBytes(panjang * 2);
    for (const x of b) {
      if (x < batas && out.length < panjang) out += abjad[x % abjad.length];
    }
  }
  return out;
}

/** Token acak base64url (bawaan 32 byte → 43 karakter). */
export function tokenAcak(byte = 32) {
  return crypto.randomBytes(byte).toString('base64url');
}

export function sha256(s) {
  return crypto.createHash('sha256').update(String(s)).digest('base64url');
}

/** Bandingkan dua string dengan waktu tetap. */
export function samaAman(a, b) {
  const x = Buffer.from(String(a ?? ''), 'utf8');
  const y = Buffer.from(String(b ?? ''), 'utf8');
  if (x.length !== y.length || !x.length) return false;
  return crypto.timingSafeEqual(x, y);
}

export function hmac(kunci, data) {
  return crypto.createHmac('sha256', kunci).update(String(data)).digest('base64url');
}
