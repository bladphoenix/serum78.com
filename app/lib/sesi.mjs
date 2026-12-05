// Sesi masuk (cookie s78_sesi; basis data hanya menyimpan SHA-256 dari id) dan pesan flash
// (cookie s78_flash bertanda tangan HMAC).
import { tokenAcak, sha256, hmac, samaAman } from './auth.mjs';

export const COOKIE_SESI = 's78_sesi';
export const COOKIE_FLASH = 's78_flash';
const HARI_MS = 24 * 3600 * 1000;
const POLA_ID = /^[A-Za-z0-9_-]{43}$/;

// ------------------------------------------------------------------ cookie

export function parseCookie(header) {
  const out = Object.create(null);
  if (!header) return out;
  for (const bagian of String(header).split(';')) {
    const i = bagian.indexOf('=');
    if (i < 1) continue;
    const k = bagian.slice(0, i).trim();
    let v = bagian.slice(i + 1).trim();
    if (v.length >= 2 && v.startsWith('"') && v.endsWith('"')) v = v.slice(1, -1);
    if (!k || k in out) continue;
    try { out[k] = decodeURIComponent(v); } catch { out[k] = v; }
  }
  return out;
}

export function serialCookie(nama, nilai, { maxAge, path = '/', httpOnly = true, sameSite = 'Lax', secure = false } = {}) {
  let s = `${nama}=${encodeURIComponent(nilai)}; Path=${path}`;
  if (maxAge !== undefined) {
    s += `; Max-Age=${Math.max(0, Math.floor(maxAge))}`;
    if (maxAge <= 0) s += '; Expires=Thu, 01 Jan 1970 00:00:00 GMT';
  }
  if (httpOnly) s += '; HttpOnly';
  if (sameSite) s += `; SameSite=${sameSite}`;
  if (secure) s += '; Secure';
  return s;
}

// ------------------------------------------------------------------ sesi

/** Buat sesi baru (id acak 32 byte). Kembalikan id mentah untuk cookie. */
export function buatSesi(db, penggunaId, { ip = null, ua = null, hari = 30 } = {}) {
  const id = tokenAcak(32);
  const csrf = tokenAcak(32);
  const kini = Date.now();
  const kedaluwarsa = new Date(kini + hari * HARI_MS).toISOString();
  db.run(
    'INSERT INTO sesi (id_hash, pengguna_id, csrf, dibuat, kedaluwarsa, ip, ua) VALUES (?, ?, ?, ?, ?, ?, ?)',
    sha256(id), penggunaId, csrf, new Date(kini).toISOString(), kedaluwarsa, ip ? String(ip).slice(0, 64) : null, ua ? String(ua).slice(0, 200) : null
  );
  return { id, csrf, kedaluwarsa };
}

/** Muat sesi + pengguna dari id mentah. Sesi kedaluwarsa atau pengguna nonaktif → dihapus, null. */
export function muatSesi(db, id) {
  if (!id || !POLA_ID.test(id)) return null;
  const idHash = sha256(id);
  const s = db.get(
    `SELECT s.id_hash, s.csrf, s.dibuat, s.kedaluwarsa,
            p.id, p.email, p.nama, p.peran, p.profesi, p.provinsi, p.aktif, p.wajib_ganti_sandi
       FROM sesi s JOIN pengguna p ON p.id = s.pengguna_id
      WHERE s.id_hash = ?`, idHash
  );
  if (!s) return null;
  if (s.kedaluwarsa <= new Date().toISOString() || !s.aktif) {
    db.run('DELETE FROM sesi WHERE id_hash = ?', idHash);
    return null;
  }
  return {
    idHash: s.id_hash,
    csrf: s.csrf,
    kedaluwarsa: s.kedaluwarsa,
    pengguna: {
      id: s.id, email: s.email, nama: s.nama, peran: s.peran, profesi: s.profesi, provinsi: s.provinsi,
      admin: s.peran === 'admin', wajibGantiSandi: Boolean(s.wajib_ganti_sandi)
    }
  };
}

/**
 * Perpanjang kedaluwarsa paling sering sekali sehari (bila sisa umur < hari − 1).
 * Kembalikan true bila diperpanjang (cookie perlu dikirim ulang).
 */
export function perpanjangSesi(db, sesi, hari = 30) {
  const sisa = Date.parse(sesi.kedaluwarsa) - Date.now();
  if (sisa > (hari - 1) * HARI_MS) return false;
  const baru = new Date(Date.now() + hari * HARI_MS).toISOString();
  db.run('UPDATE sesi SET kedaluwarsa = ? WHERE id_hash = ?', baru, sesi.idHash);
  sesi.kedaluwarsa = baru;
  return true;
}

export function hapusSesi(db, id) {
  if (id && POLA_ID.test(id)) db.run('DELETE FROM sesi WHERE id_hash = ?', sha256(id));
}

export function hapusSesiHash(db, idHash) {
  if (idHash) db.run('DELETE FROM sesi WHERE id_hash = ?', idHash);
}

/** Hapus semua sesi pengguna (opsional kecuali satu sesi). */
export function hapusSemuaSesi(db, penggunaId, kecualiHash = null) {
  if (kecualiHash) db.run('DELETE FROM sesi WHERE pengguna_id = ? AND id_hash <> ?', penggunaId, kecualiHash);
  else db.run('DELETE FROM sesi WHERE pengguna_id = ?', penggunaId);
}

// ------------------------------------------------------------------ flash

const JENIS_FLASH = ['ok', 'error', 'warn', 'info'];

export function bungkusFlash(kunci, flash) {
  const isi = Buffer.from(JSON.stringify({ t: flash.t, m: String(flash.m).slice(0, 500) }), 'utf8').toString('base64url');
  return `${isi}.${hmac(kunci, 'flash:' + isi)}`;
}

export function bukaFlash(kunci, nilai) {
  if (!nilai || typeof nilai !== 'string' || nilai.length > 1500) return null;
  const titik = nilai.indexOf('.');
  if (titik < 1) return null;
  const isi = nilai.slice(0, titik);
  const tanda = nilai.slice(titik + 1);
  if (!samaAman(tanda, hmac(kunci, 'flash:' + isi))) return null;
  try {
    const o = JSON.parse(Buffer.from(isi, 'base64url').toString('utf8'));
    if (!o || typeof o.m !== 'string') return null;
    return { t: JENIS_FLASH.includes(o.t) ? o.t : 'info', m: o.m.slice(0, 500) };
  } catch {
    return null;
  }
}
