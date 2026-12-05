// Uji unit fungsi murni: templat HTML, validasi, tafsir uji tanah, ringkasan musim, CSV, auth.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { html, raw, esc, rupiah, tglPendek, angka } from '../lib/html.mjs';
import { validasi, tanggalSah, bacaAngka, bacaKoordinat } from '../lib/validasi.mjs';
import { kelasNilai, kelasTekstur, tafsirUji } from '../lib/tafsir-tanah.mjs';
import { ringkasMusim, rencanaKebutuhan, polaDariJarak, luasPanenEfektif, perkiraanPanen, haraRealisasi } from '../lib/ringkasan.mjs';
import { keCsv } from '../lib/csv.mjs';
import { hashSandi, cocokSandi, sandiAcak, samaAman } from '../lib/auth.mjs';
import { lanjutAman } from '../routes/auth.mjs';
import { originSah, buatTokenTamu, tokenTamuSah } from '../lib/csrf.mjs';
import { ipKlien } from '../lib/http.mjs';
import { Router } from '../lib/router.mjs';
import { Cangkang } from '../lib/cangkang.mjs';
import { FIXTURE_PUBLIC } from './bantu.mjs';

const kriteria = JSON.parse(fs.readFileSync(path.join(FIXTURE_PUBLIC, 'data', 'kriteria-tanah.json'), 'utf8'));
const komoditas = JSON.parse(fs.readFileSync(path.join(FIXTURE_PUBLIC, 'data', 'komoditas.json'), 'utf8'));
const pupuk = JSON.parse(fs.readFileSync(path.join(FIXTURE_PUBLIC, 'data', 'pupuk.json'), 'utf8'));
const param = (id) => kriteria.parameter.find((p) => p.id === id);

test('html``: setiap interpolasi di-escape kecuali raw()', () => {
  const nama = '<script>alert("x")</script>';
  assert.equal(String(html`<p>${nama}</p>`), '<p>&lt;script&gt;alert(&quot;x&quot;)&lt;/script&gt;</p>');
  assert.equal(String(html`<a title="${"a' onmouseover='x"}">`), '<a title="a&#39; onmouseover=&#39;x">');
  assert.equal(String(html`<div>${raw('<b>ok</b>')}</div>`), '<div><b>ok</b></div>');
  assert.equal(String(html`<ul>${['<i>', html`<li>${'&'}</li>`]}</ul>`), '<ul>&lt;i&gt;<li>&amp;</li></ul>');
  assert.equal(String(html`${null}${undefined}${false}${0}`), '0');
  assert.equal(esc('`'), '&#96;');
});

test('format tampilan id-ID', () => {
  assert.equal(tglPendek('2026-11-19'), '19 Nov 2026');
  assert.equal(rupiah(1500000), 'Rp1.500.000');
  assert.equal(angka(1234.5, 1), '1.234,5');
});

test('angka gaya Indonesia dan koordinat', () => {
  assert.equal(bacaAngka('1.250,5'), 1250.5);
  assert.equal(bacaAngka('Rp1.500.000'), 1500000);
  assert.equal(bacaAngka('0,25'), 0.25);
  assert.equal(bacaAngka('6.5'), 6.5);
  assert.ok(Number.isNaN(bacaAngka('12abc')));
  assert.ok(Number.isNaN(bacaAngka('1e5')));
  assert.equal(bacaKoordinat('-7.250445'), -7.250445);
  assert.equal(bacaKoordinat('110.408329'), 110.408329);
  assert.equal(bacaKoordinat('110,408'), 110.408);
  assert.ok(Number.isNaN(bacaKoordinat('1.110.408')));
});

test('tanggal YYYY-MM-DD harus benar-benar ada', () => {
  assert.equal(tanggalSah('2026-02-28'), true);
  assert.equal(tanggalSah('2024-02-29'), true);
  assert.equal(tanggalSah('2026-02-29'), false);
  assert.equal(tanggalSah('2026-13-01'), false);
  assert.equal(tanggalSah('26-1-1'), false);
  assert.equal(tanggalSah('2026-11-19T00:00'), false);
});

test('validasi skema: tipe, rentang, panjang, enum, luas bersatuan', () => {
  const skema = {
    nama: { tipe: 'teks', label: 'Nama', wajib: true, maks: 5 },
    luas: { tipe: 'luas', label: 'Luas', wajib: true, lebihDari: 0 },
    ph: { tipe: 'angka', label: 'pH', min: 0, maks: 14 },
    jenis: { tipe: 'enum', label: 'Jenis', pilihan: ['a', 'b'] },
    tgl: { tipe: 'tanggal', label: 'Tanggal' },
    ok: { tipe: 'centang', label: 'Setuju' }
  };
  const h = validasi(skema, new URLSearchParams('nama=abcdef&luas=0&ph=15&jenis=c&tgl=2026-02-30'), { satuanLuas: { m2: 1, ha: 10000 } });
  assert.equal(h.sah, false);
  assert.match(h.galat.nama, /maksimal 5 karakter/);
  assert.match(h.galat.luas, /lebih dari 0/);
  assert.match(h.galat.ph, /maksimal 14/);
  assert.match(h.galat.jenis, /tidak valid/);
  assert.match(h.galat.tgl, /tidak valid/);
  assert.equal(h.mentah.nama, 'abcdef');
  const h2 = validasi(skema, new URLSearchParams('nama=%20Abc%0A&luas=0,25&luas_satuan=ha&ph=6,5&jenis=a&ok=1'), { satuanLuas: { m2: 1, ha: 10000 } });
  assert.equal(h2.sah, true, JSON.stringify(h2.galat));
  assert.deepEqual([h2.nilai.nama, h2.nilai.luas, h2.nilai.ph, h2.nilai.jenis, h2.nilai.tgl, h2.nilai.ok], ['Abc', 2500, 6.5, 'a', null, 1]);
  const h3 = validasi(skema, new URLSearchParams('nama=x&luas=5&luas_satuan=hektar'), { satuanLuas: { m2: 1 } });
  assert.match(h3.galat.luas, /Satuan/);
});

test('tafsir: kelas pertama dengan max ≥ nilai; kelas terakhir tanpa max', () => {
  assert.equal(kelasNilai(param('c_organik'), 0.5).label, 'Sangat rendah');
  assert.equal(kelasNilai(param('c_organik'), 1.0).label, 'Rendah');
  assert.equal(kelasNilai(param('c_organik'), 2.0).label, 'Rendah');
  assert.equal(kelasNilai(param('c_organik'), 4).label, 'Tinggi');
  assert.equal(kelasNilai(param('c_organik'), 12).label, 'Sangat tinggi');
  assert.equal(kelasNilai(param('ph_h2o'), 4.2).label, 'Sangat masam');
  assert.equal(kelasNilai(param('ph_h2o'), 5.2).label, 'Masam');
  assert.equal(kelasNilai(param('ph_h2o'), 6.8).label, 'Netral');
  assert.equal(kelasNilai(param('ph_h2o'), 9).label, 'Alkalis');
  assert.equal(kelasNilai(param('ph_h2o'), null), null);
  // Kriteria buatan untuk memastikan aturan baca persis.
  const p = { kelas: [{ label: 'A', max: 1 }, { label: 'B', max: 2 }, { label: 'C' }] };
  assert.equal(kelasNilai(p, 1).label, 'A');
  assert.equal(kelasNilai(p, 1.0001).label, 'B');
  assert.equal(kelasNilai(p, 999).label, 'C');
  // Kelas bermin: nilai di celah antarbatas masuk kelas bawah; di bawah min kelas terendah → null.
  const q = { kelas: [{ label: 'R', min: 0, max: 0.999 }, { label: 'S', min: 1, max: 1.999 }, { label: 'T', min: 2 }] };
  assert.equal(kelasNilai(q, 0.9995).label, 'R');
  assert.equal(kelasNilai(q, 1).label, 'S');
  assert.equal(kelasNilai(q, 1.9995).label, 'S');
  assert.equal(kelasNilai(q, 2).label, 'T');
  assert.equal(kelasNilai(q, -0.1), null);
});

test('tafsir: kelasNilai aplikasi = kelasParameter kesuburan.js di semua batas kriteria-tanah.json (termasuk celah)', async () => {
  const { kelasParameter } = await import('../../src/assets/js/kesuburan.js');
  const kr = JSON.parse(fs.readFileSync(path.join(path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')), '..', '..', 'src', 'data', 'kriteria', 'kriteria-tanah.json'), 'utf8'));
  const params = (kr.parameter || kr.kriteria || []).filter((x) => x && x.id && Array.isArray(x.kelas));
  assert.ok(params.length >= 10, 'kriteria-tanah.json terbaca');
  let n = 0;
  for (const pr of params) {
    const batas = pr.kelas.flatMap((k) => [k.min, k.max]).filter((x) => Number.isFinite(Number(x))).map(Number);
    for (const b of batas) for (const d of [-0.001, -0.0005, 0, 0.0005, 0.001]) {
      const v = Math.round((b + d) * 10000) / 10000;
      if (v < 0) continue;
      const a = kelasNilai(pr, v);
      assert.equal(a ? a.label : null, kelasParameter(kr, pr.id, v), `${pr.id} = ${v}`);
      n++;
    }
  }
  assert.ok(n > 300, `${n} nilai dibandingkan`);
});

test('tafsir: lencana warna, C/N dihitung, saran bertautan ke ensiklopedia', () => {
  const t = tafsirUji({ ph_h2o: 5.0, c_organik: 1.2, n_total: 0.1, p2o5_bray: 5, k_dd: 0.05, kej_al: 30, pasir: 30, debu: 40, liat: 30 }, kriteria);
  const ph = t.baris.find((b) => b.id === 'ph_h2o');
  assert.equal(ph.kelas, 'Masam');
  assert.equal(ph.warna, 'badge-gold');
  const cn = t.baris.find((b) => b.id === 'cn');
  assert.equal(cn.dihitung, true);
  assert.equal(cn.nilai, 12);
  assert.equal(t.baris.find((b) => b.id === 'c_organik').warna, 'badge-gold');
  assert.equal(t.baris.find((b) => b.id === 'kej_al').warna, 'badge-red');
  const tautan = t.saran.flatMap((s) => s.tautan.map((x) => x.url));
  for (const u of ['/tanah/ph-tanah-dan-pengapuran/', '/tanah/bahan-organik-tanah/', '/hara/fosfor/', '/hara/kalium/', '/hara/nitrogen/']) assert.ok(tautan.includes(u), `saran harus menautkan ${u}`);
  assert.equal(t.tekstur.dihitung, 'lempung berliat');
  const baik = tafsirUji({ ph_h2o: 6.5, c_organik: 3.5 }, kriteria);
  assert.ok(!baik.saran.some((s) => s.tautan.some((x) => x.url === '/tanah/ph-tanah-dan-pengapuran/')));
});

test('segitiga tekstur USDA', () => {
  assert.equal(kelasTekstur(92, 5, 3), 'pasir');
  assert.equal(kelasTekstur(40, 40, 20), 'lempung');
  assert.equal(kelasTekstur(20, 65, 15), 'lempung berdebu');
  assert.equal(kelasTekstur(20, 20, 60), 'liat');
  assert.equal(kelasTekstur(10, 45, 45), 'liat berdebu');
  assert.equal(kelasTekstur(65, 10, 25), 'lempung liat berpasir');
  assert.equal(kelasTekstur(50, 30, 30), null, 'jumlah ≠ 100 → null');
});

test('ringkasan musim: produktivitas, GKG, ubinan, R/C, BEP dengan angka diketahui', () => {
  const musim = { luas_tanam_m2: 2500 };
  const kegiatan = [
    { jenis: 'olah-tanah', biaya_rp: 1000000, tenaga_kerja_hok: 10 },
    { jenis: 'pemupukan', biaya_rp: 2500000, tenaga_kerja_hok: 15 },
    { jenis: 'penyemprotan', biaya_rp: 1500000, tenaga_kerja_hok: null }
  ];
  const panen = [{ luas_panen_m2: 2500, hasil_kg: 1500, bentuk_hasil: 'GKP', kadar_air_persen: 25, ubinan_luas_m2: 6.25, ubinan_kg: 4, harga_per_kg: 6000, terjual_kg: 1500 }];
  const r = ringkasMusim(musim, { kegiatan, panen });
  assert.equal(r.totalBiaya, 5000000);
  assert.equal(r.totalHok, 25);
  assert.equal(r.produksiKg, 1500);
  assert.equal(r.produktivitasTHa, 6);
  assert.equal(r.penerimaan, 9000000);
  assert.equal(r.keuntungan, 4000000);
  assert.equal(r.rc, 1.8);
  assert.ok(Math.abs(r.bepHarga - 3333.333) < 0.01);
  assert.ok(Math.abs(r.bepProduksi - 833.333) < 0.01);
  assert.ok(Math.abs(r.gkg.kg - 1308.1395) < 0.001);
  assert.ok(Math.abs(r.gkg.tHa - 5.2326) < 0.001);
  assert.ok(Math.abs(r.ubinan.tHa - 6.4) < 1e-9);
  assert.equal(r.biayaPerHa, 20000000);
  assert.deepEqual(r.biayaPerJenis, { 'olah-tanah': 1000000, pemupukan: 2500000, penyemprotan: 1500000 });
});

test('ringkasan musim: panen berulang di petak sama tidak menggandakan luas; tanpa harga → tanpa R/C', () => {
  const musim = { luas_tanam_m2: 1000 };
  const panen = [1, 2, 3].map(() => ({ luas_panen_m2: 1000, hasil_kg: 100, bentuk_hasil: 'segar' }));
  assert.equal(luasPanenEfektif(musim, panen), 1000);
  const r = ringkasMusim(musim, { kegiatan: [{ jenis: 'tanam', biaya_rp: 300000 }], panen });
  assert.equal(r.produktivitasTHa, 3);
  assert.equal(r.penerimaan, null);
  assert.equal(r.rc, null);
  assert.equal(r.bepHarga, 1000);
  assert.equal(r.bepProduksi, null);
  assert.equal(r.catatanTanpaHarga, 3);
  const kosong = ringkasMusim(musim, {});
  assert.equal(kosong.produktivitasTHa, null);
  assert.equal(kosong.totalHok, null);
});

test('rencana kebutuhan dari data komoditas', () => {
  const padi = komoditas.find((k) => k.slug === 'padi-sawah');
  const peta = Object.fromEntries(pupuk.map((p) => [p.slug, p]));
  const r = rencanaKebutuhan({ luas_tanam_m2: 1000, pola_tanam: 'tegel-25x25' }, padi, peta);
  assert.equal(r.titik, 16000);
  assert.deepEqual(r.bibit, [32000, 48000]);
  assert.deepEqual(r.benihKg, [2, 2.5]);
  const urea = r.anorganik.find((p) => p.slug === 'urea');
  assert.deepEqual(urea.kg, [20, 25]);
  assert.ok(Math.abs(r.hara.find((h) => h.hara === 'N').kg[0] - 9.2) < 1e-9);
  assert.deepEqual(r.hasilKg, [600, 900]);
  const acuan = rencanaKebutuhan({ luas_tanam_m2: 10000, pola_tanam: null }, padi, peta);
  assert.equal(acuan.sumberPola, 'acuan');
  assert.equal(Math.round(acuan.titik), 213333);
  const jarak = rencanaKebutuhan({ luas_tanam_m2: 100, pola_tanam: 'lainnya', jarak_tanam: '20 x 20 cm' }, padi, peta);
  assert.equal(jarak.sumberPola, 'jarak');
  assert.equal(Math.round(jarak.titik), 2500);
  assert.deepEqual(polaDariJarak('3 x 3 m').jarak_m, [3, 3]);
  assert.equal(polaDariJarak('jajar legowo'), null);
});

test('perkiraan panen & hara realisasi', () => {
  const padi = komoditas.find((k) => k.slug === 'padi-sawah');
  const p = perkiraanPanen({ tanggal_semai: '2026-06-01', tanggal_tanam: '2026-06-20' }, padi);
  assert.deepEqual([p.dari, p.sampai, p.dasar], ['2026-09-14', '2026-10-04', 'semai']);
  const h = haraRealisasi({ luas_tanam_m2: 2500 }, [{ jenis: 'pemupukan', bahan: 'Urea', jumlah: 50, satuan: 'kg' }, { jenis: 'pemupukan', bahan: 'Pupuk X', jumlah: 1, satuan: 'kg' }], pupuk);
  assert.equal(h.hara[0].hara, 'N');
  assert.ok(Math.abs(h.hara[0].kg - 23) < 1e-9);
  assert.ok(Math.abs(h.hara[0].kgHa - 92) < 1e-9);
  assert.deepEqual(h.tidakDikenali, ['Pupuk X']);
});

test('CSV: BOM, pemisah, koma desimal, kutip, pencegahan injeksi rumus', () => {
  const kolom = [{ id: 'a' }, { id: 'b' }];
  const isi = keCsv(kolom, [{ a: 'x;y', b: 1.5 }, { a: '=HYPERLINK("http://jahat")', b: -2 }, { a: 'baris\nbaru', b: null }]);
  assert.ok(isi.startsWith('﻿'));
  const baris = isi.slice(1).split('\r\n');
  assert.equal(baris[0], 'a,b');
  assert.equal(baris[1], 'x;y,1.5');
  assert.equal(baris[2], '"\'=HYPERLINK(""http://jahat"")",-2');
  const excel = keCsv(kolom, [{ a: 'x;y', b: 1.5 }], { excel: true });
  assert.equal(excel.slice(1).split('\r\n')[1], '"x;y";1,5');
});

test('sandi: format scrypt, cocok, salah, hash tiruan', async () => {
  const h = await hashSandi('sandi-benar-123');
  assert.match(h, /^scrypt\$16384\$8\$1\$[A-Za-z0-9+/=]+\$[A-Za-z0-9+/=]+$/);
  assert.equal(Buffer.from(h.split('$')[5], 'base64').length, 64);
  assert.equal(Buffer.from(h.split('$')[4], 'base64').length, 16);
  assert.equal(await cocokSandi('sandi-benar-123', h), true);
  assert.equal(await cocokSandi('sandi-salah-123', h), false);
  assert.equal(await cocokSandi('apa saja', null), false);
  assert.equal(await cocokSandi('x', 'bukan-format'), false);
  assert.equal(sandiAcak(14).length, 14);
  assert.equal(samaAman('abc', 'abc'), true);
  assert.equal(samaAman('abc', 'abd'), false);
  assert.equal(samaAman('', ''), false);
});

test('lanjut= hanya jalur internal /aplikasi/', () => {
  assert.equal(lanjutAman('/aplikasi/lahan/5'), '/aplikasi/lahan/5');
  assert.equal(lanjutAman('/aplikasi/musim?status=berjalan'), '/aplikasi/musim?status=berjalan');
  for (const jahat of ['https://jahat.example/', '//jahat.example/aplikasi', '/aplikasi/../admin', '/\\jahat.example', '/aplikasi\\..\\x', 'javascript:alert(1)', '/aplikasi/keluar', '/aplikasi%0d%0aSet-Cookie:x=1', '']) {
    const hasil = lanjutAman(jahat);
    assert.ok(hasil === '/aplikasi/' || (hasil.startsWith('/aplikasi/') && !hasil.includes('//') && !hasil.includes('\\')), `${jahat} → ${hasil}`);
  }
  assert.equal(lanjutAman('/aplikasi/../admin'), '/aplikasi/');
});

test('Origin & token tamu', () => {
  assert.equal(originSah(undefined, '127.0.0.1:8101', 'serum78.com'), true);
  assert.equal(originSah('http://127.0.0.1:8101', '127.0.0.1:8101', 'serum78.com'), true);
  assert.equal(originSah('https://serum78.com', '127.0.0.1:3078', 'serum78.com'), true);
  assert.equal(originSah('https://jahat.example', 'serum78.com', 'serum78.com'), false);
  assert.equal(originSah('null', 'serum78.com', 'serum78.com'), false);
  assert.equal(originSah('https://serum78.com.jahat.example', 'serum78.com', 'serum78.com'), false);
  const kunci = Buffer.from('k'.repeat(32));
  const t = buatTokenTamu(kunci);
  assert.equal(tokenTamuSah(kunci, t), true);
  assert.equal(tokenTamuSah(kunci, t.replace(/.$/, (x) => (x === 'A' ? 'B' : 'A'))), false);
  assert.equal(tokenTamuSah(Buffer.from('l'.repeat(32)), t), false);
});

test('X-Real-IP hanya dipercaya dari loopback', () => {
  const req = (alamat, xr) => ({ socket: { remoteAddress: alamat }, headers: xr ? { 'x-real-ip': xr } : {} });
  assert.equal(ipKlien(req('127.0.0.1', '203.0.113.9')), '203.0.113.9');
  assert.equal(ipKlien(req('::1', '2001:db8::1')), '2001:db8::1');
  assert.equal(ipKlien(req('198.51.100.7', '203.0.113.9')), '198.51.100.7');
  assert.equal(ipKlien(req('127.0.0.1', '1.2.3.4, 5.6.7.8')), '127.0.0.1');
});

test('router: parameter angka dan garis miring akhir', () => {
  const r = new Router();
  r.get('/aplikasi/lahan/:id', () => {});
  r.post('/aplikasi/lahan/:id/hapus', () => {});
  assert.equal(r.cocokkan('GET', '/aplikasi/lahan/12/').params.id, 12);
  assert.equal(r.cocokkan('GET', '/aplikasi/lahan/abc'), null);
  assert.equal(r.cocokkan('GET', '/aplikasi/lahan/0'), null);
  assert.deepEqual(r.cocokkan('GET', '/aplikasi/lahan/5/hapus').metodeLain, ['POST']);
});

test('cangkang: token diganti satu lintasan, nilai di-escape, cadangan bila berkas tidak ada', () => {
  const c = new Cangkang('/tidak/ada/shell.html', 'https://serum78.com');
  const out = c.render({ judul: 'Lahan %%MAIN%% <x>', deskripsi: '"d"', jalur: '/aplikasi/lahan', isi: '<p>%%TITLE%%</p>' });
  assert.match(out, /<title>Lahan %%MAIN%% &lt;x&gt; — Serum78<\/title>/);
  assert.match(out, /<p>%%TITLE%%<\/p>/);
  assert.match(out, /content="&quot;d&quot;"/);
  assert.match(out, /href="https:\/\/serum78\.com\/aplikasi\/lahan"/);
});
