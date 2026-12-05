# Panduan Konten Serum78

Dokumen ini adalah kontrak untuk siapa pun (manusia atau agen) yang menulis halaman ensiklopedia
Serum78. Baca juga `docs/SKEMA-DATA.md` (data terstruktur) dan `docs/RENCANA-HALAMAN.md`
(daftar halaman & slug resmi). Contoh nyata yang lengkap: `src/content/pangan/padi.html` dan
`src/data/komoditas/padi-sawah.json`.

## 1. Tujuan situs

Serum78 adalah ensiklopedia pertanian, perkebunan, dan kehutanan Indonesia untuk petani, penyuluh,
pekebun, rimbawan, mahasiswa, dan peneliti. Ciri khasnya: **setiap anjuran diterjemahkan ke ukuran
nyata** — per 1 m², per tanaman/pohon, per 1.000 m², dan per hektare. Contoh pertanyaan yang harus
terjawab: "Di 1 m² sawah ada berapa rumpun dan bibit padi? Pupuknya apa dan berapa gram? Unsur hara
apa yang dibutuhkan? Tanah apa yang cocok?"

## 2. Berkas & URL

- Lokasi: `src/content/<bagian>/<slug>.html`. Bagian = `tanah`, `hara`, `pupuk`, `pangan`,
  `hortikultura`, `perkebunan`, `kehutanan`, `budidaya`, `riset`, `kalkulator`, `halaman`.
- `slug`: huruf kecil, angka, tanda hubung (`kelapa-sawit`). Pakai slug **persis** seperti di
  `docs/RENCANA-HALAMAN.md`.
- URL hasil: `/<bagian>/<slug>/` (selalu diakhiri `/`). Bagian `halaman` → `/<slug>/`.
- `_index.html` (opsional) = pengantar halaman indeks bagian (`/<bagian>/`).

## 3. Struktur berkas

Berkas diawali blok meta JSON di dalam komentar HTML, lalu badan HTML:

```html
<!--meta
{
  "title": "Jagung: Budidaya Jagung Hibrida dari Tanam sampai Panen",
  "summary": "Ringkasan 50–260 karakter; tampil sebagai paragraf pembuka DAN deskripsi mesin pencari.",
  "group": "Serealia",
  "order": 1,
  "subtitle": "Zea mays L.",
  "tags": ["jagung", "jagung hibrida", "pipilan"],
  "komoditas": "jagung",
  "updated": "2026-11-19",
  "related": ["/pupuk/urea/", "/kalkulator/kebutuhan-tanam/"],
  "sources": [
    { "title": "Judul publikasi", "publisher": "Penerbit/lembaga", "year": 2021, "url": "https://..." }
  ]
}
-->
<p>Paragraf pertama …</p>
<div data-panel="per-m2" data-komoditas="jagung"></div>
<h2>…</h2>
```

| Kunci meta | Wajib | Keterangan |
|---|---|---|
| `title` | ya | ≤ 90 karakter. Judul halaman (H1). |
| `summary` | ya | 50–260 karakter. **Jangan** diulang sebagai paragraf pertama. |
| `group` | ya | Salah satu `groups` bagian itu di `src/content/_sections.json`. |
| `sources` | ya* | Minimal 1. *Tidak wajib untuk `kalkulator` dan `halaman`. |
| `order` | tidak | Angka urutan dalam grup (kecil = atas). |
| `subtitle` | tidak | Mis. nama ilmiah; tampil di daftar halaman. |
| `tags` | tidak | Kata kunci pencarian (bahasa sehari-hari & nama daerah). |
| `updated` | tidak | `YYYY-MM-DD`. Pakai `2026-11-19`. |
| `komoditas` / `tanah` / `pupuk` / `hara` / `pohon` | tidak | Slug data terkait (informasi). |
| `related` | tidak | URL internal (diakhiri `/`) untuk kotak "Baca juga". |
| `h1`, `description`, `noindex` | tidak | Penimpa H1, deskripsi meta, dan larangan indeks. |

Sumber (`sources[]`): `title` wajib; `publisher`, `year`, `url`, `note` opsional.
**Hanya cantumkan `url` yang benar-benar Anda lihat di hasil pencarian/halaman.** Jangan pernah
mengarang URL. Lebih baik judul + penerbit + tahun tanpa URL daripada URL palsu.

## 4. Gaya bahasa

- Bahasa Indonesia baku yang mudah dipahami petani. Kalimat aktif dan pendek. Istilah teknis
  dijelaskan saat pertama muncul (mis. "HST (hari setelah tanam)").
- Format angka Indonesia: koma desimal dan titik ribuan → `12,5`, `10.000`, `213.333`.
  Rentang memakai en dash tanpa spasi: `5,5–7,0`, `200–250 kg/ha`. Satuan diberi spasi:
  `25 cm`, `46% N` (persen boleh rapat), `°C`, `m dpl`, `mm/tahun`.
- Rumus kimia dengan `<sub>`: `P<sub>2</sub>O<sub>5</sub>`, `K<sub>2</sub>O`, `CO(NH<sub>2</sub>)<sub>2</sub>`.
- Selalu sertakan konversi praktis bila relevan: **per m², per tanaman/pohon, per 1.000 m², per ha**.
  Rumus: 1 kg/ha = 0,1 g/m²; 1 t/ha = 0,1 kg/m²; populasi/m² = populasi/ha ÷ 10.000.
- Netral merek: sebut nama dagang hanya bila memang acuan umum (mis. NPK Phonska) atau sebagai
  contoh produk, bukan promosi.
- Pestisida: anjurkan PHT terlebih dahulu; sebut **bahan aktif** (bukan merek), dan ingatkan
  "gunakan pestisida terdaftar sesuai label". Jangan menganjurkan bahan yang dilarang/dibatasi.
- Tidak ada klaim kesehatan/medis untuk tanaman obat — cukup kegunaan tradisional yang umum dan
  catatan "bukan pengganti nasihat medis".
- Hindari angka mutlak untuk hal yang sangat bergantung lokasi; tulis "umumnya", "anjuran umum",
  lalu arahkan ke uji tanah/penyuluh.

## 5. Akurasi (paling penting)

Setiap angka — dosis, jarak tanam, populasi, umur panen, potensi hasil, kandungan hara, syarat
tumbuh, harga/HET, nomor regulasi, statistik — harus dapat ditelusuri ke sumber tepercaya:
Kementan (BSIP/eks-Balitbangtan, Ditjen Tanaman Pangan, Ditjen Hortikultura, Ditjen Perkebunan,
BBSDLP/Balittanah), BRIN, BPS, KLHK/Kementerian Kehutanan, BSN (SNI), BMKG, perguruan tinggi
(IPB, UGM, Unpad, Unbraw, dll.), FAO, IRRI, CIMMYT, CABI, jurnal ilmiah, produsen pupuk BUMN
(Pupuk Indonesia, Petrokimia Gresik) untuk spesifikasi produknya.

- Verifikasi dengan **WebSearch** (muat lewat ToolSearch: `select:WebSearch`). Cari dalam
  bahasa Indonesia dan Inggris. Untuk regulasi/harga/statistik, cari versi **terbaru** (2025–2026).
- Bila sumber berbeda-beda, tulis rentang yang mencakup sumber utama dan sebut sumbernya.
- Bila tidak dapat diverifikasi, jangan ditulis sebagai fakta. Lebih baik dihilangkan.
- Panel data (bagian 7) diambil dari `src/data/*`, jadi angka di teks harus **konsisten** dengan
  data JSON halaman yang sama.

## 6. HTML yang diizinkan

Diizinkan: `p h2 h3 h4 ul ol li dl dt dd table caption thead tbody tfoot tr th td a strong em b i
small sub sup abbr code kbd mark br hr blockquote figure figcaption details summary div span section
svg` (beserta elemen SVG dasar: `g path line polyline polygon rect circle ellipse text tspan title
desc defs marker`) dan `img` dengan berkas lokal `/assets/...` + `alt`.

**Dilarang** (build akan gagal): `<h1>` (sudah dibuat tata letak), `<script> <style> <iframe>
<object> <embed> <form> <input> <button> <select> <textarea> <link> <meta> <base> <foreignObject>`,
atribut `style="…"` (CSP melarang gaya inline), atribut event `on…=`, URL `javascript:`, gambar dari
domain luar, `<use href="http…">`.

Aturan lain:
- Mulai dengan `<p>` pembuka, lalu panel/`<h2>`. Gunakan `<h2>` untuk bagian utama (masuk daftar
  isi otomatis), `<h3>` untuk sub-bagian. Beri `id` pada `<h2>` bila ingin tautan jangkar tetap;
  bila tidak, id dibuat otomatis.
- Tabel: pakai `<caption>` bila berguna, `<thead>`, `<th scope="col">`, `<th scope="row">` untuk
  kolom pertama, dan `class="num"` pada sel angka. **Jangan** membungkus tabel dengan div — build
  melakukannya.
- Tutup semua tag dengan benar (build memeriksa keseimbangan tag).
- Tautan internal selalu absolut dan diakhiri `/`: `<a href="/pupuk/urea/">urea</a>`.
  Boleh menautkan halaman yang direncanakan di `RENCANA-HALAMAN.md` walaupun belum ada.
- Tautan luar: `<a href="https://…">` (rel ditambahkan otomatis).

## 7. Komponen

```html
<div class="callout info|tip|warn|danger|note">
  <p class="callout-title">Judul singkat</p>
  <p>Isi.</p>
</div>

<dl class="fact-grid">
  <div><dt>pH</dt><dd>5,5–7,0</dd></div>
  <div><dt>Ketinggian</dt><dd>0–700 m dpl</dd></div>
</dl>

<div class="stat-grid">
  <div class="stat"><span class="stat-value">16</span><span class="stat-unit">rumpun</span><span class="stat-label">per m²</span></div>
  <div class="stat gold|soil|info">…</div>
</div>

<ol class="steps">                      <!-- proses bernomor dengan garis waktu -->
  <li><h3>Olah tanah</h3><p>…</p></li>
</ol>

<div class="cards">                     <!-- kartu tautan -->
  <a class="card" href="/tanah/andosol/"><h3>Andosol</h3><p>…</p></a>
</div>

<div class="cols-2"><div class="box"><h3>Kelebihan</h3>…</div><div class="box">…</div></div>

<div class="formula">Populasi/m² = 10.000 ÷ (a × b)</div>   <!-- rumus; baris baru dipertahankan -->

<ul class="checklist">…</ul>  <ul class="crosslist">…</ul>   <!-- daftar centang / silang -->

<details class="faq"><summary>Pertanyaan?</summary><p>Jawaban.</p></details>
<!-- FAQ otomatis menjadi data terstruktur FAQPage untuk Google -->

<span class="badge badge-green|badge-brown|badge-gold|badge-blue|badge-red">Label</span>
<ul class="chips"><li><a class="chip" href="/…/">Tautan</a></li></ul>
<dl class="kv"><dt>Kunci</dt><dd>Nilai</dd></dl>
<blockquote>Kutipan pendek.</blockquote>
```

### Diagram SVG

```html
<figure class="diagram">
  <svg viewBox="0 0 520 250" role="img" aria-labelledby="d1-judul">
    <title id="d1-judul">Judul diagram</title>
    <g class="d-fill-soil"><rect x="0" y="0" width="520" height="60"/></g>
    <g class="d-primary" fill="none" stroke="currentColor" stroke-width="2">…</g>
    <g class="d-muted" fill="currentColor" font-size="12"><text x="10" y="20">Label</text></g>
  </svg>
  <figcaption>Keterangan.</figcaption>
</figure>
```
Warna memakai kelas (otomatis menyesuaikan mode gelap): `d-primary d-soil d-gold d-info d-muted`
(mengatur `currentColor`) dan `d-fill-primary d-fill-soil d-fill-gold d-fill-info d-fill-surface`
(mengisi bidang), `d-stroke` (garis netral). Pakai `stroke="currentColor"`/`fill="currentColor"`.
Tanpa `style`, tanpa `<style>`. Id di dalam SVG harus unik per halaman. Diagram yang baik:
profil horizon tanah, denah jarak tanam, segitiga tekstur, alur proses, siklus hara.

## 8. Panel data (dirender saat build dari `src/data/`)

Tulis `<div data-panel="…" data-…="slug"></div>` (kosong). Build menggantinya dengan HTML lengkap,
dan judul panel masuk daftar isi.

| Panel | Atribut | Isi |
|---|---|---|
| `per-m2` | `data-komoditas` | **Dalam 1 m² lahan** (atau per pohon & per ha untuk tanaman tahunan): titik tanam, bibit, benih, pupuk per m²/tanaman/ha, hara per m², tanah cocok, perbandingan pola tanam, tombol kalkulator. |
| `syarat-tumbuh` | `data-komoditas` | Ketinggian, suhu, curah hujan, pH, penyinaran, drainase, umur panen, tanah sesuai. |
| `pupuk` | `data-komoditas` | Rencana pemupukan: tabel dosis (per ha, per m²/per tanaman, waktu), total hara, pupuk organik, kapur, jadwal bertahap, alternatif. |
| `tanah` | `data-tanah` | Profil jenis tanah. |
| `pupuk-info` | `data-pupuk` | Profil pupuk: kandungan, setara hara, sifat, standar, subsidi. |
| `hara` | `data-hara` | Profil unsur hara. |
| `pohon` | `data-pohon` | Profil pohon + tabel jarak tanam → pohon/ha. |
| `statistik` | `data-dataset` (+ `data-batas="10"`, `data-grafik="tidak"`) | Tabel + grafik batang dataset statistik. |
| `komoditas-tabel` | `data-kelompok` (pangan/hortikultura/perkebunan) atau `data-kategori`, `data-judul` | Tabel perbandingan komoditas. |
| `kriteria-tanah` | `data-parameter="ph_h2o,c_organik"` (opsional) | Tabel kriteria penilaian hasil uji tanah. |

## 9. Widget kalkulator

```html
<div data-widget="kalkulator" data-kalkulator="kebutuhan-tanam" data-preset="jagung">
  <p class="noscript-note">Kalkulator memerlukan JavaScript. Buka <a href="/kalkulator/kebutuhan-tanam/">kalkulator</a>.</p>
</div>
```
Id kalkulator: `kebutuhan-tanam populasi-tanaman jadwal-tanam kebutuhan-air dosis-pupuk kebutuhan-kapur
kompos-cn larutan-semprot ubinan kadar-air usaha-tani bibit-pohon volume-kayu konversi-luas`.
`data-preset` = slug komoditas (atau slug pohon untuk `bibit-pohon`). Pakai secukupnya (maks. 1 per
halaman) — panel `per-m2` sudah menautkan kalkulator.

## 10. Kerangka halaman per jenis

**Komoditas** (pangan/hortikultura/perkebunan), 1.200–2.500 kata:
paragraf pembuka → `per-m2` → *Mengenal tanaman* (asal, kegunaan, fase tumbuh) → `syarat-tumbuh`
→ *Varietas/klon unggul* (tabel) → *Benih & pembibitan* → *Persiapan lahan* → *Penanaman & jarak
tanam* → `pupuk` → *Pengairan* → *Pemeliharaan* (penyiangan, pemangkasan, dll.) → *Hama & penyakit*
(tabel OPT | gejala | pengendalian) → *Panen* (umur, ciri, cara) → *Pascapanen* → *Contoh hitungan
1.000 m² atau 1 ha* (tabel) → *Pertanyaan umum* (3–5 `details.faq`).

**Jenis tanah**, 600–1.200 kata: pembuka → `tanah` → pembentukan & bahan induk → sifat fisik/kimia
→ sebaran → kendala → pengelolaan & pemupukan → komoditas yang cocok → FAQ.

**Unsur hara**, 600–1.200 kata: pembuka → `hara` → fungsi → bentuk tersedia & faktor yang
memengaruhi → gejala kekurangan (tabel per tanaman bila ada) → kelebihan/keracunan → cara mengatasi
(pupuk, dosis contoh per m²) → FAQ.

**Pupuk**, 600–1.500 kata: pembuka → `pupuk-info` → kandungan & sifat → kegunaan → dosis umum per
komoditas (tabel per ha & per m²) → cara aplikasi → penyimpanan & keamanan → cara mengenali produk
asli → FAQ. Untuk pupuk organik: bahan → **cara membuat langkah demi langkah** (`steps`) → ciri
matang → dosis.

**Pohon**, 800–1.600 kata: pembuka → `pohon` → syarat tumbuh → persemaian/pembibitan → penanaman
(lubang tanam, jarak, waktu) → pemeliharaan (penyiangan, pemupukan, pemangkasan, penjarangan) →
hama & penyakit → panen/daur & produksi → kegunaan & nilai ekonomi → FAQ.

**Topik/proses** (budidaya, kehutanan, riset), 800–2.000 kata: pembuka → konsep → langkah (`steps`)
→ tabel/rumus/contoh hitungan → kesalahan umum → FAQ.

## 11. Glosarium

Setiap penulis menambah 15–40 istilah bidangnya di `src/data/glosarium/<kunci-agen>.json`:
`[{ "istilah": "HST", "definisi": "Hari setelah tanam …", "lihat": "/budidaya/teknik-penanaman/" }]`.
Definisi 1–2 kalimat. `lihat` opsional (URL internal).

## 12. Validasi & pratinjau

- `node build/build.mjs --check --only=src/content/tanah/,src/data/tanah/` → validasi tanpa menulis
  apa pun, hanya menampilkan pesan untuk awalan berkas Anda. Perbaiki semua **GALAT**.
  Peringatan "tautan internal … belum ada halamannya" boleh untuk halaman yang direncanakan agen
  lain; peringatan lain sebaiknya dibereskan.
- Pratinjau: `node build/build.mjs --out=<folder-scratchpad-Anda>` lalu
  `node build/serve.mjs --dir=<folder itu> --port=<port unik>`.
- **Jangan pernah** build ke `public/` (tanpa `--out`) — banyak penulis bekerja paralel.

## 13. Kepemilikan berkas

Ubah **hanya** berkas milik Anda sesuai `RENCANA-HALAMAN.md`. Jangan ubah `build/`, `src/assets/`
(kecuali agen kalkulator/aplikasi pada berkasnya sendiri), `src/content/_sections.json`, `src/site.json`,
`docs/`, atau berkas agen lain. Bila butuh perubahan di berkas bersama, tulis di laporan akhir Anda.
