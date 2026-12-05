// Pendataan petani (docs/SPEK-PENDATAAN-PETANI.md §11): buat/ubah/hapus petani & lahan, validasi, IDOR,
// admin, CSRF/Origin, ekspor CSV (netralisasi rumus, hanya milik sendiri), klaster (uji tanah → A/B/C,
// klaster provinsi komoditas, kesuburan provinsi, tanpa data), API ringkas (sel < 3 → null, tanpa data
// pribadi), migrasi v1 → v2 pada basis data lama, serta integrasi uji tanah (status PPT 1995) dan OPT.
import { describe, test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { mulaiServer, Klien, penggunaBaru, buatLahan, buatMusim, buatAnak, idDariLokasi, teksPolos, FIXTURE_PUBLIC } from './bantu.mjs';
import { Db, bukaDb, MIGRASI_SQL, VERSI_SKEMA } from '../lib/db.mjs';
import { hashSandi } from '../lib/auth.mjs';
import { DataSitus } from '../lib/data-situs.mjs';
import { keCsv, netralkanRumus } from '../lib/csv.mjs';
import { validasi, adaKendali, bersihTeks } from '../lib/validasi.mjs';
import { normalTelepon, formatTelepon, klasterLahan, konteksKlaster, uraiTanamanLain, muatPetani, barisEkspor, KOLOM_EKSPOR, ringkasPublik } from '../lib/petani.mjs';
import { ROOT } from '../config.mjs';

const XSS = '<x-xss>"x-xss\'x-xss<script>alert(1)</script>';
const XSS_ESC = '&lt;x-xss&gt;&quot;x-xss&#39;x-xss';

function cekAman(teks, konteks) {
  assert.ok(!teks.includes('<x-xss'), `${konteks}: tag <x-xss> tidak ter-escape`);
  assert.ok(!/["']x-xss/.test(teks), `${konteks}: kutip mentah sebelum x-xss`);
  assert.ok(!teks.includes('<script>alert'), `${konteks}: <script> tidak ter-escape`);
}

/** Pengurai CSV ala Excel (kutip hanya pembungkus bila di awal sel). */
function uraiCsv(teks, pemisah) {
  const t = teks.replace(/^﻿/, '');
  const baris = [];
  let b = [];
  let sel = '';
  let awal = true;
  let kutip = false;
  for (let i = 0; i < t.length; i++) {
    const ch = t[i];
    if (kutip) {
      if (ch === '"') { if (t[i + 1] === '"') { sel += '"'; i++; } else kutip = false; } else sel += ch;
      continue;
    }
    if (ch === '"' && awal) { kutip = true; awal = false; continue; }
    if (ch === pemisah) { b.push(sel); sel = ''; awal = true; continue; }
    if (ch === '\r' || ch === '\n') {
      if (ch === '\r' && t[i + 1] === '\n') i++;
      b.push(sel); baris.push(b); b = []; sel = ''; awal = true;
      continue;
    }
    sel += ch;
    awal = false;
  }
  if (sel !== '' || b.length) { b.push(sel); baris.push(b); }
  return baris;
}

const ANGKA_MURNI = /^[-+]?\d+(?:[.,]\d+)?(?:e[-+]?\d+)?$/i;
function cekSelCsv(teks, pemisah, konteks) {
  for (const b of uraiCsv(teks, pemisah)) {
    for (const sel of b) if (/^[=+\-@\t\r]/.test(sel) && !ANGKA_MURNI.test(sel)) assert.fail(`${konteks} (pemisah "${pemisah}"): sel berpotensi rumus ${JSON.stringify(sel)}`);
  }
}

/** Isian lengkap formulir "Daftarkan petani" (Kabupaten Malang, padi sawah 5.000 m², lokasi = alamat). */
const DASAR = {
  nama: 'Pak Tani Uji', alamat: 'Dusun Krajan RT 01/RW 02', desa: 'Sumbersari', kecamatan: 'Lowokwaru', provinsi: 'jawa-timur', kabupaten_kode: '35.07',
  telepon: '+62 812-3456-7890', email: 'Tani.Uji@Contoh.ID', pekerjaan: 'petani-pemilik', kelompok_tani: 'Poktan Makmur', persetujuan: '1',
  ada_lahan: '1', l_nama: 'Sawah blok A', l_luas_m2: '5000', l_luas_m2_satuan: 'm2', l_jenis_lahan: 'sawah-irigasi', l_komoditas: 'padi-sawah',
  l_kepemilikan: 'milik', l_status_kepemilikan: 'shm', l_lokasi_sama: '1'
};

async function buatPetani(k, data = {}) {
  const r = await k.kirim('/aplikasi/petani/baru', null, { ...DASAR, ...data });
  if (r.status !== 303) throw new Error(`Buat petani gagal (${r.status}): ${teksPolos(r.teks).slice(0, 800)}`);
  return idDariLokasi(r.lokasi);
}

const BIDANG = { l_luas_m2: '2500', l_luas_m2_satuan: 'm2', l_jenis_lahan: 'lahan-kering', l_komoditas: 'jagung', l_kepemilikan: 'sewa', l_status_kepemilikan: 'perjanjian', l_lokasi_sama: '1' };

async function tambahLahan(k, petaniId, data = {}) {
  const r = await k.kirim(`/aplikasi/petani/${petaniId}/lahan/baru`, null, { ...BIDANG, ...data });
  if (r.status !== 303) throw new Error(`Tambah lahan gagal (${r.status}): ${teksPolos(r.teks).slice(0, 800)}`);
  return r;
}

// -------------------------------------------------------------------- unit

test('nomor HP: +62/62/0/8… dinormalkan menjadi angka diawali 0 (9–14 digit); format tampilan', () => {
  const ok = [['+62 812-3456-7890', '081234567890'], ['62812345678', '0812345678'], ['0812 3456 7890', '081234567890'], ['812-3456-789', '08123456789'],
    ['(021) 555-1234', '0215551234'], ['+62 0812 3456 789', '08123456789'], ['0812.3456.7890', '081234567890']];
  for (const [masuk, harap] of ok) assert.deepEqual(normalTelepon(masuk), { nilai: harap }, masuk);
  assert.deepEqual(normalTelepon(''), { nilai: null });
  assert.deepEqual(normalTelepon('   '), { nilai: null });
  for (const salah of ['12345', '0812-abc-7890', '+1 202 555 0100', '0812345678901234', '0012345678', '08', '+62', '0812+3456', 'satu dua']) {
    const r = normalTelepon(salah);
    assert.ok(r.galat, `${salah} harus ditolak`);
    if (salah.length >= 6) assert.ok(!r.galat.includes(salah), `pesan galat tidak mengulang nomor (${salah})`);
  }
  assert.equal(formatTelepon('081234567890'), '0812-3456-7890');
  assert.equal(formatTelepon('0215551234'), '0215-551234');
  assert.equal(formatTelepon('08123456789'), '0812-3456-789');
});

test('klaster bidang lahan: uji tanah PPT → A/B/C, klaster provinsi komoditas, kesuburan provinsi, tanpa data', () => {
  const data = new DataSitus(FIXTURE_PUBLIC);
  const ctx = konteksKlaster(data);
  const k = (l) => klasterLahan({ komoditas: 'jagung', provinsi: 'di-yogyakarta', ...l }, ctx);
  // 1. Uji tanah lengkap mengalahkan data provinsi.
  const tinggi = k({ ktk: 30, kb: 70, p2o5_hcl: 45, k2o_hcl: 45, c_organik: 4 });
  assert.deepEqual([tinggi.klaster, tinggi.jenis, tinggi.sumber], ['A', 'uji', 'Uji tanah (PPT 1995): status tinggi']);
  assert.equal(tinggi.kesuburan.aturan.no, 1);
  const sedang = k({ ktk: 30, kb: 70, p2o5_hcl: 25, k2o_hcl: 15, c_organik: 2.5 });
  assert.deepEqual([sedang.klaster, sedang.kesuburan.status, sedang.kesuburan.aturan.no], ['B', 'sedang', 4]);
  const rendah = k({ ktk: 10, kb: 30, p2o5_hcl: 45, k2o_hcl: 45, c_organik: 4, provinsi: 'jawa-timur', komoditas: 'padi-sawah' });
  assert.deepEqual([rendah.klaster, rendah.jenis, rendah.kesuburan.status], ['C', 'uji', 'rendah'], 'uji tanah rendah mengalahkan klaster A provinsi');
  const sangatRendah = k({ ktk: 3, kb: 70, p2o5_hcl: 45, k2o_hcl: 45, c_organik: 4 });
  assert.deepEqual([sangatRendah.klaster, sangatRendah.kesuburan.status, sangatRendah.sumber], ['C', 'sangat-rendah', 'Uji tanah (PPT 1995): status sangat rendah']);
  // Uji tanah belum lengkap → turun ke prioritas berikutnya; parameter yang kurang dilaporkan.
  const kurang = k({ ktk: 30, kb: 70, provinsi: 'jawa-timur', komoditas: 'padi-sawah' });
  assert.deepEqual([kurang.klaster, kurang.jenis], ['A', 'komoditas']);
  assert.equal(kurang.kesuburan.alasan, 'kurang');
  assert.deepEqual(kurang.kesuburan.kurangLabel, ['P₂O₅ HCl 25%', 'K₂O HCl 25%', 'C-organik']);
  // 2. Klaster provinsi komoditas (padi-sawah/padi-gogo → padi).
  assert.deepEqual(Object.values(k({ provinsi: 'jawa-timur', komoditas: 'padi-sawah' })).slice(0, 3), ['A', 'komoditas', 'Peta potensi padi 2025, Provinsi Jawa Timur']);
  assert.equal(k({ provinsi: 'jawa-tengah', komoditas: 'padi-gogo' }).klaster, 'B');
  // 3. Komoditas tanpa klaster provinsi (padi di Bali tanpa data) atau di luar peta (jagung) → kesuburan provinsi.
  const bali = k({ provinsi: 'bali', komoditas: 'padi-sawah' });
  assert.deepEqual([bali.klaster, bali.jenis, bali.sumber], ['C', 'kesuburan', 'Kesuburan tanah provinsi (indikatif)']);
  assert.deepEqual([k({ provinsi: 'jawa-timur', komoditas: 'jagung' }).klaster, k({ provinsi: 'aceh', komoditas: 'jagung' }).klaster], ['A', 'B']);
  // 4. Tanpa data: kesuburan provinsi kosong, provinsi tidak ada di peta, atau slug aneh.
  for (const l of [{ provinsi: 'di-yogyakarta', komoditas: 'padi-sawah' }, { provinsi: 'papua', komoditas: 'padi-sawah' }, { provinsi: '__proto__', komoditas: 'constructor' }]) {
    const t = k(l);
    assert.deepEqual([t.klaster, t.jenis, t.sumber], [null, null, null], JSON.stringify(l));
  }
  // Tanpa berkas data situs sama sekali: tidak galat, tanpa klaster.
  const kosong = fs.mkdtempSync(path.join(os.tmpdir(), 's78kosong-'));
  const asli = console.warn;
  console.warn = () => {};
  try {
    const ctx0 = konteksKlaster(new DataSitus(kosong));
    const t = klasterLahan({ provinsi: 'jawa-timur', komoditas: 'padi-sawah', ktk: 30, kb: 70, p2o5_hcl: 45, k2o_hcl: 45, c_organik: 4 }, ctx0);
    assert.deepEqual([t.klaster, t.kesuburan.alasan], [null, 'tanpa-kriteria']);
  } finally {
    console.warn = asli;
    fs.rmSync(kosong, { recursive: true, force: true });
  }
});

test('klaster bidang lahan: keterangan sumber dari potensi.json — produksi sangat kecil, dekat batas, × nasional', () => {
  // Salinan data fixture dengan penanda potensi.json versi terbaru (status kecil, dekat_batas, mutu).
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 's78penanda-'));
  try {
    fs.mkdirSync(path.join(dir, 'data'));
    for (const f of fs.readdirSync(path.join(FIXTURE_PUBLIC, 'data'))) fs.copyFileSync(path.join(FIXTURE_PUBLIC, 'data', f), path.join(dir, 'data', f));
    const pot = JSON.parse(fs.readFileSync(path.join(FIXTURE_PUBLIC, 'data', 'potensi.json'), 'utf8'));
    pot.provinsi['jawa-timur'].dekat_batas = { 'bawang-merah': true, padi: false };
    pot.provinsi['jawa-timur'].mutu = { 'cabai-rawit': { rasio_nasional: 2.729, klaster_tanpa: 'B' }, 'cabai-merah': { rasio_nasional: 0.075, klaster_tanpa: 'B' } };
    pot.provinsi.aceh.klaster['bawang-merah'] = 'C';
    pot.provinsi.aceh.status = { 'bawang-merah': 'kecil' };
    fs.writeFileSync(path.join(dir, 'data', 'potensi.json'), JSON.stringify(pot));
    const ctx = konteksKlaster(new DataSitus(dir));
    const k = (provinsi, komoditas) => klasterLahan({ provinsi, komoditas }, ctx);
    assert.equal(k('jawa-timur', 'bawang-merah').sumber, 'Peta potensi bawang merah 2025, Provinsi Jawa Timur (dekat batas kelas)');
    assert.equal(k('jawa-timur', 'cabai-rawit').sumber, 'Peta potensi cabai rawit 2025, Provinsi Jawa Timur (produktivitas 2,73× nasional, tanpa angka ini Klaster B)');
    assert.match(k('jawa-timur', 'cabai-merah').sumber, /\(produktivitas 0,08× nasional, tanpa angka ini Klaster B\)$/);
    assert.equal(k('aceh', 'bawang-merah').sumber, 'Peta potensi bawang merah 2025, Provinsi Aceh (produksi sangat kecil)');
    // Tanpa penanda: tanpa kurung.
    assert.equal(k('jawa-timur', 'padi-sawah').sumber, 'Peta potensi padi 2025, Provinsi Jawa Timur');
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('tanaman lain: dipisah koma, nama/slug dikenal → slug, ganda dibuang, maks. 10', () => {
  const data = new DataSitus(FIXTURE_PUBLIC);
  assert.deepEqual(uraiTanamanLain('Jagung hibrida, kacang koro; jagung\nKACANG KORO', data), { nilai: 'jagung, kacang koro' });
  assert.deepEqual(uraiTanamanLain('', data), { nilai: null });
  assert.match(uraiTanamanLain(Array.from({ length: 11 }, (_, i) => `tanaman ${i}`).join(','), data).galat, /maksimal 10/);
  assert.match(uraiTanamanLain('x'.repeat(61), data).galat, /60 karakter/);
});

test('CSV petani: sel diawali = + - @ tab (juga data lama yang masuk tanpa validasi) diberi apostrof', () => {
  const data = new DataSitus(FIXTURE_PUBLIC);
  const p = { id: 1, nama: '\t=1+1', alamat: '+62 cmd', desa: '-2+3', kecamatan: '@SUM(1;1)', kabupaten: 'Kab;=1', provinsi: 'jawa-timur', telepon: null, email: null, pekerjaan: 'lainnya', pekerjaan_lain: '=x', kelompok_tani: 'a\n=cmd', dibuat: 'x', diperbarui: 'y', lahan: [] };
  const isi = keCsv([...KOLOM_EKSPOR, 'dibuat', 'diperbarui'].map((id) => ({ id })), barisEkspor([p], data));
  for (const pemisah of [',', ';', '\t']) cekSelCsv(isi, pemisah, 'barisEkspor');
});

// -------------------------------------------------------------------- HTTP

describe('pendataan petani lewat HTTP', () => {
  let s;
  let a;
  let b;
  let adm;
  let uidA;
  before(async () => {
    s = await mulaiServer();
    a = await penggunaBaru(s.base, { email: 'penyuluh-a@contoh.id', nama: 'Penyuluh A', profesi: 'penyuluh', ip: '10.90.0.1' });
    b = await penggunaBaru(s.base, { email: 'penyuluh-b@contoh.id', nama: 'Penyuluh B', ip: '10.90.0.2' });
    adm = await penggunaBaru(s.base, { email: 'admin-petani@contoh.id', nama: 'Admin Petani', ip: '10.90.0.3' });
    s.db.run("UPDATE pengguna SET peran = 'admin' WHERE email = ?", 'admin-petani@contoh.id');
    uidA = s.db.nilai('SELECT id FROM pengguna WHERE email = ?', 'penyuluh-a@contoh.id');
  });
  after(async () => { await s.tutup(); });

  test('formulir: label persis, wilayah berkelompok per provinsi, autocomplete/inputmode, menu Data Petani', async () => {
    const kosong = await a.get('/aplikasi/petani');
    assert.equal(kosong.status, 200);
    assert.match(teksPolos(kosong.teks), /Belum ada petani yang didata/);
    assert.match(kosong.teks, /href="\/aplikasi\/petani" aria-current="page"/);
    const r = await a.get('/aplikasi/petani/baru');
    assert.equal(r.status, 200);
    for (const lbl of ['Nama', 'Alamat', 'Nomor HP', 'Email', 'Pekerjaan', 'Jenis tanaman', 'Kepemilikan lahan', 'Status kepemilikan']) {
      assert.match(r.teks, new RegExp(`<label for="f-[a-z_]+">${lbl}( <span class="wajib"|</label>)`), `label "${lbl}"`);
    }
    assert.match(r.teks, /<legend>Lahan<\/legend>/);
    assert.match(r.teks, /<optgroup label="Jawa Timur" data-grup="jawa-timur"><option value="35\.07">Kabupaten Malang<\/option>/);
    assert.match(r.teks, /<option value="jawa-timur">Jawa Timur<\/option>/);
    assert.equal((r.teks.match(/<select[^>]+name="provinsi"[\s\S]*?<\/select>/)[0].match(/<option value="[a-z-]+">/g) || []).length, 38, '38 provinsi');
    // Data pihak ketiga (petani yang didata penyuluh/ketua kelompok): isi otomatis peramban dimatikan agar data petani
    // tidak tersimpan/tersaran di perangkat bersama, dan data diri pencatat tidak terisi ke formulir petani.
    for (const n of ['nama', 'telepon', 'email', 'alamat']) {
      assert.match(r.teks, new RegExp(`<input[^>]*name="${n}"[^>]*autocomplete="off"|<input[^>]*autocomplete="off"[^>]*name="${n}"`), `${n}: autocomplete off`);
    }
    assert.match(r.teks, /inputmode="tel"/);
    assert.doesNotMatch(r.teks, /autocomplete="(name|tel|email|street-address|address-level\d)"/);
    assert.match(r.teks, /<optgroup label="Tanaman pangan"><option value="jagung">Jagung hibrida<\/option><option value="padi-sawah">Padi sawah<\/option><\/optgroup>/);
    assert.match(r.teks, /UU No\. 27 Tahun 2022 tentang Pelindungan Data Pribadi/);
    assert.ok(!/\sstyle=|\son[a-z]+=/i.test(r.teks), 'tanpa atribut style/on* (CSP)');
  });

  let idPetani;
  test('buat petani + lahan pertama: HP & email dinormalkan, lokasi lahan = alamat, klaster A dari peta potensi padi', async () => {
    idPetani = await buatPetani(a);
    const p = s.db.get('SELECT * FROM petani WHERE id = ?', idPetani);
    assert.deepEqual([p.pengguna_id, p.nama, p.telepon, p.email, p.provinsi, p.kabupaten_kode, p.kabupaten, p.persetujuan, p.pekerjaan_lain],
      [uidA, 'Pak Tani Uji', '081234567890', 'tani.uji@contoh.id', 'jawa-timur', '35.07', 'Kabupaten Malang', 1, null]);
    const l = s.db.get('SELECT * FROM petani_lahan WHERE petani_id = ?', idPetani);
    assert.deepEqual([l.luas_m2, l.komoditas, l.provinsi, l.kabupaten_kode, l.kabupaten, l.kecamatan, l.desa, l.kepemilikan, l.status_kepemilikan],
      [5000, 'padi-sawah', 'jawa-timur', '35.07', 'Kabupaten Malang', 'Lowokwaru', 'Sumbersari', 'milik', 'shm']);
    const d = await a.get(`/aplikasi/petani/${idPetani}`);
    assert.equal(d.status, 200);
    const t = teksPolos(d.teks);
    assert.match(t, /Klaster petani Klaster A — potensi tinggi/);
    assert.match(t, /Peta potensi padi 2025, Provinsi Jawa Timur/);
    assert.match(t, /0812-3456-7890/);
    assert.match(d.teks, /href="tel:\+6281234567890"/);
    assert.match(t, /Petani pemilik \(menggarap sendiri\)/);
    // Audit tanpa data pribadi.
    assert.equal(s.db.nilai("SELECT COUNT(*) FROM log_audit WHERE aksi = 'petani-buat' AND objek_id = ?", idPetani), 1);
    assert.equal(s.db.nilai("SELECT COUNT(*) FROM log_audit WHERE aksi = 'lahan-petani-buat' AND objek_id = ?", l.id), 1);
    const log = JSON.stringify(s.db.all('SELECT * FROM log_audit'));
    for (const rahasia of ['Pak Tani', '0812', '81234567890', 'tani.uji', 'Krajan']) assert.ok(!log.includes(rahasia), `log audit memuat ${rahasia}`);
    // Pesan flash tidak memuat nama petani.
    const lagi = await a.kirim('/aplikasi/petani/baru', null, { ...DASAR, nama: 'Nama Rahasia Flash', telepon: '' });
    assert.equal(lagi.status, 303);
    assert.ok(!decodeURIComponent(lagi.headers.getSetCookie().join(';')).includes('Rahasia Flash'), 'flash tanpa nama');
    assert.ok(!lagi.lokasi.includes('Rahasia'), 'URL tanpa nama');
  });

  test('tambah lahan berlokasi lain (Bali, berkoordinat) + uji tanah lengkap; klaster petani = klaster lahan terluas', async () => {
    await tambahLahan(a, idPetani, { l_nama: 'Kebun Bali', l_luas_m2: '1', l_luas_m2_satuan: 'ha', l_komoditas: 'padi-sawah', l_lokasi_sama: undefined, l_provinsi: 'bali', l_kabupaten_kode: '51.02', l_desa: 'Jatiluwih', l_lat: '-8,37', l_lng: '115.13' });
    const l2 = s.db.get('SELECT * FROM petani_lahan WHERE petani_id = ? AND nama = ?', idPetani, 'Kebun Bali');
    assert.deepEqual([l2.luas_m2, l2.provinsi, l2.kabupaten, l2.lat, l2.lng], [10000, 'bali', 'Kabupaten Tabanan', -8.37, 115.13]);
    // Bidang terluas (Bali, padi tanpa klaster provinsi) → kesuburan Bali rendah → C.
    let t = teksPolos((await a.get(`/aplikasi/petani/${idPetani}`)).teks);
    assert.match(t, /Klaster petani Klaster C — potensi rendah/);
    assert.match(t, /Kesuburan tanah provinsi \(indikatif\)/);
    // Uji tanah lengkap pada bidang itu → status tinggi → A (prioritas tertinggi).
    const u = await a.kirim(`/aplikasi/petani/${idPetani}/lahan/${l2.id}/ubah`, null, {
      ...BIDANG, l_nama: 'Kebun Bali', l_luas_m2: '1', l_luas_m2_satuan: 'ha', l_komoditas: 'padi-sawah', l_lokasi_sama: undefined, l_provinsi: 'bali', l_kabupaten_kode: '51.02',
      l_desa: 'Jatiluwih', l_lat: '-8.37', l_lng: '115.13', l_ktk: '30', l_kb: '70', l_p2o5_hcl: '45', l_k2o_hcl: '45', l_c_organik: '4', l_ph: '6,5'
    });
    assert.equal(u.status, 303, teksPolos(u.teks).slice(0, 500));
    const d = await a.get(`/aplikasi/petani/${idPetani}`);
    t = teksPolos(d.teks);
    assert.match(t, /Klaster petani Klaster A — potensi tinggi/);
    assert.match(t, /Uji tanah \(PPT 1995\): status tinggi/);
    assert.match(t, /Tinggi — aturan 1: ≥ 2 T tanpa R/);
    // Peta lokasi kecil (SVG tanpa skrip/gaya sebaris) dengan titik berwarna klaster.
    assert.match(d.teks, /<figure class="peta-app peta-lokasi-app"><svg class="peta-svg"/);
    assert.match(d.teks, /<g class="titik k-a"><path class="titik-cincin" d="M[\d.]+ [\d.]+h0"/);
    assert.match(d.teks, /geoBoundaries/);
    assert.ok(!/\sstyle=|\son[a-z]+=/i.test(d.teks), 'tanpa atribut style/on*');
    assert.equal(s.db.nilai("SELECT COUNT(*) FROM log_audit WHERE aksi = 'lahan-petani-ubah' AND objek_id = ?", l2.id), 1);
  });

  test('ubah petani: nama/alamat baru; lahan yang lokasinya sama dengan alamat lama ikut pindah', async () => {
    const f = await a.get(`/aplikasi/petani/${idPetani}/ubah`);
    assert.equal(f.status, 200);
    assert.match(f.teks, /value="0812-3456-7890"/);
    assert.match(f.teks, /name="persetujuan" value="1" checked/);
    const r = await a.kirim(`/aplikasi/petani/${idPetani}/ubah`, null, { ...DASAR, nama: 'Pak Tani Diubah', kabupaten_kode: '35.09', desa: 'Ajung', kecamatan: 'Ajung' });
    assert.equal(r.status, 303, teksPolos(r.teks).slice(0, 500));
    assert.equal(s.db.nilai('SELECT nama FROM petani WHERE id = ?', idPetani), 'Pak Tani Diubah');
    const lahan = s.db.all('SELECT nama, kabupaten_kode, desa FROM petani_lahan WHERE petani_id = ? ORDER BY id', idPetani).map((x) => ({ ...x }));
    assert.deepEqual(lahan, [{ nama: 'Sawah blok A', kabupaten_kode: '35.09', desa: 'Ajung' }, { nama: 'Kebun Bali', kabupaten_kode: '51.02', desa: 'Jatiluwih' }]);
    assert.equal(s.db.nilai("SELECT COUNT(*) FROM log_audit WHERE aksi = 'petani-ubah' AND objek_id = ?", idPetani), 1);
  });

  test('validasi: galat per kolom, isian dipertahankan, tidak ada data tersimpan', async () => {
    const n0 = s.db.nilai('SELECT COUNT(*) FROM petani');
    const r = await a.kirim('/aplikasi/petani/baru', null, {
      ...DASAR, nama: '', telepon: '12345', email: 'bukan-email', kabupaten_kode: '51.02', persetujuan: undefined, pekerjaan: 'lainnya', alamat: 'Jl. Contoh No. 7',
      l_luas_m2: '0', l_lat: '-20', l_lng: '150', l_komoditas: 'lainnya', l_komoditas_lain: ''
    });
    assert.equal(r.status, 422);
    const t = teksPolos(r.teks);
    for (const pola of [/Nama wajib diisi/, /Nomor HP harus 9–14 digit/, /Alamat email tidak valid/, /bukan bagian dari Provinsi Jawa Timur/, /Centang persetujuan/,
      /Tulis pekerjaan bila memilih “Lainnya”/, /Luas lahan harus lebih dari 0/, /Lintang di luar wilayah Indonesia/, /Bujur di luar wilayah Indonesia/, /Tulis nama tanaman di “Tanaman lain”/]) {
      assert.match(t, pola);
    }
    assert.match(r.teks, /aria-invalid="true"/);
    assert.match(r.teks, /value="Jl\. Contoh No\. 7"/, 'isian dipertahankan');
    assert.match(r.teks, /value="12345"/);
    const kecil = await a.kirim('/aplikasi/petani/baru', null, { ...DASAR, nama: 'A', l_luas_m2: '-5', l_lat: '-7.9', l_lng: '' });
    assert.match(teksPolos(kecil.teks), /Nama minimal 2 karakter/);
    assert.match(teksPolos(kecil.teks), /Luas lahan harus lebih dari 0/);
    assert.match(teksPolos(kecil.teks), /Isi lintang dan bujur sekaligus/);
    const kendali = await a.kirim('/aplikasi/petani/baru', null, { ...DASAR, nama: 'Budi‮Santoso', kelompok_tani: 'Poktan\u0007' });
    assert.equal(kendali.status, 422);
    assert.match(teksPolos(kendali.teks), /Nama berisi karakter kendali yang tidak diizinkan/);
    assert.match(teksPolos(kendali.teks), /Kelompok tani berisi karakter kendali/);
    // Lahan berlokasi lain tanpa provinsi/kabupaten.
    const lokasi = await a.kirim('/aplikasi/petani/baru', null, { ...DASAR, l_lokasi_sama: undefined });
    assert.match(teksPolos(lokasi.teks), /Pilih provinsi lahan/);
    assert.match(teksPolos(lokasi.teks), /Isi kabupaten\/kota lahan/);
    assert.equal(s.db.nilai('SELECT COUNT(*) FROM petani'), n0, 'tidak ada petani tersimpan');
  });

  test('isian yang tidak berlaku (lokasi lahan saat "sama dengan alamat", pekerjaan lainnya) diabaikan, tidak menghalangi', async () => {
    const id = await buatPetani(a, {
      nama: 'Isian Tersembunyi', telepon: '', pekerjaan: 'pekebun', pekerjaan_lain: 'x'.repeat(200),
      l_lokasi_sama: '1', l_provinsi: 'bukan-provinsi', l_kabupaten_kode: '99.99', l_desa: 'd'.repeat(300)
    });
    assert.equal(s.db.nilai('SELECT pekerjaan_lain FROM petani WHERE id = ?', id), null);
    assert.deepEqual({ ...s.db.get('SELECT provinsi, kabupaten_kode, desa FROM petani_lahan WHERE petani_id = ?', id) }, { provinsi: 'jawa-timur', kabupaten_kode: '35.07', desa: 'Sumbersari' });
    // Pilihan "(tersimpan)" hanya untuk nilai berbentuk slug/kode, bukan sembarang isian.
    const r = await a.kirim('/aplikasi/petani/baru', null, { ...DASAR, nama: '', provinsi: 'Prov <b>', kabupaten_kode: 'abc' });
    assert.equal(r.status, 422);
    assert.ok(!r.teks.includes('(tersimpan)'));
  });

  test('petani tanpa lahan (centang lahan dilepas), peringatan lunak nama + HP ganda, batas laju pembuatan', async () => {
    const id = await buatPetani(a, { nama: 'Buruh Tanpa Lahan', telepon: '0813-1111-2222', pekerjaan: 'buruh-tani', ada_lahan: undefined, l_luas_m2: 'ngawur', l_komoditas: 'x' });
    assert.equal(s.db.nilai('SELECT COUNT(*) FROM petani_lahan WHERE petani_id = ?', id), 0);
    const detail = (await a.get(`/aplikasi/petani/${id}`)).teks;
    assert.match(teksPolos(detail), /Belum ada lahan — tambahkan lahan/);
    // Nama petani tampil sebagai judul halaman, tetapi tidak di <title> (judul tab & riwayat peramban).
    assert.match(detail, /<h1>Buruh Tanpa Lahan<\/h1>/);
    assert.match(detail, /<title>Detail petani — Serum78<\/title>/);
    assert.doesNotMatch(detail.match(/<title>[^<]*<\/title>/)[0], /Buruh/);
    // Nama + HP sama (beda huruf besar/kecil & format nomor) → peringatan, belum disimpan.
    const n0 = s.db.nilai('SELECT COUNT(*) FROM petani');
    const dup = await a.kirim('/aplikasi/petani/baru', null, { ...DASAR, nama: 'buruh tanpa lahan', telepon: '+62 813 1111 2222', ada_lahan: undefined });
    assert.equal(dup.status, 409);
    assert.match(teksPolos(dup.teks), /Petani ini mungkin sudah dicatat/);
    assert.match(dup.teks, new RegExp(`<a href="/aplikasi/petani/${id}">Buruh Tanpa Lahan</a>`));
    assert.match(dup.teks, /name="lanjut_duplikat" value="1"/);
    assert.equal(s.db.nilai('SELECT COUNT(*) FROM petani'), n0);
    // Petani lain (pencatat B) dengan nama + HP sama tidak memicu peringatan bagi B.
    assert.ok(await buatPetani(b, { nama: 'Buruh Tanpa Lahan', telepon: '0813-1111-2222', ada_lahan: undefined }));
    const lanjut = await a.kirim('/aplikasi/petani/baru', null, { ...DASAR, nama: 'buruh tanpa lahan', telepon: '+62 813 1111 2222', ada_lahan: undefined, lanjut_duplikat: '1' });
    assert.equal(lanjut.status, 303, 'tetap bisa disimpan setelah dikonfirmasi');
    // Batas laju: 120 petani/jam/pengguna.
    const t = Date.now();
    s.db.tx(() => { for (let i = 0; i < 120; i++) s.db.run('INSERT INTO batas_laju (kunci, waktu) VALUES (?, ?)', `petani-buat:${uidA}`, t); });
    const n1 = s.db.nilai('SELECT COUNT(*) FROM petani');
    const batas = await a.kirim('/aplikasi/petani/baru', null, { ...DASAR, nama: 'Kebanyakan', telepon: '' });
    assert.equal(batas.status, 429);
    assert.ok(Number(batas.headers.get('retry-after')) > 0);
    assert.match(teksPolos(batas.teks), /Terlalu banyak petani dibuat/);
    assert.equal(s.db.nilai('SELECT COUNT(*) FROM petani'), n1);
    s.db.run('DELETE FROM batas_laju WHERE kunci = ?', `petani-buat:${uidA}`);
  });

  test('IDOR: pengguna lain → 404 untuk lihat/ubah/hapus petani & lahan (GET, HEAD, POST); penugasan massal diabaikan', async () => {
    const pA = await buatPetani(a, { nama: 'Rahasia Milik A', telepon: '0821-9999-0000' });
    const lA = s.db.nilai('SELECT id FROM petani_lahan WHERE petani_id = ?', pA);
    const pB = await buatPetani(b, { nama: 'Petani Milik B', telepon: '' });
    const lB = s.db.nilai('SELECT id FROM petani_lahan WHERE petani_id = ?', pB);
    const potret = () => JSON.stringify([s.db.get('SELECT * FROM petani WHERE id = ?', pA), s.db.all('SELECT * FROM petani_lahan WHERE petani_id = ? ORDER BY id', pA)]);
    const sebelum = potret();
    const pesan404 = teksPolos((await b.get('/aplikasi/petani/987654')).teks).match(/404 (.+?) Ke dasbor/)[1];
    const jalur = [`/aplikasi/petani/${pA}`, `/aplikasi/petani/${pA}/ubah`, `/aplikasi/petani/${pA}/hapus`, `/aplikasi/petani/${pA}/lahan/baru`,
      `/aplikasi/petani/${pA}/lahan/${lA}/ubah`, `/aplikasi/petani/${pA}/lahan/${lA}/hapus`,
      `/aplikasi/petani/${pB}/lahan/${lA}/ubah`, `/aplikasi/petani/${pB}/lahan/${lA}/hapus`, `/aplikasi/petani/${pA}/lahan/${lB}/ubah`];
    for (const p of jalur) {
      const r = await b.get(p);
      assert.equal(r.status, 404, `GET ${p}`);
      assert.ok(teksPolos(r.teks).includes(pesan404), `GET ${p}: pesan 404 berbeda`);
      assert.ok(!r.teks.includes('Rahasia Milik A') && !r.teks.includes('0821'), `GET ${p} membocorkan data A`);
      assert.equal((await fetch(s.base + p, { method: 'HEAD', headers: b.header(), redirect: 'manual' })).status, 404, `HEAD ${p}`);
    }
    const token = await b.csrf();
    const kirim = (p, data = {}) => b.post(p, { _csrf: token, ...data });
    for (const [p, data] of [[`/aplikasi/petani/${pA}/ubah`, { ...DASAR, nama: 'Diretas' }], [`/aplikasi/petani/${pA}/hapus`], [`/aplikasi/petani/${pA}/lahan/baru`, BIDANG],
      [`/aplikasi/petani/${pA}/lahan/${lA}/ubah`, BIDANG], [`/aplikasi/petani/${pA}/lahan/${lA}/hapus`], [`/aplikasi/petani/${pB}/lahan/${lA}/ubah`, BIDANG], [`/aplikasi/petani/${pB}/lahan/${lA}/hapus`]]) {
      assert.equal((await kirim(p, data)).status, 404, `POST ${p}`);
    }
    assert.equal(potret(), sebelum, 'data A utuh');
    // Daftar, peta, dan ekspor B tidak memuat data A.
    for (const p of ['/aplikasi/petani', '/aplikasi/petani/peta', '/aplikasi/petani/ekspor.csv', '/aplikasi/', '/aplikasi/ekspor/semua.json']) {
      const r = await b.get(p);
      assert.equal(r.status, 200, p);
      assert.ok(!r.teks.includes('Rahasia Milik A'), `${p} membocorkan data A`);
    }
    // Penugasan massal: pengguna_id / petani_id di badan form diabaikan.
    assert.equal((await kirim(`/aplikasi/petani/${pB}/ubah`, { ...DASAR, nama: 'Petani Milik B', telepon: '', pengguna_id: uidA, id: pA, persetujuan: '1' })).status, 303);
    assert.equal((await kirim(`/aplikasi/petani/${pB}/lahan/${lB}/ubah`, { ...BIDANG, petani_id: pA, id: lA })).status, 303);
    assert.equal((await kirim(`/aplikasi/petani/${pB}/lahan/baru`, { ...BIDANG, petani_id: pA })).status, 303);
    const uidB = s.db.nilai('SELECT id FROM pengguna WHERE email = ?', 'penyuluh-b@contoh.id');
    assert.equal(s.db.nilai('SELECT pengguna_id FROM petani WHERE id = ?', pB), uidB);
    assert.equal(s.db.nilai('SELECT petani_id FROM petani_lahan WHERE id = ?', lB), pB);
    assert.equal(potret(), sebelum, 'data A tetap utuh');
  });

  test('admin melihat & mengelola semua petani (+ kolom pencatat); pengguna biasa hanya miliknya', async () => {
    const pA = s.db.nilai("SELECT id FROM petani WHERE nama = 'Rahasia Milik A'");
    const daftarA = teksPolos((await a.get('/aplikasi/petani')).teks);
    assert.ok(!daftarA.includes('Petani Milik B'));
    assert.ok(!daftarA.includes('Pencatat'));
    const daftarAdm = await adm.get('/aplikasi/petani');
    assert.equal(daftarAdm.status, 200);
    const t = teksPolos(daftarAdm.teks);
    assert.ok(t.includes('Rahasia Milik A') && t.includes('Petani Milik B'), 'admin melihat semua');
    assert.match(daftarAdm.teks, /<th scope="col">Pencatat<\/th>/);
    assert.match(t, /Penyuluh A/);
    const d = await adm.get(`/aplikasi/petani/${pA}`);
    assert.equal(d.status, 200);
    assert.match(teksPolos(d.teks), /Pencatat Penyuluh A \(penyuluh-a@contoh\.id\)/);
    // Admin mengubah: pencatat tidak berubah.
    assert.equal((await adm.kirim(`/aplikasi/petani/${pA}/ubah`, null, { ...DASAR, nama: 'Rahasia Milik A', telepon: '0821-9999-0000', catatan: 'Diperiksa admin' })).status, 303);
    assert.deepEqual({ ...s.db.get('SELECT pengguna_id, catatan FROM petani WHERE id = ?', pA) }, { pengguna_id: uidA, catatan: 'Diperiksa admin' });
    const csv = await adm.get('/aplikasi/petani/ekspor.csv');
    const sel = uraiCsv(csv.teks, ',');
    assert.equal(sel[0].join(','), [...KOLOM_EKSPOR, 'pencatat', 'dibuat', 'diperbarui'].join(','));
    assert.ok(sel.some((x) => x.includes('penyuluh-a@contoh.id')) && sel.some((x) => x.includes('penyuluh-b@contoh.id')));
    const panel = await adm.get('/aplikasi/admin');
    assert.match(teksPolos(panel.teks), /Pendataan petani/);
    for (const t2 of ['petani', 'petani-lahan']) assert.equal((await adm.get(`/aplikasi/admin/ekspor/${t2}.csv`)).status, 200, t2);
    assert.equal((await a.get('/aplikasi/admin/ekspor/petani.csv')).status, 403);
  });

  test('CSRF/Origin: setiap POST petani menolak token hilang/salah/milik lain dan Origin asing (403), data utuh', async () => {
    const pA = s.db.nilai("SELECT id FROM petani WHERE nama = 'Rahasia Milik A'");
    const lA = s.db.nilai('SELECT id FROM petani_lahan WHERE petani_id = ?', pA);
    const tokenA = await a.csrf();
    const tokenB = await b.csrf();
    const sebelum = JSON.stringify([s.db.nilai('SELECT COUNT(*) FROM petani'), s.db.nilai('SELECT COUNT(*) FROM petani_lahan'), s.db.get('SELECT * FROM petani WHERE id = ?', pA)]);
    const rute = [['/aplikasi/petani/baru', DASAR], [`/aplikasi/petani/${pA}/ubah`, { ...DASAR, nama: 'Diretas' }], [`/aplikasi/petani/${pA}/hapus`, {}],
      [`/aplikasi/petani/${pA}/lahan/baru`, BIDANG], [`/aplikasi/petani/${pA}/lahan/${lA}/ubah`, BIDANG], [`/aplikasi/petani/${pA}/lahan/${lA}/hapus`, {}], ['/aplikasi/petani/saring', { q: 'x' }]];
    for (const [p, data] of rute) {
      for (const [nama, token] of [['hilang', undefined], ['kosong', ''], ['acak', crypto.randomBytes(32).toString('base64url')], ['milik B', tokenB]]) {
        const r = await a.post(p, token === undefined ? data : { ...data, _csrf: token });
        assert.equal(r.status, 403, `POST ${p} token ${nama} → ${r.status}`);
      }
      assert.equal((await a.post(p, { ...data, _csrf: tokenA }, { headers: { origin: 'https://jahat.example' } })).status, 403, `Origin asing ${p}`);
      assert.equal((await a.post(p, { ...data, _csrf: tokenA }, { headers: { 'sec-fetch-site': 'cross-site' } })).status, 403, `cross-site ${p}`);
    }
    assert.equal(JSON.stringify([s.db.nilai('SELECT COUNT(*) FROM petani'), s.db.nilai('SELECT COUNT(*) FROM petani_lahan'), s.db.get('SELECT * FROM petani WHERE id = ?', pA)]), sebelum);
    // Tamu → dialihkan ke halaman masuk.
    const tamu = new Klien(s.base);
    assert.equal((await tamu.get('/aplikasi/petani')).status, 302);
    assert.equal((await tamu.post('/aplikasi/petani/baru', DASAR)).lokasi, '/aplikasi/masuk');
  });

  test('ekspor CSV: satu baris per bidang, kolom sesuai spesifikasi, rumus dinetralkan, hanya milik sendiri, saringan sama, audit', async () => {
    const c = await penggunaBaru(s.base, { email: 'ekspor-petani@contoh.id', ip: '10.90.0.9' });
    await buatPetani(c, {
      nama: '=HYPERLINK("http://jahat.example","klik")', alamat: '+62 cmd|calc', desa: '-2+3', kecamatan: '@SUM(1;1)', kelompok_tani: 'Poktan;=1+1',
      telepon: '0812-1234-5678', email: 'csv@contoh.id', l_nama: '-Sawah', l_komoditas_lain: 'jagung, =kacang'
    });
    const p2 = await buatPetani(c, { nama: 'Petani Kedua', telepon: '', l_komoditas: 'jagung', l_kepemilikan: 'sewa' });
    await tambahLahan(c, p2, { l_nama: 'Tegal', l_komoditas: 'padi-sawah' });
    await buatPetani(c, { nama: 'Tanpa Lahan', telepon: '', ada_lahan: undefined });
    const r = await c.get('/aplikasi/petani/ekspor.csv');
    assert.equal(r.status, 200);
    assert.match(r.headers.get('content-type'), /^text\/csv/);
    assert.match(r.headers.get('content-disposition'), /attachment; filename="serum78-petani-\d{4}-\d{2}-\d{2}\.csv"/);
    const mentah = Buffer.from(await (await fetch(s.base + '/aplikasi/petani/ekspor.csv', { headers: c.header() })).arrayBuffer());
    assert.deepEqual([...mentah.subarray(0, 3)], [0xef, 0xbb, 0xbf], 'BOM UTF-8');
    const sel = uraiCsv(r.teks, ',');
    assert.equal(sel[0].join(','), 'id_petani,nama,alamat,desa,kecamatan,kabupaten,provinsi,nomor_hp,email,pekerjaan,kelompok_tani,lahan,luas_m2,luas_ha,jenis_lahan,jenis_tanaman,tanaman_lain,kepemilikan_lahan,status_kepemilikan,lat,lng,status_kesuburan,klaster,sumber_klaster,dibuat,diperbarui');
    assert.equal(sel.length - 1, 4, '1 + 2 bidang + 1 petani tanpa lahan');
    for (const [pemisah, kueri] of [[',', ''], [';', '?excel=1']]) {
      const isi = (await c.get(`/aplikasi/petani/ekspor.csv${kueri}`)).teks;
      for (const p of [pemisah, pemisah === ',' ? ';' : ',', '\t']) cekSelCsv(isi, p, `ekspor${kueri} dibuka dengan "${p}"`);
    }
    const kol = (nama) => sel[0].indexOf(nama);
    const jahat = sel.find((x) => x[kol('nama')].includes('HYPERLINK'));
    assert.equal(jahat[kol('nama')], '\'=HYPERLINK("http://jahat.example","klik")');
    assert.equal(jahat[kol('nomor_hp')], '0812-1234-5678', 'nomor HP tetap teks (nol di depan aman)');
    assert.deepEqual([jahat[kol('provinsi')], jahat[kol('kabupaten')], jahat[kol('jenis_tanaman')], jahat[kol('kepemilikan_lahan')], jahat[kol('status_kepemilikan')], jahat[kol('klaster')], jahat[kol('luas_ha')]],
      ['Jawa Timur', 'Kabupaten Malang', 'Padi sawah', 'Milik sendiri', 'Sertifikat Hak Milik (SHM)', 'A', '0.5']);
    assert.equal(jahat[kol('tanaman_lain')], "Jagung hibrida, '=kacang");
    // Hanya milik sendiri.
    assert.ok(!r.teks.includes('Rahasia Milik A') && !r.teks.includes('Petani Milik B'));
    // Saringan yang sama dengan daftar: tanaman jagung → hanya bidang jagung, petani tanpa lahan tidak ikut.
    const jagung = uraiCsv((await c.get('/aplikasi/petani/ekspor.csv?komoditas=jagung')).teks, ',');
    assert.equal(jagung.length - 1, 1);
    assert.equal(jagung[1][kol('nama')], 'Petani Kedua');
    assert.equal(jagung[1][kol('jenis_tanaman')], 'Jagung hibrida');
    const uidC = s.db.nilai('SELECT id FROM pengguna WHERE email = ?', 'ekspor-petani@contoh.id');
    assert.ok(s.db.nilai("SELECT COUNT(*) FROM log_audit WHERE aksi = 'ekspor-petani' AND pengguna_id = ?", uidC) >= 3);
    // Halaman ekspor & JSON pribadi memuat data petani.
    assert.match(teksPolos((await c.get('/aplikasi/ekspor')).teks), /Data petani &amp; lahannya 3 petani · 3 bidang/);
    const j = JSON.parse((await c.get('/aplikasi/ekspor/semua.json')).teks);
    assert.equal(j.petani.length, 3);
    assert.ok(j.petani.every((p) => !('pengguna_id' in p)));
    assert.equal(j.petani.find((p) => p.nama === 'Petani Kedua').lahan.length, 2);
  });

  test('daftar: ringkasan per klaster, saringan klaster/tanaman/kepemilikan/provinsi, cari nama lewat POST (nama tidak masuk URL)', async () => {
    const d = await penggunaBaru(s.base, { email: 'saring@contoh.id', ip: '10.90.0.10' });
    await buatPetani(d, { nama: 'Siti Jatim', telepon: '' }); // padi Jawa Timur → A
    await buatPetani(d, { nama: 'Wayan Bali', telepon: '', provinsi: 'bali', kabupaten_kode: '51.02', l_komoditas: 'padi-sawah', l_kepemilikan: 'sewa' }); // padi Bali → C (kesuburan)
    await buatPetani(d, { nama: 'Joko Jateng', telepon: '', provinsi: 'jawa-tengah', kabupaten_kode: '33.10' }); // padi Jawa Tengah → B
    await buatPetani(d, { nama: 'Sri Jogja', telepon: '', provinsi: 'di-yogyakarta', kabupaten_kode: '34.04', l_komoditas: 'jagung' }); // tanpa klaster
    const r = await d.get('/aplikasi/petani');
    const t = teksPolos(r.teks);
    assert.match(t, /4 petani didata 4 bidang lahan tercatat 2 ha luas total \(20\.000 m²\)/);
    assert.match(t, /Klaster A — potensi tinggi 1 petani Klaster B — potensi sedang 1 petani Klaster C — potensi rendah 1 petani Tanpa klaster 1 petani/);
    const nama = async (q) => {
      const x = teksPolos((await d.get(`/aplikasi/petani${q}`)).teks);
      return ['Siti Jatim', 'Wayan Bali', 'Joko Jateng', 'Sri Jogja'].filter((n) => x.includes(n));
    };
    assert.deepEqual(await nama('?klaster=A'), ['Siti Jatim']);
    assert.deepEqual(await nama('?klaster=tanpa'), ['Sri Jogja']);
    assert.deepEqual(await nama('?komoditas=jagung'), ['Sri Jogja']);
    assert.deepEqual(await nama('?kepemilikan=sewa'), ['Wayan Bali']);
    assert.deepEqual(await nama('?provinsi=jawa-tengah'), ['Joko Jateng']);
    assert.deepEqual(await nama('?kabupaten=34.04'), ['Sri Jogja']);
    assert.deepEqual(await nama('?klaster=constructor&provinsi=__proto__'), ['Siti Jatim', 'Wayan Bali', 'Joko Jateng', 'Sri Jogja'].filter((n) => n !== ''), 'nilai aneh diabaikan');
    // Cari nama: POST → cookie HttpOnly, URL hanya memuat penanda cari=1.
    const token = await d.csrf('/aplikasi/petani');
    const cari = await d.post('/aplikasi/petani/saring', { _csrf: token, q: 'Wayan', klaster: 'C' });
    assert.equal(cari.status, 303);
    assert.equal(cari.lokasi, '/aplikasi/petani?klaster=C&cari=1');
    // Nilai cookie = tanda HMAC terikat sesi + "." + kata cari (reviu: lihat uji "cookie cari terikat sesi").
    assert.ok(cari.headers.getSetCookie().some((x) => /^s78_cari_petani=[A-Za-z0-9_-]{22}\.Wayan; Path=\/aplikasi\/petani; Max-Age=3600; HttpOnly; SameSite=Lax/.test(x)));
    assert.deepEqual(await nama('?klaster=C&cari=1'), ['Wayan Bali']);
    assert.deepEqual(await nama('?cari=1'), ['Wayan Bali']);
    const ekspor = uraiCsv((await d.get('/aplikasi/petani/ekspor.csv?cari=1')).teks, ',');
    assert.deepEqual(ekspor.slice(1).map((x) => x[1]), ['Wayan Bali'], 'ekspor memakai saringan yang sama');
    assert.equal((await d.get('/aplikasi/petani')).headers.getSetCookie().some((x) => /^s78_cari_petani=;/.test(x)), true, 'cookie cari dihapus saat saringan direset');
    const like = await d.post('/aplikasi/petani/saring', { _csrf: token, q: '%' });
    assert.equal(like.status, 303);
    assert.deepEqual(await nama('?cari=1'), [], 'karakter % di-escape dalam LIKE');
    // Paginasi 25.
    const e = await penggunaBaru(s.base, { email: 'banyak@contoh.id', ip: '10.90.0.11' });
    const uidE = s.db.nilai('SELECT id FROM pengguna WHERE email = ?', 'banyak@contoh.id');
    s.db.tx(() => {
      for (let i = 0; i < 27; i++) s.db.sisip('petani', { pengguna_id: uidE, nama: `Petani ${String(i).padStart(2, '0')}`, provinsi: 'jawa-timur', pekerjaan: 'buruh-tani', persetujuan: 1 });
    });
    const h1 = await e.get('/aplikasi/petani');
    assert.match(teksPolos(h1.teks), /27 petani · halaman 1 dari 2/);
    assert.match(h1.teks, /href="\/aplikasi\/petani\?hal=2" rel="next"/);
    assert.ok(teksPolos((await e.get('/aplikasi/petani?hal=2')).teks).includes('Petani 26'));
  });

  test('peta: SVG provinsi berwarna jumlah petani, titik bidang berklaster, legenda, tabel provinsi × klaster', async () => {
    const r = await a.get('/aplikasi/petani/peta');
    assert.equal(r.status, 200);
    assert.match(r.teks, /<svg class="peta-svg" viewBox="[\d. ]+" xmlns="http:\/\/www\.w3\.org\/2000\/svg" role="group"/);
    const nJatim = s.db.nilai("SELECT COUNT(*) FROM petani WHERE pengguna_id = ? AND provinsi = 'jawa-timur'", uidA);
    assert.ok(nJatim >= 5 && nJatim < 20);
    assert.match(r.teks, new RegExp(`<a class="prov pj-2" href="/aplikasi/petani\\?provinsi=jawa-timur" aria-label="Jawa Timur: ${nJatim} petani, \\d+ bidang">`));
    assert.match(r.teks, /<g class="titik k-a">/);
    assert.match(r.teks, /<span class="isi-sampel pj-1" aria-hidden="true"><\/span>1–4 petani/);
    assert.match(r.teks, /<caption>Petani per provinsi dan klaster<\/caption>/);
    assert.match(r.teks, /geoBoundaries/);
    assert.ok(!/\sstyle=|\son[a-z]+=/i.test(r.teks), 'tanpa atribut style/on*');
    const nasional = await a.get('/aplikasi/petani/peta?skala=nasional');
    assert.match(nasional.teks, /viewBox="0 0 1000 379"/);
    // Pengguna tanpa petani: halaman tetap tampil.
    const baru = await penggunaBaru(s.base, { email: 'peta-kosong@contoh.id', ip: '10.90.0.12' });
    const k = await baru.get('/aplikasi/petani/peta');
    assert.equal(k.status, 200);
    assert.match(teksPolos(k.teks), /Belum ada petani/);
  });

  test('XSS: muatan di setiap isian petani & lahan tampil ter-escape (daftar, detail, formulir, peta, hapus, dasbor, admin)', async () => {
    const x = await penggunaBaru(s.base, { email: 'xss-petani@contoh.id', ip: '10.90.0.13' });
    const id = await buatPetani(x, {
      nama: `Nama ${XSS}`, alamat: XSS, desa: XSS, kecamatan: XSS, telepon: '', email: '', pekerjaan: 'lainnya', pekerjaan_lain: XSS.slice(0, 40), kelompok_tani: XSS, catatan: XSS,
      l_nama: XSS, l_komoditas_lain: XSS.slice(0, 50), l_catatan: XSS, l_lat: '-7.9', l_lng: '112.6'
    });
    const lid = s.db.nilai('SELECT id FROM petani_lahan WHERE petani_id = ?', id);
    for (const p of ['/aplikasi/petani', `/aplikasi/petani/${id}`, `/aplikasi/petani/${id}/ubah`, `/aplikasi/petani/${id}/hapus`, `/aplikasi/petani/${id}/lahan/${lid}/ubah`,
      `/aplikasi/petani/${id}/lahan/${lid}/hapus`, '/aplikasi/petani/peta', '/aplikasi/', '/aplikasi/ekspor']) {
      const r = await x.get(p);
      assert.equal(r.status, 200, p);
      cekAman(r.teks, p);
    }
    assert.ok((await x.get(`/aplikasi/petani/${id}`)).teks.includes(XSS_ESC), 'muatan tampil (uji bermakna)');
    for (const p of ['/aplikasi/petani', `/aplikasi/petani/${id}`, '/aplikasi/admin']) cekAman((await adm.get(p)).teks, `admin ${p}`);
    const r422 = await x.kirim('/aplikasi/petani/baru', null, { ...DASAR, nama: XSS, provinsi: XSS, kabupaten_kode: XSS, l_komoditas: XSS, l_luas_m2_satuan: XSS, l_lat: XSS });
    assert.equal(r422.status, 422);
    cekAman(r422.teks, 'formulir 422');
  });

  test('dasbor menampilkan ringkasan pendataan; hapus lahan & petani (konfirmasi, kaskade, audit)', async () => {
    const t = teksPolos((await a.get('/aplikasi/')).teks);
    assert.match(t, /Pendataan petani \d+ petani · \d+ bidang lahan/);
    const lahan = s.db.all('SELECT id FROM petani_lahan WHERE petani_id = ? ORDER BY id', idPetani);
    const konfirmasi = await a.get(`/aplikasi/petani/${idPetani}/lahan/${lahan[0].id}/hapus`);
    assert.equal(konfirmasi.status, 200);
    assert.match(teksPolos(konfirmasi.teks), /Hapus lahan “Sawah blok A”/);
    assert.equal((await a.kirim(`/aplikasi/petani/${idPetani}/lahan/${lahan[0].id}/hapus`, null, {})).status, 303);
    assert.equal(s.db.nilai('SELECT COUNT(*) FROM petani_lahan WHERE petani_id = ?', idPetani), 1);
    assert.equal(s.db.nilai("SELECT COUNT(*) FROM log_audit WHERE aksi = 'lahan-petani-hapus' AND objek_id = ?", lahan[0].id), 1);
    const kp = await a.get(`/aplikasi/petani/${idPetani}/hapus`);
    assert.match(teksPolos(kp.teks), /beserta 1 bidang lahannya akan dihapus permanen/);
    const h = await a.kirim(`/aplikasi/petani/${idPetani}/hapus`, null, {});
    assert.equal(h.status, 303);
    assert.equal(h.lokasi, '/aplikasi/petani');
    assert.equal(s.db.nilai('SELECT COUNT(*) FROM petani WHERE id = ?', idPetani), 0);
    assert.equal(s.db.nilai('SELECT COUNT(*) FROM petani_lahan WHERE petani_id = ?', idPetani), 0, 'lahan ikut terhapus');
    assert.equal(s.db.nilai("SELECT COUNT(*) FROM log_audit WHERE aksi = 'petani-hapus' AND objek_id = ?", idPetani), 1);
    assert.equal((await a.get(`/aplikasi/petani/${idPetani}`)).status, 404);
  });

  test('hapus akun pencatat ikut menghapus petani & lahannya', async () => {
    const k = await penggunaBaru(s.base, { email: 'pamit-petani@contoh.id', sandi: 'sandi-pamit-123', ip: '10.90.0.14' });
    const id = await buatPetani(k, { telepon: '' });
    assert.match(teksPolos((await k.get('/aplikasi/akun/hapus')).teks), /Ikut terhapus juga 1 data petani yang Anda catat beserta 1 bidang lahannya/);
    assert.equal((await k.kirim('/aplikasi/akun/hapus', null, { sandi: 'sandi-pamit-123', yakin: '1' })).status, 303);
    assert.equal(s.db.nilai('SELECT COUNT(*) FROM petani WHERE id = ?', id), 0);
    assert.equal(s.db.nilai('SELECT COUNT(*) FROM petani_lahan WHERE petani_id = ?', id), 0);
  });
});

// -------------------------------------------------------------------- API publik

describe('API /api/petani/ringkas: agregat anonim, sel < 3 → null', () => {
  let s;
  before(async () => { s = await mulaiServer(); });
  after(async () => { await s.tutup(); });

  const api = async (kueri = '') => {
    const r = await new Klien(s.base).get(`/api/petani/ringkas${kueri}`);
    return { r, j: r.status === 200 ? JSON.parse(r.teks) : null };
  };

  test('ambang 3, provinsi < 3 petani tidak dicantumkan, tanpa nama/HP/email/koordinat, pencatat nonaktif dikeluarkan', async () => {
    let { r, j } = await api();
    assert.equal(r.status, 200);
    assert.equal(r.headers.get('access-control-allow-origin'), '*');
    assert.match(r.headers.get('cache-control'), /max-age=600/);
    assert.deepEqual(j.nasional, { petani: null, lahan: null, luas_ha: null, klaster: { A: null, B: null, C: null, tanpa: null } });
    assert.deepEqual([j.ok, j.ambang, j.provinsi], [true, 3, []]);
    const u1 = await penggunaBaru(s.base, { email: 'rahasia-u1@contoh.id', ip: '10.91.0.1' });
    const u2 = await penggunaBaru(s.base, { email: 'rahasia-u2@contoh.id', ip: '10.91.0.2' });
    for (let i = 1; i <= 3; i++) await buatPetani(u1, { nama: `Rahasia Jatim ${i}`, telepon: `0812-1111-000${i}`, email: `rahasia${i}@contoh.id`, l_lat: '-7.98', l_lng: '112.63' });
    // Petani beralamat Jawa Timur dengan lahan di DIY (jagung, tanpa klaster) + dua petani Bali (padi → C).
    await buatPetani(u2, { nama: 'Rahasia Jatim 4', telepon: '', l_komoditas: 'jagung', l_lokasi_sama: undefined, l_provinsi: 'di-yogyakarta', l_kabupaten_kode: '34.02' });
    for (let i = 1; i <= 2; i++) await buatPetani(u2, { nama: `Rahasia Bali ${i}`, telepon: '', provinsi: 'bali', kabupaten_kode: '51.71' });
    ({ r, j } = await api());
    // Bali (2 petani) tidak dicantumkan, dan Jawa Timur (4) ikut disembunyikan (supresi komplementer): bila tidak,
    // nasional − Jawa Timur membuka jumlah, luas (1 ha), dan klaster (C = 2) kedua petani Bali itu. Klaster nasional
    // memuat sel 1–2 (C = 2, tanpa = 1) → keempatnya null.
    assert.deepEqual(j.nasional, { petani: 6, lahan: 6, luas_ha: 3, klaster: { A: null, B: null, C: null, tanpa: null } });
    assert.deepEqual(j.provinsi, []);
    assert.match(j.diperbarui, /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/);
    assert.deepEqual((await api('?provinsi=bali')).j.provinsi, [], 'Bali (2 petani) disembunyikan');
    assert.deepEqual((await api('?provinsi=jawa-timur')).j.provinsi, [], 'Jawa Timur disembunyikan sebagai pelengkap');
    // Petani Bali ketiga → Bali dan Jawa Timur tampil, tanpa sisa. Jawa Timur memuat sel 1–2 (tanpa = 1) → klasternya null.
    await buatPetani(u2, { nama: 'Rahasia Bali 3', telepon: '', provinsi: 'bali', kabupaten_kode: '51.71' });
    ({ r, j } = await api());
    assert.deepEqual(j.provinsi, [
      { provinsi: 'jawa-timur', nama: 'Jawa Timur', petani: 4, lahan: 4, luas_ha: 2, klaster: { A: null, B: null, C: null, tanpa: null } },
      { provinsi: 'bali', nama: 'Bali', petani: 3, lahan: 3, luas_ha: 1.5, klaster: { A: null, B: null, C: 3, tanpa: null } }
    ]);
    assert.deepEqual(j.nasional, { petani: 7, lahan: 7, luas_ha: 3.5, klaster: { A: null, B: null, C: null, tanpa: null } });
    // Tanpa data pribadi: kunci terbatas & isi tidak memuat nama, HP, email, koordinat, atau id.
    assert.deepEqual(Object.keys(j).sort(), ['ambang', 'diperbarui', 'nasional', 'ok', 'provinsi']);
    for (const p of j.provinsi) assert.deepEqual(Object.keys(p).sort(), ['klaster', 'lahan', 'luas_ha', 'nama', 'petani', 'provinsi']);
    for (const terlarang of ['Rahasia', 'rahasia', '0812', '81211', '@contoh.id', '-7.98', '112.63', 'lat', 'lng', '"id"', 'telepon', 'email', 'alamat', 'Krajan', 'Sumbersari']) {
      assert.ok(!r.teks.includes(terlarang), `bocor: ${terlarang}`);
    }
    // ?provinsi= hanya menyaring daftar provinsi; slug tak sah → 400 JSON.
    assert.deepEqual((await api('?provinsi=jawa-timur')).j.provinsi.map((p) => p.provinsi), ['jawa-timur']);
    assert.deepEqual((await api('?provinsi=jawa-timur')).j.nasional, j.nasional, 'nasional tidak bergantung parameter');
    const salah = await api('?provinsi=../x');
    assert.equal(salah.r.status, 400);
    assert.deepEqual(Object.keys(JSON.parse(salah.r.teks)).sort(), ['galat', 'ok']);
    // Pencatat nonaktif dikeluarkan.
    s.db.run('UPDATE pengguna SET aktif = 0 WHERE email = ?', 'rahasia-u2@contoh.id');
    ({ j } = await api());
    assert.deepEqual(j.nasional, { petani: 3, lahan: 3, luas_ha: 1.5, klaster: { A: 3, B: null, C: null, tanpa: null } });
    // Fungsi murni sama dengan keluaran HTTP.
    assert.deepEqual(ringkasPublik(s.db, s.app.data).nasional, j.nasional);
    assert.equal((await fetch(s.base + '/api/petani/ringkas', { method: 'POST' })).status, 405);
    assert.equal((await fetch(s.base + '/api/petani/ringkas', { method: 'OPTIONS' })).status, 204);
    assert.ok(muatPetani(s.db, s.app.data, { hanyaAktif: true }).length === 3);
  });
});

// -------------------------------------------------------------------- integrasi uji tanah & OPT

describe('integrasi: status kesuburan di uji tanah; datalist & tautan OPT', () => {
  let s;
  let k;
  before(async () => {
    s = await mulaiServer();
    k = await penggunaBaru(s.base, { email: 'integrasi@contoh.id', ip: '10.92.0.1' });
  });
  after(async () => { await s.tutup(); });

  test('detail uji tanah: baris "Status kesuburan (PPT 1995)" bila lengkap, atau parameter yang kurang', async () => {
    const lahan = await buatLahan(k);
    const lengkap = await k.kirim(`/aplikasi/lahan/${lahan}/uji-tanah/baru`, null, { tanggal: '2026-09-01', metode: 'lab', ktk: '30', kb: '70', p2o5_hcl: '45', k2o_hcl: '45', c_organik: '4' });
    assert.equal(lengkap.status, 303);
    const t = teksPolos((await k.get(lengkap.lokasi)).teks);
    assert.match(t, /Status kesuburan \(PPT 1995\) Tinggi Aturan 1: ≥ 2 T tanpa R · Klaster A — potensi tinggi/);
    const kurang = await k.kirim(`/aplikasi/lahan/${lahan}/uji-tanah/baru`, null, { tanggal: '2026-09-02', metode: 'lab', ph_h2o: '6', ktk: '30' });
    assert.match(teksPolos((await k.get(kurang.lokasi)).teks), /Status kesuburan \(PPT 1995\) — Belum lengkap — isi juga Kejenuhan basa, P₂O₅ HCl 25%, K₂O HCl 25%, C-organik\./);
  });

  test('pengamatan OPT: datalist dari /data/opt.json sesuai komoditas (fallback semua) + kategori; nama cocok ditautkan', async () => {
    const lahan = await buatLahan(k, { luas_m2: '5000' });
    const padi = await buatMusim(k, lahan, { luas_tanam_m2: '1000' });
    const f = await k.get(`/aplikasi/musim/${padi}/opt/baru`);
    assert.match(f.teks, /<option value="Blas" data-kategori="penyakit"><\/option>/);
    assert.match(f.teks, /<option value="Wereng batang cokelat" data-kategori="hama"><\/option>/);
    assert.match(f.teks, /<option value="Teki" data-kategori="gulma"><\/option>/);
    assert.ok(!f.teks.includes('Ulat grayak jagung') && !f.teks.includes('Antraknosa'), 'hanya OPT padi');
    assert.match(f.teks, /data-opt-otomatis="jenis_opt"/);
    assert.match(f.teks, /href="\/opt\/tanaman\/padi-sawah\/"/);
    const jagung = await buatMusim(k, lahan, { komoditas: 'jagung', pola_tanam: 'baris-75x20', luas_tanam_m2: '1000' });
    const fj = (await k.get(`/aplikasi/musim/${jagung}/opt/baru`)).teks;
    assert.ok(fj.includes('Ulat grayak jagung') && fj.includes('value="Teki"') && !fj.includes('Wereng batang cokelat'));
    const lain = await buatMusim(k, lahan, { komoditas: 'lainnya', komoditas_label: 'Kopi', pola_tanam: 'lainnya', luas_tanam_m2: '1000' });
    const fl = (await k.get(`/aplikasi/musim/${lain}/opt/baru`)).teks;
    assert.equal((fl.match(/data-kategori="/g) || []).length, 5, 'tanpa OPT khusus → semua OPT');
    await buatAnak(k, padi, 'opt', { tanggal: '2026-07-15', jenis_opt: 'hama', nama_opt: 'wereng batang cokelat' });
    await buatAnak(k, padi, 'opt', { tanggal: '2026-07-16', jenis_opt: 'hama', nama_opt: 'WBC' });
    await buatAnak(k, padi, 'opt', { tanggal: '2026-07-17', jenis_opt: 'hama', nama_opt: 'Tikus sawah' });
    const d = await k.get(`/aplikasi/musim/${padi}`);
    assert.match(d.teks, /<a href="\/opt\/hama\/wereng-batang-cokelat\/">wereng batang cokelat<\/a>/);
    assert.match(d.teks, /<a href="\/opt\/hama\/wereng-batang-cokelat\/">WBC<\/a>/);
    assert.ok(!/<a [^>]*>Tikus sawah<\/a>/.test(d.teks), 'nama yang tidak cocok tidak ditautkan');
  });
});

// -------------------------------------------------------------------- tanpa data situs baru

describe('tanpa wilayah/potensi/peta/opt/aturan: formulir tetap jalan, kabupaten teks bebas, klaster "–"', () => {
  let s;
  let dir;
  const asliWarn = console.warn;
  before(async () => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 's78publik-'));
    fs.mkdirSync(path.join(dir, 'data'));
    for (const f of ['komoditas.json', 'kriteria-tanah.json', 'satuan.json', 'tanah.json', 'pupuk.json']) fs.copyFileSync(path.join(FIXTURE_PUBLIC, 'data', f), path.join(dir, 'data', f));
    console.warn = () => {}; // berkas data situs yang belum ada memang diperingatkan di log
    s = await mulaiServer({}, { PUBLIC_DIR: dir });
  });
  after(async () => {
    await s.tutup();
    console.warn = asliWarn;
    fs.rmSync(dir, { recursive: true, force: true });
  });

  test('provinsi dari wilayah.mjs, kabupaten isian teks, klaster tanpa data, peta & API tetap tampil', async () => {
    const k = await penggunaBaru(s.base, { email: 'tanpa-data@contoh.id', ip: '10.93.0.1' });
    const f = await k.get('/aplikasi/petani/baru');
    assert.equal(f.status, 200);
    assert.match(f.teks, /<input[^>]+name="kabupaten"/);
    assert.ok(!f.teks.includes('name="kabupaten_kode"'));
    assert.equal((f.teks.match(/<select[^>]+name="provinsi"[\s\S]*?<\/select>/)[0].match(/<option value="[a-z-]+">/g) || []).length, 38);
    const r = await k.kirim('/aplikasi/petani/baru', null, { ...DASAR, kabupaten_kode: undefined, kabupaten: 'Kabupaten Malang', telepon: '' });
    assert.equal(r.status, 303, teksPolos(r.teks).slice(0, 500));
    const id = idDariLokasi(r.lokasi);
    assert.deepEqual({ ...s.db.get('SELECT kabupaten, kabupaten_kode, provinsi FROM petani WHERE id = ?', id) }, { kabupaten: 'Kabupaten Malang', kabupaten_kode: null, provinsi: 'jawa-timur' });
    assert.match(teksPolos((await k.get(`/aplikasi/petani/${id}`)).teks), /Klaster petani – Tanpa klaster/);
    const peta = await k.get('/aplikasi/petani/peta');
    assert.equal(peta.status, 200);
    assert.match(teksPolos(peta.teks), /Peta belum tersedia/);
    assert.equal((await new Klien(s.base).get('/api/petani/ringkas')).status, 200);
  });
});

// -------------------------------------------------------------------- migrasi

describe('migrasi v1 → v2 pada basis data lama berisi data', () => {
  let dir;
  const asliWarn = console.warn;
  before(() => { dir = fs.mkdtempSync(path.join(os.tmpdir(), 's78migrasi-')); });
  after(() => {
    console.warn = asliWarn;
    try { fs.rmSync(dir, { recursive: true, force: true }); } catch { /* Windows: berkas WAL kadang masih terkunci */ }
  });

  /** Isi semua tabel v1 (kecuali sesi & batas laju) sebagai potret pembanding. */
  const potret = (db) => JSON.stringify(['pengguna', 'lahan', 'uji_tanah', 'musim_tanam', 'kegiatan', 'pengamatan_opt', 'panen', 'log_audit'].map((t) => db.all(`SELECT * FROM ${t} ORDER BY id`)));

  async function buatDbV1(file) {
    const db = new Db(file); // konstruktor tidak menjalankan migrasi
    db.raw.exec(MIGRASI_SQL[0]);
    db.raw.exec('PRAGMA user_version = 1');
    // Waktu kini: server membersihkan log audit > 400 hari saat mulai (bukan bagian dari migrasi).
    const t = new Date().toISOString();
    const hash = await hashSandi('sandi-lama-12345');
    const uid = Number(db.run("INSERT INTO pengguna (email, nama, hash_sandi, peran, profesi, provinsi, aktif, dibuat, diperbarui) VALUES (?, ?, ?, 'pengguna', 'petani', 'Jawa Timur', 1, ?, ?)", 'lama@contoh.id', 'Pengguna Lama', hash, t, t).lastInsertRowid);
    const lid = Number(db.run("INSERT INTO lahan (pengguna_id, nama, luas_m2, jenis_lahan, kepemilikan, lat, lng, provinsi, dibuat, diperbarui) VALUES (?, 'Sawah Warisan', 2500, 'sawah-irigasi', 'garapan', -7.5, 112.5, 'Jawa Timur', ?, ?)", uid, t, t).lastInsertRowid);
    db.run("INSERT INTO uji_tanah (lahan_id, tanggal, metode, ph_h2o, ktk, kb, dibuat, diperbarui) VALUES (?, '2025-05-01', 'lab', 6.1, 22, 55, ?, ?)", lid, t, t);
    const mid = Number(db.run("INSERT INTO musim_tanam (lahan_id, komoditas, komoditas_label, luas_tanam_m2, status, bagikan_riset, dibuat, diperbarui) VALUES (?, 'padi-sawah', 'Padi sawah', 2500, 'selesai', 1, ?, ?)", lid, t, t).lastInsertRowid);
    db.run("INSERT INTO kegiatan (musim_id, tanggal, jenis, biaya_rp, dibuat, diperbarui) VALUES (?, '2025-01-10', 'tanam', 500000, ?, ?)", mid, t, t);
    db.run("INSERT INTO pengamatan_opt (musim_id, tanggal, jenis_opt, nama_opt, dibuat, diperbarui) VALUES (?, '2025-02-01', 'hama', 'Tikus sawah', ?, ?)", mid, t, t);
    db.run("INSERT INTO panen (musim_id, tanggal, luas_panen_m2, hasil_kg, bentuk_hasil, dibuat, diperbarui) VALUES (?, '2025-04-20', 2500, 1500, 'GKP', ?, ?)", mid, t, t);
    db.run("INSERT INTO log_audit (pengguna_id, aksi, objek, objek_id, waktu, ip) VALUES (?, 'buat', 'lahan', ?, ?, '127.0.0.1')", uid, lid, t);
    const p = potret(db);
    db.close();
    return { uid, potret: p };
  }

  test('bukaDb menerapkan v2: data lama utuh, tabel petani berfungsi (CHECK, CASCADE); CLI migrasi; server pada DB lama', async () => {
    assert.equal(VERSI_SKEMA, 2);
    const file = path.join(dir, 'lama.db');
    const { uid, potret: sebelum } = await buatDbV1(file);
    fs.copyFileSync(file, path.join(dir, 'lama-cli.db'));
    fs.copyFileSync(file, path.join(dir, 'lama-server.db'));

    const db = bukaDb(file, { migrasi: false });
    assert.equal(db.versiSkema(), 1);
    assert.deepEqual(db.migrasi(), [2]);
    assert.equal(db.versiSkema(), 2);
    assert.equal(potret(db), sebelum, 'data lama utuh setelah migrasi');
    assert.deepEqual(db.migrasi(), [], 'migrasi idempoten');
    const t = new Date().toISOString();
    const pid = Number(db.run("INSERT INTO petani (pengguna_id, nama, provinsi, pekerjaan, persetujuan, dibuat, diperbarui) VALUES (?, 'Petani Baru', 'jawa-timur', 'petani-pemilik', 1, ?, ?)", uid, t, t).lastInsertRowid);
    db.run("INSERT INTO petani_lahan (petani_id, luas_m2, jenis_lahan, komoditas, kepemilikan, status_kepemilikan, provinsi, dibuat, diperbarui) VALUES (?, 100, 'pekarangan', 'cabai-rawit', 'milik', 'belum', 'jawa-timur', ?, ?)", pid, t, t);
    assert.throws(() => db.run("INSERT INTO petani (pengguna_id, nama, provinsi, pekerjaan, persetujuan, dibuat, diperbarui) VALUES (?, 'Tanpa Setuju', 'bali', 'lainnya', 0, ?, ?)", uid, t, t), /CHECK/);
    assert.throws(() => db.run("INSERT INTO petani_lahan (petani_id, luas_m2, jenis_lahan, komoditas, kepemilikan, status_kepemilikan, provinsi, lat, lng, dibuat, diperbarui) VALUES (?, 100, 'kebun', 'kopi', 'milik', 'shm', 'bali', 20, 115, ?, ?)", pid, t, t), /CHECK/, 'lintang di luar Indonesia ditolak DB');
    assert.throws(() => db.run("INSERT INTO petani_lahan (petani_id, luas_m2, jenis_lahan, komoditas, kepemilikan, status_kepemilikan, provinsi, dibuat, diperbarui) VALUES (?, 0, 'kebun', 'kopi', 'milik', 'shm', 'bali', ?, ?)", pid, t, t), /CHECK/, 'luas 0 ditolak DB');
    const indeks = db.all("SELECT name FROM sqlite_master WHERE type = 'index' AND name LIKE 'idx_petani%' ORDER BY name").map((r) => r.name);
    assert.deepEqual(indeks, ['idx_petani_lahan_petani', 'idx_petani_lahan_provinsi', 'idx_petani_pengguna', 'idx_petani_provinsi']);
    db.run('DELETE FROM pengguna WHERE id = ?', uid);
    assert.deepEqual([db.nilai('SELECT COUNT(*) FROM petani'), db.nilai('SELECT COUNT(*) FROM petani_lahan')], [0, 0], 'CASCADE pengguna → petani → lahan');
    db.close();

    const cli = spawnSync(process.execPath, ['--no-warnings=ExperimentalWarning', path.join(ROOT, 'app', 'cli.mjs'), 'migrasi'], {
      env: { ...process.env, DB_PATH: path.join(dir, 'lama-cli.db'), SESSION_SECRET: '' }, cwd: ROOT, encoding: 'utf8'
    });
    assert.equal(cli.status, 0, cli.stderr);
    assert.match(cli.stdout, /Migrasi diterapkan: 2 \(versi 1 → 2\)\./);

    // Server langsung pada DB v1: migrasi saat mulai, pengguna lama masuk dan mendata petani.
    const s = await mulaiServer({}, { DB_PATH: path.join(dir, 'lama-server.db') });
    try {
      assert.equal(s.db.versiSkema(), 2);
      assert.equal(potret(s.db), sebelum);
      const k = new Klien(s.base, { ip: '10.94.0.1' });
      assert.equal((await k.kirim('/aplikasi/masuk', null, { email: 'lama@contoh.id', sandi: 'sandi-lama-12345' })).status, 303);
      assert.ok((await k.get('/aplikasi/lahan')).teks.includes('Sawah Warisan'));
      const id = await buatPetani(k, { telepon: '' });
      assert.equal(s.db.nilai('SELECT pengguna_id FROM petani WHERE id = ?', id), uid);
      assert.match(teksPolos((await k.get('/aplikasi/lahan/1')).teks), /Garapan \(tanah negara\/perusahaan\)/, 'nilai kepemilikan lama tetap terbaca');
    } finally {
      await s.tutup();
    }
  });
});

// -------------------------------------------------------------------- reviu keamanan & privasi (celah yang ditutup)

const KK = ['A', 'B', 'C', 'tanpa'];
const kecil = (n) => n > 0 && n < 3;

/**
 * Penyerang yang hanya melihat keluaran /api/petani/ringkas mencoba menghitung sel tersembunyi dari relasi linear
 * antarangka yang tampil — nasional = Σ provinsi + sisa (provinsi tersembunyi), petani provinsi = Σ klaster, kolom
 * klaster, kolom bidang & luas — ditambah aturan publik bahwa sisa tidak pernah berisi 1–2 petani/bidang.
 * Kembalikan daftar sel 1–2 (atau luas dari < 3 bidang) yang berhasil dihitung.
 */
function serangRingkas(j) {
  const bocor = [];
  const n = j.nasional;
  if (n.petani === null) {
    if (j.provinsi.length || n.lahan !== null || n.luas_ha !== null || KK.some((k) => n.klaster[k] !== null)) bocor.push('nasional < 3 petani, tetapi ada angka tampil');
    return bocor;
  }
  const P = j.provinsi;
  const tertutup = (r) => KK.every((k) => r.klaster[k] === null);
  // 1. Baris: sel klaster null = petani − Σ sel tampil (bila hanya sebagian sel yang null).
  for (const r of [...P, { provinsi: 'nasional', ...n }]) {
    const nul = KK.filter((k) => r.klaster[k] === null);
    const sisaBaris = r.petani - KK.reduce((t, k) => t + (r.klaster[k] ?? 0), 0);
    if (nul.length && !tertutup(r) && sisaBaris !== 0) bocor.push(`${r.provinsi}: ${nul.join('+')} = ${sisaBaris} (baris)`);
  }
  // 2. Sisa = nasional − Σ provinsi tampil.
  const sisa = n.petani - P.reduce((t, p) => t + p.petani, 0);
  if (kecil(sisa)) bocor.push(`sisa petani = ${sisa}`);
  // 3. Kolom klaster: nasional.k − Σ sel tampil = Σ sel provinsi yang klasternya tertutup + sisa.k.
  for (const k of KK) {
    if (n.klaster[k] === null) continue;
    const d = n.klaster[k] - P.reduce((t, p) => t + (p.klaster[k] ?? 0), 0);
    const tak = [...P.filter(tertutup).map((p) => p.provinsi), ...(sisa > 0 ? ['sisa'] : [])];
    if (tak.length === 1 && kecil(d)) bocor.push(`${tak[0]}.${k} = ${d} (kolom)`);
  }
  // 4. Kolom bidang: provinsi bernilai null berisi 0–2 bidang; sisa 0 atau ≥ 3 bidang (aturan publik).
  if (n.lahan !== null) {
    const d = n.lahan - P.reduce((t, p) => t + (p.lahan ?? 0), 0);
    const nul = P.filter((p) => p.lahan === null).map((p) => p.provinsi);
    if (!nul.length && sisa > 0 && kecil(d)) bocor.push(`sisa bidang = ${d}`);
    if (nul.length === 1 && kecil(d)) bocor.push(`${nul[0]}.lahan = ${d} (kolom)`); // d < 3 ⇒ sisa pasti 0
    if (nul.length > 1 && sisa === 0 && d === 2 * nul.length) bocor.push(`${nul.join('+')} masing-masing 2 bidang`);
  }
  // 5. Kolom luas: luas provinsi null (< 3 bidang) terbuka bila tidak ada sisa yang ikut menampungnya.
  if (n.luas_ha !== null && sisa === 0) {
    const nul = P.filter((p) => p.luas_ha === null);
    const d = n.luas_ha - P.reduce((t, p) => t + (p.luas_ha ?? 0), 0);
    if (nul.length && d > 0.05 * (P.length + 1)) bocor.push(`luas ${nul.map((p) => p.provinsi).join('+')} ≈ ${d.toFixed(1)} ha dari < 3 bidang`);
  }
  return bocor;
}

/** PRNG deterministik (mulberry32) agar uji acak dapat diulang. */
function prng(benih) {
  let a = benih >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const UJI_KLASTER = {
  A: { ktk: 30, kb: 70, p2o5_hcl: 45, k2o_hcl: 45, c_organik: 4 },
  B: { ktk: 30, kb: 70, p2o5_hcl: 25, k2o_hcl: 15, c_organik: 2.5 },
  C: { ktk: 10, kb: 30, p2o5_hcl: 45, k2o_hcl: 45, c_organik: 4 }
};

/** Isi basis data langsung dari [provinsi, klaster, jumlah bidang, luas per bidang m²] (tanpa bidang → tanpa klaster). */
function isiPetani(db, uid, daftar) {
  db.tx(() => {
    for (const [provinsi, klaster, bidang, luasM2 = 5000] of daftar) {
      const pid = db.sisip('petani', { pengguna_id: uid, nama: 'Rahasia Acak', provinsi, pekerjaan: 'buruh-tani', persetujuan: 1, telepon: '081234567890' });
      for (let i = 0; i < bidang; i++) {
        db.sisip('petani_lahan', {
          petani_id: pid, luas_m2: luasM2, jenis_lahan: 'sawah-irigasi', komoditas: 'padi-sawah', kepemilikan: 'milik', status_kepemilikan: 'shm',
          // Tanpa klaster: padi di provinsi yang tidak ada di potensi.json; A/B/C: uji tanah lengkap (PPT 1995).
          ...(klaster === 'tanpa' ? { provinsi: 'papua' } : { provinsi, ...UJI_KLASTER[klaster] })
        });
      }
    }
  });
}

/** Kebenaran dasar (tanpa supresi) dari daftar yang sama. */
function kebenaran(daftar) {
  const baru = () => ({ petani: 0, lahan: 0, luas: 0, klaster: { A: 0, B: 0, C: 0, tanpa: 0 } });
  const nas = baru();
  const prov = new Map();
  for (const [p, k, bidang, luasM2 = 5000] of daftar) {
    if (!prov.has(p)) prov.set(p, baru());
    for (const a of [nas, prov.get(p)]) {
      a.petani++;
      a.lahan += bidang;
      a.luas += bidang * luasM2;
      a.klaster[bidang ? k : 'tanpa']++;
    }
  }
  return { nas, prov };
}

/** Setiap angka yang tampil = nilai sebenarnya dan ≥ 3; luas ≈ sebenarnya (dibulatkan 0,1 ha). */
function cekTerbit(j, benar) {
  const cek = (pub, a, nama) => {
    for (const [kunci, v, harap] of [['petani', pub.petani, a.petani], ['lahan', pub.lahan, a.lahan], ...KK.map((k) => [`klaster.${k}`, pub.klaster[k], a.klaster[k]])]) {
      if (v === null) continue;
      assert.equal(v, harap, `${nama}.${kunci}`);
      assert.ok(v >= 3, `${nama}.${kunci} = ${v} tampil padahal < 3`);
    }
    if (pub.luas_ha !== null) assert.ok(Math.abs(pub.luas_ha - a.luas / 10000) <= 0.05 + 1e-9, `${nama}.luas_ha`);
  };
  cek(j.nasional, benar.nas, 'nasional');
  for (const p of j.provinsi) cek(p, benar.prov.get(p.provinsi), p.provinsi);
}

describe('reviu keamanan pendataan petani: API tahan pengurangan, validasi, cookie cari, mailto, CSV, IDOR', () => {
  let s;
  let k;
  let uid;
  before(async () => {
    s = await mulaiServer();
    k = await penggunaBaru(s.base, { email: 'reviu-petani@contoh.id', ip: '10.95.0.1' });
    uid = s.db.nilai('SELECT id FROM pengguna WHERE email = ?', 'reviu-petani@contoh.id');
  });
  after(async () => { await s.tutup(); });
  const kosongkan = () => s.db.run('DELETE FROM petani'); // ON DELETE CASCADE ke petani_lahan
  const api = async () => JSON.parse((await new Klien(s.base).get('/api/petani/ringkas')).teks);
  const NULL4 = { A: null, B: null, C: null, tanpa: null };

  test('API ringkas: nasional − provinsi, petani provinsi − klaster lain, dan kolom klaster/bidang tidak lagi membuka sel 1–2', async () => {
    const kasus = {
      // Dulu: nasional − Jawa Timur = luas (7 ha) & klaster satu-satunya petani Bali.
      sisa: [...Array(4).fill(['jawa-timur', 'A', 1]), ['bali', 'C', 1, 70000]],
      // Dulu: DIY A 3, B 3, tanpa 3, C null → C = 10 − 9 = 1.
      baris: [...Array(3).fill(['di-yogyakarta', 'A', 1]), ...Array(3).fill(['di-yogyakarta', 'B', 1]), ...Array(3).fill(['di-yogyakarta', 'tanpa', 1]), ['di-yogyakarta', 'C', 1]],
      // Dulu: Jawa Timur C (null) = nasional C 5 − Jawa Tengah C 3 = 2.
      kolom: [...Array(3).fill(['jawa-timur', 'A', 1]), ...Array(2).fill(['jawa-timur', 'C', 1]), ...Array(3).fill(['jawa-tengah', 'C', 1])],
      // Dulu: bidang Jawa Timur (null) = nasional 5 − Jawa Tengah 3 = 2, beserta luasnya.
      bidang: [['jawa-timur', 'A', 2], ['jawa-timur', 'A', 0], ['jawa-timur', 'A', 0], ...Array(3).fill(['jawa-tengah', 'A', 1])]
    };
    const harap = {
      sisa: (j) => { assert.deepEqual(j.provinsi, []); assert.deepEqual(j.nasional, { petani: 5, lahan: 5, luas_ha: 9, klaster: NULL4 }); },
      baris: (j) => assert.deepEqual(j.provinsi.map((p) => [p.provinsi, p.klaster]), [['di-yogyakarta', NULL4]]),
      kolom: (j) => {
        assert.deepEqual(j.provinsi.map((p) => [p.provinsi, p.klaster]), [['jawa-timur', NULL4], ['jawa-tengah', { ...NULL4, C: 3 }]]);
        assert.deepEqual(j.nasional.klaster, NULL4);
      },
      bidang: (j) => {
        assert.deepEqual(j.provinsi.find((p) => p.provinsi === 'jawa-timur'), { provinsi: 'jawa-timur', nama: 'Jawa Timur', petani: 3, lahan: null, luas_ha: null, klaster: NULL4 });
        assert.deepEqual([j.nasional.lahan, j.nasional.luas_ha], [null, null]);
      }
    };
    for (const [nama, daftar] of Object.entries(kasus)) {
      kosongkan();
      isiPetani(s.db, uid, daftar);
      const j = await api();
      assert.deepEqual(serangRingkas(j), [], `${nama}: ${JSON.stringify(j)}`);
      cekTerbit(j, kebenaran(daftar));
      harap[nama](j);
    }
  });

  test('API ringkas, 300 data acak (benih tetap): setiap angka tampil benar dan ≥ 3; penyerang tidak menemukan sel 1–2', () => {
    const r = prng(20261119);
    const PROV = ['jawa-timur', 'jawa-tengah', 'bali', 'di-yogyakarta', 'aceh', 'banten'];
    for (let i = 0; i < 300; i++) {
      const n = Math.floor(r() * 32);
      const daftar = Array.from({ length: n }, () => [PROV[Math.floor(r() * (1 + Math.floor(r() * PROV.length)))], KK[Math.floor(r() * 4)], Math.floor(r() * 3), 100 + Math.floor(r() * 20000)]);
      kosongkan();
      isiPetani(s.db, uid, daftar);
      const j = ringkasPublik(s.db, s.app.data);
      assert.deepEqual(serangRingkas(j), [], `data #${i}: ${JSON.stringify(daftar)} → ${JSON.stringify(j)}`);
      cekTerbit(j, kebenaran(daftar));
    }
    kosongkan();
  });

  test('API ringkas: slug yang lolos pola tetapi bukan provinsi tidak memaksa hitung ulang (satu tembolok untuk semua parameter)', async () => {
    const sc = await mulaiServer({ cacheApiMs: 60000 });
    try {
      await penggunaBaru(sc.base, { email: 'tembolok@contoh.id', ip: '10.95.1.1' });
      const uidT = sc.db.nilai('SELECT id FROM pengguna WHERE email = ?', 'tembolok@contoh.id');
      isiPetani(sc.db, uidT, Array(3).fill(['jawa-timur', 'A', 1]));
      const ambilApi = async (q) => JSON.parse((await new Klien(sc.base).get(`/api/petani/ringkas${q}`)).teks);
      const j1 = await ambilApi('?provinsi=zzz1');
      assert.deepEqual([j1.nasional.petani, j1.provinsi], [3, []]);
      isiPetani(sc.db, uidT, Array(3).fill(['bali', 'C', 1])); // belum terlihat sampai tembolok kedaluwarsa
      for (const q of ['?provinsi=zzz2', '?provinsi=zzz3', '', '?provinsi=jawa-timur']) assert.equal((await ambilApi(q)).nasional.petani, 3, `${q || '(tanpa parameter)'}: dari tembolok`);
      assert.deepEqual((await ambilApi('?provinsi=jawa-timur')).provinsi.map((p) => p.provinsi), ['jawa-timur']);
      assert.deepEqual([...sc.app.cacheApi.keys()].filter((x) => x.startsWith('petani')), ['petani-ringkas']);
    } finally {
      await sc.tutup();
    }
  });

  test('validasi angka dibulatkan sebelum batas diperiksa: luas 0,0000000001 → 422 (dulu CHECK basis data → 500)', async () => {
    const sk = { luas: { tipe: 'luas', label: 'Luas', wajib: true, lebihDari: 0, maks: 1e9 }, ka: { tipe: 'angka', label: 'Kadar air', kurangDari: 100 } };
    assert.match(validasi(sk, { luas: '0,0000000001', luas_satuan: 'm2' }).galat.luas, /harus lebih dari 0/);
    assert.match(validasi(sk, { luas: '1', ka: '99,99999999999' }).galat.ka, /harus kurang dari 100/, 'tidak lolos lalu tersimpan 100');
    assert.equal(validasi(sk, { luas: '0,000000001' }).nilai.luas, 1e-9);
    assert.match(validasi(sk, { luas: `1${'0'.repeat(305)}`, luas_satuan: 'ha' }).galat.luas, /terlalu besar/);
    const asli = console.error;
    const log = [];
    console.error = (...x) => log.push(x.join(' '));
    try {
      const r = await k.kirim('/aplikasi/petani/baru', null, { ...DASAR, telepon: '', l_luas_m2: '0,0000000001' });
      assert.equal(r.status, 422);
      assert.match(teksPolos(r.teks), /Luas lahan harus lebih dari 0/);
    } finally {
      console.error = asli;
    }
    assert.deepEqual(log, [], 'tanpa galat 500 di log server');
  });

  test('karakter bidi & tak terlihat (LRM, RLM, ALM, LS, PS, WJ, tag) ditolak di isian petani; huruf beraksen, emoji, aksara lain tetap boleh', async () => {
    for (const kode of [0x200e, 0x200f, 0x061c, 0x2028, 0x2029, 0x2060, 0xe0041]) {
      const x = String.fromCodePoint(kode);
      assert.equal(adaKendali(`Budi${x}Santoso`), true, kode.toString(16));
      assert.equal(bersihTeks(`Budi${x}Santoso`), 'BudiSantoso', kode.toString(16));
      assert.match(validasi({ nama: { tipe: 'teks', label: 'Nama', tolakKendali: true } }, { nama: `Budi${x}Santoso` }).galat.nama || '', /karakter kendali/, kode.toString(16));
    }
    for (const ok of ['Ni Luh Putu Ayu', 'Ña Đoàn Thị', `Siti ${String.fromCodePoint(0x1f469, 0x200d, 0x1f33e)}`, 'عبد الله']) assert.equal(adaKendali(ok), false, ok);
    const n0 = s.db.nilai('SELECT COUNT(*) FROM petani');
    const r = await k.kirim('/aplikasi/petani/baru', null, { ...DASAR, telepon: '', nama: `Budi${String.fromCodePoint(0x200f)}Santoso`, alamat: `Jl. A${String.fromCodePoint(0x2028)}B` });
    assert.equal(r.status, 422);
    assert.match(teksPolos(r.teks), /Nama berisi karakter kendali/);
    assert.match(teksPolos(r.teks), /Alamat berisi karakter kendali/);
    assert.equal(s.db.nilai('SELECT COUNT(*) FROM petani'), n0);
  });

  test('email ber-"?", "&", "#" tidak menjadi parameter mailto (cc/bcc/body) di halaman detail', async () => {
    for (const email of ['x@contoh.id?bcc=mata-mata', 'x?cc=mata@contoh.id', 'a&b#c@contoh.id']) {
      const r = await k.kirim('/aplikasi/petani/baru', null, { ...DASAR, nama: `Uji Mailto ${email.length}`, telepon: '', email });
      assert.equal(r.status, 303, email);
      const d = await k.get(r.lokasi);
      const href = (d.teks.match(/href="(mailto:[^"]*)"/) || [])[1] || '';
      assert.ok(href && !/[?#&]/.test(href), `${email} → ${href}`);
      assert.equal(decodeURIComponent(href.slice('mailto:'.length)), email);
    }
  });

  test('cookie cari terikat sesi: kata cari akun lain di peramban bersama tidak dipakai/ditampilkan; keluar menghapusnya', async () => {
    const a = await penggunaBaru(s.base, { email: 'cari-a@contoh.id', ip: '10.95.0.2' });
    const b = await penggunaBaru(s.base, { email: 'cari-b@contoh.id', ip: '10.95.0.3' });
    await buatPetani(b, { nama: 'Petani Milik B', telepon: '' });
    const tokA = await a.csrf('/aplikasi/petani');
    assert.equal((await a.post('/aplikasi/petani/saring', { _csrf: tokA, q: 'Siti Rahasia' })).status, 303);
    const cookieA = a.cookies.get('s78_cari_petani');
    assert.ok(cookieA && decodeURIComponent(cookieA).endsWith('.Siti Rahasia'), cookieA);
    const kotakCari = (teks) => (teks.match(/<input type="search" value="([^"]*)"[^>]*name="q"/) || [])[1];
    // Peramban bersama: cookie cari A ikut terkirim saat B masuk.
    b.cookies.set('s78_cari_petani', cookieA);
    const t = await b.get('/aplikasi/petani?cari=1');
    assert.equal(t.status, 200);
    assert.ok(!t.teks.includes('Siti Rahasia'), 'kata cari A tidak tampil di sesi B');
    assert.equal(kotakCari(t.teks), '');
    assert.ok(teksPolos(t.teks).includes('Petani Milik B'), 'saringan A tidak diterapkan');
    // Tanda dipakai ulang untuk kata lain → diabaikan.
    b.cookies.set('s78_cari_petani', encodeURIComponent(`${decodeURIComponent(cookieA).slice(0, 22)}.Petani`));
    assert.equal(kotakCari((await b.get('/aplikasi/petani?cari=1')).teks), '');
    // Pemiliknya sendiri tetap bisa memakai pencariannya.
    assert.equal(kotakCari((await a.get('/aplikasi/petani?cari=1')).teks), undefined, 'A belum punya petani: halaman kosong tanpa saringan');
    await buatPetani(a, { nama: 'Siti Rahasia', telepon: '' });
    assert.equal(kotakCari((await a.get('/aplikasi/petani?cari=1')).teks), 'Siti Rahasia');
    // Keluar menghapus cookie cari (Path=/aplikasi/petani).
    const kel = await a.post('/aplikasi/keluar', { _csrf: tokA });
    assert.equal(kel.status, 303);
    assert.ok(kel.headers.getSetCookie().some((x) => /^s78_cari_petani=; Path=\/aplikasi\/petani; Max-Age=0/.test(x)), 'cookie cari dihapus saat keluar');
  });

  test('CSV: pemicu rumus setelah whitespace di awal sel dan bentuk lebar penuh juga dinetralkan', () => {
    const u = (c) => String.fromCodePoint(c);
    const kasus = [[' =1+1', "' =1+1"], ['  @SUM(1)', "'  @SUM(1)"], [`${u(0xa0)}=1`, `'${u(0xa0)}=1`], [' -2+3', "' -2+3"], [`${u(0x3000)}=1`, `'${u(0x3000)}=1`],
      [`${u(0xff1d)}1+1`, `'${u(0xff1d)}1+1`], [`a, ${u(0xff0b)}62`, `a, '${u(0xff0b)}62`], [' Jl. Mawar', ' Jl. Mawar'], ['Tegal - Kidul', 'Tegal - Kidul']];
    for (const [masuk, harap] of kasus) assert.equal(netralkanRumus(masuk), harap, JSON.stringify(masuk));
    const pemicu = new RegExp(`^\\s*[=+\\-@${u(0xff1d)}${u(0xff0b)}${u(0xff0d)}${u(0xff20)}]`);
    const isi = keCsv([{ id: 'a' }], kasus.map(([m]) => ({ a: m })));
    for (const pemisah of [',', ';', '\t']) for (const b of uraiCsv(isi, pemisah)) for (const sel of b) assert.ok(!pemicu.test(sel), `${JSON.stringify(pemisah)}: ${JSON.stringify(sel)}`);
  });

  test('IDOR: bidang petani lain lewat URL petani lain → 404 (pencatat sama & admin); ekspor/peta/daftar bersaringan hanya milik sendiri', async () => {
    const p1 = await buatPetani(k, { nama: 'Pemilik Bidang', telepon: '' });
    const p2 = await buatPetani(k, { nama: 'Petani Tetangga', telepon: '' });
    const l1 = s.db.nilai('SELECT id FROM petani_lahan WHERE petani_id = ?', p1);
    const adm = await penggunaBaru(s.base, { email: 'reviu-admin@contoh.id', ip: '10.95.0.5' });
    s.db.run("UPDATE pengguna SET peran = 'admin' WHERE email = ?", 'reviu-admin@contoh.id');
    const sebelum = JSON.stringify(s.db.get('SELECT * FROM petani_lahan WHERE id = ?', l1));
    for (const kl of [k, adm]) {
      const tok = await kl.csrf('/aplikasi/petani');
      for (const p of [`/aplikasi/petani/${p2}/lahan/${l1}/ubah`, `/aplikasi/petani/${p2}/lahan/${l1}/hapus`]) {
        assert.equal((await kl.get(p)).status, 404, `GET ${p}`);
        assert.equal((await kl.post(p, { _csrf: tok, ...BIDANG })).status, 404, `POST ${p}`);
      }
    }
    assert.equal(JSON.stringify(s.db.get('SELECT * FROM petani_lahan WHERE id = ?', l1)), sebelum, 'bidang tidak berpindah/berubah/terhapus');
    const lain = await penggunaBaru(s.base, { email: 'reviu-lain@contoh.id', ip: '10.95.0.4' });
    await buatPetani(lain, { nama: 'Milik Pengguna Lain', telepon: '' });
    const tokL = await lain.csrf('/aplikasi/petani');
    await lain.post('/aplikasi/petani/saring', { _csrf: tokL, q: 'Pemilik' });
    for (const q of ['', '?cari=1', '?provinsi=jawa-timur', '?kabupaten=35.07&komoditas=padi-sawah&klaster=A&kepemilikan=milik&status=shm', '?excel=1', '?skala=nasional&cari=1']) {
      for (const jalur of ['/aplikasi/petani/ekspor.csv', '/aplikasi/petani/peta', '/aplikasi/petani']) {
        const r = await lain.get(jalur + q);
        assert.equal(r.status, 200, jalur + q);
        assert.ok(!r.teks.includes('Pemilik Bidang') && !r.teks.includes('Petani Tetangga'), `${jalur}${q} membocorkan data pengguna lain`);
        if (jalur.endsWith('.csv')) assert.ok(!r.teks.split('\r\n')[0].includes('pencatat'), 'kolom pencatat hanya untuk admin');
      }
    }
  });
});
