// Uji modul peta potensi (build/lib/peta.mjs): node --test build/test/
// Fixture rekaan di build/test/fixtures/peta/; data "siap pakai" (wilayah, geometri, konfigurasi, padi BPS) hanya dibaca.
import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  jenks, kelasJenks, hitungKlaster, ujiKepekaan, tandaiMutu, buatPencocokProvinsi, kunciNama, svgPeta, kotakLokasi,
  loadPeta, petaUrls, petaDatasets, renderPeta, petaHomeSection, petaSitemapHtml, petaAfterArticle
} from '../lib/peta.mjs';
import { esc } from '../lib/util.mjs';
import { teksWaktu, muatRingkas } from '../../src/assets/js/peta.js';

const DIR = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(DIR, '..', '..');
const FIX = path.join(DIR, 'fixtures', 'peta');
const bacaJson = (f) => JSON.parse(fs.readFileSync(f, 'utf8'));
const fixture = (n) => bacaJson(path.join(FIX, n));
const asli = (...p) => bacaJson(path.join(ROOT, 'src', 'data', ...p));
const dekat = (a, b, eps = 1e-9) => assert.ok(Math.abs(a - b) <= eps * Math.max(1, Math.abs(b)), `${a} ≉ ${b}`);
const WILAYAH = asli('wilayah', 'provinsi.json').provinsi;

// ---------------------------------------------------------------- bantu
function ssdKelompok(xs) {
  const m = xs.reduce((a, b) => a + b, 0) / xs.length;
  return xs.reduce((a, b) => a + (b - m) ** 2, 0);
}

/** SSD minimum dari semua cara memotong nilai terurut menjadi tepat k kelompok berurutan (pencarian penuh). */
function bruteJenks(values, k) {
  const xs = [...values].sort((a, b) => a - b);
  const n = xs.length;
  let best = Infinity;
  const potong = (mulai, sisaK, acc) => {
    if (sisaK === 1) { best = Math.min(best, acc + ssdKelompok(xs.slice(mulai))); return; }
    for (let i = mulai + 1; i <= n - sisaK + 1; i++) potong(i, sisaK - 1, acc + ssdKelompok(xs.slice(mulai, i)));
  };
  potong(0, Math.min(k, n), 0);
  return best;
}

function ssdDariBatas(values, batas) {
  const kelompok = new Map();
  for (const v of values) {
    const j = kelasJenks(v, batas);
    if (!kelompok.has(j)) kelompok.set(j, []);
    kelompok.get(j).push(v);
  }
  let total = 0;
  for (const g of kelompok.values()) total += ssdKelompok(g);
  return total;
}

function acak(benih) { // mulberry32 — deterministik
  let a = benih >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const KLASTER_UJI = fixture('klaster-uji.json');
const konfUji = (tambahan = {}) => ({ ...KLASTER_UJI.konfigurasi, provinsi: KLASTER_UJI.provinsi, ...tambahan });

// ---------------------------------------------------------------- jenks
test('jenks: kasus diketahui, k = 1, kosong', () => {
  assert.deepEqual(jenks([1, 2, 3, 10, 11, 12, 20, 21, 22], 3), [1, 3, 12, 22]);
  assert.deepEqual(jenks([12, 1, 22, 3, 21, 10, 2, 20, 11], 3), [1, 3, 12, 22], 'urutan masukan tidak berpengaruh');
  assert.deepEqual(jenks([1, 2, 3, 10, 11, 12], 2), [1, 3, 12]);
  assert.deepEqual(jenks([4, 9, 1], 1), [1, 9]);
  assert.deepEqual(jenks([], 3), []);
});

test('jenks: n < k dan nilai sama tidak pernah dipisah', () => {
  assert.deepEqual(jenks([3, 1], 3), [1, 1, 3], 'dua nilai → dua kelas');
  assert.deepEqual(jenks([5, 5, 5, 5], 3), [5, 5], 'semua sama → satu kelas');
  assert.deepEqual(jenks([2, 2, 2, 9, 9], 3), [2, 2, 9], 'dua nilai unik → dua kelas');
  // {1,1,1} {2} {7,7,8}: SSD 0,667 < {1,1,1,2} {7,7} {8}: 0,75 — kembaran 1 dan 7 tetap sekelas.
  const b = jenks([1, 1, 1, 2, 7, 7, 8], 3);
  assert.deepEqual(b, [1, 1, 2, 8]);
  assert.deepEqual([1, 2, 7, 8].map((v) => kelasJenks(v, b)), [0, 1, 2, 2]);
});

test('jenks: menolak masukan tidak sah', () => {
  assert.throws(() => jenks([1, 2], 0), RangeError);
  assert.throws(() => jenks([1, 2], 2.5), RangeError);
  assert.throws(() => jenks([1, NaN], 2), TypeError);
  assert.throws(() => jenks([1, '2'], 2), TypeError);
  assert.throws(() => jenks('123', 2), TypeError);
});

test('jenks: optimal — sama dengan pencarian penuh untuk setiap n ≤ 12 dan k ≤ 5 (data acak)', () => {
  const r = acak(20261119);
  let kasus = 0;
  for (let n = 1; n <= 12; n++) {
    for (let k = 1; k <= 5; k++) {
      for (let ulang = 0; ulang < 10; ulang++) {
        // Bergantian: pecahan acak, bilangan bulat kecil (banyak nilai kembar), dan dua gugus berjauhan.
        const jenis = ulang % 3;
        const values = Array.from({ length: n }, (_, i) => (jenis === 0 ? r() * 100 - 50 : jenis === 1 ? Math.round(r() * 6) : (i % 2 ? 1000 : 0) + r()));
        const batas = jenks(values, k);
        const unik = new Set(values).size;
        assert.equal(batas.length - 1, Math.min(k, unik), `n=${n} k=${k}: jumlah kelas = min(k, nilai unik)`);
        assert.equal(batas[0], Math.min(...values));
        assert.equal(batas[batas.length - 1], Math.max(...values));
        for (let j = 1; j < batas.length; j++) assert.ok(batas[j] >= batas[j - 1], 'batas tidak menurun');
        dekat(ssdDariBatas(values, batas), bruteJenks(values, k), 1e-7);
        kasus++;
      }
    }
  }
  assert.equal(kasus, 12 * 5 * 10);
});

// ---------------------------------------------------------------- pencocokan nama
test('pencocokan nama provinsi: nama baku, nama resmi, slug, alias, beda huruf/spasi/titik', () => {
  const cocok = buatPencocokProvinsi(WILAYAH);
  for (const p of WILAYAH) {
    assert.equal(cocok(p.nama), p.slug);
    assert.equal(cocok(p.slug), p.slug);
    assert.equal(cocok(p.nama_resmi), p.slug);
  }
  const alias = {
    'D.I. Yogyakarta': 'di-yogyakarta', 'Daerah Istimewa Yogyakarta': 'di-yogyakarta', 'DI Yogyakarta': 'di-yogyakarta',
    'Kep. Bangka Belitung': 'kepulauan-bangka-belitung', 'Kepulauan Bangka Belitung': 'kepulauan-bangka-belitung',
    'Kep. Riau': 'kepulauan-riau', 'DKI Jakarta': 'dki-jakarta', 'Daerah Khusus Jakarta': 'dki-jakarta',
    'JAWA  TIMUR': 'jawa-timur', 'jawa timur.': 'jawa-timur', ' Papua Barat Daya ': 'papua-barat-daya', 'Papua Barat': 'papua-barat'
  };
  for (const [nama, slug] of Object.entries(alias)) assert.equal(cocok(nama), slug, nama);
  assert.equal(cocok('Provinsi Antah Berantah'), null);
  assert.equal(cocok('Indonesia'), null);
  assert.equal(cocok(''), null);
  assert.equal(kunciNama('D.I.  Yogya-karta'), 'diyogyakarta');
});

test('pencocokan nama: nama tak dikenal & ganda → galat dari hitungKlaster', () => {
  const konf = { bobot: { produktivitas: 0.45, kesuburan: 0.3, skala_produksi: 0.25 }, ambang_pangsa_minimum_persen: 0.05, provinsi: WILAYAH };
  const baris = (nama) => ({ provinsi: nama, luas_panen: 10, produksi: 50, produktivitas: 5 });
  assert.throws(() => hitungKlaster([baris('Jawa Timur'), baris('Provinsi Antah')], {}, konf), /tidak dikenal: "Provinsi Antah"/);
  assert.throws(() => hitungKlaster([baris('DKI Jakarta'), baris('Daerah Khusus Jakarta')], {}, konf), /lebih dari sekali/);
  assert.doesNotThrow(() => hitungKlaster([baris('D.I. Yogyakarta'), baris('Kep. Riau')], {}, konf));
});

// ---------------------------------------------------------------- hitungKlaster
test('hitungKlaster: status (dinilai, kecil, tidak berproduksi, tanpa data) dan ambang pangsa', () => {
  const r = hitungKlaster(KLASTER_UJI.baris, KLASTER_UJI.kesuburan, konfUji());
  const h = r.hasil;
  for (const s of ['p01', 'p02', 'p03', 'p04', 'p05', 'p06', 'p07', 'p08', 'p09']) assert.equal(h[s].status, 'dinilai', s);
  assert.equal(r.dinilai, 9);
  // Pangsa < 0,05% → kecil, klaster C, tanpa skor/peringkat.
  assert.equal(h.p10.status, 'kecil');
  assert.equal(h.p10.klaster, 'C');
  assert.equal(h.p10.skor, null);
  assert.equal(h.p10.peringkat, null);
  assert.ok(h.p10.nilai.pangsa_persen < 0.05);
  // Produksi 0 atau luas 0 → tidak berproduksi; tanpa baris atau produksi null → tanpa data.
  assert.equal(h.p11.status, 'tidak-berproduksi');
  assert.equal(h.p14.status, 'tidak-berproduksi');
  assert.equal(h.p12.status, 'tanpa-data');
  assert.equal(h.p13.status, 'tanpa-data');
  for (const s of ['p11', 'p12', 'p13', 'p14']) {
    assert.equal(h[s].klaster, null, s);
    assert.equal(h[s].skor, null, s);
    assert.equal(h[s].peringkat, null, s);
  }
  // Pangsa dihitung atas total semua produksi yang tercatat.
  dekat(r.total_produksi, 3181000);
  dekat(Object.values(h).reduce((a, x) => a + (x.nilai.pangsa_persen || 0), 0), 100, 1e-9);
  // Ambang dari konfigurasi: 0 → p10 ikut dinilai.
  const r0 = hitungKlaster(KLASTER_UJI.baris, KLASTER_UJI.kesuburan, konfUji({ ambang_pangsa_minimum_persen: 0 }));
  assert.equal(r0.hasil.p10.status, 'dinilai');
  assert.equal(r0.dinilai, 10);
});

test('hitungKlaster: batas ambang pangsa — tepat di ambang tetap dinilai, sedikit di bawahnya "kecil"', () => {
  const bobot = KLASTER_UJI.konfigurasi.bobot;
  const prov = Array.from({ length: 8 }, (_, i) => ({ slug: `q${i}`, nama: `Q${i}` }));
  const baris = (produksi) => prov.map((p, i) => ({ provinsi: p.nama, luas_panen: Math.max(1, produksi[i] / 5), produksi: produksi[i], produktivitas: null }));
  // Ambang 25 % (dari konfigurasi): 1.000.000 / 4.000.000 × 100 = 25 tepat (tanpa galat pembulatan) → bukan "< ambang".
  const r = hitungKlaster(baris([1e6, 1e6, 1e6, 999996, 1, 1, 1, 1]), {}, { bobot, ambang_pangsa_minimum_persen: 25, provinsi: prov });
  assert.deepEqual(prov.map((p) => r.hasil[p.slug].status), ['dinilai', 'dinilai', 'dinilai', 'kecil', 'kecil', 'kecil', 'kecil', 'kecil']);
  assert.equal(r.hasil.q0.nilai.pangsa_persen, 25);
  // Ambang bawaan 0,05 %: 0,06 % dinilai, 0,04 % kecil.
  const r2 = hitungKlaster(baris([499000, 499000, 600, 400, 400, 200, 200, 200]), {}, { bobot, ambang_pangsa_minimum_persen: 0.05, provinsi: prov });
  assert.equal(r2.hasil.q2.status, 'dinilai');
  assert.equal(r2.hasil.q3.status, 'kecil');
  assert.equal(r2.hasil.q3.klaster, 'C');
});

test('hitungKlaster: produktivitas × faktor, cadangan produksi ÷ luas, nilai baku, skor', () => {
  const r = hitungKlaster(KLASTER_UJI.baris, KLASTER_UJI.kesuburan, konfUji());
  const h = r.hasil;
  dekat(h.p01.nilai.produktivitas_t_ha, 6); // 60 ku/ha × 0,1
  dekat(h.p08.nilai.produktivitas_t_ha, 20000 / 5714); // produktivitas kosong → produksi ÷ luas
  const E = Object.keys(h).filter((s) => h[s].status === 'dinilai');
  for (const kunci of ['produktivitas', 'kesuburan', 'skala']) {
    const z = E.map((s) => h[s].z[kunci]);
    dekat(z.reduce((a, b) => a + b, 0) / z.length + 1, 1, 1e-9); // rata-rata 0
    dekat(Math.sqrt(z.reduce((a, b) => a + b * b, 0) / z.length), 1, 1e-9); // simpangan baku populasi 1
  }
  const b = KLASTER_UJI.konfigurasi.bobot;
  for (const s of E) dekat(h[s].skor, b.produktivitas * h[s].z.produktivitas + b.kesuburan * h[s].z.kesuburan + b.skala_produksi * h[s].z.skala);
  // z(skala) memakai log10 produksi: p01 (10^6) di atas p02.
  assert.ok(h.p01.z.skala > h.p02.z.skala);
  // Kesuburan kosong (p09) → skor netral 2 + peringatan.
  assert.deepEqual(r.tanpa_kesuburan, ['p09']);
  assert.ok(r.peringatan.some((w) => w.kode === 'kesuburan-kosong' && w.pesan.includes('Provinsi Sembilan')));
});

test('hitungKlaster: Jenks optimal, urutan A > B > C, peringkat', () => {
  const r = hitungKlaster(KLASTER_UJI.baris, KLASTER_UJI.kesuburan, konfUji());
  const h = r.hasil;
  assert.equal(r.metode, 'jenks');
  assert.equal(r.batas.length, 4);
  const E = Object.keys(h).filter((s) => h[s].status === 'dinilai');
  const skor = (K) => E.filter((s) => h[s].klaster === K).map((s) => h[s].skor);
  for (const K of ['A', 'B', 'C']) assert.ok(skor(K).length > 0, `kelas ${K} kosong`);
  assert.ok(Math.min(...skor('A')) > Math.max(...skor('B')), 'A > B');
  assert.ok(Math.min(...skor('B')) > Math.max(...skor('C')), 'B > C');
  // Pembagian = partisi optimal (pencarian penuh).
  dekat(ssdDariBatas(E.map((s) => h[s].skor), r.batas), bruteJenks(E.map((s) => h[s].skor), 3), 1e-9);
  // Peringkat 1..9 menurut skor menurun.
  const urut = [...E].sort((a, b) => h[b].skor - h[a].skor);
  urut.forEach((s, i) => assert.equal(h[s].peringkat, i + 1));
  assert.equal(h.p01.peringkat, 1);
});

test('hitungKlaster: bobot dibaca dari konfigurasi', () => {
  const hanyaKes = hitungKlaster(KLASTER_UJI.baris, KLASTER_UJI.kesuburan, konfUji({ bobot: { produktivitas: 0, kesuburan: 1, skala_produksi: 0 } })).hasil;
  const per = (h, K) => Object.keys(h).filter((s) => h[s].status === 'dinilai' && h[s].klaster === K).sort();
  // Skor = z(kesuburan): tinggi → A, sedang (termasuk p09 yang kosong = 2) → B, rendah → C.
  assert.deepEqual(per(hanyaKes, 'A'), ['p01', 'p02']);
  assert.deepEqual(per(hanyaKes, 'B'), ['p03', 'p04', 'p05', 'p09']);
  assert.deepEqual(per(hanyaKes, 'C'), ['p06', 'p07', 'p08']);
  // Skor = z(produktivitas): 6,0 5,8 5,5 | 5,0 4,8 4,5 | 4,0 3,5 3,0 t/ha (partisi Jenks optimal).
  const hanyaProd = hitungKlaster(KLASTER_UJI.baris, KLASTER_UJI.kesuburan, konfUji({ bobot: { produktivitas: 1, kesuburan: 0, skala_produksi: 0 } })).hasil;
  assert.deepEqual(per(hanyaProd, 'A'), ['p01', 'p02', 'p03']);
  assert.deepEqual(per(hanyaProd, 'B'), ['p04', 'p05', 'p06']);
  assert.deepEqual(per(hanyaProd, 'C'), ['p07', 'p08', 'p09']);
  assert.notEqual(hanyaProd.p09.klaster, hanyaKes.p09.klaster, 'bobot berbeda → klaster berbeda');
  assert.throws(() => hitungKlaster(KLASTER_UJI.baris, {}, konfUji({ bobot: { produktivitas: 1, kesuburan: 0 } })), /bobot\.skala_produksi/);
});

test('hitungKlaster: |E| < 6 dibagi tiga menurut peringkat; nilai kembar & satu kelas → B', () => {
  const lima = KLASTER_UJI.provinsi.slice(0, 5);
  const r5 = hitungKlaster(KLASTER_UJI.baris.slice(0, 5), KLASTER_UJI.kesuburan, konfUji({ provinsi: lima }));
  assert.equal(r5.metode, 'peringkat');
  assert.equal(r5.batas, null);
  assert.deepEqual(lima.map((p) => r5.hasil[p.slug].klaster), ['A', 'A', 'B', 'C', 'C']);
  const r4 = hitungKlaster(KLASTER_UJI.baris.slice(0, 4), KLASTER_UJI.kesuburan, konfUji({ provinsi: lima.slice(0, 4) }));
  assert.deepEqual(lima.slice(0, 4).map((p) => r4.hasil[p.slug].klaster), ['A', 'B', 'B', 'C']);
  const r1 = hitungKlaster(KLASTER_UJI.baris.slice(0, 1), KLASTER_UJI.kesuburan, konfUji({ provinsi: lima.slice(0, 1) }));
  assert.equal(r1.hasil.p01.klaster, 'B', 'satu provinsi dinilai = rata-rata');
  assert.equal(r1.hasil.p01.peringkat, 1);
  // Semua sama persis: n < 6 dan n ≥ 6 → semua B, peringkat sama.
  const sama = (n) => {
    const prov = Array.from({ length: n }, (_, i) => ({ slug: `q${i}`, nama: `Q${i}` }));
    const baris = prov.map((p) => ({ provinsi: p.nama, luas_panen: 100, produksi: 500, produktivitas: 5 }));
    return hitungKlaster(baris, {}, { bobot: KLASTER_UJI.konfigurasi.bobot, ambang_pangsa_minimum_persen: 0, provinsi: prov }).hasil;
  };
  for (const n of [3, 8]) {
    const h = sama(n);
    assert.ok(Object.values(h).every((x) => x.klaster === 'B' && x.peringkat === 1 && x.skor === 0), `n=${n}`);
  }
  // Dua nilai skor unik (n ≥ 6) → kelas tertinggi A dan terendah C.
  const prov = Array.from({ length: 6 }, (_, i) => ({ slug: `w${i}`, nama: `W${i}` }));
  const baris = prov.map((p, i) => ({ provinsi: p.nama, luas_panen: 100, produksi: 500, produktivitas: i < 3 ? 6 : 4 }));
  const h2 = hitungKlaster(baris, {}, { bobot: KLASTER_UJI.konfigurasi.bobot, ambang_pangsa_minimum_persen: 0, provinsi: prov }).hasil;
  assert.deepEqual(prov.map((p) => h2[p.slug].klaster), ['A', 'A', 'A', 'C', 'C', 'C']);
  assert.deepEqual(prov.map((p) => h2[p.slug].peringkat), [1, 1, 1, 4, 4, 4]);
});

/**
 * Rujukan independen §3 (tanpa kode peta.mjs): status, pangsa & ambang, nilai baku populasi, skor berbobot,
 * tiga kelas optimal lewat pencarian penuh atas semua potongan berurutan, peringkat. Untuk |E| ≥ 6 dan skor berbeda.
 */
function klasterRujukan(baris, kesuburan, konf) {
  const byNama = new Map(baris.map((b) => [b.provinsi, b]));
  const out = {};
  let total = 0;
  for (const p of konf.provinsi) {
    const b = byNama.get(p.nama);
    const produksi = b ? b.produksi : null;
    const luas = b ? b.luas_panen : null;
    const P = b && b.produktivitas !== null && b.produktivitas > 0 ? b.produktivitas * konf.faktor_produktivitas_t_ha : produksi !== null && luas > 0 ? produksi / luas : null;
    let status = 'dinilai';
    if (!b || produksi === null) status = 'tanpa-data';
    else if (produksi === 0 || luas === 0) status = 'tidak-berproduksi';
    if (produksi !== null) total += produksi;
    out[p.slug] = { status, produksi, P, klaster: null, skor: null, peringkat: null };
  }
  for (const o of Object.values(out)) if (o.status === 'dinilai' && (o.produksi / total) * 100 < konf.ambang_pangsa_minimum_persen) { o.status = 'kecil'; o.klaster = 'C'; }
  const E = konf.provinsi.map((p) => p.slug).filter((s) => out[s].status === 'dinilai');
  const baku = (xs) => {
    const m = xs.reduce((a, b) => a + b, 0) / xs.length;
    const sd = Math.sqrt(xs.reduce((a, b) => a + (b - m) ** 2, 0) / xs.length);
    return xs.map((x) => (sd > 0 ? (x - m) / sd : 0));
  };
  const skorKes = { tinggi: 3, sedang: 2, rendah: 1 };
  // Penanganan pencilan dari konfigurasi: log10 produktivitas dan winsorisasi z pada ±batas.
  const logP = konf.transformasi_produktivitas === 'log10';
  const bz = Number.isFinite(konf.batas_nilai_baku) && konf.batas_nilai_baku > 0 ? konf.batas_nilai_baku : null;
  const klip = (zs) => (bz === null ? zs : zs.map((v) => (v > bz ? bz : v < -bz ? -bz : v)));
  const zP = klip(baku(E.map((s) => (logP ? Math.log10(out[s].P) : out[s].P))));
  const zF = klip(baku(E.map((s) => skorKes[kesuburan[s]] ?? 2)));
  const zS = klip(baku(E.map((s) => Math.log10(out[s].produksi))));
  const w = konf.bobot;
  E.forEach((s, i) => { out[s].skor = w.produktivitas * zP[i] + w.kesuburan * zF[i] + w.skala_produksi * zS[i]; });
  const xs = E.map((s) => out[s].skor).sort((a, b) => a - b);
  let best = { v: Infinity };
  for (let i = 1; i < xs.length - 1; i++) {
    for (let j = i + 1; j < xs.length; j++) {
      const v = ssdKelompok(xs.slice(0, i)) + ssdKelompok(xs.slice(i, j)) + ssdKelompok(xs.slice(j));
      if (v < best.v) best = { v, i, j };
    }
  }
  for (const s of E) out[s].klaster = out[s].skor > xs[best.j - 1] ? 'A' : out[s].skor > xs[best.i - 1] ? 'B' : 'C';
  [...E].sort((a, b) => out[b].skor - out[a].skor).forEach((s, i) => { out[s].peringkat = i + 1; });
  return { out, E };
}

test('hitungKlaster: sama dengan rujukan independen (pencarian penuh) pada 120 data acak, bobot & penanganan pencilan acak', () => {
  const r = acak(7811);
  const KELAS = [null, 'tinggi', 'sedang', 'rendah'];
  let dibandingkan = 0;
  for (let uji = 0; uji < 120; uji++) {
    const n = 9 + Math.floor(r() * 6);
    const prov = Array.from({ length: n }, (_, i) => ({ slug: `r${i}`, nama: `Rekaan ${i}` }));
    const kes = {};
    const baris = [];
    prov.forEach((p, i) => {
      kes[p.slug] = KELAS[Math.floor(r() * 4)];
      // Enam provinsi pertama selalu berproduksi besar (|E| ≥ 6); sisanya acak: dinilai, tanpa baris, nol, null, sangat kecil.
      const jenis = i < 6 ? 0 : Math.floor(r() * 5);
      if (jenis === 1) return;
      const luas = jenis === 2 ? 0 : i < 6 ? 20000 + r() * 30000 : 100 + r() * 50000;
      const produksi = jenis === 3 ? null : jenis === 2 ? 0 : jenis === 4 ? r() * 5 : luas * (2 + r() * 8);
      baris.push({ provinsi: p.nama, luas_panen: luas, produksi, produktivitas: r() < 0.25 || !produksi ? null : (produksi / luas) * 10 });
    });
    const wMentah = [r() + 0.05, r() + 0.05, r() + 0.05];
    const jw = wMentah[0] + wMentah[1] + wMentah[2];
    // Sepertiga: nilai baku biasa; sepertiga: log10 + batas ±2 (konfigurasi situs); sepertiga: log10/linear + batas acak 1,2–2,5.
    const varian = uji % 3;
    const pencilan = varian === 0 ? {}
      : varian === 1 ? { transformasi_produktivitas: 'log10', batas_nilai_baku: 2 }
        : { transformasi_produktivitas: r() < 0.5 ? 'log10' : 'linear', batas_nilai_baku: 1.2 + r() * 1.3 };
    const konf = {
      bobot: { produktivitas: wMentah[0] / jw, kesuburan: wMentah[1] / jw, skala_produksi: wMentah[2] / jw },
      ambang_pangsa_minimum_persen: 0.05, faktor_produktivitas_t_ha: 0.1, provinsi: prov, ...pencilan
    };
    const { out, E } = klasterRujukan(baris, kes, konf);
    const h = hitungKlaster(baris, kes, konf);
    assert.equal(h.metode, 'jenks', `uji ${uji}`);
    assert.equal(h.dinilai, E.length, `uji ${uji}`);
    const bz = konf.batas_nilai_baku;
    if (bz) for (const s of E) for (const v of Object.values(h.hasil[s].z)) assert.ok(Math.abs(v) <= bz + 1e-12, `uji ${uji} ${s}: |z| ≤ ${bz}`);
    // Rujukan mengandaikan skor berbeda; skor kembar (mungkin karena pemotongan z) hanya dibandingkan skornya.
    const kembar = new Set(E.map((s) => out[s].skor.toFixed(12))).size < E.length;
    if (!kembar) dibandingkan++;
    for (const p of prov) {
      const a = out[p.slug];
      const x = h.hasil[p.slug];
      const di = `uji ${uji} ${p.slug}`;
      assert.equal(x.status, a.status, di);
      if (a.skor === null) assert.equal(x.skor, null, di); else dekat(x.skor, a.skor, 1e-9);
      if (kembar) continue;
      assert.equal(x.klaster, a.klaster, di);
      assert.equal(x.peringkat, a.peringkat, di);
    }
  }
  assert.ok(dibandingkan >= 100, `kasus yang dibandingkan penuh: ${dibandingkan}/120`);
});

test('hitungKlaster: log10 + batas ±2 — satu pencilan produktivitas tidak memonopoli Klaster A', () => {
  // Rekaan berpola bawang merah 2025: satu provinsi kecil ber-produktivitas ±30 t/ha, sentra besar 9–15 t/ha.
  const data = [
    ['Pencilan', 1300, 39000, 'tinggi'], ['Sentra 1', 48600, 584000, 'tinggi'], ['Sentra 2', 53000, 500000, 'tinggi'],
    ['Sentra 3', 16700, 199000, 'tinggi'], ['Sentra 4', 15300, 234000, 'sedang'], ['Sentra 5', 24300, 323000, 'sedang'],
    ['Sedang 1', 16600, 171000, 'sedang'], ['Sedang 2', 3500, 52000, 'sedang'], ['Sedang 3', 2500, 26000, 'tinggi'],
    ['Kecil 1', 1200, 13000, 'sedang'], ['Kecil 2', 2000, 22000, 'rendah'], ['Kecil 3', 900, 5900, 'sedang'],
    ['Kecil 4', 400, 2700, 'sedang'], ['Kecil 5', 250, 1100, 'sedang'], ['Kecil 6', 500, 4400, 'rendah'], ['Kecil 7', 240, 2100, 'rendah']
  ];
  const prov = data.map(([nama], i) => ({ slug: `b${i}`, nama }));
  const baris = data.map(([nama, luas, produksi]) => ({ provinsi: nama, luas_panen: luas, produksi, produktivitas: Math.round((produksi / luas) * 100) / 100 }));
  const kes = Object.fromEntries(data.map(([, , , k], i) => [`b${i}`, k]));
  const dasar = { bobot: { produktivitas: 0.45, kesuburan: 0.3, skala_produksi: 0.25 }, ambang_pangsa_minimum_persen: 0.05, provinsi: prov };
  const A = (h) => prov.filter((p) => h[p.slug].klaster === 'A').map((p) => p.nama);
  // Nilai baku biasa: hanya pencilan di Klaster A — inilah yang dicegah konfigurasi situs.
  assert.deepEqual(A(hitungKlaster(baris, kes, dasar).hasil), ['Pencilan']);
  const r = hitungKlaster(baris, kes, { ...dasar, transformasi_produktivitas: 'log10', batas_nilai_baku: 2 });
  const a = A(r.hasil);
  assert.ok(a.includes('Pencilan'), 'pencilan tetap A (produktivitas & tanahnya memang tertinggi)');
  for (const s of ['Sentra 1', 'Sentra 2']) assert.ok(a.includes(s), `${s} (produksi terbesar, tanah tinggi) ikut Klaster A`);
  // z(produktivitas) = klip(z(log10 P)); semua |z| ≤ 2; urutan per indikator tidak berubah.
  const E = prov.filter((p) => r.hasil[p.slug].status === 'dinilai');
  const lg = E.map((p) => Math.log10(r.hasil[p.slug].nilai.produktivitas_t_ha));
  const m = lg.reduce((x, y) => x + y, 0) / lg.length;
  const sd = Math.sqrt(lg.reduce((x, y) => x + (y - m) ** 2, 0) / lg.length);
  E.forEach((p, i) => dekat(r.hasil[p.slug].z.produktivitas, Math.max(-2, Math.min(2, (lg[i] - m) / sd))));
  for (const p of E) for (const v of Object.values(r.hasil[p.slug].z)) assert.ok(Math.abs(v) <= 2);
  assert.equal(r.hasil.b0.z.produktivitas, 2, 'pencilan dipotong tepat di +2');
});

test('hitungKlaster: konfigurasi penanganan pencilan divalidasi; produktivitas 0 dengan produksi > 0 → produksi ÷ luas', () => {
  const prov = Array.from({ length: 6 }, (_, i) => ({ slug: `v${i}`, nama: `V${i}` }));
  const baris = prov.map((p, i) => ({ provinsi: p.nama, luas_panen: 100 + i, produksi: 500 + 50 * i, produktivitas: i === 2 ? 0 : 5 + i / 2 }));
  const dasar = { bobot: KLASTER_UJI.konfigurasi.bobot, ambang_pangsa_minimum_persen: 0, provinsi: prov };
  assert.throws(() => hitungKlaster(baris, {}, { ...dasar, transformasi_produktivitas: 'ln' }), /transformasi_produktivitas/);
  assert.throws(() => hitungKlaster(baris, {}, { ...dasar, batas_nilai_baku: 0 }), /batas_nilai_baku/);
  assert.throws(() => hitungKlaster(baris, {}, { ...dasar, batas_nilai_baku: '2' }), /batas_nilai_baku/);
  assert.doesNotThrow(() => hitungKlaster(baris, {}, { ...dasar, transformasi_produktivitas: null, batas_nilai_baku: null }));
  const r = hitungKlaster(baris, {}, { ...dasar, transformasi_produktivitas: 'log10', batas_nilai_baku: 2 });
  assert.equal(r.hasil.v2.status, 'dinilai');
  dekat(r.hasil.v2.nilai.produktivitas_t_ha, 600 / 102);
  assert.ok(Number.isFinite(r.hasil.v2.skor));
  assert.ok(r.peringatan.some((w) => w.kode === 'produktivitas-nol' && w.pesan.includes('V2')));
});

test('hitungKlaster: produktivitas gabungan = Σ produksi ÷ Σ luas; produktivitas nasional periode yang sama; validasi', () => {
  const prov = Array.from({ length: 6 }, (_, i) => ({ slug: `g${i}`, nama: `G${i}` }));
  const baris = prov.map((p, i) => ({
    provinsi: p.nama, luas_panen: 100 + i * 10, produksi: (100 + i * 10) * (5 + i), produktivitas: 5 + i,
    l23: 90, p23: 450, l24: i === 5 ? 0 : 95, p24: i === 5 ? 0 : 500
  }));
  Object.assign(baris[2], { luas_panen: 50, produksi: 1000, produktivitas: 20 }); // lonjakan satu tahun
  const g = { periode: '2023–2025', luas_panen: ['l23', 'l24', 'luas_panen'], produksi: ['p23', 'p24', 'produksi'] };
  const dasar = { bobot: KLASTER_UJI.konfigurasi.bobot, ambang_pangsa_minimum_persen: 0, provinsi: prov };
  const r = hitungKlaster(baris, {}, { ...dasar, produktivitas_gabungan: g });
  dekat(r.hasil.g2.nilai.produktivitas_t_ha, (450 + 500 + 1000) / (90 + 95 + 50));
  assert.equal(r.hasil.g2.nilai.produktivitas_tahunan_t_ha, 20);
  assert.equal(r.hasil.g2.nilai.tahun_gabungan, 3);
  assert.equal(r.hasil.g5.nilai.tahun_gabungan, 2, 'tahun dengan luas panen 0 dilewati');
  const sp = baris.reduce((a, b) => a + b.p23 + b.p24 + b.produksi, 0);
  const sl = baris.reduce((a, b) => a + b.l23 + b.l24 + b.luas_panen, 0);
  dekat(r.produktivitas_nasional_t_ha, sp / sl);
  // Tanpa gabungan: angka satu tahun; nasional = Σ produksi ÷ Σ luas tahun itu.
  const r1 = hitungKlaster(baris, {}, dasar);
  assert.equal(r1.hasil.g2.nilai.produktivitas_t_ha, 20);
  assert.equal(r1.hasil.g2.nilai.tahun_gabungan, null);
  dekat(r1.produktivitas_nasional_t_ha, baris.reduce((a, b) => a + b.produksi, 0) / baris.reduce((a, b) => a + b.luas_panen, 0));
  // Kolom gabungan tanpa tahun yang sah → angka satu tahun + peringatan.
  const b2 = baris.map((b) => ({ ...b }));
  Object.assign(b2[0], { l23: 0, l24: 0 });
  const r2 = hitungKlaster(b2, {}, { ...dasar, produktivitas_gabungan: { periode: '2023–2024', luas_panen: ['l23', 'l24'], produksi: ['p23', 'p24'] } });
  assert.equal(r2.hasil.g0.nilai.produktivitas_t_ha, 5);
  assert.ok(r2.peringatan.some((w) => w.kode === 'produktivitas-gabungan-kosong' && w.pesan.includes('G0')));
  for (const salah of [{ luas_panen: ['l23'], produksi: [] }, { luas_panen: ['l23', 'l24'], produksi: ['p23'] }, 'ya', { luas_panen: [''], produksi: ['p23'] }]) {
    assert.throws(() => hitungKlaster(baris, {}, { ...dasar, produktivitas_gabungan: salah }), /produktivitas_gabungan/, JSON.stringify(salah));
  }
});

/** Data rekaan berpola bawang merah 2025 (satu pencilan produktivitas, sentra besar 9–15 t/ha). */
function dataPencilan() {
  const data = [
    ['Pencilan', 1300, 39000, 'tinggi'], ['Sentra 1', 48600, 584000, 'tinggi'], ['Sentra 2', 53000, 500000, 'tinggi'],
    ['Sentra 3', 16700, 199000, 'tinggi'], ['Sentra 4', 15300, 234000, 'sedang'], ['Sentra 5', 24300, 323000, 'sedang'],
    ['Sedang 1', 16600, 171000, 'sedang'], ['Sedang 2', 3500, 52000, 'sedang'], ['Sedang 3', 2500, 26000, 'tinggi'],
    ['Kecil 1', 1200, 13000, 'sedang'], ['Kecil 2', 2000, 22000, 'rendah'], ['Kecil 3', 900, 5900, 'sedang'],
    ['Kecil 4', 400, 2700, 'sedang'], ['Kecil 5', 250, 1100, 'sedang'], ['Kecil 6', 500, 4400, 'rendah'], ['Kecil 7', 240, 2100, 'rendah']
  ];
  const prov = data.map(([nama], i) => ({ slug: `b${i}`, nama }));
  const baris = data.map(([nama, luas, produksi]) => ({ provinsi: nama, luas_panen: luas, produksi, produktivitas: Math.round((produksi / luas) * 100) / 100 }));
  const kes = Object.fromEntries(data.map(([, , , k], i) => [`b${i}`, k]));
  const konf = { bobot: { produktivitas: 0.45, kesuburan: 0.3, skala_produksi: 0.25 }, ambang_pangsa_minimum_persen: 0.05, provinsi: prov, transformasi_produktivitas: 'log10', batas_nilai_baku: 2 };
  return { prov, baris, kes, konf };
}

test('ujiKepekaan: 21 varian (bobot ±0,10 × batas ±0,25) termasuk konfigurasi dasar; varian "satu-satunya A" tidak dihitung; sama dengan hitungan ulang independen', () => {
  const { baris, kes, konf } = dataPencilan();
  const dasar = hitungKlaster(baris, kes, konf);
  const u = ujiKepekaan(baris, kes, konf, dasar);
  assert.equal(u.varian_total, 21);
  assert.equal(u.set_bobot, 7);
  assert.equal(u.varian + u.ditolak, 21);
  assert.deepEqual(u.batas_diuji, [1.75, 2, 2.25]);
  // Langkah dari konfigurasi.
  assert.deepEqual(ujiKepekaan(baris, kes, { ...konf, kepekaan: { langkah_batas: 0.5 } }, dasar).batas_diuji, [1.5, 2, 2.5]);
  assert.equal(u.ambang_sama, 0.8);
  // Hitung ulang sendiri: 7 set bobot × 3 batas.
  const KUNCI = ['produktivitas', 'kesuburan', 'skala_produksi'];
  const setBobot = [konf.bobot];
  for (const k of KUNCI) for (const d of [0.1, -0.1]) {
    const w = { ...konf.bobot, [k]: Math.max(0, konf.bobot[k] + d) };
    const j = w.produktivitas + w.kesuburan + w.skala_produksi;
    setBobot.push(Object.fromEntries(KUNCI.map((x) => [x, w[x] / j])));
  }
  const E = Object.keys(dasar.hasil).filter((s) => dasar.hasil[s].status === 'dinilai');
  const jumlahA = (r) => E.filter((s) => r.hasil[s].klaster === 'A').length;
  const sama = Object.fromEntries(E.map((s) => [s, 0]));
  let n = 0;
  let tolak = 0;
  for (const w of setBobot) for (const b of [2, 1.75, 2.25]) {
    const r = hitungKlaster(baris, kes, { ...konf, bobot: w, batas_nilai_baku: b });
    // Aturan yang sama: varian yang menyusutkan Klaster A menjadi satu provinsi (dasar > 1) tidak dihitung.
    if (jumlahA(dasar) > 1 && jumlahA(r) === 1) { tolak++; continue; }
    n++;
    for (const s of E) if (r.hasil[s].klaster === dasar.hasil[s].klaster) sama[s]++;
  }
  assert.equal(u.varian, n);
  assert.equal(u.ditolak, tolak);
  for (const s of E) {
    dekat(u.hasil[s].sama, sama[s] / n);
    assert.equal(u.hasil[s].dekat_batas, sama[s] / n < 0.8, s);
    assert.ok(u.hasil[s].kelas_alternatif.every((K) => K !== dasar.hasil[s].klaster), `${s}: kelas alternatif ≠ kelas dasar`);
    assert.equal(u.hasil[s].kelas_alternatif.length === 0, sama[s] === n, `${s}: alternatif kosong ⇔ selalu sama`);
  }
  assert.equal(u.tetap, E.filter((s) => sama[s] === n).length);
  assert.ok(u.dekat.length > 0, 'data berpola bawang merah punya provinsi dekat batas');
  // Provinsi di luar E tidak ikut (kecil = selalu C).
  assert.ok(Object.keys(u.hasil).every((s) => dasar.hasil[s].status === 'dinilai'));
  // Tanpa batas nilai baku: 7 varian saja.
  const konfTanpa = { ...konf, batas_nilai_baku: null };
  assert.equal(ujiKepekaan(baris, kes, konfTanpa, hitungKlaster(baris, kes, konfTanpa)).varian_total, 7);
});

test('ujiKepekaan: varian yang menyusutkan Klaster A menjadi satu provinsi selalu ditolak (dan dasar tidak pernah ditolak)', () => {
  // Batas besar (±3): pencilan lolos pemotongan pada varian ±3,25 → "Pencilan saja"; varian itu wajib ditolak.
  const { baris, kes, konf } = dataPencilan();
  for (const b of [2, 2.5, 3]) {
    const k2 = { ...konf, batas_nilai_baku: b };
    const dasar = hitungKlaster(baris, kes, k2);
    const u = ujiKepekaan(baris, kes, k2, dasar);
    const A0 = Object.keys(dasar.hasil).filter((s) => dasar.hasil[s].klaster === 'A' && dasar.hasil[s].status === 'dinilai').length;
    assert.ok(u.varian >= 1, `batas ${b}: dasar selalu dihitung`);
    if (A0 === 1) assert.equal(u.ditolak, 0, `batas ${b}: dasar berisi satu A → tidak ada yang ditolak`);
    for (const s of Object.keys(u.hasil)) assert.ok(u.hasil[s].sama > 0, `batas ${b}: ${s} sama dengan dirinya sendiri di varian dasar`);
  }
});

test('ujiKepekaan: tiga kelompok yang terpisah jauh → tidak ada provinsi dekat batas', () => {
  const prov = Array.from({ length: 9 }, (_, i) => ({ slug: `t${i}`, nama: `T${i}` }));
  const P = [3, 3.05, 3.1, 7, 7.05, 7.1, 15, 15.05, 15.1];
  const baris = prov.map((p, i) => ({ provinsi: p.nama, luas_panen: 1000, produksi: 1000 * P[i], produktivitas: P[i] }));
  const konf = { bobot: { produktivitas: 0.45, kesuburan: 0.3, skala_produksi: 0.25 }, ambang_pangsa_minimum_persen: 0, provinsi: prov, transformasi_produktivitas: 'log10', batas_nilai_baku: 2 };
  const dasar = hitungKlaster(baris, {}, konf);
  const u = ujiKepekaan(baris, {}, konf, dasar);
  assert.deepEqual(u.dekat, []);
  assert.equal(u.tetap, 9);
});

test('tandaiMutu: produktivitas > 2× atau < 0,25× nasional ditandai; "klaster_tanpa" dari batas Jenks tetap', () => {
  const { baris, kes, konf } = dataPencilan();
  const r = hitungKlaster(baris, kes, konf);
  const m = tandaiMutu(r, konf);
  const nas = r.produktivitas_nasional_t_ha;
  for (const [s, h] of Object.entries(r.hasil)) {
    const rasio = h.nilai.produktivitas_t_ha / nas;
    const harus = h.status === 'dinilai' && (rasio > 2 || rasio < 0.25);
    assert.equal(Boolean(m[s]), harus, s);
    if (!m[s]) continue;
    dekat(m[s].rasio, rasio);
    assert.equal(m[s].arah, rasio > 1 ? 'tinggi' : 'rendah');
    const s0 = h.skor - konf.bobot.produktivitas * h.z.produktivitas;
    const K0 = s0 > r.batas[2] ? 'A' : s0 > r.batas[1] ? 'B' : 'C';
    assert.equal(m[s].klaster_tanpa, K0 === h.klaster ? null : K0, s);
  }
  assert.equal(m.b0.arah, 'tinggi', 'pencilan 30 t/ha ditandai');
  // Ambang dari konfigurasi.
  const longgar = tandaiMutu(r, { ...konf, mutu_data: { rasio_tinggi: 5, rasio_rendah: 0.01 } });
  assert.ok(Object.values(longgar).every((x) => x === null));
});

test('hitungKlaster: nilai bukan angka diabaikan dengan peringatan', () => {
  const prov = [{ slug: 'a', nama: 'A' }, { slug: 'b', nama: 'B' }];
  const r = hitungKlaster([{ provinsi: 'A', luas_panen: 10, produksi: '1.234', produktivitas: 5 }, { provinsi: 'B', luas_panen: 10, produksi: 50, produktivitas: -1 }], {},
    { bobot: KLASTER_UJI.konfigurasi.bobot, ambang_pangsa_minimum_persen: 0, provinsi: prov });
  assert.equal(r.hasil.a.status, 'tanpa-data');
  assert.equal(r.hasil.b.status, 'dinilai');
  dekat(r.hasil.b.nilai.produktivitas_t_ha, 5, 1e-9); // produktivitas negatif diabaikan → produksi ÷ luas
  assert.ok(r.peringatan.some((w) => w.kode === 'nilai-tidak-sah'));
});

// ---------------------------------------------------------------- svgPeta
const tanpaGayaSebaris = (html, where = '') => {
  assert.doesNotMatch(html, /<[^>]*\sstyle\s*=/i, `${where}: atribut style`);
  assert.doesNotMatch(html, /<[^>]*\son[a-z]+\s*=/i, `${where}: atribut on*`);
  assert.doesNotMatch(html, /<style\b/i, `${where}: <style>`);
};

test('svgPeta: 38 provinsi bertaut, judul/deskripsi, tanpa style/on*, arsir & id unik', () => {
  const geo = asli('peta', 'indonesia-provinsi-ringan.json');
  const isi = { 'jawa-timur': { kelas: 'k-a', huruf: 'A', label: 'Klaster A', info: 'Klaster A — potensi tinggi' }, aceh: { kelas: 'k-c', huruf: 'C', label: 'Klaster C' } };
  const a = svgPeta(geo, isi, { id: 'peta-satu', judul: 'Judul uji', deskripsi: 'Deskripsi uji', legenda: [{ kelas: 'k-a', teks: 'Klaster A — potensi tinggi', jumlah: 1 }] });
  const b = svgPeta(geo, isi, { id: 'peta-dua', interaktif: false, kecil: true });
  for (const [html, id] of [[a, 'peta-satu'], [b, 'peta-dua']]) {
    tanpaGayaSebaris(html, id);
    assert.equal((html.match(/<a href="\/peta-potensi\/provinsi\/[a-z0-9-]+\/" class="prov /g) || []).length, 38);
    assert.match(html, new RegExp(`aria-labelledby="${id}-judul ${id}-desk"`));
    assert.match(html, new RegExp(`<title id="${id}-judul">`));
    assert.match(html, new RegExp(`<desc id="${id}-desk">`));
    assert.match(html, new RegExp(`<pattern id="${id}-arsir"`));
    // 36 provinsi tanpa isi → arsir lewat atribut fill ke pola peta itu sendiri.
    assert.equal((html.match(new RegExp(`fill="url\\(#${id}-arsir\\)"`, 'g')) || []).length, 36);
    assert.match(html, /^<figure class="peta/);
    assert.match(html, /geoBoundaries/, 'atribusi tampil');
  }
  assert.match(a, /role="group"/);
  assert.doesNotMatch(a, /tabindex/);
  assert.match(b, /role="img"/);
  assert.equal((b.match(/tabindex="-1"/g) || []).length, 38);
  assert.match(b, /class="peta peta-kecil"/);
  assert.match(a, /<a href="\/peta-potensi\/provinsi\/jawa-timur\/" class="prov k-a" data-nama="Jawa Timur" data-info="Klaster A — potensi tinggi" aria-label="Jawa Timur: Klaster A"><path d="[^"]+" fill-rule="evenodd"><title>Jawa Timur — Klaster A<\/title><\/path><\/a>/);
  assert.match(a, /<li><span class="sampel k-a" aria-hidden="true"><\/span><span>Klaster A — potensi tinggi <span class="jumlah">\(1 provinsi\)<\/span>/);
  // Satu halaman dengan dua peta: semua id unik.
  const ids = [...(a + b).matchAll(/\sid="([^"]+)"/g)].map((m) => m[1]);
  assert.equal(new Set(ids).size, ids.length);
});

test('svgPeta: huruf hanya pada provinsi besar, escape teks, peta lokasi', () => {
  const geo = fixture('geo-uji.json');
  const isi = { besar: { kelas: 'k-b', huruf: 'B', label: 'Klaster B', info: 'info <i>"x"</i>' }, kecil: { kelas: 'k-a', huruf: 'A', label: 'Klaster A' } };
  const html = svgPeta(geo, isi, { id: 'g' });
  tanpaGayaSebaris(html, 'geo-uji');
  // Huruf: "besar" (60 × 40 px) ya, "kecil" (20 × 10 px) tidak.
  assert.match(html, /<g class="huruf" text-anchor="middle" aria-hidden="true"><text x="40" y="30" dy=".35em" class="k-b">B<\/text><\/g>/);
  assert.doesNotMatch(html, />A<\/text>/);
  // Provinsi tanpa isi → tanpa data + arsir.
  assert.match(html, /class="prov k-na" data-nama="Kosong" data-info="Tanpa data" aria-label="Kosong: Tanpa data"><path d="[^"]+" fill-rule="evenodd" fill="url\(#g-arsir\)">/);
  // Escape: nama, info, dan atribusi dari data.
  assert.ok(html.includes(`data-nama="${esc('Besar <b>"&\'')}"`));
  assert.ok(html.includes('data-info="info &lt;i&gt;&quot;x&quot;&lt;/i&gt;"'));
  assert.ok(html.includes('Atribusi &lt;uji&gt; &amp; &quot;kutip&quot;'));
  assert.doesNotMatch(html, /<b>|<i>|<uji>/);
  // Peta lokasi: viewBox minimal 160 × 100 di dalam peta, hanya provinsi beririsan, sorot/redup, tanpa pola & huruf.
  const lok = svgPeta(geo, {}, { id: 'lok', lokasi: 'besar', judul: 'Letak' });
  tanpaGayaSebaris(lok, 'lokasi');
  assert.match(lok, /viewBox="0 0 160 100"/);
  assert.match(lok, /class="prov sorot"[^>]*aria-current="page"/);
  assert.equal((lok.match(/class="prov redup"/g) || []).length, 2);
  assert.doesNotMatch(lok, /data-nama="Jauh"/);
  assert.doesNotMatch(lok, /<pattern|<g class="huruf"/);
  assert.match(lok, /class="peta peta-lokasi"/);
  assert.throws(() => svgPeta(geo, {}, { id: 'x', lokasi: 'tidak-ada' }), /tidak ada/);
});

test('peta.css: warna persis tabel §4 (terang & gelap), selektor gelap sama dengan app.css, garis batas & fokus', () => {
  const css = fs.readFileSync(path.join(ROOT, 'src', 'assets', 'css', 'peta.css'), 'utf8');
  const app = fs.readFileSync(path.join(ROOT, 'src', 'assets', 'css', 'app.css'), 'utf8');
  const blok = (teks, re) => { const m = re.exec(teks); assert.ok(m, `blok ${re}`); return m[1]; };
  const token = (b) => Object.fromEntries([...b.matchAll(/(--peta-[a-z-]+)\s*:\s*(#[0-9a-f]{3,8})/gi)].map((m) => [m[1], m[2].toLowerCase()]));
  const GELAP = /@media \(prefers-color-scheme: dark\)\s*\{\s*:root\s*\{([^}]*)\}/;
  assert.ok(GELAP.test(app), 'app.css memakai @media (prefers-color-scheme: dark) { :root { … } }');
  const terang = token(blok(css, /^:root\s*\{([^}]*)\}/m));
  const gelap = token(blok(css, GELAP));
  const TABEL = { // §4: [terang, gelap]
    '--peta-a': ['#1d5c30', '#a6dcaf'], '--peta-b': ['#3f8f52', '#5fae70'], '--peta-c': ['#86c08f', '#2f6e40'],
    '--peta-ks-tinggi': ['#5e3a20', '#e3c3a0'], '--peta-ks-sedang': ['#93633d', '#b0845b'], '--peta-ks-rendah': ['#c49a72', '#7a5233'],
    '--peta-na-isi': ['#ebe7da', '#223027'], '--peta-na-garis': ['#b9b3a1', '#3a4a3f']
  };
  for (const [t, [a, b]] of Object.entries(TABEL)) {
    assert.equal(terang[t], a, `${t} terang`);
    assert.equal(gelap[t], b, `${t} gelap`);
  }
  for (const [kelas, t] of [['k-a', 'a'], ['k-b', 'b'], ['k-c', 'c'], ['ks-tinggi', 'ks-tinggi'], ['ks-sedang', 'ks-sedang'], ['ks-rendah', 'ks-rendah']]) {
    assert.match(css, new RegExp(`\\.peta \\.prov\\.${kelas} path \\{ fill: var\\(--peta-${t}\\); \\}`), `isian ${kelas}`);
    assert.match(css, new RegExp(`\\.sampel\\.${kelas} \\{ background: var\\(--peta-${t}\\); \\}`), `sampel ${kelas}`);
  }
  assert.match(css, /\.peta \.arsir-isi \{ fill: var\(--peta-na-isi\); \}/);
  assert.match(css, /\.peta \.arsir-garis \{ stroke: var\(--peta-na-garis\);/);
  assert.match(css, /\.peta \.prov path \{ stroke: var\(--c-surface\); stroke-width: \.6px;/, 'garis batas = permukaan 0,6');
  assert.match(css, /\.peta \.prov:hover path, \.peta \.prov:focus-visible path \{ stroke: var\(--c-text\); stroke-width: 1\.5px; \}/, 'hover/fokus 1,5');
  assert.match(css, /\.peta \.prov:focus-visible \{ outline: 3px solid var\(--c-focus\);/, 'outline fokus');
  assert.match(css, /\.peta \.prov\.sorot path \{ fill: var\(--c-primary\); \}/);
  assert.match(css, /\.peta \.prov\.redup path \{ fill: var\(--c-surface-3\); \}/);
  assert.doesNotMatch(css, /\.peta \.prov\.k-na path \{[^}]*fill/, 'k-na tidak boleh menimpa atribut fill="url(#…)"');
});

test('kotakLokasi: diperlebar 25%, minimal 160 × 100, digeser ke dalam peta', () => {
  assert.deepEqual(kotakLokasi([100, 100, 300, 200], 1000, 379), [75, 87.5, 250, 125]);
  assert.deepEqual(kotakLokasi([500, 100, 510, 110], 1000, 379), [425, 55, 160, 100]);
  assert.deepEqual(kotakLokasi([0, 0, 10, 10], 1000, 379), [0, 0, 160, 100]);
  assert.deepEqual(kotakLokasi([990, 370, 1000, 379], 1000, 379), [840, 279, 160, 100]);
});

// ---------------------------------------------------------------- integrasi: loadPeta → halaman, JSON, dataset
const SEMENTARA = [];
after(() => { for (const d of SEMENTARA) fs.rmSync(d, { recursive: true, force: true }); });

/** Akar sementara berisi data siap pakai asli + fixture lahan (opsional). */
/**
 * Akar sementara berisi data siap pakai + fixture lahan. `konf` menimpa kunci _konfigurasi.json asli
 * (nilai undefined = kunci dihapus), untuk menguji teks halaman pada varian metode.
 */
function akarUji({ lahan = true, konf = null } = {}) {
  const akar = fs.mkdtempSync(path.join(os.tmpdir(), 'serum78-peta-uji-'));
  SEMENTARA.push(akar);
  const salin = (rel, dari = path.join(ROOT, 'src', 'data', ...rel.split('/'))) => {
    const ke = path.join(akar, 'src', 'data', ...rel.split('/'));
    fs.mkdirSync(path.dirname(ke), { recursive: true });
    fs.copyFileSync(dari, ke);
  };
  for (const rel of ['wilayah/provinsi.json', 'wilayah/kabupaten.json', 'peta/indonesia-provinsi.json', 'peta/indonesia-provinsi-ringan.json', 'potensi/_konfigurasi.json']) salin(rel);
  if (konf) {
    const kf = path.join(akar, 'src', 'data', 'potensi', '_konfigurasi.json');
    const isi = { ...bacaJson(kf), ...konf };
    for (const [k, v] of Object.entries(konf)) if (v === undefined) delete isi[k];
    fs.writeFileSync(kf, JSON.stringify(isi));
  }
  if (lahan) salin('potensi/lahan-provinsi.json', path.join(FIX, 'lahan-provinsi-uji.json'));
  return akar;
}

function dataUji(bawang = fixture('bawang-merah-provinsi-uji.json')) {
  const tanah = {};
  for (const s of ['aluvial', 'andosol', 'latosol', 'regosol', 'podsolik-merah-kuning', 'organosol']) tanah[s] = { slug: s, nama: s.charAt(0).toUpperCase() + s.slice(1), halaman: `/tanah/${s}/` };
  return {
    statistik: { 'padi-provinsi-2025': asli('statistik', 'padi-provinsi-2025.json'), 'bawang-merah-provinsi': bawang },
    // Berkas aturan asli: loadPeta memeriksa kelengkapannya dengan periksaAturan() (fixture 2 baris akan ditolak).
    kriteria: { 'status-kesuburan-ppt': asli('kriteria', 'status-kesuburan-ppt.json') },
    tanah,
    komoditas: { 'padi-sawah': { slug: 'padi-sawah', nama: 'Padi sawah' }, 'bawang-merah': { slug: 'bawang-merah', nama: 'Bawang merah' } }
  };
}

function bangun(akar, data) {
  const report = { errors: [], warnings: [] };
  const ctx = {
    site: bacaJson(path.join(ROOT, 'src', 'site.json')), sections: [], buildDate: '2026-11-19', buildDateLabel: '19 November 2026',
    assetVersion: 'uji', data, forceNoindex: false,
    pageUrls: new Set(['/', '/tanah/uji-tanah/', '/kalkulator/kebutuhan-tanam/', '/pangan/padi/', '/tanah/aluvial/', '/tanah/andosol/', '/data/padi-provinsi-2025/'])
  };
  data.peta = loadPeta(akar, report, data);
  const urls = petaUrls(ctx);
  for (const u of urls) ctx.pageUrls.add(u);
  const datasets = petaDatasets(ctx);
  for (const d of datasets) ctx.pageUrls.add(`/data/${d.slug}/`);
  const keluaran = new Map();
  const api = {
    put: (p, c) => keluaran.set(p, c), searchIndex: [], sitemap: [], report, allLinks: [], pages: [], articles: [], datasets,
    sectionPages: () => [], pageListHtml: () => '', HAS_CALC_CSS: false, HAS_PETA_CSS: true, HAS_PETA_JS: true,
    sourcesHtml: (s) => (s && s.length ? `<section class="sources" id="sumber"><h2 id="sumber-judul">Sumber &amp; rujukan</h2><ol>${s.map((x) => `<li>${esc(x.title)}</li>`).join('')}</ol></section>` : '')
  };
  renderPeta(ctx, api);
  return { report, ctx, urls, datasets, keluaran, api };
}

/** Pemeriksaan HTML halaman: CSP, id unik, rujukan id (pola, aria, jangkar) yang ada; opsional aset peta dimuat. */
function periksaHalaman(html, where, { aset = true } = {}) {
  tanpaGayaSebaris(html, where);
  for (const m of html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi)) {
    if (/type="application\/ld\+json"/.test(m[1])) continue;
    assert.match(m[1], /\bsrc="/, `${where}: skrip sebaris`);
    assert.equal(m[2].trim(), '', `${where}: skrip berisi kode`);
  }
  const ids = [...html.matchAll(/\sid="([^"]+)"/g)].map((m) => m[1]);
  const ganda = ids.filter((x, i) => ids.indexOf(x) !== i);
  assert.deepEqual(ganda, [], `${where}: id ganda`);
  const ada = new Set(ids);
  for (const m of html.matchAll(/url\(#([^)]+)\)/g)) assert.ok(ada.has(m[1]), `${where}: pola #${m[1]} tidak ada`);
  for (const m of html.matchAll(/aria-(?:labelledby|describedby)="([^"]+)"/g)) for (const id of m[1].split(/\s+/)) assert.ok(ada.has(id), `${where}: id ${id} tidak ada`);
  for (const m of html.matchAll(/href="#([^"]+)"/g)) assert.ok(ada.has(m[1]), `${where}: jangkar #${m[1]} tidak ada`);
  if (aset) assert.ok(html.includes('/assets/css/peta.css') && html.includes('/assets/js/peta.js'), `${where}: aset peta`);
}

test('integrasi: halaman, JSON, dataset, indeks, peta situs (data lengkap kecuali cabai)', () => {
  const { report, ctx, urls, datasets, keluaran, api } = bangun(akarUji(), dataUji());
  assert.deepEqual(report.errors, []);
  assert.ok(report.warnings.some((w) => w.includes('cabai-besar-provinsi.json belum ada')));
  assert.ok(report.warnings.some((w) => w.includes('cabai-rawit-provinsi.json belum ada')));
  const P = ctx.data.peta;
  assert.deepEqual(P.komoditas.map((k) => k.slug), ['padi', 'bawang-merah']);
  assert.equal(P.petaKomoditasSitus['padi-sawah'], '/peta-potensi/padi/');

  // URL: induk, komoditas berdata, kesuburan, metode, 38 provinsi — tanpa cabai.
  assert.equal(urls.length, 1 + 2 + 1 + 1 + 38);
  assert.ok(urls.includes('/peta-potensi/kesuburan-tanah/'));
  assert.ok(!urls.includes('/peta-potensi/cabai-merah/'));
  for (const u of urls) {
    const html = keluaran.get(`${u.slice(1)}index.html`);
    assert.ok(html, `halaman ${u} tidak dibuat`);
    periksaHalaman(html, u);
    assert.match(html, /<nav class="breadcrumb"/, `${u}: remah roti`);
    assert.match(html, /"@type":"BreadcrumbList"/, `${u}: JSON-LD BreadcrumbList`);
    assert.match(html, /class="disclaimer"/, `${u}: penafian`);
    assert.match(html, /geoBoundaries/, `${u}: atribusi peta`);
    assert.match(html, /<a href="\/peta-potensi\/" aria-current="page">/, `${u}: menu aktif "peta"`);
  }
  for (const u of ['/peta-potensi/padi/', '/peta-potensi/bawang-merah/', '/peta-potensi/kesuburan-tanah/']) {
    assert.match(keluaran.get(`${u.slice(1)}index.html`), /"@type":"Dataset"[^<]*"spatialCoverage":"Indonesia"/, `${u}: Dataset`);
  }
  // Halaman induk: 2 peta komoditas + 1 peta kesuburan kecil, tabel 38 provinsi, widget pendataan.
  const induk = keluaran.get('peta-potensi/index.html');
  assert.equal((induk.match(/<figure class="peta peta-kecil">/g) || []).length, 3);
  assert.equal((induk.match(/<tr><th scope="row"><a href="\/peta-potensi\/provinsi\//g) || []).length, 38);
  assert.match(induk, /<div class="petani-ringkas" data-src="\/api\/petani\/ringkas">/);
  assert.match(induk, /Peta cabai besar \(cabai merah\) dan cabai rawit menyusul/);
  // Judul grup pulau berlaku untuk baris pulau itu saja: satu <tbody> per pulau + scope="rowgroup" (bukan "colgroup").
  assert.doesNotMatch(induk, /scope="colgroup"/);
  assert.equal((induk.match(/<tbody><tr class="baris-grup"><th scope="rowgroup"/g) || []).length, P.pulau.length);
  // Legenda kesuburan tanpa kurung ganda: "Kesuburan tinggi — T (n provinsi)".
  assert.match(induk, /<span>Kesuburan tinggi — T <span class="jumlah">\(\d+ provinsi\)<\/span>/);
  assert.doesNotMatch(induk, /\) <span class="jumlah">/);
  // Halaman komoditas: peta detail, tabel 38 baris, grafik 10 provinsi, tautan dataset & kalkulator.
  const padi = keluaran.get('peta-potensi/padi/index.html');
  assert.equal((padi.match(/class="prov k-[abc]"/g) || []).length + (padi.match(/class="prov k-na"/g) || []).length, 38);
  assert.match(padi, /<figure class="chart"/);
  assert.match(padi, /href="\/data\/padi-provinsi-2025\/"/);
  assert.match(padi, /href="\/kalkulator\/kebutuhan-tanam\/\?k=padi-sawah"/);
  assert.match(padi, /href="\/pangan\/padi\/"/);
  // Metode: konversi satuan produktivitas dibaca dari konfigurasi (padi ku/ha GKG × 0,1), komoditas berfaktor 1 tidak disebut.
  const metode = keluaran.get('peta-potensi/metode/index.html');
  assert.match(metode, /dalam t\/ha \(padi: ku\/ha GKG × 0,1\); bila kosong/);
  assert.doesNotMatch(metode, /bawang merah: t\/ha ×/);
  // Escape teks data di halaman kesuburan & provinsi.
  const kes = keluaran.get('peta-potensi/kesuburan-tanah/index.html');
  assert.match(kes, /class="prov ks-(tinggi|sedang|rendah)"/);
  const aceh = keluaran.get('peta-potensi/provinsi/aceh/index.html');
  assert.ok(aceh.includes('Uji escape &lt;b&gt;tebal&lt;/b&gt; &amp; &quot;kutip&quot;'));
  assert.doesNotMatch(aceh, /<b>tebal<\/b>/);
  assert.match(aceh, /<div class="petani-ringkas" data-src="\/api\/petani\/ringkas" data-provinsi="aceh">/);
  assert.match(aceh, /class="peta peta-lokasi"/);
  assert.match(aceh, /Daftar 23 kabupaten\/kota/);

  // JSON §6.
  const wil = JSON.parse(keluaran.get('data/wilayah.json'));
  assert.equal(wil.provinsi.length, 38);
  assert.equal(wil.kabupaten.length, 514);
  assert.deepEqual(Object.keys(wil.provinsi[0]).sort(), ['ibukota', 'kode_bps', 'kode_kemendagri', 'nama', 'pulau', 'slug']);
  assert.deepEqual(Object.keys(wil.kabupaten[0]).sort(), ['jenis', 'kode', 'nama', 'provinsi']);
  const pot = JSON.parse(keluaran.get('data/potensi.json'));
  assert.equal(pot.versi, '2026-11-19');
  assert.deepEqual(pot.bobot, { produktivitas: 0.45, kesuburan: 0.3, skala_produksi: 0.25 });
  assert.equal(pot.ambang_pangsa_minimum_persen, 0.05);
  assert.equal(pot.transformasi_produktivitas, 'log10');
  assert.equal(pot.batas_nilai_baku, 2);
  assert.match(metode, /z lalu dipotong pada −2 … \+2/);
  assert.match(metode, /z\(log₁₀ P\)/);
  assert.match(metode, /<h2 id="m-kepekaan">Kepekaan hasil<\/h2>/);
  assert.match(metode, /<h2 id="m-mutu">Pemeriksaan mutu data<\/h2>/);
  assert.match(metode, /Pemotongan dilakukan sesudah rata-rata dan simpangan baku dihitung/);
  assert.doesNotMatch(metode, /celah alami|dua cara baku|winsorisasi\)/);
  assert.equal(pot.kepekaan.varian, 21);
  assert.deepEqual(pot.kepekaan.batas_diuji, [1.75, 2, 2.25]);
  assert.equal(pot.komoditas.find((k) => k.slug === 'bawang-merah').periode_produktivitas, '2023–2025');
  assert.match(keluaran.get('peta-potensi/bawang-merah/index.html'), /t\/ha, 2023–2025/);
  assert.match(metode, /Handbook on Constructing Composite Indicators/);
  assert.match(padi, /z\(log₁₀ produktivitas\)/);
  assert.deepEqual(pot.komoditas.map((k) => [k.slug, k.halaman, k.tahun]), [['padi', '/peta-potensi/padi/', 2025], ['bawang-merah', '/peta-potensi/bawang-merah/', 2025]]);
  assert.deepEqual(pot.komoditas[0].komoditas_situs, ['padi-sawah', 'padi-gogo']);
  assert.equal(Object.keys(pot.provinsi).length, 38);
  for (const [slug, p] of Object.entries(pot.provinsi)) {
    assert.ok(['tinggi', 'sedang', 'rendah'].includes(p.kesuburan), slug);
    for (const k of ['padi', 'bawang-merah']) {
      assert.ok(['A', 'B', 'C', null].includes(p.klaster[k]), `${slug} ${k}`);
      assert.ok(['dinilai', 'kecil', 'tidak-berproduksi', 'tanpa-data'].includes(p.status[k]), `${slug} ${k}`);
      assert.equal(p.skor[k] === null, p.status[k] !== 'dinilai');
      assert.equal(p.peringkat[k] === null, p.status[k] !== 'dinilai');
    }
  }
  // Alias di fixture bawang merah tercocokkan; DKI produksi 0; Papua Pegunungan null; provinsi tak tercantum tanpa data.
  assert.equal(pot.provinsi['di-yogyakarta'].status['bawang-merah'], 'dinilai');
  assert.equal(pot.provinsi['kepulauan-bangka-belitung'].status['bawang-merah'], 'kecil');
  assert.equal(pot.provinsi['kepulauan-riau'].klaster['bawang-merah'], 'C');
  assert.equal(pot.provinsi['dki-jakarta'].status['bawang-merah'], 'tidak-berproduksi');
  assert.equal(pot.provinsi['papua-pegunungan'].status['bawang-merah'], 'tanpa-data');
  assert.equal(pot.provinsi.aceh.status['bawang-merah'], 'tanpa-data');
  const geo = JSON.parse(keluaran.get('data/peta-provinsi.json'));
  assert.equal(geo.provinsi.length, 38);
  assert.ok(geo.atribusi && geo.proyeksi && geo.lebar === 1000);
  assert.deepEqual(Object.keys(geo.provinsi[0]).sort(), ['bbox', 'd', 'nama', 'slug', 'titik_label']);
  assert.equal(JSON.parse(keluaran.get('data/status-kesuburan-ppt.json')).aturan.length, asli('kriteria', 'status-kesuburan-ppt.json').aturan.length);

  // Dataset turunan: kolom ↔ baris konsisten.
  assert.deepEqual(datasets.map((d) => [d.slug, d.kategori]), [['klaster-potensi-provinsi', 'lahan'], ['kondisi-tanah-provinsi', 'tanah'], ['kabupaten-kota-indonesia', 'lahan']]);
  for (const d of datasets) {
    const ids = new Set(d.kolom.map((c) => c.id));
    assert.ok(d.judul && d.deskripsi && d.sumber && d.sumber.nama, d.slug);
    for (const b of d.baris) for (const k of Object.keys(b)) assert.ok(ids.has(k), `${d.slug}: kolom ${k}`);
  }
  assert.deepEqual(datasets[0].kolom.map((c) => c.id), ['provinsi', 'pulau', 'kesuburan', 'klaster_padi', 'skor_padi', 'catatan_padi', 'klaster_bawang_merah', 'skor_bawang_merah', 'catatan_bawang_merah']);
  assert.equal(datasets[2].baris.length, 514);

  // Indeks pencarian, sitemap, tautan internal tercatat.
  assert.equal(api.searchIndex.length, urls.length);
  assert.ok(api.searchIndex.every((e) => e.u && e.t && e.s && e.c === 'Peta Potensi'));
  assert.deepEqual(api.sitemap.map((s) => s.loc).sort(), [...urls].sort());
  assert.ok(api.allLinks.length > 0 && api.allLinks.every((l) => l.from.startsWith('peta:') && l.href.startsWith('/')));
  const bolehTanpaHalaman = (h) => /^\/(aplikasi|api)\//.test(h) || /^\/data\/[a-z0-9-]+\.json$/.test(h);
  for (const l of api.allLinks) {
    const bersih = l.href.split('#')[0].split('?')[0];
    assert.ok(ctx.pageUrls.has(bersih) || bolehTanpaHalaman(bersih), `${l.from}: tautan ${l.href}`);
  }

  // Beranda & peta situs.
  const beranda = petaHomeSection(ctx);
  periksaHalaman(beranda, 'beranda', { aset: false }); // build.mjs memuat aset peta di beranda bila ada class="peta…"
  assert.match(beranda, /class="peta peta-kecil"/);
  assert.match(beranda, /href="\/aplikasi\/petani\/baru"/);
  assert.match(beranda, /Buka peta potensi/);
  assert.match(beranda, /Daftarkan petani &amp; lahan/);
  const situs = petaSitemapHtml(ctx);
  for (const u of urls) assert.ok(situs.includes(`href="${u}"`), `peta situs: ${u}`);
});

test('integrasi: tanpa lahan-provinsi.json → peringatan, skor kesuburan 2, halaman kesuburan noindex', () => {
  const { report, ctx, urls, keluaran, datasets, api } = bangun(akarUji({ lahan: false }), dataUji());
  assert.deepEqual(report.errors, []);
  assert.ok(report.warnings.some((w) => w.includes('lahan-provinsi.json belum ada')));
  assert.ok(!report.warnings.some((w) => w.includes('kesuburan tanah belum ada untuk')), 'tidak ada peringatan kesuburan per komoditas');
  // Halaman tetap ada (tautan dari kalkulator tidak putus) tetapi noindex, di luar sitemap/indeks, tanpa peta.
  assert.ok(urls.includes('/peta-potensi/kesuburan-tanah/'));
  const kes = keluaran.get('peta-potensi/kesuburan-tanah/index.html');
  periksaHalaman(kes, 'kesuburan (kosong)');
  assert.match(kes, /<meta name="robots" content="noindex, follow">/);
  assert.doesNotMatch(kes, /<figure class="peta/);
  assert.ok(!api.sitemap.some((s) => s.loc === '/peta-potensi/kesuburan-tanah/'));
  assert.ok(!api.searchIndex.some((s) => s.u === '/peta-potensi/kesuburan-tanah/'));
  assert.ok(!petaSitemapHtml(ctx).includes('/peta-potensi/kesuburan-tanah/'));
  const P = ctx.data.peta;
  for (const k of P.komoditas) for (const h of Object.values(k.hasil)) if (h.z) assert.equal(h.z.kesuburan, 0);
  const pot = JSON.parse(keluaran.get('data/potensi.json'));
  assert.ok(Object.values(pot.provinsi).every((p) => p.kesuburan === null));
  assert.ok(!datasets.some((d) => d.slug === 'kondisi-tanah-provinsi'));
  assert.equal((keluaran.get('peta-potensi/index.html').match(/<figure class="peta peta-kecil">/g) || []).length, 2);
});

test('integrasi: nama provinsi tak dikenal di dataset → galat, komoditas dilewati', () => {
  const bawang = fixture('bawang-merah-provinsi-uji.json');
  bawang.baris = [...bawang.baris, { provinsi: 'Provinsi Antah', luas_panen: 1, produksi: 1, produktivitas: 1, produksi_sebelumnya: 1 }];
  const { report, ctx } = bangun(akarUji(), dataUji(bawang));
  assert.equal(report.errors.length, 1);
  assert.match(report.errors[0], /bawang-merah-provinsi.*tidak dikenal: "Provinsi Antah"/);
  assert.deepEqual(ctx.data.peta.komoditas.map((k) => k.slug), ['padi']);
});

test('integrasi: teks metode mengikuti varian konfigurasi (batas pecahan, log saja, batas saja, tanpa keduanya)', () => {
  const varian = [
    { nama: 'batas 1,5', konf: { batas_nilai_baku: 1.5 }, batas: '1,5', log: true },
    { nama: 'log saja', konf: { batas_nilai_baku: null }, batas: null, log: true },
    { nama: 'batas saja', konf: { transformasi_produktivitas: 'linear' }, batas: '2', log: false },
    { nama: 'tanpa keduanya', konf: { transformasi_produktivitas: undefined, batas_nilai_baku: undefined }, batas: null, log: false }
  ];
  for (const v of varian) {
    const { report, keluaran, datasets } = bangun(akarUji({ konf: v.konf }), dataUji());
    assert.deepEqual(report.errors, [], v.nama);
    const metode = keluaran.get('peta-potensi/metode/index.html');
    const bm = keluaran.get('peta-potensi/bawang-merah/index.html');
    const pot = JSON.parse(keluaran.get('data/potensi.json'));
    const catatan = datasets.find((d) => d.slug === 'klaster-potensi-provinsi').catatan;
    assert.equal(pot.transformasi_produktivitas, v.log ? 'log10' : 'linear', v.nama);
    assert.equal(pot.batas_nilai_baku, v.batas ? Number(v.batas.replace(',', '.')) : null, v.nama);
    if (v.batas) {
      const b = v.batas.replace('+', '\\+');
      assert.match(metode, new RegExp(`z lalu dipotong pada −${b} … \\+${b}`), v.nama);
      assert.match(bm, new RegExp(`tiap z dipotong pada ±${b};`), v.nama);
      assert.match(bm, new RegExp(`lalu dipotong pada −${b} … \\+${b} agar`), v.nama);
      assert.match(catatan, new RegExp(`tiap z dipotong pada ±${b} sesudah`), v.nama);
      assert.match(metode, new RegExp(`dipotong pada ±${b}; ${v.log ? 'keduanya cara yang lazim' : 'cara ini lazim'}`), v.nama);
      assert.match(metode, new RegExp(`ambang ±${b} adalah pilihan kami`), v.nama);
    } else {
      assert.doesNotMatch(metode, /dipotong pada/, v.nama);
      assert.doesNotMatch(bm, /dipotong pada/, v.nama);
    }
    // Bagian "Kepekaan hasil" memang menyebut batas b ± 0,25 (mis. ±1,25, ±1,5, ±1,75); di luar itu tidak boleh ada sisa "±2".
    const tanpaKepekaan = metode.replace(/<section class="peta-bagian" aria-labelledby="m-kepekaan">[\s\S]*?<\/section>/, '');
    if (v.batas && v.batas !== '2') assert.doesNotMatch(tanpaKepekaan + bm + catatan, /±2(?![,\d])/, `${v.nama}: tidak ada sisa "±2"`);
    if (v.batas === '1,5') assert.match(metode, /7 set bobot \([^)]*\) × 3 batas nilai baku \(±1,25, ±1,5, atau ±1,75\)\./, v.nama);
    assert.equal(/z\(log₁₀ P\)/.test(metode), v.log, v.nama);
    assert.equal(/<strong>Pencilan\.<\/strong>/.test(metode), v.log || Boolean(v.batas), v.nama);
    if (v.log && !v.batas) assert.match(metode, /produktivitas dipakai dalam bentuk logaritma; cara ini lazim/, v.nama);
    // Kepekaan & rujukan OECD selalu ada (uji kepekaan berjalan pada semua varian Jenks).
    assert.match(metode, /Handbook on Constructing Composite Indicators/, v.nama);
    assert.equal(pot.kepekaan.varian, v.batas ? 21 : 7, v.nama);
  }
});

test('integrasi: contoh pencilan menyebut "satu-satunya Klaster A" hanya bila nilai baku biasa memang begitu', () => {
  // Fixture apa adanya: nilai baku biasa memberi dua provinsi Klaster A → kalimat umum.
  const biasa = bangun(akarUji(), dataUji()).keluaran.get('peta-potensi/metode/index.html');
  assert.doesNotMatch(biasa, /satu-satunya/);
  assert.match(biasa, /Dengan nilai baku biasa, angka yang sangat tinggi bisa mengangkat skor provinsinya/);
  // Produksi Bali ×6 di ketiga tahun: nilai baku biasa (dan log saja) → Bali satu-satunya A; batas ±2 → Jawa Tengah ikut A.
  const bawang = fixture('bawang-merah-provinsi-uji.json');
  const bali = bawang.baris.find((b) => b.provinsi === 'Bali');
  for (const k of ['produksi', 'produksi_sebelumnya', 'produksi_2023']) bali[k] *= 6;
  bali.produktivitas = Math.round((bali.produksi / bali.luas_panen) * 100) / 100;
  const { ctx, keluaran } = bangun(akarUji(), dataUji(bawang));
  const k = ctx.data.peta.komoditas.find((x) => x.slug === 'bawang-merah');
  assert.deepEqual(k.biasa.A, ['bali']);
  const metode = keluaran.get('peta-potensi/metode/index.html');
  assert.match(metode, /misalnya bawang merah di Bali [\d,]+ t\/ha \(2023–2025\), [\d,]+ kali produktivitas nasional/);
  assert.match(metode, /Dengan nilai baku biasa, Bali menjadi satu-satunya provinsi Klaster A bawang merah, sedangkan Jawa Tengah \([\d,]+% produksi nasional\) hanya masuk Klaster [BC]\./);
  assert.match(metode, /Dengan cara ini Jawa Tengah ikut masuk Klaster A bawang merah bersama Bali\./);
  // Bagian Kepekaan hasil: titik balik ditulis dengan angka yang dihitung, bukan "jauh lebih longgar".
  assert.doesNotMatch(metode, /jauh lebih longgar/);
  assert.match(metode, new RegExp(`Batas tidak dilonggarkan melewati ±2,25: pada ±${String(k.batasBalik).replace('.', ',')} — `));
  // Halaman komoditas menyebut provinsi yang bergantung pada pemotongan nilai baku.
  assert.match(keluaran.get('peta-potensi/bawang-merah/index.html'), /Klaster A Jawa Tengah bergantung pada pemotongan nilai baku ini: dengan batas ±[\d,]+ atau lebih longgar, Bali kembali menjadi satu-satunya Klaster A bawang merah\./);
  // Titik balik: batas terkecil yang mengembalikan "Bali saja" — dan memang begitu bila dihitung ulang.
  assert.ok(k.batasBalik > 2, `batasBalik ${k.batasBalik}`);
  assert.match(metode, new RegExp(`batas ±${String(k.batasBalik).replace('.', ',')} atau lebih longgar kembali membuat Bali satu-satunya Klaster A bawang merah`));
  const A = (r) => Object.keys(r.hasil).filter((s) => r.hasil[s].klaster === 'A' && r.hasil[s].status === 'dinilai');
  assert.deepEqual(A(hitungKlaster(k.ds.baris, ctx.data.peta.kesuburan, { ...k.konfHitung, batas_nilai_baku: k.batasBalik })), ['bali']);
  assert.ok(A(hitungKlaster(k.ds.baris, ctx.data.peta.kesuburan, { ...k.konfHitung, batas_nilai_baku: Math.round((k.batasBalik - 0.05) * 100) / 100 })).length > 1);
});

test('integrasi: skor tabel komoditas 3 desimal, sama persis dengan batas kelas yang ditulis', () => {
  const { ctx, keluaran } = bangun(akarUji(), dataUji());
  for (const k of ctx.data.peta.komoditas.filter((x) => x.metode === 'jenks' && x.batas && x.batas.length === 4)) {
    const html = keluaran.get(`${k.url.slice(1)}index.html`);
    // Provinsi teratas Klaster B (skornya = batas B/A) tampil dengan string yang sama seperti di kalimat batas.
    const B = Object.keys(k.hasil).filter((s) => k.hasil[s].klaster === 'B' && k.hasil[s].status === 'dinilai').sort((a, b) => k.hasil[b].skor - k.hasil[a].skor)[0];
    const fmt3 = (v) => `${v > 0 ? '+' : v < 0 ? '−' : ''}${Math.abs(v).toFixed(3).replace('.', ',')}`;
    assert.ok(html.includes(`Klaster A bila skor &gt; ${fmt3(k.batas[2])}`), `${k.slug}: kalimat batas`);
    if (B) assert.ok(html.includes(`<td class="num">${fmt3(k.hasil[B].skor)}</td>`), `${k.slug}: skor ${B} 3 desimal`);
  }
});

test('petaAfterArticle: artikel budidaya komoditas terpetakan menautkan peta potensinya; artikel lain tidak', () => {
  const { ctx } = bangun(akarUji(), dataUji());
  ctx.data.komoditas = { 'padi-sawah': { slug: 'padi-sawah', nama: 'Padi sawah', halaman: '/pangan/padi/' }, 'bawang-merah': { slug: 'bawang-merah', nama: 'Bawang merah', halaman: '/hortikultura/bawang-merah/' } };
  const padi = petaAfterArticle(ctx, { url: '/pangan/padi/' }, '<p>isi</p>');
  assert.match(padi, /href="\/peta-potensi\/padi\/"/);
  assert.match(padi, /Provinsi mana yang paling berpotensi untuk padi\?/);
  periksaHalaman(padi, 'callout padi', { aset: false });
  assert.match(petaAfterArticle(ctx, { url: '/hortikultura/bawang-merah/' }), /href="\/peta-potensi\/bawang-merah\/"/);
  assert.equal(petaAfterArticle(ctx, { url: '/pangan/jagung/' }), '');
  // Artikel yang sudah menautkan peta tidak diberi callout ganda.
  assert.equal(petaAfterArticle(ctx, { url: '/pangan/padi/' }, '<a href="/peta-potensi/padi/">peta</a>'), '');
});

test('integrasi: konfigurasi & kolom metode yang tidak sah → galat yang jelas', () => {
  const salah = bangun(akarUji({ konf: { kepekaan: { langkah_bobot: -1, x: 1 }, mutu_data: { rasio_tinggi: 'dua' } } }), dataUji()).report;
  assert.ok(salah.errors.some((e) => /kepekaan\.langkah_bobot harus angka > 0/.test(e)));
  assert.ok(salah.errors.some((e) => /kepekaan\.x tidak dikenal/.test(e)));
  assert.ok(salah.errors.some((e) => /mutu_data\.rasio_tinggi harus angka > 0/.test(e)));
  assert.ok(bangun(akarUji({ konf: { transformasi_produktivitas: 'ln' } }), dataUji()).report.errors.some((e) => /transformasi_produktivitas harus "linear" atau "log10"/.test(e)));
  assert.ok(bangun(akarUji({ konf: { batas_nilai_baku: '2' } }), dataUji()).report.errors.some((e) => /batas_nilai_baku harus angka > 0 atau null/.test(e)));
  // Kolom produktivitas gabungan tidak ada di dataset → galat, komoditas dilewati.
  const bawang = fixture('bawang-merah-provinsi-uji.json');
  bawang.kolom = bawang.kolom.filter((c) => c.id !== 'produksi_2023');
  const { report, ctx } = bangun(akarUji(), dataUji(bawang));
  assert.ok(report.errors.some((e) => /kolom produksi_2023 \(dipakai peta potensi bawang-merah\) tidak ada/.test(e)));
  assert.ok(!ctx.data.peta.komoditas.some((k) => k.slug === 'bawang-merah'));
});

test('integrasi: data inti tidak ada → null dan galat; modul lain aman', () => {
  const akar = fs.mkdtempSync(path.join(os.tmpdir(), 'serum78-peta-kosong-'));
  SEMENTARA.push(akar);
  const report = { errors: [], warnings: [] };
  const ctx = { data: { statistik: {}, kriteria: {}, tanah: {} } };
  ctx.data.peta = loadPeta(akar, report, ctx.data);
  assert.equal(ctx.data.peta, null);
  assert.ok(report.errors.some((e) => e.includes('wilayah/provinsi.json')));
  assert.deepEqual(petaUrls(ctx), []);
  assert.deepEqual(petaDatasets(ctx), []);
  assert.equal(petaHomeSection(ctx), '');
  assert.equal(petaSitemapHtml(ctx), '');
  assert.doesNotThrow(() => renderPeta(ctx, { put: () => assert.fail('tidak boleh menulis') }));
});

test('beranda: fakta Klaster A menyebut semua nama bila ≤ 4, selebihnya "dan N provinsi lainnya"', () => {
  const { ctx } = bangun(akarUji(), dataUji());
  const P = ctx.data.peta;
  const k = P.komoditas.find((x) => x.slug === 'padi');
  const dinilai = P.provinsi.filter((p) => k.hasil[p.slug].status === 'dinilai').sort((a, b) => k.hasil[b.slug].skor - k.hasil[a.slug].skor);
  const setA = (n) => {
    for (const p of P.provinsi) if (k.hasil[p.slug].klaster === 'A') k.hasil[p.slug].klaster = 'B';
    dinilai.slice(0, n).forEach((p) => { k.hasil[p.slug].klaster = 'A'; });
    return dinilai.slice(0, n).map((p) => esc(p.nama));
  };
  let nama = setA(4);
  let html = petaHomeSection(ctx);
  assert.ok(html.includes(`<strong>4 provinsi</strong> masuk Klaster A padi: ${nama[0]}, ${nama[1]}, ${nama[2]}, dan ${nama[3]}.`), 'empat nama');
  assert.doesNotMatch(html, /lainnya/);
  nama = setA(6);
  html = petaHomeSection(ctx);
  assert.ok(html.includes(`<strong>6 provinsi</strong> masuk Klaster A padi: ${nama[0]}, ${nama[1]}, ${nama[2]}, dan 3 provinsi lainnya.`), 'enam nama');
  nama = setA(1);
  assert.ok(petaHomeSection(ctx).includes(`<strong>1 provinsi</strong> masuk Klaster A padi: ${nama[0]}.`), 'satu nama');
  setA(0);
  assert.ok(petaHomeSection(ctx).includes('<strong>0 provinsi</strong> masuk Klaster A padi.'), 'nol');
});

// ---------------------------------------------------------------- peta.js (fungsi yang diekspor; DOM tiruan secukupnya)
const KOSONG_PETANI = 'Belum ada data pendataan yang bisa ditampilkan.';

class ElTiruan {
  constructor(tag) { this.tagName = tag.toUpperCase(); this.anak = []; this.teks = ''; this.className = ''; this.atribut = {}; this.dataset = {}; }
  get textContent() { return this.teks + this.anak.map((a) => a.textContent).join(''); }
  set textContent(v) { this.teks = String(v); this.anak = []; }
  append(...n) { for (const x of n) this.anak.push(x); }
  replaceChildren(...n) { this.teks = ''; this.anak = []; this.append(...n); }
  setAttribute(k, v) { this.atribut[k] = String(v); }
  semua() { return [this, ...this.anak.flatMap((a) => a.semua())]; }
}

/** Jalankan muatRingkas() pada kotak tiruan dengan fetch tiruan; kembalikan kotak dan URL yang diminta. */
async function widgetUji({ src = '/api/petani/ringkas', provinsi, jawab, sebelumTunggu }) {
  const box = new ElTiruan('div');
  box.dataset = { src, ...(provinsi !== undefined ? { provinsi } : {}) };
  const asal = { punyaDoc: 'document' in globalThis, document: globalThis.document, fetch: globalThis.fetch };
  const diminta = [];
  globalThis.document = { createElement: (tag) => new ElTiruan(tag) };
  globalThis.fetch = (url, opsi) => { diminta.push(url); return jawab(url, opsi); };
  try {
    const janji = muatRingkas(box);
    if (sebelumTunggu) sebelumTunggu();
    await janji;
  } finally {
    if (asal.punyaDoc) globalThis.document = asal.document; else delete globalThis.document;
    globalThis.fetch = asal.fetch;
  }
  return { box, diminta, teks: box.textContent };
}
const jsonOk = (data) => async () => ({ ok: true, status: 200, json: async () => data });

test('peta.js teksWaktu: tanggal tidak sah tidak menjadi "Invalid Date"', () => {
  assert.equal(teksWaktu('bukan-tanggal'), '');
  assert.equal(teksWaktu(''), '');
  assert.equal(teksWaktu(null), '');
  assert.equal(teksWaktu(12345), '');
  assert.match(teksWaktu('2026-11-19T10:00:00.000Z'), /2026/);
  assert.doesNotMatch(teksWaktu('2026-11-19T10:00:00.000Z'), /Invalid/);
});

test('peta.js muatRingkas: API gagal, rusak, ok:false, atau kosong → teks "Belum ada data…"', async () => {
  const kasus = {
    'fetch melempar': async () => { throw new TypeError('jaringan'); },
    'HTTP 500': async () => ({ ok: false, status: 500, json: async () => ({}) }),
    'JSON rusak': async () => ({ ok: true, status: 200, json: async () => { throw new SyntaxError('rusak'); } }),
    'ok:false': jsonOk({ ok: false }),
    null: jsonOk(null),
    larik: jsonOk([1, 2]),
    'nasional < 3 (null)': jsonOk({ ok: true, ambang: 3, nasional: { petani: null, lahan: null, luas_ha: null, klaster: {} }, provinsi: [] })
  };
  for (const [nama, jawab] of Object.entries(kasus)) {
    const { teks } = await widgetUji({ jawab });
    assert.equal(teks, KOSONG_PETANI, nama);
  }
  const tanpaSrc = await widgetUji({ src: '', jawab: () => assert.fail('tidak boleh memanggil fetch') });
  assert.equal(tanpaSrc.teks, KOSONG_PETANI);
});

test('peta.js muatRingkas: API yang tidak menjawab dihentikan setelah 10 detik → teks kosong', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  let dibatalkan = false;
  const { teks } = await widgetUji({
    jawab: (url, opsi) => new Promise((_, tolak) => {
      assert.ok(opsi.signal, 'fetch diberi AbortSignal');
      opsi.signal.addEventListener('abort', () => { dibatalkan = true; tolak(new Error('dibatalkan')); });
    }),
    sebelumTunggu: () => { t.mock.timers.tick(9999); assert.equal(dibatalkan, false); t.mock.timers.tick(1); }
  });
  assert.ok(dibatalkan);
  assert.equal(teks, KOSONG_PETANI);
});

test('peta.js muatRingkas: data API hanya lewat textContent; tautan hanya untuk slug sah; tanggal rusak disembunyikan', async () => {
  const data = {
    ok: true, diperbarui: 'bukan-tanggal', ambang: 3,
    nasional: { petani: 128, lahan: 140, luas_ha: 96.4, klaster: { A: 51, B: 40, C: 22, tanpa: null } },
    provinsi: [
      { provinsi: 'jawa-timur', nama: 'Jawa Timur <img src=x onerror=alert(1)>', petani: 34, lahan: 37, luas_ha: 21.7, klaster: { A: 20, B: 10, C: null, tanpa: null } },
      { provinsi: 'x" onmouseover="alert(1)', nama: '<b>Jahat</b>', petani: 5, lahan: 5, luas_ha: '9;alert(1)', klaster: { A: '<i>', B: 3 } },
      null, 'teks'
    ]
  };
  const { box, teks, diminta } = await widgetUji({ jawab: jsonOk(data) });
  assert.deepEqual(diminta, ['/api/petani/ringkas']);
  const BOLEH = new Set(['DIV', 'P', 'SPAN', 'UL', 'LI', 'TABLE', 'CAPTION', 'THEAD', 'TBODY', 'TR', 'TH', 'TD', 'A']);
  for (const el of box.semua()) assert.ok(BOLEH.has(el.tagName), `elemen ${el.tagName}`);
  assert.ok(teks.includes('Jawa Timur <img src=x onerror=alert(1)>'), 'nama tampil sebagai teks');
  assert.ok(teks.includes('128') && teks.includes('96,4'), 'angka nasional (id-ID)');
  const tautan = box.semua().filter((el) => el.tagName === 'A').map((a) => a.href);
  assert.deepEqual(tautan, ['/peta-potensi/provinsi/jawa-timur/']);
  assert.ok(!box.semua().some((el) => Object.keys(el.atribut).some((k) => k.startsWith('on'))), 'tanpa atribut on*');
  assert.doesNotMatch(teks, /Invalid Date/);
  assert.match(teks, /disembunyikan untuk menjaga privasi\.$/);
});

test('peta.js muatRingkas: widget provinsi memakai ?provinsi= dan baris provinsinya; slug tidak sah diabaikan', async () => {
  const data = {
    ok: true, diperbarui: '2026-11-19T10:00:00.000Z', ambang: 3,
    nasional: { petani: 128, lahan: 140, luas_ha: 96.4, klaster: { A: 51, B: 40, C: 22, tanpa: 15 } },
    provinsi: [{ provinsi: 'jawa-timur', nama: 'Jawa Timur', petani: 34, lahan: 37, luas_ha: 21.7, klaster: { A: 20, B: 10, C: null, tanpa: null } }]
  };
  const prov = await widgetUji({ provinsi: 'jawa-timur', jawab: jsonOk(data) });
  assert.deepEqual(prov.diminta, ['/api/petani/ringkas?provinsi=jawa-timur']);
  assert.ok(prov.teks.includes('34') && !prov.teks.includes('128'));
  assert.match(prov.teks, /Diperbarui .*2026/);
  const lain = await widgetUji({ provinsi: 'aceh', jawab: jsonOk(data) });
  assert.equal(lain.teks, KOSONG_PETANI, 'provinsi tidak tercantum (< 3 petani) → kosong');
  const jahat = await widgetUji({ provinsi: 'x" onmouseover="1', jawab: jsonOk(data) });
  assert.deepEqual(jahat.diminta, ['/api/petani/ringkas'], 'slug tidak sah tidak dikirim');
  assert.ok(jahat.teks.includes('128'), 'jatuh ke ringkasan nasional');
});
