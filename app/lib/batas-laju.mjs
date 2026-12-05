// Pembatasan laju berbasis tabel batas_laju (kunci, waktu ms). Jendela geser sederhana.
//
// PENTING (balapan/TOCTOU): periksaBatas() dan catatKejadian() harus dipanggil berurutan TANPA `await`
// di antaranya. Bila kejadian baru dicatat setelah operasi asinkron (scrypt), permintaan paralel
// semuanya lolos pemeriksaan sebelum ada yang tercatat. Pola yang benar: periksa → catat (sinkron) →
// await → bila ternyata berhasil, hapus catatan itu dengan hapusKejadianId().

/** Hitung kejadian kunci dalam jendela; `boleh` false bila sudah mencapai batas. */
export function periksaBatas(db, kunci, { maks, jendelaMs }) {
  const kini = Date.now();
  const r = db.get('SELECT COUNT(*) AS n, MIN(waktu) AS awal FROM batas_laju WHERE kunci = ? AND waktu > ?', kunci, kini - jendelaMs);
  const n = Number(r?.n || 0);
  const boleh = n < maks;
  const tungguDetik = boleh ? 0 : Math.max(1, Math.ceil((Number(r.awal) + jendelaMs - kini) / 1000));
  return { boleh, n, sisa: Math.max(0, maks - n), tungguDetik };
}

/** Catat satu kejadian; kembalikan id barisnya (untuk dibatalkan dengan hapusKejadianId). */
export function catatKejadian(db, kunci) {
  return Number(db.run('INSERT INTO batas_laju (kunci, waktu) VALUES (?, ?)', kunci, Date.now()).lastInsertRowid);
}

export function hapusKejadian(db, kunci) {
  db.run('DELETE FROM batas_laju WHERE kunci = ?', kunci);
}

/** Batalkan satu kejadian yang sudah dicatat (mis. percobaan masuk yang ternyata berhasil). */
export function hapusKejadianId(db, ...id) {
  for (const x of id) if (Number.isInteger(x) && x > 0) db.run('DELETE FROM batas_laju WHERE id = ?', x);
}

/** "15 menit" / "1 jam" untuk pesan galat. */
export function teksTunggu(detik) {
  if (detik < 90) return `${detik} detik`;
  const menit = Math.ceil(detik / 60);
  if (menit < 90) return `${menit} menit`;
  return `${Math.ceil(menit / 60)} jam`;
}
