// Modul peta potensi lahan & hasil pertanian: klaster A/B/C per provinsi untuk padi, bawang merah,
// cabai besar, dan cabai rawit; peta kesuburan tanah; 38 halaman provinsi; JSON & dataset turunan.
// Spesifikasi: docs/SPEK-PETA-POTENSI.md. Fungsi publik dipanggil oleh build/build.mjs; jenks(),
// hitungKlaster(), buatPencocokProvinsi(), dan svgPeta() juga diuji di build/test/peta.test.mjs.
// CSP: tidak ada atribut style/on* dan skrip/gaya sebaris — warna lewat kelas di src/assets/css/peta.css,
// arsir "tanpa data" lewat atribut fill="url(#…)" ke <pattern> di <defs> SVG itu sendiri.
import fs from 'node:fs';
import path from 'node:path';
import { esc, stripTags, readJSON, fmtDate } from './util.mjs';
import { renderDocument, breadcrumbHtml, breadcrumbLd, icon } from './layout.mjs';
import { barChart } from './panels.mjs';
import * as agro from '../../src/assets/js/agro.js';
import * as kesuburanJs from '../../src/assets/js/kesuburan.js';

const URL_INDUK = '/peta-potensi/';
const URL_KESUBURAN = '/peta-potensi/kesuburan-tanah/';
const URL_METODE = '/peta-potensi/metode/';
const URL_DAFTAR_PETANI = '/aplikasi/petani/baru';
const API_RINGKAS_PETANI = '/api/petani/ringkas';
const urlKomoditas = (slug) => `/peta-potensi/${slug}/`;
const urlProvinsi = (slug) => `/peta-potensi/provinsi/${slug}/`;

const KLASTER = ['A', 'B', 'C'];
const KELAS_KESUBURAN = ['tinggi', 'sedang', 'rendah'];
const HURUF_KESUBURAN = { tinggi: 'T', sedang: 'S', rendah: 'R' };
const LABEL_KESUBURAN = { tinggi: 'Tinggi', sedang: 'Sedang', rendah: 'Rendah' };
const LABEL_STATUS = { dinilai: 'Dinilai', kecil: 'Produksi sangat kecil', 'tidak-berproduksi': 'Tidak berproduksi', 'tanpa-data': 'Tanpa data' };
const MIN_JENKS = 6; // |E| < 6 → bagi tiga menurut peringkat (§3 langkah 7)
const HURUF_MIN = [28, 18]; // bbox minimal (piksel peta) agar huruf klaster digambar (§4)
const PATH_SAH = /^[MmLlHhVvCcSsQqTtAaZz0-9eE.,\s+-]+$/;

// ---------------------------------------------------------------- format angka
const f = agro.fmt;
const angka = (v, d = 0) => (v === null || v === undefined || !Number.isFinite(v) ? '–' : f(v, d, d));
const bertanda = (v, d = 2) => (v === null || v === undefined || !Number.isFinite(v) ? '–' : `${v > 0 ? '+' : v < 0 ? '−' : ''}${f(Math.abs(v), d, d)}`);
const persen = (v) => (v === null || v === undefined || !Number.isFinite(v) ? '–' : v < 0.1 ? f(v, 3, 2) : f(v, 2, 2));
const bulat = (v, d = 4) => (v === null || v === undefined || !Number.isFinite(v) ? null : Number(v.toFixed(d)));
const kecilAwal = (s) => { const t = String(s || ''); return t.charAt(0).toLowerCase() + t.slice(1); };
const besarAwal = (s) => { const t = String(s || ''); return t.charAt(0).toUpperCase() + t.slice(1); };

/** Produksi ringkas: 10,44 juta ton GKG / 12.345 ton. */
function ton(v, satuan = 'ton') {
  if (v === null || v === undefined || !Number.isFinite(v)) return '–';
  if (v >= 1e6) return `${f(v / 1e6, 2, 2)} juta ${satuan}`;
  return `${f(v, 0)} ${satuan}`;
}

/** ['a','b','c'] → "a, b, dan c". */
function daftarKata(items) {
  const a = items.filter(Boolean);
  if (a.length <= 1) return a.join('');
  if (a.length === 2) return `${a[0]} dan ${a[1]}`;
  return `${a.slice(0, -1).join(', ')}, dan ${a[a.length - 1]}`;
}

// ---------------------------------------------------------------- pencocokan nama provinsi (§3 langkah 1)
/** Kunci pencocokan: tanpa beda huruf besar/kecil, spasi, titik, tanda hubung, dan diakritik. */
export function kunciNama(s) {
  return String(s ?? '').normalize('NFKD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[\s._-]+/g, '');
}

/** Alias resmi/umum di tabel BPS. Nama baku (`nama`), `nama_resmi`, dan slug selalu diterima. */
const ALIAS_PROVINSI = {
  'dki-jakarta': ['DKI Jakarta', 'D.K.I. Jakarta', 'Daerah Khusus Jakarta', 'Daerah Khusus Ibukota Jakarta'],
  'di-yogyakarta': ['DI Yogyakarta', 'D.I. Yogyakarta', 'Daerah Istimewa Yogyakarta', 'DIY'],
  'kepulauan-bangka-belitung': ['Kep. Bangka Belitung', 'Bangka Belitung'],
  'kepulauan-riau': ['Kep. Riau']
};

/**
 * Pencocok nama → slug untuk daftar provinsi `[{ slug, nama, nama_resmi? }]`.
 * @returns {(nama: string) => string|null} slug, atau null bila nama tidak dikenal.
 */
export function buatPencocokProvinsi(provinsi) {
  const indeks = new Map();
  const tambah = (nama, slug) => {
    const k = kunciNama(nama);
    if (!k) return;
    const ada = indeks.get(k);
    if (ada && ada !== slug) throw new Error(`nama provinsi "${nama}" ambigu (${ada} / ${slug})`);
    indeks.set(k, slug);
  };
  for (const p of provinsi || []) {
    tambah(p.slug, p.slug);
    tambah(p.nama, p.slug);
    if (p.nama_resmi) tambah(p.nama_resmi, p.slug);
    for (const a of ALIAS_PROVINSI[p.slug] || []) tambah(a, p.slug);
  }
  return (nama) => indeks.get(kunciNama(nama)) || null;
}

// ---------------------------------------------------------------- Jenks natural breaks (§3 langkah 7)
/**
 * Jenks natural breaks optimal — pemrograman dinamis Fisher (1958): membagi nilai terurut menjadi kelas
 * berurutan yang meminimalkan jumlah kuadrat simpangan (SSD) di dalam kelas.
 * Nilai kembar tidak pernah dipisah ke kelas berbeda, jadi bila nilai unik < k, jumlah kelas = jumlah nilai unik.
 * @param {number[]} values
 * @param {number} k jumlah kelas (bilangan bulat ≥ 1)
 * @returns {number[]} batas `[min, atas kelas 1, …, atas kelas m]` (panjang m + 1, m = min(k, nilai unik)); [] bila kosong.
 *   Nilai v masuk kelas j (0 = terendah) bila batas[j] < v ≤ batas[j + 1] (kelas 0 juga memuat batas[0]).
 */
export function jenks(values, k) {
  if (!Array.isArray(values)) throw new TypeError('jenks: values harus array');
  if (!Number.isInteger(k) || k < 1) throw new RangeError('jenks: k harus bilangan bulat ≥ 1');
  const xs = values.map((v) => (typeof v === 'number' ? v : NaN));
  if (xs.some((v) => !Number.isFinite(v))) throw new TypeError('jenks: semua nilai harus angka terhingga');
  if (!xs.length) return [];
  xs.sort((a, b) => a - b);
  // Nilai unik + bobot (jumlah kemunculan).
  const u = [];
  const w = [];
  for (const v of xs) {
    if (u.length && u[u.length - 1] === v) w[w.length - 1]++;
    else { u.push(v); w.push(1); }
  }
  const n = u.length;
  const m = Math.min(k, n);
  // Jumlah awalan atas nilai yang digeser ke rata-rata (mengurangi galat pembatalan).
  const rata = xs.reduce((a, b) => a + b, 0) / xs.length;
  const W = [0];
  const S = [0];
  const Q = [0];
  for (let i = 0; i < n; i++) {
    const d = u[i] - rata;
    W.push(W[i] + w[i]);
    S.push(S[i] + w[i] * d);
    Q.push(Q[i] + w[i] * d * d);
  }
  const ssd = (a, b) => { // indeks unik a..b (inklusif)
    const ww = W[b + 1] - W[a];
    const s = S[b + 1] - S[a];
    return Math.max(0, Q[b + 1] - Q[a] - (s * s) / ww);
  };
  // D[j][i] = SSD minimum untuk u[0..i] dalam j+1 kelas; B[j][i] = indeks awal kelas terakhir.
  const D = Array.from({ length: m }, () => new Float64Array(n).fill(Infinity));
  const B = Array.from({ length: m }, () => new Int32Array(n));
  for (let i = 0; i < n; i++) D[0][i] = ssd(0, i);
  for (let j = 1; j < m; j++) {
    for (let i = j; i < n; i++) {
      let best = Infinity;
      let arg = j;
      for (let s = j; s <= i; s++) {
        const c = D[j - 1][s - 1] + ssd(s, i);
        if (c < best) { best = c; arg = s; }
      }
      D[j][i] = best;
      B[j][i] = arg;
    }
  }
  const awal = new Array(m);
  let i = n - 1;
  for (let j = m - 1; j >= 1; j--) { awal[j] = B[j][i]; i = awal[j] - 1; }
  awal[0] = 0;
  const batas = [u[0]];
  for (let j = 0; j < m; j++) batas.push(u[j < m - 1 ? awal[j + 1] - 1 : n - 1]);
  return batas;
}

/** Indeks kelas (0 = terendah) nilai v menurut batas hasil jenks(). */
export function kelasJenks(v, batas) {
  for (let j = 1; j < batas.length; j++) if (v <= batas[j]) return j - 1;
  return Math.max(0, batas.length - 2);
}

/** Posisi relatif 0..1 dari atas → A (sepertiga atas), B, C. Dipakai untuk Jenks (m kelas) dan pembagian peringkat. */
function labelPosisi(posisi) {
  return KLASTER[Math.min(2, Math.max(0, Math.floor(posisi * 3)))];
}

function nilaiBaku(xs) {
  const n = xs.length;
  if (!n) return [];
  const rata = xs.reduce((a, b) => a + b, 0) / n;
  const sb = Math.sqrt(xs.reduce((a, b) => a + (b - rata) ** 2, 0) / n); // simpangan baku populasi
  return xs.map((x) => (sb > 1e-12 ? (x - rata) / sb : 0));
}

// Penanganan pencilan (§3 langkah 4–5) dari konfigurasi: produktivitas dalam log₁₀ dan/atau z dibatasi ±batas.
const TRANSFORMASI_PRODUKTIVITAS = ['linear', 'log10'];
const logProduktivitas = (konf) => (konf || {}).transformasi_produktivitas === 'log10';
const batasBaku = (konf) => {
  const b = (konf || {}).batas_nilai_baku;
  return Number.isFinite(b) && b > 0 ? b : null;
};
/** "z(log₁₀ produktivitas)" atau "z(produktivitas)" — untuk rumus di halaman. */
const teksZProduktivitas = (konf) => (logProduktivitas(konf) ? 'z(log₁₀ produktivitas)' : 'z(produktivitas)');
/** Batas nilai baku untuk teks: maks 2 desimal, tanpa nol ekor (2 → "2", 1,5 → "1,5"). */
const teksBatas = (konf) => f(batasBaku(konf), 2);
/** Konfigurasi produktivitas gabungan beberapa tahun (§3 langkah 2), atau null. */
const gabungan = (konf) => {
  const g = (konf || {}).produktivitas_gabungan;
  return g && typeof g === 'object' ? g : null;
};
const KUNCI_BOBOT = ['produktivitas', 'kesuburan', 'skala_produksi'];
const KEPEKAAN_BAWAAN = { langkah_bobot: 0.1, langkah_batas: 0.25, ambang_sama: 0.8 };
const MUTU_BAWAAN = { rasio_tinggi: 2, rasio_rendah: 0.25 };

// ---------------------------------------------------------------- klaster (§3)
/**
 * Hitung klaster satu komoditas untuk semua provinsi — persis docs/SPEK-PETA-POTENSI.md §3.
 * @param {object[]} baris baris dataset statistik apa adanya (nama provinsi gaya BPS; alias diterima).
 * @param {Object<string, string|null>} kesuburanPerProvinsi slug → 'tinggi' | 'sedang' | 'rendah' | null.
 * @param {object} konfigurasi isi _konfigurasi.json (bobot, ambang_pangsa_minimum_persen, skor_kesuburan) yang
 *   digabung dengan satu entri `komoditas` (kolom, faktor_produktivitas_t_ha) dan `provinsi` = daftar provinsi
 *   wilayah `[{ slug, nama, nama_resmi? }]` (semesta & urutan keluaran).
 *   Opsional: `transformasi_produktivitas` ('linear' | 'log10'), `batas_nilai_baku` (angka > 0 | null), dan
 *   `produktivitas_gabungan` ({ periode, luas_panen: [kolom…], produksi: [kolom…] }: P = Σ produksi ÷ Σ luas panen
 *   atas tahun yang luasnya > 0; status & skala produksi tetap dari kolom tahun terakhir).
 * @returns {{ hasil: Object<string, object>, batas: number[]|null, metode: 'jenks'|'peringkat'|null,
 *   dinilai: number, total_produksi: number, produktivitas_nasional_t_ha: number|null, tanpa_kesuburan: string[],
 *   peringatan: {kode: string, pesan: string}[] }}
 *   hasil[slug] = { klaster, status, skor, z: { produktivitas, kesuburan, skala } | null,
 *   nilai: { luas_panen, produksi, produktivitas_t_ha (yang dipakai skor), produktivitas_tahunan_t_ha, tahun_gabungan,
 *   pangsa_persen }, peringkat }.
 * @throws Error bila ada nama provinsi tak dikenal / ganda, atau bobot / konfigurasi tidak sah.
 */
export function hitungKlaster(baris, kesuburanPerProvinsi, konfigurasi) {
  const konf = konfigurasi || {};
  const daftar = konf.provinsi;
  if (!Array.isArray(daftar) || !daftar.length) throw new Error('hitungKlaster: konfigurasi.provinsi (daftar provinsi { slug, nama }) wajib diisi');
  const bobot = konf.bobot || {};
  for (const k of ['produktivitas', 'kesuburan', 'skala_produksi']) {
    if (!Number.isFinite(bobot[k])) throw new Error(`hitungKlaster: bobot.${k} di konfigurasi harus angka`);
  }
  const kolom = { provinsi: 'provinsi', luas_panen: 'luas_panen', produksi: 'produksi', produktivitas: 'produktivitas', ...(konf.kolom || {}) };
  const faktor = Number.isFinite(konf.faktor_produktivitas_t_ha) ? konf.faktor_produktivitas_t_ha : 1;
  const ambang = Number.isFinite(konf.ambang_pangsa_minimum_persen) ? konf.ambang_pangsa_minimum_persen : 0;
  if (konf.transformasi_produktivitas !== undefined && konf.transformasi_produktivitas !== null && !TRANSFORMASI_PRODUKTIVITAS.includes(konf.transformasi_produktivitas)) {
    throw new Error(`hitungKlaster: transformasi_produktivitas harus "linear" atau "log10" (bukan ${JSON.stringify(konf.transformasi_produktivitas)})`);
  }
  if (konf.batas_nilai_baku !== undefined && konf.batas_nilai_baku !== null && batasBaku(konf) === null) {
    throw new Error(`hitungKlaster: batas_nilai_baku harus angka > 0 atau null (bukan ${JSON.stringify(konf.batas_nilai_baku)})`);
  }
  const gab = gabungan(konf);
  if (konf.produktivitas_gabungan !== undefined && konf.produktivitas_gabungan !== null) {
    const daftarKolom = (a) => Array.isArray(a) && a.length > 0 && a.every((x) => typeof x === 'string' && x);
    if (!gab || !daftarKolom(gab.luas_panen) || !daftarKolom(gab.produksi) || gab.luas_panen.length !== gab.produksi.length) {
      throw new Error('hitungKlaster: produktivitas_gabungan butuh "luas_panen" dan "produksi" berupa daftar kolom yang sama panjang');
    }
  }
  const pakaiLog = logProduktivitas(konf);
  const batasZ = batasBaku(konf);
  const potong = (zs) => (batasZ === null ? zs : zs.map((v) => Math.min(batasZ, Math.max(-batasZ, v))));
  const skorKes = { tinggi: 3, sedang: 2, rendah: 1, ...(konf.skor_kesuburan || {}) };
  const skorNetral = Number.isFinite(skorKes.sedang) ? skorKes.sedang : 2;
  const kes = kesuburanPerProvinsi || {};
  const nama = Object.fromEntries(daftar.map((p) => [p.slug, p.nama]));
  const peringatan = [];

  // 1. Baris → provinsi.
  const cocok = buatPencocokProvinsi(daftar);
  const perSlug = new Map();
  const takDikenal = [];
  const ganda = [];
  for (const b of Array.isArray(baris) ? baris : []) {
    const n = b ? b[kolom.provinsi] : undefined;
    const slug = cocok(n);
    if (!slug) takDikenal.push(`"${n}"`);
    else if (perSlug.has(slug)) ganda.push(`"${n}"`);
    else perSlug.set(slug, b);
  }
  if (takDikenal.length) throw new Error(`nama provinsi tidak dikenal: ${takDikenal.join(', ')}`);
  if (ganda.length) throw new Error(`provinsi tercantum lebih dari sekali: ${ganda.join(', ')}`);

  // 2. Nilai & status per provinsi.
  const tidakSah = [];
  const baca = (b, id, slug) => {
    const v = b[id];
    if (v === null || v === undefined || v === '') return null;
    if (typeof v !== 'number' || !Number.isFinite(v) || v < 0) { tidakSah.push(`${nama[slug]} (${id})`); return null; }
    return v;
  };
  const hasil = {};
  let total = 0;
  // Produktivitas nasional pada periode yang sama dengan P: Σ produksi ÷ Σ luas panen (provinsi yang keduanya > 0).
  let nasProd = 0;
  let nasLuas = 0;
  for (const p of daftar) {
    const b = perSlug.get(p.slug);
    const luas = b ? baca(b, kolom.luas_panen, p.slug) : null;
    const produksi = b ? baca(b, kolom.produksi, p.slug) : null;
    const prodAsli = b ? baca(b, kolom.produktivitas, p.slug) : null;
    // Produktivitas 0 padahal produksi > 0 = data tidak konsisten → produksi ÷ luas (log₁₀ 0 tidak terdefinisi).
    const prodT = prodAsli !== null && prodAsli > 0 ? prodAsli * faktor : produksi !== null && luas > 0 ? produksi / luas : null;
    // Produktivitas gabungan: Σ produksi ÷ Σ luas panen atas tahun yang luas panennya > 0 dan produksinya terisi.
    let prodGab = null;
    let tahunGab = 0;
    if (gab && b) {
      let L = 0;
      let Q = 0;
      gab.luas_panen.forEach((idL, i) => {
        const l = baca(b, idL, p.slug);
        const q = baca(b, gab.produksi[i], p.slug);
        if (l !== null && q !== null && l > 0) { L += l; Q += q; tahunGab++; }
      });
      if (L > 0 && Q > 0) { prodGab = Q / L; nasProd += Q; nasLuas += L; }
    } else if (!gab && produksi > 0 && luas > 0) {
      nasProd += produksi;
      nasLuas += luas;
    }
    let status = 'dinilai';
    if (!b || produksi === null) status = 'tanpa-data';
    else if (produksi === 0 || luas === 0) status = 'tidak-berproduksi';
    else if (prodT === null && prodGab === null) {
      status = 'tanpa-data';
      peringatan.push({ kode: 'produktivitas-kosong', pesan: `${p.nama}: produktivitas tidak bisa ditentukan (produktivitas kosong atau 0 dan luas panen kosong) — dianggap tanpa data` });
    } else if (prodAsli === 0) {
      peringatan.push({ kode: 'produktivitas-nol', pesan: `${p.nama}: produktivitas 0 padahal produksi > 0 — dipakai produksi ÷ luas panen` });
    }
    if (status === 'dinilai' && gab && prodGab === null) {
      peringatan.push({ kode: 'produktivitas-gabungan-kosong', pesan: `${p.nama}: produktivitas gabungan ${gab.periode || ''} tidak bisa dihitung — dipakai angka satu tahun` });
    }
    if (produksi !== null) total += produksi;
    const P = gab && prodGab !== null ? prodGab : prodT;
    hasil[p.slug] = {
      klaster: null, status, skor: null, z: null,
      nilai: { luas_panen: luas, produksi, produktivitas_t_ha: P, produktivitas_tahunan_t_ha: prodT, tahun_gabungan: gab ? tahunGab : null, pangsa_persen: null },
      peringkat: null
    };
  }
  if (tidakSah.length) peringatan.push({ kode: 'nilai-tidak-sah', pesan: `nilai bukan angka ≥ 0 diabaikan: ${tidakSah.join(', ')}` });

  // 3. Pangsa produksi nasional & ambang minimum → status "kecil", klaster C.
  for (const p of daftar) {
    const h = hasil[p.slug];
    if (h.nilai.produksi !== null && total > 0) h.nilai.pangsa_persen = (h.nilai.produksi / total) * 100;
    if (h.status === 'dinilai' && h.nilai.pangsa_persen < ambang) { h.status = 'kecil'; h.klaster = 'C'; }
  }

  // 4–6. Himpunan dinilai E, nilai baku, skor berbobot.
  const E = daftar.map((p) => p.slug).filter((s) => hasil[s].status === 'dinilai');
  const tanpaKes = [];
  const F = E.map((s) => {
    const kelas = kes[s];
    if (kelas && Object.hasOwn(skorKes, kelas) && Number.isFinite(skorKes[kelas])) return skorKes[kelas];
    tanpaKes.push(s);
    return skorNetral;
  });
  if (tanpaKes.length) {
    peringatan.push({ kode: 'kesuburan-kosong', pesan: `kesuburan tanah belum ada untuk ${tanpaKes.length} provinsi dinilai (dipakai skor ${skorNetral}): ${tanpaKes.map((s) => nama[s]).join(', ')}` });
  }
  const zP = potong(nilaiBaku(E.map((s) => (pakaiLog ? Math.log10(hasil[s].nilai.produktivitas_t_ha) : hasil[s].nilai.produktivitas_t_ha))));
  const zF = potong(nilaiBaku(F));
  const zS = potong(nilaiBaku(E.map((s) => Math.log10(hasil[s].nilai.produksi))));
  E.forEach((s, i) => {
    const h = hasil[s];
    h.z = { produktivitas: zP[i], kesuburan: zF[i], skala: zS[i] };
    h.skor = bobot.produktivitas * zP[i] + bobot.kesuburan * zF[i] + bobot.skala_produksi * zS[i];
  });

  // 7–8. Tiga kelas (Jenks; |E| < 6 → menurut peringkat) dan peringkat skor menurun.
  let batas = null;
  let metode = null;
  if (E.length) {
    const urut = [...E].sort((a, b) => hasil[b].skor - hasil[a].skor);
    if (E.length < MIN_JENKS) {
      metode = 'peringkat';
      // Posisi tengah tiap kelompok skor kembar menentukan sepertiga atas (A), tengah (B), bawah (C).
      for (let i = 0; i < urut.length;) {
        let j = i;
        while (j + 1 < urut.length && hasil[urut[j + 1]].skor === hasil[urut[i]].skor) j++;
        const K = labelPosisi(((i + j) / 2 + 0.5) / urut.length);
        for (let t = i; t <= j; t++) hasil[urut[t]].klaster = K;
        i = j + 1;
      }
    } else {
      metode = 'jenks';
      batas = jenks(E.map((s) => hasil[s].skor), 3);
      const m = batas.length - 1; // 3, atau kurang bila skor unik < 3 (2 kelas → A & C; 1 kelas → B)
      for (const s of E) hasil[s].klaster = labelPosisi((m - 1 - kelasJenks(hasil[s].skor, batas) + 0.5) / m);
    }
    urut.forEach((s, i) => {
      hasil[s].peringkat = i > 0 && hasil[s].skor === hasil[urut[i - 1]].skor ? hasil[urut[i - 1]].peringkat : i + 1;
    });
  }
  return {
    hasil, batas, metode, dinilai: E.length, total_produksi: total,
    produktivitas_nasional_t_ha: nasLuas > 0 ? nasProd / nasLuas : null,
    tanpa_kesuburan: tanpaKes, peringatan
  };
}

/** Kelas dari skor dengan batas Jenks tetap (A bila > batas[2], B bila > batas[1], selain itu C); null bila bukan 3 kelas. */
function kelasDariBatas(skor, batas) {
  if (!Array.isArray(batas) || batas.length !== 4 || !Number.isFinite(skor)) return null;
  return skor > batas[2] ? 'A' : skor > batas[1] ? 'B' : 'C';
}

/**
 * Uji kepekaan klaster (§3 langkah 10; OECD & JRC 2008 langkah 7): hitung ulang dengan bobot tiap indikator
 * ±langkah_bobot (satu per satu, lalu dinormalkan ke jumlah 1) × batas nilai baku {b − langkah_batas, b,
 * b + langkah_batas} (b null → tanpa batas saja). Transformasi produktivitas tetap seperti konfigurasi; varian
 * pertama = konfigurasi situs. Varian yang menyusutkan Klaster A menjadi SATU provinsi padahal dasarnya lebih dari satu
 * — keadaan "satu pencilan menjadi satu-satunya Klaster A" yang justru dicegah pemotongan nilai baku — tidak dihitung
 * (`ditolak`), sama seperti nilai baku biasa ditolak metode ini. Untuk provinsi dinilai: `sama` = porsi varian yang
 * dihitung dengan kelas yang sama seperti `dasar`, `dekat_batas` = sama < ambang_sama, `kelas_alternatif` = kelas lain
 * yang muncul (urut A, B, C).
 * @param {object[]} baris @param {object} kesuburanPerProvinsi @param {object} konfigurasi sama seperti hitungKlaster
 * @param {object} dasar hasil hitungKlaster dengan konfigurasi itu
 * @returns {{ varian, varian_total, ditolak, set_bobot, langkah_bobot, langkah_batas, ambang_sama, batas_diuji, hasil, tetap, dekat }}
 */
export function ujiKepekaan(baris, kesuburanPerProvinsi, konfigurasi, dasar) {
  const konf = konfigurasi || {};
  const opsi = { ...KEPEKAAN_BAWAAN, ...(konf.kepekaan || {}) };
  const bobot = konf.bobot;
  const setBobot = [{ ...bobot }];
  for (const k of KUNCI_BOBOT) {
    for (const d of [opsi.langkah_bobot, -opsi.langkah_bobot]) {
      const w = { ...bobot, [k]: Math.max(0, bobot[k] + d) };
      const j = KUNCI_BOBOT.reduce((a, x) => a + w[x], 0);
      if (j > 0) setBobot.push(Object.fromEntries(KUNCI_BOBOT.map((x) => [x, w[x] / j])));
    }
  }
  const b = batasBaku(konf);
  const setBatas = b === null ? [null] : [...new Set([b, Math.max(opsi.langkah_batas, b - opsi.langkah_batas), b + opsi.langkah_batas])];
  const E = Object.keys(dasar.hasil).filter((s) => dasar.hasil[s].status === 'dinilai');
  const jumlahA = (r) => E.filter((s) => r.hasil[s].klaster === 'A').length;
  const nA0 = jumlahA(dasar);
  const cacah = Object.fromEntries(E.map((s) => [s, { sama: 0, lain: new Set() }]));
  let n = 0;
  let total = 0;
  let ditolak = 0;
  for (const w of setBobot) {
    for (const bz of setBatas) {
      const r = total === 0 ? dasar : hitungKlaster(baris, kesuburanPerProvinsi, { ...konf, bobot: w, batas_nilai_baku: bz });
      total++;
      if (total > 1 && nA0 > 1 && jumlahA(r) === 1) { ditolak++; continue; }
      n++;
      for (const s of E) {
        const kl = r.hasil[s].klaster;
        if (kl === dasar.hasil[s].klaster) cacah[s].sama++;
        else if (kl) cacah[s].lain.add(kl);
      }
    }
  }
  const hasil = {};
  for (const s of E) {
    const sama = cacah[s].sama / n;
    hasil[s] = { sama, dekat_batas: sama < opsi.ambang_sama, kelas_alternatif: KLASTER.filter((K) => cacah[s].lain.has(K)) };
  }
  return {
    varian: n, varian_total: total, ditolak, set_bobot: setBobot.length,
    langkah_bobot: opsi.langkah_bobot, langkah_batas: b === null ? null : opsi.langkah_batas, ambang_sama: opsi.ambang_sama,
    batas_diuji: setBatas.slice().sort((x, y) => (x ?? 0) - (y ?? 0)), hasil,
    tetap: E.filter((s) => hasil[s].sama === 1).length,
    dekat: E.filter((s) => hasil[s].dekat_batas)
  };
}

/**
 * Penanda mutu data (§3 langkah 11, hanya tampilan): produktivitas provinsi dinilai > rasio_tinggi × atau
 * < rasio_rendah × produktivitas nasional periode yang sama. `klaster_tanpa` = kelas bila z(produktivitas) = 0
 * dengan batas Jenks tetap, diisi hanya bila berbeda dari kelas sebenarnya.
 */
export function tandaiMutu(dasar, konfigurasi) {
  const konf = konfigurasi || {};
  const opsi = { ...MUTU_BAWAAN, ...(konf.mutu_data || {}) };
  const nas = dasar.produktivitas_nasional_t_ha;
  const out = {};
  for (const [s, h] of Object.entries(dasar.hasil)) {
    out[s] = null;
    if (h.status !== 'dinilai' || !(nas > 0) || !(h.nilai.produktivitas_t_ha > 0)) continue;
    const rasio = h.nilai.produktivitas_t_ha / nas;
    if (rasio <= opsi.rasio_tinggi && rasio >= opsi.rasio_rendah) continue;
    const K0 = dasar.metode === 'jenks' ? kelasDariBatas(h.skor - konf.bobot.produktivitas * h.z.produktivitas, dasar.batas) : null;
    out[s] = { rasio, arah: rasio > 1 ? 'tinggi' : 'rendah', klaster_tanpa: K0 && K0 !== h.klaster ? K0 : null };
  }
  return out;
}

// ---------------------------------------------------------------- muat & validasi data (§1, §2)
function tahunData(ds, c) {
  const t = ds.tahun;
  if (Array.isArray(t)) {
    const n = t.map(Number).filter(Number.isFinite);
    if (n.length) return Math.max(...n);
  } else if (t !== null && t !== undefined && t !== '' && Number.isFinite(Number(t))) return Number(t);
  const m = /(\d{4})/.exec(String((c.kolom || {}).produksi || ''));
  return m ? Number(m[1]) : null;
}

/**
 * Muat & validasi src/data/{wilayah,peta,potensi}/ + dataset statistik komoditas, lalu hitung klaster.
 * Dipanggil sesudah loadAllData(). Mengembalikan null bila data inti (wilayah, geometri, konfigurasi) tidak ada.
 */
export function loadPeta(root, report, data) {
  const D = path.join(root, 'src', 'data');
  const galat = (m) => report.errors.push(m);
  const awas = (m) => report.warnings.push(m);
  const baca = (relPath, wajib) => {
    const file = path.join(D, ...relPath.split('/'));
    if (!fs.existsSync(file)) {
      if (wajib) galat(`src/data/${relPath}: berkas tidak ada — peta potensi tidak lengkap`);
      return null;
    }
    return readJSON(file, report.errors);
  };
  const wil = baca('wilayah/provinsi.json', true);
  const kab = baca('wilayah/kabupaten.json', true);
  const geoMentah = baca('peta/indonesia-provinsi.json', true);
  const geoRinganMentah = baca('peta/indonesia-provinsi-ringan.json', false);
  const konf = baca('potensi/_konfigurasi.json', true);
  if (!wil || !geoMentah || !konf) return null;

  // Wilayah: provinsi.
  const bySlug = {};
  (Array.isArray(wil.provinsi) ? wil.provinsi : []).forEach((p, i) => {
    const where = `src/data/wilayah/provinsi.json: provinsi[${i}]`;
    if (!p || !/^[a-z0-9-]+$/.test(p.slug || '') || !p.nama) { galat(`${where}: butuh "slug" (huruf kecil, angka, tanda hubung) dan "nama"`); return; }
    if (bySlug[p.slug]) { galat(`${where}: slug "${p.slug}" ganda`); return; }
    bySlug[p.slug] = p;
  });
  const provinsi = Object.values(bySlug);
  if (!provinsi.length) return null;
  if (provinsi.length !== 38) awas(`src/data/wilayah/provinsi.json: berisi ${provinsi.length} provinsi (diharapkan 38)`);
  try { buatPencocokProvinsi(provinsi); } catch (e) { galat(`src/data/wilayah/provinsi.json: ${e.message}`); return null; }

  // Wilayah: kabupaten/kota.
  const kabupaten = [];
  if (kab) {
    const seen = new Set();
    (Array.isArray(kab.kabupaten) ? kab.kabupaten : []).forEach((k, i) => {
      const where = `src/data/wilayah/kabupaten.json: kabupaten[${i}]`;
      if (!k || !/^\d{2}\.\d{2}$/.test(k.kode || '') || !k.nama || !bySlug[k.provinsi] || !['kabupaten', 'kota'].includes(k.jenis)) {
        galat(`${where}: butuh kode "PP.KK", nama, jenis (kabupaten|kota), dan provinsi (slug wilayah)`);
        return;
      }
      if (seen.has(k.kode)) { galat(`${where}: kode ${k.kode} ganda`); return; }
      seen.add(k.kode);
      const kp = String(bySlug[k.provinsi].kode_kemendagri || '');
      if (kp && k.kode.slice(0, 2) !== kp) awas(`${where}: kode ${k.kode} tidak berawalan kode Kemendagri ${bySlug[k.provinsi].nama} (${kp})`);
      kabupaten.push(k);
    });
  }
  const kabPerProv = {};
  for (const k of kabupaten) (kabPerProv[k.provinsi] ||= []).push(k);

  // Geometri.
  const periksaGeo = (g, nama) => {
    const where = `src/data/peta/${nama}`;
    if (!g || !Number.isFinite(g.lebar) || !Number.isFinite(g.tinggi) || !Array.isArray(g.provinsi)) { galat(`${where}: butuh "lebar", "tinggi", dan "provinsi"[]`); return null; }
    const per = {};
    g.provinsi.forEach((p, i) => {
      if (!p || !bySlug[p.slug]) { galat(`${where}: provinsi[${i}] slug "${p && p.slug}" tidak ada di wilayah/provinsi.json`); return; }
      if (typeof p.d !== 'string' || !PATH_SAH.test(p.d)) { galat(`${where}: ${p.slug}: "d" bukan data path SVG yang sah`); return; }
      if (!Array.isArray(p.bbox) || p.bbox.length !== 4 || !p.bbox.every((v) => Number.isFinite(v))) { galat(`${where}: ${p.slug}: "bbox" harus [x0, y0, x1, y1]`); return; }
      if (!Array.isArray(p.titik_label) || p.titik_label.length !== 2 || !p.titik_label.every((v) => Number.isFinite(v))) { galat(`${where}: ${p.slug}: "titik_label" harus [x, y]`); return; }
      if (per[p.slug]) { galat(`${where}: ${p.slug} ganda`); return; }
      per[p.slug] = p;
    });
    const kurang = provinsi.filter((p) => !per[p.slug]);
    if (kurang.length) galat(`${where}: geometri belum ada untuk ${kurang.map((p) => p.nama).join(', ')}`);
    if (!g.atribusi) galat(`${where}: "atribusi" wajib (tampil di setiap peta)`);
    // Urutan & nama mengikuti wilayah/provinsi.json.
    return { ...g, provinsi: provinsi.filter((p) => per[p.slug]).map((p) => ({ ...per[p.slug], nama: p.nama })) };
  };
  const geo = periksaGeo(geoMentah, 'indonesia-provinsi.json');
  if (!geo) return null;
  let geoRingan = geoRinganMentah ? periksaGeo(geoRinganMentah, 'indonesia-provinsi-ringan.json') : null;
  if (!geoRingan) {
    awas('src/data/peta/indonesia-provinsi-ringan.json tidak ada/tidak sah — peta kecil memakai geometri detail');
    geoRingan = geo;
  }

  // Konfigurasi (galat di sini fatal: bobot/ambang/label dipakai di semua halaman).
  const KF = 'src/data/potensi/_konfigurasi.json';
  const awalGalat = report.errors.length;
  const bobot = konf.bobot || {};
  for (const k of ['produktivitas', 'kesuburan', 'skala_produksi']) if (!Number.isFinite(bobot[k])) galat(`${KF}: bobot.${k} harus angka`);
  const jumlahBobot = ['produktivitas', 'kesuburan', 'skala_produksi'].reduce((a, k) => a + (Number(bobot[k]) || 0), 0);
  if (Math.abs(jumlahBobot - 1) > 1e-6) awas(`${KF}: jumlah bobot ${jumlahBobot} (lazimnya 1)`);
  if (!Number.isFinite(konf.ambang_pangsa_minimum_persen)) galat(`${KF}: ambang_pangsa_minimum_persen harus angka`);
  if (konf.transformasi_produktivitas !== undefined && konf.transformasi_produktivitas !== null && !TRANSFORMASI_PRODUKTIVITAS.includes(konf.transformasi_produktivitas)) {
    galat(`${KF}: transformasi_produktivitas harus "linear" atau "log10"`);
  }
  if (konf.batas_nilai_baku !== undefined && konf.batas_nilai_baku !== null && batasBaku(konf) === null) galat(`${KF}: batas_nilai_baku harus angka > 0 atau null`);
  for (const [kunci, bawaan] of [['kepekaan', KEPEKAAN_BAWAAN], ['mutu_data', MUTU_BAWAAN]]) {
    const v = konf[kunci];
    if (v === undefined || v === null) continue;
    if (typeof v !== 'object') { galat(`${KF}: ${kunci} harus objek`); continue; }
    for (const k of Object.keys(v)) {
      if (!(k in bawaan)) galat(`${KF}: ${kunci}.${k} tidak dikenal (${Object.keys(bawaan).join(', ')})`);
      else if (!(Number.isFinite(v[k]) && v[k] > 0)) galat(`${KF}: ${kunci}.${k} harus angka > 0`);
    }
  }
  if (konf.kepekaan && Number.isFinite(konf.kepekaan.ambang_sama) && konf.kepekaan.ambang_sama > 1) galat(`${KF}: kepekaan.ambang_sama harus 0–1`);
  for (const K of KLASTER) {
    if (!(konf.label_klaster && konf.label_klaster[K])) galat(`${KF}: label_klaster.${K} wajib`);
    if (!(konf.penjelasan_klaster && konf.penjelasan_klaster[K])) galat(`${KF}: penjelasan_klaster.${K} wajib`);
  }
  if (!Array.isArray(konf.komoditas) || !konf.komoditas.length) galat(`${KF}: "komoditas" wajib berisi minimal satu komoditas`);
  if (report.errors.length > awalGalat) return null;
  konf.skor_kesuburan = { tinggi: 3, sedang: 2, rendah: 1, ...(konf.skor_kesuburan || {}) };
  for (const kl of KELAS_KESUBURAN) if (!Number.isFinite(konf.skor_kesuburan[kl])) { galat(`${KF}: skor_kesuburan.${kl} harus angka`); return null; }

  // Kondisi tanah & lahan per provinsi (disusun tim data; boleh belum ada).
  const LF = 'src/data/potensi/lahan-provinsi.json';
  const lahanAda = fs.existsSync(path.join(D, 'potensi', 'lahan-provinsi.json'));
  const lahanBerkas = lahanAda ? baca('potensi/lahan-provinsi.json', false) : null; // JSON rusak → galat dari readJSON
  const lahanBySlug = {};
  let lahan = null;
  if (!lahanAda) {
    awas(`${LF} belum ada — skor kesuburan semua provinsi = 2 (sedang); peta kesuburan tanah belum dibangun (halamannya noindex)`);
  } else if (lahanBerkas) {
    const sumberId = new Set((Array.isArray(lahanBerkas.sumber) ? lahanBerkas.sumber : []).map((s) => s && s.id).filter(Boolean));
    (Array.isArray(lahanBerkas.provinsi) ? lahanBerkas.provinsi : []).forEach((e, i) => {
      if (!e || !bySlug[e.provinsi]) { galat(`${LF}: provinsi[${i}] "${e && e.provinsi}" bukan slug di wilayah/provinsi.json`); return; }
      if (lahanBySlug[e.provinsi]) { galat(`${LF}: provinsi "${e.provinsi}" ganda`); return; }
      if (!KELAS_KESUBURAN.includes(e.kesuburan)) { galat(`${LF}: ${e.provinsi}: kesuburan "${e.kesuburan}" harus tinggi | sedang | rendah`); return; }
      for (const t of e.tanah_situs || []) if (!(data && data.tanah && data.tanah[t])) awas(`${LF}: ${e.provinsi}: tanah_situs "${t}" tidak ada di src/data/tanah/`);
      for (const id of e.sumber_id || []) if (!sumberId.has(id)) awas(`${LF}: ${e.provinsi}: sumber_id "${id}" tidak ada di "sumber"`);
      const lb = e.luas_baku_sawah_ha;
      if (lb !== null && lb !== undefined && !(Number.isFinite(lb) && lb >= 0)) galat(`${LF}: ${e.provinsi}: luas_baku_sawah_ha harus angka ≥ 0 atau null`);
      lahanBySlug[e.provinsi] = e;
    });
    const kurang = provinsi.filter((p) => !lahanBySlug[p.slug]);
    if (kurang.length) awas(`${LF}: belum ada data untuk ${kurang.length} provinsi (skor kesuburan 2): ${kurang.map((p) => p.nama).join(', ')}`);
    if (Object.keys(lahanBySlug).length) lahan = lahanBerkas;
  }
  const kesuburan = Object.fromEntries(provinsi.map((p) => [p.slug, lahanBySlug[p.slug] ? lahanBySlug[p.slug].kesuburan : null]));

  // Klaster per komoditas (dataset statistik dari data.statistik; boleh belum ada).
  const komoditas = [];
  for (const [i, c] of konf.komoditas.entries()) {
    if (!c || !/^[a-z0-9-]+$/.test(c.slug || '') || !c.nama || !c.dataset) { galat(`${KF}: komoditas[${i}] butuh slug, nama, dan dataset`); continue; }
    const ds = data && data.statistik && data.statistik[c.dataset];
    if (!ds) { awas(`src/data/statistik/${c.dataset}.json belum ada — peta potensi ${kecilAwal(c.nama)} dilewati`); continue; }
    const file = ds._file || `src/data/statistik/${c.dataset}.json`;
    const ids = new Set((ds.kolom || []).map((k) => k.id));
    const g = gabungan(c);
    const kolomDipakai = [...Object.values(c.kolom || {}), ...(g ? [...(g.luas_panen || []), ...(g.produksi || [])] : [])];
    const kolomHilang = [...new Set(kolomDipakai.filter((id) => !ids.has(id)))];
    if (kolomHilang.length) { galat(`${file}: kolom ${kolomHilang.join(', ')} (dipakai peta potensi ${c.slug}) tidak ada`); continue; }
    if (g && !g.periode) awas(`${KF}: komoditas ${c.slug}: produktivitas_gabungan tanpa "periode" (mis. "2023–2025") untuk label halaman`);
    const konfHitung = { ...konf, ...c, provinsi };
    let r;
    try {
      r = hitungKlaster(ds.baris, kesuburan, konfHitung);
    } catch (e) {
      galat(`${file}: ${e.message}`);
      continue;
    }
    // Kekosongan kesuburan sudah dilaporkan sekali untuk lahan-provinsi.json.
    for (const w of r.peringatan) if (w.kode !== 'kesuburan-kosong') awas(`${file} (peta potensi ${c.slug}): ${w.pesan}`);
    // Pelengkap transparansi (§3 langkah 10–12): kepekaan, penanda mutu data, Klaster A dengan nilai baku biasa
    // (untuk contoh pencilan di halaman metode) dan Klaster A bila kesuburan tidak diperhitungkan.
    const kepekaan = r.metode === 'jenks' ? ujiKepekaan(ds.baris, kesuburan, konfHitung, r) : null;
    const mutu = tandaiMutu(r, konfHitung);
    const daftarA = (x) => Object.keys(x.hasil).filter((s) => x.hasil[s].klaster === 'A' && x.hasil[s].status === 'dinilai').sort((a, b2) => x.hasil[b2].skor - x.hasil[a].skor);
    const biasa = logProduktivitas(konf) || batasBaku(konf) ? hitungKlaster(ds.baris, kesuburan, { ...konfHitung, transformasi_produktivitas: 'linear', batas_nilai_baku: null }) : null;
    const wb = konf.bobot;
    const wPS = wb.produktivitas + wb.skala_produksi;
    const tanpaKes = wb.kesuburan > 0 && wPS > 0
      ? hitungKlaster(ds.baris, kesuburan, { ...konfHitung, bobot: { produktivitas: wb.produktivitas / wPS, kesuburan: 0, skala_produksi: wb.skala_produksi / wPS } })
      : null;
    // Titik balik: batas nilai baku terkecil (langkah 0,05) yang mengembalikan Klaster A nilai baku biasa yang berisi
    // satu provinsi saja — dicatat di halaman metode sebagai alasan batas tidak digeser lebih jauh dalam uji kepekaan.
    let batasBalik = null;
    const aBiasa = biasa ? daftarA(biasa) : null;
    if (aBiasa && aBiasa.length === 1 && batasBaku(konf) && daftarA(r).length > 1) {
      for (let bz = batasBaku(konf) + 0.05; bz <= 4.0001; bz += 0.05) {
        const rr = hitungKlaster(ds.baris, kesuburan, { ...konfHitung, batas_nilai_baku: Math.round(bz * 100) / 100 });
        const A = daftarA(rr);
        if (A.length === 1 && A[0] === aBiasa[0]) { batasBalik = Math.round(bz * 100) / 100; break; }
      }
    }
    komoditas.push({
      ...c, ds, tahun: tahunData(ds, c), satuanProduksi: (c.satuan && c.satuan.produksi) || 'ton', url: urlKomoditas(c.slug), ...r,
      konfHitung, kepekaan, mutu, periodeProduktivitas: g ? g.periode || null : null,
      biasa: biasa ? { A: aBiasa, hasil: biasa.hasil } : null, batasBalik,
      aTanpaKesuburan: tanpaKes ? daftarA(tanpaKes) : null
    });
  }

  // Aturan status kesuburan PPT 1995 (opsional; dimuat loadAllData dari src/data/kriteria/).
  const ppt = (data && data.kriteria && data.kriteria['status-kesuburan-ppt']) || null;
  if (ppt && !Array.isArray(ppt.aturan)) galat('src/data/kriteria/status-kesuburan-ppt.json: "aturan" harus array');
  else if (ppt) {
    // Kelengkapan & keabsahan aturan diperiksa dengan fungsi yang sama yang dipakai kalkulator dan aplikasi.
    const cek = kesuburanJs.periksaAturan(ppt) || {};
    for (const m of cek.galat || []) galat(`src/data/kriteria/status-kesuburan-ppt.json: ${m}`);
    for (const m of cek.peringatan || []) awas(`src/data/kriteria/status-kesuburan-ppt.json: ${m}`);
  }

  const petaKomoditasSitus = {};
  for (const k of komoditas) for (const s of k.komoditas_situs || []) petaKomoditasSitus[s] = k.url;
  return {
    provinsi, bySlug, kabupaten, kabPerProv,
    sumberWilayah: Array.isArray(wil.sumber) ? wil.sumber : [],
    sumberKabupaten: kab && Array.isArray(kab.sumber) ? kab.sumber : [],
    catatanKabupaten: (kab && kab.catatan) || '',
    geo, geoRingan, konf, lahan, lahanBySlug, kesuburan, komoditas, ppt,
    pulau: [...new Set(provinsi.map((p) => p.pulau || 'Lainnya'))],
    /** slug komoditas situs (padi-sawah, cabai-merah, …) → URL peta potensinya; untuk modul lain. */
    petaKomoditasSitus
  };
}

/**
 * Callout di akhir artikel budidaya yang komoditasnya dipetakan (dicocokkan lewat `halaman` data komoditas), agar
 * pembaca panduan budidaya diarahkan ke klaster provinsinya. '' bila tidak ada atau artikel sudah menautkannya.
 */
export function petaAfterArticle(ctx, page, bodyHtml = '') {
  const P = ctx.data && ctx.data.peta;
  if (!P || !page || !page.url) return '';
  const dipakai = new Set();
  for (const [s, u] of Object.entries(P.petaKomoditasSitus || {})) {
    const km = ctx.data.komoditas && ctx.data.komoditas[s];
    if (!km || km.halaman !== page.url || !ctx.pageUrls || !ctx.pageUrls.has(u) || String(bodyHtml).includes(`href="${u}"`)) continue;
    dipakai.add(u);
  }
  return [...dipakai].map((u) => {
    const k = P.komoditas.find((x) => x.url === u);
    const nk = esc(kecilAwal(k.nama));
    return `<div class="callout tip"><p class="callout-title">${icon('peta')}Provinsi mana yang paling berpotensi untuk ${nk}?</p><p>Lihat <a href="${esc(u)}">peta potensi ${nk} per provinsi</a>: Klaster A, B, dan C menurut produktivitas, skala produksi, dan kesuburan tanah.</p></div>`;
  }).join('\n');
}

// ---------------------------------------------------------------- peta SVG (§4)
const r1 = (v) => Math.round(v * 10) / 10;

/** viewBox peta lokasi: bbox diperlebar 25% (minimal 160 × 100 px), digeser agar tetap di dalam peta. */
export function kotakLokasi(bbox, lebar, tinggi) {
  const [x0, y0, x1, y1] = bbox;
  const w = Math.max((x1 - x0) * 1.25, 160);
  const h = Math.max((y1 - y0) * 1.25, 100);
  let x = (x0 + x1) / 2 - w / 2;
  let y = (y0 + y1) / 2 - h / 2;
  if (w <= lebar) x = Math.min(Math.max(x, 0), lebar - w);
  if (h <= tinggi) y = Math.min(Math.max(y, 0), tinggi - h);
  return [r1(x), r1(y), r1(w), r1(h)];
}

const beririsan = (b, [x, y, w, h]) => b[0] <= x + w && b[2] >= x && b[1] <= y + h && b[3] >= y;

let nomorPeta = 0;

/**
 * Peta provinsi sebagai <figure class="peta"> berisi SVG sebaris + legenda HTML (figcaption) + atribusi.
 * @param {object} geo { lebar, tinggi, atribusi, provinsi: [{ slug, nama, d, bbox, titik_label }] }
 * @param {Object<string, {kelas?: string, label?: string, info?: string, huruf?: string, href?: string}>} isi per slug.
 *   kelas: k-a | k-b | k-c | ks-tinggi | ks-sedang | ks-rendah | sorot | redup; tanpa kelas → k-na (arsir "tanpa data").
 * @param {object} opsi { id (unik per halaman), judul, deskripsi, legenda: [{ kelas, teks, jumlah }], catatan, atribusi,
 *   interaktif (bawaan true: role=group, tautan bisa difokus; false: role=img, tautan tabindex=-1 — untuk peta kecil),
 *   kecil (huruf & arsir lebih besar), lokasi (slug → peta lokasi: viewBox diperbesar, hanya provinsi beririsan) }
 */
export function svgPeta(geo, isi = {}, opsi = {}) {
  const id = opsi.id || `peta-${++nomorPeta}`;
  const interaktif = opsi.interaktif !== false;
  let vb = [0, 0, geo.lebar, geo.tinggi];
  let daftar = geo.provinsi;
  const lokasi = opsi.lokasi || null;
  if (lokasi) {
    const t = geo.provinsi.find((p) => p.slug === lokasi);
    if (!t) throw new Error(`svgPeta: provinsi lokasi "${lokasi}" tidak ada di geometri`);
    vb = kotakLokasi(t.bbox, geo.lebar, geo.tinggi);
    daftar = geo.provinsi.filter((p) => p.slug === lokasi || beririsan(p.bbox, vb));
  }
  const idArsir = `${id}-arsir`;
  const tab = interaktif ? '' : ' tabindex="-1"';
  const prov = daftar.map((p) => {
    const v = isi[p.slug] || {};
    const kelas = v.kelas || (lokasi ? (p.slug === lokasi ? 'sorot' : 'redup') : 'k-na');
    const label = v.label || (lokasi ? (p.slug === lokasi ? 'provinsi ini' : 'provinsi sekitar') : 'Tanpa data');
    const arsir = kelas === 'k-na' ? ` fill="url(#${idArsir})"` : '';
    const kini = lokasi && p.slug === lokasi ? ' aria-current="page"' : '';
    return `<a href="${esc(v.href || urlProvinsi(p.slug))}" class="prov ${esc(kelas)}" data-nama="${esc(p.nama)}" data-info="${esc(v.info || label)}" aria-label="${esc(`${p.nama}: ${label}`)}"${tab}${kini}><path d="${esc(p.d)}" fill-rule="evenodd"${arsir}><title>${esc(`${p.nama} — ${label}`)}</title></path></a>`;
  });
  const huruf = lokasi ? [] : daftar.filter((p) => {
    const v = isi[p.slug];
    return v && v.huruf && p.bbox[2] - p.bbox[0] >= HURUF_MIN[0] && p.bbox[3] - p.bbox[1] >= HURUF_MIN[1];
  }).map((p) => `<text x="${r1(p.titik_label[0])}" y="${r1(p.titik_label[1])}" dy=".35em" class="${esc(isi[p.slug].kelas || '')}">${esc(isi[p.slug].huruf)}</text>`);
  const s = opsi.kecil ? 6 : 4;
  const defs = lokasi ? '' : `<defs><pattern id="${idArsir}" patternUnits="userSpaceOnUse" width="${s}" height="${s}" patternTransform="rotate(45)"><rect class="arsir-isi" width="${s}" height="${s}"/><line class="arsir-garis" x1="${s / 2}" y1="0" x2="${s / 2}" y2="${s}"/></pattern></defs>`;
  const svg = `<svg viewBox="${vb.join(' ')}" width="${vb[2]}" height="${vb[3]}" xmlns="http://www.w3.org/2000/svg" role="${interaktif ? 'group' : 'img'}" aria-labelledby="${id}-judul ${id}-desk">`
    + `<title id="${id}-judul">${esc(opsi.judul || 'Peta provinsi Indonesia')}</title><desc id="${id}-desk">${esc(opsi.deskripsi || '')}</desc>`
    + `${defs}<g class="wilayah">${prov.join('')}</g>${huruf.length ? `<g class="huruf" text-anchor="middle" aria-hidden="true">${huruf.join('')}</g>` : ''}</svg>`;
  const legenda = (opsi.legenda || []).length
    ? `<ul class="peta-legenda">${opsi.legenda.map((l) => `<li><span class="sampel ${esc(l.kelas)}" aria-hidden="true"></span><span>${esc(l.teks)}${Number.isFinite(l.jumlah) ? ` <span class="jumlah">(${l.jumlah} provinsi)</span>` : ''}</span></li>`).join('')}</ul>`
    : '';
  const kelasFig = ['peta', opsi.kecil ? 'peta-kecil' : '', lokasi ? 'peta-lokasi' : ''].filter(Boolean).join(' ');
  return `<figure class="${kelasFig}">${svg}<figcaption>${legenda}${opsi.catatan ? `<p class="peta-catatan">${esc(opsi.catatan)}</p>` : ''}<p class="peta-atribusi">${esc(opsi.atribusi || geo.atribusi || '')}</p></figcaption></figure>`;
}

// ---------------------------------------------------------------- isi peta per tema
const kelasKlaster = (K) => `k-${K.toLowerCase()}`;

/** Provinsi urut untuk tabel/daftar: dinilai (skor menurun), kecil (produksi menurun), tidak berproduksi, tanpa data. */
function urutProvinsi(P, k) {
  const ord = { dinilai: 0, kecil: 1, 'tidak-berproduksi': 2, 'tanpa-data': 3 };
  return [...P.provinsi].sort((a, b) => {
    const ha = k.hasil[a.slug];
    const hb = k.hasil[b.slug];
    if (ord[ha.status] !== ord[hb.status]) return ord[ha.status] - ord[hb.status];
    if (ha.status === 'dinilai') return hb.skor - ha.skor;
    if (ha.status === 'kecil') return hb.nilai.produksi - ha.nilai.produksi;
    return 0;
  });
}

function isiKomoditas(P, k) {
  const L = P.konf.label_klaster;
  const isi = {};
  const jumlah = { A: 0, B: 0, C: 0, na: 0 };
  let kecil = 0;
  for (const p of P.provinsi) {
    const h = k.hasil[p.slug];
    if (h.klaster) {
      jumlah[h.klaster]++;
      const info = [L[h.klaster]];
      if (h.status === 'kecil') { kecil++; info.push(`produksi sangat kecil (${persen(h.nilai.pangsa_persen)}% nasional)`); } else info.push(`peringkat ${h.peringkat} dari ${k.dinilai}`);
      if (h.nilai.produktivitas_t_ha !== null) info.push(`produktivitas ${angka(h.nilai.produktivitas_t_ha, 2)} t/ha${k.periodeProduktivitas ? ` (${k.periodeProduktivitas})` : ''}`);
      info.push(`produksi ${ton(h.nilai.produksi, k.satuanProduksi)}`);
      const kp = dekatBatas(k, p.slug);
      if (kp) info.push(`dekat batas kelas${kp.kelas_alternatif.length ? ` (bisa ${kp.kelas_alternatif.join('/')})` : ''}`);
      isi[p.slug] = { kelas: kelasKlaster(h.klaster), huruf: h.klaster, label: `Klaster ${h.klaster}${h.status === 'kecil' ? ' (produksi sangat kecil)' : ''}`, info: info.join(' · ') };
    } else {
      jumlah.na++;
      isi[p.slug] = {
        kelas: 'k-na', label: LABEL_STATUS[h.status],
        info: h.status === 'tidak-berproduksi' ? 'Tidak berproduksi (produksi atau luas panen 0)' : `Tanpa data ${k.tahun || ''}`.trim()
      };
    }
  }
  const legenda = KLASTER.map((K) => ({ kelas: kelasKlaster(K), teks: L[K], jumlah: jumlah[K] }));
  if (jumlah.na) legenda.push({ kelas: 'k-na', teks: 'Tanpa data / tidak berproduksi', jumlah: jumlah.na });
  const catatan = kecil ? `Klaster C termasuk ${kecil} provinsi dengan produksi di bawah ${persen(P.konf.ambang_pangsa_minimum_persen)}% produksi nasional.` : '';
  return { isi, legenda, jumlah, catatan };
}

function deskripsiKomoditas(P, k) {
  const L = P.konf.label_klaster;
  const urut = urutProvinsi(P, k);
  const bagian = KLASTER.map((K) => {
    const nama = urut.filter((p) => k.hasil[p.slug].klaster === K).map((p) => p.nama);
    return `${L[K]}: ${nama.length} provinsi${nama.length ? ` (${nama.join(', ')})` : ''}.`;
  });
  const na = urut.filter((p) => !k.hasil[p.slug].klaster).map((p) => p.nama);
  if (na.length) bagian.push(`Tanpa data atau tidak berproduksi: ${na.length} provinsi (${na.join(', ')}).`);
  return bagian.join(' ');
}

function petaKomoditas(P, k, opsi) {
  const { isi, legenda, catatan } = isiKomoditas(P, k);
  return svgPeta(opsi.kecil ? P.geoRingan : P.geo, isi, {
    id: opsi.id, kecil: opsi.kecil, interaktif: opsi.interaktif, legenda, catatan,
    judul: `Peta klaster potensi ${kecilAwal(k.nama)} per provinsi${k.tahun ? `, data ${k.tahun}` : ''}`,
    deskripsi: deskripsiKomoditas(P, k)
  });
}

function isiKesuburan(P) {
  const isi = {};
  const jumlah = { tinggi: 0, sedang: 0, rendah: 0, na: 0 };
  for (const p of P.provinsi) {
    const e = P.lahanBySlug[p.slug];
    if (e) {
      jumlah[e.kesuburan]++;
      const info = [`Kesuburan ${e.kesuburan}`];
      if ((e.tanah_dominan || []).length) info.push(`tanah dominan: ${e.tanah_dominan.join(', ')}`);
      isi[p.slug] = { kelas: `ks-${e.kesuburan}`, huruf: HURUF_KESUBURAN[e.kesuburan], label: `Kesuburan ${e.kesuburan}`, info: info.join(' · ') };
    } else {
      jumlah.na++;
      isi[p.slug] = { kelas: 'k-na', label: 'Tanpa data', info: 'Kondisi tanah belum didata' };
    }
  }
  // "Kesuburan tinggi — T (5 provinsi)": huruf di peta tanpa tanda kurung ganda dengan jumlah.
  const legenda = KELAS_KESUBURAN.map((kl) => ({ kelas: `ks-${kl}`, teks: `Kesuburan ${kl} — ${HURUF_KESUBURAN[kl]}`, jumlah: jumlah[kl] }));
  if (jumlah.na) legenda.push({ kelas: 'k-na', teks: 'Tanpa data', jumlah: jumlah.na });
  return { isi, legenda, jumlah };
}

function petaKesuburan(P, opsi) {
  const { isi, legenda } = isiKesuburan(P);
  const bagian = KELAS_KESUBURAN.map((kl) => {
    const nama = P.provinsi.filter((p) => P.kesuburan[p.slug] === kl).map((p) => p.nama);
    return `Kesuburan ${kl}: ${nama.length} provinsi${nama.length ? ` (${nama.join(', ')})` : ''}.`;
  });
  const na = P.provinsi.filter((p) => !P.kesuburan[p.slug]).map((p) => p.nama);
  if (na.length) bagian.push(`Tanpa data: ${na.length} provinsi (${na.join(', ')}).`);
  return svgPeta(opsi.kecil ? P.geoRingan : P.geo, isi, {
    id: opsi.id, kecil: opsi.kecil, interaktif: opsi.interaktif, legenda,
    judul: 'Peta kelas kesuburan alami tanah per provinsi (indikatif)', deskripsi: bagian.join(' ')
  });
}

function petaLokasi(P, p) {
  const geoP = P.geo.provinsi.find((q) => q.slug === p.slug);
  if (!geoP) return '';
  const isi = {};
  const padi = P.komoditas[0];
  for (const q of P.provinsi) {
    const info = [];
    if (P.kesuburan[q.slug]) info.push(`Kesuburan tanah ${P.kesuburan[q.slug]}`);
    if (padi && padi.hasil[q.slug].klaster) info.push(`${padi.nama}: Klaster ${padi.hasil[q.slug].klaster}`);
    info.push(q.slug === p.slug ? 'provinsi yang sedang dibuka' : 'buka profil provinsi');
    isi[q.slug] = { kelas: q.slug === p.slug ? 'sorot' : 'redup', label: q.slug === p.slug ? 'provinsi ini' : 'provinsi sekitar', info: info.join(' · ') };
  }
  const vb = kotakLokasi(geoP.bbox, P.geo.lebar, P.geo.tinggi);
  const sekitar = P.geo.provinsi.filter((q) => q.slug !== p.slug && beririsan(q.bbox, vb)).map((q) => q.nama);
  return svgPeta(P.geo, isi, {
    id: 'peta-lokasi', lokasi: p.slug,
    judul: `Letak Provinsi ${p.nama}`,
    deskripsi: `Peta lokasi ${p.nama}${sekitar.length ? ` dan provinsi di sekitarnya: ${sekitar.join(', ')}` : ''}.`,
    legenda: [{ kelas: 'sorot', teks: p.nama }, { kelas: 'redup', teks: 'Provinsi sekitar' }]
  });
}

// ---------------------------------------------------------------- potongan HTML bersama
const sampel = (kelas) => `<span class="sampel ${kelas}" aria-hidden="true"></span>`;
const selKlaster = (K, catatan) => `${K ? `<span class="kl">${sampel(kelasKlaster(K))}${K}</span>` : '<span class="muted">–</span>'}${catatan ? `<span class="kl-catatan">${esc(catatan)}</span>` : ''}`;
const selKesuburan = (kl) => (kl ? `<span class="kl">${sampel(`ks-${kl}`)}${esc(LABEL_KESUBURAN[kl])}</span>` : '<span class="muted">–</span>');
const catatanStatus = (h) => (h.status === 'kecil' ? 'produksi sangat kecil' : h.status === 'dinilai' ? '' : LABEL_STATUS[h.status].toLowerCase());
/** Hasil uji kepekaan provinsi bila "dekat batas", selain itu null. */
const dekatBatas = (k, slug) => {
  const kp = k.kepekaan && k.kepekaan.hasil[slug];
  return kp && kp.dekat_batas ? kp : null;
};
/** Catatan sel klaster: status non-dinilai dan/atau "dekat batas · bisa B". */
function catatanKlaster(k, slug, h) {
  const kp = dekatBatas(k, slug);
  return [catatanStatus(h), kp ? `dekat batas${kp.kelas_alternatif.length ? ` · bisa ${kp.kelas_alternatif.join('/')}` : ''}` : ''].filter(Boolean).join(' · ');
}
/** Rasio terhadap nasional: 2 desimal (tanpa nol ekor ≥ 1) agar 2,04 tidak tampil "2,0" di samping aturan "lebih dari 2". */
const teksRasio = (r) => (r < 1 ? f(r, 2, 2) : f(r, 2, 1));
/** Produksi/luas: bilangan bulat, kecuali 0 < v < 1 (mis. 0,25 ha) agar tidak tampil "0" padahal bukan nol. */
const angkaKecil = (v) => (Number.isFinite(v) && v > 0 && v < 1 ? f(v, 2, 1) : angka(v, 0));
/** Angka produktivitas + keterangan mutu data ("2,7× nasional · tanpa angka ini Klaster B"); "–" bila tidak berproduksi. */
function selProduktivitas(k, slug, n) {
  const h = k.hasil[slug];
  if (h && h.status === 'tidak-berproduksi') return '<span class="muted">–</span>';
  const m = k.mutu && k.mutu[slug];
  return `${angka(n.produktivitas_t_ha, 2)}${m ? `<span class="kl-catatan">${teksRasio(m.rasio)}× nasional${m.klaster_tanpa ? ` · tanpa angka ini Klaster ${m.klaster_tanpa}` : ''}</span>` : ''}`;
}
/** Label periode produktivitas sebuah sel: "gabungan 2023–2025" atau "gabungan 2 tahun (2023–2025)". */
function labelGabungan(k, n) {
  if (!k.periodeProduktivitas || n.produktivitas_t_ha === null) return '';
  const nTahun = k.produktivitas_gabungan.luas_panen.length;
  return n.tahun_gabungan && n.tahun_gabungan < nTahun ? `gabungan ${n.tahun_gabungan} tahun dalam ${k.periodeProduktivitas}` : `gabungan ${k.periodeProduktivitas}`;
}
/** Kalimat transparansi: isi Klaster A bila kesuburan tidak diperhitungkan — hanya bila berbeda dari yang terbit. */
function kalimatTanpaKesuburan(P, k) {
  if (!P.lahan || !Array.isArray(k.aTanpaKesuburan)) return '';
  const A = P.provinsi.filter((p) => k.hasil[p.slug].klaster === 'A' && k.hasil[p.slug].status === 'dinilai');
  if (A.length === k.aTanpaKesuburan.length && A.every((p) => k.aTanpaKesuburan.includes(p.slug))) return '';
  const nTinggi = A.filter((p) => P.kesuburan[p.slug] === 'tinggi').length;
  const w = P.konf.bobot;
  const wPS = w.produktivitas + w.skala_produksi;
  const nama = k.aTanpaKesuburan.map((s) => P.bySlug[s].nama);
  return `<p class="peta-teks">Kelas kesuburan tanah ikut menentukan batas Klaster A: ${nTinggi} dari ${A.length} provinsi Klaster A ${esc(kecilAwal(k.nama))} berkesuburan tinggi. Bila kesuburan tidak diperhitungkan (bobot produktivitas dan skala produksi dinaikkan sebanding menjadi ${f(w.produktivitas / wPS, 2, 2)} dan ${f(w.skala_produksi / wPS, 2, 2)}), Klaster A berisi ${nama.length} provinsi${nama.length ? `: ${esc(daftarKata(nama))}` : ''}.</p>`;
}

/**
 * Kalimat titik balik untuk halaman komoditas (bila ada): provinsi yang naik ke Klaster A berkat pemotongan nilai baku
 * dan batas yang sudah mengembalikan satu pencilan sebagai satu-satunya Klaster A.
 */
function kalimatBalik(P, k) {
  if (!k.batasBalik || !k.biasa || k.biasa.A.length !== 1) return '';
  const naik = P.provinsi.filter((p) => k.hasil[p.slug].klaster === 'A' && k.hasil[p.slug].status === 'dinilai' && !k.biasa.A.includes(p.slug));
  if (!naik.length) return '';
  const satu = esc(P.bySlug[k.biasa.A[0]].nama);
  return ` Klaster A ${esc(daftarKata(naik.map((p) => p.nama)))} bergantung pada pemotongan nilai baku ini: dengan batas ±${f(k.batasBalik, 2)} atau lebih longgar, ${satu} kembali menjadi satu-satunya Klaster A ${esc(kecilAwal(k.nama))}.`;
}

/** Tanda ringkas untuk tabel 38 provinsi: "dekat batas" dan/atau "2,7× nasional" (bila klasternya ditentukan angka itu). */
function tandaRingkas(k, slug) {
  const m = k.mutu && k.mutu[slug];
  return [dekatBatas(k, slug) ? 'dekat batas' : '', m && m.klaster_tanpa ? `${teksRasio(m.rasio)}× nasional` : ''].filter(Boolean).join(' · ');
}

/** Kalimat catatan di bawah tabel: arti "dekat batas" dan "× nasional", hanya bila ada barisnya. */
function catatanTabel(ctx, P, ks) {
  const out = [];
  const adaDekat = ks.some((k) => k.kepekaan && k.kepekaan.dekat.length);
  const adaMutu = ks.some((k) => k.mutu && Object.values(k.mutu).some(Boolean));
  if (adaDekat) {
    const kp = ks.find((k) => k.kepekaan && k.kepekaan.dekat.length).kepekaan;
    out.push(`“Dekat batas” = kelas provinsi itu berubah pada lebih dari ${f((1 - kp.ambang_sama) * 100, 0)}% dari ${kp.varian} variasi bobot dan batas nilai baku yang kami uji; anggap kelasnya berada di antara dua klaster.`);
  }
  if (adaMutu) {
    const m = { ...MUTU_BAWAAN, ...(P.konf.mutu_data || {}) };
    out.push(`“× nasional” = produktivitas provinsi yang dinilai lebih dari ${f(m.rasio_tinggi, 2)} kali atau kurang dari ${f(m.rasio_rendah, 2)} kali produktivitas nasional pada periode yang sama (provinsi berproduksi sangat kecil tidak diperiksa). Angka resmi tetap dipakai dalam skor, tetapi angka seperti ini biasanya berasal dari pencatatan di satu kabupaten — asal-usulnya ada di catatan dataset. “Tanpa angka ini Klaster …” = kelas provinsi itu bila nilai baku produktivitasnya dianggap rata-rata (0), dengan batas kelas tetap.`);
  }
  return out.length ? `<p class="small muted">${esc(out.join(' '))} ${tautan(ctx, URL_METODE, 'Metode')}.</p>` : '';
}

function tautan(ctx, url, teks) {
  return url && ctx.pageUrls.has(String(url).split(/[?#]/)[0]) ? `<a href="${esc(url)}">${esc(teks)}</a>` : esc(teks);
}

function kepala(crumbs, judul, lead, meta = []) {
  return `<header class="page-head">
${breadcrumbHtml(crumbs)}
<h1>${esc(judul)}</h1>
${lead ? `<p class="lead">${esc(lead)}</p>` : ''}
${meta.length ? `<div class="page-meta">${meta.join('')}</div>` : ''}
</header>`;
}

const penafian = (ctx) => `<p class="disclaimer">${icon('info')} ${esc(ctx.site.disclaimer)}</p>`;

function widgetPetani(slug) {
  return `<div class="petani-ringkas" data-src="${API_RINGKAS_PETANI}"${slug ? ` data-provinsi="${esc(slug)}"` : ''}><p class="muted small">Memuat ringkasan pendataan petani…</p><noscript><p class="small">Aktifkan JavaScript untuk melihat ringkasan pendataan petani.</p></noscript></div>`;
}

const sumberStatistik = (k) => {
  const s = k.ds.sumber || {};
  return { title: s.judul || k.ds.judul, publisher: s.nama, year: k.tahun || undefined, url: s.url, note: s.diakses ? `Diakses ${fmtDate(s.diakses)}` : undefined };
};
const sumberUmum = (s) => ({ title: s.judul, publisher: s.penerbit || s.nama, year: s.tahun, url: s.url, note: s.lisensi ? `Lisensi ${s.lisensi}` : undefined });
const sumberLahan = (P) => (P.lahan && Array.isArray(P.lahan.sumber) ? P.lahan.sumber.filter((s) => s && s.judul).map(sumberUmum) : []);
const sumberGeo = (P) => (Array.isArray(P.geo.sumber) ? P.geo.sumber.filter((s) => s && s.judul).map(sumberUmum) : []);

function judulBagian(html) {
  return [...html.matchAll(/<h2[^>]*>([\s\S]*?)<\/h2>/g)].map((m) => stripTags(m[1])).join(' · ');
}

/** Tulis satu halaman + indeks pencarian + sitemap (kecuali noindex) + tautan internal untuk dicek build. */
function tulisHalaman(ctx, api, h) {
  api.put(`${h.url.slice(1)}index.html`, renderDocument(ctx, {
    title: h.title, metaTitle: h.metaTitle, description: h.description, path: h.url, main: h.main, active: 'peta',
    jsonLd: [breadcrumbLd(ctx, h.crumbs), ...(h.jsonLd || [])], noindex: h.noindex,
    styles: api.HAS_PETA_CSS === false ? [] : ['/assets/css/peta.css'],
    scripts: api.HAS_PETA_JS === false ? [] : ['/assets/js/peta.js']
  }));
  if (!h.noindex) {
    api.searchIndex.push({ u: h.url, t: h.cariJudul || h.title, s: h.description, c: 'Peta Potensi', k: h.kunci || '', h: judulBagian(h.main) });
    api.sitemap.push({ loc: h.url, lastmod: ctx.buildDate });
  }
  if (api.allLinks) for (const m of h.main.matchAll(/<a\s[^>]*?href="(\/[^"]*)"/g)) api.allLinks.push({ from: `peta:${h.url}`, href: m[1].replace(/&amp;/g, '&') });
}

function datasetLd(ctx, o) {
  const site = ctx.site;
  return {
    '@context': 'https://schema.org', '@type': 'Dataset', name: o.nama, description: o.deskripsi, url: site.url + o.url, inLanguage: 'id',
    spatialCoverage: 'Indonesia', temporalCoverage: o.tahun ? String(o.tahun) : undefined, isAccessibleForFree: true,
    creator: { '@type': 'Organization', name: site.name, url: site.url }, isBasedOn: o.dasar,
    distribution: o.unduh.map(([format, u]) => ({ '@type': 'DataDownload', encodingFormat: format, contentUrl: site.url + u }))
  };
}

// ---------------------------------------------------------------- halaman: /peta-potensi/
function halamanInduk(ctx, api, P) {
  const K = P.komoditas;
  const L = P.konf.label_klaster;
  const crumbs = [{ name: 'Beranda', url: '/' }, { name: 'Peta Potensi' }];
  const namaKom = daftarKata(K.map((k) => kecilAwal(k.nama)));
  const lead = `Indonesia luas, dan setiap daerah punya kesuburan tanah serta hasil panen yang berbeda. Peta ini mengelompokkan ${P.provinsi.length} provinsi ke Klaster A (potensi tinggi), B (sedang), dan C (rendah)${K.length ? ` untuk ${namaKom}` : ''} menurut produktivitas, skala produksi, dan kesuburan alami tanahnya.`;
  const tahun = [...new Set(K.map((k) => k.tahun).filter(Boolean))].sort();
  const meta = [
    `<span>${icon('peta')}${P.provinsi.length} provinsi · ${P.kabupaten.length} kabupaten/kota</span>`,
    `<span>${icon('panen')}${K.length} komoditas dipetakan</span>`,
    tahun.length ? `<span>${icon('kalender')}Data produksi ${tahun.join(' & ')}</span>` : ''
  ].filter(Boolean);
  const bobot = P.konf.bobot;
  const arti = `<section class="peta-bagian" aria-labelledby="arti-klaster"><h2 id="arti-klaster">Arti Klaster A, B, dan C</h2>
<ul class="peta-arti">${KLASTER.map((X) => `<li class="${kelasKlaster(X)}"><h3>${sampel(kelasKlaster(X))}${esc(L[X])}</h3><p>${esc(P.konf.penjelasan_klaster[X])}</p></li>`).join('')}</ul>
<p class="peta-teks">Klaster dihitung terpisah untuk tiap komoditas — provinsi yang masuk Klaster A untuk padi belum tentu Klaster A untuk cabai. Skornya menggabungkan produktivitas (bobot ${f(bobot.produktivitas * 100, 0)}%), kesuburan alami tanah (${f(bobot.kesuburan * 100, 0)}%), dan skala produksi (${f(bobot.skala_produksi * 100, 0)}%). <a href="${URL_METODE}">Baca metodenya</a>.</p>
</section>`;

  const kartu = K.map((k) => `<article class="peta-kartu"><h3>${esc(k.nama)}${k.tahun ? ` <span class="muted">· ${esc(k.tahun)}</span>` : ''}</h3>${petaKomoditas(P, k, { id: `peta-ringkas-${k.slug}`, kecil: true, interaktif: false })}<p class="peta-kartu-tautan"><a href="${esc(k.url)}">Peta &amp; tabel lengkap<span class="visually-hidden"> ${esc(kecilAwal(k.nama))}</span> ${icon('panah')}</a></p></article>`);
  if (P.lahan) kartu.push(`<article class="peta-kartu"><h3>Kesuburan tanah <span class="muted">· indikatif</span></h3>${petaKesuburan(P, { id: 'peta-ringkas-kesuburan', kecil: true, interaktif: false })}<p class="peta-kartu-tautan"><a href="${URL_KESUBURAN}">Peta &amp; tabel lengkap<span class="visually-hidden"> kesuburan tanah</span> ${icon('panah')}</a></p></article>`);
  const belum = P.konf.komoditas.filter((c) => !K.some((k) => k.slug === c.slug)).map((c) => kecilAwal(c.nama));
  const peta = `<section class="peta-bagian" aria-labelledby="peta-komoditas"><h2 id="peta-komoditas">Peta per komoditas</h2>
${kartu.length ? `<div class="peta-grid">${kartu.join('')}</div>` : '<div class="empty"><p>Data peta sedang disusun.</p></div>'}
${belum.length ? `<p class="small muted">Peta ${esc(daftarKata(belum))} menyusul setelah data produksi per provinsinya selesai dihimpun.</p>` : ''}
${!P.lahan ? '<p class="small muted">Peta kesuburan tanah per provinsi menyusul; sementara itu semua provinsi diberi skor kesuburan “sedang”.</p>' : ''}
</section>`;

  // Tabel ringkas 38 provinsi, dikelompokkan per pulau.
  const kolomKom = K.map((k) => `<th scope="col">${esc(besarAwal(k.nama))}</th>`).join('');
  let isiTabel = '';
  for (const pulau of P.pulau) {
    // Satu <tbody> per pulau agar judul grup (scope="rowgroup") hanya berlaku untuk baris provinsi pulau itu.
    isiTabel += `<tbody><tr class="baris-grup"><th scope="rowgroup" colspan="${2 + K.length}">${esc(pulau)}</th></tr>`;
    for (const p of P.provinsi.filter((q) => (q.pulau || 'Lainnya') === pulau)) {
      isiTabel += `<tr><th scope="row"><a href="${urlProvinsi(p.slug)}">${esc(p.nama)}</a></th><td>${selKesuburan(P.kesuburan[p.slug])}</td>${K.map((k) => `<td>${selKlaster(k.hasil[p.slug].klaster, tandaRingkas(k, p.slug))}</td>`).join('')}</tr>`;
    }
    isiTabel += '</tbody>';
  }
  const tabel = `<section class="peta-bagian" aria-labelledby="ringkasan-provinsi"><h2 id="ringkasan-provinsi">Ringkasan ${P.provinsi.length} provinsi</h2>
<div class="table-wrap"><table class="table-compact peta-tabel"><caption>Kelas kesuburan tanah dan klaster potensi per komoditas</caption><thead><tr><th scope="col">Provinsi</th><th scope="col">Kesuburan tanah</th>${kolomKom}</tr></thead>${isiTabel}</table></div>
<p class="small muted">Pilih nama provinsi untuk profil lengkapnya (kondisi tanah, peringkat nasional, kabupaten/kota). “–” = tanpa data atau tidak berproduksi.</p>
${catatanTabel(ctx, P, K)}
</section>`;

  const pendataan = `<section class="peta-bagian" aria-labelledby="pendataan-petani"><h2 id="pendataan-petani">Hasil pendataan petani &amp; lahan</h2>
<p class="peta-teks">Petani, penyuluh, dan kelompok tani dapat mendata petani beserta lahannya (luas, jenis tanaman, kepemilikan, dan status kepemilikan) di aplikasi Serum78. Setiap bidang lahan otomatis diberi Klaster A/B/C: dari hasil uji tanahnya bila ada, atau dari klaster provinsi untuk tanaman utamanya. Ringkasan anonim di bawah ini hanya menampilkan kelompok dengan minimal 3 petani.</p>
${widgetPetani('')}
<div class="btn-row"><a class="btn" href="${URL_DAFTAR_PETANI}">${icon('petani')}Daftarkan petani &amp; lahan</a><a class="btn btn-secondary" href="${esc(ctx.site.appPath)}">${icon('aplikasi')}Buka aplikasi</a></div>
</section>`;

  const dsLink = (slug, teks) => tautan(ctx, `/data/${slug}/`, teks);
  const tautanData = `<section class="peta-bagian" aria-labelledby="metode-data"><h2 id="metode-data">Metode, data, dan aplikasi</h2>
<ul class="peta-tautan">
<li>${tautan(ctx, URL_METODE, 'Metode klaster')} — indikator, bobot, Jenks natural breaks, dan keterbatasannya.</li>
<li>${dsLink('klaster-potensi-provinsi', 'Dataset klaster potensi per provinsi')} (CSV, Excel, JSON)${P.lahan ? ` dan ${dsLink('kondisi-tanah-provinsi', 'kondisi tanah per provinsi')}` : ''}.</li>
<li>API terbuka: <a href="/data/potensi.json"><code>/data/potensi.json</code></a> (klaster per provinsi), <a href="/data/wilayah.json"><code>/data/wilayah.json</code></a> (38 provinsi &amp; ${P.kabupaten.length} kabupaten/kota), dan <a href="/data/peta-provinsi.json"><code>/data/peta-provinsi.json</code></a> (geometri peta).</li>
${K.map((k) => `<li>Data ${esc(kecilAwal(k.nama))}: ${dsLink(k.dataset, k.ds.judul || k.dataset)}${(k.ds.sumber || {}).nama ? ` (${esc(k.ds.sumber.nama)})` : ''}.</li>`).join('')}
<li><a href="${esc(ctx.site.appPath)}">Aplikasi pendataan usaha tani</a> — catat petani, lahan, uji tanah, musim tanam, dan panen.</li>
</ul>
</section>`;
  const main = `<div class="wrap peta-halaman">
${kepala(crumbs, 'Peta potensi lahan & hasil pertanian', lead, meta)}
${arti}
${peta}
${tabel}
<div class="callout tip"><p class="callout-title">${icon('tip')}Klaster provinsi = gambaran umum</p><p>Dalam satu provinsi ada lahan yang subur dan yang kurang subur. Untuk keputusan di lahan Anda sendiri, lakukan ${tautan(ctx, '/tanah/uji-tanah/', 'uji tanah')} dan diskusikan dengan penyuluh setempat.</p></div>
${pendataan}
${tautanData}
${penafian(ctx)}
</div>`;
  tulisHalaman(ctx, api, {
    url: URL_INDUK, crumbs, main,
    title: 'Peta potensi lahan & hasil pertanian',
    metaTitle: `Peta potensi lahan pertanian Indonesia: klaster A/B/C per provinsi — ${ctx.site.name}`,
    description: P.konf.ringkas || lead,
    kunci: `klaster A B C potensi lahan peta provinsi kesuburan tanah sentra produksi ${K.map((k) => k.nama).join(' ')}`
  });
}

// ---------------------------------------------------------------- halaman: /peta-potensi/<komoditas>/
function halamanKomoditas(ctx, api, P, k) {
  const L = P.konf.label_klaster;
  const nk = kecilAwal(k.nama);
  const { jumlah } = isiKomoditas(P, k);
  const urut = urutProvinsi(P, k);
  const crumbs = [{ name: 'Beranda', url: '/' }, { name: 'Peta Potensi', url: URL_INDUK }, { name: besarAwal(k.nama) }];
  const judul = `Peta potensi ${nk} per provinsi`;
  const lead = `Klaster potensi ${nk} di ${P.provinsi.length} provinsi menurut produktivitas${k.periodeProduktivitas ? ` (gabungan ${k.periodeProduktivitas})` : ''}, skala produksi${k.tahun ? ` ${k.tahun}` : ''}, dan kesuburan alami tanah: ${jumlah.A} provinsi Klaster A, ${jumlah.B} Klaster B, dan ${jumlah.C} Klaster C.`;
  const sumberNama = (k.ds.sumber || {}).nama || 'Data statistik produksi';
  const meta = [
    k.tahun ? `<span>${icon('kalender')}Data ${esc(k.tahun)}</span>` : '',
    `<span>${icon('data')}${esc(sumberNama)}</span>`,
    `<span>${icon('peta')}${k.dinilai} provinsi dinilai</span>`
  ].filter(Boolean);
  const satuan = k.satuanProduksi;
  const peta = `<a class="peta-lewati" href="#tabel-provinsi">Lewati peta, langsung ke tabel</a>${petaKomoditas(P, k, { id: `peta-${k.slug}` })}`;

  const daftar = `<section class="peta-bagian" aria-labelledby="daftar-klaster"><h2 id="daftar-klaster">Daftar provinsi per klaster</h2>
<dl class="peta-daftar">${KLASTER.map((X) => {
    const prov = urut.filter((p) => k.hasil[p.slug].klaster === X);
    return `<div class="${kelasKlaster(X)}"><dt>${sampel(kelasKlaster(X))}<span>${esc(L[X])} <span class="jumlah">(${prov.length} provinsi)</span></span></dt><dd>${prov.length ? prov.map((p) => `<a href="${urlProvinsi(p.slug)}">${esc(p.nama)}</a>${dekatBatas(k, p.slug) ? ' <small class="muted">(dekat batas)</small>' : ''}`).join(', ') : '<span class="muted">–</span>'}</dd></div>`;
  }).join('')}${(() => {
    const na = urut.filter((p) => !k.hasil[p.slug].klaster);
    return na.length ? `<div class="k-na"><dt>${sampel('k-na')}<span>Tanpa data / tidak berproduksi <span class="jumlah">(${na.length} provinsi)</span></span></dt><dd>${na.map((p) => `<a href="${urlProvinsi(p.slug)}">${esc(p.nama)}</a>`).join(', ')}</dd></div>` : '';
  })()}</dl>
${k.kepekaan && k.kepekaan.dekat.length ? `<p class="small muted">${k.kepekaan.dekat.length} provinsi bertanda “dekat batas”: kelasnya berubah pada sebagian variasi bobot dan batas nilai baku, jadi anggap berada di antara dua klaster.</p>` : ''}
</section>`;

  const baris = urut.map((p) => {
    const h = k.hasil[p.slug];
    const n = h.nilai;
    return `<tr><td class="num">${h.peringkat ?? '–'}</td><th scope="row"><a href="${urlProvinsi(p.slug)}">${esc(p.nama)}</a></th><td>${selKlaster(h.klaster, catatanKlaster(k, p.slug, h))}</td><td class="num">${bertanda(h.skor, 3)}</td><td class="num">${selProduktivitas(k, p.slug, n)}</td><td class="num">${angkaKecil(n.produksi)}</td><td class="num">${angkaKecil(n.luas_panen)}</td><td class="num">${persen(n.pangsa_persen)}</td><td>${selKesuburan(P.kesuburan[p.slug])}</td></tr>`;
  }).join('');
  const nas = k.produktivitas_nasional_t_ha;
  const tabel = `<section class="peta-bagian" aria-labelledby="tabel-provinsi"><h2 id="tabel-provinsi">Tabel ${P.provinsi.length} provinsi</h2>
<div class="table-wrap"><table class="table-compact peta-tabel"><caption>Klaster potensi ${esc(nk)} per provinsi${k.tahun ? `, ${esc(k.tahun)}` : ''} — diurutkan menurut skor</caption><thead><tr><th scope="col" class="num">Peringkat</th><th scope="col">Provinsi</th><th scope="col">Klaster</th><th scope="col" class="num">Skor</th><th scope="col" class="num">Produktivitas<br><small class="muted">t/ha${k.periodeProduktivitas ? `, ${esc(k.periodeProduktivitas)}` : ''}</small></th><th scope="col" class="num">Produksi${k.tahun ? ` ${esc(k.tahun)}` : ''}<br><small class="muted">${esc(satuan)}</small></th><th scope="col" class="num">Luas panen${k.tahun ? ` ${esc(k.tahun)}` : ''}<br><small class="muted">ha</small></th><th scope="col" class="num">Pangsa<br><small class="muted">% nasional</small></th><th scope="col">Kesuburan tanah</th></tr></thead><tbody>${baris}</tbody></table></div>
<p class="small muted">Skor = jumlah berbobot nilai baku (z) ${logProduktivitas(P.konf) ? 'log produktivitas' : 'produktivitas'}, kesuburan tanah, dan log produksi${batasBaku(P.konf) ? `, tiap z dipotong pada ±${teksBatas(P.konf)}` : ''}; 0 ≈ rata-rata provinsi yang dinilai. ${k.metode === 'jenks' ? 'Skor dan batas kelas ditulis dengan tiga desimal; batas kelas sama dengan skor tertinggi klaster di bawahnya, jadi provinsi itu tetap masuk klaster bawah. ' : ''}${k.periodeProduktivitas ? `Produktivitas = gabungan ${esc(k.periodeProduktivitas)} (jumlah produksi ÷ jumlah luas panen)${nas ? `; nasional ${angka(nas, 2)} t/ha` : ''}. ` : nas ? `Produktivitas nasional ${angka(nas, 2)} t/ha. ` : ''}Peringkat hanya untuk provinsi yang dinilai. “–” = tidak ada nilai.</p>
${catatanTabel(ctx, P, [k])}
</section>`;

  const top = P.provinsi.filter((p) => k.hasil[p.slug].nilai.produksi > 0).sort((a, b) => k.hasil[b.slug].nilai.produksi - k.hasil[a.slug].nilai.produksi).slice(0, 10);
  const grafik = top.length ? `<section class="peta-bagian" aria-labelledby="sentra-produksi"><h2 id="sentra-produksi">Sentra produksi terbesar</h2>
${barChart(top.map((p) => p.nama), top.map((p) => k.hasil[p.slug].nilai.produksi), satuan, `${top.length} provinsi penghasil ${nk} terbesar${k.tahun ? ` ${k.tahun}` : ''}`)}
<p class="small muted">Total produksi nasional: ${angka(k.total_produksi, 0)} ${esc(satuan)}.</p>
</section>` : '';

  const w = P.konf.bobot;
  let batasTeks = '';
  if (k.metode === 'jenks' && k.batas && k.batas.length === 4) {
    batasTeks = `Batas kelas hasil Jenks: Klaster A bila skor &gt; ${bertanda(k.batas[2], 3)}, Klaster B bila ${bertanda(k.batas[1], 3)} &lt; skor ≤ ${bertanda(k.batas[2], 3)}, dan Klaster C bila skor ≤ ${bertanda(k.batas[1], 3)}.`;
  } else if (k.metode === 'jenks') {
    batasTeks = 'Skor provinsi yang dinilai hanya membentuk kurang dari tiga kelompok nilai, jadi kelasnya lebih sedikit dari tiga.';
  } else if (k.metode === 'peringkat') {
    batasTeks = `Karena hanya ${k.dinilai} provinsi yang dinilai (kurang dari ${MIN_JENKS}), kelas dibagi tiga menurut peringkat skor.`;
  }
  const metode = `<section class="peta-bagian" aria-labelledby="ringkasan-metode"><h2 id="ringkasan-metode">Ringkasan metode</h2>
<p class="formula">skor = ${f(w.produktivitas, 2, 2)} × ${teksZProduktivitas(P.konf)} + ${f(w.kesuburan, 2, 2)} × z(kesuburan tanah) + ${f(w.skala_produksi, 2, 2)} × z(log₁₀ produksi)</p>
<p class="peta-teks">${k.periodeProduktivitas ? `Produktivitas yang dipakai adalah gabungan ${esc(k.periodeProduktivitas)}: jumlah produksi ${k.produktivitas_gabungan.luas_panen.length} tahun dibagi jumlah luas panennya, agar lonjakan satu tahun tidak menentukan klaster. ` : ''}Nilai baku z dihitung atas ${k.dinilai} provinsi yang dinilai${batasBaku(P.konf) ? `, lalu dipotong pada −${teksBatas(P.konf)} … +${teksBatas(P.konf)} agar satu angka ekstrem tidak menarik skor provinsinya sendiri terlalu jauh. Rata-rata dan simpangan baku tetap dihitung dari semua provinsi yang dinilai, termasuk yang angkanya ekstrem, jadi angka itu masih ikut menggeser nilai baku dan kelas provinsi lain` : ''}. ${batasTeks} Provinsi dengan pangsa produksi di bawah ${persen(P.konf.ambang_pangsa_minimum_persen)}% nasional langsung masuk Klaster C tanpa dinilai; provinsi yang tidak berproduksi atau tanpa data tidak diberi klaster.${!P.lahan ? ' Data kesuburan tanah per provinsi belum tersedia, jadi semua provinsi sementara diberi skor kesuburan “sedang” (z = 0).' : ''}</p>
${kalimatTanpaKesuburan(P, k)}
${k.kepekaan ? `<p class="peta-teks">Uji kepekaan (${k.kepekaan.varian} variasi bobot dan batas nilai baku${k.kepekaan.ditolak ? `; ${k.kepekaan.ditolak} dari ${k.kepekaan.varian_total} variasi tidak dihitung karena menyusutkan Klaster A menjadi satu provinsi saja` : ''}): ${k.kepekaan.tetap} dari ${k.dinilai} provinsi yang dinilai selalu berada di kelas yang sama${k.kepekaan.dekat.length ? `; ${daftarKata(k.kepekaan.dekat.map((s) => `${esc(P.bySlug[s].nama)} (${k.hasil[s].klaster}, bisa ${k.kepekaan.hasil[s].kelas_alternatif.join('/')})`))} bertanda “dekat batas”` : ''}.${kalimatBalik(P, k)}</p>` : ''}
<p class="peta-teks">${tautan(ctx, URL_METODE, 'Metode lengkap, uji kepekaan, dan keterbatasannya')}.</p>
</section>`;

  const terkait = [
    `<li>Data sumber: ${tautan(ctx, `/data/${k.dataset}/`, k.ds.judul || k.dataset)}${(k.ds.sumber || {}).nama ? ` (${esc(k.ds.sumber.nama)})` : ''}</li>`,
    `<li>Dataset turunan: ${tautan(ctx, '/data/klaster-potensi-provinsi/', 'Klaster potensi komoditas per provinsi')} · <a href="/data/potensi.json"><code>/data/potensi.json</code></a></li>`
  ];
  if (k.halaman_budidaya && ctx.pageUrls.has(k.halaman_budidaya)) terkait.push(`<li>Cara budidaya: <a href="${esc(k.halaman_budidaya)}">${esc(besarAwal(k.nama))}</a></li>`);
  if (k.halaman_opt && ctx.pageUrls.has(k.halaman_opt)) terkait.push(`<li>Hama, penyakit &amp; gulma: <a href="${esc(k.halaman_opt)}">OPT ${esc(nk)}</a></li>`);
  const kalk = '/kalkulator/kebutuhan-tanam/';
  if (ctx.pageUrls.has(kalk)) {
    const ks = (k.komoditas_situs || []).find((s) => ctx.data.komoditas && ctx.data.komoditas[s]);
    terkait.push(`<li><a href="${kalk}${ks ? `?k=${esc(ks)}` : ''}">Kalkulator kebutuhan tanam</a> — benih, bibit, dan pupuk untuk luas lahan Anda</li>`);
  }
  terkait.push(`<li>${tautan(ctx, URL_INDUK, 'Peta komoditas lain')}${P.lahan ? ` · ${tautan(ctx, URL_KESUBURAN, 'Peta kesuburan tanah')}` : ''}</li>`);
  const main = `<div class="wrap peta-halaman">
${kepala(crumbs, judul, lead, meta)}
${peta}
${daftar}
${tabel}
${grafik}
${metode}
<section class="peta-bagian" aria-labelledby="tautan-terkait"><h2 id="tautan-terkait">Tautan terkait</h2><ul class="peta-tautan">${terkait.join('')}</ul></section>
${P.lahan ? `<p class="small muted">Sumber kelas kesuburan tanah per provinsi: lihat ${tautan(ctx, URL_KESUBURAN, 'peta kesuburan tanah')} beserta daftar rujukannya.</p>` : ''}
${api.sourcesHtml ? api.sourcesHtml([sumberStatistik(k), ...sumberGeo(P)]) : ''}
${penafian(ctx)}
</div>`;
  tulisHalaman(ctx, api, {
    url: k.url, crumbs, main, title: judul,
    metaTitle: `Peta potensi ${nk} per provinsi${k.tahun ? ` ${k.tahun}` : ''}: Klaster A/B/C — ${ctx.site.name}`,
    description: lead,
    kunci: `${k.nama} klaster provinsi sentra produksi produktivitas ${(k.komoditas_situs || []).join(' ')}`,
    jsonLd: [datasetLd(ctx, {
      nama: `Klaster potensi ${nk} per provinsi${k.tahun ? ` ${k.tahun}` : ''}`, deskripsi: lead, url: k.url, tahun: k.tahun,
      dasar: `${ctx.site.url}/data/${k.dataset}/`,
      unduh: [['application/json', '/data/potensi.json'], ['text/csv', '/data/unduh/klaster-potensi-provinsi.csv']]
    })]
  });
}

// ---------------------------------------------------------------- halaman: /peta-potensi/kesuburan-tanah/
function halamanKesuburan(ctx, api, P) {
  const crumbs = [{ name: 'Beranda', url: '/' }, { name: 'Peta Potensi', url: URL_INDUK }, { name: 'Kesuburan tanah' }];
  const judul = 'Peta kesuburan tanah per provinsi';
  const kalk = '/kalkulator/status-kesuburan-tanah/';
  const ujiBidang = `Status kesuburan sebuah <strong>bidang lahan</strong> ditentukan dengan uji tanah (KTK, kejenuhan basa, P₂O₅ dan K₂O ekstrak HCl 25%, C-organik) menurut metode Pusat Penelitian Tanah (1995)${ctx.pageUrls.has(kalk) ? ` — hitung di <a href="${kalk}">kalkulator status kesuburan tanah</a>` : ''}. ${tautan(ctx, '/tanah/uji-tanah/', 'Cara uji tanah')} · ${tautan(ctx, '/tanah/kesuburan-tanah/', 'Kesuburan tanah')}.`;
  if (!P.lahan) {
    // Data per provinsi belum ada: halaman tetap ada (ditautkan halaman lain) tetapi noindex dan di luar sitemap.
    const lead = 'Peta kelas kesuburan alami tanah per provinsi sedang disusun. Sementara itu, kesuburan sebuah bidang lahan dapat dinilai dari hasil uji tanahnya.';
    const main = `<div class="wrap peta-halaman">
${kepala(crumbs, judul, lead)}
<div class="empty"><p>Data kondisi tanah per provinsi sedang dihimpun. Sampai data itu tersedia, klaster potensi memakai kelas kesuburan “sedang” untuk semua provinsi.</p></div>
<div class="callout note"><p class="callout-title">${icon('info')}Menilai kesuburan lahan Anda</p><p>${ujiBidang}</p></div>
<p>${tautan(ctx, URL_INDUK, 'Peta potensi per komoditas')} · ${tautan(ctx, URL_METODE, 'Metode klaster')}</p>
${penafian(ctx)}
</div>`;
    tulisHalaman(ctx, api, { url: URL_KESUBURAN, crumbs, main, title: judul, description: lead, noindex: true });
    return;
  }
  const { jumlah } = isiKesuburan(P);
  const lead = `Kelas kesuburan alami tanah pertanian yang dominan di ${P.provinsi.length} provinsi (indikatif): ${jumlah.tinggi} provinsi tinggi, ${jumlah.sedang} sedang, dan ${jumlah.rendah} rendah — dari jenis tanah, bahan induk, dan iklimnya.`;
  const meta = [
    P.lahan.diperbarui ? `<span>${icon('kalender')}Diperbarui ${esc(fmtDate(P.lahan.diperbarui))}</span>` : '',
    `<span>${icon('tanah')}${Object.keys(P.lahanBySlug).length} provinsi didata</span>`
  ].filter(Boolean);
  const tanahLink = (slug) => {
    const t = ctx.data.tanah && ctx.data.tanah[slug];
    return t ? tautan(ctx, t.halaman, t.nama) : esc(slug);
  };
  const baris = P.provinsi.map((p) => {
    const e = P.lahanBySlug[p.slug];
    if (!e) return `<tr><th scope="row"><a href="${urlProvinsi(p.slug)}">${esc(p.nama)}</a></th><td><span class="muted">–</span></td><td colspan="5" class="muted">Belum didata</td></tr>`;
    const situs = (e.tanah_situs || []).map(tanahLink).join(', ');
    const lb = Number.isFinite(e.luas_baku_sawah_ha) ? `${angka(e.luas_baku_sawah_ha, 0)}${e.luas_baku_sawah_tahun ? ` <small class="muted">(${esc(e.luas_baku_sawah_tahun)})</small>` : ''}` : '–';
    return `<tr><th scope="row"><a href="${urlProvinsi(p.slug)}">${esc(p.nama)}</a></th><td>${selKesuburan(e.kesuburan)}</td><td>${esc((e.tanah_dominan || []).join(', ')) || '–'}${situs ? `<br><small>Di situs ini: ${situs}</small>` : ''}</td><td>${esc((e.kendala || []).join('; ')) || '–'}</td><td>${esc((e.keunggulan || []).join('; ')) || '–'}</td><td>${esc(e.iklim || '') || '–'}</td><td class="num">${lb}</td></tr>`;
  }).join('');
  const main = `<div class="wrap peta-halaman">
${kepala(crumbs, judul, lead, meta)}
<a class="peta-lewati" href="#tabel-kesuburan">Lewati peta, langsung ke tabel</a>
${petaKesuburan(P, { id: 'peta-kesuburan' })}
<div class="callout note"><p class="callout-title">${icon('info')}Kelas ini indikatif — bukan hasil uji tanah lahan Anda</p><p>Kelas provinsi menggambarkan tanah pertanian yang dominan, sehingga lahan di provinsi yang sama bisa jauh lebih subur atau kurang subur. ${ujiBidang}</p></div>
${P.lahan.metode ? `<section class="peta-bagian" aria-labelledby="cara-kelas"><h2 id="cara-kelas">Cara menetapkan kelas</h2><p class="peta-teks">${esc(P.lahan.metode)}</p><p class="peta-teks">Dalam klaster potensi, kelas ini menjadi indikator kesuburan dengan skor ${esc(['tinggi', 'sedang', 'rendah'].map((kl) => `${kl} = ${P.konf.skor_kesuburan[kl]}`).join(', '))} (bobot ${f(P.konf.bobot.kesuburan * 100, 0)}%). ${tautan(ctx, URL_METODE, 'Lihat metode klaster')}.</p></section>` : ''}
<section class="peta-bagian" aria-labelledby="tabel-kesuburan"><h2 id="tabel-kesuburan">Kondisi tanah ${P.provinsi.length} provinsi</h2>
<div class="table-wrap"><table class="table-compact peta-tabel"><caption>Kelas kesuburan, tanah dominan, kendala, keunggulan, iklim, dan luas baku sawah</caption><thead><tr><th scope="col">Provinsi</th><th scope="col">Kelas</th><th scope="col">Tanah dominan</th><th scope="col">Kendala</th><th scope="col">Keunggulan</th><th scope="col">Iklim</th><th scope="col" class="num">Luas baku sawah<br><small class="muted">ha</small></th></tr></thead><tbody>${baris}</tbody></table></div>
<p class="small muted">Tanah dominan ditulis menurut klasifikasi USDA (Soil Taxonomy); padanannya di ensiklopedia ini ditautkan. Luas baku sawah hanya dari sumber resmi (Kementerian ATR/BPN); “–” = belum tersedia.</p>
</section>
<section class="peta-bagian" aria-labelledby="tautan-kesuburan"><h2 id="tautan-kesuburan">Tautan terkait</h2><ul class="peta-tautan">
<li>${tautan(ctx, '/data/kondisi-tanah-provinsi/', 'Dataset kondisi tanah per provinsi')} (CSV, Excel, JSON)</li>
<li>${tautan(ctx, '/tanah/jenis-tanah-indonesia/', 'Jenis tanah Indonesia')} · ${tautan(ctx, '/tanah/kesesuaian-lahan/', 'Kesesuaian lahan')}</li>
<li>${tautan(ctx, URL_INDUK, 'Peta potensi per komoditas')}</li>
</ul></section>
${api.sourcesHtml ? api.sourcesHtml([...sumberLahan(P), ...sumberGeo(P)]) : ''}
${penafian(ctx)}
</div>`;
  tulisHalaman(ctx, api, {
    url: URL_KESUBURAN, crumbs, main, title: judul,
    metaTitle: `Peta kesuburan tanah per provinsi di Indonesia — ${ctx.site.name}`,
    description: lead,
    kunci: 'kesuburan tanah provinsi jenis tanah dominan kendala lahan iklim luas baku sawah',
    jsonLd: [datasetLd(ctx, {
      nama: 'Kelas kesuburan tanah per provinsi (indikatif)', deskripsi: lead, url: URL_KESUBURAN,
      unduh: [['text/csv', '/data/unduh/kondisi-tanah-provinsi.csv'], ['application/json', '/data/unduh/kondisi-tanah-provinsi.json']]
    })]
  });
}

// ---------------------------------------------------------------- halaman: /peta-potensi/metode/
function halamanMetode(ctx, api, P) {
  const w = P.konf.bobot;
  const sk = P.konf.skor_kesuburan || { tinggi: 3, sedang: 2, rendah: 1 };
  const ambang = persen(P.konf.ambang_pangsa_minimum_persen);
  // Konversi satuan produktivitas dibaca dari konfigurasi (mis. padi: ku/ha GKG × 0,1), bukan ditulis tetap.
  const konversi = P.konf.komoditas
    .filter((c) => c && Number.isFinite(c.faktor_produktivitas_t_ha) && c.faktor_produktivitas_t_ha !== 1)
    .map((c) => `${kecilAwal(c.nama)}: ${(c.satuan && c.satuan.produktivitas) || 'satuan tabel'} × ${f(c.faktor_produktivitas_t_ha, 4)}`);
  const crumbs = [{ name: 'Beranda', url: '/' }, { name: 'Peta Potensi', url: URL_INDUK }, { name: 'Metode' }];
  const judul = 'Metode peta potensi: indikator, bobot, dan klaster';
  const lead = 'Cara Serum78 mengelompokkan provinsi ke Klaster A, B, dan C: tiga indikator (produktivitas, kesuburan tanah, skala produksi), nilai baku, skor berbobot, pembagian kelas Jenks natural breaks, uji kepekaan, dan pemeriksaan mutu data.';
  const data = P.komoditas.map((k) => `<li><strong>${esc(besarAwal(k.nama))}</strong>: ${tautan(ctx, `/data/${k.dataset}/`, k.ds.judul || k.dataset)}${(k.ds.sumber || {}).nama ? ` — ${esc(k.ds.sumber.nama)}` : ''}${k.periodeProduktivitas ? `; produktivitas gabungan ${esc(k.periodeProduktivitas)}${k.tahun ? `, produksi dan luas panen ${esc(k.tahun)}` : ''}` : k.tahun ? `, data ${esc(k.tahun)}` : ''}.</li>`);
  for (const c of P.konf.komoditas) if (!P.komoditas.some((k) => k.slug === c.slug)) data.push(`<li><strong>${esc(besarAwal(c.nama))}</strong>: data per provinsi sedang dihimpun.</li>`);
  data.push(`<li><strong>Kesuburan tanah</strong>: ${P.lahan ? `${esc(P.lahan.judul || 'Kondisi tanah dan lahan pertanian per provinsi')} (${tautan(ctx, URL_KESUBURAN, 'lihat peta & sumbernya')}).` : 'data per provinsi sedang dihimpun; sementara semua provinsi diberi kelas “sedang”.'}</li>`);
  data.push(`<li><strong>Wilayah &amp; batas peta</strong>: ${P.provinsi.length} provinsi dan ${P.kabupaten.length} kabupaten/kota (kode BPS &amp; Kemendagri); batas provinsi dari geoBoundaries, disederhanakan untuk peta tematik.</li>`);
  const barisBatas = P.komoditas.map((k) => {
    const b = k.batas && k.batas.length === 4 ? k.batas : null;
    return `<tr><th scope="row">${tautan(ctx, k.url, besarAwal(k.nama))}</th><td class="num">${k.dinilai}</td><td class="num">${b ? bertanda(b[2], 3) : '–'}</td><td class="num">${b ? bertanda(b[1], 3) : '–'}</td><td>${k.metode === 'jenks' ? 'Jenks' : k.metode === 'peringkat' ? 'Peringkat (n &lt; 6)' : '–'}</td></tr>`;
  }).join('');
  const ppt = P.ppt && Array.isArray(P.ppt.sumber) ? P.ppt.sumber.find((s) => s && /1995/.test(String(s.tahun))) : null;
  const rujukan = [
    ...P.komoditas.map(sumberStatistik),
    ...sumberLahan(P),
    ppt ? sumberUmum(ppt) : { title: 'Petunjuk Teknis Evaluasi Kesuburan Tanah', publisher: 'Pusat Penelitian Tanah, Bogor', year: 1995 },
    { title: 'The Data Model Concept in Statistical Mapping', publisher: 'G. F. Jenks — International Yearbook of Cartography 7: 186–190', year: 1967 },
    { title: 'On Grouping for Maximum Homogeneity', publisher: 'W. D. Fisher — Journal of the American Statistical Association 53(284): 789–798', year: 1958 },
    ...(logProduktivitas(P.konf) || batasBaku(P.konf) || P.komoditas.some((k) => k.kepekaan) ? [{ title: 'Handbook on Constructing Composite Indicators: Methodology and User Guide', publisher: 'OECD & European Commission Joint Research Centre (JRC), Paris', year: 2008, url: 'https://doi.org/10.1787/9789264043466-en' }] : []),
    ...sumberGeo(P)
  ];
  const kalk = '/kalkulator/status-kesuburan-tanah/';
  const nk = (k) => esc(kecilAwal(k.nama));
  const pakaiLog = logProduktivitas(P.konf);
  const bz = batasBaku(P.konf);
  const daftarAtau = (a) => (a.length <= 1 ? a.join('') : a.length === 2 ? `${a[0]} atau ${a[1]}` : `${a.slice(0, -1).join(', ')}, atau ${a[a.length - 1]}`);
  // Produktivitas gabungan beberapa tahun (hortikultura) vs satu tahun.
  const kGab = P.komoditas.filter((k) => k.periodeProduktivitas);
  const kTunggal = P.komoditas.filter((k) => !k.periodeProduktivitas);
  const teksGab = kGab.length
    ? ` Untuk ${daftarKata(kGab.map((k) => kecilAwal(k.nama)))} dipakai produktivitas gabungan ${daftarKata([...new Set(kGab.map((k) => k.periodeProduktivitas))])}: jumlah produksi semua tahun itu dibagi jumlah luas panennya, agar lonjakan satu tahun — misalnya karena perubahan pencatatan luas panen di satu kabupaten — tidak menentukan klaster${kTunggal.length ? `; ${daftarKata(kTunggal.map((k) => kecilAwal(k.nama)))} memakai angka satu tahun` : ''}.`
    : '';
  // Contoh pencilan dari data saat ini (§3 langkah 12): komoditas yang dengan nilai baku biasa hanya punya satu provinsi
  // Klaster A, sedangkan konfigurasi situs menaikkan sentra lain ke A. Tanpa kasus itu: contoh rasio tertinggi saja.
  const cp = (() => {
    let pilih = null;
    for (const k of P.komoditas) {
      if (!k.biasa || k.biasa.A.length !== 1 || !k.produktivitas_nasional_t_ha) continue;
      const naik = P.provinsi.filter((p) => k.hasil[p.slug].klaster === 'A' && k.hasil[p.slug].status === 'dinilai' && !k.biasa.A.includes(p.slug));
      if (!naik.length) continue;
      const bobotNaik = naik.reduce((a, p) => a + (k.hasil[p.slug].nilai.pangsa_persen || 0), 0);
      if (!pilih || bobotNaik > pilih.bobotNaik) pilih = { k, naik, bobotNaik };
    }
    if (pilih) {
      const { k, naik } = pilih;
      const s = k.biasa.A[0];
      const h = k.hasil[s];
      const nas = k.produktivitas_nasional_t_ha;
      const sentra = [...naik].sort((a, b) => k.hasil[b.slug].nilai.pangsa_persen - k.hasil[a.slug].nilai.pangsa_persen).slice(0, 2);
      const kelasBiasa = (p) => k.biasa.hasil[p.slug].klaster;
      const satuKelas = new Set(sentra.map(kelasBiasa)).size === 1;
      const teksSentra = sentra.map((p, i) => `${esc(p.nama)} (${persen(k.hasil[p.slug].nilai.pangsa_persen)}%${i === 0 ? ' produksi nasional' : ''}${satuKelas ? '' : `, Klaster ${kelasBiasa(p)}`})`);
      return {
        contoh: `misalnya ${nk(k)} di ${esc(P.bySlug[s].nama)} ${angka(h.nilai.produktivitas_t_ha, 1)} t/ha${k.periodeProduktivitas ? ` (${esc(k.periodeProduktivitas)})` : ''}, ${teksRasio(h.nilai.produktivitas_t_ha / nas)} kali produktivitas nasional (${angka(nas, 1)} t/ha)`,
        akibat: `Dengan nilai baku biasa, ${esc(P.bySlug[s].nama)} menjadi satu-satunya provinsi Klaster A ${nk(k)}, sedangkan ${daftarKata(teksSentra)} ${satuKelas ? `hanya masuk Klaster ${kelasBiasa(sentra[0])}` : 'berada di kelas yang lebih rendah'}.`,
        naik: `Dengan cara ini ${daftarKata(naik.map((p) => esc(p.nama)))} ikut masuk Klaster A ${nk(k)} bersama ${esc(P.bySlug[s].nama)}.${k.batasBalik ? ` Pada data sekarang, batas ±${f(k.batasBalik, 2)} atau lebih longgar kembali membuat ${esc(P.bySlug[s].nama)} satu-satunya Klaster A ${nk(k)}.` : ''}`
      };
    }
    let best = null;
    for (const k of P.komoditas) {
      const nas = k.produktivitas_nasional_t_ha;
      if (!nas) continue;
      for (const p of P.provinsi) {
        const h = k.hasil[p.slug];
        if (h.status !== 'dinilai' || !(h.nilai.produktivitas_t_ha > 0)) continue;
        const r = h.nilai.produktivitas_t_ha / nas;
        if (!best || r > best.r) best = { r, k, p, v: h.nilai.produktivitas_t_ha, nas };
      }
    }
    const akibat = 'Dengan nilai baku biasa, angka yang sangat tinggi bisa mengangkat skor provinsinya jauh di atas provinsi lain.';
    return best && best.r >= 2
      ? { contoh: `misalnya ${nk(best.k)} di ${esc(best.p.nama)} ${angka(best.v, 1)} t/ha, ${teksRasio(best.r)} kali produktivitas nasional (${angka(best.nas, 1)} t/ha)`, akibat, naik: '' }
      : { contoh: '', akibat, naik: '' };
  })();
  const caraPencilan = daftarKata([pakaiLog ? 'produktivitas dipakai dalam bentuk logaritma' : '', bz ? `setiap nilai baku dipotong pada ±${teksBatas(P.konf)}` : '']);
  const paragrafPencilan = pakaiLog || bz
    ? `<p><strong>Pencilan.</strong> Produktivitas sebagian provinsi tercatat jauh di atas provinsi lain${cp.contoh ? ` — ${cp.contoh}` : ''}. ${cp.akibat} Karena itu ${caraPencilan}; ${pakaiLog && bz ? 'keduanya cara yang lazim' : 'cara ini lazim'} untuk menangani pencilan dalam penyusunan indikator komposit (OECD &amp; JRC, 2008)${bz ? `, sedangkan ambang ±${teksBatas(P.konf)} adalah pilihan kami` : ''}.${cp.naik ? ` ${cp.naik}` : ''}${bz ? ' Pemotongan dilakukan sesudah rata-rata dan simpangan baku dihitung, jadi ia hanya membatasi sumbangan angka ekstrem pada skor provinsinya sendiri. Angka itu tetap ikut menentukan rata-rata dan simpangan baku, sehingga masih dapat menggeser kelas provinsi lain yang skornya dekat batas.' : ''} Urutan provinsi pada tiap indikator tidak berbalik.</p>`
    : '';
  // Uji kepekaan (§3 langkah 10).
  const kp0 = (P.komoditas.find((k) => k.kepekaan) || {}).kepekaan || null;
  const barisKepekaan = P.komoditas.filter((k) => k.kepekaan).map((k) => `<tr><th scope="row">${tautan(ctx, k.url, besarAwal(k.nama))}</th><td class="num">${k.dinilai}</td><td class="num">${k.kepekaan.varian}${k.kepekaan.ditolak ? ` <small class="muted">dari ${k.kepekaan.varian_total}</small>` : ''}</td><td class="num">${k.kepekaan.tetap}</td><td>${k.kepekaan.dekat.length ? esc(daftarKata(k.kepekaan.dekat.map((s) => `${P.bySlug[s].nama} (${k.hasil[s].klaster}, bisa ${k.kepekaan.hasil[s].kelas_alternatif.join('/')})`))) : '<span class="muted">–</span>'}</td></tr>`).join('');
  // Varian yang ditolak (Klaster A menyusut menjadi satu provinsi) dan titik balik batas nilai baku — dihitung, bukan ditulis tetap.
  const kDitolak = P.komoditas.filter((k) => k.kepekaan && k.kepekaan.ditolak);
  const kBalik = bz && kp0 ? P.komoditas.find((k) => k.batasBalik && k.biasa && k.biasa.A.length === 1) : null;
  const maksUji = kp0 ? Math.max(...kp0.batas_diuji.filter((x) => Number.isFinite(x))) : null;
  const teksBalik = kBalik && Number.isFinite(maksUji)
    ? ` Batas tidak dilonggarkan melewati ±${f(maksUji, 2)}: pada ±${f(kBalik.batasBalik, 2)} — ${kBalik.batasBalik - maksUji <= kp0.langkah_batas ? 'hanya ' : ''}${f(kBalik.batasBalik - maksUji, 2)} di atas variasi terlonggar — ${esc(P.bySlug[kBalik.biasa.A[0]].nama)} kembali menjadi satu-satunya Klaster A ${nk(kBalik)}. Artinya, isi Klaster A ${nk(kBalik)} bergantung pada pilihan pemotongan nilai baku ini (lihat Pencilan di atas).`
    : '';
  const bagianKepekaan = kp0
    ? `<section class="peta-bagian" aria-labelledby="m-kepekaan"><h2 id="m-kepekaan">Kepekaan hasil</h2>
<p>Bobot indikator${bz ? ' dan batas nilai baku' : ''} adalah pilihan kami, bukan hasil pengukuran. Karena itu klaster dihitung ulang dengan ${kp0.varian_total} variasi: ${kp0.set_bobot} set bobot (bobot sekarang, lalu bobot tiap indikator dinaikkan atau diturunkan ${f(kp0.langkah_bobot, 2, 2)} satu per satu dan dijumlahkan kembali menjadi 1)${bz ? ` × ${kp0.batas_diuji.length} batas nilai baku (${daftarAtau(kp0.batas_diuji.map((x) => `±${f(x, 2)}`))})` : ''}. Variasi yang menyusutkan Klaster A menjadi satu provinsi saja — keadaan yang justru dicegah oleh pemotongan nilai baku — tidak dihitung${kDitolak.length ? ` (${esc(daftarKata(kDitolak.map((k) => `${kecilAwal(k.nama)}: ${k.kepekaan.ditolak} dari ${k.kepekaan.varian_total} variasi`)))})` : ''}.${teksBalik} Provinsi yang kelasnya berbeda pada lebih dari ${f((1 - kp0.ambang_sama) * 100, 0)}% variasi yang dihitung diberi tanda “dekat batas” di tabel komoditas: anggap kelasnya berada di antara dua klaster, bukan pasti. Uji seperti ini dianjurkan dalam penyusunan indikator komposit (OECD &amp; JRC, 2008).</p>
<div class="table-wrap"><table class="table-compact"><caption>Hasil uji kepekaan saat ini</caption><thead><tr><th scope="col">Komoditas</th><th scope="col" class="num">Provinsi dinilai</th><th scope="col" class="num">Variasi dihitung</th><th scope="col" class="num">Kelasnya sama di semua variasi</th><th scope="col">Dekat batas (kelas sekarang, kelas lain yang muncul)</th></tr></thead><tbody>${barisKepekaan}</tbody></table></div>
</section>`
    : '';
  // Pemeriksaan mutu data (§3 langkah 11, hanya tampilan).
  const m0 = { ...MUTU_BAWAAN, ...(P.konf.mutu_data || {}) };
  const daftarMutu = P.komoditas.map((k) => {
    const ent = P.provinsi.filter((p) => k.mutu && k.mutu[p.slug]).map((p) => [p, k.mutu[p.slug]]);
    return ent.length ? `<li><strong>${esc(besarAwal(k.nama))}</strong>: ${esc(daftarKata(ent.map(([p, v]) => `${p.nama} ${teksRasio(v.rasio)}×${v.klaster_tanpa ? ` (tanpa angka ini Klaster ${v.klaster_tanpa})` : ''}`)))}</li>` : '';
  }).filter(Boolean);
  const bagianMutu = `<section class="peta-bagian" aria-labelledby="m-mutu"><h2 id="m-mutu">Pemeriksaan mutu data</h2>
<p>Produktivitas setiap provinsi yang dinilai dibandingkan dengan produktivitas nasional pada periode yang sama. Angka yang lebih dari ${f(m0.rasio_tinggi, 2)} kali atau kurang dari ${f(m0.rasio_rendah, 2)} kali produktivitas nasional diberi keterangan “× nasional” di tabel komoditas dan tabel provinsi. Angka itu tetap angka resmi dan tetap dipakai dalam skor — kami tidak mengubah data sumber — tetapi angka seperti itu biasanya berasal dari pencatatan di satu kabupaten; asal-usulnya ditulis di catatan tiap dataset. Keterangan “tanpa angka ini Klaster …” menunjukkan kelas provinsi itu bila nilai baku produktivitasnya dianggap rata-rata (0) dengan batas kelas tetap, jadi pembaca tahu klaster mana yang ditentukan oleh angka tersebut. Provinsi berproduksi sangat kecil tidak diperiksa karena produktivitasnya tidak ikut skor; baca angkanya dengan hati-hati, sebab luas panennya sering hanya beberapa hektare sehingga produktivitasnya mudah melonjak atau anjlok.</p>
${daftarMutu.length ? `<ul>${daftarMutu.join('')}</ul>` : '<p class="muted">Saat ini tidak ada angka produktivitas yang ditandai.</p>'}
</section>`;
  // Besar satu langkah kelas kesuburan pada skor (tinggi − sedang), untuk butir keterbatasan.
  const langkahKes = P.lahan ? P.komoditas.map((k) => {
    const z = (kl) => {
      const s = Object.keys(k.hasil).find((x) => k.hasil[x].status === 'dinilai' && P.kesuburan[x] === kl);
      return s ? k.hasil[s].z.kesuburan : null;
    };
    const a = z('tinggi');
    const b = z('sedang');
    return a !== null && b !== null ? (a - b) * w.kesuburan : null;
  }).filter((v) => v !== null && v > 0) : [];
  const teksLangkahKes = langkahKes.length
    ? ` Karena hanya ada tiga kelas, selisih satu kelas bernilai besar pada skor (sekitar ${f(Math.min(...langkahKes), 2, 2)}${Math.max(...langkahKes) - Math.min(...langkahKes) >= 0.005 ? `–${f(Math.max(...langkahKes), 2, 2)}` : ''} poin), sehingga pada sebagian komoditas — terutama padi — batas Klaster A/B hampir mengikuti kelas kesuburan. Halaman tiap komoditas menyebut isi Klaster A bila kesuburan tidak diperhitungkan.`
    : '';
  const main = `<div class="wrap peta-halaman">
${kepala(crumbs, judul, lead)}
<div class="peta-prosa">
<section class="peta-bagian" aria-labelledby="m-tujuan"><h2 id="m-tujuan">Pertanyaan yang dijawab</h2>
<p>Di provinsi mana sebuah komoditas paling siap dikembangkan, dilihat dari hasil panen yang sudah dicapai dan dari kondisi tanahnya? Jawabannya tiga kelompok yang dihitung terpisah untuk tiap komoditas:</p>
<ul>${KLASTER.map((X) => `<li><strong>${esc(P.konf.label_klaster[X])}</strong> — ${esc(P.konf.penjelasan_klaster[X])}</li>`).join('')}</ul>
</section>
<section class="peta-bagian" aria-labelledby="m-data"><h2 id="m-data">Data yang dipakai</h2><ul>${data.join('')}</ul></section>
<section class="peta-bagian" aria-labelledby="m-indikator"><h2 id="m-indikator">Indikator dan bobot</h2>
<div class="table-wrap"><table class="table-compact"><thead><tr><th scope="col">Indikator</th><th scope="col">Simbol</th><th scope="col">Cara menghitung</th><th scope="col" class="num">Bobot</th></tr></thead><tbody>
<tr><th scope="row">Produktivitas</th><td>P</td><td>Produktivitas dari tabel statistik, dalam t/ha${konversi.length ? ` (${esc(konversi.join('; '))})` : ''}; bila kosong = produksi ÷ luas panen.${esc(teksGab)}${pakaiLog ? ' Dipakai dalam bentuk log₁₀(P): yang dibandingkan adalah selisih relatif (hasil 10% lebih tinggi bernilai sama di provinsi mana pun). Logaritma meredam angka yang sangat tinggi, tetapi menarik angka yang sangat rendah lebih jauh ke bawah.' : ''}</td><td class="num">${f(w.produktivitas, 2, 2)}</td></tr>
<tr><th scope="row">Kesuburan tanah</th><td>F</td><td>Kelas kesuburan alami tanah provinsi: tinggi = ${esc(sk.tinggi)}, sedang = ${esc(sk.sedang)}, rendah = ${esc(sk.rendah)} (data kosong = ${esc(sk.sedang)})</td><td class="num">${f(w.kesuburan, 2, 2)}</td></tr>
<tr><th scope="row">Skala produksi</th><td>S</td><td>log₁₀(produksi) — logaritma agar provinsi berproduksi sangat besar tidak mendominasi</td><td class="num">${f(w.skala_produksi, 2, 2)}</td></tr>
</tbody></table></div>
</section>
<section class="peta-bagian" aria-labelledby="m-rumus"><h2 id="m-rumus">Rumus skor</h2>
<p class="formula">z(x) = (x − rata-rata) ÷ simpangan baku populasi     (atas provinsi yang dinilai; simpangan baku 0 → z = 0)${bz ? `
z lalu dipotong pada −${teksBatas(P.konf)} … +${teksBatas(P.konf)}     (rata-rata dan simpangan baku dihitung dulu dari angka asli; nilai di luar rentang itu menjadi batasnya)` : ''}
skor = ${f(w.produktivitas, 2, 2)} × z(${pakaiLog ? 'log₁₀ P' : 'P'}) + ${f(w.kesuburan, 2, 2)} × z(F) + ${f(w.skala_produksi, 2, 2)} × z(S)</p>
<p>Nilai baku membuat ketiga indikator setara satuannya: 0 berarti sama dengan rata-rata provinsi yang dinilai${bz ? ' (sesudah pemotongan hanya kira-kira)' : ''}, +1 berarti satu simpangan baku di atasnya. Peringkat nasional = urutan skor dari yang tertinggi (1 = tertinggi).</p>
${paragrafPencilan}
</section>
<section class="peta-bagian" aria-labelledby="m-status"><h2 id="m-status">Provinsi yang dinilai</h2>
<ul>
<li><strong>Tanpa data</strong> — tidak ada baris atau produksinya kosong di tabel statistik: tidak diberi klaster.</li>
<li><strong>Tidak berproduksi</strong> — produksi atau luas panen 0: tidak diberi klaster.</li>
<li><strong>Produksi sangat kecil</strong> — pangsa produksi di bawah ${ambang}% produksi nasional: langsung Klaster C dan tidak ikut perhitungan nilai baku, agar produksi yang sangat kecil tidak mengacaukan skala.</li>
<li><strong>Dinilai</strong> — provinsi lain yang berproduksi; skor dan peringkatnya dihitung.</li>
</ul>
</section>
<section class="peta-bagian" aria-labelledby="m-jenks"><h2 id="m-jenks">Pembagian kelas: Jenks natural breaks</h2>
<p>Skor provinsi yang dinilai diurutkan lalu dibagi menjadi tiga kelas dengan metode <em>Jenks natural breaks</em> versi optimal yang dihitung dengan pemrograman dinamis (Fisher, 1958): dari semua cara memotong urutan skor menjadi tiga kelompok, dipilih potongan yang jumlah kuadrat simpangan di dalam kelompoknya paling kecil. Batas kelas ditentukan dari sebaran skor itu sendiri, bukan dari angka bulat yang ditetapkan sebelumnya. Bila skor beberapa provinsi berdekatan tanpa celah yang jelas, batas itu tidak tegas: perubahan kecil pada data atau bobot bisa memindahkan provinsi di sekitarnya ke kelas sebelah${kp0 ? ', dan provinsi seperti itu diberi tanda “dekat batas” (lihat Kepekaan hasil)' : ''}. Kelas tertinggi menjadi Klaster A, tengah B, dan terendah C. Bila provinsi yang dinilai kurang dari ${MIN_JENKS}, kelas dibagi tiga menurut peringkat.</p>
${barisBatas ? `<div class="table-wrap"><table class="table-compact"><caption>Batas kelas saat ini</caption><thead><tr><th scope="col">Komoditas</th><th scope="col" class="num">Provinsi dinilai</th><th scope="col" class="num">Batas B/A<br><small class="muted">A bila skor &gt;</small></th><th scope="col" class="num">Batas C/B<br><small class="muted">C bila skor ≤</small></th><th scope="col">Cara</th></tr></thead><tbody>${barisBatas}</tbody></table></div>` : ''}
</section>
${bagianKepekaan}
${bagianMutu}
<section class="peta-bagian" aria-labelledby="m-batas"><h2 id="m-batas">Keterbatasan</h2>
<ul>
<li>Rata-rata provinsi menutupi variasi lokal: dalam satu provinsi ada kabupaten sentra dan kabupaten yang hampir tidak menanam komoditas itu.</li>
<li>Kelas kesuburan tanah per provinsi bersifat indikatif (dari jenis tanah dominan dan peta tanah skala kecil), bukan hasil uji tanah, dan kelas yang sama dipakai untuk semua komoditas.${esc(teksLangkahKes)}</li>
<li>Produktivitas juga dipengaruhi irigasi, varietas, pemupukan, serangan hama-penyakit, dan manajemen — bukan hanya tanah.</li>
<li>Data tahunan bisa terpengaruh cuaca ekstrem (El Niño/La Niña), gagal panen, atau perubahan cara pencatatan luas panen di kabupaten${kGab.length ? `; karena itu produktivitas ${esc(daftarKata(kGab.map((k) => kecilAwal(k.nama))))} memakai gabungan beberapa tahun` : ''}. Bandingkan dengan tahun lain sebelum menyimpulkan.</li>
<li>Bobot indikator${pakaiLog ? ', bentuk logaritma,' : ''}${bz ? ' dan batas nilai baku' : ''} ditetapkan tim kami; provinsi bertanda “dekat batas” bisa berpindah kelas bila pilihan itu diubah sedikit atau datanya direvisi.</li>
<li>Klaster bersifat relatif antarprovinsi: Klaster C bukan berarti tidak bisa ditanami, melainkan perlu pembenahan lahan dan teknologi lebih dulu.</li>
<li>Batas provinsi disederhanakan untuk peta tematik dan tidak boleh dipakai sebagai acuan batas wilayah resmi.</li>
</ul>
</section>
<section class="peta-bagian" aria-labelledby="m-aplikasi"><h2 id="m-aplikasi">Klaster bidang lahan di aplikasi pendataan</h2>
<p>Saat petani dan lahannya didata di <a href="${esc(ctx.site.appPath)}">aplikasi Serum78</a>, setiap bidang lahan diberi klaster dengan urutan prioritas berikut (sumbernya selalu ditampilkan):</p>
<ol>
<li><strong>Uji tanah</strong> — bila KTK, kejenuhan basa, P₂O₅ HCl 25%, K₂O HCl 25%, dan C-organik lengkap: status kesuburan metode Pusat Penelitian Tanah (1995)${ctx.pageUrls.has(kalk) ? ` (<a href="${kalk}">kalkulator</a>)` : ''}; sangat tinggi/tinggi = A, sedang = B, rendah/sangat rendah = C.</li>
<li><strong>Klaster provinsi komoditas</strong> — bila tanaman utamanya ${esc(daftarAtau(P.konf.komoditas.map((c) => kecilAwal(c.nama))))}: dipakai klaster provinsi untuk komoditas itu.</li>
<li><strong>Kesuburan tanah provinsi</strong> — tinggi = A, sedang = B, rendah = C.</li>
<li>Selain itu: tanpa klaster.</li>
</ol>
<p>Bila klaster provinsi itu dekat batas kelas, ditentukan oleh angka produktivitas yang mencolok dibanding angka nasional, atau otomatis Klaster C karena produksinya sangat kecil, keterangannya ikut ditulis dalam kurung pada sumber klaster bidang lahan, mis. “(dekat batas kelas)”, “(produktivitas …× nasional, tanpa angka ini Klaster …)”, atau “(produksi sangat kecil)”. Artinya dijelaskan di bagian-bagian halaman ini di atas.</p>
<p>Klaster petani = klaster lahan terluasnya. <a href="${URL_DAFTAR_PETANI}">Daftarkan petani &amp; lahan</a>.</p>
</section>
</div>
${api.sourcesHtml ? api.sourcesHtml(rujukan) : ''}
${penafian(ctx)}
</div>`;
  tulisHalaman(ctx, api, {
    url: URL_METODE, crumbs, main, title: judul,
    metaTitle: `Metode klaster potensi lahan (Jenks, nilai baku, bobot, kepekaan) — ${ctx.site.name}`,
    description: lead,
    kunci: 'metode klaster jenks natural breaks fisher nilai baku z-score bobot indikator produktivitas kesuburan skala produksi uji kepekaan pencilan mutu data'
  });
}

// ---------------------------------------------------------------- halaman: /peta-potensi/provinsi/<slug>/
function halamanProvinsi(ctx, api, P, p) {
  const e = P.lahanBySlug[p.slug];
  const kabs = P.kabPerProv[p.slug] || [];
  const nKab = kabs.filter((k) => k.jenis === 'kabupaten').length;
  const nKota = kabs.filter((k) => k.jenis === 'kota').length;
  const unggulan = P.komoditas.filter((k) => k.hasil[p.slug].klaster === 'A');
  const crumbs = [{ name: 'Beranda', url: '/' }, { name: 'Peta Potensi', url: URL_INDUK }, { name: p.nama }];
  const judul = `Potensi pertanian ${p.nama}`;
  const kalimatKes = e ? `kesuburan alami tanahnya ${e.kesuburan}` : 'data kondisi tanahnya sedang dihimpun';
  const kalimatUng = unggulan.length ? `komoditas berklaster A: ${daftarKata(unggulan.map((k) => kecilAwal(k.nama)))}` : P.komoditas.length ? `belum ada komoditas berklaster A dari ${P.komoditas.length} komoditas yang dipetakan` : '';
  const lead = `Provinsi ${p.nama} (${p.pulau}, ibu kota ${p.ibukota}): ${kalimatKes}${kalimatUng ? `; ${kalimatUng}` : ''}.`;
  const fakta = `<dl class="fact-grid">
<div><dt>Ibu kota</dt><dd>${esc(p.ibukota || '–')}</dd></div>
<div><dt>Pulau / kepulauan</dt><dd>${esc(p.pulau || '–')}</dd></div>
<div><dt>Kabupaten/kota</dt><dd>${kabs.length ? `${nKab} kabupaten, ${nKota} kota` : '–'}</dd></div>
<div><dt>Kode wilayah</dt><dd>BPS ${esc(p.kode_bps || '–')} · Kemendagri ${esc(p.kode_kemendagri || '–')}</dd></div>
<div><dt>Kesuburan tanah</dt><dd>${e ? selKesuburan(e.kesuburan) : '<span class="muted">belum didata</span>'}</dd></div>
<div><dt>Klaster A <small class="muted">(dari ${P.komoditas.length} komoditas dipetakan)</small></dt><dd>${unggulan.length ? unggulan.map((k) => `<a href="${esc(k.url)}">${esc(besarAwal(k.nama))}</a>`).join(', ') : '<span class="muted">belum ada</span>'}</dd></div>
</dl>
${kabs.length ? `<details class="peta-kab"><summary>Daftar ${kabs.length} kabupaten/kota</summary><ul class="kolom-daftar">${kabs.map((k) => `<li>${esc(k.nama)} <small class="muted">${esc(k.kode)}</small></li>`).join('')}</ul></details>` : ''}`;

  let tanah;
  if (e) {
    const situs = (e.tanah_situs || []).map((slug) => {
      const t = ctx.data.tanah && ctx.data.tanah[slug];
      return t && ctx.pageUrls.has(t.halaman) ? `<li><a class="chip" href="${esc(t.halaman)}">${esc(t.nama)}</a></li>` : `<li><span class="chip">${esc(t ? t.nama : slug)}</span></li>`;
    }).join('');
    const daftarUl = (arr) => (arr && arr.length ? `<ul>${arr.map((x) => `<li>${esc(x)}</li>`).join('')}</ul>` : '<p class="muted">–</p>');
    tanah = `<p class="peta-teks">${selKesuburan(e.kesuburan)} <span class="muted">(kelas kesuburan alami, indikatif)</span></p>
${e.alasan ? `<p class="peta-teks">${esc(e.alasan)}</p>` : ''}
<div class="cols-2">
<div class="box"><h3>Tanah dominan</h3><p>${esc((e.tanah_dominan || []).join(', ') || '–')}</p>${situs ? `<ul class="chips">${situs}</ul>` : ''}</div>
<div class="box"><h3>Iklim</h3><p>${esc(e.iklim || '–')}</p>${Number.isFinite(e.luas_baku_sawah_ha) ? `<p class="small"><strong>Luas baku sawah:</strong> ${angka(e.luas_baku_sawah_ha, 0)} ha${e.luas_baku_sawah_tahun ? ` (${esc(e.luas_baku_sawah_tahun)})` : ''}</p>` : ''}</div>
<div class="box"><h3>Kendala</h3>${daftarUl(e.kendala)}</div>
<div class="box"><h3>Keunggulan</h3>${daftarUl(e.keunggulan)}</div>
</div>
${e.catatan ? `<p class="small muted"><strong>Catatan data:</strong> ${esc(e.catatan)}</p>` : ''}`;
  } else {
    tanah = `<p class="peta-teks muted">Data kondisi tanah provinsi ini sedang dihimpun. Sementara itu klaster potensi memakai kelas kesuburan “sedang”.</p>`;
  }

  const barisKom = P.komoditas.map((k) => {
    const h = k.hasil[p.slug];
    const n = h.nilai;
    return `<tr><th scope="row"><a href="${esc(k.url)}">${esc(besarAwal(k.nama))}</a></th><td>${selKlaster(h.klaster, catatanKlaster(k, p.slug, h))}</td><td class="num">${h.peringkat ? `${h.peringkat} <small class="muted">dari ${k.dinilai}</small>` : '–'}</td><td class="num">${selProduktivitas(k, p.slug, n)}${h.status !== 'tidak-berproduksi' && labelGabungan(k, n) ? `<span class="kl-catatan">${esc(labelGabungan(k, n))}</span>` : ''}</td><td class="num">${angkaKecil(n.produksi)} <small class="muted">${esc(k.satuanProduksi)}</small></td><td class="num">${angkaKecil(n.luas_panen)}</td><td class="num">${k.tahun || '–'}</td></tr>`;
  }).join('');
  // Catatan per komoditas: klaster dekat batas dan angka produktivitas yang mencolok.
  const catatanKom = P.komoditas.flatMap((k) => {
    const h = k.hasil[p.slug];
    const out = [];
    const kp = dekatBatas(k, p.slug);
    if (kp) out.push(`Klaster ${h.klaster} ${kecilAwal(k.nama)} dekat batas kelas: pada sebagian variasi bobot dan batas nilai baku provinsi ini masuk Klaster ${kp.kelas_alternatif.join('/')}.`);
    const m = k.mutu && k.mutu[p.slug];
    if (m) out.push(`Produktivitas ${kecilAwal(k.nama)} ${angka(h.nilai.produktivitas_t_ha, 2)} t/ha${k.periodeProduktivitas ? ` (gabungan ${k.periodeProduktivitas})` : ''} = ${teksRasio(m.rasio)} kali produktivitas nasional${m.klaster_tanpa ? `; tanpa angka ini provinsi ini masuk Klaster ${m.klaster_tanpa}` : ''}. Angka resmi tetap dipakai — asal-usulnya ada di catatan dataset.`);
    return out.map((t) => ({ t, k }));
  });
  const tabel = P.komoditas.length ? `<div class="table-wrap"><table class="table-compact peta-tabel"><caption>Klaster potensi ${esc(p.nama)} per komoditas</caption><thead><tr><th scope="col">Komoditas</th><th scope="col">Klaster</th><th scope="col" class="num">Peringkat nasional</th><th scope="col" class="num">Produktivitas<br><small class="muted">t/ha</small></th><th scope="col" class="num">Produksi</th><th scope="col" class="num">Luas panen<br><small class="muted">ha</small></th><th scope="col" class="num">Tahun</th></tr></thead><tbody>${barisKom}</tbody></table></div>
${catatanKom.length ? `<ul class="small">${catatanKom.map(({ t, k }) => `<li>${esc(t)} ${tautan(ctx, `/data/${k.dataset}/`, 'Dataset')}</li>`).join('')}</ul>` : ''}` : '<p class="muted">Data komoditas sedang disusun.</p>';
  const ung = unggulan.length
    ? `<p class="peta-teks">${unggulan.length} komoditas masuk Klaster A (potensi tinggi) di ${esc(p.nama)}:</p><ul class="chips">${unggulan.map((k) => `<li><a class="chip" href="${esc(k.url)}">${sampel('k-a')}${esc(besarAwal(k.nama))}${dekatBatas(k, p.slug) || (k.mutu && k.mutu[p.slug] && k.mutu[p.slug].klaster_tanpa) ? ' <small>(lihat catatan)</small>' : ''}</a></li>`).join('')}</ul>`
    : `<p class="peta-teks muted">Belum ada komoditas yang masuk Klaster A di provinsi ini${P.komoditas.length ? ` (dari ${P.komoditas.length} komoditas yang dipetakan)` : ''}.</p>`;
  const sePulau = P.provinsi.filter((q) => q.pulau === p.pulau && q.slug !== p.slug);
  const main = `<div class="wrap peta-halaman">
${kepala(crumbs, judul, lead, [`<span>${icon('lokasi')}${esc(p.pulau || '')}</span>`, `<span>${icon('peta')}${kabs.length} kabupaten/kota</span>`])}
<div class="peta-provinsi-atas">
${petaLokasi(P, p)}
<div>${fakta}</div>
</div>
<section class="peta-bagian" aria-labelledby="kondisi-tanah"><h2 id="kondisi-tanah">Kondisi tanah</h2>${tanah}</section>
<section class="peta-bagian" aria-labelledby="klaster-komoditas"><h2 id="klaster-komoditas">Klaster per komoditas</h2>${tabel}</section>
<section class="peta-bagian" aria-labelledby="komoditas-unggulan"><h2 id="komoditas-unggulan">Komoditas berklaster A</h2>${ung}</section>
<section class="peta-bagian" aria-labelledby="pendataan-provinsi"><h2 id="pendataan-provinsi">Pendataan petani di ${esc(p.nama)}</h2>
<p class="peta-teks">Ringkasan anonim petani dan lahan yang didata lewat aplikasi Serum78 di provinsi ini (hanya ditampilkan bila minimal 3 petani).</p>
${widgetPetani(p.slug)}
<div class="btn-row"><a class="btn" href="${URL_DAFTAR_PETANI}">${icon('petani')}Daftarkan petani &amp; lahan</a></div>
</section>
<section class="peta-bagian" aria-labelledby="peta-lain"><h2 id="peta-lain">Peta lain</h2>
${P.komoditas.length || P.lahan ? `<ul class="chips">${P.komoditas.map((k) => `<li><a class="chip" href="${esc(k.url)}">Peta ${esc(kecilAwal(k.nama))}</a></li>`).join('')}${P.lahan ? `<li><a class="chip" href="${URL_KESUBURAN}">Peta kesuburan tanah</a></li>` : ''}</ul>` : ''}
${sePulau.length ? `<h3>Provinsi lain di ${esc(p.pulau)}</h3><ul class="chips">${sePulau.map((q) => `<li><a class="chip" href="${urlProvinsi(q.slug)}">${esc(q.nama)}</a></li>`).join('')}</ul>` : ''}
</section>
${penafian(ctx)}
</div>`;
  tulisHalaman(ctx, api, {
    url: urlProvinsi(p.slug), crumbs, main, title: judul,
    metaTitle: `Potensi pertanian ${p.nama}: klaster komoditas & kesuburan tanah — ${ctx.site.name}`,
    description: lead,
    kunci: `${p.nama} ${p.nama_resmi || ''} ${p.ibukota || ''} ${p.pulau || ''} provinsi klaster kesuburan tanah kabupaten kota`
  });
}

// ---------------------------------------------------------------- antarmuka build.mjs
/** Semua URL halaman yang dibangkitkan modul ini. */
export function petaUrls(ctx) {
  const P = ctx.data && ctx.data.peta;
  if (!P) return [];
  // Halaman kesuburan selalu ada (ditautkan kalkulator & aplikasi); tanpa data lahan ia noindex.
  return [URL_INDUK, ...P.komoditas.map((k) => k.url), URL_KESUBURAN, URL_METODE, ...P.provinsi.map((p) => urlProvinsi(p.slug))];
}

/** Dataset turunan untuk Pusat Data (§6). */
export function petaDatasets(ctx) {
  const P = ctx.data && ctx.data.peta;
  if (!P) return [];
  const out = [];
  const idKom = (k) => k.slug.replace(/-/g, '_');
  const tahun = [...new Set(P.komoditas.map((k) => k.tahun).filter(Boolean))].sort();
  const rujukanBps = P.komoditas.map((k) => { const s = k.ds.sumber || {}; return { judul: s.judul || k.ds.judul, penerbit: s.nama, url: s.url, diakses: s.diakses }; });
  const rujukanLahan = P.lahan ? (P.lahan.sumber || []).filter((s) => s && s.judul).map((s) => ({ judul: s.judul, penerbit: s.penerbit, tahun: s.tahun, url: s.url })) : [];
  if (P.komoditas.length) {
    out.push({
      slug: 'klaster-potensi-provinsi', kategori: 'lahan', judul: 'Klaster potensi komoditas per provinsi',
      deskripsi: `Klaster A (potensi tinggi), B (sedang), dan C (rendah) untuk ${daftarKata(P.komoditas.map((k) => kecilAwal(k.nama)))} di ${P.provinsi.length} provinsi, beserta skor potensi dan kelas kesuburan tanahnya.`,
      sumber: { nama: `Serum78 — diolah dari data produksi ${[...new Set(P.komoditas.map((k) => (k.ds.sumber || {}).nama).filter(Boolean))].join('; ') || 'resmi'}, serta kondisi tanah per provinsi` },
      tahun: tahun.length > 1 ? [tahun[0], tahun[tahun.length - 1]] : tahun[0],
      kolom: [
        { id: 'provinsi', label: 'Provinsi', tipe: 'teks' }, { id: 'pulau', label: 'Pulau', tipe: 'teks' }, { id: 'kesuburan', label: 'Kesuburan tanah', tipe: 'teks' },
        ...P.komoditas.flatMap((k) => [
          { id: `klaster_${idKom(k)}`, label: `Klaster ${kecilAwal(k.nama)}`, tipe: 'teks' },
          { id: `skor_${idKom(k)}`, label: `Skor ${kecilAwal(k.nama)}`, tipe: 'angka', desimal: 3 },
          { id: `catatan_${idKom(k)}`, label: `Catatan ${kecilAwal(k.nama)}`, tipe: 'teks' }
        ])
      ],
      baris: P.provinsi.map((p) => {
        const r = { provinsi: p.nama, pulau: p.pulau || '', kesuburan: P.kesuburan[p.slug] || '' };
        for (const k of P.komoditas) {
          const h = k.hasil[p.slug];
          const kp = dekatBatas(k, p.slug);
          const m = k.mutu && k.mutu[p.slug];
          r[`klaster_${idKom(k)}`] = h.klaster || '';
          r[`skor_${idKom(k)}`] = bulat(h.skor, 3);
          r[`catatan_${idKom(k)}`] = [
            kp ? `dekat batas (bisa ${kp.kelas_alternatif.join('/')})` : '',
            m ? `produktivitas ${teksRasio(m.rasio)}× nasional${m.klaster_tanpa ? `; tanpa angka ini Klaster ${m.klaster_tanpa}` : ''}` : ''
          ].filter(Boolean).join('; ');
        }
        return r;
      }),
      catatan: `Skor = ${f(P.konf.bobot.produktivitas, 2, 2)}·${teksZProduktivitas(P.konf)} + ${f(P.konf.bobot.kesuburan, 2, 2)}·z(kesuburan) + ${f(P.konf.bobot.skala_produksi, 2, 2)}·z(log₁₀ produksi) atas provinsi yang dinilai${batasBaku(P.konf) ? `, tiap z dipotong pada ±${teksBatas(P.konf)} sesudah rata-rata dan simpangan baku dihitung` : ''}; kelas dengan Jenks natural breaks.${P.komoditas.some((k) => k.periodeProduktivitas) ? ` Produktivitas ${daftarKata(P.komoditas.filter((k) => k.periodeProduktivitas).map((k) => `${kecilAwal(k.nama)} = gabungan ${k.periodeProduktivitas}`))} (jumlah produksi ÷ jumlah luas panen).` : ''} Kolom catatan: "dekat batas" = kelasnya berubah pada sebagian variasi bobot dan batas nilai baku; "× nasional" = produktivitas jauh di atas/bawah produktivitas nasional (angka resmi tetap dipakai). Provinsi dengan pangsa produksi < ${persen(P.konf.ambang_pangsa_minimum_persen)}% nasional = Klaster C tanpa skor; klaster kosong = tidak berproduksi atau tanpa data.${P.lahan ? '' : ' Data kesuburan tanah per provinsi belum tersedia (semua dianggap sedang).'} Metode: ${URL_METODE}`,
      rujukan: [...rujukanBps, ...rujukanLahan],
      halaman: URL_INDUK
    });
  }
  if (P.lahan) {
    const namaTanah = (s) => (ctx.data.tanah && ctx.data.tanah[s] ? ctx.data.tanah[s].nama : s);
    // Penerbit gabungan ("A; B") dipecah dulu agar tidak tercantum dua kali.
    const penerbit = [...new Set((P.lahan.sumber || []).flatMap((s) => (s && s.penerbit ? String(s.penerbit).split(';') : [])).map((x) => x.trim()).filter(Boolean))];
    out.push({
      slug: 'kondisi-tanah-provinsi', kategori: 'tanah', judul: 'Kondisi tanah dan lahan pertanian per provinsi',
      deskripsi: `Kelas kesuburan alami tanah (indikatif), jenis tanah dominan, kendala, keunggulan, iklim, dan luas baku sawah untuk ${P.provinsi.length} provinsi.`,
      sumber: { nama: penerbit.length ? `Serum78 — dihimpun dari ${penerbit.slice(0, 2).join('; ')}${penerbit.length > 2 ? ', dll.' : ''}` : 'Serum78 — dihimpun dari pustaka sumber daya lahan' },
      tahun: P.lahan.diperbarui ? Number(String(P.lahan.diperbarui).slice(0, 4)) : undefined,
      kolom: [
        { id: 'provinsi', label: 'Provinsi', tipe: 'teks' }, { id: 'pulau', label: 'Pulau', tipe: 'teks' }, { id: 'kesuburan', label: 'Kesuburan tanah', tipe: 'teks' },
        { id: 'alasan', label: 'Alasan kelas', tipe: 'teks' }, { id: 'tanah_dominan', label: 'Tanah dominan (USDA)', tipe: 'teks' },
        { id: 'tanah_situs', label: 'Padanan jenis tanah', tipe: 'teks' }, { id: 'kendala', label: 'Kendala', tipe: 'teks' },
        { id: 'keunggulan', label: 'Keunggulan', tipe: 'teks' }, { id: 'iklim', label: 'Iklim', tipe: 'teks' },
        { id: 'luas_baku_sawah_ha', label: 'Luas baku sawah', satuan: 'ha', tipe: 'angka', desimal: 0 },
        { id: 'luas_baku_sawah_tahun', label: 'Tahun luas baku sawah', tipe: 'teks' }
      ],
      baris: P.provinsi.map((p) => {
        const e = P.lahanBySlug[p.slug] || {};
        return {
          provinsi: p.nama, pulau: p.pulau || '', kesuburan: e.kesuburan || '', alasan: e.alasan || '',
          tanah_dominan: (e.tanah_dominan || []).join(', '), tanah_situs: (e.tanah_situs || []).map(namaTanah).join(', '),
          kendala: (e.kendala || []).join('; '), keunggulan: (e.keunggulan || []).join('; '), iklim: e.iklim || '',
          luas_baku_sawah_ha: Number.isFinite(e.luas_baku_sawah_ha) ? e.luas_baku_sawah_ha : null,
          luas_baku_sawah_tahun: e.luas_baku_sawah_tahun ? String(e.luas_baku_sawah_tahun) : ''
        };
      }),
      catatan: P.lahan.metode || undefined,
      rujukan: rujukanLahan,
      halaman: URL_KESUBURAN
    });
  }
  if (P.kabupaten.length) {
    const s = P.sumberKabupaten[0] || {};
    const nKota = P.kabupaten.filter((k) => k.jenis === 'kota').length;
    out.push({
      slug: 'kabupaten-kota-indonesia', kategori: 'lahan', judul: 'Kabupaten dan kota di Indonesia',
      deskripsi: `${P.kabupaten.length} kabupaten dan kota (${P.kabupaten.length - nKota} kabupaten, ${nKota} kota) di ${P.provinsi.length} provinsi beserta kode wilayah Kemendagri.`,
      sumber: { nama: s.penerbit || s.judul || 'Kementerian Dalam Negeri', judul: s.judul, url: s.url, diakses: s.diakses },
      kolom: [{ id: 'kode', label: 'Kode', tipe: 'teks' }, { id: 'nama', label: 'Nama', tipe: 'teks' }, { id: 'jenis', label: 'Jenis', tipe: 'teks' }, { id: 'provinsi', label: 'Provinsi', tipe: 'teks' }],
      baris: P.kabupaten.map((k) => ({ kode: k.kode, nama: k.nama, jenis: k.jenis, provinsi: P.bySlug[k.provinsi].nama })),
      catatan: P.catatanKabupaten || undefined,
      rujukan: P.sumberKabupaten.filter((x) => x && x.judul).map((x) => ({ judul: x.judul, penerbit: x.penerbit, url: x.url, diakses: x.diakses }))
    });
  }
  return out;
}

/** Render halaman peta + berkas JSON (wilayah.json, potensi.json, peta-provinsi.json, status-kesuburan-ppt.json). */
export function renderPeta(ctx, api) {
  const P = ctx.data && ctx.data.peta;
  if (!P) return;
  halamanInduk(ctx, api, P);
  for (const k of P.komoditas) halamanKomoditas(ctx, api, P, k);
  halamanKesuburan(ctx, api, P);
  halamanMetode(ctx, api, P);
  for (const p of P.provinsi) halamanProvinsi(ctx, api, P, p);

  api.put('data/wilayah.json', JSON.stringify({
    versi: ctx.buildDate,
    provinsi: P.provinsi.map((p) => ({ slug: p.slug, nama: p.nama, kode_bps: p.kode_bps, kode_kemendagri: p.kode_kemendagri, pulau: p.pulau, ibukota: p.ibukota })),
    kabupaten: P.kabupaten.map((k) => ({ kode: k.kode, nama: k.nama, jenis: k.jenis, provinsi: k.provinsi }))
  }));
  api.put('data/potensi.json', JSON.stringify(potensiJson(ctx, P)));
  api.put('data/peta-provinsi.json', JSON.stringify({
    atribusi: P.geo.atribusi, proyeksi: P.geo.proyeksi, lebar: P.geo.lebar, tinggi: P.geo.tinggi,
    provinsi: P.geo.provinsi.map((p) => ({ slug: p.slug, nama: p.nama, d: p.d, bbox: p.bbox, titik_label: p.titik_label }))
  }));
  if (P.ppt) api.put('data/status-kesuburan-ppt.json', JSON.stringify(P.ppt));
}

function potensiJson(ctx, P) {
  const provinsi = {};
  for (const p of P.provinsi) {
    const o = { nama: p.nama, kesuburan: P.kesuburan[p.slug] || null, klaster: {}, status: {}, skor: {}, peringkat: {}, dekat_batas: {}, kelas_alternatif: {}, mutu: {} };
    for (const k of P.komoditas) {
      const h = k.hasil[p.slug];
      const kp = k.kepekaan && k.kepekaan.hasil[p.slug];
      const m = k.mutu && k.mutu[p.slug];
      o.klaster[k.slug] = h.klaster;
      o.status[k.slug] = h.status;
      o.skor[k.slug] = bulat(h.skor, 4);
      o.peringkat[k.slug] = h.peringkat;
      o.dekat_batas[k.slug] = kp ? kp.dekat_batas : null;
      o.kelas_alternatif[k.slug] = kp && kp.dekat_batas ? kp.kelas_alternatif : [];
      o.mutu[k.slug] = m ? { rasio_nasional: bulat(m.rasio, 3), klaster_tanpa: m.klaster_tanpa } : null;
    }
    provinsi[p.slug] = o;
  }
  const kp0 = (P.komoditas.find((k) => k.kepekaan) || {}).kepekaan || null;
  return {
    versi: ctx.buildDate,
    bobot: P.konf.bobot,
    ambang_pangsa_minimum_persen: P.konf.ambang_pangsa_minimum_persen,
    transformasi_produktivitas: logProduktivitas(P.konf) ? 'log10' : 'linear',
    batas_nilai_baku: batasBaku(P.konf),
    kepekaan: kp0 ? { varian: kp0.varian, langkah_bobot: kp0.langkah_bobot, batas_diuji: kp0.batas_diuji, ambang_sama: kp0.ambang_sama } : null,
    mutu_data: { ...MUTU_BAWAAN, ...(P.konf.mutu_data || {}) },
    label_klaster: P.konf.label_klaster,
    metode: URL_METODE,
    komoditas: P.komoditas.map((k) => ({
      slug: k.slug, nama: k.nama, komoditas_situs: k.komoditas_situs || [], tahun: k.tahun, dataset: k.dataset,
      satuan_produksi: k.satuanProduksi, halaman: k.url,
      periode_produktivitas: k.periodeProduktivitas || (k.tahun ? String(k.tahun) : null),
      produktivitas_nasional_t_ha: bulat(k.produktivitas_nasional_t_ha, 3)
    })),
    provinsi
  };
}

/** Bagian beranda: peta mini padi (geometri ringan), legenda, fakta, dan ajakan; '' bila data belum ada. */
export function petaHomeSection(ctx) {
  const P = ctx.data && ctx.data.peta;
  if (!P) return '';
  const k = P.komoditas.find((x) => x.slug === 'padi') || P.komoditas[0];
  let peta = '';
  const fakta = [];
  if (k) {
    const nk = kecilAwal(k.nama);
    peta = petaKomoditas(P, k, { id: 'peta-mini-beranda', kecil: true, interaktif: false });
    const A = urutProvinsi(P, k).filter((p) => k.hasil[p.slug].klaster === 'A').map((p) => p.nama);
    // ≤ 4 nama disebut semua; lebih dari itu tiga teratas + "dan N provinsi lainnya" (bukan "dan lainnya" untuk satu nama).
    const namaA = A.length <= 4 ? daftarKata(A) : `${A.slice(0, 3).join(', ')}, dan ${A.length - 3} provinsi lainnya`;
    fakta.push(`<li><strong>${A.length} provinsi</strong> masuk Klaster A ${esc(nk)}${A.length ? `: ${esc(namaA)}` : ''}.</li>`);
    const top = P.provinsi.filter((p) => k.hasil[p.slug].nilai.produksi > 0).sort((a, b) => k.hasil[b.slug].nilai.produksi - k.hasil[a.slug].nilai.produksi)[0];
    if (top) fakta.push(`<li><strong>${esc(top.nama)}</strong> penghasil ${esc(nk)} terbesar: ${esc(ton(k.hasil[top.slug].nilai.produksi, k.satuanProduksi))}${k.tahun ? ` (${esc(k.tahun)})` : ''}.</li>`);
  } else if (P.lahan) {
    peta = petaKesuburan(P, { id: 'peta-mini-beranda', kecil: true, interaktif: false });
  } else {
    return '';
  }
  if (P.lahan) {
    const n = P.provinsi.filter((p) => P.kesuburan[p.slug] === 'tinggi').length;
    fakta.push(`<li><strong>${n} provinsi</strong> bertanah pertanian dengan kesuburan alami tinggi.</li>`);
  } else {
    fakta.push(`<li><strong>${P.provinsi.length} provinsi, ${P.kabupaten.length} kabupaten/kota</strong> — tiap daerah punya tanah dan hasil panen yang berbeda.</li>`);
  }
  const namaKom = daftarKata((P.komoditas.length ? P.komoditas : P.konf.komoditas).map((c) => kecilAwal(c.nama)));
  return `<section class="section-block peta-beranda" aria-labelledby="judul-peta-beranda"><div class="wrap">
<div class="section-title"><h2 id="judul-peta-beranda">Peta potensi lahan &amp; hasil pertanian</h2><a href="${URL_INDUK}">Semua peta potensi ${icon('panah')}</a></div>
<div class="peta-beranda-grid">
${peta}
<div class="peta-beranda-teks">
<p>Indonesia luas, dan tiap daerah punya kesuburan tanah yang berbeda. Lihat provinsi mana yang masuk <strong>Klaster A (potensi tinggi)</strong>, <strong>B (sedang)</strong>, atau <strong>C (rendah)</strong> untuk ${esc(namaKom)}.</p>
<ul class="peta-fakta">${fakta.join('')}</ul>
<div class="btn-row"><a class="btn" href="${URL_INDUK}">${icon('peta')}Buka peta potensi</a><a class="btn btn-secondary" href="${URL_DAFTAR_PETANI}">${icon('petani')}Daftarkan petani &amp; lahan</a></div>
</div>
</div>
</div></section>`;
}

/** Potongan HTML untuk halaman /peta-situs/. */
export function petaSitemapHtml(ctx) {
  const P = ctx.data && ctx.data.peta;
  if (!P) return '';
  const li = (u, t) => `<li><a href="${esc(u)}">${esc(t)}</a></li>`;
  const utama = [
    li(URL_INDUK, 'Peta potensi lahan & hasil pertanian'),
    ...P.komoditas.map((k) => li(k.url, `Peta potensi ${kecilAwal(k.nama)} per provinsi`)),
    ...(P.lahan ? [li(URL_KESUBURAN, 'Peta kesuburan tanah per provinsi')] : []),
    li(URL_METODE, 'Metode peta potensi')
  ];
  return `<h2><a href="${URL_INDUK}">Peta Potensi</a></h2><ul>${utama.join('')}</ul><h3>Potensi pertanian per provinsi</h3><ul>${P.provinsi.map((p) => li(urlProvinsi(p.slug), p.nama)).join('')}</ul>`;
}
