// Otorisasi kepemilikan berantai sampai pengguna_id: lahan → uji_tanah/musim → kegiatan/opt/panen.
// Objek milik orang lain diperlakukan seperti tidak ada (404), bukan 403.
import { GalatHttp } from './http.mjs';

const SUB_LAHAN = 'SELECT id FROM lahan WHERE pengguna_id = ?';
const SUB_MUSIM = 'SELECT m.id FROM musim_tanam m JOIN lahan l ON l.id = m.lahan_id WHERE l.pengguna_id = ?';

/** Syarat WHERE tambahan (pertahanan berlapis) untuk UPDATE/DELETE per tabel. */
export const SYARAT_MILIK = {
  lahan: 'pengguna_id = ?',
  uji_tanah: `lahan_id IN (${SUB_LAHAN})`,
  musim_tanam: `lahan_id IN (${SUB_LAHAN})`,
  kegiatan: `musim_id IN (${SUB_MUSIM})`,
  pengamatan_opt: `musim_id IN (${SUB_MUSIM})`,
  panen: `musim_id IN (${SUB_MUSIM})`,
  petani: 'pengguna_id = ?',
  petani_lahan: 'petani_id IN (SELECT id FROM petani WHERE pengguna_id = ?)'
};

export function tidakAda() {
  return new GalatHttp(404, 'Data tidak ditemukan.');
}

export function lahanMilik(db, id, uid) {
  const r = db.get('SELECT * FROM lahan WHERE id = ? AND pengguna_id = ?', id, uid);
  if (!r) throw tidakAda();
  return r;
}

export function ujiMilik(db, id, uid) {
  const r = db.get(
    `SELECT u.*, l.nama AS lahan_nama, l.jenis_lahan AS lahan_jenis
       FROM uji_tanah u JOIN lahan l ON l.id = u.lahan_id
      WHERE u.id = ? AND l.pengguna_id = ?`, id, uid);
  if (!r) throw tidakAda();
  return r;
}

export function musimMilik(db, id, uid) {
  const r = db.get(
    `SELECT m.*, l.nama AS lahan_nama, l.luas_m2 AS lahan_luas_m2, l.provinsi AS lahan_provinsi, l.jenis_lahan AS lahan_jenis
       FROM musim_tanam m JOIN lahan l ON l.id = m.lahan_id
      WHERE m.id = ? AND l.pengguna_id = ?`, id, uid);
  if (!r) throw tidakAda();
  return r;
}

const TABEL_ANAK = { kegiatan: 'kegiatan', opt: 'pengamatan_opt', panen: 'panen' };

/** Catatan anak musim (kegiatan/opt/panen) milik pengguna, beserta info musimnya. */
export function anakMilik(db, jenis, id, uid) {
  const tabel = TABEL_ANAK[jenis];
  if (!tabel) throw new Error('Jenis catatan tidak dikenal: ' + jenis);
  const r = db.get(
    `SELECT x.*, m.komoditas_label AS musim_komoditas, m.musim AS musim_nama, m.luas_tanam_m2 AS musim_luas_m2,
            m.lahan_id AS lahan_id, l.nama AS lahan_nama
       FROM ${tabel} x JOIN musim_tanam m ON m.id = x.musim_id JOIN lahan l ON l.id = m.lahan_id
      WHERE x.id = ? AND l.pengguna_id = ?`, id, uid);
  if (!r) throw tidakAda();
  return r;
}

/** Hapus baris dengan syarat kepemilikan; kembalikan jumlah baris terhapus. */
export function hapusMilik(db, tabel, id, uid) {
  const syarat = SYARAT_MILIK[tabel];
  if (!syarat) throw new Error('Tabel tidak dikenal: ' + tabel);
  return Number(db.run(`DELETE FROM ${tabel} WHERE id = ? AND ${syarat}`, id, uid).changes);
}

/** Perbarui baris dengan syarat kepemilikan (memakai Db.perbarui). */
export function perbaruiMilik(db, tabel, id, uid, data) {
  return db.perbarui(tabel, id, data, [SYARAT_MILIK[tabel], uid]);
}

// ------------------------------------------------------------------ pendataan petani
// Pemilik petani = pencatatnya (pengguna_id). Admin boleh melihat & mengelola semua petani lewat rute
// /aplikasi/petani (SPEK-PENDATAAN-PETANI §5); pengguna lain → 404 seperti objek lain.

/** Petani milik pencatat (admin: semua). */
export function petaniMilik(db, id, pengguna) {
  const r = pengguna && pengguna.admin
    ? db.get('SELECT * FROM petani WHERE id = ?', id)
    : db.get('SELECT * FROM petani WHERE id = ? AND pengguna_id = ?', id, pengguna ? pengguna.id : 0);
  if (!r) throw tidakAda();
  return r;
}

/** Bidang lahan `lahanId` milik petani `petaniId` yang boleh diakses pengguna ini. */
export function lahanPetaniMilik(db, petaniId, lahanId, pengguna) {
  const r = pengguna && pengguna.admin
    ? db.get('SELECT * FROM petani_lahan WHERE id = ? AND petani_id = ?', lahanId, petaniId)
    : db.get(`SELECT l.* FROM petani_lahan l JOIN petani p ON p.id = l.petani_id
       WHERE l.id = ? AND l.petani_id = ? AND p.pengguna_id = ?`, lahanId, petaniId, pengguna ? pengguna.id : 0);
  if (!r) throw tidakAda();
  return r;
}

/** Syarat WHERE berlapis untuk UPDATE/DELETE petani/petani_lahan: induk dari URL + pencatat (kecuali admin). */
function syaratPetani(tabel, pengguna, petaniId) {
  const sql = [];
  const param = [];
  if (tabel === 'petani_lahan') { sql.push('petani_id = ?'); param.push(petaniId); }
  if (!pengguna.admin) { sql.push(SYARAT_MILIK[tabel]); param.push(pengguna.id); }
  return sql.length ? [sql.join(' AND '), ...param] : null;
}

export function perbaruiPetaniMilik(db, tabel, id, pengguna, data, { petaniId = null } = {}) {
  if (tabel !== 'petani' && tabel !== 'petani_lahan') throw new Error('Tabel tidak dikenal: ' + tabel);
  return db.perbarui(tabel, id, data, syaratPetani(tabel, pengguna, petaniId) || undefined);
}

export function hapusPetaniMilik(db, tabel, id, pengguna, { petaniId = null } = {}) {
  if (tabel !== 'petani' && tabel !== 'petani_lahan') throw new Error('Tabel tidak dikenal: ' + tabel);
  const s = syaratPetani(tabel, pengguna, petaniId);
  return Number(db.run(`DELETE FROM ${tabel} WHERE id = ?${s ? ` AND ${s[0]}` : ''}`, id, ...(s ? s.slice(1) : [])).changes);
}
