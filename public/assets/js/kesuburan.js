// kesuburan.js — status kesuburan tanah per bidang lahan, metode Pusat Penelitian Tanah (PPT 1995).
// Modul ES murni: tanpa DOM, tanpa dependensi. Dipakai kalkulator (browser), build, dan aplikasi
// (impor relatif seperti agro.js). Spesifikasi: docs/SPEK-PETA-POTENSI.md §2 (format aturan) dan §7 (API).
//   kriteria = isi src/data/kriteria/kriteria-tanah.json   (/data/kriteria-tanah.json)
//   aturan   = isi src/data/kriteria/status-kesuburan-ppt.json (/data/status-kesuburan-ppt.json)

export const LABEL_STATUS = { 'sangat-tinggi': 'Sangat tinggi', tinggi: 'Tinggi', sedang: 'Sedang', rendah: 'Rendah', 'sangat-rendah': 'Sangat rendah' };

/** Label klaster bidang lahan (sama dengan label_klaster di src/data/potensi/_konfigurasi.json). */
export const LABEL_KLASTER = { A: 'Klaster A — potensi tinggi', B: 'Klaster B — potensi sedang', C: 'Klaster C — potensi rendah' };

/** Parameter dan ringkasan kelas bawaan — dipakai bila berkas aturan belum dimuat (kelas tiap parameter tetap bisa dihitung). */
export const PARAMETER_BAWAAN = [
  { id: 'ktk', kriteria: 'ktk', label: 'KTK' },
  { id: 'kb', kriteria: 'kb', label: 'Kejenuhan basa' },
  { id: 'p2o5', kriteria: 'p2o5_hcl', label: 'P₂O₅ HCl 25%' },
  { id: 'k2o', kriteria: 'k2o_hcl', label: 'K₂O HCl 25%' },
  { id: 'c_organik', kriteria: 'c_organik', label: 'C-organik' }
];
export const RINGKAS_BAWAAN = { 'Sangat tinggi': 'T', Tinggi: 'T', Sedang: 'S', Rendah: 'R', 'Sangat rendah': 'R' };
const KTK_SR_BAWAAN = 'SR';

// KTK dan KB menentukan kelompok baris tabel; parameter lain (P₂O₅, K₂O, C-organik) dihitung dalam "syarat".
const KUNCI_KELOMPOK = ['ktk', 'kb'];
const KODE = ['T', 'S', 'R'];
const KUNCI_SYARAT = new Set(['min_T', 'min_S', 'min_R', 'maks_T', 'maks_S', 'maks_R', 'tepat', 'lainnya']);
const punya = (o, k) => !!o && Object.prototype.hasOwnProperty.call(o, k);
// Teks angka desimal biasa (boleh tanda dan eksponen). Sengaja menolak "0x10", "0b1", "Infinity", dan koma desimal.
const RE_ANGKA = /^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?$/i;

/**
 * Angka hingga dari number atau teks angka desimal berformat JS ("12.5", " 30 "); selain itu → null.
 * Larik, objek, tanggal, dan boolean ditolak walaupun Number() bisa mengubahnya (Number([]) = 0, Number([5]) = 5).
 */
function angkaAtauNull(v) {
  let n = NaN;
  if (typeof v === 'number') n = v;
  else if (typeof v === 'string' && RE_ANGKA.test(v.trim())) n = Number(v.trim());
  return Number.isFinite(n) ? n : null;
}

function daftarKriteria(kriteria) {
  if (Array.isArray(kriteria)) return kriteria;
  return kriteria && Array.isArray(kriteria.parameter) ? kriteria.parameter : [];
}

/** Parameter kriteria-tanah.json berdasarkan id (mis. "p2o5_hcl"), atau null. */
export function cariKriteria(kriteria, idKriteria) {
  return daftarKriteria(kriteria).find((p) => p && p.id === idKriteria) || null;
}

/**
 * Label kelas satu nilai uji tanah menurut kriteria-tanah.json ("Sedang"), atau null bila nilai kosong/bukan angka,
 * parameter tidak dikenal, atau nilai di bawah batas kelas terendah.
 * Kelas berurutan menaik. Nilai masuk kelas yang min-nya ≤ nilai dan terdekat: setiap nilai dibandingkan dengan min
 * kelas berikutnya, sehingga nilai di celah antarbatas (mis. 0,9995 di antara max 0,999 dan min 1,0) tetap masuk
 * kelas bawah. Bila kelas berikutnya tidak menulis min, dipakai max kelas itu sendiri (nilai ≤ max).
 */
export function kelasParameter(kriteria, idKriteria, nilai) {
  const p = cariKriteria(kriteria, idKriteria);
  const kelas = p && Array.isArray(p.kelas) ? p.kelas.filter(Boolean) : [];
  const v = angkaAtauNull(nilai);
  if (!kelas.length || v === null) return null;
  const min0 = angkaAtauNull(kelas[0].min);
  if (min0 !== null && v < min0) return null;
  for (let i = 0; i < kelas.length - 1; i++) {
    const minBerikut = angkaAtauNull(kelas[i + 1].min);
    if (minBerikut !== null) {
      if (v < minBerikut) return kelas[i].label ?? null;
      continue;
    }
    const max = angkaAtauNull(kelas[i].max);
    if (max !== null && v <= max) return kelas[i].label ?? null;
  }
  return kelas[kelas.length - 1].label ?? null;
}

/**
 * Pola ktk/kb satu baris aturan: kode ("T", "SR"), "*" (semua kelas), atau larik kode. Pola yang tidak ditulis
 * (undefined/null/kosong) TIDAK cocok dengan apa pun — baris cacat diabaikan, bukan diam-diam berlaku untuk semua
 * kelas; periksaAturan() melaporkannya sebagai galat.
 */
function cocokKode(pola, kode) {
  if (pola === '*') return true;
  if (Array.isArray(pola)) return pola.includes('*') || pola.includes(kode);
  return typeof pola === 'string' && pola !== '' && pola === kode;
}

/** Syarat atas jumlah kelas T/S/R parameter hitung. {} dan { lainnya: true } cocok dengan semua sisa kombinasi. */
function cocokSyarat(syarat, jumlah) {
  if (!syarat) return true;
  for (const k of KODE) {
    const n = jumlah[k] || 0;
    const min = syarat[`min_${k}`];
    const maks = syarat[`maks_${k}`];
    if (min !== undefined && min !== null && !(n >= min)) return false;
    if (maks !== undefined && maks !== null && !(n <= maks)) return false;
  }
  if (syarat.tepat) for (const [k, n] of Object.entries(syarat.tepat)) if ((jumlah[k] || 0) !== n) return false;
  return true;
}

/** Aturan pertama (berurutan) yang cocok dengan kode KTK, KB, dan jumlah T/S/R; null bila tidak ada. */
function cariAturan(daftarAturan, ktk, kb, jumlah) {
  for (const a of daftarAturan) {
    if (a && cocokKode(a.ktk, ktk) && cocokKode(a.kb, kb) && cocokSyarat(a.syarat, jumlah)) return a;
  }
  return null;
}

function bagianAturan(aturan) {
  const daftar = aturan && Array.isArray(aturan.parameter) && aturan.parameter.length ? aturan.parameter : PARAMETER_BAWAAN;
  const ringkas = aturan && aturan.kelas_ringkas && typeof aturan.kelas_ringkas === 'object' ? aturan.kelas_ringkas : RINGKAS_BAWAAN;
  const kodeSR = aturan && Array.isArray(aturan.aturan) ? aturan.ktk_sangat_rendah || null : KTK_SR_BAWAAN;
  return { daftar, ringkas, kodeSR, hitung: daftar.filter((p) => !KUNCI_KELOMPOK.includes(p.id)) };
}

/** Kode ringkas (T/S/R, atau SR untuk KTK sangat rendah) dari label kelas; null bila label tidak dikenal. */
function kodeKelas(bagian, idParameter, label) {
  if (label === null || label === undefined) return null;
  if (idParameter === 'ktk' && label === 'Sangat rendah' && bagian.kodeSR) return bagian.kodeSR;
  return punya(bagian.ringkas, label) ? bagian.ringkas[label] : null;
}

/**
 * Status kesuburan satu bidang lahan.
 * nilai    : { ktk, kb, p2o5_hcl, k2o_hcl, c_organik } — kunci = id kriteria (id parameter aturan p2o5/k2o juga diterima);
 *            angka (number) atau teks angka desimal berformat JS ("12.5"; bukan "12,5"). pH tidak dipakai.
 * kriteria : isi kriteria-tanah.json. aturan: isi status-kesuburan-ppt.json (boleh null → hanya kelas tiap parameter).
 * →  { status: 'sedang'|…|null, kelas: { ktk: 'T', kb: 'S', p2o5: 'R', k2o: 'S', c_organik: 'S' },
 *      label: { ktk: 'Tinggi', … }, aturan: { no, teks } | null, kurang: ['kb', …],
 *      jumlah: { T, S, R } | null, rincian: [{ id, kriteria, label, nilai, kelas, kelasLabel }], alasan }
 * status null bila ada parameter kosong/tak terbaca (alasan 'kurang'; kurang = id parameter aturan, mis. 'p2o5'),
 * aturan belum tersedia ('tanpa-aturan'), tidak ada baris yang cocok ('tidak-cocok'), atau status baris tidak dikenal
 * ('status-tidak-dikenal'). alasan null bila status berhasil ditentukan.
 */
export function statusKesuburan(nilai, kriteria, aturan) {
  const bagian = bagianAturan(aturan);
  const kelas = {};
  const label = {};
  const kurang = [];
  const rincian = [];
  for (const p of bagian.daftar) {
    const mentah = nilai ? (nilai[p.kriteria] !== undefined ? nilai[p.kriteria] : nilai[p.id]) : undefined;
    const v = angkaAtauNull(mentah);
    const lbl = v === null ? null : kelasParameter(kriteria, p.kriteria, v);
    const kode = kodeKelas(bagian, p.id, lbl);
    if (kode === null) kurang.push(p.id);
    else { kelas[p.id] = kode; label[p.id] = lbl; }
    rincian.push({ id: p.id, kriteria: p.kriteria, label: p.label || p.id, nilai: v, kelas: kode, kelasLabel: kode === null ? null : lbl });
  }
  const hasil = (status, lain) => ({ status, kelas, label, aturan: null, kurang, jumlah: null, rincian, alasan: null, ...lain });
  if (kurang.length) return hasil(null, { alasan: 'kurang' });
  const jumlah = { T: 0, S: 0, R: 0 };
  for (const p of bagian.hitung) jumlah[kelas[p.id]] = (jumlah[kelas[p.id]] || 0) + 1;
  if (!aturan || !Array.isArray(aturan.aturan)) return hasil(null, { jumlah, alasan: 'tanpa-aturan' });
  const a = cariAturan(aturan.aturan, kelas.ktk, kelas.kb, jumlah);
  if (!a) return hasil(null, { jumlah, alasan: 'tidak-cocok' });
  const info = { no: a.no ?? null, teks: a.teks ?? '' };
  if (!punya(LABEL_STATUS, a.status)) return hasil(null, { jumlah, aturan: info, alasan: 'status-tidak-dikenal' });
  return hasil(a.status, { jumlah, aturan: info });
}

/** Klaster bidang lahan dari status kesuburan: tinggi/sangat tinggi → A, sedang → B, rendah/sangat rendah → C, lain → null. */
export function klasterDariStatus(status) {
  if (status === 'tinggi' || status === 'sangat-tinggi') return 'A';
  if (status === 'sedang') return 'B';
  if (status === 'rendah' || status === 'sangat-rendah') return 'C';
  return null;
}

/**
 * Periksa berkas aturan: struktur, kunci & nilai syarat (bilangan bulat ≥ 0), kode KTK/KB (wajib ditulis; "*" = semua),
 * status, dan KELENGKAPAN — setiap kombinasi kode KTK × KB × (kelas tiap parameter hitung) harus menemukan tepat
 * satu baris (baris pertama yang cocok).
 * → { galat: [teks], peringatan: [teks], kombinasi: jumlah kombinasi yang diperiksa }
 * Peringatan (bukan galat): nomor baris ganda, baris yang tidak pernah terpakai, dan baris non-"lainnya" yang tumpang
 * tindih dengan baris sebelumnya tetapi berstatus lain (urutan baris menentukan hasilnya).
 */
export function periksaAturan(aturan) {
  const galat = [];
  const peringatan = [];
  if (!aturan || !Array.isArray(aturan.aturan) || !aturan.aturan.length) return { galat: ['"aturan" kosong atau bukan array'], peringatan, kombinasi: 0 };
  const bagian = bagianAturan(aturan);
  for (const id of KUNCI_KELOMPOK) if (!bagian.daftar.some((p) => p.id === id)) galat.push(`parameter "${id}" tidak ada di "parameter"`);
  if (!bagian.hitung.length) galat.push('tidak ada parameter hitung selain KTK dan KB');
  const kodeRingkas = [...new Set(Object.values(bagian.ringkas))];
  for (const k of kodeRingkas) if (!KODE.includes(k)) galat.push(`kelas_ringkas memakai kode "${k}" (harus T, S, atau R)`);
  const kodeKtk = [...new Set([...kodeRingkas, ...(bagian.kodeSR ? [bagian.kodeSR] : [])])];
  const sah = (pola, boleh) => (Array.isArray(pola) ? pola : [pola]).every((x) => x === '*' || boleh.includes(x));
  const kosong = (pola) => pola === undefined || pola === null || pola === '' || (Array.isArray(pola) && !pola.length);
  const cacah = (v) => Number.isInteger(v) && v >= 0;
  const nomor = new Map();
  aturan.aturan.forEach((a, i) => {
    const nama = `aturan[${i}]${a && a.no !== undefined ? ` (no ${a.no})` : ''}`;
    if (!a || typeof a !== 'object') { galat.push(`${nama}: bukan objek`); return; }
    if (a.no !== undefined && a.no !== null) nomor.set(a.no, (nomor.get(a.no) || 0) + 1);
    if (!punya(LABEL_STATUS, a.status)) galat.push(`${nama}: status "${a.status}" tidak dikenal (${Object.keys(LABEL_STATUS).join(', ')})`);
    for (const [kunci, boleh] of [['ktk', kodeKtk], ['kb', kodeRingkas]]) {
      if (kosong(a[kunci])) galat.push(`${nama}: ${kunci} wajib diisi (pakai "*" untuk semua kelas)`);
      else if (!sah(a[kunci], boleh)) galat.push(`${nama}: ${kunci} ${JSON.stringify(a[kunci])} tidak dikenal (${boleh.join(', ')}, *)`);
    }
    if (a.syarat !== undefined && (a.syarat === null || typeof a.syarat !== 'object' || Array.isArray(a.syarat))) { galat.push(`${nama}: syarat harus objek`); return; }
    const s = a.syarat || {};
    for (const [k, v] of Object.entries(s)) {
      if (!KUNCI_SYARAT.has(k)) galat.push(`${nama}: kunci syarat "${k}" tidak dikenal (${[...KUNCI_SYARAT].join(', ')})`);
      else if (/^(min|maks)_/.test(k) && !cacah(v)) galat.push(`${nama}: syarat.${k} harus bilangan bulat ≥ 0 (tertulis ${JSON.stringify(v)})`);
    }
    if (s.lainnya !== undefined && s.lainnya !== true) galat.push(`${nama}: syarat.lainnya hanya boleh true`);
    if (s.tepat !== undefined) {
      if (!s.tepat || typeof s.tepat !== 'object' || Array.isArray(s.tepat)) galat.push(`${nama}: syarat.tepat harus objek, mis. { "T": 1, "S": 1, "R": 1 }`);
      else for (const [k, v] of Object.entries(s.tepat)) {
        if (!KODE.includes(k)) galat.push(`${nama}: syarat.tepat memakai kode "${k}"`);
        else if (!cacah(v)) galat.push(`${nama}: syarat.tepat.${k} harus bilangan bulat ≥ 0 (tertulis ${JSON.stringify(v)})`);
      }
    }
  });
  // Nomor baris dipakai kalkulator untuk menandai baris yang dipakai; nomor ganda membuat tandanya ambigu.
  for (const [no, jml] of nomor) if (jml > 1) peringatan.push(`nomor baris ${no} dipakai ${jml} kali`);
  if (galat.length) return { galat, peringatan, kombinasi: 0 };

  // Semua kombinasi kelas parameter hitung (urutan tidak berpengaruh pada jumlah, tetapi semua tetap dicoba).
  const n = bagian.hitung.length;
  const urutan = [];
  const isi = (pref) => { if (pref.length === n) { urutan.push(pref); return; } for (const k of KODE) isi([...pref, k]); };
  isi([]);
  const terpakai = new Set();
  const tumpang = new Set();
  let kombinasi = 0;
  for (const ktk of kodeKtk) for (const kb of kodeRingkas) for (const u of urutan) {
    kombinasi++;
    const jumlah = { T: 0, S: 0, R: 0 };
    for (const k of u) jumlah[k]++;
    const cocok = aturan.aturan.filter((a) => cocokKode(a.ktk, ktk) && cocokKode(a.kb, kb) && cocokSyarat(a.syarat, jumlah));
    if (!cocok.length) { galat.push(`kombinasi KTK ${ktk}, KB ${kb}, ${bagian.hitung.map((p, i) => `${p.label || p.id} ${u[i]}`).join(', ')} tidak tercakup aturan mana pun`); continue; }
    terpakai.add(cocok[0]);
    const lain = cocok.slice(1).find((a) => a.status !== cocok[0].status && !(a.syarat && a.syarat.lainnya) && Object.keys(a.syarat || {}).length);
    if (lain) tumpang.add(`baris no ${lain.no} (${lain.status}) tumpang tindih dengan no ${cocok[0].no} (${cocok[0].status}) untuk KTK ${ktk}, KB ${kb}, ${jumlah.T} T/${jumlah.S} S/${jumlah.R} R — yang dipakai no ${cocok[0].no}`);
  }
  aturan.aturan.forEach((a) => { if (!terpakai.has(a)) peringatan.push(`baris no ${a.no} ("${a.teks || ''}") tidak pernah terpakai`); });
  peringatan.push(...tumpang);
  // Satu galat per kombinasi bisa sangat banyak; ringkas bila lebih dari 12.
  if (galat.length > 12) galat.splice(12, galat.length - 12, `… dan ${galat.length - 12} kombinasi lain tidak tercakup`);
  return { galat, peringatan, kombinasi };
}
