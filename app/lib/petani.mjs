// Logika pendataan petani (docs/SPEK-PENDATAAN-PETANI.md): normalisasi nomor HP, tanaman lain,
// klaster bidang lahan (§4), pemuatan + penyaringan daftar petani beserta lahannya, ringkasan,
// baris ekspor CSV, dan agregat anonim untuk API publik (§9). Fungsi di sini tidak membaca permintaan.
import { statusKesuburan, klasterDariStatus, LABEL_STATUS, LABEL_KLASTER } from '../../src/assets/js/kesuburan.js';
import { html, angka } from './html.mjs';
import { PEKERJAAN, KEPEMILIKAN_LAHAN, STATUS_KEPEMILIKAN, JENIS_LAHAN, label } from './opsi.mjs';

export { LABEL_STATUS, LABEL_KLASTER };

export const KLASTER = ['A', 'B', 'C'];
/** Parameter uji tanah penentu status kesuburan PPT 1995 (id kolom = id kriteria-tanah.json). */
export const PARAM_KESUBURAN = ['ktk', 'kb', 'p2o5_hcl', 'k2o_hcl', 'c_organik'];
/** Ambang sel agregat publik: hitungan < 3 disembunyikan (null). */
export const AMBANG_PUBLIK = 3;

const KLASTER_KESUBURAN = { tinggi: 'A', sedang: 'B', rendah: 'C' };
const kecilAwal = (s) => { const t = String(s || ''); return t ? t[0].toLocaleLowerCase('id') + t.slice(1) : t; };
const angkaAda = (x) => typeof x === 'number' && Number.isFinite(x);

// ------------------------------------------------------------------ nomor HP

/**
 * Nomor HP Indonesia → angka diawali 0 (9–14 digit). Menerima "+62 812-3456-7890", "62812…", "0812…",
 * dan "812…". Kembalikan { nilai } (null bila kosong) atau { galat } — pesan tidak mengulang nomornya.
 */
export function normalTelepon(teks) {
  const s = String(teks ?? '').trim();
  if (!s) return { nilai: null };
  if (!/^\+?[0-9\s().-]{1,30}$/.test(s)) return { galat: 'Nomor HP hanya boleh berisi angka, spasi, tanda +, tanda hubung, titik, dan kurung.' };
  let d = s.replace(/\D/g, '');
  if (s.startsWith('+')) {
    if (!d.startsWith('62')) return { galat: 'Gunakan nomor HP Indonesia (diawali 0, 62, atau +62).' };
    d = d.slice(2);
    if (!d.startsWith('0')) d = '0' + d;
  } else if (d.startsWith('62')) {
    d = d.slice(2);
    if (!d.startsWith('0')) d = '0' + d;
  } else if (d.startsWith('8')) {
    d = '0' + d;
  }
  if (!/^0[1-9]\d{7,12}$/.test(d)) return { galat: 'Nomor HP harus 9–14 digit dan diawali 0 atau +62, mis. 0812-3456-7890.' };
  return { nilai: d };
}

/** "081234567890" → "0812-3456-7890" (tetap teks di Excel, nol di depan tidak hilang). */
export function formatTelepon(d) {
  const s = String(d || '');
  if (s.length <= 8) return s;
  const sisa = s.slice(4);
  return sisa.length <= 6 ? `${s.slice(0, 4)}-${sisa}` : `${s.slice(0, 4)}-${sisa.slice(0, 4)}-${sisa.slice(4)}`;
}

// ------------------------------------------------------------------ komoditas & tanaman lain

/** Nama komoditas untuk tampilan ("padi-sawah" → "Padi sawah"; "lainnya" → tanaman lain pertama). */
export function namaKomoditas(data, slug, lain = null) {
  if (slug === 'lainnya') {
    const pertama = daftarTanamanLain(data, lain)[0];
    return pertama ? `${pertama} (lainnya)` : 'Lainnya';
  }
  const k = data.komoditas(slug);
  return k ? k.nama : (slug || '');
}

/**
 * Isian "Tanaman lain": dipisah koma/titik koma/baris baru, maks. 10, tiap nama ≤ 60 karakter.
 * Nama/slug yang dikenal disimpan sebagai slug komoditas; selain itu teksnya. → { nilai } | { galat }.
 */
export function uraiTanamanLain(teks, data) {
  if (!teks) return { nilai: null };
  const hasil = [];
  const lihat = new Set();
  for (const bagian of String(teks).split(/[,;\n]+/)) {
    const t = bagian.replace(/\s+/g, ' ').trim();
    if (!t) continue;
    if (t.length > 60) return { galat: 'Nama satu tanaman lain maksimal 60 karakter.' };
    const kecil = t.toLowerCase();
    const k = data.komoditasDaftar().find((x) => x.slug === kecil || String(x.nama).toLowerCase() === kecil);
    const nilai = k ? k.slug : t;
    if (lihat.has(nilai.toLowerCase())) continue;
    lihat.add(nilai.toLowerCase());
    hasil.push(nilai);
  }
  if (hasil.length > 10) return { galat: 'Tanaman lain maksimal 10 jenis.' };
  return { nilai: hasil.length ? hasil.join(', ') : null };
}

/** Nilai tersimpan "jagung, Kacang koro" → ["Jagung hibrida", "Kacang koro"]. */
export function daftarTanamanLain(data, nilai) {
  return String(nilai || '').split(',').map((x) => x.trim()).filter(Boolean).map((x) => {
    const k = data.komoditas(x);
    return k ? k.nama : x;
  });
}

// ------------------------------------------------------------------ klaster bidang lahan (§4)

/** Konteks perhitungan klaster dari data situs terbaru (dibuat sekali per permintaan). */
export function konteksKlaster(data) {
  return { data, kriteria: data.kriteria(), aturan: data.aturanKesuburan(), komoditasPotensi: data.komoditasPotensi() };
}

/**
 * Status kesuburan PPT 1995 dari nilai uji tanah { ktk, kb, p2o5_hcl, k2o_hcl, c_organik }.
 * null bila tidak ada satu pun parameter; selain itu hasil statusKesuburan() + `kurangLabel` (label parameter
 * yang belum terisi) dan `klaster`. Tanpa kriteria-tanah.json → alasan 'tanpa-kriteria'.
 */
export function kesuburanDariNilai(nilai, kriteria, aturan) {
  const ada = PARAM_KESUBURAN.filter((k) => angkaAda(nilai[k]));
  if (!ada.length) return null;
  if (!kriteria) return { status: null, alasan: 'tanpa-kriteria', kurang: [], kurangLabel: [], rincian: [], aturan: null, klaster: null };
  const h = statusKesuburan(Object.fromEntries(PARAM_KESUBURAN.map((k) => [k, angkaAda(nilai[k]) ? nilai[k] : null])), kriteria, aturan);
  return { ...h, kurangLabel: h.rincian.filter((r) => r.kelas === null).map((r) => r.label), klaster: klasterDariStatus(h.status) };
}

/**
 * Klaster satu bidang lahan. Prioritas: (1) uji tanah lengkap → status kesuburan PPT 1995;
 * (2) klaster provinsi komoditas di /data/potensi.json; (3) kesuburan tanah provinsi; (4) tanpa klaster.
 * → { klaster: 'A'|'B'|'C'|null, jenis: 'uji'|'komoditas'|'kesuburan'|null, sumber, kesuburan }
 */
export function klasterLahan(l, ctx) {
  const kesuburan = kesuburanDariNilai(l, ctx.kriteria, ctx.aturan);
  if (kesuburan && kesuburan.status && kesuburan.klaster) {
    return { klaster: kesuburan.klaster, jenis: 'uji', sumber: `Uji tanah (PPT 1995): status ${LABEL_STATUS[kesuburan.status].toLowerCase()}`, kesuburan };
  }
  const prov = ctx.data.potensiProvinsi(l.provinsi);
  const kp = ctx.komoditasPotensi.get(l.komoditas);
  const namaProv = prov && typeof prov.nama === 'string' && prov.nama ? prov.nama : ctx.data.namaProvinsi(l.provinsi);
  if (kp && prov && prov.klaster && typeof prov.klaster === 'object' && Object.hasOwn(prov.klaster, kp.slug) && KLASTER.includes(prov.klaster[kp.slug])) {
    // potensi.json menandai klaster provinsi yang otomatis C karena produksinya sangat kecil, yang "dekat batas" (uji
    // kepekaan), dan yang ditentukan angka produktivitas mencolok (penanda mutu data) — ikut disebut agar tidak dibaca pasti.
    const ket = [];
    const objek = (x) => x && typeof x === 'object';
    if (objek(prov.status) && prov.status[kp.slug] === 'kecil') ket.push('produksi sangat kecil');
    if (objek(prov.dekat_batas) && prov.dekat_batas[kp.slug] === true) ket.push('dekat batas kelas');
    const m = objek(prov.mutu) ? prov.mutu[kp.slug] : null;
    if (objek(m) && angkaAda(m.rasio_nasional)) {
      // Format sama dengan teksRasio() di build/lib/peta.mjs: < 1 → 2 desimal; ≥ 1 → maks 2 desimal.
      const r = m.rasio_nasional < 1 ? angka(m.rasio_nasional, 2, 2) : angka(m.rasio_nasional, 2, 1);
      ket.push(`produktivitas ${r}× nasional${KLASTER.includes(m.klaster_tanpa) ? `, tanpa angka ini Klaster ${m.klaster_tanpa}` : ''}`);
    }
    return { klaster: prov.klaster[kp.slug], jenis: 'komoditas', sumber: `Peta potensi ${kecilAwal(kp.nama)}${kp.tahun ? ` ${kp.tahun}` : ''}, Provinsi ${namaProv}${ket.length ? ` (${ket.join('; ')})` : ''}`, kesuburan, provinsiSumber: l.provinsi };
  }
  if (prov && Object.hasOwn(KLASTER_KESUBURAN, prov.kesuburan)) {
    return { klaster: KLASTER_KESUBURAN[prov.kesuburan], jenis: 'kesuburan', sumber: 'Kesuburan tanah provinsi (indikatif)', kesuburan };
  }
  return { klaster: null, jenis: null, sumber: null, kesuburan };
}

/** Bidang terluas (seri → yang dicatat lebih dulu). */
export function lahanTerluas(lahan) {
  let t = null;
  for (const l of lahan) if (!t || l.luas_m2 > t.luas_m2 || (l.luas_m2 === t.luas_m2 && l.id < t.id)) t = l;
  return t;
}

// ------------------------------------------------------------------ pemuatan & saringan

function escLike(s) {
  return s.replace(/[\\%_]/g, (x) => '\\' + x);
}

/** Apakah ada saringan tingkat bidang lahan (komoditas, kepemilikan, status kepemilikan)? */
export const adaSaringanLahan = (s) => Boolean(s && (s.komoditas || s.kepemilikan || s.status));

/**
 * Muat petani beserta lahan & klasternya. uid = null → semua pencatat (admin/agregat).
 * saringan: { q, provinsi, kabupaten, komoditas, klaster ('A'|'B'|'C'|'tanpa'), kepemilikan, status }.
 *  - q, provinsi, kabupaten menyaring petani (alamat petani); klaster = klaster petani (lahan terluas);
 *  - komoditas, kepemilikan, status menyaring BIDANG: petani ikut bila ≥ 1 bidangnya cocok (l.cocok).
 * → [{ ...petani, lahan: [{ ...lahan, k: klasterLahan, cocok }], terluas, klaster, k }]
 */
export function muatPetani(db, data, { uid = null, saringan = {}, denganPencatat = false, hanyaAktif = false } = {}) {
  const s = saringan || {};
  const syarat = [];
  const param = [];
  if (uid !== null && uid !== undefined) { syarat.push('p.pengguna_id = ?'); param.push(uid); }
  if (hanyaAktif) syarat.push('p.pengguna_id IN (SELECT id FROM pengguna WHERE aktif = 1)');
  if (s.q) { syarat.push("p.nama LIKE ? ESCAPE '\\'"); param.push(`%${escLike(s.q)}%`); }
  if (s.provinsi) { syarat.push('p.provinsi = ?'); param.push(s.provinsi); }
  if (s.kabupaten) { syarat.push('p.kabupaten_kode = ?'); param.push(s.kabupaten); }
  const where = syarat.length ? `WHERE ${syarat.join(' AND ')}` : '';
  const petani = db.all(`SELECT p.*${denganPencatat ? ', u.email AS pencatat_email, u.nama AS pencatat_nama' : ''}
    FROM petani p${denganPencatat ? ' JOIN pengguna u ON u.id = p.pengguna_id' : ''} ${where} ORDER BY p.nama COLLATE NOCASE, p.id`, ...param);
  if (!petani.length) return [];
  const lahan = db.all(`SELECT l.* FROM petani_lahan l JOIN petani p ON p.id = l.petani_id ${where} ORDER BY l.petani_id, l.id`, ...param);
  const perPetani = new Map();
  for (const l of lahan) {
    if (!perPetani.has(l.petani_id)) perPetani.set(l.petani_id, []);
    perPetani.get(l.petani_id).push(l);
  }
  const ctx = konteksKlaster(data);
  const saringLahan = adaSaringanLahan(s);
  const out = [];
  for (const p of petani) {
    const ls = (perPetani.get(p.id) || []).map((l) => ({
      ...l,
      k: klasterLahan(l, ctx),
      cocok: (!s.komoditas || l.komoditas === s.komoditas) && (!s.kepemilikan || l.kepemilikan === s.kepemilikan) && (!s.status || l.status_kepemilikan === s.status)
    }));
    if (saringLahan && !ls.some((l) => l.cocok)) continue;
    const terluas = lahanTerluas(ls);
    const klaster = terluas ? terluas.k.klaster : null;
    if (s.klaster && (s.klaster === 'tanpa' ? klaster !== null : klaster !== s.klaster)) continue;
    out.push({ ...p, lahan: ls, terluas, klaster, k: terluas ? terluas.k : null });
  }
  return out;
}

/** Bidang yang dihitung untuk ringkasan/ekspor: semua bidang, atau yang cocok saringan bidang. */
export const bidangTerpilih = (p, saringan) => (adaSaringanLahan(saringan) ? p.lahan.filter((l) => l.cocok) : p.lahan);

/** Ringkasan: jumlah petani, bidang, luas (m²), petani per klaster (A/B/C/tanpa). */
export function ringkasan(rows, saringan = {}) {
  const r = { petani: rows.length, lahan: 0, luasM2: 0, klaster: { A: 0, B: 0, C: 0, tanpa: 0 } };
  for (const p of rows) {
    const ls = bidangTerpilih(p, saringan);
    r.lahan += ls.length;
    for (const l of ls) r.luasM2 += Number(l.luas_m2) || 0;
    r.klaster[p.klaster || 'tanpa']++;
  }
  return r;
}

// ------------------------------------------------------------------ tampilan bersama

/**
 * Lencana klaster: sampel warna + teks "Klaster A — potensi tinggi" (identitas tidak hanya dari warna).
 * Kode dan artinya dipisah span agar di sel tabel bisa tampil dua baris (aplikasi.css).
 */
export function lencanaKlaster(klaster, { pendek = false } = {}) {
  if (!KLASTER.includes(klaster)) return html`<span class="klaster k-na"><span class="klaster-sampel" aria-hidden="true"></span><span aria-hidden="true">–</span><span class="visually-hidden">Tanpa klaster</span></span>`;
  const arti = String(LABEL_KLASTER[klaster]).split(' — ')[1] || '';
  const kelas = `klaster k-${klaster.toLowerCase()}`;
  if (pendek || !arti) return html`<span class="${kelas}"><span class="klaster-sampel" aria-hidden="true"></span><span class="klaster-kode">Klaster ${klaster}</span></span>`;
  return html`<span class="${kelas}"><span class="klaster-sampel" aria-hidden="true"></span><span class="klaster-teks"><span class="klaster-kode">Klaster ${klaster}</span><span class="klaster-pisah"> — </span><span class="klaster-arti">${arti}</span></span></span>`;
}

/** "Kabupaten Malang" → "Kab. Malang" untuk sel yang sempit. */
export const singkatKabupaten = (nama) => String(nama || '').replace(/^Kabupaten\s+/, 'Kab. ');

/** Alamat lengkap: alamat, desa, kecamatan, kabupaten/kota, provinsi. */
export function alamatLengkap(p, data) {
  return [p.alamat, p.desa, p.kecamatan, p.kabupaten, data.namaProvinsi(p.provinsi)].filter(Boolean).join(', ');
}

export function lokasiLahan(l, data, { singkat = false } = {}) {
  return [l.desa, l.kecamatan, singkat ? singkatKabupaten(l.kabupaten) : l.kabupaten, data.namaProvinsi(l.provinsi)].filter(Boolean).join(', ');
}

export function teksPekerjaan(p) {
  return p.pekerjaan === 'lainnya' && p.pekerjaan_lain ? `Lainnya: ${p.pekerjaan_lain}` : label(PEKERJAAN, p.pekerjaan);
}

/** Lokasi lahan sama dengan alamat petani (provinsi, kabupaten, kecamatan, desa)? */
export function lokasiSama(l, p) {
  return ['provinsi', 'kabupaten_kode', 'kabupaten', 'kecamatan', 'desa'].every((k) => (l[k] ?? null) === (p[k] ?? null));
}

// ------------------------------------------------------------------ ekspor CSV (§5)

export const KOLOM_EKSPOR = ['id_petani', 'nama', 'alamat', 'desa', 'kecamatan', 'kabupaten', 'provinsi', 'nomor_hp', 'email', 'pekerjaan', 'kelompok_tani',
  'lahan', 'luas_m2', 'luas_ha', 'jenis_lahan', 'jenis_tanaman', 'tanaman_lain', 'kepemilikan_lahan', 'status_kepemilikan', 'lat', 'lng',
  'status_kesuburan', 'klaster', 'sumber_klaster'];

/** Satu baris per bidang lahan (petani tanpa bidang tetap satu baris bila tidak ada saringan bidang). */
export function barisEkspor(rows, data, { saringan = {}, admin = false } = {}) {
  const out = [];
  for (const p of rows) {
    const dasar = {
      id_petani: p.id, nama: p.nama, alamat: p.alamat, desa: p.desa, kecamatan: p.kecamatan, kabupaten: p.kabupaten,
      provinsi: data.namaProvinsi(p.provinsi), nomor_hp: p.telepon ? formatTelepon(p.telepon) : null, email: p.email,
      pekerjaan: teksPekerjaan(p), kelompok_tani: p.kelompok_tani, dibuat: p.dibuat, diperbarui: p.diperbarui
    };
    if (admin) dasar.pencatat = p.pencatat_email || null;
    const ls = bidangTerpilih(p, saringan);
    if (!ls.length) {
      if (!adaSaringanLahan(saringan)) out.push(dasar);
      continue;
    }
    for (const l of ls) {
      out.push({
        ...dasar,
        lahan: l.nama, luas_m2: l.luas_m2, luas_ha: Math.round((l.luas_m2 / 10000) * 10000) / 10000,
        jenis_lahan: label(JENIS_LAHAN, l.jenis_lahan), jenis_tanaman: namaKomoditas(data, l.komoditas, l.komoditas_lain),
        tanaman_lain: daftarTanamanLain(data, l.komoditas_lain).join(', ') || null,
        kepemilikan_lahan: label(KEPEMILIKAN_LAHAN, l.kepemilikan), status_kepemilikan: label(STATUS_KEPEMILIKAN, l.status_kepemilikan),
        lat: l.lat, lng: l.lng,
        status_kesuburan: l.k.kesuburan && l.k.kesuburan.status ? LABEL_STATUS[l.k.kesuburan.status] : null,
        klaster: l.k.klaster, sumber_klaster: l.k.sumber
      });
    }
  }
  return out;
}

// ------------------------------------------------------------------ agregat publik (§9)

const bulat1 = (x) => Math.round(x * 10) / 10;
const KUNCI_KLASTER = ['A', 'B', 'C', 'tanpa'];
const KLASTER_NULL = () => ({ A: null, B: null, C: null, tanpa: null });
/** Hitungan yang dirahasiakan: 1 sampai ambang − 1 (nol bukan data pribadi). */
const sensitif = (n) => n > 0 && n < AMBANG_PUBLIK;

/**
 * Agregat anonim untuk GET /api/petani/ringkas. Hanya pencatat aktif; klaster per petani (bidang terluas).
 * Tanpa nama, alamat, HP, email, koordinat, atau id. Setiap hitungan < 3 → null, dan hitungan 1–2 juga tidak
 * boleh DAPAT DIHITUNG dari angka lain yang tampil (mis. nasional − Σ provinsi, atau jumlah petani provinsi −
 * sel klaster lain):
 *  1. Provinsi (alamat petani) dicantumkan bila ≥ 3 petani. Supresi komplementer: provinsi yang tidak
 *     dicantumkan, digabung (= nasional − Σ provinsi tampil), harus berisi 0 atau ≥ 3 petani dan 0 atau ≥ 3
 *     bidang — bila tidak, provinsi tampil terkecil ikut disembunyikan (berulang). Tanpa ini luas, bidang, dan
 *     klaster satu-dua petani di provinsi kecil terbuka lewat pengurangan.
 *  2. Klaster provinsi: bila ada sel 1–2, keempat sel provinsi itu null (sel null tunggal dapat dihitung dari
 *     jumlah petani provinsi); selain itu sel 0 → null.
 *  3. Klaster nasional: keempatnya null bila ada sel nasional 1–2, atau bila klaster gabungan provinsi yang
 *     klasternya tidak tampil (nasional − Σ provinsi yang klasternya tampil) bernilai 1–2 di salah satu klaster.
 *  4. Bidang & luas nasional null bila ada provinsi tampil dengan 1–2 bidang: bidang/luas provinsi itu null,
 *     tetapi akan terbuka lewat nasional − Σ provinsi (aturan 1 diketahui umum: gabungan provinsi tersembunyi
 *     tidak pernah berisi 1–2 bidang, sehingga selisih 1–2 pasti milik provinsi tampil itu).
 * luas_ha null bila petani atau bidangnya < 3. Nasional dengan < 3 petani: semua null.
 */
export function ringkasPublik(db, data, { provinsi = '' } = {}) {
  const rows = muatPetani(db, data, { hanyaAktif: true });
  const baru = () => ({ petani: 0, lahan: 0, luas: 0, klaster: { A: 0, B: 0, C: 0, tanpa: 0 } });
  const tambah = (acc, p) => {
    acc.petani++;
    acc.lahan += p.lahan.length;
    for (const l of p.lahan) acc.luas += Number(l.luas_m2) || 0;
    acc.klaster[p.klaster || 'tanpa']++;
  };
  const nasional = baru();
  const perProv = new Map();
  for (const p of rows) {
    tambah(nasional, p);
    if (!perProv.has(p.provinsi)) perProv.set(p.provinsi, baru());
    tambah(perProv.get(p.provinsi), p);
  }
  const sembunyi = (n) => (n < AMBANG_PUBLIK ? null : n);
  const luasHa = (a) => (a.petani < AMBANG_PUBLIK || a.lahan < AMBANG_PUBLIK ? null : bulat1(a.luas / 10000));

  // 1. Provinsi tampil (≥ 3 petani) + supresi komplementer terhadap gabungan provinsi tersembunyi.
  const tampil = [...perProv.entries()].filter(([, a]) => a.petani >= AMBANG_PUBLIK)
    .sort((x, y) => x[1].petani - y[1].petani || x[1].lahan - y[1].lahan || x[0].localeCompare(y[0]));
  const sisa = () => tampil.reduce((s, [, a]) => ({ petani: s.petani - a.petani, lahan: s.lahan - a.lahan }), { petani: nasional.petani, lahan: nasional.lahan });
  for (let r = sisa(); tampil.length && (sensitif(r.petani) || sensitif(r.lahan)); r = sisa()) tampil.shift();

  // 2. Klaster provinsi: semua-atau-tidak-sama-sekali per provinsi.
  const daftar = tampil.map(([slug, a]) => {
    const bersih = !KUNCI_KLASTER.some((k) => sensitif(a.klaster[k]));
    return { slug, a, bersih, klaster: bersih ? Object.fromEntries(KUNCI_KLASTER.map((k) => [k, sembunyi(a.klaster[k])])) : KLASTER_NULL() };
  });

  let nas = { petani: null, lahan: null, luas_ha: null, klaster: KLASTER_NULL() };
  if (nasional.petani >= AMBANG_PUBLIK) {
    // 3. Klaster nasional: sel 1–2, atau selisih terhadap provinsi berklaster tampil yang bernilai 1–2 → semua null.
    const selisih = KUNCI_KLASTER.map((k) => daftar.reduce((t, d) => t - (d.bersih ? d.a.klaster[k] : 0), nasional.klaster[k]));
    const bocor = KUNCI_KLASTER.some((k) => sensitif(nasional.klaster[k])) || selisih.some(sensitif);
    // 4. Bidang/luas provinsi tampil yang null (1–2 bidang) akan terbuka lewat nasional − Σ provinsi.
    const bocorLahan = daftar.some((d) => sensitif(d.a.lahan));
    nas = {
      petani: nasional.petani,
      lahan: bocorLahan ? null : sembunyi(nasional.lahan),
      luas_ha: bocorLahan ? null : luasHa(nasional),
      klaster: bocor ? KLASTER_NULL() : Object.fromEntries(KUNCI_KLASTER.map((k) => [k, sembunyi(nasional.klaster[k])]))
    };
  }
  const daftarTampil = daftar
    .filter((d) => !provinsi || d.slug === provinsi)
    .map((d) => ({ provinsi: d.slug, nama: data.namaProvinsi(d.slug), petani: d.a.petani, lahan: sembunyi(d.a.lahan), luas_ha: luasHa(d.a), klaster: d.klaster }))
    .sort((x, y) => y.petani - x.petani || x.nama.localeCompare(y.nama, 'id'));
  return { ok: true, diperbarui: new Date().toISOString(), ambang: AMBANG_PUBLIK, nasional: nas, provinsi: daftarTampil };
}
