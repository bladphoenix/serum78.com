#!/usr/bin/env node
// Build statis Serum78 — tanpa dependensi.
//   node build/build.mjs            → bangun ke public/ (+ app/views/shell.html)
//   node build/build.mjs --check    → validasi saja, tidak menulis apa pun
//   node build/build.mjs --out=DIR  → bangun ke DIR (untuk pratinjau; aman dipakai paralel)
import fs from 'node:fs';
import path from 'node:path';
import {
  ROOT, esc, stripTags, readJSON, listFiles, listDirs, writeFile, copyDir, rmDir, hashContent,
  fmtDate, toCSV, rel, isTempName, SKIP_ASSET_DIRS
} from './lib/util.mjs';
import { renderDocument, breadcrumbHtml, breadcrumbLd, icon, iconBox } from './lib/layout.mjs';
import { loadAllData, defaultPola, komoditasForClient, stripPrivate } from './lib/data.mjs';
import { parseContentFile, validatePage, processBody } from './lib/content.mjs';
import { statTableHtml, chartForDataset, fmtCell } from './lib/panels.mjs';
import { loadOpt, optUrls, optDatasets, optAfterArticle, renderOpt, optSitemapHtml } from './lib/opt.mjs';
import { loadPeta, petaUrls, petaDatasets, renderPeta, petaHomeSection, petaSitemapHtml, petaAfterArticle } from './lib/peta.mjs';
import * as agro from '../src/assets/js/agro.js';

const args = process.argv.slice(2);
const CHECK = args.includes('--check');
const outArg = args.find((a) => a.startsWith('--out='));
const OUT = outArg ? path.resolve(outArg.slice(6)) : path.join(ROOT, 'public');
const DEFAULT_OUT = !outArg;
const QUIET = args.includes('--quiet');
// Mode pratinjau: SERUM78_NOINDEX=1 → semua halaman noindex dan robots.txt menolak perayap.
const FORCE_NOINDEX = process.env.SERUM78_NOINDEX === '1' || args.includes('--noindex');

const report = { errors: [], warnings: [] };
const site = readJSON(path.join(ROOT, 'src', 'site.json'), report.errors);
const sections = readJSON(path.join(ROOT, 'src', 'content', '_sections.json'), report.errors) || [];
sections.sort((a, b) => a.order - b.order);
const sectionBySlug = Object.fromEntries(sections.map((s) => [s.slug, s]));

const now = new Date();
const buildDate = process.env.BUILD_DATE || now.toISOString().slice(0, 10);

// ------------------------------------------------------------------ aset
function assetFiles(dir, acc = []) {
  if (!fs.existsSync(dir)) return acc;
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    if (isTempName(e.name)) continue;
    if (e.isDirectory() && SKIP_ASSET_DIRS.has(e.name)) continue;
    const p = path.join(dir, e.name);
    if (e.isDirectory()) assetFiles(p, acc);
    else acc.push(p);
  }
  return acc.sort();
}
function readOrEmpty(f) {
  try { return fs.readFileSync(f); } catch (e) { if (e.code === 'ENOENT') return Buffer.alloc(0); throw e; }
}
const ASSET_SRC = path.join(ROOT, 'src', 'assets');
const HAS_CALC_CSS = fs.existsSync(path.join(ASSET_SRC, 'css', 'kalkulator.css'));
const HAS_APP_CSS = fs.existsSync(path.join(ASSET_SRC, 'css', 'aplikasi.css'));
const HAS_APP_JS = fs.existsSync(path.join(ASSET_SRC, 'js', 'aplikasi.js'));
const HAS_PETA_CSS = fs.existsSync(path.join(ASSET_SRC, 'css', 'peta.css'));
const HAS_PETA_JS = fs.existsSync(path.join(ASSET_SRC, 'js', 'peta.js'));
const assetVersion = hashContent(Buffer.concat(assetFiles(ASSET_SRC).map(readOrEmpty)), 10);

const ctx = {
  site, sections, buildDate, buildDateLabel: fmtDate(buildDate), assetVersion,
  data: null, pageUrls: new Set(), forceNoindex: FORCE_NOINDEX
};

// ------------------------------------------------------------------ data & konten
ctx.data = loadAllData(ROOT, report);
ctx.data.opt = loadOpt(ROOT, report, ctx.data);
ctx.data.peta = loadPeta(ROOT, report, ctx.data);

const pages = [];
for (const sec of sections) {
  const dir = path.join(ROOT, 'src', 'content', sec.slug);
  for (const file of listFiles(dir, '.html')) {
    const base = path.basename(file);
    if (base.startsWith('_') && base !== '_index.html') continue;
    const p = parseContentFile(file, sec, report);
    if (!p) continue;
    validatePage(p, report);
    pages.push(p);
  }
}
for (const d of listDirs(path.join(ROOT, 'src', 'content'))) {
  if (!sectionBySlug[path.basename(d)]) report.warnings.push(`${rel(d)}: folder tidak terdaftar di _sections.json (diabaikan)`);
}
const seenUrl = new Map();
for (const p of pages) {
  if (seenUrl.has(p.url)) report.errors.push(`${p.where}: URL ${p.url} bentrok dengan ${seenUrl.get(p.url)}`);
  seenUrl.set(p.url, p.where);
}
const articles = pages.filter((p) => !p.isIndex);
const sectionIntro = Object.fromEntries(pages.filter((p) => p.isIndex).map((p) => [p.section.slug, p]));

// ------------------------------------------------------------------ dataset (statistik + turunan)
function derivedDatasets(data) {
  const out = [];
  const kom = Object.values(data.komoditas).sort((a, b) => a.nama.localeCompare(b.nama, 'id'));
  if (kom.length) {
    out.push({
      slug: 'komoditas-budidaya', kategori: 'budidaya', judul: 'Parameter budidaya komoditas',
      deskripsi: 'Syarat tumbuh, pola tanam acuan, populasi per hektare dan per m², kebutuhan benih, dan potensi hasil untuk komoditas pangan, hortikultura, dan perkebunan.',
      sumber: { nama: 'Serum78 — dihimpun dari pustaka resmi (lihat halaman tiap komoditas)' },
      kolom: [
        { id: 'nama', label: 'Komoditas', tipe: 'teks' }, { id: 'nama_latin', label: 'Nama ilmiah', tipe: 'teks' },
        { id: 'kelompok', label: 'Kelompok', tipe: 'teks' }, { id: 'umur', label: 'Umur panen', tipe: 'teks' },
        { id: 'ketinggian', label: 'Ketinggian', satuan: 'm dpl', tipe: 'angka', desimal: 0 },
        { id: 'ph', label: 'pH', tipe: 'angka', desimal: 1 }, { id: 'pola', label: 'Pola tanam acuan', tipe: 'teks' },
        { id: 'populasi_m2', label: 'Populasi', satuan: 'titik/m²', tipe: 'angka', desimal: 3 },
        { id: 'populasi_ha', label: 'Populasi', satuan: 'titik/ha', tipe: 'angka', desimal: 0 },
        { id: 'benih_kg_ha', label: 'Benih', satuan: 'kg/ha', tipe: 'angka', desimal: 1 },
        { id: 'hasil', label: 'Potensi hasil', tipe: 'angka', desimal: 1 }, { id: 'hasil_satuan', label: 'Satuan hasil', tipe: 'teks' },
        { id: 'rata_nasional', label: 'Rata-rata nasional', tipe: 'angka', desimal: 2 }, { id: 'rata_keterangan', label: 'Satuan & tahun rata-rata', tipe: 'teks' }
      ],
      baris: kom.map((k) => {
        const pola = defaultPola(k);
        const pm = agro.populasiPerM2(pola);
        const st = k.syarat_tumbuh || {};
        const um = k.umur_panen;
        return {
          nama: k.nama, nama_latin: k.nama_latin || '', kelompok: k.kelompok,
          umur: um ? `${agro.fmtRentang([um.min, um.max])} ${um.satuan || 'hari'}` : '',
          ketinggian: agro.rentang(st.ketinggian_mdpl), ph: agro.rentang(st.ph), pola: pola ? pola.nama : '',
          populasi_m2: pm !== null ? Number(pm.toFixed(4)) : null, populasi_ha: pm !== null ? Math.round(pm * 10000) : null,
          benih_kg_ha: agro.rentang(k.benih && k.benih.kebutuhan_kg_ha), hasil: agro.rentang(k.hasil && k.hasil.potensi),
          hasil_satuan: k.hasil ? `${k.hasil.satuan || ''} ${k.hasil.bentuk || ''}`.trim() : '',
          rata_nasional: k.hasil && k.hasil.rata_nasional && typeof k.hasil.rata_nasional.nilai === 'number' ? k.hasil.rata_nasional.nilai : null,
          rata_keterangan: k.hasil && k.hasil.rata_nasional ? [k.hasil.rata_nasional.satuan, k.hasil.rata_nasional.bentuk, k.hasil.rata_nasional.tahun, k.hasil.rata_nasional.sumber].filter(Boolean).join(' · ') : ''
        };
      })
    });
  }
  const pup = Object.values(data.pupuk).sort((a, b) => a.nama.localeCompare(b.nama, 'id'));
  if (pup.length) {
    const keys = ['N', 'P2O5', 'K2O', 'S', 'CaO', 'MgO', 'B', 'Zn', 'C_organik'];
    out.push({
      slug: 'pupuk-kandungan-hara', kategori: 'pupuk', judul: 'Kandungan hara pupuk',
      deskripsi: 'Kadar hara (%) pupuk anorganik, organik, dan pembenah tanah yang umum di Indonesia, beserta standar dan status subsidinya.',
      sumber: { nama: 'Serum78 — dihimpun dari SNI, label produsen, dan Kementan (lihat halaman tiap pupuk)' },
      kolom: [{ id: 'nama', label: 'Pupuk', tipe: 'teks' }, { id: 'jenis', label: 'Jenis', tipe: 'teks' },
        ...keys.map((k) => ({ id: k, label: agro.LABEL_HARA[k] || k, satuan: '%', tipe: 'angka', desimal: 2 })),
        { id: 'standar', label: 'Standar', tipe: 'teks' }, { id: 'subsidi', label: 'Subsidi', tipe: 'teks' }],
      baris: pup.map((p) => {
        const row = { nama: p.nama, jenis: p.jenis, standar: p.standar || '', subsidi: p.subsidi && p.subsidi.status ? 'Ya' : 'Tidak' };
        for (const k of keys) row[k] = p.kandungan && p.kandungan[k] !== undefined ? agro.rentang(p.kandungan[k]) : null;
        return row;
      })
    });
  }
  const tan = Object.values(data.tanah).sort((a, b) => a.nama.localeCompare(b.nama, 'id'));
  if (tan.length) {
    out.push({
      slug: 'jenis-tanah-indonesia', kategori: 'tanah', judul: 'Jenis tanah Indonesia',
      deskripsi: 'Jenis tanah utama di Indonesia beserta padanan klasifikasi USDA dan FAO, pH, kesuburan, sebaran, dan komoditas yang sesuai.',
      sumber: { nama: 'Serum78 — dihimpun dari Puslittanak/BBSDLP dan pustaka ilmu tanah' },
      kolom: [{ id: 'nama', label: 'Jenis tanah', tipe: 'teks' }, { id: 'usda', label: 'USDA', tipe: 'teks' }, { id: 'fao', label: 'FAO/WRB', tipe: 'teks' },
        { id: 'ph', label: 'pH', tipe: 'angka', desimal: 1 }, { id: 'kesuburan', label: 'Kesuburan', tipe: 'teks' },
        { id: 'sebaran', label: 'Sebaran', tipe: 'teks' }, { id: 'cocok', label: 'Cocok untuk', tipe: 'teks' }],
      baris: tan.map((t) => ({
        nama: t.nama, usda: (t.klasifikasi || {}).usda || '', fao: (t.klasifikasi || {}).fao_wrb || '', ph: agro.rentang(t.ph),
        kesuburan: t.kesuburan || '', sebaran: (t.sebaran || []).join(', '),
        cocok: (t.cocok_untuk || []).map((c) => (data.komoditas[c] ? data.komoditas[c].nama : c)).join(', ')
      }))
    });
  }
  const har = Object.values(data.hara);
  if (har.length) {
    const ord = ['non-mineral', 'makro-primer', 'makro-sekunder', 'mikro', 'bermanfaat'];
    har.sort((a, b) => ord.indexOf(a.kelompok) - ord.indexOf(b.kelompok) || a.nama.localeCompare(b.nama, 'id'));
    out.push({
      slug: 'unsur-hara-tanaman', kategori: 'hara', judul: 'Unsur hara tanaman',
      deskripsi: 'Unsur hara esensial dan bermanfaat: bentuk yang diserap, mobilitas dalam tanaman, letak gejala kekurangan, dan sumber pupuknya.',
      sumber: { nama: 'Serum78 — dihimpun dari pustaka nutrisi tanaman' },
      kolom: [{ id: 'nama', label: 'Unsur', tipe: 'teks' }, { id: 'simbol', label: 'Simbol', tipe: 'teks' }, { id: 'kelompok', label: 'Kelompok', tipe: 'teks' },
        { id: 'bentuk', label: 'Diserap sebagai', tipe: 'teks' }, { id: 'mobilitas', label: 'Mobilitas', tipe: 'teks' },
        { id: 'lokasi', label: 'Gejala di', tipe: 'teks' }, { id: 'pupuk', label: 'Sumber pupuk', tipe: 'teks' }],
      baris: har.map((h) => ({
        nama: h.nama, simbol: h.simbol, kelompok: h.kelompok, bentuk: (h.bentuk_diserap || []).join(', '), mobilitas: h.mobilitas || '',
        lokasi: h.lokasi_gejala || '', pupuk: (h.sumber_pupuk || []).map((s) => (data.pupuk[s] ? data.pupuk[s].nama : s)).join(', ')
      }))
    });
  }
  const poh = Object.values(data.pohon).sort((a, b) => a.nama.localeCompare(b.nama, 'id'));
  if (poh.length) {
    out.push({
      slug: 'jenis-pohon-hutan', kategori: 'kehutanan', judul: 'Jenis pohon hutan tanaman',
      deskripsi: 'Jenis pohon kehutanan: daur, jarak tanam umum, jumlah pohon per hektare, sifat kayu, dan syarat tumbuh.',
      sumber: { nama: 'Serum78 — dihimpun dari pustaka kehutanan (lihat halaman tiap jenis)' },
      kolom: [{ id: 'nama', label: 'Jenis', tipe: 'teks' }, { id: 'latin', label: 'Nama ilmiah', tipe: 'teks' },
        { id: 'daur', label: 'Daur', satuan: 'tahun', tipe: 'angka', desimal: 0 }, { id: 'jarak', label: 'Jarak tanam umum', tipe: 'teks' },
        { id: 'pohon_ha', label: 'Pohon per ha', tipe: 'angka', desimal: 0 }, { id: 'bj', label: 'Berat jenis', tipe: 'angka', desimal: 2 },
        { id: 'awet', label: 'Kelas awet', tipe: 'teks' }, { id: 'kuat', label: 'Kelas kuat', tipe: 'teks' },
        { id: 'tinggi', label: 'Ketinggian', satuan: 'm dpl', tipe: 'angka', desimal: 0 }],
      baris: poh.map((p) => {
        const j = (p.jarak_tanam || []).find((x) => x.default) || (p.jarak_tanam || [])[0];
        const pm = j ? agro.populasiPerM2(j) : null;
        return {
          nama: p.nama, latin: p.nama_latin, daur: agro.rentang(p.daur_tahun), jarak: j ? j.nama : '', pohon_ha: pm ? Math.round(pm * 10000) : null,
          bj: agro.rentang(p.kayu && p.kayu.berat_jenis), awet: (p.kayu || {}).kelas_awet || '', kuat: (p.kayu || {}).kelas_kuat || '',
          tinggi: agro.rentang((p.syarat_tumbuh || {}).ketinggian_mdpl)
        };
      })
    });
  }
  const kr = data.kriteria['kriteria-tanah'];
  if (kr && Array.isArray(kr.parameter)) {
    const rows = [];
    for (const p of kr.parameter) for (const k of p.kelas) rows.push({ parameter: p.label, satuan: p.satuan || '', metode: p.metode || '', kelas: k.label, rentang: k.teks, min: k.min ?? null, max: k.max ?? null });
    out.push({
      slug: 'kriteria-uji-tanah', kategori: 'tanah', judul: 'Kriteria penilaian hasil uji tanah',
      deskripsi: 'Batas kelas (sangat rendah sampai sangat tinggi) untuk menafsirkan hasil analisis kimia tanah.',
      sumber: { nama: kr.sumber || 'Balai Penelitian Tanah' },
      kolom: [{ id: 'parameter', label: 'Parameter', tipe: 'teks' }, { id: 'satuan', label: 'Satuan', tipe: 'teks' }, { id: 'metode', label: 'Metode', tipe: 'teks' },
        { id: 'kelas', label: 'Kelas', tipe: 'teks' }, { id: 'rentang', label: 'Rentang', tipe: 'teks' },
        { id: 'min', label: 'Batas bawah', tipe: 'angka', desimal: 2 }, { id: 'max', label: 'Batas atas', tipe: 'angka', desimal: 2 }],
      baris: rows
    });
  }
  if (data.satuan && Array.isArray(data.satuan.luas)) {
    out.push({
      slug: 'satuan-luas-lokal', kategori: 'budidaya', judul: 'Satuan luas lahan lokal',
      deskripsi: 'Padanan satuan luas tradisional di berbagai daerah (bata, tumbak, ru, bau, rante, dan lain-lain) dalam meter persegi.',
      sumber: { nama: typeof data.satuan.sumber === 'string' ? data.satuan.sumber : 'Serum78 — dihimpun dari berbagai sumber' },
      catatan: data.satuan.catatan,
      rujukan: data.satuan.rujukan,
      halaman: '/budidaya/satuan-luas-lahan/',
      kolom: [{ id: 'nama', label: 'Satuan', tipe: 'teks' }, { id: 'm2', label: 'Luas', satuan: 'm²', tipe: 'angka', desimal: 2 },
        { id: 'wilayah', label: 'Daerah pemakaian', tipe: 'teks' }, { id: 'keterangan', label: 'Keterangan', tipe: 'teks' }],
      baris: data.satuan.luas.map((s) => ({ nama: s.nama, m2: s.m2, wilayah: s.wilayah || '', keterangan: s.keterangan || '' }))
    });
  }
  return out;
}

const datasets = [
  ...Object.values(ctx.data.statistik).map((s) => ({ ...s, _statistik: true })),
  ...derivedDatasets(ctx.data),
  ...optDatasets(ctx),
  ...petaDatasets(ctx)
];
{
  const seenDs = new Set();
  for (const d of datasets) {
    if (seenDs.has(d.slug)) report.errors.push(`dataset "${d.slug}" ganda`);
    seenDs.add(d.slug);
  }
}

// ------------------------------------------------------------------ URL terdaftar
const STATIC_URLS = ['/', '/data/', '/glosarium/', '/cari/', '/peta-situs/'];
for (const u of STATIC_URLS) ctx.pageUrls.add(u);
for (const s of sections) if (!s.hidden) ctx.pageUrls.add(`/${s.slug}/`);
for (const p of pages) ctx.pageUrls.add(p.url);
for (const d of datasets) ctx.pageUrls.add(`/data/${d.slug}/`);
// Halaman bangkitan modul (OPT, peta potensi) — harus terdaftar sebelum artikel diproses agar tautan internal tervalidasi.
for (const u of [...optUrls(ctx), ...petaUrls(ctx)]) {
  if (ctx.pageUrls.has(u)) report.errors.push(`URL bangkitan ${u} bentrok dengan halaman lain`);
  ctx.pageUrls.add(u);
}
const ALLOWED_PREFIX = ['/aplikasi/', '/api/', '/data/unduh/', '/assets/'];

// ------------------------------------------------------------------ render artikel
const searchIndex = [];
const sitemap = [];
const outputs = new Map(); // path relatif → isi

function put(relPath, content) {
  // Setiap halaman HTML wajib ber-id unik: id ganda membuat tautan daftar isi/jangkar meleset dan melanggar HTML.
  if (relPath.endsWith('.html') && typeof content === 'string') {
    const seen = new Set();
    const ganda = new Set();
    for (const m of content.matchAll(/\sid="([^"]+)"/g)) (seen.has(m[1]) ? ganda : seen).add(m[1]);
    if (ganda.size) report.errors.push(`${relPath}: id ganda di halaman hasil build: ${[...ganda].slice(0, 8).join(', ')}`);
  }
  outputs.set(relPath, content);
}

function pageMetaLine(p, words) {
  const mins = Math.max(1, Math.round(words / 200));
  const parts = [];
  if (p.meta.updated) parts.push(`<span>${icon('kalender')}Diperbarui ${esc(fmtDate(p.meta.updated))}</span>`);
  parts.push(`<span>${icon('buku')}${mins} menit baca</span>`);
  return `<div class="page-meta">${parts.join('')}</div>`;
}

/** Tahun dataset untuk tampilan/JSON-LD: [2023, 2024, 2025] → "2023–2025" (pemisah '–') atau "2023/2025" (ISO 8601). */
function rentangTahun(t, pemisah) {
  if (!Array.isArray(t)) return String(t);
  const n = t.map(Number).filter(Number.isFinite);
  if (!n.length) return t.join(pemisah);
  const a = Math.min(...n);
  const b = Math.max(...n);
  return a === b ? String(a) : `${a}${pemisah}${b}`;
}

function sourcesHtml(sources) {
  if (!sources || !sources.length) return '';
  return `<section class="sources" id="sumber"><h2 id="sumber-judul">Sumber &amp; rujukan</h2><ol>${sources.map((s) => {
    const t = esc(s.title);
    const extra = [s.publisher, s.year].filter(Boolean).map(esc).join(', ');
    const main = s.url ? `<a href="${esc(s.url)}" rel="noopener nofollow">${t}</a>` : t;
    return `<li>${main}${extra ? ` — ${extra}` : ''}${s.note ? `. <span class="small">${esc(s.note)}</span>` : ''}</li>`;
  }).join('')}</ol></section>`;
}

function relatedHtml(p) {
  const rel = [];
  const seen = new Set([p.url]);
  for (const u of p.meta.related || []) {
    const q = pages.find((x) => x.url === u);
    if (q && !seen.has(u)) { rel.push(q); seen.add(u); }
  }
  for (const q of articles) {
    if (rel.length >= 6) break;
    if (q.section.slug === p.section.slug && q.meta.group === p.meta.group && !seen.has(q.url)) { rel.push(q); seen.add(q.url); }
  }
  if (!rel.length) return '';
  return `<section class="related" aria-labelledby="terkait-judul"><h2 id="terkait-judul">Baca juga</h2><div class="cards">${rel.map((q) => `<a class="card" href="${esc(q.url)}"><h3>${esc(q.meta.title)}</h3><p>${esc(q.meta.summary)}</p><span class="card-meta">${esc(q.section.title)}</span></a>`).join('')}</div></section>`;
}

function faqLd(html, url) {
  const items = [];
  const re = /<details class="faq">\s*<summary>([\s\S]*?)<\/summary>([\s\S]*?)<\/details>/gi;
  let m;
  while ((m = re.exec(html))) items.push({ '@type': 'Question', name: stripTags(m[1]), acceptedAnswer: { '@type': 'Answer', text: stripTags(m[2]) } });
  if (!items.length) return null;
  return { '@context': 'https://schema.org', '@type': 'FAQPage', mainEntity: items, url: site.url + url };
}

const allLinks = [];
for (const p of articles) {
  const out = processBody(ctx, p, report);
  allLinks.push(...out.links.map((l) => ({ from: p.where, href: l })));
  const afterBody = p.section.slug === 'halaman' ? '' : [petaAfterArticle(ctx, p, out.html), optAfterArticle(ctx, p, out.html)].filter(Boolean).join('\n');
  const crumbs = [{ name: 'Beranda', url: '/' }];
  if (p.section.slug !== 'halaman') crumbs.push({ name: p.section.title, url: `/${p.section.slug}/` });
  crumbs.push({ name: p.meta.title });
  // Panel yang disisipkan sesudah isi (mis. tabel OPT per tanaman) ikut masuk daftar isi bila punya <h2 id>.
  const tocItems = [...out.toc, ...[...afterBody.matchAll(/<h2 id="([^"]+)"[^>]*>([\s\S]*?)<\/h2>/g)].map((m) => ({ id: m[1], text: stripTags(m[2]) }))];
  if (p.meta.sources && p.meta.sources.length) tocItems.push({ id: 'sumber-judul', text: 'Sumber & rujukan' });
  const toc = tocItems.length >= 3 ? `<aside class="toc-aside" aria-label="Daftar isi"><details class="toc" open><summary>Daftar isi</summary><ol>${tocItems.map((t) => `<li><a href="#${esc(t.id)}">${esc(t.text)}</a></li>`).join('')}</ol></details></aside>` : '';
  const main = `<div class="wrap">
<header class="page-head">
${breadcrumbHtml(crumbs)}
<h1>${esc(p.meta.h1 || p.meta.title)}</h1>
<p class="lead">${esc(p.meta.summary)}</p>
${p.section.slug !== 'halaman' ? pageMetaLine(p, out.words) : ''}
</header>
<div class="article-layout${toc ? '' : ' no-toc'}">
<article class="prose">
${out.html}
${afterBody}
${sourcesHtml(p.meta.sources)}
${p.section.slug !== 'halaman' ? relatedHtml(p) : ''}
${p.section.slug !== 'halaman' && p.section.slug !== 'kalkulator' ? `<p class="disclaimer">${icon('info')} ${esc(site.disclaimer)}</p>` : ''}
</article>
${toc}
</div>
</div>`;
  const ld = [
    breadcrumbLd(ctx, crumbs),
    p.section.slug === 'halaman' ? null : {
      '@context': 'https://schema.org', '@type': 'Article', headline: p.meta.title, description: p.meta.summary, inLanguage: 'id',
      dateModified: p.meta.updated || buildDate, mainEntityOfPage: site.url + p.url,
      author: { '@type': 'Organization', name: site.name, url: site.url }, publisher: { '@type': 'Organization', name: site.name, url: site.url }
    },
    faqLd(out.html, p.url)
  ];
  const scripts = out.needsCalc ? ['/assets/js/kalkulator/index.js'] : [];
  const styles = out.needsCalc && HAS_CALC_CSS ? ['/assets/css/kalkulator.css'] : [];
  put(p.url.slice(1) + 'index.html', renderDocument(ctx, {
    title: p.meta.title, description: p.meta.description || p.meta.summary, path: p.url, main,
    active: p.section.slug === 'kalkulator' ? 'kalkulator' : '', jsonLd: ld, scripts, styles, ogType: 'article', noindex: p.meta.noindex
  }));
  searchIndex.push({ u: p.url, t: p.meta.title, s: p.meta.summary, c: p.section.title, k: (p.meta.tags || []).join(' '), h: out.toc.map((t) => t.text).join(' · ') });
  if (!p.meta.noindex) sitemap.push({ loc: p.url, lastmod: p.meta.updated || buildDate });
}

// ------------------------------------------------------------------ indeks bagian
function sectionPages(slug) {
  return articles.filter((p) => p.section.slug === slug).sort((a, b) => (a.meta.order ?? 999) - (b.meta.order ?? 999) || a.meta.title.localeCompare(b.meta.title, 'id'));
}

function pageListHtml(list) {
  return `<ul class="page-list">${list.map((q) => `<li><a href="${esc(q.url)}"><strong>${esc(q.meta.title)}</strong>${q.meta.subtitle ? `<em>${esc(q.meta.subtitle)}</em>` : ''}<span>${esc(q.meta.summary)}</span></a></li>`).join('')}</ul>`;
}

for (const sec of sections) {
  if (sec.hidden) continue;
  const list = sectionPages(sec.slug);
  const intro = sectionIntro[sec.slug];
  let introHtml = '';
  if (intro) {
    const o = processBody(ctx, intro, report);
    introHtml = `<div class="prose wide">${o.html}</div>`;
    allLinks.push(...o.links.map((l) => ({ from: intro.where, href: l })));
  }
  const groups = [...(sec.groups || [])];
  const byGroup = new Map(groups.map((g) => [g, []]));
  for (const q of list) {
    const g = byGroup.has(q.meta.group) ? q.meta.group : 'Lainnya';
    if (!byGroup.has(g)) byGroup.set(g, []);
    byGroup.get(g).push(q);
  }
  let groupsHtml = '';
  for (const [g, arr] of byGroup) {
    if (!arr.length) continue;
    // Awalan "grup-" agar id judul grup tidak bentrok dengan id di pengantar bagian (mis. <h2 id="padi">).
    groupsHtml += `<h2 class="group-title" id="grup-${esc(g.toLowerCase().replace(/[^a-z0-9]+/g, '-'))}">${esc(g)} <span class="badge">${arr.length}</span></h2>${pageListHtml(arr)}`;
  }
  if (!list.length) groupsHtml = `<div class="empty"><p>Bagian ini sedang disusun.</p></div>`;
  const crumbs = [{ name: 'Beranda', url: '/' }, { name: sec.title }];
  const main = `<div class="wrap">
<header class="page-head">
${breadcrumbHtml(crumbs)}
<div class="card-top">${iconBox(sec.icon)}<h1>${esc(intro && intro.meta.h1 ? intro.meta.h1 : sec.title)}</h1></div>
<p class="lead">${esc(intro ? intro.meta.summary : sec.description)}</p>
<div class="page-meta"><span>${icon('buku')}${list.length} artikel</span>${sec.slug === 'opt' && ctx.data.opt && ctx.data.opt.daftar.length ? `<span>${icon('hama')}${ctx.data.opt.daftar.length} OPT · ${Object.keys(ctx.data.opt.byTanaman || {}).length} tanaman</span>` : ''}</div>
</header>
${introHtml}
${groupsHtml}
</div>`;
  put(`${sec.slug}/index.html`, renderDocument(ctx, {
    title: sec.title, metaTitle: `${sec.title}: ${sec.short} — ${site.name}`, description: intro ? intro.meta.summary : sec.description,
    path: `/${sec.slug}/`, main, active: sec.slug === 'kalkulator' ? 'kalkulator' : '', jsonLd: [breadcrumbLd(ctx, crumbs), {
      '@context': 'https://schema.org', '@type': 'CollectionPage', name: sec.title, description: sec.description, url: `${site.url}/${sec.slug}/`,
      hasPart: list.slice(0, 50).map((q) => ({ '@type': 'Article', headline: q.meta.title, url: site.url + q.url }))
    }],
    scripts: introHtml.includes('data-widget="kalkulator"') ? ['/assets/js/kalkulator/index.js'] : []
  }));
  searchIndex.push({ u: `/${sec.slug}/`, t: sec.title, s: sec.description, c: 'Bagian', k: sec.short, h: '' });
  sitemap.push({ loc: `/${sec.slug}/`, lastmod: buildDate });
}

// ------------------------------------------------------------------ pusat data
const KAT_LABEL = { pangan: 'Tanaman pangan', hortikultura: 'Hortikultura', perkebunan: 'Perkebunan', kehutanan: 'Kehutanan', lahan: 'Lahan & iklim', tanah: 'Tanah', hara: 'Unsur hara', pupuk: 'Pupuk', budidaya: 'Budidaya', ekonomi: 'Ekonomi & harga', lainnya: 'Lainnya' };

function datasetDownloads(ds) {
  const cols = ds.kolom;
  const rows = ds.baris;
  put(`data/unduh/${ds.slug}.csv`, toCSV(cols, rows, ','));
  put(`data/unduh/${ds.slug}-excel.csv`, toCSV(cols, rows, ';'));
  put(`data/unduh/${ds.slug}.json`, JSON.stringify(stripPrivate({ slug: ds.slug, judul: ds.judul, deskripsi: ds.deskripsi, sumber: ds.sumber, tahun: ds.tahun, catatan: ds.catatan, kolom: cols, baris: rows }), null, 1));
}

for (const ds of datasets) {
  datasetDownloads(ds);
  const crumbs = [{ name: 'Beranda', url: '/' }, { name: 'Data Riset', url: '/data/' }, { name: ds.judul }];
  const src = ds.sumber || {};
  const main = `<div class="wrap">
<header class="page-head">
${breadcrumbHtml(crumbs)}
<h1>${esc(ds.judul)}</h1>
<p class="lead">${esc(ds.deskripsi)}</p>
<div class="page-meta"><span>${icon('data')}${ds.baris.length} baris · ${ds.kolom.length} kolom</span>${ds.tahun ? `<span>${icon('kalender')}${esc(rentangTahun(ds.tahun, '–'))}</span>` : ''}<span class="badge badge-blue">${esc(KAT_LABEL[ds.kategori] || ds.kategori)}</span></div>
</header>
<div class="btn-row no-print">
<a class="btn" href="/data/unduh/${esc(ds.slug)}.csv" download>${icon('unduh')}Unduh CSV</a>
<a class="btn btn-secondary" href="/data/unduh/${esc(ds.slug)}-excel.csv" download>${icon('unduh')}CSV untuk Excel (Indonesia)</a>
<a class="btn btn-secondary" href="/data/unduh/${esc(ds.slug)}.json">${icon('unduh')}JSON</a>
</div>
<p class="small muted">Sumber: ${src.url ? `<a href="${esc(src.url)}" rel="noopener">${esc(src.judul || src.nama)}</a>` : esc(src.judul || src.nama || '')}${src.nama && src.judul ? ` — ${esc(src.nama)}` : ''}${src.diakses ? ` (diakses ${esc(fmtDate(src.diakses))})` : ''}</p>
${chartForDataset(ds)}
${statTableHtml(ds)}
${ds.catatan ? `<div class="callout note"><p>${esc(ds.catatan)}</p></div>` : ''}
${Array.isArray(ds.rujukan) && ds.rujukan.length ? `<section class="sources"><h2>Rujukan</h2><ol>${ds.rujukan.map((r) => `<li>${r.url ? `<a href="${esc(r.url)}" rel="noopener nofollow">${esc(r.judul || r.url)}</a>` : esc(r.judul || '')}${r.penerbit ? ` — ${esc(r.penerbit)}` : ''}${r.tahun ? `, ${esc(r.tahun)}` : ''}${r.diakses ? ` (diakses ${esc(fmtDate(r.diakses))})` : ''}</li>`).join('')}</ol></section>` : ''}
${ds.halaman && ctx.pageUrls.has(ds.halaman) ? `<p><a href="${esc(ds.halaman)}">Baca pembahasan lengkap ${icon('panah')}</a></p>` : ''}
</div>`;
  put(`data/${ds.slug}/index.html`, renderDocument(ctx, {
    title: ds.judul, description: ds.deskripsi, path: `/data/${ds.slug}/`, main, active: 'data',
    jsonLd: [breadcrumbLd(ctx, crumbs), {
      '@context': 'https://schema.org', '@type': 'Dataset', name: ds.judul, description: ds.deskripsi, url: `${site.url}/data/${ds.slug}/`, inLanguage: 'id',
      creator: { '@type': 'Organization', name: src.nama || site.name }, isAccessibleForFree: true,
      temporalCoverage: ds.tahun ? rentangTahun(ds.tahun, '/') : undefined,
      distribution: [
        { '@type': 'DataDownload', encodingFormat: 'text/csv', contentUrl: `${site.url}/data/unduh/${ds.slug}.csv` },
        { '@type': 'DataDownload', encodingFormat: 'application/json', contentUrl: `${site.url}/data/unduh/${ds.slug}.json` }
      ]
    }]
  }));
  searchIndex.push({ u: `/data/${ds.slug}/`, t: ds.judul, s: ds.deskripsi, c: 'Data', k: KAT_LABEL[ds.kategori] || '', h: '' });
  sitemap.push({ loc: `/data/${ds.slug}/`, lastmod: buildDate });
}

{
  const byKat = new Map();
  for (const ds of datasets) {
    const k = ds.kategori || 'lainnya';
    if (!byKat.has(k)) byKat.set(k, []);
    byKat.get(k).push(ds);
  }
  let cards = '';
  for (const [k, arr] of byKat) {
    cards += `<h2 class="group-title">${esc(KAT_LABEL[k] || k)} <span class="badge">${arr.length}</span></h2><div class="cards">${arr.map((ds) => `<a class="card" href="/data/${esc(ds.slug)}/"><h3>${esc(ds.judul)}</h3><p>${esc(ds.deskripsi)}</p><span class="card-meta"><span>${ds.baris.length} baris</span><span>${esc((ds.sumber || {}).nama || '')}</span></span></a>`).join('')}</div>`;
  }
  const riset = sectionPages('riset');
  const endpoints = [
    ['/data/komoditas.json', 'Semua komoditas: syarat tumbuh, pola tanam (dengan populasi per m²), benih, pupuk, hasil'],
    ['/data/pupuk.json', 'Semua pupuk dan kandungan haranya'],
    ['/data/tanah.json', 'Jenis tanah Indonesia'],
    ['/data/hara.json', 'Unsur hara tanaman'],
    ['/data/pohon.json', 'Jenis pohon kehutanan'],
    ['/data/kriteria-tanah.json', 'Kriteria penilaian hasil uji tanah'],
    ['/data/satuan.json', 'Satuan luas lokal'],
    ['/data/opt.json', 'Basis data organisme pengganggu tanaman (hama, penyakit, gulma) dan tanaman inangnya'],
    ['/data/wilayah.json', '38 provinsi dan 514 kabupaten/kota (kode BPS & Kemendagri)'],
    ['/data/potensi.json', 'Klaster potensi A/B/C per provinsi untuk padi, bawang merah, cabai, beserta kelas kesuburan tanah'],
    ['/data/peta-provinsi.json', 'Geometri peta 38 provinsi (path SVG terproyeksi; atribusi geoBoundaries/OSM/BPS)'],
    ['/data/status-kesuburan-ppt.json', 'Aturan kombinasi status kesuburan tanah (Pusat Penelitian Tanah 1995)'],
    ['/data/dataset.json', 'Daftar semua dataset beserta tautan unduhan'],
    ['/data/unduh/{dataset}.csv', 'Satu dataset dalam CSV (koma, titik desimal, UTF-8)'],
    ['/data/unduh/{dataset}-excel.csv', 'Satu dataset untuk Excel berbahasa Indonesia (titik koma, koma desimal)'],
    ['/data/unduh/{dataset}.json', 'Satu dataset dalam JSON'],
    ['/api/statistik/ringkas', 'Agregat anonim dari aplikasi pendataan (produktivitas per komoditas & provinsi, hanya kelompok ≥ 3 catatan)'],
    ['/api/petani/ringkas', 'Agregat anonim pendataan petani: jumlah petani & luas lahan per provinsi dan klaster (sel di bawah 3 petani disembunyikan)']
  ];
  const main = `<div class="wrap">
<header class="page-head">
${breadcrumbHtml([{ name: 'Beranda', url: '/' }, { name: 'Data Riset' }])}
<div class="card-top">${iconBox('data')}<h1>Data Riset Pertanian</h1></div>
<p class="lead">Tabel siap pakai untuk penelitian, tugas kuliah, dan perencanaan usaha tani — bisa dibaca langsung, diunduh sebagai CSV/Excel, atau diambil lewat API terbuka.</p>
<div class="page-meta"><span>${icon('data')}${datasets.length} dataset</span></div>
</header>
<div class="callout tip"><p class="callout-title">${icon('tip')}Cara memakai</p><p>Setiap dataset mencantumkan sumber aslinya. Saat mengutip, sebutkan sumber asli tersebut dan tautan halaman dataset di Serum78. Untuk Excel berbahasa Indonesia pilih tombol “CSV untuk Excel”.</p></div>
${cards || '<div class="empty"><p>Dataset sedang disusun.</p></div>'}
<section id="data-pengguna" class="section-block" aria-labelledby="data-pengguna-judul">
<h2 id="data-pengguna-judul">Data dari pengguna aplikasi</h2>
<p>Petani, penyuluh, dan peneliti yang memakai <a href="${esc(site.appPath)}">aplikasi pendataan</a> dapat memilih membagikan catatan panennya secara anonim. Ringkasannya tampil di bawah ini (hanya kelompok dengan minimal 3 catatan).</p>
<div id="agregat-pengguna" data-src="/api/statistik/ringkas"><p class="muted small">Memuat ringkasan…</p></div>
</section>
${riset.length ? `<h2>Metodologi &amp; sumber data</h2>${pageListHtml(riset.slice(0, 12))}` : ''}
<section id="api" aria-labelledby="api-judul">
<h2 id="api-judul">API data terbuka</h2>
<p>Semua berkas berikut dapat diambil langsung (format JSON/CSV, CORS untuk metode GET). Tidak perlu kunci API.</p>
<div class="table-wrap"><table><thead><tr><th scope="col">Alamat</th><th scope="col">Isi</th></tr></thead><tbody>${endpoints.map(([u, d]) => `<tr><td><code>${esc(u)}</code></td><td>${esc(d)}</td></tr>`).join('')}</tbody></table></div>
</section>
</div>`;
  put('data/index.html', renderDocument(ctx, {
    title: 'Data Riset Pertanian', metaTitle: `Data riset pertanian, perkebunan & kehutanan (CSV, Excel, API) — ${site.name}`,
    description: 'Dataset pertanian Indonesia siap unduh: parameter budidaya, kandungan pupuk, jenis tanah, unsur hara, jenis pohon, statistik produksi, dan API terbuka.',
    path: '/data/', main, active: 'data', jsonLd: [{ '@context': 'https://schema.org', '@type': 'DataCatalog', name: `Data Riset ${site.name}`, url: `${site.url}/data/`, dataset: datasets.map((d) => ({ '@type': 'Dataset', name: d.judul, url: `${site.url}/data/${d.slug}/` })) }]
  }));
  sitemap.push({ loc: '/data/', lastmod: buildDate });
}

// ------------------------------------------------------------------ JSON untuk browser/API
put('data/komoditas.json', JSON.stringify(komoditasForClient(ctx.data)));
put('data/pupuk.json', JSON.stringify(stripPrivate(Object.values(ctx.data.pupuk))));
put('data/tanah.json', JSON.stringify(stripPrivate(Object.values(ctx.data.tanah))));
put('data/hara.json', JSON.stringify(stripPrivate(Object.values(ctx.data.hara))));
put('data/pohon.json', JSON.stringify(stripPrivate(Object.values(ctx.data.pohon).map((p) => ({ ...p, jarak_tanam: (p.jarak_tanam || []).map((j) => ({ ...j, populasi_ha: Math.round(agro.populasiPerHa(j)) })) })))));
put('data/kriteria-tanah.json', JSON.stringify(ctx.data.kriteria['kriteria-tanah'] || null));
put('data/satuan.json', JSON.stringify(ctx.data.satuan || null));
put('data/dataset.json', JSON.stringify(datasets.map((d) => ({ slug: d.slug, judul: d.judul, kategori: d.kategori, baris: d.baris.length, halaman: `/data/${d.slug}/`, csv: `/data/unduh/${d.slug}.csv`, json: `/data/unduh/${d.slug}.json` }))));

// ------------------------------------------------------------------ modul bangkitan (OPT, peta potensi)
{
  const api = { put, searchIndex, sitemap, report, allLinks, pages, articles, datasets, sectionPages, pageListHtml, sourcesHtml, HAS_CALC_CSS, HAS_PETA_CSS, HAS_PETA_JS };
  renderOpt(ctx, api);
  renderPeta(ctx, api);
}

// ------------------------------------------------------------------ glosarium
{
  const items = ctx.data.glosarium;
  const letters = [...new Set(items.map((g) => g.istilah.trim()[0].toUpperCase()))].sort((a, b) => a.localeCompare(b, 'id'));
  let dl = '';
  let cur = '';
  for (const g of items) {
    const L = g.istilah.trim()[0].toUpperCase();
    const id = 'g-' + g.istilah.toLowerCase().normalize('NFKD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
    if (L !== cur) { cur = L; dl += `<dt class="visually-hidden" id="huruf-${esc(L)}">${esc(L)}</dt><dd class="visually-hidden">Huruf ${esc(L)}</dd>`; }
    const see = g.lihat && ctx.pageUrls.has(g.lihat.split('#')[0]) ? ` <a class="see" href="${esc(g.lihat)}">Selengkapnya ${icon('panah')}</a>` : '';
    dl += `<dt id="${esc(id)}">${esc(g.istilah)}</dt><dd>${esc(g.definisi)}${see}</dd>`;
    searchIndex.push({ u: `/glosarium/#${id}`, t: g.istilah, s: g.definisi.slice(0, 160), c: 'Glosarium', k: '', h: '' });
  }
  const main = `<div class="wrap">
<header class="page-head">
${breadcrumbHtml([{ name: 'Beranda', url: '/' }, { name: 'Glosarium' }])}
<h1>Glosarium Pertanian</h1>
<p class="lead">Arti istilah pertanian, perkebunan, kehutanan, dan ilmu tanah yang sering dipakai penyuluh, petani, dan peneliti.</p>
<div class="page-meta"><span>${icon('buku')}${items.length} istilah</span></div>
</header>
<ul class="az">${letters.map((L) => `<li><a href="#huruf-${esc(L)}">${esc(L)}</a></li>`).join('')}</ul>
${items.length ? `<dl class="glossary prose">${dl}</dl>` : '<div class="empty"><p>Glosarium sedang disusun.</p></div>'}
</div>`;
  put('glosarium/index.html', renderDocument(ctx, { title: 'Glosarium Pertanian', description: 'Kamus istilah pertanian, perkebunan, kehutanan, dan ilmu tanah dalam bahasa Indonesia.', path: '/glosarium/', main, active: 'glosarium' }));
  sitemap.push({ loc: '/glosarium/', lastmod: buildDate });
}

// ------------------------------------------------------------------ beranda
{
  const kom = ctx.data.komoditas;
  const quickSlug = kom['padi-sawah'] ? 'padi-sawah' : Object.keys(kom)[0];
  let quickStatic = '<p class="muted">Data komoditas sedang disusun.</p>';
  if (quickSlug) {
    const k = kom[quickSlug];
    const pola = defaultPola(k);
    const pm = agro.populasiPerM2(pola);
    const isi = agro.rentang(pola.isi_per_lubang);
    const kb = agro.rentang(k.benih && k.benih.kebutuhan_kg_ha);
    const h = agro.rentang(k.hasil && k.hasil.potensi);
    const pupukRows = (k.pupuk && k.pupuk.anorganik || []).slice(0, 3).map((e) => {
      const kgHa = agro.dosisKeKgHa(e, pm * 10000);
      const p = ctx.data.pupuk[e.pupuk];
      return kgHa ? `<li>${esc(p ? p.nama : e.pupuk)}: <strong>${agro.fmtRentang([kgHa[0] / 10, kgHa[1] / 10])} g</strong></li>` : '';
    }).join('');
    quickStatic = `<div class="stat-grid">
<div class="stat"><span class="stat-value" data-q="titik">${agro.fmt(pm)}</span><span class="stat-unit" data-q="titik-unit">${esc(pola.satuan_tanam || 'tanaman')}</span><span class="stat-label" data-q="pola">${esc(pola.nama)}</span></div>
<div class="stat"><span class="stat-value" data-q="bibit">${isi ? agro.fmtRentangJumlah([pm * isi[0], pm * isi[1]]) : '–'}</span><span class="stat-unit" data-q="bibit-unit">${esc((k.benih && k.benih.bahan_tanam) || 'bibit')}</span><span class="stat-label" data-q="isi">${isi ? agro.fmtRentang(isi) + ' per titik' : ''}</span></div>
<div class="stat gold"><span class="stat-value" data-q="benih">${kb ? agro.fmtRentang([kb[0] / 10, kb[1] / 10]) : '–'}</span><span class="stat-unit">gram ${esc((k.benih && k.benih.satuan_benih) || 'benih')}</span><span class="stat-label">per m²</span></div>
<div class="stat soil"><span class="stat-value" data-q="hasil">${h && (k.hasil.satuan || 't/ha') === 't/ha' ? agro.fmtRentang([h[0] / 10, h[1] / 10]) : '–'}</span><span class="stat-unit">kg hasil</span><span class="stat-label">potensi per m²</span></div>
</div>
<p class="small"><strong>Pupuk per m²:</strong></p><ul class="small" data-q="pupuk">${pupukRows}</ul>`;
  }
  const options = Object.values(kom).filter((k) => k.tipe_tanaman !== 'tahunan').sort((a, b) => a.nama.localeCompare(b.nama, 'id'))
    .map((k) => `<option value="${esc(k.slug)}"${k.slug === quickSlug ? ' selected' : ''}>${esc(k.nama)}</option>`).join('');
  const secCards = sections.filter((s) => !s.hidden && s.slug !== 'kalkulator').map((s) => {
    const n = articles.filter((p) => p.section.slug === s.slug).length;
    return `<a class="card" href="/${s.slug}/"><div class="card-top">${iconBox(s.icon)}<h3>${esc(s.title)}</h3></div><p>${esc(s.description)}</p><span class="card-meta">${n ? `${n} halaman` : 'segera'}</span></a>`;
  }).join('');
  const FLOW = [
    ['Pilih lahan & komoditas', 'Kesesuaian lahan dan iklim', '/tanah/kesesuaian-lahan/'],
    ['Uji tanah', 'pH, C-organik, N, P, K', '/tanah/uji-tanah/'],
    ['Olah tanah', 'Bajak, garu, bedengan', '/budidaya/pengolahan-tanah/'],
    ['Benih & bibit', 'Varietas, persemaian', '/budidaya/benih-dan-varietas/'],
    ['Tanam', 'Jarak tanam & populasi', '/budidaya/jarak-tanam-dan-populasi/'],
    ['Pupuk', 'Jenis, dosis, waktu', '/pupuk/prinsip-pemupukan-4t/'],
    ['Air', 'Irigasi & drainase', '/budidaya/irigasi-dan-pengairan/'],
    ['Hama & penyakit', 'Pengendalian terpadu', '/budidaya/pengendalian-hama-terpadu/'],
    ['Panen', 'Umur & ciri panen', '/budidaya/panen-dan-pascapanen/'],
    ['Pascapanen', 'Pengeringan, simpan', '/budidaya/panen-dan-pascapanen/'],
    ['Usaha tani', 'Biaya, untung, R/C', '/budidaya/analisis-usaha-tani/'],
    ['Catat & riset', 'Data untuk evaluasi', site.appPath]
  ];
  const flow = FLOW.map(([t, d, u]) => {
    const href = u === site.appPath || ctx.pageUrls.has(u) ? u : `/${u.split('/')[1]}/`;
    return `<li><a href="${esc(href)}"><strong>${esc(t)}</strong><span>${esc(d)}</span></a></li>`;
  }).join('');
  const calcs = sectionPages('kalkulator').slice(0, 6);
  // Judul kartu ringkas: bagian sebelum titik dua, tanpa awalan "Kalkulator" dan tanpa keterangan dalam kurung.
  const judulRingkas = (t) => {
    const s = String(t).split(':')[0].replace(/\s*\([^)]*\)\s*$/, '').replace(/^Kalkulator\s+/i, '').trim();
    return s.charAt(0).toUpperCase() + s.slice(1);
  };
  const calcCards = calcs.length ? `<div class="cards">${calcs.map((q) => `<a class="card" href="${esc(q.url)}"><div class="card-top">${iconBox('kalkulator')}<h3>${esc(q.meta.short || judulRingkas(q.meta.title))}</h3></div><p>${esc(q.meta.summary)}</p></a>`).join('')}</div>` : '';
  const dsCards = datasets.slice(0, 4).map((ds) => `<a class="card" href="/data/${esc(ds.slug)}/"><h3>${esc(ds.judul)}</h3><p>${esc(ds.deskripsi)}</p><span class="card-meta">${ds.baris.length} baris · CSV/JSON</span></a>`).join('');
  const main = `<section class="hero">
<div class="wrap hero-grid">
<div>
<h1>Pertanian dari tanah sampai panen — dihitung sampai per meter persegi</h1>
<p class="lead">Ensiklopedia pertanian, perkebunan, dan kehutanan Indonesia: jenis tanah, unsur hara, pupuk, cara budidaya, kalkulator, data riset, dan aplikasi pendataan usaha tani.</p>
<form class="hero-search" action="/cari/" method="get" role="search"><label class="visually-hidden" for="q-hero">Cari topik</label><input id="q-hero" type="search" name="q" placeholder="Cari: padi, tanah gambut, pupuk urea…" autocomplete="off"><button class="btn" type="submit">${icon('cari')}<span>Cari</span></button></form>
<ul class="chips">${[['Padi sawah', '/pangan/padi/'], ['Jajar legowo', '/pangan/padi-jajar-legowo/'], ['Tanah gambut', '/tanah/lahan-gambut/'], ['Pupuk urea', '/pupuk/urea/'], ['Kelapa sawit', '/perkebunan/kelapa-sawit/'], ['Jati', '/kehutanan/jati/'], ['Uji tanah', '/tanah/uji-tanah/']].filter(([, u]) => ctx.pageUrls.has(u)).map(([t, u]) => `<li><a class="chip" href="${u}">${esc(t)}</a></li>`).join('')}</ul>
</div>
<div class="quick-m2" id="quick-m2" data-default="${esc(quickSlug || '')}">
<h2>Hitung cepat: dalam 1 m² lahan</h2>
<p class="small muted">Berapa tanaman, bibit, benih, pupuk, dan hasil di satu meter persegi?</p>
<div class="field"><label for="quick-k">Komoditas</label><select id="quick-k">${options}</select></div>
<div class="quick-out" aria-live="polite">${quickStatic}</div>
<div class="btn-row"><a class="btn btn-sm" id="quick-link" href="/kalkulator/kebutuhan-tanam/${quickSlug ? `?k=${esc(quickSlug)}` : ''}">${icon('kalkulator')}Hitung untuk luas lahan saya</a><a class="btn btn-sm btn-ghost" id="quick-page" href="${esc(quickSlug ? kom[quickSlug].halaman : '/pangan/')}">Panduan lengkap</a></div>
</div>
</div>
</section>
<section class="section-block"><div class="wrap">
<div class="section-title"><h2>Ensiklopedia per bab</h2><a href="/peta-situs/">Lihat semua halaman ${icon('panah')}</a></div>
<div class="cards">${secCards}</div>
</div></section>
<section class="section-block alt-bg"><div class="wrap">
<div class="section-title"><h2>Alur proses budidaya</h2><a href="/budidaya/">Semua proses ${icon('panah')}</a></div>
<ol class="flow">${flow}</ol>
</div></section>
${petaHomeSection(ctx)}
${calcCards ? `<section class="section-block"><div class="wrap"><div class="section-title"><h2>Kalkulator pertanian</h2><a href="/kalkulator/">Semua kalkulator ${icon('panah')}</a></div>${calcCards}</div></section>` : ''}
<section class="section-block alt-bg"><div class="wrap">
<div class="section-title"><h2>Data untuk riset</h2><a href="/data/">Pusat data ${icon('panah')}</a></div>
${dsCards ? `<div class="cards">${dsCards}</div>` : ''}
</div></section>
<section class="section-block"><div class="wrap"><div class="cols-2 app-promo">
<div>
<h2>Aplikasi pendataan usaha tani</h2>
<p>Catat lahan, hasil uji tanah, musim tanam, pemupukan, penyemprotan, biaya, dan panen dalam satu tempat. Ringkasan produktivitas (t/ha), keuntungan, dan R/C dihitung otomatis. Data bisa diekspor ke CSV.</p>
<ul class="checklist"><li>Gratis, cukup daftar dengan email</li><li>Nyaman dipakai dari ponsel di lapangan</li><li>Tafsir hasil uji tanah otomatis</li><li>Pilihan berbagi data anonim untuk riset</li></ul>
<div class="btn-row"><a class="btn" href="${esc(site.appPath)}daftar">Daftar gratis</a><a class="btn btn-secondary" href="${esc(site.appPath)}masuk">Masuk</a></div>
</div>
<div class="box">
<h3>Untuk siapa?</h3>
<dl class="kv"><dt>Petani &amp; pekebun</dt><dd>Catatan usaha tani dan hitungan pupuk</dd><dt>Penyuluh</dt><dd>Mendata lahan kelompok tani binaan</dd><dt>Peneliti &amp; mahasiswa</dt><dd>Data lapangan, ubinan, uji tanah</dd><dt>Rimbawan</dt><dd>Kebutuhan bibit dan volume kayu</dd></dl>
</div>
</div></div></section>`;
  put('index.html', renderDocument(ctx, {
    metaTitle: `${site.name} — ${site.tagline}`, description: site.description, path: '/', main,
    scripts: HAS_PETA_JS && main.includes('class="peta') ? ['/assets/js/peta.js'] : [],
    styles: HAS_PETA_CSS && main.includes('class="peta') ? ['/assets/css/peta.css'] : [],
    jsonLd: [
      { '@context': 'https://schema.org', '@type': 'WebSite', name: site.name, url: site.url, inLanguage: 'id', description: site.description,
        potentialAction: { '@type': 'SearchAction', target: `${site.url}/cari/?q={search_term_string}`, 'query-input': 'required name=search_term_string' } },
      { '@context': 'https://schema.org', '@type': 'Organization', name: site.name, url: site.url, logo: `${site.url}/assets/img/favicon.svg` }
    ]
  }));
  sitemap.unshift({ loc: '/', lastmod: buildDate });
}

// ------------------------------------------------------------------ cari, peta situs, 404
{
  const main = `<div class="wrap search-page">
<header class="page-head">${breadcrumbHtml([{ name: 'Beranda', url: '/' }, { name: 'Pencarian' }])}<h1>Pencarian</h1></header>
<form action="/cari/" method="get" role="search" id="search-form"><label class="visually-hidden" for="q">Kata kunci</label><input id="q" type="search" name="q" placeholder="Ketik kata kunci, mis. pupuk kandang" autocomplete="off"><button class="btn" type="submit">${icon('cari')}Cari</button></form>
<p class="small muted" id="search-status" aria-live="polite"></p>
<ol class="search-results" id="search-results"></ol>
<noscript><p>Pencarian butuh JavaScript. Silakan buka <a href="/peta-situs/">peta situs</a>.</p></noscript>
</div>`;
  put('cari/index.html', renderDocument(ctx, { title: 'Pencarian', description: 'Cari topik pertanian, perkebunan, dan kehutanan di Serum78.', path: '/cari/', main, noindex: true }));
}
{
  let body = '';
  for (const sec of sections) {
    const list = sectionPages(sec.slug);
    if (!list.length) continue;
    body += `<h2>${sec.hidden ? esc(sec.title) : `<a href="/${sec.slug}/">${esc(sec.title)}</a>`}</h2><ul>${list.map((q) => `<li><a href="${esc(q.url)}">${esc(q.meta.title)}</a></li>`).join('')}</ul>`;
  }
  body += `<h2><a href="/data/">Data Riset</a></h2><ul>${datasets.map((d) => `<li><a href="/data/${esc(d.slug)}/">${esc(d.judul)}</a></li>`).join('')}</ul>`;
  body += optSitemapHtml(ctx) + petaSitemapHtml(ctx);
  body += `<h2>Lainnya</h2><ul><li><a href="/glosarium/">Glosarium</a></li><li><a href="${esc(site.appPath)}">Aplikasi pendataan</a></li><li><a href="/cari/">Pencarian</a></li></ul>`;
  const main = `<div class="wrap"><header class="page-head">${breadcrumbHtml([{ name: 'Beranda', url: '/' }, { name: 'Peta situs' }])}<h1>Peta situs</h1><p class="lead">Semua halaman Serum78 dalam satu daftar.</p></header><div class="prose wide">${body}</div></div>`;
  put('peta-situs/index.html', renderDocument(ctx, { title: 'Peta situs', description: 'Daftar semua halaman Serum78.', path: '/peta-situs/', main }));
  sitemap.push({ loc: '/peta-situs/', lastmod: buildDate });
}
{
  const main = `<div class="wrap notfound"><p class="code">404</p><h1>Halaman tidak ditemukan</h1><p class="lead">Mungkin alamatnya berubah. Coba cari topiknya:</p><form class="hero-search" action="/cari/" method="get" role="search"><label class="visually-hidden" for="q404">Cari</label><input id="q404" type="search" name="q" placeholder="Cari topik…"><button class="btn" type="submit">Cari</button></form><p><a href="/">Kembali ke beranda</a> · <a href="/peta-situs/">Peta situs</a></p></div>`;
  put('404.html', renderDocument(ctx, { title: 'Halaman tidak ditemukan', path: '/404.html', main, noindex: true }));
}

// ------------------------------------------------------------------ berkas pendukung
put('search-index.json', JSON.stringify(searchIndex));
put('robots.txt', FORCE_NOINDEX
  ? `# Pratinjau — belum untuk diindeks\nUser-agent: *\nDisallow: /\n`
  : `User-agent: *\nAllow: /\nDisallow: /aplikasi/\nDisallow: /api/\nDisallow: /cari/\n\nSitemap: ${site.url}/sitemap.xml\n`);
put('sitemap.xml', `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${sitemap.map((s) => `<url><loc>${esc(site.url + s.loc)}</loc><lastmod>${esc(s.lastmod)}</lastmod></url>`).join('\n')}\n</urlset>\n`);
put('site.webmanifest', JSON.stringify({ name: `${site.name} — ${site.tagline}`, short_name: site.name, lang: 'id', start_url: '/', display: 'standalone', background_color: '#fbfaf6', theme_color: site.themeColor, icons: [{ src: '/assets/img/favicon.svg', sizes: 'any', type: 'image/svg+xml', purpose: 'any' }] }, null, 1));

// Cangkang aplikasi (dipakai app/server.mjs): token %%...%% diganti server.
const shell = renderDocument(ctx, {
  title: '%%TITLE%%', metaTitle: '%%TITLE%% — ' + site.name, description: '%%DESC%%', path: '%%PATH%%', main: '%%MAIN%%', active: 'aplikasi', noindex: true,
  scripts: HAS_APP_JS ? ['/assets/js/aplikasi.js'] : [], styles: HAS_APP_CSS ? ['/assets/css/aplikasi.css'] : []
});

// ------------------------------------------------------------------ cek tautan internal
for (const { from, href } of allLinks) {
  const clean = href.split('#')[0].split('?')[0];
  if (!clean || ctx.pageUrls.has(clean)) continue;
  if (ALLOWED_PREFIX.some((p) => clean.startsWith(p))) continue;
  if (/^\/data\/[a-z0-9-]+\.json$/.test(clean)) continue;
  if (!clean.endsWith('/') && ctx.pageUrls.has(clean + '/')) { report.warnings.push(`${from}: tautan ${href} sebaiknya diakhiri "/" (${clean}/)`); continue; }
  report.warnings.push(`${from}: tautan internal ${href} belum ada halamannya`);
}

// ------------------------------------------------------------------ tulis
if (!CHECK) {
  rmDir(OUT);
  // Aset: salin lalu beri versi pada import relatif JS agar cache aman.
  copyDir(ASSET_SRC, path.join(OUT, 'assets'), SKIP_ASSET_DIRS);
  for (const f of assetFiles(path.join(OUT, 'assets'))) {
    if (!f.endsWith('.js')) continue;
    if (!fs.existsSync(f)) continue;
    const src = fs.readFileSync(f, 'utf8');
    const out = src.replace(/((?:from|import)\s*\(?\s*)(['"])(\.\.?\/[^'"?]+\.js)\2/g, `$1$2$3?v=${assetVersion}$2`);
    if (out !== src) fs.writeFileSync(f, out);
  }
  for (const [p, c] of outputs) writeFile(path.join(OUT, p), c);
  if (DEFAULT_OUT) writeFile(path.join(ROOT, 'app', 'views', 'shell.html'), shell);
  else writeFile(path.join(OUT, '_shell.html'), shell);
}

// ------------------------------------------------------------------ laporan
const counts = {
  halaman: articles.length, komoditas: Object.keys(ctx.data.komoditas).length, pupuk: Object.keys(ctx.data.pupuk).length,
  tanah: Object.keys(ctx.data.tanah).length, hara: Object.keys(ctx.data.hara).length, pohon: Object.keys(ctx.data.pohon).length,
  opt: ((ctx.data.opt && ctx.data.opt.daftar) || []).length,
  dataset: datasets.length, glosarium: ctx.data.glosarium.length, berkas: outputs.size
};
// --only=awalan1,awalan2 → tampilkan (dan hitung) hanya pesan untuk berkas berawalan itu.
const onlyArg = args.find((a) => a.startsWith('--only='));
const ONLY = onlyArg ? onlyArg.slice(7).split(',').map((s) => s.trim().replace(/\\/g, '/')).filter(Boolean) : null;
const pick = (list) => (ONLY ? list.filter((m) => ONLY.some((p) => m.startsWith(p))) : list);
const errs = pick(report.errors);
const warns = pick(report.warnings);
if (!QUIET || errs.length) {
  for (const w of warns) console.log('PERINGATAN  ' + w);
  for (const e of errs) console.log('GALAT       ' + e);
}
console.log(`\n${CHECK ? 'Cek' : 'Build'} selesai: ${Object.entries(counts).map(([k, v]) => `${v} ${k}`).join(', ')}.`);
console.log(`${errs.length} galat, ${warns.length} peringatan${ONLY ? ` (disaring: ${ONLY.join(', ')}; total semua berkas: ${report.errors.length} galat)` : ''}.${CHECK ? '' : ` Keluaran: ${rel(OUT) || OUT}`}`);
process.exitCode = errs.length ? 1 : 0;
