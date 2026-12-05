// Perlindungan CSRF:
//  - Pengguna masuk: token per sesi (kolom sesi.csrf) di field _csrf.
//  - Form tamu (masuk/daftar): cookie s78_csrf acak bertanda tangan HMAC + field _csrf yang sama
//    (double submit). Tanda tangan mencegah penyerang menanam nilai cookie sembarang.
//  - Tambahan: tolak POST bila header Origin ada dan host-nya bukan host permintaan / BASE_URL.
import { tokenAcak, hmac, samaAman } from './auth.mjs';

export const COOKIE_CSRF_TAMU = 's78_csrf';
export const FIELD_CSRF = '_csrf';

function tanda(kunci, acak) {
  return hmac(kunci, 'csrf-tamu:' + acak).slice(0, 32);
}

export function buatTokenTamu(kunci) {
  const acak = tokenAcak(24);
  return `${acak}.${tanda(kunci, acak)}`;
}

export function tokenTamuSah(kunci, token) {
  if (typeof token !== 'string' || token.length < 10 || token.length > 120) return false;
  const i = token.indexOf('.');
  if (i < 1) return false;
  return samaAman(token.slice(i + 1), tanda(kunci, token.slice(0, i)));
}

/** Token sesi (pengguna masuk) cocok? */
export function cekCsrfSesi(sesi, kiriman) {
  return Boolean(sesi) && typeof kiriman === 'string' && samaAman(kiriman, sesi.csrf);
}

/** Token tamu (double submit) cocok? */
export function cekCsrfTamu(kunci, cookieTamu, kiriman) {
  return typeof kiriman === 'string' && tokenTamuSah(kunci, cookieTamu) && samaAman(kiriman, cookieTamu);
}

/**
 * Header Origin: kosong/tidak ada → lolos (dilindungi token). Bila ada, host-nya harus sama dengan
 * host permintaan atau host BASE_URL. "null" dan skema selain http(s) ditolak.
 */
export function originSah(originHeader, hostHeader, baseHost) {
  if (originHeader === undefined || originHeader === null || originHeader === '') return true;
  let host;
  try {
    const u = new URL(String(originHeader));
    if (u.protocol !== 'http:' && u.protocol !== 'https:') return false;
    host = u.host.toLowerCase();
  } catch {
    return false;
  }
  const hostPermintaan = String(hostHeader || '').trim().toLowerCase();
  return (hostPermintaan !== '' && host === hostPermintaan) || host === baseHost;
}
