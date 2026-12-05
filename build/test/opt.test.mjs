// Uji modul OPT (build/lib/opt.mjs): validasi, pengelompokan per tanaman, urutan panel,
// pemetaan _miring_ → <em> sesudah escape, halaman bangkitan, dan bentuk /data/opt.json.
// Jalankan: node --test build/test/
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { esc } from '../lib/util.mjs';
import { loadAllData } from '../lib/data.mjs';
import { renderPanel } from '../lib/panels.mjs';
import { processBody } from '../lib/content.mjs';
import {
  loadOpt, susunOpt, optUrls, optDatasets, optAfterArticle, renderOpt, optSitemapHtml, optJson,
  miring, polos, namaIlmiahHtml, urutPanel, utamaUntuk
} from '../lib/opt.mjs';

const DIR = path.dirname(fileURLToPath(import.meta.url));
const FIXTURE = path.join(DIR, 'fixtures', 'opt');
const PROYEK = path.resolve(DIR, '..', '..');
const SITE = JSON.parse(fs.readFileSync(path.join(PROYEK, 'src', 'site.json'), 'utf8'));
const SECTIONS = JSON.parse(fs.readFileSync(path.join(PROYEK, 'src', 'content', '_sections.json'), 'utf8'));
const KALIMAT_LABEL = 'Selalu baca label, pakai alat pelindung diri, dan patuhi batas waktu sebelum panen.';

/** Muat fixture lewat jalur build sebenarnya: loadAllData → loadOpt. */
function muat() {
  const report = { errors: [], warnings: [] };
  const data = loadAllData(FIXTURE, report);
  data.opt = loadOpt(FIXTURE, report, data);
  return { report, data };
}

const DATA_TANAMAN = (() => {
  const report = { errors: [], warnings: [] };
  return loadAllData(FIXTURE, report);
})();

/** Satu (atau beberapa) OPT dari objek di memori — tanpa berkas. */
function susun(...raws) {
  const report = { errors: [], warnings: [] };
  const data = { ...DATA_TANAMAN };
  data.opt = susunOpt(raws.map((r) => ({ base: r.__base || r.slug, file: `src/data/opt/${r.__base || r.slug}.json`, raw: r })), report, data);
  return { report, data };
}

function bacaFixture(slug) {
  return JSON.parse(fs.readFileSync(path.join(FIXTURE, 'src', 'data', 'opt', `${slug}.json`), 'utf8'));
}

/** OPT sah minimal (tanpa "terkait" agar bisa diuji sendirian). */
function dasar(ubah = {}) {
  const o = bacaFixture('wereng-batang-cokelat');
  delete o.terkait;
  return { ...o, ...ubah };
}

function buatCtx(data, urlLain = []) {
  const ctx = {
    site: SITE, sections: SECTIONS, buildDate: '2026-11-19', buildDateLabel: '19 November 2026', assetVersion: 'uji',
    data, pageUrls: new Set(['/', '/opt/', ...urlLain]), forceNoindex: false
  };
  for (const u of optUrls(ctx)) ctx.pageUrls.add(u);
  return ctx;
}

/** api tiruan seperti di build.mjs (sourcesHtml & pageListHtml meng-escape seperti aslinya). */
function buatApi(opsi = {}) {
  const keluaran = new Map();
  const api = {
    put: (p, isi) => keluaran.set(p, isi), searchIndex: [], sitemap: [], report: { errors: [], warnings: [] }, allLinks: [],
    pages: opsi.pages || [], articles: [], datasets: [], sectionPages: () => [],
    pageListHtml: (list) => `<ul class="page-list">${list.map((q) => `<li><a href="${esc(q.url)}"><strong>${esc(q.meta.title)}</strong></a></li>`).join('')}</ul>`,
    sourcesHtml: (s) => (s && s.length ? `<section class="sources" id="sumber"><h2 id="sumber-judul">Sumber &amp; rujukan</h2><ol>${s.map((x) => `<li>${esc(x.title)}${x.publisher ? ` — ${esc(x.publisher)}` : ''}</li>`).join('')}</ol></section>` : ''),
    HAS_CALC_CSS: false
  };
  return { api, keluaran };
}

const adaGalat = (report, teks) => report.errors.some((e) => e.includes(teks));
const adaPeringatan = (report, teks) => report.warnings.some((e) => e.includes(teks));

// ---------------------------------------------------------------- muat & kelompokkan
test('fixture sah: tanpa galat; tanaman tanpa OPT menjadi SATU peringatan', () => {
  const { report, data } = muat();
  assert.deepEqual(report.errors, []);
  assert.equal(data.opt.daftar.length, 6);
  const p = report.warnings.filter((w) => w.includes('belum punya satu pun OPT'));
  assert.equal(p.length, 1, report.warnings.join('\n'));
  assert.equal(p[0], 'src/data/opt/: 1 dari 5 tanaman (src/data/komoditas|pohon) belum punya satu pun OPT — bayam');
  assert.deepEqual(report.warnings, p, 'fixture sah tidak menghasilkan peringatan lain');
});

test('pengelompokan per tanaman (byTanaman), bySlug, dan OPT terkait dua arah', () => {
  const { data } = muat();
  const { byTanaman, bySlug } = data.opt;
  assert.deepEqual(Object.keys(byTanaman).sort(), ['cabai-merah', 'jati', 'padi-gogo', 'padi-sawah']);
  assert.deepEqual(byTanaman['padi-sawah'].map((o) => o.slug), ['blas-padi', 'eceng-padi', 'kerdil-rumput-padi', 'wereng-batang-cokelat']);
  assert.deepEqual(byTanaman['padi-gogo'].map((o) => o.slug), ['blas-padi', 'wereng-batang-cokelat']);
  assert.deepEqual(byTanaman.jati.map((o) => o.slug), ['inger-inger-jati'], 'tanaman inang boleh dari src/data/pohon/');
  assert.equal(bySlug['eceng-padi'].url, '/opt/gulma/eceng-padi/');
  assert.equal(bySlug['kerdil-rumput-padi'].url, '/opt/penyakit/kerdil-rumput-padi/');
  assert.deepEqual(bySlug['wereng-batang-cokelat']._terkait.map((o) => o.slug), ['kerdil-rumput-padi']);
  assert.deepEqual(bySlug['kerdil-rumput-padi']._terkait.map((o) => o.slug), ['wereng-batang-cokelat'], 'rujukan balik otomatis');
});

test('optUrls: kategori, tiap OPT, indeks & halaman per tanaman — tanpa /opt/ itu sendiri', () => {
  const { data } = muat();
  const urls = optUrls({ data });
  for (const u of ['/opt/hama/', '/opt/penyakit/', '/opt/gulma/', '/opt/tanaman/', '/opt/tanaman/padi-sawah/', '/opt/tanaman/jati/', '/opt/hama/wereng-batang-cokelat/']) assert.ok(urls.includes(u), u);
  assert.ok(!urls.includes('/opt/'));
  assert.ok(!urls.includes('/opt/tanaman/bayam/'), 'tanaman tanpa OPT tidak dibuatkan halaman');
  assert.equal(new Set(urls).size, urls.length, 'tidak ada URL ganda');
});

// ---------------------------------------------------------------- validasi
test('validasi: kolom wajib kosong', () => {
  const o = dasar({ nama_ilmiah: '', gejala: [], sumber: [], diperbarui: undefined });
  delete o.bioekologi;
  o.pengendalian = { pencegahan: [], kimia: { catatan: ' ' } };
  const { report } = susun(o);
  for (const k of ['"nama_ilmiah"', '"gejala"', '"sumber"', '"diperbarui"', '"bioekologi"', '"pengendalian.pencegahan"', '"pengendalian.kimia.catatan"']) {
    assert.ok(adaGalat(report, `kolom wajib ${k}`), `${k}: ${report.errors.join('\n')}`);
  }
});

test('validasi: gulma wajib "ciri", tidak wajib "gejala"/"bagian_diserang"', () => {
  const o = dasar({ kategori: 'gulma', golongan: 'daun-lebar', gejala: undefined, bagian_diserang: undefined });
  const { report } = susun(o);
  assert.ok(adaGalat(report, 'kolom wajib "ciri"'));
  assert.ok(!adaGalat(report, '"gejala"'));
  assert.ok(!adaGalat(report, '"bagian_diserang"'));
  const ok = susun(dasar({ kategori: 'gulma', golongan: 'teki', gejala: undefined, bagian_diserang: [], ciri: ['Batang segitiga'] }));
  assert.deepEqual(ok.report.errors, []);
});

test('validasi: kategori & golongan tidak dikenal', () => {
  assert.ok(adaGalat(susun(dasar({ kategori: 'serangga' })).report, 'kategori "serangga" tidak dikenal'));
  assert.ok(adaGalat(susun(dasar({ golongan: 'virus' })).report, 'golongan "virus" tidak dikenal untuk hama'));
  const { data } = susun(dasar({ kategori: 'serangga' }));
  assert.equal(data.opt.daftar.length, 0, 'kategori tak dikenal tidak dirender (URL bergantung kategori)');
});

test('validasi: slug harus sama dengan nama berkas; nama berkas harus slug sah; slug ganda', () => {
  assert.ok(adaGalat(susun(dasar({ __base: 'wbc' })).report, '"slug" (wereng-batang-cokelat) harus sama dengan nama berkas (wbc)'));
  const { report, data } = susun(dasar({ __base: 'Wereng Batang', slug: 'Wereng Batang' }));
  assert.ok(adaGalat(report, 'nama berkas "Wereng Batang" harus huruf kecil'));
  assert.equal(data.opt.daftar.length, 0);
  const ganda = susun(dasar(), dasar({ __base: 'wereng-lain' }));
  assert.ok(adaGalat(ganda.report, 'slug "wereng-batang-cokelat" ganda'));
});

test('validasi: tanaman_inang harus ada di komoditas atau pohon', () => {
  const { report, data } = susun(dasar({ tanaman_inang: ['padi-sawah', 'gandum', 'jati'] }));
  assert.ok(adaGalat(report, 'tanaman_inang "gandum" tidak ada di src/data/komoditas/ maupun src/data/pohon/'));
  assert.deepEqual(data.opt.daftar[0].tanaman_inang, ['padi-sawah', 'jati'], 'inang yang dikenal tetap dipakai');
});

test('validasi: tag HTML di kolom teks ditolak, tanda < dalam teks biasa tidak', () => {
  const { report } = susun(dasar({ gejala: ['Daun <b>menguning</b>'], pengendalian: { pencegahan: ['<a href="x">tautan</a>'], kimia: { catatan: 'Ok' } } }));
  assert.ok(adaGalat(report, 'tag HTML tidak diizinkan di "gejala[0]"'));
  assert.ok(adaGalat(report, 'tag HTML tidak diizinkan di "pengendalian.pencegahan[0]"'));
  const aman = susun(dasar({ gejala: ['Ambang < 40 HST', 'populasi <5 ekor dan > 10 rumpun'] }));
  assert.ok(!adaGalat(aman.report, 'tag HTML'), aman.report.errors.join('\n'));
});

test('validasi: sumber tanpa judul / url bukan http(s)', () => {
  const { report } = susun(dasar({ sumber: [{ penerbit: 'X' }, { judul: 'Y', url: 'www.contoh.go.id' }, { judul: 'Z', url: '' }] }));
  assert.ok(adaGalat(report, 'sumber[0] wajib punya "judul"'));
  assert.ok(adaGalat(report, 'sumber[1].url harus diawali http(s)://'));
  assert.ok(!adaGalat(report, 'sumber[2]'), 'url kosong dianggap tidak ada');
});

test('validasi: ringkas > 260 galat; 221–260 peringatan', () => {
  assert.ok(adaGalat(susun(dasar({ ringkas: 'a'.repeat(261) })).report, '"ringkas" terlalu panjang (261 > 260'));
  const r = susun(dasar({ ringkas: 'a'.repeat(240) })).report;
  assert.ok(!adaGalat(r, 'ringkas'));
  assert.ok(adaPeringatan(r, '"ringkas" sebaiknya ≤ 220 karakter'));
});

test('validasi: ambang tanpa sumber → peringatan; terkait tak dikenal → galat', () => {
  const { report } = susun(dasar({ ambang: { teks: 'Ambang 5 ekor per rumpun' }, terkait: ['tidak-ada'] }));
  assert.ok(adaPeringatan(report, '"ambang" tanpa "sumber"'));
  assert.ok(adaGalat(report, 'terkait "tidak-ada" tidak ada di src/data/opt/'));
});

test('validasi: bahan aktif terlarang → galat; dosis di kolom kimia → peringatan', () => {
  const { report } = susun(dasar({ pengendalian: { pencegahan: ['x'], kimia: { catatan: 'Semprot 2 ml/l air.', bahan_aktif: ['endosulfan', 'DDT'] } } }));
  assert.ok(adaGalat(report, 'memuat endosulfan'));
  assert.ok(adaGalat(report, 'memuat DDT'));
  assert.ok(adaPeringatan(report, 'mencantumkan dosis'));
  const teks = susun(dasar({ pengendalian: { pencegahan: ['x'], kimia: { catatan: 'Jangan memakai endosulfan (dilarang).' } } }));
  assert.ok(!adaGalat(teks.report, 'endosulfan'), 'menyebut bahan terlarang di catatan sebagai peringatan itu boleh');
});

test('validasi: tipe kolom salah dilaporkan tanpa membuat build mogok', () => {
  const { report, data } = susun(dasar({ gejala: 'Daun kuning', nama_lain: 'WBC', ambang: 'lima ekor' }));
  assert.ok(adaGalat(report, '"gejala" harus berupa array'));
  assert.ok(adaGalat(report, '"ambang" harus objek'));
  assert.deepEqual(data.opt.daftar[0].gejala, ['Daun kuning']);
});

// ---------------------------------------------------------------- teks miring
test('miring: escape dulu, lalu _…_ menjadi <em>', () => {
  assert.equal(miring('<b>_Aphis gossypii_ & "x"</b>'), '&lt;b&gt;<em>Aphis gossypii</em> &amp; &quot;x&quot;&lt;/b&gt;');
  assert.equal(miring('_<script>alert(1)</script>_'), '<em>&lt;script&gt;alert(1)&lt;/script&gt;</em>');
  assert.equal(miring('musuh alami (_Lycosa_ sp.) dan _Tyto alba_.'), 'musuh alami (<em>Lycosa</em> sp.) dan <em>Tyto alba</em>.');
  assert.equal(miring('nama_berkas_ini dan _ spasi _'), 'nama_berkas_ini dan _ spasi _', 'garis bawah di tengah kata/berspasi tidak diubah');
  assert.equal(polos('_Meloidogyne_ spp.'), 'Meloidogyne spp.');
});

test('namaIlmiahHtml: miring otomatis kecuali singkatan peringkat & isi kurung', () => {
  assert.equal(namaIlmiahHtml('Nilaparvata lugens'), '<em>Nilaparvata lugens</em>');
  assert.equal(namaIlmiahHtml('Meloidogyne spp.'), '<em>Meloidogyne</em> spp.');
  assert.equal(namaIlmiahHtml('Xanthomonas oryzae pv. oryzae'), '<em>Xanthomonas oryzae</em> pv. <em>oryzae</em>');
  assert.equal(namaIlmiahHtml('Fusarium oxysporum f. sp. cubense'), '<em>Fusarium oxysporum</em> f. sp. <em>cubense</em>');
  assert.equal(namaIlmiahHtml('Fusarium solani, F. oxysporum'), '<em>Fusarium solani</em>, <em>F. oxysporum</em>');
  assert.equal(namaIlmiahHtml('Pepper yellow leaf curl virus (PepYLCV)'), '<em>Pepper yellow leaf curl virus</em> (PepYLCV)');
  assert.equal(namaIlmiahHtml('_Begomovirus_ (kompleks)'), '<em>Begomovirus</em> (kompleks)', 'penanda _…_ dari data diikuti');
  assert.equal(namaIlmiahHtml('Spodoptera <litura>'), '<em>Spodoptera &lt;litura&gt;</em>');
});

// ---------------------------------------------------------------- urutan & panel
test('utamaUntuk: status "OPT utama <tanaman>" hanya berlaku untuk tanaman itu', () => {
  const padi = { slug: 'padi-sawah', nama: 'Padi sawah' };
  const cabai = { slug: 'cabai-merah', nama: 'Cabai merah' };
  const kelapa = { slug: 'kelapa', nama: 'Kelapa' };
  assert.equal(utamaUntuk({ status: ['OPT utama padi'] }, padi), true);
  assert.equal(utamaUntuk({ status: ['OPT utama padi'] }, cabai), false);
  assert.equal(utamaUntuk({ status: ['OPT utama'] }, cabai), true, 'tanpa nama tanaman → semua inang');
  assert.equal(utamaUntuk({ status: ['OPT utama padi dan cabai'] }, cabai), true);
  assert.equal(utamaUntuk({ status: ['OPT utama kelapa sawit'] }, kelapa), false);
  assert.equal(utamaUntuk({ status: ['OPT penting padi', 'OPTK A2'] }, padi), false);
  assert.equal(utamaUntuk({ status: ['OPT utama pada tanaman padi (Ditjen TP)'] }, padi), true);
  assert.equal(utamaUntuk({ status: ['OPT utama hortikultura'] }, { ...cabai, kelompok: 'hortikultura' }), true);
  assert.equal(utamaUntuk({ status: ['OPT utama hortikultura'] }, { ...padi, kelompok: 'pangan' }), false);
});

test('urutan panel: status utama dulu, lalu hama, penyakit, gulma; lalu nama', () => {
  const { data } = muat();
  const padi = data.opt.tanaman['padi-sawah'];
  assert.deepEqual(urutPanel(data.opt.byTanaman['padi-sawah'], padi).map((o) => o.slug),
    ['wereng-batang-cokelat', 'blas-padi', 'kerdil-rumput-padi', 'eceng-padi']);
});

test('panel "opt": maksimal 12 baris, tombol "Lihat semua OPT", alias atribut', () => {
  const raws = [];
  for (let i = 0; i < 15; i++) {
    const kat = ['hama', 'penyakit', 'gulma'][i % 3];
    raws.push(dasar({
      slug: `uji-${String(i).padStart(2, '0')}`, nama: `OPT uji ${String(i).padStart(2, '0')}`, kategori: kat,
      golongan: { hama: 'serangga', penyakit: 'jamur', gulma: 'rumput' }[kat], ciri: ['Ciri'], status: i === 14 ? ['OPT utama padi'] : []
    }));
  }
  const { report, data } = susun(...raws);
  assert.deepEqual(report.errors, []);
  const ctx = buatCtx(data);
  const p = renderPanel(ctx, 'opt', { komoditas: 'padi-sawah' });
  assert.equal(p.title, 'Basis data OPT: hama, penyakit & gulma');
  const baris = p.html.match(/<tr>/g).length - 1; // dikurangi baris kepala
  assert.equal(baris, 12);
  assert.match(p.html, /Menampilkan 12 dari 15 OPT/);
  assert.match(p.html, /href="\/opt\/tanaman\/padi-sawah\/"[^>]*>.*Lihat semua OPT padi sawah/);
  const pertama = /<tbody><tr><th scope="row"><a href="([^"]+)"/.exec(p.html)[1];
  assert.equal(pertama, '/opt/gulma/uji-14/', 'OPT berstatus utama di baris pertama walau gulma');
  assert.equal(renderPanel(ctx, 'opt', { tanaman: 'padi-sawah' }).html, p.html);
  assert.throws(() => renderPanel(ctx, 'opt', {}), /butuh atribut data-tanaman/);
  assert.throws(() => renderPanel(ctx, 'opt', { pohon: 'beringin' }), /"beringin" tidak ditemukan/);
  assert.match(renderPanel(ctx, 'opt', { pohon: 'jati' }).html, /sedang disusun/, 'tanaman tanpa OPT → pesan, bukan galat');
});

test('panel "opt" di badan artikel ikut daftar isi; panel "opt-indeks"', () => {
  const { data } = muat();
  const ctx = buatCtx(data);
  const report = { errors: [], warnings: [] };
  const out = processBody(ctx, { where: 'uji.html', body: '<p>Pembuka.</p><div data-panel="opt" data-tanaman="padi-sawah"></div><h2>Panen</h2>' }, report);
  assert.deepEqual(report.errors, []);
  assert.ok(out.toc.some((t) => t.text === 'Basis data OPT: hama, penyakit & gulma'));
  const indeks = processBody(ctx, { where: 'uji.html', body: '<div data-panel="opt-indeks"></div>' }, report);
  assert.match(indeks.html, /href="\/opt\/hama\/"/);
  assert.match(indeks.html, /Padi sawah \(4\)/);
  assert.match(indeks.html, /<details class="opt-az">/);
  assert.match(indeks.html, /Basis data berisi 6 OPT/);
});

test('optAfterArticle: sisip panel di halaman budidaya, kecuali sudah ada data-panel="opt"', () => {
  const { data } = muat();
  const ctx = buatCtx(data);
  const halaman = { url: '/pangan/padi/', body: '<p>Isi.</p>' };
  const html = optAfterArticle(ctx, halaman, '<p>Isi.</p>');
  assert.match(html, /<section class="panel soil opt-panel" id="opt-padi-sawah"/);
  assert.equal(optAfterArticle(ctx, { url: '/pangan/padi/', body: '<div data-panel="opt" data-komoditas="padi-gogo"></div>' }, '<section class="panel soil opt-panel"></section>'), '');
  assert.equal(optAfterArticle(ctx, { url: '/hortikultura/bayam/', body: '' }, ''), '', 'tanaman tanpa OPT');
  assert.equal(optAfterArticle(ctx, { url: '/tanah/andosol/', body: '' }, ''), '');
  // Dua komoditas berbagi satu halaman → satu panel per komoditas.
  const bersama = { ...data, komoditas: { ...data.komoditas, 'padi-gogo': { ...data.komoditas['padi-gogo'], halaman: '/pangan/padi/' } } };
  bersama.opt = loadOpt(FIXTURE, { errors: [], warnings: [] }, bersama);
  const dua = optAfterArticle(buatCtx(bersama), halaman, '<p>Isi.</p>');
  assert.equal(dua.match(/class="panel soil opt-panel"/g).length, 2);
  assert.match(dua, /id="opt-padi-gogo"/);
});

// ---------------------------------------------------------------- render
test('renderOpt: semua halaman ditulis; /data/opt.json berbentuk benar; tanpa style/on*/skrip sebaris', () => {
  const { data } = muat();
  const ctx = buatCtx(data, ['/pangan/padi/', '/budidaya/pengendalian-hama-terpadu/', '/budidaya/pestisida-aman/']);
  const { api, keluaran } = buatApi();
  renderOpt(ctx, api);
  for (const u of optUrls(ctx)) assert.ok(keluaran.has(u.slice(1) + 'index.html'), u);
  const j = JSON.parse(keluaran.get('data/opt.json'));
  assert.deepEqual(Object.keys(j), ['versi', 'jumlah', 'opt']);
  assert.equal(j.versi, '2026-11-19');
  assert.equal(j.jumlah, 6);
  assert.equal(j.opt.length, 6);
  const w = j.opt.find((o) => o.slug === 'wereng-batang-cokelat');
  for (const k of ['slug', 'nama', 'nama_ilmiah', 'kategori', 'golongan', 'tanaman_inang', 'bagian_diserang', 'ringkas', 'url']) assert.ok(k in w, k);
  assert.deepEqual(w.tanaman_inang, ['padi-sawah', 'padi-gogo']);
  assert.equal(w.url, '/opt/hama/wereng-batang-cokelat/');
  assert.equal(j.opt.find((o) => o.slug === 'eceng-padi').kategori, 'gulma');
  assert.ok(!JSON.stringify(j).includes('_Oryza'), 'penanda _miring_ dihapus di JSON');
  assert.deepEqual(optJson(ctx), j);
  for (const [p, isi] of keluaran) {
    if (!p.endsWith('.html')) continue;
    assert.ok(!/<[^>]+\sstyle\s*=/i.test(isi), `${p}: atribut style`);
    assert.ok(!/<[^>]+\son[a-z]+\s*=/i.test(isi), `${p}: atribut on*`);
    for (const tag of isi.match(/<script\b[^>]*>/gi) || []) assert.ok(/type="application\/ld\+json"|\ssrc="/.test(tag), `${p}: skrip sebaris ${tag}`);
  }
});

test('halaman satu OPT: urutan bagian, kimia di callout warn + kalimat baku, JSON-LD Taxon', () => {
  const { data } = muat();
  const ctx = buatCtx(data, ['/pangan/padi/', '/budidaya/pengendalian-hama-terpadu/', '/budidaya/pestisida-aman/', '/pangan/hama-penyakit-padi/', '/kalkulator/intensitas-serangan/']);
  const { api, keluaran } = buatApi();
  renderOpt(ctx, api);
  const h = keluaran.get('opt/hama/wereng-batang-cokelat/index.html');
  const urutan = ['tanaman-inang', 'gejala', 'tanda', 'bioekologi', 'faktor-pemicu', 'ambang', 'pengendalian', 'musuh-alami', 'sebaran-status', 'opt-terkait', 'bacaan-terkait', 'sumber-judul'];
  const posisi = urutan.map((id) => h.indexOf(`<h2 id="${id}"`));
  assert.ok(posisi.every((x) => x > 0), urutan.filter((id, i) => posisi[i] < 0).join(', '));
  assert.deepEqual([...posisi].sort((a, b) => a - b), posisi, 'urutan bagian sesuai §2');
  const sub = ['pencegahan', 'hayati', 'mekanis-fisik', 'kimia'].map((id) => h.indexOf(`<h3 id="${id}"`));
  assert.deepEqual([...sub].sort((a, b) => a - b), sub, 'PHT: pencegahan → hayati → mekanis/fisik → kimia');
  assert.match(h, /<div class="callout warn opt-kimia">[\s\S]*pimetrozin[\s\S]*Selalu baca label, pakai alat pelindung diri, dan patuhi batas waktu sebelum panen\./);
  assert.match(h, /<h1>Wereng batang cokelat<\/h1>\s*<p class="opt-ilmiah"><em>Nilaparvata lugens<\/em> <span class="opt-penulis">\(Stål, 1854\)<\/span>/);
  assert.match(h, /laba-laba <em>Lycosa pseudoannulata<\/em>/);
  assert.match(h, /href="\/pangan\/padi\/"/, 'chip ke halaman budidaya');
  assert.match(h, /href="\/opt\/tanaman\/padi-sawah\/"/, 'tautan ke halaman per tanaman');
  assert.match(h, /href="\/kalkulator\/intensitas-serangan\/"/);
  assert.match(h, /href="\/opt\/penyakit\/kerdil-rumput-padi\/"/, 'kartu OPT terkait');
  assert.match(h, /<a class="chip" href="\/pangan\/padi\/">Padi sawah<\/a>/);
  assert.match(h, /<span class="chip">Padi gogo<\/span>/, 'halaman budidaya yang belum ada tidak ditautkan');
  assert.match(h, /class="disclaimer"/);
  assert.match(h, /<nav class="breadcrumb"[\s\S]*Hama, Penyakit &amp; Gulma[\s\S]*href="\/opt\/hama\/">Hama</);
  const ld = [...h.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)].map((m) => JSON.parse(m[1]));
  assert.deepEqual(ld.map((x) => x['@type']), ['BreadcrumbList', 'Article']);
  assert.deepEqual(ld[1].about['@type'], 'Taxon');
  assert.equal(ld[1].about.name, 'Nilaparvata lugens');
  // Gulma: "Ciri pengenal" menggantikan "Gejala", kimia = herbisida.
  const g = keluaran.get('opt/gulma/eceng-padi/index.html');
  assert.ok(g.includes('<h2 id="ciri-pengenal">Ciri pengenal</h2>') && !g.includes('<h2 id="gejala">'));
  assert.match(g, /Herbisida hanya bila perlu/);
  assert.ok(g.includes(KALIMAT_LABEL));
  // Penyakit virus: bagian vektor.
  assert.match(keluaran.get('opt/penyakit/kerdil-rumput-padi/index.html'), /<h2 id="vektor">Vektor \(penular\)<\/h2>\s*<p>Wereng batang cokelat \(<em>Nilaparvata lugens<\/em>\)/);
});

test('halaman per tanaman & indeks tanaman', () => {
  const { data } = muat();
  const ctx = buatCtx(data, ['/pangan/padi/']);
  const { api, keluaran } = buatApi();
  renderOpt(ctx, api);
  const t = keluaran.get('opt/tanaman/padi-sawah/index.html');
  assert.match(t, /<h1>Hama, penyakit, dan gulma padi sawah<\/h1>/);
  assert.match(t, /mencatat 1 hama, 2 penyakit, dan 1 gulma pada padi sawah/);
  assert.match(t, /<caption>Ringkasan OPT padi sawah<\/caption>/);
  assert.match(t, /<th scope="col">Nama<\/th><th scope="col">Nama ilmiah<\/th><th scope="col">Kategori<\/th><th scope="col">Bagian diserang<\/th><th scope="col">Fase rentan<\/th>/);
  assert.ok(t.indexOf('id="hama"') < t.indexOf('id="penyakit"') && t.indexOf('id="penyakit"') < t.indexOf('id="gulma"'));
  assert.match(t, /href="\/pangan\/padi\/"[^>]*>.*Panduan budidaya padi sawah/);
  assert.ok(!t.includes('href="/peta-potensi/padi/"'), 'peta potensi hanya ditautkan bila halamannya ada');
  const ctxPeta = buatCtx(data, ['/pangan/padi/', '/peta-potensi/padi/']);
  const lain = buatApi();
  renderOpt(ctxPeta, lain.api);
  assert.match(lain.keluaran.get('opt/tanaman/padi-gogo/index.html'), /href="\/peta-potensi\/padi\/"[^>]*>.*Peta potensi padi/, 'komoditas yang dipetakan (konfigurasi peta)');
  assert.ok(!/href="\/peta-potensi\/[a-z]/.test(lain.keluaran.get('opt/tanaman/jati/index.html')), 'pohon tidak dipetakan');
  const idx = keluaran.get('opt/tanaman/index.html');
  assert.match(idx, /href="\/opt\/tanaman\/jati\/"/);
  assert.match(idx, /Belum ada data OPT: Bayam/);
  assert.ok(!/href="\/opt\/tanaman\/bayam\/"/.test(idx));
});

test('renderOpt: indeks pencarian, sitemap, tautan tercatat, peringatan halaman_terkait', () => {
  const { data } = muat();
  const ctx = buatCtx(data, ['/pangan/padi/']);
  const { api } = buatApi();
  renderOpt(ctx, api);
  const e = api.searchIndex.find((x) => x.u === '/opt/hama/wereng-batang-cokelat/');
  assert.equal(e.t, 'Wereng batang cokelat (Nilaparvata lugens)');
  assert.equal(e.c, 'OPT');
  assert.match(e.k, /WBC/);
  assert.match(e.k, /Padi sawah/);
  assert.ok(api.searchIndex.some((x) => x.u === '/opt/gulma/'));
  assert.ok(api.searchIndex.some((x) => x.u === '/opt/tanaman/padi-sawah/'));
  const loc = api.sitemap.map((s) => s.loc);
  for (const u of optUrls(ctx)) assert.ok(loc.includes(u), `sitemap ${u}`);
  assert.equal(api.sitemap.find((s) => s.loc === '/opt/penyakit/blas-padi/').lastmod, '2026-11-17');
  assert.ok(api.allLinks.length > 0 && api.allLinks.every((l) => l.from.startsWith('opt:') && l.href.startsWith('/')));
  const putus = api.allLinks.filter((l) => !ctx.pageUrls.has(l.href.split('#')[0]));
  assert.deepEqual(putus, [], 'modul hanya menautkan halaman yang ada');
  assert.ok(adaPeringatan(api.report, 'src/data/opt/wereng-batang-cokelat.json: halaman_terkait "/pangan/hama-penyakit-padi/" belum ada halamannya'));
});

test('renderOpt: artikel bernama "hama"/"tanaman" di bagian opt → galat', () => {
  const { data } = muat();
  const ctx = buatCtx(data);
  const { api } = buatApi({ pages: [{ section: { slug: 'opt' }, isIndex: false, slug: 'tanaman', where: 'src/content/opt/tanaman.html', url: '/opt/tanaman/', meta: {} }] });
  renderOpt(ctx, api);
  assert.ok(adaGalat(api.report, 'src/content/opt/tanaman.html: nama artikel "tanaman" dicadangkan'));
});

test('escape: teks berbahaya di data dilaporkan dan tetap di-escape saat dirender', () => {
  const { report, data } = susun(dasar({ nama: 'Ulat <img src=x onerror=alert(1)>', ringkas: '"><script>alert(1)</script>' }));
  assert.ok(adaGalat(report, 'tag HTML tidak diizinkan di "nama"'));
  const ctx = buatCtx(data);
  const { api, keluaran } = buatApi();
  renderOpt(ctx, api);
  const h = keluaran.get('opt/hama/wereng-batang-cokelat/index.html');
  assert.ok(h.includes('Ulat &lt;img src=x onerror=alert(1)&gt;'));
  assert.ok(!h.includes('<img src=x'));
  assert.ok(!h.includes('<script>alert(1)'));
  const panel = renderPanel(ctx, 'opt', { tanaman: 'padi-sawah' }).html;
  assert.ok(!panel.includes('<img src=x'));
});

test('dataset opt-tanaman: satu baris per pasangan OPT × tanaman inang', () => {
  const { data } = muat();
  const [ds] = optDatasets({ data });
  assert.equal(ds.slug, 'opt-tanaman');
  assert.equal(ds.kategori, 'budidaya');
  assert.equal(ds.halaman, '/opt/');
  assert.equal(ds.sumber.nama, 'Serum78 — dihimpun dari pustaka perlindungan tanaman (lihat halaman tiap OPT)');
  assert.deepEqual(ds.kolom.map((k) => k.id), ['tanaman', 'kelompok', 'opt', 'nama_ilmiah', 'kategori', 'golongan', 'bagian_diserang', 'fase_rentan', 'halaman']);
  assert.equal(ds.baris.length, 8); // wereng 2 + blas 2 + kerdil 1 + eceng 1 + antraknosa 1 + inger-inger 1
  const ids = new Set(ds.kolom.map((k) => k.id));
  for (const b of ds.baris) for (const k of Object.keys(b)) assert.ok(ids.has(k), k);
  assert.deepEqual(ds.baris.find((b) => b.opt === 'Inger-inger'), {
    tanaman: 'Jati', kelompok: 'kehutanan', opt: 'Inger-inger', nama_ilmiah: 'Neotermes tectonae', kategori: 'hama', golongan: 'serangga',
    bagian_diserang: 'batang', fase_rentan: '', halaman: '/opt/hama/inger-inger-jati/'
  });
  assert.deepEqual(optDatasets({ data: { ...data, opt: { daftar: [], bySlug: {}, byTanaman: {} } } }), [], 'tanpa data → tanpa dataset');
});

test('peta situs: tautan kategori, tiap OPT (A–Z per kategori), dan per tanaman', () => {
  const { data } = muat();
  const html = optSitemapHtml({ data });
  assert.match(html, /<h2>Hama, Penyakit &amp; Gulma — basis data<\/h2>/);
  assert.match(html, /href="\/opt\/penyakit\/">Penyakit tanaman \(3\)/);
  assert.match(html, /href="\/opt\/tanaman\/cabai-merah\/">Cabai merah \(1\)/);
  // Peta situs mengaku memuat semua halaman: setiap halaman OPT ikut ditautkan, di bawah kategorinya.
  for (const o of data.opt.daftar) assert.ok(html.includes(`href="${o.url}"`), `peta situs: ${o.url}`);
  assert.match(html, /href="\/opt\/hama\/">[^<]*<\/a><ul><li><a href="\/opt\/hama\//);
  assert.equal(optSitemapHtml({ data: { ...data, opt: { daftar: [], bySlug: {}, byTanaman: {} } } }), '');
});

test('tanpa data OPT: halaman kategori & indeks tetap ada, noindex, tidak masuk sitemap', () => {
  const report = { errors: [], warnings: [] };
  const data = { ...DATA_TANAMAN };
  data.opt = susunOpt([], report, data);
  assert.deepEqual(report.warnings, [], 'belum ada berkas → tidak membanjiri peringatan');
  const ctx = buatCtx(data);
  const { api, keluaran } = buatApi();
  renderOpt(ctx, api);
  assert.deepEqual(optUrls(ctx), ['/opt/hama/', '/opt/penyakit/', '/opt/gulma/', '/opt/tanaman/']);
  assert.match(keluaran.get('opt/hama/index.html'), /<meta name="robots" content="noindex, follow">/);
  assert.match(keluaran.get('opt/hama/index.html'), /sedang disusun/);
  assert.deepEqual(api.sitemap, []);
  assert.deepEqual(JSON.parse(keluaran.get('data/opt.json')), { versi: '2026-11-19', jumlah: 0, opt: [] });
  assert.equal(optAfterArticle(ctx, { url: '/pangan/padi/', body: '' }, ''), '');
});

// ---------------------------------------------------------------- regresi hasil reviu
/** Lompatan tingkat heading (mis. h1 → h3) di dalam <main> (atau seluruh potongan bila tidak ada <main>). */
function lompatanHeading(html) {
  const m = /<main\b[\s\S]*?<\/main>/.exec(html);
  const lv = [...(m ? m[0] : html).matchAll(/<h([1-6])\b/g)].map((x) => Number(x[1]));
  const out = [];
  for (let i = 1; i < lv.length; i++) if (lv[i] > lv[i - 1] + 1) out.push(`h${lv[i - 1]}→h${lv[i]}`);
  return out;
}

/** Data tanaman fixture + komoditas tambahan (di memori). */
function susunDengan(komoditasTambahan, ...raws) {
  const report = { errors: [], warnings: [] };
  const data = { ...DATA_TANAMAN, komoditas: { ...DATA_TANAMAN.komoditas } };
  for (const k of komoditasTambahan) data.komoditas[k.slug] = k;
  data.opt = susunOpt(raws.map((r) => ({ base: r.slug, file: `src/data/opt/${r.slug}.json`, raw: r })), report, data);
  return { report, data };
}

test('reviu: tag HTML tanpa spasi atau tanpa ">" ikut tertangkap; "<" biasa tidak', () => {
  const kasus = ['<svg/onload=alert(1)>', '<img/src=x onerror=alert(1)>', 'Ulat <img src=x onerror=alert(1)', 'teks <!-- komentar', '</b'];
  for (const s of kasus) {
    const { report } = susun(dasar({ gejala: [s] }));
    assert.ok(adaGalat(report, 'tag HTML tidak diizinkan di "gejala[0]"'), s);
  }
  const aman = susun(dasar({ gejala: ['Ambang < 40 HST', 'populasi <5 ekor', 'skor <= 3 dan > 10 rumpun', 'C/N < 20'] }));
  assert.ok(!adaGalat(aman.report, 'tag HTML'), aman.report.errors.join('\n'));
});

test('reviu: slug "constructor"/"__proto__" di tanaman_inang/terkait → galat, build tidak mogok', () => {
  const { report, data } = susun(dasar({ tanaman_inang: ['padi-sawah', 'constructor', '__proto__', 'toString'], terkait: ['constructor', 'hasOwnProperty'] }));
  for (const t of ['constructor', '__proto__', 'toString']) assert.ok(adaGalat(report, `tanaman_inang "${t}" tidak ada`), t);
  for (const t of ['constructor', 'hasOwnProperty']) assert.ok(adaGalat(report, `terkait "${t}" tidak ada`), t);
  const o = data.opt.daftar[0];
  assert.deepEqual(o.tanaman_inang, ['padi-sawah']);
  assert.deepEqual(o._terkait, []);
  assert.deepEqual(Object.keys(data.opt.byTanaman), ['padi-sawah']);
  const ctx = buatCtx(data);
  const { api } = buatApi();
  assert.doesNotThrow(() => { optDatasets(ctx); renderOpt(ctx, api); optSitemapHtml(ctx); });
  assert.throws(() => renderPanel(ctx, 'opt', { tanaman: 'constructor' }), /"constructor" tidak ditemukan/);
  assert.throws(() => renderPanel(ctx, 'opt', { tanaman: '__proto__' }), /"__proto__" tidak ditemukan/);
});

test('reviu: isi bertingkat yang bukan teks dilaporkan, bukan terbuang diam-diam', () => {
  const { report, data } = susun(dasar({
    ambang: { teks: 'Ambang 5 ekor per rumpun', sumber: { judul: 'Ditjen Tanaman Pangan' } },
    pengendalian: { pencegahan: ['Sanitasi', { teks: 'Varietas tahan' }], kimia: { catatan: ['Hanya bila perlu.', 'Ikuti label.'], bahan_aktif: ['pimetrozin', 7] } },
    sumber: [{ judul: 'Pedoman', publisher: 'Kementan', year: 2018 }, { judul: 'Buku', penerbit: { nama: 'BBPOPT' } }]
  }));
  for (const m of ['"ambang.sumber" harus berupa teks', '"pengendalian.pencegahan" harus berisi teks saja', '"pengendalian.kimia.catatan" harus berupa teks',
    '"pengendalian.kimia.bahan_aktif" harus berisi teks saja', '"sumber[1].penerbit" harus berupa teks']) assert.ok(adaGalat(report, m), m);
  assert.ok(adaPeringatan(report, 'kolom "sumber[0].publisher" tidak dikenal'));
  assert.ok(adaPeringatan(report, 'kolom "sumber[0].year" tidak dikenal'));
  assert.equal(data.opt.daftar.length, 1, 'tetap dirender untuk pratinjau');
  assert.deepEqual(susun(dasar()).report.errors, [], 'fixture sah tetap tanpa galat');
});

test('reviu: "diperbarui" harus tanggal kalender sungguhan; tanggal salah tidak masuk sitemap/JSON-LD', () => {
  const { report, data } = susun(dasar({ diperbarui: '2026-02-30' }));
  assert.ok(adaGalat(report, '"diperbarui" harus tanggal'));
  assert.equal(data.opt.daftar[0].diperbarui, '');
  const ctx = buatCtx(data);
  const { api, keluaran } = buatApi();
  renderOpt(ctx, api);
  const h = keluaran.get('opt/hama/wereng-batang-cokelat/index.html');
  assert.ok(!h.includes('2026-02-30') && !h.includes('Diperbarui'), 'tanggal tidak sah tidak ditampilkan');
  assert.equal(api.sitemap.find((s) => s.loc === '/opt/hama/wereng-batang-cokelat/').lastmod, '2026-11-19', 'lastmod = tanggal build');
  assert.ok(!JSON.stringify(api.sitemap).includes('2026-02-30'));
  assert.ok(!adaGalat(susun(dasar({ diperbarui: '2028-02-29' })).report, 'diperbarui'), 'tahun kabisat sah');
});

test('reviu: "OPT utama kelapa" tidak berlaku untuk kelapa sawit (kata = nama tanaman lain bukan awalan)', () => {
  const kelapa = { slug: 'kelapa', nama: 'Kelapa', kelompok: 'perkebunan' };
  const sawit = { slug: 'kelapa-sawit', nama: 'Kelapa sawit', kelompok: 'perkebunan' };
  const padi = { slug: 'padi-sawah', nama: 'Padi sawah', kelompok: 'pangan' };
  const o = { status: ['OPT utama kelapa'], _inang: [kelapa, sawit] };
  assert.equal(utamaUntuk(o, kelapa), true);
  assert.equal(utamaUntuk(o, sawit), false);
  assert.equal(utamaUntuk({ status: ['OPT utama padi'], _inang: [padi] }, padi), true, 'awalan tetap berlaku bila bukan nama tanaman');
  // Inang OPT hanya kelapa sawit, tetapi "kelapa" adalah nama tanaman situs → tetap bukan awalan.
  assert.equal(utamaUntuk({ status: ['OPT utama kelapa'], _inang: [sawit] }, sawit, new Set(['kelapa', 'kelapa sawit', 'padi sawah'])), false);
  // Nama tanaman + keterangan (data nyata src/data/opt/penggerek-umbi-kentang.json).
  const kentang = { slug: 'kentang', nama: 'Kentang', kelompok: 'hortikultura' };
  assert.equal(utamaUntuk({ status: ['OPT utama kentang di lahan dan gudang'], _inang: [kentang] }, kentang), true);
  const diRiau = { status: ['OPT utama kelapa sawit di Riau'], _inang: [kelapa, sawit] };
  assert.equal(utamaUntuk(diRiau, sawit), true);
  assert.equal(utamaUntuk(diRiau, kelapa), false, 'nama terpanjang yang mengawali frasa yang dipakai');
  // Lewat panel: kumbang dengan status "OPT utama kelapa" berlabel "utama" di panel kelapa, tidak di panel kelapa sawit.
  const kom = [{ ...kelapa, halaman: '/perkebunan/kelapa/' }, { ...sawit, halaman: '/perkebunan/kelapa-sawit/' }];
  const { report, data } = susunDengan(kom,
    dasar({ slug: 'kumbang-uji', nama: 'Kumbang uji', status: ['OPT utama kelapa'], tanaman_inang: ['kelapa', 'kelapa-sawit'] }),
    dasar({ slug: 'kumbang-sawit-uji', nama: 'Kumbang sawit uji', status: ['OPT utama kelapa'], tanaman_inang: ['kelapa-sawit'] }));
  assert.deepEqual(report.errors, []);
  const ctx = buatCtx(data);
  const baris = (slug) => renderPanel(ctx, 'opt', { komoditas: slug }).html.match(/<tr><th scope="row">[\s\S]*?<\/th>/g);
  assert.match(baris('kelapa').join(''), /Kumbang uji<\/a> <span class="badge badge-brown">Hama<\/span> <span class="badge badge-gold">utama<\/span>/);
  assert.ok(!baris('kelapa-sawit').join('').includes('utama'), baris('kelapa-sawit').join('\n'));
});

test('reviu: status utama per kelompok memakai sinonim ("hutan tanaman" → kehutanan) dan "sayuran"', () => {
  // Kalimat status dari data nyata src/data/opt/alang-alang.json.
  const o = { status: ['Gulma utama perkebunan, lahan kering, dan hutan tanaman'] };
  assert.equal(utamaUntuk(o, { slug: 'jati', nama: 'Jati', kelompok: 'kehutanan' }), true);
  assert.equal(utamaUntuk(o, { slug: 'karet', nama: 'Karet', kelompok: 'perkebunan' }), true);
  assert.equal(utamaUntuk(o, { slug: 'padi-gogo', nama: 'Padi gogo', kelompok: 'pangan' }), false);
  assert.equal(utamaUntuk({ status: ['OPT utama tanaman pangan'] }, { slug: 'jagung', nama: 'Jagung hibrida', kelompok: 'pangan' }), true);
  // Dari src/data/opt/teki.json: "lahan kering" tidak bisa dipetakan, "perkebunan muda" → perkebunan, "sayuran" → kategori sayuran.
  const teki = { status: ['Gulma utama lahan kering, sayuran, dan perkebunan muda'] };
  assert.equal(utamaUntuk(teki, { slug: 'tebu', nama: 'Tebu', kelompok: 'perkebunan', kategori: 'Tanaman Industri' }), true);
  assert.equal(utamaUntuk(teki, { slug: 'jagung', nama: 'Jagung hibrida', kelompok: 'pangan', kategori: 'Serealia' }), false);
  assert.equal(utamaUntuk(teki, { slug: 'buncis', nama: 'Buncis', kelompok: 'hortikultura', kategori: 'Kacang sayur' }), true);
  const sayur = { status: ['OPT utama sayuran'] };
  assert.equal(utamaUntuk(sayur, { slug: 'cabai-merah', nama: 'Cabai merah', kelompok: 'hortikultura', kategori: 'Sayuran buah' }), true);
  assert.equal(utamaUntuk(sayur, { slug: 'mangga', nama: 'Mangga', kelompok: 'hortikultura', kategori: 'Buah-buahan' }), false);
  // Lewat data: kategori komoditas ikut terbaca dari src/data/komoditas (cabai-merah: "Sayuran buah").
  const { data } = susun(dasar({ status: ['OPT utama sayuran'], tanaman_inang: ['cabai-merah'] }));
  assert.match(renderPanel(buatCtx(data), 'opt', { komoditas: 'cabai-merah' }).html, /badge-gold">utama</);
});

test('reviu: urutan heading tanpa lompatan (panel opt-indeks di /opt/ & semua halaman bangkitan)', () => {
  const { data } = muat();
  const ctx = buatCtx(data);
  const report = { errors: [], warnings: [] };
  const indeks = processBody(ctx, { where: 'src/content/opt/_index.html', body: '<p>Pengantar singkat.</p><div data-panel="opt-indeks"></div>' }, report);
  assert.deepEqual(report.errors, []);
  assert.deepEqual(lompatanHeading(`<h1>Hama, Penyakit &amp; Gulma (OPT)</h1>${indeks.html}`), [], 'h1 langsung disusul kartu h3');
  assert.match(indeks.html, /<h2 id="opt-per-kategori">Cari menurut kategori<\/h2>\s*<div class="cards">/);
  const { api, keluaran } = buatApi();
  renderOpt(buatCtx(data, ['/pangan/padi/', '/budidaya/pengendalian-hama-terpadu/', '/budidaya/pestisida-aman/']), api);
  for (const [p, isi] of keluaran) if (p.endsWith('.html')) assert.deepEqual(lompatanHeading(isi), [], p);
  const panel = renderPanel(ctx, 'opt', { tanaman: 'padi-sawah' }).html;
  assert.deepEqual(lompatanHeading(`<h1>x</h1>${panel}`), []);
});

test('reviu: lencana "utama"/"penting" kontras ≥ 4,5:1 di mode terang & gelap', () => {
  const css = fs.readFileSync(path.join(PROYEK, 'src', 'assets', 'css', 'app.css'), 'utf8');
  const terang = /:root\s*\{([\s\S]*?)\}/.exec(css)[1];
  const gelap = /@media \(prefers-color-scheme: dark\)\s*\{\s*:root\s*\{([\s\S]*?)\}/.exec(css)[1];
  const token = (blok, nama) => new RegExp(`${nama}:\\s*(#[0-9a-fA-F]{6})\\b`).exec(blok)[1];
  const lum = (hex) => {
    const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  };
  const kontras = (a, b) => {
    const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p);
    return (x + 0.05) / (y + 0.05);
  };
  for (const [mode, blok] of [['terang', terang], ['gelap', gelap]]) {
    const k = kontras(token(blok, '--c-warn'), token(blok, '--c-accent-soft'));
    assert.ok(k >= 4.5, `${mode}: --c-warn di atas --c-accent-soft = ${k.toFixed(2)}:1`);
  }
  const blokOpt = css.slice(css.indexOf('/* === OPT === */'));
  assert.match(blokOpt, /\.opt-meta \.badge-gold, \.opt-status \.badge-gold, \.opt-panel \.badge-gold \{ color: var\(--c-warn\); \}/);
  // Setiap lencana emas yang dirender modul berada di dalam wadah yang warnanya sudah dikoreksi.
  const { data } = muat();
  const ctx = buatCtx(data);
  const { api, keluaran } = buatApi();
  renderOpt(ctx, api);
  const html = [...keluaran.values(), renderPanel(ctx, 'opt', { tanaman: 'padi-sawah' }).html].join('\n');
  assert.ok(html.includes('badge-gold'), 'fixture memuat lencana emas');
  const sisa = html.replace(/<div class="opt-meta">[\s\S]*?<\/div>/g, '').replace(/<p class="opt-status">[\s\S]*?<\/p>/g, '')
    .replace(/<section class="panel soil opt-panel"[\s\S]*?<\/section>/g, '');
  assert.ok(!sisa.includes('badge-gold'), 'lencana emas di luar .opt-meta/.opt-status/.opt-panel');
});

test('reviu: nama berpenanda _miring_ → <em> di HTML, teks polos di title/remah roti/JSON/pencarian/dataset', () => {
  const { report, data } = susun(dasar({ nama: 'Busuk _Phytophthora_ uji' }));
  assert.deepEqual(report.errors, []);
  const ctx = buatCtx(data);
  const { api, keluaran } = buatApi();
  renderOpt(ctx, api);
  const h = keluaran.get('opt/hama/wereng-batang-cokelat/index.html');
  assert.match(h, /<h1>Busuk <em>Phytophthora<\/em> uji<\/h1>/);
  assert.match(h, /<title>Busuk Phytophthora uji \(Nilaparvata lugens\): gejala dan pengendalian — Serum78<\/title>/);
  assert.match(h, /<span aria-current="page">Busuk Phytophthora uji<\/span>/);
  assert.ok(!h.includes('_Phytophthora_'), 'penanda tidak bocor ke halaman (title, og:title, JSON-LD)');
  assert.equal(JSON.parse(keluaran.get('data/opt.json')).opt[0].nama, 'Busuk Phytophthora uji');
  assert.equal(api.searchIndex.find((x) => x.u === '/opt/hama/wereng-batang-cokelat/').t, 'Busuk Phytophthora uji (Nilaparvata lugens)');
  assert.ok(optDatasets(ctx)[0].baris.every((b) => b.opt === 'Busuk Phytophthora uji'));
  assert.match(keluaran.get('opt/tanaman/padi-sawah/index.html'), /<a href="\/opt\/hama\/wereng-batang-cokelat\/">Busuk <em>Phytophthora<\/em> uji<\/a>/);
  assert.match(renderPanel(ctx, 'opt', { tanaman: 'padi-sawah' }).html, />Busuk <em>Phytophthora<\/em> uji<\/a>/);
  const indeks = processBody(ctx, { where: 'uji.html', body: '<div data-panel="opt-indeks"></div>' }, { errors: [], warnings: [] }).html;
  assert.match(indeks, />Busuk <em>Phytophthora<\/em> uji<\/a>/);
  assert.match(keluaran.get('opt/hama/index.html'), /<h3>Busuk <em>Phytophthora<\/em> uji<\/h3>/);
});

test('reviu: namaIlmiahHtml memiringkan singkatan binomial di dalam kurung, bukan nama virus/penulis', () => {
  assert.equal(namaIlmiahHtml('Colletotrichum spp. (C. scovillei, C. truncatum, kompleks C. gloeosporioides)'),
    '<em>Colletotrichum</em> spp. (<em>C. scovillei</em>, <em>C. truncatum</em>, kompleks <em>C. gloeosporioides</em>)');
  assert.equal(namaIlmiahHtml('Pyricularia oryzae (syn. P. grisea)'), '<em>Pyricularia oryzae</em> (syn. <em>P. grisea</em>)');
  assert.equal(namaIlmiahHtml('Potyvirus (Soybean mosaic virus)'), '<em>Potyvirus</em> (Soybean mosaic virus)');
  assert.equal(namaIlmiahHtml('Fusarium oxysporum (E.F. Sm.)'), '<em>Fusarium oxysporum</em> (E.F. Sm.)');
  assert.equal(namaIlmiahHtml('Pepper yellow leaf curl virus (PepYLCV)'), '<em>Pepper yellow leaf curl virus</em> (PepYLCV)');
  assert.equal(namaIlmiahHtml('Spodoptera (<b>x</b>)'), '<em>Spodoptera</em> (&lt;b&gt;x&lt;/b&gt;)', 'isi kurung tetap di-escape');
});
